<script module lang="ts">
	const SHAPE_MODES = { mixed: 0, squares: 1, circles: 2, triangles: 3 } as const;

	export type ShapeWavesShapes = keyof typeof SHAPE_MODES;

	const MAX_DPR = 2;
	const MAX_MASK_SIZE = 1024;
	/** Size of one noise cell, in grid cells. */
	const NOISE_CELLS = 32;
	const TIME_RATE = 0.1;
	const SIMULATION_STEP = 1 / 60;
	const WAVE_SPEED = 0.42;
	const WAVE_FRICTION = 0.94;
	const WAVE_DECAY = 0.972;
	const SETTLED_THRESHOLD = 0.01;
	// the intro is a front that travels out from the centre, warped and jittered per cell
	const INTRO_BAND = 0.2;
	const INTRO_WARP = 0.3;
	const INTRO_JITTER = 0.16;
	const INTRO_END = 1 + INTRO_WARP + INTRO_JITTER + INTRO_BAND;
	const GLOW_SIGMA = 4;

	const VERTEX = `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() { gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0); }`;

	const SCENE = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uResolution;
uniform vec2 uOrigin;
uniform vec2 uGrid;
uniform float uCell;
uniform float uDot;
uniform int uMode;
uniform float uIntro;
uniform vec4 uField;
uniform vec4 uMotion;
uniform vec3 uColor;
uniform vec3 uHover;
uniform vec3 uBackground;
uniform float uSurface;
uniform sampler2D uMask;
uniform highp sampler2D uCharges;
out vec4 fragColor;

const vec2 SEED = vec2(12.9898, 78.233);
const float GLOW_THRESHOLD = 0.6;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
vec3 fadeCurve(vec3 t) { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }

// classic Perlin noise, Stefan Gustavson
float cnoise(vec3 P) {
  vec3 Pi0 = mod289(floor(P));
  vec3 Pi1 = mod289(floor(P) + vec3(1.0));
  vec3 Pf0 = fract(P);
  vec3 Pf1 = Pf0 - vec3(1.0);
  vec4 ix = vec4(Pi0.x, Pi1.x, Pi0.x, Pi1.x);
  vec4 iy = vec4(Pi0.yy, Pi1.yy);
  vec4 ixy = permute(permute(ix) + iy);
  vec4 ixy0 = permute(ixy + Pi0.zzzz);
  vec4 ixy1 = permute(ixy + Pi1.zzzz);
  vec4 gx0 = ixy0 * (1.0 / 7.0);
  vec4 gy0 = fract(floor(gx0) * (1.0 / 7.0)) - 0.5;
  gx0 = fract(gx0);
  vec4 gz0 = vec4(0.5) - abs(gx0) - abs(gy0);
  vec4 sz0 = step(gz0, vec4(0.0));
  gx0 -= sz0 * (step(0.0, gx0) - 0.5);
  gy0 -= sz0 * (step(0.0, gy0) - 0.5);
  vec4 gx1 = ixy1 * (1.0 / 7.0);
  vec4 gy1 = fract(floor(gx1) * (1.0 / 7.0)) - 0.5;
  gx1 = fract(gx1);
  vec4 gz1 = vec4(0.5) - abs(gx1) - abs(gy1);
  vec4 sz1 = step(gz1, vec4(0.0));
  gx1 -= sz1 * (step(0.0, gx1) - 0.5);
  gy1 -= sz1 * (step(0.0, gy1) - 0.5);
  vec3 g000 = vec3(gx0.x, gy0.x, gz0.x);
  vec3 g100 = vec3(gx0.y, gy0.y, gz0.y);
  vec3 g010 = vec3(gx0.z, gy0.z, gz0.z);
  vec3 g110 = vec3(gx0.w, gy0.w, gz0.w);
  vec3 g001 = vec3(gx1.x, gy1.x, gz1.x);
  vec3 g101 = vec3(gx1.y, gy1.y, gz1.y);
  vec3 g011 = vec3(gx1.z, gy1.z, gz1.z);
  vec3 g111 = vec3(gx1.w, gy1.w, gz1.w);
  vec4 norm0 = taylorInvSqrt(vec4(dot(g000, g000), dot(g010, g010), dot(g100, g100), dot(g110, g110)));
  g000 *= norm0.x; g010 *= norm0.y; g100 *= norm0.z; g110 *= norm0.w;
  vec4 norm1 = taylorInvSqrt(vec4(dot(g001, g001), dot(g011, g011), dot(g101, g101), dot(g111, g111)));
  g001 *= norm1.x; g011 *= norm1.y; g101 *= norm1.z; g111 *= norm1.w;
  float n000 = dot(g000, Pf0);
  float n100 = dot(g100, vec3(Pf1.x, Pf0.yz));
  float n010 = dot(g010, vec3(Pf0.x, Pf1.y, Pf0.z));
  float n110 = dot(g110, vec3(Pf1.xy, Pf0.z));
  float n001 = dot(g001, vec3(Pf0.xy, Pf1.z));
  float n101 = dot(g101, vec3(Pf1.x, Pf0.y, Pf1.z));
  float n011 = dot(g011, vec3(Pf0.x, Pf1.yz));
  float n111 = dot(g111, Pf1);
  vec3 f = fadeCurve(Pf0);
  vec4 nz = mix(vec4(n000, n100, n010, n110), vec4(n001, n101, n011, n111), f.z);
  vec2 ny = mix(nz.xy, nz.zw, f.y);
  return 2.2 * mix(ny.x, ny.y, f.x);
}

