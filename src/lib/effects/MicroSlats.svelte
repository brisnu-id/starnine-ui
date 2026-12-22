<script module lang="ts">
	export type MicroSlatsPreset = 'swell' | 'tide' | 'storm' | 'signal';

	type Rgba = [number, number, number, number];
	type Splat = [u: number, v: number, du: number, dv: number, turn: number | null];

	/** The sea shape that a preset sets and single props override. */
	interface Sea {
		scale: number;
		speed: number;
		direction: number;
		chop: number;
		stretch: number;
		glint: number;
		contrast: number;
		perspective: number;
		fog: number;
	}

	/** A ping-pong pair of render targets. */
	interface Pair {
		read: RenderTarget;
		write: RenderTarget;
		swap: () => void;
	}

	interface Fluid {
		width: number;
		height: number;
		velocity: Pair;
		ink: Pair;
		pressure: Pair;
		divergence: RenderTarget;
		curl: RenderTarget;
	}

	const presets: Record<MicroSlatsPreset, Sea> = {
		swell: { scale: 1.5, speed: 0.6, direction: 250, chop: 0.55, stretch: 0, glint: 0.7, contrast: 1.25, perspective: 0.55, fog: 0.55 },
		tide: { scale: 1.3, speed: 0.5, direction: 262, chop: 0.2, stretch: 0.12, glint: 0.45, contrast: 1.1, perspective: 0.5, fog: 0.4 },
		storm: { scale: 0.55, speed: 1.6, direction: 236, chop: 1, stretch: 0.3, glint: 1.3, contrast: 1.8, perspective: 0.8, fog: 0.35 },
		signal: { scale: 0.85, speed: 1.2, direction: 180, chop: 0.6, stretch: 0.85, glint: 0.25, contrast: 1.2, perspective: 0, fog: 0 }
	};

	const FLUID_SIZE = 96;
	const PRESSURE_STEPS = 16;
	const SPLAT_FORCE = 6900;
	const SPLASH_JETS = 3;
	// keeps the canvas affordable on very large containers
	const PIXEL_BUDGET = 4.5e6;

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

	const colorCache = new Map<string, Rgba>();
	let probe: CanvasRenderingContext2D | null | undefined;

	/** Any CSS colour to 0..1 rgba, resolved through a 1px canvas; browser only. */
	function parseColor(value: string): Rgba {
		const cached = colorCache.get(value);
		if (cached) return cached;
		probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		let rgba: Rgba = [0, 0, 0, 1];
		if (probe) {
			probe.clearRect(0, 0, 1, 1);
			probe.fillStyle = '#000000';
			probe.fillStyle = value;
			probe.fillRect(0, 0, 1, 1);
			const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
			rgba = [r / 255, g / 255, b / 255, a / 255];
		}
		colorCache.set(value, rgba);
		return rgba;
	}

	const passVertex = /* glsl */ `#version 300 es
in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}`;

	const fluidVertex = /* glsl */ `#version 300 es
in vec2 position;
uniform vec2 uTexel;
out vec2 vUv;
out vec2 vL;
out vec2 vR;
out vec2 vT;
out vec2 vB;
void main() {
  vUv = position * 0.5 + 0.5;
  vL = vUv - vec2(uTexel.x, 0.0);
  vR = vUv + vec2(uTexel.x, 0.0);
  vT = vUv + vec2(0.0, uTexel.y);
  vB = vUv - vec2(0.0, uTexel.y);
  gl_Position = vec4(position, 0.0, 1.0);
}`;

	const fluidHead = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 fragColor;
`;

	const splatFragment = `${fluidHead}
uniform sampler2D uTarget;
uniform float uAspect;
uniform vec2 uPoint;
uniform vec3 uValue;
uniform float uRadius;
void main() {
  vec2 offset = vUv - uPoint;
  offset.x *= uAspect;
  float falloff = exp(-dot(offset, offset) / uRadius);
  fragColor = vec4(texture(uTarget, vUv).xyz + uValue * falloff, 1.0);
}`;

	const curlFragment = `${fluidHead}
