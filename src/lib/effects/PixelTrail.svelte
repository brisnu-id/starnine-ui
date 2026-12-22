<script module lang="ts">
	type TrailPoint = { x: number; y: number; age: number; force: number; vx: number; vy: number };

	// side of the canvas the trail is painted on, and of the one that records its age
	const TRAIL = 512;
	const AGE = 256;
	const SHAPES = { square: 0, circle: 1, diamond: 2 };
	const DECAYS = { fade: 0, shrink: 1, dither: 2 };

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
	const linear = (x: number) => x;

	const vertexShader = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }`;

	// each pixel reads the trail at its centre; with goo the pixels are blurred into one
	// field by an exact box-Gaussian and cut at 0.5, its gradient giving the glossy normal
	const fragmentShader = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTrail;
uniform sampler2D uImage;
uniform sampler2D uAge;
uniform vec2 uResolution;
uniform float uGridSize;
uniform float uSigma;
uniform vec3 uColor;
uniform vec3 uTrailColor;
uniform float uRamp;
uniform float uShine;
uniform float uGlow;
uniform int uShape;
uniform int uDecay;
uniform float uGap;
uniform float uSparkle;
uniform float uTime;
uniform float uHasImage;
out vec4 outColor;

const float BAYER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
const vec3 LIGHT = vec3(-0.42, 0.58, 0.7);

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float erfApprox(float x) {
  float s = sign(x);
  x = abs(x);
  float t = 1.0 / (1.0 + 0.3275911 * x);
  float y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x);
  return s * y;
}

float cellValue(ivec2 c) {
  vec2 center = (vec2(c) + 0.5) / uGridSize;
  if (center.x < 0.0 || center.y < 0.0 || center.x > 1.0 || center.y > 1.0) return 0.0;
  float t = texelFetch(uTrail, clamp(ivec2(center * 512.0), ivec2(0), ivec2(511)), 0).r;
  if (t <= 0.0) return 0.0;
  if (uSparkle > 0.0) {
    float n = hash(vec2(c) + floor(uTime * 14.0) * 7.31);
    float dim = 1.0 - t;
    if (n < uSparkle * dim * 0.35) t = max(t, 0.85);
    else if (n > 1.0 - uSparkle * dim * 0.5) t = 0.0;
  }
  if (uDecay == 2 && t * 2.2 <= (BAYER[(c.y & 3) * 4 + (c.x & 3)] + 0.5) / 16.0) return 0.0;
  return t;
}

vec3 baseColor(ivec2 owner, vec2 uv) {
  if (uHasImage > 0.5) return texelFetch(uImage, clamp(owner, ivec2(0), ivec2(textureSize(uImage, 0)) - 1), 0).rgb;
  if (uRamp > 0.5) return mix(uTrailColor, uColor, smoothstep(0.05, 0.95, texture(uAge, uv).r));
  return uColor;
}

vec3 tone(vec3 base, float strength) {
  vec3 body = mix(base * 0.55, base, smoothstep(0.3, 0.75, strength));
  return mix(body, mix(base, vec3(1.0), 0.22), smoothstep(0.85, 1.0, strength) * uShine);
}

float seams(vec2 q, float cs) {
  if (uGap <= 0.0) return 0.0;
  vec2 f = fract(q / cs);
  float border = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * cs;
  float width = max(1.0, uGap * cs * 0.5);
  return 1.0 - smoothstep(width - 0.75, width + 0.75, border);
}

vec3 shade(vec3 base, vec3 n) {
  vec3 l = normalize(LIGHT);
  vec3 h = normalize(l + vec3(0.0, 0.0, 1.0));
  float lit = dot(n, l) - l.z;
  vec3 color = base * (1.0 + lit * 0.9 * uShine);
  float spec = pow(max(dot(n, h), 0.0), 64.0) * 0.85 + pow(max(dot(n, h), 0.0), 10.0) * 0.08;
  color += spec * uShine * mix(vec3(1.0), base, 0.15) * step(0.001, 1.0 - n.z);
  return clamp(color, 0.0, 1.0);
}

void main() {
  float maxRes = max(uResolution.x, uResolution.y);
  vec2 q = gl_FragCoord.xy - 0.5 * uResolution + 0.5 * maxRes;
  vec2 uv = q / maxRes;
  float cs = maxRes / uGridSize;
  ivec2 base = ivec2(floor(q / cs));
  float alpha = 0.0;
  vec3 color = vec3(0.0);

  if (uSigma > 0.0) {
    float inv = 0.70710678 / uSigma;
    float norm = 0.39894228 / uSigma;
    float spread = 0.5 / (uSigma * uSigma);
    int reach = int(clamp(ceil(3.0 * uSigma / cs), 1.0, 3.0));
    float field = 0.0;
    vec2 grad = vec2(0.0);
    float best = -1.0;
    ivec2 owner = base;
    float wx[7];
    float gx[7];
    float wy[7];
    float gy[7];
    for (int i = 0; i < 7; i++) {
      if (abs(i - 3) > reach) continue;
      vec2 lo = vec2(base + ivec2(i - 3)) * cs - q;
      vec2 hi = lo + cs;
      wx[i] = 0.5 * (erfApprox(hi.x * inv) - erfApprox(lo.x * inv));
      wy[i] = 0.5 * (erfApprox(hi.y * inv) - erfApprox(lo.y * inv));
      gx[i] = norm * (exp(-lo.x * lo.x * spread) - exp(-hi.x * hi.x * spread));
      gy[i] = norm * (exp(-lo.y * lo.y * spread) - exp(-hi.y * hi.y * spread));
    }
    for (int j = 0; j < 7; j++) {
      if (abs(j - 3) > reach) continue;
      for (int i = 0; i < 7; i++) {
        if (abs(i - 3) > reach) continue;
        ivec2 c = base + ivec2(i - 3, j - 3);
        float t = cellValue(c);
        if (t <= 0.0) continue;
        float weight = t * wx[i] * wy[j];
        field += weight;
        grad += t * vec2(gx[i] * wy[j], wx[i] * gy[j]);
        if (weight > best) {
          best = weight;
          owner = c;
        }
      }
    }
    float edge = max(0.0263, length(grad) * 0.6);
    alpha = smoothstep(0.5 - edge, 0.5 + edge, field);
    if (alpha > 0.0) {
      vec3 n = normalize(vec3(-grad * cs * 0.55, 1.0));
      vec3 body = tone(baseColor(owner, uv), max(cellValue(base), field));
      body *= 1.0 - seams(q, cs) * 0.32;
      color = shade(body, n);
    }
  } else {
    float t = cellValue(base);
    if (t > 0.0) {
      float halfSize = 0.5 * (1.0 - uGap);
      float fade = uDecay == 0 ? t : 1.0;
      if (uDecay == 1) halfSize *= sqrt(clamp(t * 2.5, 0.0, 1.0));
      vec2 local = fract(q / cs) - 0.5;
      float d;
      vec2 dir;
      if (uShape == 1) {
        d = length(local) - halfSize;
        dir = normalize(local + 1e-5);
      } else if (uShape == 2) {
        d = (abs(local.x) + abs(local.y) - halfSize * 1.2) * 0.7071;
        dir = sign(local) * 0.7071;
      } else {
        vec2 a = abs(local) - halfSize;
        d = max(a.x, a.y);
        dir = a.x > a.y ? vec2(sign(local.x), 0.0) : vec2(0.0, sign(local.y));
      }
      alpha = clamp(0.5 - d * cs, 0.0, 1.0) * fade;
      if (alpha > 0.0) {
        float bevel = smoothstep(-0.16 * (1.0 - uGap), 0.0, d);
        vec3 n = normalize(vec3(dir * bevel * 0.9, 1.0));
        color = shade(tone(baseColor(base, uv), t), n);
      }
    }
  }

  vec4 pixel = vec4(color * alpha, alpha);
  if (uGlow > 0.0) {
    float amount = smoothstep(0.0, 0.7, texture(uTrail, uv).r) * uGlow * 0.55 * (1.0 - alpha);
    vec3 tint = uHasImage > 0.5 ? texture(uImage, uv).rgb : (uRamp > 0.5 ? mix(uTrailColor, uColor, 0.5) : uColor);
    pixel += vec4(tint * amount, amount);
  }
  if (pixel.a <= 0.002) discard;
  outColor = pixel;
}`;

	function link(gl: WebGL2RenderingContext) {
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, vertexShader],
			[gl.FRAGMENT_SHADER, fragmentShader]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';

	interface Props {
		/** Pixels across the longer side. */
		gridSize?: number;
		/** Radius of the brush, as a share of the longer side. */
		trailSize?: number;
		/** How long each part of the trail lasts, in ms. */
		maxAge?: number;
		/** In-between points that fill gaps on fast moves; higher is smoother. */
		interpolate?: number;
		/** Curve the trail swells in and fades out with. */
		easingFunction?: (x: number) => number;
		/** Melts neighbouring pixels into liquid blobs; higher strength rounds them more. */
		gooeyFilter?: { id?: string; strength?: number } | false | null;
		/** Any CSS colour. */
		color?: string;
		/** A second colour the trail shifts to as it ages. */
		trailColor?: string;
		/** Shape of each pixel when goo is off. */
		shape?: 'square' | 'circle' | 'diamond';
		/** Space between pixels, as a share of a pixel; with goo it draws seams. */
		gap?: number;
		/** How pixels disappear. */
		decay?: 'fade' | 'shrink' | 'dither';
		/** How far the trail keeps drifting in the direction of the pointer, 0 to 1. */
		flow?: number;
		/** Sags the trail down as it fades, -1 (rise) to 1. */
		gravity?: number;
		/** Makes fading pixels flicker, 0 to 1. */
		sparkle?: number;
		/** A click splashes a ring of trail out from the pointer. */
		clickBurst?: boolean;
		/** Glossy bevels, a brighter core and highlights, 0 to 1. */
		shine?: number;
		/** Soft glow around the trail, 0 to 1. */
		glow?: number;
		/** An image the trail reveals: each pixel takes the colour beneath it. */
		imageSrc?: string;
		/** Device pixel ratio to render at; defaults to the screen's, at most 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		gridSize = 40,
		trailSize = 0.1,
		maxAge = 250,
		interpolate = 5,
		easingFunction = linear,
		gooeyFilter = { strength: 2 },
		color = '#19b378',
		trailColor,
		shape = 'square',
		gap = 0.08,
		decay = 'fade',
		flow = 0,
		gravity = 0,
		sparkle = 0,
		clickBurst = false,
		shine = 0.6,
		glow = 0.4,
		imageSrc,
		dpr,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let engine: { setImage: (image: HTMLImageElement | null) => void; redraw: () => void } | undefined;

	onMount(() => {
		const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
		const program = gl && link(gl);
		const trail = document.createElement('canvas').getContext('2d');
		const age = document.createElement('canvas').getContext('2d');
		if (!gl || !program || !trail || !age) return; // no WebGL2: leave the box empty
		trail.canvas.width = trail.canvas.height = TRAIL;
		age.canvas.width = age.canvas.height = AGE;
		trail.fillRect(0, 0, TRAIL, TRAIL);

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
		const resolved = new Map<string, number[]>();
		const rgb = (value: string) => {
			if (!resolved.has(value)) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#000';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				resolved.set(value, [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((c) => c / 255));
			}
			return resolved.get(value)!;
		};

		gl.useProgram(program);
		const uniforms = new Map<string, WebGLUniformLocation | null>();
		const uniform = (name: string) => {
			if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name));
			return uniforms.get(name)!;
		};
		const vao = gl.createVertexArray();
		const buffer = gl.createBuffer();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const texture = (unit: number, name: string, filter: number) => {
			const handle = gl.createTexture();
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, handle);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
			const black = new Uint8Array([0, 0, 0, 255]);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, black);
			gl.uniform1i(uniform(name), unit);
			return handle;
		};
		const trailTexture = texture(0, 'uTrail', gl.LINEAR);
		const imageTexture = texture(1, 'uImage', gl.NEAREST);
		const ageTexture = texture(2, 'uAge', gl.LINEAR);

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		let points: TrailPoint[] = [];
		let force = 0;
		let raf = 0;
		let last = 0;
		let time = 0;
		let visible = true;
		let size = { width: 1, height: 1, ratio: 1 };
		const pointer = { x: 0, y: 0, at: 0, vx: 0, vy: 0, inside: false };
		const picture = { image: null as HTMLImageElement | null, ready: false, key: '' };

		const easing = () => easingFunction || linear;
		// reduced motion keeps the trail under the pointer but drops drifting, flicker and bursts
		const motion = (value: number) => (still.matches ? 0 : value);

		const addTouch = (x: number, y: number, vx: number, vy: number) => {
			const previous = points.at(-1);
			if (previous) {
				const dx = previous.x - x;
				const dy = previous.y - y;
				const distance = dx * dx + dy * dy;
				force = clamp(distance * 10000, 0.3, 1);
				if (interpolate) {
					const lines = Math.ceil(distance / ((Math.max(0, trailSize) * 0.5) / interpolate) ** 2);
					for (let i = 1; i < lines; i++)
						points.push({ x: previous.x - (dx / lines) * i, y: previous.y - (dy / lines) * i, age: 0, force, vx, vy });
				}
			}
			points.push({ x, y, age: 0, force, vx, vy });
		};

		const paint = (point: TrailPoint, lifespan: number, ramp: boolean) => {
			const x = point.x * TRAIL;
			const y = (1 - point.y) * TRAIL;
			// swell over the first 30% of its life, then shrink away
			const ease = easing();
			const grown = point.age < lifespan * 0.3;
			const intensity =
				ease(grown ? point.age / (lifespan * 0.3) : 1 - (point.age - lifespan * 0.3) / (lifespan * 0.7)) *
				point.force;
			const radius = Math.max(0, TRAIL * Math.max(0, trailSize) * intensity);
			const gradient = trail.createRadialGradient(x, y, radius * 0.25, x, y, radius);
			gradient.addColorStop(0, 'rgba(255, 255, 255, 0.2)');
			gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
			trail.globalCompositeOperation = 'screen';
			trail.fillStyle = gradient;
			trail.beginPath();
			trail.arc(x, y, radius, 0, Math.PI * 2);
			trail.fill();
			if (!ramp || radius <= 0) return;
			const scale = AGE / TRAIL;
			const fresh = Math.round(255 * clamp(1 - point.age / lifespan, 0, 1));
			const glaze = age.createRadialGradient(x * scale, y * scale, 0, x * scale, y * scale, radius * scale);
			glaze.addColorStop(0, `rgb(${fresh}, ${fresh}, ${fresh})`);
			glaze.addColorStop(0.75, `rgb(${fresh}, ${fresh}, ${fresh})`);
			glaze.addColorStop(1, 'rgba(0, 0, 0, 0)');
			age.globalCompositeOperation = 'lighten';
			age.fillStyle = glaze;
			age.beginPath();
			age.arc(x * scale, y * scale, radius * scale, 0, Math.PI * 2);
			age.fill();
		};

		const update = (delta: number) => {
			const lifespan = Math.max(1, maxAge);
			const ramp = Boolean(trailColor);
			trail.globalCompositeOperation = 'source-over';
			trail.fillStyle = 'black';
			trail.fillRect(0, 0, TRAIL, TRAIL);
			if (ramp) {
				age.globalCompositeOperation = 'source-over';
				age.fillStyle = 'black';
				age.fillRect(0, 0, AGE, AGE);
			}
			for (const point of points) point.age += delta * 1000;
			points = points.filter((point) => point.age <= lifespan);
			if (!points.length) force = 0;
			const fall = clamp(motion(gravity), -1, 1);
			if (motion(flow) > 0 || fall !== 0) {
				const drag = Math.exp(-3 * delta);
				for (const point of points) {
					point.vx *= drag;
					point.vy = point.vy * drag - fall * 1.6 * delta;
					point.x += point.vx * delta;
					point.y += point.vy * delta;
				}
			}
			for (const point of points) paint(point, lifespan, ramp);
		};

		// sample the image once per pixel, cropped like background-size: cover
		const uploadImage = () => {
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, imageTexture);
			const { image } = picture;
			picture.ready = false;
			if (!image) return;
			const cells = Math.max(1, Math.round(gridSize));
			const sample = document.createElement('canvas').getContext('2d');
			if (!sample) return;
			sample.canvas.width = sample.canvas.height = cells;
			const scale = Math.max(size.width / image.naturalWidth, size.height / image.naturalHeight);
			const side = Math.max(size.width, size.height) / scale;
			sample.imageSmoothingQuality = 'high';
			sample.drawImage(
				image,
				(image.naturalWidth - side) / 2,
				(image.naturalHeight - side) / 2,
				side,
				side,
				0,
				0,
				cells,
				cells
			);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sample.canvas);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			picture.ready = true;
			picture.key = `${cells}|${size.width}|${size.height}`;
		};

		const resize = () => {
			const ratio = dpr ?? Math.min(devicePixelRatio || 1, 2);
			size = { width: Math.max(1, container.clientWidth), height: Math.max(1, container.clientHeight), ratio };
			const width = Math.max(1, Math.floor(size.width * ratio));
			const height = Math.max(1, Math.floor(size.height * ratio));
			if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
			const key = `${Math.max(1, Math.round(gridSize))}|${size.width}|${size.height}`;
			if (picture.image && picture.key !== key) uploadImage();
		};

		const draw = () => {
			const ramp = Boolean(trailColor);
			const base = rgb(color);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, trailTexture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, trail.canvas);
			if (ramp) {
				gl.activeTexture(gl.TEXTURE2);
				gl.bindTexture(gl.TEXTURE_2D, ageTexture);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, age.canvas);
			}
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			gl.uniform2f(uniform('uResolution'), size.width * size.ratio, size.height * size.ratio);
			gl.uniform1f(uniform('uGridSize'), Math.max(1, gridSize));
			gl.uniform3fv(uniform('uColor'), base);
			gl.uniform3fv(uniform('uTrailColor'), ramp ? rgb(trailColor!) : base);
			gl.uniform1f(uniform('uRamp'), ramp ? 1 : 0);
			gl.uniform1f(uniform('uSigma'), (gooeyFilter ? Math.max(0, gooeyFilter.strength ?? 2) : 0) * size.ratio);
			gl.uniform1f(uniform('uShine'), clamp(shine, 0, 1));
			gl.uniform1f(uniform('uGlow'), clamp(glow, 0, 1));
			gl.uniform1i(uniform('uShape'), SHAPES[shape] ?? 0);
			gl.uniform1i(uniform('uDecay'), DECAYS[decay] ?? 0);
			gl.uniform1f(uniform('uGap'), clamp(gap, 0, 0.9));
			gl.uniform1f(uniform('uSparkle'), clamp(motion(sparkle), 0, 1));
			gl.uniform1f(uniform('uTime'), time);
			gl.uniform1f(uniform('uHasImage'), picture.ready ? 1 : 0);
			gl.bindVertexArray(vao);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		};

		const frame = (now: number) => {
			raf = 0;
			const delta = last ? (now - last) / 1000 : 1 / 60;
			last = now;
			time += delta;
			resize();
			update(delta);
			draw();
			((window as any).__dbg ??= []).push([Math.round(now), points.length, Math.round(points[0]?.age ?? -1), canvas.width, canvas.height, gl.getError()]);
			// sleep once the trail has gone
			if (points.length && visible) raf = requestAnimationFrame(frame);
			else last = 0;
		};
		const wake = () => {
			if (!raf && visible) raf = requestAnimationFrame(frame);
		};

		/** Pointer position in a square that covers the box, y up. */
		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			const side = Math.max(rect.width, rect.height);
			return {
				x: (x - rect.width / 2) / side + 0.5,
				y: (rect.height / 2 - y) / side + 0.5,
				inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height
			};
		};

		const onMove = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			const now = performance.now();
			if (inside) {
				const elapsed = Math.max(0.008, (now - pointer.at) / 1000);
				pointer.vx = pointer.inside ? pointer.vx + ((x - pointer.x) / elapsed - pointer.vx) * 0.5 : 0;
				pointer.vy = pointer.inside ? pointer.vy + ((y - pointer.y) / elapsed - pointer.vy) * 0.5 : 0;
				const carry = clamp(motion(flow), 0, 1) * 0.3;
				addTouch(x, y, pointer.vx * carry, pointer.vy * carry);
				wake();
			}
			Object.assign(pointer, { x, y, at: now, inside });
		};

		const onDown = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (!inside || !clickBurst || still.matches) return;
			for (let k = 0; k < 14; k++) {
				const angle = (k / 14) * Math.PI * 2 + Math.random() * 0.3;
				const speed = 0.35 + Math.random() * 0.25;
				points.push({ x, y, age: 0, force: 1, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
			}
			wake();
		};

		const onLeave = () => (pointer.inside = false);

		const resizer = new ResizeObserver(() => {
			resize();
			draw();
		});
		resizer.observe(container);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			wake();
		});
		watcher.observe(container);
		const onLost = (event: Event) => {
			event.preventDefault();
			cancelAnimationFrame(raf);
			visible = false;
		};
		canvas.addEventListener('webglcontextlost', onLost);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('blur', onLeave);
		document.documentElement.addEventListener('pointerleave', onLeave);

		engine = {
			setImage: (image) => {
				picture.image = image;
				uploadImage();
				draw();
			},
			redraw: () => {
				resize();
				draw();
			}
		};

		return () => {
			cancelAnimationFrame(raf);
			resizer.disconnect();
			watcher.disconnect();
			canvas.removeEventListener('webglcontextlost', onLost);
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('blur', onLeave);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			engine = undefined;
			[trailTexture, imageTexture, ageTexture].forEach((handle) => gl.deleteTexture(handle));
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	$effect(() => {
		const src = imageSrc;
		if (!src) {
			engine?.setImage(null);
			return;
		}
		let current = true;
		const image = new Image();
		image.crossOrigin = 'anonymous';
		image.decoding = 'async';
		image.onload = () => current && engine?.setImage(image);
		image.onerror = () => current && engine?.setImage(null);
		image.src = src;
		return () => (current = false);
	});

	// show a change right away, even when the trail is idle
	$effect(() => {
		void [gridSize, color, trailColor, gooeyFilter, shape, gap, decay, shine, glow, dpr];
		engine?.redraw();
	});
</script>

<div bind:this={container} class={['pixel-trail', className]} {style}>
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	.pixel-trail {
		position: relative;
		z-index: 1;
		width: 100%;
		height: 100%;
		overflow: hidden;
		pointer-events: none;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
