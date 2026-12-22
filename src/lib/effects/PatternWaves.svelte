<script module lang="ts">
	export type PatternWavesPreset = 'silk' | 'ocean' | 'pond' | 'lines' | 'terminal' | 'mesh';
	export type PatternWavesPattern = 'dot' | 'square' | 'plus' | 'line' | 'glyph';
	export type PatternWavesWave = 'silk' | 'swell' | 'ripple';
	export type PatternWavesFade = 'edges' | 'center' | 'bottom' | 'top' | 'none';

	type Rgba = [number, number, number, number];

	/** The values a preset sets; any of them can be overridden by its own prop. */
	interface Surface {
		pattern: PatternWavesPattern;
		wave: PatternWavesWave;
		spacing: number;
		markSize: number;
		depth: number;
		light: number;
		shine: number;
		contrast: number;
		speed: number;
		scale: number;
		direction: number;
	}

	const PRESETS: Record<PatternWavesPreset, Surface> = {
		silk: { pattern: 'dot', wave: 'silk', spacing: 9, markSize: 0.95, depth: 0.95, light: 0, shine: 0.8, contrast: 1.2, speed: 0.35, scale: 1, direction: 20 },
		ocean: { pattern: 'dot', wave: 'swell', spacing: 10, markSize: 0.9, depth: 0.42, light: 0, shine: 1, contrast: 1.2, speed: 0.5, scale: 1, direction: 100 },
		pond: { pattern: 'dot', wave: 'ripple', spacing: 10, markSize: 0.9, depth: 0.55, light: 0, shine: 1.2, contrast: 1.2, speed: 0.5, scale: 1, direction: 35 },
		lines: { pattern: 'line', wave: 'silk', spacing: 12, markSize: 0.42, depth: 0.9, light: 0, shine: 0.6, contrast: 1.2, speed: 0.3, scale: 1, direction: 20 },
		terminal: { pattern: 'glyph', wave: 'ripple', spacing: 13, markSize: 0.95, depth: 0.75, light: 0, shine: 0.9, contrast: 1.4, speed: 0.3, scale: 1.1, direction: 200 },
		mesh: { pattern: 'plus', wave: 'silk', spacing: 14, markSize: 0.8, depth: 0.95, light: 0, shine: 1, contrast: 1.45, speed: 0.4, scale: 1.1, direction: 325 }
	};

	// indices the shaders switch on
	const PATTERNS: Record<PatternWavesPattern, number> = { dot: 0, square: 1, plus: 2, line: 3, glyph: 4 };
	const WAVES: Record<PatternWavesWave, number> = { silk: 0, swell: 1, ripple: 2 };
	const FADES: Record<PatternWavesFade, number> = { none: 0, edges: 1, center: 2, bottom: 3, top: 4 };
	const DEFAULT_CHARACTERS = '.:-=+*#%@';
	const GLYPH_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
	const ATLAS_TILE = 128;
	const WAVE_UNIT = 520;
	const RIPPLE_CELL = 8;
	const RIPPLE_RATE = 60;
	const PIXEL_BUDGET = 4.5e6;
	const INTRO_SECONDS = 2;

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
	const luminance = (rgba: number[]) => 0.2126 * rgba[0] + 0.7152 * rgba[1] + 0.0722 * rgba[2];

	/** Sets the `value` of several ogl uniforms at once. */
	function setUniforms(uniforms: Record<string, { value: unknown }>, values: Record<string, unknown>) {
		for (const [name, value] of Object.entries(values)) uniforms[name].value = value;
	}

	let probe: CanvasRenderingContext2D | null | undefined;

	/** Any CSS colour to 0 to 1 rgba, by letting a 2D canvas resolve it. */
	function parseColor(value: string, fallback: Rgba): Rgba {
		try {
			probe ??= document.createElement('canvas').getContext('2d');
			if (!probe) return fallback;
			probe.fillStyle = '#000000';
			probe.fillStyle = value;
			const resolved = probe.fillStyle;
			if (resolved.startsWith('#')) {
				const n = parseInt(resolved.slice(1), 16);
				return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
			}
			const parts = resolved.match(/[\d.]+/g);
			if (!parts || parts.length < 3) return fallback;
			return [Number(parts[0]) / 255, Number(parts[1]) / 255, Number(parts[2]) / 255, parts[3] ? Number(parts[3]) : 1];
		} catch {
			return fallback;
		}
	}

	/** Draws each character into a grid of tiles, dimmest first, for the glyph pattern. */
	function buildAtlas(characters: string) {
		const glyphs = Array.from(characters?.length ? characters : DEFAULT_CHARACTERS);
		const columns = Math.ceil(Math.sqrt(glyphs.length));
		const lines = Math.ceil(glyphs.length / columns);
		const canvas = document.createElement('canvas');
		canvas.width = columns * ATLAS_TILE;
		canvas.height = lines * ATLAS_TILE;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;
		ctx.fillStyle = '#ffffff';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.font = `500 ${Math.round(ATLAS_TILE * 0.86)}px ${GLYPH_FONT}`;
		glyphs.forEach((glyph, index) => {
			const x = (index % columns) * ATLAS_TILE + ATLAS_TILE / 2;
			const y = Math.floor(index / columns) * ATLAS_TILE + ATLAS_TILE / 2;
			ctx.fillText(glyph, x, y);
		});
		return { canvas, columns, lines, count: glyphs.length };
	}

	const passVertex = /* glsl */ `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

	// pass 1: one texel per mark; r = brightness, g = alpha, b = accent, a = vertical lift
	const fieldFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uSize;
uniform float uDpr;
uniform vec2 uOrigin;
uniform vec2 uPitch;
uniform int uWave;
uniform float uTime;
uniform float uUnit;
uniform vec2 uHeading;
uniform float uAmp;
uniform float uDepth;
uniform vec3 uLight;
uniform float uShine;
uniform float uContrast;
uniform float uInk;
uniform float uOpacity;
uniform int uFade;
uniform float uFadeSize;
uniform float uAppear;
uniform sampler2D tRipple;
uniform float uRipple;
out vec4 fragColor;

const float FOLDS = 5.5;

uvec3 scramble(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}

vec3 lattice(vec3 corner) {
  uvec3 h = scramble(uvec3(ivec3(corner) + 4096));
  return vec3(h & 65535u) / 32767.5 - 1.0;
}

float gradientNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = dot(lattice(i), f);
  float n100 = dot(lattice(i + vec3(1.0, 0.0, 0.0)), f - vec3(1.0, 0.0, 0.0));
  float n010 = dot(lattice(i + vec3(0.0, 1.0, 0.0)), f - vec3(0.0, 1.0, 0.0));
  float n110 = dot(lattice(i + vec3(1.0, 1.0, 0.0)), f - vec3(1.0, 1.0, 0.0));
  float n001 = dot(lattice(i + vec3(0.0, 0.0, 1.0)), f - vec3(0.0, 0.0, 1.0));
  float n101 = dot(lattice(i + vec3(1.0, 0.0, 1.0)), f - vec3(1.0, 0.0, 1.0));
  float n011 = dot(lattice(i + vec3(0.0, 1.0, 1.0)), f - vec3(0.0, 1.0, 1.0));
  float n111 = dot(lattice(i + vec3(1.0, 1.0, 1.0)), f - vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z
  );
}

float surface(vec2 p, float t) {
  if (uWave == 0) {
    vec2 side = vec2(-uHeading.y, uHeading.x);
    float u = dot(p, uHeading);
    float v = dot(p, side);
    float bend = gradientNoise(vec3(v * 0.85, u * 0.3, t * 0.05)) * 1.7 + 0.4 * sin(v * 1.6 + t * 0.2);
    float phase = u * FOLDS + bend - t * 0.45;
    float swell = 0.6 + 0.4 * gradientNoise(vec3(u * 0.55 + 3.0, v * 0.45, t * 0.04));
    float fold = sin(phase) + 0.32 * sin(2.0 * phase + 1.3);
    float ripple = 0.16 * sin(u * FOLDS * 2.5 + bend * 1.9 - t * 0.9 + 2.1);
    return (fold + ripple) * swell;
  }
  if (uWave == 1) {
    float bend = gradientNoise(vec3(p * 0.6, t * 0.05)) * 0.6;
    float phase = dot(p, uHeading) * 15.0 + bend * 2.2 - t * 1.4;
    float swell = sin(phase) + 0.3 * sin(2.0 * phase - 0.8);
    float roll = 0.75 + 0.25 * gradientNoise(vec3(p * 0.9 + 11.0, t * 0.05));
    return 0.8 * swell * roll;
  }
  float r = length(p + uHeading * 1.2);
  float bend = gradientNoise(vec3(p * 1.2, t * 0.05)) * 0.1;
  return sin((r + bend) * 9.0 - t * 1.8) * (0.45 + 0.55 * exp(-(r - 0.6) * 0.8));
}

float heightAt(vec2 css) {
  float h = surface((css - 0.5 * uSize) / uUnit, uTime) * uAmp;
  if (uRipple > 0.0) h += texture(tRipple, css / uSize).r * uRipple;
  return h;
}

void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  vec2 center = uOrigin + (cell + 0.5) * uPitch;
  vec2 css = center / uDpr;
  vec2 uv = css / uSize;
  float e = max(uPitch.y / uDpr, 4.0);
  float h = heightAt(css);
  float hx = (heightAt(css + vec2(e, 0.0)) - heightAt(css - vec2(e, 0.0))) / (2.0 * e);
  float hy = (heightAt(css + vec2(0.0, e)) - heightAt(css - vec2(0.0, e))) / (2.0 * e);
  vec2 grad = vec2(hx, hy) * uUnit * uDepth * 0.4;
  vec3 n = normalize(vec3(-grad, 1.0));

  float diffuse = clamp(dot(n, uLight), 0.0, 1.0);
  vec3 halfway = normalize(uLight + vec3(0.0, 0.0, 1.0));
  float spec = pow(clamp(dot(n, halfway), 0.0, 1.0), 160.0) * uShine * 1.15;
  float hollow = 0.7 + 0.3 * clamp(h * 0.5 + 0.5, 0.0, 1.0);
  float tone = clamp(diffuse * hollow * 0.78 + spec, 0.0, 1.0);
  tone = clamp((tone - 0.42) * uContrast + 0.42, 0.0, 1.0);

  float level = uInk > 0.5 ? pow(clamp(1.0 - tone / 0.46, 0.0, 1.0), 2.4) * 0.72 : pow(tone, 2.2);
  float emphasis = uInk > 0.5 ? smoothstep(0.55, 0.95, level) : clamp(spec * 1.6, 0.0, 1.0);

  float fade = 1.0;
  vec2 c = uv * 2.0 - 1.0;
  if (uFade == 1) {
    fade = 1.0 - smoothstep(1.0 - uFadeSize, 1.18, length(c));
  } else if (uFade == 2) {
    fade = mix(0.05, 1.0, smoothstep(0.08, 0.08 + uFadeSize, length(c * vec2(1.0, 1.35))));
  } else if (uFade == 3) {
    fade = smoothstep(0.0, uFadeSize, uv.y);
  } else if (uFade == 4) {
    fade = smoothstep(0.0, uFadeSize, 1.0 - uv.y);
  }

  float reach = length(css - 0.5 * uSize) / max(0.5 * length(uSize), 1.0);
  float appear = smoothstep(reach - 0.05, reach + 0.3, uAppear * 1.35);

  float alpha = uOpacity * fade * appear * (0.22 + 0.78 * level);
  float lift = clamp(h * uDepth * 0.42, -0.48, 0.48);
  fragColor = vec4(level, alpha, emphasis, lift + 0.5);
}`;

	// a damped wave equation on a coarse grid, stirred by the pointer
	const rippleFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D tState;
