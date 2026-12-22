<script module lang="ts">
	export type MagnetLinesMode = 'orbit' | 'attract' | 'spiral' | 'dipole';
	export type MagnetLinesShape = 'line' | 'arrow' | 'needle';

	type Matrix = number[];
	interface View {
		forward: Matrix;
		inverse: Matrix;
		minScale: number;
		maxScale: number;
	}

	const vertex = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec2 aCenter;
layout(location = 2) in vec4 aState;
uniform mat3 uView;
uniform vec2 uCanvas;
uniform vec2 uOffset;
uniform vec2 uLine;
uniform float uStretch;
uniform float uHead;
uniform float uPad;
uniform float uFar;
out vec2 vLocal;
out vec2 vHalf;
out float vEmphasis;
out float vFlash;
out float vAngle;
out float vShown;
void main() {
  // aState: angle, emphasis near the cursor, pulse flash, shown during the intro
  float angle = aState.x;
  float emphasis = aState.y;
  float halfLength = uLine.x * (1.0 + uStretch * emphasis);
  float halfWidth = uLine.y;
  vec2 extent = vec2(halfLength + uPad, max(halfWidth, uHead * halfLength) + uPad);
  vec2 local = aCorner * extent;
  vec2 axis = vec2(cos(angle), sin(angle));
  vec2 point = aCenter + axis * local.x + vec2(-axis.y, axis.x) * local.y;
  vec3 screen = uView * vec3(point, 1.0);
  vec2 scale = vec2(2.0 / uCanvas.x, -2.0 / uCanvas.y);
  vec2 shift = vec2(-1.0 + 2.0 * uOffset.x / uCanvas.x, 1.0 - 2.0 * uOffset.y / uCanvas.y);
  gl_Position = vec4(screen.xy * scale + shift * screen.z, 0.0, screen.z);
  float depth = (uView * vec3(aCenter, 1.0)).z;
  vLocal = local;
  vHalf = vec2(halfLength, halfWidth);
  vEmphasis = emphasis;
  vFlash = aState.z;
  vAngle = angle;
  vShown = aState.w * (1.0 - smoothstep(uFar * 0.45, uFar, depth));
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vLocal;
in vec2 vHalf;
in float vEmphasis;
in float vFlash;
in float vAngle;
in float vShown;
out vec4 fragColor;
uniform vec3 uColor;
uniform vec3 uAccent;
uniform float uAccentMix;
uniform float uFade;
uniform int uShape;
uniform float uHead;
uniform float uRainbow;
uniform float uTone;
uniform float uPeriod;
uniform vec2 uCanvas;
uniform vec2 uOffset;
uniform vec2 uPixels;
uniform vec2 uEdge;

float ndot(vec2 a, vec2 b) {
  return a.x * b.x - a.y * b.y;
}

float rhombus(vec2 p, vec2 b) {
  p = abs(p);
  float h = clamp(ndot(b - 2.0 * p, b) / dot(b, b), -1.0, 1.0);
  float d = length(p - 0.5 * b * vec2(1.0 - h, 1.0 + h));
  return d * sign(p.x * b.y + p.y * b.x - b.x * b.y);
}

float triangle(vec2 p, vec2 q) {
  p.x = abs(p.x);
  vec2 a = p - q * clamp(dot(p, q) / dot(q, q), 0.0, 1.0);
  vec2 b = p - q * vec2(clamp(p.x / q.x, 0.0, 1.0), 1.0);
  float s = -sign(q.y);
  vec2 d = min(vec2(dot(a, a), s * (p.x * q.y - p.y * q.x)), vec2(dot(b, b), s * (p.y - q.y)));
  return -sqrt(d.x) * sign(d.y);
}

float capsule(vec2 p, float from, float to, float radius) {
  return length(vec2(p.x - clamp(p.x, from, to), p.y)) - radius;
}

float feather(float distance, float zone) {
  if (zone <= 0.0) return 1.0;
  float t = clamp(distance / zone, 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

vec3 spectrum(float hue, float tone) {
  vec3 k = clamp(abs(fract(hue + vec3(0.0, 2.0, 1.0) / 3.0) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
  k = k * k * (3.0 - 2.0 * k);
  return tone + (1.0 - abs(2.0 * tone - 1.0)) * 0.92 * (k - 0.5);
}

void main() {
  vec2 p = vLocal;
  float aa = max(length(fwidth(p)) * 0.7071, 0.0001);
  float halfWidth = max(vHalf.y, aa * 0.5);
  // lines thinner than a pixel get dimmer instead
  float thin = vHalf.y / halfWidth;
  float halfLength = max(vHalf.x, halfWidth);
  float d;
  if (uShape == 1) {
    float head = min(halfLength * 0.9, max(halfWidth * 4.5, halfLength * 0.55));
    float wing = max(uHead * halfLength, halfWidth * 2.2);
    float shaft = capsule(p, -halfLength + halfWidth, halfLength - head * 0.6, halfWidth);
    d = min(shaft, triangle(vec2(p.y, halfLength - p.x), vec2(wing, head)));
  } else if (uShape == 2) {
    d = rhombus(p, vec2(halfLength, max(uHead * halfLength, halfWidth)));
  } else {
    d = capsule(p, -halfLength + halfWidth, halfLength - halfWidth, halfWidth);
  }
  float coverage = clamp(0.5 - d / aa, 0.0, 1.0) * thin;
  if (coverage <= 0.0) discard;

  vec3 color = mix(uColor, uAccent, uAccentMix * clamp(vEmphasis + vFlash, 0.0, 1.0));
  // a compass needle: accent on the north half
  if (uShape == 2) color = mix(uColor, uAccent, smoothstep(-aa, aa, p.x));
  if (uRainbow > 0.5) {
    vec3 tint = spectrum(fract(vAngle / uPeriod), uTone);
    color = uShape == 2 ? mix(tint, uColor, 1.0 - smoothstep(-aa, aa, p.x)) : tint;
  }
  float alpha = mix(1.0 - uFade, 1.0, clamp(vEmphasis, 0.0, 1.0));
  alpha = clamp(alpha + vFlash * 0.6, 0.0, 1.0) * coverage * vShown;
  vec2 point = vec2(gl_FragCoord.x, uPixels.y - gl_FragCoord.y) * (uCanvas / uPixels) - uOffset;
  vec2 inside = min(point, uCanvas - 2.0 * uOffset - point);
  alpha *= feather(inside.x, uEdge.x) * feather(inside.y, uEdge.y);
  fragColor = vec4(color * alpha, alpha);
}`;

	const MODES: MagnetLinesMode[] = ['orbit', 'attract', 'spiral', 'dipole'];
	const SHAPES: Record<MagnetLinesShape, number> = { line: 0, arrow: 1, needle: 2 };
	const TAU = Math.PI * 2;
	// click pulse: px per second, and the share of a second a line takes to spin round
	const PULSE_SPEED = 520;
	const PULSE_SPIN = 0.34;
	const INTRO_SPEED = 700;
	const INTRO_TIME = 1.1;
	const INTRO_SPIN = 0.65;
	// a tilted field fades out this deep toward the horizon
	const FAR = 4;
	const MAX_LINES = 30000;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
	/** Wraps into -period/2..period/2. */
	const wrap = (value: number, period: number) =>
		((((value + period / 2) % period) + period) % period) - period / 2;

	/** A stable -1..1 random number per grid cell. */
	function seedFor(column: number, row: number) {
		let hash = Math.imul(column + 40503, 2246822519) ^ Math.imul(row + 9973, 3266489917);
		hash = Math.imul(hash ^ (hash >>> 15), 668265263);
		hash = Math.imul(hash ^ (hash >>> 13), 374761393);
		return (((hash ^ (hash >>> 16)) >>> 0) / 4294967296) * 2 - 1;
	}

	function parseColor(value: string): number[] {
		const text = value.trim();
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)?.[1];
		if (hex) {
			const full = hex.length === 3 ? hex.replace(/./g, (digit) => digit + digit) : hex;
			return [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16) / 255);
		}
		const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
		if (rgb) return rgb.slice(1, 4).map((channel) => clamp(parseFloat(channel) / 255, 0, 1));
		// named and other colours: let a 2D context normalise them to hex
		const context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
		if (context) {
			context.fillStyle = '#000000';
			context.fillStyle = text;
			const normal = String(context.fillStyle);
			if (normal !== '#000000' || /^(#0{3}|#0{6}|black)$/i.test(text)) return parseColor(normal);
		}
		return [0.94, 0.94, 0.94];
	}

	const lightness = (rgb: number[]) => (Math.max(...rgb) + Math.min(...rgb)) / 2;

	const multiply = (a: Matrix, b: Matrix) =>
		[0, 1, 2].flatMap((r) =>
			[0, 1, 2].map((c) => a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6])
		);

	function invert(m: Matrix): Matrix {
		const [a, b, c, d, e, f, g, h, i] = m;
		const [A, B, C] = [e * i - f * h, f * g - d * i, d * h - e * g];
		const det = a * A + b * B + c * C;
		return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(
			(value) => value / det
		);
	}

	/** Projects a point: screen x, y and the depth w. */
	function apply(m: Matrix, x: number, y: number) {
		const w = m[6] * x + m[7] * y + m[8];
		return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w, w];
	}

	/**
	 * Maps the field plane (centred, px) to the container (px). A filling field is tilted about its
	 * centre and may run to the horizon; a square field is shrunk until its tilted corners fit.
	 */
	function viewFor(tiltX: number, tiltY: number, width: number, height: number, fill: boolean): View {
		const ax = (tiltX * Math.PI) / 180;
		const ay = (tiltY * Math.PI) / 180;
		const depth = Math.max(width, height) * 1.25;
		const tilt = [
			Math.cos(ay),
			0,
			0,
			Math.sin(ax) * Math.sin(ay),
			Math.cos(ax),
			0,
			(Math.sin(ay) * Math.cos(ax)) / depth,
			-Math.sin(ax) / depth,
			1
		];
		if (fill) {
			const forward = multiply([1, 0, width / 2, 0, 1, height / 2, 0, 0, 1], tilt);
			return { forward, inverse: invert(forward), minScale: 1, maxScale: 1 };
		}
		const corners = [
			[-width / 2, -height / 2],
			[width / 2, -height / 2],
			[width / 2, height / 2],
			[-width / 2, height / 2]
		].map(([x, y]) => apply(tilt, x, y));
		const xs = corners.map((point) => point[0]);
		const ys = corners.map((point) => point[1]);
		const fit = Math.min(
			1,
			width / Math.max(1, Math.max(...xs) - Math.min(...xs)),
			height / Math.max(1, Math.max(...ys) - Math.min(...ys))
		);
		const midX = (Math.max(...xs) + Math.min(...xs)) / 2;
		const midY = (Math.max(...ys) + Math.min(...ys)) / 2;
		const forward = multiply([fit, 0, width / 2 - midX * fit, 0, fit, height / 2 - midY * fit, 0, 0, 1], tilt);
		const scales = corners.map((point) => fit / Math.abs(point[2]));
		return { forward, inverse: invert(forward), minScale: Math.min(...scales), maxScale: Math.max(...scales) };
	}

	/** Grid cells a tilted, filling field can show: the screen clipped at the horizon, mapped back. */
	function visibleRange(view: View, width: number, height: number, cellX: number, cellY: number) {
		const inverse = view.inverse;
		const edge = Math.max(cellX, cellY) * 2;
		const corners = [
			[-edge, -edge],
			[width + edge, -edge],
			[width + edge, height + edge],
			[-edge, height + edge]
		];
		const depthOf = ([x, y]: number[]) => inverse[6] * x + inverse[7] * y + inverse[8] - 1 / FAR;
		const hull: number[][] = [];
		corners.forEach((from, index) => {
			const to = corners[(index + 1) % corners.length];
			const [a, b] = [depthOf(from), depthOf(to)];
			if (a >= 0) hull.push(from);
			if (a >= 0 !== b >= 0) {
				const t = a / (a - b);
				hull.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
			}
		});
		if (hull.length < 3) return null;
		const points = hull.map(([x, y]) => apply(inverse, x, y));
		const xs = points.map((point) => point[0]);
		const ys = points.map((point) => point[1]);
		return {
			fromColumn: Math.floor((Math.min(...xs) + width / 2) / cellX - 0.5) - 1,
			toColumn: Math.ceil((Math.max(...xs) + width / 2) / cellX - 0.5) + 1,
			fromRow: Math.floor((Math.min(...ys) + height / 2) / cellY - 0.5) - 1,
			toRow: Math.ceil((Math.max(...ys) + height / 2) / cellY - 0.5) + 1
		};
	}

	function link(gl: WebGL2RenderingContext) {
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
			uniforms[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Distance between lines, in px; the grid fits as many as the area holds. */
		spacing?: number;
		/** Exact number of rows; overrides spacing. */
		rows?: number;
		/** Exact number of columns; overrides spacing. */
		columns?: number;
		/** Draw a square field this wide instead of filling the parent; a number is px, a string any CSS length. */
		containerSize?: number | string;
		lineColor?: string;
		/** Colour lines take near the cursor; needles use it for their north half. */
		accentColor?: string;
		/** Thickness of each line; a number is px, a string any CSS length. */
		lineWidth?: number | string;
		/** Length of each line; a number is px, a string any CSS length. */
		lineHeight?: number | string;
		/** Resting angle in degrees, used before the intro and outside the reach. */
		baseAngle?: number;
		/** Rings round the cursor, lines aiming at it, a vortex, or a bar magnet that turns as you move. */
		mode?: MagnetLinesMode;
		/** A rounded bar, an arrow along the field, or a two-tone compass needle. */
		shape?: MagnetLinesShape;
		/** Colour every line by the way it points. */
		rainbow?: boolean;
		/** Size of the bright, stretched area round the cursor, in px. */
		radius?: number;
		/** How much lines dim away from the cursor, 0 to 1. */
		fade?: number;
		/** Fades the edges into the page, 0 to 1. */
		edgeFade?: number;
		/** How much lines grow near the cursor, 0 to 2. */
		stretch?: number;
		/** Lines within this many px follow the cursor, the rest settle back; 0 means all follow. */
		reach?: number;
		/** Randomises each line's resting angle, 0 to 1, like loose iron filings. */
		scatter?: number;
		/** How slowly the lines swing into place, 0 to 1; 0 snaps them. */
		inertia?: number;
		/** How much the lines overshoot as they settle, 0 to 1. */
		bounce?: number;
		/** Delays lines by their distance from the cursor so movement ripples outward, 0 to 1. */
		ripple?: number;
		/** A click sends a ring that spins the lines as it travels. */
		clickPulse?: boolean;
		/** Fade the lines in from the centre and swing them into place on mount. */
		intro?: boolean;
		/** Move the field on its own while the cursor is away. */
		idle?: boolean;
		/** Tilts the field back in 3D around the horizontal axis, in degrees. */
		tiltX?: number;
		/** Tilts the field in 3D around the vertical axis, in degrees. */
		tiltY?: number;
		maxDevicePixelRatio?: number;
	}

	let {
		spacing = 30,
		rows,
		columns,
		containerSize,
		lineColor = '#f4f4f4',
		accentColor,
		lineWidth = 2,
		lineHeight = 18,
		baseAngle = -10,
		mode = 'orbit',
		shape = 'line',
		rainbow = false,
		radius = 200,
		fade = 0.65,
		edgeFade = 0,
		stretch = 0.4,
		reach = 0,
		scatter = 0,
		inertia = 0.35,
		bounce = 0.3,
		ripple = 0.3,
		clickPulse = true,
		intro = true,
		idle = false,
		tiltX = 0,
		tiltY = 0,
		maxDevicePixelRatio = 2,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let probe: HTMLSpanElement;
	// set once WebGL is up: rebuild and redraw after a prop change
	let refresh = () => {};

	const size = $derived(typeof containerSize === 'number' ? `${containerSize}px` : containerSize);

	const settings = $derived.by(() => {
		const color = parseColor(lineColor);
		return {
			square: Boolean(size),
			spacing: Math.max(4, Number(spacing) || 30),
			rows: rows ? clamp(Math.round(rows), 1, 400) : 0,
			columns: columns ? clamp(Math.round(columns), 1, 400) : 0,
			lineWidth,
			lineHeight,
			baseAngle: (baseAngle * Math.PI) / 180,
			mode: MODES.includes(mode) ? mode : 'orbit',
			shape: shape in SHAPES ? shape : 'line',
			color,
			accent: accentColor ? parseColor(accentColor) : shape === 'needle' ? parseColor('#19b378') : color,
			accentMix: accentColor ? 1 : 0,
			rainbow,
			tone: clamp(lightness(color), 0.42, 0.66),
			radius: Math.max(1, radius),
			fade: clamp(fade, 0, 1),
			edgeFade: clamp(edgeFade, 0, 1),
			stretch: clamp(stretch, 0, 2),
			reach: Math.max(0, reach),
			scatter: clamp(scatter, 0, 1),
			inertia: clamp(inertia, 0, 1),
			bounce: clamp(bounce, 0, 1),
			ripple: clamp(ripple, 0, 1),
			clickPulse,
			intro,
			idle,
			tiltX: clamp(tiltX, -70, 70),
			tiltY: clamp(tiltY, -70, 70),
			maxRatio: clamp(maxDevicePixelRatio, 0.5, 3)
		};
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
		const shader = gl && link(gl);
		if (!gl || !shader) return; // no WebGL2: leave the box empty
		const { program, uniforms: u } = shader;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

		// one quad per line: shared corners, per-instance centre and state
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const cornerBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		const centerBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, centerBuffer);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
		gl.vertexAttribDivisor(1, 1);
		const stateBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, stateBuffer);
		gl.enableVertexAttribArray(2);
		gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
		gl.vertexAttribDivisor(2, 1);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

		const field = {
			width: 1,
			height: 1,
			// extra canvas around a square field so stretched lines are not clipped
			pad: 0,
			view: null as View | null,
			length: 20,
			thickness: 2,
			fill: true,
			edgePad: 1,
			minScale: 1,
			maxScale: 1,
			introSpeed: INTRO_SPEED,
			bounds: [0, 0, 0, 0],
			span: [0, 0, 0, 0],
			key: ''
		};
		const pointer = { x: 0, y: 0, vx: 0, vy: 0, time: 0, seen: false, inside: false, away: 0 };
		const target = { x: 0, y: 0, heading: 0 };
		const pulses: { x: number; y: number; start: number; life: number }[] = [];
		// per line, in field space; kept across a re-layout for cells that stay
		let count = 0;
		let centers = new Float32Array(0);
		let cells = new Int32Array(0);
		let reveal = new Float32Array(0);
		let seeds = new Float32Array(0);
		let angles = new Float32Array(0);
		let speeds = new Float32Array(0);
		let seenX = new Float32Array(0);
		let seenY = new Float32Array(0);
		let pending = new Uint8Array(0);
		let state = new Float32Array(0);
		let introStart = -1;
		let introLive = settings.intro && !reduced;
		let frame = 0;
		let last = 0;
		let clock = 0;
		let onScreen = true;
		let dirty = true;

		const measure = (value: number | string) => {
			if (typeof value === 'number') return value;
			probe.style.width = value;
			return probe.getBoundingClientRect().width;
		};

		type Visit = (seen: number, column: number, row: number, x: number, y: number, w: number, sx: number, sy: number) => void;

		const layout = (width: number, height: number, view: View, columnCount: number, rowCount: number, tiled: boolean) => {
			const cellX = width / columnCount;
			const cellY = height / rowCount;
			const range = tiled
				? visibleRange(view, width, height, cellX, cellY)
				: { fromColumn: 0, toColumn: columnCount - 1, fromRow: 0, toRow: rowCount - 1 };
			const m = view.forward;
			const origin = apply(m, 0, 0);
			const slack = 0.49 * Math.min(cellX, cellY);
			const scan = (visit?: Visit) => {
				let seen = 0;
				if (!range) return seen;
				for (let row = range.fromRow; row <= range.toRow; row++) {
					const y = (row + 0.5) * cellY - height / 2;
					for (let column = range.fromColumn; column <= range.toColumn; column++) {
						const x = (column + 0.5) * cellX - width / 2;
						const [sx, sy, w] = apply(m, x, y);
						// a tilted field skips cells past the horizon or off screen
						if (tiled) {
							if (w <= 0 || w > FAR) continue;
							const margin = slack / w;
							if (sx < -margin || sx > width + margin || sy < -margin || sy > height + margin) continue;
						}
						visit?.(seen, column, row, x, y, w, sx, sy);
						seen += 1;
					}
				}
				return seen;
			};

			const available = scan();
			const total = Math.min(available, MAX_LINES);
			// too many cells: keep the nearest ones
			let slots: Int32Array | null = null;
			if (available > MAX_LINES) {
				const depths = new Float64Array(available);
				scan((seen, column, row, x, y, w) => (depths[seen] = w));
				const order = [...depths.keys()].sort((a, b) => depths[a] - depths[b]);
				slots = new Int32Array(available).fill(-1);
				for (let index = 0; index < total; index++) slots[order[index]] = index;
			}

			const [firstColumn, firstRow, spanColumns, spanRows] = field.span;
			const previous = new Int32Array(spanColumns * spanRows);
			for (let index = 0; index < count; index++)
				previous[(cells[index * 2 + 1] - firstRow) * spanColumns + cells[index * 2] - firstColumn] = index + 1;

			const next = {
				centers: new Float32Array(total * 2),
				cells: new Int32Array(total * 2),
				reveal: new Float32Array(total),
				seeds: new Float32Array(total),
				angles: new Float32Array(total),
				speeds: new Float32Array(total),
				seenX: new Float32Array(total),
				seenY: new Float32Array(total),
				pending: new Uint8Array(total)
			};
			let farthest = 0;
			let nearest = Infinity;
			let deepest = 0;
			const bounds = [Infinity, Infinity, -Infinity, -Infinity];
			const span = [Infinity, Infinity, -Infinity, -Infinity];
			scan((seen, column, row, x, y, w, sx, sy) => {
				const index = slots ? slots[seen] : seen;
				if (index < 0) return;
				const distance = Math.hypot(sx - origin[0], sy - origin[1]);
				next.centers.set([x, y], index * 2);
				next.cells.set([column, row], index * 2);
				next.reveal[index] = distance;
				next.seeds[index] = seedFor(column, row);
				farthest = Math.max(farthest, distance);
				nearest = Math.min(nearest, w);
				deepest = Math.max(deepest, w);
				bounds[0] = Math.min(bounds[0], x);
				bounds[1] = Math.min(bounds[1], y);
				bounds[2] = Math.max(bounds[2], x);
				bounds[3] = Math.max(bounds[3], y);
				span[0] = Math.min(span[0], column);
				span[1] = Math.min(span[1], row);
				span[2] = Math.max(span[2], column);
				span[3] = Math.max(span[3], row);
				const [u, v] = [column - firstColumn, row - firstRow];
				const old = u >= 0 && u < spanColumns && v >= 0 && v < spanRows ? previous[v * spanColumns + u] - 1 : -1;
				if (old < 0) {
					next.pending[index] = 1;
					return;
				}
				next.angles[index] = angles[old];
				next.speeds[index] = speeds[old];
				next.seenX[index] = seenX[old];
				next.seenY[index] = seenY[old];
			});

			count = total;
			({ centers, cells, reveal, seeds, angles, speeds, seenX, seenY, pending } = next);
			state = new Float32Array(total * 4);
			field.introSpeed = Math.max(INTRO_SPEED, farthest / INTRO_TIME);
			field.bounds = total ? bounds : [0, 0, 0, 0];
			field.span = total ? [span[0], span[1], span[2] - span[0] + 1, span[3] - span[1] + 1] : [0, 0, 0, 0];
			field.minScale = total ? 1 / deepest : 1;
			field.maxScale = total ? 1 / nearest : 1;
			gl.bindBuffer(gl.ARRAY_BUFFER, centerBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, centers, gl.STATIC_DRAW);
			gl.bindBuffer(gl.ARRAY_BUFFER, stateBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, state.byteLength || 16, gl.DYNAMIC_DRAW);
		};

		const rebuild = () => {
			const s = settings;
			const rect = container.getBoundingClientRect();
			const width = Math.max(1, rect.width);
			const height = Math.max(1, rect.height);
			const length = Math.max(1, measure(s.lineHeight));
			const thickness = Math.max(0.25, measure(s.lineWidth));
			const fill = !s.square;
			const tiled = fill && (s.tiltX !== 0 || s.tiltY !== 0);
			const view = viewFor(s.tiltX, s.tiltY, width, height, fill);
			const ratio = Math.min(devicePixelRatio || 1, s.maxRatio);

			let columnCount = Math.max(1, Math.round(s.columns || (s.rows ? (s.rows * width) / height : width / s.spacing)));
			let rowCount = Math.max(1, Math.round(s.rows || (s.columns ? (s.columns * height) / width : height / s.spacing)));
			if (columnCount * rowCount > MAX_LINES) {
				const shrink = Math.sqrt((columnCount * rowCount) / MAX_LINES);
				columnCount = Math.max(1, Math.floor(columnCount / shrink));
				rowCount = Math.max(1, Math.floor(rowCount / shrink));
			}

			const key = [fill, columnCount, rowCount, width.toFixed(1), height.toFixed(1), tiled ? `${s.tiltX},${s.tiltY}` : ''].join('|');
			if (key !== field.key) {
				field.key = key;
				layout(width, height, view, columnCount, rowCount, tiled);
			}

			const maxScale = fill ? field.maxScale : view.maxScale;
			const pad = fill ? 0 : Math.ceil((length * (1 + s.stretch) + thickness * 2) * Math.max(1, maxScale) + 8);
			Object.assign(canvas.style, {
				left: `${-pad}px`,
				top: `${-pad}px`,
				width: `${width + pad * 2}px`,
				height: `${height + pad * 2}px`
			});
			const pixelWidth = Math.max(1, Math.round((width + pad * 2) * ratio));
			const pixelHeight = Math.max(1, Math.round((height + pad * 2) * ratio));
			if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
				canvas.width = pixelWidth;
				canvas.height = pixelHeight;
			}
			// pad the quads by about a pixel at the smallest on-screen scale, for anti-aliasing
			const minScale = fill ? field.minScale : view.minScale;
			Object.assign(field, { width, height, pad, view, length, thickness, fill, edgePad: 2 / (ratio * Math.max(0.05, minScale)) });
		};

		/** The angle the field asks of a line at index for a cursor at (px, py). */
		const fieldAngle = (s: typeof settings, index: number, px: number, py: number) => {
			const dx = px - centers[index * 2];
			const dy = py - centers[index * 2 + 1];
			if (s.mode === 'dipole') {
				// field of a bar magnet at the cursor, pointing the way the cursor last moved
				const distance = Math.hypot(dx, dy) || 1;
				const [rx, ry] = [-dx / distance, -dy / distance];
				const [mx, my] = [Math.cos(target.heading), Math.sin(target.heading)];
				const dot = mx * rx + my * ry;
				return Math.atan2(3 * dot * ry - my, 3 * dot * rx - mx);
			}
			const toward = Math.atan2(dy, dx);
			if (s.mode === 'attract') return toward;
			if (s.mode === 'spiral') return toward + Math.PI / 4;
			return toward + Math.PI / 2;
		};

		const tick = (now: number) => {
			frame = 0;
			const s = settings;
			const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
			last = Math.max(last, now);
			clock += dt;
			if (dirty) rebuild();
			dirty = false;

			// lines are symmetric, so half a turn looks the same
			const period = s.shape === 'line' ? Math.PI : TAU;
			const spread = s.scatter * Math.PI * 0.5;

			const wandering = s.idle && !reduced && (!pointer.seen || pointer.away > 1.2);
			if (pointer.seen && !pointer.inside) pointer.away += dt;
			let [px, py] = pointer.seen ? [pointer.x, pointer.y] : [0, 0];
			if (wandering) {
				const amount = Math.min(field.width, field.height) * 0.32;
				px = Math.cos(clock * 0.37) * amount + Math.sin(clock * 0.21) * amount * 0.35;
				py = Math.sin(clock * 0.53 + 1.3) * amount * 0.8;
			}
			const follow = 1 - Math.exp(-dt / (pointer.seen && !wandering ? 0.035 : 0.6));
			target.x += (px - target.x) * follow;
			target.y += (py - target.y) * follow;
			if (Math.hypot(pointer.vx, pointer.vy) > 40) {
				const turn = wrap(Math.atan2(pointer.vy, pointer.vx) - target.heading, TAU);
				target.heading += turn * (1 - Math.exp(-dt / 0.25));
			}
			pointer.vx *= Math.exp(-dt / 0.12);
			pointer.vy *= Math.exp(-dt / 0.12);

			if (introLive && introStart < 0) introStart = clock;
			const introTime = introLive ? clock - introStart : Infinity;
			let introBusy = false;

			// a damped spring per line, stepped at 240 Hz; reduced motion snaps instead
			const stiffness = s.inertia <= 0 || reduced ? 0 : Math.pow(6 + 42 * Math.pow(1 - s.inertia, 2), 2);
			const damping = stiffness ? 2 * Math.sqrt(stiffness) * (1 - 0.75 * s.bounce) : 0;
			const steps = stiffness ? Math.max(1, Math.ceil(dt * 240)) : 0;
			const h = steps ? dt / steps : 0;
			const lag = reduced ? 0 : s.ripple / 900;
			const reachIn = s.reach * 0.55;

			for (let i = pulses.length - 1; i >= 0; i--) if (clock - pulses[i].start > pulses[i].life) pulses.splice(i, 1);

			let moving = false;
			for (let index = 0; index < count; index++) {
				const cx = centers[index * 2];
				const cy = centers[index * 2 + 1];
				const born = pending[index] === 1;
				// each line sees the cursor late by its distance, so movement ripples outward
				if (born) {
					seenX[index] = target.x;
					seenY[index] = target.y;
				} else {
					const tau = lag * Math.hypot(target.x - cx, target.y - cy);
					const k = tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
					seenX[index] += (target.x - seenX[index]) * k;
					seenY[index] += (target.y - seenY[index]) * k;
					if (Math.abs(target.x - seenX[index]) + Math.abs(target.y - seenY[index]) > 0.05) moving = true;
				}
				const near = Math.hypot(seenX[index] - cx, seenY[index] - cy);
				const rest = s.baseAngle + Math.PI / 2 + seeds[index] * spread;
				let goal = fieldAngle(s, index, seenX[index], seenY[index]);
				if (s.reach > 0) {
					const t = clamp((s.reach - near) / Math.max(1, s.reach - reachIn), 0, 1);
					goal = rest + wrap(goal - rest, period) * smootherstep(t);
				}
				let shown = 1;
				if (introLive) {
					const local = (introTime - reveal[index] / field.introSpeed) / INTRO_SPIN;
					if (local < 1) introBusy = true;
					goal = rest + wrap(goal - rest, period) * smootherstep(clamp(local, 0, 1));
					shown = clamp(local * 2.5, 0, 1);
				}
				if (born) {
					angles[index] = introLive ? rest : goal;
					speeds[index] = 0;
					pending[index] = 0;
				} else if (!stiffness) {
					angles[index] += wrap(goal - angles[index], period);
					speeds[index] = 0;
				} else {
					let angle = angles[index];
					let velocity = speeds[index];
					for (let step = 0; step < steps; step++) {
						velocity += (stiffness * wrap(goal - angle, period) - damping * velocity) * h;
						angle += velocity * h;
					}
					if (Math.abs(velocity) < 0.002 && Math.abs(wrap(goal - angle, period)) < 0.0005) {
						angle += wrap(goal - angle, period);
						velocity = 0;
					} else moving = true;
					// keep the angle small so float precision holds
					angles[index] = angle > 40 || angle < -40 ? wrap(angle, TAU) : angle;
					speeds[index] = velocity;
				}

				let spin = 0;
				let flash = 0;
				for (const pulse of pulses) {
					const travelled = (clock - pulse.start) * PULSE_SPEED;
					const gap = Math.hypot(cx - pulse.x, cy - pulse.y);
					const local = (travelled - gap) / (PULSE_SPEED * PULSE_SPIN);
					if (local > 0 && local < 1) spin += smootherstep(local) * period;
					const band = (travelled - gap - PULSE_SPEED * PULSE_SPIN * 0.5) / 60;
					flash += Math.exp(-band * band) * Math.max(0, 1 - (clock - pulse.start) / pulse.life);
				}

				const emphasis = Math.exp(-(near * near) / (s.radius * s.radius)) * shown;
				state.set([angles[index] + spin, emphasis, Math.min(1, flash * 0.9) * shown, shown], index * 4);
			}
			if (introLive && !introBusy && clock - introStart > 0.2) introLive = false;
			if (Math.abs(px - target.x) + Math.abs(py - target.y) > 0.05) moving = true;

			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			if (count && field.view) {
				gl.useProgram(program);
				gl.uniformMatrix3fv(u.uView, true, field.view.forward);
				gl.uniform2f(u.uCanvas, field.width + field.pad * 2, field.height + field.pad * 2);
				gl.uniform2f(u.uOffset, field.pad, field.pad);
				gl.uniform2f(u.uLine, field.length / 2, field.thickness / 2);
				gl.uniform1f(u.uStretch, s.stretch);
				gl.uniform1f(u.uHead, s.shape === 'needle' ? 0.16 : s.shape === 'arrow' ? 0.32 : 0);
				gl.uniform1f(u.uPad, field.edgePad);
				gl.uniform1f(u.uFar, field.fill ? FAR : 1e6);
				gl.uniform3fv(u.uColor, s.color);
				gl.uniform3fv(u.uAccent, s.accent);
				gl.uniform1f(u.uAccentMix, s.accentMix);
				gl.uniform1f(u.uFade, s.fade);
				gl.uniform1i(u.uShape, SHAPES[s.shape]);
				gl.uniform1f(u.uRainbow, s.rainbow ? 1 : 0);
				gl.uniform1f(u.uTone, s.tone);
				gl.uniform1f(u.uPeriod, period);
				gl.uniform2f(u.uPixels, canvas.width, canvas.height);
				gl.uniform2f(u.uEdge, s.edgeFade * 0.34 * field.width, s.edgeFade * 0.44 * field.height);
				gl.bindVertexArray(vao);
				gl.bindBuffer(gl.ARRAY_BUFFER, stateBuffer);
				gl.bufferSubData(gl.ARRAY_BUFFER, 0, state);
				gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
			}

			// sleep once every line has settled
			if ((moving || introLive || pulses.length > 0 || wandering) && onScreen && !document.hidden)
				frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (frame || !onScreen || document.hidden) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};
		const relayout = () => {
			dirty = true;
			wake();
		};

		/** A client point on the (possibly tilted) field plane, or null past the horizon. */
		const toPlane = (clientX: number, clientY: number) => {
			if (!field.view) return null;
			const rect = container.getBoundingClientRect();
			const [x, y, w] = apply(field.view.inverse, clientX - rect.left, clientY - rect.top);
			if (w <= 0) return null;
			const inside = clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
			return { x, y, inside };
		};

		// listen on the window so content laid over the field still steers it
		const onMove = (event: PointerEvent) => {
			const spot = toPlane(event.clientX, event.clientY);
			if (!spot) return;
			const now = performance.now();
			const dt = Math.max(1, now - pointer.time) / 1000;
			if (pointer.seen && dt < 0.2) {
				pointer.vx = pointer.vx * 0.6 + ((spot.x - pointer.x) / dt) * 0.4;
				pointer.vy = pointer.vy * 0.6 + ((spot.y - pointer.y) / dt) * 0.4;
			}
			Object.assign(pointer, { time: now, x: spot.x, y: spot.y, seen: true, inside: spot.inside });
			if (spot.inside) pointer.away = 0;
			wake();
		};
		const onDown = (event: PointerEvent) => {
			onMove(event);
			if (!settings.clickPulse || reduced || !count) return;
			const spot = toPlane(event.clientX, event.clientY);
			if (!spot) return;
			const inside = field.fill ? spot.inside : Math.abs(spot.x) <= field.width / 2 && Math.abs(spot.y) <= field.height / 2;
			if (!inside) return;
			// live until the ring has passed the farthest corner
			const [minX, minY, maxX, maxY] = field.bounds;
			const farthest = Math.max(
				Math.hypot(spot.x - minX, spot.y - minY),
				Math.hypot(spot.x - maxX, spot.y - minY),
				Math.hypot(spot.x - minX, spot.y - maxY),
				Math.hypot(spot.x - maxX, spot.y - maxY)
			);
			pulses.push({ x: spot.x, y: spot.y, start: clock, life: Math.min(6, farthest / PULSE_SPEED + PULSE_SPIN + 0.1) });
			if (pulses.length > 6) pulses.shift();
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};

		const sizes = new ResizeObserver(relayout);
		sizes.observe(container);
		const visibility = new IntersectionObserver((entries) => {
			onScreen = entries.some((entry) => entry.isIntersecting);
			wake();
		});
		visibility.observe(container);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('resize', relayout);
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', wake);
		wake();
		refresh = relayout;

		return () => {
			refresh = () => {};
			cancelAnimationFrame(frame);
			sizes.disconnect();
			visibility.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('resize', relayout);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', wake);
			gl.deleteBuffer(cornerBuffer);
			gl.deleteBuffer(centerBuffer);
			gl.deleteBuffer(stateBuffer);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div
	bind:this={container}
	class={['magnet-lines', size && 'square', className]}
	style:width={size}
	{...rest}
>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	<!-- measures CSS lengths given for lineWidth and lineHeight -->
	<span bind:this={probe} class="probe" aria-hidden="true"></span>
</div>

<style>
	.magnet-lines {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.magnet-lines.square {
		height: auto;
		max-width: 100%;
		aspect-ratio: 1;
		overflow: visible;
	}
	canvas {
		position: absolute;
		display: block;
		pointer-events: none;
	}
	.probe {
		position: absolute;
		top: 0;
		left: 0;
		height: 0;
		visibility: hidden;
		pointer-events: none;
	}
</style>
