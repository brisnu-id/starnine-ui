<script module lang="ts">
	export type DitherVeilPattern = 'bayer' | 'noise' | 'atkinson' | 'floyd' | 'lines';
	export type DitherVeilPalette = 'duotone' | 'rgb';
	export type DitherVeilFit = 'contain' | 'cover';

	type Rgb = [number, number, number];
	type Kernel = [dx: number, dy: number, weight: number][];

	// pattern ids in the shader; error diffusion is done on the CPU and uploaded as id 3
	const ordered: Record<string, number> = { bayer: 0, noise: 1, lines: 2 };
	const DIFFUSED = 3;
	const kernels: Record<string, Kernel> = {
		atkinson: [
			[1, 0, 1 / 8],
			[2, 0, 1 / 8],
			[-1, 1, 1 / 8],
			[0, 1, 1 / 8],
			[1, 1, 1 / 8],
			[0, 2, 1 / 8]
		],
		floyd: [
			[1, 0, 7 / 16],
			[-1, 1, 3 / 16],
			[0, 1, 5 / 16],
			[1, 1, 1 / 16]
		]
	};

	const MASK_SCALE = 0.5;
	const MAX_BURSTS = 4;
	const BURST_SECONDS = 1.2;
	// pushes the trail past 1 so it holds fully open for a moment before fading
	const HOLD = 1.6;
	const INTRO_MS = 1100;

	const rgb = (hex: string): Rgb => {
		let clean = String(hex || '').replace('#', '');
		if (clean.length === 3) clean = clean.replace(/./g, (c) => c + c);
		const n = parseInt(clean.slice(0, 6), 16);
		return Number.isNaN(n) ? [0, 0, 0] : [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
	};

	/** UV scale that fits an iw x ih image into a w x h box. */
	function fitScale(w: number, h: number, iw: number, ih: number, contain: boolean): [number, number] {
		const ratio = w / h / (iw / ih);
		if (contain) return ratio > 1 ? [ratio, 1] : [1, 1 / ratio];
		return ratio > 1 ? [1, 1 / ratio] : [ratio, 1];
	}

	const wanderAt = (t: number, w: number, h: number) => [
		w * (0.5 + 0.33 * Math.sin(t * 0.53) + 0.08 * Math.sin(t * 1.31 + 0.6)),
		h * (0.5 + 0.28 * Math.sin(t * 0.71 + 1.1) + 0.07 * Math.cos(t * 1.57))
	];

	/** Mean colour of the image border, and whether it is flat enough to extend as a backdrop. */
	function edgeTone(ctx: CanvasRenderingContext2D, image: HTMLImageElement) {
		const size = 32;
		ctx.canvas.width = ctx.canvas.height = size;
		ctx.drawImage(image, 0, 0, size, size);
		const data = ctx.getImageData(0, 0, size, size).data;
		const sum = [0, 0, 0];
		const squares = [0, 0, 0];
		let count = 0;
		for (let y = 0; y < size; y++)
			for (let x = 0; x < size; x++) {
				if (x > 0 && y > 0 && x < size - 1 && y < size - 1) continue;
				for (let c = 0; c < 3; c++) {
					const v = data[(y * size + x) * 4 + c] / 255;
					sum[c] += v;
					squares[c] += v * v;
				}
				count++;
			}
		const matte = sum.map((s) => s / count) as Rgb;
		const deviation =
			matte.reduce((total, mean, c) => total + Math.sqrt(Math.max(0, squares[c] / count - mean * mean)), 0) / 3;
		return { matte, plain: deviation < 0.06 };
	}

	let blueNoise: Uint8Array | undefined;

	/** A 64x64 blue-noise threshold tile (void and cluster), built once on first use. */
	function blueNoiseTile() {
		if (blueNoise) return blueNoise;
		const size = 64;
		const n = size * size;
		const wrap = size - 1;
		const taps: number[] = [];
		for (let dy = -6; dy <= 6; dy++)
			for (let dx = -6; dx <= 6; dx++) taps.push(dx, dy, Math.exp(-(dx * dx + dy * dy) / 4.5));
		const energy = new Float32Array(n);
		const on = new Uint8Array(n);
		const splat = (i: number, sign: number) => {
			const x = i % size;
			const y = (i - x) / size;
			for (let k = 0; k < taps.length; k += 3)
				energy[((y + taps[k + 1]) & wrap) * size + ((x + taps[k]) & wrap)] += sign * taps[k + 2];
		};
		const find = (state: number, highest: boolean) => {
			let best = 0;
			let value = highest ? -Infinity : Infinity;
			for (let i = 0; i < n; i++)
				if (on[i] === state && (highest ? energy[i] > value : energy[i] < value)) {
					value = energy[i];
					best = i;
				}
			return best;
		};
		let seed = 7;
		const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

		const initial = Math.round(n * 0.1);
		for (let placed = 0; placed < initial; ) {
			const i = Math.floor(random() * n);
			if (on[i]) continue;
			on[i] = 1;
			splat(i, 1);
			placed++;
		}
		// relax the seed points until the tightest cluster and the largest void swap back
		for (let guard = 0; guard < n; guard++) {
			const cluster = find(1, true);
			on[cluster] = 0;
			splat(cluster, -1);
			const gap = find(0, false);
			on[gap] = 1;
			splat(gap, 1);
			if (gap === cluster) break;
		}
		const seedOn = on.slice();
		const seedEnergy = energy.slice();
		const rank = new Uint16Array(n);
		for (let r = initial - 1; r >= 0; r--) {
			const cluster = find(1, true);
			on[cluster] = 0;
			splat(cluster, -1);
			rank[cluster] = r;
		}
		on.set(seedOn);
		energy.set(seedEnergy);
		for (let r = initial; r < n; r++) {
			const gap = find(0, false);
			on[gap] = 1;
			splat(gap, 1);
			rank[gap] = r;
		}
		blueNoise = new Uint8Array(n * 4);
		for (let i = 0; i < n; i++) {
			blueNoise.fill(Math.floor((rank[i] / n) * 256), i * 4, i * 4 + 3);
			blueNoise[i * 4 + 3] = 255;
		}
		return blueNoise;
	}

	/** Serpentine error diffusion of RGBA pixels into `levels` tones, as RGBA bytes. */
	function diffuse(
		pixels: Uint8ClampedArray,
		cols: number,
		rows: number,
		kernel: Kernel,
		levels: number,
		colour: boolean,
		grade: (v: number) => number
	) {
		const channels = colour ? 3 : 1;
		const values = new Float32Array(cols * rows * channels);
		for (let i = 0; i < cols * rows; i++) {
			const [r, g, b] = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]].map((v) => v / 255);
			if (colour) values.set([grade(r), grade(g), grade(b)], i * 3);
			else values[i] = grade(0.2126 * r + 0.7152 * g + 0.0722 * b);
		}
		const steps = levels - 1;
		const out = new Uint8Array(cols * rows * 4);
		for (let y = 0; y < rows; y++) {
			const dir = y & 1 ? -1 : 1;
			for (let i = 0; i < cols; i++) {
				const x = dir > 0 ? i : cols - 1 - i;
				const p = y * cols + x;
				for (let c = 0; c < channels; c++) {
					const old = values[p * channels + c];
					const q = Math.min(steps, Math.max(0, Math.round(old * steps))) / steps;
					const byte = Math.round(q * 255);
					if (colour) out[p * 4 + c] = byte;
					else out.fill(byte, p * 4, p * 4 + 3);
					for (const [dx, dy, weight] of kernel) {
						const nx = x + dx * dir;
						const ny = y + dy;
						if (nx >= 0 && nx < cols && ny < rows)
							values[(ny * cols + nx) * channels + c] += (old - q) * weight;
					}
				}
				out[p * 4 + 3] = 255;
			}
		}
		return out;
	}

	const vertex = /* glsl */ `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

	// the reveal trail: last frame faded a little, plus the brush stroke since then
	const maskFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D tPrev;
uniform vec2 uSize;
uniform vec2 uFrom;
uniform vec2 uTo;
uniform float uRadius;
uniform float uSoftness;
uniform float uStrength;
uniform float uFade;
uniform float uHold;
in vec2 vUv;
out vec4 fragColor;

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0);
  return length(p - a - ab * h);
}

void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  float trail = max(texture(tPrev, vUv).r - uFade, 0.0);
  float band = max(uRadius * uSoftness, 1.0) * uHold;
  trail = max(trail, clamp((uRadius - segment(p, uFrom, uTo)) / band, 0.0, 1.0) * uStrength);
  fragColor = vec4(trail, 0.0, 0.0, 1.0);
}`;

	const viewFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D tImage;
