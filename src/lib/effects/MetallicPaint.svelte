<script module lang="ts">
	type Rgba = [number, number, number, number];

	/** The props after clamping, in the form the painter reads them. */
	type Settings = {
		tint: Rgba;
		back: Rgba;
		density: number;
		softness: number;
		dispersion: number;
		distortion: number;
		edgeBend: number;
		angle: number;
		speed: number;
		scale: number;
		rotation: number;
		mouseTilt: number;
		lightMode: boolean;
		intro: boolean;
		paused: boolean;
		dpr?: number;
	};

	/** What the shader samples: red is depth (0 deep, 1 rim), green is coverage. */
	type Shape = {
		image: ImageData;
		/** Opaque pixels' box as [minX, minY, maxX, maxY]. */
		bounds: [number, number, number, number];
	};

	type Painter = {
		/** Hide the old shape while a new one is prepared. */
		setBusy: () => void;
		/** Show a shape, or nothing for `null`. */
		setShape: (shape: Shape | null) => void;
		/** Apply changed settings. */
		refresh: () => void;
		dispose: () => void;
	};

	// the depth is solved on a grid whose short side is this many cells
	const solveSize = 512;
	const maxSide = 2048;
	const maxPixels = 2560 * 1600 * 2;
	// pixels handled between two yields to the browser, so the page stays responsive
	const stripPixels = 1 << 18;
	const relaxBudget = 1 << 21;

	const vertex = /* glsl */ `#version 300 es
layout(location = 0) in vec2 a_position;
uniform vec2 u_resolution;
uniform float u_imageAspect;
uniform float u_scale;
uniform float u_rotation;
out vec2 v_imageUV;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  vec2 uv = a_position * 0.5;
  float r = u_rotation * 3.14159265358979323846 / 180.0;
  mat2 turn = mat2(cos(r), sin(r), -sin(r), cos(r));
  vec2 imageBox;
  imageBox.x = min(u_resolution.x / u_imageAspect, u_resolution.y) * u_imageAspect;
  imageBox.y = imageBox.x / u_imageAspect;
  v_imageUV = uv * (u_resolution / imageBox) / u_scale;
  v_imageUV.x *= u_imageAspect;
  v_imageUV = turn * v_imageUV;
  v_imageUV.x /= u_imageAspect;
  v_imageUV += 0.5;
  v_imageUV.y = 1.0 - v_imageUV.y;
}`;

	// adapted from Paper's Liquid Metal shader: bands of two greys are bent around the
	// shape's depth, split per channel for the rainbow fringes, and tinted
	const fragment = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D u_image;
uniform vec2 u_resolution;
uniform float u_time;
uniform vec4 u_colorBack;
uniform vec4 u_colorTint;
uniform float u_softness;
uniform float u_repetition;
uniform float u_shiftRed;
uniform float u_shiftBlue;
uniform float u_distortion;
uniform float u_contour;
uniform float u_angle;
uniform vec2 u_tilt;
uniform float u_reveal;
uniform float u_light;

in vec2 v_imageUV;

out vec4 fragColor;

#define PI 3.14159265358979323846

vec2 rotate(vec2 uv, float th) {
  return mat2(cos(th), sin(th), -sin(th), cos(th)) * uv;
}

vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float getColorChanges(float c1, float c2, float stripe, vec3 w, float blur, float bump, float tint) {
  float ch = mix(c2, c1, smoothstep(0.0, 2.0 * blur, stripe));
  float border = w[0];
  ch = mix(ch, c2, smoothstep(border, border + 2.0 * blur, stripe));
  bump = smoothstep(0.2, 0.8, bump);
  border = w[0] + 0.4 * (1.0 - bump) * w[1];
  ch = mix(ch, c1, smoothstep(border, border + 2.0 * blur, stripe));
  border = w[0] + 0.5 * (1.0 - bump) * w[1];
  ch = mix(ch, c2, smoothstep(border, border + 2.0 * blur, stripe));
  border = w[0] + w[1];
  ch = mix(ch, c1, smoothstep(border, border + 2.0 * blur, stripe));
  float gradientT = (stripe - w[0] - w[1]) / w[2];
  float gradient = mix(c1, c2, smoothstep(0.0, 1.0, gradientT));
  ch = mix(ch, gradient, smoothstep(border, border + 0.5 * blur, stripe));
  ch = mix(ch, 1.0 - min(1.0, (1.0 - ch) / max(tint, 0.0001)), u_colorTint.a);
  return ch;
}

