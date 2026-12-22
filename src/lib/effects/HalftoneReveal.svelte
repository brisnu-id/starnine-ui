<script module lang="ts">
	export type HalftoneRevealMode = 'mono' | 'duotone' | 'color';
	export type HalftoneRevealShape = 'dot' | 'ellipse' | 'square' | 'diamond' | 'line' | 'cross';

	type Uniforms = Record<string, WebGLUniformLocation | null>;
	type Mask = { texture: WebGLTexture; framebuffer: WebGLFramebuffer; width: number; height: number };

	const MODES: Record<HalftoneRevealMode, number> = { mono: 0, duotone: 1, color: 2 };
	const SHAPES: Record<HalftoneRevealShape, number> = {
		dot: 0,
		ellipse: 1,
		square: 2,
		diamond: 3,
		line: 4,
		cross: 5
	};
	const MAX_BURSTS = 4;
	const BURST_SECONDS = 1.3;
	const INTRO_SECONDS = 1.4;
	// the reveal mask is painted at half resolution
	const MASK_SCALE = 0.5;

	const vertexShader = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }`;

	// paints the pointer's path into a mask that fades over time
	const maskShader = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uPrevious;
uniform vec2 uTexture;
uniform vec2 uView;
uniform vec2 uFrom;
uniform vec2 uTo;
uniform float uRadius;
uniform float uSoftness;
uniform float uStrength;
uniform float uFade;
out vec4 outColor;

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0);
  return length(p - a - ab * h);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uTexture;
  vec2 p = vec2(uv.x, 1.0 - uv.y) * uView;
  float trail = max(texture(uPrevious, uv).r - uFade, 0.0);
  float band = max(uRadius * uSoftness, 1.0);
  float brush = clamp((uRadius - segment(p, uFrom, uTo)) / band, 0.0, 1.0);
  brush = brush * brush * (3.0 - 2.0 * brush);
  outColor = vec4(max(trail, brush * uStrength), 0.0, 0.0, 1.0);
}`;

	const viewShader = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform sampler2D uMask;
uniform vec2 uResolution;
uniform vec2 uView;
uniform float uDpr;
uniform vec4 uFrame;
uniform float uTexels;
uniform float uMode;
uniform float uShape;
uniform float uCell;
uniform float uAngle;
uniform float uScale;
uniform vec3 uInk;
uniform vec3 uAccent;
uniform vec3 uPaper;
uniform float uContrast;
uniform float uBrightness;
uniform float uInvert;
uniform float uRough;
uniform float uShift;
uniform vec3 uMatte;
uniform float uKey;
uniform float uReverse;
uniform float uIntro;
uniform vec4 uBursts[4];
uniform float uBurstWidth;
out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const vec3 CYAN = vec3(0.0, 0.64, 0.93);
const vec3 MAGENTA = vec3(0.92, 0.07, 0.56);
const vec3 YELLOW = vec3(1.0, 0.91, 0.0);
const vec3 KEY = vec3(0.11, 0.1, 0.12);
const vec3 RED = vec3(1.0, 0.16, 0.12);
const vec3 GREEN = vec3(0.12, 1.0, 0.3);
const vec3 BLUE = vec3(0.16, 0.32, 1.0);

mat2 rotate(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}

// the image at p (view px); alpha drops outside the frame and on a keyed-out plain backdrop
vec4 photo(vec2 p, float lod, float margin) {
  vec2 uv = (p - uFrame.xy) / uFrame.zw;
  vec4 c = textureLod(uImage, clamp(uv, 0.0, 1.0), lod);
  vec2 slack = margin * uCell / uFrame.zw;
  vec2 inside = step(-slack, uv) * step(uv, 1.0 + slack);
  float keep = inside.x * inside.y * c.a;
  keep *= mix(1.0, smoothstep(0.05, 0.2, distance(c.rgb, uMatte)), uKey);
  return vec4(c.rgb, keep);
}

