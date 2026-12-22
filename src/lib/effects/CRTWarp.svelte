<script module lang="ts">
	export type CRTWarpMask = 'aperture' | 'shadow' | 'slot' | 'none';

	type Rgb = [number, number, number];
	type Target = {
		texture: WebGLTexture;
		framebuffer: WebGLFramebuffer;
		width: number;
		height: number;
	};

	const MASKS: Record<CRTWarpMask, number> = { none: 0, aperture: 1, shadow: 2, slot: 3 };
	// the plasma is drawn on a coarse grid of blocks this much taller than wide
	const CELL_ASPECT = 0.56;
	const INTRO_SECONDS = 1.6;
	const FLIP_SECONDS = 0.8;
	const TAU = Math.PI * 2;

	const VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	// one texel per block: the plasma level, quantised, with a fading trail of its previous value
	const CONTENT = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uCells;
uniform float uClock;
uniform float uWaveGain;
uniform float uWaveScale;
uniform float uSteps;
uniform float uFade;
uniform float uPowerUp;
uniform float uAttack;
uniform vec4 uPhase;
uniform sampler2D uLast;
out vec4 outColor;

float plasma(vec2 uv, float t) {
  uv = (uv - 0.5) * uWaveScale + 0.5;
  float f = 0.0;
  f += 0.7 * sin(0.5 * uv.x + t / 5.0 + uPhase.x);
  f += 3.0 * sin(1.6 * uv.y + t / 5.0 + uPhase.y);
  f += sin(10.0 * (uv.y * sin(t / 2.0 + uPhase.z) + uv.x * cos(t / 5.0)) + t / 2.0);
  float cx = uv.x + 0.5 * sin(t / 2.0 + uPhase.w);
  float cy = uv.y + 0.5 * cos(t / 4.0 + uPhase.x * 0.7);
  f += 0.4 * sin(sqrt(100.0 * cx * cx + 100.0 * cy * cy + 1.0) + t);
  f += 0.9 * sin(sqrt(75.0 * cx * cx + 25.0 * cy * cy + 1.0) + t);
  f -= 1.4 * sin(sqrt(256.0 * cx * cx + 25.0 * cy * cy + 1.0) + t);
  f += 0.3 * sin(0.5 * uv.y + uv.x + sin(t));
  return f;
}

void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  vec2 uv = (cell + 0.5) / uCells;
  float s = (0.5 + 0.499 * sin(plasma(uv, uClock) * uWaveGain)) * mix(1.0 / uSteps, 1.0, uPowerUp);
  float level = floor(s * uSteps) / max(uSteps - 1.0, 1.0);
  float previous = texelFetch(uLast, ivec2(cell), 0).r;
  float lifted = min(level, previous + uAttack);
  outColor = vec4(max(lifted, previous * uFade - 0.004), level, 0.0, 1.0);
}`;

	const GLOW = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uBlocks;
uniform vec2 uExtent;
out vec4 outColor;

void main() {
  float v = texture(uBlocks, gl_FragCoord.xy / uExtent).r;
  outColor = vec4(v * v, 0.0, 0.0, 1.0);
}`;

	const BLUR = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uInput;
