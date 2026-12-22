<script module lang="ts">
	export type GlowCursorQuality = 'low' | 'medium' | 'high';

	/** A half-float render target. */
	interface Target {
		texture: WebGLTexture;
		fbo: WebGLFramebuffer;
		width: number;
		height: number;
		texel: [number, number];
	}

	/** Two targets that swap after each pass, so a pass can read last frame's values. */
	interface Pair {
		read: Target;
		write: Target;
		swap: () => void;
	}

	interface Targets {
		velocity: Pair;
		dye: Pair;
		forward: Target;
		back: Target;
		pressure: Pair;
		divergence: Target;
		bloom: Target[];
	}

	interface Pass {
		program: WebGLProgram;
		uniforms: Record<string, WebGLUniformLocation | null>;
	}

	// a stable-fluids solver: velocity is advected and made divergence-free each frame,
	// and the light (dye) rides on it; the dye channels are energy, heat and gas
	const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
uniform vec2 uTexel;
out vec2 vUv;
out vec2 vL;
out vec2 vR;
out vec2 vT;
out vec2 vB;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(uTexel.x, 0.0);
  vR = vUv + vec2(uTexel.x, 0.0);
  vT = vUv + vec2(0.0, uTexel.y);
  vB = vUv - vec2(0.0, uTexel.y);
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

	// stamps a soft capsule from uA to uB; mode 0 adds, 1 blends, 2 adds a swept gaussian, 3 blends one
	const splat = /* glsl */ `${header}
uniform sampler2D uTarget;
uniform float uAspect;
uniform vec2 uA;
uniform vec2 uB;
uniform float uRadius;
uniform float uWide;
uniform vec3 uValue;
uniform float uMode;
uniform float uStrength;
float erf(float x) {
  float x2 = x * x;
  float a = 0.147;
  return sign(x) * sqrt(1.0 - exp(-x2 * (1.2732395 + a * x2) / (1.0 + a * x2)));
}
float sweep(float along, float length, float across, float radius) {
  return exp(-across * across / (radius * radius)) * 0.5 * (erf(along / radius) - erf((along - length) / radius));
}
void main() {
  vec2 p = vec2(vUv.x * uAspect, vUv.y);
  vec2 a = vec2(uA.x * uAspect, uA.y);
  vec2 ab = vec2(uB.x * uAspect, uB.y) - a;
  float len = length(ab);
  vec2 dir = len > 1e-6 ? ab / len : vec2(1.0, 0.0);
  vec2 ap = p - a;
  vec3 base = texture(uTarget, vUv).xyz;
  if (uMode > 1.5) {
    float along = dot(ap, dir);
    float across = dot(ap, vec2(-dir.y, dir.x));
    if (uMode > 2.5) {
      outColor = vec4(mix(base, uValue, sweep(along, len, across, uRadius) * uStrength), 1.0);
      return;
    }
    vec3 add = vec3(uValue.xy * sweep(along, len, across, uRadius), uValue.z * sweep(along, len, across, uWide));
    outColor = vec4(base + add, 1.0);
    return;
  }
  float h = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-9), 0.0, 1.0);
  vec2 d = ap - ab * h;
  float r2 = dot(d, d);
  float falloff = exp(-r2 / (uRadius * uRadius));
  float wide = exp(-r2 / (uWide * uWide));
  vec3 result = uMode > 0.5 ? mix(base, uValue, falloff * uStrength) : base + vec3(uValue.xy * falloff, uValue.z * wide);
  outColor = vec4(result, 1.0);
}`;

	const advect = /* glsl */ `${header}
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 uVelocityTexel;
uniform float uDt;
uniform vec4 uDecay;
void main() {
  vec2 coord = vUv - uDt * texture(uVelocity, vUv).xy * uVelocityTexel;
  outColor = texture(uSource, coord) * uDecay;
}`;

	// second-order advection, clamped to the neighbourhood so it never overshoots
	const maccormack = /* glsl */ `${header}
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform sampler2D uForward;
uniform sampler2D uBack;
uniform vec2 uVelocityTexel;
uniform vec2 uSourceTexel;
uniform float uDt;
uniform vec4 uDecay;
void main() {
  vec2 coord = vUv - uDt * texture(uVelocity, vUv).xy * uVelocityTexel;
  vec4 forward = texture(uForward, vUv);
  vec4 corrected = forward + 0.5 * (texture(uSource, vUv) - texture(uBack, vUv));
  vec2 base = (floor(coord / uSourceTexel - 0.5) + 0.5) * uSourceTexel;
  vec4 a = texture(uSource, base);
  vec4 b = texture(uSource, base + vec2(uSourceTexel.x, 0.0));
  vec4 c = texture(uSource, base + vec2(0.0, uSourceTexel.y));
  vec4 d = texture(uSource, base + uSourceTexel);
  vec4 low = min(min(a, b), min(c, d));
  vec4 high = max(max(a, b), max(c, d));
  outColor = clamp(corrected, low, high) * uDecay;
}`;

	const divergence = /* glsl */ `${header}
uniform sampler2D uVelocity;
void main() {
  float left = texture(uVelocity, vL).x;
  float right = texture(uVelocity, vR).x;
  float top = texture(uVelocity, vT).y;
  float bottom = texture(uVelocity, vB).y;
  vec2 center = texture(uVelocity, vUv).xy;
  if (vL.x < 0.0) left = -center.x;
  if (vR.x > 1.0) right = -center.x;
  if (vT.y > 1.0) top = -center.y;
  if (vB.y < 0.0) bottom = -center.y;
  outColor = vec4(0.5 * (right - left + top - bottom), 0.0, 0.0, 1.0);
}`;

	const scale = /* glsl */ `${header}
uniform sampler2D uSource;
uniform float uValue;
void main() { outColor = texture(uSource, vUv) * uValue; }`;

	const pressure = /* glsl */ `${header}
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
void main() {
  float left = texture(uPressure, vL).x;
  float right = texture(uPressure, vR).x;
  float top = texture(uPressure, vT).x;
  float bottom = texture(uPressure, vB).x;
  float divergence = texture(uDivergence, vUv).x;
  outColor = vec4((left + right + bottom + top - divergence) * 0.25, 0.0, 0.0, 1.0);
}`;

	const gradient = /* glsl */ `${header}
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
void main() {
  float left = texture(uPressure, vL).x;
  float right = texture(uPressure, vR).x;
  float top = texture(uPressure, vT).x;
  float bottom = texture(uPressure, vB).x;
  vec2 velocity = texture(uVelocity, vUv).xy - vec2(right - left, top - bottom);
  outColor = vec4(velocity, 0.0, 1.0);
}`;

	// fresh light takes the main colour, cooling light and gas the secondary
	const shade = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uSecondary;