uniform sampler2D uVelocity;
void main() {
  float left = texture(uVelocity, vL).y;
  float right = texture(uVelocity, vR).y;
  float top = texture(uVelocity, vT).x;
  float bottom = texture(uVelocity, vB).x;
  fragColor = vec4(0.5 * (right - left - top + bottom), 0.0, 0.0, 1.0);
}`;

	const vorticityFragment = `${fluidHead}
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform float uSwirl;
uniform float uDt;
void main() {
  float left = texture(uCurl, vL).x;
  float right = texture(uCurl, vR).x;
  float top = texture(uCurl, vT).x;
  float bottom = texture(uCurl, vB).x;
  float middle = texture(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(top) - abs(bottom), abs(right) - abs(left));
  force = force / (length(force) + 0.0001) * uSwirl * middle;
  force.y = -force.y;
  vec2 velocity = texture(uVelocity, vUv).xy + force * uDt;
  fragColor = vec4(clamp(velocity, -1000.0, 1000.0), 0.0, 1.0);
}`;

	const divergenceFragment = `${fluidHead}
uniform sampler2D uVelocity;
void main() {
  vec2 middle = texture(uVelocity, vUv).xy;
  float left = vL.x < 0.0 ? -middle.x : texture(uVelocity, vL).x;
  float right = vR.x > 1.0 ? -middle.x : texture(uVelocity, vR).x;
  float top = vT.y > 1.0 ? -middle.y : texture(uVelocity, vT).y;
  float bottom = vB.y < 0.0 ? -middle.y : texture(uVelocity, vB).y;
  fragColor = vec4(0.5 * (right - left + top - bottom), 0.0, 0.0, 1.0);
}`;

	const pressureFragment = `${fluidHead}
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
void main() {
  float left = texture(uPressure, vL).x;
  float right = texture(uPressure, vR).x;
  float top = texture(uPressure, vT).x;
  float bottom = texture(uPressure, vB).x;
  float divergence = texture(uDivergence, vUv).x;
  fragColor = vec4((left + right + top + bottom - divergence) * 0.25, 0.0, 0.0, 1.0);
}`;

	const projectFragment = `${fluidHead}
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
void main() {
  float left = texture(uPressure, vL).x;
  float right = texture(uPressure, vR).x;
  float top = texture(uPressure, vT).x;
  float bottom = texture(uPressure, vB).x;
  vec2 velocity = texture(uVelocity, vUv).xy - vec2(right - left, top - bottom);
  fragColor = vec4(velocity, 0.0, 1.0);
}`;

	const advectFragment = `${fluidHead}
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uDt;
uniform float uFade;
void main() {
  vec2 from = vUv - uDt * texture(uVelocity, vUv).xy * uTexel;
  fragColor = texture(uSource, from) / (1.0 + uFade * uDt);
}`;

	const scaleFragment = `${fluidHead}
