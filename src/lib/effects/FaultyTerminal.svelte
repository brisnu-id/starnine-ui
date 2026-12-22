<script module lang="ts">
	export type FaultyTerminalGlyphs = 'blocks' | 'dots' | 'characters';
	export type FaultyTerminalClickEffect = 'glitch' | 'degauss' | 'none';

	const INTRO_SECONDS = 2;
	const MAX_CLICKS = 4;
	const glyphModes: Record<FaultyTerminalGlyphs, number> = { blocks: 0, dots: 1, characters: 2 };
	const clickModes: Record<FaultyTerminalClickEffect, number> = { none: 0, glitch: 1, degauss: 2 };
	const clickSeconds: Record<FaultyTerminalClickEffect, number> = { none: 1, glitch: 0.7, degauss: 1.6 };

	// 5x5 terminal characters: digits, A-F and a few symbols
	const font = [
		['.###.', '#..##', '#.#.#', '##..#', '.###.'],
		['..#..', '.##..', '..#..', '..#..', '.###.'],
		['####.', '....#', '.###.', '#....', '#####'],
		['####.', '....#', '.###.', '....#', '####.'],
		['#..#.', '#..#.', '#####', '...#.', '...#.'],
		['#####', '#....', '####.', '....#', '####.'],
		['.###.', '#....', '####.', '#...#', '.###.'],
		['#####', '....#', '...#.', '..#..', '..#..'],
		['.###.', '#...#', '.###.', '#...#', '.###.'],
		['.###.', '#...#', '.####', '....#', '.###.'],
		['.###.', '#...#', '#####', '#...#', '#...#'],
		['####.', '#...#', '####.', '#...#', '####.'],
		['.####', '#....', '#....', '#....', '.####'],
		['####.', '#...#', '#...#', '#...#', '####.'],
		['#####', '#....', '####.', '#....', '#####'],
		['#####', '#....', '####.', '#....', '#....'],
		['.....', '..#..', '.###.', '..#..', '.....'],
		['.....', '.....', '.###.', '.....', '.....'],
		['.#...', '..#..', '...#.', '..#..', '.#...'],
		['....#', '...#.', '..#..', '.#...', '#....'],
		['.....', '#.#.#', '.###.', '#.#.#', '.....'],
		['.....', '#####', '.....', '#####', '.....'],
		['.....', '.....', '.....', '.....', '#####']
	].map((rows) => [...rows.join('')].reduce((bits, cell, i) => (cell === '#' ? bits + 2 ** i : bits), 0));

	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	// one texel per glyph cell: which of its rings are lit, its level and its heat, faded over time
	const cellFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform float iTime;
uniform vec2 uGridMul;
uniform float uNoiseAmp;
uniform float uScale;
uniform vec2 uMouse;
uniform float uMouseStrength;
uniform float uUseMouse;
uniform float uPageLoadProgress;
uniform float uUsePageLoadAnimation;
uniform ivec2 uOrigin;
uniform sampler2D uPrev0;
uniform sampler2D uPrev1;
uniform float uDecay;
uniform float uFresh;
uniform float uHover;

layout(location = 0) out vec4 outRings;
layout(location = 1) out vec4 outExtra;

float time;

float noise(vec2 p) {
  return sin(p.x * 10.0) * sin(p.y * (3.0 + sin(time * 0.090909))) + 0.2;
}

mat2 rotate(float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return mat2(c, -s, s, c);
}

float fbm(vec2 p) {
  p *= 1.1;
  float f = 0.0;
  float amp = 0.5 * uNoiseAmp;
  mat2 turn = rotate(time * 0.02);
  f += amp * noise(p);
  p = turn * p * 2.0;
  amp *= 0.454545;
  f += amp * noise(p);
  p = turn * p * 2.0;
  amp *= 0.454545;
  return f + amp * noise(p);
}

float pattern(vec2 p) {
  vec2 q = vec2(fbm(p + 1.0), fbm(rotate(0.1 * time) * p + 1.0));
  vec2 r = vec2(fbm(rotate(0.1) * q), fbm(q));
  return fbm(p + r);
}