float getImgFrame(vec2 uv, float th) {
  float frame = 1.0;
  frame *= smoothstep(0.0, th, uv.y);
  frame *= 1.0 - smoothstep(1.0 - th, 1.0, uv.y);
  frame *= smoothstep(0.0, th, uv.x);
  frame *= 1.0 - smoothstep(1.0 - th, 1.0, uv.x);
  return frame;
}

float blurEdge3x3(sampler2D tex, vec2 uv, vec2 dudx, vec2 dudy, float radius, float centerSample) {
  vec2 texel = 1.0 / vec2(textureSize(tex, 0));
  vec2 r = radius * texel;
  float sum = 4.0 * centerSample;
  sum += 2.0 * textureGrad(tex, uv + vec2(0.0, -r.y), dudx, dudy).r;
  sum += 2.0 * textureGrad(tex, uv + vec2(0.0, r.y), dudx, dudy).r;
  sum += 2.0 * textureGrad(tex, uv + vec2(-r.x, 0.0), dudx, dudy).r;
  sum += 2.0 * textureGrad(tex, uv + vec2(r.x, 0.0), dudx, dudy).r;
  sum += textureGrad(tex, uv + vec2(-r.x, -r.y), dudx, dudy).r;
  sum += textureGrad(tex, uv + vec2(r.x, -r.y), dudx, dudy).r;
  sum += textureGrad(tex, uv + vec2(-r.x, r.y), dudx, dudy).r;
  sum += textureGrad(tex, uv + vec2(r.x, r.y), dudx, dudy).r;
  return sum / 16.0;
}

