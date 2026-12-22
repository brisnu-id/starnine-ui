<script module lang="ts">
	export type DotFieldPattern = 'grid' | 'hex' | 'spiral' | 'scatter';

	type Lab = [number, number, number];

	// the dots are drawn in one go, so these cap the work for very large boxes
	const PIXEL_BUDGET = 9e6;
	const MAX_DOTS = 120000;
	const PATTERNS: Record<DotFieldPattern, number> = { grid: 0, hex: 1, spiral: 2, scatter: 3 };
	const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

	// every dot is an instanced quad; the vertex stage places it through the lens and picks its colour
	const VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec4 aDot;
uniform vec2 uBox;
uniform float uDpr;
uniform float uDotRadius;
uniform float uSpacing;
uniform vec4 uLens;
uniform vec2 uBend;
uniform vec3 uPool;
uniform vec3 uGradA;
uniform vec3 uGradB;
uniform vec4 uPoolColor;
uniform vec3 uAxis;
uniform float uClock;
uniform float uDrift;
uniform float uTwinkle;
uniform float uSharp;
uniform float uRest;
uniform float uPale;
out vec2 vLocal;
out float vRadius;
out float vBlur;
out float vHalo;
out float vHaloWidth;
out vec3 vColor;
out float vAlpha;

vec3 oklabToSrgb(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.291485548 * lab.z;
  vec3 lms = vec3(l * l * l, m * m * m, s * s * s);
  vec3 lin = clamp(vec3(
    4.0767416621 * lms.x - 3.3077115913 * lms.y + 0.2309699292 * lms.z,
    -1.2684380046 * lms.x + 2.6097574011 * lms.y - 0.3413193965 * lms.z,
    -0.0041960863 * lms.x - 0.7034186147 * lms.y + 1.707614701 * lms.z
  ), 0.0, 1.0);
  return mix(lin * 12.92, 1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, lin));
}

vec3 mixOklab(vec3 a, vec3 b, float t) {
  vec2 ab = mix(a.yz, b.yz, t);
  float chroma = mix(length(a.yz), length(b.yz), t);
  float len = length(ab);
  return vec3(mix(a.x, b.x, t), len > 1e-5 ? ab * (chroma / len) : ab);
}

vec3 driftAt(vec2 p, float t) {
  float ay = p.x * 0.018 + t + 1.1 * sin(p.y * 0.016 - t * 0.4);
  float ax = p.y * 0.021 + t * 0.7 + 1.3 * sin(p.x * 0.013 + t * 0.3);
  float spread = cos(ay) * 0.0176 * cos(p.y * 0.016 - t * 0.4) + 0.5 * cos(ax) * 0.0169 * cos(p.x * 0.013 + t * 0.3);
  return uDrift * vec3(0.5 * sin(ax), sin(ay), spread);
}

