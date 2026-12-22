<script module lang="ts">
	export type ShapeBlurShape = 'rect' | 'circle' | 'polygon' | 'star';

	type Uniforms = Record<string, WebGLUniformLocation | null>;

	const shapes: ShapeBlurShape[] = ['rect', 'circle', 'polygon', 'star'];
	/** Side of the distance field traced from an image, in texels. */
	const FIELD = 512;
	/** Margin around a traced image, as a share of its size. */
	const PAD = 0.35;
	const FAR = 1e20;

	const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }`;

	// draws the sharp shape (or its outline and echoes) as coverage in the red channel
	const shapePass = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uDpr;
uniform int uShape;
uniform float uSides;
uniform vec2 uHalf;
uniform float uRadius;
uniform float uRound;
uniform sampler2D uFieldTexture;
uniform vec2 uField;
uniform float uThickness;
uniform float uFill;
uniform float uEchoes;
uniform float uSpacing;
uniform float uAngle;
out vec4 outColor;

const float PI = 3.14159265;

float roundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float polygon(vec2 p, float r, float n) {
  float an = PI / n;
  vec2 acs = vec2(cos(an), sin(an));
  float bn = mod(atan(p.x, p.y), 2.0 * an) - an;
  p = length(p) * vec2(cos(bn), abs(sin(bn)));
  p -= r * acs;
  p.y += clamp(-p.y, 0.0, r * acs.y);
  return length(p) * sign(p.x);
}

float star(vec2 p, float r, float n, float m) {
  float an = PI / n;
  float en = PI / m;
  vec2 acs = vec2(cos(an), sin(an));
  vec2 ecs = vec2(cos(en), sin(en));
  float bn = mod(atan(p.x, p.y), 2.0 * an) - an;
  p = length(p) * vec2(cos(bn), abs(sin(bn)));
  p -= r * acs;
  p += ecs * clamp(-dot(p, ecs), 0.0, r * acs.y / ecs.y);
  return length(p) * sign(p.x);
}

float distanceTo(vec2 p) {
  if (uShape < 0) return 1e5;
  float c = cos(uAngle);
  float s = sin(uAngle);
  p = mat2(c, -s, s, c) * p;
  if (uShape == 0) return roundBox(p, uHalf, uRound);
  if (uShape == 1) return length(p) - uRadius;
  if (uShape == 2) return polygon(p, uRadius - uRound, uSides) - uRound;
  if (uShape == 3) return star(p, uRadius - uRound, uSides, mix(2.0, uSides, 0.42)) - uRound;
  vec2 uv = p / (2.0 * uField.x) + 0.5;
  vec2 inside = clamp(uv, 0.0, 1.0);
  float d = texture(uFieldTexture, vec2(inside.x, 1.0 - inside.y)).r * uField.y;
  return d + length((uv - inside) * 2.0 * uField.x);
}

void main() {
  vec2 p = gl_FragCoord.xy / uDpr - 0.5 * uResolution;
  float d = distanceTo(p);
  float aa = 1.0 / uDpr;
  float hw = 0.5 * uThickness;
  float cover = uFill > 0.5 ? clamp(0.5 - d / aa, 0.0, 1.0) : 0.0;
  for (int i = 0; i < 24; i++) {
    if (float(i) >= uEchoes) break;
    if (uFill > 0.5 && i == 0) continue;
    float x = uFill > 0.5 ? d - float(i) * uSpacing : d + float(i) * uSpacing;
    cover = max(cover, clamp((hw - abs(x)) / aa + 0.5, 0.0, 1.0));
  }
  outColor = vec4(cover, 0.0, 0.0, 1.0);
}`;

	// one separable half of a 5-tap blur that also halves the size, to build the mip pyramid
	const blurPass = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform float uLod;
uniform vec2 uStep;
uniform vec2 uScale;
out vec4 outColor;