void main() {
  const float firstFrameOffset = 2.8;
  float t = 0.3 * (u_time + firstFrameOffset);

  vec2 uv = v_imageUV;
  vec2 dudx = dFdx(v_imageUV);
  vec2 dudy = dFdy(v_imageUV);
  vec4 img = textureGrad(u_image, uv, dudx, dudy);

  float cycleWidth = u_repetition;

  vec2 rotatedUV = uv - vec2(0.5);
  float angle = (-u_angle + 70.0) * PI / 180.0;
  float cosA = cos(angle);
  float sinA = sin(angle);
  rotatedUV = vec2(rotatedUV.x * cosA - rotatedUV.y * sinA, rotatedUV.x * sinA + rotatedUV.y * cosA) + vec2(0.5);

  float edge = blurEdge3x3(u_image, uv, dudx, dudy, 6.0, img.r);
  edge = pow(edge, 1.6);
  edge *= smoothstep(0.0, 0.4, u_contour);

  float opacity = img.g * getImgFrame(v_imageUV, 0.0);
  float depth = img.r;

  float diagBLtoTR = rotatedUV.x - rotatedUV.y;
  float diagTLtoBR = rotatedUV.x + rotatedUV.y;

  vec3 color1 = mix(vec3(0.98, 0.98, 1.0), vec3(0.9, 0.9, 0.93), u_light);
  vec3 color2 = vec3(0.1, 0.1, 0.1 + 0.1 * smoothstep(0.7, 1.3, diagTLtoBR));

  vec2 gradUV = uv - 0.5 - u_tilt * vec2(0.18, -0.12);
  float dist = length(gradUV + vec2(0.0, 0.2 * diagBLtoTR));
  gradUV = rotate(gradUV, (0.25 - 0.2 * diagBLtoTR) * PI);
  float direction = gradUV.x;

  float bump = pow(1.8 * dist, 1.2);
  bump = 1.0 - bump;
  bump *= pow(uv.y, 0.3);

  float thinStrip1 = 0.12 / cycleWidth * (1.0 - 0.4 * bump);
  float thinStrip2 = 0.07 / cycleWidth * (1.0 + 0.4 * bump);
  float wideStrip = 1.0 - thinStrip1 - thinStrip2;

  float noise = snoise(uv - t);
  edge += (1.0 - edge) * u_distortion * noise;

  direction += diagBLtoTR;
  direction -= 2.0 * noise * diagBLtoTR * (smoothstep(0.0, 1.0, edge) * (1.0 - smoothstep(0.0, 1.0, edge)));
  direction *= mix(1.0, 1.0 - edge, smoothstep(0.5, 1.0, u_contour));
  direction -= 1.7 * edge * smoothstep(0.5, 1.0, u_contour);
  direction += 0.2 * pow(u_contour, 4.0) * (1.0 - smoothstep(0.0, 1.0, edge));

  bump *= clamp(pow(uv.y, 0.1), 0.3, 1.0);
  direction *= 0.1 + (1.1 - edge) * bump;
  direction *= 0.4 + 0.6 * (1.0 - smoothstep(0.5, 1.0, edge));
  direction += 0.18 * (smoothstep(0.1, 0.2, uv.y) * (1.0 - smoothstep(0.2, 0.4, uv.y)));
  direction += 0.03 * (smoothstep(0.1, 0.2, 1.0 - uv.y) * (1.0 - smoothstep(0.2, 0.4, 1.0 - uv.y)));
  direction *= 0.5 + 0.5 * pow(uv.y, 2.0);
  direction *= cycleWidth;
  direction -= t + dot(u_tilt, vec2(0.35, 0.2));

  float colorDispersion = clamp(1.0 - bump, 0.0, 1.0);
  float dispersionRed = colorDispersion;
  dispersionRed += 0.03 * bump * noise;
  dispersionRed += 5.0 * (smoothstep(-0.1, 0.2, uv.y) * (1.0 - smoothstep(0.1, 0.5, uv.y))) * (smoothstep(0.4, 0.6, bump) * (1.0 - smoothstep(0.4, 1.0, bump)));
  dispersionRed -= diagBLtoTR;

  float dispersionBlue = colorDispersion * 1.3;
  dispersionBlue += (smoothstep(0.0, 0.4, uv.y) * (1.0 - smoothstep(0.1, 0.8, uv.y))) * (smoothstep(0.4, 0.6, bump) * (1.0 - smoothstep(0.4, 0.8, bump)));
  dispersionBlue -= 0.2 * edge;

  dispersionRed *= u_shiftRed / 20.0;
  dispersionBlue *= u_shiftBlue / 20.0;

  float softness = 0.05 * u_softness;
  float blur = softness + 0.5 * smoothstep(1.0, 10.0, u_repetition) * smoothstep(0.0, 1.0, edge);
  float smallCanvas = 1.0 - smoothstep(100.0, 500.0, min(u_resolution.x, u_resolution.y));
  blur += smallCanvas * smoothstep(0.0, 1.0, edge);
  float rExtraBlur = softness * (0.05 + 0.1 * (u_shiftRed / 20.0) * bump);
  float gExtraBlur = softness * 0.05 / max(0.001, abs(1.0 - diagBLtoTR));

  vec3 w = vec3(thinStrip1 * cycleWidth, thinStrip2 * cycleWidth, wideStrip);
  w[1] -= 0.02 * smoothstep(0.0, 1.0, edge + bump);
  float stripeR = fract(direction + dispersionRed);
  float r = getColorChanges(color1.r, color2.r, stripeR, w, blur + fwidth(stripeR) + rExtraBlur, bump, u_colorTint.r);
  float stripeG = fract(direction);
  float g = getColorChanges(color1.g, color2.g, stripeG, w, blur + fwidth(stripeG) + gExtraBlur, bump, u_colorTint.g);
  float stripeB = fract(direction - dispersionBlue);
  float b = getColorChanges(color1.b, color2.b, stripeB, w, blur + fwidth(stripeB), bump, u_colorTint.b);

  vec3 sheen = mix(vec3(1.0), u_colorTint.rgb, 0.45 * u_colorTint.a);
  r *= sheen.r;
  g *= sheen.g;
  b *= sheen.b;

  float rim = smoothstep(0.78, 1.0, depth) * u_light;
  r *= 1.0 - rim * 0.62;
  g *= 1.0 - rim * 0.62;
  b *= 1.0 - rim * 0.58;

  float pour = u_reveal * 1.25 - 0.1;
  opacity *= smoothstep(1.0 - pour, 1.15 - pour, depth) * smoothstep(0.0, 0.25, u_reveal);

  vec3 color = vec3(r, g, b) * opacity;
  vec3 back = u_colorBack.rgb * u_colorBack.a;
  color += back * (1.0 - opacity);
  opacity += u_colorBack.a * (1.0 - opacity);
  color += 1.0 / 256.0 * (fract(sin(dot(0.014 * gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453123) - 0.5);
  fragColor = vec4(color, opacity);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	let colorContext: CanvasRenderingContext2D | null | undefined;

	/** Any CSS colour, resolved by a 1px canvas; `fallback` when it cannot be read. */
	function parseColor(value: string, fallback: Rgba): Rgba {
		if (typeof document === 'undefined') return fallback;
		colorContext ??= document
			.createElement('canvas')
			.getContext('2d', { willReadFrequently: true });
		if (!colorContext) return fallback;
		colorContext.clearRect(0, 0, 1, 1);
		colorContext.fillStyle = 'rgba(0, 0, 0, 0)';
		colorContext.fillStyle = String(value);
		colorContext.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = colorContext.getImageData(0, 0, 1, 1).data;
		return [r / 255, g / 255, b / 255, a / 255];
	}

	/** Resolves in a later task, so long loops can hand the thread back to the browser. */
	const nextTask = () =>
		new Promise<void>((resolve) => {
			const channel = new MessageChannel();
			channel.port1.onmessage = () => {
				channel.port1.close();
				resolve();
			};
			channel.port2.postMessage(0);
		});

	const loadImage = (src: string) =>
		new Promise<HTMLImageElement>((resolve, reject) => {
			const image = new Image();
			image.crossOrigin = 'anonymous';
			image.onload = () => resolve(image);
			image.onerror = () => reject(new Error('MetallicPaint: failed to load the image'));
			image.src = src;
		});

	async function isVector(src: string) {
		if (/\.svg($|[?#])/i.test(src) || src.startsWith('data:image/svg+xml')) return true;
		if (!src.startsWith('blob:')) return false;
		try {
			return (await (await fetch(src)).blob()).type === 'image/svg+xml';
		} catch {
			return false;
		}
	}

	/** An image drawn onto a canvas; a picture with no transparency has its light pixels dropped. */
	async function rasterizeImage(src: string) {
		const [image, vector] = await Promise.all([loadImage(src), isVector(src)]);
		const naturalWidth = image.naturalWidth || image.width || maxSide;
		const naturalHeight = image.naturalHeight || image.height || maxSide;
		const longest = Math.max(naturalWidth, naturalHeight);
		const fit = vector ? maxSide / longest : clamp(1024 / longest, 1, maxSide / longest);
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(naturalWidth * fit));
		canvas.height = Math.max(1, Math.round(naturalHeight * fit));
		const context = canvas.getContext('2d', {
			willReadFrequently: true
		}) as CanvasRenderingContext2D;
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
		const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
		const data = pixels.data;
		let opaque = true;
		for (let i = 3; i < data.length && opaque; i += 4) opaque = data[i] >= 250;
		if (opaque) {
			for (let i = 0; i < data.length; i += 4) {
				const lightness = Math.min(data[i], data[i + 1], data[i + 2]);
				data[i + 3] = Math.round(clamp((250 - lightness) / 30, 0, 1) * 255);
			}
			context.putImageData(pixels, 0, 0);
		}
		return canvas;
	}

	/** Text drawn big and black onto a tight canvas, or nothing when the font cannot load. */
	async function rasterizeText(text: string, fontFamily: string, fontWeight: number | string) {
		const size = 320;
		const font = `${fontWeight} ${size}px ${fontFamily}`;
		try {
			await document.fonts?.load(font, text);
		} catch {
			return;
		}
		const probe = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
		probe.font = font;
		const metrics = probe.measureText(text);
		const ascent = metrics.actualBoundingBoxAscent || size * 0.8;
		const descent = metrics.actualBoundingBoxDescent || size * 0.2;
		const left = metrics.actualBoundingBoxLeft || 0;
		const right = metrics.actualBoundingBoxRight || metrics.width;
		const pad = size * 0.12;
		const canvas = document.createElement('canvas');
		canvas.width = Math.ceil(left + right + pad * 2);
		canvas.height = Math.ceil(ascent + descent + pad * 2);
		const context = canvas.getContext('2d') as CanvasRenderingContext2D;
		context.font = font;
		context.fillStyle = '#000';
		context.textBaseline = 'alphabetic';
		context.fillText(text, pad + left, pad + ascent);
		return canvas;
	}

	/**
	 * Depth inside a shape: relax a Poisson equation (red-black over-relaxation) with a
	 * constant source, so the value grows with the distance from the outline.
	 */
	async function solveDepth(
		mask: Uint8Array,
		width: number,
		height: number,
		pause: () => Promise<boolean>
	) {
		const interior: number[] = [];
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const i = y * width + x;
				const edge =
					!mask[i] ||
					x === 0 ||
					y === 0 ||
					x === width - 1 ||
					y === height - 1 ||
					!mask[i - 1] ||
					!mask[i + 1] ||
					!mask[i - width] ||
					!mask[i + width] ||
					!mask[i - width - 1] ||
					!mask[i - width + 1] ||
					!mask[i + width - 1] ||
					!mask[i + width + 1];
				if (!edge) interior.push(i);
			}
		}
		const field = new Float32Array(width * height);
		const halves: number[][] = [[], []];
		for (const i of interior) halves[((i % width) + Math.floor(i / width)) % 2].push(i);
		const relax = (cells: number[]) => {
			for (const i of cells) {
				const sum = field[i + 1] + field[i - 1] + field[i - width] + field[i + width];
				field[i] = 1.9 * ((0.01 + sum) / 4) - 0.9 * field[i];
			}
		};

		if (!(await pause())) return;
		const sweeps = 40;
		const batch = clamp(Math.floor(relaxBudget / Math.max(1, interior.length)), 1, 8);
		for (let sweep = 0; sweep < sweeps; sweep++) {
			halves.forEach(relax);
			if (sweep % batch === batch - 1 && sweep < sweeps - 1 && !(await pause())) return;
		}
		let peak = 0;
		for (const i of interior) peak = Math.max(peak, field[i]);
		return { field, peak: peak || 1 };
	}

	/** Turns a drawn canvas into the depth and coverage image the shader samples. */
	async function buildShape(source: HTMLCanvasElement, live: () => boolean) {
		const pause = async () => {
			await nextTask();
			return live();
		};
		const { width, height } = source;
		const fit = solveSize / Math.min(width, height);
		const workWidth = Math.max(2, Math.round(width * fit));
		const workHeight = Math.max(2, Math.round(height * fit));

		if (!(await pause())) return;
		const small = document.createElement('canvas');
		small.width = workWidth;
		small.height = workHeight;
		const smallContext = small.getContext('2d', {
			willReadFrequently: true
		}) as CanvasRenderingContext2D;
		smallContext.drawImage(source, 0, 0, workWidth, workHeight);
		const smallPixels = smallContext.getImageData(0, 0, workWidth, workHeight).data;
		const mask = new Uint8Array(workWidth * workHeight);
		for (let i = 0; i < mask.length; i++) mask[i] = smallPixels[i * 4 + 3] > 0 ? 1 : 0;

		const depth = await solveDepth(mask, workWidth, workHeight, pause);
		if (!depth || !(await pause())) return;

		// the depth as a grey ramp, white outside, then stretched to the source size
		const ramp = smallContext.createImageData(workWidth, workHeight);
		for (let i = 0; i < mask.length; i++) {
			const grey = mask[i] ? 255 * (1 - depth.field[i] / depth.peak) : 255;
			const p = i * 4;
			ramp.data[p] = ramp.data[p + 1] = ramp.data[p + 2] = grey;
			ramp.data[p + 3] = mask[i] ? 255 : 0;
		}
		smallContext.putImageData(ramp, 0, 0);
		const stretched = document.createElement('canvas');
		stretched.width = width;
		stretched.height = height;
		const stretchedContext = stretched.getContext('2d', {
			willReadFrequently: true
		}) as CanvasRenderingContext2D;
		stretchedContext.imageSmoothingEnabled = true;
		stretchedContext.imageSmoothingQuality = 'high';
		stretchedContext.drawImage(small, 0, 0, workWidth, workHeight, 0, 0, width, height);

		// pack depth (red) and coverage (green) in strips, yielding between them
		const coverage = (source.getContext('2d') as CanvasRenderingContext2D).getImageData(
			0,
			0,
			width,
			height
		).data;
		const image = new ImageData(width, height);
		const bounds: Shape['bounds'] = [width, height, -1, -1];
		const rows = Math.max(1, Math.floor(stripPixels / width));
		for (let top = 0; top < height; top += rows) {
			const count = Math.min(rows, height - top);
			const strip = stretchedContext.getImageData(0, top, width, count).data;
			for (let row = 0; row < count; row++) {
				for (let x = 0; x < width; x++) {
					const from = (row * width + x) * 4;
					const to = ((top + row) * width + x) * 4;
					const alpha = coverage[to + 3];
					if (alpha > 0) {
						bounds[0] = Math.min(bounds[0], x);
						bounds[1] = Math.min(bounds[1], top + row);
						bounds[2] = Math.max(bounds[2], x);
						bounds[3] = top + row;
					}
					// outside the shape the depth reads as the rim (1); inside it is the stretched ramp
					image.data[to] = alpha === 0 ? 255 : strip[from + 3] === 0 ? 0 : strip[from];
					image.data[to + 1] = alpha;
					image.data[to + 2] = image.data[to + 3] = 255;
				}
			}
			if (top + count < height && !(await pause())) return;
		}
		return { image, bounds } satisfies Shape;
	}

	/**
	 * Draws into the canvas until disposed. Gives up quietly (returns nothing) when
	 * WebGL 2 is missing or the shader does not link.
	 */
	function createPainter(
		canvas: HTMLCanvasElement,
		container: HTMLElement,
		read: () => Settings,
		onRestore: () => void
	): Painter | undefined {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false
		});
		if (!gl) return;
		const parallel = gl.getExtension('KHR_parallel_shader_compile');

		const program = gl.createProgram();
		const shaders = (
			[
				[gl.VERTEX_SHADER, vertex],
				[gl.FRAGMENT_SHADER, fragment]
			] as const
		).map(([type, source]) => {
			const shader = gl.createShader(type) as WebGLShader;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			return shader;
		});
		gl.linkProgram(program);

		const locations: Record<string, WebGLUniformLocation | null> = {};
		const at = (name: string) => (locations[name] ??= gl.getUniformLocation(program, name));

		// one full-screen quad
		const vao = gl.createVertexArray();
		const buffer = gl.createBuffer();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		let alive = true;
		let linked = false;
		let visible = true;
		// true while a new shape is being prepared; nothing is drawn meanwhile
		let busy = false;
		// a shape that arrived before the program finished linking; null means "clear"
		let queued: Shape | null | undefined;
		let shape: Shape | undefined;
		let aspect = 1;
		let frame = 0;
		let lastTime = 0;
		let time = 0;
		let revealStart = -1;
		let reveal = read().intro && !still ? 0 : 1;
		let width = 0;
		let height = 0;
		// the pointer tilts the metal through a spring
		const tilt = { x: 0, y: 0, vx: 0, vy: 0, targetX: 0, targetY: 0 };

		const resize = () => {
			const s = read();
			const rect = container.getBoundingClientRect();
			// always at least 2x, so the outline stays crisp; the cap keeps huge boxes affordable
			let ratio = Math.max(s.dpr ?? Math.min(window.devicePixelRatio || 1, 2), 2);
			const pixels = rect.width * rect.height * ratio * ratio;
			if (pixels > maxPixels) ratio *= Math.sqrt(maxPixels / pixels);
			const nextWidth = Math.max(1, Math.round(rect.width * ratio));
			const nextHeight = Math.max(1, Math.round(rect.height * ratio));
			if (nextWidth === width && nextHeight === height) return;
			width = canvas.width = nextWidth;
			height = canvas.height = nextHeight;
			gl.viewport(0, 0, width, height);
		};

		// the shape's box on screen in pixels, so only that part is shaded
		const shapeBox = (s: Settings) => {
			if (!shape || shape.bounds[2] < shape.bounds[0]) return;
			const [minX, minY, maxX, maxY] = shape.bounds;
			const boxHeight = Math.min(width / aspect, height) * s.scale;
			const turn = (s.rotation * Math.PI) / 180;
			const cos = Math.cos(turn);
			const sin = Math.sin(turn);
			let left = Infinity;
			let right = -Infinity;
			let bottom = Infinity;
			let top = -Infinity;
			for (let corner = 0; corner < 4; corner++) {
				const x = ((corner & 1 ? maxX + 1 : minX) / shape.image.width - 0.5) * aspect;
				const y = 0.5 - (corner & 2 ? maxY + 1 : minY) / shape.image.height;
				const px = (cos * x + sin * y) * boxHeight + width / 2;
				const py = (cos * y - sin * x) * boxHeight + height / 2;
				left = Math.min(left, px);
				right = Math.max(right, px);
				bottom = Math.min(bottom, py);
				top = Math.max(top, py);
			}
			const margin = 8 + (2 * boxHeight) / shape.image.height;
			const x0 = Math.max(0, Math.floor((left - margin) / 2) * 2);
			const y0 = Math.max(0, Math.floor((bottom - margin) / 2) * 2);
			const x1 = Math.min(width, Math.ceil((right + margin) / 2) * 2);
			const y1 = Math.min(height, Math.ceil((top + margin) / 2) * 2);
			return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
		};

		const draw = () => {
			if (!linked || busy || !shape) {
				gl.clearColor(0, 0, 0, 0);
				gl.clear(gl.COLOR_BUFFER_BIT);
				return;
			}
			const s = read();
			gl.useProgram(program);
			gl.uniform1i(at('u_image'), 0);
			gl.uniform2f(at('u_resolution'), width, height);
			gl.uniform4f(at('u_colorBack'), ...s.back);
			gl.uniform4f(at('u_colorTint'), ...s.tint);
			gl.uniform2f(at('u_tilt'), tilt.x, tilt.y);
			const floats: Record<string, number> = {
				u_time: time,
				u_imageAspect: aspect,
				u_scale: s.scale,
				u_rotation: s.rotation,
				u_softness: s.softness,
				u_repetition: s.density,
				u_shiftRed: s.dispersion,
				u_shiftBlue: s.dispersion,
				u_distortion: s.distortion,
				u_contour: s.edgeBend,
				u_angle: s.angle,
				u_reveal: reveal,
				u_light: s.lightMode ? 1 : 0
			};
			for (const [name, value] of Object.entries(floats)) gl.uniform1f(at(name), value);

			// a flat background lets the scissor skip everything but the shape's box
			const solid = s.back[3] === 1;
			const box = solid || s.back[3] === 0 ? shapeBox(s) : undefined;
			if (box && solid) gl.clearColor(s.back[0], s.back[1], s.back[2], 1);
			else gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			if (box && (box[2] === 0 || box[3] === 0)) return;
			if (box) {
				gl.enable(gl.SCISSOR_TEST);
				gl.scissor(box[0], box[1], box[2], box[3]);
			}
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			gl.disable(gl.SCISSOR_TEST);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!alive) return;
			const s = read();
			const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 1 / 60;
			lastTime = now;
			const flowing = !s.paused && !still && s.speed !== 0;
			if (flowing) time += dt * s.speed;

			let animating = flowing;
			if (reveal < 1 && !busy) {
				if (revealStart < 0) revealStart = now;
				const progress = clamp((now - revealStart) / 1600, 0, 1);
				reveal = 1 - (1 - progress) ** 3;
				// the flow runs fast at first and settles as the metal is poured in
				if (flowing) time += dt * 2.4 * (1 - progress) ** 2;
				animating = true;
			}

			const goalX = tilt.targetX * s.mouseTilt;
			const goalY = tilt.targetY * s.mouseTilt;
			const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
			const h = dt / steps;
			for (let i = 0; i < steps; i++) {
				tilt.vx += (60 * (goalX - tilt.x) - 14 * tilt.vx) * h;
				tilt.vy += (60 * (goalY - tilt.y) - 14 * tilt.vy) * h;
				tilt.x += tilt.vx * h;
				tilt.y += tilt.vy * h;
			}
			if (
				Math.abs(goalX - tilt.x) > 0.0005 ||
				Math.abs(goalY - tilt.y) > 0.0005 ||
				Math.abs(tilt.vx) + Math.abs(tilt.vy) > 0.0005
			) {
				animating = true;
			}

			draw();
			if (animating && visible) frame = requestAnimationFrame(tick);
			else lastTime = 0;
		};

		const wake = () => {
			if (!frame && alive && visible) frame = requestAnimationFrame(tick);
		};

		const upload = (next: Shape | null) => {
			busy = false;
			shape = next ?? undefined;
			if (!next) return;
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, next.image);
			gl.generateMipmap(gl.TEXTURE_2D);
			aspect = next.image.width / next.image.height;
		};

		const onMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			tilt.targetX = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1.2, 1.2);
			tilt.targetY = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1.2, 1.2);
			wake();
		};
		const onLeave = () => {
			tilt.targetX = tilt.targetY = 0;
			wake();
		};
		const onLost = (event: Event) => {
			event.preventDefault();
			alive = false;
			cancelAnimationFrame(frame);
		};
		const resizeObserver = new ResizeObserver(() => {
			resize();
			draw();
		});
		const visibility = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) wake();
		});
		resizeObserver.observe(container);
		visibility.observe(container);
		container.addEventListener('pointermove', onMove);
		container.addEventListener('pointerleave', onLeave);
		canvas.addEventListener('webglcontextlost', onLost);
		canvas.addEventListener('webglcontextrestored', onRestore);

		const dispose = () => {
			alive = false;
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			visibility.disconnect();
			container.removeEventListener('pointermove', onMove);
			container.removeEventListener('pointerleave', onLeave);
			canvas.removeEventListener('webglcontextlost', onLost);
			canvas.removeEventListener('webglcontextrestored', onRestore);
			shaders.forEach((shader) => gl.deleteShader(shader));
			gl.deleteTexture(texture);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			// free the GPU context once the canvas has left the page (not when only restarting)
			setTimeout(() => {
				if (!canvas.isConnected && !gl.isContextLost()) {
					gl.getExtension('WEBGL_lose_context')?.loseContext();
				}
			}, 0);
		};

		// wait for the driver to finish linking, so the first frame does not stall the page
		const boot = () => {
			frame = 0;
			if (!alive) return;
			if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
				frame = requestAnimationFrame(boot);
				return;
			}
			if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
				dispose();
				return;
			}
			linked = true;
			if (queued !== undefined) upload(queued);
			queued = undefined;
			draw();
			wake();
		};

		resize();
		boot();

		return {
			setBusy: () => {
				busy = true;
				queued = undefined;
				draw();
			},
			setShape: (next) => {
				if (!linked) {
					queued = next;
					return;
				}
				upload(next);
				draw();
				wake();
			},
			refresh: () => {
				resize();
				draw();
				wake();
			},
			dispose
		};
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Image to paint; an SVG or PNG with a transparent background works best. */
		imageSrc?: string;
		/** Text to paint instead of an image. */
		text?: string;
		fontFamily?: string;
		fontWeight?: number | string;
		/** Tint of the metal; white stays chrome, warm tones turn it gold. */
		color?: string;
		/** Behind the shape; transparent leaves the canvas clear. */
		backgroundColor?: string;
		/** How many reflection bands run across the shape. */
		density?: number;
		/** Edge softness of the reflections: 0 is crisp chrome, 1 brushed metal. */
		softness?: number;
		/** Rainbow fringes where the reflections bend, 0 to 1. */
		dispersion?: number;
		/** How much the reflections ripple as they flow, 0 to 1. */
		distortion?: number;
		/** How strongly the reflections bend around the edges, 0 to 1. */
		edgeBend?: number;
		/** Direction the reflections flow in, in degrees. */
		angle?: number;
		/** Speed of the flow; 0 freezes it. */
		speed?: number;
		/** Size of the shape inside the box. */
		scale?: number;
		/** In degrees. */
		rotation?: number;
		/** How far the reflections shift with the pointer, as if tilting the metal. */
		mouseTilt?: number;
		/** A soft dark rim and dimmer highlights, so the shape reads on a light page. */
		lightMode?: boolean;
		/** Pour the metal in from the outline on mount. */
		intro?: boolean;
		paused?: boolean;
		/** Cap on the device pixel ratio; the canvas always renders at 2x or more. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		imageSrc,
		text,
		fontFamily = 'system-ui, sans-serif',
		fontWeight = 800,
		color = '#ffffff',
		backgroundColor = 'transparent',
		density = 2,
		softness = 0.1,
		dispersion = 0.3,
		distortion = 0.07,
		edgeBend = 0.6,
		angle = 70,
		speed = 1,
		scale = 0.6,
		rotation = 0,
		mouseTilt = 0.5,
		lightMode = false,
		intro = true,
		paused = false,
		dpr,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let painter = $state.raw<Painter>();
	// bumped when the browser hands the GPU context back after losing it
	let restored = $state(0);

	const settings = $derived<Settings>({
		tint: parseColor(color, [1, 1, 1, 1]),
		back: parseColor(backgroundColor, [0, 0, 0, 0]),
		density: clamp(density, 0.5, 12),
		softness: clamp(softness, 0, 1),
		dispersion: clamp(dispersion, -1, 1),
		distortion: clamp(distortion, 0, 1),
		edgeBend: clamp(edgeBend, 0, 1),
		angle,
		speed,
		scale: Math.max(0.05, scale),
		rotation,
		mouseTilt: clamp(mouseTilt, 0, 1.5),
		lightMode,
		intro,
		paused,
		dpr
	});

	// props are read lazily by the painter, so changing them never restarts it
	$effect(() => {
		void restored;
		const created = untrack(() =>
			createPainter(
				canvas,
				container,
				() => settings,
				() => restored++
			)
		);
		painter = created;
		return () => {
			created?.dispose();
			painter = undefined;
		};
	});

	// the shape is rebuilt when the content changes, in small steps so the page stays responsive
	$effect(() => {
		const target = painter;
		if (!target) return;
		const source = text
			? rasterizeText(text, fontFamily, fontWeight)
			: imageSrc
				? rasterizeImage(imageSrc)
				: undefined;
		if (!source) {
			target.setShape(null);
			return;
		}
		let live = true;
		target.setBusy();
		source
			.then((drawn) => (live && drawn ? buildShape(drawn, () => live) : undefined))
			.then((shape) => live && target.setShape(shape ?? null))
			.catch(() => live && target.setShape(null));
		return () => {
			live = false;
		};
	});

	$effect(() => {
		void settings;
		painter?.refresh();
	});
</script>

<div bind:this={container} class={['metallic-paint', className]} {style}>
	<canvas
		bind:this={canvas}
		role={text ? 'img' : undefined}
		aria-label={text || undefined}
		aria-hidden={text ? undefined : 'true'}
	></canvas>
</div>

<style>
	.metallic-paint {
		position: relative;
		width: 100%;
		height: 100%;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
