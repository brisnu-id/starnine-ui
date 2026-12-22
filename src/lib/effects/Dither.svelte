<script module lang="ts">
	export type DitherColor = string | [number, number, number];
	export type DitherMode =
		| 'bayer'
		| 'bayer4'
		| 'bayer2'
		| 'halftone'
		| 'lines'
		| 'crosshatch'
		| 'noise'
		| 'none';
	export type DitherMouseEffect = 'erase' | 'reveal' | 'ripple';

	const MODES: DitherMode[] = ['bayer', 'bayer4', 'bayer2', 'halftone', 'lines', 'crosshatch', 'noise', 'none'];
	const EFFECTS: DitherMouseEffect[] = ['erase', 'reveal', 'ripple'];
	const MAX_TRAIL = 16;
	const MAX_RIPPLES = 4;
	const MAX_PALETTE = 8;
	const INTRO_SECONDS = 1.8;
	const RIPPLE_SECONDS = 1.6;

	const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	// pass 1: the wave value of every cell, 16 bits packed into red and green
	const waveFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uResolution;
uniform float uCell;
uniform float uTime;
uniform float uWaveSpeed;
uniform float uWaveFrequency;
uniform float uWaveAmplitude;
uniform float uScale;
uniform float uContrast;
uniform float uBrightness;
uniform int uEffect;
uniform float uRadius;
uniform float uStrength;
uniform vec3 uTrail[${MAX_TRAIL}];
uniform int uTrailCount;
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform int uRippleCount;
uniform float uIntro;
uniform float uReach;
out vec4 outColor;

vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
vec2 fade(vec2 t) { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }

float cnoise(vec2 P) {
  vec4 Pi = mod289(floor(P.xyxy) + vec4(0.0, 0.0, 1.0, 1.0));
  vec4 Pf = fract(P.xyxy) - vec4(0.0, 0.0, 1.0, 1.0);
  vec4 i = permute(permute(Pi.xzxz) + Pi.yyww);
  vec4 gx = fract(i * (1.0 / 41.0)) * 2.0 - 1.0;
  vec4 gy = abs(gx) - 0.5;
  gx = gx - floor(gx + 0.5);
  vec2 g00 = vec2(gx.x, gy.x);
  vec2 g10 = vec2(gx.y, gy.y);
  vec2 g01 = vec2(gx.z, gy.z);
  vec2 g11 = vec2(gx.w, gy.w);
  vec4 norm = taylorInvSqrt(vec4(dot(g00, g00), dot(g01, g01), dot(g10, g10), dot(g11, g11)));
  g00 *= norm.x;
  g01 *= norm.y;
  g10 *= norm.z;
  g11 *= norm.w;
  float n00 = dot(g00, vec2(Pf.x, Pf.y));
  float n10 = dot(g10, vec2(Pf.z, Pf.y));
  float n01 = dot(g01, vec2(Pf.x, Pf.w));
  float n11 = dot(g11, vec2(Pf.z, Pf.w));
  vec2 f = fade(Pf.xy);
  vec2 nx = mix(vec2(n00, n01), vec2(n10, n11), f.x);
  return 2.3 * mix(nx.x, nx.y, f.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 1.0;
  for (int i = 0; i < 4; i++) {
    value += amp * abs(cnoise(p));
    p *= uWaveFrequency;
    amp *= uWaveAmplitude;
  }
  return value;
}

float pattern(vec2 p) {
  return fbm(p + fbm(p - uTime * uWaveSpeed));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5) * uCell / uResolution - 0.5;
  uv.x *= uResolution.x / uResolution.y;

  float touch = 0.0;
  for (int i = 0; i < ${MAX_TRAIL}; i++) {
    if (i >= uTrailCount) break;
    vec3 point = uTrail[i];
    float reach = uRadius * mix(0.55, 1.0, point.z);
    touch = max(touch, point.z * (1.0 - smoothstep(0.0, reach, length(uv - point.xy))));
  }

  vec2 warp = vec2(0.0);
  float ring = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    if (i >= uRippleCount) break;
    vec4 ripple = uRipples[i];
    vec2 delta = uv - ripple.xy;
    float dist = length(delta);
    float life = clamp(ripple.z / ${RIPPLE_SECONDS.toFixed(2)}, 0.0, 1.0);
    float wave = exp(-pow((dist - ripple.z * 0.9) / 0.07, 2.0)) * (1.0 - life) * (1.0 - life) * ripple.w;
    warp += (dist > 0.0001 ? delta / dist : vec2(0.0)) * wave * 0.035;
    ring += wave;
  }

  if (uEffect == 2 && touch > 0.0) {
    vec2 delta = uv - uTrail[0].xy;
    float dist = length(delta);
    warp += (dist > 0.0001 ? delta / dist : vec2(0.0)) * sin(dist / max(uRadius, 0.001) * 16.0 - uTime * 7.0) * 0.04 * touch * uStrength;
  }

  float f = pattern((uv + warp) / uScale);
  if (uEffect == 0) f -= 0.5 * touch * uStrength;
  if (uEffect == 1) f += 0.5 * touch * uStrength;
  f += ring * 0.55;
  f = (f - 0.5) * uContrast + 0.5 + uBrightness;
  float show = clamp((uIntro * uReach - length(uv)) / 0.45, 0.0, 1.0);
  float v = clamp(f, 0.0, 1.0) * show * show * (3.0 - 2.0 * show);
  outColor = vec4(floor(v * 255.0) / 255.0, fract(v * 255.0), 0.0, 1.0);
}`;

	// pass 2: every device pixel thresholds its cell's value against the chosen pattern
	const ditherFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uField;
uniform ivec2 uFieldSize;
uniform float uCellDevice;
uniform int uMode;
uniform float uColorNum;
uniform vec3 uWave;
uniform vec3 uBackground;
uniform vec3 uPalette[${MAX_PALETTE}];
uniform int uPaletteCount;
uniform bool uTransparent;
out vec4 outColor;

const float bayer8[64] = float[64](
  0.0, 48.0, 12.0, 60.0, 3.0, 51.0, 15.0, 63.0,
  32.0, 16.0, 44.0, 28.0, 35.0, 19.0, 47.0, 31.0,
  8.0, 56.0, 4.0, 52.0, 11.0, 59.0, 7.0, 55.0,
  40.0, 24.0, 36.0, 20.0, 43.0, 27.0, 39.0, 23.0,
  2.0, 50.0, 14.0, 62.0, 1.0, 49.0, 13.0, 61.0,
  34.0, 18.0, 46.0, 30.0, 33.0, 17.0, 45.0, 29.0,
  10.0, 58.0, 6.0, 54.0, 9.0, 57.0, 5.0, 53.0,
  42.0, 26.0, 38.0, 22.0, 41.0, 25.0, 37.0, 21.0
);
const float bayer4[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
const float bayer2[4] = float[4](0.0, 2.0, 3.0, 1.0);

float threshold(vec2 cell) {
  if (uMode == 1) {
    ivec2 c = ivec2(mod(cell, 4.0));
    return bayer4[c.y * 4 + c.x] / 16.0;
  }
  if (uMode == 2) {
    ivec2 c = ivec2(mod(cell, 2.0));
    return bayer2[c.y * 2 + c.x] / 4.0;
  }
  if (uMode == 3) {
    vec2 r = vec2(cell.x + cell.y, cell.x - cell.y) * 0.70710678 / 4.0;
    return clamp(length(fract(r) - 0.5) * 1.41421356, 0.0, 0.999);
  }
  if (uMode == 4) return abs(fract(cell.y / 4.0) - 0.5) * 2.0 * 0.999;
  if (uMode == 5) {
    float a = abs(fract((cell.x + cell.y) / 6.0) - 0.5) * 2.0;
    float b = abs(fract((cell.x - cell.y) / 6.0) - 0.5) * 2.0;
    return min(a, b) * 0.999;
  }
  if (uMode == 6) return fract(52.9829189 * fract(dot(cell, vec2(0.06711056, 0.00583715))));
  if (uMode == 7) return 0.25;
  ivec2 c = ivec2(mod(cell, 8.0));
  return bayer8[c.y * 8 + c.x] / 64.0;
}

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// darkens the low end so dim areas break into sparse dots instead of a flat tint
float crush(float v) {
  return clamp(v - mix(0.2, 0.0, smoothstep(0.45, 0.8, v)), 0.0, 1.0);
}

void main() {
  vec2 cell = floor(gl_FragCoord.xy / uCellDevice);
  vec4 packed = texelFetch(uField, clamp(ivec2(cell), ivec2(0), uFieldSize - 1), 0);
  float f = packed.r + packed.g / 255.0;
  float t = threshold(cell) - 0.25;

  if (uPaletteCount > 1) {
    float n = float(uPaletteCount) - 1.0;
    int index = int(floor(crush(f + t / n) * n + 0.5));
    outColor = vec4(toSrgb(uPalette[index]), 1.0);
    return;
  }

  float levels = max(uColorNum, 1.01) - 1.0;
  if (uTransparent) {
    float a = floor(crush(f + t / levels) * levels + 0.5) / levels;
    outColor = vec4(toSrgb(uWave) * a, a);
    return;
  }

  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  float base = dot(uBackground, luma);
  vec3 offset = (uWave - vec3(base)) * f + t / levels;
  offset -= mix(0.2, 0.0, smoothstep(0.45, 0.8, dot(uBackground + offset, luma)));
  bool rising = dot(uWave, luma) >= base;
  float lower = rising ? 0.0 : -max(uBackground.r, max(uBackground.g, uBackground.b));
  float upper = rising ? 1.0 - min(uBackground.r, min(uBackground.g, uBackground.b)) : 0.0;
  offset = floor(clamp(offset, lower, upper) * levels + 0.5) / levels;
  outColor = vec4(toSrgb(uBackground + offset), 1.0);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const toLinear = (value: number) =>
		value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);

	function link(gl: WebGL2RenderingContext, fragment: string) {
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)!.name;
			uniforms[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		waveSpeed?: number;
		/** Detail added by each noise octave. */
		waveFrequency?: number;
		/** Weight of each next noise octave. */
		waveAmplitude?: number;
		/** Any CSS colour, or linear red, green and blue from 0 to 1. */
		waveColor?: DitherColor;
		/** Like waveColor, or 'transparent'. */
		backgroundColor?: DitherColor;
		/** Tones between background and wave, 2 or more. */
		colorNum?: number;
		/** Size of a dither cell, in CSS px. */
		pixelSize?: number;
		/** Hold the waves still. */
		disableAnimation?: boolean;
		enableMouseInteraction?: boolean;
		/** Reach of the pointer, as a share of the height. */
		mouseRadius?: number;
		ditherMode?: DitherMode;
		/** Up to 8 CSS colours from dark to light; replaces waveColor, backgroundColor and colorNum. */
		palette?: string[];
		/** Zoom of the waves; higher is bigger. */
		scale?: number;
		contrast?: number;
		brightness?: number;
		mouseEffect?: DitherMouseEffect;
		mouseStrength?: number;
		/** How long the pointer's trail lingers, 0 to 1. */
		trail?: number;
		/** Send a ripple out from each click. */
		clickRipple?: boolean;
		/** Grow the waves out from the centre on mount. */
		intro?: boolean;
		/** Pixel ratio cap; the screen's, up to 2, when left out. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		waveSpeed = 0.05,
		waveFrequency = 3,
		waveAmplitude = 0.3,
		waveColor = '#3dca8f',
		backgroundColor = '#0a0a0a',
		colorNum = 4,
		pixelSize = 2,
		disableAnimation = false,
		enableMouseInteraction = true,
		mouseRadius = 1,
		ditherMode = 'bayer',
		palette,
		scale = 1,
		contrast = 1,
		brightness = 0,
		mouseEffect = 'erase',
		mouseStrength = 1,
		trail = 0.5,
		clickRipple = true,
		intro = true,
		dpr,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let wake: (() => void) | undefined;

	const cellSize = $derived(Math.max(1, pixelSize));
	const colours = $derived(Array.isArray(palette) ? palette.filter(Boolean).slice(0, MAX_PALETTE) : []);

	$effect(() => {
		const gl = canvas.getContext('webgl2', {
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		if (!gl) return; // no WebGL2: leave the box empty
		const wave = link(gl, waveFragment);
		const dither = link(gl, ditherFragment);
		if (!wave || !dither) return;

		const buffer = gl.createBuffer();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		// one texel per dither cell holds the wave value
		const field = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, field);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		const framebuffer = gl.createFramebuffer();

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const parsed = new Map<string, number[]>();
		const toColor = (value: DitherColor) => {
			if (Array.isArray(value)) return [0, 1, 2].map((i) => clamp(Number(value[i]) || 0, 0, 1));
			let rgb = parsed.get(value);
			if (rgb) return rgb;
			rgb = [0, 0, 0];
			if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#000000';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				rgb = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((c) => toLinear(c / 255));
			}
			parsed.set(value, rgb);
			return rgb;
		};

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { width: 1, height: 1, dpr: 0, ratio: 1, cell: 1, cols: 1, rows: 1, visible: true };
		const pointer = { x: 0, y: 0, inside: false, set: false };
		const trailPoints: { x: number; y: number; weight: number }[] = [];
		const ripples: { x: number; y: number; age: number }[] = [];
		const trailData = new Float32Array(MAX_TRAIL * 3);
		const rippleData = new Float32Array(MAX_RIPPLES * 4);
		const paletteData = new Float32Array(MAX_PALETTE * 3);
		const state = { time: 0, hx: 0, hy: 0, presence: 0, reveal: untrack(() => intro) && !still ? 0 : 1 };
		let frame = 0;
		let last = 0;

		const allocate = () => {
			view.cell = Math.max(1, Math.round(cellSize * view.ratio));
			view.cols = Math.max(1, Math.ceil(canvas.width / view.cell));
			view.rows = Math.max(1, Math.ceil(canvas.height / view.cell));
			gl.bindTexture(gl.TEXTURE_2D, field);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, view.cols, view.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, field, 0);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		};

		/** Pointer position in the shader's space: centred, height 1, y up. */
		const toUv = (x: number, y: number) => [
			(x / view.width - 0.5) * (view.width / view.height),
			0.5 - y / view.height
		];

		/** Sizes the canvas to the box at the wanted pixel ratio. */
		const fit = () => {
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			view.dpr = Math.min(dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * view.dpr));
			canvas.height = Math.max(1, Math.round(view.height * view.dpr));
			view.ratio = canvas.width / view.width;
			allocate();
		};

		const render = () => {
			if (Math.min(dpr || devicePixelRatio || 1, 2) !== view.dpr) fit();
			else if (Math.max(1, Math.round(cellSize * view.ratio)) !== view.cell) allocate();
			let trailCount = 0;
			for (const point of trailPoints) {
				if (trailCount >= MAX_TRAIL) break;
				if (point.weight <= 0.01) continue;
				trailData.set([point.x, point.y, point.weight], trailCount++ * 3);
			}
			let rippleCount = 0;
			for (let i = ripples.length - 1; i >= 0 && rippleCount < MAX_RIPPLES; i--) {
				rippleData.set([ripples[i].x, ripples[i].y, ripples[i].age, 1], rippleCount++ * 4);
			}
			const reveal = intro && !still ? state.reveal * state.reveal * (3 - 2 * state.reveal) : 1;

			gl.bindVertexArray(vao);
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.viewport(0, 0, view.cols, view.rows);
			gl.useProgram(wave.program);
			const w = wave.uniforms;
			gl.uniform2f(w.uResolution, view.width, view.height);
			gl.uniform1f(w.uCell, view.cell / view.ratio);
			gl.uniform1f(w.uTime, state.time);
			gl.uniform1f(w.uWaveSpeed, waveSpeed);
			gl.uniform1f(w.uWaveFrequency, waveFrequency);
			gl.uniform1f(w.uWaveAmplitude, waveAmplitude);
			gl.uniform1f(w.uScale, Math.max(0.05, scale));
			gl.uniform1f(w.uContrast, contrast);
			gl.uniform1f(w.uBrightness, brightness);
			gl.uniform1i(w.uEffect, Math.max(0, EFFECTS.indexOf(mouseEffect)));
			gl.uniform1f(w.uRadius, Math.max(0.001, mouseRadius));
			gl.uniform1f(w.uStrength, Math.max(0, mouseStrength));
			gl.uniform3fv(w.uTrail, trailData);
			gl.uniform1i(w.uTrailCount, trailCount);
			gl.uniform4fv(w.uRipples, rippleData);
			gl.uniform1i(w.uRippleCount, rippleCount);
			gl.uniform1f(w.uIntro, reveal);
			gl.uniform1f(w.uReach, 0.5 * Math.hypot(view.width / view.height, 1) + 0.45);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(dither.program);
			const d = dither.uniforms;
			const transparent = backgroundColor === 'transparent';
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, field);
			gl.uniform1i(d.uField, 0);
			gl.uniform2i(d.uFieldSize, view.cols, view.rows);
			gl.uniform1f(d.uCellDevice, view.cell);
			gl.uniform1i(d.uMode, Math.max(0, MODES.indexOf(ditherMode)));
			gl.uniform1f(d.uColorNum, Math.max(2, colorNum));
			gl.uniform3fv(d.uWave, toColor(waveColor));
			gl.uniform3fv(d.uBackground, transparent ? [0, 0, 0] : toColor(backgroundColor));
			gl.uniform1i(d.uTransparent, transparent ? 1 : 0);
			colours.forEach((value, index) => paletteData.set(toColor(value), index * 3));
			gl.uniform3fv(d.uPalette, paletteData);
			gl.uniform1i(d.uPaletteCount, colours.length);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		/** Eases the pointer, ages its trail and the ripples. */
		const advance = (dt: number) => {
			const engaged = enableMouseInteraction && pointer.inside && !still;
			state.presence += ((engaged ? 1 : 0) - state.presence) * (1 - Math.exp(-dt / (engaged ? 0.12 : 0.35)));
			if (pointer.set) {
				const [tx, ty] = toUv(pointer.x, pointer.y);
				const moved = Math.hypot(tx - state.hx, ty - state.hy);
				const follow = 1 - Math.exp(-dt / 0.06);
				state.hx += (tx - state.hx) * follow;
				state.hy += (ty - state.hy) * follow;
				const linger = clamp(trail, 0, 1);
				const decay = Math.exp(-dt / (0.08 + linger * 0.7));
				for (const point of trailPoints) point.weight *= decay;
				const head = trailPoints[0];
				if (!head || Math.hypot(head.x - state.hx, head.y - state.hy) > 0.012 || moved > 0.012) {
					trailPoints.unshift({ x: state.hx, y: state.hy, weight: state.presence });
				} else {
					Object.assign(head, { x: state.hx, y: state.hy, weight: state.presence });
				}
				if (linger <= 0.001) trailPoints.length = Math.min(trailPoints.length, 1);
				while (
					trailPoints.length > MAX_TRAIL ||
					(trailPoints.length > 1 && trailPoints[trailPoints.length - 1].weight < 0.01)
				) {
					trailPoints.pop();
				}
			}
			for (let i = ripples.length - 1; i >= 0; i--) {
				ripples[i].age += dt;
				if (ripples[i].age >= RIPPLE_SECONDS) ripples.splice(i, 1);
			}
			if (!intro || still) state.reveal = 1;
			else if (state.reveal < 1) state.reveal = Math.min(1, state.reveal + dt / INTRO_SECONDS);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!view.visible || document.hidden) return;
			const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
			last = now;
			if (!disableAnimation && !still) state.time += dt;
			advance(dt);
			render();
			const busy =
				!disableAnimation ||
				state.reveal < 1 ||
				ripples.length > 0 ||
				state.presence > 0.002 ||
				trailPoints.some((point) => point.weight > 0.01);
			// with reduced motion one frame is drawn and held
			if (busy && !still) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		wake = () => {
			if (!frame && view.visible && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const resize = () => {
			fit();
			render();
			wake?.();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.inside =
				pointer.x >= 0 && pointer.y >= 0 && pointer.x <= rect.width && pointer.y <= rect.height;
			if (pointer.inside && !pointer.set) {
				[state.hx, state.hy] = toUv(pointer.x, pointer.y);
				pointer.set = true;
			}
		};

		// listen on the window so content laid over the waves does not block the pointer
		const onMove = (event: PointerEvent) => {
			locate(event);
			wake?.();
		};
		const onDown = (event: PointerEvent) => {
			locate(event);
			if (!pointer.inside || !clickRipple || still) return;
			const [x, y] = toUv(pointer.x, pointer.y);
			ripples.push({ x, y, age: 0 });
			if (ripples.length > MAX_RIPPLES) ripples.shift();
			wake?.();
		};
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};
		const onLeave = () => {
			pointer.inside = false;
		};
		const onVisibility = () => {
			last = 0;
			wake?.();
		};

		const sizes = new ResizeObserver(resize);
		sizes.observe(container);
		const seen = new IntersectionObserver((entries) => {
			view.visible = entries.some((entry) => entry.isIntersecting);
			if (view.visible) onVisibility();
		});
		seen.observe(container);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('pointercancel', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		untrack(resize);

		return () => {
			cancelAnimationFrame(frame);
			wake = undefined;
			sizes.disconnect();
			seen.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteProgram(wave.program);
			gl.deleteProgram(dither.program);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.deleteTexture(field);
			gl.deleteFramebuffer(framebuffer);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// the loop sleeps once the waves settle; any prop change draws again
	$effect(() => {
		void [waveSpeed, waveFrequency, waveAmplitude, waveColor, backgroundColor, colorNum, cellSize];
		void [disableAnimation, enableMouseInteraction, mouseRadius, ditherMode, colours, scale];
		void [contrast, brightness, mouseEffect, mouseStrength, trail, clickRipple, intro, dpr];
		untrack(() => wake?.());
	});
</script>

<div bind:this={container} class={['dither', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.dither {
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
