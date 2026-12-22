<script module lang="ts">
	export type HoloPreset =
		| 'bursts'
		| 'stars'
		| 'shards'
		| 'cosmos'
		| 'rainbow'
		| 'swirl'
		| 'glitter'
		| 'gold';

	// the order is the preset index the shader branches on
	const presets: HoloPreset[] = ['bursts', 'stars', 'shards', 'cosmos', 'rainbow', 'swirl', 'glitter', 'gold'];
	const perspective = 1100;
	// a trading card is 63 x 88 mm
	const cardRatio = 63 / 88;
	const uniformNames = [
		'uArt',
		'uSize',
		'uAspect',
		'uTilt',
		'uLight',
		'uDistance',
		'uPreset',
		'uIntensity',
		'uScale',
		'uEdge',
		'uFrame',
		'uRadius',
		'uGlare',
		'uFoil',
		'uReady'
	];

	const vertex = `#version 300 es
in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

	// one full-screen pass: art texture, then a foil pattern per preset, lit by a virtual lamp
	const fragment = `#version 300 es
precision highp float;

uniform sampler2D uArt;
uniform vec2 uSize;
uniform float uAspect;
uniform vec2 uTilt;
uniform vec2 uLight;
uniform float uDistance;
uniform int uPreset;
uniform float uIntensity;
uniform float uScale;
uniform float uEdge;
uniform float uFrame;
uniform float uRadius;
uniform float uGlare;
uniform vec3 uFoil;
uniform float uReady;

out vec4 outColor;

const float TAU = 6.28318530718;

struct Foil {
  float mask;
  float angle;
  float jitter;
  vec2 facet;
};

float hash(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec2 hash2(vec2 p) {
  return vec2(hash(p), hash(p + 17.31));
}

vec3 hue(float t) {
  t = abs(fract(t * 0.5) * 2.0 - 1.0);
  vec3 c = mix(vec3(0.0, 0.75, 0.45), vec3(0.0, 0.95, 0.85), smoothstep(0.0, 0.25, t));
  c = mix(c, vec3(0.25, 1.0, 0.55), smoothstep(0.25, 0.45, t));
  c = mix(c, vec3(0.65, 1.0, 0.8), smoothstep(0.45, 0.65, t));
  c = mix(c, vec3(0.35, 0.95, 0.6), smoothstep(0.65, 0.85, t));
  return mix(c, vec3(0.72, 0.55, 1.0), smoothstep(0.85, 1.0, t));
}

Foil bursts(vec2 p) {
  vec2 q = mat2(0.7071068, 0.7071068, -0.7071068, 0.7071068) * (p - vec2(0.5, 0.5 * uAspect)) / (0.283 / uScale);
  vec2 d = fract(q) - 0.5;
  float u = length(d) / 0.49;
  float angle = atan(d.y, d.x);
  if (u < 0.12) {
    float ring = min(floor(u / 0.045 + 0.5), 2.0);
    float count = max(1.0, ring * 6.0);
    float spot = (floor(angle / TAU * count) + 0.5) / count * TAU;
    vec2 dot = vec2(cos(spot), sin(spot)) * ring * 0.045;
    float m = smoothstep(0.024, 0.012, length(d / 0.49 - dot));
    return Foil(m, angle, 0.5, vec2(0.0));
  }
  bool inner = u < 0.66;
  float slot = angle / TAU * (inner ? 56.0 : 72.0);
  bool shifted = mod(floor(slot), 2.0) > 0.5;
  vec2 band = inner ? (shifted ? vec2(0.45, 0.61) : vec2(0.33, 0.49)) : (shifted ? vec2(0.84, 0.99) : vec2(0.7, 0.85));
  float across = abs(u - (band.x + band.y) * 0.5) / ((band.y - band.x) * 0.5);
  float along = abs(fract(slot) - 0.5) * 2.0;
  float width = inner ? 0.72 : 0.6;
  float m = smoothstep(1.0, 0.78, across) * smoothstep(width, width - 0.2, along);
  return Foil(m, angle, 0.5, vec2(0.0));
}

Foil stars(vec2 p) {
  Foil best = Foil(0.0, 0.0, 0.0, vec2(0.0));
  vec2 g = p / (0.08 / uScale);
  vec2 base = floor(g);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 id = base + vec2(float(i), float(j));
      float pick = hash(id + 1.3);
      vec2 d = g - (id + 0.5 + (hash2(id) - 0.5) * 0.55);
      float m = smoothstep(0.07, 0.035, length(d));
      if (pick < 0.62) {
        float size = mix(0.16, 0.5, pow(hash(id + 9.0), 1.8));
        float sector = TAU / (pick < 0.3 ? 4.0 : 5.0);
        float k = abs(fract((atan(d.y, d.x) + hash(id + 4.0) * TAU) / sector) - 0.5) * 2.0;
        float edge = size * mix(1.0, 0.36, pow(k, 0.6));
        m = smoothstep(edge, edge * 0.8, length(d));
      }
      if (m > best.mask) best = Foil(m, hash(id + 6.0) * TAU, hash(id + 8.0), (hash2(id + 2.0) - 0.5) * 0.6);
    }
  }
  return best;
}

