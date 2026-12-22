<script module lang="ts">
	export type HoloMosaicSpectrum = 'full' | 'warm' | 'cool' | 'pearl';
	export type HoloMosaicFilter = 'none' | 'ascii' | 'dither';

	const MAX_WAVES = 6;
	const MAX_RENDER_SIZE = 2400;
	const TILE_PX = 52;
	// distance of the viewer from the surface, in surface heights
	const EYE = 1.15;
	const INTRO_SECONDS = 2.4;
	const WAVE_SECONDS = 4;

	const FILTERS: Record<HoloMosaicFilter, number> = { none: 0, dither: 1, ascii: 2 };
	// wavelength window in nm, and how far it is washed to pearl
	const SPECTRUMS: Record<HoloMosaicSpectrum, [number, number, number]> = {
		full: [400, 700, 0],
		warm: [565, 700, 0],
		cool: [405, 565, 0],
		pearl: [420, 690, 0.55]
	};

	type Point = { x: number; y: number };
	type Body = Point & { vx: number; vy: number };

	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uPixel;
uniform float uTime;
uniform float uClock;
uniform float uTile;
uniform vec2 uRot;
uniform float uGap;
uniform float uRound;
uniform float uBevel;
uniform float uScatter;
uniform float uTilt;
uniform float uSwirl;
uniform float uRipple;
uniform float uBands;
uniform float uSoft;
uniform float uIntensity;
uniform float uSaturation;
uniform vec3 uSpectrum;
uniform float uGlitter;
uniform float uSheen;
uniform float uGrain;
uniform vec3 uColor;
uniform vec3 uMetal;
uniform vec2 uLight;
uniform vec4 uHover;
uniform vec4 uWaves[${MAX_WAVES}];
uniform vec4 uIntro;
uniform float uFade;
uniform float uOpacity;
uniform float uLightMode;
uniform float uSeed;
uniform float uFrame;
uniform float uFilter;
uniform float uFilterSize;
out vec4 outColor;

float h21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float h31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vn3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y),
    f.z
  );
}

vec3 bump3y(vec3 x, vec3 yo) {
  return clamp(1.0 - x * x - yo, 0.0, 1.0);
}

// wavelength in nm to RGB (Zucconi's six-bump fit)
vec3 spectral(float w) {
  float x = clamp((w - 400.0) / 300.0, 0.0, 1.0);
  vec3 c1 = vec3(3.54585104, 2.93225262, 2.41593945);
  vec3 x1 = vec3(0.69549072, 0.49228336, 0.27699880);
  vec3 y1 = vec3(0.02312639, 0.15225084, 0.52607955);
  vec3 c2 = vec3(3.90307140, 3.21182957, 3.96587128);
  vec3 x2 = vec3(0.11748627, 0.86755042, 0.66077860);
  vec3 y2 = vec3(0.84897130, 0.88445281, 0.73949448);
  return bump3y(c1 * (x - x1), y1) + bump3y(c2 * (x - x2), y2);
}

vec3 band(float lam) {
  float window = smoothstep(380.0, 425.0, lam) * (1.0 - smoothstep(680.0, 780.0, lam));
  if (window <= 0.0) return vec3(0.0);
  return spectral(mix(uSpectrum.x, uSpectrum.y, clamp((lam - 380.0) / 400.0, 0.0, 1.0))) * window;
}