uniform sampler2D uSource;
uniform float uValue;
void main() {
  fragColor = texture(uSource, vUv) * uValue;
}`;

	// One texel per slat: r light, g length, b glint tint, a lean.
	const fieldFragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform vec4 uGrid;
uniform vec2 uOrigin;
uniform vec2 uSlat;
uniform float uTime;
uniform float uScale;
uniform float uDirection;
uniform float uChop;
uniform float uStretch;
uniform float uGlint;
uniform float uContrast;
uniform float uPerspective;
uniform float uFog;
uniform float uIntro;
uniform sampler2D tVelocity;
uniform sampler2D tInk;
uniform vec2 uFluidTexel;
uniform float uFluid;
uniform float uInk;
uniform float uLean;
out vec4 fragColor;

const float TURN[4] = float[4](0.0, -0.95, 0.78, 1.62);
const float LENGTH[4] = float[4](2.6, 1.7, 1.12, 0.76);
const float HEIGHT[4] = float[4](1.0, 0.75, 0.5, 0.3);
const float SHIFT[4] = float[4](0.0, 2.3, 4.1, 1.1);

void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  float row = uGrid.y - 1.0 - cell.y;
  vec2 center = uOrigin + vec2(cell.x, row) * uGrid.zw + uSlat * 0.5;
  float v = clamp(center.y / uSize.y, 0.0, 1.0);

  vec2 flow = vec2(0.0);
  float ink = 0.0;
  if (uFluid > 0.5) {
    vec2 fluidUv = clamp(vec2(center.x / uSize.x, 1.0 - center.y / uSize.y), 0.0, 1.0);
    flow = texture(tVelocity, fluidUv).xy * uFluidTexel * uSize;
    ink = texture(tInk, fluidUv).x;
  }

  float horizon = mix(8.0, 0.5, uPerspective);
  float depth = (1.0 + horizon) / (v + horizon);
  vec2 world = vec2((center.x - uSize.x * 0.5) / uSize.y * depth, (depth - 1.0) * horizon * 2.2);
  world -= flow * 0.00018 * depth;
  world /= max(uScale, 0.05);

  float meander = 0.55 * sin(dot(world, vec2(0.23, 0.41)) * 0.9 + uTime * 0.13)
    + 0.3 * sin(dot(world, vec2(-0.37, 0.19)) * 1.4 - uTime * 0.09);

  float steep = uChop * 0.45;
  float height = 0.0;
  float total = 0.0;
  for (int i = 0; i < 4; i++) {
    float angle = uDirection + TURN[i];
    vec2 heading = vec2(cos(angle), sin(angle));
    float k = 6.2831853 / LENGTH[i];
    float omega = sqrt(9.81 * k) * 0.35;
    float theta = k * dot(world, heading) - omega * uTime + SHIFT[i] + meander * (0.6 + 0.3 * float(i));
    height += HEIGHT[i] * (cos(theta) + steep * cos(2.0 * theta));
    total += HEIGHT[i] * (1.0 + steep);
  }
  float level = clamp(0.5 + 0.5 * height / (total * 0.85), 0.0, 1.0);
  float crest = smoothstep(0.6, 1.0, level);
  float glint = crest * crest * uGlint;

  float haze = mix(1.0, 1.0 - uFog, pow(1.0 - v, 1.4));
  float light = (pow(level, uContrast) + glint * 0.8) * haze;
  float glow = 1.0 - exp(-max(ink, 0.0) * uInk * 1.6);
  light = 1.0 - (1.0 - clamp(light, 0.0, 1.0)) * (1.0 - glow);

  float front = uIntro * 1.35;
  float reveal = 1.0 - smoothstep(front - 0.35, front, v);
  float sweep = exp(-pow((v - front + 0.22) / 0.07, 2.0)) * (1.0 - uIntro);
  light = (light + sweep * 0.8) * reveal;
  light = max(light, 0.045 * reveal);
  float span = mix(1.0 - uStretch, 1.0, level) + glow * 0.3;
  span = clamp(span, 0.08, 1.0) * mix(0.1, 1.0, reveal);
  float tint = clamp(max(glint * 1.4, glow * 0.9) + sweep, 0.0, 1.0);
  float lean = clamp(flow.x / 1400.0, -1.0, 1.0) * uLean * reveal;

  fragColor = vec4(clamp(light, 0.0, 1.0), span, tint, 0.5 + 0.5 * lean);
}`;

	const slatFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D tField;
uniform vec2 uSize;
uniform float uDpr;
uniform vec4 uGrid;
uniform vec2 uOrigin;
uniform vec2 uSlat;
uniform float uRound;
uniform float uTilt;
uniform vec3 uColor;
uniform vec3 uGlintColor;
uniform vec4 uBackground;
out vec4 fragColor;