Foil shards(vec2 p) {
  vec2 g = p * 19.0 * uScale;
  vec2 base = floor(g);
  float best = 9.0;
  float second = 9.0;
  vec2 id = base;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cell = base + vec2(float(i), float(j));
      float d = length(cell + 0.08 + hash2(cell) * 0.84 - g);
      if (d < best) {
        second = best;
        best = d;
        id = cell;
      } else if (d < second) {
        second = d;
      }
    }
  }
  float crack = smoothstep(0.015, 0.07, second - best);
  float shine = 0.25 + 0.75 * pow(hash(id + 7.7), 2.0);
  return Foil((0.2 + 0.8 * crack) * shine, hash(id + 3.17) * TAU, hash(id + 11.73), (hash2(id + 5.0) - 0.5) * 0.5);
}

Foil cosmos(vec2 p) {
  Foil best = Foil(0.0, 0.0, 0.0, vec2(0.0));
  vec2 g = p / (0.16 / uScale);
  vec2 base = floor(g);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 id = base + vec2(float(i), float(j));
      vec2 d = g - (id + 0.5 + (hash2(id) - 0.5) * 0.7);
      float size = mix(0.16, 0.52, hash(id + 2.0));
      float r = length(d);
      float m = max(smoothstep(0.05, 0.0, abs(r - size)), smoothstep(size, size - 0.04, r) * 0.22);
      if (m > best.mask) best = Foil(m, hash(id + 6.0) * TAU + atan(d.y, d.x) * 0.5, hash(id + 1.0), (hash2(id + 4.0) - 0.5) * 0.5);
    }
  }
  vec2 fine = p / (0.035 / uScale);
  vec2 cell = floor(fine);
  float dots = smoothstep(0.2, 0.1, length(fine - cell - 0.5 - (hash2(cell + 9.0) - 0.5) * 0.6)) * step(0.55, hash(cell + 2.0));
  if (dots > best.mask) best = Foil(dots, hash(cell) * TAU, hash(cell + 3.0), (hash2(cell + 7.0) - 0.5) * 0.6);
  return best;
}

Foil rainbow(vec2 p) {
  return Foil(0.86 + 0.14 * hash(floor(p * 700.0 * uScale)), 0.2, 0.5, vec2(0.0));
}

Foil swirl(vec2 p) {
  vec2 d = p - vec2(0.5, 0.42 * uAspect);
  float angle = atan(d.y, d.x);
  float rays = 0.55 + 0.45 * smoothstep(0.3, 0.7, abs(fract(angle / TAU * 60.0 * uScale) - 0.5) * 2.0);
  return Foil(rays, angle, length(d), vec2(0.0));
}

Foil glitter(vec2 p) {
  vec2 g = p * 72.0 * uScale;
  vec2 cell = floor(g);
  float size = mix(0.18, 0.4, hash(cell + 3.0));
  float m = smoothstep(size, size * 0.55, length(fract(g) - 0.5 - (hash2(cell) - 0.5) * 0.5)) * step(0.25, hash(cell + 5.0));
  return Foil(m, hash(cell + 7.0) * TAU, hash(cell + 9.0), (hash2(cell + 11.0) - 0.5) * 0.9);
}

Foil gold(vec2 p) {
  Foil flake = glitter(p * 0.8);
  if (flake.mask > 0.5) return flake;
  float etch = 0.55 + 0.45 * smoothstep(0.2, 0.8, abs(fract((p.x * 0.6 + p.y) * 140.0 * uScale) - 0.5) * 2.0);
  return Foil(etch, 0.9, 0.4, vec2(0.0));
}

