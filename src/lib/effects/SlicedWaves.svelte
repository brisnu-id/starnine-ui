<script module lang="ts">
	interface Bar {
		index: number;
		/** Position along the row, in world units. */
		x: number;
		/** Depth from the camera. */
		depth: number;
		/** Screen x of the bar's centre, in px. */
		sx: number;
		/** Pixels per world unit at this depth. */
		scale: number;
	}

	interface Layout {
		bars: Bar[];
		halfBar: number;
		centerScale: number;
	}

	const TAU = Math.PI * 2;
	const MAX_RIBBONS = 6;
	const FOCAL = 1.1;
	const DISTANCE = 2.6;
	const INTRO_SECONDS = 1.5;
	const MAX_RENDER_DIM = 2560;
	const FLOATS_PER_INSTANCE = 12;

	// one instanced quad per glowing bar, drawn additively into an offscreen light buffer
	const barVertex = /* glsl */ `#version 300 es
in vec2 aCorner;
in vec4 aShape;
in vec4 aTop;
in vec4 aBottom;
uniform vec2 uView;
uniform float uAngle;
out vec2 vLocal;
out vec4 vShape;
out vec4 vTop;
out vec4 vBottom;
void main() {
  float halo = aShape.z + 5.0;
  float reachX = aShape.z + max(aTop.w * 2.5, halo * 2.0);
  float reachY = aShape.w + max(aTop.w * 2.5, halo * 2.0);
  vec2 local = aCorner * vec2(reachX, reachY);
  vLocal = local;
  vShape = aShape;
  vTop = aTop;
  vBottom = aBottom;
  float c = cos(uAngle);
  float s = sin(uAngle);
  vec2 p = aShape.xy + local - uView * 0.5;
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + uView * 0.5;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}`;

	const barFragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vLocal;
in vec4 vShape;
in vec4 vTop;
in vec4 vBottom;
uniform float uGlow;
uniform float uSlices;
uniform float uBase;
uniform float uHalfBar;
uniform float uScale;
out vec4 outColor;

float erfApprox(float x) {
  float a = x * x;
  float t = 1.0 - exp(-a * (1.2732395 + 0.147 * a) / (1.0 + 0.147 * a));
  return sign(x) * sqrt(max(t, 0.0));
}

// a box of half size h, blurred by s
float softBox(float d, float h, float s) {
  float k = 0.70710678 / max(s, 0.3);
  return 0.5 * (erfApprox((h - d) * k) + erfApprox((h + d) * k));
}

void main() {
  float blur = vTop.w;
  float body = softBox(vLocal.x, vShape.z, blur) * softBox(vLocal.y, vShape.w, blur * 1.15);
  float halo = vShape.z + 5.0;
  float glow = softBox(vLocal.x, vShape.z, halo) * softBox(vLocal.y, vShape.w, halo);
  float t = clamp(vLocal.y / max(vShape.w, 0.001) * 0.5 + 0.5, 0.0, 1.0);
  vec3 color = mix(vTop.rgb, vBottom.rgb, t);
  float v = clamp(vLocal.y / max(vShape.w, 0.001), -1.0, 1.0);
  float core = exp(-pow(vLocal.x / max(vShape.z + blur * 0.5, 0.5), 2.0) * 1.5);
  body *= (1.0 + 0.35 * core) * (1.0 - 0.35 * v * v * v * v);
  if (uSlices > 0.0) {
    float cell = vShape.z / max(uHalfBar, 0.00001) / uSlices;
    float y = (uBase - vShape.y - vLocal.y) / max(cell, 0.001);
    float f = 1.0 - abs(fract(y) - 0.5) * 2.0;
    float soft = clamp(blur / max(cell, 0.001) * 1.6, 0.04, 1.0);
    body *= smoothstep(0.28 - soft, 0.28 + soft, f);
  }
  vec3 tint = color * color / max(max(color.r, max(color.g, color.b)), 0.05);
  outColor = vec4((color * body + tint * uGlow * glow * 0.16) * vBottom.w * uScale, 1.0);
}`;

	const quadVertex = /* glsl */ `#version 300 es