uniform vec2 uExtent;
uniform vec2 uAxis;
uniform float uSpread;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uExtent;
  float stride = max(uSpread * 0.55, 0.5);
  float total = 0.0;
  float sum = 0.0;
  for (int i = -7; i <= 7; i++) {
    float x = float(i) * stride;
    float w = exp(-0.5 * x * x / (uSpread * uSpread));
    sum += texture(uInput, uv + uAxis * x / uExtent).r * w;
    total += w;
  }
  outColor = vec4(sum / total, 0.0, 0.0, 1.0);
}`;

	// the screen: curved glass, scanline beam, phosphor mask, glow and the faults
	const DISPLAY = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uBlocks;
uniform sampler2D uHaze;
uniform vec2 uCells;
uniform vec2 uScreen;
uniform float uDot;
uniform float uClock;
uniform vec3 uPhosphor;
uniform vec3 uBackdrop;
uniform float uSolid;
uniform float uPale;
uniform float uRows;
uniform float uBeamGap;
uniform float uBulge;
uniform float uRound;
uniform int uMaskKind;
uniform float uMaskDepth;
uniform float uHazeGain;
uniform float uExposure;
uniform float uGrain;
uniform float uFlutter;
uniform float uHum;
uniform float uShade;
uniform float uSplit;
uniform float uWarmth;
uniform float uSharp;
uniform float uSnow;
uniform float uRoll;
uniform float uTear;
uniform float uLevelGain;
uniform vec4 uMagnet;
uniform float uPurity;
out vec4 outColor;

float hash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 warp(vec2 uv) {
  if (uBulge <= 0.0) return uv;
  vec2 p = (uv - 0.5) * 2.0;
  float corner = uBulge / sqrt(max(uBulge * uBulge - 2.0, 0.001));
  p = uBulge * p / sqrt(max(uBulge * uBulge - dot(p, p), 0.001));
  p /= corner;
  return p * 0.5 + 0.5;
}

float rowLevel(float x, float y) {
  if (x < 0.0 || x > 1.0 || y < 0.0 || y > 1.0) return 0.0;
  float cx = x * uCells.x - 0.5;
  float c0 = floor(cx);
  int row = int(clamp(floor(y * uCells.y), 0.0, uCells.y - 1.0));
  float a = texelFetch(uBlocks, ivec2(int(clamp(c0, 0.0, uCells.x - 1.0)), row), 0).r;
  float b = texelFetch(uBlocks, ivec2(int(clamp(c0 + 1.0, 0.0, uCells.x - 1.0)), row), 0).r;
  float soft = mix(0.5, 0.14, uSharp);
  return pow(mix(a, b, smoothstep(0.5 - soft, 0.5 + soft, cx - c0)), 1.25);
}

float scanBeam(vec2 uv) {
  float ly = uv.y * uRows - 0.5;
  float r0 = floor(ly);
  float f = ly - r0;
  float a = rowLevel(uv.x, (r0 + 0.5) / uRows);
  float b = rowLevel(uv.x, (r0 + 1.5) / uRows);
  float nearest = f < 0.5 ? a : b;
  float sa = mix(0.16, 0.34, sqrt(a));
  float sb = mix(0.16, 0.34, sqrt(b));
  float lit = a * exp(-0.5 * f * f / (sa * sa)) + b * exp(-0.5 * (1.0 - f) * (1.0 - f) / (sb * sb));
  return mix(nearest, lit * 1.18, uBeamGap * mix(0.3, 1.0, uSharp));
}

vec3 triadMask(vec2 px) {
  if (uMaskKind == 0 || uMaskDepth <= 0.0) return vec3(1.0);
  float size = max(1.0, floor(uDot + 0.5));
  vec2 q = floor(px / size);
  float low = 1.0 - uMaskDepth;
  vec3 m = vec3(low);
  float column = q.x;
  if (uMaskKind == 2) column += mod(floor(q.y / 2.0), 2.0) * 1.5;
  int stripe = int(mod(floor(column), 3.0));
  if (stripe == 0) m.r = 1.0;
  else if (stripe == 1) m.g = 1.0;
  else m.b = 1.0;
  if (uMaskKind == 2 && mod(q.y, 2.0) > 0.5) m *= mix(1.0, 0.72, uMaskDepth);
  if (uMaskKind == 3) {
    float slot = mod(q.y + mod(floor(q.x / 3.0), 2.0) * 2.0, 4.0);
    if (slot < 1.0) m *= mix(1.0, 0.45, uMaskDepth);
  }
  return m / sqrt((1.0 + 2.0 * low) / 3.0);
}

vec3 tubeColor(vec3 cov) {
  float peak = max(max(uPhosphor.r, uPhosphor.g), max(uPhosphor.b, 0.001));
  vec3 weight = 1.0 - uPhosphor / peak;
  return uPhosphor * cov * pow(max(cov, vec3(0.0001)), 0.7 * weight);
}

void main() {
  vec2 screenUv = gl_FragCoord.xy / uScreen;
  float aspect = uScreen.x / uScreen.y;
  vec2 uv = warp(screenUv);
  float shape = 1.0;
  if (uRound > 0.0) {
    float margin = uRound * 0.035;
    float radius = uRound * 0.1;
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    vec2 box = (0.5 - margin) * vec2(aspect, 1.0);
    vec2 q = abs(p) - box + radius;
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
    float aa = max(fwidth(sd), 0.0005);
    shape = (1.0 - smoothstep(-aa, aa, sd)) * mix(1.0, smoothstep(0.0, 0.06, -sd), 0.35);
    uv = (uv - 0.5) / (1.0 - 2.0 * margin) + 0.5;
  }
  float rolling = step(0.0001, abs(uRoll));
  uv.y += uRoll;
  float rollUv = fract(uv.y);
  uv.y = mix(uv.y, rollUv, rolling);
  float offset = fract(uRoll);
  float reach = smoothstep(0.0, 0.08, min(offset, 1.0 - offset));
  float blank = mix(1.0, smoothstep(0.0, 0.05, rollUv) * smoothstep(1.0, 0.95, rollUv), rolling * reach);

  float line = floor(uv.y * uRows);
  float tick = floor(uClock * 30.0);
  uv.x += uTear * (sin(uv.y * 21.0 + uClock * 37.0) * 0.6 + hash2(vec2(line, tick)) - 0.5) * 0.05;
  uv.x += uHum * 0.003 * (hash2(vec2(line * 0.37, floor(uClock * 24.0))) - 0.5);

  vec2 dp = (screenUv - uMagnet.xy) * vec2(aspect, 1.0);
  float fall = exp(-dot(dp, dp) / max(uMagnet.w * uMagnet.w, 0.0001));
  vec2 swirl = vec2(-dp.y, dp.x) / vec2(aspect, 1.0) * fall * uMagnet.z * 0.5;
  vec3 spread = mix(vec3(0.85), vec3(1.0, 0.6, 0.2), uPurity);

  vec3 level = vec3(
    scanBeam(uv + swirl * spread.r + vec2(uSplit, 0.0)),
    scanBeam(uv + swirl * spread.g),
    scanBeam(uv + swirl * spread.b - vec2(uSplit, 0.0))
  );

  float turn = uClock * 0.35;
  vec2 axis = vec2(cos(turn), sin(turn));
  float poleA = dot(dp, axis) / max(uMagnet.w, 0.0001);
  float poleB = dot(dp, vec2(-axis.y, axis.x)) / max(uMagnet.w, 0.0001);
  vec3 purity = vec3(poleA, -0.35 * poleA + 0.6 * poleB, -poleA);
  level *= 1.0 + uPurity * fall * uMagnet.z * 0.9 * purity;

  float glow = texture(uHaze, uv).r * uHazeGain;
  float hum = 1.0 - uHum * 0.24 * smoothstep(0.2, 1.0, 0.5 + 0.5 * sin((screenUv.y - uClock * 0.09) * 6.2831853));
  float flick = 1.0 + uFlutter * 0.1 * (hash2(vec2(floor(uClock * 60.0), 7.3)) - 0.5);
  float grain = hash2(gl_FragCoord.xy + fract(uClock) * 173.0) - 0.5;
  vec2 v = screenUv - 0.5;
  float vignette = mix(1.0, smoothstep(0.0, 1.0, clamp(1.0 - dot(v, v) * 2.0, 0.0, 1.0)), uShade);
  float gain = uExposure * hum * flick * vignette * blank * uLevelGain * uWarmth;

  float noise = hash2(floor(gl_FragCoord.xy / (uDot * 1.5)) + fract(uClock * 13.7) * 91.0);
  level = mix(level, vec3(noise * noise * 1.15), uSnow);
  level *= gain * (1.0 + grain * uGrain * 2.0);
  level *= triadMask(gl_FragCoord.xy);
  glow *= gain * shape * (1.0 + 0.6 * (1.0 - uSharp));
  level *= shape;

  vec3 color;
  float alpha;
  if (uPale < 0.5) {
    vec3 cov = clamp(level, 0.0, 1.0);
    vec3 light = tubeColor(cov) + uPhosphor * glow * 0.5 * (1.0 - cov);
    vec3 excess = max(level - 1.1, 0.0);
    light += (1.0 - light) * (1.0 - exp(-excess * 0.6));
    light = clamp(light, 0.0, 1.0);
    color = uBackdrop + light * (1.0 - uBackdrop);
    alpha = max(max(light.r, light.g), light.b);
    if (uSolid < 0.5) color = light;
  } else {
    vec3 cov = clamp(level * 0.86, 0.0, 0.88);
    cov += clamp(glow * 0.12, 0.0, 0.2) * (1.0 - cov);
    color = mix(uBackdrop, uPhosphor, cov);
    alpha = max(max(cov.r, cov.g), cov.b);
    if (uSolid < 0.5) color = uPhosphor * cov;
  }
  outColor = uSolid > 0.5 ? vec4(color, 1.0) : vec4(color, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smooth = (t: number) => t * t * (3 - 2 * t);
	const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

	/** A fixed set of four phases per channel, so each "channel" is a different picture; 0 is the base one. */
	function channelSeed(channel: number) {
		if (channel === 0) return [0, 0, 0, 0];
		const phases = [
			[12.9898, 1.7, 43758.5453],
			[78.233, 4.1, 24634.6345],
			[37.719, 2.9, 17431.7731],
			[91.113, 0.3, 31337.1337]
		];
		return phases.map(([scale, offset, spread]) => {
			const v = Math.sin(channel * scale + offset) * spread;
			return (v - Math.floor(v)) * TAU;
		});
	}

	/** Power-on sequence: how much of the picture shows, how warm the tube is, how sharp the focus. */
	function powerOn(t: number) {
		if (t >= INTRO_SECONDS) return [1, 1, 1];
		return [
			smooth(clamp(t / INTRO_SECONDS, 0, 1)),
			smooth(clamp(t / 0.6, 0, 1)),
			smooth(clamp((t - 0.15) / (INTRO_SECONDS - 0.15), 0, 1))
		];
	}

	function buildShader(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	/** Links a full-screen pass and looks up every active uniform by name. */
	function buildPass(gl: WebGL2RenderingContext, fragmentSource: string) {
		const vertex = buildShader(gl, gl.VERTEX_SHADER, VERTEX);
		const fragment = buildShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
		const program = gl.createProgram();
		if (!vertex || !fragment || !program) return null;
		gl.attachShader(program, vertex);
		gl.attachShader(program, fragment);
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		gl.deleteShader(vertex);
		gl.deleteShader(fragment);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}

	function buildTarget(gl: WebGL2RenderingContext, width: number, height: number): Target {
		const texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		const framebuffer = gl.createFramebuffer();
		gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		gl.clearColor(0, 0, 0, 1);
		gl.clear(gl.COLOR_BUFFER_BIT);
		return { texture: texture!, framebuffer: framebuffer!, width, height };
	}

	function dropTarget(gl: WebGL2RenderingContext, target: Target | null) {
		if (!target) return;
		gl.deleteTexture(target.texture);
		gl.deleteFramebuffer(target.framebuffer);
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'style'> {
		/** Phosphor colour; any CSS colour. */
		color?: string;
		/** Colour behind the picture; `transparent` leaves it see-through. */
		backgroundColor?: string;
		/** Draw ink on pale paper instead of light on a dark tube. */
		lightMode?: boolean;
		speed?: number;
		/** Picks another pattern. */
		variation?: number;
		waveAmplitude?: number;
		waveFrequency?: number;
		/** Brightness steps per block. */
		levels?: number;
		/** Blocks across the screen. */
		columns?: number;
		/** How long a block lingers after it dims, 0 to 0.98. */
		persistence?: number;
		/** Bulge of the glass; 0 is flat. */
		curvature?: number;
		/** Rounding of the screen corners, 0 to 1. */
		corners?: number;
		scanlineStrength?: number;
		/** Scanlines across the screen. */
		scanlineFrequency?: number;
		mask?: CRTWarpMask;
		maskStrength?: number;
		bloom?: number;
		bloomRadius?: number;
		/** Horizontal split between the colour channels, as a share of the width. */
		rgbShift?: number;
		noise?: number;
		flicker?: number;
		interference?: number;
		vignette?: number;
		brightness?: number;
		/** Warm the tube up when it first shows. */
		intro?: boolean;
		/** Bend the beam around the cursor. */
		mouseReact?: boolean;
		mouseStrength?: number;
		/** Switch channel with a static burst on click. */
		changeOnClick?: boolean;
		/** Highest device pixel ratio to render at. */
		dpr?: number;
		/** Frame rate cap. */
		fps?: number;
		paused?: boolean;
		class?: string;
		style?: string;
	}

	let {
		color = '#3dca8f',
		backgroundColor = '#0a0a0a',
		lightMode = false,
		speed = 0.5,
		variation = 0,
		waveAmplitude = 0.3,
		waveFrequency = 2.5,
		levels = 3,
		columns = 80,
		persistence = 0.4,
		curvature = 0.25,
		corners = 0,
		scanlineStrength = 0.6,
		scanlineFrequency = 200,
		mask = 'aperture',
		maskStrength = 0.3,
		bloom = 1.5,
		bloomRadius = 1,
		rgbShift = 0.003,
		noise = 0.1,
		flicker = 0.15,
		interference = 0.2,
		vignette = 0.3,
		brightness = 1,
		intro = true,
		mouseReact = true,
		mouseStrength = 0.5,
		changeOnClick = true,
		dpr = 2,
		fps = 60,
		paused = false,
		class: className,
		style,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;

	// props with their limits applied; a new object tells the loop to wake up
	const config = $derived({
		color,
		backgroundColor,
		lightMode,
		speed,
		variation,
		amplitude: Math.max(0, waveAmplitude) / 0.28,
		frequency: Math.max(0.01, waveFrequency) / 2.2,
		levels: clamp(Math.round(levels), 2, 12),
		columns: clamp(Math.round(columns), 8, 400),
		persistence: clamp(persistence, 0, 0.98),
		curve: curvature > 0.001 ? 1.1 + 0.42 / curvature : 0,
		corners: clamp(corners, 0, 1),
		scanline: clamp(scanlineStrength, 0, 1),
		lines: clamp(scanlineFrequency, 20, 1200),
		mask: MASKS[mask] ?? 0,
		maskStrength: clamp(maskStrength, 0, 1),
		bloom: Math.max(0, bloom),
		bloomRadius: Math.max(0.05, bloomRadius),
		rgbShift,
		noise: Math.max(0, noise),
		flicker: Math.max(0, flicker),
		interference: Math.max(0, interference),
		vignette: clamp(vignette, 0, 1),
		brightness: Math.max(0, brightness),
		intro,
		mouseReact,
		mouseStrength: Math.max(0, mouseStrength),
		changeOnClick,
		dpr: Math.max(0.5, dpr),
		fps: Math.max(1, fps),
		paused
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			premultipliedAlpha: true,
			powerPreference: 'high-performance'
		});
		if (!gl) return; // no WebGL: leave the box empty

		const content = buildPass(gl, CONTENT);
		const glowSource = buildPass(gl, GLOW);
		const blur = buildPass(gl, BLUR);
		const display = buildPass(gl, DISPLAY);
		if (!content || !glowSource || !blur || !display) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		const passes = [content, glowSource, blur, display];

		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		// one oversized triangle covers the screen
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		// any CSS colour through a 1px 2D canvas; null means fully transparent
		const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const colorCache = new Map<string, Rgb | null>();
		const toRgb = (value: string, backup: Rgb): Rgb | null => {
			if (!swatch) return backup;
			if (colorCache.has(value)) return colorCache.get(value)!;
			swatch.clearRect(0, 0, 1, 1);
			swatch.fillStyle = '#000000';
			swatch.fillStyle = value;
			swatch.fillRect(0, 0, 1, 1);
			const [r, g, b, a] = swatch.getImageData(0, 0, 1, 1).data;
			const rgb: Rgb | null = a === 0 ? null : [r / 255, g / 255, b / 255];
			colorCache.set(value, rgb);
			return rgb;
		};

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const view = { width: 1, height: 1, ratio: 1 };
		// `cells` holds the blocks (ping-pong, for the trail); `glows` the blurred copy, also ping-pong
		let cells: (Target | null)[] = [null, null];
		let glows: (Target | null)[] = [null, null];
		let grid = [0, 0];
		let flip = 0;
		// clock runs always, time only while animating
		let clock = 0;
		let time = 0;
		let last = 0;
		let raf = 0;
		let visible = false;
		let lost = false;
		let introAt = -1;
		let flipAt = -1;
		let flipped = true;
		let channel = 0;
		let pointer = [0.5, 0.5];
		const magnet = { pos: [0.5, 0.5], vel: [0, 0], power: 0 };
		let magnetGoal = 0;
		// frames in a row that changed nothing; the loop idles once it is high enough
		let quiet = 0;
		let seen: typeof config | null = null;

		const ensureTargets = () => {
			const cols = config.columns;
			const rows = clamp(
				Math.round((cols * CELL_ASPECT * view.height) / Math.max(view.width, 1)),
				4,
				300
			);
			if (cols !== grid[0] || rows !== grid[1]) {
				cells.forEach((target) => dropTarget(gl, target));
				cells = [buildTarget(gl, cols, rows), buildTarget(gl, cols, rows)];
				grid = [cols, rows];
			}
			const glowWidth = Math.max(1, Math.round(view.width / 4));
			const glowHeight = Math.max(1, Math.round(view.height / 4));
			if (glows[0]?.width !== glowWidth || glows[0]?.height !== glowHeight) {
				glows.forEach((target) => dropTarget(gl, target));
				glows = [buildTarget(gl, glowWidth, glowHeight), buildTarget(gl, glowWidth, glowHeight)];
			}
		};

		const resize = () => {
			const ratio = Math.min(devicePixelRatio || 1, config.dpr);
			const width = Math.max(1, Math.round(container.clientWidth * ratio));
			const height = Math.max(1, Math.round(container.clientHeight * ratio));
			view.ratio = ratio;
			if (width === view.width && height === view.height) return;
			quiet = 0;
			view.width = canvas.width = width;
			view.height = canvas.height = height;
		};

		const pass = (target: Target | null, width: number, height: number) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.framebuffer : null);
			gl.viewport(0, 0, width, height);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const bind = (unit: number, texture: WebGLTexture, location: WebGLUniformLocation | null) => {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.uniform1i(location, unit);
		};

		const render = (dt: number, reduced: boolean) => {
			const s = config;
			ensureTargets();
			const [cols, rows] = grid;
			const seed = channelSeed(s.variation + channel);
			const [reveal, warm, focus] =
				s.intro && !reduced ? powerOn(introAt < 0 ? 0 : clock - introAt) : [1, 1, 1];
			const previous = cells[flip];
			const next = cells[1 - flip];
			const [glowA, glowB] = glows;
			if (!previous || !next || !glowA || !glowB) return;

			// the blocks, with their trail
			gl.useProgram(content.program);
			const cu = content.uniforms;
			gl.uniform2f(cu.uCells, cols, rows);
			gl.uniform1f(cu.uClock, time);
			gl.uniform1f(cu.uWaveGain, s.amplitude);
			gl.uniform1f(cu.uWaveScale, s.frequency);
			gl.uniform1f(cu.uSteps, s.levels);
			gl.uniform1f(cu.uFade, reduced ? 0 : s.persistence ** (dt * 60));
			gl.uniform1f(cu.uPowerUp, reveal);
			gl.uniform1f(cu.uAttack, reveal < 1 ? dt / 0.22 : 1);
			gl.uniform4f(cu.uPhase, seed[0], seed[1], seed[2], seed[3]);
			bind(0, previous.texture, cu.uLast);
			pass(next, cols, rows);
			flip = 1 - flip;

			// the glow: squared levels, then a separable blur
			gl.useProgram(glowSource.program);
			gl.uniform2f(glowSource.uniforms.uExtent, glowA.width, glowA.height);
			bind(0, next.texture, glowSource.uniforms.uBlocks);
			pass(glowA, glowA.width, glowA.height);
			gl.useProgram(blur.program);
			gl.uniform2f(blur.uniforms.uExtent, glowA.width, glowA.height);
			gl.uniform1f(blur.uniforms.uSpread, Math.max(0.6, (glowA.height / 48) * s.bloomRadius));
			gl.uniform2f(blur.uniforms.uAxis, 1, 0);
			bind(0, glowA.texture, blur.uniforms.uInput);
			pass(glowB, glowB.width, glowB.height);
			gl.uniform2f(blur.uniforms.uAxis, 0, 1);
			bind(0, glowB.texture, blur.uniforms.uInput);
			pass(glowA, glowA.width, glowA.height);

			// channel change: the picture rolls, tears and fills with static
			let roll = 0;
			let tear = 0;
			let staticNoise = 0;
			let gain = 1;
			if (flipAt >= 0) {
				const t = clock - flipAt;
				if (!flipped && t >= 0.22) {
					flipped = true;
					channel++;
				}
				if (t >= FLIP_SECONDS) {
					flipAt = -1;
				} else {
					const p = t / FLIP_SECONDS;
					roll = easeInOut(p);
					tear = Math.sin(Math.PI * clamp(t / 0.5, 0, 1)) * 0.6;
					staticNoise = Math.sin(Math.PI * clamp(t / 0.55, 0, 1)) * 0.75;
					gain = 1 - 0.3 * Math.sin(Math.PI * p);
				}
			}

			gl.useProgram(display.program);
			const u = display.uniforms;
			bind(0, next.texture, u.uBlocks);
			bind(1, glowA.texture, u.uHaze);
			gl.uniform2f(u.uCells, cols, rows);
			gl.uniform2f(u.uScreen, view.width, view.height);
			gl.uniform1f(u.uDot, view.ratio);
			gl.uniform1f(u.uClock, reduced ? 0 : clock);
			const ink = toRgb(s.color, [0.239, 0.792, 0.561]) ?? [0.239, 0.792, 0.561];
			const paper = toRgb(s.backgroundColor, [0.039, 0.039, 0.039]);
			gl.uniform3f(u.uPhosphor, ink[0], ink[1], ink[2]);
			gl.uniform3f(u.uBackdrop, paper?.[0] ?? 0, paper?.[1] ?? 0, paper?.[2] ?? 0);
			gl.uniform1f(u.uSolid, paper ? 1 : 0);
			gl.uniform1f(u.uPale, s.lightMode ? 1 : 0);
			gl.uniform1f(u.uRows, s.lines);
			gl.uniform1f(u.uBeamGap, s.scanline);
			gl.uniform1f(u.uBulge, s.curve);
			gl.uniform1f(u.uRound, s.corners);
			gl.uniform1i(u.uMaskKind, s.mask);
			gl.uniform1f(u.uMaskDepth, s.maskStrength);
			gl.uniform1f(u.uHazeGain, s.bloom);
			gl.uniform1f(u.uExposure, s.brightness);
			gl.uniform1f(u.uGrain, s.noise);
			gl.uniform1f(u.uFlutter, reduced ? 0 : s.flicker);
			gl.uniform1f(u.uHum, s.interference);
			gl.uniform1f(u.uShade, s.vignette);
			gl.uniform1f(u.uSplit, s.rgbShift);
			gl.uniform1f(u.uWarmth, warm);
			gl.uniform1f(u.uSharp, focus);
			gl.uniform1f(u.uSnow, staticNoise);
			gl.uniform1f(u.uRoll, roll);
			gl.uniform1f(u.uTear, tear);
			gl.uniform1f(u.uLevelGain, gain);
			gl.uniform4f(
				u.uMagnet,
				magnet.pos[0],
				1 - magnet.pos[1],
				magnet.power * s.mouseStrength * 2,
				0.24
			);
			gl.uniform1f(u.uPurity, s.mask > 0 ? 1 : 0);
			pass(null, view.width, view.height);
		};

		const tick = (now: number) => {
			raf = requestAnimationFrame(tick);
			if (!visible || document.hidden || lost) {
				last = now;
				return;
			}
			const s = config;
			if (last && now - last < 1000 / s.fps - 1) return;
			const dt = last ? Math.min((now - last) / 1000, 0.1) : 1 / 60;
			last = now;
			const reduced = still.matches;
			clock += dt;
			if (introAt < 0) introAt = clock;
			if (!s.paused && !reduced) time += dt * s.speed;

			// the beam is pulled towards the cursor on a critically damped spring
			const omega = TAU / 0.3;
			for (const i of [0, 1]) {
				magnet.vel[i] +=
					(-omega * omega * (magnet.pos[i] - pointer[i]) - 2 * omega * magnet.vel[i]) * dt;
				magnet.pos[i] += magnet.vel[i] * dt;
			}
			const goal = s.mouseReact && !reduced ? magnetGoal : 0;
			magnet.power += (goal - magnet.power) * (1 - Math.exp(-dt / 0.18));

			const idle = s.paused || reduced;
			const settling =
				Math.abs(magnet.power - goal) > 0.002 ||
				(magnet.power > 0.002 &&
					(Math.abs(magnet.vel[0]) + Math.abs(magnet.vel[1]) > 0.0005 ||
						Math.abs(magnet.pos[0] - pointer[0]) > 0.0005));
			const transient =
				flipAt >= 0 || (s.intro && !reduced && clock - introAt < INTRO_SECONDS) || settling;
			quiet = seen !== s || transient || !idle ? 0 : quiet + 1;
			seen = s;
			if (quiet > 90) return;

			resize();
			render(dt, reduced);
		};

		const local = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			return {
				x: (event.clientX - rect.left) / Math.max(rect.width, 1),
				y: (event.clientY - rect.top) / Math.max(rect.height, 1),
				inside:
					event.clientX >= rect.left &&
					event.clientX <= rect.right &&
					event.clientY >= rect.top &&
					event.clientY <= rect.bottom
			};
		};

		const onMove = (event: PointerEvent) => {
			const point = local(event);
			if (point.inside) {
				// a fresh entry starts the beam under the cursor instead of sliding in
				if (magnetGoal === 0 && magnet.power < 0.02) {
					magnet.pos = [point.x, point.y];
					magnet.vel = [0, 0];
				}
				pointer = [point.x, point.y];
			}
			magnetGoal = point.inside ? 1 : 0;
		};

		const onLeave = () => {
			magnetGoal = 0;
		};

		const onDown = (event: PointerEvent) => {
			if (!config.changeOnClick || event.button !== 0) return;
			if (
				event.target instanceof Element &&
				event.target.closest('a, button, input, textarea, select, label, [role="button"]')
			)
				return;
			if (!local(event).inside) return;
			if (still.matches) {
				channel++;
				return;
			}
			if (flipAt >= 0) return;
			flipAt = clock;
			flipped = false;
		};

		const onLost = (event: Event) => {
			event.preventDefault();
			lost = true;
		};

		const visibility = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
		});
		visibility.observe(container);
		const sizes = new ResizeObserver(() => (quiet = 0));
		sizes.observe(container);
		resize();
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown);
		document.documentElement.addEventListener('pointerleave', onLeave);
		canvas.addEventListener('webglcontextlost', onLost);
		raf = requestAnimationFrame(tick);

		return () => {
			cancelAnimationFrame(raf);
			visibility.disconnect();
			sizes.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			canvas.removeEventListener('webglcontextlost', onLost);
			cells.forEach((target) => dropTarget(gl, target));
			glows.forEach((target) => dropTarget(gl, target));
			passes.forEach((item) => gl.deleteProgram(item.program));
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div bind:this={container} class={['crt-warp', className]} {style} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.crt-warp {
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