uniform float uIntensity;
uniform float uHotspot;
vec3 shade(vec3 dye) {
  float energy = max(dye.x, 0.0);
  float heat = clamp(dye.y, 0.0, energy);
  float gas = max(dye.z, 0.0);
  float fresh = heat / max(energy, 0.0001);
  vec3 tint = mix(uSecondary, uColor, fresh);
  return (tint * energy + uSecondary * gas + vec3(heat * heat * 0.3 * uHotspot)) * uIntensity;
}
`;

	const prefilter = /* glsl */ `${header}${shade}
uniform sampler2D uDye;
uniform vec2 uDyeTexel;
void main() {
  vec2 o = uDyeTexel * 0.5;
  vec3 light = shade(texture(uDye, vUv + vec2(-o.x, -o.y)).xyz);
  light += shade(texture(uDye, vUv + vec2(o.x, -o.y)).xyz);
  light += shade(texture(uDye, vUv + vec2(-o.x, o.y)).xyz);
  light += shade(texture(uDye, vUv + vec2(o.x, o.y)).xyz);
  outColor = vec4(light * 0.25, 1.0);
}`;

	const down = /* glsl */ `${header}
uniform sampler2D uSource;
uniform vec2 uSourceTexel;
void main() {
  vec2 o = uSourceTexel;
  vec3 color = texture(uSource, vUv).rgb * 4.0;
  color += texture(uSource, vUv + vec2(-o.x, -o.y)).rgb;
  color += texture(uSource, vUv + vec2(o.x, -o.y)).rgb;
  color += texture(uSource, vUv + vec2(-o.x, o.y)).rgb;
  color += texture(uSource, vUv + vec2(o.x, o.y)).rgb;
  outColor = vec4(color / 8.0, 1.0);
}`;

	const up = /* glsl */ `${header}
