<script module lang="ts">
	type SourceKey = 'video' | 'cam';

	/** A video (file or camera) whose frames are uploaded as a texture and reflected in the plate. */
	interface Source {
		element: HTMLVideoElement;
		src: string;
		time: number;
		ready: boolean;
		failed: boolean;
		width: number;
		height: number;
		/** Fade between 0 and 1, so sources cross-fade instead of popping. */
		mix: number;
	}

	/** Everything the shader needs that comes from the props, already clamped. */
	interface Settings {
		tint: number[];
		metalness: number;
		roughness: number;
		blurStrength: number;
		grayscale: number;
		warp: number;
		warpScale: number;
		shine: number;
		bevel: number;
		glare: number;
		enableTilt: boolean;
		tiltStrength: number;
		radius: number;
		/** 0 dark, 1 light. */
		theme: number;
		intro: boolean;
	}

	interface EnvFrame {
		width: number;
		height: number;
		scale: number;
		blur: number;
		roughness: number;
		video: Source;
		cam: Source;
	}

	interface PlateFrame {
		width: number;
		height: number;
		rotateX: number;
		rotateY: number;
		capture: number;
		glare: number;
		pointerX: number;
		pointerY: number;
		settings: Settings;
	}

	type Uniforms = Record<string, WebGLUniformLocation | null>;
	type Program = { program: WebGLProgram; uniforms: Uniforms };
	type Target = {
		texture: WebGLTexture;
		framebuffer: WebGLFramebuffer;
		width: number;
		height: number;
	};

	/** Distance of the virtual camera from the plate, in px; matches the CSS perspective. */
	const VIEW_DISTANCE = 900;
	/** The reflected picture is rendered this much larger than the card so edges never show. */
	const OVERSCAN = 1.2;
	const INTRO_MS = 1400;
	const FADE_SECONDS = 0.35;

	const vertexSource = `#version 300 es
	in vec2 aPosition;
	out vec2 vUv;
	void main() {
		vUv = aPosition * 0.5 + 0.5;
		gl_Position = vec4(aPosition, 0.0, 1.0);
	}`;

	const captureSource = `#version 300 es
	precision highp float;
	in vec2 vUv;
	out vec4 fragColor;
	uniform sampler2D uVideo;
	uniform sampler2D uCam;
	uniform vec4 uVideoMap;
	uniform vec4 uCamMap;
	uniform vec2 uWeights;
	uniform vec2 uLod;
	float level(sampler2D source) {
		vec3 mean = pow(textureLod(source, vec2(0.5), 14.0).rgb, vec3(2.2));
		return pow(dot(mean, vec3(0.2126, 0.7152, 0.0722)), 1.0 / 2.2);
	}
	void main() {
		vec3 color = vec3(0.0);
		float mean = 0.0;
		if (uWeights.x > 0.0) {
			color += textureLod(uVideo, vUv * uVideoMap.xy + uVideoMap.zw, uLod.x).rgb * uWeights.x;
			mean += level(uVideo) * uWeights.x;
		}
		if (uWeights.y > 0.0) {
			color += textureLod(uCam, vUv * uCamMap.xy + uCamMap.zw, uLod.y).rgb * uWeights.y;
			mean += level(uCam) * uWeights.y;
		}
		fragColor = vec4(color, mean);
	}`;

	const blurSource = `#version 300 es
	precision highp float;
	in vec2 vUv;
	out vec4 fragColor;
	uniform sampler2D uTexture;
	uniform vec2 uStep;
	uniform float uSigma;
	void main() {
		vec4 sum = texture(uTexture, vUv);
		if (uSigma < 0.35) {
			fragColor = sum;
			return;
		}
		float falloff = -0.5 / (uSigma * uSigma);
		int radius = int(min(ceil(uSigma * 2.8), 40.0));
		float total = 1.0;
		for (int i = 1; i <= 40; i++) {
			if (i > radius) break;
			float offset = float(i);
			float weight = exp(offset * offset * falloff);
			sum += (texture(uTexture, vUv + uStep * offset) + texture(uTexture, vUv - uStep * offset)) * weight;
			total += 2.0 * weight;
		}
		fragColor = sum / total;
	}`;

	const plateSource = `#version 300 es
	precision highp float;
	in vec2 vUv;
	out vec4 fragColor;

	uniform sampler2D uEnv;
	uniform vec2 uEnvSize;
	uniform vec2 uSize;
	uniform float uRadius;
	uniform float uScale;
	uniform mat3 uRotate;
	uniform float uCapture;
	uniform float uBlur;
	uniform float uRough;
	uniform float uMetal;
	uniform vec3 uTint;
	uniform float uGray;
	uniform float uWarp;
	uniform float uWarpScale;
	uniform float uShine;
	uniform float uBevel;
	uniform float uGlare;
	uniform vec2 uPointer;
	uniform float uTheme;

	const float VIEW = ${VIEW_DISTANCE.toFixed(1)};
	const float OVERSCAN = ${OVERSCAN.toFixed(2)};
	const float CONTENT = 46.0;

	float hash(vec2 p) {
		vec3 p3 = fract(vec3(p.xyx) * 0.1031);
		p3 += dot(p3, p3.yzx + 33.33);
		return fract((p3.x + p3.y) * p3.z);
	}

	vec2 hash2(vec2 p) {
		vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
		p3 += dot(p3, p3.yzx + 33.33);
		return fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
	}

	vec3 gradientNoise(vec2 p) {
		vec2 i = floor(p);
		vec2 f = fract(p);
		vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
		vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
		vec2 ga = hash2(i);
		vec2 gb = hash2(i + vec2(1.0, 0.0));
		vec2 gc = hash2(i + vec2(0.0, 1.0));
		vec2 gd = hash2(i + vec2(1.0, 1.0));
		float va = dot(ga, f);
		float vb = dot(gb, f - vec2(1.0, 0.0));
		float vc = dot(gc, f - vec2(0.0, 1.0));
		float vd = dot(gd, f - vec2(1.0, 1.0));
		float k = va - vb - vc + vd;
		float value = va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k;
		vec2 slope = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2(vb, vc) - va);
		return vec3(value, slope);
	}

	float valueNoise(vec2 p) {
		vec2 i = floor(p);
		vec2 f = fract(p);
		vec2 u = f * f * (3.0 - 2.0 * f);
		float a = hash(i);
		float b = hash(i + vec2(1.0, 0.0));
		float c = hash(i + vec2(0.0, 1.0));
		float d = hash(i + vec2(1.0, 1.0));
		return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
	}

	float erf(float x) {
		float x2 = x * x;
		return sign(x) * sqrt(1.0 - exp(-x2 * (1.2732395 + 0.147 * x2) / (1.0 + 0.147 * x2)));
	}

	float band(float x, float halfWidth, float sigma) {
		float s = 1.4142136 * max(sigma, 0.0001);
		return 0.5 * (erf((x + halfWidth) / s) - erf((x - halfWidth) / s));
	}

	float strip(vec2 q, vec2 center, vec2 dir, float halfWidth, vec2 sigma) {
		vec2 normal = vec2(-dir.y, dir.x);
		return band(dot(q - center, normal), halfWidth, length(sigma * normal));
	}

	const vec2 SWEEP = vec2(0.5, 0.86);
	const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

	float softbox(vec2 q, vec2 sigma) {
		float key = strip(q, vec2(-0.1, -0.16), normalize(SWEEP), 0.022, sigma + 0.018);
		float top = band(q.y + 0.6, 0.12, sigma.y + 0.05);
		float side = band(q.x - 0.46, 0.05, sigma.x + 0.05);
		return key + top * 0.8 + side * 0.35;
	}

	float room(vec2 q, vec2 sigma) {
		float fall = smoothstep(-0.55, 0.5, q.y);
		float flag = strip(q, vec2(0.24, -0.02), normalize(SWEEP), 0.09, sigma + 0.08);
		return mix(0.85, 0.12, fall) * (1.0 - 0.6 * flag);
	}

	vec4 sampleEnv(vec2 uv) {
		vec2 st = uv * uEnvSize - 0.5;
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
		vec2 c0 = (i + 0.5 + w1 / g0 - 1.0) / uEnvSize;
		vec2 c1 = (i + 0.5 + w3 / g1 + 1.0) / uEnvSize;
		vec4 a = texture(uEnv, c0) * g0.x + texture(uEnv, vec2(c1.x, c0.y)) * g1.x;
		vec4 b = texture(uEnv, vec2(c0.x, c1.y)) * g0.x + texture(uEnv, c1) * g1.x;
		return a * g0.y + b * g1.y;
	}

	vec3 toLinear(vec3 c) {
		return pow(max(c, 0.0), vec3(2.2));
	}

	void main() {
		vec2 p = vec2(vUv.x - 0.5, 0.5 - vUv.y) * uSize;
		vec2 halfSize = uSize * 0.5;
		float r = min(uRadius, min(halfSize.x, halfSize.y));
		vec2 corner = abs(p) - halfSize + r;
		vec2 side = vec2(p.x >= 0.0 ? 1.0 : -1.0, p.y >= 0.0 ? 1.0 : -1.0);
		float d;
		vec2 outward;
		if (corner.x > 0.0 && corner.y > 0.0) {
			d = length(corner) - r;
			outward = normalize(corner) * side;
		} else if (corner.x > corner.y) {
			d = corner.x - r;
			outward = vec2(side.x, 0.0);
		} else {
			d = corner.y - r;
			outward = vec2(0.0, side.y);
		}
		float coverage = clamp(0.5 - d * uScale, 0.0, 1.0);

		float chamferWidth = min(uBevel, max(r, 1.0));
		float chamfer = chamferWidth > 0.01 ? 1.0 - smoothstep(0.0, chamferWidth, -d) : 0.0;
		vec2 slope = outward * chamfer;

		vec2 wp = p / (220.0 * uWarpScale);
		vec3 w1 = gradientNoise(wp);
		vec3 w2 = gradientNoise(wp * 2.07 + 13.7);
		vec2 ripple = (w1.yz + w2.yz * 0.5) * uWarp;
		slope += ripple * 0.008;

		float grain = valueNoise(vec2(p.x * 0.008, p.y * 0.55)) * 0.45 + valueNoise(vec2(p.x * 0.019 + 3.7, p.y * 0.23)) * 0.35 + valueNoise(vec2(p.x * 0.004 + 9.2, p.y * 0.09)) * 0.2;
		float brush = uRough * uRough;
		slope.y += (grain - 0.5) * brush * 0.004;

		vec3 normal = uRotate * normalize(vec3(slope, 1.0));
		vec3 position = uRotate * vec3(p, 0.0);
		vec3 view = normalize(position - vec3(0.0, 0.0, VIEW));
		vec3 bounce = reflect(view, normal);
		vec2 q = bounce.xy / max(bounce.z, 0.2);

		vec2 footprint = fwidth(q);
		vec2 sigma = sqrt(vec2(uBlur / VIEW) * vec2(uBlur / VIEW) + footprint * footprint * 0.5);
		sigma += vec2(0.004, 0.05) * uRough;

		vec2 shift = clamp((q - p / VIEW) * CONTENT + ripple * 10.0, -uSize, uSize);
		vec2 cp = (p + shift) / (uSize * OVERSCAN);
		vec4 reflected = uCapture > 0.0 ? sampleEnv(vec2(0.5 + cp.x, 0.5 - cp.y)) : vec4(0.0, 0.0, 0.0, 1.0);
		vec3 captured = toLinear(reflected.rgb) * (0.5 / max(pow(reflected.a, 2.2), 0.02));
		captured = mix(vec3(dot(captured, LUMA)), captured, 1.0 - uGray);
		captured = pow(max(captured * 1.2, 0.0), vec3(mix(2.0, 1.5, uTheme)));

		vec3 scene = mix(vec3(room(q, sigma)), captured, uCapture * (1.0 - chamfer) * mix(1.0, 0.6, uTheme));
		scene *= 1.0 + (grain - 0.5) * brush * 0.3;

		vec2 toPointer = (uPointer - p) / (120.0 + uBlur * 4.0);
		vec2 spread = toPointer * vec2(1.0, 1.0 / (1.0 + 2.5 * uRough));
		float reach = dot(spread, spread);
		float glint = max(1.0 + 3.0 * dot(slope, toPointer), 0.0);
		float glare = (exp(-reach * 1.6) + exp(-reach * 0.35) * 0.15) * glint * uGlare * (1.0 + 0.8 * (grain - 0.5) * brush);
		float highlight = (softbox(q, sigma) * uShine + glare) * mix(0.4, 1.0, uMetal);

		vec3 dark = vec3(0.005, 0.005, 0.006) + uTint * (scene * 0.05 * uMetal + highlight * 0.36);
		vec3 light = uTint * (vec3(0.83, 0.83, 0.85) * (1.0 - 0.45 * uMetal * (1.0 - clamp(scene, 0.0, 1.0))) + highlight * 0.35);
		vec3 color = mix(dark, light, uTheme);
		color = min(color, 0.7) + 0.3 * (1.0 - exp(-max(color - 0.7, 0.0) / 0.3));
		color = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));

		color += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
		color = clamp(color, 0.0, 1.0);
		fragColor = vec4(color * coverage, coverage);
	}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const toCss = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);

	/** Hex or rgb() to 0-1 floats [r, g, b]; white when unreadable. */
	function parseColor(value: string): number[] {
		const text = value.trim();
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
		if (hex) {
			const full = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
			return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
		}
		const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
		if (rgb) return rgb.slice(1, 4).map((channel) => clamp(parseFloat(channel) / 255, 0, 1));
		return [1, 1, 1];
	}

	function compile(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		console.error(gl.getShaderInfoLog(shader));
		gl.deleteShader(shader);
		return null;
	}

	function link(gl: WebGL2RenderingContext, fragmentSource: string): Program | null {
		const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
		const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
		const program = vertex && fragment ? gl.createProgram() : null;
		if (!program) {
			if (vertex) gl.deleteShader(vertex);
			if (fragment) gl.deleteShader(fragment);
			return null;
		}
		gl.attachShader(program, vertex!);
		gl.attachShader(program, fragment!);
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		gl.deleteShader(vertex);
		gl.deleteShader(fragment);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			console.error(gl.getProgramInfoLog(program));
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Uniforms = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}

	/** Maps the screen quad onto the part of a video that "covers" an `aspect` box; mirrored for the camera. */
	function coverMap(width: number, height: number, aspect: number, mirror: boolean) {
		const ratio = width / Math.max(1, height);
		const sx = ratio > aspect ? aspect / ratio : 1;
		const sy = ratio > aspect ? 1 : ratio / aspect;
		const u = mirror ? -sx : sx;
		return [u, -sy, 0.5 - u * 0.5, 0.5 + sy * 0.5];
	}

	/** Mip level that matches the video's visible width to the reflection texture. */
	function lodFor(width: number, height: number, envWidth: number, aspect: number) {
		const ratio = width / Math.max(1, height);
		const visible = width * (ratio > aspect ? aspect / ratio : 1);
		return Math.max(0, Math.log2(Math.max(1, visible / Math.max(1, envWidth))) - 0.5);
	}

	/**
	 * Three passes: capture the videos into a small texture, blur it in two directions,
	 * then draw the plate that samples the blurred picture as a reflection.
	 */
	function createRenderer(canvas: HTMLCanvasElement) {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			powerPreference: 'default'
		});
		if (!gl) return null;
		const programs = [link(gl, captureSource), link(gl, blurSource), link(gl, plateSource)];
		const [captureProgram, blurProgram, plateProgram] = programs;
		if (!captureProgram || !blurProgram || !plateProgram) {
			for (const item of programs) if (item) gl.deleteProgram(item.program);
			return null;
		}

		const createTexture = (mipmaps: boolean, wrap: number) => {
			const texture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texParameteri(
				gl.TEXTURE_2D,
				gl.TEXTURE_MIN_FILTER,
				mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR
			);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
			gl.texImage2D(
				gl.TEXTURE_2D,
				0,
				gl.RGBA,
				1,
				1,
				0,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				new Uint8Array([0, 0, 0, 255])
			);
			return texture;
		};

		const createTarget = (): Target => {
			const texture = createTexture(false, gl.MIRRORED_REPEAT);
			const framebuffer = gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			return { texture, framebuffer, width: 1, height: 1 };
		};

		const resizeTarget = (target: Target, width: number, height: number) => {
			if (target.width === width && target.height === height) return;
			[target.width, target.height] = [width, height];
			gl.bindTexture(gl.TEXTURE_2D, target.texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		};

		// one oversized triangle covers the screen
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.disable(gl.BLEND);
		gl.disable(gl.DEPTH_TEST);

		const textures = {
			video: createTexture(true, gl.CLAMP_TO_EDGE),
			cam: createTexture(true, gl.CLAMP_TO_EDGE)
		};
		const capture = createTarget();
		const blurX = createTarget();
		const blurY = createTarget();
		const rotation = new Float32Array(9);

		/** Binds a render target (or the canvas) and a program; returns its uniform locations. */
		const begin = (target: Target | null, program: Program) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.framebuffer : null);
			gl.viewport(
				0,
				0,
				target ? target.width : canvas.width,
				target ? target.height : canvas.height
			);
			gl.useProgram(program.program);
			return program.uniforms;
		};
		const bind = (unit: number, texture: WebGLTexture | null) => {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, texture);
		};

		/** Copies the current video frame into its texture; false when the browser refuses it. */
		const upload = (key: SourceKey, element: HTMLVideoElement) => {
			try {
				gl.bindTexture(gl.TEXTURE_2D, textures[key]);
				gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
				gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, element);
				gl.generateMipmap(gl.TEXTURE_2D);
				return true;
			} catch {
				return false;
			}
		};

		const renderEnv = ({ width, height, scale, blur, roughness, video, cam }: EnvFrame) => {
			// a heavier blur needs fewer pixels
			const envScale = clamp(2.5 / Math.max(blur, 0.01), 0.12, scale);
			const envWidth = Math.max(8, Math.ceil(width * OVERSCAN * envScale));
			const envHeight = Math.max(8, Math.ceil(height * OVERSCAN * envScale));
			for (const target of [capture, blurX, blurY]) resizeTarget(target, envWidth, envHeight);
			const aspect = width / Math.max(1, height);
			const total = 1 - (1 - video.mix) * (1 - cam.mix);
			const camWeight = total > 0 ? cam.mix / total : 0;

			let u = begin(capture, captureProgram);
			bind(0, textures.video);
			bind(1, textures.cam);
			gl.uniform1i(u.uVideo, 0);
			gl.uniform1i(u.uCam, 1);
			gl.uniform4fv(
				u.uVideoMap,
				video.ready ? coverMap(video.width, video.height, aspect, false) : [1, 1, 0, 0]
			);
			gl.uniform4fv(
				u.uCamMap,
				cam.ready ? coverMap(cam.width, cam.height, aspect, true) : [1, 1, 0, 0]
			);
			gl.uniform2f(
				u.uWeights,
				video.ready && total > 0 ? 1 - camWeight : 0,
				cam.ready ? camWeight : 0
			);
			gl.uniform2f(
				u.uLod,
				video.ready ? lodFor(video.width, video.height, envWidth, aspect) : 0,
				cam.ready ? lodFor(cam.width, cam.height, envWidth, aspect) : 0
			);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			u = begin(blurX, blurProgram);
			bind(0, capture.texture);
			gl.uniform1i(u.uTexture, 0);
			gl.uniform2f(u.uStep, 1 / envWidth, 0);
			gl.uniform1f(u.uSigma, blur * envScale);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			u = begin(blurY, blurProgram);
			bind(0, blurX.texture);
			gl.uniform1i(u.uTexture, 0);
			gl.uniform2f(u.uStep, 0, 1 / envHeight);
			gl.uniform1f(u.uSigma, (blur * (1 + 1.5 * roughness) + 10 * roughness) * envScale);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const renderPlate = ({
			width,
			height,
			rotateX,
			rotateY,
			capture: amount,
			glare,
			pointerX,
			pointerY,
			settings
		}: PlateFrame) => {
			const [cx, sx, cy, sy] = [
				Math.cos(rotateX),
				Math.sin(rotateX),
				Math.cos(rotateY),
				Math.sin(rotateY)
			];
			rotation.set([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);

			const u = begin(null, plateProgram);
			bind(0, blurY.texture);
			gl.uniform1i(u.uEnv, 0);
			gl.uniform2f(u.uEnvSize, blurY.width, blurY.height);
			gl.uniform2f(u.uSize, width, height);
			gl.uniform1f(u.uRadius, settings.radius);
			gl.uniform1f(u.uScale, canvas.width / Math.max(1, width));
			gl.uniformMatrix3fv(u.uRotate, false, rotation);
			gl.uniform1f(u.uCapture, amount);
			gl.uniform1f(u.uBlur, settings.blurStrength);
			gl.uniform1f(u.uRough, settings.roughness);
			gl.uniform1f(u.uMetal, settings.metalness);
			gl.uniform3fv(u.uTint, settings.tint);
			gl.uniform1f(u.uGray, settings.grayscale);
			gl.uniform1f(u.uWarp, settings.warp);
			gl.uniform1f(u.uWarpScale, settings.warpScale);
			gl.uniform1f(u.uShine, settings.shine);
			gl.uniform1f(u.uBevel, settings.bevel);
			gl.uniform1f(u.uGlare, glare);
			gl.uniform2f(u.uPointer, pointerX, pointerY);
			gl.uniform1f(u.uTheme, settings.theme);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const dispose = () => {
			if (gl.isContextLost()) return;
			for (const target of [capture, blurX, blurY]) {
				gl.deleteFramebuffer(target.framebuffer);
				gl.deleteTexture(target.texture);
			}
			gl.deleteTexture(textures.video);
			gl.deleteTexture(textures.cam);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			for (const item of [captureProgram, blurProgram, plateProgram])
				gl.deleteProgram(item.program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};

		return { upload, renderEnv, renderPlate, dispose };
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		name?: string;
		role?: string;
		/** Label with a check mark, top left. */
		badge?: string;
		/** Label with a coloured dot, top right. */
		status?: string;
		/** Any CSS colour. */
		statusColor?: string;
		idLabel?: string;
		idValue?: string;
		/** Replaces the default card layout; it is drawn over the metal. */
		children?: Snippet;
		theme?: 'dark' | 'light';
		/** A looping video the metal reflects. */
		videoSrc?: string;
		/** Reflect the camera instead; asks for permission. */
		webcam?: boolean;
		onWebcamError?: (error: Error) => void;
		/** Colour of the metal as hex or rgb(); white is plain steel. */
		tint?: string;
		/** 0 is matte, 1 is mirror metal. */
		metalness?: number;
		/** Brushed grain and a softer reflection, 0 to 1. */
		roughness?: number;
		/** Blur of the reflection, in px. */
		blurStrength?: number;
		/** How much colour the reflection loses, 0 to 1. */
		grayscale?: number;
		/** Waviness of the surface, 0 to 2. */
		warp?: number;
		/** Size of the waves; larger is broader. */
		warpScale?: number;
		/** Strength of the light streaks, 0 to 3. */
		shine?: number;
		/** Width of the bevelled edge, in px. */
		bevel?: number;
		/** Strength of the highlight under the pointer, 0 to 1. */
		glare?: number;
		enableTilt?: boolean;
		/** Largest tilt, in degrees. */
		tiltStrength?: number;
		/** Swing in when first shown. */
		intro?: boolean;
		/** A number is px; a string is any CSS length. */
		width?: number | string;
		height?: number | string;
		/** Corner radius, in px. */
		radius?: number;
		class?: string;
		style?: string;
	}

	let {
		name = 'Budi Santoso',
		role = 'Pengembang Senior',
		badge = 'Terverifikasi',
		status = 'Aktif',
		statusColor = 'var(--nu-brand-500, #19b378)',
		idLabel = 'Nomor ID',
		idValue = '8901 2345 6789',
		children,
		theme = 'dark',
		videoSrc,
		webcam = false,
		onWebcamError,
		tint = '#ffffff',
		metalness = 1,
		roughness = 0.3,
		blurStrength = 6,
		grayscale = 1,
		warp = 0.6,
		warpScale = 1,
		shine = 1,
		bevel = 3,
		glare = 0.5,
		enableTilt = true,
		tiltStrength = 12,
		intro = true,
		width = 320,
		height = 500,
		radius = 24,
		class: className,
		style
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let body = $state<HTMLDivElement>();
	let video = $state<HTMLVideoElement>();
	let cam = $state<HTMLVideoElement>();
	// bumped when the GL context comes back, which rebuilds everything on a fresh canvas
	let restarts = $state(0);
	let wake: (() => void) | undefined;
	let introPlayed = false;

	const palette = $derived(theme === 'light' ? 'light' : 'dark');
	const corner = $derived(Math.max(0, radius));

	const settings: Settings = $derived({
		// the shader works in linear light
		tint: parseColor(tint).map((channel) => Math.pow(channel, 2.2)),
		metalness: clamp(metalness, 0, 1),
		roughness: clamp(roughness, 0, 1),
		blurStrength: clamp(blurStrength, 0, 40),
		grayscale: clamp(grayscale, 0, 1),
		warp: clamp(warp, 0, 2),
		warpScale: clamp(warpScale, 0.2, 4),
		shine: clamp(shine, 0, 3),
		bevel: clamp(bevel, 0, 16),
		glare: clamp(glare, 0, 1),
		enableTilt,
		tiltStrength: clamp(tiltStrength, 0, 30),
		radius: corner,
		theme: palette === 'light' ? 1 : 0,
		intro
	});

	$effect(() => {
		void settings;
		untrack(() => wake?.());
	});

	function start(
		rootEl: HTMLElement,
		bodyEl: HTMLElement,
		videoEl: HTMLVideoElement,
		camEl: HTMLVideoElement
	) {
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		// a canvas per run: a lost context cannot be reused, and a new run gets a clean one
		const canvas = document.createElement('canvas');
		canvas.setAttribute('aria-hidden', 'true');
		const renderer = createRenderer(canvas);
		// without WebGL the plate stays a plain surface behind the content
		if (renderer) bodyEl.prepend(canvas);

		// x/y are the tilt springs in -1..1; light is the pointer highlight's strength
		const x = { p: 0, v: 0, target: 0 };
		const y = { p: 0, v: 0, target: 0 };
		const light = { p: 0, target: 0 };
		const pointer = { x: 0, y: 0 };
		const size = { width: bodyEl.offsetWidth, height: bodyEl.offsetHeight, scale: 1 };
		const makeSource = (element: HTMLVideoElement): Source => ({
			element,
			src: '',
			time: -1,
			ready: false,
			failed: false,
			width: 0,
			height: 0,
			mix: 0
		});
		const sources = { video: makeSource(videoEl), cam: makeSource(camEl) };
		let presence = 1;
		let presenceStart = 0;
		let slowUntil = 0;
		let touchId: number | null = null;
		let frameId = 0;
		let last = 0;
		let visible = true;
		let pageVisible = document.visibilityState !== 'hidden';
		let lost = false;
		let envKey = '';
		let envStale = false;
		let resizePending = false;

		// the CSS plate (tilt, lift, fade-in) is driven by these four variables
		function write() {
			const angle = settings.enableTilt && !calm ? settings.tiltStrength : 0;
			const eased = 1 - Math.pow(1 - presence, 3);
			bodyEl.style.setProperty('--rc-rotate-x', `${(y.p * angle).toFixed(3)}deg`);
			bodyEl.style.setProperty('--rc-rotate-y', `${(-x.p * angle).toFixed(3)}deg`);
			bodyEl.style.setProperty('--rc-presence', eased.toFixed(4));
			bodyEl.style.setProperty('--rc-lift', `${((1 - eased) * 14).toFixed(2)}px`);
		}

		/** Uploads a new video frame when there is one; true when the texture changed. */
		function refresh(key: SourceKey, source: Source) {
			const element = source.element;
			const src = element.srcObject ? 'stream' : element.currentSrc;
			if (src !== source.src) {
				source.src = src;
				source.failed = false;
				source.time = -1;
			}
			if (!src) {
				source.ready = false;
				return false;
			}
			if (element.error) {
				source.failed = true;
				return false;
			}
			if (element.readyState < 2 || !element.videoWidth) return false;
			const time = element.currentTime;
			if (source.ready && time === source.time) return false;
			if (!renderer || !renderer.upload(key, element)) {
				source.failed = true;
				return false;
			}
			source.time = time;
			source.width = element.videoWidth;
			source.height = element.videoHeight;
			source.ready = true;
			return true;
		}

		function fade(source: Source, dt: number) {
			const goal = source.ready && !source.failed && source.src ? 1 : 0;
			const before = source.mix;
			source.mix += (goal - source.mix) * (1 - Math.exp(-dt / FADE_SECONDS));
			if (Math.abs(goal - source.mix) < 0.002) source.mix = goal;
			return source.mix !== before;
		}

		function applyResize() {
			size.width = bodyEl.offsetWidth;
			size.height = bodyEl.offsetHeight;
			size.scale = Math.min(devicePixelRatio || 1, 2);
			const w = Math.max(1, Math.round(size.width * size.scale));
			const h = Math.max(1, Math.round(size.height * size.scale));
			if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
			envStale = true;
		}

		function frame(now: number) {
			frameId = 0;
			if (resizePending) {
				resizePending = false;
				applyResize();
			}
			if (lost) return;
			const dt = Math.min(0.05, (now - last) / 1000 || 0);
			last = now;

			// the intro eases in slowly; afterwards the plate follows the pointer snappily
			const slow = now < slowUntil;
			const stiffness = slow ? 24 : 120;
			const damping = slow ? 9 : 16;
			const steps = Math.max(1, Math.ceil(dt * 120));
			const h = dt / steps;
			for (let i = 0; i < steps; i++) {
				for (const axis of [x, y]) {
					axis.v += (stiffness * (axis.target - axis.p) - damping * axis.v) * h;
					axis.p += axis.v * h;
				}
			}
			const tau = light.target > light.p ? 0.18 : slow ? 0.9 : 0.45;
			light.p += (light.target - light.p) * (1 - Math.exp(-dt / tau));
			if (presence < 1) presence = clamp((now - presenceStart) / 650, 0, 1);

			const moving =
				Math.abs(x.target - x.p) > 0.0005 ||
				Math.abs(y.target - y.p) > 0.0005 ||
				Math.abs(x.v) > 0.0005 ||
				Math.abs(y.v) > 0.0005 ||
				Math.abs(light.target - light.p) > 0.002 ||
				presence < 1;
			if (!moving) {
				[x.p, y.p, x.v, y.v, light.p] = [x.target, y.target, 0, 0, light.target];
			}
			write();

			let playing = false;
			if (renderer) {
				if (sources.cam.mix < 1 && refresh('video', sources.video)) envStale = true;
				if (refresh('cam', sources.cam)) envStale = true;
				for (const source of [sources.video, sources.cam]) {
					if (source.src && !source.failed && !source.element.paused) playing = true;
					if (fade(source, dt)) envStale = true;
					if (source.mix > 0 && source.mix < 1) playing = true;
				}
				const s = settings;
				const key = `${s.blurStrength}|${s.roughness}|${size.width}|${size.height}|${size.scale}`;
				if (key !== envKey) {
					envKey = key;
					envStale = true;
				}
				if (envStale && (sources.video.mix > 0 || sources.cam.mix > 0)) {
					renderer.renderEnv({
						width: size.width,
						height: size.height,
						scale: size.scale,
						blur: s.blurStrength,
						roughness: s.roughness,
						video: sources.video,
						cam: sources.cam
					});
				}
				envStale = false;
				const angle = (s.enableTilt && !calm ? s.tiltStrength : 0) * (Math.PI / 180);
				renderer.renderPlate({
					width: size.width,
					height: size.height,
					rotateX: y.p * angle,
					rotateY: -x.p * angle,
					capture: 1 - (1 - sources.video.mix) * (1 - sources.cam.mix),
					glare: s.glare * light.p,
					pointerX: pointer.x,
					pointerY: pointer.y,
					settings: s
				});
			}

			if ((moving || playing) && visible && pageVisible) frameId = requestAnimationFrame(frame);
		}

		function wakeUp() {
			if (frameId || lost || !visible || !pageVisible) return;
			last = performance.now();
			frameId = requestAnimationFrame(frame);
		}
		wake = wakeUp;

		function onResize() {
			resizePending = true;
			wakeUp();
		}

		function aim(nx: number, ny: number, on = true) {
			x.target = clamp(nx, -1, 1);
			y.target = clamp(ny, -1, 1);
			light.target = on ? 1 : 0;
			slowUntil = 0;
			wakeUp();
		}
		function aimAt(event: PointerEvent) {
			const rect = rootEl.getBoundingClientRect();
			if (!rect.width || !rect.height) return;
			const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
			const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
			// the shader wants the pointer in px from the plate's centre
			pointer.x = nx * size.width * 0.5;
			pointer.y = ny * size.height * 0.5;
			aim(nx, ny);
		}
		const release = () => aim(0, 0, false);

		// a mouse hovers; touch and pen only count while pressed
		const onEnter = (event: PointerEvent) => event.pointerType === 'mouse' && aimAt(event);
		const onMove = (event: PointerEvent) => {
			if (event.pointerType === 'mouse' || event.pointerId === touchId) aimAt(event);
		};
		const onLeave = (event: PointerEvent) => event.pointerType === 'mouse' && release();
		const onDown = (event: PointerEvent) => {
			if (event.pointerType === 'mouse') return;
			touchId = event.pointerId;
			aimAt(event);
		};
		const onUp = (event: PointerEvent) => {
			if (event.pointerId !== touchId) return;
			touchId = null;
			release();
		};
		const onLost = (event: Event) => {
			event.preventDefault();
			lost = true;
			cancelAnimationFrame(frameId);
			frameId = 0;
		};
		const onRestored = () => restarts++;
		const onVisibility = () => {
			pageVisible = document.visibilityState !== 'hidden';
			wakeUp();
		};
		const onMedia = () => wakeUp();
		const mediaEvents = ['loadeddata', 'playing', 'seeked', 'emptied', 'error'];
		const videos = [videoEl, camEl];

		rootEl.addEventListener('pointerenter', onEnter);
		rootEl.addEventListener('pointermove', onMove);
		rootEl.addEventListener('pointerleave', onLeave);
		rootEl.addEventListener('pointerdown', onDown);
		rootEl.addEventListener('pointerup', onUp);
		rootEl.addEventListener('pointercancel', onUp);
		canvas.addEventListener('webglcontextlost', onLost);
		canvas.addEventListener('webglcontextrestored', onRestored);
		document.addEventListener('visibilitychange', onVisibility);
		for (const element of videos)
			for (const type of mediaEvents) element.addEventListener(type, onMedia);

		const resizeObserver = new ResizeObserver(onResize);
		resizeObserver.observe(bodyEl);
		onResize();

		// off-screen cards stop rendering and pause their video
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (!calm) {
				for (const element of videos) {
					if (visible && (element.currentSrc || element.srcObject)) element.play().catch(() => {});
					else if (!visible && element.currentSrc && !element.srcObject) element.pause();
				}
			}
			wakeUp();
		});
		intersection.observe(rootEl);

		// the card starts tilted and transparent, then settles under the "pointer"
		if (settings.intro && !calm && !introPlayed) {
			introPlayed = true;
			[x.p, y.p, light.p] = [0.62, -0.55, 1];
			[pointer.x, pointer.y] = [0.62 * size.width * 0.5, -0.55 * size.height * 0.5];
			presence = 0;
			presenceStart = slowUntil = performance.now();
			slowUntil += INTRO_MS;
		}
		write();
		wakeUp();

		return () => {
			cancelAnimationFrame(frameId);
			wake = undefined;
			resizeObserver.disconnect();
			intersection.disconnect();
			document.removeEventListener('visibilitychange', onVisibility);
			rootEl.removeEventListener('pointerenter', onEnter);
			rootEl.removeEventListener('pointermove', onMove);
			rootEl.removeEventListener('pointerleave', onLeave);
			rootEl.removeEventListener('pointerdown', onDown);
			rootEl.removeEventListener('pointerup', onUp);
			rootEl.removeEventListener('pointercancel', onUp);
			canvas.removeEventListener('webglcontextlost', onLost);
			canvas.removeEventListener('webglcontextrestored', onRestored);
			for (const element of videos)
				for (const type of mediaEvents) element.removeEventListener(type, onMedia);
			renderer?.dispose();
			canvas.remove();
		};
	}

	$effect(() => {
		void restarts;
		if (!root || !body || !video || !cam) return;
		const [rootEl, bodyEl, videoEl, camEl] = [root, body, video, cam];
		return untrack(() => start(rootEl, bodyEl, videoEl, camEl));
	});

	$effect(() => {
		const src = videoSrc;
		const element = video;
		if (!element) return;
		return untrack(() => {
			if (!src) {
				element.removeAttribute('src');
				element.load();
				wake?.();
				return;
			}
			element.src = src;
			if (!matchMedia('(prefers-reduced-motion: reduce)').matches) element.play().catch(() => {});
			wake?.();
			return () => element.pause();
		});
	});

	$effect(() => {
		const element = cam;
		if (!webcam || !element) return;
		return untrack(() => {
			const devices = navigator.mediaDevices;
			if (!devices?.getUserMedia) {
				onWebcamError?.(new Error('Akses kamera tidak tersedia di peramban ini.'));
				return;
			}
			let stream: MediaStream | null = null;
			let cancelled = false;
			devices
				.getUserMedia({
					video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
					audio: false
				})
				.then((result) => {
					if (cancelled) return result.getTracks().forEach((track) => track.stop());
					stream = result;
					element.srcObject = result;
					element.play().catch(() => {});
					wake?.();
				})
				.catch((error) => {
					if (!cancelled) onWebcamError?.(error);
				});
			return () => {
				cancelled = true;
				stream?.getTracks().forEach((track) => track.stop());
				element.srcObject = null;
				wake?.();
			};
		});
	});
</script>

<div
	bind:this={root}
	class={['reflective-card', className]}
	data-theme={palette}
	{style}
	style:--rc-width={toCss(width)}
	style:--rc-height={toCss(height)}
	style:--rc-radius="{corner}px"
	style:--rc-pad="{Math.round(clamp(corner * 0.8, 16, 22))}px"
	style:--rc-tile-radius="{Math.round(clamp(corner * 0.5, 8, 14))}px"
	style:--rc-status={statusColor}
>
	<div bind:this={body} class="plate">
		<div class="content">
			{#if children}
				{@render children()}
			{:else}
				{#if badge || status}
					<div class="meta">
						{#if badge}
							<span class="badge">
								<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
									<path
										d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"
									/>
									<path d="m9 12 2 2 4-4" />
								</svg>
								{badge}
							</span>
						{/if}
						{#if status}
							<span class="status"><span class="dot"></span>{status}</span>
						{/if}
					</div>
				{/if}
				<div class="identity">
					{#if name}<h3 class="name">{name}</h3>{/if}
					{#if role}<p class="role">{role}</p>{/if}
				</div>
				{#if idLabel || idValue}
					<div class="credential">
						<div class="field">
							{#if idLabel}<span class="field-label">{idLabel}</span>{/if}
							{#if idValue}<span class="field-value">{idValue}</span>{/if}
						</div>
						<span class="tile">
							<span class="tile-rim"></span>
							<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
								<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
								<path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
								<path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
								<path d="M2 12a10 10 0 0 1 18-6" />
								<path d="M2 16h.01" />
								<path d="M21.8 16c.2-2 .131-5.354 0-6" />
								<path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
								<path d="M8.65 22c.21-.66.45-1.32.57-2" />
								<path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
							</svg>
						</span>
					</div>
				{/if}
			{/if}
		</div>
		<span class="rim"></span>
	</div>
	<!-- probes the browser decodes video through; their frames are what the metal reflects -->
	<video
		bind:this={video}
		class="probe"
		muted
		loop
		playsinline
		crossorigin="anonymous"
		aria-hidden="true"
	></video>
	<video bind:this={cam} class="probe" muted playsinline aria-hidden="true"></video>
</div>

<style>
	.reflective-card {
		position: relative;
		box-sizing: border-box;
		width: var(--rc-width);
		max-width: 100%;
		height: var(--rc-height);
		color: var(--rc-ink);
		font-family: var(--nu-font-sans, inherit);
		perspective: 900px;
		touch-action: pan-y;
		user-select: none;
	}
	.reflective-card[data-theme='dark'] {
		--rc-base: #0f0f0f;
		--rc-shadow: 0 22px 44px -20px rgb(0 0 0 / 0.8), 0 6px 16px -8px rgb(0 0 0 / 0.5);
		--rc-ink: #fafafa;
		--rc-muted: rgb(250 250 250 / 0.6);
		--rc-tile: linear-gradient(180deg, #2c2c2c 0%, #1b1b1b 100%);
		--rc-tile-edge: rgb(255 255 255 / 0.07);
		--rc-tile-highlight: rgb(255 255 255 / 0.12);
		--rc-tile-shadow: 0 4px 10px -4px rgb(0 0 0 / 0.7);
		--rc-rim: rgb(255 255 255 / 0.07);
		--rc-rim-highlight: rgb(255 255 255 / 0.1);
	}
	.reflective-card[data-theme='light'] {
		--rc-base: #ebebeb;
		--rc-shadow: 0 22px 44px -22px rgb(10 10 10 / 0.3), 0 6px 16px -10px rgb(10 10 10 / 0.16);
		--rc-ink: var(--nu-ink, #0a0a0a);
		--rc-muted: rgb(10 10 10 / 0.6);
		--rc-tile: linear-gradient(180deg, #ffffff 0%, #f8f8f8 100%);
		--rc-tile-edge: rgb(10 10 10 / 0.08);
		--rc-tile-highlight: #ffffff;
		--rc-tile-shadow: 0 4px 10px -5px rgb(10 10 10 / 0.25);
		--rc-rim: rgb(10 10 10 / 0.08);
		--rc-rim-highlight: rgb(255 255 255 / 0.8);
	}

	/* the tilt, lift and fade-in variables are written by the script on every frame */
	.plate {
		position: relative;
		box-sizing: border-box;
		width: 100%;
		height: 100%;
		overflow: hidden;
		isolation: isolate;
		border-radius: var(--rc-radius);
		background: var(--rc-base);
		box-shadow: var(--rc-shadow);
		opacity: var(--rc-presence, 1);
		transform: translate3d(0, var(--rc-lift, 0px), 0) rotateX(var(--rc-rotate-x, 0deg))
			rotateY(var(--rc-rotate-y, 0deg));
		will-change: transform;
	}
	.plate > :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
	.rim,
	.tile-rim {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		pointer-events: none;
	}
	.rim {
		z-index: 2;
		box-shadow:
			inset 0 0 0 1px var(--rc-rim),
			inset 0 1px 0 var(--rc-rim-highlight);
	}

	.content {
		position: relative;
		z-index: 1;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		height: 100%;
		padding: var(--rc-pad);
	}
	.meta {
		display: flex;
		align-items: center;
		gap: 12px;
		font-size: 13px;
		line-height: 20px;
	}
	.badge {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--rc-ink);
		font-weight: 500;
	}
	svg {
		fill: none;
		stroke: currentColor;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.badge svg {
		stroke-width: 1.8;
	}
	.status {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		margin-left: auto;
		color: var(--rc-muted);
	}
	.dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--rc-status);
	}
	.identity {
		margin-top: auto;
	}
	.name {
		margin: 0;
		color: var(--rc-ink);
		font-family: var(--nu-font-heading, inherit);
		font-size: 24px;
		font-weight: 500;
		line-height: 1.15;
		letter-spacing: -0.02em;
		text-wrap: balance;
	}
	.role {
		margin: 4px 0 0;
		color: var(--rc-muted);
		font-size: 14px;
		line-height: 1.4;
	}
	.credential {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 16px;
		margin-top: 24px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	.field-label {
		color: var(--rc-muted);
		font-size: 12px;
		line-height: 16px;
	}
	.field-value {
		overflow: hidden;
		color: var(--rc-ink);
		font-family: var(--nu-font-mono, ui-monospace, monospace);
		font-size: 15px;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.02em;
		line-height: 20px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tile {
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: var(--rc-tile-radius);
		background: var(--rc-tile);
		box-shadow: var(--rc-tile-shadow);
		color: var(--rc-muted);
	}
	.tile svg {
		stroke-width: 1.6;
	}
	.tile-rim {
		box-shadow:
			inset 0 0 0 1px var(--rc-tile-edge),
			inset 0 1px 0 var(--rc-tile-highlight);
	}
	.probe {
		position: absolute;
		top: 0;
		left: 0;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}
</style>