float boxDist(vec2 p, float b, float r, out vec2 grad) {
  vec2 q = abs(p) - b + r;
  vec2 m = max(q, 0.0);
  float outside = length(m);
  vec2 sg = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
  grad = outside > 0.0 ? sg * m / outside : sg * (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  return outside + min(max(q.x, q.y), 0.0) - r;
}

vec4 shade(vec2 frag, float solid) {
  vec2 c = frag - 0.5 * uRes;
  vec2 s = c / uRes.y;
  vec2 g = vec2(uRot.x * c.x + uRot.y * c.y, uRot.x * c.y - uRot.y * c.x) / uTile;
  vec2 id = floor(g);
  vec2 f = g - id - 0.5;
  vec2 gc = (id + 0.5) * uTile;
  vec2 cell = vec2(uRot.x * gc.x - uRot.y * gc.y, uRot.y * gc.x + uRot.x * gc.y) / uRes.y;
  vec2 seed = vec2(uSeed * 17.13, uSeed * 31.71);
  float h1 = h21(id + seed);
  float h2 = h21(id + seed + 19.7);
  float h3 = h21(id + seed + 41.3);

  // tiles flip in from the centre on mount, and over again behind each click wave
  float flip = 0.0;
  float presence = 1.0;
  if (uIntro.w > 0.0) {
    float k = clamp((uIntro.z - length(cell - uIntro.xy) * 0.85 - h1 * 0.22) / 0.75, 0.0, 1.0);
    float e = k * k * k * (k * (k * 6.0 - 15.0) + 10.0);
    flip = (1.0 - e) * 1.5707963;
    presence = e;
  }
  for (int i = 0; i < ${MAX_WAVES}; i++) {
    vec4 w = uWaves[i];
    if (w.w <= 0.0) continue;
    float k = clamp(((uClock - w.z) * 0.95 - length(cell - w.xy)) / 0.2, 0.0, 1.0);
    flip += k * k * (3.0 - 2.0 * k) * 3.1415927;
  }

  float ca = cos(flip);
  float sa = sin(flip);
  float squash = max(abs(ca), 0.02);
  float halfSize = 0.5 - 0.5 * uGap;
  vec2 grad;
  float d = boxDist(vec2(f.x / squash, f.y), halfSize, uRound * halfSize, grad);
  float aa = 1.2 / uTile;
  float aaD = mix(aa, aa / squash, abs(grad.x));
  float cover = mix((1.0 - smoothstep(-aaD, aaD, d)) * smoothstep(0.02, 0.08, abs(ca)), 1.0, solid);
  float alpha = cover * uOpacity;
  if (uFade > 0.0) {
    vec2 uv = frag / uRes;
    vec2 m = clamp(min(uv, 1.0 - uv) / max(uFade * 0.5, 1e-4), 0.0, 1.0);
    m = m * m * m * (m * (m * 6.0 - 15.0) + 10.0);
    alpha *= m.x * m.y;
  }
  if (alpha <= 0.002) return vec4(0.0);

  float edge = smoothstep(-0.02 - 0.07 * uBevel, 0.0, d) * uBevel;
  float inner = smoothstep(0.0, -0.09, d);
  vec3 n = normalize(vec3((vec2(h2, h3) - 0.5) * (0.5 * uTilt) + grad * edge * 0.55, 1.0));
  n = vec3(n.x * ca + n.z * sa, n.y, abs(n.z * ca - n.x * sa));
  vec3 N = vec3(uRot.x * n.x - uRot.y * n.y, uRot.y * n.x + uRot.x * n.y, n.z);
  vec2 hv = cell - uHover.xy;
  float hw = exp(-dot(hv, hv) / (uHover.z * uHover.z)) * uHover.w;
  N = normalize(N + vec3(-hv / uHover.z * hw * 1.3, 0.0));
  float turn = abs(sin(flip));

  // diffraction grating: groove direction drifts across the surface, colour follows the light angle
  float t = uTime;
  float flow = vn3(vec3(s * (1.4 * uSwirl) + seed * 0.013, t * 0.05));
  vec2 rc = vec2(0.15 + 0.22 * sin(t * 0.07), -0.05 + 0.16 * cos(t * 0.053));
  float rip = sin(length(s - rc) * 26.0 - t * 1.2) * 0.5 + 0.5;
  float phi = 6.2831853 * mix(flow, h1, uScatter) + uRipple * 0.9 * rip;
  vec3 T = vec3(cos(phi), sin(phi), 0.0);
  T = normalize(T - dot(T, N) * N);
  vec3 V = normalize(vec3(-s, ${EYE.toFixed(2)}));
  vec3 L = normalize(vec3(uLight, 1.0));
  float D = 1450.0 * uBands;
  vec3 sh = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float a = float(k) * 2.39996 + 0.7;
    vec3 Lk = normalize(vec3(uLight + vec2(cos(a), sin(a)) * sqrt((float(k) + 0.5) / 3.0) * uSoft, 1.0));
    float x = abs(dot(Lk + V, T)) * D;
    sh += band(x) + 0.6 * band(x * 0.5);
  }
  sh *= presence * (0.62 + 0.38 * inner) / 3.0;
  float lum = dot(sh, vec3(0.2126, 0.7152, 0.0722));
  sh = mix(vec3(lum), sh, uSaturation);
  sh = mix(sh, vec3(lum * 1.15 + 0.08 * presence), uSpectrum.z * 0.6);

  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  float wide = pow(ndh, 34.0);
  float tight = pow(ndh, 700.0);
  vec2 spot = uLight * ${EYE.toFixed(2)};
  float pool = pow(max(1.0 - length(s - spot) * 2.1, 0.0), 2.5) * uSheen;

  float spark = 0.0;
  vec3 sparkColor = vec3(1.0);
  if (uGlitter > 0.0) {
    vec2 gq = frag / (uPixel * 6.0);
    vec2 gid = floor(gq) + seed;
    float gh = h21(gid + 3.7);
    if (gh < 0.05 + 0.25 * uGlitter) {
      vec2 off = vec2(h21(gid + 1.3), h21(gid + 5.9)) - 0.5;
      float r = length(fract(gq) - 0.5 - off * 0.45);
      vec3 gn = normalize(vec3((vec2(h21(gid + 9.1), h21(gid + 2.2)) - 0.5) * 0.7 + N.xy, 1.0));
      float twinkle = 0.55 + 0.45 * sin(t * (2.0 + 5.0 * gh) + gh * 70.0);
      spark = smoothstep(0.991, 0.9995, dot(gn, H)) * (1.0 - smoothstep(0.07, 0.24, r)) * twinkle * presence * uGlitter;
      sparkColor = spectral(420.0 + 260.0 * h21(gid + 7.7));
    }
  }

  float grainNoise = h31(vec3(floor(frag / uPixel), uFrame)) - 0.5;
  vec3 col;
  if (uLightMode > 0.5) {
    // printed foil on paper: the spectrum becomes ink over the base colour
    float top = max(max(sh.r, sh.g), sh.b);
    float ink = top * uIntensity;
    vec3 hue = sh / max(top, 1e-3);
    float chroma = (top - min(min(sh.r, sh.g), sh.b)) / max(top, 1e-3);
    hue = clamp(mix(vec3(dot(hue, vec3(0.2126, 0.7152, 0.0722))), hue, 1.35) * 0.92, 0.0, 1.0);
    hue = mix(uMetal * 0.85, hue, smoothstep(0.08, 0.45, chroma));
    float density = 0.86 * smoothstep(0.0, 0.85, ink);
    vec3 paper = uColor * (1.0 - 0.035 * (1.0 - wide) - 0.05 * edge) + uMetal * (0.08 * tight);
    col = mix(paper, hue * mix(vec3(1.0), uColor, 0.15), density);
    col = mix(col, sparkColor * 0.9, min(spark * 1.4, 0.9));
    col -= abs(grainNoise) * uGrain * 0.35 * clamp(density * 1.6 + spark, 0.0, 1.0);
    col = mix(col, uColor, 0.12 * (1.0 - wide) * (1.0 - density) * pool);
  } else {
    vec3 base = uColor + vec3(0.018, 0.018, 0.024);
    col = base + uMetal * (0.025 + 0.07 * wide + 1.1 * tight + 0.2 * pool + 0.55 * turn * turn) * (0.75 + 0.25 * inner);
    col += sh * (1.65 * uIntensity);
    col += mix(sparkColor, vec3(1.0), 0.45) * spark * 2.4;
    col = col * (1.0 + col / 5.0) / (1.0 + col * 0.55);
    col += grainNoise * uGrain * 0.24;
  }
  col = clamp(col, 0.0, 1.0);
  return vec4(col * alpha, alpha);
}

