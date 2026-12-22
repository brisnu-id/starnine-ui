<script module lang="ts">
	export type PrismaticBurstAnimation = 'rotate' | 'rotate3d' | 'hover';
	export type PrismaticBurstQuality = 'low' | 'medium' | 'high';

	type Uniforms = Record<string, WebGLUniformLocation | null>;

	interface Shader {
		program: WebGLProgram;
		uniforms: Uniforms;
	}

	/** An offscreen texture plus the framebuffer that draws into it. */
	interface Target {
		texture: WebGLTexture | null;
		framebuffer: WebGLFramebuffer | null;
		width: number;
		height: number;
	}

	const BLOOM_LEVELS = 4;
	const MAX_PULSES = 4;
	/** Share of the canvas resolution the rays are drawn at, per quality. */
	const QUALITY: Record<PrismaticBurstQuality, number> = { low: 0.35, medium: 0.5, high: 0.7 };
	const MIN_SCALE = 0.2;
	const INTRO_SECONDS = 2.4;
	const PULSE_LIFE = 1.5;
	const ANIMATIONS: Record<PrismaticBurstAnimation, number> = { rotate: 0, rotate3d: 1, hover: 2 };

	const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	const burstFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform vec2 uResolution;
uniform float uTime;
uniform float uPhase;
uniform float uIntensity;
uniform mat3 uOrient;
uniform int uColorCount;
uniform float uDistort;
uniform vec2 uOffset;
uniform sampler2D uGradient;
uniform float uNoiseAmount;
uniform int uRayCount;
uniform float uZoom;
uniform float uRayWidth;
uniform float uTwist;
uniform float uFlow;
uniform float uCenterFade;
uniform vec4 uPointer;
uniform vec4 uPulses[${MAX_PULSES}];
uniform vec3 uIntro;
uniform float uEncode;
out vec4 outColor;

float hash21(vec2 p) {
  p = floor(p);
  float f = 52.9829189 * fract(dot(p, vec2(0.065, 0.005)));
  return fract(f);
}

mat2 rot30() {
  return mat2(0.8, -0.5, 0.5, 0.8);
}

float layeredNoise(vec2 fragPx) {
  vec2 p = mod(fragPx + vec2(uTime * 30.0, -uTime * 21.0), 1024.0);
  vec2 q = rot30() * p;
  float n = 0.0;
  n += 0.40 * hash21(q);
  n += 0.25 * hash21(q * 2.0 + 17.0);
  n += 0.20 * hash21(q * 4.0 + 47.0);
  n += 0.10 * hash21(q * 8.0 + 113.0);
  n += 0.05 * hash21(q * 16.0 + 191.0);
  return n;
}

float edgeFade(vec2 frag, vec2 res, vec2 offset) {
  vec2 toC = frag - 0.5 * res - offset;
  float r = length(toC) / (0.5 * min(res.x, res.y) * uCenterFade);
  float x = clamp(r, 0.0, 1.0);
  float q = x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
  float s = q * 0.5;
  s = pow(s, 1.5);
  float tail = 1.0 - pow(1.0 - s, 2.0);
  s = mix(s, tail, 0.2);
  float dn = (layeredNoise(frag * 0.15) - 0.5) * 0.0015 * s;
  return clamp(s + dn, 0.0, 1.0);
}

vec2 rot2(vec2 v, float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c) * v;
}

