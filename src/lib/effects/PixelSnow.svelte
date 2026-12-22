<script module lang="ts">
	export type PixelSnowVariant = 'snowflake' | 'square' | 'round';

	interface Shader {
		program: WebGLProgram;
		uniforms: Record<string, WebGLUniformLocation | null>;
	}

	interface Target {
		texture: WebGLTexture | null;
		framebuffer: WebGLFramebuffer | null;
		width: number;
		height: number;
	}

	interface Flake {
		level: number;
		x: number;
		y: number;
		vx: number;
		vy: number;
		phase: number;
		/** Swing speed. */
		rate: number;
		sparkle: number;
		drift: number;
		/** Picks the second sprite of a size class. */
		alt: boolean;
		/** Position in the intro sweep; -1 once the flake has respawned. */
		reveal: number;
		/** The `flakeSize` this flake's level was rolled for. */
		rolledFor: number;
	}

	// Sprite rows per size class: '@' is a bright core, 'o' a mid tone, 'x' the edge, '.' empty.
	const sprites: Record<PixelSnowVariant, string[][]> = {
		square: [
			['@'],
			['oo', 'oo'],
			['xox', 'o@o', 'xox'],
			['xoox', 'o@@o', 'o@@o', 'xoox'],
			['xooox', 'oo@oo', 'o@@@o', 'oo@oo', 'xooox'],
			['xox', 'o@o', 'xox'],
			['xoox', 'o@@o', 'o@@o', 'xoox'],
			['xooox', 'oo@oo', 'o@@@o', 'oo@oo', 'xooox']
		],
		round: [
			['@'],
			['.x.', 'x@x', '.x.'],
			['.xx.', 'x@@x', 'x@@x', '.xx.'],
			['.xxx.', 'xo@ox', 'x@@@x', 'xo@ox', '.xxx.'],
			['..xxx..', '.xooox.', 'xoo@oox', 'xo@@@ox', 'xoo@oox', '.xooox.', '..xxx..'],
			['.xx.', 'x@@x', 'x@@x', '.xx.'],
			['.xxx.', 'xo@ox', 'x@@@x', 'xo@ox', '.xxx.'],
			['..xxx..', '.xooox.', 'xoo@oox', 'xo@@@ox', 'xoo@oox', '.xooox.', '..xxx..']
		],
		snowflake: [
			['@'],
			['.x.', 'x@x', '.x.'],
			['..x..', 'x.o.x', '.o@o.', 'x.o.x', '..x..'],
			['...x...', '.x.o.x.', '..ooo..', 'xoo@oox', '..ooo..', '.x.o.x.', '...x...'],
			[
				'....x....',
				'.x..o..x.',
				'..o.o.o..',
				'...ooo...',
				'xooo@ooox',
				'...ooo...',
				'..o.o.o..',
				'.x..o..x.',
				'....x....'
			],
			['x...x', '.o.o.', '..@..', '.o.o.', 'x...x'],
			['x..x..x', '.o.o.o.', '..ooo..', 'xoo@oox', '..ooo..', '.o.o.o.', 'x..x..x'],
			[
				'x...x...x',
				'.o..o..o.',
				'..o.o.o..',
				'...ooo...',
				'xooo@ooox',
				'...ooo...',
				'..o.o.o..',
				'.o..o..o.',
				'x...x...x'
			]
		]
	};

	const VARIANTS: PixelSnowVariant[] = ['square', 'round', 'snowflake'];
	/** Side of one sprite cell in the atlas. */
	const CELL = 9;
	const LEVELS = 5;
	/** Sprite slots per variant row in the atlas: five sizes plus three alternates. */
	const SLOTS = 8;
	const MAX_FLAKES = 4000;
	const LEVEL_WEIGHTS = [0.46, 0.27, 0.15, 0.08, 0.04];
	/** Fall speed per size class, px/s. */
	const LEVEL_FALL = [16, 24, 34, 48, 66];
	const LEVEL_LIGHT = [0.42, 0.58, 0.76, 0.92, 1];
	const INTRO_SECONDS = 1.4;

	const quadVertex = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	const flakeVertex = /* glsl */ `#version 300 es
in vec2 aCorner;
in vec4 aFlake;
uniform vec2 uGrid;
uniform vec4 uSizes;
uniform float uLargest;
flat out ivec2 vOrigin;
flat out ivec2 vCell;
flat out int vSize;
flat out float vLight;
void main() {
  int index = int(aFlake.z + 0.5);
  int slot = index % ${SLOTS};
  int variant = index / ${SLOTS};
  int level = slot < ${LEVELS} ? slot : slot - 3;
  float size = level == 0 ? 1.0 : (level == 1 ? uSizes.x : (level == 2 ? uSizes.y : (level == 3 ? uSizes.z : uLargest)));
  vec2 origin = floor(aFlake.xy) - floor(size * 0.5);
  origin.y = uGrid.y - origin.y - size;
  vec2 corner = origin + (aCorner * 0.5 + 0.5) * size;
  gl_Position = vec4(corner / uGrid * 2.0 - 1.0, 0.0, 1.0);
  vOrigin = ivec2(origin);
  vCell = ivec2(slot * ${CELL}, variant * ${CELL});
  vSize = int(size);
  vLight = aFlake.w;
}`;

	// r carries the body, g the bright core; the composite pass colours them.
	const flakeFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uAtlas;