float grade(float v) {
  v = clamp((v - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0);
  return mix(v, 1.0 - v, uInvert);
}

vec3 gradeColor(vec3 c) { return vec3(grade(c.r), grade(c.g), grade(c.b)); }
vec3 tone(vec3 c) { return pow(max(c, 0.0), vec3(1.5)); }
vec3 decode(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
float press(float t, float alpha) { return (0.05 + clamp(t, 0.0, 1.0) * 0.89) * alpha; }
float plate(float t, float alpha) { return (0.02 + clamp(t, 0.0, 1.0) * 0.92) * alpha; }

// splits a colour into cyan, magenta, yellow and key coverage with a few Newton steps
vec4 separate(vec3 color) {
  vec3 target = clamp(tone(gradeColor(color)) / max(tone(uPaper), vec3(0.02)), 0.0, 1.0);
  vec3 absorbC = 1.0 - decode(CYAN);
  vec3 absorbM = 1.0 - decode(MAGENTA);
  vec3 absorbY = 1.0 - decode(YELLOW);
  float bright = pow(max(max(target.r, target.g), target.b), 0.4545);
  float key = pow(clamp(1.0 - bright / 0.62, 0.0, 1.0), 1.4) * 0.95;
  vec3 rest = clamp(target / max(1.0 - key * (1.0 - decode(KEY)), vec3(0.03)), 0.0, 1.0);
  vec3 a = 1.0 - rest;
  for (int i = 0; i < 3; i++) {
    vec3 tc = 1.0 - a.x * absorbC;
    vec3 tm = 1.0 - a.y * absorbM;
    vec3 ty = 1.0 - a.z * absorbY;
    mat3 slope = mat3(-absorbC * tm * ty, -absorbM * tc * ty, -absorbY * tc * tm);
    if (abs(determinant(slope)) < 1e-6) break;
    a = clamp(a - inverse(slope) * (tc * tm * ty - rest), 0.0, 1.0);
  }
  return vec4(a, key);
}

// red, green and blue light needed on dark paper
vec3 emit(vec3 color) {
  vec3 target = max(tone(gradeColor(color)) - tone(uPaper), 0.0);
  return clamp(inverse(mat3(decode(RED), decode(GREEN), decode(BLUE))) * target, 0.0, 1.0);
}

float metric(vec2 f) {
  if (uShape < 0.5) return length(f);
  if (uShape < 1.5) return length(f * vec2(0.8, 1.15));
  if (uShape < 2.5) return max(abs(f.x), abs(f.y));
  if (uShape < 3.5) return abs(f.x) + abs(f.y);
  if (uShape < 4.5) return abs(f.y);
  return min(abs(f.x), abs(f.y));
}

// the radius at which a shape covers share t of its cell
float reach(float t) {
  t = clamp(t, 0.0, 1.0);
  if (uShape < 0.5) return t < 0.785 ? sqrt(t / 3.14159) : mix(0.5, 0.72, (t - 0.785) / 0.215);
  if (uShape < 1.5) return t < 0.7 ? sqrt(t * 0.92 / 3.14159) : mix(0.4497, 0.72, (t - 0.7) / 0.3);
  if (uShape < 2.5) return 0.5 * sqrt(t) + 0.02 * t;
  if (uShape < 3.5) return t < 0.5 ? sqrt(t * 0.5) : 1.0 - sqrt((1.0 - t) * 0.5);
  if (uShape < 4.5) return 0.52 * t;
  return (1.0 - sqrt(1.0 - t)) * 0.5 + 0.02 * t;
}

vec2 center(vec2 p, float angle) {
  vec2 q = rotate(angle) * p / uCell;
  vec2 c = floor(q) + 0.5;
  if (uShape > 3.5 && uShape < 4.5) c.x = q.x;
  return rotate(-angle) * c * uCell;
}

float dots(vec2 p, float angle, float t, float seed, float grow) {
  vec2 q = rotate(angle) * p / uCell;
  float d = metric(fract(q) - 0.5);
  d += (noise(p * 0.42 + seed * 17.0) - 0.5) * uRough * 0.18;
  float r = reach(t) * uScale * grow;
  float w = max(fwidth(d), 0.0001) * 0.75;
  return smoothstep(r + w, r - w, d) * clamp(r / (w * 2.0), 0.0, 1.0);
}

float coverage(vec4 image) {
  float shade = dot(tone(gradeColor(image.rgb)), LUMA);
  float paper = dot(tone(uPaper), LUMA);
  float span = dot(tone(uInk), LUMA) - paper;
  float t = abs(span) < 0.02 ? 1.0 - shade : (shade - paper) / span;
  return press(t, image.a);
}

float burst(vec2 p) {
  float value = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 b = uBursts[i];
    if (b.w <= 0.0) continue;
    float offset = distance(p, b.xy) - b.z;
    float edge = offset > 0.0 ? offset / (uBurstWidth * 0.35) : -offset / uBurstWidth;
    value = max(value, clamp(1.0 - edge, 0.0, 1.0) * b.w);
  }
  return value;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) / uDpr;
  float lod = log2(max(uCell * uTexels, 1.0));
  float base = uAngle;
  vec2 drift = vec2(uShift, uShift * -0.6);

  // the intro grows the dots outward from the centre
  vec2 field = p / max(uView.x, uView.y) - uView / max(uView.x, uView.y) * 0.5;
  float delay = length(field) * 1.15 + hash(floor(p / uCell)) * 0.06;
  float grow = smoothstep(0.0, 1.0, clamp((uIntro * 1.7 - delay) / 0.45, 0.0, 1.0));
  bool lightPaper = dot(uPaper, LUMA) > 0.5;

  vec3 print = uPaper;
  if (uMode < 0.5) {
    float k = dots(p, base, coverage(photo(center(p, base), lod, 0.5)), 0.0, grow);
    print = mix(uPaper, uInk, k);
  } else if (uMode < 1.5) {
    float second = base + 0.5236;
    float tA = coverage(photo(center(p, base), lod, 0.5));
    float tB = coverage(photo(center(p + drift, second) - drift, lod, 0.5));
    float kA = dots(p, base, pow(tA, 1.9), 0.0, grow);
    float kB = dots(p + drift, second, clamp(tB * 1.3, 0.0, 1.0) * 0.8, 1.0, grow);
    print = lightPaper
      ? uPaper * mix(vec3(1.0), uAccent, kB) * mix(vec3(1.0), uInk, kA)
      : min(uPaper + uAccent * kB + uInk * kA, vec3(1.0));
  } else if (lightPaper) {
    float ac = base - 0.5236;
    float am = base + 0.5236;
    float ay = base - 0.7854;
    vec4 sc = photo(center(p + drift, ac) - drift, lod, 0.5);
    vec4 sm = photo(center(p - drift, am) + drift, lod, 0.5);
    vec4 sy = photo(center(p + drift.yx, ay) - drift.yx, lod, 0.5);
    vec4 sk = photo(center(p, base), lod, 0.5);
    float kc = sc.a > 0.0 ? dots(p + drift, ac, plate(separate(sc.rgb).x, sc.a), 1.0, grow) : 0.0;
    float km = sm.a > 0.0 ? dots(p - drift, am, plate(separate(sm.rgb).y, sm.a), 2.0, grow) : 0.0;
    float ky = sy.a > 0.0 ? dots(p + drift.yx, ay, plate(separate(sy.rgb).z, sy.a), 3.0, grow) : 0.0;
    float kk = sk.a > 0.0 ? dots(p, base, plate(separate(sk.rgb).w, sk.a), 4.0, grow) : 0.0;
    print = uPaper * mix(vec3(1.0), CYAN, kc) * mix(vec3(1.0), MAGENTA, km)
      * mix(vec3(1.0), YELLOW, ky) * mix(vec3(1.0), KEY, kk);
  } else {
    float ar = base - 0.5236;
    float ag = base + 0.5236;
    vec4 sr = photo(center(p + drift, ar) - drift, lod, 0.5);
    vec4 sg = photo(center(p - drift, ag) + drift, lod, 0.5);
    vec4 sb = photo(center(p, base), lod, 0.5);
    float kr = dots(p + drift, ar, plate(emit(sr.rgb).x, sr.a), 1.0, grow);
    float kg = dots(p - drift, ag, plate(emit(sg.rgb).y, sg.a), 2.0, grow);
    float kb = dots(p, base, plate(emit(sb.rgb).z, sb.a), 3.0, grow);
    print = min(uPaper + RED * kr + GREEN * kg + BLUE * kb, vec3(1.0));
  }

  // under the pointer the cells swell into windows onto the sharp photo
  float shown = max(texture(uMask, vec2(p.x / uView.x, 1.0 - p.y / uView.y)).r, burst(p));
  shown = mix(shown, 1.0 - shown, uReverse);
  shown = shown * shown * (3.0 - 2.0 * shown);
  float d = metric(fract(rotate(base) * p / uCell) - 0.5);
  float r = reach(1.0) * 1.08 * shown;
  float w = max(fwidth(d), 0.0001) * 0.75;
  float k = smoothstep(r + w, r - w, d) * clamp(r / (w * 2.0), 0.0, 1.0);
  vec4 sharp = photo(p, 0.0, 0.0);
  outColor = vec4(mix(print, mix(uPaper, sharp.rgb, sharp.a), k), 1.0);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function createProgram(gl: WebGL2RenderingContext, fragment: string) {
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, vertexShader],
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
		if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
		gl.deleteProgram(program);
		return null;
	}

	function locate(gl: WebGL2RenderingContext, program: WebGLProgram) {
		const uniforms: Uniforms = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			// arrays report as "uBursts[0]"
			const name = gl.getActiveUniform(program, i)?.name.replace(/\[0\]$/, '');
			if (name) uniforms[name] = gl.getUniformLocation(program, name);
		}
		return uniforms;
	}

	/** A slow Lissajous path the brush follows while nobody points. */
	const wanderAt = (t: number, w: number, h: number) => [
		w * (0.5 + 0.32 * Math.sin(t * 0.53) + 0.08 * Math.sin(t * 1.31 + 0.6)),
		h * (0.5 + 0.27 * Math.sin(t * 0.71 + 1.1) + 0.07 * Math.cos(t * 1.57))
	];

	/**
	 * Samples the image border: its mean colour, and whether it is one plain colour,
	 * in which case the shader keys that backdrop out like transparency.
	 */
	function measureEdge(image: HTMLImageElement) {
		const size = 32;
		const ctx = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext(
			'2d',
			{ willReadFrequently: true }
		);
		if (!ctx) return { matte: [0, 0, 0], plain: false };
		ctx.drawImage(image, 0, 0, size, size);
		const data = ctx.getImageData(0, 0, size, size).data;
		const sum = [0, 0, 0];
		const squares = [0, 0, 0];
		let count = 0;
		let clear = 0;
		for (let y = 0; y < size; y++)
			for (let x = 0; x < size; x++) {
				if (x > 0 && y > 0 && x < size - 1 && y < size - 1) continue;
				const i = (y * size + x) * 4;
				if (data[i + 3] < 250) clear++;
				for (let c = 0; c < 3; c++) {
					sum[c] += data[i + c] / 255;
					squares[c] += (data[i + c] / 255) ** 2;
				}
				count++;
			}
		const matte = sum.map((total) => total / count);
		const spread =
			matte.reduce((total, mean, c) => total + Math.sqrt(Math.max(0, squares[c] / count - mean * mean)), 0) / 3;
		return { matte, plain: clear < count * 0.5 && spread < 0.06 };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Image URL; it must allow cross-origin reads. */
		src?: string;
		fit?: 'contain' | 'cover';
		/** One ink, two inks, or full colour (CMYK on light paper, RGB on dark). */
		mode?: HalftoneRevealMode;
		shape?: HalftoneRevealShape;
		/** Halftone cell, in px. */
		cellSize?: number;
		/** Screen angle, in degrees. */
		angle?: number;
		/** Dot size multiplier, 0.2 to 2. */
		dotScale?: number;
		inkColor?: string;
		/** Second ink in duotone mode. */
		accentColor?: string;
		paperColor?: string;
		contrast?: number;
		/** Added to the image tone, about -0.5 to 0.5. */
		brightness?: number;
		invert?: boolean;
		/** Ragged dot edges, 0 to 1. */
		roughness?: number;
		/** Offset between the plates, 0 to 1. */
		misregistration?: number;
		/** Radius of the reveal around the pointer, in px. */
		revealRadius?: number;
		/** Feather of the reveal edge, 0 to 1. */
		softness?: number;
		/** Seconds the revealed trail takes to fade. */
		linger?: number;
		/** Show the photo and reveal the print instead. */
		reverse?: boolean;
		/** Drift the reveal around on its own while the pointer is away. */
		wander?: boolean;
		/** Send a reveal wave out on click. */
		clickBurst?: boolean;
		/** Grow the dots in from the centre once the image loads. */
		intro?: boolean;
		class?: string;
	}

	let {
		src = '/effects/demo/person.webp',
		fit = 'cover',
		mode = 'mono',
		shape = 'dot',
		cellSize = 6,
		angle = 45,
		dotScale = 1,
		inkColor = '#0a0a0a',
		accentColor = '#19b378',
		paperColor = '#ffffff',
		contrast = 1.1,
		brightness = 0,
		invert = false,
		roughness = 0,
		misregistration = 0,
		revealRadius = 160,
		softness = 0.6,
		linger = 1.2,
		reverse = false,
		wander = false,
		clickBurst = true,
		intro = true,
		class: className,
		...rest
	}: Props = $props();

	const look = $derived({
		fit,
		mode: MODES[mode] ?? 0,
		shape: SHAPES[shape] ?? 0,
		cellSize: clamp(cellSize, 2, 80),
		angle: (angle * Math.PI) / 180,
		dotScale: clamp(dotScale, 0.2, 2),
		inkColor,
		accentColor,
		paperColor,
		contrast,
		brightness,
		invert,
		roughness: clamp(roughness, 0, 1),
		misregistration: clamp(misregistration, 0, 1),
		revealRadius: Math.max(0, revealRadius),
		softness: clamp(softness, 0, 1),
		linger: Math.max(0, linger),
		reverse,
		wander
	});

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let redraw: (() => void) | undefined;

	// a new image starts over; every other prop is read live
	$effect(() => {
		const url = src;
		return untrack(() => start(url));
	});

	$effect(() => {
		void look;
		untrack(() => redraw?.());
	});

	function start(url: string) {
		const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
		const maskProgram = gl && createProgram(gl, maskShader);
		const viewProgram = gl && createProgram(gl, viewShader);
		if (!gl || !maskProgram || !viewProgram) return; // no WebGL2: leave the box empty
		const maskUniforms = locate(gl, maskProgram);
		const viewUniforms = locate(gl, viewProgram);

		const vao = gl.createVertexArray();
		const buffer = gl.createBuffer();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const texture = (filter: number) => {
			const handle = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, handle);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			return handle;
		};
		const imageTexture = texture(gl.LINEAR);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));

		// half floats keep a slow fade smooth; without them the fade needs a minimum step
		const floatMask = !!gl.getExtension('EXT_color_buffer_float');
		const createMask = (width: number, height: number): Mask => {
			const handle = texture(gl.LINEAR);
			if (floatMask)
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
			else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			const framebuffer = gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, handle, 0);
			gl.clearColor(0, 0, 0, 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			return { texture: handle, framebuffer, width, height };
		};
		const dropMask = (mask: Mask) => {
			gl.deleteFramebuffer(mask.framebuffer);
			gl.deleteTexture(mask.texture);
		};
		let masks = [createMask(2, 2), createMask(2, 2)];

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const colors = new Map<string, number[]>();
		const rgb = (value: string) => {
			let color = colors.get(value);
			if (color) return color;
			color = [0, 0, 0];
			if (probe && value) {
				probe.fillStyle = '#000000';
				probe.fillStyle = /^[0-9a-f]{3,8}$/i.test(value) ? `#${value}` : value;
				probe.fillRect(0, 0, 1, 1);
				color = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((c) => c / 255);
			}
			colors.set(value, color);
			return color;
		};

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const bursts: { x: number; y: number; start: number }[] = [];
		const burstData = new Float32Array(MAX_BURSTS * 4);
		const pointer = { x: 0, y: 0, inside: false, fresh: true, placed: false };
		const brush = { x: 0, y: 0, px: 0, py: 0 };
		const view = { width: 1, height: 1 };
		let image: HTMLImageElement | null = null;
		let matte = [0, 0, 0];
		let keyed = false;
		let introStart = 0;
		let presence = 0;
		let drift = 0;
		let trailUntil = 0;
		let resized = true;
		let raf = 0;
		let last = 0;
		let visible = true;

		/** Where the image sits in the view, in px: x, y, width, height. */
		const frameRect = () => {
			if (!image) return [0, 0, view.width, view.height];
			const { naturalWidth: w, naturalHeight: h } = image;
			const scale = (look.fit === 'cover' ? Math.max : Math.min)(view.width / w, view.height / h);
			return [(view.width - w * scale) / 2, (view.height - h * scale) / 2, w * scale, h * scale];
		};

		const fitCanvas = () => {
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			const dpr = Math.min(devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * dpr));
			canvas.height = Math.max(1, Math.round(view.height * dpr));
			const mw = Math.max(2, Math.round(view.width * MASK_SCALE));
			const mh = Math.max(2, Math.round(view.height * MASK_SCALE));
			if (mw !== masks[0].width || mh !== masks[0].height) {
				// carry the revealed trail over to the new size
				const previous = masks;
				masks = [createMask(mw, mh), createMask(mw, mh)];
				gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous[0].framebuffer);
				gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, masks[0].framebuffer);
				gl.blitFramebuffer(0, 0, previous[0].width, previous[0].height, 0, 0, mw, mh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);
				previous.forEach(dropMask);
			}
			if (!pointer.placed) [pointer.x, pointer.y] = [view.width / 2, view.height / 2];
		};

		const paintMask = (dt: number) => {
			const s = look;
			const [read, write] = masks;
			const u = maskUniforms;
			gl.bindFramebuffer(gl.FRAMEBUFFER, write.framebuffer);
			gl.viewport(0, 0, write.width, write.height);
			gl.useProgram(maskProgram);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, read.texture);
			gl.uniform1i(u.uPrevious, 0);
			gl.uniform2f(u.uTexture, write.width, write.height);
			gl.uniform2f(u.uView, view.width, view.height);
			gl.uniform2f(u.uFrom, brush.px, brush.py);
			gl.uniform2f(u.uTo, brush.x, brush.y);
			gl.uniform1f(u.uRadius, s.revealRadius * (0.45 + 0.55 * presence));
			gl.uniform1f(u.uSoftness, s.softness);
			gl.uniform1f(u.uStrength, presence);
			gl.uniform1f(u.uFade, Math.max(s.linger > 0 ? dt / s.linger : 1, floatMask ? 0 : 1.5 / 255));
			gl.bindVertexArray(vao);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			masks = [write, read];
		};

		/** Draws the print and returns the intro progress, 0 to 1. */
		const paintView = (now: number) => {
			const s = look;
			const [fx, fy, fw, fh] = frameRect();
			const grown = !image ? 0 : !intro || still ? 1 : Math.min(1, (now - introStart) / 1000 / INTRO_SECONDS);
			const u = viewUniforms;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(viewProgram);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, imageTexture);
			gl.uniform1i(u.uImage, 0);
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, masks[0].texture);
			gl.uniform1i(u.uMask, 1);
			gl.uniform2f(u.uResolution, canvas.width, canvas.height);
			gl.uniform2f(u.uView, view.width, view.height);
			gl.uniform1f(u.uDpr, canvas.width / view.width);
			gl.uniform4f(u.uFrame, fx, fy, fw, fh);
			gl.uniform1f(u.uTexels, image ? image.naturalWidth / fw : 1);
			gl.uniform1f(u.uMode, s.mode);
			gl.uniform1f(u.uShape, s.shape);
			gl.uniform1f(u.uCell, s.cellSize);
			gl.uniform1f(u.uAngle, s.angle);
			gl.uniform1f(u.uScale, s.dotScale);
			gl.uniform3fv(u.uInk, rgb(s.inkColor));
			gl.uniform3fv(u.uAccent, rgb(s.accentColor));
			gl.uniform3fv(u.uPaper, rgb(s.paperColor));
			gl.uniform1f(u.uContrast, s.contrast);
			gl.uniform1f(u.uBrightness, s.brightness);
			gl.uniform1f(u.uInvert, s.invert ? 1 : 0);
			gl.uniform1f(u.uRough, s.roughness);
			gl.uniform1f(u.uShift, s.misregistration * s.cellSize * 0.35);
			gl.uniform3fv(u.uMatte, matte);
			gl.uniform1f(u.uKey, keyed ? 1 : 0);
			gl.uniform1f(u.uReverse, s.reverse ? 1 : 0);
			gl.uniform1f(u.uIntro, 1 - (1 - grown) ** 2);
			gl.uniform4fv(u.uBursts, burstData);
			gl.uniform1f(u.uBurstWidth, Math.max(60, s.revealRadius * 0.9));
			gl.bindVertexArray(vao);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			return grown;
		};

		const frame = (now: number) => {
			raf = 0;
			if (resized) {
				resized = false;
				fitCanvas();
			}
			if (!visible || document.hidden) return;
			const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 1 / 60;
			last = now;

			const wandering = look.wander && !still;
			let [goalX, goalY] = [pointer.x, pointer.y];
			if (!pointer.inside && wandering) {
				// ease from the last pointer position onto the wander path
				drift = Math.min(1, drift + dt / 1.2);
				const [wx, wy] = wanderAt(now / 1000, view.width, view.height);
				const k = drift * drift * (3 - 2 * drift);
				goalX += (wx - goalX) * k;
				goalY += (wy - goalY) * k;
			} else drift = 0;
			const engaged = pointer.inside || wandering;
			presence += ((engaged ? 1 : 0) - presence) * (1 - Math.exp(-dt / 0.16));
			if (pointer.fresh) {
				brush.x = brush.px = goalX;
				brush.y = brush.py = goalY;
				pointer.fresh = false;
			} else {
				const follow = 1 - Math.exp(-dt / 0.035);
				brush.x += (goalX - brush.x) * follow;
				brush.y += (goalY - brush.y) * follow;
			}

			burstData.fill(0);
			for (let i = bursts.length - 1; i >= 0; i--)
				if ((now - bursts[i].start) / 1000 >= BURST_SECONDS) bursts.splice(i, 1);
			bursts.forEach((b, i) => {
				const k = Math.max(0, (now - b.start) / 1000 / BURST_SECONDS);
				const far = Math.hypot(Math.max(b.x, view.width - b.x), Math.max(b.y, view.height - b.y)) + 80;
				burstData.set([b.x, b.y, far * Math.sin((k * Math.PI) / 2), 1 - k ** 3], i * 4);
			});

			if (presence > 0.002) trailUntil = now + look.linger * 1000 + 200;
			paintMask(dt);
			[brush.px, brush.py] = [brush.x, brush.y];
			const grown = paintView(now);

			const busy =
				engaged || presence > 0.002 || bursts.length > 0 || now < trailUntil || (image && grown < 1);
			if (busy) raf = requestAnimationFrame(frame);
			else last = 0;
		};

		const wake = () => {
			if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
		};
		redraw = () => {
			if (raf || !visible) return;
			paintView(performance.now());
			wake();
		};

		const picture = new Image();
		picture.crossOrigin = 'anonymous';
		picture.decoding = 'async';
		picture.onload = () => {
			gl.bindTexture(gl.TEXTURE_2D, imageTexture);
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
			gl.generateMipmap(gl.TEXTURE_2D);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
			try {
				const edge = measureEdge(picture);
				[matte, keyed] = [edge.matte, edge.plain];
			} catch {
				keyed = false; // a tainted canvas: no keying
			}
			image = picture;
			introStart = performance.now();
			wake();
		};
		picture.src = url;

		const place = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			[pointer.x, pointer.y] = [event.clientX - rect.left, event.clientY - rect.top];
			pointer.placed = true;
		};
		const onMove = (event: PointerEvent) => {
			place(event);
			if (!pointer.inside) pointer.inside = pointer.fresh = true;
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		const onDown = (event: PointerEvent) => {
			onMove(event);
			if (!clickBurst || (event.pointerType === 'mouse' && event.button !== 0)) return;
			bursts.push({ x: pointer.x, y: pointer.y, start: performance.now() });
			if (bursts.length > MAX_BURSTS) bursts.shift();
		};
		const onVisibility = () => {
			last = 0;
			wake();
		};

		const passive = { passive: true };
		container.addEventListener('pointermove', onMove, passive);
		container.addEventListener('pointerenter', onMove, passive);
		container.addEventListener('pointerdown', onDown, passive);
		container.addEventListener('pointerleave', onLeave, passive);
		container.addEventListener('pointercancel', onLeave, passive);
		document.addEventListener('visibilitychange', onVisibility);
		const resizer = new ResizeObserver(() => {
			resized = true;
			wake();
		});
		resizer.observe(container);
		const viewer = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) onVisibility();
		});
		viewer.observe(container);

		return () => {
			cancelAnimationFrame(raf);
			redraw = undefined;
			picture.onload = null;
			resizer.disconnect();
			viewer.disconnect();
			container.removeEventListener('pointermove', onMove);
			container.removeEventListener('pointerenter', onMove);
			container.removeEventListener('pointerdown', onDown);
			container.removeEventListener('pointerleave', onLeave);
			container.removeEventListener('pointercancel', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			masks.forEach(dropMask);
			gl.deleteTexture(imageTexture);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(maskProgram);
			gl.deleteProgram(viewProgram);
			// a new src reuses this context; only a removed canvas gives it up
			setTimeout(() => gl.canvas.isConnected || gl.getExtension('WEBGL_lose_context')?.loseContext());
		};
	}
</script>

<div bind:this={container} class={['halftone-reveal', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.halftone-reveal {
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