vec3 sparkles(vec2 p, vec3 halfway, vec2 sweep, float awake) {
  vec2 g = p * 62.0;
  vec2 cell = floor(g);
  vec2 d = fract(g) - 0.5 - (hash2(cell) - 0.5) * 0.36;
  float spin = hash(cell + 3.0) * TAU;
  d = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * d;
  vec2 a = abs(d);
  float hexagon = max(a.x * 0.866 + a.y * 0.5, a.y);
  float size = mix(0.22, 0.38, hash(cell + 2.0));
  float piece = smoothstep(size, size - 0.07, hexagon) * step(0.42, hash(cell + 4.0));
  vec3 facet = normalize(vec3((hash2(cell + 6.0) - 0.5) * 0.9, 1.0));
  float flash = pow(max(dot(facet, halfway), 0.0), 6.0);
  vec3 tint = hue(dot(sweep, vec2(cos(spin), sin(spin))) * 1.2 + dot(sweep, vec2(0.8, 0.6)) * 0.8 + hash(cell + 8.0) * 0.5);
  vec3 color = piece * tint * (0.3 + 1.6 * flash) * awake;
  vec2 fine = p * 210.0;
  vec2 speckCell = floor(fine);
  float speck = smoothstep(0.24, 0.0, length(fract(fine) - 0.5 - (hash2(speckCell) - 0.5) * 0.5)) * step(0.72, hash(speckCell + 1.0));
  float speckFlash = pow(max(dot(normalize(vec3((hash2(speckCell + 2.0) - 0.5) * 0.9, 1.0)), halfway), 0.0), 10.0);
  return color + vec3(1.2) * speck * speckFlash * (1.0 - piece);
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / uSize.x, 1.0 - gl_FragCoord.y / uSize.y);
  vec2 p = vec2(uv.x, uv.y * uAspect);
  vec2 center = vec2(0.5, 0.5 * uAspect);
  vec2 q = abs(p - center) - center + uRadius;
  float outside = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
  float pixel = 1.0 / uSize.x;
  float alpha = clamp(0.5 - outside / pixel, 0.0, 1.0);
  vec4 sampled = texture(uArt, uv);
  if (uReady > 0.5) alpha *= sampled.a;
  if (alpha <= 0.0) {
    outColor = vec4(0.0);
    return;
  }
  vec3 art = uReady > 0.5 ? pow(sampled.rgb, vec3(2.2)) : vec3(0.12);

  mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cos(uTilt.x), sin(uTilt.x), 0.0, -sin(uTilt.x), cos(uTilt.x));
  mat3 ry = mat3(cos(uTilt.y), 0.0, -sin(uTilt.y), 0.0, 1.0, 0.0, sin(uTilt.y), 0.0, cos(uTilt.y));
  mat3 turn = rx * ry;
  vec3 world = turn * vec3(p - center, 0.0);
  vec3 view = normalize(transpose(turn) * (vec3(0.0, 0.0, uDistance) - world));
  vec3 lamp = vec3((uLight - 0.5) * vec2(1.1, 1.1 * uAspect), 0.9);
  vec3 light = normalize(transpose(turn) * (lamp - world));
  vec3 halfway = normalize(light + view);
  vec2 sweep = light.xy + view.xy;
  float sheen = pow(max(halfway.z, 0.0), 10.0);
  float shine = pow(max(halfway.z, 0.0), 80.0);
  float frame = 1.0 - smoothstep(uFrame - pixel, uFrame + pixel, -outside);

  Foil f;
  if (uPreset == 0) f = bursts(p);
  else if (uPreset == 1) f = stars(p);
  else if (uPreset == 2) f = shards(p);
  else if (uPreset == 3) f = cosmos(p);
  else if (uPreset == 4) f = rainbow(p);
  else if (uPreset == 5) f = swirl(p);
  else if (uPreset == 6) f = glitter(p);
  else f = gold(p);

  vec3 metal = uPreset == 7 ? vec3(1.0, 0.74, 0.38) * dot(uFoil, vec3(0.3333)) * 1.15 : uFoil;
  vec4 look = uPreset == 0 ? vec4(0.25, 1.9, 0.12, 1.0)
    : uPreset == 1 ? vec4(0.6, 1.4, 0.3, 1.0)
    : uPreset == 2 ? vec4(0.9, 0.9, 0.6, 0.5)
    : uPreset == 3 ? vec4(0.7, 1.2, 0.35, 0.85)
    : uPreset == 4 ? vec4(0.0, 2.2, 0.0, 0.45)
    : uPreset == 5 ? vec4(1.6, 0.3, 0.0, 0.4)
    : uPreset == 6 ? vec4(0.9, 1.0, 0.6, 1.0)
    : vec4(0.3, 1.0, 0.2, 0.95);
  vec2 dir = vec2(cos(f.angle), sin(f.angle));
  float phase = dot(sweep, dir) * look.x + dot(sweep, vec2(0.8, 0.6)) * look.y + f.jitter * look.z;
  float spoke = 1.0;
  if (uPreset == 5) {
    float facing = dot(normalize(sweep + 0.0001), dir);
    phase = f.jitter * 2.4 + facing * 0.6 + length(sweep) * 0.8;
    spoke = 0.3 + 0.7 * smoothstep(0.25, 0.95, abs(facing));
  }
  vec3 tint = hue(phase);
  if (uPreset == 7) tint = mix(tint, metal, 0.65);
  float glint = pow(max(dot(normalize(vec3(f.facet, 1.0)), halfway), 0.0), 24.0) * step(0.001, length(f.facet));
  bool layered = uPreset == 2 || uPreset == 4 || uPreset == 5 || uPreset == 7;
  vec3 foil = (layered ? tint : mix(tint, vec3(1.0), 0.12)) * (1.15 + 0.3 * sheen) + metal * glint * 1.2;
  float tilted = smoothstep(0.02, 0.21, length(sin(uTilt)));
  float awake = mix(0.2, 1.0, tilted);
  float strength = uIntensity * f.mask * (1.0 - frame) * awake;
  float band = uPreset == 5 ? spoke : layered ? 0.25 + 0.75 * smoothstep(0.3, 0.95, 0.5 + 0.5 * cos(phase * TAU * 0.5 + 1.3)) : 1.0;
  vec3 color = layered
    ? 1.0 - (1.0 - art) * (1.0 - clamp(foil * look.w * band * strength, 0.0, 1.0))
    : mix(art, foil, clamp(strength * look.w, 0.0, 1.0));
  color += sparkles(p, halfway, sweep, mix(0.55, 1.0, tilted)) * uEdge * frame;
  color += uFoil * sheen * 0.12 * frame;
  color += vec3(sheen * 0.07 + shine * 0.3) * uGlare;
  color = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(color * alpha, alpha);
}
`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Any CSS colour as linear RGB; a neutral silver when it cannot be resolved. */
	function parseColor(value: string) {
		const fallback = [0.78, 0.8, 0.84];
		if (typeof document === 'undefined') return fallback;
		const context = document.createElement('canvas').getContext('2d');
		if (!context) return fallback;
		context.fillStyle = '#000000';
		context.fillStyle = value;
		const resolved = context.fillStyle;
		if (!resolved.startsWith('#') || resolved.length !== 7) return fallback;
		return [1, 3, 5].map((i) => (parseInt(resolved.slice(i, i + 2), 16) / 255) ** 2.2);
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

	/** One semi-implicit Euler step of a damped spring. */
	function spring(value: number, velocity: number, target: number, stiffness: number, damping: number, dt: number) {
		const next = velocity + ((target - value) * stiffness - velocity * damping) * dt;
		return [value + next * dt, next];
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** The card art; the card takes its aspect ratio from it. */
		image?: string;
		/** Shown on the other side; makes the card flip on click or Enter. */
		backImage?: string;
		/** Accessible description of the card. */
		alt?: string;
		preset?: HoloPreset;
		/** Strength of the foil, 0 to 1. */
		intensity?: number;
		/** Size of the foil pattern, 0.25 to 4. */
		scale?: number;
		/** Glitter along the card edge, 0 to 1. */
		edgeSparkle?: number;
		/** Width of the edge frame, as a percentage of the card, 0 to 20. */
		frame?: number;
		/** Strength of the specular glare, 0 to 1. */
		glare?: number;
		/** Any CSS colour; tints the foil's highlights. */
		foilColor?: string;
		/** In px; the card shrinks to fit its parent. */
		width?: number;
		/** Corner radius, in px. */
		radius?: number;
		/** Maximum tilt, in degrees. */
		tiltMax?: number;
		/** Lift while hovered, 0.8 to 1.3. */
		hoverScale?: number;
		/** Sway on its own while nobody points at it. */
		idle?: boolean;
		shadow?: boolean;
		class?: string;
		style?: string;
	}

	let {
		image,
		backImage,
		alt = '',
		preset = 'bursts',
		intensity = 0.85,
		scale = 1,
		edgeSparkle = 0.8,
		frame = 4,
		glare = 0.5,
		foilColor = '#d0f6e4',
		width = 320,
		radius = 14,
		tiltMax = 14,
		hoverScale = 1.04,
		idle = true,
		shadow = true,
		class: className,
		style
	}: Props = $props();

	let box = $state<HTMLDivElement>();
	let rotor = $state<HTMLDivElement>();
	let shade = $state<HTMLSpanElement>();
	let canvas = $state<HTMLCanvasElement>();
	let ratio = $state(cardRatio);
	let ready = $state(false);
	let flipped = $state(false);

	const flippable = $derived(Boolean(backImage));
	const turned = $derived(flippable && flipped);
	const look = $derived({
		preset: Math.max(0, presets.indexOf(preset)),
		intensity: clamp(intensity, 0, 1),
		scale: clamp(scale, 0.25, 4),
		edge: clamp(edgeSparkle, 0, 1),
		frame: clamp(frame, 0, 20) / 100,
		glare: clamp(glare, 0, 1),
		foil: parseColor(foilColor),
		radius: Math.max(0, radius),
		tiltMax: clamp(tiltMax, 0, 45),
		lift: clamp(hoverScale, 0.8, 1.3),
		idle
	});

	let pointer = { x: 0.5, y: 0.5, inside: false };
	// set by the effect below once the GL context exists
	let wake: (() => void) | undefined;
	let load: ((src?: string) => void) | undefined;

	$effect(() => {
		const root = box;
		const card = rotor;
		const surface = canvas;
		if (!root || !card || !surface) return;

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const gl = surface.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
		let program: WebGLProgram | null = null;
		let texture: WebGLTexture | null = null;
		let buffer: WebGLBuffer | null = null;
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		let textured = false;

		if (gl) {
			const vs = compile(gl, gl.VERTEX_SHADER, vertex);
			const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
			if (vs && fs) {
				program = gl.createProgram();
				gl.attachShader(program, vs);
				gl.attachShader(program, fs);
				gl.bindAttribLocation(program, 0, 'position');
				gl.linkProgram(program);
				gl.deleteShader(vs);
				gl.deleteShader(fs);
				if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
					gl.deleteProgram(program);
					program = null;
				}
			}
			if (program) {
				// one oversized triangle covers the viewport
				buffer = gl.createBuffer();
				gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
				gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
				gl.enableVertexAttribArray(0);
				gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
				texture = gl.createTexture();
				gl.bindTexture(gl.TEXTURE_2D, texture);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
				for (const name of uniformNames) uniforms[name] = gl.getUniformLocation(program, name);
			}
		}

		// tilt and light are springs chasing the pointer (or the idle sway)
		const motion = {
			tiltX: 0,
			tiltY: 0,
			tiltVX: 0,
			tiltVY: 0,
			lightX: 0.36,
			lightY: 0.26,
			lightVX: 0,
			lightVY: 0,
			lift: 1,
			liftV: 0,
			turn: 0,
			turnV: 0,
			clock: Math.random() * 40
		};
		let frameId = 0;
		let last = 0;
		let visible = true;
		let alive = true;
		let calm = 0;

		const draw = () => {
			if (!gl || !program) return;
			const { width, height } = surface;
			if (!width || !height) return;
			const l = look;
			gl.viewport(0, 0, width, height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(program);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.uniform1i(uniforms.uArt, 0);
			gl.uniform2f(uniforms.uSize, width, height);
			gl.uniform1f(uniforms.uAspect, height / width);
			gl.uniform2f(
				uniforms.uTilt,
				(motion.tiltX * Math.PI) / 180,
				((motion.tiltY + motion.turn) * Math.PI) / 180
			);
			gl.uniform2f(uniforms.uLight, motion.lightX, motion.lightY);
			gl.uniform1f(uniforms.uDistance, perspective / Math.max(1, surface.clientWidth));
			gl.uniform1i(uniforms.uPreset, l.preset);
			gl.uniform1f(uniforms.uIntensity, l.intensity);
			gl.uniform1f(uniforms.uScale, l.scale);
			gl.uniform1f(uniforms.uEdge, l.edge);
			gl.uniform1f(uniforms.uFrame, l.frame);
			gl.uniform1f(uniforms.uRadius, l.radius / Math.max(1, surface.clientWidth));
			gl.uniform1f(uniforms.uGlare, l.glare);
			gl.uniform3f(uniforms.uFoil, l.foil[0], l.foil[1], l.foil[2]);
			gl.uniform1f(uniforms.uReady, textured ? 1 : 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			frameId = 0;
			if (!alive) return;
			const dt = Math.min(1 / 30, Math.max(1 / 240, (now - last) / 1000));
			last = now;
			const l = look;
			const reduce = still.matches;
			let targetX = 0;
			let targetY = 0;
			let lightX = 0.36;
			let lightY = 0.26;
			let lift = 1;
			const swaying = l.idle && !reduce && !pointer.inside;
			if (pointer.inside && !reduce) {
				targetX = (0.5 - pointer.y) * 2 * l.tiltMax;
				targetY = (pointer.x - 0.5) * 2 * l.tiltMax;
				lightX = pointer.x;
				lightY = pointer.y;
				lift = l.lift;
			} else if (swaying) {
				motion.clock += dt;
				const t = motion.clock;
				targetX = Math.sin(t * 0.7) * l.tiltMax * 0.28;
				targetY = Math.sin(t * 0.53 + 1.2) * l.tiltMax * 0.4;
				lightX = 0.5 + Math.sin(t * 0.41) * 0.42;
				lightY = 0.38 + Math.sin(t * 0.33 + 0.6) * 0.3;
			}
			const steps = Math.ceil(dt / (1 / 240));
			const h = dt / steps;
			for (let i = 0; i < steps; i++) {
				[motion.tiltX, motion.tiltVX] = spring(motion.tiltX, motion.tiltVX, targetX, 150, 16, h);
				[motion.tiltY, motion.tiltVY] = spring(motion.tiltY, motion.tiltVY, targetY, 150, 16, h);
				[motion.lightX, motion.lightVX] = spring(motion.lightX, motion.lightVX, lightX, 220, 30, h);
				[motion.lightY, motion.lightVY] = spring(motion.lightY, motion.lightVY, lightY, 220, 30, h);
				[motion.lift, motion.liftV] = spring(motion.lift, motion.liftV, lift, 320, 30, h);
				[motion.turn, motion.turnV] = reduce
					? [turned ? 180 : 0, 0]
					: spring(motion.turn, motion.turnV, turned ? 180 : 0, 170, 20, h);
			}
			card.style.transform = `perspective(${perspective}px) scale(${motion.lift}) rotateX(${motion.tiltX}deg) rotateY(${motion.tiltY + motion.turn}deg)`;
			if (shade)
				shade.style.transform = `translate(${-motion.tiltY * 0.7}px, ${motion.tiltX * 0.7}px) scale(${0.9 + (motion.lift - 1) * 1.5})`;
			// the foil is only drawn on the front, so skip the pass while the card shows its back
			if (Math.cos(((motion.tiltY + motion.turn) * Math.PI) / 180) > -0.05) draw();

			const moving =
				Math.abs(motion.tiltVX) +
				Math.abs(motion.tiltVY) +
				Math.abs(motion.liftV) * 40 +
				Math.abs(motion.turnV) +
				(Math.abs(motion.lightVX) + Math.abs(motion.lightVY)) * 60 +
				Math.abs(motion.tiltX - targetX) +
				Math.abs(motion.tiltY - targetY);
			calm = moving > 0.02 ? 0 : calm + dt;
			// rest the loop once everything has settled
			if (!visible || (!swaying && !pointer.inside && calm > 0.3)) return;
			frameId = requestAnimationFrame(tick);
		};

		wake = () => {
			if (frameId || !alive) return;
			calm = 0;
			last = performance.now();
			frameId = requestAnimationFrame(tick);
		};

		const resize = () => {
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			const w = Math.max(1, Math.round(surface.clientWidth * dpr));
			const h = Math.max(1, Math.round(surface.clientHeight * dpr));
			if (surface.width !== w || surface.height !== h) {
				surface.width = w;
				surface.height = h;
			}
			draw();
			wake?.();
		};

		load = (src) => {
			textured = false;
			ready = false;
			if (!src) return;
			const picture = new Image();
			picture.crossOrigin = 'anonymous';
			picture.decoding = 'async';
			picture.onload = () => {
				if (!alive) return;
				if (picture.naturalWidth && picture.naturalHeight)
					ratio = picture.naturalWidth / picture.naturalHeight;
				if (!gl || !program) return;
				try {
					gl.bindTexture(gl.TEXTURE_2D, texture);
					gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
					gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
					gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
					gl.generateMipmap(gl.TEXTURE_2D);
					textured = true;
					ready = true;
					draw();
					wake?.();
				} catch {
					// a tainted or unreadable image: the plain <img> underneath stays visible
					textured = false;
				}
			};
			picture.src = src;
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(surface);
		const visibility = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) wake?.();
		});
		visibility.observe(root);
		untrack(resize);

		return () => {
			alive = false;
			cancelAnimationFrame(frameId);
			wake = undefined;
			load = undefined;
			resizeObserver.disconnect();
			visibility.disconnect();
			if (gl) {
				gl.deleteTexture(texture);
				gl.deleteBuffer(buffer);
				gl.deleteProgram(program);
				gl.getExtension('WEBGL_lose_context')?.loseContext();
			}
		};
	});

	$effect(() => {
		const src = image;
		untrack(() => load?.(src));
	});

	// redraw when a setting changes while the card is at rest
	$effect(() => {
		void [look, turned, shade];
		untrack(() => wake?.());
	});

	function track(event: PointerEvent) {
		if (event.pointerType === 'touch' && event.type === 'pointermove' && !event.buttons) return;
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		pointer = {
			x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
			y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
			inside: true
		};
		wake?.();
	}

	function leave() {
		pointer = { ...pointer, inside: false };
		wake?.();
	}

	function toggle() {
		if (flippable) flipped = !flipped;
	}

	function onKeyDown(event: KeyboardEvent) {
		if (!flippable || (event.key !== 'Enter' && event.key !== ' ')) return;
		event.preventDefault();
		if (!event.repeat) toggle();
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	bind:this={box}
	class={['holo-card', className]}
	role={flippable ? 'button' : 'img'}
	tabindex={flippable ? 0 : undefined}
	aria-label={alt || undefined}
	aria-pressed={flippable ? flipped : undefined}
	data-ready={ready || undefined}
	data-flippable={flippable || undefined}
	style:--hc-width="{width}px"
	style:--hc-ratio={ratio}
	style:--hc-radius="{radius}px"
	{style}
	onpointerenter={track}
	onpointermove={track}
	onpointerdown={track}
	onpointerleave={leave}
	onpointercancel={leave}
	onclick={toggle}
	onkeydown={onKeyDown}
>
	{#if shadow}
		<span bind:this={shade} class="shadow" aria-hidden="true"></span>
	{/if}
	<div bind:this={rotor} class="rotor">
		<div class="face">
			{#if image}
				<img src={image} alt="" draggable="false" />
			{/if}
			<canvas bind:this={canvas}></canvas>
		</div>
		{#if flippable}
			<div class="face back">
				<img src={backImage} alt="" draggable="false" />
			</div>
		{/if}
	</div>
</div>

<style>
	.holo-card {
		position: relative;
		display: inline-block;
		width: var(--hc-width);
		max-width: 100%;
		aspect-ratio: var(--hc-ratio);
		border-radius: var(--hc-radius);
		outline: none;
		user-select: none;
		touch-action: pan-y;
		-webkit-tap-highlight-color: transparent;
		-webkit-touch-callout: none;
	}
	.holo-card[data-flippable] {
		cursor: pointer;
	}
	.holo-card[data-flippable]:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 6px;
	}

	.shadow {
		position: absolute;
		inset: 10% 7% -4%;
		border-radius: var(--hc-radius);
		background: rgb(0 0 0 / 0.4);
		filter: blur(26px);
		pointer-events: none;
		will-change: transform;
	}
	.rotor {
		position: absolute;
		inset: 0;
		transform-style: preserve-3d;
		will-change: transform;
	}
	.face {
		position: absolute;
		inset: 0;
		overflow: hidden;
		border-radius: var(--hc-radius);
		backface-visibility: hidden;
		-webkit-backface-visibility: hidden;
	}
	.back {
		transform: rotateY(180deg);
	}
	img {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		-webkit-user-drag: none;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		opacity: 0;
		transition: opacity 300ms;
	}
	[data-ready] canvas {
		opacity: 1;
	}
</style>