flat in ivec2 vOrigin;
flat in ivec2 vCell;
flat in int vSize;
flat in float vLight;
out vec4 outColor;
void main() {
  ivec2 local = ivec2(gl_FragCoord.xy) - vOrigin;
  if (local.x < 0 || local.y < 0 || local.x >= vSize || local.y >= vSize) discard;
  vec4 texel = texelFetch(uAtlas, vCell + local, 0);
  if (texel.r < 0.5) discard;
  outColor = vec4(vLight, texel.g * vLight, 0.0, 1.0);
}`;

	const pileFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPile;
uniform float uTime;
uniform float uLight;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  float height = texelFetch(uPile, ivec2(cell.x, 0), 0).r;
  float row = float(cell.y);
  if (row >= floor(height + 0.5)) discard;
  float below = floor(height + 0.5) - row;
  float crest = below <= 1.0 ? 1.0 : 0.0;
  ivec2 bayerCell = cell & 3;
  int bayerIndex = bayerCell.x + bayerCell.y * 4;
  float bayer[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  float threshold = (bayer[bayerIndex] + 0.5) / 16.0;
  float shade = clamp((below - 1.0) / 9.0, 0.0, 1.0) * 3.0;
  float step3 = floor(shade) + step(threshold, fract(shade));
  float body = 0.94 - step3 * 0.13;
  float glint = below <= 3.0 ? step(0.992, hash(vec2(cell) + floor(uTime * 1.1 + hash(vec2(cell.yx)) * 9.0))) : 0.0;
  float core = crest * 0.6 + glint;
  outColor = vec4(body, core, 0.0, 1.0) * uLight;
}`;

	const downFragment = /* glsl */ `#version 300 es
precision highp float;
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

	const upFragment = /* glsl */ `#version 300 es
