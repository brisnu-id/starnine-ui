<script module lang="ts">
	export type SplashCursorQuality = 'low' | 'medium' | 'high';

	type Rgb = [number, number, number];
	type ShaderName = keyof typeof fragments;

	/** The props after clamping, in the form the solver reads them. */
	type Settings = {
		palette: Rgb[];
		rainbow: boolean;
		colorSpeed: number;
		intensity: number;
		size: number;
		force: number;
		swirl: number;
		trail: number;
		momentum: number;
		shading: number;
		glow: number;
		quality: SplashCursorQuality;
		clickSplash: boolean;
		contained: boolean;
		light: boolean;
	};

	type Format = {
		internal: number;
		format: number;
	};

	/** A half-float render target. */
	type Surface = {
		texture: WebGLTexture;
		fbo: WebGLFramebuffer;
		width: number;
		height: number;
		format: Format;
		filter: number;
	};

	/** Two surfaces that swap after each pass, so a pass can read what the last one wrote. */
	type Pair = {
		read: Surface;
		write: Surface;
	};

	type Uniforms = {
		float: (key: string, x: number) => void;
		vec2: (key: string, x: number, y: number) => void;
		vec3: (key: string, x: number, y: number, z: number) => void;
		texture: (key: string, surface: Surface, unit?: number) => void;
	};

	type Shader = {
		program: WebGLProgram;
		use: () => Uniforms;
	};

	/** A finger or the mouse: where it is, where the ink was last laid, and its colour phase. */
	type Stroke = {
		x: number;
		y: number;
		lastX: number;
		lastY: number;
		tracking: boolean;
		moved: boolean;
		hue: number;
	};

	// grid sizes are the short side in cells; dye is the sharper picture, sim the physics
	const detail: Record<SplashCursorQuality, { sim: number; dye: number; iterations: number }> = {
		low: { sim: 64, dye: 512, iterations: 10 },
		medium: { sim: 96, dye: 1024, iterations: 16 },
		high: { sim: 128, dye: 1440, iterations: 20 }
	};
	const bloomSize = 256;
	const bloomPasses = 4;
	const bloomThreshold = 0.3;
	const bloomKnee = 0.7;

	const vertex = /* glsl */ `#version 300 es
precision highp float;
in vec2 aPosition;
uniform vec2 texelSize;
out vec2 vUv;
out vec2 vL;
out vec2 vR;
out vec2 vT;
out vec2 vB;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(texelSize.x, 0.0);
  vR = vUv + vec2(texelSize.x, 0.0);
  vT = vUv + vec2(0.0, texelSize.y);
  vB = vUv - vec2(0.0, texelSize.y);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	const header = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 outColor;
`;

	// the stable-fluids passes (curl to gradient) plus the ink, splash, bloom and display passes
	const fragments = {
		copy: /* glsl */ `
uniform sampler2D uTexture;
void main() {
  outColor = texture(uTexture, vUv);
}`,
		clear: /* glsl */ `
uniform sampler2D uTexture;
uniform float value;
void main() {
  outColor = value * texture(uTexture, vUv);
}`,
		// adds a soft capsule from pointA to pointB
		splat: /* glsl */ `
uniform sampler2D uTarget;
uniform float aspectRatio;
uniform vec3 color;
uniform vec2 pointA;
uniform vec2 pointB;
uniform float radius;
void main() {
  vec2 scale = vec2(aspectRatio, 1.0);
  vec2 pa = (vUv - pointA) * scale;
  vec2 ba = (pointB - pointA) * scale;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
  vec2 d = pa - ba * h;
  vec3 base = texture(uTarget, vUv).xyz;
  outColor = vec4(base + exp(-dot(d, d) / radius) * color, 1.0);
}`,
		// pushes the fluid outwards in a petalled ring
		burst: /* glsl */ `
uniform sampler2D uTarget;
uniform float aspectRatio;
uniform vec2 point;
uniform float radius;
uniform float strength;
uniform float seed;
void main() {
  vec2 d = (vUv - point) * vec2(aspectRatio, 1.0);
  float distance = length(d);
  vec2 direction = d / max(distance, 0.00001);
  float angle = atan(d.y, d.x);
  float petals = 0.78 + 0.22 * sin(angle * 5.0 + seed) * sin(angle * 3.0 - seed * 1.7);
  vec2 twist = vec2(-direction.y, direction.x) * 0.3 * sin(angle * 4.0 + seed * 2.3);
  float falloff = exp(-dot(d, d) / radius) * distance / sqrt(radius);
  outColor = vec4(texture(uTarget, vUv).xy + (direction * petals + twist) * falloff * strength, 0.0, 1.0);
}`,
		// a blob of ink with seven droplets thrown around it
		crown: /* glsl */ `
uniform sampler2D uTarget;
uniform float aspectRatio;
uniform vec2 point;
uniform float radius;
uniform vec3 colorA;
uniform vec3 colorB;
uniform float seed;
void main() {
  vec2 d = (vUv - point) * vec2(aspectRatio, 1.0);
  vec3 ink = exp(-dot(d, d) / (radius * 0.45)) * colorA;
  for (int i = 0; i < 7; i++) {
    float index = float(i);
    float angle = seed + index * 0.8975979 + sin(seed * 3.0 + index * 1.9) * 0.35;
    float reach = sqrt(radius) * (0.75 + 0.45 * fract(sin(seed * 7.1 + index * 3.7) * 43.7));
    float drop = radius * (0.08 + 0.12 * fract(sin(seed * 2.9 + index * 5.3) * 31.9));
    vec2 q = d - vec2(cos(angle), sin(angle)) * reach;
    ink += exp(-dot(q, q) / drop) * mix(colorA, colorB, fract(index * 0.37 + 0.2));
  }
  outColor = vec4(texture(uTarget, vUv).xyz + ink, 1.0);
}`,
		advection: /* glsl */ `
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 texelSize;
uniform float dt;
uniform float dissipation;
void main() {
  vec2 coord = vUv - dt * texture(uVelocity, vUv).xy * texelSize;
  outColor = texture(uSource, coord) / (1.0 + dissipation * dt);
}`,
		divergence: /* glsl */ `
uniform sampler2D uVelocity;
void main() {
  float L = texture(uVelocity, vL).x;
  float R = texture(uVelocity, vR).x;
  float T = texture(uVelocity, vT).y;
  float B = texture(uVelocity, vB).y;
  vec2 C = texture(uVelocity, vUv).xy;
  if (vL.x < 0.0) L = -C.x;
  if (vR.x > 1.0) R = -C.x;
  if (vT.y > 1.0) T = -C.y;
  if (vB.y < 0.0) B = -C.y;
  outColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`,
		curl: /* glsl */ `
uniform sampler2D uVelocity;
void main() {
  float L = texture(uVelocity, vL).y;
  float R = texture(uVelocity, vR).y;
  float T = texture(uVelocity, vT).x;
  float B = texture(uVelocity, vB).x;
  outColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`,
		vorticity: /* glsl */ `
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform float curl;
uniform float dt;
void main() {
  float L = texture(uCurl, vL).x;
  float R = texture(uCurl, vR).x;
  float T = texture(uCurl, vT).x;
  float B = texture(uCurl, vB).x;
  float C = texture(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 0.0001;
  force *= curl * C;
  force.y *= -1.0;
  vec2 velocity = texture(uVelocity, vUv).xy + force * dt;
  outColor = vec4(clamp(velocity, -1000.0, 1000.0), 0.0, 1.0);
}`,
		pressure: /* glsl */ `
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
void main() {
  float L = texture(uPressure, vL).x;
  float R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x;
  float B = texture(uPressure, vB).x;
  float divergence = texture(uDivergence, vUv).x;
  outColor = vec4((L + R + B + T - divergence) * 0.25, 0.0, 0.0, 1.0);
}`,
		gradient: /* glsl */ `
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
void main() {
  float L = texture(uPressure, vL).x;
  float R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x;
  float B = texture(uPressure, vB).x;
  vec2 velocity = texture(uVelocity, vUv).xy - vec2(R - L, T - B);
  outColor = vec4(velocity, 0.0, 1.0);
}`,
		prefilter: /* glsl */ `
uniform sampler2D uTexture;
uniform vec3 curve;
uniform float threshold;
void main() {
  vec3 c = texture(uTexture, vUv).rgb;
  float br = max(c.r, max(c.g, c.b));
  float rq = clamp(br - curve.x, 0.0, curve.y);
  rq = curve.z * rq * rq;
  c *= max(rq, br - threshold) / max(br, 0.0001);
  outColor = vec4(c, 0.0);
}`,
		blur: /* glsl */ `
uniform sampler2D uTexture;
uniform float intensity;
void main() {
  vec4 sum = texture(uTexture, vL) + texture(uTexture, vR) + texture(uTexture, vT) + texture(uTexture, vB);
  outColor = sum * 0.25 * intensity;
}`,
		// light ink adds to a dark page; dark ink (light theme) absorbs light from a pale one
		display: /* glsl */ `
uniform sampler2D uTexture;
uniform sampler2D uBloom;
uniform vec2 texelSize;
uniform float shading;
uniform float bloom;
uniform float light;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  vec3 c = texture(uTexture, vUv).rgb;
  if (shading > 0.0) {
    float dx = length(texture(uTexture, vR).rgb) - length(texture(uTexture, vL).rgb);
    float dy = length(texture(uTexture, vT).rgb) - length(texture(uTexture, vB).rgb);
    vec3 n = normalize(vec3(dx, dy, length(texelSize)));
    c *= mix(1.0, clamp(n.z + 0.7, 0.7, 1.0), shading);
  }
  if (bloom > 0.0) {
    c += max(texture(uBloom, vUv).rgb, 0.0) * bloom;
  }
  c = max(c, 0.0);
  float peak = max(c.r, max(c.g, c.b));
  float grain = (hash(gl_FragCoord.xy) - 0.5) / 255.0 * smoothstep(0.0, 0.03, peak);
  if (light > 0.5) {
    vec3 transmit = exp(-2.4 * c);
    float low = min(transmit.r, min(transmit.g, transmit.b));
    float alpha = clamp(1.0 - low + grain, 0.0, 1.0);
    outColor = vec4(min(transmit - low, vec3(alpha)), alpha);
  } else {
    c = max(c + grain, 0.0);
    float alpha = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
    outColor = vec4(min(c, vec3(alpha)), alpha);
  }
}`
	};

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function parseColor(value: string): Rgb {
		let hex = String(value).replace('#', '').trim();
		if (hex.length === 3) hex = [...hex].map((char) => char + char).join('');
		const packed = parseInt(hex.slice(0, 6), 16);
		if (Number.isNaN(packed)) return [1, 1, 1];
		return [((packed >> 16) & 255) / 255, ((packed >> 8) & 255) / 255, (packed & 255) / 255];
	}

	function hsv(h: number, s: number, v: number): Rgb {
		const sector = Math.floor(h * 6);
		const f = h * 6 - sector;
		const p = v * (1 - s);
		const q = v * (1 - f * s);
		const t = v * (1 - (1 - f) * s);
		return (
			[
				[v, t, p],
				[q, v, p],
				[p, v, t],
				[p, q, v],
				[t, p, v],
				[v, p, q]
			] as Rgb[]
		)[((sector % 6) + 6) % 6];
	}

	/**
	 * Runs the fluid on a canvas until the returned function is called. Gives up quietly
	 * (returns nothing) when WebGL 2 or half-float targets are missing.
	 */
	function createFluid(
		canvas: HTMLCanvasElement,
		read: () => Settings,
		playIntro: boolean,
		onRestore: () => void
	): (() => void) | undefined {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		if (!gl) return;
		gl.getExtension('EXT_color_buffer_float');
		gl.getExtension('EXT_color_buffer_half_float');
		const parallel = gl.getExtension('KHR_parallel_shader_compile');

		// not every GPU can render to every half-float format, so probe and fall back to wider ones
		const renderable = ({ internal, format }: Format) => {
			const texture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, internal, 4, 4, 0, format, gl.HALF_FLOAT, null);
			const fbo = gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
			const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.deleteFramebuffer(fbo);
			gl.deleteTexture(texture);
			return complete;
		};
		const rgba: Format = { internal: gl.RGBA16F, format: gl.RGBA };
		if (!renderable(rgba)) return;
		const rg: Format = renderable({ internal: gl.RG16F, format: gl.RG })
			? { internal: gl.RG16F, format: gl.RG }
			: rgba;
		const red: Format = renderable({ internal: gl.R16F, format: gl.RED })
			? { internal: gl.R16F, format: gl.RED }
			: rg;

		// shaders
		const compile = (type: number, source: string) => {
			const shader = gl.createShader(type) as WebGLShader;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			return shader;
		};
		const wrap = (program: WebGLProgram): Shader => {
			const locations: Record<string, WebGLUniformLocation | null> = {};
			const at = (key: string) =>
				key in locations ? locations[key] : (locations[key] = gl.getUniformLocation(program, key));
			const uniforms: Uniforms = {
				float: (key, x) => gl.uniform1f(at(key), x),
				vec2: (key, x, y) => gl.uniform2f(at(key), x, y),
				vec3: (key, x, y, z) => gl.uniform3f(at(key), x, y, z),
				texture: (key, surface, unit = 0) => {
					gl.activeTexture(gl.TEXTURE0 + unit);
					gl.bindTexture(gl.TEXTURE_2D, surface.texture);
					gl.uniform1i(at(key), unit);
				}
			};
			return {
				program,
				use: () => {
					gl.useProgram(program);
					return uniforms;
				}
			};
		};
		const vertexShader = compile(gl.VERTEX_SHADER, vertex);
		const shaders = {} as Record<ShaderName, Shader>;
		for (const [name, body] of Object.entries(fragments)) {
			const fragmentShader = compile(gl.FRAGMENT_SHADER, header + body);
			const program = gl.createProgram();
			gl.attachShader(program, vertexShader);
			gl.attachShader(program, fragmentShader);
			gl.bindAttribLocation(program, 0, 'aPosition');
			gl.linkProgram(program);
			gl.deleteShader(fragmentShader);
			shaders[name as ShaderName] = wrap(program);
		}
		gl.deleteShader(vertexShader);
		const all = Object.values(shaders);

		// one full-screen quad for every pass
		const buffer = gl.createBuffer();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		let surfaces: Surface[] = [];
		let disposed = false;
		let lost = false;

		const release = () => {
			if (gl.isContextLost()) return;
			for (const surface of surfaces) {
				gl.deleteFramebuffer(surface.fbo);
				gl.deleteTexture(surface.texture);
			}
			surfaces = [];
			all.forEach(({ program }) => gl.deleteProgram(program));
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
		};

		const use = (name: ShaderName) => shaders[name].use();

		const blit = (target: Surface | null) => {
			if (target) {
				gl.viewport(0, 0, target.width, target.height);
				gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
			} else {
				gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			}
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		};

		// surfaces
		const allocate = (surface: Surface, width: number, height: number) => {
			gl.bindTexture(gl.TEXTURE_2D, surface.texture);
			const { internal, format } = surface.format;
			gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, gl.HALF_FLOAT, null);
			surface.width = width;
			surface.height = height;
		};

		const createSurface = (width: number, height: number, format: Format, filter: number) => {
			gl.activeTexture(gl.TEXTURE0);
			const texture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			const fbo = gl.createFramebuffer();
			const surface: Surface = { texture, fbo, width, height, format, filter };
			allocate(surface, width, height);
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
			gl.viewport(0, 0, width, height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			surfaces.push(surface);
			return surface;
		};

		const destroySurface = (surface: Surface | undefined) => {
			if (!surface) return;
			gl.deleteFramebuffer(surface.fbo);
			gl.deleteTexture(surface.texture);
			surfaces = surfaces.filter((item) => item !== surface);
		};

		const createPair = (width: number, height: number, format: Format, filter: number): Pair => ({
			read: createSurface(width, height, format, filter),
			write: createSurface(width, height, format, filter)
		});

		const swap = (pair: Pair) => ([pair.read, pair.write] = [pair.write, pair.read]);

		// keep the picture (stretched) when resizing ink and velocity, drop it for pressure
		const resizePair = (pair: Pair, width: number, height: number, keep: boolean) => {
			if (keep) {
				const { format, filter } = pair.read;
				const next = createSurface(width, height, format, filter);
				use('copy').texture('uTexture', pair.read);
				blit(next);
				destroySurface(pair.read);
				pair.read = next;
			} else {
				allocate(pair.read, width, height);
			}
			allocate(pair.write, width, height);
		};

		// a grid whose short side is `base` cells and whose long side follows the canvas
		const grid = (base: number) => {
			const width = gl.drawingBufferWidth;
			const height = gl.drawingBufferHeight;
			const ratio = Math.max(width, height) / Math.max(1, Math.min(width, height));
			const short = Math.round(base);
			const long = Math.round(base * ratio);
			return width > height ? { width: long, height: short } : { width: short, height: long };
		};

		const fit = () => {
			const ratio = Math.min(window.devicePixelRatio || 1, 2);
			const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
			const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
			if (canvas.width === width && canvas.height === height) return;
			canvas.width = width;
			canvas.height = height;
		};

		const gridSizes = () => {
			const { sim, dye } = detail[read().quality];
			const shortSide = Math.min(gl.drawingBufferWidth, gl.drawingBufferHeight);
			return { sim: grid(sim), ink: grid(Math.max(sim, Math.min(dye, shortSide))) };
		};

		fit();
		const start = gridSizes();
		const dye = createPair(start.ink.width, start.ink.height, rgba, gl.LINEAR);
		const velocity = createPair(start.sim.width, start.sim.height, rg, gl.LINEAR);
		const pressure = createPair(start.sim.width, start.sim.height, red, gl.NEAREST);
		const divergence = createSurface(start.sim.width, start.sim.height, red, gl.NEAREST);
		const curl = createSurface(start.sim.width, start.sim.height, red, gl.NEAREST);
		let bloom: Surface | undefined;
		let bloomChain: Surface[] = [];

		const dropBloom = () => {
			destroySurface(bloom);
			bloomChain.forEach(destroySurface);
			bloom = undefined;
			bloomChain = [];
		};

		const ensureBloom = () => {
			if (bloom) return bloom;
			const size = grid(bloomSize);
			const base = createSurface(size.width, size.height, rgba, gl.LINEAR);
			for (let i = 0; i < bloomPasses; i++) {
				const width = size.width >> (i + 1);
				const height = size.height >> (i + 1);
				if (width < 2 || height < 2) break;
				bloomChain.push(createSurface(width, height, rgba, gl.LINEAR));
			}
			bloom = base;
			return base;
		};

		const resize = () => {
			fit();
			const next = gridSizes();
			if (dye.read.width !== next.ink.width || dye.read.height !== next.ink.height) {
				resizePair(dye, next.ink.width, next.ink.height, true);
			}
			if (velocity.read.width !== next.sim.width || velocity.read.height !== next.sim.height) {
				resizePair(velocity, next.sim.width, next.sim.height, true);
				resizePair(pressure, next.sim.width, next.sim.height, false);
				allocate(divergence, next.sim.width, next.sim.height);
				allocate(curl, next.sim.width, next.sim.height);
			}
			const glow = grid(bloomSize);
			if (bloom && (bloom.width !== glow.width || bloom.height !== glow.height)) dropBloom();
		};

		// ink and force
		const aspect = () => canvas.width / canvas.height;

		const radiusFor = (scale: number) => {
			const wide = aspect();
			return ((0.2 * read().size * scale) / 100) * (wide > 1 ? wide : 1);
		};

		const colorAt = (offset: number, now: number): Rgb => {
			const { rainbow, palette, colorSpeed } = read();
			const phase = (((offset + (now / 1000) * colorSpeed * 0.6) % 1) + 1) % 1;
			if (rainbow) return hsv(phase, 1, 1);
			if (palette.length === 1) return palette[0];
			const position = phase * palette.length;
			const index = Math.floor(position);
			const from = palette[index % palette.length];
			const to = palette[(index + 1) % palette.length];
			const t = position - index;
			const blend = t * t * (3 - 2 * t);
			return [
				from[0] + (to[0] - from[0]) * blend,
				from[1] + (to[1] - from[1]) * blend,
				from[2] + (to[2] - from[2]) * blend
			];
		};

		// on a light page the ink is subtracted, so it is stored as the colour's complement
		const inkFor = (color: Rgb, amount: number) =>
			color.map((channel) => (read().light ? 1 - channel : channel) * amount) as Rgb;

		const drag = (
			ax: number,
			ay: number,
			bx: number,
			by: number,
			pushX: number,
			pushY: number,
			ink: Rgb,
			radius: number
		) => {
			const u = use('splat');
			u.texture('uTarget', velocity.read);
			u.float('aspectRatio', aspect());
			u.vec2('pointA', ax, ay);
			u.vec2('pointB', bx, by);
			u.vec3('color', pushX, pushY, 0);
			u.float('radius', radius);
			blit(velocity.write);
			swap(velocity);
			u.texture('uTarget', dye.read);
			u.vec3('color', ink[0], ink[1], ink[2]);
			blit(dye.write);
			swap(dye);
		};

		const paint = (stroke: Stroke, dt: number, now: number) => {
			const s = read();
			const wide = aspect();
			const length = Math.hypot((stroke.x - stroke.lastX) * wide, stroke.y - stroke.lastY);
			// a long jump is a teleport (pointer re-entering), not a stroke
			if (length <= 0.35) {
				let dx = stroke.x - stroke.lastX;
				let dy = stroke.y - stroke.lastY;
				if (wide < 1) dx *= wide;
				else dy /= wide;
				const radius = radiusFor(1);
				const spread = 1 + length / (1.77 * Math.sqrt(radius));
				const push = (6000 * s.force) / Math.sqrt(spread);
				const amount = (0.15 * s.intensity * Math.min(dt * 60, 1)) / Math.sqrt(spread);
				const ink = inkFor(colorAt(stroke.hue, now), amount);
				drag(stroke.lastX, stroke.lastY, stroke.x, stroke.y, dx * push, dy * push, ink, radius);
			}
			stroke.lastX = stroke.x;
			stroke.lastY = stroke.y;
		};

		const splash = (x: number, y: number, now: number) => {
			const s = read();
			const seed = Math.random() * Math.PI * 2;
			let u = use('burst');
			u.texture('uTarget', velocity.read);
			u.float('aspectRatio', aspect());
			u.vec2('point', x, y);
			u.float('radius', radiusFor(3));
			u.float('strength', 1100 * s.force);
			u.float('seed', seed);
			blit(velocity.write);
			swap(velocity);

			const hue = Math.random();
			const first = inkFor(colorAt(hue, now), 1.6 * s.intensity);
			const second = inkFor(colorAt(hue + 0.3, now), 1.6 * s.intensity);
			u = use('crown');
			u.texture('uTarget', dye.read);
			u.float('aspectRatio', aspect());
			u.vec2('point', x, y);
			u.float('radius', radiusFor(1.6));
			u.vec3('colorA', first[0], first[1], first[2]);
			u.vec3('colorB', second[0], second[1], second[2]);
			u.float('seed', seed);
			blit(dye.write);
			swap(dye);
		};

		// one step of the simulation
		const step = (dt: number) => {
			const s = read();
			gl.disable(gl.BLEND);

			let u = use('curl');
			u.vec2('texelSize', 1 / velocity.read.width, 1 / velocity.read.height);
			u.texture('uVelocity', velocity.read);
			blit(curl);

			u = use('vorticity');
			u.vec2('texelSize', 1 / velocity.read.width, 1 / velocity.read.height);
			u.texture('uVelocity', velocity.read);
			u.texture('uCurl', curl, 1);
			u.float('curl', s.swirl);
			u.float('dt', dt);
			blit(velocity.write);
			swap(velocity);

			u = use('divergence');
			u.vec2('texelSize', 1 / velocity.read.width, 1 / velocity.read.height);
			u.texture('uVelocity', velocity.read);
			blit(divergence);

			u = use('clear');
			u.texture('uTexture', pressure.read);
			u.float('value', 0.1);
			blit(pressure.write);
			swap(pressure);

			u = use('pressure');
			u.vec2('texelSize', 1 / velocity.read.width, 1 / velocity.read.height);
			u.texture('uDivergence', divergence);
			for (let i = 0; i < detail[s.quality].iterations; i++) {
				u.texture('uPressure', pressure.read, 1);
				blit(pressure.write);
				swap(pressure);
			}

			u = use('gradient');
			u.vec2('texelSize', 1 / velocity.read.width, 1 / velocity.read.height);
			u.texture('uPressure', pressure.read);
			u.texture('uVelocity', velocity.read, 1);
			blit(velocity.write);
			swap(velocity);

			u = use('advection');
			u.vec2('texelSize', 1 / velocity.read.width, 1 / velocity.read.height);
			u.texture('uVelocity', velocity.read);
			u.texture('uSource', velocity.read);
			u.float('dt', dt);
			u.float('dissipation', 2 / s.momentum);
			blit(velocity.write);
			swap(velocity);

			u.texture('uVelocity', velocity.read);
			u.texture('uSource', dye.read, 1);
			u.float('dissipation', 3.5 / s.trail);
			blit(dye.write);
			swap(dye);
		};

		// bright ink is thresholded, blurred down a chain of smaller targets and back up
		const applyBloom = (amount: number) => {
			const base = ensureBloom();
			if (!bloomChain.length) return;
			gl.disable(gl.BLEND);
			const knee = bloomThreshold * bloomKnee + 0.0001;
			let u = use('prefilter');
			u.vec3('curve', bloomThreshold - knee, knee * 2, 0.25 / knee);
			u.float('threshold', bloomThreshold);
			u.texture('uTexture', dye.read);
			blit(base);

			u = use('blur');
			u.float('intensity', 1);
			let last = base;
			for (const target of bloomChain) {
				u.vec2('texelSize', 1 / last.width, 1 / last.height);
				u.texture('uTexture', last);
				blit(target);
				last = target;
			}
			gl.blendFunc(gl.ONE, gl.ONE);
			gl.enable(gl.BLEND);
			for (let i = bloomChain.length - 2; i >= 0; i--) {
				u.vec2('texelSize', 1 / last.width, 1 / last.height);
				u.texture('uTexture', last);
				blit(bloomChain[i]);
				last = bloomChain[i];
			}
			gl.disable(gl.BLEND);
			u.float('intensity', amount);
			u.vec2('texelSize', 1 / last.width, 1 / last.height);
			u.texture('uTexture', last);
			blit(base);
		};

		const render = () => {
			const s = read();
			if (s.glow > 0) applyBloom(2 * s.glow);
			gl.disable(gl.BLEND);
			const u = use('display');
			u.vec2('texelSize', 1 / gl.drawingBufferWidth, 1 / gl.drawingBufferHeight);
			u.texture('uTexture', dye.read);
			u.texture('uBloom', bloom ?? dye.read, 1);
			u.float('shading', s.shading);
			u.float('bloom', s.glow > 0 ? 1 : 0);
			u.float('light', s.light ? 1 : 0);
			blit(null);
		};

		const clearScreen = () => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
		};

		// input and the frame loop
		const strokes: Record<string, Stroke> = {};
		const clicks: { x: number; y: number }[] = [];
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const intro: Stroke = {
			x: 0,
			y: 0,
			lastX: 0,
			lastY: 0,
			tracking: false,
			moved: false,
			hue: Math.random()
		};
		// when the intro stroke starts (ms), or -1 once it is over or switched off
		let introAt = -1;
		let frame = 0;
		let lastTime = 0;
		let lastActivity = performance.now();
		let ready = false;

		const advanceIntro = (now: number) => {
			if (introAt < 0) return;
			const progress = (now - introAt) / 1100;
			if (progress < 0) return;
			const t = Math.min(progress, 1);
			const eased = t * t * (3 - 2 * t);
			const x = 0.2 + 0.6 * eased;
			const y = 0.5 + 0.12 * Math.sin(eased * Math.PI * 2);
			if (intro.tracking) {
				[intro.x, intro.y, intro.moved] = [x, y, true];
			} else {
				[intro.x, intro.y, intro.lastX, intro.lastY, intro.tracking] = [x, y, x, y, true];
			}
			if (t >= 1) introAt = -1;
			lastActivity = now;
		};

		const tick = (now: number) => {
			frame = 0;
			if (disposed || lost) return;
			const s = read();
			const dt = clamp((now - lastTime) / 1000, 0, 1 / 60);
			lastTime = now;
			resize();
			advanceIntro(now);
			for (const stroke of [intro, ...Object.values(strokes)]) {
				if (!stroke.moved) continue;
				stroke.moved = false;
				paint(stroke, dt, now);
			}
			clicks.splice(0).forEach(({ x, y }) => splash(x, y, now));
			step(dt);
			render();
			// keep drawing until the last ink has faded, then blank the canvas and sleep
			if (introAt >= 0 || now - lastActivity < (2.2 * s.trail + 0.4) * 1000) {
				frame = requestAnimationFrame(tick);
			} else {
				clearScreen();
			}
		};

		const wake = () => {
			lastActivity = performance.now();
			if (frame || !ready || disposed || lost) return;
			lastTime = lastActivity;
			frame = requestAnimationFrame(tick);
		};

		const locate = (clientX: number, clientY: number) => {
			const rect = canvas.getBoundingClientRect();
			if (!rect.width || !rect.height) return;
			const x = (clientX - rect.left) / rect.width;
			const y = 1 - (clientY - rect.top) / rect.height;
			if (read().contained && (x < 0 || x > 1 || y < 0 || y > 1)) return;
			return { x, y };
		};

		const track = (id: string, clientX: number, clientY: number) => {
			const point = locate(clientX, clientY);
			let stroke: Stroke | undefined = strokes[id];
			if (!point) {
				if (stroke) stroke.tracking = false;
				return;
			}
			if (!stroke) {
				stroke = {
					x: 0,
					y: 0,
					lastX: 0,
					lastY: 0,
					tracking: false,
					moved: false,
					hue: Math.random()
				};
				strokes[id] = stroke;
			}
			if (!stroke.tracking) {
				[stroke.x, stroke.y, stroke.lastX, stroke.lastY, stroke.tracking] = [
					point.x,
					point.y,
					point.x,
					point.y,
					true
				];
				return;
			}
			[stroke.x, stroke.y, stroke.moved] = [point.x, point.y, true];
			wake();
		};

		const press = (clientX: number, clientY: number) => {
			if (!read().clickSplash) return;
			const point = locate(clientX, clientY);
			if (!point) return;
			clicks.push(point);
			wake();
		};

		const listen = <K extends keyof WindowEventMap>(
			type: K,
			handler: (event: WindowEventMap[K]) => void
		) => {
			window.addEventListener(type, handler, { passive: true });
			return () => window.removeEventListener(type, handler);
		};
		const stopListening = [
			listen('pointermove', (event) => {
				if (event.pointerType !== 'touch')
					track(`p${event.pointerId}`, event.clientX, event.clientY);
			}),
			listen('pointerdown', (event) => {
				if (event.pointerType !== 'touch') press(event.clientX, event.clientY);
			}),
			listen('touchstart', (event) => {
				for (const touch of Array.from(event.changedTouches)) {
					delete strokes[`t${touch.identifier}`];
					track(`t${touch.identifier}`, touch.clientX, touch.clientY);
					press(touch.clientX, touch.clientY);
				}
			}),
			listen('touchmove', (event) => {
				for (const touch of Array.from(event.changedTouches)) {
					track(`t${touch.identifier}`, touch.clientX, touch.clientY);
				}
			}),
			...(['touchend', 'touchcancel'] as const).map((type) =>
				listen(type, (event) => {
					for (const touch of Array.from(event.changedTouches))
						delete strokes[`t${touch.identifier}`];
				})
			)
		];
		const onLeave = () => Object.values(strokes).forEach((stroke) => (stroke.tracking = false));
		const onLost = (event: Event) => {
			event.preventDefault();
			lost = true;
			cancelAnimationFrame(frame);
			frame = 0;
		};
		document.documentElement.addEventListener('pointerleave', onLeave);
		canvas.addEventListener('webglcontextlost', onLost);
		canvas.addEventListener('webglcontextrestored', onRestore);

		const dispose = () => {
			if (disposed) return;
			disposed = true;
			cancelAnimationFrame(frame);
			stopListening.forEach((stop) => stop());
			document.documentElement.removeEventListener('pointerleave', onLeave);
			canvas.removeEventListener('webglcontextlost', onLost);
			canvas.removeEventListener('webglcontextrestored', onRestore);
			release();
		};

		// wait for the driver to finish linking, so the first frame does not stall the page
		const boot = () => {
			frame = 0;
			if (disposed || gl.isContextLost()) return;
			if (
				parallel &&
				!all.every(({ program }) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))
			) {
				frame = requestAnimationFrame(boot);
				return;
			}
			if (!all.every(({ program }) => gl.getProgramParameter(program, gl.LINK_STATUS))) {
				dispose();
				return;
			}
			ready = true;
			resize();
			if (playIntro && !still) {
				introAt = performance.now() + 150;
				wake();
			}
		};
		boot();

		return () => {
			dispose();
			// free the GPU context once the canvas has left the page (not when only restarting)
			setTimeout(() => {
				if (!canvas.isConnected && !gl.isContextLost()) {
					gl.getExtension('WEBGL_lose_context')?.loseContext();
				}
			}, 0);
		};
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Ink palette, as hex colours; used when `rainbow` is off. */
		colors?: string[];
		/** Cycle through the whole spectrum instead of the palette. */
		rainbow?: boolean;
		/** How fast the colour shifts while moving; 0 keeps one colour per stroke. */
		colorSpeed?: number;
		/** How much ink each movement leaves. */
		intensity?: number;
		/** Width of the stroke and of the splash. */
		size?: number;
		/** How hard the cursor pushes the fluid. */
		force?: number;
		/** Strength of the curling eddies. */
		swirl?: number;
		/** How long the ink lingers; 2 lasts twice as long. */
		trail?: number;
		/** How long the fluid keeps moving once the cursor stops. */
		momentum?: number;
		/** Depth shading on the ripples, 0 to 1. */
		shading?: number;
		/** Soft bloom around the brightest ink, 0 to 1. */
		glow?: number;
		/** Simulation detail; lower is lighter on weak devices. */
		quality?: SplashCursorQuality;
		/** Burst a splash where you click or tap. */
		clickSplash?: boolean;
		/** Play a short stroke across the screen on mount. */
		intro?: boolean;
		/** Fill the parent instead of the viewport, and react only inside it. */
		contained?: boolean;
		/** Glowing ink for dark backgrounds, absorbing ink for light ones. */
		theme?: 'dark' | 'light';
		/** Stacking order over the content. */
		zIndex?: number;
		class?: string;
		style?: string;
	}

	let {
		colors = ['#19b378', '#6fddad', '#976bfc'],
		rainbow = false,
		colorSpeed = 1,
		intensity = 1,
		size = 1,
		force = 1,
		swirl = 3,
		trail = 1,
		momentum = 1,
		shading = 1,
		glow = 0,
		quality = 'high',
		clickSplash = true,
		intro = true,
		contained = false,
		theme = 'dark',
		zIndex = 50,
		class: className,
		style
	}: Props = $props();

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// bumped when the browser hands the GPU context back after losing it
	let restored = $state(0);

	const settings = $derived<Settings>({
		palette: (Array.isArray(colors) && colors.length ? colors : ['#ffffff']).map(parseColor),
		rainbow,
		colorSpeed: Math.max(0, colorSpeed),
		intensity: Math.max(0, intensity),
		size: Math.max(0.05, size),
		force: Math.max(0, force),
		swirl: Math.max(0, swirl),
		trail: Math.max(0.05, trail),
		momentum: Math.max(0.05, momentum),
		shading: clamp(shading, 0, 1),
		glow: clamp(glow, 0, 1),
		quality: quality in detail ? quality : 'high',
		clickSplash,
		contained,
		light: theme === 'light'
	});

	// the overlay is absolutely positioned, so a static parent has to become its containing block
	$effect(() => {
		const parent = root.parentElement;
		if (!contained || !parent || getComputedStyle(parent).position !== 'static') return;
		const previous = parent.style.position;
		parent.style.position = 'relative';
		return () => {
			parent.style.position = previous;
		};
	});

	// props are read lazily by the solver, so changing them never restarts it
	$effect(() => {
		void restored;
		return untrack(() =>
			createFluid(
				canvas,
				() => settings,
				intro,
				() => restored++
			)
		);
	});
</script>

<div
	bind:this={root}
	class={['splash-cursor', contained && 'contained', className]}
	style:z-index={zIndex}
	{style}
	aria-hidden="true"
>
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	.splash-cursor {
		position: fixed;
		inset: 0;
		pointer-events: none;
	}
	.contained {
		position: absolute;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