float fbm(vec3 p) {
  return (cnoise(p) + 0.5 * cnoise(p * 2.0)) / 1.5;
}

float sdIsoscelesTriangle(vec2 point, vec2 q) {
  vec2 p = vec2(abs(point.x), point.y);
  vec2 a = p - q * clamp(dot(p, q) / dot(q, q), 0.0, 1.0);
  vec2 b = p - q * vec2(clamp(p.x / q.x, 0.0, 1.0), 1.0);
  float s = -sign(q.y);
  vec2 d = min(vec2(dot(a, a), s * (p.x * q.y - p.y * q.x)), vec2(dot(b, b), s * (p.y - q.y)));
  return -sqrt(d.x) * sign(d.y);
}

float shapeDistance(vec2 p, int shape, float c) {
  if (shape == 0) return max(abs(p.x), abs(p.y)) - c;
  if (shape == 1) return length(p) - c;
  return sdIsoscelesTriangle(vec2(p.x, p.y + c), vec2(c, 2.0 * c));
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  // pixel space with the origin top left, like the grid and the mask
  vec2 pixel = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
  vec4 empty = vec4(uBackground, uSurface);
  vec2 cell = floor((pixel - uOrigin) / uCell);
  if (cell.x < 0.0 || cell.y < 0.0 || cell.x >= uGrid.x || cell.y >= uGrid.y) { fragColor = empty; return; }
  vec2 center = uOrigin + (cell + 0.5) * uCell;
  vec2 local = (pixel - center) / (uCell * 0.5);
  vec2 cellUv = center / uResolution;
  if (uMotion.z > 0.5 && texture(uMask, cellUv).r > 0.5) { fragColor = empty; return; }

  float level = 1.0;
  if (uMotion.w > 0.0) {
    vec2 q = abs(pixel / uResolution * 2.0 - 1.0);
    float radius = pow(pow(q.x, 2.5) + pow(q.y, 2.5), 1.0 / 2.5) / pow(2.0, 1.0 / 2.5);
    level = 1.0 - smoothstep(max(0.0, 1.0 - uMotion.w * 2.2), 1.0, radius);
  }
  float noise = fbm(vec3((center + uMotion.xy) / uField.x + SEED, uField.w));
  float tone = clamp((noise * 0.5 + 0.5 - uField.y) * uField.z + 0.5, 0.0, 1.0);
  int band = int(min(tone, 0.999999) * 3.0);

  // a splash steps the cell through the three bands
  float charge = texelFetch(uCharges, ivec2(cell), 0).r;
  int stepped = (band + int(clamp(charge, 0.0, 0.999) * 3.0)) % 3;
  int shape = 2 - stepped;
  float size = uDot;
  if (uMode != 0) {
    shape = uMode - 1;
    size = uDot * mix(0.45, 1.0, float(stepped) / 2.0);
  }

  float front = 0.0;
  if (uIntro < ${INTRO_END.toFixed(2)}) {
    float radial = length((center - uResolution * 0.5) / (uResolution * 0.5)) * 0.70710678;
    float warp = cnoise(vec3(cellUv * vec2(3.2, 2.4) + SEED, 4.7)) * ${INTRO_WARP.toFixed(2)};
    float spread = radial + warp + hash21(cell) * ${INTRO_JITTER.toFixed(2)} + ${INTRO_WARP.toFixed(2)};
    float width = ${INTRO_BAND.toFixed(2)} * (0.6 + 0.8 * hash21(cell + vec2(17.0, 9.0)));
    float t = clamp((uIntro - spread) / width, 0.0, 1.0);
    if (t <= 0.0) { fragColor = empty; return; }
    // back-out ease, so each shape pops a little past its size
    float back = t - 1.0;
    size = max(size * (1.0 + 2.70158 * back * back * back + 1.70158 * back * back), 0.02);
    front = 1.0 - smoothstep(0.0, 1.0, abs(uIntro - spread) / width);
  }
  float aa = 2.0 / uCell;
  float coverage = 1.0 - smoothstep(-aa, aa, shapeDistance(local, shape, size));

  vec3 tint = mix(uColor, uHover, max(smoothstep(0.15, 0.85, charge), front * 0.35));
  vec3 rgb = mix(uBackground, tint, coverage * level);
  if (uSurface > 0.5) { fragColor = vec4(rgb, 1.0); return; }
  // alpha carries how much of this pixel feeds the glow
  float luminance = dot(tint * level, vec3(0.2126, 0.7152, 0.0722));
  fragColor = vec4(rgb, max(0.0, (luminance - GLOW_THRESHOLD) / (1.0 - GLOW_THRESHOLD)) * coverage);
}`;

	// one direction of a separable gaussian blur
	const BLUR = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uSize;
uniform vec2 uStep;
uniform float uSigma;
uniform float uPremultiply;
out vec4 fragColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  int radius = int(ceil(3.0 * uSigma));
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  for (int i = -radius; i <= radius; i++) {
    float offset = float(i);
    float w = exp(-(offset * offset) / (2.0 * uSigma * uSigma));
    vec4 texel = texture(uSource, uv + offset * uStep);
    sum += (uPremultiply > 0.5 ? texel.rgb * texel.a : texel.rgb) * w;
    weight += w;
  }
  fragColor = vec4(sum / weight, 1.0);
}`;

	const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uGlow;
