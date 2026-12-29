<script module lang="ts">
	import type { Snippet } from 'svelte';

	export interface FolderItem {
		title?: string;
		description?: string;
		image?: string;
		alt?: string;
		content?: Snippet | string;
	}

	/** An object gets a page, a string or number is a page title, a snippet is the page itself. */
	export type FolderEntry = FolderItem | string | number | Snippet;

	type Matrix = number[];
	type Rgb = number[];
	/** What the folder is doing: open, taking a page, leaning towards the pointer, or shut. */
	type Phase = 'open' | 'receive' | 'peek' | 'rest';

	interface Geometry {
		book: boolean;
		scale: number;
		w: number;
		h: number;
		/** Height of the tab above the body. */
		tabH: number;
		/** Corner radius. */
		r: number;
		/** Width of the sloped edge on each side of the tab. */
		shoulder: number;
		/** Radii of the body corners, clockwise from the top left. */
		corners: number[];
		tabW: number;
		tabX: number;
		/** Where the front panel starts, measured from the top of the tab. */
		frontTop: number;
		frontH: number;
		/** Size of a page. */
		docW: number;
		docH: number;
	}

	interface Slot {
		x: number;
		y: number;
		z: number;
		r: number;
		ry: number;
		s: number;
	}

	interface Rect {
		x: number;
		y: number;
		width: number;
		height: number;
	}

	interface Bounds {
		left: number;
		top: number;
		right: number;
		bottom: number;
	}

	interface Spring {
		value: number;
		velocity: number;
	}

	/** Everything the glass shader needs for one frame. */
	interface GlassPane {
		matrix: Matrix;
		width: number;
		height: number;
		radii: number[];
		spine: number;
		bleed: number;
		morph: number;
		insideTop: number[];
		insideBottom: number[];
		tabRatio: number;
		gutter: number[];
		bevel: number;
		strength: number;
		split: number;
		lens: number;
		frost: number;
		tint: number[];
		haze: number;
		dim: number;
		glint: number;
		shine: number;
		light: number[];
	}

	interface Scene {
		dpr: number;
		depth: number;
		origin: number[];
		view: Rect;
		layers: { key: string; matrix: Matrix; width: number; height: number; alpha: number }[];
		glass: GlassPane;
	}

	interface GlassRenderer {
		upload: (key: string, source: HTMLCanvasElement) => void;
		prune: (keys: Set<string>) => void;
		render: (scene: Scene) => void;
		dispose: () => void;
	}

	const TAU = Math.PI * 2;
	/** Longest step of the spring integrator, in seconds. */
	const STEP = 1 / 240;
	const MAX_ITEMS = 6;
	const defaultItems: FolderEntry[] = [
		{ title: 'Panduan merek' },
		{ title: 'Rencana peluncuran' },
		{ title: 'Moodboard' }
	];

	// how the pages sit when the folder is shut or leaning, and how they scatter when open
	const PILE_TURN = [0.5, -1.1, 1.5, -0.7, 1.2, -1.6];
	const BOOK_REST = [
		{ x: 0.14, y: -0.004, r: 1.4 },
		{ x: 0.115, y: 0.008, r: -1.1 },
		{ x: 0.09, y: 0, r: 0.6 }
	];
	const BOOK_PEEK = [
		{ x: 0.27, y: -0.016, r: 4.5 },
		{ x: 0.2, y: 0.014, r: 1.2 },
		{ x: 0.14, y: 0, r: -1.2 }
	];
	const FLAP_REST = [
		{ x: 0.16, rise: 0, r: 3 },
		{ x: -0.17, rise: 0.05, r: -3.5 },
		{ x: 0, rise: 0.1, r: 0.5 },
		{ x: 0.25, rise: 0.08, r: 5 },
		{ x: -0.25, rise: 0.09, r: -5.5 },
		{ x: 0.08, rise: 0.12, r: 1.5 }
	];
	const SPREAD_TURN = [4, -5, 3, -6, 5, -3];
	const SPREAD_DROP = [0.03, -0.04, 0.05, -0.02, 0.04, -0.05];
	const DROP_TURN = [-6, 4, -3, 7, -5, 3];
	// angle of the front panel per phase, in degrees
	const BOOK_ANGLES: Record<Phase, number> = { open: -180, receive: -24, peek: -13, rest: 0 };
	const FLAP_ANGLES: Record<Phase, number> = { open: -64, receive: -30, peek: -15, rest: 0 };
	const LAYERS = { out: 50, drag: 80, focus: 90 };
	/** Shadow and focus colours per theme; the theme names the surface the folder sits on. */
	const TONES = {
		dark: { ground: 'rgb(0 0 0 / 0.42)', groundSoft: 'rgb(0 0 0 / 0.26)', focus: '#ffffff' },
		light: { ground: 'rgb(10 10 10 / 0.16)', groundSoft: 'rgb(10 10 10 / 0.1)', focus: '#0a0a0a' }
	};

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	// ---- colour ----

	/** Resolves any CSS colour to RGB through a canvas; an unreadable colour becomes the brand green. */
	const parseColor = (() => {
		let context: CanvasRenderingContext2D | null = null;
		const cache = new Map<string, Rgb>();
		return (value: string): Rgb => {
			const cached = cache.get(value);
			if (cached) return cached;
			let rgb: Rgb = [25, 179, 120];
			if (typeof document !== 'undefined') {
				context ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
				if (context) {
					context.clearRect(0, 0, 1, 1);
					context.fillStyle = '#19b378';
					context.fillStyle = value;
					context.fillRect(0, 0, 1, 1);
					rgb = Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
				}
			}
			cache.set(value, rgb);
			return rgb;
		};
	})();

	const mixRgb = (rgb: Rgb, target: Rgb, amount: number): Rgb =>
		rgb.map((channel, i) => Math.round(channel + (target[i] - channel) * amount));
	const rgbString = (rgb: Rgb) => `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
	const luma = (rgb: Rgb) => (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;

	// ---- 4x4 column-major matrices ----

	const multiply = (a: Matrix, b: Matrix): Matrix => {
		const out: Matrix = new Array(16);
		for (let col = 0; col < 4; col++) {
			for (let row = 0; row < 4; row++) {
				out[col * 4 + row] =
					a[row] * b[col * 4] +
					a[4 + row] * b[col * 4 + 1] +
					a[8 + row] * b[col * 4 + 2] +
					a[12 + row] * b[col * 4 + 3];
			}
		}
		return out;
	};
	const chain = (...list: Matrix[]) => list.reduce(multiply);
	const move = (x: number, y: number, z = 0): Matrix => [
		1,
		0,
		0,
		0,
		0,
		1,
		0,
		0,
		0,
		0,
		1,
		0,
		x,
		y,
		z,
		1
	];
	const stretch = (x: number, y: number): Matrix => [
		x,
		0,
		0,
		0,
		0,
		y,
		0,
		0,
		0,
		0,
		1,
		0,
		0,
		0,
		0,
		1
	];
	const turn = (axis: 'x' | 'y' | 'z', degrees: number): Matrix => {
		const radians = (degrees * Math.PI) / 180;
		const c = Math.cos(radians);
		const s = Math.sin(radians);
		if (axis === 'x') return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
		if (axis === 'y') return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
		return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
	};
	const toCss = (m: Matrix) =>
		`matrix3d(${m.map((v) => (Math.abs(v) < 1e-7 ? 0 : Number(v.toFixed(6)))).join(', ')})`;

	// ---- shape ----

	function measureFolder(
		book: boolean,
		scale: number,
		labelWidth: number,
		hasLabel: boolean,
		tabPosition: string
	): Geometry {
		const w = (book ? 180 : 224) * scale;
		const h = (book ? 232 : 176) * scale;
		const tabH = 20 * scale;
		const r = 12 * scale;
		const shoulder = tabH * 0.75;
		const frontTop = book ? tabH : tabH + h * 0.3;
		const corners = book ? [0, r, r, 0] : [r, r, r, r];
		const maxTab = w - corners[0] - corners[1] - shoulder * 2 - 10 * scale;
		const tabW = clamp(
			hasLabel ? labelWidth + 14 * scale + shoulder : w * 0.34,
			Math.min(w * 0.3, maxTab),
			maxTab
		);
		const tabX =
			tabPosition === 'left'
				? corners[0] + 5 * scale + shoulder
				: tabPosition === 'center'
					? (w - tabW) / 2
					: w - corners[1] - 5 * scale - shoulder - tabW;
		const docW = book ? w * 0.8 : w * 0.54;
		return {
			book,
			scale,
			w,
			h,
			tabH,
			r,
			shoulder,
			corners,
			tabW,
			tabX,
			frontTop,
			frontH: tabH + h - frontTop,
			docW,
			docH: docW * (book ? 1.28 : 1.22)
		};
	}

	/** The outline of the back panel, tab included, as SVG path data. */
	function backPath(g: Geometry) {
		const { w, h, tabX, tabW, tabH, shoulder } = g;
		const [tl, tr, br, bl] = g.corners;
		const top = tabH;
		const bottom = tabH + h;
		return [
			`M 0 ${top + tl}`,
			`Q 0 ${top} ${tl} ${top}`,
			`L ${tabX - shoulder} ${top}`,
			`C ${tabX} ${top} ${tabX} 0 ${tabX + shoulder} 0`,
			`L ${tabX + tabW - shoulder} 0`,
			`C ${tabX + tabW} 0 ${tabX + tabW} ${top} ${tabX + tabW + shoulder} ${top}`,
			`L ${w - tr} ${top}`,
			`Q ${w} ${top} ${w} ${top + tr}`,
			`L ${w} ${bottom - br}`,
			`Q ${w} ${bottom} ${w - br} ${bottom}`,
			`L ${bl} ${bottom}`,
			`Q 0 ${bottom} 0 ${bottom - bl}`,
			'Z'
		].join(' ');
	}

	// ---- glass: a small WebGL2 renderer that refracts the pages behind the front panel ----

	// the layers and the pane are quads in folder space; the vertex shader applies the
	// 3D model matrix and the same perspective the CSS layers use
	const VERTEX = `#version 300 es
		layout(location = 0) in vec2 aCorner;
		uniform mat4 uModel;
		uniform vec2 uSize;
		uniform float uDepth;
		uniform vec2 uOrigin;
		uniform vec4 uView;
		uniform float uBleed;
		out vec2 vLocal;
		out vec2 vUv;
		void main() {
			vLocal = aCorner * (uSize + vec2(uBleed, 0.0)) - vec2(uBleed, 0.0);
			vUv = aCorner;
			vec4 q = uModel * vec4(vLocal, 0.0, 1.0);
			float w = 1.0 - q.z / uDepth;
			vec2 p = q.xy - uOrigin + (uOrigin - uView.xy) * w;
			vec2 clip = p / uView.zw * 2.0 - w;
			gl_Position = vec4(clip.x, -clip.y, 0.0, w);
		}`;

	const PAINT = `#version 300 es
		precision highp float;
		in vec2 vUv;
		uniform sampler2D uImage;
		uniform float uAlpha;
		out vec4 outColor;
		void main() {
			outColor = texture(uImage, vUv) * uAlpha;
		}`;

	const SCREEN = `#version 300 es
		layout(location = 0) in vec2 aCorner;
		out vec2 vUv;
		void main() {
			vUv = aCorner;
			gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0);
		}`;

	// one axis of a gaussian blur; run twice for the frosted look
	const BLUR = `#version 300 es
		precision highp float;
		in vec2 vUv;
		uniform sampler2D uImage;
		uniform vec2 uStep;
		uniform float uSigma;
		out vec4 outColor;
		void main() {
			float spacing = max(1.0, uSigma * 2.5 / 24.0);
			int reach = int(min(ceil(uSigma * 2.5 / spacing), 24.0));
			vec4 sum = texture(uImage, vUv);
			float total = 1.0;
			for (int i = 1; i <= 24; i++) {
				if (i > reach) break;
				float x = float(i) * spacing;
				float weight = exp(-0.5 * x * x / (uSigma * uSigma));
				sum += (texture(uImage, vUv + uStep * x) + texture(uImage, vUv - uStep * x)) * weight;
				total += 2.0 * weight;
			}
			outColor = sum / total;
		}`;

	const GLASS = `#version 300 es
		precision highp float;
		in vec2 vLocal;
		uniform mat4 uModel;
		uniform vec2 uSize;
		uniform float uDepth;
		uniform vec2 uOrigin;
		uniform vec4 uView;
		uniform sampler2D uBehind;
		uniform vec4 uRadii;
		uniform float uSpine;
		uniform float uLens;
		uniform float uMorph;
		uniform vec3 uInsideTop;
		uniform vec3 uInsideBottom;
		uniform float uTabRatio;
		uniform vec2 uGutter;
		uniform float uBevel;
		uniform float uStrength;
		uniform float uSplit;
		uniform vec4 uTint;
		uniform float uHaze;
		uniform float uDim;
		uniform float uGlint;
		uniform float uShine;
		uniform vec2 uLight;
		out vec4 outColor;

		float box(vec2 p, vec2 b, vec4 r) {
			float k = p.x > 0.0 ? (p.y > 0.0 ? r.z : r.y) : (p.y > 0.0 ? r.w : r.x);
			vec2 q = abs(p) - b + k;
			return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - k;
		}

		float shape(vec2 p) {
			vec2 halfSize = vec2(uSize.x + uSpine, uSize.y) * 0.5;
			return box(p - vec2(uSize.x - halfSize.x, halfSize.y), halfSize, uRadii);
		}

		vec2 locate(vec2 p) {
			vec4 q = uModel * vec4(p, 0.0, 1.0);
			float w = 1.0 - q.z / uDepth;
			vec2 s = uOrigin + (q.xy - uOrigin) / w;
			vec2 uv = (s - uView.xy) / uView.zw;
			return vec2(uv.x, 1.0 - uv.y);
		}

		void main() {
			float d = shape(vLocal);
			float aa = max(fwidth(d), 1e-3);
			float cover = clamp(0.5 - d / aa, 0.0, 1.0);
			if (cover <= 0.0) discard;
			float e = 0.5;
			vec2 n = vec2(
				shape(vLocal + vec2(e, 0.0)) - shape(vLocal - vec2(e, 0.0)),
				shape(vLocal + vec2(0.0, e)) - shape(vLocal - vec2(0.0, e))
			);
			n /= max(length(n), 1e-5);
			float inside = max(0.0, -d);
			float t = 1.0 - clamp(inside / uBevel, 0.0, 1.0);
			vec2 bend = -n * pow(t, 2.0) * uStrength + (uSize * 0.5 - vLocal) * uLens;
			vec2 p = vLocal + bend;
			vec2 uv = locate(p);
			mat2 jac = mat2(locate(p + vec2(1.0, 0.0)) - uv, locate(p + vec2(0.0, 1.0)) - uv);
			vec4 seen = texture(uBehind, uv);
			if (uSplit > 0.0) {
				vec2 split = jac * (bend * uSplit);
				seen.r = texture(uBehind, uv + split).r;
				seen.b = texture(uBehind, uv - split).b;
			}
			vec4 color = vec4(uTint.rgb, 1.0) * uTint.a + seen * (1.0 - uTint.a);
			color.rgb = mix(color.rgb, vec3(color.a), uHaze + uGlint);
			color.rgb *= 1.0 - uDim;
			float band = 0.0;
			if (uMorph > 0.0) {
				band = (1.0 - smoothstep(0.0, uSize.x * 0.75, vLocal.x)) * uMorph;
				vec3 solid = mix(uInsideTop, uInsideBottom, uTabRatio + vLocal.y / uSize.y * (1.0 - uTabRatio));
				color = mix(color, vec4(solid, 1.0), band);
			}
			if (uGutter.y > 0.0) color.rgb *= 1.0 - uGutter.y * (1.0 - smoothstep(0.0, uGutter.x, vLocal.x));
			float facing = dot(n, uLight);
			float edge = clamp(inside / aa, 0.0, 1.0);
			vec2 span = vLocal / uSize;
			float across = uLight.x > 0.0 ? 1.0 - span.x : span.x;
			float sheen = smoothstep(0.85, 0.0, across * 0.55 + span.y) * 0.07 * uShine * (1.0 - band);
			float light = (max(facing, 0.0) * 0.85 + max(-facing, 0.0) * 0.28) * t * t * t * uShine + sheen;
			light += exp(-inside / 0.9) * (0.16 + 0.3 * max(facing, 0.0)) * uShine;
			float shade = max(-facing, 0.0) * t * t * 0.22 * (1.0 - band);
			color = color * (1.0 - shade) + vec4(0.0, 0.0, 0.0, shade);
			light = clamp(light * edge * (1.0 - band), 0.0, 1.0);
			color = color * (1.0 - light) + vec4(light);
			outColor = color * cover;
		}`;

	interface ShaderProgram {
		program: WebGLProgram;
		uniforms: Record<string, WebGLUniformLocation | null>;
	}

	function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	function linkProgram(
		gl: WebGL2RenderingContext,
		vertexSource: string,
		fragmentSource: string,
		uniformNames: string[]
	): ShaderProgram | null {
		const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
		const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
		const program = gl.createProgram();
		if (!vertex || !fragment || !program) return null;
		gl.attachShader(program, vertex);
		gl.attachShader(program, fragment);
		gl.linkProgram(program);
		gl.deleteShader(vertex);
		gl.deleteShader(fragment);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: ShaderProgram['uniforms'] = {};
		for (const name of uniformNames) uniforms[name] = gl.getUniformLocation(program, name);
		return { program, uniforms };
	}

	const PLACEMENT_UNIFORMS = ['uModel', 'uSize', 'uDepth', 'uOrigin', 'uView', 'uBleed'];
	const GLASS_UNIFORMS = [
		'uBehind',
		'uRadii',
		'uSpine',
		'uLens',
		'uMorph',
		'uInsideTop',
		'uInsideBottom',
		'uTabRatio',
		'uGutter',
		'uBevel',
		'uStrength',
		'uSplit',
		'uTint',
		'uHaze',
		'uDim',
		'uGlint',
		'uShine',
		'uLight'
	];

	/**
	 * Paints the page layers into an offscreen target, blurs a copy of it, then draws the
	 * front panel with that copy refracted through it. Null when WebGL2 or a shader is missing.
	 */
	function createGlassRenderer(canvas: HTMLCanvasElement): GlassRenderer | null {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: true
		});
		if (!gl) return null;
		const paint = linkProgram(gl, VERTEX, PAINT, [...PLACEMENT_UNIFORMS, 'uImage', 'uAlpha']);
		const blur = linkProgram(gl, SCREEN, BLUR, ['uImage', 'uStep', 'uSigma']);
		const glass = linkProgram(gl, VERTEX, GLASS, [...PLACEMENT_UNIFORMS, ...GLASS_UNIFORMS]);
		if (!paint || !blur || !glass) return null;

		const vao = gl.createVertexArray();
		const buffer = gl.createBuffer();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const setSampling = () => {
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		};

		// the sharp scene, then the two passes of the blur
		const targets = [0, 1, 2].map(() => ({
			texture: gl.createTexture(),
			frame: gl.createFramebuffer()
		}));
		const size = { width: 0, height: 0 };
		const textures = new Map<string, WebGLTexture>();

		const setPlacement = (program: ShaderProgram, scene: Scene) => {
			gl.uniform1f(program.uniforms.uDepth, scene.depth);
			gl.uniform2f(program.uniforms.uOrigin, scene.origin[0], scene.origin[1]);
			gl.uniform4f(
				program.uniforms.uView,
				scene.view.x,
				scene.view.y,
				scene.view.width,
				scene.view.height
			);
		};

		const resize = (width: number, height: number) => {
			if (canvas.width !== width) canvas.width = width;
			if (canvas.height !== height) canvas.height = height;
			if (size.width === width && size.height === height) return;
			size.width = width;
			size.height = height;
			for (const target of targets) {
				gl.bindTexture(gl.TEXTURE_2D, target.texture);
				gl.texImage2D(
					gl.TEXTURE_2D,
					0,
					gl.RGBA8,
					width,
					height,
					0,
					gl.RGBA,
					gl.UNSIGNED_BYTE,
					null
				);
				setSampling();
				gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
				gl.framebufferTexture2D(
					gl.FRAMEBUFFER,
					gl.COLOR_ATTACHMENT0,
					gl.TEXTURE_2D,
					target.texture,
					0
				);
			}
		};

		const blurPass = (
			from: (typeof targets)[number],
			to: (typeof targets)[number],
			x: number,
			y: number,
			sigma: number
		) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.bindTexture(gl.TEXTURE_2D, from.texture);
			gl.uniform2f(blur.uniforms.uStep, x, y);
			gl.uniform1f(blur.uniforms.uSigma, sigma);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		};

		return {
			upload(key, source) {
				let texture = textures.get(key);
				if (!texture) {
					texture = gl.createTexture();
					textures.set(key, texture);
				}
				gl.bindTexture(gl.TEXTURE_2D, texture);
				gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
				setSampling();
			},
			prune(keys) {
				for (const [key, texture] of textures) {
					if (keys.has(key)) continue;
					gl.deleteTexture(texture);
					textures.delete(key);
				}
			},
			render(scene) {
				if (gl.isContextLost()) return;
				const width = Math.max(1, Math.round(scene.view.width * scene.dpr));
				const height = Math.max(1, Math.round(scene.view.height * scene.dpr));
				resize(width, height);
				const [sharp, half, soft] = targets;
				gl.bindVertexArray(vao);
				gl.activeTexture(gl.TEXTURE0);
				gl.viewport(0, 0, width, height);
				gl.clearColor(0, 0, 0, 0);

				// 1. every layer, back to front, into the sharp target
				gl.enable(gl.BLEND);
				gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
				gl.bindFramebuffer(gl.FRAMEBUFFER, sharp.frame);
				gl.clear(gl.COLOR_BUFFER_BIT);
				gl.useProgram(paint.program);
				setPlacement(paint, scene);
				gl.uniform1i(paint.uniforms.uImage, 0);
				gl.uniform1f(paint.uniforms.uBleed, 0);
				for (const layer of scene.layers) {
					const texture = textures.get(layer.key);
					if (!texture) continue;
					gl.bindTexture(gl.TEXTURE_2D, texture);
					gl.uniformMatrix4fv(paint.uniforms.uModel, false, layer.matrix);
					gl.uniform2f(paint.uniforms.uSize, layer.width, layer.height);
					gl.uniform1f(paint.uniforms.uAlpha, layer.alpha);
					gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
				}

				// 2. frost: blur horizontally, then vertically
				const pane = scene.glass;
				const sigma = pane.frost * scene.dpr;
				let behind = sharp;
				if (sigma > 0.35) {
					gl.disable(gl.BLEND);
					gl.useProgram(blur.program);
					gl.uniform1i(blur.uniforms.uImage, 0);
					blurPass(sharp, half, 1 / width, 0, sigma);
					blurPass(half, soft, 0, 1 / height, sigma);
					gl.enable(gl.BLEND);
					behind = soft;
				}

				// 3. the glass panel on screen
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);
				gl.clear(gl.COLOR_BUFFER_BIT);
				const u = glass.uniforms;
				gl.useProgram(glass.program);
				setPlacement(glass, scene);
				gl.bindTexture(gl.TEXTURE_2D, behind.texture);
				gl.uniform1i(u.uBehind, 0);
				gl.uniformMatrix4fv(u.uModel, false, pane.matrix);
				gl.uniform2f(u.uSize, pane.width, pane.height);
				gl.uniform1f(u.uBleed, pane.bleed);
				gl.uniform4fv(u.uRadii, pane.radii);
				gl.uniform1f(u.uSpine, pane.spine);
				gl.uniform1f(u.uLens, pane.lens);
				gl.uniform1f(u.uMorph, pane.morph);
				gl.uniform3fv(u.uInsideTop, pane.insideTop);
				gl.uniform3fv(u.uInsideBottom, pane.insideBottom);
				gl.uniform1f(u.uTabRatio, pane.tabRatio);
				gl.uniform2fv(u.uGutter, pane.gutter);
				gl.uniform1f(u.uBevel, pane.bevel);
				gl.uniform1f(u.uStrength, pane.strength);
				gl.uniform1f(u.uSplit, pane.split);
				gl.uniform4fv(u.uTint, pane.tint);
				gl.uniform1f(u.uHaze, pane.haze);
				gl.uniform1f(u.uDim, pane.dim);
				gl.uniform1f(u.uGlint, pane.glint);
				gl.uniform1f(u.uShine, pane.shine);
				gl.uniform2fv(u.uLight, pane.light);
				gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			},
			dispose() {
				textures.forEach((texture) => gl.deleteTexture(texture));
				textures.clear();
				for (const target of targets) {
					gl.deleteTexture(target.texture);
					gl.deleteFramebuffer(target.frame);
				}
				gl.deleteBuffer(buffer);
				gl.deleteVertexArray(vao);
				gl.deleteProgram(paint.program);
				gl.deleteProgram(blur.program);
				gl.deleteProgram(glass.program);
				gl.getExtension('WEBGL_lose_context')?.loseContext();
			}
		};
	}

	// ---- turning DOM pages into textures for the glass renderer ----

	function roundedRect(
		ctx: CanvasRenderingContext2D,
		x: number,
		y: number,
		width: number,
		height: number,
		radius: number
	) {
		const r = Math.max(0, Math.min(radius, width / 2, height / 2));
		ctx.beginPath();
		ctx.moveTo(x + r, y);
		ctx.arcTo(x + width, y, x + width, y + height, r);
		ctx.arcTo(x + width, y + height, x, y + height, r);
		ctx.arcTo(x, y + height, x, y, r);
		ctx.arcTo(x, y, x + width, y, r);
		ctx.closePath();
	}

	/** Position of `element` inside `root`, summed up the offset parents. */
	function offsetWithin(element: HTMLElement, root: HTMLElement): [number, number] | null {
		let x = 0;
		let y = 0;
		let node: HTMLElement | null = element;
		while (node && node !== root) {
			x += node.offsetLeft;
			y += node.offsetTop;
			node = node.offsetParent as HTMLElement | null;
		}
		return node === root ? [x, y] : null;
	}

	const isClear = (color: string) =>
		!color || color === 'transparent' || /rgba?\([^)]*[,/]\s*0\s*\)$/.test(color);

	/** Draws the text nodes of `element`, wrapped or ellipsised the way its style says. */
	function drawText(
		ctx: CanvasRenderingContext2D,
		element: Element,
		x: number,
		y: number,
		width: number,
		style: CSSStyleDeclaration
	) {
		const text = Array.from(element.childNodes)
			.filter((node) => node.nodeType === Node.TEXT_NODE)
			.map((node) => node.textContent)
			.join('')
			.trim();
		if (!text) return;
		const size = parseFloat(style.fontSize) || 12;
		const lineHeight = parseFloat(style.lineHeight) || size * 1.2;
		const padLeft = parseFloat(style.paddingLeft) || 0;
		const left = x + padLeft;
		const top = y + (parseFloat(style.paddingTop) || 0);
		const room = width - padLeft - (parseFloat(style.paddingRight) || 0);
		ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
		ctx.fillStyle = style.color;
		ctx.textBaseline = 'middle';
		if (style.whiteSpace === 'nowrap') {
			let line = text;
			if (ctx.measureText(line).width > room) {
				while (line.length > 1 && ctx.measureText(`${line}…`).width > room)
					line = line.slice(0, -1);
				line = `${line.trimEnd()}…`;
			}
			ctx.fillText(line, left, top + lineHeight / 2);
			return;
		}
		let line = '';
		let row = 0;
		for (const word of text.split(/\s+/)) {
			const next = line ? `${line} ${word}` : word;
			if (line && ctx.measureText(next).width > room) {
				ctx.fillText(line, left, top + lineHeight * (row + 0.5));
				row += 1;
				line = word;
			} else {
				line = next;
			}
		}
		if (line) ctx.fillText(line, left, top + lineHeight * (row + 0.5));
	}

	/**
	 * Paints a page (backgrounds, images, text) onto a canvas. Images that have not loaded yet
	 * come back in `pending`, so the caller can paint again when they arrive.
	 */
	function rasterize(node: HTMLElement, dpr: number, skipImages: boolean) {
		const width = Math.max(1, node.offsetWidth);
		const height = Math.max(1, node.offsetHeight);
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(width * dpr));
		canvas.height = Math.max(1, Math.round(height * dpr));
		const pending: HTMLImageElement[] = [];
		const ctx = canvas.getContext('2d');
		if (!ctx) return { canvas, pending };
		ctx.scale(dpr, dpr);
		const paint = (element: HTMLElement, x: number, y: number) => {
			const style = getComputedStyle(element);
			if (style.display === 'none' || style.visibility === 'hidden') return;
			const w = element.offsetWidth;
			const h = element.offsetHeight;
			const radius = parseFloat(style.borderTopLeftRadius) || 0;
			const opacity =
				element !== node && Number.isFinite(parseFloat(style.opacity))
					? parseFloat(style.opacity)
					: 1;
			ctx.save();
			ctx.globalAlpha *= opacity;
			if (!isClear(style.backgroundColor)) {
				ctx.fillStyle = style.backgroundColor;
				roundedRect(ctx, x, y, w, h, radius);
				ctx.fill();
			}
			if (style.overflow !== 'visible') {
				roundedRect(ctx, x, y, w, h, radius);
				ctx.clip();
			}
			if (element instanceof HTMLImageElement) {
				if (!element.complete || !element.naturalWidth) pending.push(element);
				else if (!skipImages) {
					// object-fit: cover
					const ratio = Math.max(w / element.naturalWidth, h / element.naturalHeight);
					const sw = w / ratio;
					const sh = h / ratio;
					ctx.drawImage(
						element,
						(element.naturalWidth - sw) / 2,
						(element.naturalHeight - sh) / 2,
						sw,
						sh,
						x,
						y,
						w,
						h
					);
				}
			} else {
				drawText(ctx, element, x, y, w, style);
				for (const child of element.children) {
					const at = offsetWithin(child as HTMLElement, node);
					if (at) paint(child as HTMLElement, at[0], at[1]);
				}
			}
			ctx.restore();
		};
		paint(node, 0, 0);
		return { canvas, pending };
	}

	/** The back panel as a texture: its outline filled with the inside gradient. */
	function paintBack(g: Geometry, top: string, bottom: string, dpr: number) {
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(g.w * dpr));
		canvas.height = Math.max(1, Math.round((g.tabH + g.h) * dpr));
		const ctx = canvas.getContext('2d');
		if (!ctx) return canvas;
		ctx.scale(dpr, dpr);
		const fill = ctx.createLinearGradient(0, 0, 0, g.tabH + g.h);
		fill.addColorStop(0, top);
		fill.addColorStop(1, bottom);
		ctx.fillStyle = fill;
		ctx.fill(new Path2D(backPath(g)));
		return canvas;
	}

	// ---- entries ----

	const snippetOf = (item: FolderEntry): Snippet | null =>
		typeof item === 'function' ? item : null;
	const photoOf = (item: FolderEntry): FolderItem | null =>
		item && typeof item === 'object' && item.image ? item : null;
	const contentOf = (item: FolderEntry) =>
		item && typeof item === 'object' && !item.image && item.content ? item.content : null;
	const docOf = (item: FolderEntry): { title?: string; description?: string } => {
		if (typeof item === 'string' || typeof item === 'number') return { title: String(item) };
		if (item && typeof item === 'object')
			return { title: item.title, description: item.description };
		return {};
	};

	// ---- where each page goes ----

	function placeBook(rank: number, count: number, phase: Phase, layout: string, g: Geometry): Slot {
		const pileX = g.w / 2;
		const pileY = g.frontTop + g.frontH / 2;
		if (phase === 'open') {
			if (layout === 'row') {
				const gap = 10 * g.scale;
				const fit = Math.min(0.8, (g.w * 1.86 - gap * (count - 1)) / (count * g.docW));
				const step = g.docW * fit + gap;
				return {
					x: g.w / 2 + (rank - (count - 1) / 2) * step,
					y: pileY,
					z: 0,
					r: 0,
					ry: 0,
					s: fit
				};
			}
			if (layout === 'stack') {
				const fit = 0.74;
				const strip = Math.min(26 * g.scale, (g.h * 0.36) / Math.max(1, count - 1));
				const top = g.frontTop + 14 * g.scale + (count - 1) * strip;
				return { x: g.w, y: top + (g.docH * fit) / 2 - rank * strip, z: 0, r: 0, ry: 0, s: fit };
			}
			const fit = count > 4 ? 0.58 : count > 3 ? 0.64 : 0.72;
			const span = count === 2 ? g.w : Math.min(g.w * 1.3, g.w * 0.6 * (count - 1));
			const x = count > 1 ? span / 2 - (rank * span) / (count - 1) : g.w * 0.5;
			return {
				x: g.w / 2 + x,
				y: pileY + SPREAD_DROP[rank] * g.h,
				z: 0,
				r: SPREAD_TURN[rank],
				ry: 0,
				s: fit
			};
		}
		const offsets = phase === 'rest' ? BOOK_REST : BOOK_PEEK;
		const offset = offsets[rank] ?? { x: 0.06, y: 0, r: PILE_TURN[rank] ?? 0 };
		return {
			x: pileX + offset.x * g.w,
			y: pileY + offset.y * g.h + rank * 0.8 * g.scale,
			z: 0,
			r: offset.r,
			ry: 0,
			s: 1
		};
	}

	/** `pointer` is the pointer's x in folder space, so the page under it rises a little. */
	function placeFlap(
		rank: number,
		count: number,
		phase: Phase,
		layout: string,
		g: Geometry,
		pointer: number | null
	): Slot {
		const rest = FLAP_REST[rank] ?? FLAP_REST[FLAP_REST.length - 1];
		const floor = g.tabH + g.h - 5 * g.scale - g.docH / 2;
		const mid = (count - 1) / 2;
		if (phase === 'open') {
			const lift = g.tabH - g.h * 0.02;
			if (layout === 'stack') {
				const strip = Math.min(30 * g.scale, (g.h * 0.62) / Math.max(1, count - 1));
				const fit = 1.04 - rank * 0.05;
				return {
					x: g.w / 2,
					y: g.tabH + g.h * 0.1 - rank * strip - (g.docH * (1.04 - fit)) / 2,
					z: -rank * 18 * g.scale,
					r: 0,
					ry: 0,
					s: fit
				};
			}
			const gap = 12 * g.scale;
			const fit = Math.min(0.94, (g.w * 2.3 - gap * (count - 1)) / (count * g.docW));
			const step = g.docW * fit + gap;
			const tidy = layout === 'row';
			return {
				x: g.w / 2 + (rank - mid) * step,
				y: lift + (tidy ? 0 : SPREAD_DROP[rank] * g.h * 0.7),
				z: 0,
				r: tidy ? 0 : SPREAD_TURN[rank] * 0.55,
				ry: 0,
				s: fit
			};
		}
		const part = phase === 'receive' ? 1.7 : phase === 'peek' ? 1.3 : 1;
		const x = g.w / 2 + rest.x * g.w * part;
		if (phase === 'rest') return { x, y: floor - rest.rise * g.h, z: 0, r: rest.r, ry: 0, s: 1 };
		const near =
			phase === 'peek' && pointer != null
				? Math.max(0, 1 - Math.abs(pointer - x) / (g.w * 0.32))
				: 0;
		const rise = rest.rise + (phase === 'receive' ? 0.03 : 0.1);
		return {
			x,
			y: floor - rise * g.h - near * near * g.h * 0.09,
			z: 0,
			r: rest.r * 1.6,
			ry: 0,
			s: 1
		};
	}
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';

	interface Props {
		/** Up to six pages: objects, page titles, or snippets. */
		items?: FolderEntry[];
		/** Text on the tab; it also names the folder for screen readers. */
		label?: string;
		/** `flap` drops the front panel down, `book` swings it open like a cover. */
		mode?: 'flap' | 'book';
		variant?: 'solid' | 'glass' | 'matte';
		/** Any CSS colour. */
		color?: string;
		/** Colour of the pages. */
		paperColor?: string;
		tabPosition?: 'left' | 'center' | 'right';
		layout?: 'spread' | 'stack' | 'row';
		/** Scale of the whole folder. */
		size?: number;
		openOn?: 'click' | 'hover';
		/** Set to control the folder from outside. */
		open?: boolean;
		defaultOpen?: boolean;
		onOpenChange?: (open: boolean) => void;
		onItemClick?: (item: FolderEntry, index: number) => void;
		/** `inside` is true when the page was dropped back into the folder. */
		onItemDrop?: (item: FolderEntry, index: number, inside: boolean) => void;
		/** Let pages be dragged out of the open folder and back in. */
		draggable?: boolean;
		/** Enlarge a page when it is clicked. */
		zoomOnClick?: boolean;
		/** Lean towards the pointer and lift the pages a little before opening. */
		peek?: boolean;
		/** Play a short entrance when the folder scrolls into view. */
		intro?: boolean;
		/** How far the folder tilts towards the pointer, 0 to 1.5. */
		tilt?: number;
		/** How springy the motion is, 0 to 1. */
		bounce?: number;
		/** Speed of the motion, 0.2 to 3. */
		speed?: number;
		/** Blur of the glass variant, 0 to 1. */
		frost?: number;
		closeOnOutsideClick?: boolean;
		/** The surface the folder sits on: shadows and focus rings follow it. */
		theme?: 'dark' | 'light';
		class?: string;
		style?: string;
	}

	let {
		items,
		label,
		mode = 'flap',
		variant = 'solid',
		color = '#19b378',
		paperColor = '#ffffff',
		tabPosition = 'right',
		layout = 'spread',
		size = 1,
		openOn = 'click',
		open,
		defaultOpen = false,
		onOpenChange,
		onItemClick,
		onItemDrop,
		draggable = true,
		zoomOnClick = true,
		peek = true,
		intro = true,
		tilt = 0.5,
		bounce = 0.4,
		speed = 1,
		frost = 0.25,
		closeOnOutsideClick = true,
		theme = 'dark',
		class: className,
		style
	}: Props = $props();

	/** Where one page is, and how it moves. */
	interface ItemState {
		x: Spring;
		y: Spring;
		z: Spring;
		r: Spring;
		ry: Spring;
		s: Spring;
		/** Lift above the folder, which also deepens the page's shadow. */
		hover: Spring;
		/** Nudge towards the pointer while the page is hovered. */
		mx: Spring;
		my: Spring;
		alpha: Spring;
		place: 'inside' | 'out';
		rank: number;
		layer: 'inside' | 'out' | 'drag' | 'focus';
		/** Dragged clear of the pocket, so it draws above the front panel. */
		elevated: boolean;
		insertUntil: number;
		insertFrom: 'side' | 'top' | null;
		/** Where the page rests once dropped outside. */
		outX: number;
		outY: number;
		outR: number;
		outS: number;
		outOrder: number;
		localX: number;
		localY: number;
		fresh: boolean;
	}

	interface DragState {
		index: number;
		id: number;
		clientX: number;
		clientY: number;
		downX: number;
		downY: number;
		grabX: number;
		grabY: number;
		scale: number;
		clip: Bounds | null;
		active: boolean;
		samples: number[][];
	}

	interface Simulation {
		raf: number;
		last: number;
		ready: boolean;
		hovered: boolean;
		pressed: boolean;
		pointerX: number;
		pointerY: number;
		/** Pointer position in folder space. */
		deskX: number;
		deskY: number;
		hoveredItem: number;
		phase: Phase;
		previous: Phase;
		changedAt: number;
		front: Spring;
		rx: Spring;
		ry: Spring;
		lift: Spring;
		squash: Spring;
		items: ItemState[];
		focus: number;
		drag: DragState | null;
		receiving: boolean;
		receiveUntil: number;
		suppressClick: boolean;
		dropCount: number;
		intro: { phase: 'wait' | 'run' | 'done'; start: number; opening: boolean };
		anchor: Spring;
		appear: number;
		content: { key: string; entries: FolderEntry[] | null; renderer: GlassRenderer | null };
	}

	/** Props plus everything derived from them, in the form the engine reads. */
	interface Settings {
		open: boolean;
		layout: string;
		openOn: string;
		peek: boolean;
		intro: boolean;
		draggable: boolean;
		zoomOnClick: boolean;
		closeOnOutsideClick: boolean;
		onItemClick?: (item: FolderEntry, index: number) => void;
		onItemDrop?: (item: FolderEntry, index: number, inside: boolean) => void;
		tilt: number;
		bounce: number;
		speed: number;
		frost: number;
		count: number;
		entries: FolderEntry[];
		glass: boolean;
		light: boolean;
		tint: Rgb;
		insideTop: string;
		insideBottom: string;
		insideTone: number[][];
		/** Changes when the pages must be painted again. */
		content: string;
		depth: number;
		view: Rect;
		g: Geometry;
	}

	interface Engine {
		wake: () => void;
		invalidate: () => void;
		consumeClick: () => boolean;
		interactive: (index: number) => boolean;
		select: (index: number) => void;
		blur: () => boolean;
	}

	let rootEl = $state<HTMLDivElement>();
	let backEl = $state<HTMLDivElement>();
	let frontEl = $state<HTMLDivElement>();
	let groundEl = $state<HTMLSpanElement>();
	let castEl = $state<HTMLSpanElement>();
	let shadeEl = $state<HTMLSpanElement>();
	let glassEl = $state<HTMLCanvasElement>();
	let measureEl = $state<HTMLSpanElement>();
	const itemEls: (HTMLDivElement | null)[] = [];
	let engine: Engine | null = null;
	let glassRenderer: GlassRenderer | null = null;

	let internalOpen = $state(untrack(() => defaultOpen));
	let labelWidth = $state(0);
	/** Indexes of the pages that were dropped outside the folder. */
	let outside = $state<number[]>([]);
	let gpu = $state(false);
	// the book's front panel shows its inside face once it has swung past the spine
	let isFlipped = $state(false);
	let dragging = $state(false);

	const isControlled = $derived(open !== undefined);
	const isOpen = $derived(isControlled ? Boolean(open) : internalOpen);
	const book = $derived(mode === 'book');
	const glass = $derived(variant === 'glass');
	const entries = $derived((items?.length ? items : defaultItems).slice(0, MAX_ITEMS));
	const count = $derived(entries.length);
	const scale = $derived(Math.max(0.3, Number(size) || 1));
	const g = $derived(measureFolder(book, scale, labelWidth, Boolean(label), tabPosition));
	const total = $derived(g.tabH + g.h);
	// the box the glass canvas covers: the folder plus room for the open cover and pages
	const view = $derived<Rect>(
		book
			? { x: -0.75 * g.w, y: -0.25 * total, width: 2.5 * g.w, height: 1.5 * total }
			: { x: -0.25 * g.w, y: -0.1 * total, width: 1.5 * g.w, height: 1.3 * total }
	);

	// the tab is sized from a hidden copy of the label
	$effect(() => {
		void [label, scale];
		const node = measureEl;
		if (!node) return;
		let current = true;
		const measure = () => {
			if (current) labelWidth = node.offsetWidth;
		};
		measure();
		document.fonts?.ready.then(measure);
		return () => (current = false);
	});

	function setOpen(value: boolean) {
		const was = isOpen;
		if (!isControlled) internalOpen = value;
		if (value !== was) onOpenChange?.(value);
	}

	const rgb = $derived(parseColor(color));
	const paper = $derived(parseColor(paperColor));
	const backTone = $derived(mixRgb(rgb, [0, 0, 0], 0.16));
	const insideTop = $derived(rgbString(mixRgb(rgb, [0, 0, 0], 0.08)));
	const insideBottom = $derived(rgbString(backTone));
	const depth = $derived(Math.round(Math.max(g.w, g.h) * 5));

	const settings: Settings = $derived({
		open: isOpen,
		layout,
		openOn,
		peek,
		intro,
		draggable,
		zoomOnClick,
		closeOnOutsideClick,
		onItemClick,
		onItemDrop,
		tilt: clamp(tilt, 0, 1.5),
		bounce: clamp(bounce, 0, 1),
		speed: clamp(speed, 0.2, 3),
		frost: clamp(frost, 0, 1),
		count,
		entries,
		glass,
		light: theme === 'light',
		tint: rgb,
		insideTop,
		insideBottom,
		insideTone: [mixRgb(rgb, [0, 0, 0], 0.08).map((v) => v / 255), backTone.map((v) => v / 255)],
		content: `${mode}|${scale}|${paperColor}|${color}|${g.tabX}|${g.tabW}`,
		depth,
		view,
		g
	});

	onMount(() => {
		const root = rootEl;
		if (!root) return;
		const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
		// with reduced motion every spring snaps to its target: the folder still works, it just does not move
		let reduce = motionQuery.matches;
		const onMotionChange = () => (reduce = motionQuery.matches);
		motionQuery.addEventListener('change', onMotionChange);
		let alive = true;

		const spring = (value: number): Spring => ({ value, velocity: 0 });
		const sim: Simulation = {
			raf: 0,
			last: 0,
			ready: false,
			hovered: false,
			pressed: false,
			pointerX: 0,
			pointerY: 0,
			deskX: 0,
			deskY: 0,
			hoveredItem: -1,
			phase: 'rest',
			previous: 'rest',
			changedAt: 0,
			front: spring(0),
			rx: spring(0),
			ry: spring(0),
			lift: spring(0),
			squash: spring(1),
			items: [],
			focus: -1,
			drag: null,
			receiving: false,
			receiveUntil: 0,
			suppressClick: false,
			dropCount: 0,
			intro: { phase: 'done', start: 0, opening: false },
			anchor: spring(0),
			appear: 1,
			content: { key: '', entries: null, renderer: null }
		};

		const ensureItems = (n: number) => {
			while (sim.items.length < n) {
				sim.items.push({
					x: spring(0),
					y: spring(0),
					z: spring(0),
					r: spring(0),
					ry: spring(0),
					s: spring(1),
					hover: spring(0),
					mx: spring(0),
					my: spring(0),
					alpha: spring(1),
					place: 'inside',
					rank: 0,
					layer: 'inside',
					elevated: false,
					insertUntil: 0,
					insertFrom: null,
					outX: 0,
					outY: 0,
					outR: 0,
					outS: 1,
					outOrder: 0,
					localX: 0,
					localY: 0,
					fresh: true
				});
			}
			if (sim.items.length > n) {
				sim.items.length = n;
				if (sim.focus >= n) sim.focus = -1;
				syncOutside();
			}
		};

		const syncOutside = () => {
			const list: number[] = [];
			sim.items.forEach((item, index) => {
				if (item.place === 'out') list.push(index);
			});
			const previous = outside;
			if (previous.length !== list.length || previous.some((value, i) => value !== list[i]))
				outside = list;
		};

		const integrate = (item: Spring, target: number, omega: number, zeta: number, dt: number) => {
			if (reduce) {
				item.value = target;
				item.velocity = 0;
				return false;
			}
			const k = omega * omega;
			const d = 2 * zeta * omega;
			const steps = Math.max(1, Math.ceil(dt / STEP));
			const step = dt / steps;
			for (let i = 0; i < steps; i++) {
				item.velocity += (k * (target - item.value) - d * item.velocity) * step;
				item.value += item.velocity * step;
			}
			return Math.abs(target - item.value) > 0.01 || Math.abs(item.velocity) > 0.01;
		};

		const snap = (item: Spring, value: number) => {
			item.value = value;
			item.velocity = 0;
		};

		const shiftOf = () => {
			const { g: geometry } = settings;
			return geometry.book ? (geometry.w / 2) * clamp(-sim.front.value / 180, 0, 1) : 0;
		};

		const toDesk = (clientX: number, clientY: number) => {
			const box = root.getBoundingClientRect();
			const kx = root.offsetWidth / (box.width || 1);
			const ky = root.offsetHeight / (box.height || 1);
			return [(clientX - box.left) * kx, (clientY - box.top) * ky];
		};

		const clipBounds = (): Bounds => {
			const box = root.getBoundingClientRect();
			let left = 0;
			let top = 0;
			let right = window.innerWidth;
			let bottom = window.innerHeight;
			for (
				let node = root.parentElement;
				node && node !== document.body;
				node = node.parentElement
			) {
				const computed = getComputedStyle(node);
				if (/(hidden|clip|auto|scroll)/.test(`${computed.overflowX} ${computed.overflowY}`)) {
					const rect = node.getBoundingClientRect();
					left = Math.max(left, rect.left);
					top = Math.max(top, rect.top);
					right = Math.min(right, rect.right);
					bottom = Math.min(bottom, rect.bottom);
					break;
				}
			}
			const kx = root.offsetWidth / (box.width || 1);
			const ky = root.offsetHeight / (box.height || 1);
			return {
				left: (left - box.left) * kx,
				top: (top - box.top) * ky,
				right: (right - box.left) * kx,
				bottom: (bottom - box.top) * ky
			};
		};

		const overFolder = (x: number, y: number) => {
			const { g: geometry } = settings;
			const shift = shiftOf();
			if (geometry.book) {
				const left = sim.front.value < -90 ? shift - geometry.w : shift;
				return (
					x >= left &&
					x <= shift + geometry.w &&
					y >= geometry.tabH * 0.5 &&
					y <= geometry.tabH + geometry.h
				);
			}
			return x >= 0 && x <= geometry.w && y >= 0 && y <= geometry.tabH + geometry.h;
		};

		const inPocket = (item: ItemState) => {
			const { g: geometry } = settings;
			const halfW = (geometry.docW * item.s.value) / 2;
			const halfH = (geometry.docH * item.s.value) / 2;
			if (geometry.book) {
				if (sim.front.value < -60) return false;
				const shift = shiftOf();
				return (
					item.x.value - halfW < shift + geometry.w &&
					item.x.value + halfW > shift &&
					item.y.value + halfH > geometry.tabH &&
					item.y.value - halfH < geometry.tabH + geometry.h
				);
			}
			if (sim.front.value < -45) return false;
			return (
				item.y.value + halfH > geometry.frontTop + 4 * geometry.scale &&
				item.x.value + halfW > 0 &&
				item.x.value - halfW < geometry.w
			);
		};

		const velocityOf = (samples: number[][]) => {
			if (samples.length < 2) return [0, 0];
			const first = samples[0];
			const last = samples[samples.length - 1];
			const span = Math.max(0.016, (last[0] - first[0]) / 1000);
			return [(last[1] - first[1]) / span, (last[2] - first[2]) / span];
		};

		const phaseOf = (s: Settings, time: number): Phase => {
			if (s.open) return 'open';
			if (sim.receiving || time < sim.receiveUntil) return 'receive';
			if (s.peek && sim.hovered && !sim.drag?.active) return 'peek';
			return 'rest';
		};

		const place = (rank: number, inside: number, phase: Phase, s: Settings) => {
			if (s.g.book) return placeBook(rank, inside, phase, s.layout, s.g);
			const pointer = sim.hovered ? ((sim.pointerX + 1) / 2) * s.g.w : null;
			return placeFlap(rank, inside, phase, s.layout, s.g, pointer);
		};

		const approach = (item: ItemState, slot: Slot, s: Settings): Slot => {
			const { g: geometry } = s;
			if (item.insertFrom === 'side') {
				return { ...slot, x: Math.max(slot.x, geometry.w + geometry.docW * 0.54 * slot.s) };
			}
			return {
				...slot,
				y: Math.min(slot.y, geometry.frontTop - geometry.docH * 0.5 * slot.s - 8 * geometry.scale)
			};
		};

		const tick = (now: number) => {
			sim.raf = 0;
			const s = settings;
			const { g: geometry } = s;
			ensureItems(s.count);
			const time = now / 1000;
			const dt = sim.last ? Math.min(0.05, (now - sim.last) / 1000) : 1 / 60;
			sim.last = now;
			const zeta = reduce ? 1 : 1 - 0.72 * s.bounce;
			const frontOmega = TAU * (geometry.book ? 1.55 : 2) * s.speed;
			const itemOmega = TAU * 2.1 * s.speed;
			const soft = TAU * 1.6 * s.speed;
			const phase = phaseOf(s, time);
			if (phase !== sim.phase) {
				sim.previous = sim.phase;
				sim.phase = phase;
				sim.changedAt = now;
			}
			const elapsed = (now - sim.changedAt) / 1000;
			let busy = time < sim.receiveUntil;

			const ranks: number[] = [];
			sim.items.forEach((item, index) => {
				if (item.place === 'inside') ranks.push(index);
			});
			const inside = ranks.length;
			ranks.forEach((index, rank) => {
				sim.items[index].rank = rank;
			});
			if (sim.focus >= 0 && phase !== 'open' && sim.items[sim.focus]?.place === 'inside')
				sim.focus = -1;

			const intro = sim.intro;
			if (!sim.ready) intro.opening = s.open;
			if (intro.phase === 'run' && !intro.opening && (s.open || sim.drag?.active))
				intro.phase = 'done';
			const introTime = intro.phase === 'run' ? time - intro.start : 0;
			const staged = intro.phase !== 'done' && !intro.opening;
			const closeAt = (0.16 + inside * 0.085 + 0.3) / s.speed;
			const holding = staged && introTime < closeAt;
			const dropAt = (rank: number) => (0.16 + (inside - 1 - rank) * 0.085) / s.speed;
			const introPose = (item: ItemState, slot: Slot): Slot =>
				geometry.book
					? { ...slot, r: slot.r + (item.rank % 2 ? 7 : -6), s: slot.s * 1.12 }
					: {
							...slot,
							y: slot.y - (geometry.h * 0.8 + geometry.docH * 0.5),
							r: slot.r + (item.rank % 2 ? 9 : -7)
						};
			if (intro.phase === 'run') {
				busy = true;
				if (introTime > (intro.opening ? 1.4 : closeAt + 1) / s.speed) intro.phase = 'done';
			}
			const appear =
				intro.phase === 'wait'
					? 0
					: intro.phase === 'run'
						? clamp(introTime / (0.34 / s.speed), 0, 1)
						: 1;
			sim.appear = 1 - (1 - appear) ** 3;

			const closing = sim.previous === 'open' && phase !== 'open';
			const frontDelay =
				closing && !reduce ? ((geometry.book ? 0.1 : 0.06) + 0.035 * inside) / s.speed : 0;
			const frontPhase = elapsed < frontDelay ? sim.previous : phase;
			const frontTarget = holding
				? geometry.book
					? -150
					: -42
				: (geometry.book ? BOOK_ANGLES : FLAP_ANGLES)[frontPhase];

			if (!sim.ready) {
				sim.ready = true;
				const opening = intro.phase !== 'done' && intro.opening;
				if (opening) {
					sim.phase = 'rest';
					sim.previous = 'rest';
				}
				snap(sim.front, opening ? 0 : frontTarget);
				snap(sim.anchor, staged ? 1 : 0);
				sim.items.forEach((item) => {
					const slot = place(item.rank, inside, opening ? 'rest' : phase, s);
					const target = staged ? introPose(item, slot) : slot;
					snap(item.x, target.x);
					snap(item.y, target.y);
					snap(item.z, target.z);
					snap(item.r, target.r);
					snap(item.ry, target.ry);
					snap(item.s, target.s);
					snap(item.alpha, staged ? 0 : 1);
					snap(item.hover, staged && geometry.book ? 3 : 0);
					item.fresh = false;
				});
			}

			if (intro.phase === 'wait') {
				render();
				sim.last = 0;
				return;
			}

			busy = integrate(sim.front, frontTarget, frontOmega, zeta, dt) || busy;
			const restitution = 0.2 + 0.35 * s.bounce;
			if (geometry.book && sim.front.value < -180) {
				sim.front.value = -360 - sim.front.value;
				sim.front.velocity = -sim.front.velocity * restitution;
			} else if (sim.front.value > 0) {
				sim.front.value = -sim.front.value;
				sim.front.velocity = -sim.front.velocity * restitution;
			}
			if (elapsed < frontDelay) busy = true;
			busy = integrate(sim.anchor, staged ? 1 : 0, frontOmega, 1, dt) || busy;

			const engaged = sim.hovered && !reduce;
			busy = integrate(sim.rx, engaged ? -sim.pointerY * 8 * s.tilt : 0, soft, 1, dt) || busy;
			busy = integrate(sim.ry, engaged ? sim.pointerX * 10 * s.tilt : 0, soft, 1, dt) || busy;
			busy = integrate(sim.lift, sim.hovered && phase !== 'open' ? 1 : 0, soft, 1, dt) || busy;
			busy = integrate(sim.squash, sim.pressed ? 0.975 : 1, TAU * 3.2, 0.6, dt) || busy;

			const opening = phase === 'open' && sim.previous !== 'open';
			const drag = sim.drag?.active ? sim.drag : null;
			const hover = sim.hoveredItem;
			const hovering = !drag && hover >= 0 && sim.items[hover] ? sim.items[hover] : null;
			const lead =
				hovering && hovering.place === 'inside' && phase === 'open'
					? place(hovering.rank, inside, 'open', s)
					: null;
			const focusScale = clamp(((geometry.tabH + geometry.h) * 1.18) / geometry.docH, 1.2, 2.2);
			const focusY = geometry.book
				? geometry.tabH + geometry.h / 2
				: geometry.tabH + geometry.h * 0.36;

			sim.items.forEach((item, index) => {
				if (item.fresh) {
					const start = place(item.rank, inside, 'rest', s);
					snap(item.x, start.x);
					snap(item.y, start.y);
					snap(item.r, start.r);
					item.fresh = false;
				}
				let target: Slot;
				let omega = itemOmega;
				let damping = zeta;
				let lift = 0;
				let fade = 1;
				let magnet = false;
				if (sim.focus === index) {
					target = { x: geometry.w / 2, y: focusY, z: 0, r: 0, ry: 0, s: focusScale };
					lift = 2.4;
					item.layer = 'focus';
				} else if (drag && drag.index === index) {
					const [vx] = velocityOf(drag.samples);
					target = {
						x: sim.deskX + drag.grabX,
						y: sim.deskY + drag.grabY,
						z: 0,
						r: clamp(vx * 0.012, -14, 14),
						ry: 0,
						s: drag.scale * 1.05
					};
					omega = TAU * 5;
					damping = 0.78;
					lift = 1.4;
					if (!item.elevated && !inPocket(item)) item.elevated = true;
					item.layer = item.elevated ? 'drag' : 'inside';
				} else if (item.place === 'out') {
					target = { x: item.outX, y: item.outY, z: 0, r: item.outR, ry: 0, s: item.outS };
					lift = hover === index ? 1 : 0.15;
					magnet = hover === index;
					item.layer = 'out';
				} else {
					const order = opening ? (geometry.book ? inside - 1 - item.rank : item.rank) : item.rank;
					const delay = reduce
						? 0
						: opening
							? ((geometry.book ? 0.16 : 0.05) + order * (geometry.book ? 0.055 : 0.045)) / s.speed
							: (order * 0.03) / s.speed;
					const active = elapsed >= delay ? phase : sim.previous;
					target = place(item.rank, inside, active, s);
					if (elapsed < delay) busy = true;
					if (staged && introTime < dropAt(item.rank)) {
						target = introPose(item, target);
						fade = 0;
						lift = geometry.book ? 3 : 0;
						item.layer = 'inside';
					} else if (item.insertUntil > time) {
						busy = true;
						target = approach(item, target, s);
						item.layer = 'drag';
						lift = 0.6;
					} else {
						item.insertUntil = 0;
						item.elevated = false;
						item.layer = 'inside';
						if (lead && active === 'open') {
							if (hover === index) {
								target = {
									...target,
									y: target.y - 6 * geometry.scale,
									r: target.r * 0.2,
									ry: 0,
									s: target.s * 1.05
								};
								lift = 1;
								magnet = true;
							} else {
								const distance = target.x - lead.x;
								target = {
									...target,
									x:
										target.x +
										Math.sign(distance) *
											12 *
											geometry.scale *
											Math.max(0, 1 - Math.abs(distance) / (geometry.w * 1.1))
								};
								lift = 0.2;
							}
						} else if (active === 'open') {
							lift = 0.2;
						}
					}
				}
				busy = integrate(item.x, target.x, omega, damping, dt) || busy;
				busy = integrate(item.y, target.y, omega, damping, dt) || busy;
				if (!geometry.book && item.layer === 'inside') {
					const tilt = (item.r.value * Math.PI) / 180;
					const reach =
						((geometry.docW * Math.abs(Math.sin(tilt)) + geometry.docH * Math.abs(Math.cos(tilt))) *
							item.s.value) /
						2;
					const floor = geometry.tabH + geometry.h - 2 * geometry.scale - reach;
					if (item.y.value > floor) {
						item.y.value = floor;
						if (item.y.velocity > 0) item.y.velocity *= -0.25;
					}
				}
				busy = integrate(item.z, target.z, itemOmega, zeta, dt) || busy;
				busy = integrate(item.r, target.r, omega, damping, dt) || busy;
				busy = integrate(item.ry, target.ry, itemOmega, zeta, dt) || busy;
				busy = integrate(item.s, target.s, itemOmega, zeta, dt) || busy;
				busy = integrate(item.hover, lift, itemOmega, zeta, dt) || busy;
				busy = integrate(item.alpha, fade, TAU * 3 * s.speed, 1, dt) || busy;
				busy =
					integrate(item.mx, magnet ? item.localX * 7 * geometry.scale : 0, soft, 0.85, dt) || busy;
				busy =
					integrate(item.my, magnet ? item.localY * 7 * geometry.scale : 0, soft, 0.85, dt) || busy;
			});

			render();
			if (busy || drag) sim.raf = requestAnimationFrame(tick);
			else sim.last = 0;
		};

		const syncTextures = (renderer: GlassRenderer, s: Settings) => {
			if (
				sim.content.key === s.content &&
				sim.content.entries === s.entries &&
				sim.content.renderer === renderer
			) {
				return;
			}
			sim.content = { key: s.content, entries: s.entries, renderer };
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			const keys = new Set(['back']);
			renderer.upload('back', paintBack(s.g, s.insideTop, s.insideBottom, dpr));
			itemEls.slice(0, s.count).forEach((node, index) => {
				if (!node) return;
				const key = `item-${index}`;
				keys.add(key);
				let result = rasterize(node, dpr, false);
				try {
					renderer.upload(key, result.canvas);
				} catch {
					result = rasterize(node, dpr, true);
					renderer.upload(key, result.canvas);
				}
				result.pending.forEach((image) =>
					image.addEventListener('load', invalidate, { once: true })
				);
			});
			renderer.prune(keys);
		};

		const render = () => {
			const s = settings;
			const { w, h, tabH, frontTop, frontH, docW, docH, scale, book: isBook } = s.g;
			const pivotX = w / 2;
			const pivotY = tabH + h / 2;
			const theta = sim.front.value;
			const angle = (theta * Math.PI) / 180;
			const unfold = isBook ? clamp(-theta / 180, 0, 1) : 0;
			const shift = (w / 2) * unfold * (1 - sim.anchor.value);
			const zoom = (1 + sim.lift.value * 0.012) * sim.squash.value * (0.94 + 0.06 * sim.appear);
			root.style.opacity = sim.appear < 0.999 ? sim.appear.toFixed(3) : '';
			const desk = chain(
				move(pivotX, pivotY),
				turn('x', sim.rx.value),
				turn('y', sim.ry.value),
				stretch(zoom, zoom),
				move(-pivotX, -pivotY)
			);
			const folder = multiply(desk, move(shift, 0));
			const flipped = isBook && theta < -90;
			const frontZ = flipped ? '3' : '40';

			if (backEl) {
				backEl.style.transform = toCss(folder);
				backEl.style.setProperty('--folder-gutter', unfold.toFixed(3));
				backEl.style.setProperty(
					'--folder-label',
					(isBook ? 1 : 1 - clamp((-theta - 18) / 26, 0, 1)).toFixed(3)
				);
			}

			const frontMatrix = isBook
				? chain(folder, move(0, frontTop, 2 * scale * (1 - unfold)), turn('y', theta))
				: chain(folder, move(0, tabH + h, 2 * scale), turn('x', theta), move(0, -frontH));
			const facing = isBook
				? Math.sin(angle) * -0.42 + Math.cos(angle) * 0.9
				: Math.sin(angle) * 0.5 + Math.cos(angle) * 0.86;
			const light = (flipped ? -facing : facing) / (isBook ? 0.9 : 0.86);
			const glint = clamp((light - 1) * 0.9, 0, 0.18);
			const dim = clamp((1 - light) * (isBook ? 0.5 : 0.22), 0, 0.5);

			const front = frontEl;
			if (front) {
				front.style.transform = toCss(frontMatrix);
				front.style.zIndex = frontZ;
				if (flipped !== isFlipped) isFlipped = flipped;
				front.style.setProperty('--folder-glint', glint.toFixed(3));
				front.style.setProperty('--folder-dim', dim.toFixed(3));
			}

			const rise = isBook ? Math.max(0, Math.sin(-angle)) : 0;
			if (groundEl) {
				groundEl.style.transform = toCss(multiply(folder, move(0, isBook ? tabH : tabH + h)));
				groundEl.style.opacity = (0.75 + sim.lift.value * 0.25).toFixed(3);
			}
			if (castEl) {
				castEl.style.transform = toCss(
					chain(
						folder,
						move(w * rise * 0.12, frontTop + h * rise * 0.04),
						stretch(Math.cos(angle), 1)
					)
				);
				castEl.style.opacity = (flipped ? 1 - rise * 0.7 : 0).toFixed(3);
			}
			if (shadeEl) {
				const edge = w * Math.cos(angle) + w * rise * 0.36;
				shadeEl.style.transform = toCss(
					chain(folder, move(0, frontTop + h * rise * 0.03), stretch(edge / w, 1))
				);
				shadeEl.style.zIndex = edge > 0 ? '39' : '2';
				shadeEl.style.opacity = (clamp(rise * 4, 0, 1) * (1 - rise * 0.45)).toFixed(3);
			}

			const outs = sim.items
				.map((item, index): [ItemState, number] => [item, index])
				.filter(([item]) => item.layer === 'out')
				.sort((a, b) => a[0].outOrder - b[0].outOrder)
				.map(([, index]) => index);
			const matrices: {
				index: number;
				matrix: Matrix;
				layer: number;
				alpha: number;
				inside: boolean;
			}[] = [];
			sim.items.forEach((item, index) => {
				const node = itemEls[index];
				const z = 3 * scale + item.z.value + item.hover.value * 26 * scale;
				const matrix = chain(
					desk,
					move(item.x.value + item.mx.value, item.y.value + item.my.value, z),
					turn('y', item.ry.value),
					turn('z', item.r.value),
					stretch(item.s.value, item.s.value),
					move(-docW / 2, -docH / 2)
				);
				let layer = 10 + s.count - item.rank;
				if (item.layer === 'inside' && sim.phase === 'open' && sim.hoveredItem === index)
					layer = 30;
				if (item.layer === 'out') layer = LAYERS.out + outs.indexOf(index);
				if (item.layer === 'drag') layer = LAYERS.drag;
				if (item.layer === 'focus') layer = LAYERS.focus;
				matrices.push({
					index,
					matrix,
					layer,
					alpha: clamp(item.alpha.value, 0, 1),
					inside: item.layer === 'inside'
				});
				if (!node) return;
				node.style.transform = toCss(matrix);
				node.style.zIndex = String(layer);
				node.style.setProperty('--folder-lift', clamp(item.hover.value, 0, 2.4).toFixed(3));
				node.style.opacity =
					item.alpha.value < 0.995 ? Math.max(0, item.alpha.value).toFixed(3) : '';
			});

			const canvas = glassEl;
			const renderer = glassRenderer;
			if (!canvas || !renderer || !s.glass) return;
			canvas.style.zIndex = frontZ;
			syncTextures(renderer, s);
			const layers: Scene['layers'] = [];
			if (!flipped) {
				layers.push({ key: 'back', matrix: folder, width: w, height: tabH + h, alpha: 1 });
				matrices
					.filter((entry) => entry.inside)
					.sort((a, b) => a.layer - b.layer)
					.forEach((entry) =>
						layers.push({
							key: `item-${entry.index}`,
							matrix: entry.matrix,
							width: docW,
							height: docH,
							alpha: entry.alpha
						})
					);
			}
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			renderer.render({
				dpr,
				depth: s.depth,
				origin: [pivotX, pivotY],
				view: s.view,
				layers,
				glass: {
					matrix: frontMatrix,
					width: w,
					height: frontH,
					radii: isBook ? [0, s.g.r, s.g.r, 0] : [s.g.r, s.g.r, s.g.r, s.g.r],
					spine: isBook ? w * 2 : 0,
					bleed: flipped ? 2 : 0,
					morph: isBook ? clamp((unfold - 0.55) / 0.45, 0, 1) ** 2 : 0,
					insideTop: s.insideTone[0],
					insideBottom: s.insideTone[1],
					tabRatio: tabH / (tabH + h),
					gutter: [12 * scale, isBook ? 0.12 * unfold : 0],
					bevel: 12 * scale,
					strength: 14 * scale,
					split: 0.26,
					lens: 0.02,
					frost: s.frost * 6 * scale,
					tint: [s.tint[0] / 255, s.tint[1] / 255, s.tint[2] / 255, s.light ? 0.1 : 0.14],
					haze: 0.04 + s.frost * 0.1,
					dim: dim * 0.8,
					glint,
					shine: s.light ? 0.72 : 0.85,
					light: flipped ? [0.55, -0.83] : [-0.55, -0.83]
				}
			});
		};

		const wake = () => {
			if (alive && !sim.raf) sim.raf = requestAnimationFrame(tick);
		};

		const beginIntro = () => {
			if (sim.intro.phase !== 'wait') return;
			sim.intro.phase = 'run';
			sim.intro.start = performance.now() / 1000;
			wake();
		};

		const invalidate = () => {
			sim.content.key = '';
			wake();
		};

		const updateReceiving = () => {
			const drag = sim.drag;
			const item = drag ? sim.items[drag.index] : null;
			sim.receiving = Boolean(
				drag?.active &&
				item &&
				(item.place === 'out' || item.elevated) &&
				overFolder(sim.deskX, sim.deskY)
			);
		};

		const startDrag = (drag: DragState) => {
			const item = sim.items[drag.index];
			if (!item) return;
			drag.active = true;
			drag.grabX = item.x.value - drag.downX;
			drag.grabY = item.y.value - drag.downY;
			drag.scale = item.place === 'out' ? item.outS : item.s.value;
			drag.clip = clipBounds();
			sim.suppressClick = true;
			if (sim.focus === drag.index) sim.focus = -1;
			item.elevated = item.place === 'out' || !inPocket(item);
			dragging = true;
		};

		const drop = (drag: DragState, cancelled: boolean) => {
			const s = settings;
			const item = sim.items[drag.index];
			sim.receiving = false;
			dragging = false;
			if (!item) return;
			const time = performance.now() / 1000;
			const [vx, vy] = cancelled ? [0, 0] : velocityOf(drag.samples);
			if (overFolder(sim.deskX, sim.deskY)) {
				const entering = item.place === 'out' || item.elevated;
				item.place = 'inside';
				if (entering && !reduce) {
					item.insertUntil = time + 0.24 / s.speed;
					item.insertFrom = s.g.book ? (sim.front.value < -90 ? null : 'side') : 'top';
					if (!item.insertFrom) item.insertUntil = 0;
					sim.receiveUntil = item.insertUntil ? item.insertUntil + 0.14 / s.speed : 0;
				}
				item.elevated = false;
				syncOutside();
				s.onItemDrop?.(s.entries[drag.index], drag.index, true);
				return;
			}
			const clip = drag.clip ?? clipBounds();
			const halfW = (s.g.docW * drag.scale) / 2;
			const halfH = (s.g.docH * drag.scale) / 2;
			const x = sim.deskX + drag.grabX + clamp(vx, -2400, 2400) * 0.09;
			const y = sim.deskY + drag.grabY + clamp(vy, -2400, 2400) * 0.09;
			item.place = 'out';
			item.elevated = true;
			const margin = 8 * s.g.scale;
			const reachX = halfW * 1.08 + margin;
			const reachY = halfH * 1.08 + margin;
			item.outX = clamp(x, clip.left + reachX, Math.max(clip.left + reachX, clip.right - reachX));
			item.outY = clamp(y, clip.top + reachY, Math.max(clip.top + reachY, clip.bottom - reachY));
			item.outR = clamp(
				item.r.value * 0.5 + clamp(vx, -2400, 2400) * 0.003 + DROP_TURN[drag.index % 6] * 0.6,
				-12,
				12
			);
			item.outS = drag.scale;
			sim.dropCount += 1;
			item.outOrder = sim.dropCount;
			syncOutside();
			s.onItemDrop?.(s.entries[drag.index], drag.index, false);
		};

		const onMove = (event: PointerEvent) => {
			const drag = sim.drag;
			if (drag && event.pointerId === drag.id) {
				const [x, y] = toDesk(event.clientX, event.clientY);
				sim.deskX = x;
				sim.deskY = y;
				const now = performance.now();
				drag.samples.push([now, x, y]);
				while (drag.samples.length > 2 && now - drag.samples[0][0] > 100) drag.samples.shift();
				if (!drag.active) {
					const threshold = event.pointerType === 'touch' ? 8 : 4;
					if (Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) > threshold)
						startDrag(drag);
				}
				if (drag.active) updateReceiving();
				wake();
			}
			if (event.pointerType === 'touch') return;
			const box = root.getBoundingClientRect();
			sim.pointerX = clamp(((event.clientX - box.left) / box.width) * 2 - 1, -1.5, 1.5);
			sim.pointerY = clamp(((event.clientY - box.top) / box.height) * 2 - 1, -1.5, 1.5);
			const target = (event.target as Element | null)?.closest?.('[data-folder-item]');
			const index =
				target && root.contains(target) ? Number(target.getAttribute('data-folder-item')) : -1;
			sim.hoveredItem = index;
			if (target && index >= 0 && !sim.drag?.active) {
				const rect = target.getBoundingClientRect();
				const item = sim.items[index];
				if (item) {
					item.localX = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
					item.localY = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
				}
			}
			if (!sim.hovered) {
				sim.hovered = true;
				if (settings.openOn === 'hover') setOpen(true);
			}
			wake();
		};

		const onLeave = (event: PointerEvent) => {
			if (event.pointerType === 'touch' || sim.drag?.active) return;
			sim.hovered = false;
			sim.pressed = false;
			sim.hoveredItem = -1;
			if (settings.openOn === 'hover') setOpen(false);
			wake();
		};

		const onDown = (event: PointerEvent) => {
			if (event.button > 0) return;
			sim.suppressClick = false;
			const target = (event.target as Element | null)?.closest?.('[data-folder-item]');
			if (target && root.contains(target) && settings.draggable) {
				const [x, y] = toDesk(event.clientX, event.clientY);
				sim.deskX = x;
				sim.deskY = y;
				sim.drag = {
					index: Number(target.getAttribute('data-folder-item')),
					id: event.pointerId,
					clientX: event.clientX,
					clientY: event.clientY,
					downX: x,
					downY: y,
					grabX: 0,
					grabY: 0,
					scale: 1,
					clip: null,
					active: false,
					samples: [[performance.now(), x, y]]
				};
				try {
					target.setPointerCapture(event.pointerId);
				} catch {
					sim.drag.id = event.pointerId;
				}
			} else {
				sim.pressed = true;
			}
			wake();
		};

		const onUp = (event: PointerEvent) => {
			sim.pressed = false;
			const drag = sim.drag;
			if (drag && event.pointerId === drag.id) {
				sim.drag = null;
				if (drag.active) drop(drag, event.type === 'pointercancel');
			}
			wake();
		};

		const onDocumentDown = (event: PointerEvent) => {
			if (root.contains(event.target as Node)) return;
			const s = settings;
			if (sim.focus >= 0) {
				sim.focus = -1;
				wake();
			}
			if (s.open && s.closeOnOutsideClick) setOpen(false);
		};

		const onKey = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			if (sim.focus >= 0) {
				sim.focus = -1;
				wake();
				return;
			}
			const s = settings;
			if (s.open && s.closeOnOutsideClick) setOpen(false);
		};

		root.addEventListener('pointermove', onMove);
		root.addEventListener('pointerleave', onLeave);
		root.addEventListener('pointerdown', onDown);
		window.addEventListener('pointerup', onUp);
		window.addEventListener('pointercancel', onUp);
		document.addEventListener('pointerdown', onDocumentDown);
		document.addEventListener('keydown', onKey);
		document.fonts?.ready.then(() => alive && invalidate());

		let observer: IntersectionObserver | null = null;
		if (settings.intro && !reduce) {
			sim.intro.phase = 'wait';
			root.style.opacity = '0';
			if (typeof IntersectionObserver === 'undefined') {
				beginIntro();
			} else {
				observer = new IntersectionObserver(
					(entries) => {
						if (!entries.some((entry) => entry.isIntersecting)) return;
						observer?.disconnect();
						beginIntro();
					},
					{ threshold: 0.2 }
				);
				observer.observe(root);
			}
		}

		engine = {
			wake,
			invalidate,
			consumeClick: () => {
				if (!sim.suppressClick) return false;
				sim.suppressClick = false;
				return true;
			},
			interactive: (index) =>
				settings.open || sim.items[index]?.place === 'out' || sim.focus === index,
			select: (index) => {
				const s = settings;
				if (s.zoomOnClick) sim.focus = sim.focus === index ? -1 : index;
				s.onItemClick?.(s.entries[index], index);
				wake();
			},
			blur: () => {
				if (sim.focus < 0) return false;
				sim.focus = -1;
				wake();
				return true;
			}
		};
		wake();

		return () => {
			alive = false;
			cancelAnimationFrame(sim.raf);
			motionQuery.removeEventListener('change', onMotionChange);
			root.removeEventListener('pointermove', onMove);
			root.removeEventListener('pointerleave', onLeave);
			root.removeEventListener('pointerdown', onDown);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onUp);
			document.removeEventListener('pointerdown', onDocumentDown);
			document.removeEventListener('keydown', onKey);
			observer?.disconnect();
			engine = null;
		};
	});

	$effect(() => {
		if (!glass) return;
		const canvas = glassEl;
		if (!canvas) return;
		const renderer = createGlassRenderer(canvas);
		// without WebGL2 the plain CSS panel stays visible
		if (!renderer) return;
		glassRenderer = renderer;
		gpu = true;
		const onLost = (event: Event) => {
			event.preventDefault();
			glassRenderer = null;
			gpu = false;
		};
		canvas.addEventListener('webglcontextlost', onLost);
		untrack(() => engine?.invalidate());
		return () => {
			canvas.removeEventListener('webglcontextlost', onLost);
			renderer.dispose();
			if (glassRenderer === renderer) glassRenderer = null;
			gpu = false;
		};
	});

	$effect(() => {
		void settings;
		void outside;
		void gpu;
		untrack(() => engine?.wake());
	});

	function toggle() {
		if (engine?.blur()) return;
		if (openOn === 'hover') return;
		setOpen(!isOpen);
	}

	function onStageKey(event: KeyboardEvent) {
		if (event.target !== event.currentTarget) return;
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			toggle();
		}
	}

	function onItemActivate(event: MouseEvent, index: number) {
		if (!engine) return;
		// the click that ends a drag must not also open or zoom the page
		if (engine.consumeClick()) {
			event.stopPropagation();
			return;
		}
		if (!engine.interactive(index)) return;
		event.stopPropagation();
		engine.select(index);
	}

	function onItemKey(event: KeyboardEvent, index: number, interactive: boolean) {
		if (!interactive || (event.key !== 'Enter' && event.key !== ' ')) return;
		event.preventDefault();
		event.stopPropagation();
		engine?.select(index);
	}

	const tones = $derived(TONES[theme] ?? TONES.dark);
	const shape = $derived(backPath(g));
	const skin = $derived(variant === 'glass' || variant === 'matte' ? variant : 'solid');
</script>

{#snippet documentCard(doc: { title?: string; description?: string })}
	<div class="doc">
		{#if doc.title}
			<span class="doc-title">{doc.title}</span>
		{:else}
			<span class="doc-heading"></span>
		{/if}
		{#if doc.description}
			<span class="doc-text">{doc.description}</span>
		{/if}
		<span class="doc-line" style:width="92%"></span>
		<span class="doc-line" style:width="84%"></span>
		<span class="doc-line" style:width="88%"></span>
		<span class="doc-block"></span>
		<span class="doc-line" style:width="80%"></span>
		<span class="doc-line" style:width="62%"></span>
	</div>
{/snippet}

<div
	bind:this={rootEl}
	class={['folder', className]}
	data-mode={book ? 'book' : 'flap'}
	data-variant={skin}
	data-open={isOpen ? '' : undefined}
	data-gl={glass && gpu ? '' : undefined}
	data-draggable={draggable ? '' : undefined}
	data-dragging={dragging ? '' : undefined}
	{style}
	style:--folder-ground={tones.ground}
	style:--folder-ground-soft={tones.groundSoft}
	style:--folder-focus={tones.focus}
	style:--folder-rgb={rgb.join(', ')}
	style:--folder-base={rgbString(rgb)}
	style:--folder-front-top={rgbString(mixRgb(rgb, [255, 255, 255], 0.12))}
	style:--folder-front-bottom={rgbString(mixRgb(rgb, [0, 0, 0], 0.06))}
	style:--folder-inside-top={insideTop}
	style:--folder-inside-bottom={insideBottom}
	style:--folder-tab-ink={luma(backTone) > 0.6 ? 'rgb(0 0 0 / 0.72)' : 'rgb(255 255 255 / 0.92)'}
	style:--folder-paper={rgbString(paper)}
	style:--folder-paper-ink={rgbString(mixRgb(paper, [0, 0, 0], 0.11))}
	style:--folder-paper-ink-strong={rgbString(mixRgb(paper, [0, 0, 0], 0.28))}
	style:--folder-paper-text={rgbString(mixRgb(paper, [0, 0, 0], 0.72))}
	style:--folder-w="{g.w}px"
	style:--folder-h="{g.h}px"
	style:--folder-tab-h="{g.tabH}px"
	style:--folder-front-y="{g.frontTop}px"
	style:--folder-front-h="{g.frontH}px"
	style:--folder-front-radius={book ? `0 ${g.r}px ${g.r}px 0` : `${g.r}px`}
	style:--folder-doc-w="{g.docW}px"
	style:--folder-doc-h="{g.docH}px"
	style:--folder-frost="{(1.5 + clamp(frost, 0, 1) * 10) * scale}px"
	style:--folder-depth="{depth}px"
	style:--folder-scale={scale}
>
	<div
		class="stage"
		role="button"
		tabindex="0"
		aria-expanded={isOpen}
		aria-label={label ? `Folder ${label}` : 'Folder'}
		onclick={toggle}
		onkeydown={onStageKey}
	>
		<span bind:this={groundEl} class="layer ground" aria-hidden="true"></span>
		{#if book}
			<span bind:this={castEl} class="layer cast" aria-hidden="true"></span>
		{/if}

		<div bind:this={backEl} class="layer back" aria-hidden="true">
			<div class="back-fill" style:clip-path="path('{shape}')">
				{#if book}
					<span class="spine"></span>
				{/if}
			</div>
			<svg class="rim" width={g.w} height={total} viewBox="0 0 {g.w} {total}">
				<path d={shape} />
			</svg>
			{#if label}
				<span class="tab" style:left="{g.tabX}px" style:width="{g.tabW}px">{label}</span>
			{/if}
		</div>

		{#each entries as item, index (index)}
			{@const interactive = isOpen || outside.includes(index)}
			{@const snippet = snippetOf(item)}
			{@const photo = photoOf(item)}
			{@const content = contentOf(item)}
			<!-- pages answer to the pointer and, while the folder is open, to Enter and Space -->
			<!-- svelte-ignore a11y_no_static_element_interactions, a11y_no_noninteractive_tabindex -->
			<div
				bind:this={itemEls[index]}
				class="layer sheet"
				data-folder-item={index}
				role={interactive ? 'button' : undefined}
				tabindex={interactive ? 0 : -1}
				onclick={(event) => onItemActivate(event, index)}
				onkeydown={(event) => onItemKey(event, index, interactive)}
			>
				{#if snippet}
					{@render snippet()}
				{:else if photo}
					<div class="photo">
						<img
							class="photo-image"
							src={photo.image}
							alt={photo.alt ?? photo.title ?? ''}
							draggable="false"
						/>
					</div>
				{:else if content}
					{#if typeof content === 'function'}
						{@render content()}
					{:else}
						{content}
					{/if}
				{:else}
					{@render documentCard(docOf(item))}
				{/if}
			</div>
		{/each}

		{#if book}
			<span bind:this={shadeEl} class="layer shade" aria-hidden="true"></span>
		{/if}

		<div
			bind:this={frontEl}
			class="layer front"
			data-face={isFlipped ? 'inner' : 'outer'}
			aria-hidden="true"
		>
			<div class="face outer">
				<span class="glow"></span>
			</div>
			{#if book}
				<div class="face inner">
					<span class="crease"></span>
					<span class="glow"></span>
				</div>
			{/if}
		</div>

		{#if glass}
			<canvas
				bind:this={glassEl}
				class="glass"
				aria-hidden="true"
				style:left="{view.x}px"
				style:top="{view.y}px"
				style:width="{view.width}px"
				style:height="{view.height}px"
			></canvas>
		{/if}
	</div>

	{#if label}
		<span bind:this={measureEl} class="tab measure" aria-hidden="true">{label}</span>
	{/if}
</div>

<style>
	.folder {
		position: relative;
		display: inline-block;
		width: var(--folder-w);
		height: calc(var(--folder-tab-h) + var(--folder-h));
		font-family: var(--nu-font-sans, system-ui, sans-serif);
		vertical-align: middle;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
	}
	.folder[data-dragging],
	.folder[data-dragging] * {
		cursor: grabbing !important;
	}
	.stage {
		position: absolute;
		inset: 0;
		isolation: isolate;
		outline: none;
		cursor: pointer;
		perspective: var(--folder-depth);
		perspective-origin: calc(var(--folder-w) / 2) calc(var(--folder-tab-h) + var(--folder-h) / 2);
	}
	/* every moving piece is positioned from the top left by a matrix3d written from script */
	.layer {
		position: absolute;
		top: 0;
		left: 0;
		transform-origin: top left;
		will-change: transform;
	}

	/* shadow on the ground: a soft ellipse for the flap, a lifted card for the book */
	.ground,
	.cast {
		z-index: 1;
		width: var(--folder-w);
		pointer-events: none;
	}
	.folder[data-mode='flap'] .ground {
		height: calc(var(--folder-h) * 0.14);
		margin-top: calc(var(--folder-h) * -0.07);
		border-radius: 50%;
		background: var(--folder-ground);
		filter: blur(calc(var(--folder-h) * 0.05));
	}
	.folder[data-mode='book'] .ground,
	.cast {
		border-radius: var(--folder-front-radius);
		box-shadow:
			0 calc(1px * var(--folder-scale)) calc(2px * var(--folder-scale)) var(--folder-ground),
			0 calc(10px * var(--folder-scale)) calc(28px * var(--folder-scale)) var(--folder-ground-soft);
	}
	.folder[data-mode='book'] .ground {
		height: var(--folder-h);
	}
	.cast {
		height: calc(var(--folder-h) - var(--folder-front-y) + var(--folder-tab-h));
	}

	.back {
		z-index: 4;
		width: var(--folder-w);
		height: calc(var(--folder-tab-h) + var(--folder-h));
	}
	.back-fill {
		position: absolute;
		inset: 0;
		background: linear-gradient(180deg, var(--folder-inside-top), var(--folder-inside-bottom));
	}
	.folder[data-variant='matte'] .back-fill {
		background: var(--folder-inside-bottom);
	}
	.spine,
	.crease {
		position: absolute;
		bottom: 0;
		left: 0;
		width: calc(12px * var(--folder-scale));
		background: linear-gradient(90deg, rgb(0 0 0 / 0.12), rgb(0 0 0 / 0));
	}
	.spine {
		top: var(--folder-tab-h);
		opacity: var(--folder-gutter, 0);
	}
	.crease {
		top: 0;
	}
	.rim {
		position: absolute;
		inset: 0;
		overflow: visible;
		pointer-events: none;
	}
	.rim path {
		fill: none;
	}
	.stage:focus-visible .rim path {
		stroke: var(--folder-focus);
		stroke-width: 2px;
	}
	.tab {
		position: absolute;
		top: 0;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		height: var(--folder-tab-h);
		padding-top: calc(1px * var(--folder-scale));
		overflow: hidden;
		color: var(--folder-tab-ink);
		font-size: calc(10.5px * var(--folder-scale));
		font-weight: 600;
		letter-spacing: -0.005em;
		line-height: 1;
		text-overflow: ellipsis;
		white-space: nowrap;
		opacity: var(--folder-label, 1);
	}
	.measure {
		left: 0;
		padding: 0;
		visibility: hidden;
		pointer-events: none;
	}

	.sheet {
		z-index: 10;
		width: var(--folder-doc-w);
		height: var(--folder-doc-h);
		overflow: hidden;
		border-radius: min(4px, calc(7px * var(--folder-scale)));
		background: var(--folder-paper);
		box-shadow:
			0 0 0 0.5px rgb(0 0 0 / 0.06),
			0 calc(1px * var(--folder-scale)) calc(2px * var(--folder-scale)) rgb(0 0 0 / 0.12),
			0 calc((2px + var(--folder-lift, 0) * 16px) * var(--folder-scale))
				calc((5px + var(--folder-lift, 0) * 26px) * var(--folder-scale))
				rgb(0 0 0 / calc(0.1 + var(--folder-lift, 0) * 0.14));
		outline: none;
	}
	.sheet:focus-visible {
		outline: 2px solid var(--folder-focus);
		outline-offset: 3px;
	}
	.folder[data-draggable] .sheet {
		cursor: grab;
		touch-action: none;
	}
	.folder[data-open]:not([data-draggable]) .sheet {
		cursor: pointer;
	}

	.doc {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: calc(6px * var(--folder-scale));
		height: 100%;
		padding: calc(14px * var(--folder-scale)) calc(13px * var(--folder-scale));
	}
	.doc-title {
		margin-bottom: calc(4px * var(--folder-scale));
		overflow: hidden;
		color: var(--folder-paper-text);
		font-size: calc(11px * var(--folder-scale));
		font-weight: 600;
		letter-spacing: -0.01em;
		line-height: 1.2;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.doc-text {
		margin-top: calc(-6px * var(--folder-scale));
		margin-bottom: calc(4px * var(--folder-scale));
		color: var(--folder-paper-ink-strong);
		font-size: calc(9px * var(--folder-scale));
		line-height: 1.3;
	}
	.doc-heading,
	.doc-line,
	.doc-block {
		flex: none;
	}
	.doc-heading {
		width: 56%;
		height: calc(7px * var(--folder-scale));
		margin-bottom: calc(4px * var(--folder-scale));
		border-radius: 999px;
		background: var(--folder-paper-ink-strong);
	}
	.doc-line {
		height: calc(4px * var(--folder-scale));
		border-radius: 999px;
		background: var(--folder-paper-ink);
	}
	.doc-block {
		height: calc(40px * var(--folder-scale));
		margin: calc(3px * var(--folder-scale)) 0;
		border-radius: min(4px, calc(5px * var(--folder-scale)));
		background: var(--folder-paper-ink);
		opacity: 0.75;
	}
	.photo {
		position: absolute;
		inset: calc(5px * var(--folder-scale));
		overflow: hidden;
		border-radius: min(4px, calc(3px * var(--folder-scale)));
	}
	.photo-image {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		-webkit-user-drag: none;
	}

	.shade {
		z-index: 39;
		width: var(--folder-w);
		height: var(--folder-front-h);
		border-radius: var(--folder-front-radius);
		background: linear-gradient(90deg, rgb(0 0 0 / 0.34), rgb(0 0 0 / 0.16));
		filter: blur(calc(6px * var(--folder-scale)));
		opacity: 0;
		pointer-events: none;
	}

	.front {
		z-index: 40;
		width: var(--folder-w);
		height: var(--folder-front-h);
	}
	.face {
		position: absolute;
		inset: 0;
		overflow: hidden;
		border-radius: var(--folder-front-radius);
	}
	.inner {
		left: -1px;
		visibility: hidden;
	}
	.front[data-face='inner'] .outer {
		visibility: hidden;
	}
	.front[data-face='inner'] .inner {
		visibility: visible;
	}
	/* with the WebGL glass drawing the panel, the CSS faces step aside */
	.folder[data-gl] .face {
		visibility: hidden !important;
	}
	.glow {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background:
			linear-gradient(
				rgb(255 255 255 / var(--folder-glint, 0)),
				rgb(255 255 255 / var(--folder-glint, 0))
			),
			rgb(0 0 0 / var(--folder-dim, 0));
		pointer-events: none;
	}
	.folder[data-variant='solid'] .outer {
		background: linear-gradient(
			160deg,
			var(--folder-front-top) 0%,
			var(--folder-base) 48%,
			var(--folder-front-bottom) 100%
		);
		box-shadow:
			inset 0 1px 0 rgb(255 255 255 / 0.28),
			inset 0 0 0 1px rgb(255 255 255 / 0.05);
	}
	.folder[data-variant='solid'] .inner {
		background: linear-gradient(180deg, var(--folder-inside-top), var(--folder-inside-bottom));
	}
	.folder[data-variant='matte'] .outer {
		background: var(--folder-base);
	}
	.folder[data-variant='matte'] .inner {
		background: var(--folder-inside-bottom);
	}
	.folder[data-variant='glass'] .face {
		background:
			linear-gradient(
				160deg,
				rgb(255 255 255 / 0.34) 0%,
				rgb(255 255 255 / 0.08) 46%,
				rgb(255 255 255 / 0.16) 100%
			),
			rgb(var(--folder-rgb) / 0.24);
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.34),
			inset 0 1px 0 rgb(255 255 255 / 0.6);
		-webkit-backdrop-filter: blur(var(--folder-frost)) saturate(1.8);
		backdrop-filter: blur(var(--folder-frost)) saturate(1.8);
	}
	.glass {
		position: absolute;
		z-index: 40;
		pointer-events: none;
	}
</style>
