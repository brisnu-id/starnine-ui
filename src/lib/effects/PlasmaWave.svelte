<script module lang="ts">
	type Linked = { program: WebGLProgram; at: Record<string, WebGLUniformLocation | null> };
	type Target = {
		texture: WebGLTexture | null;
		framebuffer: WebGLFramebuffer | null;
		width: number;
		height: number;
	};

	const BLOOM_LEVELS = 4;
	// the ray march runs on a grid this much coarser first, then only where the edge is
	const COARSE_RATIO = 3;
	const INTRO_SECONDS = 1.8;
	const MAX_LIGHT_PIXELS = 2400000;
	const NU_RIBBONS = ['#19b378', '#976bfc'];

	const vertex = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	const common = `#version 300 es
precision highp float;
const float PI = 3.14159265;
const float TAU = 6.28318531;
const float HALF_PI = 1.5707963;
`;

	const trace = `
uniform vec2 uView;
uniform vec2 uOffset;
uniform float uRotation;
uniform float uFocalLength;
uniform float uTime;
uniform float uSpeed1;
uniform float uSpeed2;
uniform float uDir2;
uniform float uBend1;
uniform float uBend2;
uniform float uThickness;
uniform vec3 uHeat;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform float uCore;
uniform float uRange;

vec4 traceLight(vec2 pixel) {
  vec2 coord = pixel + uOffset - 0.5 * uView;
  float c = cos(uRotation);
  float sn = sin(uRotation);
  coord = mat2(c, -sn, sn, c) * coord;
  vec3 u = normalize(vec3(coord / uView.y, uFocalLength));
  vec3 o = vec3(0.0, 0.0, -7.0);
  float t = uTime * PI;
  float t1 = t * 0.7;
  float t2 = t * 0.9;
  float tSpeed1 = t * uSpeed1;
  float tSpeed2 = t * uSpeed2 * uDir2;
  float s = 1.0;
  float d = 0.0;
  vec2 k = vec2(0.0);
  for (int i = 0; i < 14; ++i) {
    vec3 p = o + u * d;
    p.x -= 15.0;
    float px = p.x;
    float swell = uHeat.y * exp(-pow((px - uHeat.x) / uHeat.z, 2.0));
    float wob1 = uBend1 + swell * (0.16 + 0.2 * uBend1) + sin(t1 + px * 0.8) * 0.1;
    float wob2 = uBend2 + swell * (0.16 + 0.2 * uBend2) + cos(t2 + px * 1.1) * 0.1;
    vec2 a = sin(vec2(px, px + HALF_PI) + tSpeed1) * wob1;
    vec2 b = cos(vec2(px, px + HALF_PI) + tSpeed2) * wob2;
    float cut = px + uThickness;
    k.x = max(cut, length(p.yz - a) - uThickness);
    k.y = max(cut, length(p.yz - b) - uThickness);
    s = min(s, min(k.x, k.y));
    if (s < 0.001 || d > 300.0) break;
    d += s * 0.7;
  }
  vec3 raw = max(cos(d * TAU) - s * sqrt(d) - vec3(k, 0.0), 0.0);
  float field = max(raw.r, max(raw.g, raw.b));
  raw.gb += 0.1;
  raw = raw * 0.4 + raw.brg * 0.6 + raw * raw;
  float lum = dot(raw, vec3(0.299, 0.587, 0.114));
  float w1 = max(0.0, 1.0 - k.x * 2.0) + 0.0001;
  float w2 = max(0.0, 1.0 - k.y * 2.0) + 0.0001;
  vec3 base = (uColor1 * w1 + uColor2 * w2) / (w1 + w2);
  float soft = smoothstep(0.03, 0.36, field);
  float hot = smoothstep(0.32, 0.8, field);
  vec3 light = base * lum * 2.6 * soft + mix(base, vec3(1.0), 0.55) * hot * uCore * 2.0;
  return vec4(light * uRange, field);
}
`;

	const coarse = `${common}
${trace}
uniform vec2 uScale;
out vec4 outColor;
void main() {
  outColor = traceLight(gl_FragCoord.xy * uScale);
}`;

	const fine = `${common}
${trace}
uniform vec2 uScale;
uniform sampler2D uCoarse;
uniform vec2 uCoarseSize;
uniform vec2 uFineSize;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uFineSize;
  vec2 pos = uv * uCoarseSize - 0.5;
  ivec2 cell = ivec2(floor(pos));
  ivec2 last = ivec2(uCoarseSize) - 1;
  float a = texelFetch(uCoarse, clamp(cell, ivec2(0), last), 0).a;
  float b = texelFetch(uCoarse, clamp(cell + ivec2(1, 0), ivec2(0), last), 0).a;
  float c = texelFetch(uCoarse, clamp(cell + ivec2(0, 1), ivec2(0), last), 0).a;
  float d = texelFetch(uCoarse, clamp(cell + ivec2(1, 1), ivec2(0), last), 0).a;
  float high = max(max(a, b), max(c, d));
  float low = min(min(a, b), min(c, d));
  if (high > 0.02 && low < 0.4) outColor = traceLight(gl_FragCoord.xy * uScale);
  else outColor = texture(uCoarse, uv);
}`;

	const down = `${common}
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform vec2 uTarget;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uTarget;
  vec4 sum = texture(uSource, uv) * 4.0;
  sum += texture(uSource, uv - uTexel);
  sum += texture(uSource, uv + uTexel);
  sum += texture(uSource, uv + vec2(uTexel.x, -uTexel.y));
  sum += texture(uSource, uv - vec2(uTexel.x, -uTexel.y));
  outColor = sum / 8.0;
}`;

	const up = `${common}
uniform sampler2D uSource;
uniform sampler2D uBase;
uniform vec2 uTexel;
uniform vec2 uTarget;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uTarget;
  vec2 h = uTexel * 0.5;
  vec4 sum = texture(uSource, uv + vec2(-h.x * 2.0, 0.0));
  sum += texture(uSource, uv + vec2(h.x * 2.0, 0.0));
  sum += texture(uSource, uv + vec2(0.0, -h.y * 2.0));
  sum += texture(uSource, uv + vec2(0.0, h.y * 2.0));
  sum += texture(uSource, uv + vec2(-h.x, h.y)) * 2.0;
  sum += texture(uSource, uv + h) * 2.0;
  sum += texture(uSource, uv + vec2(h.x, -h.y)) * 2.0;
  sum += texture(uSource, uv - h) * 2.0;
  outColor = sum / 12.0 + texture(uBase, uv);
}`;

	const composite = `${common}
uniform sampler2D uLight;
uniform sampler2D uBloom;
uniform vec2 uResolution;
uniform float uExposure;
uniform float uGlow;
uniform float uCore;
uniform float uPresence;
uniform float uGrain;
uniform float uFade;
uniform float uOpacity;
uniform float uTime;
uniform float uLightMode;
uniform vec3 uLens;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float smootherstep(float edge, float x) {
  float t = clamp(x / max(edge, 0.0001), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 offset = gl_FragCoord.xy - uLens.xy;
  float lens = uLens.z * exp(-dot(offset, offset) / (uResolution.y * uResolution.y * 0.045));
  vec4 source = texture(uLight, uv);
  vec3 hdr = source.rgb * uExposure * uPresence * (1.0 + lens * 0.35);
  hdr += texture(uBloom, uv).rgb * uExposure * uPresence * uGlow * (0.18 + lens * 0.08);
  float edge = uFade * 0.5;
  float mask = smootherstep(edge, uv.x) * smootherstep(edge, 1.0 - uv.x) * smootherstep(edge, uv.y) * smootherstep(edge, 1.0 - uv.y);
  float grain = (hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) - 0.5) * uGrain;
  float peak = max(hdr.r, max(hdr.g, hdr.b));
  if (uLightMode > 0.5) {
    vec3 hue = hdr / max(peak, 0.0001);
    float tone = dot(hue, vec3(0.2126, 0.7152, 0.0722));
    vec3 ink = pow(clamp(hue * min(1.0, 0.6 / max(tone, 0.001)), 0.0, 1.0), vec3(1.0 / 2.2));
    float feather = max(fwidth(source.a) * 1.25, 0.02);
    float body = smoothstep(0.15 - feather, 0.15 + feather, source.a) * uPresence;
    vec3 color = mix(ink, vec3(1.0), smoothstep(12.0, 26.0, peak) * uCore);
    float halo = (1.0 - exp(-peak * 0.5)) * 0.3 * min(uGlow, 1.5);
    float alpha = clamp(body * 0.92 + (1.0 - body) * halo, 0.0, 1.0) * mask * uOpacity;
    color = mix(ink, color, body);
    outColor = vec4(clamp(color + grain, 0.0, 1.0) * alpha, alpha);
  } else {
    vec3 mapped = 1.0 - exp(-hdr);
    float level = max(mapped.r, max(mapped.g, mapped.b));
    mapped = clamp(mapped + grain * level, 0.0, 1.0) * mask * uOpacity;
    outColor = vec4(mapped, max(mapped.r, max(mapped.g, mapped.b)));
  }
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function shader(gl: WebGL2RenderingContext, type: number, source: string) {
		const handle = gl.createShader(type);
		if (!handle) return null;
		gl.shaderSource(handle, source);
		gl.compileShader(handle);
		if (gl.getShaderParameter(handle, gl.COMPILE_STATUS)) return handle;
		gl.deleteShader(handle);
		return null;
	}

	function link(gl: WebGL2RenderingContext, fragmentSource: string): Linked | null {
		const vs = shader(gl, gl.VERTEX_SHADER, vertex);
		const fs = shader(gl, gl.FRAGMENT_SHADER, fragmentSource);
		const program = gl.createProgram();
		if (vs && fs && program) {
			gl.attachShader(program, vs);
			gl.attachShader(program, fs);
			gl.bindAttribLocation(program, 0, 'aPosition');
			gl.linkProgram(program);
		}
		if (vs) gl.deleteShader(vs);
		if (fs) gl.deleteShader(fs);
		if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
			if (program) gl.deleteProgram(program);
			return null;
		}
		const at: Linked['at'] = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) at[info.name] = gl.getUniformLocation(program, info.name);
		}
		return { program, at };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class'> {
		/** Colours of the two ribbons, as any CSS colour. */
		colors?: string[];
		/** Overall speed of the animation. */
		speed?: number;
		/** Speed of the first ribbon's spiral. */
		speed1?: number;
		/** Speed of the second ribbon's spiral. */
		speed2?: number;
		/** Spin direction of the second ribbon: 1 or -1. */
		dir2?: number;
		/** How far the first ribbon swings from the axis. */
		bend1?: number;
		bend2?: number;
		thickness?: number;
		/** Field of view; higher zooms in. */
		focalLength?: number;
		rotationDeg?: number;
		/** Shift of the scene, in px. */
		xOffset?: number;
		yOffset?: number;
		brightness?: number;
		/** Strength of the bloom. */
		glow?: number;
		/** Strength of the white-hot centre, 0 to 1. */
		core?: number;
		grain?: number;
		/** Render resolution as a share of the box, 0.25 to 1. */
		quality?: number;
		/** The ribbons swell near the cursor. */
		mouseInteraction?: boolean;
		/** Draw in from nothing when the effect first appears. */
		intro?: boolean;
		/** Soft fade at the edges of the box, 0 to 1. */
		fade?: number;
		opacity?: number;
		/** Draw as coloured ink for light backgrounds. */
		lightMode?: boolean;
		paused?: boolean;
		/** Maximum device pixel ratio, capped at 2. */
		dpr?: number;
		class?: string;
	}

	let {
		colors = NU_RIBBONS,
		speed = 1,
		speed1 = 0.05,
		speed2 = 0.05,
		dir2 = 1,
		bend1 = 1,
		bend2 = 0.5,
		thickness = 0.3,
		focalLength = 1.25,
		rotationDeg = 0,
		xOffset = 0,
		yOffset = 0,
		brightness = 1,
		glow = 1,
		core = 0.6,
		grain = 0.03,
		quality = 1,
		mouseInteraction = true,
		intro = true,
		fade = 0,
		opacity = 1,
		lightMode = false,
		paused = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let canvas: HTMLCanvasElement;
	let poke: (() => void) | undefined;

	const options = $derived({
		color1: String(colors?.[0] ?? NU_RIBBONS[0]),
		color2: String(colors?.[1] ?? colors?.[0] ?? NU_RIBBONS[1]),
		speed,
		speed1,
		speed2,
		dir2,
		bend1,
		bend2,
		thickness: Math.max(0.02, thickness),
		focalLength: Math.max(0.05, focalLength),
		rotation: (rotationDeg * Math.PI) / 180,
		xOffset,
		yOffset,
		brightness: Math.max(0, brightness),
		glow: Math.max(0, glow),
		core: clamp(core, 0, 1),
		grain: Math.max(0, grain),
		quality: clamp(quality, 0.25, 1),
		mouseInteraction,
		intro,
		fade: clamp(fade, 0, 1),
		opacity: clamp(opacity, 0, 1),
		lightMode,
		paused,
		dpr
	});

	// WebGL is set up once; later prop changes only repaint through `poke`
	$effect(() => untrack(setup));
	$effect(() => {
		void options;
		poke?.();
	});

	function setup() {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			powerPreference: 'high-performance'
		});
		if (!gl) return; // no WebGL: leave the box empty

		// without float targets the light is stored at a quarter of its range to avoid clipping
		const floatTargets = !!gl.getExtension('EXT_color_buffer_float');
		const range = floatTargets ? 1 : 0.25;
		const passes = {
			coarse: link(gl, coarse),
			fine: link(gl, fine),
			down: link(gl, down),
			up: link(gl, up),
			composite: link(gl, composite)
		};
		const {
			coarse: coarsePass,
			fine: finePass,
			down: downPass,
			up: upPass,
			composite: compositePass
		} = passes;
		if (!coarsePass || !finePass || !downPass || !upPass || !compositePass) {
			Object.values(passes).forEach((pass) => pass && gl.deleteProgram(pass.program));
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}

		const buffer = gl.createBuffer();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const target = (): Target => ({
			texture: gl.createTexture(),
			framebuffer: gl.createFramebuffer(),
			width: 0,
			height: 0
		});
		const resizeTarget = (t: Target, width: number, height: number) => {
			if (t.width === width && t.height === height) return;
			t.width = width;
			t.height = height;
			gl.bindTexture(gl.TEXTURE_2D, t.texture);
			if (floatTargets)
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
			else
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.bindFramebuffer(gl.FRAMEBUFFER, t.framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.texture, 0);
		};
		const coarseTarget = target();
		const fineTarget = target();
		const downTargets = Array.from({ length: BLOOM_LEVELS + 1 }, target);
		const upTargets = Array.from({ length: BLOOM_LEVELS }, target);

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const swatches: Record<string, number[]> = {};
		/** Any CSS colour as linear RGB, through a 1px canvas. */
		const linear = (value: string) => {
			const known = swatches[value];
			if (known) return known;
			let result = [1, 1, 1];
			if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#000000';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
				result = [r, g, b].map((channel) => Math.pow(channel / 255, 2.2));
			}
			swatches[value] = result;
			return result;
		};

		const view = {
			width: 1,
			height: 1,
			fineWidth: 1,
			fineHeight: 1,
			coarseWidth: 1,
			coarseHeight: 1
		};
		const pointer = { x: 0, y: 0, inside: false };
		const clock = {
			time: 0,
			intro: options.intro && !still.matches ? 0 : 1,
			// swell near the cursor: position along the ribbon, strength and its spring velocity
			heat: 0,
			heatVelocity: 0,
			heatX: 0,
			lensX: 0,
			lensY: 0
		};
		let frame = 0;
		let previous = 0;
		let visible = true;

		const run = (pass: Linked, into: Target | null, width: number, height: number) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, into ? into.framebuffer : null);
			gl.viewport(0, 0, width, height);
			gl.useProgram(pass.program);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const bind = (pass: Linked, name: string, unit: number, texture: WebGLTexture | null) => {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.uniform1i(pass.at[name], unit);
		};

		/** Uniforms shared by the coarse and fine ray-march passes. */
		function setScene(pass: Linked, presence: number) {
			const o = options;
			const u = pass.at;
			gl!.useProgram(pass.program);
			gl!.uniform2f(u.uView, view.width, view.height);
			gl!.uniform2f(u.uOffset, o.xOffset, o.yOffset);
			gl!.uniform1f(u.uRotation, o.rotation);
			gl!.uniform1f(u.uFocalLength, o.focalLength);
			gl!.uniform1f(u.uTime, clock.time);
			gl!.uniform1f(u.uSpeed1, o.speed1);
			gl!.uniform1f(u.uSpeed2, o.speed2);
			gl!.uniform1f(u.uDir2, o.dir2);
			gl!.uniform1f(u.uBend1, o.bend1 * (0.3 + 0.7 * presence));
			gl!.uniform1f(u.uBend2, o.bend2 * (0.3 + 0.7 * presence));
			gl!.uniform1f(u.uThickness, o.thickness);
			gl!.uniform3f(u.uHeat, clock.heatX, clock.heat, 1.4);
			gl!.uniform3fv(u.uColor1, linear(o.color1));
			gl!.uniform3fv(u.uColor2, linear(o.color2));
			gl!.uniform1f(u.uCore, o.core);
			gl!.uniform1f(u.uRange, range);
		}

		function draw() {
			const o = options;
			const presence = clock.intro * clock.intro * (3 - 2 * clock.intro);
			gl!.bindVertexArray(vao);
			resizeTarget(coarseTarget, view.coarseWidth, view.coarseHeight);
			resizeTarget(fineTarget, view.fineWidth, view.fineHeight);

			setScene(coarsePass!, presence);
			gl!.uniform2f(
				coarsePass!.at.uScale,
				view.width / view.coarseWidth,
				view.height / view.coarseHeight
			);
			run(coarsePass!, coarseTarget, view.coarseWidth, view.coarseHeight);

			setScene(finePass!, presence);
			gl!.uniform2f(
				finePass!.at.uScale,
				view.width / view.fineWidth,
				view.height / view.fineHeight
			);
			gl!.uniform2f(finePass!.at.uCoarseSize, view.coarseWidth, view.coarseHeight);
			gl!.uniform2f(finePass!.at.uFineSize, view.fineWidth, view.fineHeight);
			bind(finePass!, 'uCoarse', 0, coarseTarget.texture);
			run(finePass!, fineTarget, view.fineWidth, view.fineHeight);

			// bloom: blur down a mip chain, then add the levels back up
			let source = fineTarget;
			for (let level = 0; level <= BLOOM_LEVELS; level++) {
				const to = downTargets[level];
				const width = level === 0 ? Math.round(view.width / 2) : source.width >> 1;
				const height = level === 0 ? Math.round(view.height / 2) : source.height >> 1;
				resizeTarget(to, Math.max(1, width), Math.max(1, height));
				gl!.useProgram(downPass!.program);
				gl!.uniform2f(downPass!.at.uTexel, 1 / source.width, 1 / source.height);
				gl!.uniform2f(downPass!.at.uTarget, to.width, to.height);
				bind(downPass!, 'uSource', 0, source.texture);
				run(downPass!, to, to.width, to.height);
				source = to;
			}
			for (let level = BLOOM_LEVELS - 1; level >= 1; level--) {
				const from = level === BLOOM_LEVELS - 1 ? downTargets[BLOOM_LEVELS] : upTargets[level + 1];
				const to = upTargets[level];
				resizeTarget(to, downTargets[level].width, downTargets[level].height);
				gl!.useProgram(upPass!.program);
				gl!.uniform2f(upPass!.at.uTexel, 1 / from.width, 1 / from.height);
				gl!.uniform2f(upPass!.at.uTarget, to.width, to.height);
				bind(upPass!, 'uSource', 0, from.texture);
				bind(upPass!, 'uBase', 1, downTargets[level].texture);
				run(upPass!, to, to.width, to.height);
			}

			const c = compositePass!.at;
			gl!.useProgram(compositePass!.program);
			gl!.uniform2f(c.uResolution, canvas.width, canvas.height);
			gl!.uniform1f(c.uExposure, (2.4 * o.brightness) / range);
			gl!.uniform1f(c.uGlow, o.glow);
			gl!.uniform1f(c.uCore, o.core);
			gl!.uniform1f(c.uPresence, presence * presence);
			gl!.uniform1f(c.uGrain, o.grain);
			gl!.uniform1f(c.uFade, o.fade);
			gl!.uniform1f(c.uOpacity, o.opacity);
			gl!.uniform1f(c.uTime, clock.time);
			gl!.uniform1f(c.uLightMode, o.lightMode ? 1 : 0);
			gl!.uniform3f(
				c.uLens,
				(clock.lensX * canvas.width) / view.width,
				((view.height - clock.lensY) * canvas.height) / view.height,
				clock.heat
			);
			bind(compositePass!, 'uLight', 0, fineTarget.texture);
			bind(compositePass!, 'uBloom', 1, upTargets[1].texture);
			run(compositePass!, null, canvas.width, canvas.height);
		}

		/** Where along the ribbons the cursor sits, in shader units; null when it is away. */
		function heatGoal() {
			const o = options;
			if (!(o.mouseInteraction && pointer.inside) || still.matches) return null;
			const x = pointer.x + o.xOffset - view.width / 2;
			const y = view.height - pointer.y + o.yOffset - view.height / 2;
			return (
				(7 * (Math.cos(o.rotation) * x + Math.sin(o.rotation) * y)) / view.height / o.focalLength -
				15
			);
		}

		function tick(now: number) {
			frame = 0;
			if (!visible || document.hidden) return;
			const o = options;
			const dt = previous ? Math.min(0.05, (now - previous) / 1000) : 1 / 60;
			previous = now;
			const moving = !o.paused && !still.matches;
			if (moving) clock.time += dt * o.speed;
			if (!o.intro || still.matches) clock.intro = 1;
			else if (clock.intro < 1) clock.intro = Math.min(1, clock.intro + dt / INTRO_SECONDS);
			const goal = heatGoal();
			if (goal !== null) clock.heatX += (goal - clock.heatX) * (1 - Math.exp(-dt * 6));
			// the swell is a spring, so it overshoots a little and settles
			clock.heatVelocity +=
				(120 * ((goal === null ? 0 : 1) - clock.heat) - 19 * clock.heatVelocity) * dt;
			clock.heat = clamp(clock.heat + clock.heatVelocity * dt, 0, 1.15);
			clock.lensX += (pointer.x - clock.lensX) * (1 - Math.exp(-dt * 8));
			clock.lensY += (pointer.y - clock.lensY) * (1 - Math.exp(-dt * 8));
			draw();
			const settling =
				clock.intro < 1 || clock.heat > 0.001 || Math.abs(clock.heatVelocity) > 0.001;
			if (moving || settling) frame = requestAnimationFrame(tick);
			else previous = 0;
		}

		function wake() {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		}

		const resize = () => {
			const o = options;
			const width = Math.max(1, canvas.clientWidth);
			const height = Math.max(1, canvas.clientHeight);
			const ratio = Math.min(o.dpr || devicePixelRatio || 1, 2);
			view.width = width;
			view.height = height;
			canvas.width = Math.max(1, Math.round(width * ratio));
			canvas.height = Math.max(1, Math.round(height * ratio));
			// the ray march is the expensive part, so it gets its own, capped resolution
			let scale = o.quality;
			if (width * height * scale * scale > MAX_LIGHT_PIXELS)
				scale = Math.sqrt(MAX_LIGHT_PIXELS / (width * height));
			view.fineWidth = Math.max(1, Math.round(width * scale));
			view.fineHeight = Math.max(1, Math.round(height * scale));
			view.coarseWidth = Math.max(1, Math.round(view.fineWidth / COARSE_RATIO));
			view.coarseHeight = Math.max(1, Math.round(view.fineHeight / COARSE_RATIO));
			draw();
			wake();
		};

		const onMove = (event: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.inside =
				pointer.x >= 0 && pointer.y >= 0 && pointer.x <= rect.width && pointer.y <= rect.height;
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		const onVisibility = () => {
			previous = 0;
			wake();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(canvas);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				previous = 0;
				wake();
			}
		});
		intersection.observe(canvas);
		window.addEventListener('pointermove', onMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		let lastQuality = options.quality;
		let lastDpr = options.dpr;
		poke = () => {
			if (options.quality !== lastQuality || options.dpr !== lastDpr) {
				lastQuality = options.quality;
				lastDpr = options.dpr;
				resize();
				return;
			}
			if (!frame) draw();
			wake();
		};

		return () => {
			cancelAnimationFrame(frame);
			poke = undefined;
			resizeObserver.disconnect();
			intersection.disconnect();
			window.removeEventListener('pointermove', onMove);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			for (const t of [coarseTarget, fineTarget, ...downTargets, ...upTargets]) {
				gl.deleteTexture(t.texture);
				gl.deleteFramebuffer(t.framebuffer);
			}
			Object.values(passes).forEach((pass) => pass && gl.deleteProgram(pass.program));
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	}
</script>

<div class={['plasma-wave', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.plasma-wave {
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