precision highp float;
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
  outColor = (sum / 12.0 + texture(uBase, uv)) * 0.5;
}`;

	const compositeFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSnow;
uniform sampler2D uGlowMap;
uniform vec2 uResolution;
uniform vec2 uGrid;
uniform float uPixel;
uniform vec3 uColor;
uniform float uBrightness;
uniform float uGlow;
uniform float uFade;
uniform float uOpacity;
uniform float uLightMode;
out vec4 outColor;

float smootherstep(float edge, float x) {
  float t = clamp(x / max(edge, 0.0001), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  ivec2 cell = ivec2(floor(gl_FragCoord.xy / uPixel));
  vec4 snow = texelFetch(uSnow, clamp(cell, ivec2(0), ivec2(uGrid) - 1), 0);
  vec2 glow = texture(uGlowMap, gl_FragCoord.xy / (uGrid * uPixel)).rg;
  float edge = uFade * 0.5;
  float mask = smootherstep(edge, uv.x) * smootherstep(edge, 1.0 - uv.x) * smootherstep(edge, uv.y) * smootherstep(edge, 1.0 - uv.y);
  mask *= uOpacity;
  float body = clamp(snow.r * uBrightness, 0.0, 1.0);
  float core = clamp(snow.g * uBrightness, 0.0, 1.0);
  float halo = clamp(glow.r * uGlow * uBrightness, 0.0, 1.0);
  if (uLightMode > 0.5) {
    vec3 tint = mix(uColor, vec3(1.0), clamp(core / max(body, 0.001), 0.0, 1.0) * 0.45);
    float alpha = body * 0.95;
    vec4 color = vec4(tint * alpha, alpha);
    float soft = halo * 0.22 * (1.0 - alpha);
    color += vec4(uColor * soft, soft);
    outColor = color * mask;
  } else {
    vec3 color = uColor * (body * 0.82 + core * 0.18) + uColor * halo * 0.55;
    color = 1.0 - exp(-color * 1.6);
    color *= mask;
    outColor = vec4(color, max(color.r, max(color.g, color.b)));
  }
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** A small deterministic random source, so the snow looks the same on every mount. */
	function seeded(seed: number) {
		let a = seed >>> 0;
		return () => {
			a = (a + 0x6d2b79f5) >>> 0;
			let t = a;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	function compile(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	function link(
		gl: WebGL2RenderingContext,
		vertexSource: string,
		fragmentSource: string,
		attributes: string[]
	): Shader | null {
		const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
		const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
		const program = gl.createProgram();
		if (!vertex || !fragment || !program) return null;
		gl.attachShader(program, vertex);
		gl.attachShader(program, fragment);
		attributes.forEach((name, index) => gl.bindAttribLocation(program, index, name));
		gl.linkProgram(program);
		gl.deleteShader(vertex);
		gl.deleteShader(fragment);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < total; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}

	/** Every sprite on one RGBA sheet: r is coverage, g is how bright the pixel is. */
	function buildAtlas() {
		const width = CELL * SLOTS;
		const height = CELL * VARIANTS.length;
		const data = new Uint8Array(width * height * 4);
		VARIANTS.forEach((variant, row) => {
			sprites[variant].forEach((lines, slot) => {
				lines.forEach((line, y) => {
					for (let x = 0; x < line.length; x++) {
						if (line[x] === '.') continue;
						const offset = ((row * CELL + y) * width + slot * CELL + x) * 4;
						data[offset] = 255;
						data[offset + 1] = line[x] === '@' ? 255 : line[x] === 'o' ? 128 : 0;
						data[offset + 3] = 255;
					}
				});
			});
		});
		return { data, width, height };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Colour of the snow. */
		color?: string;
		variant?: PixelSnowVariant;
		/** How much snow falls, 0 to 1. */
		density?: number;
		/** Fall speed; negative makes the snow rise. */
		speed?: number;
		/** Sideways drift; negative blows left. */
		wind?: number;
		/** How much each flake swings as it falls. */
		sway?: number;
		/** 0 gives mostly specks, 2 mostly large crystals. */
		flakeSize?: number;
		/** Size of one snow pixel, in px. */
		pixelSize?: number;
		/** How much far flakes fall slower and dimmer than near ones, 0 to 1. */
		depth?: number;
		brightness?: number;
		/** Strength of the soft light around each flake. */
		glow?: number;
		/** How often flakes catch the light, 0 to 1. */
		twinkle?: number;
		/** Let snow pile up along the bottom edge. */
		accumulate?: boolean;
		/** Brush the snow aside with the cursor. */
		mouseInteraction?: boolean;
		/** Drift the snow in from the top on mount. */
		intro?: boolean;
		/** Fade the edges out, 0 to 1. */
		fade?: number;
		opacity?: number;
		/** Draw opaque flakes, for light backgrounds. */
		lightMode?: boolean;
		paused?: boolean;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
	}

	let {
		color = '#e9fbf3',
		variant = 'snowflake',
		density = 0.5,
		speed = 1,
		wind = 0.25,
		sway = 0.5,
		flakeSize = 1,
		pixelSize = 3,
		depth = 0.6,
		brightness = 1,
		glow = 0.8,
		twinkle = 0.35,
		accumulate = false,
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

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let wake: (() => void) | undefined;

	// props with their limits applied; read by the render loop, never tracked by it
	const config = $derived({
		color: String(color),
		variant: Math.max(0, VARIANTS.indexOf(variant)),
		density: clamp(density, 0, 1),
		speed,
		wind: clamp(wind, -2, 2),
		sway: Math.max(0, sway),
		flakeSize: clamp(flakeSize, 0, 2),
		pixelSize: Math.round(clamp(pixelSize, 1, 12)),
		depth: clamp(depth, 0, 1),
		brightness: Math.max(0, brightness),
		glow: Math.max(0, glow),
		twinkle: clamp(twinkle, 0, 1),
		accumulate,
		mouseInteraction,
		intro,
		fade: clamp(fade, 0, 1),
		opacity: clamp(opacity, 0, 1),
		lightMode,
		paused,
		dpr
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		if (!gl) return;

		const built = {
			flake: link(gl, flakeVertex, flakeFragment, ['aCorner', 'aFlake']),
			pile: link(gl, quadVertex, pileFragment, ['aPosition']),
			down: link(gl, quadVertex, downFragment, ['aPosition']),
			up: link(gl, quadVertex, upFragment, ['aPosition']),
			composite: link(gl, quadVertex, compositeFragment, ['aPosition'])
		};
		if (!Object.values(built).every(Boolean)) return;
		const shaders = built as Record<keyof typeof built, Shader>;

		const nearest = (texture: WebGLTexture | null, filter: number) => {
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		};

		const atlas = buildAtlas();
		const atlasTexture = gl.createTexture();
		nearest(atlasTexture, gl.NEAREST);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, atlas.width, atlas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlas.data);

		// a full-screen triangle, and a quad that every flake instance stretches
		const quadBuffer = gl.createBuffer();
		const quadVao = gl.createVertexArray();
		gl.bindVertexArray(quadVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const cornerBuffer = gl.createBuffer();
		const instanceBuffer = gl.createBuffer();
		const flakeVao = gl.createVertexArray();
		gl.bindVertexArray(flakeVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
		gl.vertexAttribDivisor(1, 1);
		gl.bindVertexArray(null);

		const createTarget = (filter: number): Target => {
			const target = { texture: gl.createTexture(), framebuffer: gl.createFramebuffer(), width: 0, height: 0 };
			nearest(target.texture, filter);
			return target;
		};
		const sizeTarget = (target: Target, width: number, height: number) => {
			if (target.width === width && target.height === height) return;
			Object.assign(target, { width, height });
			gl.bindTexture(gl.TEXTURE_2D, target.texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
		};

		// the snow grid, plus a small blur pyramid for the glow
		const snow = createTarget(gl.NEAREST);
		const downTargets = [createTarget(gl.LINEAR), createTarget(gl.LINEAR), createTarget(gl.LINEAR)];
		const upTargets = [createTarget(gl.LINEAR), createTarget(gl.LINEAR)];
		const pileTexture = gl.createTexture();
		nearest(pileTexture, gl.NEAREST);
		let pile = new Float32Array(0);
		let pileWidth = 0;

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const colorCache = new Map<string, number[]>();
		const toRgb = (value: string) => {
			let rgb = colorCache.get(value);
			if (rgb) return rgb;
			rgb = [1, 1, 1];
			if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#ffffff';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
				rgb = [r / 255, g / 255, b / 255];
			}
			colorCache.set(value, rgb);
			return rgb;
		};

		const random = seeded(4271);
		const flakes: Flake[] = [];
		const instances = new Float32Array(MAX_FLAKES * 4);
		const view = { width: 1, height: 1, ratio: 1, pixel: 1, gridWidth: 1, gridHeight: 1 };
		const pointer = { x: 0, y: 0, vx: 0, vy: 0, inside: false, time: 0 };
		const state = { time: 0, intro: config.intro && !still ? 0 : 1, push: 0 };
		let frame = 0;
		let last = 0;
		let visible = true;

		/** Rolls a size class; `flakeSize` shifts the odds towards small or large. */
		const pickLevel = () => {
			const shift = config.flakeSize - 1;
			const weights = LEVEL_WEIGHTS.map((weight, level) => weight * 2.2 ** (shift * (level - 1.5)));
			const sum = weights.reduce((a, b) => a + b, 0);
			let total = 0;
			const roll = random();
			for (let level = 0; level < LEVELS; level++) {
				total += weights[level] / sum;
				if (roll <= total) return level;
			}
			return LEVELS - 1;
		};

		const spawn = (flake: Flake, top: boolean) => {
			flake.level = pickLevel();
			flake.x = random() * (view.width + 40) - 20;
			flake.y = top ? -10 - random() * 30 : random() * view.height;
			flake.vx = 0;
			flake.vy = LEVEL_FALL[flake.level];
			flake.phase = random() * Math.PI * 2;
			flake.rate = 0.6 + random() * 0.9;
			flake.sparkle = random() * 100;
			flake.drift = 0.7 + random() * 0.6;
			flake.alt = random() < 0.5;
			flake.reveal = random();
			flake.rolledFor = config.flakeSize;
		};

		const populate = () => {
			const target = Math.round(clamp((view.width * view.height * config.density) / 1100, 0, MAX_FLAKES));
			while (flakes.length < target) {
				const flake = {} as Flake;
				spawn(flake, false);
				flakes.push(flake);
			}
			if (flakes.length > target) flakes.length = target;
		};

		const simulate = (dt: number) => {
			const windSpeed = config.wind * 46;
			const radius = 120;
			const margin = 24;
			const pushing = state.push > 0.001 && pointer.inside;
			const landing = config.accumulate && config.speed > 0 && pile.length > 0;
			for (const flake of flakes) {
				if (flake.rolledFor !== config.flakeSize) {
					flake.level = pickLevel();
					flake.rolledFor = config.flakeSize;
				}
				const level = flake.level;
				const parallax = 1 - config.depth * (1 - (level + 1) / LEVELS) * 0.75;
				const swing = Math.sin(state.time * flake.rate + flake.phase) * config.sway * (6 + level * 7);
				const targetX = (windSpeed * parallax + swing) * flake.drift;
				const targetY = LEVEL_FALL[level] * parallax * config.speed * flake.drift;
				const ease = 1 - Math.exp(-dt * 2.2);
				flake.vx += (targetX - flake.vx) * ease;
				flake.vy += (targetY - flake.vy) * ease;
				if (pushing) {
					const dx = flake.x - pointer.x;
					const dy = flake.y - pointer.y;
					const distance = Math.hypot(dx, dy);
					if (distance < radius && distance > 0.001) {
						const near = 1 - distance / radius;
						const repel = near ** 3 * state.push * 1500 * dt;
						const carry = near * near * state.push * dt * 5;
						flake.vx += (dx / distance) * repel + pointer.vx * carry;
						flake.vy += (dy / distance) * repel + pointer.vy * carry;
					}
				}
				flake.x += flake.vx * dt;
				flake.y += flake.vy * dt;
				if (landing) {
					const column = Math.floor(flake.x / view.pixel);
					if (column >= 0 && column < pile.length) {
						const surface = view.height - pile[column] * view.pixel;
						if (flake.y >= surface && pile[column] > 0.5) {
							// the flake lands: it raises the pile around it and respawns at the top
							for (let k = -level; k <= level; k++) {
								const index = column + k;
								if (index >= 0 && index < pile.length)
									pile[index] += (0.35 + level * 0.15) * (1 - Math.abs(k) / (level + 1));
							}
							spawn(flake, true);
							flake.reveal = -1;
							continue;
						}
					}
				}
				if (config.speed >= 0 ? flake.y > view.height + margin : flake.y < -margin) {
					spawn(flake, true);
					flake.reveal = -1;
					if (config.speed < 0) flake.y = view.height + 10 + random() * 30;
				}
				if (flake.x < -margin) flake.x += view.width + margin * 2;
				else if (flake.x > view.width + margin) flake.x -= view.width + margin * 2;
			}
		};

		/** Grows the drifts, smooths them and melts what is above the cap. */
		const settlePile = (dt: number) => {
			if (!pile.length) return;
			const cap = Math.max(4, view.gridHeight * 0.08);
			const growing = config.accumulate && config.speed > 0;
			if (growing) {
				const grow = (0.25 + config.density * 0.9) * dt * Math.min(1, config.speed);
				for (let i = 0; i < pile.length; i++) {
					const dune = 0.55 + 0.45 * Math.sin(i * 0.045 + Math.sin(i * 0.013) * 2.1) * Math.sin(i * 0.021 + 1.3);
					if (pile[i] < cap * dune) pile[i] += grow * (0.6 + 0.8 * dune);
				}
			}
			for (let pass = 0; pass < 2; pass++)
				for (let k = 0; k < pile.length - 1; k++) {
					const i = pass === 0 ? k : pile.length - 2 - k;
					const difference = pile[i] - pile[i + 1];
					if (Math.abs(difference) > 1.2) {
						const move = (Math.abs(difference) - 1.2) * 0.5 * Math.sign(difference);
						pile[i] -= move;
						pile[i + 1] += move;
					}
				}
			for (let i = 0; i < pile.length; i++) {
				const rate = growing ? Math.max(0, pile[i] - cap) * 0.8 : 2 + pile[i] * 0.6;
				pile[i] = Math.max(0, pile[i] - rate * dt);
			}
		};

		const bindTexture = (shader: Shader, name: string, unit: number, texture: WebGLTexture | null) => {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.uniform1i(shader.uniforms[name], unit);
		};

		const pass = (shader: Shader, target: Target | null, width: number, height: number) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.framebuffer : null);
			gl.viewport(0, 0, width, height);
			gl.useProgram(shader.program);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		/** Draws the flakes and the pile into the snow grid. */
		const drawSnow = () => {
			sizeTarget(snow, view.gridWidth, view.gridHeight);
			let count = 0;
			const sizes = sprites[VARIANTS[config.variant]].map((lines) => lines.length);
			const sweep = state.intro * 1.75;
			for (const flake of flakes) {
				const depthLight = 1 - config.depth * (1 - LEVEL_LIGHT[flake.level]);
				const spark = Math.max(0, Math.sin(state.time * 0.9 + flake.sparkle)) ** 60 * config.twinkle;
				const reveal =
					flake.reveal < 0 || state.intro >= 1
						? 1
						: clamp((sweep - flake.y / view.height - flake.reveal * 0.25) / 0.35, 0, 1);
				if (reveal <= 0) continue;
				const slot = flake.level >= 2 && flake.alt ? flake.level + 3 : flake.level;
				const offset = count * 4;
				instances[offset] = flake.x / view.pixel;
				instances[offset + 1] = flake.y / view.pixel;
				instances[offset + 2] = config.variant * SLOTS + slot;
				instances[offset + 3] = Math.min(1, depthLight * (0.85 + spark * 0.6)) * reveal * reveal;
				count++;
			}
			gl.bindFramebuffer(gl.FRAMEBUFFER, snow.framebuffer);
			gl.viewport(0, 0, snow.width, snow.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);

			if (pile.some((height) => height > 0.4)) {
				gl.bindTexture(gl.TEXTURE_2D, pileTexture);
				if (pileWidth !== pile.length) {
					pileWidth = pile.length;
					gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, pileWidth, 1, 0, gl.RED, gl.FLOAT, pile);
				} else {
					gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, pileWidth, 1, gl.RED, gl.FLOAT, pile);
				}
				const { program, uniforms } = shaders.pile;
				gl.useProgram(program);
				bindTexture(shaders.pile, 'uPile', 0, pileTexture);
				gl.uniform1f(uniforms.uTime, state.time);
				gl.uniform1f(uniforms.uLight, 1 - config.depth * 0.1);
				gl.bindVertexArray(quadVao);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}

			if (count > 0) {
				const { program, uniforms } = shaders.flake;
				gl.useProgram(program);
				gl.uniform2f(uniforms.uGrid, snow.width, snow.height);
				gl.uniform4f(uniforms.uSizes, sizes[1], sizes[2], sizes[3], 0);
				gl.uniform1f(uniforms.uLargest, sizes[4]);
				bindTexture(shaders.flake, 'uAtlas', 0, atlasTexture);
				// overlapping flakes keep the brighter of the two
				gl.enable(gl.BLEND);
				gl.blendEquation(gl.MAX);
				gl.bindVertexArray(flakeVao);
				gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
				gl.bufferData(gl.ARRAY_BUFFER, instances.subarray(0, count * 4), gl.DYNAMIC_DRAW);
				gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
				gl.blendEquation(gl.FUNC_ADD);
				gl.disable(gl.BLEND);
			}
		};

		/** Blurs the snow grid down and back up into the glow map. */
		const drawGlow = () => {
			gl.bindVertexArray(quadVao);
			let source = snow;
			for (const target of downTargets) {
				sizeTarget(target, Math.max(1, Math.ceil(source.width / 2)), Math.max(1, Math.ceil(source.height / 2)));
				gl.useProgram(shaders.down.program);
				gl.uniform2f(shaders.down.uniforms.uTexel, 1 / source.width, 1 / source.height);
				gl.uniform2f(shaders.down.uniforms.uTarget, target.width, target.height);
				bindTexture(shaders.down, 'uSource', 0, source.texture);
				pass(shaders.down, target, target.width, target.height);
				source = target;
			}
			for (let level = upTargets.length - 1; level >= 0; level--) {
				const from = level === upTargets.length - 1 ? downTargets[downTargets.length - 1] : upTargets[level + 1];
				const target = upTargets[level];
				sizeTarget(target, downTargets[level].width, downTargets[level].height);
				gl.useProgram(shaders.up.program);
				gl.uniform2f(shaders.up.uniforms.uTexel, 1 / from.width, 1 / from.height);
				gl.uniform2f(shaders.up.uniforms.uTarget, target.width, target.height);
				bindTexture(shaders.up, 'uSource', 0, from.texture);
				bindTexture(shaders.up, 'uBase', 1, downTargets[level].texture);
				pass(shaders.up, target, target.width, target.height);
			}
		};

		const render = () => {
			drawSnow();
			drawGlow();
			const { uniforms } = shaders.composite;
			gl.useProgram(shaders.composite.program);
			gl.uniform2f(uniforms.uResolution, canvas.width, canvas.height);
			gl.uniform2f(uniforms.uGrid, snow.width, snow.height);
			gl.uniform1f(uniforms.uPixel, view.pixel * view.ratio);
			gl.uniform3fv(uniforms.uColor, toRgb(config.color));
			gl.uniform1f(uniforms.uBrightness, config.brightness);
			gl.uniform1f(uniforms.uGlow, config.glow);
			gl.uniform1f(uniforms.uFade, config.fade);
			gl.uniform1f(uniforms.uOpacity, config.opacity);
			gl.uniform1f(uniforms.uLightMode, config.lightMode ? 1 : 0);
			bindTexture(shaders.composite, 'uSnow', 0, snow.texture);
			bindTexture(shaders.composite, 'uGlowMap', 1, upTargets[0].texture);
			pass(shaders.composite, null, canvas.width, canvas.height);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!visible || document.hidden) return;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			const moving = !config.paused && !still;
			if (!config.intro || still) state.intro = 1;
			else if (state.intro < 1) state.intro = Math.min(1, state.intro + dt / INTRO_SECONDS);
			const goal = config.mouseInteraction && pointer.inside && !still ? 1 : 0;
			state.push += (goal - state.push) * (1 - Math.exp(-dt * (goal ? 6 : 3)));
			pointer.vx *= Math.exp(-dt * 6);
			pointer.vy *= Math.exp(-dt * 6);
			populate();
			if (moving) {
				state.time += dt;
				simulate(dt);
				settlePile(dt);
			}
			render();
			if (moving || Math.abs(goal - state.push) > 0.001) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		const wakeUp = () => {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const resize = () => {
			const width = Math.max(1, container.clientWidth);
			const height = Math.max(1, container.clientHeight);
			const ratio = Math.min(config.dpr || devicePixelRatio || 1, 2);
			// snap the pixel to the device grid so the pixels stay crisp
			view.pixel = Math.max(1, Math.round(config.pixelSize * ratio)) / ratio;
			Object.assign(view, { width, height, ratio });
			canvas.width = Math.max(1, Math.round(width * ratio));
			canvas.height = Math.max(1, Math.round(height * ratio));
			view.gridWidth = Math.max(1, Math.ceil(width / view.pixel));
			view.gridHeight = Math.max(1, Math.ceil(height / view.pixel));
			if (pile.length !== view.gridWidth) pile = new Float32Array(view.gridWidth);
			populate();
			render();
			wakeUp();
		};

		const onPointerMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			const now = performance.now();
			if (pointer.inside && pointer.time) {
				const elapsed = Math.max(1, now - pointer.time) / 1000;
				pointer.vx = clamp((x - pointer.x) / elapsed, -3000, 3000);
				pointer.vy = clamp((y - pointer.y) / elapsed, -3000, 3000);
			}
			Object.assign(pointer, { x, y, time: now, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height });
			wakeUp();
		};
		const onPointerLeave = () => {
			pointer.inside = false;
			wakeUp();
		};
		const onVisibility = () => {
			last = 0;
			wakeUp();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				last = 0;
				wakeUp();
			}
		});
		intersection.observe(container);
		addEventListener('pointermove', onPointerMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onPointerLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		// a prop change: re-grid when the pixel size or ratio moved, otherwise just repaint
		let appliedPixel = config.pixelSize;
		let appliedDpr = config.dpr;
		wake = () => {
			if (config.pixelSize !== appliedPixel || config.dpr !== appliedDpr) {
				appliedPixel = config.pixelSize;
				appliedDpr = config.dpr;
				resize();
				return;
			}
			populate();
			if (!frame) render();
			wakeUp();
		};

		return () => {
			wake = undefined;
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onPointerMove);
			document.documentElement.removeEventListener('pointerleave', onPointerLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			for (const target of [snow, ...downTargets, ...upTargets]) {
				gl.deleteTexture(target.texture);
				gl.deleteFramebuffer(target.framebuffer);
			}
			for (const { program } of Object.values(shaders)) gl.deleteProgram(program);
			gl.deleteTexture(atlasTexture);
			gl.deleteTexture(pileTexture);
			gl.deleteBuffer(quadBuffer);
			gl.deleteBuffer(cornerBuffer);
			gl.deleteBuffer(instanceBuffer);
			gl.deleteVertexArray(quadVao);
			gl.deleteVertexArray(flakeVao);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	$effect(() => {
		void config;
		wake?.();
	});
</script>

<div bind:this={container} class={['pixel-snow', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.pixel-snow {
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
