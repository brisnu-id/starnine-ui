<script module lang="ts">
	export type FluxLinesFlow = 'up' | 'down' | 'left' | 'right';

	type Rgb = [number, number, number];

	const MAX_COLORS = 8;
	const INTRO_SECONDS = 1.8;
	const FLOW: Record<FluxLinesFlow, [number, number]> = {
		up: [0, 1],
		down: [0, -1],
		left: [-1, 0],
		right: [1, 0]
	};

	const VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	// layered value noise with smooth interpolation, merged with a soft minimum
	const FIELD = /* glsl */ `
float hash3(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float softMin(float a, float b, float k) {
  float r = exp2(-a / k) + exp2(-b / k);
  return -k * log2(r);
}

float easeMix(float a, float b, float w) {
  return mix(a, b, (sin(w * 3.14159265 - 3.14159265 / 2.0) + 1.0) / 2.0);
}

float valueNoise(vec2 p, float s, float seed) {
  vec2 cellp = floor(p / s);
  vec2 relp = mod(p, s);
  float g1 = hash3(vec3(cellp, seed));
  float g2 = hash3(vec3(cellp.x + 1.0, cellp.y, seed));
  float g3 = hash3(vec3(cellp.x + 1.0, cellp.y + 1.0, seed));
  float g4 = hash3(vec3(cellp.x, cellp.y + 1.0, seed));
  float bx = easeMix(g1, g2, relp.x / s);
  float tx = easeMix(g4, g3, relp.x / s);
  return easeMix(bx, tx, relp.y / s);
}

float layeredNoise(vec2 p, float s, float seed) {
  float o = s / 2.0;
  float n0 = valueNoise(p, s, seed);
  float n1 = valueNoise(p + vec2(o, o), s, seed + 0.1);
  float n2 = valueNoise(p + vec2(-o, o), s, seed + 0.2);
  float n3 = valueNoise(p + vec2(o, -o), s, seed + 0.3);
  float n4 = valueNoise(p + vec2(-o, -o), s, seed + 0.4);
  return (2.0 * n0 + 1.5 * n1 + 1.25 * n2 + 1.125 * n3 + n4) / 7.0;
}
`;

	const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uScreen;
uniform float uClock;
uniform vec2 uStream;
uniform float uRate;
uniform float uZoom;
uniform float uChurn;
uniform float uMerge;
uniform float uRim;
uniform float uCrisp;
uniform float uFlicker;
uniform float uBloom;
uniform float uCore;
uniform float uMaxBand;
uniform vec3 uPalette[${MAX_COLORS}];
uniform int uPaletteSize;
uniform vec4 uPull;
uniform vec4 uTwist;
uniform float uFadeIn;
uniform float uPale;
uniform float uSolid;
uniform vec3 uBackdrop;
uniform float uAlpha;
out vec4 outColor;
${FIELD}

vec3 tintAt(float h) {
  float x = clamp(h, 0.0, 1.0) * float(uPaletteSize - 1);
  int i = int(floor(x));
  int j = min(i + 1, uPaletteSize - 1);
  return mix(uPalette[i], uPalette[j], smoothstep(0.0, 1.0, x - float(i)));
}