uniform vec2 uSize;
uniform float uStrength;
out vec4 fragColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  fragColor = vec4(texture(uScene, uv).rgb + texture(uGlow, uv).rgb * uStrength, 1.0);
}`;

	/** #rgb or #rrggbb to 0-1 channels, falling back when it is neither. */
	function parseColor(value: string | undefined, fallback: string) {
		const match = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(value?.trim() ?? '') ?? /^#?(.+)$/.exec(fallback)!;
		const hex = match[1].length === 3 ? match[1].replace(/./g, (digit) => digit + digit) : match[1];
		return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
	}

	function link(gl: WebGL2RenderingContext, fragment: string) {
		const program = gl.createProgram();
		if (!program) return null;
		for (const [type, source] of [
			[gl.VERTEX_SHADER, VERTEX],
			[gl.FRAGMENT_SHADER, fragment]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)!.name;
			uniforms[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Text carved out of the field; the waves flow around it. */
		text?: string;
		/** CSS font family of the text cutout. */
		fontFamily?: string;
		fontWeight?: string | number;
		/** Text height as a share of the box height; long text shrinks to fit the width. */
		textSize?: number;
		/** 'mixed' draws dark bands as triangles, mid as circles and bright as squares; the others use one shape and vary its size. */
		shapes?: ShapeWavesShapes;
		/** In CSS px. */
		cellSize?: number;
		/** Shape size as a share of the cell. */
		dotSize?: number;
		/** Shape colour, as hex. */
		color?: string;
		/** Colour the shapes step towards inside a splash, as hex. */
		hoverColor?: string;
		/** As hex. */
		backgroundColor?: string;
		/** How fast the bands morph; 0 freezes them. */
		speed?: number;
		/** Size of the bands; larger is broader and calmer. */
		scale?: number;
		/** How sharply the field splits into its three bands. */
		contrast?: number;
		/** Balance between the dark, mid and bright bands. */
		brightness?: number;
		/** Drift of the field, in cells per second. */
		flow?: number;
		/** Drift direction, in degrees. */
		direction?: number;
		/** Radial fade into the background towards the edges; 0 turns it off. */
		fade?: number;
		/** The cursor splashes into the field and sends ripples through it. */
		interactive?: boolean;
		/** In CSS px. */
		splashRadius?: number;
		/** Energy a splash drops in; higher throws wider, brighter ripples. */
		splashStrength?: number;
		/** Bloom on lit shapes; 0 skips the glow passes. */
		glow?: number;
		/** Pop the shapes in along a wave from the centre on mount. */
		intro?: boolean;
		/** In seconds. */
		introDuration?: number;
		/** Change it to replay the intro without remounting. */
		introKey?: string | number;
		/** Freezes the waves; splashes still work. */
		paused?: boolean;
		/** Called when WebGL2 is missing or rendering fails; the background colour still shows. */
		onError?: (error: Error) => void;
		class?: string;
	}

	let {
		text = '',
		fontFamily = "'Geist Variable', Geist, system-ui, sans-serif",
		fontWeight = 500,
		textSize = 0.6,
		shapes = 'mixed',
		cellSize = 10,
		dotSize = 0.75,
		color = '#0f8a5b',
		hoverColor = '#d0f6e4',
		backgroundColor = '#0a0a0a',
		speed = 1,
		scale = 1,
		contrast = 1,
		brightness = 0.4,
		flow = 0,
		direction = 0,
		fade = 0.25,
		interactive = true,
		splashRadius = 40,
		splashStrength = 0.4,
		glow = 0.35,
		intro = true,
		introDuration = 1.6,
		introKey = 0,
		paused = false,
		onError,
		class: className
	}: Props = $props();

	let container: HTMLDivElement;
	let ready = $state(false);
	let refresh = () => {};
	let replay = () => {};

	const config = $derived({
		text: String(text ?? '').trim(),
		fontFamily,
		fontWeight,
		textSize,
		shapes,
		cellSize: Math.max(2, cellSize),
		dotSize: Math.min(1, Math.max(0.1, dotSize)),
		color: parseColor(color, '#0f8a5b'),
		hoverColor: parseColor(hoverColor, '#d0f6e4'),
		backgroundColor: parseColor(backgroundColor, '#0a0a0a'),
		speed,
		scale: Math.max(0.05, scale),
		contrast,
		brightness,
		flow,
		direction,
		fade,
		interactive,
		splashRadius,
		splashStrength,
		glow,
		intro,
		introDuration: Math.max(0.1, introDuration),
		paused
	});

	function start() {
		const fail = (message: string) => onError?.(new Error(message));
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false });
		if (!gl) return fail('WebGL2 is not available');
		const scene = link(gl, SCENE);
		const blur = link(gl, BLUR);
		const composite = link(gl, COMPOSITE);
		if (!scene || !blur || !composite) return fail('ShapeWaves shaders failed to compile');
		container.append(canvas);

		const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
		const pointer = { x: 0, y: 0, at: 0, inside: false };
		let bounds: DOMRect | null = null;
		let disposed = false;
		let dpr = 1;
		let frame = 0;
		let lastTime = 0;
		let time = 0;
		let drift = [0, 0];
		let visible = true;
		// the grid, in device px, centred vertically
		let cols = 1;
		let rows = 1;
		let cellPx = 10;
		let origin = [0, 0];
		// the splash ripples run on the CPU as a damped wave equation, one height per cell
		let charges = new Float32Array(1);
		let heights = new Float32Array(1);
		let previous = new Float32Array(1);
		let chargesActive = false;
		let backlog = 0;
		let introStart = 0;
		let introProgress = INTRO_END;
		let introArmed = false;
		let lastIntro = false;
		let drawnMask = '';

		const makeTexture = (filter: number) => {
			const texture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			return texture;
		};
		const makeTarget = () => ({
			texture: makeTexture(gl.LINEAR),
			framebuffer: gl.createFramebuffer(),
			width: 1,
			height: 1
		});
		type Target = ReturnType<typeof makeTarget>;
		const sizeTarget = (target: Target, width: number, height: number) => {
			Object.assign(target, { width, height });
			gl.bindTexture(gl.TEXTURE_2D, target.texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
		};
		const sceneTarget = makeTarget();
		const glowA = makeTarget();
		const glowB = makeTarget();
		const maskTexture = makeTexture(gl.LINEAR);
		const chargeTexture = makeTexture(gl.NEAREST);
		const maskCanvas = document.createElement('canvas');
		const mask = maskCanvas.getContext('2d')!;

		const splash = (x: number, y: number, strength: number) => {
			const sigma = Math.max(0.5, ((config.splashRadius * dpr) / cellPx) * 0.5);
			const reach = Math.ceil(sigma * 2.5);
			const centerCol = (x * dpr - origin[0]) / cellPx - 0.5;
			const centerRow = (y * dpr - origin[1]) / cellPx - 0.5;
			for (let row = Math.max(0, Math.floor(centerRow - reach)); row <= Math.min(rows - 1, Math.ceil(centerRow + reach)); row++) {
				for (let col = Math.max(0, Math.floor(centerCol - reach)); col <= Math.min(cols - 1, Math.ceil(centerCol + reach)); col++) {
					const d2 = (col - centerCol) ** 2 + (row - centerRow) ** 2;
					const index = row * cols + col;
					heights[index] = Math.min(1.2, heights[index] + strength * Math.exp(-d2 / (2 * sigma * sigma)));
				}
			}
			chargesActive = true;
		};

		const clearCharges = () => {
			heights.fill(0);
			previous.fill(0);
			charges.fill(0);
			chargesActive = false;
		};

		const uploadCharges = (allocate = false) => {
			gl.bindTexture(gl.TEXTURE_2D, chargeTexture);
			if (allocate) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, cols, rows, 0, gl.RED, gl.FLOAT, charges);
			else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RED, gl.FLOAT, charges);
		};

		const configureGrid = () => {
			const nextCols = Math.max(1, Math.round(canvas.width / (config.cellSize * dpr)));
			cellPx = canvas.width / nextCols;
			const nextRows = Math.max(1, Math.floor(canvas.height / cellPx));
			origin = [0, (canvas.height - nextRows * cellPx) / 2];
			if (nextCols === cols && nextRows === rows && charges.length === cols * rows) return;
			[cols, rows] = [nextCols, nextRows];
			charges = new Float32Array(cols * rows);
			heights = new Float32Array(cols * rows);
			previous = new Float32Array(cols * rows);
			chargesActive = false;
			uploadCharges(true);
		};

		const stepRipples = () => {
			let peak = 0;
			for (let row = 0; row < rows; row++) {
				const up = Math.max(row - 1, 0) * cols;
				const down = Math.min(row + 1, rows - 1) * cols;
				const base = row * cols;
				for (let col = 0; col < cols; col++) {
					const index = base + col;
					const height = heights[index];
					const laplacian =
						heights[base + Math.max(col - 1, 0)] +
						heights[base + Math.min(col + 1, cols - 1)] +
						heights[up + col] +
						heights[down + col] -
						4 * height;
					const velocity = (height - previous[index]) * WAVE_FRICTION;
					const next = (height + velocity + WAVE_SPEED * laplacian) * WAVE_DECAY;
					previous[index] = next;
					charges[index] = Math.min(1, Math.max(0, next));
					peak = Math.max(peak, charges[index]);
				}
			}
			[heights, previous] = [previous, heights];
			return peak;
		};

		const updateCharges = (dt: number) => {
			if (!chargesActive) return false;
			backlog = Math.min(backlog + dt, SIMULATION_STEP * 4);
			let peak = 1;
			while (backlog >= SIMULATION_STEP) {
				backlog -= SIMULATION_STEP;
				peak = stepRipples();
			}
			if (peak < SETTLED_THRESHOLD) clearCharges();
			uploadCharges();
			return chargesActive;
		};

		const drawMask = () => {
			const c = config;
			drawnMask = [c.text, c.fontFamily, c.fontWeight, c.textSize].join('|');
			const fit = c.text ? Math.min(1, MAX_MASK_SIZE / Math.max(canvas.width, canvas.height)) : 0;
			const width = c.text ? Math.max(1, Math.round(canvas.width * fit)) : 1;
			const height = c.text ? Math.max(1, Math.round(canvas.height * fit)) : 1;
			Object.assign(maskCanvas, { width, height });
			mask.fillStyle = '#000';
			mask.fillRect(0, 0, width, height);
			if (c.text) {
				let fontPx = Math.max(1, c.textSize * height);
				mask.font = `${c.fontWeight} ${fontPx}px ${c.fontFamily}`;
				const measured = mask.measureText(c.text).width;
				if (measured > width * 0.9) {
					fontPx = Math.max(1, (fontPx * width * 0.9) / measured);
					mask.font = `${c.fontWeight} ${fontPx}px ${c.fontFamily}`;
				}
				mask.textAlign = 'center';
				mask.textBaseline = 'alphabetic';
				const metrics = mask.measureText(c.text);
				mask.fillStyle = '#fff';
				mask.fillText(
					c.text,
					(width + metrics.actualBoundingBoxLeft - metrics.actualBoundingBoxRight) / 2,
					(height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
				);
			}
			gl.bindTexture(gl.TEXTURE_2D, maskTexture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maskCanvas);
		};

		const pass = (
			program: NonNullable<ReturnType<typeof link>>,
			target: Target | null,
			uniforms: (u: Record<string, WebGLUniformLocation | null>) => void
		) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, target?.framebuffer ?? null);
			gl.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height);
			gl.useProgram(program.program);
			uniforms(program.uniforms);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const bind = (unit: number, texture: WebGLTexture | null, location: WebGLUniformLocation | null) => {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.uniform1i(location, unit);
		};

		const draw = () => {
			const c = config;
			const glowing = c.glow > 0;
			pass(scene, glowing ? sceneTarget : null, (u) => {
				gl.uniform2f(u.uResolution, canvas.width, canvas.height);
				gl.uniform2fv(u.uOrigin, origin);
				gl.uniform2f(u.uGrid, cols, rows);
				gl.uniform1f(u.uCell, cellPx);
				gl.uniform1f(u.uDot, c.dotSize);
				gl.uniform1i(u.uMode, SHAPE_MODES[c.shapes] ?? 0);
				gl.uniform1f(u.uIntro, introProgress);
				gl.uniform4f(
					u.uField,
					NOISE_CELLS * cellPx * c.scale,
					0.5 - (c.brightness - 0.5) * 0.4,
					2.8 * c.contrast,
					time
				);
				gl.uniform4f(u.uMotion, drift[0], drift[1], c.text ? 1 : 0, c.fade);
				gl.uniform3fv(u.uColor, c.color);
				gl.uniform3fv(u.uHover, c.hoverColor);
				gl.uniform3fv(u.uBackground, c.backgroundColor);
				gl.uniform1f(u.uSurface, glowing ? 0 : 1);
				bind(0, maskTexture, u.uMask);
				bind(1, chargeTexture, u.uCharges);
			});
			if (!glowing) return;
			// only the bright shapes (alpha) feed the glow, blurred at half size
			const blurPass = (source: Target, target: Target, step: number[], premultiply: number) =>
				pass(blur, target, (u) => {
					bind(0, source.texture, u.uSource);
					gl.uniform2f(u.uSize, target.width, target.height);
					gl.uniform2fv(u.uStep, step);
					gl.uniform1f(u.uSigma, GLOW_SIGMA);
					gl.uniform1f(u.uPremultiply, premultiply);
				});
			blurPass(sceneTarget, glowA, [1 / glowA.width, 0], 1);
			blurPass(glowA, glowB, [0, 1 / glowB.height], 0);
			pass(composite, null, (u) => {
				bind(0, sceneTarget.texture, u.uScene);
				bind(1, glowB.texture, u.uGlow);
				gl.uniform2f(u.uSize, canvas.width, canvas.height);
				gl.uniform1f(u.uStrength, 2 * c.glow);
			});
		};

		const tick = (now: number) => {
			frame = 0;
			if (disposed) return;
			const c = config;
			const dt = lastTime ? Math.min(0.1, (now - lastTime) / 1000) : 0;
			lastTime = now;
			const shown = visible && !document.hidden;
			const animating = shown && !c.paused && c.speed > 0 && !reduceMotion.matches;
			if (animating) {
				time += dt * TIME_RATE * c.speed;
				const angle = (c.direction * Math.PI) / 180;
				const distance = c.flow * cellPx * dt;
				drift = [drift[0] + Math.cos(angle) * distance, drift[1] + Math.sin(angle) * distance];
			}
			const rippling = shown && updateCharges(dt);
			if (introArmed) {
				introArmed = false;
				introStart = now;
				introProgress = 0;
			}
			const introPlaying = introProgress < INTRO_END;
			if (introPlaying)
				introProgress = Math.min(INTRO_END, ((now - introStart) / 1000 / c.introDuration) * INTRO_END);
			draw();
			ready = true;
			if (animating || rippling || introPlaying) frame = requestAnimationFrame(tick);
			else lastTime = 0;
		};

		const wake = () => {
			if (!disposed && !frame) frame = requestAnimationFrame(tick);
		};

		refresh = () => {
			const c = config;
			if ([c.text, c.fontFamily, c.fontWeight, c.textSize].join('|') !== drawnMask) {
				drawMask();
				// draw again once the font has loaded, in case it was not ready
				document.fonts
					?.load(`${c.fontWeight} 32px ${c.fontFamily}`)
					.then(() => {
						if (disposed) return;
						drawMask();
						wake();
					})
					.catch(() => {});
			}
			configureGrid();
			if (c.intro !== lastIntro) {
				lastIntro = c.intro;
				if (c.intro && !reduceMotion.matches) introArmed = true;
			}
			if (!c.interactive && chargesActive) {
				clearCharges();
				uploadCharges();
			}
			wake();
		};

		replay = () => {
			if (!config.intro || reduceMotion.matches) return;
			introArmed = true;
			wake();
		};

		const resize = () => {
			bounds = null;
			dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
			canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
			canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
			sizeTarget(sceneTarget, canvas.width, canvas.height);
			const half = [Math.ceil(canvas.width / 2), Math.ceil(canvas.height / 2)] as const;
			sizeTarget(glowA, ...half);
			sizeTarget(glowB, ...half);
			drawnMask = '';
			refresh();
		};

		// listen on the window: the field itself ignores the pointer so content above stays usable
		const onMove = (event: PointerEvent) => {
			if (!config.interactive) return;
			bounds ??= container.getBoundingClientRect();
			const now = performance.now();
			const x = event.clientX - bounds.left;
			const y = event.clientY - bounds.top;
			const inside = x >= 0 && y >= 0 && x <= bounds.width && y <= bounds.height;
			if (inside) {
				// faster strokes splash harder
				const elapsed = pointer.inside ? Math.max(8, now - pointer.at) : 16;
				const travelled = pointer.inside ? Math.hypot(x - pointer.x, y - pointer.y) : 0;
				const velocity = (travelled / elapsed) * 1000;
				splash(x, y, Math.min(1, 0.22 + velocity * 0.0006) * config.splashStrength);
				wake();
			}
			Object.assign(pointer, { x, y, at: now, inside });
		};
		const forgetBounds = () => (bounds = null);
		const onLost = (event: Event) => {
			event.preventDefault();
			cancelAnimationFrame(frame);
			disposed = true;
			ready = false;
			fail('WebGL context lost');
		};

		const resizer = new ResizeObserver(resize);
		resizer.observe(container);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) wake();
		});
		watcher.observe(container);
		canvas.addEventListener('webglcontextlost', onLost);
		document.addEventListener('visibilitychange', wake);
		reduceMotion.addEventListener('change', wake);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('scroll', forgetBounds, { capture: true, passive: true });
		resize();

		return () => {
			disposed = true;
			refresh = replay = () => {};
			cancelAnimationFrame(frame);
			resizer.disconnect();
			watcher.disconnect();
			canvas.removeEventListener('webglcontextlost', onLost);
			document.removeEventListener('visibilitychange', wake);
			reduceMotion.removeEventListener('change', wake);
			removeEventListener('pointermove', onMove);
			removeEventListener('scroll', forgetBounds, { capture: true });
			for (const target of [sceneTarget, glowA, glowB]) {
				gl.deleteTexture(target.texture);
				gl.deleteFramebuffer(target.framebuffer);
			}
			gl.deleteTexture(maskTexture);
			gl.deleteTexture(chargeTexture);
			for (const program of [scene, blur, composite]) gl.deleteProgram(program.program);
			canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			ready = false;
		};
	}

	$effect(() => untrack(start));

	$effect(() => {
		void config;
		untrack(refresh);
	});

	$effect(() => {
		if (introKey) untrack(replay);
	});
</script>

<div
	bind:this={container}
	class={['shape-waves', className]}
	data-ready={ready}
	style:background-color={backgroundColor}
	aria-hidden="true"
></div>

<style>
	.shape-waves {
		position: relative;
		isolation: isolate;
		width: 100%;
		height: 100%;
		overflow: hidden;
		pointer-events: none;
	}
	.shape-waves :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		opacity: 0;
		transition: opacity 600ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.shape-waves[data-ready='true'] :global(canvas) {
		opacity: 1;
	}
	@media (prefers-reduced-motion: reduce) {
		.shape-waves :global(canvas) {
			transition: none;
		}
	}
</style>