float bendAngle(vec3 q, float t) {
  return 0.8 * sin(q.x * 0.55 + t * 0.6) + 0.7 * sin(q.y * 0.50 - t * 0.5) + 0.6 * sin(q.z * 0.60 + t * 0.7);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  float t = uPhase;
  float jitterAmp = 0.1 * clamp(uNoiseAmount, 0.0, 1.0);
  vec2 centered = 2.0 * (frag - uOffset) - uResolution;
  vec3 dir = normalize(vec3(centered, uResolution.y * max(uZoom, 1e-3)));
  float marchT = 0.0;
  vec3 col = vec3(0.0);
  float n = layeredNoise(frag);
  float amp = clamp(uDistort, 0.0, 50.0) * 0.15;
  float edge = 0.5 - 0.35 * (uRayWidth - 1.0);
  mat2 twist = mat2(1.0);
  if (uTwist != 0.0) {
    float a = uTwist * length(centered) / uResolution.y;
    float c = cos(a);
    float s = sin(a);
    twist = mat2(c, s, -s, c);
  }

  for (int i = 0; i < 44; ++i) {
    vec3 P = marchT * dir;
    P.z -= 2.0;
    float rad = length(P);
    vec3 Pl = P * (10.0 / max(rad, 1e-6));
    if (uTwist != 0.0) Pl.xy = twist * Pl.xy;
    Pl = uOrient * Pl;

    float stepLen = min(rad - 0.3, n * jitterAmp) + 0.1;

    vec3 Pb = Pl;
    if (amp > 0.0) {
      float grow = smoothstep(0.35, 3.0, marchT);
      float a1 = amp * grow * bendAngle(Pl * 0.6, t);
      float a2 = 0.5 * amp * grow * bendAngle(Pl.zyx * 0.5 + 3.1, t * 0.9);
      Pb.xz = rot2(Pb.xz, a1);
      Pb.xy = rot2(Pb.xy, a2);
    }

    float rayPattern = smoothstep(
      edge,
      edge + 0.2,
      sin(Pb.x + cos(Pb.y) * cos(Pb.z)) * sin(Pb.z + sin(Pb.y) * cos(Pb.x + t))
    );

    if (uRayCount > 0) {
      float ang = atan(Pb.y, Pb.x);
      float comb = 0.5 + 0.5 * cos(float(uRayCount) * ang);
      comb = pow(comb, 3.0);
      rayPattern *= smoothstep(0.15, 0.95, comb);
    }

    float depth = marchT - uFlow;
    vec3 spectral;
    if (uColorCount > 0) {
      float saw = fract(depth * 0.25);
      float tRay = saw * saw * (3.0 - 2.0 * saw);
      spectral = 2.0 * texture(uGradient, vec2(clamp(tRay, 0.0, 1.0), 0.5)).rgb;
    } else {
      spectral = 1.0 + cos(depth * 3.0 + vec3(0.0, 1.0, 2.0));
    }

    col += (0.05 / (0.4 + stepLen)) * smoothstep(5.0, 0.0, rad) * spectral * rayPattern;
    marchT += stepLen;
  }

  col *= edgeFade(frag, uResolution, uOffset);
  col *= uIntensity;

  float unit = 0.5 * min(uResolution.x, uResolution.y);
  float radius = length(frag - 0.5 * uResolution - uOffset) / unit;
  float lift = 1.0;
  for (int k = 0; k < ${MAX_PULSES}; k++) {
    vec4 pulse = uPulses[k];
    if (pulse.y <= 0.0) continue;
    float d = (radius - pulse.x) / pulse.z;
    lift += pulse.y * exp(-d * d) + pulse.w;
  }
  if (uPointer.z > 0.0) {
    vec2 m = (frag - uPointer.xy) / unit;
    lift += uPointer.z * exp(-dot(m, m) / max(uPointer.w * uPointer.w, 1e-4));
  }
  if (uIntro.z > 0.0) {
    vec2 toC = frag - 0.5 * uResolution - uOffset;
    float ang = atan(toC.y, toC.x);
    float streak = 0.5 + 0.22 * sin(ang * 5.0 + 1.3) + 0.16 * sin(ang * 13.0 + 4.1) + 0.12 * sin(ang * 29.0 + 2.2);
    float front = uIntro.x * (0.7 + 0.3 * streak);
    float d = (radius - front) / 0.2;
    lift += uIntro.y * exp(-d * d);
    lift *= smoothstep(front, front - 0.5, radius);
  }

  outColor = vec4(col * lift * uEncode, 1.0);
}`;

	const downsampleFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uTarget;
uniform vec2 uTexel;
uniform float uLimit;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uTarget;
  vec3 color = texture(uSource, uv - uTexel).rgb;
  color += texture(uSource, uv + uTexel).rgb;
  color += texture(uSource, uv + vec2(uTexel.x, -uTexel.y)).rgb;
  color += texture(uSource, uv + vec2(-uTexel.x, uTexel.y)).rgb;
  outColor = vec4(min(color * 0.25, vec3(uLimit)), 1.0);
}`;

	const blurFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uTarget;