in vec2 aCorner;
void main() { gl_Position = vec4(aCorner, 0.0, 1.0); }`;

	// tone-maps the light buffer to the screen
	const compositeFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uLight;
uniform vec2 uResolution;
uniform float uScale;
uniform float uExposure;
uniform float uGrain;
uniform float uTime;
uniform float uFade;
uniform float uOpacity;
uniform float uLightMode;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float smootherstep(float edge, float x) {
  float t = clamp(x / max(edge, 0.0001), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  vec3 hdr = texelFetch(uLight, ivec2(gl_FragCoord.xy), 0).rgb / uScale * uExposure;
  vec2 uv = gl_FragCoord.xy / uResolution;
  float edge = uFade * 0.5;
  float mask = smootherstep(edge, uv.x) * smootherstep(edge, 1.0 - uv.x) * smootherstep(edge, uv.y) * smootherstep(edge, 1.0 - uv.y);
  mask *= uOpacity;
  float grain = (hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) - 0.5) * uGrain;
  float peak = max(hdr.r, max(hdr.g, hdr.b));
  if (uLightMode > 0.5) {
    vec3 hue = hdr / max(peak, 0.0001);
    float tone = dot(hue, vec3(0.2126, 0.7152, 0.0722));
    vec3 color = pow(clamp(hue * min(1.0, 0.66 / max(tone, 0.001)), 0.0, 1.0), vec3(1.0 / 2.2));
    float alpha = clamp((1.0 - exp(-peak * 1.1)) * 0.85 * (1.0 + grain), 0.0, 1.0) * mask;
    outColor = vec4(color * alpha, alpha);
  } else {
    vec3 mapped = 1.0 - exp(-hdr);
    mapped = mix(mapped, vec3(1.0), smoothstep(1.1, 3.2, peak) * 0.75);
    float level = max(mapped.r, max(mapped.g, mapped.b));
    mapped = clamp(mapped + grain * (0.25 + level), 0.0, 1.0) * mask;
    outColor = vec4(mapped, max(mapped.r, max(mapped.g, mapped.b)));
  }
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	const hash = (n: number) => {
		const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
		return v - Math.floor(v);
	};

	/** 1D value noise. */
	const noise = (x: number) => {
		const i = Math.floor(x);
		const f = x - i;
		const u = f * f * (3 - 2 * f);
		return hash(i) * (1 - u) + hash(i + 1) * u;
	};

	function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	function createProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string, attributes: string[]) {
		const vs = compileShader(gl, gl.VERTEX_SHADER, vertex);
		const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragment);
		const program = gl.createProgram();
		if (!vs || !fs || !program) return null;
		gl.attachShader(program, vs);
		gl.attachShader(program, fs);
		attributes.forEach((name, index) => gl.bindAttribLocation(program, index, name));
		gl.linkProgram(program);
		gl.deleteShader(vs);
		gl.deleteShader(fs);
		if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
		gl.deleteProgram(program);
		return null;
	}

	function uniformsOf<K extends string>(gl: WebGL2RenderingContext, program: WebGLProgram, names: K[]) {
		return Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<
			K,
			WebGLUniformLocation | null
		>;
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';

	interface Props {
		/** Palette the ribbons cycle through; any CSS colour. */
		color1?: string;
		color2?: string;
		color3?: string;
		/** Waves stacked on top of each other, 1 to 6. */
		ribbons?: number;
		/** Gap between bars, in px at the focal depth. */
		spacing?: number;
		/** Bar width as a share of the gap, 0.05 to 1. */
		barWidth?: number;
		/** Thickness of a ribbon, relative to the box height. */
		ribbonHeight?: number;
		/** Vertical distance between ribbons, relative to the box height. */
		spread?: number;
		/** How high the waves swing, relative to the box height. */
		amplitude?: number;
		frequency?: number;
		speed?: number;
		/** How strongly the row recedes into depth, 0 to 1. */
		perspective?: number;
		/** How much the row bends toward the viewer, 0 to 1. */
		curve?: number;
		/** Defocus away from the focal depth, 0 to 2. */
		blur?: number;
		glow?: number;
		brightness?: number;
		/** Vertical position of the baseline, 0 (top) to 1 (bottom). */
		position?: number;
		/** In degrees. */
		rotation?: number;
		/** Cuts each bar into this many stacked slices; 0 keeps them solid. */
		slices?: number;
		/** Film grain strength. */
		grain?: number;
		/** The focus and a lift follow the cursor. */
		mouseInteraction?: boolean;
		/** Grow in on mount. */
		intro?: boolean;
		/** Soft fade at the box edges, 0 to 1. */
		fade?: number;
		opacity?: number;
		/** Draw soft light for white backgrounds. */
		lightMode?: boolean;
		paused?: boolean;
		/** Maximum device pixel ratio, capped at 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		color1 = '#a3eccb',
		color2 = '#19b378',
		color3 = '#976bfc',
		ribbons = 3,
		spacing = 28,
		barWidth = 0.5,
		ribbonHeight = 0.26,
		spread = 0.1,
		amplitude = 0.1,
		frequency = 1,
		speed = 1,
		perspective = 0.45,
		curve = 0.5,
		blur = 0.6,
		glow = 1,
		brightness = 1.25,
		position = 0.78,
		rotation = 0,
		slices = 0,
		grain = 0.08,
		mouseInteraction = true,
		intro = true,
		fade = 0,
		opacity = 1,
		lightMode = false,
		paused = false,
		dpr,
		class: className,
		style
	}: Props = $props();

	let box: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set by onMount; repaints and restarts the loop after a prop change
	let refresh: (() => void) | undefined;

	const live = $derived({
		palette: [color1, color2, color3].map(String),
		ribbons: Math.round(clamp(ribbons, 1, MAX_RIBBONS)),
		spacing: clamp(spacing, 4, 200),
		barWidth: clamp(barWidth, 0.05, 1),
		ribbonHeight: Math.max(0, ribbonHeight),
		spread: Math.max(0, spread),
		amplitude: Math.max(0, amplitude),
		frequency: Math.max(0, frequency),
		speed,
		perspective: clamp(perspective, 0, 1),
		curve: clamp(curve, 0, 1),
		blur: clamp(blur, 0, 2),
		glow: Math.max(0, glow),
		brightness: Math.max(0, brightness),
		position: clamp(position, 0, 1),
		rotation,
		slices: Math.max(0, Math.round(slices)),
		grain: Math.max(0, grain),
		mouseInteraction,
		intro,
		fade: clamp(fade, 0, 1),
		opacity: clamp(opacity, 0, 1),
		lightMode,
		paused,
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
		if (!gl) return; // no WebGL2: leave the box empty

		// without float targets the light buffer is 8-bit, so it is scaled down to leave headroom
		const floatTarget = !!gl.getExtension('EXT_color_buffer_float');
		const lightScale = floatTarget ? 1 : 0.25;
		const barProgram = createProgram(gl, barVertex, barFragment, ['aCorner', 'aShape', 'aTop', 'aBottom']);
		const compositeProgram = createProgram(gl, quadVertex, compositeFragment, ['aCorner']);
		if (!barProgram || !compositeProgram) return;
		const bar = uniformsOf(gl, barProgram, ['uView', 'uAngle', 'uGlow', 'uSlices', 'uBase', 'uHalfBar', 'uScale']);
		const composite = uniformsOf(gl, compositeProgram, [
			'uLight',
			'uResolution',
			'uScale',
			'uExposure',
			'uGrain',
			'uTime',
			'uFade',
			'uOpacity',
			'uLightMode'
		]);

		const cornerBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		const instanceBuffer = gl.createBuffer();
		const barVao = gl.createVertexArray();
		gl.bindVertexArray(barVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
		for (let attribute = 1; attribute <= 3; attribute++) {
			gl.enableVertexAttribArray(attribute);
			gl.vertexAttribPointer(attribute, 4, gl.FLOAT, false, FLOATS_PER_INSTANCE * 4, (attribute - 1) * 16);
			gl.vertexAttribDivisor(attribute, 1);
		}
		const quadBuffer = gl.createBuffer();
		const quadVao = gl.createVertexArray();
		gl.bindVertexArray(quadVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.bindVertexArray(null);

		const lightTexture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, lightTexture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		const framebuffer = gl.createFramebuffer();

		// a 2D canvas turns any CSS colour into linear rgb
		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const colorCache = new Map<string, number[]>();
		const toLinear = (value: string) => {
			let rgb = colorCache.get(value);
			if (!rgb) {
				rgb = [1, 1, 1];
				if (probe && value) {
					probe.clearRect(0, 0, 1, 1);
					probe.fillStyle = '#000000';
					probe.fillStyle = /^[0-9a-f]{3,8}$/i.test(value) ? `#${value}` : value;
					probe.fillRect(0, 0, 1, 1);
					rgb = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => Math.pow(v / 255, 2.2));
				}
				colorCache.set(value, rgb);
			}
			return rgb;
		};

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const pointer = { x: 0, y: 0, inside: false };
		const state = {
			width: 1,
			height: 1,
			targetWidth: 0,
			targetHeight: 0,
			time: 0,
			intro: live.intro && !still.matches ? 0 : 1,
			// depth the lens focuses on, sprung toward the bar under the cursor
			focus: DISTANCE,
			focusVelocity: 0,
			lift: 0,
			liftX: 0
		};
		let instances = new Float32Array(0);
		let raf = 0;
		let last = 0;
		let inView = true;
		let alive = true;

		/** Writes a colour sampled along the palette (wrapping, smoothed) into the instance buffer. */
		const sample = (palette: number[][], position: number, offset: number) => {
			const n = palette.length;
			const wrapped = ((position % n) + n) % n;
			const i = Math.floor(wrapped);
			let mix = wrapped - i;
			mix = mix * mix * (3 - 2 * mix);
			const [from, to] = [palette[i], palette[(i + 1) % n]];
			for (let c = 0; c < 3; c++) instances[offset + c] = from[c] + (to[c] - from[c]) * mix;
		};

		const sizeTarget = () => {
			if (state.targetWidth === canvas.width && state.targetHeight === canvas.height) return;
			state.targetWidth = canvas.width;
			state.targetHeight = canvas.height;
			gl.bindTexture(gl.TEXTURE_2D, lightTexture);
			if (floatTarget)
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, canvas.width, canvas.height, 0, gl.RGBA, gl.HALF_FLOAT, null);
			else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, lightTexture, 0);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		};

		/** Projects the row of bars onto the screen and drops those that fall outside it. */
		const layout = (): Layout => {
			const s = live;
			const { width: w, height: h } = state;
			const focalLength = h * FOCAL;
			const centerScale = focalLength / DISTANCE;
			const pitch = s.spacing / centerScale;
			const halfBar = pitch * s.barWidth * 0.5;
			const yaw = s.perspective * 0.66;
			const bend = s.curve * 0.6;
			const angle = (s.rotation * Math.PI) / 180;
			const span = Math.abs(Math.cos(angle)) * w * 0.5 + Math.abs(Math.sin(angle)) * h * 0.5;
			const reach = Math.ceil(((Math.max(w, h) / focalLength) * DISTANCE * 2.4) / pitch);
			const bars: Bar[] = [];
			for (let index = -reach; index <= reach; index++) {
				const x = index * pitch;
				const along = bend * Math.sin(x * 0.9 + 0.8);
				const depth = x * Math.sin(yaw) + along * Math.cos(yaw) + DISTANCE;
				if (depth < 0.45) continue;
				const scale = focalLength / depth;
				const sx = w * 0.5 + (x * Math.cos(yaw) - along * Math.sin(yaw)) * scale;
				if (Math.abs(sx - w * 0.5) > span + halfBar * scale + 80) continue;
				bars.push({ index, x, depth, sx, scale });
			}
			return { bars, halfBar, centerScale };
		};

		/** Fills the instance buffer with one entry per visible ribbon segment. */
		const fill = ({ bars, halfBar, centerScale }: Layout) => {
			const s = live;
			const { width: w, height: h, time: t } = state;
			const palette = s.palette.map(toLinear);
			const thickness = (s.ribbonHeight * h * 0.5) / centerScale;
			const separation = (s.spread * h) / centerScale;
			const swing = (s.amplitude * h) / centerScale;
			const frequency = 0.22 * s.frequency;
			const base = h * s.position;
			const blurScale = s.blur * 16;
			const sweep = 1.6 + 0.04 * (s.ribbons - 1);
			const needed = bars.length * s.ribbons * FLOATS_PER_INSTANCE;
			if (needed > instances.length) instances = new Float32Array(needed + 1200);
			let count = 0;
			for (const b of bars) {
				const halfWidth = halfBar * b.scale;
				const across = b.sx / Math.max(w, 1);
				const lift = state.lift * Math.exp(-Math.pow((b.sx - state.liftX) / Math.max(w * 0.12, 60), 2));
				const blurPx =
					(0.5 + s.blur * 0.6 + blurScale * Math.abs(state.focus / b.depth - 1)) * (s.lightMode ? 0.55 : 1);
				for (let r = 0; r < s.ribbons; r++) {
					const wave =
						0.62 * Math.sin(TAU * frequency * b.x - t * 1.6 + r * 2.1) +
						0.38 * Math.sin(TAU * frequency * 1.9 * b.x + t * 2.25 + r * 1.3);
					const centre = (r - (s.ribbons - 1) / 2) * separation + wave * swing;
					const swell = 0.5 + 0.5 * Math.sin(TAU * frequency * 0.7 * b.x + t * 1.1 + r * 2.7);
					const grow = clamp((state.intro * sweep - across - r * 0.04) / 0.6, 0, 1);
					const eased = grow * grow * (3 - 2 * grow);
					const halfHeight = thickness * (0.6 + 0.4 * swell) * eased * b.scale;
					if (halfHeight < 0.4) continue;
					const tone = r * 1.15 + b.x * 0.3 + t * 0.12;
					const o = count * FLOATS_PER_INSTANCE;
					instances[o] = b.sx;
					instances[o + 1] = base - centre * b.scale;
					instances[o + 2] = halfWidth;
					instances[o + 3] = halfHeight;
					sample(palette, tone - 0.22, o + 4);
					instances[o + 7] = blurPx;
					sample(palette, tone + 0.22, o + 8);
					instances[o + 11] =
						(0.75 + 0.25 * noise(b.index * 0.9 + r * 7.7 - t * 1.2)) * (1 + lift * 0.6) * (0.4 + 0.6 * eased);
					count++;
				}
			}
			return { count, base };
		};

		const draw = (current: Layout = layout()) => {
			const s = live;
			sizeTarget();
			const { count, base } = fill(current);
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			if (count > 0) {
				gl.enable(gl.BLEND);
				gl.blendFunc(gl.ONE, gl.ONE);
				gl.useProgram(barProgram);
				gl.uniform2f(bar.uView, state.width, state.height);
				gl.uniform1f(bar.uAngle, (s.rotation * Math.PI) / 180);
				gl.uniform1f(bar.uGlow, s.lightMode ? s.glow * 0.4 : s.glow);
				gl.uniform1f(bar.uSlices, s.slices);
				gl.uniform1f(bar.uBase, base);
				gl.uniform1f(bar.uHalfBar, current.halfBar);
				gl.uniform1f(bar.uScale, lightScale);
				gl.bindVertexArray(barVao);
				gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
				gl.bufferData(gl.ARRAY_BUFFER, instances.subarray(0, count * FLOATS_PER_INSTANCE), gl.DYNAMIC_DRAW);
				gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
				gl.disable(gl.BLEND);
			}
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(compositeProgram);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, lightTexture);
			gl.uniform1i(composite.uLight, 0);
			gl.uniform2f(composite.uResolution, canvas.width, canvas.height);
			gl.uniform1f(composite.uScale, lightScale);
			gl.uniform1f(composite.uExposure, 1.6 * s.brightness);
			gl.uniform1f(composite.uGrain, s.grain);
			gl.uniform1f(composite.uTime, state.time % 1000);
			gl.uniform1f(composite.uFade, s.fade);
			gl.uniform1f(composite.uOpacity, s.opacity);
			gl.uniform1f(composite.uLightMode, s.lightMode ? 1 : 0);
			gl.bindVertexArray(quadVao);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.bindVertexArray(null);
		};

		/** Depth of the bar closest to the cursor, which the lens should focus on. */
		const nearestDepth = (current: Layout, x: number) => {
			let best: Bar | undefined;
			for (const b of current.bars) if (!best || Math.abs(b.sx - x) < Math.abs(best.sx - x)) best = b;
			return best?.depth ?? DISTANCE;
		};

		const tick = (now: number) => {
			raf = 0;
			if (!alive || !inView || document.hidden) return;
			const s = live;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			const moving = !s.paused && !still.matches;
			if (moving) state.time += dt * s.speed;
			if (!s.intro || still.matches) state.intro = 1;
			else if (state.intro < 1) state.intro = Math.min(1, state.intro + dt / INTRO_SECONDS);

			const engaged = s.mouseInteraction && pointer.inside && !still.matches;
			const angle = (s.rotation * Math.PI) / 180;
			const localX =
				Math.cos(angle) * (pointer.x - state.width * 0.5) +
				Math.sin(angle) * (pointer.y - state.height * 0.5) +
				state.width * 0.5;
			const current = layout();
			const target = engaged ? nearestDepth(current, localX) : DISTANCE;
			state.focusVelocity += (36 * (target - state.focus) - 11 * state.focusVelocity) * dt;
			state.focus += state.focusVelocity * dt;
			state.lift += ((engaged ? 1 : 0) - state.lift) * (1 - Math.exp(-dt / (engaged ? 0.25 : 0.6)));
			state.liftX += (localX - state.liftX) * (1 - Math.exp(-dt / 0.12));

			draw(current);
			const settling =
				state.intro < 1 ||
				Math.abs(target - state.focus) > 0.001 ||
				Math.abs(state.focusVelocity) > 0.001 ||
				state.lift > 0.002 ||
				engaged;
			if (moving || settling) raf = requestAnimationFrame(tick);
			else last = 0;
		};

		const wake = () => {
			if (!raf && alive && inView && !document.hidden) raf = requestAnimationFrame(tick);
		};

		const resize = () => {
			const width = Math.max(1, box.clientWidth);
			const height = Math.max(1, box.clientHeight);
			const ratio = Math.min(live.dpr || devicePixelRatio || 1, 2);
			const longest = Math.max(width, height) * ratio;
			const capped = longest > MAX_RENDER_DIM ? (ratio * MAX_RENDER_DIM) / longest : ratio;
			state.width = width;
			state.height = height;
			canvas.width = Math.max(1, Math.round(width * capped));
			canvas.height = Math.max(1, Math.round(height * capped));
			draw();
			wake();
		};

		const onMove = (event: PointerEvent) => {
			const rect = box.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.inside = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= rect.width && pointer.y <= rect.height;
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		const onVisibility = () => {
			last = 0;
			wake();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(box);
		const intersection = new IntersectionObserver((entries) => {
			inView = entries.some((entry) => entry.isIntersecting);
			if (inView) {
				last = 0;
				wake();
			}
		});
		intersection.observe(box);
		window.addEventListener('pointermove', onMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		refresh = () => {
			if (!raf) draw();
			wake();
		};

		return () => {
			alive = false;
			cancelAnimationFrame(raf);
			refresh = undefined;
			resizeObserver.disconnect();
			intersection.disconnect();
			window.removeEventListener('pointermove', onMove);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteFramebuffer(framebuffer);
			gl.deleteTexture(lightTexture);
			gl.deleteBuffer(cornerBuffer);
			gl.deleteBuffer(instanceBuffer);
			gl.deleteBuffer(quadBuffer);
			gl.deleteVertexArray(barVao);
			gl.deleteVertexArray(quadVao);
			gl.deleteProgram(barProgram);
			gl.deleteProgram(compositeProgram);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	$effect(() => {
		void live;
		refresh?.();
	});
</script>

<div bind:this={box} class={['sliced-waves', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.sliced-waves {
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