void main() {
  vec2 quadCorner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec2 center = uBox * 0.5;
  vec3 shift = driftAt(aDot.xy, uClock);
  vec2 source = center + (aDot.xy - center) * mix(1.12, 1.0, uSharp) + shift.xy;

  vec2 fromLens = source - uLens.xy;
  float x = length(fromLens) / uLens.z;
  float y = clamp(1.0 - x * x, 0.0, 1.0);
  float w = y * y * y;
  float k = uBend.x * uLens.w;
  float zoomOut = 1.0 + k * w;
  float spread = 1.0 + k * (w - 6.0 * x * x * y * y);
  float theta = uBend.y * uLens.w * w;
  vec2 turn = vec2(cos(theta), sin(theta));
  vec2 display = uLens.xy + vec2(turn.x * fromLens.x - turn.y * fromLens.y, turn.y * fromLens.x + turn.x * fromLens.y) * zoomOut;
  float scale = sqrt(max(zoomOut * spread, 0.02));

  float twinkle = 0.0;
  if (uTwinkle > 0.0) {
    float phase = 0.5 + 0.5 * sin(uClock * (0.55 + aDot.w * 0.9) + aDot.z * 6.2831853);
    twinkle = pow(phase, 48.0) * step(0.72, fract(aDot.z * 7.31 + aDot.w * 3.17)) * uTwinkle;
  }

  float lensGlow = 0.0;
  if (uPool.x > 0.0) {
    float g = length(display - uLens.xy) / uPool.x;
    float q = clamp(1.0 - g * g, 0.0, 1.0);
    lensGlow = q * q * uPool.y * uLens.w;
  }

  float radius = uDotRadius * (1.0 + 0.7 * twinkle);
  float device = radius * scale * uDpr;
  float fade = 1.0;
  if (device < 0.75) {
    fade = device * device / 0.5625;
    radius = 0.75 / (scale * uDpr);
  }
  float blur = (1.0 - uSharp) * uSpacing * 0.42;
  float energy = pow(radius / (radius + blur), 1.15);
  float haloGain = lensGlow * uPool.z;
  float haloWidth = 2.0 + radius * 1.5;
  float pad = radius + blur * 1.2 + 1.5 / (scale * uDpr) + (haloGain > 0.0 ? haloWidth * 2.5 : 0.0);

  float t = clamp(dot(aDot.xy - center, uAxis.xy) / uAxis.z + 0.5, 0.0, 1.0);
  vec3 tone = mixOklab(uGradA, uGradB, t);
  vec3 deep = vec3(tone.x * 0.72, tone.yz * 1.3);
  vec3 base = oklabToSrgb(tone);
  vec3 lit = oklabToSrgb(mix(deep, uPoolColor.xyz, uPoolColor.w));
  vec3 color = mix(base, lit, clamp(lensGlow, 0.0, 1.0) * 0.8);
  color = mix(color, uPale > 0.5 ? color * 0.6 : vec3(1.0), twinkle * 0.55);

  vLocal = quadCorner * pad;
  vRadius = radius + blur;
  vBlur = blur * 0.7;
  vHalo = haloGain;
  vHaloWidth = haloWidth;
  vColor = color;
  float shade = clamp(1.0 - shift.z * 2.5, 0.4, 1.6);
  vAlpha = mix(min(uRest * shade, 1.0), 1.0, clamp(max(lensGlow, twinkle), 0.0, 1.0)) * fade * energy * smoothstep(0.0, 0.25, uSharp + 0.08);
  vec2 point = display + quadCorner * pad * scale;
  gl_Position = vec4(point.x / uBox.x * 2.0 - 1.0, 1.0 - point.y / uBox.y * 2.0, 0.0, 1.0);
}`;

	const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform float uAlpha;
in vec2 vLocal;
in float vRadius;
in float vBlur;
in float vHalo;
in float vHaloWidth;
in vec3 vColor;
in float vAlpha;
out vec4 fragColor;

void main() {
  float dist = length(vLocal);
  float d = dist - vRadius;
  float edge = max(fwidth(dist), 1e-4) + vBlur;
  float cover = 1.0 - smoothstep(-0.5 * edge, 0.5 * edge, d);
  float glow = vHalo * exp(-max(d, 0.0) / vHaloWidth) * 0.5;
  float alpha = min(cover + glow, 1.0) * vAlpha * uAlpha;
  if (alpha < 0.002) discard;
  fragColor = vec4(vColor * alpha, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Reads `#rgb`, `#rrggbb` and `rgb()`; anything else gives null so the caller can fall back. */
	function parseColor(value: string): Lab | null {
		const text = String(value || '').trim();
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
		if (hex) {
			const full = hex[1].length === 3 ? hex[1].replace(/./g, (digit) => digit + digit) : hex[1];
			return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as Lab;
		}
		const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
		if (rgb) return [rgb[1], rgb[2], rgb[3]].map((c) => clamp(parseFloat(c) / 255, 0, 1)) as Lab;
		return null;
	}

	const toLinear = (channel: number) =>
		channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

	// the gradient is mixed in Oklab so it stays even; the vertex stage converts it back
	function toOklab(color: Lab): Lab {
		const [r, g, b] = color.map(toLinear);
		const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
		const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
		const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
		return [
			0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
			1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
			0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
		];
	}

	/** Oklab colour of a CSS string; on a light page bright colours are pulled down so they stay visible. */
	function toInk(value: string, fallback: Lab, light: boolean): Lab {
		const lab = toOklab(parseColor(value) ?? fallback);
		if (!light) return lab;
		const hue = (Math.atan2(lab[2], lab[1]) * 180) / Math.PI;
		const warmth = clamp(1 - Math.abs(hue - 85) / 40, 0, 1);
		const ceiling = 0.6 + 0.16 * warmth * warmth * (3 - 2 * warmth);
		if (lab[0] <= ceiling) return lab;
		const boost = 1 + (lab[0] - ceiling) * 1.6;
		return [ceiling, lab[1] * boost, lab[2] * boost];
	}

	const chromaOf = (value: string) => {
		const lab = toOklab(parseColor(value) ?? [1, 1, 1]);
		return Math.hypot(lab[1], lab[2]);
	};

	/** Stable pseudo-random number in 0..1 for a lattice position. */
	function hash(a: number, b: number, c: number) {
		let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1274126177)) | 0;
		h = Math.imul(h ^ (h >>> 13), 1274126177);
		h ^= h >>> 16;
		return (h >>> 0) / 4294967296;
	}

	/** The furthest a dot can be pushed out of its place by the lens, so the lattice can be padded. */
	function lensReach(radius: number, strength: number, twist: number) {
		let peak = 0;
		for (let i = 1; i < 48; i++) {
			const x = i / 48;
			const w = (1 - x * x) ** 3;
			const sigma = x * radius;
			const grow = 1 + strength * w;
			const theta = twist * w;
			peak = Math.max(
				peak,
				Math.hypot(sigma * (grow * Math.cos(theta) - 1), sigma * grow * Math.sin(theta))
			);
		}
		return peak;
	}

	/** Dot positions as x, y, and two random numbers each, over the box plus a margin. */
	function buildDots(width: number, height: number, step: number, pattern: number, margin: number) {
		const cx = width / 2;
		const cy = height / 2;
		const out: number[] = [];
		const push = (x: number, y: number, a: number, b: number) => {
			if (x >= -margin && x <= width + margin && y >= -margin && y <= height + margin)
				out.push(x, y, a, b);
		};
		if (pattern === PATTERNS.spiral) {
			const spacing = step / Math.sqrt(Math.PI);
			const reach = Math.hypot(width / 2 + margin, height / 2 + margin);
			const count = Math.ceil((reach / spacing) ** 2);
			for (let i = 0; i < count; i++) {
				const r = spacing * Math.sqrt(i + 0.5);
				const angle = i * GOLDEN_ANGLE;
				push(cx + r * Math.cos(angle), cy + r * Math.sin(angle), hash(i, 0, 3), hash(i, 0, 4));
			}
			return new Float32Array(out);
		}
		const hex = pattern === PATTERNS.hex;
		const rowStep = hex ? (step * Math.sqrt(3)) / 2 : step;
		const cols = Math.ceil((width / 2 + margin) / step) + 1;
		const rows = Math.ceil((height / 2 + margin) / rowStep) + 1;
		for (let row = -rows; row <= rows; row++)
			for (let col = -cols; col <= cols; col++) {
				let x = cx + col * step + (hex && row & 1 ? step / 2 : 0);
				let y = cy + row * rowStep;
				if (pattern === PATTERNS.scatter) {
					x += (hash(col, row, 1) - 0.5) * step * 0.8;
					y += (hash(col, row, 2) - 0.5) * step * 0.8;
				}
				push(x, y, hash(col, row, 3), hash(col, row, 4));
			}
		return new Float32Array(out);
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

	function buildProgram(gl: WebGL2RenderingContext) {
		const vertex = buildShader(gl, gl.VERTEX_SHADER, VERTEX);
		const fragment = buildShader(gl, gl.FRAGMENT_SHADER, FRAGMENT);
		const program = gl.createProgram();
		if (!vertex || !fragment || !program) return null;
		gl.attachShader(program, vertex);
		gl.attachShader(program, fragment);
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
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** In px. */
		dotRadius?: number;
		/** Gap between dots, in px. */
		dotSpacing?: number;
		pattern?: DotFieldPattern;
		/** Start of the colour gradient; `#rgb`, `#rrggbb` or `rgb()`. */
		gradientFrom?: string;
		gradientTo?: string;
		/** Direction of the gradient, in degrees. */
		gradientAngle?: number;
		/** Size of the lens that follows the cursor, in px. */
		cursorRadius?: number;
		/** Magnify (positive) or pinch (negative) under the lens, -1 to 1. */
		bulgeStrength?: number;
		/** Swirl under the lens, in degrees. */
		twist?: number;
		glowColor?: string;
		/** Size of the glow under the lens, in px. */
		glowRadius?: number;
		glowIntensity?: number;
		/** Opacity of dots away from the lens. */
		baseOpacity?: number;
		/** How far the dots drift in a slow wave, in px. */
		waveAmplitude?: number;
		/** Let single dots flash now and then. */
		sparkle?: boolean;
		speed?: number;
		/** Follow the cursor with the lens. */
		interactive?: boolean;
		/** Hold the pointer down to zoom the lens in. */
		holdToZoom?: boolean;
		/** Bring the dots into focus when first shown. */
		intro?: boolean;
		/** Tune the colours for a light page. */
		lightMode?: boolean;
		opacity?: number;
		maxDevicePixelRatio?: number;
		class?: string;
		style?: string;
	}

	let {
		dotRadius = 1.5,
		dotSpacing = 14,
		pattern = 'grid',
		gradientFrom = '#19b378',
		gradientTo = '#a3eccb',
		gradientAngle = 135,
		cursorRadius = 240,
		bulgeStrength = 0.6,
		twist = 0,
		glowColor = '#e9fbf3',
		glowRadius = 160,
		glowIntensity = 0.8,
		baseOpacity = 0.55,
		waveAmplitude = 0,
		sparkle = false,
		speed = 1,
		interactive = true,
		holdToZoom = true,
		intro = true,
		lightMode = false,
		opacity = 1,
		maxDevicePixelRatio = 2,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// bumped when a lost WebGL context comes back, to build everything again
	let generation = $state(0);
	let restoring = false;
	// set while running, so a prop change can restart the loop
	let refresh: (() => void) | undefined;

	// props with their limits applied, read live by the render loop
	const config = $derived.by(() => {
		const radius = clamp(dotRadius, 0.25, 12);
		const angle = (gradientAngle * Math.PI) / 180;
		return {
			radius,
			step: radius * 2 + clamp(dotSpacing, 1, 200),
			pattern: PATTERNS[pattern] ?? PATTERNS.grid,
			from: toInk(gradientFrom, [0.098, 0.702, 0.471], lightMode),
			to: toInk(gradientTo, [0.639, 0.925, 0.796], lightMode),
			glowColor: toInk(glowColor, [1, 1, 1], lightMode),
			glowWeight: lightMode ? clamp((chromaOf(glowColor) - 0.02) / 0.06, 0, 1) : 1,
			direction: [Math.sin(angle), -Math.cos(angle)],
			lensRadius: clamp(cursorRadius, 20, 2000),
			strength: clamp(bulgeStrength, -1, 1),
			twist: (clamp(twist, -360, 360) * Math.PI) / 180,
			glowRadius: Math.max(0, glowRadius),
			glowIntensity: clamp(glowIntensity, 0, 2),
			base: clamp(baseOpacity, 0, 1),
			wave: clamp(waveAmplitude, 0, 60),
			sparkle: sparkle ? 1 : 0,
			speed: Math.max(0, speed),
			interactive,
			holdToZoom,
			light: lightMode,
			opacity: clamp(opacity, 0, 1),
			maxRatio: clamp(maxDevicePixelRatio, 0.5, 3)
		};
	});

	function start(generationAtStart: number) {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			powerPreference: 'high-performance'
		});
		const shader = gl && buildProgram(gl);
		if (!gl || !shader) return; // no WebGL: leave the box empty
		restoring = false;

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const vao = gl.createVertexArray();
		const buffer = gl.createBuffer();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
		gl.vertexAttribDivisor(0, 1);
		gl.bindVertexArray(null);

		const size = { width: 1, height: 1, ratio: 1 };
		const pointer = { x: 0, y: 0, inside: false, down: false };
		const lens = { x: 0, y: 0, vx: 0, vy: 0, presence: 0, zoom: 0, ready: false };
		let layoutKey = '';
		let count = 0;
		let time = Math.random() * 100;
		// 0 is blurred, 1 is sharp; a context restore skips the intro
		let focus = intro && !still.matches && generationAtStart === 0 ? 0 : 1;
		let raf = 0;
		let last = 0;
		let visible = true;
		let pageVisible = document.visibilityState !== 'hidden';
		let lost = false;
		let resizePending = false;

		/** How hard the lens bends, stronger while the pointer is held. */
		const bend = (s: typeof config, zoom: number) => {
			const base = s.strength >= 0 ? s.strength * 1.2 : s.strength * 0.7;
			return clamp(base * (1 + zoom * 0.6), -0.85, 1.45);
		};

		// the dot lattice is rebuilt only when its inputs change
		const layout = () => {
			const s = config;
			const reach = lensReach(
				s.lensRadius,
				bend(s, s.holdToZoom ? 1 : 0),
				s.twist * (s.holdToZoom ? 1.6 : 1)
			);
			const margin = Math.ceil(reach + s.wave + s.step * 2);
			const area = (size.width + margin * 2) * (size.height + margin * 2);
			const step = Math.max(s.step, Math.sqrt(area / MAX_DOTS));
			const key = `${size.width}|${size.height}|${step}|${s.pattern}|${margin}`;
			if (key === layoutKey) return;
			layoutKey = key;
			const data = buildDots(size.width, size.height, step, s.pattern, margin);
			count = data.length / 4;
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
		};

		const applyResize = () => {
			const rect = container.getBoundingClientRect();
			const cssWidth = Math.max(1, rect.width);
			const cssHeight = Math.max(1, rect.height);
			const ratio = Math.min(
				devicePixelRatio || 1,
				config.maxRatio,
				Math.sqrt(PIXEL_BUDGET / (cssWidth * cssHeight))
			);
			const width = Math.max(1, Math.round(cssWidth * ratio));
			const height = Math.max(1, Math.round(cssHeight * ratio));
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			}
			size.width = cssWidth;
			size.height = cssHeight;
			size.ratio = width / cssWidth;
			layout();
		};

		const frame = (now: number) => {
			raf = 0;
			if (resizePending) {
				resizePending = false;
				applyResize();
			}
			if (lost) return;
			const s = config;
			const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
			last = Math.max(last, now);
			const reduced = still.matches;
			if (!reduced) time += dt * s.speed;
			if (focus < 1) focus = Math.min(1, focus + dt / 1.8);

			// the lens trails the pointer on a critically damped spring
			const tracking = s.interactive && pointer.inside;
			if (tracking && (!lens.ready || lens.presence < 0.01)) {
				Object.assign(lens, { x: pointer.x, y: pointer.y, vx: 0, vy: 0, ready: true });
			}
			if (lens.ready) {
				const omega = 18;
				const f = 1 + 2 * dt * omega;
				const hoo = dt * omega * omega;
				const hhoo = dt * hoo;
				const inv = 1 / (f + hhoo);
				const nx = (f * lens.x + dt * lens.vx + hhoo * pointer.x) * inv;
				const ny = (f * lens.y + dt * lens.vy + hhoo * pointer.y) * inv;
				lens.vx = (lens.vx + hoo * (pointer.x - lens.x)) * inv;
				lens.vy = (lens.vy + hoo * (pointer.y - lens.y)) * inv;
				lens.x = nx;
				lens.y = ny;
			}
			const presenceGoal = tracking ? 1 : 0;
			lens.presence +=
				(presenceGoal - lens.presence) * (1 - Math.exp(-dt / (tracking ? 0.18 : 0.4)));
			const zoomGoal = tracking && pointer.down && s.holdToZoom ? 1 : 0;
			lens.zoom += (zoomGoal - lens.zoom) * (1 - Math.exp(-dt / 0.14));

			const eased = focus < 0.5 ? 4 * focus ** 3 : 1 - (-2 * focus + 2) ** 3 / 2;
			const presence = lens.presence * lens.presence * (3 - 2 * lens.presence);
			const extent = Math.abs(size.width * s.direction[0]) + Math.abs(size.height * s.direction[1]);

			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.useProgram(shader.program);
			gl.bindVertexArray(vao);
			const u = shader.uniforms;
			gl.uniform2f(u.uBox, size.width, size.height);
			gl.uniform1f(u.uDpr, size.ratio);
			gl.uniform1f(u.uDotRadius, s.radius);
			gl.uniform1f(u.uSpacing, s.step);
			gl.uniform4f(u.uLens, lens.x, lens.y, s.lensRadius * (1 + lens.zoom * 0.12), presence);
			gl.uniform2f(u.uBend, bend(s, lens.zoom), s.twist * (1 + lens.zoom * 0.6));
			gl.uniform3f(
				u.uPool,
				s.glowRadius * (1 + lens.zoom * 0.1),
				s.glowIntensity * (1 + lens.zoom * 0.25),
				s.light ? 0 : 1
			);
			gl.uniform3f(u.uGradA, ...s.from);
			gl.uniform3f(u.uGradB, ...s.to);
			gl.uniform4f(u.uPoolColor, ...s.glowColor, s.glowWeight);
			gl.uniform3f(u.uAxis, s.direction[0], s.direction[1], Math.max(extent, 1));
			gl.uniform1f(u.uClock, time);
			gl.uniform1f(u.uDrift, s.wave);
			gl.uniform1f(u.uTwinkle, s.sparkle);
			gl.uniform1f(u.uSharp, eased);
			gl.uniform1f(u.uRest, s.light ? Math.min(1, s.base * 1.3) : s.base);
			gl.uniform1f(u.uPale, s.light ? 1 : 0);
			gl.uniform1f(u.uAlpha, s.opacity);
			if (count) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);

			// keep drawing only while something still moves
			const moving =
				Math.abs(pointer.x - lens.x) + Math.abs(pointer.y - lens.y) > 0.05 ||
				Math.hypot(lens.vx, lens.vy) > 0.5;
			const settling =
				Math.abs(presenceGoal - lens.presence) > 0.002 ||
				Math.abs(zoomGoal - lens.zoom) > 0.002 ||
				(lens.presence > 0.002 && moving);
			const animated = !reduced && s.speed > 0 && (s.wave > 0 || s.sparkle > 0);
			if ((focus < 1 || settling || animated) && visible && pageVisible)
				raf = requestAnimationFrame(frame);
		};

		const wake = () => {
			if (raf || lost || !visible || !pageVisible) return;
			last = performance.now();
			raf = requestAnimationFrame(frame);
		};

		const resize = () => {
			resizePending = true;
			wake();
		};
		refresh = resize;

		const track = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.inside =
				event.clientX >= rect.left &&
				event.clientX <= rect.right &&
				event.clientY >= rect.top &&
				event.clientY <= rect.bottom;
		};

		const onPointerMove = (event: PointerEvent) => {
			track(event);
			wake();
		};
		const onPointerDown = (event: PointerEvent) => {
			track(event);
			pointer.down = pointer.inside;
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			pointer.down = false;
			wake();
		};
		const onPointerUp = (event: PointerEvent) => {
			pointer.down = false;
			if (event.pointerType !== 'mouse') pointer.inside = false;
			wake();
		};
		addEventListener('pointermove', onPointerMove, { passive: true });
		addEventListener('pointerdown', onPointerDown, { passive: true });
		addEventListener('pointerup', onPointerUp, { passive: true });
		addEventListener('pointercancel', onPointerUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);

		const onLost = (event: Event) => {
			event.preventDefault();
			lost = true;
			cancelAnimationFrame(raf);
			raf = 0;
		};
		const onRestored = () => {
			restoring = true;
			generation++;
		};
		canvas.addEventListener('webglcontextlost', onLost);
		canvas.addEventListener('webglcontextrestored', onRestored);

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			wake();
		});
		intersection.observe(container);
		const onVisibility = () => {
			pageVisible = document.visibilityState !== 'hidden';
			wake();
		};
		document.addEventListener('visibilitychange', onVisibility);

		resize();

		return () => {
			cancelAnimationFrame(raf);
			refresh = undefined;
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onPointerMove);
			removeEventListener('pointerdown', onPointerDown);
			removeEventListener('pointerup', onPointerUp);
			removeEventListener('pointercancel', onPointerUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			canvas.removeEventListener('webglcontextlost', onLost);
			canvas.removeEventListener('webglcontextrestored', onRestored);
			if (!gl.isContextLost()) {
				gl.deleteBuffer(buffer);
				gl.deleteVertexArray(vao);
				gl.deleteProgram(shader.program);
				// a restore keeps the context for the next run
				if (!restoring) gl.getExtension('WEBGL_lose_context')?.loseContext();
			}
		};
	}

	$effect(() => {
		const current = generation;
		return untrack(() => start(current));
	});

	// any prop change measures again and wakes the loop
	$effect(() => {
		void config;
		refresh?.();
	});
</script>

<div bind:this={container} class={['dot-field', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.dot-field {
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
