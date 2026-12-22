<script module lang="ts">
	export type ElasticMeshMaterial = 'balloon' | 'chrome' | 'jelly' | 'clay';

	type Part = { x: number; y: number; left: number; size: number; delay: number };
	type Uniforms = Record<string, WebGLUniformLocation | null>;

	const materials: Record<string, number> = { balloon: 0, chrome: 1, jelly: 2, clay: 3 };
	/** Longest side of the traced shape, in texels. */
	const MAX_FIELD = 720;
	/** Most mesh nodes over the whole box. */
	const MAX_NODES = 5200;
	/** Fixed physics step, in seconds. */
	const STEP = 1 / 480;
	/** Intro clock value that means the intro is over. */
	const SETTLED = 10;

	const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
in vec2 aRest;
in vec4 aStrain;
in vec3 aDent;
uniform vec2 uViewport;
uniform vec2 uOffset;
out vec2 vRest;
out vec4 vStrain;
out vec3 vDent;
void main() {
  vRest = aRest;
  vStrain = aStrain;
  vDent = aDent;
  vec2 clip = (aPosition + uOffset) / uViewport * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

	// shared by both passes: each connected part (a letter, a logo piece) pops in on a spring, left to right
	const arrival = /* glsl */ `
uniform sampler2D uField;
uniform vec4 uParts[64];
uniform float uClock;

float arrival(float delay) {
  float t = max(uClock - delay, 0.0);
  float omega = 15.0;
  float zeta = 0.38;
  float damped = omega * sqrt(1.0 - zeta * zeta);
  return 1.0 - exp(-zeta * omega * t) * (cos(damped * t) + zeta * omega / damped * sin(damped * t));
}

float owner(vec2 rest) {
  ivec2 size = textureSize(uField, 0);
  ivec2 texel = clamp(ivec2(rest * vec2(size)), ivec2(0), size - 1);
  return floor(texelFetch(uField, texel, 0).w + 0.5);
}

// where to sample the shape while its part is still growing, and how present it is
vec3 settle(vec2 rest) {
  if (uClock > 9.0) return vec3(rest, 1.0);
  float id = owner(rest);
  if (id < 0.5 || id > 64.5) return vec3(rest, 1.0);
  vec4 part = uParts[int(id) - 1];
  float presence = arrival(part.z);
  float size = max(mix(0.5, 1.0, presence), 0.05);
  vec2 moved = part.xy + (rest - part.xy) / size;
  return vec3(moved, presence * step(abs(owner(moved) - id), 0.5));
}`;

	const shadowPass = /* glsl */ `#version 300 es
precision highp float;
in vec2 vRest;
in vec4 vStrain;
in vec3 vDent;
uniform vec3 uShadowColor;
uniform float uShadow;
${arrival}
out vec4 outColor;
void main() {
  vec3 arrived = settle(vRest);
  float shade = texture(uField, arrived.xy).z * uShadow * clamp(arrived.z, 0.0, 1.0) * (1.0 - 0.35 * clamp(vDent.x, 0.0, 1.0));
  outColor = vec4(uShadowColor * shade, shade);
}`;

	const surfacePass = /* glsl */ `#version 300 es
precision highp float;
in vec2 vRest;
in vec4 vStrain;
in vec3 vDent;
uniform sampler2D uSlope;
uniform sampler2D uPaint;
uniform vec3 uColor;
uniform float uPaintMix;
uniform float uMaterial;
uniform float uLight;
uniform float uInflate;
uniform mat3 uTurn;
${arrival}
out vec4 outColor;

vec4 cubic(float v) {
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x;
  float y = s.y - 4.0 * s.x;
  float z = s.z - 4.0 * s.y + 6.0 * s.x;
  return vec4(x, y, z, 6.0 - x - y - z) / 6.0;
}

// bicubic slope lookup, so the lighting has no bilinear creases
vec2 smoothSlope(vec2 uv) {
  vec2 size = vec2(textureSize(uSlope, 0));
  vec2 cell = uv * size - 0.5;
  vec2 f = fract(cell);
  cell -= f;
  vec4 xc = cubic(f.x);
  vec4 yc = cubic(f.y);
  vec4 corner = cell.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 sum = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 offset = (corner + vec4(xc.yw, yc.yw) / sum) / size.xxyy;
  vec2 a = texture(uSlope, offset.xz).xy;
  vec2 b = texture(uSlope, offset.yz).xy;
  vec2 c = texture(uSlope, offset.xw).xy;
  vec2 d = texture(uSlope, offset.yw).xy;
  float sx = sum.x / (sum.x + sum.y);
  float sy = sum.z / (sum.z + sum.w);
  return mix(mix(d, c, sx), mix(b, a, sx), sy);
}

float panel(vec3 r, vec3 center, vec2 size, float soft) {
  vec3 forward = normalize(center);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), forward));
  vec3 lift = cross(forward, side);
  float facing = dot(r, forward);
  vec2 local = vec2(dot(r, side), dot(r, lift)) / max(facing, 0.1);
  vec2 q = abs(local) - size;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  return smoothstep(soft, -soft, d) * smoothstep(0.05, 0.3, facing);
}

// a photo studio to reflect: sky, floor, horizon glow and four soft boxes
vec3 studio(vec3 r, float blur) {
  float y = r.y;
  vec3 skyLow = mix(vec3(0.92, 0.95, 1.0), vec3(1.0), uLight);
  vec3 skyHigh = mix(vec3(0.1, 0.11, 0.14), vec3(0.62, 0.64, 0.7), uLight);
  vec3 groundNear = mix(vec3(0.12, 0.11, 0.1), vec3(0.3, 0.29, 0.28), uLight);
  vec3 groundFar = mix(vec3(0.005), vec3(0.1), uLight);
  vec3 sky = mix(skyLow, skyHigh, smoothstep(0.0, 0.75, y));
  vec3 ground = mix(groundNear, groundFar, smoothstep(0.0, -0.4, y));
  float edge = 0.004 + blur;
  vec3 c = mix(ground, sky, smoothstep(-edge, edge, y));
  float glow = 0.035 + blur;
  c += vec3(2.2) * exp(-pow((y - 0.02) / glow, 2.0)) * (0.035 / glow);
  c += vec3(7.0) * panel(r, vec3(-0.55, 0.55, 0.62), vec2(0.36, 0.2), 0.025 + blur);
  c += vec3(4.5) * panel(r, vec3(0.9, 0.18, 0.4), vec2(0.045, 0.85), 0.01 + blur) * (0.045 / (0.045 + blur));
  c += vec3(3.2) * panel(r, vec3(-0.95, 0.1, 0.32), vec2(0.035, 0.7), 0.01 + blur) * (0.035 / (0.035 + blur));
  c += vec3(2.4) * panel(r, vec3(0.0, 0.92, 0.38), vec2(1.1, 0.045), 0.01 + blur) * (0.045 / (0.045 + blur));
  return c;
}

vec3 tone(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 arrived = settle(vRest);
  vec2 rest = arrived.xy;
  float presence = arrived.z;
  vec4 field = texture(uField, rest);
  float edge = field.y;
  float edgeWidth = max(fwidth(edge), 0.0001);
  if (edge < -3.0 * edgeWidth || presence <= 0.001) discard;
  float cover = clamp(edge / edgeWidth + 0.5, 0.0, 1.0);

  // carry the rest-pose slope through the local stretch of the mesh
  vec2 slope = smoothSlope(rest);
  mat2 strain = mat2(vStrain.xy, vStrain.zw);
  float lift = uInflate * presence * inversesqrt(max(determinant(strain), 0.2));
  float keep = clamp(1.0 - vDent.x, 0.15, 1.6);
  vec2 gradient = inverse(transpose(strain)) * ((slope * keep - field.x * vDent.yz) * lift);
  vec3 normal = normalize(vec3(-gradient.x, gradient.y, 1.0));
  float depth = field.x * keep * lift;

  vec3 turned = uTurn * normal;
  vec3 reflected = uTurn * reflect(vec3(0.0, 0.0, -1.0), normal);
  float footprint = length(fwidth(reflected));
  float facing = max(normal.z, 0.0);
  float fresnel = pow(1.0 - facing, 5.0);
  vec3 lightDir = normalize(vec3(-0.5, 0.62, 0.62));
  float wrap = max((dot(turned, lightDir) + 0.45) / 1.45, 0.0);
  float key = max(dot(turned, lightDir), 0.0);
  float occlusion = mix(0.55, 1.0, smoothstep(0.0, 12.0, depth));

  vec3 base = mix(uColor, texture(uPaint, rest).rgb, uPaintMix);
  vec3 color;
  if (uMaterial < 0.5) {
    // balloon: glossy coat over a soft body
    vec3 env = studio(reflected, 0.04 + footprint * 0.6);
    float reflectance = 0.045 + 0.955 * fresnel;
    vec3 body = mix(base * base * 0.55, base * 1.08, wrap) * occlusion;
    body += base * pow(1.0 - facing, 2.0) * 0.18;
    color = body * (1.0 - reflectance) + tone(env * reflectance * 0.9);
  } else if (uMaterial < 1.5) {
    // chrome: tinted mirror
    vec3 env = studio(reflected, footprint * 0.6);
    vec3 tint = mix(vec3(1.0), base, 0.6) * 0.92;
    color = tone(env * (tint + (1.0 - tint) * fresnel) * mix(0.55, 1.0, occlusion) * 1.1);
  } else if (uMaterial < 2.5) {
    // jelly: glows from within where it faces you
    vec3 env = studio(reflected, 0.03 + footprint * 0.6);
    float core = smoothstep(0.0, 1.0, facing);
    vec3 glow = mix(base * base * 0.35, min(base * 1.45 + 0.08, vec3(1.0)), core * core);
    vec3 body = glow * mix(0.7, 1.0, occlusion) + base * wrap * 0.18;
    float reflectance = 0.03 + 0.97 * fresnel;
    color = body * (1.0 - reflectance) + tone(env * reflectance * 0.85);
  } else {
    // clay: matte, with a faint sheen
    vec3 env = studio(reflected, 0.35 + footprint * 0.6);
    vec3 body = base * (0.3 + 0.7 * wrap) * mix(0.68, 1.0, occlusion) + base * key * 0.12;
    color = body + tone(env * (0.012 + 0.18 * fresnel)) * 0.5;
  }
  float alpha = cover * smoothstep(0.0, 0.18, presence);
  outColor = vec4(color * alpha, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function build(gl: WebGL2RenderingContext, fragment: string) {
		const program = gl.createProgram();
		const shaders = (
			[
				[gl.VERTEX_SHADER, vertex],
				[gl.FRAGMENT_SHADER, fragment]
			] as const
		).map(([type, source]) => {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			return shader;
		});
		['aPosition', 'aRest', 'aStrain', 'aDent'].forEach((name, location) => gl.bindAttribLocation(program, location, name));
		gl.linkProgram(program);
		shaders.forEach((shader) => gl.deleteShader(shader));
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Uniforms = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)?.name;
			// arrays are listed as name[0]
			if (name) uniforms[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}

	/** Felzenszwalb lower envelope of parabolas: squared distance to the nearest site along one line. */
	function envelope(f: Float64Array, n: number, v: Int32Array, z: Float64Array, out: (q: number, site: number) => void) {
		const cut = (q: number, k: number) => (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
		let k = 0;
		v[0] = 0;
		z[0] = -Infinity;
		z[1] = Infinity;
		for (let q = 1; q < n; q++) {
			let s = cut(q, k);
			while (s <= z[k]) s = cut(q, --k);
			v[++k] = q;
			z[k] = s;
			z[k + 1] = Infinity;
		}
		k = 0;
		for (let q = 0; q < n; q++) {
			while (z[k + 1] < q) k++;
			out(q, v[k]);
		}
	}

	/** Euclidean distance transform in place: zeros are sites, the rest get their distance to one. */
	function distanceField(grid: Float64Array, width: number, height: number) {
		const n = Math.max(width, height);
		const f = new Float64Array(n);
		const d = new Float64Array(n);
		const v = new Int32Array(n);
		const z = new Float64Array(n + 1);
		const take = (q: number, site: number) => (d[q] = (q - site) ** 2 + f[site]);
		for (let x = 0; x < width; x++) {
			for (let y = 0; y < height; y++) f[y] = grid[y * width + x];
			envelope(f, height, v, z, take);
			for (let y = 0; y < height; y++) grid[y * width + x] = d[y];
		}
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) f[x] = grid[y * width + x];
			envelope(f, width, v, z, take);
			for (let x = 0; x < width; x++) grid[y * width + x] = Math.sqrt(d[x]);
		}
	}

	/** Every pixel gets the label of the nearest labelled pixel, so a dent never tears between parts. */
	function nearestLabels(labels: Int32Array, width: number, height: number) {
		const column = new Float64Array(width * height);
		const site = new Int32Array(width * height);
		for (let x = 0; x < width; x++) {
			let last = -1;
			for (let y = 0; y < height; y++) {
				const i = y * width + x;
				if (labels[i]) last = y;
				site[i] = last;
				column[i] = last >= 0 ? (y - last) ** 2 : 1e20;
			}
			last = -1;
			for (let y = height - 1; y >= 0; y--) {
				const i = y * width + x;
				if (labels[i]) last = y;
				if (last >= 0 && (last - y) ** 2 < column[i]) {
					column[i] = (last - y) ** 2;
					site[i] = last;
				}
			}
		}
		const out = new Float32Array(width * height);
		const f = new Float64Array(width);
		const v = new Int32Array(width);
		const z = new Float64Array(width + 1);
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) f[x] = column[y * width + x];
			envelope(f, width, v, z, (x, sx) => {
				const sy = site[y * width + sx];
				out[y * width + x] = sy >= 0 ? labels[sy * width + sx] : 0;
			});
		}
		return out;
	}

	/** Solve a Poisson equation inside the mask, multigrid, for a pillowy height that is zero at the edges. */
	function inflateField(mask: Float32Array, width: number, height: number) {
		const levels = [{ width, height, mask }];
		while (Math.max(levels.at(-1)!.width, levels.at(-1)!.height) > 48) {
			const prev = levels.at(-1)!;
			const w = Math.ceil(prev.width / 2);
			const h = Math.ceil(prev.height / 2);
			const next = new Float32Array(w * h);
			for (let y = 0; y < h; y++)
				for (let x = 0; x < w; x++) {
					let sum = 0;
					let count = 0;
					for (let sy = y * 2; sy < Math.min(y * 2 + 2, prev.height); sy++)
						for (let sx = x * 2; sx < Math.min(x * 2 + 2, prev.width); sx++) {
							sum += prev.mask[sy * prev.width + sx];
							count++;
						}
					next[y * w + x] = sum / count;
				}
			levels.push({ width: w, height: h, mask: next });
		}

		let solution: Float32Array | null = null;
		for (let level = levels.length - 1; level >= 0; level--) {
			const { width: w, height: h, mask: m } = levels[level];
			const current = new Float32Array(w * h);
			if (solution) {
				// start from the coarser answer, scaled up bilinearly
				const { width: pw, height: ph } = levels[level + 1];
				for (let y = 0; y < h; y++)
					for (let x = 0; x < w; x++) {
						const fx = clamp((x + 0.5) / 2 - 0.5, 0, pw - 1);
						const fy = clamp((y + 0.5) / 2 - 0.5, 0, ph - 1);
						const x0 = Math.floor(fx);
						const y0 = Math.floor(fy);
						const x1 = Math.min(pw - 1, x0 + 1);
						const y1 = Math.min(ph - 1, y0 + 1);
						const tx = fx - x0;
						const ty = fy - y0;
						const top = solution[y0 * pw + x0] * (1 - tx) + solution[y0 * pw + x1] * tx;
						const bottom = solution[y1 * pw + x0] * (1 - tx) + solution[y1 * pw + x1] * tx;
						current[y * w + x] = top * (1 - ty) + bottom * ty;
					}
			}
			const source = 4 ** level;
			const iterations = level === levels.length - 1 ? 300 : 60;
			// over-relaxed Gauss-Seidel
			for (let iteration = 0; iteration < iterations; iteration++)
				for (let y = 0; y < h; y++)
					for (let x = 0; x < w; x++) {
						const i = y * w + x;
						if (m[i] < 0.5) {
							current[i] = 0;
							continue;
						}
						const l = x > 0 ? current[i - 1] : 0;
						const r = x < w - 1 ? current[i + 1] : 0;
						const u = y > 0 ? current[i - w] : 0;
						const d = y < h - 1 ? current[i + w] : 0;
						current[i] += ((l + r + u + d + source) * 0.25 - current[i]) * 1.85;
					}
			solution = current;
		}
		return solution!;
	}

	function blurField(source: ArrayLike<number>, width: number, height: number, radius: number) {
		const r = Math.max(1, Math.round(radius));
		const sigma = r / 2.5;
		const kernel = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
		const total = kernel.reduce((sum, weight) => sum + weight, 0);
		const weights = kernel.map((weight) => weight / total);
		const temp = new Float32Array(width * height);
		const out = new Float32Array(width * height);
		for (let y = 0; y < height; y++)
			for (let x = 0; x < width; x++) {
				let sum = 0;
				for (let i = -r; i <= r; i++) sum += source[y * width + clamp(x + i, 0, width - 1)] * weights[i + r];
				temp[y * width + x] = sum;
			}
		for (let y = 0; y < height; y++)
			for (let x = 0; x < width; x++) {
				let sum = 0;
				for (let i = -r; i <= r; i++) sum += temp[clamp(y + i, 0, height - 1) * width + x] * weights[i + r];
				out[y * width + x] = sum;
			}
		return out;
	}
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'color'> {
		/** Text to inflate; \n starts a new line. */
		text?: string;
		/** An SVG or transparent PNG to inflate instead of the text. */
		src?: string;
		fontFamily?: string;
		fontWeight?: number | string;
		/** Any CSS colour except variables. */
		color?: string;
		/** Keep the image's own colours instead of the colour. */
		imageColors?: boolean;
		material?: ElasticMeshMaterial;
		/** How puffy it is, 0.1 to 3. */
		inflate?: number;
		/** How firm it springs back, 0 to 1. */
		stiffness?: number;
		/** How long it jiggles, 0 to 1. */
		wobble?: number;
		/** Reach of a grab or poke, in px. */
		grabRadius?: number;
		/** How far a drag can pull it, 0 to 1. */
		stretch?: number;
		/** How deep the pointer presses in, 0 to 1. */
		press?: number;
		/** Strength of the drop shadow, 0 to 1. */
		shadow?: number;
		/** Pop each part in on load. */
		intro?: boolean;
		/** Light the studio for a dark or a light page. */
		theme?: 'dark' | 'light';
		/** Pixel ratio; the screen's, up to 2, when left out. */
		dpr?: number;
	}

	let {
		text = 'Kenyal',
		src = '',
		fontFamily = 'system-ui, sans-serif',
		fontWeight = 900,
		color = '#19b378',
		imageColors = true,
		material = 'balloon',
		inflate = 1,
		stiffness = 0.5,
		wobble = 0.6,
		grabRadius = 70,
		stretch = 0.5,
		press = 0.5,
		shadow = 0.5,
		intro = true,
		theme = 'dark',
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let reshape: (() => void) | undefined;
	let refresh: (() => void) | undefined;

	// clamped once here, read by the simulation
	const look = $derived({
		text: String(text),
		src: String(src || ''),
		fontFamily: String(fontFamily),
		fontWeight,
		color: String(color),
		imageColors,
		material: materials[material] ?? 0,
		inflate: clamp(inflate, 0.1, 3),
		stiffness: clamp(stiffness, 0, 1),
		wobble: clamp(wobble, 0, 1),
		grabRadius: clamp(grabRadius, 10, 400),
		stretch: clamp(stretch, 0, 1),
		press: clamp(press, 0, 1),
		shadow: clamp(shadow, 0, 1),
		intro,
		light: theme === 'light',
		dpr
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
		const surface = gl && build(gl, surfacePass);
		const shade = gl && build(gl, shadowPass);
		if (!gl || !surface || !shade) return; // no WebGL2: leave the box empty

		const fieldTexture = gl.createTexture();
		const paintTexture = gl.createTexture();
		const slopeTexture = gl.createTexture();
		for (const texture of [fieldTexture, paintTexture, slopeTexture]) {
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
		}

		// rest positions are static; position, strain and dent change every frame, 9 floats per node
		const vao = gl.createVertexArray();
		const restBuffer = gl.createBuffer();
		const liveBuffer = gl.createBuffer();
		const indexBuffer = gl.createBuffer();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, restBuffer);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, liveBuffer);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 36, 0);
		gl.enableVertexAttribArray(2);
		gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 8);
		gl.enableVertexAttribArray(3);
		gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 36, 24);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
		gl.bindVertexArray(null);

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const partData = new Float32Array(256);
		const turnMatrix = new Float32Array(9);
		const empty = () => new Float32Array(0);
		const mesh = {
			cols: 0,
			rows: 0,
			spacing: 1,
			count: 0,
			indices: 0,
			width: 1,
			height: 1,
			activeCount: 0,
			indexType: gl.UNSIGNED_SHORT as number,
			restX: empty(),
			restY: empty(),
			x: empty(),
			y: empty(),
			vx: empty(),
			vy: empty(),
			dent: empty(),
			dentV: empty(),
			grip: empty(),
			gripX: empty(),
			gripY: empty(),
			anchorX: empty(),
			anchorY: empty(),
			live: empty(),
			active: new Uint8Array(0),
			neighbors: new Int32Array(0)
		};
		const shape = { width: 1, height: 1, ready: false, fieldWidth: 1, fieldHeight: 1, scale: 1, sdf: empty(), build: 0 };
		const pointer = { x: 0, y: 0, inside: false, down: false, startX: 0, startY: 0, startTime: 0, dragging: false };
		const hover = { x: 0, y: 0, vx: 0, vy: 0, power: 0 };
		const turn = { x: 0, y: 0, vx: 0, vy: 0 };
		const paint = { key: '', rgb: [0.1, 0.7, 0.47] };
		let clock = look.intro && !still ? 0 : SETTLED;
		let accumulator = 0;
		let frame = 0;
		let last = 0;
		let visible = true;
		let alive = true;
		let resizeTimer = 0;
		let resizePending = false;

		const toRgb = (value: string) => {
			if (!probe || !value) return paint.rgb;
			probe.fillStyle = '#000000';
			probe.fillStyle = /^[0-9a-f]{3,8}$/i.test(value) ? `#${value}` : value;
			probe.fillRect(0, 0, 1, 1);
			return [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((channel) => channel / 255);
		};

		/** Signed distance to the shape's edge at a point in the box, in px; positive inside. */
		const sdfAt = (px: number, py: number) => {
			const fx = clamp(Math.round(px * shape.scale), 0, shape.fieldWidth - 1);
			const fy = clamp(Math.round(py * shape.scale), 0, shape.fieldHeight - 1);
			return shape.sdf[fy * shape.fieldWidth + fx] || -1e6;
		};

		/** A grid of nodes over the box; only those near the shape move, and only quads near it are drawn. */
		const buildMesh = () => {
			const { width, height } = shape;
			const spacing = Math.max(7, Math.sqrt((width * height) / MAX_NODES));
			const cols = Math.ceil(width / spacing) + 1;
			const rows = Math.ceil(height / spacing) + 1;
			const count = cols * rows;
			const sx = width / (cols - 1);
			const sy = height / (rows - 1);
			Object.assign(mesh, { cols, rows, width, height, count, spacing: (sx + sy) / 2 });
			for (const key of ['restX', 'restY', 'x', 'y', 'vx', 'vy', 'dent', 'dentV', 'grip', 'gripX', 'gripY'] as const)
				mesh[key] = new Float32Array(count);
			mesh.active = new Uint8Array(count);
			mesh.live = new Float32Array(count * 9);
			const rest = new Float32Array(count * 2);
			const reach = -2.5 * mesh.spacing;
			for (let j = 0; j < rows; j++)
				for (let i = 0; i < cols; i++) {
					const k = j * cols + i;
					const [px, py] = [i * sx, j * sy];
					mesh.restX[k] = mesh.x[k] = px;
					mesh.restY[k] = mesh.y[k] = py;
					rest[k * 2] = px / width;
					rest[k * 2 + 1] = py / height;
					mesh.active[k] = shape.ready && sdfAt(px, py) > reach ? 1 : 0;
				}
			// eight neighbours: four edges, then four diagonals
			const offsets = [
				[-1, 0],
				[1, 0],
				[0, -1],
				[0, 1],
				[-1, -1],
				[1, -1],
				[-1, 1],
				[1, 1]
			];
			const neighbors = new Int32Array(count * 8).fill(-1);
			for (let j = 0; j < rows; j++)
				for (let i = 0; i < cols; i++) {
					const k = j * cols + i;
					if (!mesh.active[k]) continue;
					offsets.forEach(([di, dj], n) => {
						const [ni, nj] = [i + di, j + dj];
						if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) return;
						if (mesh.active[nj * cols + ni]) neighbors[k * 8 + n] = nj * cols + ni;
					});
				}
			mesh.neighbors = neighbors;
			mesh.activeCount = mesh.active.reduce((total, flag) => total + flag, 0);
			const margin = -(Math.min(width, height) * 0.14 + mesh.spacing * 3);
			const near = Uint8Array.from({ length: count }, (_, k) => (shape.ready && sdfAt(mesh.restX[k], mesh.restY[k]) > margin ? 1 : 0));
			const quads: number[] = [];
			for (let j = 0; j < rows - 1; j++)
				for (let i = 0; i < cols - 1; i++) {
					const a = j * cols + i;
					const [b, c, d] = [a + 1, a + cols, a + cols + 1];
					if (near[a] || near[b] || near[c] || near[d]) quads.push(a, c, b, b, c, d);
				}
			const wide = count > 65535;
			mesh.indexType = wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
			mesh.indices = quads.length;
			gl.bindBuffer(gl.ARRAY_BUFFER, restBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, rest, gl.STATIC_DRAW);
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
			gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wide ? new Uint32Array(quads) : new Uint16Array(quads), gl.STATIC_DRAW);
			upload();
		};

		/** Write each node's position, local stretch and dent with its slope, for the shaders. */
		const upload = () => {
			const { cols, rows, x, y, dent, live, spacing } = mesh;
			const sx = mesh.width / Math.max(1, cols - 1);
			const sy = mesh.height / Math.max(1, rows - 1);
			for (let j = 0; j < rows; j++)
				for (let i = 0; i < cols; i++) {
					const k = j * cols + i;
					const l = i > 0 ? k - 1 : k;
					const r = i < cols - 1 ? k + 1 : k;
					const u = j > 0 ? k - cols : k;
					const d = j < rows - 1 ? k + cols : k;
					const spanX = (r - l) * sx || spacing;
					const spanY = ((d - u) / cols) * sy || spacing;
					const o = k * 9;
					live[o] = x[k];
					live[o + 1] = y[k];
					live[o + 2] = (x[r] - x[l]) / spanX;
					live[o + 3] = (y[r] - y[l]) / spanX;
					live[o + 4] = (x[d] - x[u]) / spanY;
					live[o + 5] = (y[d] - y[u]) / spanY;
					live[o + 6] = dent[k];
					live[o + 7] = (dent[r] - dent[l]) / spanX;
					live[o + 8] = (dent[d] - dent[u]) / spanY;
				}
			gl.bindBuffer(gl.ARRAY_BUFFER, liveBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, live, gl.DYNAMIC_DRAW);
		};

		/** Draw the text or image to a canvas, then trace it: distance, height, slope, shadow and parts. */
		const rasterize = async () => {
			const token = ++shape.build;
			const { width, height } = shape;
			const scale = Math.min(1, MAX_FIELD / Math.max(width, height));
			const fw = Math.max(8, Math.round(width * scale));
			const fh = Math.max(8, Math.round(height * scale));
			const sheet = document.createElement('canvas');
			sheet.width = fw;
			sheet.height = fh;
			const context = sheet.getContext('2d', { willReadFrequently: true });
			if (!context) return;
			if (look.src) {
				const image = new Image();
				image.crossOrigin = 'anonymous';
				image.decoding = 'async';
				image.src = look.src;
				try {
					await image.decode();
				} catch {
					return; // unreadable image: leave the box empty
				}
				if (token !== shape.build) return;
				const fit = Math.min((fw * 0.78) / image.naturalWidth, (fh * 0.74) / image.naturalHeight);
				const [w, h] = [image.naturalWidth * fit, image.naturalHeight * fit];
				context.drawImage(image, (fw - w) / 2, (fh - h) / 2, w, h);
			} else {
				const { fontFamily: family, fontWeight: weight } = look;
				await document.fonts?.load(`${weight} 100px ${family}`).catch(() => null);
				if (token !== shape.build) return;
				const lines = look.text.split('\n');
				context.font = `${weight} 100px ${family}`;
				let widest = 1;
				let ascent = 0;
				let descent = 0;
				for (const line of lines) {
					const m = context.measureText(line || ' ');
					widest = Math.max(widest, m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
					ascent = Math.max(ascent, m.actualBoundingBoxAscent);
					descent = Math.max(descent, m.actualBoundingBoxDescent);
				}
				const lineHeight = 102;
				const block = ascent + descent + lineHeight * (lines.length - 1);
				const size = Math.min((fw * 0.8) / widest, (fh * 0.7) / block) * 100;
				const k = size / 100;
				context.font = `${weight} ${size}px ${family}`;
				context.fillStyle = '#ffffff';
				context.textAlign = 'center';
				context.textBaseline = 'alphabetic';
				const top = (fh - block * k) / 2 + ascent * k;
				lines.forEach((line, index) => {
					// centre the ink, not the advance width
					const m = context.measureText(line || ' ');
					context.fillText(line, fw / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, top + index * lineHeight * k);
				});
			}
			if (token !== shape.build) return;

			const pixels = context.getImageData(0, 0, fw, fh).data;
			const count = fw * fh;
			const mask = new Float32Array(count);
			const inside = new Float64Array(count);
			const outside = new Float64Array(count);
			for (let i = 0; i < count; i++) {
				const a = pixels[i * 4 + 3] / 255;
				mask[i] = a;
				inside[i] = a > 0.5 ? 1e10 : 0;
				outside[i] = a > 0.5 ? 0 : 1e10;
			}
			distanceField(inside, fw, fh);
			distanceField(outside, fw, fh);
			const binary = mask.map((a) => (a > 0.5 ? 1 : 0));
			// anti-aliased pixels keep their sub-pixel edge
			const signed = mask.map((a, i) => (a > 0.02 && a < 0.98 ? a - 0.5 : inside[i] > 0 ? inside[i] - 0.5 : 0.5 - outside[i]));

			// flood-fill connected parts, so each can pop in on its own
			const labels = new Int32Array(count);
			const parts: Part[] = [];
			const queue = new Int32Array(count);
			for (let start = 0; start < count; start++) {
				if (!binary[start] || labels[start]) continue;
				const id = parts.length + 1;
				let [head, tail, sumX, sumY, minX] = [0, 0, 0, 0, Infinity];
				queue[tail++] = start;
				labels[start] = id;
				const visit = (i: number) => {
					if (binary[i] && !labels[i]) {
						labels[i] = id;
						queue[tail++] = i;
					}
				};
				while (head < tail) {
					const i = queue[head++];
					const x = i % fw;
					const y = (i - x) / fw;
					sumX += x;
					sumY += y;
					minX = Math.min(minX, x);
					if (x > 0) visit(i - 1);
					if (x < fw - 1) visit(i + 1);
					if (y > 0) visit(i - fw);
					if (y < fh - 1) visit(i + fw);
				}
				parts.push({ x: sumX / tail / scale, y: sumY / tail / scale, left: minX, size: tail, delay: 0 });
			}
			const gap = parts.length > 1 ? Math.min(0.07, 0.5 / (parts.length - 1)) : 0;
			[...parts].sort((a, b) => a.left - b.left).forEach((part, rank) => (part.delay = rank * gap));
			const owners = parts.length <= 64 ? nearestLabels(labels, fw, fh) : new Float32Array(count);
			const solution = blurField(inflateField(binary, fw, fh), fw, fh, 2);
			const edges = blurField(signed, fw, fh, 2);
			const shadowMask = blurField(binary, fw, fh, Math.max(4, Math.min(fw, fh) * 0.045));
			const field = new Float32Array(count * 4);
			const sdf = new Float32Array(count);
			const heights = new Float32Array(count);
			for (let i = 0; i < count; i++) {
				sdf[i] = edges[i] / scale;
				heights[i] = Math.sqrt(Math.max(0, 2 * solution[i])) / scale;
				field[i * 4] = heights[i];
				field[i * 4 + 1] = sdf[i];
				field[i * 4 + 2] = shadowMask[i];
				field[i * 4 + 3] = owners[i];
			}
			const slopes = new Float32Array(count * 2);
			for (let y = 0; y < fh; y++)
				for (let x = 0; x < fw; x++) {
					let gx = (heights[y * fw + Math.min(fw - 1, x + 1)] - heights[y * fw + Math.max(0, x - 1)]) * 0.5 * scale;
					let gy = (heights[Math.min(fh - 1, y + 1) * fw + x] - heights[Math.max(0, y - 1) * fw + x]) * 0.5 * scale;
					// cap the steepest walls so thin strokes do not turn black
					const steep = Math.hypot(gx, gy);
					if (steep > 7) [gx, gy] = [(gx * 7) / steep, (gy * 7) / steep];
					slopes[(y * fw + x) * 2] = gx;
					slopes[(y * fw + x) * 2 + 1] = gy;
				}
			gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, fw, fh, 0, gl.RGBA, gl.FLOAT, field);
			gl.bindTexture(gl.TEXTURE_2D, slopeTexture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, fw, fh, 0, gl.RG, gl.FLOAT, slopes);
			gl.bindTexture(gl.TEXTURE_2D, paintTexture);
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
			Object.assign(shape, { fieldWidth: fw, fieldHeight: fh, scale, sdf, ready: true });
			partData.fill(0);
			parts.slice(0, 64).forEach((part, index) => partData.set([part.x / width, part.y / height, part.delay], index * 4));
			buildMesh();
			wake();
		};

		/** Springs to rest and to neighbours, for both the sideways shift and the dent; returns the motion left. */
		const solve = (dt: number) => {
			const { count, x, y, vx, vy, restX, restY, dent, dentV, active, neighbors, grip, gripX, gripY, spacing } = mesh;
			const firm = 0.4 + look.stiffness * 1.2;
			const anchor = 350 * firm * firm;
			const couple = anchor * (52 / Math.sqrt(firm) / spacing) ** 2;
			const ratio = still ? 0.8 : 0.5 - look.wobble * 0.42;
			const damping = 2 * ratio * Math.sqrt(anchor);
			const dentAnchor = anchor * 1.4;
			const dentCouple = dentAnchor * (18 / spacing) ** 2;
			const dentDamping = 2 * (ratio + 0.06) * Math.sqrt(dentAnchor);
			const gripStiffness = anchor * 30;
			const gripDamping = 1.2 * Math.sqrt(gripStiffness);
			const brush = pointer.dragging ? 0 : 10;
			const pressRadius = look.grabRadius * 0.32;
			const pressInv = 1 / (2 * pressRadius * pressRadius);
			const pressPower = hover.power * look.press;
			const pressDepth = pointer.dragging ? 1.6 : 1;
			let energy = 0;
			for (let k = 0; k < count; k++) {
				if (!active[k]) continue;
				const ux = x[k] - restX[k];
				const uy = y[k] - restY[k];
				let ax = -anchor * ux - damping * vx[k];
				let ay = -anchor * uy - damping * vy[k];
				let ad = -dentAnchor * dent[k] - dentDamping * dentV[k];
				for (let n = 0; n < 8; n++) {
					const m = neighbors[k * 8 + n];
					if (m < 0) continue;
					const weight = n < 4 ? 1 : 0.5;
					ax += couple * weight * (x[m] - restX[m] - ux);
					ay += couple * weight * (y[m] - restY[m] - uy);
					ad += dentCouple * weight * (dent[m] - dent[k]);
				}
				if (pressPower > 0.001) {
					const dx = x[k] - hover.x;
					const dy = y[k] - hover.y;
					const falloff = Math.exp(-(dx * dx + dy * dy) * pressInv) * pressPower;
					ad += dentAnchor * 2.6 * pressDepth * falloff;
					ax += (anchor * 0.3 * dx + brush * hover.vx) * falloff;
					ay += (anchor * 0.3 * dy + brush * hover.vy) * falloff;
				}
				if (grip[k] > 0) {
					ax += grip[k] * (gripStiffness * (gripX[k] - x[k]) - gripDamping * vx[k]);
					ay += grip[k] * (gripStiffness * (gripY[k] - y[k]) - gripDamping * vy[k]);
				}
				vx[k] += ax * dt;
				vy[k] += ay * dt;
				dentV[k] += ad * dt;
				energy += Math.abs(vx[k]) + Math.abs(vy[k]) + Math.abs(dentV[k]) * spacing;
			}
			for (let k = 0; k < count; k++) {
				if (!active[k]) continue;
				x[k] += vx[k] * dt;
				y[k] += vy[k] * dt;
				dent[k] = clamp(dent[k] + dentV[k] * dt, -0.6, 0.85);
			}
			return energy;
		};

		const drag = () => {
			if (!pointer.dragging) return;
			// the pull eases off toward a limit, like stretching rubber
			const limit = Math.max(20, Math.min(shape.width, shape.height) * (0.08 + look.stretch * 0.32));
			const dx = pointer.x - pointer.startX;
			const dy = pointer.y - pointer.startY;
			const length = Math.hypot(dx, dy);
			const eased = length > 0 ? (limit * Math.tanh(length / limit)) / length : 0;
			for (let k = 0; k < mesh.count; k++) {
				if (mesh.grip[k] <= 0) continue;
				mesh.gripX[k] = mesh.anchorX[k] + dx * eased;
				mesh.gripY[k] = mesh.anchorY[k] + dy * eased;
			}
		};

		const grab = (px: number, py: number) => {
			const { count, x, y, grip, active } = mesh;
			const radius = look.grabRadius * 0.3;
			const inv = 1 / (2 * radius * radius);
			mesh.anchorX = new Float32Array(x);
			mesh.anchorY = new Float32Array(y);
			let total = 0;
			for (let k = 0; k < count; k++) {
				if (!active[k]) continue;
				const weight = Math.exp(-((x[k] - px) ** 2 + (y[k] - py) ** 2) * inv);
				grip[k] = weight > 0.03 ? weight : 0;
				total += grip[k];
			}
			return total > 0;
		};

		const poke = (px: number, py: number) => {
			const { count, x, y, vx, vy, dentV, active } = mesh;
			const inv = 1 / (2 * look.grabRadius * look.grabRadius);
			const strength = 9 * (0.4 + look.press);
			for (let k = 0; k < count; k++) {
				if (!active[k]) continue;
				const dx = x[k] - px;
				const dy = y[k] - py;
				const falloff = Math.exp(-(dx * dx + dy * dy) * inv) * strength;
				dentV[k] += falloff;
				vx[k] += dx * falloff;
				vy[k] += dy * falloff;
			}
		};

		/** Whether a point in the box lies on the shape as it is deformed now. */
		const onSurface = (px: number, py: number) => {
			const { cols, rows, x, y, active, spacing } = mesh;
			let best = Infinity;
			let nearest = -1;
			const range = Math.ceil(80 / spacing);
			const ci = clamp(Math.round(px / (mesh.width / Math.max(1, cols - 1))), 0, cols - 1);
			const cj = clamp(Math.round(py / (mesh.height / Math.max(1, rows - 1))), 0, rows - 1);
			for (let j = Math.max(0, cj - range); j <= Math.min(rows - 1, cj + range); j++)
				for (let i = Math.max(0, ci - range); i <= Math.min(cols - 1, ci + range); i++) {
					const k = j * cols + i;
					if (!active[k]) continue;
					const d = Math.hypot(x[k] - px, y[k] - py);
					if (d < best) [best, nearest] = [d, k];
				}
			if (nearest < 0) return false;
			return sdfAt(mesh.restX[nearest] + (px - x[nearest]), mesh.restY[nearest] + (py - y[nearest])) > -4;
		};

		const applyResize = () => {
			const width = Math.max(1, root.clientWidth);
			const height = Math.max(1, root.clientHeight);
			const ratio = Math.min(look.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(width * ratio));
			canvas.height = Math.max(1, Math.round(height * ratio));
			if (width === shape.width && height === shape.height) return;
			const first = !shape.ready && !shape.build;
			Object.assign(shape, { width, height });
			clearTimeout(resizeTimer);
			// trace right away the first time, then wait for the resize to settle
			if (first) rasterize();
			else resizeTimer = window.setTimeout(rasterize, 160);
		};

		const render = () => {
			if (look.color !== paint.key) {
				paint.key = look.color;
				paint.rgb = toRgb(look.color);
			}
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			if (!shape.ready || !mesh.indices) return;
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.bindVertexArray(vao);
			[fieldTexture, paintTexture, slopeTexture].forEach((texture, unit) => {
				gl.activeTexture(gl.TEXTURE0 + unit);
				gl.bindTexture(gl.TEXTURE_2D, texture);
			});

			if (look.shadow > 0) {
				const u = shade.uniforms;
				const drop = Math.min(mesh.width, mesh.height) * 0.035 * look.inflate;
				gl.useProgram(shade.program);
				gl.uniform2f(u.uViewport, mesh.width, mesh.height);
				gl.uniform2f(u.uOffset, drop * 0.25, drop);
				gl.uniform1i(u.uField, 0);
				gl.uniform3fv(u.uShadowColor, look.light ? [0.08, 0.08, 0.14] : [0, 0, 0]);
				gl.uniform1f(u.uShadow, look.shadow * (look.light ? 0.35 : 0.7));
				gl.uniform1f(u.uClock, clock);
				gl.uniform4fv(u.uParts, partData);
				gl.drawElements(gl.TRIANGLES, mesh.indices, mesh.indexType, 0);
			}

			const u = surface.uniforms;
			gl.useProgram(surface.program);
			gl.uniform2f(u.uViewport, mesh.width, mesh.height);
			gl.uniform2f(u.uOffset, 0, 0);
			gl.uniform1i(u.uField, 0);
			gl.uniform1i(u.uPaint, 1);
			gl.uniform1i(u.uSlope, 2);
			// the studio turns a little with the pointer: yaw, then pitch
			const [cy, sy, cp, sp] = [Math.cos(turn.x), Math.sin(turn.x), Math.cos(turn.y), Math.sin(turn.y)];
			turnMatrix.set([cy, sy * sp, -sy * cp, 0, cp, sp, sy, -cy * sp, cy * cp]);
			gl.uniformMatrix3fv(u.uTurn, false, turnMatrix);
			gl.uniform3fv(u.uColor, paint.rgb);
			gl.uniform1f(u.uPaintMix, look.src && look.imageColors ? 1 : 0);
			gl.uniform1f(u.uMaterial, look.material);
			gl.uniform1f(u.uLight, look.light ? 1 : 0);
			gl.uniform1f(u.uInflate, look.inflate);
			gl.uniform1f(u.uClock, clock);
			gl.uniform4fv(u.uParts, partData);
			gl.drawElements(gl.TRIANGLES, mesh.indices, mesh.indexType, 0);
			gl.bindVertexArray(null);
		};

		const tick = (now: number) => {
			frame = 0;
			if (resizePending) {
				resizePending = false;
				applyResize();
			}
			if (!alive || !visible || document.hidden) return;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;

			// reduced motion skips the intro
			if (still || !look.intro) clock = SETTLED;
			else if (shape.ready && clock < SETTLED) clock = clock + dt > 1.8 ? SETTLED : clock + dt;

			const pressing = shape.ready && (pointer.dragging || (pointer.inside && !pointer.down && onSurface(pointer.x, pointer.y)));
			const follow = 1 - Math.exp(-dt / 0.05);
			const nextX = hover.x + (pointer.x - hover.x) * follow;
			const nextY = hover.y + (pointer.y - hover.y) * follow;
			const blend = 1 - Math.exp(-dt / 0.04);
			hover.vx += ((nextX - hover.x) / Math.max(dt, 0.001) - hover.vx) * blend;
			hover.vy += ((nextY - hover.y) / Math.max(dt, 0.001) - hover.vy) * blend;
			hover.x = nextX;
			hover.y = nextY;
			const goal = pressing ? 1 : 0;
			hover.power += (goal - hover.power) * (1 - Math.exp(-dt / (pressing ? 0.12 : 0.25)));

			const aimX = pointer.inside && !still ? (pointer.x / Math.max(1, mesh.width) - 0.5) * 0.7 : 0;
			const aimY = pointer.inside && !still ? (pointer.y / Math.max(1, mesh.height) - 0.5) * 0.4 : 0;
			turn.vx += (28 * (aimX - turn.x) - 10 * turn.vx) * dt;
			turn.vy += (28 * (aimY - turn.y) - 10 * turn.vy) * dt;
			turn.x += turn.vx * dt;
			turn.y += turn.vy * dt;
			const turning =
				Math.abs(aimX - turn.x) > 0.0005 || Math.abs(aimY - turn.y) > 0.0005 || Math.abs(turn.vx) > 0.001 || Math.abs(turn.vy) > 0.001;

			let energy = 0;
			if (shape.ready) {
				drag();
				accumulator += dt;
				let steps = 0;
				for (; accumulator >= STEP && steps < 40; steps++, accumulator -= STEP) energy = solve(STEP);
				// too far behind: drop the backlog rather than spiral
				if (steps === 40) accumulator = 0;
				upload();
			}
			render();

			const settling =
				!shape.ready ||
				clock < SETTLED ||
				Math.abs(goal - hover.power) > 0.002 ||
				turning ||
				Math.hypot(pointer.x - hover.x, pointer.y - hover.y) > 0.1 ||
				pointer.dragging ||
				energy > 0.05 * Math.max(1, mesh.activeCount);
			if (settling) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		const wake = () => {
			if (!frame && alive && visible && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const locate = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.inside = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= rect.width && pointer.y <= rect.height;
		};

		const onMove = (event: PointerEvent) => {
			locate(event);
			wake();
		};
		const onDown = (event: PointerEvent) => {
			locate(event);
			if (!shape.ready || !onSurface(pointer.x, pointer.y)) return;
			Object.assign(pointer, { down: true, startX: pointer.x, startY: pointer.y, startTime: performance.now() });
			pointer.dragging = grab(pointer.x, pointer.y);
			root.setPointerCapture?.(event.pointerId);
			wake();
		};
		const onUp = (event: PointerEvent) => {
			if (!pointer.down) return;
			locate(event);
			const moved = Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY);
			const quick = performance.now() - pointer.startTime < 260;
			mesh.grip.fill(0);
			pointer.dragging = false;
			// a quick tap pokes instead
			if (moved < 8 && quick) poke(pointer.x, pointer.y);
			pointer.down = false;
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

		const resizer = new ResizeObserver(() => {
			resizePending = true;
			wake();
		});
		resizer.observe(root);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			last = 0;
			wake();
		});
		watcher.observe(root);
		root.addEventListener('pointerdown', onDown);
		root.addEventListener('pointerleave', onLeave);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerup', onUp);
		addEventListener('pointercancel', onUp);
		document.addEventListener('visibilitychange', onVisibility);
		resizePending = true;
		wake();

		reshape = () => {
			// nothing traced yet: the first resize traces with the new content anyway
			if (!shape.build) return;
			shape.ready = false;
			clock = look.intro && !still ? 0 : SETTLED;
			rasterize();
		};
		refresh = () => {
			if (!frame) render();
			wake();
		};

		return () => {
			alive = false;
			shape.build++;
			cancelAnimationFrame(frame);
			clearTimeout(resizeTimer);
			reshape = refresh = undefined;
			resizer.disconnect();
			watcher.disconnect();
			root.removeEventListener('pointerdown', onDown);
			root.removeEventListener('pointerleave', onLeave);
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			document.removeEventListener('visibilitychange', onVisibility);
			[restBuffer, liveBuffer, indexBuffer].forEach((buffer) => gl.deleteBuffer(buffer));
			[fieldTexture, paintTexture, slopeTexture].forEach((texture) => gl.deleteTexture(texture));
			gl.deleteVertexArray(vao);
			gl.deleteProgram(surface.program);
			gl.deleteProgram(shade.program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// trace again when the content changes
	$effect(() => {
		void [text, src, fontFamily, fontWeight];
		untrack(() => reshape?.());
	});

	// redraw with the new options
	$effect(() => {
		void look;
		untrack(() => refresh?.());
	});
</script>

<div
	bind:this={root}
	class={['elastic-mesh', className]}
	role="img"
	aria-label={look.src ? 'Logo elastis' : look.text}
	{...rest}
>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.elastic-mesh {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		touch-action: pan-y;
		user-select: none;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