void main() {
  float ref = 700.0 / max(uZoom, 0.05);
  vec2 frag = gl_FragCoord.xy;
  vec2 toPull = (frag - uPull.xy) / uScreen.y;
  float strength = uPull.z * exp(-dot(toPull, toPull) / (uPull.w * uPull.w));
  if (strength > 0.001) {
    float angle = strength * 0.55;
    float c = cos(angle);
    float s = sin(angle);
    frag = uPull.xy + mat2(c, s, -s, c) * (frag - uPull.xy);
  }
  if (uTwist.w > 0.0) {
    vec2 d = frag - uTwist.xy;
    float reach = uTwist.z;
    float angle = uTwist.w * exp(-dot(d, d) / (reach * reach));
    float c = cos(angle);
    float s = sin(angle);
    frag = uTwist.xy + mat2(c, s, -s, c) * d;
  }
  vec2 p = frag / uScreen.y * ref;

  float spd = 200.0 * uRate;
  float t = uClock;
  vec2 dir = uStream;
  vec2 perp = vec2(-dir.y, dir.x);
  float warpA = valueNoise(p + perp * (t * spd), 60.0, 10.0) * 50.0 * uChurn;
  float warpB = valueNoise(p - perp * (t * spd), 120.0, 15.0) * 100.0 * uChurn;
  float ridgeA = layeredNoise(p + warpA + dir * (t * spd * 0.5), 40.0, 1.0);
  float ridgeB = layeredNoise(p + warpB - dir * (t * spd * 0.5), 40.0, 0.0);
  float field = softMin(ridgeA, ridgeB, max(uMerge, 0.001));

  float slope = length(vec2(dFdx(field), dFdy(field)));
  float gap = abs(field - 0.4);
  float pixels = gap / max(slope, 1e-6);
  float bandHalf = max(uRim, 0.001) * 0.5;
  float offBand = max(gap / bandHalf, pixels / uMaxBand);
  float band = 5.0 * uRim * (1.0 - offBand);
  float reveal = smoothstep(0.2, 0.85, strength);
  float shimmer = valueNoise(p + dir * (t * spd * 0.5), 60.0, 12.0) * uFlicker * (1.0 - reveal * 0.75);
  float bandLit = clamp(band - shimmer, 0.0, 1.0);
  float glow = pow(bandLit, uCrisp) * uBloom * (1.0 + reveal * 0.25);
  float core = uCore > 0.0 ? smoothstep(uCore + 0.75, uCore - 0.75, pixels) * max(smoothstep(0.08, 0.6, glow), reveal) : 0.0;
  float shine = clamp(glow, 0.0, 1.0);
  float energy = max(shine * shine, core * 0.85) * uFadeIn;

  float h = clamp(0.5 + (ridgeA - ridgeB) * 0.8, 0.0, 1.0);
  vec3 tint = tintAt(h);

  if (uPale > 0.5) {
    float chroma = max(tint.r, max(tint.g, tint.b)) - min(tint.r, min(tint.g, tint.b));
    vec3 ink = mix(vec3(0.07, 0.07, 0.08), tint * 0.55, clamp(chroma * 1.6, 0.0, 1.0));
    float cover = energy * uAlpha;
    outColor = uSolid > 0.5 ? vec4(mix(uBackdrop, ink, cover), 1.0) : vec4(ink * cover, cover);
    return;
  }

  vec3 light = tint * energy * uAlpha;
  outColor = uSolid > 0.5 ? vec4(uBackdrop + light, 1.0) : vec4(light, max(light.r, max(light.g, light.b)));
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function buildShader(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	function buildProgram(gl: WebGL2RenderingContext) {
		const vertex = buildShader(gl, gl.VERTEX_SHADER, VERTEX);
		const fragment = buildShader(gl, gl.FRAGMENT_SHADER, FRAGMENT);
		const program = gl.createProgram();
		if (!vertex || !fragment || !program) return null;
		gl.attachShader(program, vertex);
		gl.attachShader(program, fragment);
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		gl.deleteShader(vertex);
		gl.deleteShader(fragment);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'style'> {
		/** Up to eight colours, blended along the lines; any CSS colour. */
		colors?: string[];
		speed?: number;
		/** Zoom; higher makes the pattern bigger. */
		scale?: number;
		turbulence?: number;
		/** How softly the two noise layers merge; low gives sharper folds. */
		fluidity?: number;
		/** Width of the glowing rim around each line. */
		rimWidth?: number;
		sharpness?: number;
		/** How strongly the lines flicker. */
		shimmer?: number;
		glow?: number;
		/** Width of the bright core, in px; 0 hides it. */
		lineWidth?: number;
		flowDirection?: FluxLinesFlow;
		opacity?: number;
		/** Let the cursor act as a magnet that reveals and curls the lines. */
		mouseInteraction?: boolean;
		mouseStrength?: number;
		/** Size of the magnet, as a share of the view height. */
		mouseRadius?: number;
		/** Seconds the magnet takes to follow the cursor; 0 follows at once. */
		mouseDampening?: number;
		/** Twist the lines around every click. */
		clickSwirl?: boolean;
		/** Fade the lines in when first shown. */
		intro?: boolean;
		/** Draw ink on a light page instead of light on a dark one. */
		lightMode?: boolean;
		/** Leave the background see-through; off paints `backgroundColor` underneath. */
		transparent?: boolean;
		backgroundColor?: string;
		paused?: boolean;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
		/** CSS mix-blend-mode of the whole box. */
		mixBlendMode?: string;
		class?: string;
		style?: string;
	}

	let {
		colors = ['#3dca8f', '#d0f6e4', '#976bfc'],
		speed = 0.5,
		scale = 1.6,
		turbulence = 1,
		fluidity = 0.1,
		rimWidth = 0.2,
		sharpness = 2.5,
		shimmer = 1.5,
		glow = 2,
		lineWidth = 1,
		flowDirection = 'down',
		opacity = 1,
		mouseInteraction = true,
		mouseStrength = 1,
		mouseRadius = 0.35,
		mouseDampening = 0.15,
		clickSwirl = true,
		intro = true,
		lightMode = false,
		transparent = true,
		backgroundColor,
		paused = false,
		dpr,
		mixBlendMode,
		class: className,
		style,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set while mounted, so a prop change can redraw and restart the loop
	let refresh: (() => void) | undefined;

	// props with their limits applied, read live by the render loop
	const config = $derived({
		colors: Array.isArray(colors) && colors.length ? colors.slice(0, MAX_COLORS) : ['#ffffff'],
		scale: Math.max(0.05, scale),
		fluidity: Math.max(0.001, fluidity),
		rimWidth: Math.max(0.001, rimWidth),
		sharpness: Math.max(0.1, sharpness),
		shimmer: Math.max(0, shimmer),
		glow: Math.max(0, glow),
		lineWidth: Math.max(0, lineWidth),
		flow: FLOW[flowDirection] ?? FLOW.down,
		opacity: clamp(opacity, 0, 1),
		mouseStrength: Math.max(0, mouseStrength),
		mouseRadius: Math.max(0.01, mouseRadius),
		mouseDampening: Math.max(0, mouseDampening)
	});

	const boxStyle = $derived(
		mixBlendMode ? [style, `mix-blend-mode: ${mixBlendMode}`].filter(Boolean).join('; ') : style
	);

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		if (!gl) return; // no WebGL: leave the box empty
		const shader = buildProgram(gl);
		if (!shader) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		const u = shader.uniforms;

		const buffer = gl.createBuffer();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		// one oversized triangle covers the screen
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		// any CSS colour, resolved through a 1px 2D canvas
		const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const colorCache = new Map<string, Rgb>();
		const toRgb = (value: string | undefined, backup: Rgb): Rgb => {
			if (!value || !swatch) return backup;
			let rgb = colorCache.get(value);
			if (!rgb) {
				swatch.clearRect(0, 0, 1, 1);
				swatch.fillStyle = '#000000';
				swatch.fillStyle = value;
				swatch.fillRect(0, 0, 1, 1);
				const [r, g, b] = swatch.getImageData(0, 0, 1, 1).data;
				rgb = [r / 255, g / 255, b / 255];
				colorCache.set(value, rgb);
			}
			return rgb;
		};
		const palette = new Float32Array(MAX_COLORS * 3);

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const pointer = { x: 0, y: 0, inside: false };
		const magnet = { x: 0, y: 0, active: 0 };
		// seconds since the last click; the twist is alive for the first 6
		const swirl = { x: 0, y: 0, age: 10 };
		let time = 0;
		let reveal = intro && !still.matches ? 0 : 1;
		let raf = 0;
		let last = 0;
		let visible = true;

		const render = () => {
			const s = config;
			const ratio = canvas.width / Math.max(1, container.clientWidth);
			s.colors.forEach((value, i) => palette.set(toRgb(value, [1, 1, 1]), i * 3));
			const age = swirl.age;
			const twist = 1.9 * Math.min(1, age / 0.23) * Math.exp(-Math.max(0, age - 0.23) * 1.1);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(shader.program);
			gl.bindVertexArray(vao);
			gl.uniform2f(u.uScreen, canvas.width, canvas.height);
			gl.uniform1f(u.uClock, time);
			gl.uniform2f(u.uStream, s.flow[0], s.flow[1]);
			gl.uniform1f(u.uRate, speed);
			gl.uniform1f(u.uZoom, s.scale);
			gl.uniform1f(u.uChurn, turbulence);
			gl.uniform1f(u.uMerge, s.fluidity);
			gl.uniform1f(u.uRim, s.rimWidth);
			gl.uniform1f(u.uCrisp, s.sharpness);
			gl.uniform1f(u.uFlicker, s.shimmer);
			gl.uniform1f(u.uBloom, s.glow);
			gl.uniform1f(u.uCore, s.lineWidth * ratio * 0.5);
			gl.uniform1f(u.uMaxBand, 28 * ratio);
			gl.uniform3fv(u.uPalette, palette);
			gl.uniform1i(u.uPaletteSize, s.colors.length);
			gl.uniform4f(u.uPull, magnet.x, magnet.y, magnet.active * s.mouseStrength, s.mouseRadius);
			gl.uniform4f(
				u.uTwist,
				swirl.x,
				swirl.y,
				canvas.height * 0.22 * (1 + age * 0.5),
				age < 6 ? twist : 0
			);
			gl.uniform1f(u.uFadeIn, reveal * reveal * (3 - 2 * reveal));
			gl.uniform1f(u.uPale, lightMode ? 1 : 0);
			gl.uniform1f(u.uSolid, transparent ? 0 : 1);
			gl.uniform3fv(
				u.uBackdrop,
				toRgb(backgroundColor, lightMode ? [1, 1, 1] : [0.039, 0.039, 0.039])
			);
			gl.uniform1f(u.uAlpha, s.opacity);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const frame = (now: number) => {
			raf = 0;
			if (!visible || document.hidden) return;
			const s = config;
			const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
			last = now;
			const moving = !paused && !still.matches;
			if (moving) time += dt;
			swirl.age += dt;
			reveal = intro && !still.matches ? Math.min(1, reveal + dt / INTRO_SECONDS) : 1;

			// the magnet follows the cursor and fades in and out with it
			const engaged = mouseInteraction && pointer.inside;
			const follow = s.mouseDampening > 0 ? 1 - Math.exp(-dt / s.mouseDampening) : 1;
			if (engaged) {
				magnet.x += (pointer.x - magnet.x) * follow;
				magnet.y += (pointer.y - magnet.y) * follow;
			}
			const goal = engaged ? 1 : 0;
			magnet.active += (goal - magnet.active) * (1 - Math.exp(-dt / 0.3));
			if (Math.abs(goal - magnet.active) < 0.001) magnet.active = goal;

			render();
			if (moving || magnet.active !== goal || reveal < 1 || swirl.age < 6)
				raf = requestAnimationFrame(frame);
			else last = 0;
		};

		const wake = () => {
			if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
		};

		const resize = () => {
			const width = Math.max(1, container.clientWidth);
			const height = Math.max(1, container.clientHeight);
			const ratio = Math.min(dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(width * ratio));
			canvas.height = Math.max(1, Math.round(height * ratio));
			render();
			wake();
		};

		// the shader works in canvas pixels with y pointing up
		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			const ratio = canvas.width / Math.max(1, rect.width);
			pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
			pointer.x = x * ratio;
			pointer.y = (rect.height - y) * ratio;
		};

		const onPointerMove = (event: PointerEvent) => {
			const wasInside = pointer.inside;
			locate(event);
			// a fresh entry starts the magnet under the cursor instead of sliding in
			if (pointer.inside && !wasInside && magnet.active < 0.05) {
				magnet.x = pointer.x;
				magnet.y = pointer.y;
			}
			wake();
		};

		const onPointerDown = (event: PointerEvent) => {
			onPointerMove(event);
			if (!pointer.inside || !clickSwirl || still.matches) return;
			swirl.x = pointer.x;
			swirl.y = pointer.y;
			swirl.age = 0;
			wake();
		};

		// touch has no hover: let go of the magnet when the finger lifts
		const onPointerUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};

		const onPointerLeave = () => {
			pointer.inside = false;
		};

		const onVisibility = () => {
			last = 0;
			wake();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				last = 0;
				wake();
			}
		});
		intersection.observe(container);
		addEventListener('pointermove', onPointerMove, { passive: true });
		addEventListener('pointerdown', onPointerDown, { passive: true });
		addEventListener('pointerup', onPointerUp, { passive: true });
		addEventListener('pointercancel', onPointerUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onPointerLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		let lastDpr = dpr;
		refresh = () => {
			if (dpr !== lastDpr) {
				lastDpr = dpr;
				resize();
				return;
			}
			if (!raf) render();
			wake();
		};

		return () => {
			refresh = undefined;
			cancelAnimationFrame(raf);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onPointerMove);
			removeEventListener('pointerdown', onPointerDown);
			removeEventListener('pointerup', onPointerUp);
			removeEventListener('pointercancel', onPointerUp);
			document.documentElement.removeEventListener('pointerleave', onPointerLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteProgram(shader.program);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// any prop change redraws and restarts the loop, which sleeps while paused or under reduced motion
	$effect(() => {
		void [
			config,
			speed,
			turbulence,
			lightMode,
			transparent,
			backgroundColor,
			paused,
			mouseInteraction,
			clickSwirl,
			dpr
		];
		refresh?.();
	});
</script>

<div bind:this={container} class={['flux-lines', className]} style={boxStyle} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.flux-lines {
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