uniform vec2 uTexel;
uniform vec2 uSize;
uniform vec2 uFrom;
uniform vec2 uTo;
uniform float uRadius;
uniform float uImpulse;
uniform float uDamping;
out vec4 fragColor;

void main() {
  vec2 uv = gl_FragCoord.xy * uTexel;
  vec2 state = texture(tState, uv).rg;
  float left = texture(tState, uv - vec2(uTexel.x, 0.0)).r;
  float right = texture(tState, uv + vec2(uTexel.x, 0.0)).r;
  float below = texture(tState, uv - vec2(0.0, uTexel.y)).r;
  float above = texture(tState, uv + vec2(0.0, uTexel.y)).r;
  float next = ((left + right + below + above) * 0.5 - state.g) * uDamping;
  vec2 p = uv * uSize;
  vec2 segment = uTo - uFrom;
  float along = clamp(dot(p - uFrom, segment) / max(dot(segment, segment), 1e-4), 0.0, 1.0);
  float d = length(p - uFrom - segment * along) / uRadius;
  next -= uImpulse * exp(-d * d * 2.0);
  fragColor = vec4(next, state.r, 0.0, 1.0);
}`;

	// pass 2: draws the marks at full resolution from the field texture
	const markFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D tField;
uniform sampler2D tAtlas;
uniform vec2 uOrigin;
uniform vec2 uPitch;
uniform vec2 uGrid;
uniform int uPattern;
uniform float uMarkSize;
uniform float uStroke;
uniform vec3 uColor;
uniform vec3 uAccent;
uniform vec4 uBackground;
uniform vec3 uAtlas;
out vec4 fragColor;

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float coverage(vec2 local, float level) {
  float span = uPitch.y * uMarkSize;
  float area = max(sqrt(level), 0.14);
  if (uPattern == 0) {
    return clamp(0.5 - (length(local) - 0.5 * span * area), 0.0, 1.0);
  }
  if (uPattern == 1) {
    float extent = 0.5 * span * area;
    return clamp(0.5 - box(local, vec2(extent), extent * 0.3), 0.0, 1.0);
  }
  if (uPattern == 2) {
    float arm = 0.5 * span * mix(0.3, 1.0, level);
    float width = 0.5 * uStroke;
    return clamp(0.5 - min(box(local, vec2(arm, width), width), box(local, vec2(width, arm), width)), 0.0, 1.0);
  }
  if (uAtlas.z < 1.0) return 0.0;
  vec2 g = local / span + 0.5;
  if (g.x < 0.0 || g.y < 0.0 || g.x > 1.0 || g.y > 1.0) return 0.0;
  float index = min(floor(level * uAtlas.z), uAtlas.z - 1.0);
  vec2 tile = vec2(mod(index, uAtlas.x), floor(index / uAtlas.x));
  vec2 atlasUv = (tile + vec2(g.x, 1.0 - g.y)) / uAtlas.xy;
  vec2 texel = 1.0 / (span * uAtlas.xy);
  return textureGrad(tAtlas, atlasUv, vec2(texel.x, 0.0), vec2(0.0, texel.y)).a;
}

vec4 lineInk(vec2 rel) {
  float fx = rel.x / uPitch.x - 0.5;
  float c0 = clamp(floor(fx), 0.0, uGrid.x - 1.0);
  float c1 = min(c0 + 1.0, uGrid.x - 1.0);
  float t = clamp(fx - c0, 0.0, 1.0);
  float row = floor(rel.y / uPitch.y);
  vec4 ink = vec4(0.0);
  for (int k = -1; k <= 1; k++) {
    float cy = row + float(k);
    if (cy < 0.0 || cy >= uGrid.y) continue;
    vec4 a = texelFetch(tField, ivec2(int(c0), int(cy)), 0);
    vec4 b = texelFetch(tField, ivec2(int(c1), int(cy)), 0);
    vec4 f = mix(a, b, t);
    if (f.g < 0.002) continue;
    float y = (cy + 0.5 + f.a - 0.5) * uPitch.y;
    float slope = (b.a - a.a) * uPitch.y / uPitch.x;
    float thickness = max(uStroke, uPitch.y * uMarkSize * f.r);
    float d = abs(rel.y - y) / sqrt(1.0 + slope * slope) - 0.5 * thickness;
    float alpha = clamp(0.5 - d, 0.0, 1.0) * f.g;
    if (alpha > ink.a) ink = vec4(mix(uColor, uAccent, f.b) * alpha, alpha);
  }
  return ink;
}

void main() {
  vec2 rel = gl_FragCoord.xy - uOrigin;
  vec4 background = vec4(uBackground.rgb * uBackground.a, uBackground.a);
  vec4 ink = vec4(0.0);
  if (uPattern == 3) {
    ink = lineInk(rel);
  } else {
    float cx = floor(rel.x / uPitch.x);
    float row = floor(rel.y / uPitch.y);
    if (cx >= 0.0 && cx < uGrid.x) {
      for (int k = -1; k <= 1; k++) {
        float cy = row + float(k);
        if (cy < 0.0 || cy >= uGrid.y) continue;
        vec4 f = texelFetch(tField, ivec2(int(cx), int(cy)), 0);
        if (f.g < 0.002) continue;
        vec2 center = (vec2(cx, cy) + 0.5) * uPitch + vec2(0.0, (f.a - 0.5) * uPitch.y);
        float alpha = coverage(rel - center, f.r) * f.g;
        if (alpha > ink.a) ink = vec4(mix(uColor, uAccent, f.b) * alpha, alpha);
      }
    }
  }
  fragColor = ink + background * (1.0 - ink.a);
}`;
</script>