void main() {
  vec2 size = vec2(textureSize(uSource, int(uLod)));
  vec2 center = gl_FragCoord.xy * uScale;
  float sum = textureLod(uSource, center / size, uLod).r * 6.0;
  sum += textureLod(uSource, (center - uStep) / size, uLod).r * 4.0;
  sum += textureLod(uSource, (center + uStep) / size, uLod).r * 4.0;
  sum += textureLod(uSource, (center - 2.0 * uStep) / size, uLod).r;
  sum += textureLod(uSource, (center + 2.0 * uStep) / size, uLod).r;
  outColor = vec4(sum / 16.0, 0.0, 0.0, 1.0);
}`;

	// reads the pyramid at a blur set per pixel by the lens, with a little colour split
	const compositePass = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uPyramid;
uniform float uMaxLod;
uniform vec2 uResolution;
uniform float uDpr;
uniform float uThickness;
uniform float uFill;
uniform float uEchoes;
uniform float uSpacing;
uniform vec3 uColor;
uniform float uBackdrop;
uniform float uBlur;
uniform vec3 uLens;
uniform vec2 uLensShape;
uniform float uFocus;
uniform float uChroma;
out vec4 outColor;

float bspline(vec2 uv, float lod) {
  vec2 size = vec2(textureSize(uPyramid, int(lod)));
  vec2 st = uv * size - 0.5;
  vec2 i = floor(st);
  vec2 f = st - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 p0 = (i - 0.5 + w1 / g0) / size;
  vec2 p1 = (i + 1.5 + w3 / g1) / size;
  float a = textureLod(uPyramid, p0, lod).r;
  float b = textureLod(uPyramid, vec2(p1.x, p0.y), lod).r;
  float c = textureLod(uPyramid, vec2(p0.x, p1.y), lod).r;
  float d = textureLod(uPyramid, p1, lod).r;
  return g0.y * (g0.x * a + g1.x * b) + g1.y * (g0.x * c + g1.x * d);
}

float blurred(vec2 uv, float sigma) {
  if (sigma <= 0.6) return textureLod(uPyramid, uv, 0.0).r;
  float lod = clamp(sigma < 1.7 ? (sigma - 0.6) / 1.1 : log2(sigma / 0.866), 0.0, uMaxLod);
  float base = floor(lod);
  float t = lod - base;
  float a = base < 0.5 ? textureLod(uPyramid, uv, 0.0).r : bspline(uv, base);
  if (t < 0.001) return a;
  return mix(a, bspline(uv, min(base + 1.0, uMaxLod)), t);
}

void main() {
  vec2 texel = 1.0 / vec2(textureSize(uPyramid, 0));
  vec2 uv = gl_FragCoord.xy * texel;
  vec2 p = gl_FragCoord.xy / uDpr - 0.5 * uResolution;
  vec2 toLens = p - uLens.xy;
  float lensDistance = length(toLens);
  float lens = uLens.z * (1.0 - smoothstep(uLensShape.x * (1.0 - uLensShape.y), uLensShape.x, lensDistance));
  float sigma = uBlur * mix(lens, 1.0 - lens, uFocus) * uDpr;
  vec2 dir = lensDistance > 0.001 ? toLens / lensDistance : vec2(0.0);
  vec2 split = dir * uChroma * 0.3 * sigma * texel;
  vec3 cover = vec3(
    blurred(uv - split, sigma * (1.0 + uChroma * 0.25)),
    blurred(uv, sigma),
    blurred(uv + split, sigma * (1.0 - uChroma * 0.2))
  );
  // a blurred thin line loses strength; lift it back so the outline stays readable
  if (uFill < 0.5) {
    float spread = sigma / uDpr;
    float reach = uEchoes > 1.5 ? min(spread, uSpacing) : spread;
    cover *= 1.0 + 0.6 * max(reach - 0.5, 0.0) / max(uThickness, 0.5);
  }
  cover = mix(cover, 0.85 + 0.15 * (1.0 - exp((0.85 - cover) / 0.15)), step(0.85, cover));
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  cover = clamp(cover + grain / 255.0, 0.0, 1.0);
  float alpha = max(max(cover.r, cover.g), cover.b);
  outColor = vec4(uColor * cover + (alpha - cover) * uBackdrop, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function link(gl: WebGL2RenderingContext, shader: WebGLShader, source: string) {
		const fragment = gl.createShader(gl.FRAGMENT_SHADER)!;
		gl.shaderSource(fragment, source);
		gl.compileShader(fragment);
		const program = gl.createProgram();
		gl.attachShader(program, shader);
		gl.attachShader(program, fragment);
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		gl.deleteShader(fragment);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Uniforms = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)?.name;
			if (name) uniforms[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}

	/** One pass of the Felzenszwalb squared distance transform along a row or column. */
	function sweep(grid: Float64Array, offset: number, stride: number, length: number, scratch: { f: Float64Array; v: Int32Array; z: Float64Array }) {
		const { f, v, z } = scratch;
		for (let q = 0; q < length; q++) f[q] = grid[offset + q * stride];
		const cut = (q: number, k: number) => (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * (q - v[k]));
		let k = 0;
		v[0] = 0;
		z[0] = -FAR;
		z[1] = FAR;
		for (let q = 1; q < length; q++) {
			let s = cut(q, k);
			while (s <= z[k]) s = cut(q, --k);
			v[++k] = q;
			z[k] = s;
			z[k + 1] = FAR;
		}
		k = 0;
		for (let q = 0; q < length; q++) {
			while (z[k + 1] < q) k++;
			grid[offset + q * stride] = (q - v[k]) ** 2 + f[v[k]];
		}
	}

	function transform(grid: Float64Array) {
		const scratch = { f: new Float64Array(FIELD), v: new Int32Array(FIELD), z: new Float64Array(FIELD + 1) };
		for (let x = 0; x < FIELD; x++) sweep(grid, x, FIELD, FIELD, scratch);
		for (let y = 0; y < FIELD; y++) sweep(grid, y * FIELD, 1, FIELD, scratch);
	}

	/** Signed distance from the edge of the image's silhouette, in texels, negative inside. */
	function trace(image: HTMLImageElement) {
		const raster = document.createElement('canvas');
		raster.width = raster.height = FIELD;
		const context = raster.getContext('2d', { willReadFrequently: true });
		if (!context) return null;
		const width = image.naturalWidth || FIELD;
		const height = image.naturalHeight || FIELD;
		const scale = FIELD / (1 + PAD) / Math.max(width, height);
		context.drawImage(image, (FIELD - width * scale) / 2, (FIELD - height * scale) / 2, width * scale, height * scale);
		const pixels = context.getImageData(0, 0, FIELD, FIELD).data;
		const outside = new Float64Array(FIELD * FIELD);
		const inside = new Float64Array(FIELD * FIELD);
		for (let i = 0; i < FIELD * FIELD; i++) {
			// partly covered pixels start part way to the edge, for sub-pixel accuracy
			const alpha = pixels[i * 4 + 3] / 255;
			const edge = 0.5 - alpha;
			outside[i] = alpha >= 0.999 ? 0 : alpha <= 0.001 ? FAR : edge > 0 ? edge * edge : 0;
			inside[i] = alpha >= 0.999 ? FAR : alpha <= 0.001 ? 0 : edge < 0 ? edge * edge : 0;
		}
		transform(outside);
		transform(inside);
		return Float32Array.from(outside, (value, i) => Math.sqrt(value) - Math.sqrt(inside[i]));
	}
</script>

<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
		/** A rectangle follows the box, so it works as a frame. */
		shape?: ShapeBlurShape;
		/** An SVG or transparent PNG whose silhouette is used instead of the shape. */
		src?: string;
		/** Sides of the polygon or points of the star, 3 to 12. */
		sides?: number;
		/** Share of the box the shape fills, 0 to 1. */
		size?: number;
		/** Corner rounding, 0 to 1. */
		roundness?: number;
		/** Line width, in px. */
		thickness?: number;
		/** Fill the shape instead of drawing its outline. */
		fill?: boolean;
		/** Copies of the outline, 1 to 24. */
		echoes?: number;
		/** Gap between echoes, in px. */
		spacing?: number;
		/** Any CSS colour. */
		color?: string;
		/** Strongest blur, in px. */
		blur?: number;
		/** Lens radius, as a share of the shorter side. */
		lensSize?: number;
		/** Share of the lens radius that fades out, 0 to 1. */
		lensSoftness?: number;
		/** Blur everything except the lens instead. */
		focus?: boolean;
		/** Colour split at the blurred edges, 0 to 1. */
		chroma?: number;
		/** In degrees. */
		rotation?: number;
		/** In degrees per second. */
		spin?: number;
		/** Let the lens wander while the pointer is away. */
		idle?: boolean;
		/** Content laid out in the centre, above the shape. */
		children?: Snippet;
		/** Kept for compatibility; same as class. */
		className?: string;
	}

	let {
		shape = 'rect',
		src,
		sides = 6,
		size = 0.8,
		roundness = 0.2,
		thickness = 2,
		fill = false,
		echoes = 1,
		spacing = 12,
		color = 'var(--nu-brand-500, #19b378)',
		blur = 16,
		lensSize = 0.3,
		lensSoftness = 0.7,
		focus = false,
		chroma = 0.3,
		rotation = 0,
		spin = 0,
		idle = true,
		children,
		className,
		class: classProp,
		...rest
	}: Props = $props();

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let load: ((url: string) => void) | undefined;
	let wake: (() => void) | undefined;

	// clamped once here, read by the render loop
	const look = $derived({
		shape: Math.max(0, shapes.indexOf(shape)),
		sides: clamp(Math.round(sides), 3, 12),
		size: clamp(size, 0.05, 1),
		roundness: clamp(roundness, 0, 1),
		thickness: clamp(thickness, 0.5, 40),
		fill,
		echoes: clamp(Math.round(echoes), 1, 24),
		spacing: Math.max(1, spacing),
		color,
		blur: Math.max(0, blur),
		lensSize: clamp(lensSize, 0.02, 2),
		lensSoftness: clamp(lensSoftness, 0, 1),
		focus,
		chroma: clamp(chroma, 0, 1),
		rotation,
		spin,
		idle
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
		if (!gl) return; // no WebGL2: leave the box empty
		const quad = gl.createShader(gl.VERTEX_SHADER)!;
		gl.shaderSource(quad, vertex);
		gl.compileShader(quad);
		const shapeProgram = link(gl, quad, shapePass);
		const blurProgram = link(gl, quad, blurPass);
		const compositeProgram = link(gl, quad, compositePass);
		if (!shapeProgram || !blurProgram || !compositeProgram) return;
		const programs = [shapeProgram, blurProgram, compositeProgram];

		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const format = gl.getExtension('EXT_color_buffer_float') ? gl.R16F : gl.R8;
		const framebuffer = gl.createFramebuffer();
		const fieldTexture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 1, 1, 0, gl.RED, gl.FLOAT, new Float32Array([1e4]));

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const pointer = { x: 0, y: 0, active: false };
		const lens = { x: 0, y: 0, power: 0, placed: false };
		// the sharp shape in level 0, blurred and halved copies below; scratch holds the half-done pass
		const pyramid = { texture: null as WebGLTexture | null, scratch: [] as (WebGLTexture | null)[], sizes: [] as number[][], key: '' };
		const view = { width: 1, height: 1, dpr: 1 };
		const paint = { key: '', rgb: [1, 1, 1], backdrop: 0 };
		let image: 'none' | 'loading' | 'ready' | 'failed' = 'none';
		let request = 0;
		let time = 0;
		let angle = 0;
		let frame = 0;
		let last = 0;
		let visible = true;
		let alive = true;

		const allocate = () => {
			gl.deleteTexture(pyramid.texture);
			pyramid.scratch.forEach((texture) => gl.deleteTexture(texture));
			const { width, height } = canvas;
			const levels = Math.min(10, Math.floor(Math.log2(Math.max(width, height))) + 1);
			pyramid.sizes = Array.from({ length: levels }, (_, k) => [Math.max(1, width >> k), Math.max(1, height >> k)]);
			const texture = (mips: number, w: number, h: number, min: number) => {
				const result = gl.createTexture();
				gl.bindTexture(gl.TEXTURE_2D, result);
				gl.texStorage2D(gl.TEXTURE_2D, mips, format, w, h);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
				return result;
			};
			gl.activeTexture(gl.TEXTURE0);
			pyramid.texture = texture(levels, width, height, gl.LINEAR_MIPMAP_NEAREST);
			// the horizontal pass already halves the width, the vertical one then halves the height
			pyramid.scratch = [null, ...pyramid.sizes.slice(1).map(([w], k) => texture(1, w, pyramid.sizes[k][1], gl.LINEAR))];
			pyramid.key = '';
		};

		// resolve any CSS colour, variables included, to RGB through the canvas element
		const resolve = (value: string) => {
			if (value === paint.key) return;
			paint.key = value;
			canvas.style.color = value;
			const computed = getComputedStyle(canvas).color;
			canvas.style.color = '';
			if (!probe) return;
			probe.clearRect(0, 0, 1, 1);
			probe.fillStyle = computed;
			probe.fillRect(0, 0, 1, 1);
			paint.rgb = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((channel) => channel / 255);
			const [r, g, b] = paint.rgb;
			// dark ink gets a light fringe where the colour channels split
			paint.backdrop = 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5 ? 1 : 0;
		};

		const form = () => (image === 'ready' ? 4 : image === 'loading' ? -1 : look.shape);

		const wander = (t: number) => {
			const half = Math.min(view.width, view.height) / 2;
			const inset = (1 - look.size) * half;
			const boxed = form() === 0;
			const reachX = boxed ? view.width / 2 - inset : look.size * half;
			const reachY = boxed ? view.height / 2 - inset : look.size * half;
			return [
				reachX * (0.75 * Math.sin(t * 0.37) + 0.2 * Math.sin(t * 1.13 + 1.7)),
				reachY * (0.7 * Math.sin(t * 0.53 + 0.9) + 0.2 * Math.cos(t * 0.91 + 0.4))
			];
		};

		const drawShape = () => {
			const { width, height } = view;
			const half = Math.min(width, height) / 2;
			const inset = (1 - look.size) * half;
			const halfX = Math.max(1, width / 2 - inset);
			const halfY = Math.max(1, height / 2 - inset);
			const radius = look.size * half;
			const fieldHalf = radius * (1 + PAD);
			const kind = form();
			const round = kind === 0 ? look.roundness * Math.min(halfX, halfY) : look.roundness * radius * (kind === 3 ? 0.12 : 0.3);
			const turn = ((look.rotation + angle) * Math.PI) / 180;
			// the pyramid only needs rebuilding when the sharp shape changes
			const key = [canvas.width, canvas.height, kind, look.sides, halfX, halfY, radius, round, look.thickness, look.fill, look.echoes, look.spacing, turn.toFixed(5)].join('|');
			if (key === pyramid.key) return;
			pyramid.key = key;

			const u = shapeProgram.uniforms;
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pyramid.texture, 0);
			gl.viewport(0, 0, pyramid.sizes[0][0], pyramid.sizes[0][1]);
			gl.useProgram(shapeProgram.program);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
			gl.uniform1i(u.uFieldTexture, 0);
			gl.uniform2f(u.uResolution, width, height);
			gl.uniform1f(u.uDpr, view.dpr);
			gl.uniform1i(u.uShape, kind);
			gl.uniform1f(u.uSides, look.sides);
			gl.uniform2f(u.uHalf, halfX, halfY);
			gl.uniform1f(u.uRadius, radius);
			gl.uniform1f(u.uRound, round);
			gl.uniform2f(u.uField, fieldHalf, (2 * fieldHalf) / FIELD);
			gl.uniform1f(u.uThickness, look.thickness);
			gl.uniform1f(u.uFill, look.fill ? 1 : 0);
			gl.uniform1f(u.uEchoes, look.echoes);
			gl.uniform1f(u.uSpacing, look.spacing);
			gl.uniform1f(u.uAngle, turn);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			const b = blurProgram.uniforms;
			gl.useProgram(blurProgram.program);
			gl.uniform1i(b.uSource, 0);
			for (let k = 1; k < pyramid.sizes.length; k++) {
				const [w, h] = pyramid.sizes[k];
				gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pyramid.scratch[k], 0);
				gl.viewport(0, 0, w, pyramid.sizes[k - 1][1]);
				gl.bindTexture(gl.TEXTURE_2D, pyramid.texture);
				gl.uniform1f(b.uLod, k - 1);
				gl.uniform2f(b.uStep, 1, 0);
				gl.uniform2f(b.uScale, 2, 1);
				gl.drawArrays(gl.TRIANGLES, 0, 3);

				gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pyramid.texture, k);
				gl.viewport(0, 0, w, h);
				gl.bindTexture(gl.TEXTURE_2D, pyramid.scratch[k]);
				gl.uniform1f(b.uLod, 0);
				gl.uniform2f(b.uStep, 0, 1);
				gl.uniform2f(b.uScale, 1, 2);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		};

		const render = () => {
			if (!pyramid.texture) return;
			resolve(look.color);
			gl.bindVertexArray(vao);
			gl.disable(gl.BLEND);
			drawShape();

			const u = compositeProgram.uniforms;
			const { width, height } = view;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(compositeProgram.program);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, pyramid.texture);
			gl.uniform1i(u.uPyramid, 0);
			gl.uniform1f(u.uMaxLod, pyramid.sizes.length - 1);
			gl.uniform2f(u.uResolution, width, height);
			gl.uniform1f(u.uDpr, view.dpr);
			gl.uniform1f(u.uThickness, look.thickness);
			gl.uniform1f(u.uFill, look.fill ? 1 : 0);
			gl.uniform1f(u.uEchoes, look.echoes);
			gl.uniform1f(u.uSpacing, look.spacing);
			gl.uniform3fv(u.uColor, paint.rgb);
			gl.uniform1f(u.uBackdrop, paint.backdrop);
			gl.uniform1f(u.uBlur, look.blur);
			gl.uniform3f(u.uLens, lens.x, lens.y, lens.power);
			gl.uniform2f(u.uLensShape, look.lensSize * Math.min(width, height), look.lensSoftness);
			gl.uniform1f(u.uFocus, look.focus ? 1 : 0);
			gl.uniform1f(u.uChroma, look.chroma);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!alive || !visible) return;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			time += dt;
			const spinning = look.spin !== 0 && !still;
			if (spinning) angle = (angle + look.spin * dt) % 360;

			// with reduced motion the lens rests until the pointer moves it
			const drifting = !pointer.active && look.idle && !still;
			let [goalX, goalY, goalPower] = [lens.x, lens.y, 0];
			if (pointer.active) [goalX, goalY, goalPower] = [pointer.x, pointer.y, 1];
			else if (drifting) [goalX, goalY, goalPower] = [...wander(time), 0.85];
			if (!lens.placed) Object.assign(lens, { x: goalX, y: goalY, placed: true });
			const follow = 1 - Math.exp(-dt * (pointer.active ? 10 : 3));
			lens.x += (goalX - lens.x) * follow;
			lens.y += (goalY - lens.y) * follow;
			lens.power += (goalPower - lens.power) * (1 - Math.exp(-dt * 4));

			render();

			const settled = Math.abs(goalX - lens.x) < 0.1 && Math.abs(goalY - lens.y) < 0.1 && Math.abs(goalPower - lens.power) < 0.002;
			if (!settled || drifting || spinning) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		wake = () => {
			if (!frame && alive && visible) frame = requestAnimationFrame(tick);
		};

		load = (url: string) => {
			const ticket = ++request;
			image = url ? 'loading' : 'none';
			wake?.();
			if (!url) return;
			const source = new Image();
			source.crossOrigin = 'anonymous';
			source.onload = () => {
				if (!alive || ticket !== request) return;
				let field: Float32Array | null = null;
				try {
					field = trace(source);
				} catch {
					field = null; // a tainted canvas: fall back to the shape
				}
				if (field) {
					gl.activeTexture(gl.TEXTURE0);
					gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
					gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, FIELD, FIELD, 0, gl.RED, gl.FLOAT, field);
				}
				image = field ? 'ready' : 'failed';
				wake?.();
			};
			source.onerror = () => {
				if (!alive || ticket !== request) return;
				image = 'failed';
				wake?.();
			};
			source.src = url;
		};

		const onMove = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			const margin = look.lensSize * Math.min(rect.width, rect.height);
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			pointer.active = x > -margin && y > -margin && x < rect.width + margin && y < rect.height + margin;
			pointer.x = x - rect.width / 2;
			pointer.y = rect.height / 2 - y;
			wake?.();
		};
		const onLeave = () => {
			pointer.active = false;
			wake?.();
		};

		const resize = () => {
			view.dpr = Math.min(devicePixelRatio || 1, 2);
			view.width = Math.max(1, root.clientWidth);
			view.height = Math.max(1, root.clientHeight);
			canvas.width = Math.round(view.width * view.dpr);
			canvas.height = Math.round(view.height * view.dpr);
			allocate();
			render();
			wake?.();
		};

		const resizer = new ResizeObserver(resize);
		resizer.observe(root);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			last = 0;
			wake?.();
		});
		watcher.observe(root);
		const html = document.documentElement;
		addEventListener('pointermove', onMove, { passive: true });
		html.addEventListener('pointerleave', onLeave);
		resize();

		return () => {
			alive = false;
			cancelAnimationFrame(frame);
			load = wake = undefined;
			resizer.disconnect();
			watcher.disconnect();
			removeEventListener('pointermove', onMove);
			html.removeEventListener('pointerleave', onLeave);
			gl.deleteTexture(pyramid.texture);
			pyramid.scratch.forEach((texture) => gl.deleteTexture(texture));
			gl.deleteTexture(fieldTexture);
			gl.deleteFramebuffer(framebuffer);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			programs.forEach(({ program }) => gl.deleteProgram(program));
			gl.deleteShader(quad);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	$effect(() => {
		const url = src ?? '';
		untrack(() => load?.(url));
	});

	// redraw with the new options
	$effect(() => {
		void look;
		untrack(() => wake?.());
	});
</script>

<div bind:this={root} class={['shape-blur', className, classProp]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	{#if children}
		<div class="content">{@render children()}</div>
	{/if}
</div>

<style>
	.shape-blur {
		position: relative;
		width: 100%;
		height: 100%;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.content {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
	}
</style>
