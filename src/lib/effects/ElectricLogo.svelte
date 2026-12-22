<script module lang="ts">
	import { Mesh, Program, Renderer, Texture, Triangle } from 'ogl';

	export type ElectricLogoTheme = 'dark' | 'light';

	/** Drawn when no `src` is given. */
	const BOLT = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><path d="M39 3 12 37h17l-4 24 27-34H35z" fill="#fff"/></svg>'
	)}`;
	/** Longest side of the raster the logo is traced from, in px. */
	const RASTER = 560;
	/** Raster px per cell of the coarse glow grid. */
	const CELL = 4;
	/** Stands in for infinity in the distance transform. */
	const FAR = 1e20;
	/** Arcs and click ripples the shader draws at once. */
	const MAX_ARCS = 5;
	const MAX_PULSES = 3;
	/** The pixel ratio drops on big boxes to keep a frame under this many pixels. */
	const PIXEL_BUDGET = 4e6;

	type Rgb = [number, number, number];

	type Point = {
		x: number;
		y: number;
	};

	/** Where arcs may start: a spot on the logo and how far around it counts. */
	type Focus = Point & {
		radius: number;
	};

	/** A traced logo: a signed distance field, edge samples and a blurred glow grid. */
	type Shape = {
		field: Float32Array;
		/** x, y pairs along the outline. */
		edges: number[];
		width: number;
		height: number;
		/** Empty border around the logo inside the field. */
		pad: number;
		logoWidth: number;
		logoHeight: number;
		/** Two channels per cell: a tight and a wide glow. */
		glow: Float32Array;
		glowWidth: number;
		glowHeight: number;
		glowOffset: number;
	};

	/** GPU textures for one shape; the effect holds two so it can morph between logos. */
	type Slot = {
		shape: Shape | null;
		field: Texture;
		glow: Texture;
	};

	type Pulse = Point & {
		born: number;
	};

	/** A short arc that leaps between two points of the outline. */
	type Spark = {
		ax: number;
		ay: number;
		bx: number;
		by: number;
		bow: number;
		seed: number;
		born: number;
		life: number;
	};

	const parseColor = (value: string): Rgb => {
		let hex = value.replace('#', '');
		if (hex.length === 3) hex = hex.replace(/./g, (digit) => digit + digit);
		const n = parseInt(hex.slice(0, 6), 16);
		return Number.isNaN(n)
			? [1, 1, 1]
			: ([(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255) as Rgb);
	};

	/** One 1D pass of the squared distance transform (Felzenszwalb and Huttenlocher). */
	function distanceLine(
		input: Float64Array,
		output: Float64Array,
		hull: Int32Array,
		bounds: Float64Array,
		n: number
	) {
		const cross = (a: number, b: number) =>
			(input[a] + a * a - (input[b] + b * b)) / (2 * a - 2 * b);
		let top = 0;
		hull[0] = 0;
		bounds[0] = -FAR;
		bounds[1] = FAR;
		for (let q = 1; q < n; q++) {
			let at = cross(q, hull[top]);
			while (at <= bounds[top]) at = cross(q, hull[--top]);
			hull[++top] = q;
			bounds[top] = at;
			bounds[top + 1] = FAR;
		}
		top = 0;
		for (let q = 0; q < n; q++) {
			while (bounds[top + 1] < q) top++;
			output[q] = (q - hull[top]) ** 2 + input[hull[top]];
		}
	}

	/** In place: squared distance of every cell to the nearest zero cell. */
	function distanceTransform(grid: Float32Array, width: number, height: number) {
		const n = Math.max(width, height);
		const input = new Float64Array(n);
		const output = new Float64Array(n);
		const hull = new Int32Array(n);
		const bounds = new Float64Array(n + 1);
		for (let x = 0; x < width; x++) {
			for (let y = 0; y < height; y++) input[y] = grid[y * width + x];
			distanceLine(input, output, hull, bounds, height);
			for (let y = 0; y < height; y++) grid[y * width + x] = output[y];
		}
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) input[x] = grid[y * width + x];
			distanceLine(input, output, hull, bounds, width);
			for (let x = 0; x < width; x++) grid[y * width + x] = output[x];
		}
	}

	/** Running-sum box blur of one row or column. */
	function blurLine(
		src: Float32Array,
		dst: Float32Array,
		offset: number,
		stride: number,
		n: number,
		radius: number
	) {
		const scale = 1 / (2 * radius + 1);
		let sum = 0;
		for (let i = 0; i <= radius && i < n; i++) sum += src[offset + i * stride];
		for (let i = 0; i < n; i++) {
			dst[offset + i * stride] = sum * scale;
			if (i + radius + 1 < n) sum += src[offset + (i + radius + 1) * stride];
			if (i - radius >= 0) sum -= src[offset + (i - radius) * stride];
		}
	}

	/** Three box blurs approximate a gaussian. */
	function blur(grid: Float32Array, width: number, height: number, radius: number) {
		const scratch = new Float32Array(width * height);
		for (let pass = 0; pass < 3; pass++) {
			for (let y = 0; y < height; y++) blurLine(grid, scratch, y * width, 1, width, radius);
			for (let x = 0; x < width; x++) blurLine(scratch, grid, x, width, height, radius);
		}
	}

	/**
	 * How much of each pixel the logo covers. Images with real transparency use their alpha;
	 * opaque ones are keyed against the average colour of their border.
	 */
	function coverageOf(data: Uint8ClampedArray, width: number, height: number) {
		const coverage = new Float32Array(width * height);
		let clear = 0;
		for (let i = 0; i < width * height; i++) if (data[i * 4 + 3] < 250) clear++;
		if (clear > width * height * 0.01) {
			for (let i = 0; i < width * height; i++) coverage[i] = data[i * 4 + 3] / 255;
			return coverage;
		}
		const backdrop = [0, 0, 0];
		let count = 0;
		const take = (i: number) => {
			for (let c = 0; c < 3; c++) backdrop[c] += data[i * 4 + c];
			count++;
		};
		for (let x = 0; x < width; x++) {
			take(x);
			take((height - 1) * width + x);
		}
		for (let y = 0; y < height; y++) {
			take(y * width);
			take(y * width + width - 1);
		}
		for (let i = 0; i < width * height; i++) {
			let diff = 0;
			for (let c = 0; c < 3; c++)
				diff = Math.max(diff, Math.abs(data[i * 4 + c] - backdrop[c] / count));
			coverage[i] = Math.min(1, Math.max(0, (diff - 24) / 48));
		}
		return coverage;
	}

	/** Bilinear distance at (x, y), in field px; outside the field it keeps growing with the distance to its rim. */
	function distanceAt(shape: Shape, x: number, y: number) {
		const { field, width, height } = shape;
		const cx = Math.min(Math.max(x, 0.5), width - 0.5);
		const cy = Math.min(Math.max(y, 0.5), height - 0.5);
		const x0 = Math.min(Math.floor(cx - 0.5), width - 2);
		const y0 = Math.min(Math.floor(cy - 0.5), height - 2);
		const tx = cx - 0.5 - x0;
		const ty = cy - 0.5 - y0;
		const i = y0 * width + x0;
		const top = field[i] + (field[i + 1] - field[i]) * tx;
		const bottom = field[i + width] + (field[i + width + 1] - field[i + width]) * tx;
		return top + (bottom - top) * ty + Math.hypot(x - cx, y - cy);
	}

	/** Signed distance (negative inside) from a coverage map, with sub-pixel accuracy on soft edges. */
	function signedDistance(
		coverage: Float32Array,
		width: number,
		height: number,
		mapWidth: number,
		mapHeight: number,
		left: number,
		top: number,
		pad: number
	) {
		const outside = new Float32Array(width * height);
		const inside = new Float32Array(width * height);
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const sx = x - pad + left;
				const sy = y - pad + top;
				const a =
					sx >= 0 && sy >= 0 && sx < mapWidth && sy < mapHeight ? coverage[sy * mapWidth + sx] : 0;
				const i = y * width + x;
				if (a >= 1) {
					outside[i] = 0;
					inside[i] = FAR;
				} else if (a <= 0) {
					outside[i] = FAR;
					inside[i] = 0;
				} else {
					const e = 0.5 - a;
					outside[i] = e > 0 ? e * e : 0;
					inside[i] = e < 0 ? e * e : 0;
				}
			}
		}
		distanceTransform(outside, width, height);
		distanceTransform(inside, width, height);
		const field = new Float32Array(width * height);
		for (let i = 0; i < field.length; i++) field[i] = Math.sqrt(outside[i]) - Math.sqrt(inside[i]);
		return field;
	}

	/** Points on the outline, thinned to roughly 3000. */
	function outlinePoints(field: Float32Array, width: number, height: number) {
		const points: number[] = [];
		for (let y = 1; y < height - 1; y++) {
			for (let x = 1; x < width - 1; x++) {
				const i = y * width + x;
				const d = field[i];
				if (d > 0) continue;
				if (
					field[i - 1] <= 0 &&
					field[i + 1] <= 0 &&
					field[i - width] <= 0 &&
					field[i + width] <= 0
				)
					continue;
				const gx = field[i + 1] - field[i - 1];
				const gy = field[i + width] - field[i - width];
				const length = Math.hypot(gx, gy) || 1;
				points.push(x + 0.5 - (d * gx) / length, y + 0.5 - (d * gy) / length);
			}
		}
		const stride = Math.max(1, Math.ceil(points.length / 2 / 3000)) * 2;
		const edges: number[] = [];
		for (let i = 0; i < points.length; i += stride) edges.push(points[i], points[i + 1]);
		return edges;
	}

	/** Image to Shape; null when it cannot be read or is empty. */
	function traceLogo(image: HTMLImageElement): Shape | null {
		const naturalWidth = image.naturalWidth || image.width;
		const naturalHeight = image.naturalHeight || image.height;
		if (!naturalWidth || !naturalHeight) return null;
		const fit = RASTER / Math.max(naturalWidth, naturalHeight);
		const w = Math.max(2, Math.round(naturalWidth * fit));
		const h = Math.max(2, Math.round(naturalHeight * fit));
		const canvas = document.createElement('canvas');
		canvas.width = w;
		canvas.height = h;
		const context = canvas.getContext('2d', { willReadFrequently: true });
		if (!context) return null;
		context.drawImage(image, 0, 0, w, h);
		const coverage = coverageOf(context.getImageData(0, 0, w, h).data, w, h);

		let left = w;
		let top = h;
		let right = -1;
		let bottom = -1;
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				if (coverage[y * w + x] <= 0.01) continue;
				left = Math.min(left, x);
				right = Math.max(right, x);
				top = Math.min(top, y);
				bottom = Math.max(bottom, y);
			}
		}
		if (right < 0) return null;

		const logoWidth = right - left + 1;
		const logoHeight = bottom - top + 1;
		const size = Math.max(logoWidth, logoHeight);
		const pad = Math.ceil(size * 0.25) + 2;
		const width = logoWidth + pad * 2;
		const height = logoHeight + pad * 2;
		const field = signedDistance(coverage, width, height, w, h, left, top, pad);
		const edges = outlinePoints(field, width, height);

		// two blurs of the "closeness to the outline" map: a tight halo and a wide bloom
		const glowPad = Math.ceil((size * 0.7) / CELL);
		const glowWidth = Math.ceil(logoWidth / CELL) + glowPad * 2;
		const glowHeight = Math.ceil(logoHeight / CELL) + glowPad * 2;
		const tight = new Float32Array(glowWidth * glowHeight);
		for (let y = 0; y < height; y++) {
			const gy = Math.floor((y - pad) / CELL) + glowPad;
			for (let x = 0; x < width; x++) {
				const gx = Math.floor((x - pad) / CELL) + glowPad;
				tight[gy * glowWidth + gx] +=
					Math.exp(-Math.abs(field[y * width + x]) / 1.5) / (CELL * CELL);
			}
		}
		const wide = tight.slice();
		const tightRadius = Math.max(1, Math.round((size * 0.035) / CELL));
		const wideRadius = Math.max(2, Math.round((size * 0.13) / CELL));
		blur(tight, glowWidth, glowHeight, tightRadius);
		blur(wide, glowWidth, glowHeight, wideRadius);
		// undo the loss of peak height the blur causes, so both channels stay comparable
		const gain = (radius: number) =>
			(Math.sqrt(2 * Math.PI * (radius * radius + radius)) * CELL) / 3;
		const glow = new Float32Array(glowWidth * glowHeight * 2);
		for (let i = 0; i < glowWidth * glowHeight; i++) {
			glow[i * 2] = tight[i] * gain(tightRadius);
			glow[i * 2 + 1] = wide[i] * gain(wideRadius);
		}

		return {
			field,
			edges,
			width,
			height,
			pad,
			logoWidth,
			logoHeight,
			glow,
			glowWidth,
			glowHeight,
			glowOffset: pad - glowPad * CELL
		};
	}

	/**
	 * Picks two outline points that are a sensible distance apart and bows an arc between them
	 * towards the side that is outside the logo. With a focus, the start must lie inside it.
	 */
	function newSpark(shape: Shape, time: number, focus: Focus | null): Spark | null {
		const { edges, logoWidth, logoHeight } = shape;
		const count = edges.length / 2;
		if (count < 2) return null;
		const size = Math.max(logoWidth, logoHeight);
		let start = Math.floor(Math.random() * count);
		if (focus) {
			let found = false;
			for (let attempt = 0; attempt < 40 && !found; attempt++) {
				const candidate = Math.floor(Math.random() * count);
				if (
					Math.hypot(edges[candidate * 2] - focus.x, edges[candidate * 2 + 1] - focus.y) <
					focus.radius
				) {
					start = candidate;
					found = true;
				}
			}
			if (!found) return null;
		}
		const ax = edges[start * 2];
		const ay = edges[start * 2 + 1];
		for (let attempt = 0; attempt < 24; attempt++) {
			const end = Math.floor(Math.random() * count);
			const bx = edges[end * 2];
			const by = edges[end * 2 + 1];
			const length = Math.hypot(bx - ax, by - ay);
			if (length < size * 0.08 || length > size * 0.3) continue;
			const nx = -(by - ay) / length;
			const ny = (bx - ax) / length;
			const bow = length * (0.2 + Math.random() * 0.3);
			const mx = (ax + bx) / 2;
			const my = (ay + by) / 2;
			const left = distanceAt(shape, mx + nx * bow, my + ny * bow);
			const right = distanceAt(shape, mx - nx * bow, my - ny * bow);
			// both bows end up inside the logo: this pair would hide the arc
			if (Math.max(left, right) <= 0) continue;
			return {
				ax,
				ay,
				bx,
				by,
				bow: left >= right ? bow : -bow,
				seed: 1 + Math.random() * 60,
				born: time,
				life: 0.35 + Math.random() * 0.45
			};
		}
		return null;
	}

	const vertex = /* glsl */ `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = vec4(position, 0.0, 1.0);
}
`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D uFromField;
uniform sampler2D uFromGlow;
uniform sampler2D uToField;
uniform sampler2D uToGlow;
uniform vec4 uFromMap;
uniform vec4 uFromSize;
uniform vec4 uToMap;
uniform vec4 uToSize;
uniform float uBlend;
uniform vec2 uView;
uniform float uPercent;
uniform float uClock;
uniform float uAppear;
uniform vec3 uTouch;
uniform float uTouchRadius;
uniform vec4 uRipples[${MAX_PULSES}];
uniform float uRippleBoost;
uniform float uSpike;
uniform vec3 uCore;
uniform vec3 uHalo;
uniform float uGain;
uniform float uHaloGain;
uniform float uWidth;
uniform float uFilaments;
uniform float uSway;
uniform float uCrinkle;
uniform float uShimmer;
uniform float uInside;
uniform float uInkMix;
uniform vec4 uSparkEnds[${MAX_ARCS}];
uniform vec4 uSparkShape[${MAX_ARCS}];

in vec2 vUv;
out vec4 fragColor;

uint mixBits(uint x) {
	x ^= x >> 16u;
	x *= 0x7feb352du;
	x ^= x >> 15u;
	x *= 0x846ca68bu;
	x ^= x >> 16u;
	return x;
}

float distanceFrom(sampler2D tex, vec4 map, vec4 size, vec2 p) {
	vec2 f = (p - map.xy) / map.z;
	vec2 c = clamp(f, vec2(0.5), size.xy - 0.5);
	return (textureLod(tex, c / size.xy, 0.0).r + length(f - c)) * map.z;
}

vec2 haloAt(sampler2D tex, vec4 map, vec4 size, vec2 p) {
	vec2 f = (p - map.xy) / map.z - map.w;
	return textureLod(tex, f / (size.zw * ${CELL}.0), 0.0).rg;
}

float outline(vec2 p, float k) {
	float to = distanceFrom(uToField, uToMap, uToSize, p);
	if (k >= 1.0) return to;
	return mix(distanceFrom(uFromField, uFromMap, uFromSize, p), to, k);
}

vec2 glowField(vec2 p, float k) {
	vec2 to = haloAt(uToGlow, uToMap, uToSize, p);
	if (k >= 1.0) return to;
	return mix(haloAt(uFromGlow, uFromMap, uFromSize, p), to, k);
}

vec4 lattice(ivec2 c, uint seed) {
	uint h = mixBits(uint(c.x) * 0x8da6b343u + uint(c.y) * 0xd8163841u + seed * 0xcb1ab31fu);
	return vec4(uvec4(h, h >> 8u, h >> 16u, h >> 24u) & 255u) / 127.5 - 1.0;
}

vec2 gradientNoise(vec2 p, uint seed, out mat2 jac) {
	vec2 i = floor(p);
	vec2 f = p - i;
	vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
	ivec2 c = ivec2(i);
	vec4 ga = lattice(c, seed);
	vec4 gb = lattice(c + ivec2(1, 0), seed);
	vec4 gc = lattice(c + ivec2(0, 1), seed);
	vec4 gd = lattice(c + ivec2(1, 1), seed);
	vec2 fb = f - vec2(1.0, 0.0);
	vec2 fc = f - vec2(0.0, 1.0);
	vec2 fd = f - vec2(1.0);
	vec2 va = vec2(dot(ga.xy, f), dot(ga.zw, f));
	vec2 vb = vec2(dot(gb.xy, fb), dot(gb.zw, fb));
	vec2 vc = vec2(dot(gc.xy, fc), dot(gc.zw, fc));
	vec2 vd = vec2(dot(gd.xy, fd), dot(gd.zw, fd));
	vec2 k = va - vb - vc + vd;
	vec4 g = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd);
	jac = mat2(
		g.xy + du * (u.yx * k.x + vec2(vb.x - va.x, vc.x - va.x)),
		g.zw + du * (u.yx * k.y + vec2(vb.y - va.y, vc.y - va.y))
	);
	return va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k;
}

float noise1(vec2 p, uint seed) {
	mat2 jac;
	return gradientNoise(p, seed, jac).x;
}

vec2 shockwave(vec2 p, out float surge) {
	vec2 push = vec2(0.0);
	surge = 0.0;
	float width = uPercent * 10.0;
	for (int i = 0; i < ${MAX_PULSES}; i++) {
		vec4 pulse = uRipples[i];
		if (pulse.w <= 0.0) continue;
		vec2 d = p - pulse.xy;
		float dist = length(d);
		float front = (dist - pulse.z * uPercent * 150.0) / width;
		float env = exp(-front * front) * pulse.w * exp(-pulse.z * 1.7) * smoothstep(0.0, uPercent * 8.0, dist);
		push += d / max(dist, 1.0) * env * cos(front * 2.2) * uPercent * 7.5;
		surge += env;
	}
	return push;
}

vec2 meander(vec2 p, float t, uint seed, float reachScale, out mat2 jac, out vec2 sway) {
	vec2 q = p / uPercent;
	mat2 ja;
	mat2 jb;
	mat2 jc;
	mat2 jd;
	vec2 a = gradientNoise(q * 0.028 + vec2(t * 0.29, t * 0.21), seed, ja);
	vec2 b = gradientNoise(q * 0.085 + a * 0.4 + vec2(t * 0.83, -t * 0.61) + 17.0, seed + 1u, jb);
	vec2 c = gradientNoise(p / 9.0 + b * 0.6 + vec2(t * 1.9, t * 1.3) + 5.0, seed + 2u, jc);
	vec2 d = gradientNoise(p / 4.1 + vec2(-t * 2.7, t * 2.2) + 11.0, seed + 3u, jd);
	float bendAmp = uSway * 8.0 * reachScale;
	float rippleAmp = uSway * 3.2 * reachScale;
	float crinkleAmp = uCrinkle * 1.5 * reachScale;
	jac = ja * (0.028 * bendAmp) + jb * (0.085 * rippleAmp) + jc * (crinkleAmp / 9.0) + jd * (crinkleAmp * 0.35 / 4.1);
	sway = (a * bendAmp + b * rippleAmp) * uPercent;
	return sway + (c + d * 0.35) * crinkleAmp;
}

vec2 falloff(float line, float spread, float w) {
	float x = abs(line);
	float y = abs(spread);
	return vec2(exp(-x * x / (w * w * 0.5)) + exp(-y / (w * 2.2)) * 0.6, exp(-y / (w * 4.5)) * 0.5);
}

void addSpark(vec2 p, vec4 ends, vec4 info, float t, inout vec3 light, inout float energy, inout float hot) {
	if (info.y < 0.002) return;
	vec2 ab = ends.zw - ends.xy;
	float len = max(length(ab), 1.0);
	vec2 dir = ab / len;
	vec2 rel = p - ends.xy;
	float s = dot(rel, dir);
	float h = dot(rel, vec2(-dir.y, dir.x));
	float margin = abs(info.x) + uCrinkle * (2.0 + len * 0.08) + uWidth * 12.0 + 10.0;
	if (s < -margin || s > len + margin || abs(h) > margin) return;
	float u = clamp(s / len, 0.0, 1.0);
	float taper = sin(3.14159265 * u);
	float bendSlope = s > 0.0 && s < len ? 3.14159265 / len * cos(3.14159265 * u) : 0.0;
	float beyond = max(-s, 0.0) + max(s - len, 0.0);
	for (int c = 0; c < 2; c++) {
		uint seed = uint(info.z * 131.0) + uint(c) * 29u + 7u;
		float jag = 0.0;
		float jagSlope = 0.0;
		float wave = max(len * 0.3, 14.0);
		float weight = uCrinkle * (1.5 + len * 0.05) * (c == 0 ? 1.0 : 1.5);
		for (int o = 0; o < 3; o++) {
			mat2 jac;
			float n = gradientNoise(vec2(s / wave + info.z * 3.0, t * (1.4 + float(o) * 1.1)), seed + uint(o), jac).x;
			jag += n * weight;
			jagSlope += jac[0].x * weight / wave;
			wave *= 0.42;
			weight *= 0.4;
		}
		float offset = (info.x + jag) * taper;
		float offsetSlope = (info.x + jag) * bendSlope + jagSlope * taper;
		float across = (h - offset) / sqrt(1.0 + offsetSlope * offsetSlope);
		float gap = length(vec2(beyond, across));
		float w = uWidth * (c == 0 ? 0.9 : 0.6);
		vec2 g = falloff(gap, gap, w);
		float k = info.y * (c == 0 ? 1.0 : 0.45);
		light += (uCore * g.x + uHalo * g.y * uHaloGain) * k;
		energy += (g.x + g.y * uHaloGain) * k;
		hot += exp(-gap * gap / (w * w * 0.16)) * k * (c == 0 ? 1.0 : 0.0);
	}
}

void main() {
	vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uView;
	float t = uClock;
	vec3 light = vec3(0.0);
	float energy = 0.0;
	float hot = 0.0;

	float surge;
	vec2 pr = p - shockwave(p, surge);
	float k = uBlend >= 1.0 ? 1.0 : smoothstep(0.0, 1.0, clamp(uBlend * 1.7 - 0.35 + 0.35 * noise1(p / uPercent * 0.018, 41u), 0.0, 1.0));
	float transit = uBlend >= 1.0 ? 0.0 : sin(3.14159265 * uBlend);
	float base = outline(pr, k);

	vec2 toHover = p - uTouch.xy;
	float heat = min(uTouch.z * exp(-dot(toHover, toHover) / (uTouchRadius * uTouchRadius)) + surge * 1.4 + transit * 0.5, 2.0);
	float heatCap = min(uTouch.z + uRippleBoost * 1.4 + transit * 0.5, 2.0);
	float breath = 1.0 + uShimmer * 0.6 * noise1(vec2(t * 2.1, 7.0), 3u);
	float grow = uAppear;

	float edge = abs(base);
	vec2 halo = glowField(pr, k);
	float ink = uInkMix;
	float bloom = (halo.x * 0.16 + halo.y * 0.08) * (1.0 - ink * 0.65) * uHaloGain * (1.0 + heat * 1.2);
	float body = smoothstep(0.75, -0.75, base) * uInside * (0.06 + 1.2 * min(halo.x, 1.0)) * (1.0 + heat * 0.5);
	light += uHalo * bloom * grow * grow;
	energy += bloom * grow * grow;

	float reachScale = mix(0.15, 1.0, grow) * (1.0 + heat * 0.9);
	float reach = (uPercent * uSway * 16.0 + uCrinkle * 3.0) * (1.0 + heatCap * 0.9) + uWidth * 20.0 + 8.0;
	if (edge < reach && grow > 0.0) {
		float fade = smoothstep(reach, reach * 0.55, edge);
		vec2 q = pr / uPercent;
		float count = min(uFilaments + heat * 2.5, 6.0);
		float limit = min(uFilaments + heatCap * 2.5, 6.0);
		for (int i = 0; i < 6; i++) {
			float fi = float(i);
			if (fi >= limit) break;
			float present = clamp(count - fi, 0.0, 1.0);
			if (present <= 0.0) continue;
			uint seed = uint(i) * 7u + 3u;
			mat2 jac;
			vec2 sway;
			float lead = i == 0 ? 1.0 : 0.0;
			vec2 warped = pr + meander(pr, t * (1.0 + fi * 0.19), seed, reachScale * mix(0.6 + fi * 0.2, 0.7, lead), jac, sway);
			float dw = outline(warped, k);
			vec2 slope = vec2(outline(warped + vec2(1.0, 0.0), k), outline(warped + vec2(0.0, 1.0), k)) - dw;
			float d = dw / max(length(slope + jac * slope), 0.3);
			float spread = outline(pr + sway, k);
			float swell = 0.5 + 0.5 * noise1(q * 0.06 + vec2(t * 0.9, fi * 5.1 - t * 0.6), seed + 8u);
			float w = uWidth * mix(0.5, 1.0, lead) * (0.5 + swell);
			float vis = mix(0.3 + 0.45 * smoothstep(-0.25, 0.2, noise1(q * 0.035 + vec2(t * 0.21, fi * 3.7), seed + 5u)), 1.0, lead);
			float spark = 1.0 - uShimmer * 0.3 * (0.5 + 0.5 * noise1(vec2(t * 6.0, fi * 2.3), seed + 6u));
			float weight = max(vis, heat * 0.85) * spark * fade * present * (0.7 + 0.6 * swell);
			vec2 g = falloff(d, spread, w) * weight;
			float soft = mix(1.0, mix(0.5, 1.0, lead), ink);
			vec3 stroke = mix(uCore, uHalo, ink * (1.0 - lead) * 0.65);
			float haze = uHaloGain * (1.0 + heat) * (1.0 - ink * 0.7);
			light += stroke * g.x * soft + uHalo * g.y * haze;
			energy += g.x * soft + g.y * haze;
			hot += exp(-d * d / (w * w * 0.16)) * lead * weight;
		}
		light *= grow;
		energy *= grow;
	}

	for (int i = 0; i < ${MAX_ARCS}; i++) addSpark(pr, uSparkEnds[i], uSparkShape[i], t, light, energy, hot);

	float gain = uGain * breath * (1.0 + heat * 0.45) * (1.0 + uSpike * 0.3) * 1.4;
	float alpha = 1.0 - exp(-energy * gain);
	vec3 color = mix(1.0 - exp(-light * gain), alpha * light / max(energy, 1e-4), ink);
	color = mix(color, vec3(alpha), clamp(hot * grow, 0.0, 1.0) * ink * 0.85);
	float tint = (1.0 - exp(-body * gain * 1.2)) * grow * grow * (1.0 - ink * 0.82);
	color += uHalo * tint * (1.0 - alpha);
	alpha += tint * (1.0 - alpha);
	float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
	alpha = clamp(alpha + grain, 0.0, 1.0);
	fragColor = vec4(clamp(color + grain, 0.0, alpha), alpha);
}
`;
</script>