<script lang="ts">
	import { Mesh, Program, RenderTarget, Renderer, Texture, Triangle } from 'ogl';
	import { onMount } from 'svelte';

	interface Props {
		/** Starting point for the surface; the props below override single values of it. */
		preset?: PatternWavesPreset;
		pattern?: PatternWavesPattern;
		wave?: PatternWavesWave;
		/** Distance between marks, in px. */
		spacing?: number;
		/** Size of a mark as a share of the spacing, 0 to 1. */
		markSize?: number;
		/** How strongly the surface folds, 0 to 1.5. */
		depth?: number;
		/** Turns the light around the surface, in degrees. */
		light?: number;
		/** Specular highlight, 0 to 2. */
		shine?: number;
		contrast?: number;
		speed?: number;
		/** Size of the waves; lower is tighter. */
		scale?: number;
		/** Direction the waves travel, in degrees. */
		direction?: number;
		/** Any CSS colour of the marks. */
		color?: string;
		/** Any CSS colour behind the marks; transparent leaves the box see-through. */
		backgroundColor?: string;
		opacity?: number;
		/** Where the marks fade out. */
		fade?: PatternWavesFade;
		/** How far the fade reaches, 0.05 to 1. */
		fadeSize?: number;
		/** Glyph pattern: the characters used, from dim to bright. */
		characters?: string;
		/** The cursor stirs ripples into the surface. */
		interactive?: boolean;
		/** Radius of the ripple brush, in px. */
		cursorSize?: number;
		/** Strength of the ripples, 0 to 1. */
		cursorStrength?: number;
		/** Unfold from the centre on mount. */
		intro?: boolean;
		paused?: boolean;
		class?: string;
		style?: string;
	}

	let {
		preset = 'silk',
		pattern,
		wave,
		spacing,
		markSize,
		depth,
		light,
		shine,
		contrast,
		speed,
		scale,
		direction,
		color = '#3dca8f',
		backgroundColor = '#0a0a0a',
		opacity = 1,
		fade = 'edges',
		fadeSize = 0.5,
		characters = DEFAULT_CHARACTERS,
		interactive = true,
		cursorSize = 50,
		cursorStrength = 0.6,
		intro = true,
		paused = false,
		class: className,
		style
	}: Props = $props();

	let box: HTMLDivElement;
	// set by onMount; draws again after a prop change
	let redraw: (() => void) | undefined;

	const live = $derived.by(() => {
		const overrides = { pattern, wave, spacing, markSize, depth, light, shine, contrast, speed, scale, direction };
		const tuned = {
			...(PRESETS[preset] ?? PRESETS.silk),
			...Object.fromEntries(Object.entries(overrides).filter(([, value]) => value != null))
		} as Surface;
		return {
			...tuned,
			color: parseColor(color, [0.24, 0.79, 0.56, 1]),
			background: parseColor(backgroundColor, [0.04, 0.04, 0.04, 1]),
			opacity,
			fade,
			fadeSize,
			characters,
			interactive,
			cursorSize,
			cursorStrength,
			intro,
			paused
		};
	});

	onMount(() => {
		let renderer: Renderer;
		try {
			renderer = new Renderer({ alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
		} catch {
			return; // no WebGL: leave the box empty
		}
		const gl = renderer.gl;
		if (!renderer.isWebgl2) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		gl.clearColor(0, 0, 0, 0);
		const canvas = gl.canvas as HTMLCanvasElement;
		canvas.setAttribute('aria-hidden', 'true');
		box.append(canvas);

		const gl2 = gl as unknown as WebGL2RenderingContext;
		const floatTargets = !!gl.getExtension('EXT_color_buffer_float');
		const geometry = new Triangle(gl);
		const blank = new Texture(gl);

		const dispose = (target: RenderTarget) => {
			gl.deleteFramebuffer(target.buffer);
			gl.deleteTexture(target.texture.texture);
		};
		const makeFieldTarget = (w: number, h: number) =>
			new RenderTarget(gl, { width: w, height: h, depth: false, minFilter: gl.NEAREST, magFilter: gl.NEAREST });
		const makeRippleTarget = (w: number, h: number) =>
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
		const pass = (fragment: string, uniforms: Record<string, { value: unknown }>) =>
			new Mesh(gl, {
				geometry,
				program: new Program(gl, { vertex: passVertex, fragment, uniforms, depthTest: false, depthWrite: false })
			});

		let fieldTarget = makeFieldTarget(1, 1);
		let ripple: { width: number; height: number; read: RenderTarget; write: RenderTarget } | null = null;
		const atlasTexture = new Texture(gl, {
			generateMipmaps: true,
			minFilter: gl.LINEAR_MIPMAP_LINEAR,
			magFilter: gl.LINEAR,
			flipY: false
		});

		const fieldUniforms = {
			uSize: { value: [1, 1] },
			uDpr: { value: 1 },
			uOrigin: { value: [0, 0] },
			uPitch: { value: [1, 1] },
			uWave: { value: 0 },
			uTime: { value: 0 },
			uUnit: { value: WAVE_UNIT },
			uHeading: { value: [1, 0] },
			uAmp: { value: 0 },
			uDepth: { value: 0.5 },
			uLight: { value: [0, 0, 1] },
			uShine: { value: 0.8 },
			uContrast: { value: 1 },
			uInk: { value: 0 },
			uOpacity: { value: 1 },
			uFade: { value: 0 },
			uFadeSize: { value: 0.5 },
			uAppear: { value: 0 },
			tRipple: { value: blank },
			uRipple: { value: 0 }
		};
		const rippleUniforms = {
			tState: { value: blank },
			uTexel: { value: [1, 1] },
			uSize: { value: [1, 1] },
			uFrom: { value: [0, 0] },
			uTo: { value: [0, 0] },
			uRadius: { value: 40 },
			uImpulse: { value: 0 },
			uDamping: { value: 0.975 }
		};
		const markUniforms = {
			tField: { value: fieldTarget.texture },
			tAtlas: { value: atlasTexture },
			uOrigin: { value: [0, 0] },
			uPitch: { value: [1, 1] },
			uGrid: { value: [1, 1] },
			uPattern: { value: 0 },
			uMarkSize: { value: 0.9 },
			uStroke: { value: 2 },
			uColor: { value: [1, 1, 1] },
			uAccent: { value: [1, 1, 1] },
			uBackground: { value: [0, 0, 0, 1] },
			uAtlas: { value: [1, 1, 0] }
		};
		const fieldMesh = pass(fieldFragment, fieldUniforms);
		const rippleMesh = pass(rippleFragment, rippleUniforms);
		const markMesh = pass(markFragment, markUniforms);

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const pointer = { x: 0, y: 0, lastX: 0, lastY: 0, inside: false, placed: false, burst: 0 };
		let width = 1;
		let height = 1;
		let raf = 0;
		let last = performance.now();
		let time = 0;
		let introClock = 0;
		let inView = true;
		let alive = true;
		let resizePending = false;
		let rippleUntil = 0;
		let rippleLive = false;
		let rippleClock = 0;
		let atlasKey = '';

		const buildRipple = () => {
			if (!floatTargets) return;
			const w = clamp(Math.ceil(width / RIPPLE_CELL), 4, 512);
			const h = clamp(Math.ceil(height / RIPPLE_CELL), 4, 512);
			if (ripple?.width === w && ripple.height === h) return;
			if (ripple) {
				dispose(ripple.read);
				dispose(ripple.write);
			}
			ripple = { width: w, height: h, read: makeRippleTarget(w, h), write: makeRippleTarget(w, h) };
			rippleLive = false;
		};

		const clearRipple = () => {
			if (!ripple) return;
			for (const target of [ripple.read, ripple.write]) {
				renderer.bindFramebuffer(target);
				gl.viewport(0, 0, target.width, target.height);
				gl.clear(gl.COLOR_BUFFER_BIT);
			}
			renderer.bindFramebuffer();
		};

		const refreshAtlas = () => {
			if (live.characters === atlasKey) return;
			atlasKey = live.characters;
			const built = buildAtlas(live.characters);
			if (!built) return;
			atlasTexture.image = built.canvas;
			markUniforms.uAtlas.value = [built.columns, built.lines, built.count];
		};

		const applySize = () => {
			width = Math.max(1, box.clientWidth);
			height = Math.max(1, box.clientHeight);
			renderer.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(PIXEL_BUDGET / (width * height)));
			renderer.setSize(width, height);
			buildRipple();
		};

		/** Advances the wave simulation and swaps its two buffers. */
		const stepRipple = (field: NonNullable<typeof ripple>, dt: number) => {
			rippleClock = Math.min(rippleClock + dt * RIPPLE_RATE, 4);
			const strength = clamp(live.cursorStrength, 0, 1);
			const moved = Math.hypot(pointer.x - pointer.lastX, pointer.y - pointer.lastY);
			let impulse = (pointer.inside ? Math.min(moved / 14, 1) * 0.35 * strength : 0) + pointer.burst * strength;
			pointer.burst = 0;
			rippleUniforms.uTexel.value = [1 / field.width, 1 / field.height];
			rippleUniforms.uSize.value = [width, height];
			rippleUniforms.uFrom.value = [pointer.lastX, height - pointer.lastY];
			rippleUniforms.uTo.value = [pointer.x, height - pointer.y];
			rippleUniforms.uRadius.value = clamp(live.cursorSize, 8, 400);
			while (rippleClock >= 1) {
				rippleClock -= 1;
				rippleUniforms.tState.value = field.read.texture;
				rippleUniforms.uImpulse.value = impulse;
				renderer.render({ scene: rippleMesh, target: field.write, clear: false });
				[field.read, field.write] = [field.write, field.read];
				impulse = 0;
			}
			pointer.lastX = pointer.x;
			pointer.lastY = pointer.y;
		};

		const tick = (now: number) => {
			raf = 0;
			if (resizePending) {
				resizePending = false;
				applySize();
			}
			if (!alive) return;
			const s = live;
			const dt = Math.min(0.05, Math.max(1 / 240, (now - last) / 1000));
			last = now;

			const calm = still.matches;
			const moving = !s.paused && !calm && s.speed !== 0;
			if (moving) time += dt * s.speed;
			introClock = s.intro && !calm ? Math.min(1, introClock + dt / INTRO_SECONDS) : 1;
			const appear = 1 - Math.pow(1 - clamp(introClock / 0.75, 0, 1), 3);
			const rise = clamp((introClock - 0.1) / 0.9, 0, 1);

			const rippling = s.interactive && !calm && !!ripple && s.cursorStrength > 0;
			if (rippling && pointer.inside && !pointer.placed) {
				pointer.lastX = pointer.x;
				pointer.lastY = pointer.y;
				pointer.placed = true;
			}
			if (rippling && (pointer.inside || pointer.burst > 0)) rippleUntil = now + 5000;
			const rippleActive = rippling && now < rippleUntil;
			if (rippleActive && ripple) {
				stepRipple(ripple, dt);
				rippleLive = true;
			} else if (rippleLive) {
				clearRipple();
				rippleLive = false;
			}

			const patternIndex = PATTERNS[s.pattern] ?? 0;
			if (patternIndex === 4) refreshAtlas();

			const canvasW = canvas.width;
			const canvasH = canvas.height;
			const dpr = canvasW / width;
			const pitchY = Math.max(4, Math.round(clamp(s.spacing, 4, 120) * dpr));
			const pitchX = patternIndex === 3 ? Math.max(2, Math.round(pitchY / 4)) : pitchY;
			const cols = Math.min(4096, Math.ceil(canvasW / pitchX) + 1);
			const rows = Math.min(4096, Math.ceil(canvasH / pitchY) + 2);
			const origin = [Math.floor((canvasW - cols * pitchX) / 2), Math.floor((canvasH - rows * pitchY) / 2)];
			if (fieldTarget.width !== cols || fieldTarget.height !== rows) {
				dispose(fieldTarget);
				fieldTarget = makeFieldTarget(cols, rows);
				markUniforms.tField.value = fieldTarget.texture;
			}
			const heading = (s.direction * Math.PI) / 180;
			const lightAngle = ((s.direction + 180 + clamp(s.light, -90, 90)) * Math.PI) / 180;
			// dark marks on a light surface are drawn as ink: the shading is inverted
			const ink = s.background[3] > 0.02 ? luminance(s.color) < luminance(s.background) : luminance(s.color) < 0.5;

			setUniforms(fieldUniforms, {
				uSize: [width, height],
				uDpr: dpr,
				uOrigin: origin,
				uPitch: [pitchX, pitchY],
				uWave: WAVES[s.wave] ?? 0,
				uTime: time,
				uUnit: WAVE_UNIT * clamp(s.scale, 0.2, 5),
				uHeading: [Math.cos(heading), Math.sin(heading)],
				uAmp: rise * rise * (3 - 2 * rise),
				uDepth: clamp(s.depth, 0, 1.5),
				uLight: [Math.cos(lightAngle) * 0.78, Math.sin(lightAngle) * 0.78, 0.62],
				uShine: clamp(s.shine, 0, 2),
				uContrast: clamp(s.contrast, 0.3, 3),
				uInk: ink ? 1 : 0,
				uOpacity: clamp(s.opacity, 0, 1),
				uFade: FADES[s.fade] ?? 0,
				uFadeSize: clamp(s.fadeSize, 0.05, 1),
				uAppear: appear,
				tRipple: ripple && rippleLive ? ripple.read.texture : blank,
				uRipple: rippleLive ? 0.32 : 0
			});
			renderer.render({ scene: fieldMesh, target: fieldTarget });

			// the accent pulls bright marks toward white, or dark ones toward black
			const toward = ink ? 0 : 1;
			const blend = ink ? 0.35 : 0.55;
			setUniforms(markUniforms, {
				uOrigin: origin,
				uPitch: [pitchX, pitchY],
				uGrid: [cols, rows],
				uPattern: patternIndex,
				uMarkSize: clamp(s.markSize, 0.05, 1),
				uStroke: patternIndex === 3 ? 0.9 * dpr : Math.max(1.1 * dpr, pitchY * 0.08),
				uColor: s.color.slice(0, 3),
				uAccent: s.color.slice(0, 3).map((channel) => channel + (toward - channel) * blend),
				uBackground: s.background
			});
			renderer.render({ scene: markMesh });

			if (inView && (moving || introClock < 1 || rippleActive)) raf = requestAnimationFrame(tick);
		};

		const start = () => {
			if (raf || !inView || !alive) return;
			last = performance.now();
			raf = requestAnimationFrame(tick);
		};

		const locate = (event: PointerEvent) => {
			const rect = box.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};
		const onMove = (event: PointerEvent) => {
			const spot = locate(event);
			pointer.x = spot.x;
			pointer.y = spot.y;
			if (spot.inside !== pointer.inside) pointer.placed = false;
			pointer.inside = spot.inside;
			if (spot.inside) start();
		};
		const onDown = (event: PointerEvent) => {
			const spot = locate(event);
			if (!spot.inside) return;
			pointer.x = spot.x;
			pointer.y = spot.y;
			if (!pointer.inside) {
				pointer.lastX = spot.x;
				pointer.lastY = spot.y;
			}
			pointer.burst = 1.2;
			start();
		};
		const onLeave = () => {
			pointer.inside = false;
			pointer.placed = false;
			start();
		};
		const onOut = (event: PointerEvent) => {
			if (!event.relatedTarget) onLeave();
		};
		const onUp = (event: PointerEvent) => {
			if (event.pointerType === 'touch') onLeave();
		};
		const onVisibility = () => {
			if (!document.hidden) start();
		};

		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerdown', onDown, { passive: true });
		window.addEventListener('pointerout', onOut, { passive: true });
		window.addEventListener('pointerup', onUp, { passive: true });
		window.addEventListener('blur', onLeave);
		document.addEventListener('visibilitychange', onVisibility);

		const resizeObserver = new ResizeObserver(() => {
			resizePending = true;
			start();
		});
		resizeObserver.observe(box);
		const intersection = new IntersectionObserver(([entry]) => {
			inView = entry.isIntersecting;
			start();
		});
		intersection.observe(box);

		redraw = start;
		resizePending = true;
		start();

		return () => {
			alive = false;
			cancelAnimationFrame(raf);
			redraw = undefined;
			resizeObserver.disconnect();
			intersection.disconnect();
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onDown);
			window.removeEventListener('pointerout', onOut);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('blur', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			if (ripple) {
				dispose(ripple.read);
				dispose(ripple.write);
			}
			dispose(fieldTarget);
			gl.deleteTexture(atlasTexture.texture);
			canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	$effect(() => {
		void live;
		redraw?.();
	});
</script>

<div bind:this={box} class={['pattern-waves', className]} {style}></div>

<style>
	.pattern-waves {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.pattern-waves :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
