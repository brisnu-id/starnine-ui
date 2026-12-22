<script module lang="ts">
	import { Geometry, Mesh, Program, Renderer, RenderTarget, Texture, Triangle } from 'ogl';

	export type CrystalizedBallPreset =
		'plasma' | 'aurora' | 'nebula' | 'ember' | 'frost' | 'solar' | 'eclipse' | 'abyss';
	export type CrystalizedBallMotion = 'rise' | 'fall' | 'drift' | 'orbit';
	export type CrystalizedBallShape = 'square' | 'round';

	type Rgb = [number, number, number];

	type Look = {
		color: string;
		strands: number;
		crackle: number;
		flares: number;
		glow: number;
		sparks: number;
		particleCount: number;
		fill: number;
		motion: CrystalizedBallMotion;
		particleShape: CrystalizedBallShape;
		depth: number;
		sway: number;
		twinkle: number;
		haze: number;
		dustSpeed: number;
	};

	type Palette = {
		rim: Rgb;
		rimHot: Rgb;
		rimMid: Rgb;
		rimDeep: Rgb;
		spark: Rgb;
		sparkGlow: Rgb;
		haze: Rgb;
		edge: Rgb;
		tones: Rgb[];
	};

	/** Every prop resolved against its preset, plus the palette derived from the colour. */
	type Config = Omit<Look, 'color'> & {
		light: boolean;
		palette: Palette;
		size: number;
		speed: number;
		interactive: boolean;
		hoverStrength: number;
		intro: boolean;
		paused: boolean;
	};

	type Strands = {
		harmonics: number[];
		rates: number[];
		phases: number[];
		flareHarmonics: number[];
		flareRates: number[];
		flarePhases: number[];
	};

	type Arc = {
		start: number;
		span: number;
		curl: number;
		life: number;
		duration: number;
		drift: number;
		strength: number;
	};

	type DustLayer = {
		requested: number;
		home: Texture;
		seed: Texture;
		points: Mesh;
		read: RenderTarget | null;
		write: RenderTarget | null;
	};

	// Brand green is the default look; the others stay within the NU palette plus one purple accent.
	const plasma: Look = {
		color: '#19b378',
		strands: 6,
		crackle: 0.85,
		flares: 0.65,
		glow: 0.9,
		sparks: 0.6,
		particleCount: 15000,
		fill: 0.5,
		motion: 'rise',
		particleShape: 'square',
		depth: 0.6,
		sway: 0.5,
		twinkle: 0.5,
		haze: 0.7,
		dustSpeed: 1
	};

	const presets: Record<CrystalizedBallPreset, Look> = {
		plasma,
		aurora: {
			...plasma,
			color: '#6fddad',
			strands: 5,
			crackle: 0.6,
			flares: 0.5,
			glow: 0.8,
			sparks: 0.45
		},
		nebula: {
			...plasma,
			color: '#b392ff',
			crackle: 1,
			flares: 0.5,
			particleCount: 18000,
			fill: 0.45,
			depth: 0.5,
			sway: 0.4,
			twinkle: 0.6,
			haze: 0.8,
			dustSpeed: 1.2
		},
		ember: {
			...plasma,
			color: '#3dca8f',
			strands: 5,
			crackle: 0.9,
			flares: 0.8,
			glow: 1,
			sparks: 0.8,
			particleCount: 12000,
			fill: 0.35,
			particleShape: 'round',
			depth: 0.7,
			sway: 0.3,
			twinkle: 0.7,
			haze: 0.9,
			dustSpeed: 1.6
		},
		frost: {
			...plasma,
			color: '#d0f6e4',
			strands: 3,
			crackle: 0.3,
			flares: 0.3,
			glow: 0.6,
			sparks: 0.2,
			particleCount: 16000,
			fill: 0.6,
			motion: 'fall',
			particleShape: 'round',
			depth: 0.8,
			sway: 0.4,
			twinkle: 0.4,
			haze: 0.5,
			dustSpeed: 0.7
		},
		solar: {
			...plasma,
			color: '#a3eccb',
			crackle: 0.7,
			flares: 1,
			glow: 1.1,
			sparks: 0.5,
			fill: 0.55,
			motion: 'orbit',
			sway: 0.7,
			haze: 0.8
		},
		eclipse: {
			...plasma,
			color: '#ffffff',
			strands: 4,
			crackle: 0.5,
			flares: 0.4,
			glow: 0.7,
			sparks: 0.35,
			particleCount: 14000,
			motion: 'drift',
			depth: 0.7,
			haze: 0.5,
			dustSpeed: 0.8
		},
		abyss: {
			...plasma,
			color: '#7c4dfc',
			strands: 5,
			crackle: 0.55,
			flares: 0.6,
			sparks: 0.4,
			particleCount: 20000,
			fill: 0.8,
			motion: 'orbit',
			particleShape: 'round',
			depth: 0.8,
			sway: 0.8,
			haze: 0.6,
			dustSpeed: 0.9
		}
	};

	const MOTION_ID: Record<CrystalizedBallMotion, number> = { rise: 0, fall: 1, drift: 2, orbit: 3 };
	const SHAPE_ID: Record<CrystalizedBallShape, number> = { square: 0, round: 1 };
	const MAX_STRANDS = 8;
	const MAX_ARCS = 4;
	const MAX_PARTICLES = 40000;
	/** Dust state lives in textures this many texels wide. */
	const STATE_WIDTH = 256;
	/** Upper bound on canvas pixels; the pixel ratio drops on very large boxes. */
	const PIXEL_BUDGET = 4.5e6;
	const INTRO_SECONDS = 2.2;
	/** How long the dust keeps simulating after the last touch, before it is snapped back. */
	const SETTLE_SECONDS = 7;
	const TAU = Math.PI * 2;
	const WHITE: Rgb = [1, 1, 1];
	const BLACK: Rgb = [0, 0, 0];
	const FALLBACK: Rgb = [0.098, 0.702, 0.471];

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
	const smoothstep = (edge0: number, edge1: number, value: number) => {
		const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
		return t * t * (3 - 2 * t);
	};
	const easeOut = (t: number) => 1 - (1 - t) ** 3;
	const wrapAngle = (angle: number) => angle - TAU * Math.floor((angle + Math.PI) / TAU);
	const lerpRgb = (a: number[], b: number[], t: number) =>
		a.map((v, i) => v + (b[i] - v) * t) as Rgb;

	let probe: CanvasRenderingContext2D | null | undefined;

	/** Resolves any CSS colour through a 1px canvas; unparsable input gives the fallback. */
	function parseColor(value: string): Rgb {
		probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		if (!probe) return FALLBACK;
		probe.fillStyle = '#010203';
		probe.fillStyle = value;
		if (probe.fillStyle === '#010203') return FALLBACK;
		probe.clearRect(0, 0, 1, 1);
		probe.fillRect(0, 0, 1, 1);
		const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
		return [r / 255, g / 255, b / 255];
	}

	const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
	const toGamma = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

	function toOklab(rgb: number[]): Rgb {
		const [r, g, b] = rgb.map(toLinear);
		const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
		const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
		const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
		return [
			0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
			1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
			0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
		];
	}

	function fromOklab([L, a, b]: number[]): Rgb {
		const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
		const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
		const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
		return [
			4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
			-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
			-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
		].map((v) => clamp(toGamma(clamp(v, 0, 1)), 0, 1)) as Rgb;
	}

	const mixOklab = (a: Rgb, b: Rgb, t: number) => fromOklab(lerpRgb(toOklab(a), toOklab(b), t));

	/** Rotates the hue (degrees), nudges the lightness and scales the chroma of a colour. */
	function retone(rgb: Rgb, hue: number, lightness: number, chroma: number): Rgb {
		const [L, a, b] = toOklab(rgb);
		const c = Math.hypot(a, b) * chroma;
		const h = Math.atan2(b, a) + (hue * Math.PI) / 180;
		return fromOklab([clamp(L + lightness, 0, 1), c * Math.cos(h), c * Math.sin(h)]);
	}

	/** Same hue, but pinned to an absolute lightness (and never fully grey). */
	function pinLightness(rgb: Rgb, hue: number, lightness: number, chroma: number): Rgb {
		const [, a, b] = toOklab(rgb);
		const c = Math.max(Math.hypot(a, b) * chroma, 0.02);
		const h = Math.atan2(b, a) + (hue * Math.PI) / 180;
		return fromOklab([clamp(lightness, 0, 1), c * Math.cos(h), c * Math.sin(h)]);
	}

	function buildPalette(color: Rgb, light: boolean): Palette {
		if (light) {
			const ink = pinLightness(color, 0, Math.min(toOklab(color)[0], 0.62), 1.15);
			return {
				rim: ink,
				rimHot: ink,
				rimMid: ink,
				rimDeep: pinLightness(color, 0, 0.72, 0.8),
				spark: pinLightness(color, 0, 0.6, 1.2),
				sparkGlow: pinLightness(color, 0, 0.78, 0.8),
				haze: pinLightness(color, 0, 0.8, 0.6),
				edge: pinLightness(color, 0, 0.72, 0.8),
				tones: [
					pinLightness(color, 0, 0.56, 1.1),
					pinLightness(color, 16, 0.6, 1.05),
					pinLightness(color, -16, 0.5, 1.1),
					pinLightness(color, 0, 0.66, 0.9),
					pinLightness(color, 0, 0.74, 0.7)
				]
			};
		}
		return {
			rim: color,
			rimHot: lerpRgb(color, WHITE, 0.72),
			rimMid: lerpRgb(color, BLACK, 0.15),
			rimDeep: lerpRgb(color, BLACK, 0.45),
			spark: lerpRgb(color, WHITE, 0.45),
			sparkGlow: retone(color, 0, -0.15, 1),
			haze: lerpRgb(color, BLACK, 0.6),
			edge: retone(color, 0, -0.3, 0.9),
			tones: [
				retone(color, 0, -0.06, 1),
				retone(color, 16, -0.02, 1),
				retone(color, -16, -0.12, 1.05),
				retone(mixOklab(color, WHITE, 0.25), 0, 0.04, 1),
				mixOklab(color, WHITE, 0.7)
			]
		};
	}

	/** Small deterministic generator (mulberry32), so every mount draws the same rim and dust. */
	function seeded(start: number) {
		let state = start >>> 0;
		return () => {
			state = (state + 0x6d2b79f5) >>> 0;
			let t = state;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	/** Four wave harmonics (slow to fast) plus four flare parameters for each of the rim strands. */
	function buildStrands(): Strands {
		const random = seeded(99);
		const bands = [
			[6, 12, 0.6, 1.6],
			[18, 34, 1.5, 3.5],
			[40, 70, 3, 7],
			[80, 130, 6, 12]
		];
		const out: Strands = {
			harmonics: [],
			rates: [],
			phases: [],
			flareHarmonics: [],
			flareRates: [],
			flarePhases: []
		};
		for (let strand = 0; strand < MAX_STRANDS; strand++) {
			for (const [low, high, slow, fast] of bands) {
				out.harmonics.push(Math.round(low + random() * (high - low)));
				out.rates.push((slow + random() * (fast - slow)) * (random() < 0.5 ? -1 : 1));
				out.phases.push(random() * TAU);
			}
			for (let k = 0; k < 3; k++) {
				out.flareHarmonics.push(4 + Math.floor(random() * 6));
				out.flareRates.push((0.4 + random() * 0.8) * (random() < 0.5 ? -1 : 1));
				out.flarePhases.push(random() * TAU);
			}
			const lead = strand === 0;
			out.flareHarmonics.push(lead ? 0.75 : 0.95 + random() * 0.3);
			out.flareRates.push(lead ? 1.15 : 0.8 + random() * 0.2);
			out.flarePhases.push(lead ? 1 : 0.7 + random() * 0.25);
		}
		return out;
	}

	/**
	 * Scatters dust in the unit sphere, denser toward the bottom and along the glass. Each texel of `home`
	 * holds x, y, z and a tone index; each texel of `seed` holds size, phase, period and travel.
	 */
	function scatterDust(count: number) {
		const random = seeded(1337);
		const rows = Math.max(1, Math.ceil(count / STATE_WIDTH));
		const home = new Float32Array(STATE_WIDTH * rows * 4);
		const seed = new Float32Array(STATE_WIDTH * rows * 4);
		let placed = 0;
		for (let tries = 0; placed < count && tries < count * 80; tries++) {
			let x: number;
			let y: number;
			let tone: number;
			if (random() < 0.28) {
				// a ring of grains hugging the glass
				const angle = random() * TAU;
				const radius = 0.87 + Math.sqrt(random()) * 0.105;
				x = Math.cos(angle) * radius;
				y = Math.sin(angle) * radius;
				if (random() > smoothstep(-0.6, 0.3, -y)) continue;
				const pick = random();
				tone = pick < 0.5 ? 3 : pick < 0.8 ? 2 : 1;
			} else {
				x = random() * 2 - 1;
				y = random() * 2 - 1;
				const radius = Math.hypot(x, y);
				if (radius > 0.975) continue;
				const bowl = smoothstep(-0.25, 0.85, -y) ** 1.3;
				const rim = smoothstep(0.66, 0.96, radius) * smoothstep(-0.7, 0.3, -y);
				const weight = Math.max(bowl, rim * 0.9);
				if (random() > 0.012 + 0.988 * weight) continue;
				if (weight < 0.12) tone = 4;
				else {
					const pick = random();
					tone = pick < 0.32 ? 0 : pick < 0.52 ? 1 : pick < 0.8 ? 2 : 3;
				}
			}
			const chord = Math.sqrt(Math.max(0, 0.95 - x * x - y * y));
			home.set([x, y, (random() * 2 - 1) * chord, tone], placed * 4);
			seed.set(
				[
					tone === 4 ? 1.8 : random() < 0.22 ? 2.1 : 1.3,
					random(),
					2.5 + random() * 3.5,
					0.16 + random() * 0.26
				],
				placed * 4
			);
			placed++;
		}
		return { home, seed, count: placed, rows };
	}

	const passVertex = /* glsl */ `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = vec4(position, 0.0, 1.0);
}
`;

	const hashChunk = /* glsl */ `
uint pcg(uint v) {
	v = v * 747796405u + 2891336453u;
	uint w = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
	return (w >> 22u) ^ w;
}

float hashFloat(uint v) {
	return float(pcg(v)) * (1.0 / 4294967295.0);
}
`;

	const dustChunk = /* glsl */ `
uniform float uDustClock;
uniform vec2 uTilt;
uniform float uMotion;
uniform float uFill;

vec3 reshapeFill(vec3 p, out float spread) {
	float bend = exp2((0.5 - uFill) * 1.8);
	float h = clamp((p.y + 1.0) * 0.5, 0.0, 1.0);
	float y = 2.0 * pow(h, bend) - 1.0;
	float from = sqrt(max(1.0 - p.y * p.y, 1e-4));
	float to = sqrt(max(1.0 - y * y, 0.0));
	spread = clamp(bend * pow(max(h, 1e-3), bend - 1.0) * to / from, 0.25, 1.0);
	return vec3(p.xz * (to / from), y).xzy;
}

vec3 flowPosition(vec4 home, vec4 seed, uint id, out float life, out float spread) {
	vec3 p = reshapeFill(home.xyz, spread);
	float t = uDustClock;
	float u = fract(t / seed.z + seed.y);
	life = sin(3.14159265 * u);
	float travel = seed.w;
	if (uMotion < 0.5) {
		p.y += travel * (u - 0.5);
	} else if (uMotion < 1.5) {
		p.y -= travel * (u - 0.5);
	} else if (uMotion < 2.5) {
		p += 0.045 * vec3(
			sin(t * 0.37 + seed.y * 17.0) + 0.5 * sin(t * 0.83 + seed.z * 5.0),
			sin(t * 0.29 + seed.z * 11.0) + 0.5 * sin(t * 0.61 + seed.w * 7.0),
			sin(t * 0.33 + seed.w * 23.0)
		);
	} else {
		float loop = t * (0.6 + 0.9 * hashFloat(id * 7u + 3u)) * (hashFloat(id * 7u + 10u) < 0.5 ? -1.0 : 1.0) + seed.y * 6.2831853;
		p.xy += (0.025 + 0.05 * hashFloat(id * 7u + 16u)) * vec2(cos(loop), sin(loop));
	}
	float wobble = 0.002 + 0.006 * hashFloat(id * 7u + 1u);
	float w1 = 0.8 + 2.4 * hashFloat(id * 7u + 2u);
	float w2 = 0.8 + 2.4 * hashFloat(id * 7u + 4u);
	p += wobble * vec3(sin(t * w1 + seed.y * 40.0), cos(t * w2 + seed.z * 30.0), sin(t * (w1 + w2) * 0.5 + seed.w * 20.0));
	float cy = cos(uTilt.x);
	float sy = sin(uTilt.x);
	p.xz = mat2(cy, -sy, sy, cy) * p.xz;
	float cx = cos(uTilt.y);
	float sx = sin(uTilt.y);
	p.yz = mat2(cx, -sx, sx, cx) * p.yz;
	return p;
}
`;

	const fieldFragment = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 uCenter;
uniform float uRadius;
uniform float uDpr;
uniform float uLine;
uniform float uTime;
uniform float uFrame;
uniform float uBins;
uniform float uStrands;
uniform float uCrackle;
uniform float uFlares;
uniform float uGlow;
uniform float uHaze;
uniform float uFill;
uniform float uPresence;
uniform float uUnfold;
uniform float uBloom;
uniform float uInside;
uniform float uEncode;
uniform vec3 uRim;
uniform vec3 uRimHot;
uniform vec3 uRimMid;
uniform vec3 uRimDeep;
uniform vec3 uSpark;
uniform vec3 uSparkGlow;
uniform vec3 uHazeColor;
uniform vec3 uEdgeColor;
uniform vec4 uHeat;
uniform vec4 uHarmonics[8];
uniform vec4 uRates[8];
uniform vec4 uPhases[8];
uniform vec4 uFlareHarmonics[8];
uniform vec4 uFlareRates[8];
uniform vec4 uFlarePhases[8];
uniform vec4 uArcs[4];

out vec4 fragColor;
${hashChunk}
	const float PI = 3.14159265;
	const float TAU = 6.28318531;
	const vec4 AMPS = vec4(0.35, 0.3, 0.22, 0.13);

float gauss(float d, float w) {
	float x = d / w;
	return exp(-x * x);
}

float hazePool(vec2 q) {
	float t = length(q - vec2(0.0, mix(-1.0, -0.66, uFill))) / mix(0.8, 1.35, uFill);
	return t < 0.6 ? mix(0.5, 0.22, t / 0.6) : mix(0.22, 0.0, clamp((t - 0.6) / 0.4, 0.0, 1.0));
}

void main() {
	vec2 p = gl_FragCoord.xy / uDpr - uCenter;
	float r = length(p);
	float R = uRadius;
	float theta = atan(p.y, p.x);
	float lift = p.y / max(r, 1e-3);
	float topDim = 1.0 - 0.35 * pow(max(lift, 0.0), 1.5);
	vec3 col = vec3(0.0);
	float hot = 0.0;
	uint frame = uint(uFrame);

	if (r < R) {
		vec2 q = p / R;
		float chord = sqrt(max(1.0 - dot(q, q), 0.0));
		float haze = hazePool(q) * (0.55 + 0.45 * chord);
		col += uHazeColor * haze * uHaze * uInside;
		float e = length(q - vec2(0.0, 0.2)) / 1.2;
		float edge = 0.5 * pow(smoothstep(0.62, 1.0, e), 1.4);
		col += uEdgeColor * edge * uInside * (0.5 + 0.5 * uHaze);
	}

	float dr = r - R;
	float halo = 1.0 - smoothstep(R * 0.05, R * 0.105, abs(dr - R * 0.0213));
	col += uRimDeep * 0.18 * halo * topDim * uGlow * uBloom;
	col += uRim * 0.12 * gauss(dr + R * 0.0383, R * 0.032) * uGlow * uBloom;
	col += uRim * 0.32 * gauss(dr, max(R * 0.0117, uLine)) * uPresence * uUnfold;

	float delta = mod(theta - uHeat.x + PI, TAU) - PI;
	float heat = uHeat.z * uHeat.y * exp(-delta * delta / 0.3);
	float crackle = uCrackle + heat * 0.9;
	float amp = R * 0.016 * (0.3 + 1.4 * crackle) * uUnfold;
	float jitterAmp = R * 0.0048 * (0.3 + 1.4 * uCrackle) * uUnfold * (1.0 + heat * 0.3);
	float flareAmp = R * 0.064 * (0.4 + 1.2 * crackle) * uFlares * 1.6 * uUnfold;

	if (abs(dr) < amp * 2.0 + flareAmp + R * 0.3) {
		float step = TAU / uBins;
		float binPos = (theta + PI) / step;
		float bin0 = floor(binPos);
		float binF = binPos - bin0;
		float th0 = bin0 * step - PI;
		float th1 = th0 + step;
		uint b0 = uint(mod(bin0, uBins));
		uint b1 = uint(mod(bin0 + 1.0, uBins));
		float gain = min(1.0, 2.4 / max(uStrands, 1.0));
		for (int k = 0; k < 8; k++) {
			if (float(k) >= uStrands) break;
			vec4 m = uHarmonics[k];
			vec4 lead = uRates[k] * uTime + uPhases[k];
			float wave0 = dot(AMPS, sin(m * th0 + lead));
			float wave1 = dot(AMPS, sin(m * th1 + lead));
			uint salt = uint(k) * 1013u + frame * 7919u;
			vec4 shape = uFlareHarmonics[k];
			vec4 look = uFlareRates[k];
			vec4 tone = uFlarePhases[k];
			float a = amp * shape.w;
			float off0 = a * wave0 + jitterAmp * (hashFloat(b0 + salt) - 0.5);
			float off1 = a * wave1 + jitterAmp * (hashFloat(b1 + salt) - 0.5);
			float rc = R + mix(off0, off1, binF);
			float grade = (off1 - off0) / (step * max(r, 1.0));
			float d = abs(r - rc) * inversesqrt(1.0 + grade * grade);
			float swell = 0.8 + 0.4 * (0.5 + 0.5 * sin(3.0 * theta + uTime * 0.7 + tone.x * 1.7));
			float width = uLine * look.w * swell * (1.0 + heat * 0.25);
			float core = exp(-d * d / (width * width));
			float sheath = exp(-d * d / (width * width * 3.0));
			float bright = tone.w * (1.0 + heat * 0.45) * uPresence;
			col += (uRimHot * core * 0.8 + uRim * sheath * 0.32) * bright;
			hot += core * bright;
			vec3 fargs = shape.xyz * theta + look.xyz * uTime + tone.xyz;
			float flare = max(0.0, (sin(fargs.x) + sin(fargs.y) + sin(fargs.z)) / 3.0);
			flare = (flare * flare + heat * 0.35) * flareAmp;
			float dw = abs(r - rc - flare);
			float dm = abs(r - rc - flare * 0.6);
			float dn = abs(r - rc - flare * 0.25);
			vec3 glow = uRimDeep * (0.07 * gauss(dw, R * 0.09) + 0.16 * gauss(dw, R * 0.05));
			glow += uRimMid * 0.28 * gauss(dm, R * 0.027) + uRim * 0.38 * gauss(dn, R * 0.013);
			col += glow * gain * topDim * uGlow * uBloom * (1.0 + heat * 1.4);
		}
	}

	for (int i = 0; i < 4; i++) {
		vec4 arc = uArcs[i];
		if (arc.w <= 0.002) continue;
		float mid = arc.x + arc.y * 0.5;
		vec2 center = R * 0.93 * vec2(cos(mid), sin(mid));
		if (distance(p, center) > R * (abs(arc.y) * 0.6 + 0.1) + 12.0) continue;
		float ar = R * 0.955;
		vec2 a0 = ar * vec2(cos(arc.x), sin(arc.x));
		vec2 a2 = ar * vec2(cos(arc.x + arc.y), sin(arc.x + arc.y));
		vec2 a1 = R * (0.955 - arc.z) * vec2(cos(mid), sin(mid));
		float dmin = 1e5;
		float along = 0.0;
		vec2 prev = a0;
		for (int s = 1; s <= 10; s++) {
			float u = float(s) / 10.0;
			vec2 b = mix(mix(a0, a1, u), mix(a1, a2, u), u);
			vec2 pa = p - prev;
			vec2 ba = b - prev;
			float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
			float dist = length(pa - ba * h);
			if (dist < dmin) {
				dmin = dist;
				along = (float(s) - 1.0 + h) / 10.0;
			}
			prev = b;
		}
		float taper = sqrt(max(sin(PI * along), 0.0));
		float arcWidth = uLine * (0.55 + 0.6 * taper);
		float arcCore = exp(-dmin * dmin / (arcWidth * arcWidth));
		float arcGlow = exp(-dmin * dmin / (arcWidth * arcWidth * 12.0));
		col += (uSpark * 0.95 * arcCore + uSparkGlow * 0.4 * arcGlow) * arc.w * taper;
		hot += arcCore * arc.w * taper * 0.6;
	}

	fragColor = vec4(col, hot) * uEncode;
}
`;

	const dustVertex = /* glsl */ `#version 300 es
precision highp float;

in float aIndex;

uniform sampler2D tHome;
uniform sampler2D tSeed;
uniform sampler2D tOffset;
uniform float uStirred;
uniform vec2 uCenter;
uniform vec2 uViewport;
uniform float uRadius;
uniform float uDpr;
uniform float uDepth;
uniform float uTwinkle;
uniform float uPointScale;
uniform float uReveal;
uniform float uEncode;
uniform vec3 uTones[5];
uniform vec3 uRimTone;

out vec3 vColor;
out float vSize;
${hashChunk}
${dustChunk}
void main() {
	ivec2 cell = ivec2(int(mod(aIndex, ${STATE_WIDTH}.0)), int(floor(aIndex / ${STATE_WIDTH}.0)));
	uint id = uint(aIndex);
	vec4 home = texelFetch(tHome, cell, 0);
	vec4 seed = texelFetch(tSeed, cell, 0);
	float life;
	float spread;
	vec3 p = flowPosition(home, seed, id, life, spread);
	if (uStirred > 0.5) p += texelFetch(tOffset, cell, 0).xyz;
	float len = length(p);
	float inside = 1.0 - smoothstep(0.955, 0.985, length(p.xy));
	if (len > 0.975) p *= 0.975 / len;

	float front = p.z * 0.5 + 0.5;
	float depthSize = mix(1.0, 0.7 + 0.6 * front, uDepth);
	float depthLight = mix(1.0, 0.35 + 0.8 * front, uDepth);
	float blink = sin(uDustClock * (2.0 + 6.0 * hashFloat(id * 7u + 5u)) + hashFloat(id * 7u + 6u) * 6.2831853);
	float twinkle = mix(1.0, smoothstep(-0.9, -0.6, blink), uTwinkle);
	float fade = smoothstep(0.04, 0.12, life);
	float order = (home.y + 1.0) * 0.5 * 0.55 + hashFloat(id * 7u + 8u) * 0.25;
	float reveal = smoothstep(order, order + 0.2, uReveal * 1.0);
	float alpha = hashFloat(id * 7u + 9u) < 0.5 || home.w > 3.5 ? 1.0 : 0.6;

	float size = seed.x * uPointScale * (0.35 + 0.95 * life) * depthSize * mix(0.5, 1.0, reveal);
	vec2 screen = uCenter + p.xy * uRadius;
	gl_Position = vec4(screen / uViewport * 2.0 - 1.0, 0.0, 1.0);
	float px = size * uDpr;
	gl_PointSize = px + 2.0;
	vSize = px;

	int tone = int(home.w + 0.5);
	float rimLit = smoothstep(0.8, 0.97, length(p.xy));
	vec3 color = uTones[tone] + uRimTone * rimLit * rimLit * 0.12;
	vColor = color * alpha * fade * twinkle * depthLight * reveal * inside * sqrt(spread) * uEncode;
}
`;

	const dustFragment = /* glsl */ `#version 300 es
precision highp float;

uniform float uShape;

in vec3 vColor;
in float vSize;

out vec4 fragColor;

void main() {
	vec2 q = (gl_PointCoord - 0.5) * (vSize + 2.0);
	float half_ = max(vSize * 0.5, 0.5);
	float cover;
	if (uShape < 0.5) {
		vec2 c = clamp(half_ - abs(q) + 0.5, 0.0, 1.0);
		cover = c.x * c.y;
	} else {
		cover = clamp(half_ - length(q) + 0.5, 0.0, 1.0);
	}
	if (cover <= 0.0) discard;
	fragColor = vec4(vColor * cover, 0.0);
}
`;

	const stirFragment = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D tHome;
uniform sampler2D tSeed;
uniform sampler2D tOffset;
uniform sampler2D tVelocity;
uniform float uDt;
uniform float uReset;
uniform vec4 uBrush;
uniform float uBrushPower;
uniform vec4 uShake;

layout(location = 0) out vec4 outOffset;
layout(location = 1) out vec4 outVelocity;
${hashChunk}
${dustChunk}
vec3 curlField(vec3 p) {
	float t = uDustClock * 0.15;
	vec3 a = vec3(1.7, 1.9, 1.5) * p.yzx + vec3(t, 1.2, 2.1);
	vec3 b = vec3(2.3, 2.1, 2.7) * p.zxy + vec3(0.4, t * 1.3, 0.9);
	vec3 ca = cos(a) * vec3(1.7, 1.9, 1.5);
	vec3 cb = cos(b) * vec3(2.3, 2.1, 2.7);
	return vec3(ca.z - cb.x, cb.y - ca.x, ca.y - cb.z);
}

void main() {
	ivec2 cell = ivec2(gl_FragCoord.xy);
	if (uReset > 0.5) {
		outOffset = vec4(0.0);
		outVelocity = vec4(0.0);
		return;
	}
	uint id = uint(cell.y * ${STATE_WIDTH} + cell.x);
	vec4 home = texelFetch(tHome, cell, 0);
	vec4 seed = texelFetch(tSeed, cell, 0);
	vec3 o = texelFetch(tOffset, cell, 0).xyz;
	vec3 v = texelFetch(tVelocity, cell, 0).xyz;
	float life;
	float spread;
	vec3 base = flowPosition(home, seed, id, life, spread);
	vec3 p = base + o;

	float k = mix(0.8, 2.2, hashFloat(id * 7u + 11u));
	vec3 acc = -k * o - 1.5 * sqrt(k) * v;

	vec2 gap = p.xy - uBrush.xy;
	float touch = exp(-dot(gap, gap) / 0.07) * uBrushPower;
	acc += (vec3(uBrush.zw, 0.0) - v) * touch * 14.0;
	float pace = length(v);
	if (pace > 1e-4) {
		vec3 heading = v / pace;
		vec3 curl = curlField(p * 1.6);
		acc += (curl - heading * dot(curl, heading)) * min(pace, 2.0) * 1.8;
	}

	if (uShake.z > 0.0) {
		vec3 jolt = vec3(hashFloat(id * 7u + 12u), hashFloat(id * 7u + 13u), hashFloat(id * 7u + 14u)) - 0.5;
		float near = exp(-dot(p.xy - uShake.xy, p.xy - uShake.xy) / 0.4);
		vec3 spinKick = vec3(-p.z, 0.0, p.x) * 0.9;
		vec3 lift = vec3(0.0, 0.5 + 0.8 * hashFloat(id * 7u + 15u), 0.0) * (0.3 + 0.7 * smoothstep(0.2, -0.8, p.y));
		v += (jolt * 0.8 + spinKick + lift) * uShake.z * (0.4 + 0.45 * near);
	}

	v += acc * uDt;
	o += v * uDt;
	vec3 q = base + o;
	float len = length(q);
	if (len > 0.97) {
		vec3 n = q / len;
		o -= n * (len - 0.97);
		v -= n * max(dot(v, n), 0.0) * 1.5;
	}
	outOffset = vec4(o, 1.0);
	outVelocity = vec4(v, 1.0);
}
`;

	const compositeFragment = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D tScene;
uniform float uLight;
uniform float uDecode;

in vec2 vUv;
out vec4 fragColor;

vec3 soften(vec3 x) {
	vec3 over = max(x - 0.6, 0.0);
	return min(x, 0.6) + 0.4 * (1.0 - exp(-over / 0.4));
}

void main() {
	vec4 scene = texture(tScene, vUv) * uDecode;
	vec3 light = max(scene.rgb, 0.0);
	float peak = max(light.r, max(light.g, light.b));
	if (uLight > 0.5) {
		vec3 hue = light / max(peak, 1e-4);
		float cover = 1.0 - exp(-peak * 2.4);
		vec3 ink = hue * mix(0.92, 0.72, cover);
		float core = clamp(scene.a * 0.7, 0.0, 1.0) * cover;
		vec3 tint = mix(vec3(1.0), hue, 0.22);
		fragColor = vec4(tint * core + ink * cover * (1.0 - core), core + cover * (1.0 - core));
		return;
	}
	light += vec3(max(peak - 1.8, 0.0) * 0.25);
	vec3 shown = soften(light);
	fragColor = vec4(shown, max(shown.r, max(shown.g, shown.b)));
}
`;
</script>

<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'children' | 'color'> {
		/** Starting look; the props below override single values of it. */
		preset?: CrystalizedBallPreset;
		/** Rim colour, any CSS colour; every other tone is derived from it. Defaults to the preset's. */
		color?: string;
		/** Use 'light' on light backgrounds: the ball is drawn as ink instead of light. */
		theme?: 'dark' | 'light';
		/** Diameter of the ball as a share of the shorter side of the box. */
		size?: number;
		/** Number of electric strands around the rim, 1 to 8. */
		strands?: number;
		/** How violently the rim crackles, 0 to 1. */
		crackle?: number;
		/** Length of the flares that lick outward from the rim, 0 to 1. */
		flares?: number;
		/** Brightness of the glow around the rim, 0 to 2. */
		glow?: number;
		/** How often small lightning arcs jump along the rim, 0 to 1. */
		sparks?: number;
		/** Number of dust grains, up to 40000. */
		particleCount?: number;
		/** How full the ball is of dust, 0 to 1. */
		fill?: number;
		/** How the dust travels. */
		motion?: CrystalizedBallMotion;
		particleShape?: CrystalizedBallShape;
		/** Strength of the depth cues: dust at the back is smaller and dimmer, 0 to 1. */
		depth?: number;
		/** How far the dust turns back and forth inside the glass, 0 to 1. */
		sway?: number;
		/** How much the dust blinks on and off, 0 to 1. */
		twinkle?: number;
		/** Glow pooled under the dust and along the inside of the glass, 0 to 2. */
		haze?: number;
		/** Speed of the rim, flares and sparks. */
		speed?: number;
		/** Speed of the dust. */
		dustSpeed?: number;
		/** Lets the pointer heat the rim and stir the dust; a click shakes the ball. */
		interactive?: boolean;
		/** How strongly the ball follows the pointer, 0 to 1. */
		hoverStrength?: number;
		/** Powers the rim up and lights the dust from the bottom on mount. */
		intro?: boolean;
		/** Freezes the animation; the dust can still be stirred. */
		paused?: boolean;
		class?: string;
	}

	let {
		preset = 'plasma',
		color,
		theme = 'dark',
		size = 0.7,
		strands,
		crackle,
		flares,
		glow,
		sparks,
		particleCount,
		fill,
		motion,
		particleShape,
		depth,
		sway,
		twinkle,
		haze,
		speed = 1,
		dustSpeed,
		interactive = true,
		hoverStrength = 0.7,
		intro = true,
		paused = false,
		class: className,
		...rest
	}: Props = $props();

	let host: HTMLDivElement;
	let wake: (() => void) | undefined;

	// Only read from the effects below, so the canvas based colour parsing never runs on the server.
	const config: Config = $derived.by(() => {
		const base = presets[preset] ?? plasma;
		const light = theme === 'light';
		return {
			light,
			palette: buildPalette(parseColor(color ?? base.color), light),
			size,
			strands: strands ?? base.strands,
			crackle: crackle ?? base.crackle,
			flares: flares ?? base.flares,
			glow: glow ?? base.glow,
			sparks: sparks ?? base.sparks,
			particleCount: particleCount ?? base.particleCount,
			fill: fill ?? base.fill,
			motion: motion ?? base.motion,
			particleShape: particleShape ?? base.particleShape,
			depth: depth ?? base.depth,
			sway: sway ?? base.sway,
			twinkle: twinkle ?? base.twinkle,
			haze: haze ?? base.haze,
			dustSpeed: dustSpeed ?? base.dustSpeed,
			speed,
			interactive,
			hoverStrength,
			intro,
			paused
		};
	});

	// A prop change must draw at least one frame, even when the animation is paused.
	$effect(() => {
		void config;
		wake?.();
	});

	$effect(() => {
		let renderer: Renderer;
		try {
			renderer = new Renderer({
				alpha: true,
				premultipliedAlpha: true,
				antialias: false,
				depth: false
			});
		} catch {
			return; // no WebGL: leave the box empty
		}
		const gl = renderer.gl;
		const gl2 = gl as unknown as WebGL2RenderingContext;
		const loseContext = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
		if (!renderer.isWebgl2) {
			loseContext();
			return;
		}
		const canvas = gl.canvas;
		canvas.setAttribute('aria-hidden', 'true');
		host.append(canvas);

		const fullFloat = !!gl.getExtension('EXT_color_buffer_float');
		const halfFloat = fullFloat || !!gl.getExtension('EXT_color_buffer_half_float');
		// without float targets the scene is stored in 8 bits, so it is scaled down to leave headroom
		const encode = halfFloat ? 1 : 0.25;
		const triangle = new Triangle(gl);
		const blank = new Texture(gl);
		const strandData = buildStrands();

		const sceneTarget = new RenderTarget(gl, {
			width: 1,
			height: 1,
			depth: false,
			type: halfFloat ? gl2.HALF_FLOAT : gl.UNSIGNED_BYTE,
			format: gl.RGBA,
			internalFormat: halfFloat ? gl2.RGBA16F : gl.RGBA,
			minFilter: gl.NEAREST,
			magFilter: gl.NEAREST
		});

		const arcData = new Array<number>(MAX_ARCS * 4).fill(0);
		const field = {
			uCenter: { value: [0, 0] },
			uRadius: { value: 1 },
			uDpr: { value: 1 },
			uLine: { value: 0.6 },
			uTime: { value: 0 },
			uFrame: { value: 0 },
			uBins: { value: 420 },
			uStrands: { value: 5 },
			uCrackle: { value: 0.6 },
			uFlares: { value: 0.5 },
			uGlow: { value: 0.8 },
			uHaze: { value: 0.7 },
			uFill: { value: 0.5 },
			uPresence: { value: 0 },
			uUnfold: { value: 0 },
			uBloom: { value: 0 },
			uInside: { value: 0 },
			uEncode: { value: encode },
			uRim: { value: [1, 1, 1] },
			uRimHot: { value: [1, 1, 1] },
			uRimMid: { value: [1, 1, 1] },
			uRimDeep: { value: [1, 1, 1] },
			uSpark: { value: [1, 1, 1] },
			uSparkGlow: { value: [1, 1, 1] },
			uHazeColor: { value: [0, 0, 0] },
			uEdgeColor: { value: [0, 0, 0] },
			uHeat: { value: [0, 0, 0, 0] },
			uHarmonics: { value: strandData.harmonics },
			uRates: { value: strandData.rates },
			uPhases: { value: strandData.phases },
			uFlareHarmonics: { value: strandData.flareHarmonics },
			uFlareRates: { value: strandData.flareRates },
			uFlarePhases: { value: strandData.flarePhases },
			uArcs: { value: arcData }
		};

		// uniforms the dust drawing and the dust stirring pass have to agree on
		const dustShared = {
			uDustClock: { value: 0 },
			uTilt: { value: [0, 0] },
			uMotion: { value: 0 },
			uFill: field.uFill,
			tHome: { value: blank },
			tSeed: { value: blank }
		};
		const dustDraw = {
			...dustShared,
			tOffset: { value: blank },
			uStirred: { value: 0 },
			uCenter: field.uCenter,
			uViewport: { value: [1, 1] },
			uRadius: field.uRadius,
			uDpr: field.uDpr,
			uDepth: { value: 0.6 },
			uTwinkle: { value: 0.5 },
			uPointScale: { value: 1 },
			uReveal: { value: 0 },
			uEncode: { value: encode },
			uTones: { value: new Array<number>(15).fill(1) },
			uRimTone: { value: [1, 1, 1] },
			uShape: { value: 0 }
		};
		const stir = {
			...dustShared,
			tOffset: { value: blank },
			tVelocity: { value: blank },
			uDt: { value: 0.016 },
			uReset: { value: 1 },
			uBrush: { value: [0, 0, 0, 0] },
			uBrushPower: { value: 0 },
			uShake: { value: [0, 0, 0, 0] }
		};
		const composite = {
			tScene: { value: sceneTarget.texture },
			uLight: { value: 0 },
			uDecode: { value: 1 / encode }
		};

		const pass = (vertex: string, fragment: string, uniforms: object, additive = false) => {
			const program = new Program(gl, {
				vertex,
				fragment,
				uniforms,
				transparent: additive,
				depthTest: false,
				depthWrite: false
			});
			if (additive) program.setBlendFunc(gl.ONE, gl.ONE);
			return program;
		};
		const fieldMesh = new Mesh(gl, {
			geometry: triangle,
			program: pass(passVertex, fieldFragment, field, true)
		});
		const dustProgram = pass(dustVertex, dustFragment, dustDraw, true);
		// stirring needs float targets; without them the dust just drifts
		const stirMesh = halfFloat
			? new Mesh(gl, { geometry: triangle, program: pass(passVertex, stirFragment, stir) })
			: null;
		const compositeMesh = new Mesh(gl, {
			geometry: triangle,
			program: pass(passVertex, compositeFragment, composite)
		});

		const freeTarget = (target: RenderTarget | null) => {
			if (!target) return;
			gl.deleteFramebuffer(target.buffer);
			target.textures.forEach((texture) => gl.deleteTexture(texture.texture));
		};
		const stateTarget = (rows: number) =>
			new RenderTarget(gl, {
				width: STATE_WIDTH,
				height: rows,
				color: 2,
				depth: false,
				type: fullFloat ? gl.FLOAT : gl2.HALF_FLOAT,
				format: gl.RGBA,
				internalFormat: fullFloat ? gl2.RGBA32F : gl2.RGBA16F,
				minFilter: gl.NEAREST,
				magFilter: gl.NEAREST
			});
		const floatTexture = (data: Float32Array, rows: number) =>
			new Texture(gl, {
				image: data,
				width: STATE_WIDTH,
				height: rows,
				type: gl.FLOAT,
				format: gl.RGBA,
				internalFormat: gl2.RGBA32F,
				minFilter: gl.NEAREST,
				magFilter: gl.NEAREST,
				generateMipmaps: false,
				flipY: false
			});

		let dust: DustLayer | null = null;
		/** Seconds of dust simulation left; the stir targets are only kept while this is positive. */
		let stirring = 0;

		const freeDust = () => {
			if (!dust) return;
			dust.points.geometry.remove();
			gl.deleteTexture(dust.home.texture);
			gl.deleteTexture(dust.seed.texture);
			freeTarget(dust.read);
			freeTarget(dust.write);
			dust = null;
		};

		/** Zeroes the offsets and velocities of the dust, so it settles back into its home positions. */
		const clearStir = () => {
			if (!stirMesh || !dust?.read || !dust.write) return;
			stir.tOffset.value = blank;
			stir.tVelocity.value = blank;
			stir.uReset.value = 1;
			renderer.render({ scene: stirMesh, target: dust.read, clear: false });
			renderer.render({ scene: stirMesh, target: dust.write, clear: false });
			stir.uReset.value = 0;
		};

		const growDust = (requested: number) => {
			const total = clamp(Math.round(requested / 100) * 100, 0, MAX_PARTICLES);
			if (dust?.requested === total) return;
			freeDust();
			if (!total) return;
			const scattered = scatterDust(total);
			const indices = Float32Array.from({ length: scattered.count }, (_, i) => i);
			dust = {
				requested: total,
				home: floatTexture(scattered.home, scattered.rows),
				seed: floatTexture(scattered.seed, scattered.rows),
				points: new Mesh(gl, {
					mode: gl.POINTS,
					geometry: new Geometry(gl, { aIndex: { size: 1, data: indices } }),
					program: dustProgram
				}),
				read: stirMesh ? stateTarget(scattered.rows) : null,
				write: stirMesh ? stateTarget(scattered.rows) : null
			};
			dustShared.tHome.value = dust.home;
			dustShared.tSeed.value = dust.seed;
			clearStir();
			stirring = 0;
		};

		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const random = seeded(913);

		let width = 1;
		let height = 1;
		let frameId = 0;
		let lastNow = performance.now();
		let visible = true;
		let alive = true;
		let needsFit = false;
		let rimTime = 0;
		let dustTime = 0;
		let swayTime = 0;
		let introTime = 0;
		/** Extra excitement after a click, fading out. */
		let surge = 0;
		let stirEnergy = 0;
		let kick: { x: number; y: number; strength: number } | null = null;
		let untilArc = 0.3;
		const arcs: Arc[] = [];
		const pointer = { x: 0, y: 0, inside: false, fresh: true };
		/** The hot spot on the rim that chases the pointer on a spring. */
		const heat = { angle: 0, velocity: 0, power: 0, near: 0 };
		const brush = { x: 0, y: 0, vx: 0, vy: 0 };
		/** How far the dust turns toward the pointer. */
		const turn = { x: 0, y: 0, vx: 0, vy: 0 };

		const fit = () => {
			width = Math.max(1, host.clientWidth);
			height = Math.max(1, host.clientHeight);
			renderer.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(PIXEL_BUDGET / (width * height)));
			renderer.setSize(width, height);
			sceneTarget.setSize(canvas.width, canvas.height);
		};

		const ballRadius = (s: Config) =>
			Math.max(8, (clamp(s.size, 0.1, 1.5) * Math.min(width, height)) / 2);

		const addArc = (angle: number, strength: number) => {
			if (arcs.length >= MAX_ARCS) return;
			arcs.push({
				start: angle,
				span: (0.05 + random() * 0.07) * (random() < 0.5 ? -1 : 1),
				curl: 0.02 + random() * 0.04,
				life: 0,
				duration: 0.2 + random() * 0.2,
				drift: (random() - 0.5) * 0.3,
				strength
			});
		};

		/** Lets small lightning arcs jump, favouring the hot spot and the top of the ball. */
		const stepArcs = (s: Config, step: number) => {
			const crackleNow = clamp(s.crackle + surge * 0.5, 0, 1.5);
			if (s.sparks > 0.01 && introTime > 0.55) {
				untilArc -= step * s.sparks * 2 * (0.6 + crackleNow * 0.6);
				if (untilArc <= 0) {
					const local = heat.power * heat.near;
					const angle =
						random() < local * 0.7
							? heat.angle + (random() - 0.5) * 0.8
							: random() < 0.7
								? Math.PI / 2 + (random() - 0.5) * 1.5
								: random() * TAU;
					addArc(angle, 0.8 + local * 0.6 + surge * 0.4);
					untilArc = 0.15 + random() * 0.6;
				}
			}
			for (let i = arcs.length - 1; i >= 0; i--) {
				arcs[i].life += step;
				arcs[i].start += arcs[i].drift * step;
				if (arcs[i].life >= arcs[i].duration) arcs.splice(i, 1);
			}
		};

		const frame = (now: number) => {
			frameId = 0;
			if (needsFit) {
				needsFit = false;
				fit();
			}
			if (!alive) return;
			const dt = Math.min(0.05, Math.max(1 / 240, (now - lastNow) / 1000));
			lastNow = now;
			const s = config;

			const animating = !s.paused && !reduced;
			introTime = s.intro && !reduced ? Math.min(1, introTime + dt / INTRO_SECONDS) : 1;
			const presence = easeOut(smoothstep(0, 0.42, introTime));
			const unfold = easeOut(smoothstep(0, 0.32, introTime));
			const charge = Math.sin(Math.PI * smoothstep(0.22, 0.78, introTime)) * 0.35;
			const radius = ballRadius(s);

			// pointer relative to the centre of the ball, y pointing up
			const strength = s.interactive && !reduced ? clamp(s.hoverStrength, 0, 1) : 0;
			const px = pointer.x - width / 2;
			const py = height / 2 - pointer.y;
			const reach = Math.hypot(px, py);
			const wanted = pointer.inside ? strength : 0;
			if (heat.power < 0.02) {
				heat.angle = Math.atan2(py, px);
				heat.velocity = 0;
			}
			heat.velocity += (120 * wrapAngle(Math.atan2(py, px) - heat.angle) - 19 * heat.velocity) * dt;
			heat.angle = wrapAngle(heat.angle + heat.velocity * dt);
			heat.power +=
				(wanted - heat.power) * (1 - Math.exp(-dt / (wanted > heat.power ? 0.3 : 0.55)));
			const nearRim = Math.exp(-(((reach - radius) / (radius * 0.45)) ** 2));
			heat.near += (nearRim - heat.near) * (1 - Math.exp(-dt / 0.15));
			surge *= Math.exp(-dt / 0.7);

			// the brush is the pointer in ball units, with a smoothed velocity that pushes the dust
			const bx = px / radius;
			const by = py / radius;
			if (Math.hypot(bx - brush.x, by - brush.y) > 0.6) pointer.fresh = true;
			if (pointer.fresh) {
				Object.assign(brush, { x: bx, y: by, vx: 0, vy: 0 });
				pointer.fresh = false;
			}
			const follow = 1 - Math.exp(-dt / 0.05);
			brush.vx += ((bx - brush.x) / dt - brush.vx) * follow;
			brush.vy += ((by - brush.y) / dt - brush.vy) * follow;
			brush.x = bx;
			brush.y = by;
			const brushSpeed = Math.hypot(brush.vx, brush.vy);
			const brushCap = brushSpeed > 4 ? 4 / brushSpeed : 1;
			const inBall = Math.exp(-Math.max(0, Math.hypot(bx, by) - 1) * 6);
			const brushPower = pointer.inside ? strength * inBall * presence : 0;
			stirEnergy = stirEnergy * Math.exp(-dt / 1.2) + brushPower * Math.min(brushSpeed, 4) * dt;

			if (animating) {
				const step =
					dt * Math.max(0, s.speed) * 2 * (1 + surge * 0.6 + heat.power * heat.near * 0.3);
				rimTime += step;
				dustTime += dt * Math.max(0, s.dustSpeed) * (1 + surge * 0.4);
				swayTime += dt * Math.max(0, s.dustSpeed);
				stepArcs(s, step);
			} else {
				arcs.length = 0;
			}
			for (let i = 0; i < MAX_ARCS; i++) {
				const arc = arcs[i];
				arcData[i * 4] = arc?.start ?? 0;
				arcData[i * 4 + 1] = arc?.span ?? 0;
				arcData[i * 4 + 2] = arc?.curl ?? 0;
				arcData[i * 4 + 3] = arc ? Math.sin((Math.PI * arc.life) / arc.duration) * arc.strength : 0;
			}

			growDust(s.particleCount);
			const palette = s.palette;

			field.uCenter.value = [width / 2, height / 2];
			field.uRadius.value = radius;
			field.uDpr.value = renderer.dpr;
			field.uLine.value = Math.max(0.6, radius * 0.0035);
			field.uTime.value = rimTime;
			field.uFrame.value = Math.floor(rimTime * 24) % 100000;
			field.uBins.value = clamp(Math.round((TAU * radius) / 2.6), 240, 900);
			field.uStrands.value = Math.round(clamp(s.strands, 1, MAX_STRANDS));
			field.uCrackle.value = clamp(s.crackle, 0, 1) + surge * 0.5 + charge;
			field.uFlares.value = clamp(s.flares, 0, 1);
			field.uGlow.value = clamp(s.glow, 0, 2) * (1 + surge * 0.5 + charge) * (s.light ? 0.35 : 1);
			field.uHaze.value = clamp(s.haze, 0, 2) * (s.light ? 0.6 : 1);
			field.uFill.value = clamp(s.fill, 0, 1);
			field.uPresence.value = presence;
			field.uUnfold.value = unfold;
			field.uBloom.value = presence * presence;
			field.uInside.value = smoothstep(0.2, 0.95, introTime);
			field.uRim.value = palette.rim;
			field.uRimHot.value = palette.rimHot;
			field.uRimMid.value = palette.rimMid;
			field.uRimDeep.value = palette.rimDeep;
			field.uSpark.value = palette.spark;
			field.uSparkGlow.value = palette.sparkGlow;
			field.uHazeColor.value = palette.haze;
			field.uEdgeColor.value = palette.edge;
			field.uHeat.value = [heat.angle, heat.near, heat.power * presence, 0];

			// the dust turns toward the pointer and sways on its own
			dustShared.uDustClock.value = dustTime;
			const gaze = pointer.inside ? strength * presence : 0;
			const gazeX = clamp(bx, -1.6, 1.6) * gaze;
			const gazeY = clamp(by, -1.6, 1.6) * gaze;
			turn.vx += (40 * (gazeX - turn.x) - 11 * turn.vx) * dt;
			turn.vy += (40 * (gazeY - turn.y) - 11 * turn.vy) * dt;
			turn.x += turn.vx * dt;
			turn.y += turn.vy * dt;
			const swing = clamp(s.sway, 0, 1);
			dustShared.uTilt.value = [
				swing * 0.42 * Math.sin(swayTime * 0.23) + turn.x * 0.3,
				swing * 0.12 * Math.sin(swayTime * 0.17 + 1.3) - turn.y * 0.16
			];
			dustShared.uMotion.value = MOTION_ID[s.motion] ?? 0;
			dustDraw.uViewport.value = [width, height];
			dustDraw.uDepth.value = clamp(s.depth, 0, 1);
			dustDraw.uTwinkle.value = clamp(s.twinkle, 0, 1);
			dustDraw.uPointScale.value = Math.max(1, radius / 491);
			dustDraw.uReveal.value = smoothstep(0.18, 1, introTime);
			dustDraw.uTones.value = palette.tones.flat();
			dustDraw.uRimTone.value = palette.rim;
			dustDraw.uShape.value = SHAPE_ID[s.particleShape] ?? 0;

			// stir pass: ping-pong between two state targets while the dust is still moving
			const layer = dust;
			if (layer && stirMesh && (stirEnergy > 0.002 || kick)) stirring = SETTLE_SECONDS;
			let stirred = false;
			if (layer?.read && layer.write && stirMesh && stirring > 0) {
				stir.uDt.value = Math.min(dt, 1 / 30);
				stir.uBrush.value = [brush.x, brush.y, brush.vx * brushCap, brush.vy * brushCap];
				stir.uBrushPower.value = brushPower;
				stir.uShake.value = kick ? [kick.x, kick.y, kick.strength, 0] : [0, 0, 0, 0];
				stir.tOffset.value = layer.read.textures[0];
				stir.tVelocity.value = layer.read.textures[1];
				renderer.render({ scene: stirMesh, target: layer.write, clear: false });
				[layer.read, layer.write] = [layer.write, layer.read];
				stirring -= dt;
				stirred = stirring > 0;
				if (!stirred) {
					stirring = 0;
					clearStir();
				}
			}
			kick = null;
			dustDraw.uStirred.value = stirred ? 1 : 0;
			dustDraw.tOffset.value = layer?.read ? layer.read.textures[0] : blank;

			gl.clearColor(0, 0, 0, 0);
			renderer.render({ scene: fieldMesh, target: sceneTarget, clear: true });
			if (layer) renderer.render({ scene: layer.points, target: sceneTarget, clear: false });
			composite.uLight.value = s.light ? 1 : 0;
			renderer.render({ scene: compositeMesh, clear: false });

			const settling =
				Math.abs(wanted - heat.power) > 0.002 ||
				surge > 0.002 ||
				stirring > 0 ||
				Math.abs(heat.velocity) > 0.01 ||
				Math.hypot(turn.vx, turn.vy, turn.x - gazeX, turn.y - gazeY) > 0.001;
			if (visible && (animating || introTime < 1 || settling))
				frameId = requestAnimationFrame(frame);
		};

		const start = () => {
			if (frameId || !visible || !alive) return;
			lastNow = performance.now();
			frameId = requestAnimationFrame(frame);
		};
		wake = start;

		const spot = (event: PointerEvent) => {
			const rect = host.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};
		const onMove = (event: PointerEvent) => {
			const at = spot(event);
			if (at.inside && !pointer.inside) pointer.fresh = true;
			Object.assign(pointer, at);
			if (at.inside) start();
		};
		const onLeave = () => {
			pointer.inside = false;
			start();
		};
		const onDown = (event: PointerEvent) => {
			const s = config;
			const at = spot(event);
			if (!s.interactive || reduced || !at.inside) return;
			if (!pointer.inside) pointer.fresh = true;
			Object.assign(pointer, at);
			const radius = ballRadius(s);
			const kx = (at.x - width / 2) / radius;
			const ky = (height / 2 - at.y) / radius;
			if (Math.hypot(kx, ky) > 1.3) return;
			const strength = clamp(s.hoverStrength, 0, 1);
			kick = { x: kx, y: ky, strength: strength * 1.2 };
			surge = Math.max(surge, strength);
			const angle = Math.atan2(ky, kx);
			addArc(angle + (random() - 0.5) * 0.5, 1.3);
			addArc(angle + Math.PI + (random() - 0.5) * 1.2, 1.1);
			start();
		};
		// the pointer left the window altogether
		const onOut = (event: PointerEvent) => {
			if (!event.relatedTarget) onLeave();
		};
		const onUp = (event: PointerEvent) => {
			if (event.pointerType === 'touch') onLeave();
		};
		const onVisibility = () => {
			if (!document.hidden) start();
		};

		// window level, so the ball still reacts when something transparent sits on top of it
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerout', onOut, { passive: true });
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('blur', onLeave);
		document.addEventListener('visibilitychange', onVisibility);

		const resizeObserver = new ResizeObserver(() => {
			needsFit = true;
			start();
		});
		resizeObserver.observe(host);
		const intersection = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			start();
		});
		intersection.observe(host);

		needsFit = true;
		start();

		return () => {
			alive = false;
			visible = false;
			wake = undefined;
			cancelAnimationFrame(frameId);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerout', onOut);
			removeEventListener('pointerup', onUp);
			removeEventListener('blur', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			freeDust();
			freeTarget(sceneTarget);
			canvas.remove();
			loseContext();
		};
	});
</script>

<div bind:this={host} class={['crystalized-ball', className]} {...rest}></div>

<style>
	.crystalized-ball {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.crystalized-ball :global(canvas) {
		display: block;
	}
</style>