<script lang="ts">
	interface Props {
		/** Image to trace. SVG and transparent PNG use their alpha, opaque images are keyed against their border colour. */
		src?: string;
		/** Colour of the hot core of every strand. */
		color?: string;
		/** Colour of the glow, the bloom and the fill. */
		glowColor?: string;
		/** Logo size as a fraction of the box; the glow and arcs reach past it. */
		scale?: number;
		intensity?: number;
		glow?: number;
		/** Width of the main strand, in px. */
		thickness?: number;
		/** Filaments along the outline, 1 to 6. */
		strands?: number;
		/** How far strands sway off the outline. */
		bend?: number;
		/** Size of the fine crinkle on strands and arcs. */
		crackle?: number;
		/** How often arcs leap off the edge; 0 switches them off. */
		arcs?: number;
		flicker?: number;
		/** Translucent glow inside the shape. */
		fill?: number;
		/** 0 freezes the animation. */
		speed?: number;
		/** Hover charges the lightning, a click sends a ripple and a burst of arcs. */
		interactive?: boolean;
		/** How strongly hover charges the lightning; 0 turns it off. */
		cursorIntensity?: number;
		/** Reach of the hover charge, in px. */
		cursorRadius?: number;
		/** `dark` draws emitted light, `light` draws crisp ink for pale backgrounds. */
		theme?: ElectricLogoTheme;
		/** Called right after each frame; copy the canvas synchronously to capture it. */
		onRender?: (canvas: HTMLCanvasElement) => void;
		class?: string;
		style?: string;
	}

	let {
		src = BOLT,
		color = '#d0f6e4',
		glowColor = '#19b378',
		scale = 0.7,
		intensity = 1,
		glow = 1,
		thickness = 1.5,
		strands = 4,
		bend = 0.6,
		crackle = 1.5,
		arcs = 1,
		flicker = 0.6,
		fill = 0,
		speed = 2.5,
		interactive = true,
		cursorIntensity = 0.75,
		cursorRadius = 100,
		theme = 'dark',
		onRender,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	/** The latest traced logo; the render loop picks it up and morphs to it. */
	let traced: Shape | null = null;

	$effect(() => {
		const url = src || BOLT;
		let stale = false;
		const image = new Image();
		image.crossOrigin = 'anonymous';
		image.decoding = 'async';
		image.onload = () => {
			if (stale) return;
			try {
				traced = traceLogo(image) ?? traced;
			} catch {
				// unreadable image (for example a tainted canvas): keep the previous logo
			}
		};
		image.src = url;
		return () => {
			stale = true;
			image.onload = null;
		};
	});

	$effect(() => {
		let renderer: Renderer;
		try {
			renderer = new Renderer({
				dpr: Math.min(devicePixelRatio || 1, 2),
				alpha: true,
				premultipliedAlpha: true,
				antialias: false
			});
		} catch {
			return; // no WebGL: leave the box empty
		}
		const gl = renderer.gl;
		if (!renderer.isWebgl2) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		const gl2 = gl as WebGL2RenderingContext;
		gl.clearColor(0, 0, 0, 0);
		gl.canvas.setAttribute('aria-hidden', 'true');
		container.append(gl.canvas);

		const floatTexture = (internalFormat: number, format: number, data: Float32Array) =>
			new Texture(gl, {
				image: data,
				width: 1,
				height: 1,
				internalFormat,
				format,
				type: gl.FLOAT,
				minFilter: gl.LINEAR,
				magFilter: gl.LINEAR,
				generateMipmaps: false,
				flipY: false,
				unpackAlignment: 1
			});
		const makeSlot = (): Slot => ({
			shape: null,
			field: floatTexture(gl2.R16F, gl2.RED, new Float32Array([1000])),
			glow: floatTexture(gl2.RG16F, gl2.RG, new Float32Array([0, 0]))
		});
		const slots = [makeSlot(), makeSlot()];

		const arcEnds = new Array<number>(MAX_ARCS * 4).fill(0);
		const arcShape = new Array<number>(MAX_ARCS * 4).fill(0);
		const pulseData = new Array<number>(MAX_PULSES * 4).fill(0);
		const uniforms = {
			uFromField: { value: slots[1].field },
			uFromGlow: { value: slots[1].glow },
			uToField: { value: slots[0].field },
			uToGlow: { value: slots[0].glow },
			uFromMap: { value: [0, 0, 1, 0] },
			uFromSize: { value: [1, 1, 1, 1] },
			uToMap: { value: [0, 0, 1, 0] },
			uToSize: { value: [1, 1, 1, 1] },
			uBlend: { value: 1 },
			uView: { value: [1, 1] },
			uPercent: { value: 1 },
			uClock: { value: 0 },
			uAppear: { value: 0 },
			uTouch: { value: [0, 0, 0] },
			uTouchRadius: { value: 120 },
			uRipples: { value: pulseData },
			uRippleBoost: { value: 0 },
			uSpike: { value: 0 },
			uCore: { value: [1, 1, 1] },
			uHalo: { value: [1, 1, 1] },
			uGain: { value: 1 },
			uHaloGain: { value: 1 },
			uWidth: { value: 1.8 },
			uFilaments: { value: 3 },
			uSway: { value: 1 },
			uCrinkle: { value: 1 },
			uShimmer: { value: 0.4 },
			uInside: { value: 0.5 },
			uInkMix: { value: 0 },
			uSparkEnds: { value: arcEnds },
			uSparkShape: { value: arcShape }
		};
		const mesh = new Mesh(gl, {
			geometry: new Triangle(gl),
			program: new Program(gl, { vertex, fragment, uniforms, depthTest: false, depthWrite: false })
		});

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const pointer = { x: 0, y: 0, over: false };
		// the hover point follows the pointer on a spring, `power` fades the charge in and out
		const hover = { x: 0, y: 0, vx: 0, vy: 0, power: 0 };
		const sparks: Spark[] = [];
		const pulses: Pulse[] = [];
		const hues: [Rgb, Rgb] = [
			[1, 1, 1],
			[1, 1, 1]
		];
		let current = 0;
		let waiting: Shape | null = null;
		let morph = 1;
		let burst: Point | null = null;
		let appear = 0;
		let ink = 0;
		let huesSet = false;
		let time = 0;
		let width = 1;
		let height = 1;
		let frameId = 0;
		let last = performance.now();
		let visible = true;
		let resizeDue = false;

		const upload = (slot: Slot, shape: Shape) => {
			slot.shape = shape;
			Object.assign(slot.field, {
				image: shape.field,
				width: shape.width,
				height: shape.height,
				needsUpdate: true
			});
			Object.assign(slot.glow, {
				image: shape.glow,
				width: shape.glowWidth,
				height: shape.glowHeight,
				needsUpdate: true
			});
		};

		/** Fits a shape into the box, centred; `unit` is 1% of the logo's longer side in px. */
		const place = (shape: Shape) => {
			const fit = Math.max(
				1e-4,
				Math.min((width * scale) / shape.logoWidth, (height * scale) / shape.logoHeight)
			);
			return {
				fit,
				ox: width / 2 - (shape.pad + shape.logoWidth / 2) * fit,
				oy: height / 2 - (shape.pad + shape.logoHeight / 2) * fit,
				unit: (Math.max(shape.logoWidth, shape.logoHeight) * fit) / 100
			};
		};

		const applyResize = () => {
			width = Math.max(1, container.clientWidth);
			height = Math.max(1, container.clientHeight);
			renderer.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(PIXEL_BUDGET / (width * height)));
			renderer.setSize(width, height);
			uniforms.uView.value = [width, height];
		};

		const frame = (now: number) => {
			frameId = 0;
			if (resizeDue) {
				resizeDue = false;
				applyResize();
			}
			const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
			last = now;
			const calm = still.matches;

			// a new logo waits for the running morph, then takes the idle slot
			if (traced && traced !== slots[current].shape) waiting = traced;
			if (waiting && morph >= 1) {
				if (slots[current].shape) {
					current = 1 - current;
					morph = 0;
					sparks.length = 0;
				}
				upload(slots[current], waiting);
				waiting = null;
			}
			if (morph < 1) morph = Math.min(1, morph + dt / (waiting ? 0.3 : 1.6));

			const to = slots[current].shape;
			const from = morph < 1 ? slots[1 - current].shape : null;
			if (to) appear = Math.min(1, appear + dt / 1.4);
			const presence = appear * appear * (3 - 2 * appear);

			if (to) {
				const near = place(to);
				const far = from ? place(from) : near;
				const blend = morph * morph * (3 - 2 * morph);

				const engaged = interactive && pointer.over;
				if (engaged && hover.power < 0.01)
					Object.assign(hover, { x: pointer.x, y: pointer.y, vx: 0, vy: 0 });
				hover.vx += ((pointer.x - hover.x) * 120 - hover.vx * 19) * dt;
				hover.vy += ((pointer.y - hover.y) * 120 - hover.vy * 19) * dt;
				hover.x += hover.vx * dt;
				hover.y += hover.vy * dt;
				hover.power +=
					((engaged ? 1 : 0) - hover.power) * (1 - Math.exp(-dt / (engaged ? 0.3 : 0.55)));

				// reduced motion holds the animation still; hover and morphing stay
				if (!calm) time += dt * speed;

				for (let i = sparks.length - 1; i >= 0; i--) {
					if (time - sparks[i].born > sparks[i].life) sparks.splice(i, 1);
				}
				const around = (spot: Point): Focus => ({
					x: (spot.x - near.ox) / near.fit,
					y: (spot.y - near.oy) / near.fit,
					radius: Math.max(1, cursorRadius) / near.fit
				});
				if (burst && morph >= 1 && arcs > 0) {
					for (let i = 0; i < 3 && sparks.length < MAX_ARCS; i++) {
						const spark = newSpark(to, time, around(burst));
						if (spark) sparks.push(spark);
					}
				}
				burst = null;
				if (!calm && presence > 0.8 && morph >= 1 && sparks.length < MAX_ARCS) {
					const chance = dt * speed * arcs;
					const focus =
						Math.random() < chance * 6 * hover.power * cursorIntensity ? around(hover) : null;
					if (focus || Math.random() < chance * 2.2) {
						const spark = newSpark(to, time, focus);
						if (spark) sparks.push(spark);
					}
				}

				for (let i = 0; i < MAX_ARCS; i++) {
					const o = i * 4;
					const spark = sparks[i];
					if (!spark) {
						arcShape[o + 1] = 0;
						continue;
					}
					const age = (time - spark.born) / spark.life;
					arcEnds[o] = near.ox + spark.ax * near.fit;
					arcEnds[o + 1] = near.oy + spark.ay * near.fit;
					arcEnds[o + 2] = near.ox + spark.bx * near.fit;
					arcEnds[o + 3] = near.oy + spark.by * near.fit;
					arcShape[o] = spark.bow * near.fit;
					arcShape[o + 1] = Math.sin(Math.PI * Math.min(1, Math.max(0, age))) * presence;
					arcShape[o + 2] = spark.seed;
				}

				let boost = 0;
				let flash = 0;
				while (pulses.length && (now - pulses[0].born) / 1000 > 2) pulses.shift();
				for (let i = 0; i < MAX_PULSES; i++) {
					const o = i * 4;
					const pulse = pulses[i];
					if (!pulse) {
						pulseData[o + 3] = 0;
						continue;
					}
					const age = (now - pulse.born) / 1000;
					pulseData[o] = pulse.x;
					pulseData[o + 1] = pulse.y;
					pulseData[o + 2] = age;
					pulseData[o + 3] = 1;
					boost = Math.max(boost, Math.exp(-age * 1.7));
					flash += Math.exp(-age * 7);
				}

				// colours ease towards new values, but start on them
				const goals = [parseColor(color), parseColor(glowColor)];
				const ease = huesSet ? 1 - Math.exp(-dt / 0.35) : 1;
				huesSet = true;
				for (let i = 0; i < 2; i++) {
					for (let c = 0; c < 3; c++) hues[i][c] += (goals[i][c] - hues[i][c]) * ease;
				}
				ink += ((theme === 'light' ? 1 : 0) - ink) * (1 - Math.exp(-dt / 0.25));

				const idle = slots[1 - current];
				uniforms.uToField.value = slots[current].field;
				uniforms.uToGlow.value = slots[current].glow;
				uniforms.uFromField.value = idle.field;
				uniforms.uFromGlow.value = idle.glow;
				uniforms.uToMap.value = [near.ox, near.oy, near.fit, to.glowOffset];
				uniforms.uToSize.value = [to.width, to.height, to.glowWidth, to.glowHeight];
				if (from) {
					uniforms.uFromMap.value = [far.ox, far.oy, far.fit, from.glowOffset];
					uniforms.uFromSize.value = [from.width, from.height, from.glowWidth, from.glowHeight];
				}
				uniforms.uBlend.value = morph;
				uniforms.uPercent.value = far.unit + (near.unit - far.unit) * blend;
				uniforms.uClock.value = time;
				uniforms.uAppear.value = presence;
				uniforms.uTouch.value = [hover.x, hover.y, hover.power * Math.max(0, cursorIntensity)];
				uniforms.uTouchRadius.value = Math.max(1, cursorRadius);
				uniforms.uRippleBoost.value = boost;
				uniforms.uSpike.value = flash;
				uniforms.uCore.value = [...hues[0]];
				uniforms.uHalo.value = [...hues[1]];
				uniforms.uGain.value = intensity;
				uniforms.uHaloGain.value = glow;
				uniforms.uWidth.value = thickness;
				uniforms.uFilaments.value = Math.max(1, Math.min(6, Math.round(strands)));
				uniforms.uSway.value = bend;
				uniforms.uCrinkle.value = crackle;
				uniforms.uShimmer.value = calm ? 0 : flicker;
				uniforms.uInside.value = fill;
				uniforms.uInkMix.value = ink;
				renderer.render({ scene: mesh });
				onRender?.(gl.canvas);
			}

			if (visible) frameId = requestAnimationFrame(frame);
		};

		const start = () => {
			if (frameId || !visible) return;
			last = performance.now();
			frameId = requestAnimationFrame(frame);
		};

		const onMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.over = true;
		};
		const onDown = (event: PointerEvent) => {
			onMove(event);
			if (!interactive || still.matches) return;
			pulses.push({ x: pointer.x, y: pointer.y, born: performance.now() });
			if (pulses.length > MAX_PULSES) pulses.shift();
			burst = { x: pointer.x, y: pointer.y };
		};
		const onLeave = () => (pointer.over = false);
		container.addEventListener('pointermove', onMove);
		container.addEventListener('pointerdown', onDown);
		container.addEventListener('pointerleave', onLeave);
		container.addEventListener('pointercancel', onLeave);

		const resizeObserver = new ResizeObserver(() => {
			resizeDue = true;
			start();
		});
		resizeObserver.observe(container);
		// no frames while scrolled out of view
		const visibility = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			start();
		});
		visibility.observe(container);

		resizeDue = true;
		start();

		return () => {
			visible = false;
			cancelAnimationFrame(frameId);
			resizeObserver.disconnect();
			visibility.disconnect();
			container.removeEventListener('pointermove', onMove);
			container.removeEventListener('pointerdown', onDown);
			container.removeEventListener('pointerleave', onLeave);
			container.removeEventListener('pointercancel', onLeave);
			gl.canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div bind:this={container} class={['electric-logo', className]} {style}></div>

<style>
	.electric-logo {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.electric-logo :global(canvas) {
		display: block;
	}
</style>
