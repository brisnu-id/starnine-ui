<script module lang="ts">
	export type PrismAnimation = 'rotate' | '3drotate' | 'rotate3d' | 'hover' | 'static';

	const INTRO_SECONDS = 1.4;
	/** Width of the palette texture in texels. */
	const PALETTE_SIZE = 64;
	// A hue rotation matrix is W + U cos(a) + V sin(a), column-major.
	const HUE_W = [0.299, 0.587, 0.114, 0.299, 0.587, 0.114, 0.299, 0.587, 0.114];
	const HUE_U = [0.701, -0.587, -0.114, -0.299, 0.413, -0.114, -0.3, -0.588, 0.886];
	const HUE_V = [0.168, -0.331, 0.5, 0.328, 0.035, -0.5, -0.497, 0.296, 0.201];

	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	// Marches a ray through a pyramid distance field, banding the light by depth.
	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform mat3 uRay;
uniform float uGlow;
uniform vec2 uOffset;
uniform float uColorFreq;
uniform float uCenterShift;
uniform float uInvBaseHalf;
uniform float uInvHeight;
uniform float uMinAxis;
uniform float uPxScale;
uniform sampler2D uPalette;
uniform int uUsePalette;
uniform float uTime;
uniform float uNoise;
uniform float uSaturation;
uniform mat3 uHue;
uniform int uUseHue;
uniform float uLight;
uniform float uNeutral;
out vec4 outColor;

const vec4 PHASE_COS = vec4(1.0, 0.5403023058681398, -0.4161468365471424, -0.9899924966004454);
const vec4 PHASE_SIN = vec4(0.0, 0.8414709848078965, 0.9092974268256817, 0.1411200080598672);

float rand(vec2 co) {
  return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453123);
}

float pyramid(vec3 p) {
  vec3 q = vec3(abs(p.x) * uInvBaseHalf, abs(p.y) * uInvHeight, abs(p.z) * uInvBaseHalf);
  return max((q.x + q.y + q.z - 1.0) * uMinAxis * 0.5773502691896258, -p.y);
}

vec3 grade(vec3 col, vec2 seed) {
  col += (rand(seed) - 0.5) * uNoise;
  col = clamp(col, 0.0, 1.0);
  float L = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = clamp(mix(vec3(L), col, uSaturation), 0.0, 1.0);
  if (uUseHue == 1) col = clamp(uHue * col, 0.0, 1.0);
  return col;
}