uniform sampler2D tMask;
uniform sampler2D tNoise;
uniform sampler2D tDiffused;
uniform vec2 uResolution;
uniform vec2 uCover;
uniform float uLod;
uniform float uCell;
uniform int uPattern;
uniform int uPalette;
uniform float uLevels;
uniform vec3 uInk;
uniform vec3 uPaper;
uniform vec3 uRimColor;
uniform float uRim;
uniform float uContrast;
uniform float uBrightness;
uniform float uReverse;
uniform float uIntro;
uniform float uHold;
uniform vec3 uMatte;
uniform float uKey;
uniform vec2 uSize;
uniform vec4 uBursts[4];
uniform float uBurstWidth;
in vec2 vUv;
out vec4 fragColor;

float bayer(vec2 cell) {
  ivec2 p = ivec2(mod(cell, 8.0));
  int v = p.x ^ p.y;
  int m = ((v & 1) << 5) | ((p.y & 1) << 4) | ((v & 2) << 2) | ((p.y & 2) << 1) | ((v & 4) >> 1) | ((p.y & 4) >> 2);
  return (float(m) + 0.5) / 64.0;
}

float blueNoise(vec2 cell) {
  return (texelFetch(tNoise, ivec2(mod(cell, 64.0)), 0).r * 255.0 + 0.5) / 256.0;
}