uniform vec2 uStep;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uTarget;
  vec3 color = texture(uSource, uv).rgb * 0.181862;
  color += (texture(uSource, uv + uStep * 1.423135).rgb + texture(uSource, uv - uStep * 1.423135).rgb) * 0.284316;
  color += (texture(uSource, uv + uStep * 3.326702).rgb + texture(uSource, uv - uStep * 3.326702).rgb) * 0.106598;
  color += (texture(uSource, uv + uStep * 5.242989).rgb + texture(uSource, uv - uStep * 5.242989).rgb) * 0.018156;
  outColor = vec4(color, 1.0);
}`;

	const compositeFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform vec2 uSceneSize;
uniform sampler2D uBloom0;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform sampler2D uBloom3;
uniform vec2 uView;
uniform float uExact;
uniform float uDecode;
uniform float uBloom;
uniform float uFade;
uniform float uLightMode;
out vec4 outColor;

vec3 tap(vec2 uv) {
  return textureLod(uScene, uv, 0.0).rgb;
}

vec3 bicubic(vec2 uv) {
  vec2 position = uv * uSceneSize;
  vec2 center = floor(position - 0.5) + 0.5;
  vec2 f = position - center;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (center - 1.0) / uSceneSize;
  vec2 t3 = (center + 2.0) / uSceneSize;
  vec2 t12 = (center + w2 / w12) / uSceneSize;
  vec3 result = tap(vec2(t0.x, t0.y)) * w0.x * w0.y;
  result += tap(vec2(t12.x, t0.y)) * w12.x * w0.y;
  result += tap(vec2(t3.x, t0.y)) * w3.x * w0.y;
  result += tap(vec2(t0.x, t12.y)) * w0.x * w12.y;
  result += tap(vec2(t12.x, t12.y)) * w12.x * w12.y;
  result += tap(vec2(t3.x, t12.y)) * w3.x * w12.y;
  result += tap(vec2(t0.x, t3.y)) * w0.x * w3.y;
  result += tap(vec2(t12.x, t3.y)) * w12.x * w3.y;
  result += tap(vec2(t3.x, t3.y)) * w3.x * w3.y;
  return max(result, 0.0);
}

float smootherstep01(float t) {
  t = clamp(t, 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uView;
  vec3 col = uExact > 0.5 ? texelFetch(uScene, ivec2(gl_FragCoord.xy), 0).rgb : bicubic(uv);
  if (uBloom > 0.0) {
    vec3 halo = texture(uBloom0, uv).rgb * 0.42;
    halo += texture(uBloom1, uv).rgb * 0.3;
    halo += texture(uBloom2, uv).rgb * 0.18;
    halo += texture(uBloom3, uv).rgb * 0.1;
    col += halo * uBloom * (uLightMode > 0.5 ? 0.25 : 1.0);
  }
  col = clamp(col * uDecode, 0.0, 1.0);

  float mask = 1.0;
  float edge = uFade * 0.5;
  if (edge > 0.0) {
    mask *= smootherstep01(uv.x / edge) * smootherstep01((1.0 - uv.x) / edge);
    mask *= smootherstep01(uv.y / edge) * smootherstep01((1.0 - uv.y) / edge);
  }

  if (uLightMode > 0.5) {
    float energy = max(max(col.r, col.g), col.b);
    vec3 hue = col / max(energy, 0.0001);
    float neutral = min(hue.r, min(hue.g, hue.b));
    hue = max(hue - vec3(neutral * 0.68), vec3(0.0));
    hue /= max(max(hue.r, max(hue.g, hue.b)), 0.0001);
    vec3 pigment = mix(hue, hue * hue, 0.24) * 0.64;
    float coverage = smoothstep(0.001, 0.32, energy);
    coverage = pow(coverage, 0.72) * 0.92 * mask;
    outColor = vec4(pigment * coverage, coverage);
  } else {
    col *= mask;
    outColor = vec4(col, max(col.r, max(col.g, col.b)));
  }
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Offsets may come as 12 or '12px'. */
	function toPx(value?: number | string | null) {
		if (value == null) return 0;
		if (typeof value === 'number') return value;
		const parsed = parseFloat(value.trim().replace('px', ''));
		return Number.isNaN(parsed) ? 0 : parsed;
	}

	// 3x3 rotations, column-major like GLSL's mat3
	const rotX = (a: number) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
	const rotY = (a: number) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
	const rotZ = (a: number) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];

	function multiply(a: ArrayLike<number>, b: ArrayLike<number>) {
		const out = new Float32Array(9);
		for (let col = 0; col < 3; col++) {
			for (let row = 0; row < 3; row++) {
				out[col * 3 + row] =
					a[row] * b[col * 3] + a[3 + row] * b[col * 3 + 1] + a[6 + row] * b[col * 3 + 2];
			}
		}
		return out;
	}

	function shaderOf(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	/** Compiles and links the shared vertex shader with one fragment shader. */
	function build(gl: WebGL2RenderingContext, fragmentSource: string): Shader | null {
		const vert = shaderOf(gl, gl.VERTEX_SHADER, vertex);
		const frag = shaderOf(gl, gl.FRAGMENT_SHADER, fragmentSource);
		const program = gl.createProgram();
		if (!vert || !frag || !program) return null;
		gl.attachShader(program, vert);
		gl.attachShader(program, frag);
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		gl.deleteShader(vert);
		gl.deleteShader(frag);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Uniforms = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i);
			// arrays are reported as "name[0]"
			if (info)
				uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
		/** CSS colours the rays cycle through; an empty list uses the full spectrum. */
		colors?: string[];
		/** Overall brightness. */
		intensity?: number;
		speed?: number;
		/** `hover` tilts the burst with the pointer instead of rotating it. */
		animationType?: PrismaticBurstAnimation;
		/** Bends the rays; 0 keeps them straight. */
		distort?: number;
		/** Number of rays in a ring; 0 leaves the free pattern. */
		rayCount?: number;
		rayWidth?: number;
		zoom?: number;
		/** Twists the burst around its centre. */
		twist?: number;
		/** Slides the colours along the rays. */
		flow?: number;
		/** How far from the centre the rays reach full strength. */
		centerFade?: number;
		/** Noise that breaks up banding, 0.3 to 1. */
		grain?: number;
		/** Soft bloom around bright rays. */
		glow?: number;
		/** Moves the centre, in px. */
		offset?: { x?: number | string; y?: number | string };
		/** The burst leans toward the pointer. */
		mouseInteraction?: boolean;
		mouseStrength?: number;
		/** How lazily the burst follows the pointer, 0 to 1. */
		hoverDampness?: number;
		/** A click sends a wave of light outward. */
		clickBurst?: boolean;
		/** Burst out from the centre on first load. */
		intro?: boolean;
		/** Fades the edges into the page, 0 to 1. */
		fade?: number;
		/** Resolution the rays are drawn at, before it is scaled up. */
		quality?: PrismaticBurstQuality;
		/** Overrides quality with a 0.2 to 1 share of the canvas size. */
		resolution?: number;
		/** Draw as pigment on a light background. */
		lightMode?: boolean;
		/** CSS mix-blend-mode of the canvas. */
		mixBlendMode?: string;
		paused?: boolean;
		/** Device pixel ratio to draw at; defaults to the screen's, capped at 2. */
		dpr?: number;
	}

	let {
		colors = ['#19b378', '#6fddad', '#a3eccb'],
		intensity = 2,
		speed = 0.5,
		animationType = 'rotate3d',
		distort = 0,
		rayCount = 0,
		rayWidth = 1,
		zoom = 1,
		twist = 0,
		flow = 0,
		centerFade = 1,
		grain = 0.8,
		glow = 0,
		offset,
		mouseInteraction = true,
		mouseStrength = 0.5,
		hoverDampness = 0.25,
		clickBurst = true,
		intro = true,
		fade = 0,
		quality = 'high',
		resolution,
		lightMode = false,
		mixBlendMode,
		paused = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	/** Set while a GL scene is alive: applies new props and restarts the idle loop. */
	let refresh: (() => void) | undefined;

	/** Props in the units the shaders want. */
	const params = $derived({
		colors: colors.slice(0, 64).map(String),
		intensity: Math.max(0, intensity),
		animation: ANIMATIONS[animationType] ?? ANIMATIONS.rotate3d,
		distort: Math.max(0, distort),
		rayCount: Math.max(0, Math.floor(rayCount)),
		rayWidth: clamp(rayWidth, 0.2, 2.5),
		zoom: Math.max(0.05, zoom),
		centerFade: clamp(centerFade, 0.5, 3),
		grain: clamp(grain, 0.3, 1),
		glow: Math.max(0, glow),
		offsetX: toPx(offset?.x),
		offsetY: toPx(offset?.y),
		mouseStrength: Math.max(0, mouseStrength),
		hoverDampness: clamp(hoverDampness, 0, 1),
		fade: clamp(fade, 0, 1),
		scale: clamp(resolution ?? QUALITY[quality] ?? QUALITY.high, MIN_SCALE, 1)
	});

	/** Starts drawing; returns the cleanup, or nothing when WebGL 2 is not available. */
	function startScene(restored: boolean, onRestored: () => void) {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			powerPreference: 'high-performance'
		});
		if (!gl) return; // leave the box empty
		const burst = build(gl, burstFragment);
		const downsample = build(gl, downsampleFragment);
		const blur = build(gl, blurFragment);
		const composite = build(gl, compositeFragment);
		if (!burst || !downsample || !blur || !composite) return;

		// half floats keep bright rays from clipping; 8 bit targets store them at a quarter of the range
		const floatTargets = !!gl.getExtension('EXT_color_buffer_float');
		const format = floatTargets ? gl.RGBA16F : gl.RGBA8;
		const encode = floatTargets ? 1 : 0.25;

		const buffer = gl.createBuffer();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const createTarget = (): Target => ({
			texture: null,
			framebuffer: gl.createFramebuffer(),
			width: 0,
			height: 0
		});
		const scene = createTarget();
		// every bloom level is half the size of the one before, with a second target for the blur
		const levels = Array.from({ length: BLOOM_LEVELS }, () => [createTarget(), createTarget()]);

		const allocate = (target: Target, width: number, height: number) => {
			if (target.texture && target.width === width && target.height === height) return;
			if (target.texture) gl.deleteTexture(target.texture);
			target.texture = gl.createTexture();
			target.width = width;
			target.height = height;
			gl.bindTexture(gl.TEXTURE_2D, target.texture);
			gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
			gl.framebufferTexture2D(
				gl.FRAMEBUFFER,
				gl.COLOR_ATTACHMENT0,
				gl.TEXTURE_2D,
				target.texture,
				0
			);
		};

		/** Starts a pass into a target, or the canvas when null, and returns the shader's uniforms. */
		const begin = (target: Target | null, shader: Shader) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.framebuffer : null);
			gl.viewport(
				0,
				0,
				target ? target.width : canvas.width,
				target ? target.height : canvas.height
			);
			gl.useProgram(shader.program);
			return shader.uniforms;
		};
		const bind = (unit: number, texture: WebGLTexture | null) => {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, texture);
		};

		// the colour list is uploaded as a 1px tall texture the burst shader samples
		const gradient = gl.createTexture();
		let gradientKey: string | null = null;
		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		/** Any CSS colour to 0..255 channels, by painting it; white when the browser rejects it. */
		const toRgb = (value: string) => {
			if (!probe) return [255, 255, 255];
			probe.clearRect(0, 0, 1, 1);
			probe.fillStyle = '#ffffff';
			probe.fillStyle = value;
			probe.fillRect(0, 0, 1, 1);
			const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
			return [r, g, b];
		};
		const uploadGradient = (list: string[]) => {
			const key = list.join('|');
			if (key === gradientKey) return;
			gradientKey = key;
			const count = Math.max(1, list.length);
			const data = new Uint8Array(count * 4).fill(255);
			list.forEach((value, i) => data.set(toRgb(value), i * 4));
			gl.bindTexture(gl.TEXTURE_2D, gradient);
			gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, count, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		};

		// reduced motion holds a single frame, with no pointer, click wave or intro
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { width: 1, height: 1 };
		const pointer = { x: 0, y: 0, inside: false };
		const sim = {
			time: 0,
			phase: 0,
			flow: 0,
			/** Extra spin from clicks, decaying. */
			kick: 0,
			intro: intro && !reduce && !restored ? 0 : 1,
			hoverX: 0.5,
			hoverY: 0.5,
			smoothX: 0,
			smoothY: 0,
			/** 0..1 how much the pointer is engaged. */
			touch: 0,
			/** Scales the render resolution down when frames run long. */
			governor: 1,
			slow: 0,
			quick: 0
		};
		const pulses: { age: number }[] = [];
		const pulseData = new Float32Array(MAX_PULSES * 4);
		let frame = 0;
		let last = 0;
		let onScreen = true;

		/** The rotation of the burst for the current animation, tilted a little toward the pointer. */
		const orientation = (nx: number, ny: number, engaged: number) => {
			const t = sim.phase;
			let orient: Float32Array | number[];
			if (params.animation === 0) {
				const a = t * 0.2;
				const c = Math.cos(a);
				orient = [c, 0, Math.cos(a + 11), 0, 1, 0, Math.cos(a + 33), 0, c];
			} else if (params.animation === 1) {
				orient = multiply(multiply(rotZ(t * 0.17), rotY(t * 0.21)), rotX(t * 0.31));
			} else {
				orient = multiply(rotY((sim.hoverX * 2 - 1) * 0.6), rotX((sim.hoverY * 2 - 1) * 0.6));
			}
			if (params.animation !== 2 && engaged > 0) {
				const tilt = 0.3 * params.mouseStrength * engaged;
				orient = multiply(orient, multiply(rotY(nx * tilt), rotX(ny * tilt)));
			}
			return orient;
		};

		const render = () => {
			const p = params;
			const { width, height } = canvas;
			const scale = Math.max(MIN_SCALE, p.scale * sim.governor);
			const sceneWidth = Math.max(1, Math.round(width * scale));
			const sceneHeight = Math.max(1, Math.round(height * scale));
			gl.bindVertexArray(vao);
			allocate(scene, sceneWidth, sceneHeight);
			levels.forEach((pair, i) => {
				const levelWidth = Math.max(1, Math.round(view.width / 2 ** (i + 1)));
				const levelHeight = Math.max(1, Math.round(view.height / 2 ** (i + 1)));
				allocate(pair[0], levelWidth, levelHeight);
				allocate(pair[1], levelWidth, levelHeight);
			});
			uploadGradient(p.colors);

			const toScene = sceneWidth / view.width;
			const engaged = mouseInteraction ? sim.touch : 0;
			const nx = (sim.smoothX / view.width) * 2 - 1;
			const ny = (sim.smoothY / view.height) * 2 - 1;
			const parallax = 0.06 * p.mouseStrength * engaged * Math.min(sceneWidth, sceneHeight) * 0.5;
			const offsetX = p.offsetX * toScene + nx * parallax;
			const offsetY = p.offsetY * toScene - ny * parallax;

			pulseData.fill(0);
			pulses.forEach(({ age }, i) => {
				const life = age / PULSE_LIFE;
				pulseData.set(
					[age * 1.7, 1.6 * (1 - life) ** 1.6, 0.2 + age * 0.16, 0.35 * Math.exp(-age * 7)],
					i * 4
				);
			});

			// how far out the intro front has to travel to clear the corners
			const unit = 0.5 * Math.min(sceneWidth, sceneHeight);
			const reach =
				Math.hypot(sceneWidth * 0.5 + Math.abs(offsetX), sceneHeight * 0.5 + Math.abs(offsetY)) /
				Math.max(unit, 1);
			const rise = 1 - (1 - sim.intro) ** 3;

			const b = begin(scene, burst);
			bind(0, gradient);
			gl.uniform1i(b.uGradient, 0);
			gl.uniform2f(b.uResolution, sceneWidth, sceneHeight);
			gl.uniform1f(b.uTime, sim.time);
			gl.uniform1f(b.uPhase, sim.phase);
			gl.uniform1f(b.uIntensity, p.intensity);
			gl.uniformMatrix3fv(b.uOrient, false, orientation(nx, ny, engaged));
			gl.uniform1i(b.uColorCount, p.colors.length);
			gl.uniform1f(b.uDistort, p.distort);
			gl.uniform2f(b.uOffset, offsetX, offsetY);
			gl.uniform1f(b.uNoiseAmount, p.grain);
			gl.uniform1i(b.uRayCount, p.rayCount);
			gl.uniform1f(b.uZoom, p.zoom);
			gl.uniform1f(b.uRayWidth, p.rayWidth);
			gl.uniform1f(b.uTwist, twist);
			gl.uniform1f(b.uFlow, sim.flow);
			gl.uniform1f(b.uCenterFade, p.centerFade * Math.max(1, p.zoom));
			gl.uniform4f(
				b.uPointer,
				sim.smoothX * toScene,
				(view.height - sim.smoothY) * toScene,
				mouseInteraction ? 0.7 * p.mouseStrength * engaged : 0,
				0.45
			);
			gl.uniform4fv(b.uPulses, pulseData);
			gl.uniform3f(
				b.uIntro,
				(rise * (reach + 0.6)) / 0.7,
				1.6 * (1 - sim.intro),
				sim.intro < 1 ? 1 : 0
			);
			gl.uniform1f(b.uEncode, encode);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			// bloom: shrink the scene level by level, blurring each one both ways
			if (p.glow > 0) {
				let source = scene;
				for (const [front, back] of levels) {
					const d = begin(front, downsample);
					bind(0, source.texture);
					gl.uniform1i(d.uSource, 0);
					gl.uniform2f(d.uTarget, front.width, front.height);
					gl.uniform2f(d.uTexel, 1 / source.width, 1 / source.height);
					gl.uniform1f(d.uLimit, 3 * encode);
					gl.drawArrays(gl.TRIANGLES, 0, 3);

					const horizontal = begin(back, blur);
					bind(0, front.texture);
					gl.uniform1i(horizontal.uSource, 0);
					gl.uniform2f(horizontal.uTarget, back.width, back.height);
					gl.uniform2f(horizontal.uStep, 1 / front.width, 0);
					gl.drawArrays(gl.TRIANGLES, 0, 3);

					const vertical = begin(front, blur);
					bind(0, back.texture);
					gl.uniform1i(vertical.uSource, 0);
					gl.uniform2f(vertical.uTarget, front.width, front.height);
					gl.uniform2f(vertical.uStep, 0, 1 / back.height);
					gl.drawArrays(gl.TRIANGLES, 0, 3);
					source = front;
				}
			}

			const c = begin(null, composite);
			bind(0, scene.texture);
			gl.uniform1i(c.uScene, 0);
			levels.forEach(([front], i) => {
				bind(i + 1, front.texture);
				gl.uniform1i(c[`uBloom${i}`], i + 1);
			});
			gl.uniform2f(c.uSceneSize, sceneWidth, sceneHeight);
			gl.uniform2f(c.uView, width, height);
			gl.uniform1f(c.uExact, sceneWidth === width && sceneHeight === height ? 1 : 0);
			gl.uniform1f(c.uDecode, 1 / encode);
			gl.uniform1f(c.uBloom, p.glow);
			gl.uniform1f(c.uFade, p.fade);
			gl.uniform1f(c.uLightMode, lightMode ? 1 : 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			for (let unit = BLOOM_LEVELS; unit >= 0; unit--) bind(unit, null);
		};

		/** Lowers the render scale after a run of slow frames, and raises it again after a long fast run. */
		const govern = (interval: number) => {
			if (interval > 1 / 40) {
				sim.slow += 1;
				sim.quick = 0;
			} else if (interval < 1 / 55) {
				sim.quick += 1;
				sim.slow = 0;
			}
			if (sim.slow > 20) {
				sim.governor = Math.max(0.5, sim.governor * 0.85);
				sim.slow = 0;
			} else if (sim.quick > 180 && sim.governor < 1) {
				sim.governor = Math.min(1, sim.governor * 1.1);
				sim.quick = 0;
			}
		};

		const tick = (now: number) => {
			frame = 0;
			if (!onScreen || document.hidden) return;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			if (last) govern((now - last) / 1000);
			last = now;

			if (!intro || reduce) sim.intro = 1;
			else if (sim.intro < 1) sim.intro = Math.min(1, sim.intro + dt / INTRO_SECONDS);
			const rush = 3 * (1 - sim.intro) ** 2;
			const running = !paused && !reduce;
			if (running) {
				sim.time += dt;
				sim.phase += dt * speed * (1 + rush) + sim.kick * dt;
				sim.flow += dt * flow * 1.2;
			}
			sim.kick *= Math.exp(-dt * 3.5);
			if (sim.kick < 1e-3) sim.kick = 0;

			const engaged = mouseInteraction && pointer.inside && !reduce;
			const follow = 1 - Math.exp(-dt / (0.02 + params.hoverDampness * 0.5));
			if (engaged && sim.touch < 0.01) {
				// first contact: start at the pointer instead of gliding in from the corner
				sim.smoothX = pointer.x;
				sim.smoothY = pointer.y;
			}
			sim.smoothX += (pointer.x - sim.smoothX) * follow;
			sim.smoothY += (pointer.y - sim.smoothY) * follow;
			sim.touch += ((engaged ? 1 : 0) - sim.touch) * (1 - Math.exp(-dt * (engaged ? 5 : 2.5)));
			if (params.animation === 2 && pointer.inside) {
				sim.hoverX += (clamp(pointer.x / view.width, 0, 1) - sim.hoverX) * follow;
				sim.hoverY += (clamp(pointer.y / view.height, 0, 1) - sim.hoverY) * follow;
			}
			for (let i = pulses.length - 1; i >= 0; i--) {
				pulses[i].age += dt;
				if (pulses[i].age > PULSE_LIFE) pulses.splice(i, 1);
			}

			render();

			// keep looping while something still changes
			const settling =
				sim.intro < 1 ||
				pulses.length > 0 ||
				sim.kick > 0 ||
				Math.abs((engaged ? 1 : 0) - sim.touch) > 0.002 ||
				Math.abs(pointer.x - sim.smoothX) + Math.abs(pointer.y - sim.smoothY) > 0.2;
			if ((running && (speed !== 0 || params.grain > 0 || flow !== 0)) || settling) {
				frame = requestAnimationFrame(tick);
			} else last = 0;
		};

		const wake = () => {
			if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const resize = () => {
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			const ratio = Math.min(dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * ratio));
			canvas.height = Math.max(1, Math.round(view.height * ratio));
			render();
			wake();
		};

		let appliedDpr = dpr;
		refresh = () => {
			if (dpr !== appliedDpr) {
				appliedDpr = dpr;
				resize();
				return;
			}
			if (!frame) render();
			wake();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};
		const onMove = (event: PointerEvent) => {
			Object.assign(pointer, locate(event));
			wake();
		};
		const onDown = (event: PointerEvent) => {
			const point = locate(event);
			if (!point.inside) return;
			Object.assign(pointer, point);
			if (mouseInteraction && clickBurst && !reduce) {
				if (pulses.length >= MAX_PULSES) pulses.shift();
				pulses.push({ age: 0 });
				sim.kick = Math.min(5, sim.kick + 2.4);
			}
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

		// preventDefault tells the browser to give the context back when it can
		const onLost = (event: Event) => event.preventDefault();
		canvas.addEventListener('webglcontextlost', onLost);
		canvas.addEventListener('webglcontextrestored', onRestored);
		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver((entries) => {
			onScreen = entries.some((entry) => entry.isIntersecting);
			if (onScreen) {
				last = 0;
				wake();
			}
		});
		intersection.observe(container);
		// window-level so the burst keeps reacting when content sits on top of the canvas
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		return () => {
			cancelAnimationFrame(frame);
			refresh = undefined;
			canvas.removeEventListener('webglcontextlost', onLost);
			canvas.removeEventListener('webglcontextrestored', onRestored);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			if (gl.isContextLost()) return;
			for (const target of [scene, ...levels.flat()]) {
				if (target.texture) gl.deleteTexture(target.texture);
				gl.deleteFramebuffer(target.framebuffer);
			}
			gl.deleteTexture(gradient);
			for (const shader of [burst, downsample, blur, composite]) gl.deleteProgram(shader.program);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
		};
	}

	onMount(() => {
		let stop: (() => void) | undefined;
		// a restored context has lost every GL resource, so the scene is built again
		const run = (restored: boolean) => {
			stop?.();
			stop = startScene(restored, () => run(true));
		};
		run(false);
		return () => {
			stop?.();
			canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// the loop idles when nothing moves, so changed props have to ask for a repaint
	$effect(() => {
		void [params, twist, speed, flow, mouseInteraction, clickBurst, intro, lightMode, paused, dpr];
		refresh?.();
	});
</script>

<div bind:this={container} class={['prismatic-burst', className]} {...rest}>
	<canvas
		bind:this={canvas}
		style:mix-blend-mode={mixBlendMode && mixBlendMode !== 'none' ? mixBlendMode : undefined}
		aria-hidden="true"
	></canvas>
</div>

<style>
	.prismatic-burst {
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
	}
</style>