float pill(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 local = p - uOrigin;
  vec2 cell = floor(local / uGrid.zw);
  vec4 background = vec4(uBackground.rgb * uBackground.a, uBackground.a);
  vec4 slat = vec4(0.0);
  int reach = uTilt > 0.0 ? 1 : 0;
  for (int dx = -1; dx <= 1; dx++) {
    if (abs(dx) > reach) continue;
    vec2 neighbour = cell + vec2(float(dx), 0.0);
    if (neighbour.x < 0.0 || neighbour.y < 0.0 || neighbour.x >= uGrid.x || neighbour.y >= uGrid.y) continue;
    vec4 field = texelFetch(tField, ivec2(int(neighbour.x), int(uGrid.y - 1.0 - neighbour.y)), 0);
    vec2 offset = local - neighbour * uGrid.zw - uSlat * 0.5;
    float angle = (field.a - 0.5) * 2.0 * uTilt;
    float c = cos(angle);
    float s = sin(angle);
    vec2 turned = vec2(c * offset.x + s * offset.y, c * offset.y - s * offset.x);
    vec2 halfSize = vec2(uSlat.x * 0.5, uSlat.y * 0.5 * field.g);
    float radius = uRound * min(halfSize.x, halfSize.y);
    float alpha = clamp(0.5 - pill(turned, halfSize, radius) * uDpr, 0.0, 1.0) * field.r;
    if (alpha > slat.a) slat = vec4(mix(uColor, uGlintColor, field.b) * alpha, alpha);
  }
  fragColor = slat + background * (1.0 - slat.a);
}`;
</script>

<script lang="ts">
	import { Mesh, Program, RenderTarget, Renderer, Texture, Triangle } from 'ogl';
	import { onMount } from 'svelte';

	interface Props {
		/** Starting point for the sea props below; each one overrides it. */
		preset?: MicroSlatsPreset;
		/** Colour of the slats. */
		color?: string;
		/** Colour the crests and the cursor trail shift to. */
		glintColor?: string;
		backgroundColor?: string;
		/** In px. */
		slatWidth?: number;
		/** In px. */
		slatHeight?: number;
		/** Space between slats, in px. */
		gap?: number;
		/** Corner rounding, 0 (square) to 1 (pill). */
		roundness?: number;
		/** Wave size. */
		scale?: number;
		speed?: number;
		/** Direction the waves travel, in degrees. */
		direction?: number;
		/** Steepness of the wave crests. */
		chop?: number;
		/** How much slats shorten in the troughs, 0 to 0.95. */
		stretch?: number;
		/** Brightness of the crests. */
		glint?: number;
		contrast?: number;
		/** Strength of the horizon effect, 0 (flat wall) to 1. */
		perspective?: number;
		/** Fade towards the horizon, 0 to 1. */
		fog?: number;
		/** Stir the slats with the cursor, splash on click. */
		interactive?: boolean;
		cursorStrength?: number;
		/** Radius of the cursor, in px. */
		cursorSize?: number;
		/** Curl added to the stirred flow, 0 to 2. */
		swirl?: number;
		/** How long the cursor trail lasts. */
		trail?: number;
		/** How far slats tilt with the flow, 0 to 1. */
		lean?: number;
		/** Sweep the slats in from the top on mount. */
		intro?: boolean;
		/** In seconds. */
		introDuration?: number;
		paused?: boolean;
		class?: string;
		style?: string;
	}

	let {
		preset = 'swell',
		color = '#19b378',
		glintColor = '#d0f6e4',
		backgroundColor = '#0a0a0a',
		slatWidth = 10,
		slatHeight = 25,
		gap = 3,
		roundness = 0.75,
		scale,
		speed,
		direction,
		chop,
		stretch,
		glint,
		contrast,
		perspective,
		fog,
		interactive = true,
		cursorStrength = 1,
		cursorSize = 40,
		swirl = 0,
		trail = 1.4,
		lean = 0,
		intro = true,
		introDuration = 1.5,
		paused = false,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let wake: (() => void) | undefined;

	const sea = $derived(presets[preset] ?? presets.swell);
	// read by the render loop, never tracked by it
	const config = $derived({
		color,
		glintColor,
		backgroundColor,
		slatWidth,
		slatHeight,
		gap,
		roundness,
		scale: scale ?? sea.scale,
		speed: speed ?? sea.speed,
		direction: direction ?? sea.direction,
		chop: chop ?? sea.chop,
		stretch: stretch ?? sea.stretch,
		glint: glint ?? sea.glint,
		contrast: contrast ?? sea.contrast,
		perspective: perspective ?? sea.perspective,
		fog: fog ?? sea.fog,
		interactive,
		cursorStrength,
		cursorSize,
		swirl,
		trail,
		lean,
		intro,
		introDuration,
		paused
	});

	onMount(() => {
		let renderer: Renderer;
		try {
			renderer = new Renderer({ alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
		} catch {
			return; // no WebGL: leave the box empty
		}
		const gl = renderer.gl;
		const loseContext = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
		if (!renderer.isWebgl2) return loseContext();
		const gl2 = gl as unknown as WebGL2RenderingContext;
		gl.clearColor(0, 0, 0, 0);
		const canvas = gl.canvas as HTMLCanvasElement;
		canvas.setAttribute('aria-hidden', 'true');
		container.append(canvas);

		const geometry = new Triangle(gl);
		const blank = new Texture(gl);
		const canRenderFloat = !!(
			gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
		);

		const free = (target: RenderTarget) => {
			gl.deleteFramebuffer(target.buffer);
			gl.deleteTexture(target.texture.texture);
		};
		const gridTarget = (cols: number, rows: number) =>
			new RenderTarget(gl, {
				width: cols,
				height: rows,
				depth: false,
				minFilter: gl.NEAREST,
				magFilter: gl.NEAREST
			});
		const floatTarget = (w: number, h: number) =>
			new RenderTarget(gl, {
				width: w,
				height: h,
				depth: false,
				type: gl2.HALF_FLOAT,
				format: gl.RGBA,
				internalFormat: gl2.RGBA16F,
				minFilter: gl.LINEAR,
				magFilter: gl.LINEAR
			});
		const pair = (w: number, h: number): Pair => ({
			read: floatTarget(w, h),
			write: floatTarget(w, h),
			swap() {
				[this.read, this.write] = [this.write, this.read];
			}
		});

		const mesh = (vertex: string, fragment: string, uniforms: Record<string, { value: unknown }>) =>
			new Mesh(gl, {
				geometry,
				program: new Program(gl, { vertex, fragment, uniforms, depthTest: false, depthWrite: false })
			});

		// light, length, tint and lean of each slat, one texel per slat
		let fieldTarget = gridTarget(1, 1);
		const fieldUniforms = {
			uSize: { value: [1, 1] },
			uGrid: { value: [1, 1, 1, 1] },
			uOrigin: { value: [0, 0] },
			uSlat: { value: [1, 1] },
			uTime: { value: 0 },
			uScale: { value: 1 },
			uDirection: { value: 0 },
			uChop: { value: 0.5 },
			uStretch: { value: 0.3 },
			uGlint: { value: 1 },
			uContrast: { value: 1 },
			uPerspective: { value: 0.7 },
			uFog: { value: 0.5 },
			uIntro: { value: 0 },
			tVelocity: { value: blank },
			tInk: { value: blank },
			uFluidTexel: { value: [1, 1] },
			uFluid: { value: 0 },
			uInk: { value: 1 },
			uLean: { value: 0.5 }
		};
		const fieldMesh = mesh(passVertex, fieldFragment, fieldUniforms);

		const slatUniforms = {
			tField: { value: fieldTarget.texture },
			uSize: { value: [1, 1] },
			uDpr: { value: 1 },
			uGrid: { value: [1, 1, 1, 1] },
			uOrigin: { value: [0, 0] },
			uSlat: { value: [1, 1] },
			uRound: { value: 1 },
			uTilt: { value: 0 },
			uColor: { value: [1, 1, 1] },
			uGlintColor: { value: [1, 1, 1] },
			uBackground: { value: [0, 0, 0, 1] }
		};
		const slatMesh = mesh(passVertex, slatFragment, slatUniforms);

		// the stable-fluids passes behind the cursor interaction
		const fluidTexel = { value: [1, 1] };
		const fluidPass = (fragment: string, uniforms: Record<string, { value: unknown }>) =>
			mesh(fluidVertex, fragment, { uTexel: fluidTexel, ...uniforms });
		const splatPass = fluidPass(splatFragment, {
			uTarget: { value: blank },
			uAspect: { value: 1 },
			uPoint: { value: [0, 0] },
			uValue: { value: [0, 0, 0] },
			uRadius: { value: 0.01 }
		});
		const curlPass = fluidPass(curlFragment, { uVelocity: { value: blank } });
		const vorticityPass = fluidPass(vorticityFragment, {
			uVelocity: { value: blank },
			uCurl: { value: blank },
			uSwirl: { value: 20 },
			uDt: { value: 0.016 }
		});
		const divergencePass = fluidPass(divergenceFragment, { uVelocity: { value: blank } });
		const pressurePass = fluidPass(pressureFragment, {
			uPressure: { value: blank },
			uDivergence: { value: blank }
		});
		const projectPass = fluidPass(projectFragment, {
			uPressure: { value: blank },
			uVelocity: { value: blank }
		});
		const advectPass = fluidPass(advectFragment, {
			uVelocity: { value: blank },
			uSource: { value: blank },
			uDt: { value: 0.016 },
			uFade: { value: 1 }
		});
		const scalePass = fluidPass(scaleFragment, { uSource: { value: blank }, uValue: { value: 0 } });

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const splats: Splat[] = [];
		const pointer = { x: 0, y: 0, tracked: false };
		let width = 1;
		let height = 1;
		let frame = 0;
		let last = performance.now();
		let time = 0;
		let introProgress = 0;
		let visible = true;
		let alive = true;
		let resizePending = false;
		let fluid: Fluid | null = null;
		let fluidUntil = 0;
		let fluidDirty = false;
		let splashTurn = 0;

		const run = (scene: Mesh, target?: RenderTarget) => renderer.render({ scene, target, clear: false });

		const freeFluid = () => {
			if (!fluid) return;
			for (const { read, write } of [fluid.velocity, fluid.ink, fluid.pressure]) {
				free(read);
				free(write);
			}
			free(fluid.divergence);
			free(fluid.curl);
			fluid = null;
		};

		const buildFluid = () => {
			if (!canRenderFloat) return;
			const aspect = width / height;
			const w = Math.max(8, Math.round(aspect >= 1 ? FLUID_SIZE * aspect : FLUID_SIZE));
			const h = Math.max(8, Math.round(aspect >= 1 ? FLUID_SIZE : FLUID_SIZE / aspect));
			if (fluid?.width === w && fluid.height === h) return;
			freeFluid();
			fluid = {
				width: w,
				height: h,
				velocity: pair(w, h),
				ink: pair(w, h),
				pressure: pair(w, h),
				divergence: floatTarget(w, h),
				curl: floatTarget(w, h)
			};
			fluidTexel.value = [1 / w, 1 / h];
		};

		const applyResize = () => {
			width = Math.max(1, container.clientWidth);
			height = Math.max(1, container.clientHeight);
			renderer.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(PIXEL_BUDGET / (width * height)));
			renderer.setSize(width, height);
			buildFluid();
		};

		/** Slat grid for the current size; resizes the field target when the slat count changes. */
		const layout = () => {
			const slatW = clamp(config.slatWidth, 1, 64);
			const slatH = clamp(config.slatHeight, 2, 240);
			const gapSize = clamp(config.gap, 0, 64);
			const pitchX = slatW + gapSize;
			const pitchY = slatH + gapSize;
			const cols = Math.min(2048, Math.ceil((width + gapSize) / pitchX) + 1);
			const rows = Math.min(2048, Math.ceil((height + gapSize) / pitchY) + 1);
			if (fieldTarget.width !== cols || fieldTarget.height !== rows) {
				free(fieldTarget);
				fieldTarget = gridTarget(cols, rows);
				slatUniforms.tField.value = fieldTarget.texture;
			}
			return {
				slatW,
				slatH,
				// the most a slat can lean before it would touch its neighbour
				tilt: Math.min(0.42, Math.asin(clamp((pitchX * 1.5 - slatW * 0.5) / (slatH * 0.5), 0, 1))),
				grid: [cols, rows, pitchX, pitchY],
				origin: [(width - (cols * pitchX - gapSize)) / 2, (height - (rows * pitchY - gapSize)) / 2]
			};
		};

		const splat = (target: Pair, point: number[], value: number[], radius: number) => {
			const u = splatPass.program.uniforms;
			u.uTarget.value = target.read.texture;
			u.uAspect.value = width / height;
			u.uPoint.value = point;
			u.uValue.value = value;
			u.uRadius.value = radius;
			run(splatPass, target.write);
			target.swap();
		};

		const stepFluid = (f: Fluid, dt: number) => {
			if (config.swirl > 0) {
				curlPass.program.uniforms.uVelocity.value = f.velocity.read.texture;
				run(curlPass, f.curl);
				const u = vorticityPass.program.uniforms;
				u.uVelocity.value = f.velocity.read.texture;
				u.uCurl.value = f.curl.texture;
				u.uSwirl.value = clamp(config.swirl, 0, 2) * 40;
				u.uDt.value = dt;
				run(vorticityPass, f.velocity.write);
				f.velocity.swap();
			}

			divergencePass.program.uniforms.uVelocity.value = f.velocity.read.texture;
			run(divergencePass, f.divergence);

			// damp last frame's pressure, then relax it towards a divergence-free field
			scalePass.program.uniforms.uSource.value = f.pressure.read.texture;
			scalePass.program.uniforms.uValue.value = 0.8;
			run(scalePass, f.pressure.write);
			f.pressure.swap();
			pressurePass.program.uniforms.uDivergence.value = f.divergence.texture;
			for (let i = 0; i < PRESSURE_STEPS; i++) {
				pressurePass.program.uniforms.uPressure.value = f.pressure.read.texture;
				run(pressurePass, f.pressure.write);
				f.pressure.swap();
			}
			projectPass.program.uniforms.uPressure.value = f.pressure.read.texture;
			projectPass.program.uniforms.uVelocity.value = f.velocity.read.texture;
			run(projectPass, f.velocity.write);
			f.velocity.swap();

			const fade = 1 / clamp(config.trail, 0.1, 10);
			const u = advectPass.program.uniforms;
			u.uDt.value = dt;
			u.uVelocity.value = f.velocity.read.texture;
			u.uSource.value = f.velocity.read.texture;
			u.uFade.value = fade * 1.4;
			run(advectPass, f.velocity.write);
			f.velocity.swap();
			u.uVelocity.value = f.velocity.read.texture;
			u.uSource.value = f.ink.read.texture;
			u.uFade.value = fade;
			run(advectPass, f.ink.write);
			f.ink.swap();
		};

		const clearFluid = (f: Fluid) => {
			scalePass.program.uniforms.uValue.value = 0;
			for (const target of [f.velocity, f.ink, f.pressure]) {
				scalePass.program.uniforms.uSource.value = target.read.texture;
				run(scalePass, target.write);
				target.swap();
			}
		};

		/** Applies the queued cursor moves (drags) and clicks (splashes) to the fluid. */
		const applySplats = (f: Fluid) => {
			const radius = (clamp(config.cursorSize, 4, 600) / height) ** 2 * 0.35;
			const aspect = width / height;
			for (const [u, v, du, dv, turn] of splats) {
				if (turn === null) {
					splat(f.velocity, [u, v], [du * SPLAT_FORCE, dv * SPLAT_FORCE, 0], radius);
					splat(f.ink, [u, v], [0.13, 0, 0], radius);
					continue;
				}
				const jet = radius * 0.55;
				const reach = Math.sqrt(jet * 0.5) * 1.9;
				const push = SPLAT_FORCE * 0.08;
				for (let i = 0; i < SPLASH_JETS; i++) {
					const angle = turn + (i / SPLASH_JETS) * Math.PI * 2;
					const dx = Math.cos(angle);
					const dy = Math.sin(angle);
					const spin = [(dx - dy) * Math.SQRT1_2 * push, (dy + dx) * Math.SQRT1_2 * push, 0];
					const point = [u + (dx * reach) / aspect, v + dy * reach];
					splat(f.velocity, point, spin, jet);
					splat(f.ink, point, [0.75, 0, 0], jet);
				}
				splat(f.ink, [u, v], [0.45, 0, 0], radius);
			}
			splats.length = 0;
			fluidDirty = true;
		};

		const tick = (now: number) => {
			frame = 0;
			if (resizePending) {
				resizePending = false;
				applyResize();
			}
			if (!alive) return;
			const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
			last = now;

			if (!config.paused && !still) time += dt * config.speed;
			introProgress =
				config.intro && !still ? introProgress + dt / Math.max(0.2, config.introDuration) : 1;
			const linear = Math.min(introProgress, 1);
			const eased = linear < 0.5 ? 4 * linear ** 3 : 1 - (-2 * linear + 2) ** 3 / 2;

			if (fluid && splats.length) applySplats(fluid);
			const fluidActive = fluid !== null && now < fluidUntil;
			if (fluid) {
				if (fluidActive) stepFluid(fluid, clamp(dt, 1 / 240, 1 / 30));
				else if (fluidDirty) {
					clearFluid(fluid);
					fluidDirty = false;
				}
			}

			const { slatW, slatH, tilt, grid, origin } = layout();
			const f = fieldUniforms;
			f.uSize.value = [width, height];
			f.uGrid.value = grid;
			f.uOrigin.value = origin;
			f.uSlat.value = [slatW, slatH];
			f.uTime.value = time;
			f.uScale.value = config.scale;
			f.uDirection.value = (config.direction * Math.PI) / 180;
			f.uChop.value = clamp(config.chop, 0, 1.5);
			f.uStretch.value = clamp(config.stretch, 0, 0.95);
			f.uGlint.value = Math.max(0, config.glint);
			f.uContrast.value = clamp(config.contrast, 0.2, 4);
			f.uPerspective.value = clamp(config.perspective, 0, 1);
			f.uFog.value = clamp(config.fog, 0, 1);
			f.uIntro.value = eased;
			f.uFluid.value = fluidActive ? 1 : 0;
			f.tVelocity.value = fluid ? fluid.velocity.read.texture : blank;
			f.tInk.value = fluid ? fluid.ink.read.texture : blank;
			f.uFluidTexel.value = fluidTexel.value;
			f.uInk.value = clamp(config.cursorStrength, 0, 3);
			f.uLean.value = clamp(config.lean, 0, 1);
			renderer.render({ scene: fieldMesh, target: fieldTarget });

			const s = slatUniforms;
			s.uSize.value = [width, height];
			s.uDpr.value = renderer.dpr;
			s.uGrid.value = grid;
			s.uOrigin.value = origin;
			s.uSlat.value = [slatW, slatH];
			s.uRound.value = clamp(config.roundness, 0, 1);
			s.uTilt.value = fluidActive && config.lean > 0 ? tilt : 0;
			s.uColor.value = parseColor(config.color).slice(0, 3);
			s.uGlintColor.value = parseColor(config.glintColor).slice(0, 3);
			s.uBackground.value = parseColor(config.backgroundColor);
			renderer.render({ scene: slatMesh });

			const moving = (!config.paused && !still && config.speed !== 0) || introProgress < 1;
			if (visible && (moving || fluidActive || fluidDirty)) frame = requestAnimationFrame(tick);
		};

		const start = () => {
			if (frame || !visible || !alive) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};
		const onResize = () => {
			resizePending = true;
			start();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			const w = Math.max(1, rect.width);
			const h = Math.max(1, rect.height);
			return { x, y, u: x / w, v: 1 - y / h, h, inside: x >= 0 && y >= 0 && x <= w && y <= h };
		};

		const queue = (...splat: Splat) => {
			if (splats.length > 32) splats.shift();
			splats.push(splat);
			fluidUntil = performance.now() + Math.max(1.5, config.trail * 5) * 1000;
			start();
		};

		const onPointerMove = (event: PointerEvent) => {
			const spot = locate(event);
			if (!fluid || !config.interactive || still || !spot.inside) {
				pointer.tracked = false;
				return;
			}
			if (pointer.tracked && (spot.x !== pointer.x || spot.y !== pointer.y))
				queue(spot.u, spot.v, (spot.x - pointer.x) / spot.h, (pointer.y - spot.y) / spot.h, null);
			[pointer.x, pointer.y, pointer.tracked] = [spot.x, spot.y, true];
		};
		const onPointerDown = (event: PointerEvent) => {
			const spot = locate(event);
			if (!fluid || !config.interactive || still || !spot.inside) return;
			// the golden angle keeps successive splashes from lining up
			splashTurn += 2.39996;
			queue(spot.u, spot.v, 0, 0, splashTurn);
		};
		const onPointerLeave = () => {
			pointer.tracked = false;
		};
		const onPointerOut = (event: PointerEvent) => {
			if (!event.relatedTarget) onPointerLeave();
		};
		const onVisibility = () => {
			if (!document.hidden) start();
		};

		const passive = { passive: true };
		addEventListener('pointermove', onPointerMove, passive);
		addEventListener('pointerdown', onPointerDown, passive);
		addEventListener('pointerout', onPointerOut, passive);
		addEventListener('blur', onPointerLeave);
		document.addEventListener('visibilitychange', onVisibility);
		const resizeObserver = new ResizeObserver(onResize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			start();
		});
		intersection.observe(container);
		wake = start;
		onResize();

		return () => {
			alive = false;
			visible = false;
			wake = undefined;
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onPointerMove);
			removeEventListener('pointerdown', onPointerDown);
			removeEventListener('pointerout', onPointerOut);
			removeEventListener('blur', onPointerLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			freeFluid();
			free(fieldTarget);
			loseContext();
			canvas.remove();
		};
	});

	// a prop change restarts a loop that went idle
	$effect(() => {
		void config;
		wake?.();
	});
</script>

<div bind:this={container} class={['micro-slats', className]} {style}></div>

<style>
	.micro-slats {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.micro-slats :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