uniform sampler2D uSource;
uniform vec2 uSourceTexel;
void main() {
  vec2 o = uSourceTexel;
  vec3 color = texture(uSource, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
  color += texture(uSource, vUv + vec2(o.x * 2.0, 0.0)).rgb;
  color += texture(uSource, vUv + vec2(0.0, -o.y * 2.0)).rgb;
  color += texture(uSource, vUv + vec2(0.0, o.y * 2.0)).rgb;
  color += texture(uSource, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
  color += texture(uSource, vUv + vec2(o.x, -o.y)).rgb * 2.0;
  color += texture(uSource, vUv + vec2(-o.x, o.y)).rgb * 2.0;
  color += texture(uSource, vUv + vec2(o.x, o.y)).rgb * 2.0;
  outColor = vec4(color / 12.0, 1.0);
}`;

	// dark theme: tone-mapped light for screen blending; light theme: an ink that darkens
	const display = /* glsl */ `${header}${shade}
uniform sampler2D uDye;
uniform sampler2D uBloom;
uniform float uGlow;
uniform float uGrain;
uniform float uTime;
uniform float uLight;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec3 dye = texture(uDye, vUv).xyz;
  vec3 light = shade(dye);
  vec3 bloom = texture(uBloom, vUv).rgb * uGlow;
  float edge = smoothstep(0.0, 0.02, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
  float grain = 1.0 + (hash(gl_FragCoord.xy + fract(uTime * 13.7) * 97.0) - 0.5) * uGrain * 2.0;
  if (uLight > 0.5) {
    float energy = max(dye.x, 0.0);
    float heat = clamp(dye.y, 0.0, energy);
    float gas = max(dye.z, 0.0);
    float fresh = heat / max(energy, 0.0001);
    vec3 tint = mix(uSecondary, uColor, fresh);
    float halo = dot(bloom, vec3(0.2126, 0.7152, 0.0722));
    float density = 1.0 - exp(-((energy * 1.1 + gas * 0.8) * uIntensity + halo * 0.25));
    float tone = dot(tint, vec3(0.2126, 0.7152, 0.0722));
    vec3 ink = tint * min(1.0, 0.5 / max(tone, 0.001)) * mix(0.95, 0.72, smoothstep(0.5, 3.0, energy));
    ink = mix(ink, vec3(1.0), clamp(heat * heat * 0.05 * uHotspot, 0.0, 0.45));
    density = clamp(density * grain, 0.0, 1.0) * edge;
    outColor = vec4(ink * density, density);
  } else {
    vec3 color = 1.0 - exp(-(light + bloom) * grain);
    color *= edge;
    outColor = vec4(color, max(color.r, max(color.g, color.b)));
  }
}`;

	/** Grid sizes of the velocity field and the dye, along the short side. */
	const QUALITY: Record<GlowCursorQuality, { sim: number; dye: number }> = {
		low: { sim: 96, dye: 384 },
		medium: { sim: 128, dye: 576 },
		high: { sim: 160, dye: 768 }
	};
	const PRESSURE_STEPS = 20;
	const FLOW = 0.75;
	const BLOOM_LEVELS = 5;
	// #19b378, used until the colour prop is parsed
	const BRAND: number[] = [0.098, 0.702, 0.471];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function toHsv([r, g, b]: number[]): [number, number, number] {
		const max = Math.max(r, g, b);
		const delta = max - Math.min(r, g, b);
		let hue = 0;
		if (delta > 0) {
			if (max === r) hue = ((g - b) / delta) % 6;
			else if (max === g) hue = (b - r) / delta + 2;
			else hue = (r - g) / delta + 4;
		}
		return [(hue * 60 + 360) % 360, max > 0 ? delta / max : 0, max];
	}

	function fromHsv(hue: number, saturation: number, value: number): number[] {
		const h = (((hue % 360) + 360) % 360) / 60;
		const c = value * saturation;
		const x = c * (1 - Math.abs((h % 2) - 1));
		const m = value - c;
		const [r, g, b] =
			h < 1
				? [c, x, 0]
				: h < 2
					? [x, c, 0]
					: h < 3
						? [0, c, x]
						: h < 4
							? [0, x, c]
							: h < 5
								? [x, 0, c]
								: [c, 0, x];
		return [r + m, g + m, b + m];
	}
</script>

<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'color' | 'children'> {
		/** Any CSS colour for fresh light. */
		color?: string;
		/** Colour the light cools to; a slightly shifted `color` when left out. */
		secondaryColor?: string;
		intensity?: number;
		/** Core width of the trail, in px. */
		trailWidth?: number;
		/** How long the light stays, in seconds. */
		linger?: number;
		/** Strength of the bloom around the light. */
		glow?: number;
		/** White-hot core at the cursor. */
		hotspot?: number;
		/** How tightly the light follows the pointer, 0 to 1. */
		followSpeed?: number;
		/** Film grain, 0 for none. */
		grain?: number;
		/** Click for a burst of light. */
		clickBurst?: boolean;
		/** Simulation resolution. */
		quality?: GlowCursorQuality;
		/** Glowing light for dark backgrounds, or ink for light ones. */
		theme?: 'dark' | 'light';
		/** A CSS mix-blend-mode; screen on dark and normal on light by default. */
		blendMode?: string;
		maxDevicePixelRatio?: number;
		enabled?: boolean;
		/** Content laid over the light. */
		children?: Snippet;
	}

	let {
		color = '#19b378',
		secondaryColor,
		intensity = 1.3,
		trailWidth = 3,
		linger = 1.4,
		glow = 1.2,
		hotspot = 0.8,
		followSpeed = 0.6,
		grain = 0,
		clickBurst = true,
		quality = 'high',
		theme = 'dark',
		blendMode,
		maxDevicePixelRatio = 2,
		enabled = true,
		children,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;

	const options = $derived({
		intensity: Math.max(0, intensity),
		trailWidth: clamp(trailWidth, 0.5, 40),
		linger: clamp(linger, 0.1, 10),
		glow: Math.max(0, glow),
		hotspot: Math.max(0, hotspot),
		followSpeed: clamp(followSpeed, 0, 1),
		grain: Math.max(0, grain),
		quality: quality in QUALITY ? quality : 'high'
	});
	const blend = $derived(blendMode ?? (theme === 'light' ? 'normal' : 'screen'));

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		if (!gl) return;
		const lose = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
		if (!gl.getExtension('EXT_color_buffer_float')) return lose;

		const compile = (type: number, source: string) => {
			const shader = gl.createShader(type);
			if (!shader) return null;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
			gl.deleteShader(shader);
			return null;
		};
		const vertexShader = compile(gl.VERTEX_SHADER, vertex);
		if (!vertexShader) return lose;

		const build = (source: string): Pass | null => {
			const fragmentShader = compile(gl.FRAGMENT_SHADER, source);
			const program = gl.createProgram();
			if (!fragmentShader) return null;
			gl.attachShader(program, vertexShader);
			gl.attachShader(program, fragmentShader);
			gl.bindAttribLocation(program, 0, 'aPosition');
			gl.linkProgram(program);
			gl.deleteShader(fragmentShader);
			if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
				gl.deleteProgram(program);
				return null;
			}
			const uniforms: Pass['uniforms'] = {};
			for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
				const info = gl.getActiveUniform(program, i);
				if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
			}
			return { program, uniforms };
		};
		const built = {
			splat: build(splat),
			advect: build(advect),
			maccormack: build(maccormack),
			divergence: build(divergence),
			scale: build(scale),
			pressure: build(pressure),
			gradient: build(gradient),
			prefilter: build(prefilter),
			down: build(down),
			up: build(up),
			display: build(display)
		};
		if (Object.values(built).some((pass) => !pass)) return lose;
		const pass = built as Record<keyof typeof built, Pass>;

		const vao = gl.createVertexArray();
		const buffer = gl.createBuffer();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		// a 1x1 canvas turns any CSS colour into RGB
		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

		const view = { width: 1, height: 1, ratio: 1 };
		const pointer = { x: 0, y: 0, inside: false };
		const emitter = { x: 0, y: 0, vx: 0, vy: 0, px: 0, py: 0 };
		const bursts: [number, number][] = [];
		let colorKey = '';
		let main = BRAND;
		let cool = BRAND;
		let ready = false;
		let activeAt = -Infinity;
		let time = 0;
		let allocated = '';
		let targets: Targets | null = null;
		let frame = 0;
		let last = 0;
		let alive = true;
		let visible = true;
		let resizePending = false;

		const pixelRatio = () => Math.min(devicePixelRatio || 1, Math.max(0.5, maxDevicePixelRatio || 2));
		const toRgb = (value: string, fallback: number[]) => {
			if (!probe || !value) return fallback;
			probe.clearRect(0, 0, 1, 1);
			probe.fillStyle = '#000000';
			probe.fillStyle = /^[0-9a-f]{3,8}$/i.test(value) ? `#${value}` : value;
			probe.fillRect(0, 0, 1, 1);
			const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
			return [r / 255, g / 255, b / 255];
		};
		const resolveColors = () => {
			const key = `${color}|${secondaryColor ?? ''}`;
			if (key === colorKey) return;
			colorKey = key;
			main = toRgb(String(color), BRAND);
			if (secondaryColor) cool = toRgb(String(secondaryColor), main);
			else {
				const [hue, saturation, value] = toHsv(main);
				cool = fromHsv(hue + 8, Math.min(1, saturation * 1.1 + 0.05), value);
			}
		};

		const createTarget = (
			width: number,
			height: number,
			internalFormat: number,
			format: number,
			filter: number
		): Target => {
			const texture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texImage2D(
				gl.TEXTURE_2D,
				0,
				internalFormat,
				width,
				height,
				0,
				format,
				gl.HALF_FLOAT,
				null
			);
			const fbo = gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
			gl.viewport(0, 0, width, height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			return { texture, fbo, width, height, texel: [1 / width, 1 / height] };
		};
		const createPair = (...args: Parameters<typeof createTarget>): Pair => {
			const pair: Pair = {
				read: createTarget(...args),
				write: createTarget(...args),
				swap: () => ([pair.read, pair.write] = [pair.write, pair.read])
			};
			return pair;
		};
		const allTargets = (t: Targets) => [
			t.velocity.read,
			t.velocity.write,
			t.dye.read,
			t.dye.write,
			t.pressure.read,
			t.pressure.write,
			t.divergence,
			t.forward,
			t.back,
			...t.bloom
		];
		const release = () => {
			if (!targets) return;
			for (const target of allTargets(targets)) {
				gl.deleteTexture(target.texture);
				gl.deleteFramebuffer(target.fbo);
			}
			targets = null;
		};
		const clearFields = () => {
			if (!targets) return;
			gl.clearColor(0, 0, 0, 0);
			for (const target of allTargets(targets).slice(0, 6)) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
				gl.clear(gl.COLOR_BUFFER_BIT);
			}
		};

		const allocate = () => {
			const { quality } = options;
			const key = `${quality}|${view.width}|${view.height}|${canvas.width}|${canvas.height}`;
			if (key === allocated && targets) return;
			release();
			allocated = key;
			const preset = QUALITY[quality];
			const aspect = view.width / view.height;
			const dims = (base: number) =>
				aspect >= 1 ? [Math.round(base * aspect), base] : [base, Math.round(base / aspect)];
			const [simW, simH] = dims(preset.sim);
			let [dyeW, dyeH] = dims(preset.dye);
			// never finer than the canvas itself
			const shrink = Math.min(1, canvas.width / dyeW, canvas.height / dyeH);
			dyeW = Math.max(2, Math.round(dyeW * shrink));
			dyeH = Math.max(2, Math.round(dyeH * shrink));
			const bloom: Target[] = [];
			for (let i = 1; i <= BLOOM_LEVELS; i++)
				bloom.push(
					createTarget(
						Math.max(1, dyeW >> i),
						Math.max(1, dyeH >> i),
						gl.RGBA16F,
						gl.RGBA,
						gl.LINEAR
					)
				);
			targets = {
				velocity: createPair(simW, simH, gl.RG16F, gl.RG, gl.LINEAR),
				dye: createPair(dyeW, dyeH, gl.RGBA16F, gl.RGBA, gl.LINEAR),
				forward: createTarget(dyeW, dyeH, gl.RGBA16F, gl.RGBA, gl.LINEAR),
				back: createTarget(dyeW, dyeH, gl.RGBA16F, gl.RGBA, gl.LINEAR),
				pressure: createPair(simW, simH, gl.R16F, gl.RED, gl.NEAREST),
				divergence: createTarget(simW, simH, gl.R16F, gl.RED, gl.NEAREST),
				bloom
			};
		};

		const applyResize = () => {
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			view.ratio = pixelRatio();
			const width = Math.max(1, Math.round(view.width * view.ratio));
			const height = Math.max(1, Math.round(view.height * view.ratio));
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			}
			allocate();
		};

		const draw = (target: Target | null) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null);
			gl.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};
		const use = (current: Pass, texel: number[]) => {
			gl.useProgram(current.program);
			if (current.uniforms.uTexel) gl.uniform2f(current.uniforms.uTexel, texel[0], texel[1]);
			return current.uniforms;
		};
		const bind = (unit: number, target: Target) => {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, target.texture);
			return unit;
		};

		/** Stamps into `pair` along a..b, in px; see the splat shader for the modes. */
		const stamp = (
			pair: Pair,
			[ax, ay, bx, by]: number[],
			radius: number,
			value: number[],
			mode: number,
			strength: number,
			wide = radius
		) => {
			const u = use(pass.splat, pair.read.texel);
			gl.uniform1i(u.uTarget, bind(0, pair.read));
			gl.uniform1f(u.uAspect, view.width / view.height);
			gl.uniform2f(u.uA, ax / view.width, 1 - ay / view.height);
			gl.uniform2f(u.uB, bx / view.width, 1 - by / view.height);
			gl.uniform1f(u.uRadius, radius / view.height);
			gl.uniform1f(u.uWide, wide / view.height);
			gl.uniform3f(u.uValue, value[0], value[1], value[2]);
			gl.uniform1f(u.uMode, mode);
			gl.uniform1f(u.uStrength, strength);
			draw(pair.write);
			pair.swap();
		};

		/** A velocity in px per second as velocity-grid cells per second, y up. */
		const toGrid = (vx: number, vy: number) => {
			const { velocity } = targets!;
			return [
				(vx * velocity.read.width) / view.width,
				(-vy * velocity.read.height) / view.height,
				0
			];
		};
		// at least about one dye cell, so a thin trail does not alias away
		const lightRadius = () =>
			Math.max(options.trailWidth * 0.5, (view.height / targets!.dye.read.height) * 0.9);

		const emit = (dt: number, now: number) => {
			const { velocity, dye } = targets!;
			emitter.px = emitter.x;
			emitter.py = emitter.y;
			if (still || options.followSpeed >= 1) {
				emitter.x = pointer.x;
				emitter.y = pointer.y;
			} else {
				// a critically damped spring toward the pointer, in 4 ms steps
				const omega = 10 + options.followSpeed * 50;
				const steps = Math.max(1, Math.ceil(dt / 0.004));
				const h = dt / steps;
				for (let k = 0; k < steps; k++) {
					emitter.vx += (omega * omega * (pointer.x - emitter.x) - 2 * omega * emitter.vx) * h;
					emitter.vy += (omega * omega * (pointer.y - emitter.y) - 2 * omega * emitter.vy) * h;
					emitter.x += emitter.vx * h;
					emitter.y += emitter.vy * h;
				}
			}
			const dx = emitter.x - emitter.px;
			const dy = emitter.y - emitter.py;
			if (Math.hypot(dx, dy) < 0.05 || !enabled) return;
			const radius = lightRadius();
			const path = [emitter.px, emitter.py, emitter.x, emitter.y];
			if (!still) {
				const push = toGrid(dx / Math.max(dt, 1e-3), dy / Math.max(dt, 1e-3));
				stamp(velocity, path, radius * 4 + 18, push, 3, FLOW * 0.6);
			}
			stamp(dye, path, radius, [5.6, 5.6, 0.7], 2, 1, radius * 5 + 6);
			activeAt = now;
		};

		const burst = (x: number, y: number, now: number) => {
			const { velocity, dye } = targets!;
			const radius = lightRadius();
			const jets = 6;
			const base = Math.random() * Math.PI * 2;
			for (let k = 0; k < jets; k++) {
				const angle = base + (k / jets) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
				const [cx, cy] = [Math.cos(angle), Math.sin(angle)];
				const reach = 20 + Math.random() * 14;
				const path = [x + cx * 3, y + cy * 3, x + cx * reach, y + cy * reach];
				// jets swirl a little off their own direction
				if (!still) {
					const swirl = toGrid(Math.cos(angle + 0.6) * 760, Math.sin(angle + 0.6) * 760);
					stamp(velocity, path, 18, swirl, 1, 0.9);
				}
				stamp(dye, path, radius * 1.1, [2.4, 2.4, 0.3], 0, 1, radius * 5 + 6);
			}
			stamp(dye, [x, y, x + 0.01, y], radius * 2.2, [1.8, 1.8, 0.4], 0, 1, radius * 7 + 10);
			activeAt = now;
		};

		const step = (dt: number) => {
			const { velocity, dye, pressure, divergence, forward, back } = targets!;
			if (!still) {
				let u = use(pass.divergence, velocity.read.texel);
				gl.uniform1i(u.uVelocity, bind(0, velocity.read));
				draw(divergence);

				// start the solve from most of last frame's pressure
				u = use(pass.scale, pressure.read.texel);
				gl.uniform1i(u.uSource, bind(0, pressure.read));
				gl.uniform1f(u.uValue, 0.8);
				draw(pressure.write);
				pressure.swap();

				u = use(pass.pressure, pressure.read.texel);
				gl.uniform1i(u.uDivergence, bind(1, divergence));
				for (let i = 0; i < PRESSURE_STEPS; i++) {
					gl.uniform1i(u.uPressure, bind(0, pressure.read));
					draw(pressure.write);
					pressure.swap();
				}

				u = use(pass.gradient, velocity.read.texel);
				gl.uniform1i(u.uPressure, bind(0, pressure.read));
				gl.uniform1i(u.uVelocity, bind(1, velocity.read));
				draw(velocity.write);
				velocity.swap();

				u = use(pass.advect, velocity.read.texel);
				gl.uniform2f(u.uVelocityTexel, ...velocity.read.texel);
				gl.uniform1i(u.uVelocity, bind(0, velocity.read));
				gl.uniform1i(u.uSource, bind(0, velocity.read));
				gl.uniform1f(u.uDt, dt);
				const calm = Math.exp(-dt * 1.2);
				gl.uniform4f(u.uDecay, calm, calm, 1, 1);
				draw(velocity.write);
				velocity.swap();
			}

			// energy, heat and gas fade at their own rates
			const { linger } = options;
			const decay = [0.8, 0.2, 1.2].map((share) => Math.exp((-dt * 4.6) / (linger * share)));
			let u = use(pass.advect, dye.read.texel);
			gl.uniform2f(u.uVelocityTexel, ...velocity.read.texel);
			gl.uniform1i(u.uVelocity, bind(0, velocity.read));
			gl.uniform1i(u.uSource, bind(1, dye.read));
			if (still) {
				// no drift: the light only fades where it was drawn
				gl.uniform1f(u.uDt, 0);
				gl.uniform4f(u.uDecay, decay[0], decay[1], decay[2], 1);
				draw(dye.write);
				dye.swap();
				return;
			}
			gl.uniform1f(u.uDt, dt);
			gl.uniform4f(u.uDecay, 1, 1, 1, 1);
			draw(forward);
			gl.uniform1i(u.uSource, bind(1, forward));
			gl.uniform1f(u.uDt, -dt);
			draw(back);
			u = use(pass.maccormack, dye.read.texel);
			gl.uniform2f(u.uVelocityTexel, ...velocity.read.texel);
			gl.uniform2f(u.uSourceTexel, ...dye.read.texel);
			gl.uniform1i(u.uVelocity, bind(0, velocity.read));
			gl.uniform1i(u.uSource, bind(1, dye.read));
			gl.uniform1i(u.uForward, bind(2, forward));
			gl.uniform1i(u.uBack, bind(3, back));
			gl.uniform1f(u.uDt, dt);
			gl.uniform4f(u.uDecay, decay[0], decay[1], decay[2], 1);
			draw(dye.write);
			dye.swap();
		};

		const setShade = (u: Pass['uniforms']) => {
			gl.uniform3f(u.uColor, main[0], main[1], main[2]);
			gl.uniform3f(u.uSecondary, cool[0], cool[1], cool[2]);
			gl.uniform1f(u.uIntensity, options.intensity);
			gl.uniform1f(u.uHotspot, options.hotspot);
		};

		const render = () => {
			const { dye, bloom } = targets!;
			const { glow } = options;
			if (glow > 0) {
				let u = use(pass.prefilter, bloom[0].texel);
				gl.uniform1i(u.uDye, bind(0, dye.read));
				gl.uniform2f(u.uDyeTexel, ...dye.read.texel);
				setShade(u);
				draw(bloom[0]);
				u = use(pass.down, bloom[0].texel);
				for (let i = 1; i < bloom.length; i++) {
					gl.uniform1i(u.uSource, bind(0, bloom[i - 1]));
					gl.uniform2f(u.uSourceTexel, ...bloom[i - 1].texel);
					draw(bloom[i]);
				}
				gl.enable(gl.BLEND);
				gl.blendFunc(gl.ONE, gl.ONE);
				u = use(pass.up, bloom[0].texel);
				for (let i = bloom.length - 1; i > 0; i--) {
					gl.uniform1i(u.uSource, bind(0, bloom[i]));
					gl.uniform2f(u.uSourceTexel, ...bloom[i].texel);
					draw(bloom[i - 1]);
				}
				gl.disable(gl.BLEND);
			}
			const u = use(pass.display, [1 / canvas.width, 1 / canvas.height]);
			gl.uniform1i(u.uDye, bind(0, dye.read));
			gl.uniform1i(u.uBloom, bind(1, bloom[0]));
			setShade(u);
			gl.uniform1f(u.uGlow, glow > 0 ? (glow * 1.4) / BLOOM_LEVELS : 0);
			gl.uniform1f(u.uGrain, options.grain);
			gl.uniform1f(u.uTime, time);
			gl.uniform1f(u.uLight, theme === 'light' ? 1 : 0);
			draw(null);
		};

		const blank = () => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
		};

		const tick = (now: number) => {
			frame = 0;
			if (resizePending || Math.abs(pixelRatio() - view.ratio) > 0.01) {
				resizePending = false;
				applyResize();
			}
			if (!alive || !visible || document.hidden) return;
			const dt = last ? Math.min(1 / 30, (now - last) / 1000) : 1 / 60;
			last = now;
			time += dt;
			allocate();
			resolveColors();
			gl.bindVertexArray(vao);
			gl.disable(gl.BLEND);

			if (ready) emit(dt, now);
			for (const [x, y] of bursts.splice(0)) burst(x, y, now);
			step(dt);
			render();

			// sleep once the light has faded and the emitter has stopped
			const quiet = now - activeAt > options.linger * 1200 + 900;
			if (quiet && Math.hypot(emitter.vx, emitter.vy) < 1) {
				clearFields();
				blank();
				last = 0;
				return;
			}
			frame = requestAnimationFrame(tick);
		};
		const wake = () => {
			if (!frame && alive && visible && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};
		const onMove = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (!inside) {
				if (pointer.inside) onLeave();
				return;
			}
			if (!ready) {
				Object.assign(emitter, { x, y, px: x, py: y, vx: 0, vy: 0 });
				ready = true;
			}
			Object.assign(pointer, { x, y, inside: true });
			wake();
		};
		const onDown = (event: PointerEvent) => {
			if (!clickBurst || !enabled) return;
			const { x, y, inside } = locate(event);
			if (!inside) return;
			bursts.push([x, y]);
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			ready = false;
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
		resizer.observe(container);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				last = 0;
				wake();
			}
		});
		watcher.observe(container);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resizePending = true;
		wake();
		blank();

		return () => {
			alive = false;
			cancelAnimationFrame(frame);
			resizer.disconnect();
			watcher.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			release();
			for (const item of Object.values(pass)) gl.deleteProgram(item.program);
			gl.deleteShader(vertexShader);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			lose();
		};
	});
</script>

<div bind:this={container} class={['glow-cursor', className]} {...rest}>
	<canvas bind:this={canvas} style:mix-blend-mode={blend} aria-hidden="true"></canvas>
	{#if children}
		<div class="content">{@render children()}</div>
	{/if}
</div>

<style>
	.glow-cursor {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
		user-select: none;
	}
	.content {
		position: relative;
		z-index: 1;
		width: 100%;
		height: 100%;
	}
</style>