void main() {
  vec2 f = (gl_FragCoord.xy - 0.5 * uResolution - uOffset) * uPxScale;
  vec3 origin = uRay * vec3(f, 0.0);
  vec3 axis = uRay[2];
  float z = 5.0;
  vec4 o = vec4(0.0);
  for (int i = 0; i < 100; i++) {
    vec3 p = origin + axis * z;
    float d = 0.1 + 0.2 * abs(pyramid(p + vec3(0.0, uCenterShift, 0.0)));
    z -= d;
    float phase = (p.y + z) * uColorFreq;
    vec4 band = sin(phase) * PHASE_COS + cos(phase) * PHASE_SIN + 1.0;
    if (uUsePalette == 1) band.rgb = texture(uPalette, vec2(phase * 0.15915494309189535, 0.5)).rgb * 2.0;
    o += band / d;
  }
  vec4 raw = o * o * uGlow / 1e5;
  vec4 e = exp(2.0 * raw);
  vec4 mapped = (e - 1.0) / (e + 1.0);
  vec2 seed = gl_FragCoord.xy + vec2(uTime);
  if (uLight > 0.5) {
    float peak = max(raw.r, max(raw.g, raw.b));
    vec3 hue = grade(raw.rgb / max(peak, 1e-6), seed);
    vec3 ink = pow(hue, vec3(1.5)) * mix(0.86, 0.32, uNeutral);
    float strength = max(mapped.r, max(mapped.g, mapped.b)) * mapped.a;
    float cover = clamp(strength * 0.95 + (rand(seed.yx) - 0.5) * uNoise * 0.5, 0.0, 1.0);
    outColor = vec4(ink * cover, cover);
  } else {
    outColor = vec4(grade(mapped.rgb, seed) * mapped.a, mapped.a);
  }
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function compile(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	function link(gl: WebGL2RenderingContext) {
		const vert = compile(gl, gl.VERTEX_SHADER, vertex);
		const frag = compile(gl, gl.FRAGMENT_SHADER, fragment);
		const program = gl.createProgram();
		if (!vert || !frag || !program) return null;
		gl.attachShader(program, vert);
		gl.attachShader(program, frag);
		gl.linkProgram(program);
		gl.deleteShader(vert);
		gl.deleteShader(frag);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < total; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}

	/** Column-major 3x3 rotation from yaw, pitch and roll. */
	function rotation(yaw: number, pitch: number, roll: number) {
		const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)];
		const [cx, sx] = [Math.cos(pitch), Math.sin(pitch)];
		const [cz, sz] = [Math.cos(roll), Math.sin(roll)];
		return [
			cy * cz + sy * sx * sz,
			cx * sz,
			-sy * cz + cy * sx * sz,
			-cy * sz + sy * sx * cz,
			cx * cz,
			sy * sz + cy * sx * cz,
			sy * cx,
			-sx,
			cy * cx
		];
	}

	/** a * b for column-major 3x3 matrices. */
	function multiply(a: number[], b: number[]) {
		const out: number[] = new Array(9);
		for (let column = 0; column < 3; column++)
			for (let row = 0; row < 3; row++)
				out[column * 3 + row] =
					a[row] * b[column * 3] + a[3 + row] * b[column * 3 + 1] + a[6 + row] * b[column * 3 + 2];
		return out;
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Height of the prism, in scene units. */
		height?: number;
		baseWidth?: number;
		/** `rotate` spins it, `3drotate` tumbles it, `hover` follows the cursor, `static` holds still. */
		animationType?: PrismAnimation;
		/** Brightness of the light. */
		glow?: number;
		/** Shift of the prism from the centre, in px. */
		offset?: { x?: number; y?: number };
		/** Film grain. */
		noise?: number;
		/** Zoom; higher is smaller. */
		scale?: number;
		/** Rotate every colour round the colour wheel, in degrees. */
		hueShift?: number;
		/** How many colour bands the light is split into. */
		colorFrequency?: number;
		/** Up to 8 colours the bands blend through; empty for the full spectrum. */
		colors?: string[];
		saturation?: number;
		/** Speed of the animation; 0 stops it. */
		timeScale?: number;
		/** Tilt towards the cursor. */
		interactive?: boolean;
		hoverStrength?: number;
		/** How quickly the tilt follows the cursor, 0.001 to 1. */
		inertia?: number;
		/** Ignite the prism on mount. */
		intro?: boolean;
		/** Render resolution relative to the container, 0.25 to 1. */
		resolution?: number;
		/** Draw ink on a light background instead of adding light. */
		lightMode?: boolean;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
	}

	let {
		height = 3.5,
		baseWidth = 5.5,
		animationType = 'rotate',
		glow = 1,
		offset,
		noise = 0,
		scale = 3.6,
		hueShift = 0,
		colorFrequency = 1,
		colors = ['#149e69', '#19b378', '#3dca8f', '#6fddad', '#976bfc'],
		saturation = 1.5,
		timeScale = 0.5,
		interactive = true,
		hoverStrength = 2,
		inertia = 0.05,
		intro = true,
		resolution = 0.5,
		lightMode = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let wake: (() => void) | undefined;

	// props with their limits applied; read by the render loop, never tracked by it
	const config = $derived({
		height: Math.max(0.1, height),
		baseWidth: Math.max(0.1, baseWidth),
		animationType: animationType === 'rotate3d' ? '3drotate' : animationType,
		glow: Math.max(0, glow),
		offsetX: offset?.x ?? 0,
		offsetY: offset?.y ?? 0,
		noise: Math.max(0, noise),
		scale: Math.max(0.1, scale),
		hueShift: ((hueShift || 0) * Math.PI) / 180,
		colorFrequency: Math.max(0, colorFrequency),
		colors: Array.isArray(colors) ? colors.filter(Boolean).slice(0, 8) : [],
		saturation: Math.max(0, saturation),
		timeScale: Math.max(0, timeScale),
		interactive,
		hoverStrength: Math.max(0, hoverStrength),
		inertia: clamp(inertia, 0.001, 1),
		intro,
		resolution: clamp(resolution, 0.25, 1),
		lightMode,
		dpr
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		if (!gl) return;
		const shader = link(gl);
		if (!shader) return;
		const uniform = shader.uniforms;
		const vao = gl.createVertexArray();

		const paletteTexture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, paletteTexture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, PALETTE_SIZE, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const parse = (value: string) => {
			if (!probe) return [255, 255, 255];
			probe.clearRect(0, 0, 1, 1);
			probe.fillStyle = '#000000';
			probe.fillStyle = String(value);
			probe.fillRect(0, 0, 1, 1);
			const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
			return [r, g, b];
		};

		/** Blends the colour stops into the palette texture; neutral is 1 for greys, 0 for vivid colours. */
		let paletteKey = '';
		let neutral = 0;
		const syncPalette = (list: string[]) => {
			const key = list.join(',');
			if (key === paletteKey) return;
			paletteKey = key;
			neutral = 0;
			if (!list.length) return;
			const stops = list.map(parse);
			const chroma = stops.reduce((sum, [r, g, b]) => {
				const top = Math.max(r, g, b);
				return sum + (top > 0 ? (top - Math.min(r, g, b)) / top : 0);
			}, 0);
			neutral = 1 - chroma / stops.length;
			const data = new Uint8Array(PALETTE_SIZE * 4);
			for (let i = 0; i < PALETTE_SIZE; i++) {
				const position = (i / PALETTE_SIZE) * stops.length;
				const index = Math.floor(position);
				const from = stops[index % stops.length];
				const to = stops[(index + 1) % stops.length];
				const t = position - index;
				const smooth = t * t * (3 - 2 * t);
				for (let channel = 0; channel < 3; channel++)
					data[i * 4 + channel] = Math.round(from[channel] + (to[channel] - from[channel]) * smooth);
				data[i * 4 + 3] = 255;
			}
			gl.bindTexture(gl.TEXTURE_2D, paletteTexture);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PALETTE_SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
		};

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { width: 1, height: 1, scale: 1 };
		/** Pointer-driven tilt, eased. */
		const pose = { yaw: 0, pitch: 0, roll: 0 };
		const pointer = { x: 0, y: 0, inside: false };
		let time = 0;
		let introProgress = config.intro && !still ? 0 : 1;
		let frame = 0;
		let last = 0;
		let visible = true;

		const renderScale = () => Math.min(config.dpr || devicePixelRatio || 1, 2) * config.resolution;

		const orientation = () => {
			const tilt = rotation(pose.yaw, pose.pitch, pose.roll);
			const t = time * config.timeScale;
			if (config.animationType === 'rotate') {
				const [c0, c1, c2] = [Math.cos(t), Math.cos(t + 33), Math.cos(t + 11)];
				return multiply(tilt, [c0, 0, c2, 0, 1, 0, c1, 0, c0]);
			}
			if (config.animationType === '3drotate')
				return multiply(tilt, rotation(t * 0.55, Math.sin(t * 0.6 + 0.6) * 0.6, Math.sin(t * 0.35 + 1.9) * 0.5));
			return tilt;
		};

		const draw = () => {
			syncPalette(config.colors);
			const half = config.baseWidth * 0.5;
			const ignite = introProgress * introProgress * (3 - 2 * introProgress);
			const [cos, sin] = [Math.cos(config.hueShift), Math.sin(config.hueShift)];
			gl.bindVertexArray(vao);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(shader.program);
			gl.uniform2f(uniform.uResolution, canvas.width, canvas.height);
			gl.uniformMatrix3fv(uniform.uRay, false, orientation());
			gl.uniform1f(uniform.uGlow, config.glow * ignite * ignite);
			gl.uniform2f(uniform.uOffset, config.offsetX * view.scale, -config.offsetY * view.scale);
			gl.uniform1f(uniform.uColorFreq, config.colorFrequency);
			gl.uniform1f(uniform.uCenterShift, config.height * 0.25);
			gl.uniform1f(uniform.uInvBaseHalf, 1 / half);
			gl.uniform1f(uniform.uInvHeight, 1 / config.height);
			gl.uniform1f(uniform.uMinAxis, Math.min(half, config.height));
			gl.uniform1f(uniform.uPxScale, 1 / (canvas.height * 0.1 * config.scale));
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, paletteTexture);
			gl.uniform1i(uniform.uPalette, 0);
			gl.uniform1i(uniform.uUsePalette, config.colors.length ? 1 : 0);
			gl.uniform1f(uniform.uTime, time);
			gl.uniform1f(uniform.uNoise, config.noise);
			gl.uniform1f(uniform.uSaturation, config.saturation);
			gl.uniformMatrix3fv(
				uniform.uHue,
				false,
				HUE_W.map((w, i) => w + HUE_U[i] * cos + HUE_V[i] * sin)
			);
			gl.uniform1i(uniform.uUseHue, Math.abs(config.hueShift) > 0.0001 ? 1 : 0);
			gl.uniform1f(uniform.uLight, config.lightMode ? 1 : 0);
			gl.uniform1f(uniform.uNeutral, neutral);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const resize = () => {
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			view.scale = renderScale();
			canvas.width = Math.max(1, Math.round(view.width * view.scale));
			canvas.height = Math.max(1, Math.round(view.height * view.scale));
			draw();
			wakeUp();
		};

		const tick = (now: number) => {
			frame = 0;
			if (!visible || document.hidden) return;
			// the resolution or pixel ratio props changed
			if (Math.round(view.width * renderScale()) !== canvas.width) return resize();
			const dt = last ? clamp((now - last) / 1000, 0.001, 0.05) : 1 / 60;
			last = now;
			if (!still) time += dt;
			if (introProgress < 1) introProgress = Math.min(1, introProgress + dt / INTRO_SECONDS);

			const hover = config.animationType === 'hover';
			const aiming = pointer.inside && !still && (hover || config.interactive);
			const reach = (hover ? 0.6 : 0.09) * config.hoverStrength;
			const yaw = aiming ? -pointer.x * reach : 0;
			const pitch = aiming ? pointer.y * reach : 0;
			const follow = 1 - (1 - config.inertia) ** (dt * 60);
			pose.yaw += (yaw - pose.yaw) * follow;
			pose.pitch += (pitch - pose.pitch) * follow;
			pose.roll += (0 - pose.roll) * (1 - 0.9 ** (dt * 60));
			draw();

			const settling = Math.abs(yaw - pose.yaw) + Math.abs(pitch - pose.pitch) + Math.abs(pose.roll) > 1e-4;
			const spinning = !still && !hover && config.animationType !== 'static' && config.timeScale > 0;
			const grainy = !still && config.noise > 0;
			if (spinning || settling || introProgress < 1 || grainy) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		function wakeUp() {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		}

		const onPointerMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
			const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
			pointer.inside = Math.abs(x) <= 1 && Math.abs(y) <= 1;
			pointer.x = clamp(x, -1, 1);
			pointer.y = clamp(y, -1, 1);
			if (config.interactive || config.animationType === 'hover') wakeUp();
		};
		const onPointerLeave = () => {
			pointer.inside = false;
			wakeUp();
		};
		const onVisibility = () => {
			last = 0;
			wakeUp();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				last = 0;
				wakeUp();
			}
		});
		intersection.observe(container);
		addEventListener('pointermove', onPointerMove, { passive: true });
		addEventListener('blur', onPointerLeave);
		document.documentElement.addEventListener('pointerleave', onPointerLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();
		wake = wakeUp;

		return () => {
			wake = undefined;
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onPointerMove);
			removeEventListener('blur', onPointerLeave);
			document.documentElement.removeEventListener('pointerleave', onPointerLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteTexture(paletteTexture);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(shader.program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// a prop change repaints and restarts a loop that went idle
	$effect(() => {
		void config;
		wake?.();
	});
</script>

<div bind:this={container} class={['prism', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.prism {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