float bayer(vec2 p) {
  int i = int(mod(p.x, 4.0)) + int(mod(p.y, 4.0)) * 4;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[i]) + 0.5) / 16.0;
}

// 5x5 bitmap glyphs from blank to dense, packed one bit per pixel
float glyph(float level, vec2 uv) {
  int codes[8] = int[8](0, 4194304, 131200, 14336, 459200, 145536, 703136, 11512810);
  vec2 g = floor(uv * 7.0) - 1.0;
  if (g.x < 0.0 || g.y < 0.0 || g.x > 4.0 || g.y > 4.0) return 0.0;
  int code = codes[int(clamp(level * 8.0, 0.0, 7.0))];
  return float((code >> (int(g.x) + 5 * int(4.0 - g.y))) & 1);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  if (uFilter > 1.5) {
    float size = max(4.0, floor(uPixel * 10.0 * uFilterSize + 0.5));
    vec2 cellId = floor(frag / size);
    vec4 sampled = shade((cellId + 0.5) * size, 1.0);
    if (sampled.a <= 0.002) {
      outColor = vec4(0.0);
      return;
    }
    vec3 col = sampled.rgb / sampled.a;
    float ink = pow(clamp(length(col - uColor) * 1.25, 0.0, 1.0), 0.85);
    float on = glyph(ink, (frag - cellId * size) / size);
    float top = max(max(col.r, col.g), col.b);
    vec3 tone = uLightMode > 0.5 ? col * 0.82 : mix(col, col / max(top, 0.25), 0.4);
    float alpha = on * sampled.a;
    outColor = vec4(clamp(tone, 0.0, 1.0) * alpha, alpha);
  } else if (uFilter > 0.5) {
    float size = max(1.0, floor(uPixel * 2.0 * uFilterSize + 0.5));
    vec2 cellId = floor(frag / size);
    vec4 sampled = shade((cellId + 0.5) * size, 0.0);
    float threshold = bayer(cellId);
    float alpha = sampled.a >= 0.999 ? 1.0 : step(threshold, sampled.a);
    if (alpha <= 0.0) {
      outColor = vec4(0.0);
      return;
    }
    vec3 col = sampled.rgb / max(sampled.a, 1e-3);
    vec3 levels = clamp(uColor + floor((col - uColor) * 4.0 + threshold) / 4.0, 0.0, 1.0);
    outColor = vec4(levels * alpha, alpha);
  } else {
    outColor = shade(frag, 0.0);
  }
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	// props may arrive as strings from markup; fall back when they do not parse
	const num = (value: unknown, fallback: number) => {
		const parsed = Number(value);
		return Number.isFinite(parsed) ? parsed : fallback;
	};

	const spring = (body: Body, target: Point, stiffness: number, damping: number, dt: number) => {
		body.vx += (stiffness * (target.x - body.x) - damping * body.vx) * dt;
		body.vy += (stiffness * (target.y - body.y) - damping * body.vy) * dt;
		body.x += body.vx * dt;
		body.y += body.vy * dt;
	};
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Base colour of the tiles, and the paper in light mode. */
		color?: string;
		/** Colour of the specular highlights and tile edges. */
		metalColor?: string;
		/** Which part of the rainbow the foil splits light into. */
		spectrum?: HoloMosaicSpectrum;
		/** Tile size; 1 is 52px. */
		tileSize?: number;
		/** Gap between tiles, as a share of a tile. */
		gap?: number;
		/** Corner rounding, 0 to 1. */
		roundness?: number;
		/** Width of the bevelled edge, 0 to 1. */
		bevel?: number;
		/** Grid rotation, in degrees. */
		rotation?: number;
		/** How much each tile's grating differs from its neighbours, 0 to 1. */
		scatter?: number;
		/** How much each tile leans on its own. */
		tilt?: number;
		/** Scale of the flow in the grating direction. */
		swirl?: number;
		/** Strength of the travelling ripple rings. */
		ripple?: number;
		/** Spacing of the colour bands. */
		bands?: number;
		/** Size of the light, 0 (sharp bands) to 1 (soft). */
		softness?: number;
		intensity?: number;
		/** Colour of the split light; 0 leaves silver foil. */
		saturation?: number;
		/** Twinkling flecks, 0 to 1. */
		glitter?: number;
		/** Pool of light around the light source. */
		sheen?: number;
		grain?: number;
		speed?: number;
		/** Seed for a different arrangement. */
		variation?: number;
		/** Render as ASCII glyphs or ordered dither. */
		filter?: HoloMosaicFilter;
		/** Cell size of the filter. */
		filterSize?: number;
		/** Fade the edges into the page, 0 to 1. */
		fade?: number;
		opacity?: number;
		/** Flip the tiles in from the centre on mount. */
		intro?: boolean;
		/** The light follows the pointer and nearby tiles lean toward it. */
		mouseInteraction?: boolean;
		mouseStrength?: number;
		/** Reach of the lean around the pointer, as a share of the height. */
		mouseRadius?: number;
		/** Send a wave of flipping tiles out from each click. */
		flipOnClick?: boolean;
		/** Printed foil on a light base. */
		lightMode?: boolean;
		paused?: boolean;
		/** Device pixel ratio to render at; the screen's, up to 2, by default. */
		dpr?: number;
	}

	let {
		color = '#0a0a0a',
		metalColor = '#e9fbf3',
		spectrum = 'full',
		tileSize = 1,
		gap = 0.08,
		roundness = 0.15,
		bevel = 0.35,
		rotation = 0,
		scatter = 0.3,
		tilt = 0.35,
		swirl = 1,
		ripple = 0.6,
		bands = 1.3,
		softness = 0.5,
		intensity = 1.25,
		saturation = 0.1,
		glitter = 0.85,
		sheen = 0.8,
		grain = 0.08,
		speed = 0.5,
		variation = 0,
		filter = 'none',
		filterSize = 1,
		fade = 0,
		opacity = 1,
		intro = true,
		mouseInteraction = true,
		mouseStrength = 1,
		mouseRadius = 0.25,
		flipOnClick = true,
		lightMode = false,
		paused = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let host: HTMLDivElement;
	// bumped when a lost context comes back, to build everything again
	let generation = $state(0);
	let refresh: (() => void) | undefined;

	const look = $derived({
		color: String(color),
		metalColor: String(metalColor),
		spectrum: SPECTRUMS[spectrum] ?? SPECTRUMS.full,
		tile: clamp(num(tileSize, 1), 0.2, 6),
		gap: clamp(num(gap, 0), 0, 0.6),
		roundness: clamp(num(roundness, 0), 0, 1),
		bevel: clamp(num(bevel, 0), 0, 1),
		rotation: (num(rotation, 0) * Math.PI) / 180,
		scatter: clamp(num(scatter, 0), 0, 1),
		tilt: clamp(num(tilt, 0), 0, 2),
		swirl: clamp(num(swirl, 0), 0, 5),
		ripple: clamp(num(ripple, 0), 0, 3),
		bands: clamp(num(bands, 1), 0.3, 3),
		softness: clamp(num(softness, 0), 0, 1),
		intensity: Math.max(0, num(intensity, 0)),
		saturation: clamp(num(saturation, 0), 0, 1.5),
		glitter: clamp(num(glitter, 0), 0, 1),
		sheen: clamp(num(sheen, 0), 0, 2),
		grain: clamp(num(grain, 0), 0, 1),
		speed: Math.max(0, num(speed, 0)),
		variation: num(variation, 0),
		filter: FILTERS[filter] ?? 0,
		filterSize: clamp(num(filterSize, 1), 0.5, 4),
		fade: clamp(num(fade, 0), 0, 1),
		opacity: clamp(num(opacity, 1), 0, 1),
		intro,
		mouseInteraction,
		mouseStrength: clamp(num(mouseStrength, 0), 0, 3),
		mouseRadius: clamp(num(mouseRadius, 0.25), 0.05, 1),
		flipOnClick,
		lightMode,
		paused,
		dpr
	});

	$effect(() => {
		void generation;
		return untrack(mount);
	});

	// a sleeping loop has to repaint when a prop changes
	$effect(() => {
		void look;
		refresh?.();
	});

	function mount() {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', {
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		const program = gl && link(gl);
		if (!gl || !program) return; // no WebGL2: leave the box empty
		canvas.setAttribute('aria-hidden', 'true');
		host.append(canvas);
		const vao = gl.createVertexArray();
		const uniform: Record<string, WebGLUniformLocation | null> = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const name = gl.getActiveUniform(program, i)!.name.replace(/\[0\]$/, '');
			uniform[name] = gl.getUniformLocation(program, name);
		}

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const toRgb = (value: string, fallback: number[]) => {
			if (!probe || !value) return fallback;
			probe.clearRect(0, 0, 1, 1);
			probe.fillStyle = '#000000';
			probe.fillStyle = /^[0-9a-f]{3,8}$/i.test(value) ? `#${value}` : value;
			probe.fillRect(0, 0, 1, 1);
			return [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => v / 255);
		};

		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const waveData = new Float32Array(MAX_WAVES * 4);
		let waves: (Point & { start: number })[] = [];
		let time = 17 + (look.variation % 97) * 3.1;
		let clock = 0;
		let frameCount = 0;
		let introClock = look.intro && !reduce && !look.paused ? 0 : INTRO_SECONDS;
		let started = false;
		let width = 1;
		let height = 1;
		let ratio = 1;
		let colorKey = '';
		let base = [0.04, 0.04, 0.04];
		let metal = [0.91, 0.98, 0.95];
		const pointer = { x: 0, y: 0, inside: false };
		// the light the foil reflects, and the dent that follows the pointer
		const light = { x: 0, y: 0, vx: 0, vy: 0, placed: false };
		const hover = { x: 0, y: 0, vx: 0, vy: 0, presence: 0, placed: false };
		let follow = 0;
		let raf = 0;
		let last = 0;
		let visible = true;
		let lost = false;

		const aspect = () => width / Math.max(height, 1);

		// with no pointer the light drifts slowly around the surface
		const wander = () => ({
			x: 0.46 * aspect() * Math.cos(time * 0.29 + 0.4),
			y: 0.36 * Math.sin(time * 0.41 + 1.1)
		});

		// CSS px to the shader's height-normalised space, centred, y up
		const toSurface = (px: number, py: number): Point => ({
			x: (px - width / 2) / height,
			y: (height / 2 - py) / height
		});

		const render = () => {
			if (lost) return;
			const key = `${look.color}|${look.metalColor}`;
			if (key !== colorKey) {
				colorKey = key;
				base = toRgb(look.color, base);
				metal = toRgb(look.metalColor, metal);
			}
			const u = uniform;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(program);
			gl.bindVertexArray(vao);
			waveData.fill(0);
			waves.forEach((wave, index) => waveData.set([wave.x, wave.y, wave.start, 1], index * 4));
			gl.uniform2f(u.uRes, canvas.width, canvas.height);
			gl.uniform1f(u.uPixel, ratio);
			gl.uniform1f(u.uTime, time);
			gl.uniform1f(u.uClock, clock);
			gl.uniform1f(u.uTile, TILE_PX * look.tile * ratio);
			gl.uniform2f(u.uRot, Math.cos(look.rotation), Math.sin(look.rotation));
			gl.uniform1f(u.uGap, look.gap);
			gl.uniform1f(u.uRound, look.roundness);
			gl.uniform1f(u.uBevel, look.bevel);
			gl.uniform1f(u.uScatter, look.scatter);
			gl.uniform1f(u.uTilt, look.tilt);
			gl.uniform1f(u.uSwirl, look.swirl);
			gl.uniform1f(u.uRipple, look.ripple);
			gl.uniform1f(u.uBands, look.bands);
			gl.uniform1f(u.uSoft, 0.02 + 0.2 * look.softness);
			gl.uniform1f(u.uIntensity, look.intensity);
			gl.uniform1f(u.uSaturation, look.saturation);
			gl.uniform3fv(u.uSpectrum, look.spectrum);
			gl.uniform1f(u.uGlitter, look.glitter);
			gl.uniform1f(u.uSheen, look.sheen);
			gl.uniform1f(u.uGrain, look.grain);
			gl.uniform3fv(u.uColor, base);
			gl.uniform3fv(u.uMetal, metal);
			gl.uniform2f(u.uLight, light.x / EYE, light.y / EYE);
			gl.uniform4f(u.uHover, hover.x, hover.y, look.mouseRadius, 0.8 * hover.presence * look.mouseStrength);
			gl.uniform4fv(u.uWaves, waveData);
			gl.uniform4f(u.uIntro, 0, 0, introClock, introClock < INTRO_SECONDS ? 1 : 0);
			gl.uniform1f(u.uFade, look.fade);
			gl.uniform1f(u.uOpacity, look.opacity);
			gl.uniform1f(u.uLightMode, look.lightMode ? 1 : 0);
			gl.uniform1f(u.uSeed, (look.variation % 1000) * 0.618);
			gl.uniform1f(u.uFrame, frameCount % 613);
			gl.uniform1f(u.uFilter, look.filter);
			gl.uniform1f(u.uFilterSize, look.filterSize);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const resize = () => {
			width = Math.max(1, host.clientWidth);
			height = Math.max(1, host.clientHeight);
			const wanted = Math.min(look.dpr || devicePixelRatio || 1, 2);
			const longest = Math.max(width, height) * wanted;
			const scale = longest > MAX_RENDER_SIZE ? (wanted * MAX_RENDER_SIZE) / longest : wanted;
			const w = Math.max(1, Math.round(width * scale));
			const h = Math.max(1, Math.round(height * scale));
			if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
			ratio = h / height;
			if (!light.placed) Object.assign(light, wander(), { placed: true });
			render();
		};

		const frame = (now: number) => {
			raf = 0;
			if (!visible || document.hidden || lost) return;
			const dt = last && started ? Math.min(0.05, (now - last) / 1000) : 0;
			last = now;
			started = true;
			const moving = !look.paused && !reduce;
			if (moving) {
				frameCount += 1;
				clock += dt;
				introClock += dt;
				time += dt * look.speed;
				waves = waves.filter((wave) => clock - wave.start < WAVE_SECONDS);
			} else introClock = INTRO_SECONDS;

			const active = look.mouseInteraction && pointer.inside && !reduce;
			const target = active ? toSurface(pointer.x, pointer.y) : null;
			follow += ((active ? 1 : 0) - follow) * (1 - Math.exp(-dt / (active ? 0.45 : 1.2)));
			const home = wander();
			const goal = target
				? { x: home.x + (target.x - home.x) * follow, y: home.y + (target.y - home.y) * follow }
				: home;
			if (dt > 0) spring(light, goal, 38, 11, dt);
			if (target) {
				if (!hover.placed) Object.assign(hover, target, { vx: 0, vy: 0, placed: true });
				if (dt > 0) spring(hover, target, 90, 18, dt);
			}
			const shown = target ? 1 : 0;
			hover.presence +=
				(shown - hover.presence) * (1 - Math.exp(-dt / (shown > hover.presence ? 0.3 : 0.6)));
			if (!target && hover.presence < 0.001) hover.placed = false;
			render();

			const settling =
				Math.abs(shown - hover.presence) > 0.002 ||
				Math.hypot(light.vx, light.vy) > 0.0005 ||
				Math.hypot(goal.x - light.x, goal.y - light.y) > 0.0005 ||
				Math.hypot(hover.vx, hover.vy) > 0.0005;
			const animating = moving && (look.speed > 0 || introClock < INTRO_SECONDS || waves.length > 0);
			if (animating || settling) raf = requestAnimationFrame(frame);
			else last = 0;
		};

		const wake = () => {
			if (!raf && visible && !document.hidden && !lost) raf = requestAnimationFrame(frame);
		};
		refresh = () => {
			if (!raf) render();
			wake();
		};

		const locate = (event: PointerEvent) => {
			const rect = host.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};

		// listen on the window so content layered over the background does not block the pointer
		const onMove = (event: PointerEvent) => {
			Object.assign(pointer, locate(event));
			wake();
		};
		const onDown = (event: PointerEvent) => {
			if (!look.mouseInteraction || !look.flipOnClick || event.button !== 0 || reduce || look.paused) return;
			// clicks on controls layered over the tiles do not send a wave
			if (
				event.target instanceof Element &&
				event.target.closest('a, button, input, textarea, select, label, [role="button"]')
			)
				return;
			const spot = locate(event);
			if (!spot.inside) return;
			waves.push({ ...toSurface(spot.x, spot.y), start: clock });
			while (waves.length > MAX_WAVES) waves.shift();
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
		const onLost = (event: Event) => {
			event.preventDefault();
			lost = true;
			cancelAnimationFrame(raf);
			raf = 0;
		};
		const onRestored = () => generation++;

		const sizes = new ResizeObserver(resize);
		sizes.observe(host);
		const sight = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (!visible) return;
			last = 0;
			wake();
		});
		sight.observe(host);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown);
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		canvas.addEventListener('webglcontextlost', onLost);
		canvas.addEventListener('webglcontextrestored', onRestored);
		resize();
		wake();

		return () => {
			cancelAnimationFrame(raf);
			refresh = undefined;
			sizes.disconnect();
			sight.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			canvas.removeEventListener('webglcontextlost', onLost);
			canvas.removeEventListener('webglcontextrestored', onRestored);
			if (!gl.isContextLost()) {
				gl.deleteVertexArray(vao);
				gl.deleteProgram(program);
				gl.getExtension('WEBGL_lose_context')?.loseContext();
			}
			canvas.remove();
		};
	}

	function link(gl: WebGL2RenderingContext) {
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
		gl.linkProgram(program);
		if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
		gl.deleteProgram(program);
		return null;
	}
</script>

<div bind:this={host} class={['holo-mosaic', className]} {...rest}></div>

<style>
	.holo-mosaic {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.holo-mosaic :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