void main() {
  time = iTime * 0.333333;
  ivec2 texel = ivec2(gl_FragCoord.xy);
  vec2 s = vec2(texel + uOrigin) / (uGridMul * 15.0);
  float intensity = pattern(s * 0.1) * 1.3 - 0.03;
  float lift = 0.0;
  float strike = 0.0;

  if (uUseMouse > 0.5) {
    float distToMouse = distance(s, uMouse * uScale);
    float influence = exp(-distToMouse * 8.0) * uMouseStrength * 10.0;
    intensity += influence + sin(distToMouse * 20.0 - iTime * 5.0) * 0.1 * influence;
    lift = influence;
  }

  if (uUsePageLoadAnimation > 0.5) {
    float delay = fract(sin(dot(s, vec2(12.9898, 78.233))) * 43758.5453) * 0.8;
    float progress = clamp((uPageLoadProgress - delay) / 0.2, 0.0, 1.0);
    intensity *= smoothstep(0.0, 1.0, progress);
    strike = sin(3.14159265 * progress) * step(0.1, intensity);
  }

  vec4 on0 = step(vec4(0.1), intensity - vec4(0.0, 1.0, 2.0, 4.0) * 0.0625);
  vec2 on1 = step(vec2(0.1), intensity - vec2(5.0, 8.0) * 0.0625);
  float level = clamp((intensity - 0.1) / 0.6, 0.0, 1.0);
  float heat = max(clamp(lift / 3.0, 0.0, 1.0) * uHover, strike);

  // phosphor persistence: keep whatever is brighter, the new value or the faded old one
  vec4 fade0 = max(texelFetch(uPrev0, texel, 0) * (1.0 - uFresh) * uDecay - 1.0 / 255.0, 0.0);
  vec4 fade1 = max(texelFetch(uPrev1, texel, 0) * (1.0 - uFresh) * uDecay - 1.0 / 255.0, 0.0);

  outRings = max(on0, fade0);
  outExtra = vec4(max(on1, fade1.xy), max(level, fade1.z), max(heat, fade1.w));
}`;

	const mainFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform float iTime;
uniform vec3 iResolution;
uniform float uScale;
uniform vec2 uGridMul;
uniform float uDigitSize;
uniform float uScanlineIntensity;
uniform float uGlitchAmount;
uniform float uFlickerAmount;
uniform float uChromaticAberration;
uniform float uDither;
uniform float uCurvature;
uniform vec3 uTint;
uniform float uBrightness;
uniform float uLightMode;
uniform sampler2D uRings0;
uniform sampler2D uRings1;
uniform ivec2 uOrigin;
uniform ivec2 uCellCount;
uniform int uGlyphs;
uniform float uGlow;
uniform float uScramble;
uniform float uMouseGlow;
uniform float uVignette;
uniform vec4 uClicks[${MAX_CLICKS}];
uniform int uClickMode;
uniform float uClickSeconds;
uniform float uClock;

out vec4 outColor;

const uint FONT[${font.length}] = uint[${font.length}](${font.map((bits) => `${bits}u`).join(', ')});

float time;
float clickTear;
float clickSplit;
float pixelHeat;

float hash21(vec2 p) {
  p = fract(p * 234.56);
  p += dot(p, p + 34.56);
  return fract(p.x * p.y);
}

float hashCell(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

ivec2 cellTexel(vec2 cell) {
  return clamp(ivec2(cell) - uOrigin, ivec2(0), uCellCount - 1);
}

float ringValue(float n, vec4 r0, vec4 r1) {
  if (n < 0.5) return r0.x;
  if (n < 1.5) return r0.y;
  if (n < 2.5) return r0.z;
  if (n < 4.5) return r0.w;
  if (n < 5.5) return r1.x;
  return r1.y;
}

float digit(vec2 p) {
  vec2 grid = uGridMul * 15.0;
  vec2 cell = floor(p * grid);
  ivec2 texel = cellTexel(cell);
  vec4 r0 = texelFetch(uRings0, texel, 0);
  vec4 r1 = texelFetch(uRings1, texel, 0);
  float boost = 1.0 + r1.w * uMouseGlow * 1.3;
  pixelHeat = max(pixelHeat, r1.w);
  p = fract(p * grid) * uDigitSize;

  float px5 = p.x * 5.0;
  float py5 = (1.0 - p.y) * 5.0;
  float x = fract(px5);
  float y = fract(py5);
  float i = floor(py5) - 2.0;
  float j = floor(px5) - 2.0;
  float inside = step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0);

  if (uGlyphs == 2) {
    float rate = 1.2 + r1.w * uScramble * 18.0;
    float epoch = floor(iTime * rate + hashCell(cell * 1.37 + 4.1) * 7.0);
    float pick = hashCell(cell + vec2(epoch * 0.731, epoch * 1.913));
    uint glyph = FONT[int(min(pick * float(FONT.length()), float(FONT.length()) - 1.0))];
    int bit = int(i + 2.0) * 5 + int(j + 2.0);
    float lit = float((glyph >> uint(clamp(bit, 0, 24))) & 1u);
    float shade = 0.35 + 0.65 * r1.z;
    return inside * lit * max(r0.x, r1.z) * shade * boost * (0.2 + y * 0.8) * (0.75 + x * 0.25);
  }

  float on = ringValue(i * i + j * j, r0, r1);
  if (uGlyphs == 1) {
    vec2 d = vec2(x, y) - 0.5;
    float radius = 0.36 + 0.06 * on;
    float edge = fwidth(px5) * 0.75;
    float dot = 1.0 - smoothstep(radius - edge, radius + edge, length(d));
    return inside * on * dot * boost * (0.55 + 0.45 * (1.0 - length(d) / 0.5));
  }
  return inside * on * (0.2 + y * 0.8) * (0.75 + x * 0.25) * boost;
}

float onOff(float a, float b, float c) {
  return step(c, sin(iTime + a * cos(iTime * b))) * uFlickerAmount;
}

float displace(vec2 look) {
  float y = look.y - mod(iTime * 0.25, 1.0);
  float window = 1.0 / (1.0 + 50.0 * y * y);
  return sin(look.y * 20.0 + iTime) * 0.0125 * onOff(4.0, 2.0, 0.8) * (1.0 + cos(iTime * 60.0)) * window;
}

// x: the sharp glyph, y: a soft 3x3 halo with the rolling bright band
vec2 getLight(vec2 p) {
  float bar = (step(mod(p.y + time * 20.0, 1.0), 0.2) * 0.4 + 1.0) * uScanlineIntensity;
  p.x += displace(p) * uGlitchAmount + clickTear;

  float middle = digit(p);
  const float off = 0.002;
  float sum = 0.0;
  for (int oy = -1; oy <= 1; oy++)
    for (int ox = -1; ox <= 1; ox++) sum += digit(p + vec2(float(ox), float(oy)) * off);
  return vec2(0.9 * middle, sum * 0.1 * bar);
}

float glowAt(vec2 p) {
  vec2 grid = uGridMul * 15.0;
  vec2 cell = floor(p * grid);
  vec2 cellPx = iResolution.xy / (uScale * grid);
  float sigma = 0.5 * min(cellPx.x, cellPx.y);
  float center = 0.5 * min(1.0, 1.0 / max(uDigitSize, 0.001));
  float total = 0.0;
  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      vec2 c = cell + vec2(float(ox), float(oy));
      ivec2 texel = cellTexel(c);
      vec4 r0 = texelFetch(uRings0, texel, 0);
      vec4 r1 = texelFetch(uRings1, texel, 0);
      float emission = uGlyphs == 2
        ? max(r0.x, r1.z) * (0.35 + 0.65 * r1.z) * 0.45
        : (r0.x + 4.0 * (r0.y + r0.z + r0.w + r1.y) + 8.0 * r1.x) / 25.0;
      emission *= 1.0 + r1.w * uMouseGlow * 1.6;
      vec2 d = (p - (c + center) / grid) * iResolution.xy / uScale;
      total += emission * exp(-dot(d, d) / (2.0 * sigma * sigma));
    }
  }
  return total;
}

vec2 barrel(vec2 uv) {
  vec2 c = uv * 2.0 - 1.0;
  c *= 1.0 + uCurvature * dot(c, c);
  return c * 0.5 + 0.5;
}

void main() {
  time = iTime * 0.333333;
  vec2 uv = gl_FragCoord.xy / iResolution.xy;
  if (uCurvature != 0.0) uv = barrel(uv);

  clickTear = 0.0;
  clickSplit = 0.0;
  if (uClickMode > 0) {
    for (int k = 0; k < ${MAX_CLICKS}; k++) {
      vec4 click = uClicks[k];
      if (click.w <= 0.0) continue;
      float age = uClock - click.z;
      if (age < 0.0 || age > uClickSeconds) continue;
      float envelope = pow(1.0 - age / uClickSeconds, 2.0);
      if (uClickMode == 1) {
        // glitch: tear random bands sideways, strongest near the click
        float tick = floor(age * 30.0);
        float bands = 14.0 + 26.0 * hashCell(vec2(click.z, tick * 0.37));
        float row = floor(uv.y * bands);
        float torn = step(0.42, hashCell(vec2(row + tick * 7.0, click.z * 17.0)));
        float reach = exp(-abs(uv.y - click.y) * 2.5);
        float shift = (hashCell(vec2(row * 1.7 + tick, click.z)) - 0.5) * 0.22;
        clickTear += shift * torn * envelope * reach;
        clickSplit = max(clickSplit, envelope * reach * (0.4 + 0.6 * torn));
      } else {
        // degauss: a wobbling ring that spreads out from the click
        vec2 aspect = vec2(iResolution.x / iResolution.y, 1.0);
        vec2 delta = (uv - click.xy) * aspect;
        float dist = length(delta);
        float front = age * 1.6;
        float band = exp(-pow((dist - front) / 0.18, 2.0));
        uv += delta / aspect * sin((dist - front) * 40.0) * band * 0.05 * envelope;
        clickSplit = max(clickSplit, envelope * band);
      }
    }
  }

  vec2 p = uv * uScale;
  pixelHeat = 0.0;
  vec2 lightG = getLight(p);
  float heat = pixelHeat;
  vec2 lightR = lightG;
  vec2 lightB = lightG;

  float split = uChromaticAberration + clickSplit * 6.0;
  if (split != 0.0) {
    vec2 ca = vec2(split) / iResolution.xy;
    lightR = getLight(p + ca);
    lightB = getLight(p - ca);
  }

  if (uGlow > 0.0) {
    float bloom = uGlow * 0.2 * glowAt(p);
    lightR.y += bloom;
    lightG.y += bloom;
    lightB.y += bloom;
  }

  vec3 core = vec3(lightR.x, lightG.x, lightB.x);
  vec3 halo = vec3(lightR.y, lightG.y, lightB.y);
  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  float peak = max(uTint.r, max(uTint.g, uTint.b));
  float phosphor = clamp(uGlow, 0.0, 1.0);
  vec3 vividTint = clamp(mix(vec3(dot(uTint, luma)), uTint, 1.0 + 0.8 * phosphor), 0.0, 1.0);
  vec3 coreTint = mix(uTint, vec3(peak), phosphor * 0.45 * smoothstep(0.45, 0.9, core));
  vec3 col = core * coreTint + halo * vividTint;
  col += (vec3(1.0) - uTint) * min(core + halo, vec3(1.0)) * heat * uMouseGlow * 0.6;
  col *= uBrightness;

  if (uVignette > 0.0) {
    float edge = 0.04 + 0.22 * uVignette;
    vec2 fade = smoothstep(vec2(0.0), vec2(edge), uv) * smoothstep(vec2(0.0), vec2(edge), 1.0 - uv);
    float mask = fade.x * fade.y;
    float keep = mix(1.0, mask * mask * (3.0 - 2.0 * mask), clamp(uVignette * 1.5, 0.0, 1.0));
    col *= keep;
    core *= keep;
    halo *= keep;
  }

  float grain = uDither > 0.0 ? (hash21(gl_FragCoord.xy) - 0.5) * uDither * 0.003922 : 0.0;

  if (uLightMode > 0.5) {
    // ink on paper: deepen light tints so they still print clearly
    vec3 hue = uTint / max(peak, 0.0001);
    vec3 vivid = clamp(mix(vec3(dot(hue, luma)), hue, 1.6), 0.0, 1.0);
    vivid = clamp(vivid * (0.3 / max(dot(vivid, luma), 0.0001)), 0.0, 1.0);
    vec3 ink = mix(uTint, vivid, smoothstep(0.3, 0.6, dot(uTint, luma)));
    vec3 cover = (core * 1.15 + halo * 0.4) * uBrightness * (1.0 + heat * uMouseGlow * 0.4);
    cover = clamp(cover + grain, 0.0, 0.94);
    float alpha = max(cover.r, max(cover.g, cover.b));
    outColor = vec4(alpha - cover * (1.0 - ink), alpha);
    return;
  }

  col = clamp(col + grain, 0.0, 1.0);
  outColor = vec4(col, max(col.r, max(col.g, col.b)));
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** A hex colour as 0..1 channels; white when it does not parse. */
	function rgb(hex: string) {
		let digits = hex.replace('#', '').trim();
		if (digits.length < 6) digits = [...digits.slice(0, 3)].map((c) => c + c).join('');
		const value = parseInt(digits.slice(0, 6), 16);
		return Number.isNaN(value) ? [1, 1, 1] : [value >> 16, (value >> 8) & 255, value & 255].map((c) => c / 255);
	}

	function link(gl: WebGL2RenderingContext, fragment: string) {
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)!.name;
			uniforms[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Zoom of the pattern; higher shows more, smaller glyphs. */
		scale?: number;
		/** Glyph density across and down, multiplied with scale. */
		gridMul?: [number, number];
		/** Space around each glyph; 1 packs them edge to edge. */
		digitSize?: number;
		/** Speed of the animation. */
		timeScale?: number;
		/** Freeze the animation; the cursor still lights glyphs up. */
		pause?: boolean;
		/** Strength of the soft halo and the bright band rolling down the screen. */
		scanlineIntensity?: number;
		/** How far the faulty bands shift sideways. */
		glitchAmount?: number;
		/** How often the faulty bands appear. */
		flickerAmount?: number;
		/** Strength of the swirl that decides which glyphs light up. */
		noiseAmp?: number;
		/** Splits red and blue apart, in px. */
		chromaticAberration?: number;
		/** Fine noise that smooths colour banding. */
		dither?: number | boolean;
		/** Bulge of the screen, like old tube glass. */
		curvature?: number;
		/** Phosphor colour of the glyphs, as hex. */
		tint?: string;
		/** Light up the glyphs around the cursor. */
		mouseReact?: boolean;
		/** How many glyphs the cursor lights up. */
		mouseStrength?: number;
		/** Switch the glyphs on one by one, each with a short flash, on mount. */
		pageLoadAnimation?: boolean;
		brightness?: number;
		glyphs?: FaultyTerminalGlyphs;
		/** Phosphor bloom around the glyphs, 0 to 3. */
		glow?: number;
		/** How long glyphs keep glowing after they switch off, 0 to 1. */
		persistence?: number;
		/** How fast characters change near the cursor, 0 to 1; characters only. */
		scramble?: number;
		/** How much glyphs under the cursor heat toward white, 0 to 1. */
		mouseGlow?: number;
		/** Darkens the edges so the screen fades into the page, 0 to 1. */
		vignette?: number;
		/** Tear the screen into bands, or send a wobbling degauss wave. */
		clickEffect?: FaultyTerminalClickEffect;
		/** Picks a fixed pattern; left out, every mount differs. */
		variation?: number;
		/** Print the glyphs as crisp ink on a light page. */
		lightMode?: boolean;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
	}

	let {
		scale = 1,
		gridMul = [2, 1],
		digitSize = 1.5,
		timeScale = 0.3,
		pause = false,
		scanlineIntensity = 0.3,
		glitchAmount = 1,
		flickerAmount = 1,
		noiseAmp = 1,
		chromaticAberration = 0,
		dither = 0,
		curvature = 0.2,
		tint = '#ffffff',
		mouseReact = true,
		mouseStrength = 0.2,
		pageLoadAnimation = true,
		brightness = 1,
		glyphs = 'blocks',
		glow = 0.5,
		persistence = 0.5,
		scramble = 0.5,
		mouseGlow = 0.6,
		vignette = 0.25,
		clickEffect = 'glitch',
		variation,
		lightMode = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set once WebGL is up: restart the loop after a prop change
	let refresh = () => {};

	const settings = $derived({
		scale: Math.max(0.05, scale),
		gridX: Math.max(0.1, gridMul[0] * 15),
		gridY: Math.max(0.1, gridMul[1] * 15),
		digitSize,
		timeScale,
		pause,
		scanlineIntensity,
		glitchAmount,
		flickerAmount,
		noiseAmp,
		chromaticAberration,
		dither: typeof dither === 'boolean' ? Number(dither) : dither,
		curvature,
		tint: rgb(tint),
		mouseReact,
		mouseStrength,
		pageLoadAnimation,
		brightness,
		glyphs: glyphModes[glyphs] ?? 0,
		glow: clamp(glow, 0, 3),
		persistence: clamp(persistence, 0, 1),
		scramble: clamp(scramble, 0, 1),
		mouseGlow: clamp(mouseGlow, 0, 1),
		vignette: clamp(vignette, 0, 1),
		clickEffect: clickModes[clickEffect] ?? 0,
		clickSeconds: clickSeconds[clickEffect] ?? 1,
		lightMode,
		dpr
	});

	$effect(() => {
		void settings;
		refresh();
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		const cellShader = gl && link(gl, cellFragment);
		const mainShader = gl && link(gl, mainFragment);
		if (!gl || !cellShader || !mainShader) return; // no WebGL2: leave the box empty
		const cu = cellShader.uniforms;
		const mu = mainShader.uniforms;
		const vao = gl.createVertexArray();
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

		const texture = () => {
			const created = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, created);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			return created;
		};
		// two cell-state buffers, each written from the other every frame
		const buffers = [0, 1].map(() => {
			const rings = texture();
			const extra = texture();
			const framebuffer = gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rings, 0);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, extra, 0);
			return { rings, extra, framebuffer };
		});
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);

		const view = { width: 1, height: 1, columns: 1 };
		const cells = { x: 0, y: 0, w: 1, h: 1, key: '' };
		const pointer = { x: 0.5, y: 0.5, inside: false };
		const mouse = { x: 0.5, y: 0.5 };
		// x, y, start time and live flag of each click
		const clicks = new Float32Array(MAX_CLICKS * 4);
		let nextClick = 0;
		let clock = 0;
		let hover = 0;
		let current = 0;
		let fresh = true;
		let iTime = (variation === undefined ? Math.random() * 100 : variation * 10) * settings.timeScale;
		let powerOn = settings.pageLoadAnimation && !still ? 0 : 1;
		let frame = 0;
		let last = 0;
		let quiet = 0;
		let onScreen = true;

		const gridMulFor = (s: typeof settings) => [(s.gridX * view.columns) / 15, s.gridY / 15];

		/** Sizes the cell buffers to the cells the (curved, glitching) screen can show. */
		const layoutCells = (s: typeof settings) => {
			const reach = 1 + Math.max(0, s.curvature) * 2;
			const [uvMin, uvMax] = [0.5 - 0.5 * reach, 0.5 + 0.5 * reach];
			const margin =
				0.06 * Math.max(1, Math.abs(s.glitchAmount)) * Math.max(1, Math.abs(s.flickerAmount)) + 0.2;
			const gridX = s.gridX * view.columns;
			const x0 = Math.floor((uvMin * s.scale - margin) * gridX) - 2;
			const x1 = Math.floor((uvMax * s.scale + margin) * gridX) + 2;
			const y0 = Math.floor((uvMin * s.scale - margin) * s.gridY) - 2;
			const y1 = Math.floor((uvMax * s.scale + margin) * s.gridY) + 2;
			const key = `${x0}:${x1}:${y0}:${y1}`;
			if (key === cells.key) return;
			Object.assign(cells, {
				key,
				x: x0,
				y: y0,
				w: clamp(x1 - x0 + 1, 1, 4096),
				h: clamp(y1 - y0 + 1, 1, 4096)
			});
			for (const buffer of buffers)
				for (const target of [buffer.rings, buffer.extra]) {
					gl.bindTexture(gl.TEXTURE_2D, target);
					gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cells.w, cells.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
				}
			fresh = true;
		};

		const bindCells = (index: number, first: WebGLUniformLocation | null, second: WebGLUniformLocation | null) => {
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, buffers[index].rings);
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, buffers[index].extra);
			gl.uniform1i(first, 0);
			gl.uniform1i(second, 1);
		};

		const stepCells = (s: typeof settings, decay: number) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, buffers[1 - current].framebuffer);
			gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
			gl.viewport(0, 0, cells.w, cells.h);
			gl.useProgram(cellShader.program);
			bindCells(current, cu.uPrev0, cu.uPrev1);
			gl.uniform1f(cu.iTime, iTime);
			gl.uniform2fv(cu.uGridMul, gridMulFor(s));
			gl.uniform1f(cu.uNoiseAmp, s.noiseAmp);
			gl.uniform1f(cu.uScale, s.scale);
			gl.uniform2f(cu.uMouse, mouse.x, mouse.y);
			gl.uniform1f(cu.uMouseStrength, s.mouseStrength);
			gl.uniform1f(cu.uUseMouse, s.mouseReact ? 1 : 0);
			gl.uniform1f(cu.uPageLoadProgress, powerOn);
			gl.uniform1f(cu.uUsePageLoadAnimation, s.pageLoadAnimation ? 1 : 0);
			gl.uniform2i(cu.uOrigin, cells.x, cells.y);
			gl.uniform1f(cu.uDecay, decay);
			gl.uniform1f(cu.uFresh, fresh ? 1 : 0);
			gl.uniform1f(cu.uHover, hover);
			gl.bindVertexArray(vao);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			current = 1 - current;
			fresh = false;
		};

		const draw = (s: typeof settings) => {
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(mainShader.program);
			bindCells(current, mu.uRings0, mu.uRings1);
			gl.uniform1f(mu.iTime, iTime);
			gl.uniform3f(mu.iResolution, canvas.width, canvas.height, canvas.width / canvas.height);
			gl.uniform1f(mu.uScale, s.scale);
			gl.uniform2fv(mu.uGridMul, gridMulFor(s));
			gl.uniform1f(mu.uDigitSize, s.digitSize);
			gl.uniform1f(mu.uScanlineIntensity, s.scanlineIntensity);
			// reduced motion: no tearing bands or flicker
			gl.uniform1f(mu.uGlitchAmount, still ? 0 : s.glitchAmount);
			gl.uniform1f(mu.uFlickerAmount, still ? 0 : s.flickerAmount);
			gl.uniform1f(mu.uChromaticAberration, s.chromaticAberration);
			gl.uniform1f(mu.uDither, s.dither);
			gl.uniform1f(mu.uCurvature, s.curvature);
			gl.uniform3fv(mu.uTint, s.tint);
			gl.uniform1f(mu.uBrightness, s.brightness);
			gl.uniform1f(mu.uLightMode, s.lightMode ? 1 : 0);
			gl.uniform2i(mu.uOrigin, cells.x, cells.y);
			gl.uniform2i(mu.uCellCount, cells.w, cells.h);
			gl.uniform1i(mu.uGlyphs, s.glyphs);
			gl.uniform1f(mu.uGlow, s.glow);
			gl.uniform1f(mu.uScramble, s.scramble);
			gl.uniform1f(mu.uMouseGlow, s.mouseGlow);
			gl.uniform1f(mu.uVignette, s.vignette);
			gl.uniform4fv(mu.uClicks, clicks);
			gl.uniform1i(mu.uClickMode, s.clickEffect);
			gl.uniform1f(mu.uClickSeconds, s.clickSeconds);
			gl.uniform1f(mu.uClock, clock);
			gl.bindVertexArray(vao);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!onScreen || document.hidden) return;
			const s = settings;
			const dt = last ? clamp((now - last) / 1000, 0.001, 1 / 20) : 1 / 60;
			last = now;
			clock += dt;
			if (!s.pause && !still) iTime += dt * s.timeScale;
			// the light rests in the middle while the cursor is away
			const [tx, ty] = pointer.inside ? [pointer.x, pointer.y] : [0.5, 0.5];
			const follow = 1 - Math.exp(-dt / (pointer.inside ? 0.2 : 0.6));
			mouse.x += (tx - mouse.x) * follow;
			mouse.y += (ty - mouse.y) * follow;
			hover += (Number(pointer.inside) - hover) * (1 - Math.exp(-dt / 0.35));
			for (let k = 3; k < clicks.length; k += 4)
				if (clicks[k] > 0 && clock - clicks[k - 1] > s.clickSeconds) clicks[k] = 0;

			layoutCells(s);
			stepCells(s, s.persistence > 0 ? Math.exp(-dt / (0.08 + s.persistence * 1.4)) : 0);
			draw(s);
			if (powerOn < 1) powerOn = Math.min(1, powerOn + dt / INTRO_SECONDS);

			const busy =
				!(s.pause || still) ||
				powerOn < 1 ||
				Math.abs(tx - mouse.x) + Math.abs(ty - mouse.y) > 0.0001 ||
				Math.abs(Number(pointer.inside) - hover) > 0.001 ||
				clicks.some((value, i) => i % 4 === 3 && value > 0);
			// keep running a little after it settles so the phosphor trails fade out
			quiet = busy ? 0 : quiet + dt;
			if (quiet < 2.5) frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			quiet = 0;
			if (frame || !onScreen || document.hidden) return;
			last = 0;
			frame = requestAnimationFrame(tick);
		};

		const resize = () => {
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			// narrow screens get fewer columns so glyphs keep their shape
			view.columns = Math.min(1, view.width / view.height / 1.5);
			const ratio = Math.min(settings.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * ratio));
			canvas.height = Math.max(1, Math.round(view.height * ratio));
			layoutCells(settings);
			stepCells(settings, 0);
			draw(settings);
			wake();
		};

		/** Pointer in 0..1 container space, y up. */
		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = (event.clientX - rect.left) / Math.max(rect.width, 1);
			const y = 1 - (event.clientY - rect.top) / Math.max(rect.height, 1);
			return { x, y, inside: x >= 0 && x <= 1 && y >= 0 && y <= 1 };
		};

		// listen on the window so content laid over the screen still steers it
		const onMove = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			const was = pointer.inside;
			pointer.inside = inside;
			if (inside) Object.assign(pointer, { x, y });
			if (inside || was) wake();
		};
		const onDown = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (!inside || still || !settings.clickEffect) return;
			clicks.set([x, y, clock, 1], nextClick * 4);
			nextClick = (nextClick + 1) % MAX_CLICKS;
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};

		const sizes = new ResizeObserver(resize);
		sizes.observe(container);
		const visibility = new IntersectionObserver((entries) => {
			onScreen = entries.some((entry) => entry.isIntersecting);
			if (onScreen) wake();
		});
		visibility.observe(container);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', wake);
		resize();
		refresh = wake;

		return () => {
			refresh = () => {};
			cancelAnimationFrame(frame);
			sizes.disconnect();
			visibility.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', wake);
			for (const buffer of buffers) {
				gl.deleteTexture(buffer.rings);
				gl.deleteTexture(buffer.extra);
				gl.deleteFramebuffer(buffer.framebuffer);
			}
			gl.deleteVertexArray(vao);
			gl.deleteProgram(cellShader.program);
			gl.deleteProgram(mainShader.program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div bind:this={container} class={['faulty-terminal', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.faulty-terminal {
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
