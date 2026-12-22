<script module lang="ts">
	export type GlassSurfaceChannel = 'R' | 'G' | 'B';
	export type GlassSurfaceRenderer = 'auto' | 'svg' | 'webgl';
	export type GlassSurfaceBackdrop = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;
	export type GlassSurfaceBackdropSource =
		| { current: GlassSurfaceBackdrop | null | undefined }
		| GlassSurfaceBackdrop
		| null;
	export type GlassSurfaceBlendMode =
		| 'normal'
		| 'multiply'
		| 'screen'
		| 'overlay'
		| 'darken'
		| 'lighten'
		| 'color-dodge'
		| 'color-burn'
		| 'hard-light'
		| 'soft-light'
		| 'difference'
		| 'exclusion'
		| 'hue'
		| 'saturation'
		| 'color'
		| 'luminosity'
		| 'plus-darker'
		| 'plus-lighter';

	interface Box {
		x: number;
		y: number;
		width: number;
		height: number;
	}

	/** A shape image turned into a signed distance field (negative outside, positive inside). */
	interface Trace {
		box: Box;
		depth: Float32Array;
		w: number;
		h: number;
		ratio: number;
		/** Mask for a thin rim and for a soft inner glow, as data URLs. */
		line: string;
		glow: string;
	}

	interface CachedTrace extends Trace {
		image: HTMLImageElement;
		width: number;
		height: number;
	}

	type ShapeArt =
		| { src: string; box: Box; line: string; glow: string; failed?: false }
		| { src: string; failed: true };

	/** What the WebGL pass needs, read again on every frame. */
	interface Refraction {
		backdrop: GlassSurfaceBackdropSource | undefined;
		mapUrl: string;
		displace: number;
		saturation: number;
		scale: [number, number, number];
		channels: [GlassSurfaceChannel, GlassSurfaceChannel];
	}

	const far = 1e20;
	const channelIndex = { R: 0, G: 1, B: 2 };

	const vertexSource = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	// samples the backdrop through the displacement map, once per colour channel
	const fragmentSource = `#version 300 es
precision highp float;
uniform sampler2D uBackdrop;
uniform sampler2D uMap;
uniform vec2 uCanvas;
uniform vec2 uSize;
uniform vec2 uOrigin;
uniform vec2 uStep;
uniform vec3 uScale;
uniform ivec2 uChannel;
uniform float uSpread;
uniform float uLod;
uniform float uSaturation;
out vec4 outColor;

vec4 bend(vec2 p) {
  vec4 map = texture(uMap, clamp(p / uSize, 0.0, 1.0));
  vec2 shift = vec2(map[uChannel.x], map[uChannel.y]) - 0.5;
  vec2 base = uOrigin + p * uStep;
  vec4 red = textureLod(uBackdrop, base + shift * uScale.r * uStep, uLod);
  vec4 green = textureLod(uBackdrop, base + shift * uScale.g * uStep, uLod);
  vec4 blue = textureLod(uBackdrop, base + shift * uScale.b * uStep, uLod);
  return vec4(red.r, green.g, blue.b, (red.a + green.a + blue.a) / 3.0);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uCanvas * uSize;
  vec4 color = vec4(0.0);
  if (uSpread < 0.05) {
    color = bend(p);
  } else {
    float total = 0.0;
    for (int j = -2; j <= 2; j++) {
      for (int i = -2; i <= 2; i++) {
        vec2 offset = vec2(float(i), float(j)) * uSpread * 0.8;
        float weight = exp(-dot(offset, offset) / (2.0 * uSpread * uSpread));
        color += bend(p + offset) * weight;
        total += weight;
      }
    }
    color /= total;
  }
  vec3 rgb = color.a > 0.0 ? color.rgb / color.a : vec3(0.0);
  float s = uSaturation;
  mat3 tone = mat3(
    0.213 + 0.787 * s, 0.213 - 0.213 * s, 0.213 - 0.213 * s,
    0.715 - 0.715 * s, 0.715 + 0.285 * s, 0.715 - 0.715 * s,
    0.072 - 0.072 * s, 0.072 - 0.072 * s, 0.072 + 0.928 * s
  );
  rgb = clamp(tone * rgb, 0.0, 1.0);
  outColor = vec4(rgb * color.a, color.a);
}`;

	function compileProgram(gl: WebGL2RenderingContext) {
		const build = (type: number, source: string) => {
			const shader = gl.createShader(type);
			if (!shader) return null;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
			gl.deleteShader(shader);
			return null;
		};
		const vertex = build(gl.VERTEX_SHADER, vertexSource);
		const fragment = build(gl.FRAGMENT_SHADER, fragmentSource);
		const program = gl.createProgram();
		if (!vertex || !fragment || !program) return null;
		gl.attachShader(program, vertex);
		gl.attachShader(program, fragment);
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		gl.deleteShader(vertex);
		gl.deleteShader(fragment);
		if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
		gl.deleteProgram(program);
		return null;
	}

	function resolveBackdrop(source: GlassSurfaceBackdropSource | undefined) {
		if (typeof window === 'undefined' || !source) return null;
		const node: unknown = 'current' in source ? source.current : source;
		return node instanceof HTMLImageElement ||
			node instanceof HTMLVideoElement ||
			node instanceof HTMLCanvasElement
			? node
			: null;
	}

	function sourceSize(node: GlassSurfaceBackdrop): [number, number] {
		if (node instanceof HTMLImageElement) return [node.naturalWidth, node.naturalHeight];
		if (node instanceof HTMLVideoElement) return [node.videoWidth, node.videoHeight];
		return [node.width, node.height];
	}

	const placeAxis = (value: string | undefined, free: number) => {
		if (!value) return free / 2;
		if (value.endsWith('%')) return (parseFloat(value) / 100) * free;
		const px = parseFloat(value);
		return Number.isFinite(px) ? px : free / 2;
	};

	/** The rectangle, in viewport px, that the backdrop's pixels actually cover (object-fit aware). */
	function contentBox(node: GlassSurfaceBackdrop): Box {
		const rect = node.getBoundingClientRect();
		const [naturalWidth, naturalHeight] = sourceSize(node);
		const style = getComputedStyle(node);
		const fit = style.objectFit || 'fill';
		if (!naturalWidth || !naturalHeight || fit === 'fill')
			return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
		const contain = Math.min(rect.width / naturalWidth, rect.height / naturalHeight);
		const cover = Math.max(rect.width / naturalWidth, rect.height / naturalHeight);
		const scale =
			fit === 'cover' ? cover : fit === 'contain' ? contain : fit === 'none' ? 1 : Math.min(1, contain);
		const width = naturalWidth * scale;
		const height = naturalHeight * scale;
		const [px, py] = (style.objectPosition || '50% 50%').split(' ');
		return {
			x: rect.left + placeAxis(px, rect.width - width),
			y: rect.top + placeAxis(py ?? px, rect.height - height),
			width,
			height
		};
	}

	// Felzenszwalb-Huttenlocher squared distance transform, one line at a time
	function distanceLine(f: Float64Array, d: Float64Array, v: Int32Array, z: Float64Array, n: number) {
		let k = 0;
		v[0] = 0;
		z[0] = -far;
		z[1] = far;
		for (let q = 1; q < n; q++) {
			let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
			while (s <= z[k]) {
				k--;
				s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
			}
			k++;
			v[k] = q;
			z[k] = s;
			z[k + 1] = far;
		}
		k = 0;
		for (let q = 0; q < n; q++) {
			while (z[k + 1] < q) k++;
			d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
		}
	}

	function distanceGrid(grid: Float32Array, w: number, h: number) {
		const n = Math.max(w, h);
		const f = new Float64Array(n);
		const d = new Float64Array(n);
		const v = new Int32Array(n);
		const z = new Float64Array(n + 1);
		for (let x = 0; x < w; x++) {
			for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
			distanceLine(f, d, v, z, h);
			for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
		}
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
			distanceLine(f, d, v, z, w);
			for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
		}
	}

	// running-sum box blur along one row or column
	function blurLine(src: Float32Array, dst: Float32Array, offset: number, stride: number, n: number, r: number) {
		const scale = 1 / (2 * r + 1);
		let sum = src[offset] * (r + 1);
		for (let i = 1; i <= r; i++) sum += src[offset + Math.min(i, n - 1) * stride];
		for (let i = 0; i < n; i++) {
			dst[offset + i * stride] = sum * scale;
			sum += src[offset + Math.min(i + r + 1, n - 1) * stride] - src[offset + Math.max(i - r, 0) * stride];
		}
	}

	// three box-blur passes approximate a gaussian
	function blurGrid(grid: Float32Array, w: number, h: number, r: number) {
		const tmp = new Float32Array(w * h);
		for (let pass = 0; pass < 3; pass++) {
			for (let y = 0; y < h; y++) blurLine(grid, tmp, y * w, 1, w, r);
			for (let x = 0; x < w; x++) blurLine(tmp, grid, x, w, h, r);
		}
	}

	/** A smooth 0 to 1 step (a sigmoid close to the normal CDF). */
	const settle = (x: number) => 1 / (1 + Math.exp(-1.702 * x));

	function paint(w: number, h: number, fill: (data: Uint8ClampedArray) => void) {
		const canvas = document.createElement('canvas');
		canvas.width = w;
		canvas.height = h;
		const context = canvas.getContext('2d')!;
		const image = context.createImageData(w, h);
		fill(image.data);
		context.putImageData(image, 0, 0);
		return canvas.toDataURL();
	}

	/** An opaque-white image whose alpha follows the distance field through a falloff. */
	const shade = (depth: Float32Array, w: number, h: number, falloff: (t: number) => number) =>
		paint(w, h, (data) => {
			data.fill(255);
			for (let i = 0; i < w * h; i++) data[i * 4 + 3] = 255 * (1 - falloff(depth[i]));
		});

	function traceShape(image: HTMLImageElement, width: number, height: number, ratio: number): Trace {
		const naturalWidth = image.naturalWidth || width;
		const naturalHeight = image.naturalHeight || height;
		const fit = Math.min(width / naturalWidth, height / naturalHeight);
		const box = {
			x: (width - naturalWidth * fit) / 2,
			y: (height - naturalHeight * fit) / 2,
			width: naturalWidth * fit,
			height: naturalHeight * fit
		};
		const w = Math.max(2, Math.round(width * ratio));
		const h = Math.max(2, Math.round(height * ratio));
		const canvas = document.createElement('canvas');
		canvas.width = w;
		canvas.height = h;
		const context = canvas.getContext('2d', { willReadFrequently: true })!;
		context.drawImage(image, box.x * ratio, box.y * ratio, box.width * ratio, box.height * ratio);
		const pixels = context.getImageData(0, 0, w, h).data;
		const outside = new Float32Array(w * h);
		const inside = new Float32Array(w * h);
		for (let i = 0; i < w * h; i++) {
			const edge = 0.5 - pixels[i * 4 + 3] / 255;
			outside[i] = edge >= 0.5 ? far : Math.max(edge, 0) ** 2;
			inside[i] = edge <= -0.5 ? far : Math.min(edge, 0) ** 2;
		}
		distanceGrid(outside, w, h);
		distanceGrid(inside, w, h);
		const depth = new Float32Array(w * h);
		for (let i = 0; i < w * h; i++) depth[i] = (Math.sqrt(inside[i]) - Math.sqrt(outside[i])) / ratio;
		return {
			box,
			depth,
			w,
			h,
			ratio,
			line: shade(depth, w, h, (t) => settle(t - 1)),
			glow: shade(depth, w, h, (t) => settle((t - 4) / 5))
		};
	}

	/** A displacement map for the traced shape: the bevel pushes pixels along the field's gradient. */
	function bendShape(trace: Trace, edge: number, softness: number, calm: number, level: number) {
		const { depth, w, h, ratio } = trace;
		const reach = edge + softness * 2;
		const field = new Float32Array(w * h);
		for (let i = 0; i < w * h; i++) field[i] = Math.min(Math.max(depth[i], -6), reach);
		blurGrid(field, w, h, Math.max(1, Math.round(Math.max(1.5, softness * 0.35) * ratio)));
		return paint(w, h, (data) => {
			for (let y = 0; y < h; y++)
				for (let x = 0; x < w; x++) {
					const i = y * w + x;
					const dx = field[i + (x < w - 1 ? 1 : 0)] - field[i - (x > 0 ? 1 : 0)];
					const dy = field[i + (y < h - 1 ? w : 0)] - field[i - (y > 0 ? w : 0)];
					// deep inside, the surface goes flat and just takes the base level
					const flat = calm * settle((depth[i] - edge) / softness);
					const bend = (1 - flat) * ratio * 0.25;
					const shift = flat * (level - 0.5);
					data[i * 4] = 255 * (0.5 + dx * bend + shift);
					data[i * 4 + 1] = 255 * (0.5 + dy * bend + shift);
					data[i * 4 + 2] = 255 * (0.5 + shift);
					data[i * 4 + 3] = 255;
				}
		});
	}

	/** The default displacement map: red and blue ramps along the edges, a soft pane in the middle. */
	function bevelMap(
		width: number,
		height: number,
		o: { radius: number; borderWidth: number; blur: number; brightness: number; opacity: number; blend: string }
	) {
		const edge = Math.min(width, height) * (o.borderWidth * 0.5);
		const svg = `
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="red" x1="100%" y1="0%" x2="0%" y2="0%">
            <stop offset="0%" stop-color="#0000"/>
            <stop offset="100%" stop-color="red"/>
          </linearGradient>
          <linearGradient id="blue" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#0000"/>
            <stop offset="100%" stop-color="blue"/>
          </linearGradient>
          <filter id="soft" filterUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" color-interpolation-filters="sRGB">
            <feGaussianBlur stdDeviation="${o.blur}" />
          </filter>
        </defs>
        <rect x="0" y="0" width="${width}" height="${height}" fill="black"></rect>
        <rect x="0" y="0" width="${width}" height="${height}" rx="${o.radius}" fill="url(#red)" />
        <rect x="0" y="0" width="${width}" height="${height}" rx="${o.radius}" fill="url(#blue)" style="mix-blend-mode: ${o.blend}" />
        <rect x="${edge}" y="${edge}" width="${width - edge * 2}" height="${height - edge * 2}" rx="${o.radius}" fill="hsl(0 0% ${o.brightness}% / ${o.opacity})" filter="url(#soft)" />
      </svg>
    `;
		return `data:image/svg+xml,${encodeURIComponent(svg)}`;
	}

	/** Chromium is the only engine that accepts an SVG filter as a backdrop-filter. */
	function supportsBackdropSvg(filterId: string) {
		const webkit = /Safari/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent);
		if (webkit || /Firefox/.test(navigator.userAgent)) return false;
		const probe = document.createElement('div');
		probe.style.backdropFilter = `url(#${filterId})`;
		return probe.style.backdropFilter !== '';
	}

	/**
	 * Draws the refracted backdrop into the canvas: the backdrop element is uploaded as a
	 * texture and sampled through the displacement map, per colour channel.
	 * Returns a cleanup, or undefined when WebGL 2 is not available (after calling fail).
	 */
	function startRefraction(
		canvas: HTMLCanvasElement,
		element: HTMLElement,
		read: () => Refraction,
		fail: () => void
	) {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		const program = gl ? compileProgram(gl) : null;
		if (!gl || !program) return fail();

		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (const name of [
			'uBackdrop',
			'uMap',
			'uCanvas',
			'uSize',
			'uOrigin',
			'uStep',
			'uScale',
			'uChannel',
			'uSpread',
			'uLod',
			'uSaturation'
		])
			uniforms[name] = gl.getUniformLocation(program, name);

		const vao = gl.createVertexArray();
		const buffer = gl.createBuffer();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

		const makeTexture = () => {
			const texture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			return texture;
		};
		const backdropTexture = makeTexture();
		const mapTexture = makeTexture();
		const mapCanvas = document.createElement('canvas');
		const mapContext = mapCanvas.getContext('2d');

		const picture = { node: null as GlassSurfaceBackdrop | null, key: '', width: 0, height: 0, mipmapped: false, ready: false };
		const map = { url: '', ready: false };
		let frame = 0;
		let visible = true;
		// signature of the last drawn frame; an identical one is skipped
		let drawn = '';

		const loadMap = (url: string) => {
			map.url = url;
			const image = new Image();
			image.onload = () => {
				if (map.url !== url || !mapContext) return;
				const ratio = Math.min(2, window.devicePixelRatio || 1);
				mapCanvas.width = Math.max(1, Math.round(element.offsetWidth * ratio));
				mapCanvas.height = Math.max(1, Math.round(element.offsetHeight * ratio));
				mapContext.clearRect(0, 0, mapCanvas.width, mapCanvas.height);
				mapContext.drawImage(image, 0, 0, mapCanvas.width, mapCanvas.height);
				gl.bindTexture(gl.TEXTURE_2D, mapTexture);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mapCanvas);
				map.ready = true;
				drawn = '';
			};
			image.src = url;
		};

		const upload = (node: GlassSurfaceBackdrop) => {
			// stills get mipmaps so a blur can sample a coarser level; video and canvas change every frame
			const still = node instanceof HTMLImageElement;
			gl.bindTexture(gl.TEXTURE_2D, backdropTexture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, node);
			if (still) gl.generateMipmap(gl.TEXTURE_2D);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, still ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
			[picture.width, picture.height] = sourceSize(node);
			picture.mipmapped = still;
			picture.ready = true;
		};

		const tick = () => {
			frame = 0;
			if (!visible || document.hidden) return;
			frame = requestAnimationFrame(tick);

			const input = read();
			if (input.mapUrl && input.mapUrl !== map.url) loadMap(input.mapUrl);
			const node = resolveBackdrop(input.backdrop);
			if (!node) return;

			let key = '';
			if (node instanceof HTMLImageElement) key = node.complete && node.naturalWidth ? node.currentSrc || node.src : '';
			else if (node instanceof HTMLVideoElement)
				key = node.readyState >= 2 ? `${node.currentSrc}|${node.currentTime}` : '';
			else key = `${node.width}x${node.height}|${performance.now()}`;
			if (key && (node !== picture.node || key !== picture.key)) {
				try {
					upload(node);
				} catch {
					// a cross-origin backdrop cannot be read back: fall back to the CSS renderers
					return fail();
				}
				picture.node = node;
				picture.key = key;
				drawn = '';
			}
			if (!picture.ready || !map.ready) return;

			const layoutWidth = element.offsetWidth;
			const layoutHeight = element.offsetHeight;
			if (!layoutWidth || !layoutHeight) return;
			const box = element.getBoundingClientRect();
			const content = contentBox(node);
			if (!content.width || !content.height) return;
			const ratio = Math.min(2, window.devicePixelRatio || 1);
			const width = Math.max(1, Math.round(layoutWidth * ratio));
			const height = Math.max(1, Math.round(layoutHeight * ratio));
			const signature = [
				box.left,
				box.top,
				box.width,
				box.height,
				content.x,
				content.y,
				content.width,
				content.height,
				width,
				height,
				picture.key,
				map.url,
				input.displace,
				input.saturation,
				input.scale,
				input.channels
			].join('|');
			if (signature === drawn) return;
			drawn = signature;

			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			}
			const scaleX = box.width / layoutWidth;
			const scaleY = box.height / layoutHeight;
			const texelsPerPixel = (picture.width / content.width) * (scaleX / ratio);
			const spreadTexels = (picture.width / content.width) * scaleX * Math.max(0, input.displace);
			const lod = picture.mipmapped
				? Math.max(0, Math.log2(Math.max(texelsPerPixel, spreadTexels * 0.5, 0.000001)))
				: 0;
			gl.viewport(0, 0, width, height);
			gl.useProgram(program);
			gl.bindVertexArray(vao);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, backdropTexture);
			gl.uniform1i(uniforms.uBackdrop, 0);
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, mapTexture);
			gl.uniform1i(uniforms.uMap, 1);
			gl.uniform2f(uniforms.uCanvas, width, height);
			gl.uniform2f(uniforms.uSize, layoutWidth, layoutHeight);
			gl.uniform2f(uniforms.uOrigin, (box.left - content.x) / content.width, (box.top - content.y) / content.height);
			gl.uniform2f(uniforms.uStep, scaleX / content.width, scaleY / content.height);
			gl.uniform3f(uniforms.uScale, ...input.scale);
			gl.uniform2i(uniforms.uChannel, channelIndex[input.channels[0]] ?? 0, channelIndex[input.channels[1]] ?? 1);
			gl.uniform1f(uniforms.uSpread, Math.max(0, input.displace));
			gl.uniform1f(uniforms.uLod, lod);
			gl.uniform1f(uniforms.uSaturation, input.saturation);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const wake = () => {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		};
		const onLost = (event: Event) => {
			event.preventDefault();
			fail();
		};
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			wake();
		});
		intersection.observe(element);
		document.addEventListener('visibilitychange', wake);
		canvas.addEventListener('webglcontextlost', onLost);
		wake();

		return () => {
			cancelAnimationFrame(frame);
			intersection.disconnect();
			document.removeEventListener('visibilitychange', wake);
			canvas.removeEventListener('webglcontextlost', onLost);
			gl.deleteTexture(backdropTexture);
			gl.deleteTexture(mapTexture);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		children?: Snippet;
		/** In px, or any CSS length. */
		width?: number | string;
		height?: number | string;
		/** In px. */
		borderRadius?: number;
		/** Width of the bevel as a share of the shorter side, 0 to 1. */
		borderWidth?: number;
		/** Lightness of the flat pane in the displacement map, 0 to 100. */
		brightness?: number;
		/** Alpha of the flat pane in the displacement map, 0 to 1. */
		opacity?: number;
		/** Softness of the bevel's inner edge, in px. */
		blur?: number;
		/** Blur of the refracted image, in px. */
		displace?: number;
		/** Tint laid over the glass, 0 to 1. */
		backgroundOpacity?: number;
		saturation?: number;
		/** Refraction strength in px; negative bends inward. */
		distortionScale?: number;
		/** Extra refraction per colour channel, in px; the spread gives the colour fringe. */
		redOffset?: number;
		greenOffset?: number;
		blueOffset?: number;
		/** Which channel of the displacement map moves pixels along x and y. */
		xChannel?: GlassSurfaceChannel;
		yChannel?: GlassSurfaceChannel;
		/** How the two ramps of the displacement map combine. */
		mixBlendMode?: GlassSurfaceBlendMode;
		/** Off gives plain frosted glass. */
		refraction?: boolean;
		/** Auto uses an SVG filter where supported, WebGL when a backdrop is given, else frosted glass. */
		renderer?: GlassSurfaceRenderer;
		/** The element behind the glass; WebGL refracts this one. */
		backdrop?: GlassSurfaceBackdropSource;
		/** URL of an image whose alpha becomes the outline of the glass. */
		shape?: string;
		class?: string;
		style?: string;
	}

	let {
		children,
		width = 200,
		height = 80,
		borderRadius = 20,
		borderWidth = 0.07,
		brightness = 50,
		opacity = 0.93,
		blur = 11,
		displace = 0,
		backgroundOpacity = 0,
		saturation = 1,
		distortionScale = -180,
		redOffset = 0,
		greenOffset = 10,
		blueOffset = 20,
		xChannel = 'R',
		yChannel = 'G',
		mixBlendMode = 'difference',
		refraction = true,
		renderer = 'auto',
		backdrop,
		shape,
		class: className,
		style
	}: Props = $props();

	const uid = $props.id();
	const filterId = `glass-filter-${uid}`;

	let root = $state<HTMLDivElement>();
	let canvas = $state<HTMLCanvasElement>();
	let size = $state.raw({ width: 0, height: 0 });
	let checked = $state(false);
	let svgSupported = $state(false);
	let blurSupported = $state(true);
	let webglFailed = $state(false);
	let loaded = $state.raw<{ src: string; image: HTMLImageElement | null }>({ src: '', image: null });
	let art = $state.raw<ShapeArt | null>(null);
	// displacement map traced from `shape`; empty means the default bevel map
	let shapeMap = $state('');
	let cache: CachedTrace | null = null;

	const mapUrl = $derived(
		shapeMap ||
			bevelMap(size.width || 400, size.height || 200, {
				radius: borderRadius,
				borderWidth,
				blur,
				brightness,
				opacity,
				blend: mixBlendMode
			})
	);
	const shapeImage = $derived(shape && loaded.src === shape ? loaded.image : null);
	const outline = $derived(shape && art && art.src === shape && !art.failed ? art : null);
	const awaitingShape = $derived(Boolean(shape) && art?.src !== shape);

	const webgl = $derived(
		checked &&
			refraction &&
			Boolean(backdrop) &&
			!webglFailed &&
			(renderer === 'webgl' || (renderer === 'auto' && !svgSupported))
	);
	const mode = $derived(webgl ? 'webgl' : svgSupported && refraction ? 'svg' : 'frosted');

	// one displacement per colour channel; the offsets pull the three images apart
	const channels = $derived([
		{ name: 'red', offset: redOffset, keep: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0' },
		{ name: 'green', offset: greenOffset, keep: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0' },
		{ name: 'blue', offset: blueOffset, keep: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0' }
	]);

	$effect(() => {
		svgSupported = supportsBackdropSvg(filterId);
		blurSupported = CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
		checked = true;
	});

	$effect(() => {
		const element = root;
		if (!element) return;
		const observer = new ResizeObserver(
			() => (size = { width: element.offsetWidth, height: element.offsetHeight })
		);
		observer.observe(element);
		return () => observer.disconnect();
	});

	$effect(() => {
		const src = shape;
		if (!src) return;
		let alive = true;
		const image = new Image();
		image.crossOrigin = 'anonymous';
		image.decoding = 'async';
		image.onload = () => alive && (loaded = { src, image });
		image.onerror = () => alive && (loaded = { src, image: null });
		image.src = src;
		return () => {
			alive = false;
		};
	});

	// trace the shape again whenever the image, the box or the bevel settings change
	$effect(() => {
		const image = shapeImage;
		const { width: w, height: h } = size;
		const edge = Math.min(w, h) * borderWidth * 0.5;
		const softness = Math.max(blur, 0.5);
		const flat = opacity;
		const level = brightness / 100;
		// a failed load changes `loaded` but not `shapeImage`, and still has to settle `art`
		void loaded;
		untrack(() => {
			let map = '';
			let current: CachedTrace | null = null;
			if (image && w && h) {
				// keep the field small enough to stay cheap on large surfaces
				const ratio = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(400000 / (w * h)));
				current = cache;
				try {
					if (!current || current.image !== image || current.width !== w || current.height !== h || current.ratio !== ratio) {
						current = { image, width: w, height: h, ...traceShape(image, w, h, ratio) };
						cache = current;
					}
					map = bendShape(current, edge, softness, flat, level);
				} catch {
					current = null;
					cache = null;
				}
			}
			shapeMap = map;
			if (shape && current) art = { src: shape, box: current.box, line: current.line, glow: current.glow };
			else if (shape && loaded.src === shape) art = { src: shape, failed: true };
		});
	});

	$effect(() => {
		if (!webgl) return;
		const surface = canvas;
		const element = root;
		if (!surface || !element) return;
		return untrack(() =>
			startRefraction(
				surface,
				element,
				() => ({
					backdrop,
					mapUrl,
					displace,
					saturation,
					scale: [distortionScale + redOffset, distortionScale + greenOffset, distortionScale + blueOffset],
					channels: [xChannel, yChannel]
				}),
				() => (webglFailed = true)
			)
		);
	});

	const length = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);
</script>

<div
	bind:this={root}
	class={['glass-surface', className]}
	data-mode={mode}
	data-shape={outline ? 'cutout' : awaitingShape ? 'pending' : undefined}
	data-flat={!blurSupported || undefined}
	{style}
	style:width={length(width)}
	style:height={length(height)}
	style:border-radius={outline ? '0' : `${borderRadius}px`}
	style:--gs-tint={backgroundOpacity}
	style:--gs-saturation={saturation}
	style:--gs-shape={outline
		? `url("${outline.src.replace(/"/g, '%22').replace(/[\n\r]+/g, ' ')}") ${outline.box.x}px ${outline.box.y}px / ${outline.box.width}px ${outline.box.height}px no-repeat`
		: undefined}
	style:backdrop-filter={mode === 'svg' ? `url(#${filterId}) saturate(${saturation})` : undefined}
>
	<svg class="defs" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
		<defs>
			<filter id={filterId} color-interpolation-filters="sRGB" x="0%" y="0%" width="100%" height="100%">
				<feImage href={mapUrl} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="map" />
				{#each channels as channel (channel.name)}
					<feDisplacementMap
						in="SourceGraphic"
						in2="map"
						scale={distortionScale + channel.offset}
						xChannelSelector={xChannel}
						yChannelSelector={yChannel}
						result="{channel.name}-moved"
					/>
					<feColorMatrix in="{channel.name}-moved" type="matrix" values={channel.keep} result={channel.name} />
				{/each}
				<feBlend in="red" in2="green" mode="screen" result="rg" />
				<feBlend in="rg" in2="blue" mode="screen" result="output" />
				<feGaussianBlur in="output" stdDeviation={displace} />
			</filter>
		</defs>
	</svg>

	{#if mode === 'webgl'}
		<canvas bind:this={canvas} class="refraction" aria-hidden="true"></canvas>
		<span class="layer tint" aria-hidden="true"></span>
	{:else if mode === 'frosted'}
		<span class="layer sheen" aria-hidden="true"></span>
		{#if !outline}<span class="layer rim" aria-hidden="true"></span>{/if}
	{/if}
	{#if outline}
		<span class="layer glow" style:--gs-mask="url({outline.glow})" aria-hidden="true"></span>
		<span class="layer line" style:--gs-mask="url({outline.line})" aria-hidden="true"></span>
	{/if}

	<div class="content">
		{@render children?.()}
	</div>
</div>

<style>
	.glass-surface {
		--gs-line: light-dark(
			color-mix(in oklch, black, transparent 85%),
			color-mix(in oklch, white, transparent 65%)
		);
		--gs-glow: light-dark(
			color-mix(in oklch, black, transparent 90%),
			color-mix(in oklch, white, transparent 85%)
		);

		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		overflow: hidden;
		transition: opacity 260ms ease-out;
	}
	.glass-surface:focus-visible {
		outline: 2px solid var(--nu-brand-500, #19b378);
		outline-offset: 2px;
	}

	/* the three renderers differ in how the pane is filled and shadowed */
	.glass-surface[data-mode='webgl'] {
		box-shadow:
			0 4px 16px rgb(17 17 26 / 0.05),
			0 8px 24px rgb(17 17 26 / 0.05),
			0 16px 56px rgb(17 17 26 / 0.05);
	}
	.glass-surface[data-mode='svg'] {
		background: light-dark(
			hsl(0 0% 100% / var(--gs-tint)),
			hsl(0 0% 0% / var(--gs-tint))
		);
		box-shadow:
			0 0 2px 1px light-dark(color-mix(in oklch, black, transparent 85%), color-mix(in oklch, white, transparent 65%)) inset,
			0 0 10px 4px light-dark(color-mix(in oklch, black, transparent 90%), color-mix(in oklch, white, transparent 85%)) inset,
			0 4px 16px rgb(17 17 26 / 0.05),
			0 8px 24px rgb(17 17 26 / 0.05),
			0 16px 56px rgb(17 17 26 / 0.05),
			0 4px 16px rgb(17 17 26 / 0.05) inset,
			0 8px 24px rgb(17 17 26 / 0.05) inset,
			0 16px 56px rgb(17 17 26 / 0.05) inset;
	}
	.glass-surface[data-mode='frosted'] {
		--gs-line: light-dark(
			color-mix(in oklch, black, transparent 88%),
			color-mix(in oklch, white, transparent 72%)
		);
		--gs-glow: light-dark(
			color-mix(in oklch, white, transparent 72%),
			color-mix(in oklch, white, transparent 90%)
		);

		background: light-dark(
			hsl(0 0% 100% / calc(0.12 + var(--gs-tint) * 0.5)),
			hsl(0 0% 100% / calc(0.04 + var(--gs-tint) * 0.3))
		);
		-webkit-backdrop-filter: blur(12px) saturate(calc(var(--gs-saturation) * 1.4)) brightness(1.04);
		backdrop-filter: blur(12px) saturate(calc(var(--gs-saturation) * 1.4)) brightness(1.04);
		box-shadow:
			inset 0 1px 0 0 light-dark(hsl(0 0% 100% / 0.85), hsl(0 0% 100% / 0.3)),
			inset 0 -1px 0 0 light-dark(hsl(0 0% 100% / 0.35), hsl(0 0% 100% / 0.08)),
			0 0 2px 1px light-dark(color-mix(in oklch, black, transparent 88%), color-mix(in oklch, white, transparent 72%)) inset,
			0 0 12px 3px light-dark(color-mix(in oklch, white, transparent 72%), color-mix(in oklch, white, transparent 90%)) inset,
			0 4px 16px rgb(17 17 26 / 0.06),
			0 8px 24px rgb(17 17 26 / 0.06),
			0 16px 56px rgb(17 17 26 / 0.06);
	}
	/* no backdrop-filter at all: a more opaque pane stands in for the blur */
	.glass-surface[data-mode='frosted'][data-flat] {
		background: light-dark(hsl(0 0% 100% / 0.72), hsl(0 0% 12% / 0.72));
	}
	/* a traced shape is cut out of the pane, so the rectangle's own shadow must go */
	.glass-surface[data-shape='cutout'] {
		box-shadow: none;
		-webkit-mask: var(--gs-shape);
		mask: var(--gs-shape);
	}
	.glass-surface[data-shape='pending'] {
		opacity: 0;
		transition: none;
	}

	/* holds the SVG filter; it must exist in the DOM but never show */
	.defs {
		position: absolute;
		inset: 0;
		z-index: -1;
		width: 100%;
		height: 100%;
		opacity: 0;
		pointer-events: none;
	}
	.refraction,
	.layer {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		pointer-events: none;
	}
	.refraction {
		width: 100%;
		height: 100%;
	}
	.tint {
		background: light-dark(hsl(0 0% 100% / var(--gs-tint)), hsl(0 0% 0% / var(--gs-tint)));
		box-shadow:
			0 0 2px 1px light-dark(color-mix(in oklch, black, transparent 85%), color-mix(in oklch, white, transparent 65%)) inset,
			0 0 10px 4px light-dark(color-mix(in oklch, black, transparent 90%), color-mix(in oklch, white, transparent 85%)) inset,
			0 4px 16px rgb(17 17 26 / 0.05) inset,
			0 8px 24px rgb(17 17 26 / 0.05) inset,
			0 16px 56px rgb(17 17 26 / 0.05) inset;
	}
	[data-shape='cutout'] .tint {
		box-shadow: none;
	}
	.sheen {
		background: linear-gradient(
			135deg,
			light-dark(hsl(0 0% 100% / 0.42), hsl(0 0% 100% / 0.14)) 0%,
			transparent 42%,
			transparent 64%,
			light-dark(hsl(0 0% 100% / 0.18), hsl(0 0% 100% / 0.05)) 100%
		);
	}
	/* a gradient hairline around the pane: the gradient shows only in the 3px ring */
	.rim {
		padding: 3px;
		background: linear-gradient(
			150deg,
			light-dark(hsl(0 0% 100% / 0.7), hsl(0 0% 100% / 0.34)),
			light-dark(hsl(0 0% 100% / 0.1), hsl(0 0% 100% / 0.03)) 45%,
			light-dark(hsl(0 0% 100% / 0.08), hsl(0 0% 100% / 0.02)) 60%,
			light-dark(hsl(0 0% 100% / 0.42), hsl(0 0% 100% / 0.18))
		);
		-webkit-mask:
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		-webkit-mask-composite: xor;
		mask:
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		mask-composite: exclude;
	}
	.glow,
	.line {
		border-radius: 0;
		-webkit-mask-image: var(--gs-mask);
		mask-image: var(--gs-mask);
		-webkit-mask-size: 100% 100%;
		mask-size: 100% 100%;
	}
	.glow {
		background: var(--gs-glow);
	}
	.line {
		background: var(--gs-line);
	}

	.content {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		padding: 8px;
		border-radius: inherit;
	}
</style>