// diagonal hatching, dithered at its edges
float engraving(vec2 cell) {
  float period = 6.0;
  float f = (mod(cell.x + cell.y, period) + 0.5) / period;
  return clamp(abs(f * 2.0 - 1.0) + (bayer(cell) - 0.5) * (2.0 / period), 0.0, 1.0);
}

vec2 imageUv(vec2 uv) { return (uv - 0.5) * uCover + 0.5; }

float inside(vec2 p) {
  vec2 s = step(vec2(0.0), p) * step(p, vec2(1.0));
  return s.x * s.y;
}

vec3 grade(vec3 c) {
  return pow(clamp((c - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0), vec3(1.6));
}

vec3 toned(vec3 c) {
  return uPalette == 1 ? grade(c) : grade(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))));
}

vec3 quantize(vec3 v, float threshold) {
  float steps = max(uLevels - 1.0, 1.0);
  vec3 s = v * steps;
  vec3 base = floor(s);
  return min(base + step(vec3(threshold), s - base), vec3(steps)) / steps;
}

// rings of colour from clicks: xy centre, z radius, w strength
float shockwave(vec2 p) {
  float value = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 burst = uBursts[i];
    if (burst.w <= 0.0) continue;
    float offset = distance(p, burst.xy) - burst.z;
    float edge = offset > 0.0 ? offset / (uBurstWidth * 0.35) : -offset / uBurstWidth;
    value = max(value, clamp(1.0 - edge, 0.0, 1.0) * burst.w);
  }
  return value;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
  vec2 cell = floor(px / uCell);
  vec2 cellUv = vec2((cell.x + 0.5) * uCell / uResolution.x, 1.0 - (cell.y + 0.5) * uCell / uResolution.y);

  vec2 sampleUv = imageUv(cellUv);
  float framed = inside(sampleUv);
  vec3 level;
  if (uPattern == 3) {
    level = texelFetch(tDiffused, ivec2(cell), 0).rgb;
  } else {
    vec3 c = mix(uMatte, textureLod(tImage, sampleUv, uLod).rgb, framed);
    float t = uPattern == 1 ? blueNoise(cell) : (uPattern == 2 ? engraving(cell) : bayer(cell));
    level = quantize(toned(c), t);
  }
  vec3 color = mix(uInk, mix(uInk, uPaper, level), max(framed, uKey));

  // the full-colour photo; a plain border is replaced by the dithered backdrop tone
  vec3 backdrop = mix(uInk, uPaper, toned(uMatte));
  vec2 photoUv = imageUv(vUv);
  vec3 raw = texture(tImage, photoUv).rgb;
  float plain = uKey * (1.0 - smoothstep(0.05, 0.22, distance(raw, uMatte)));
  vec3 photo = mix(mix(uInk, backdrop, uKey), mix(raw, backdrop, plain), inside(photoUv));

  vec2 point = vec2(cellUv.x, 1.0 - cellUv.y) * uSize;
  float mask = max(clamp(texture(tMask, cellUv).r * uHold, 0.0, 1.0), shockwave(point));
  float shown = mix(mask, 1.0 - mask, uReverse);
  // cells open in Bayer order, so the edge dissolves cell by cell
  float low = bayer(cell.yx) * (1.0 - uRim);
  color = mix(color, uRimColor, step(low, shown) * step(0.001, uRim));
  color = mix(color, photo, step(low + uRim, shown));

  vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
  float spread = length((cellUv - 0.5) * aspect) / length(aspect * 0.5);
  float appear = step(spread * 0.72 + bayer(cell + vec2(3.0, 5.0)) * 0.28, uIntro * 1.001);
  fragColor = vec4(mix(uInk, color, appear), 1.0);
}`;
</script>

<script lang="ts">
	import { Mesh, Program, Renderer, RenderTarget, Texture, Triangle } from 'ogl';

	interface Props {
		/** Image to veil; a remote one must be served with CORS headers. */
		src?: string;
		/** Show the whole image on the ink, or crop it to fill the box. */
		fit?: DitherVeilFit;
		pattern?: DitherVeilPattern;
		/** Size of one dither cell, in px. */
		pixelSize?: number;
		/** Tones per channel; 2 is pure 1-bit. */
		levels?: number;
		/** Ink and paper only, or dithered red, green and blue. */
		palette?: DitherVeilPalette;
		/** Darkest tone, as hex. */
		inkColor?: string;
		/** Lightest tone, as hex. */
		paperColor?: string;
		contrast?: number;
		brightness?: number;
		/** Radius of the full-colour window around the pointer, in px. */
		revealRadius?: number;
		/** How much of the reveal edge dissolves through the dither; 0 is a hard cut. */
		softness?: number;
		/** Seconds the revealed trail takes to knit back; 0 turns the trail off. */
		linger?: number;
		/** Colour of the cells along the dissolving edge, as hex. */
		rimColor?: string;
		/** Thickness of that rim, 0 to 0.95; 0 hides it. */
		rim?: number;
		/** Start in full colour and dither wherever the pointer goes. */
		reverse?: boolean;
		/** Let the reveal drift on its own while the pointer is away. */
		wander?: boolean;
		/** Clicking sends a ring of colour out across the image. */
		clickBurst?: boolean;
		class?: string;
		style?: string;
	}

	let {
		src = '/effects/demo/day-portrait.webp',
		fit = 'contain',
		pattern = 'floyd',
		pixelSize = 2,
		levels = 2,
		palette = 'duotone',
		inkColor = '#0a0a0a',
		paperColor = '#f4f4f4',
		contrast = 1.15,
		brightness = 0,
		revealRadius = 200,
		softness = 0.6,
		linger = 1,
		rimColor = '#3dca8f',
		rim = 0,
		reverse = false,
		wander = false,
		clickBurst = true,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	// restarts the render loop, which sleeps while nothing moves
	let wake = () => {};

	$effect(() => {
		void [fit, pattern, pixelSize, levels, palette, inkColor, paperColor, contrast, brightness];
		void [revealRadius, softness, linger, rimColor, rim, reverse, wander, clickBurst];
		wake();
	});

	$effect(() => {
		const imageSrc = src;
		let renderer: Renderer;
		try {
			renderer = new Renderer({ dpr: Math.min(devicePixelRatio || 1, 2), antialias: false });
		} catch {
			return; // no WebGL: leave the box empty
		}
		const gl = renderer.gl;
		// the shaders need GLSL 3.00
		if (!renderer.isWebgl2) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		const gl2 = gl as WebGL2RenderingContext;
		const canvas = gl.canvas;
		container.append(canvas);

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const floatMask = !!renderer.getExtension('EXT_color_buffer_float');
		const geometry = new Triangle(gl);
		const pixelTexture = () =>
			new Texture(gl, {
				image: new Uint8Array(4),
				width: 1,
				height: 1,
				generateMipmaps: false,
				flipY: false,
				minFilter: gl.NEAREST,
				magFilter: gl.NEAREST
			});
		const picture = new Texture(gl, { minFilter: gl.LINEAR_MIPMAP_LINEAR });
		const noise = pixelTexture();
		const diffused = pixelTexture();

		const maskTarget = (width: number, height: number) =>
			new RenderTarget(gl, {
				width,
				height,
				depth: false,
				type: floatMask ? gl2.HALF_FLOAT : gl.UNSIGNED_BYTE,
				internalFormat: floatMask ? gl2.RGBA16F : gl.RGBA,
				minFilter: gl.LINEAR,
				magFilter: gl.LINEAR
			});
		const dropTarget = (target: RenderTarget) => {
			gl.deleteFramebuffer(target.buffer);
			gl.deleteTexture(target.texture.texture);
		};
		let masks = [maskTarget(2, 2), maskTarget(2, 2)];

		const maskProgram = new Program(gl, {
			vertex,
			fragment: maskFragment,
			depthTest: false,
			depthWrite: false,
			uniforms: {
				tPrev: { value: masks[0].texture },
				uSize: { value: [1, 1] },
				uFrom: { value: [0, 0] },
				uTo: { value: [0, 0] },
				uRadius: { value: 1 },
				uSoftness: { value: 0.5 },
				uStrength: { value: 0 },
				uFade: { value: 1 },
				uHold: { value: HOLD }
			}
		});
		const viewProgram = new Program(gl, {
			vertex,
			fragment: viewFragment,
			depthTest: false,
			depthWrite: false,
			uniforms: {
				tImage: { value: picture },
				tMask: { value: masks[0].texture },
				tNoise: { value: noise },
				tDiffused: { value: diffused },
				uResolution: { value: [1, 1] },
				uCover: { value: [1, 1] },
				uLod: { value: 0 },
				uCell: { value: 3 },
				uPattern: { value: 0 },
				uPalette: { value: 0 },
				uLevels: { value: 2 },
				uInk: { value: [0, 0, 0] },
				uPaper: { value: [1, 1, 1] },
				uRimColor: { value: [1, 1, 1] },
				uRim: { value: 0 },
				uContrast: { value: 1 },
				uBrightness: { value: 0 },
				uReverse: { value: 0 },
				uIntro: { value: 0 },
				uHold: { value: HOLD },
				uMatte: { value: [0, 0, 0] },
				uKey: { value: 0 },
				uSize: { value: [1, 1] },
				uBursts: { value: new Array<number>(MAX_BURSTS * 4).fill(0) },
				uBurstWidth: { value: 60 }
			}
		});
		const maskMesh = new Mesh(gl, { geometry, program: maskProgram });
		const viewMesh = new Mesh(gl, { geometry, program: viewProgram });
		const mu = maskProgram.uniforms;
		const vu = viewProgram.uniforms;

		const sampler = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		let image: HTMLImageElement | undefined;
		let introStart = 0;
		let diffusedKey = '';
		let diffusionBlocked = false;
		let width = 1;
		let height = 1;
		let visible = true;
		let dirty = true;
		let frame = 0;
		let last = performance.now();
		let trailUntil = 0;
		let presence = 0;
		let drift = 0;
		const pointer = { x: 0, y: 0, inside: false, fresh: true, placed: false };
		const brush = { x: 0, y: 0, px: 0, py: 0 };
		const bursts: { x: number; y: number; start: number }[] = [];

		const layout = () => {
			width = Math.max(1, container.clientWidth);
			height = Math.max(1, container.clientHeight);
			renderer.setSize(width, height);
			vu.uResolution.value = [canvas.width, canvas.height];
			mu.uSize.value = vu.uSize.value = [width, height];
			const mw = Math.max(2, Math.round(width * MASK_SCALE));
			const mh = Math.max(2, Math.round(height * MASK_SCALE));
			if (mw !== masks[0].width || mh !== masks[0].height) {
				const previous = masks;
				masks = [maskTarget(mw, mh), maskTarget(mw, mh)];
				// clear the new trail
				mu.tPrev.value = previous[0].texture;
				mu.uStrength.value = 0;
				mu.uFade.value = 0;
				renderer.render({ scene: maskMesh, target: masks[0] });
				previous.forEach(dropTarget);
			}
			if (!pointer.placed) [pointer.x, pointer.y] = [width / 2, height / 2];
		};

		// error diffusion runs on the CPU over the image resampled to one pixel per cell
		const updateDiffusion = (cell: number) => {
			if (!image || !sampler) return;
			const cols = Math.ceil(canvas.width / cell);
			const rows = Math.ceil(canvas.height / cell);
			const key = [pattern, levels, palette, contrast, brightness, fit, cols, rows, canvas.width, canvas.height].join('|');
			if (key === diffusedKey) return;
			diffusedKey = key;
			const [cx, cy] = vu.uCover.value as number[];
			const iw = image.naturalWidth;
			const ih = image.naturalHeight;
			sampler.canvas.width = cols;
			sampler.canvas.height = rows;
			sampler.imageSmoothingEnabled = true;
			sampler.imageSmoothingQuality = 'high';
			const [mr, mg, mb] = vu.uMatte.value as Rgb;
			sampler.fillStyle = `rgb(${mr * 255}, ${mg * 255}, ${mb * 255})`;
			sampler.fillRect(0, 0, cols, rows);
			const sx = (0.5 - 0.5 * cx) * iw;
			const sy = (0.5 - 0.5 * cy) * ih;
			const sw = ((cols * cell) / canvas.width) * cx * iw;
			const sh = ((rows * cell) / canvas.height) * cy * ih;
			const x0 = Math.max(sx, 0);
			const y0 = Math.max(sy, 0);
			const x1 = Math.min(sx + sw, iw);
			const y1 = Math.min(sy + sh, ih);
			if (x1 > x0 && y1 > y0)
				sampler.drawImage(
					image,
					x0,
					y0,
					x1 - x0,
					y1 - y0,
					((x0 - sx) / sw) * cols,
					((y0 - sy) / sh) * rows,
					((x1 - x0) / sw) * cols,
					((y1 - y0) / sh) * rows
				);
			const grade = (v: number) =>
				Math.min(1, Math.max(0, (v - 0.5) * contrast + 0.5 + brightness)) ** 1.6;
			const pixels = sampler.getImageData(0, 0, cols, rows).data;
			diffused.image = diffuse(pixels, cols, rows, kernels[pattern], levels, palette === 'rgb', grade);
			diffused.width = cols;
			diffused.height = rows;
			diffused.needsUpdate = true;
		};

		const draw = (now: number) => {
			frame = 0;
			if (dirty) {
				dirty = false;
				layout();
			}
			const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
			last = now;

			// the brush eases toward the pointer, or toward a wandering point while it is away
			const roaming = wander && !still;
			let tx = pointer.x;
			let ty = pointer.y;
			if (!pointer.inside && roaming) {
				drift = Math.min(1, drift + dt / 1.2);
				const [wx, wy] = wanderAt(now / 1000, width, height);
				const k = drift * drift * (3 - 2 * drift);
				tx += (wx - tx) * k;
				ty += (wy - ty) * k;
			} else drift = 0;
			presence += ((pointer.inside || roaming ? 1 : 0) - presence) * (1 - Math.exp(-dt / 0.16));
			if (pointer.fresh) {
				brush.x = brush.px = tx;
				brush.y = brush.py = ty;
				pointer.fresh = false;
			} else {
				const follow = 1 - Math.exp(-dt / 0.035);
				brush.x += (tx - brush.x) * follow;
				brush.y += (ty - brush.y) * follow;
			}

			const burstWidth = Math.max(60, revealRadius * 0.9);
			const packed = vu.uBursts.value as number[];
			packed.fill(0);
			for (let i = bursts.length - 1; i >= 0; i--)
				if ((now - bursts[i].start) / 1000 >= BURST_SECONDS) bursts.splice(i, 1);
			bursts.forEach((burst, i) => {
				const k = Math.max(0, (now - burst.start) / 1000 / BURST_SECONDS);
				const reach =
					Math.hypot(Math.max(burst.x, width - burst.x), Math.max(burst.y, height - burst.y)) + burstWidth;
				packed.splice(i * 4, 4, burst.x, burst.y, reach * Math.sin((k * Math.PI) / 2), 1 - k ** 3);
			});

			if (presence > 0.002) trailUntil = now + linger * 1000 + 150;
			// an 8-bit trail cannot fade by less than one step a frame
			const minFade = floatMask ? 0 : 1.5 / 255;
			mu.tPrev.value = masks[0].texture;
			mu.uFrom.value = [brush.px, brush.py];
			mu.uTo.value = [brush.x, brush.y];
			mu.uRadius.value = revealRadius * (0.45 + 0.55 * presence);
			mu.uSoftness.value = softness;
			mu.uStrength.value = presence;
			mu.uFade.value = Math.max(linger > 0 ? dt / linger : 1, minFade);
			vu.uBurstWidth.value = burstWidth;
			renderer.render({ scene: maskMesh, target: masks[1] });
			masks.reverse();
			brush.px = brush.x;
			brush.py = brush.y;

			const cell = Math.max(1, Math.round(pixelSize * renderer.dpr));
			if (image)
				vu.uCover.value = fitScale(
					canvas.width,
					canvas.height,
					image.naturalWidth,
					image.naturalHeight,
					fit === 'contain'
				);
			let patternId = ordered[pattern] ?? 0;
			if (kernels[pattern]) {
				patternId = 0; // Bayer until the diffusion is ready, or if the image is tainted
				if (image && !diffusionBlocked)
					try {
						updateDiffusion(cell);
						patternId = DIFFUSED;
					} catch {
						diffusionBlocked = true;
					}
			}
			if (patternId === 1 && noise.width !== 64) {
				noise.image = blueNoiseTile();
				noise.width = noise.height = 64;
				noise.needsUpdate = true;
			}

			const texelsPerPixel = image
				? ((vu.uCover.value as number[])[0] * image.naturalWidth) / canvas.width
				: 1;
			const intro = image ? Math.min(1, (now - introStart) / INTRO_MS) : 0;
			vu.tMask.value = masks[0].texture;
			vu.uCell.value = cell;
			vu.uLod.value = Math.log2(Math.max(cell * texelsPerPixel, 1));
			vu.uPattern.value = patternId;
			vu.uPalette.value = palette === 'rgb' ? 1 : 0;
			vu.uLevels.value = Math.max(2, Math.round(levels));
			vu.uInk.value = rgb(inkColor);
			vu.uPaper.value = rgb(paperColor);
			vu.uRimColor.value = rgb(rimColor);
			vu.uRim.value = Math.min(Math.max(rim, 0), 0.95);
			vu.uContrast.value = contrast;
			vu.uBrightness.value = brightness;
			vu.uReverse.value = reverse ? 1 : 0;
			vu.uIntro.value = 1 - (1 - intro) ** 2;
			renderer.render({ scene: viewMesh });

			const busy =
				pointer.inside ||
				roaming ||
				presence > 0.002 ||
				bursts.length > 0 ||
				now < trailUntil ||
				(image && intro < 1);
			if (busy && visible) frame = requestAnimationFrame(draw);
		};

		wake = () => {
			if (frame || !visible) return;
			last = performance.now();
			frame = requestAnimationFrame(draw);
		};

		const loader = new Image();
		loader.crossOrigin = 'anonymous';
		loader.decoding = 'async';
		loader.onload = () => {
			image = loader;
			picture.image = loader;
			try {
				if (sampler) {
					const edge = edgeTone(sampler, loader);
					vu.uMatte.value = edge.matte;
					vu.uKey.value = edge.plain ? 1 : 0;
				}
			} catch {
				// a tainted image cannot be read back; keep the plain ink surround
			}
			// with reduced motion the picture appears at once
			introStart = still ? -INTRO_MS : performance.now();
			wake();
		};
		loader.src = imageSrc;

		const onMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.placed = true;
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
		const listeners = [
			['pointermove', onMove],
			['pointerenter', onMove],
			['pointerdown', onDown],
			['pointerleave', onLeave],
			['pointercancel', onLeave]
		] as const;
		for (const [type, listener] of listeners)
			container.addEventListener(type, listener, { passive: true });

		const resizer = new ResizeObserver(() => {
			dirty = true;
			wake();
		});
		resizer.observe(container);
		const watcher = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			wake();
		});
		watcher.observe(container);
		wake();

		return () => {
			cancelAnimationFrame(frame);
			wake = () => {};
			resizer.disconnect();
			watcher.disconnect();
			loader.onload = null;
			for (const [type, listener] of listeners) container.removeEventListener(type, listener);
			canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div bind:this={container} class={['dither-veil', className]} {style}></div>

<style>
	.dither-veil {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		touch-action: pan-y;
	}
	.dither-veil > :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
