<script module lang="ts">
	export type ShapeGridShape =
		'square' | 'tile' | 'hexagon' | 'triangle' | 'diamond' | 'circle' | 'cross' | 'dot' | 'star';
	export type ShapeGridDirection =
		'diagonal' | 'up' | 'down' | 'left' | 'right' | 'none' | 'random';

	/** Where the grid cells sit, in grid units. */
	interface Layout {
		size: number;
		stepX: number;
		stepY: number;
		/** Hexagons only. */
		radius: number;
		/** Triangles only. */
		side: number;
	}

	/** The drawn area: the whole box when flat, the plane behind a tilted box otherwise. */
	interface View {
		x0: number;
		y0: number;
		width: number;
		height: number;
		/** Screen to plane, as a 3x3 matrix; null when flat. */
		inverse: number[] | null;
		transform: string;
		/** Line along which the far part of a tilted grid fades out. */
		mist: number[] | null;
		far: number;
		/** Distance from the centre to the farthest corner. */
		reach: number;
	}

	interface Cascade {
		x: number;
		y: number;
		time: number;
		reach: number;
		hue: number;
	}

	const shapes: ShapeGridShape[] = [
		'square',
		'tile',
		'hexagon',
		'triangle',
		'diamond',
		'circle',
		'cross',
		'dot',
		'star'
	];
	const directions: Record<ShapeGridDirection, [number, number]> = {
		right: [1, 0],
		left: [-1, 0],
		up: [0, -1],
		down: [0, 1],
		diagonal: [Math.SQRT1_2, -Math.SQRT1_2],
		none: [0, 0],
		random: [0, 0]
	};
	const PHI = (1 + Math.sqrt(5)) / 2;
	const COS18 = Math.cos(Math.PI / 10);
	const SIN18 = Math.sin(Math.PI / 10);
	const TAN18 = SIN18 / COS18;
	const COS36 = Math.cos(Math.PI / 5);
	const SIN36 = Math.sin(Math.PI / 5);
	// BRISNU star lattice, normalized to the distance between ten-point stars.
	const STAR_R5 = 1 / (2 * COS18);
	const STAR_R5_OUT = STAR_R5 * SIN18;
	const STAR_R5_IN = STAR_R5_OUT / (PHI * PHI);
	const STAR_R_OUTER = STAR_R5 - STAR_R5_OUT;
	const STAR_R_TIP = STAR_R_OUTER / (2 * COS18);
	const STAR_R_VAL = STAR_R_TIP / PHI;
	const BOWTIE_TIP = SIN36 - STAR_R_OUTER;
	const BOWTIE_DX5 = STAR_R5 * SIN36 - STAR_R5_OUT * COS18;
	const BOWTIE_DY5 = SIN36 - STAR_R5 * COS36 - STAR_R5_OUT * SIN18;
	const BOWTIE_MX = BOWTIE_TIP * TAN18;

	const STAR10_SEGMENTS: [number, number, number, number][] = [];
	const STAR10_POLY: [number, number][] = [];
	for (let k = 0; k < 10; k++) {
		const aTip = (k * Math.PI) / 5;
		const aVal0 = ((k * 2 - 1) * Math.PI) / 10;
		const aVal1 = ((k * 2 + 1) * Math.PI) / 10;
		STAR10_POLY.push([STAR_R_TIP * Math.cos(aTip), STAR_R_TIP * Math.sin(aTip)]);
		STAR10_POLY.push([STAR_R_VAL * Math.cos(aVal1), STAR_R_VAL * Math.sin(aVal1)]);
		STAR10_SEGMENTS.push(
			[
				STAR_R_VAL * Math.cos(aVal0),
				STAR_R_VAL * Math.sin(aVal0),
				STAR_R_OUTER * Math.cos(aVal1),
				STAR_R_OUTER * Math.sin(aVal1)
			],
			[
				STAR_R_VAL * Math.cos(aVal1),
				STAR_R_VAL * Math.sin(aVal1),
				STAR_R_OUTER * Math.cos(aVal0),
				STAR_R_OUTER * Math.sin(aVal0)
			]
		);
	}

	// Each cell owns the four five-point stars on its right to avoid drawing shared edges twice.
	const STAR5_OWNED: [number, number][][] = (
		[
			[18, 198],
			[54, 234],
			[306, 126],
			[342, 162]
		] as const
	).map(([angDeg, baseDeg]) => {
		const ang = (angDeg * Math.PI) / 180;
		const ox = STAR_R5 * Math.cos(ang);
		const oy = STAR_R5 * Math.sin(ang);
		const pts: [number, number][] = [];
		for (let m = 0; m < 10; m++) {
			const a = ((baseDeg + m * 36) * Math.PI) / 180;
			const r = m % 2 === 0 ? STAR_R5_OUT : STAR_R5_IN;
			pts.push([ox + r * Math.cos(a), oy + r * Math.sin(a)]);
		}
		return pts;
	});
	const SQRT3 = Math.sqrt(3);
	/** Keeps negative cell indices positive in a numeric map key. */
	const KEY_OFFSET = 32768;
	const FAR = 2.5;
	const MAX_PIXELS = 8e6;

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
	const smoothstep = (edge0: number, edge1: number, value: number) => {
		const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
		return t * t * (3 - 2 * t);
	};
	const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
	const hash = (i: number, j: number) => {
		const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
		return s - Math.floor(s);
	};
	const keyOf = (i: number, j: number) => (i + KEY_OFFSET) * 65536 + (j + KEY_OFFSET);
	const isUp = (i: number, j: number) => (((i + j) % 2) + 2) % 2 === 0;

	/** Soft alpha mask that fades the grid out at every edge. */
	function fadeMask(amount: number) {
		if (amount <= 0) return undefined;
		const edge = amount * 26;
		const stops = Array.from({ length: 9 }, (_, k) => {
			const t = k / 8;
			return { alpha: smootherstep(t).toFixed(3), at: t * edge };
		});
		const inner = stops
			.map(({ alpha, at }) => `rgba(0, 0, 0, ${alpha}) ${at.toFixed(2)}%`)
			.join(', ');
		const outer = [...stops]
			.reverse()
			.map(({ alpha, at }) => `rgba(0, 0, 0, ${alpha}) ${(100 - at).toFixed(2)}%`)
			.join(', ');
		const axis = (to: string) => `linear-gradient(${to}, ${inner}, ${outer})`;
		return `${axis('to right')}, ${axis('to bottom')}`;
	}

	/** Lightness 0..1 of a hex colour; mid-tone when unreadable. */
	function lightnessOf(color: string) {
		let hex = color.trim().replace(/^#/, '');
		if (hex.length === 3 || hex.length === 4) hex = hex.replace(/./g, '$&$&');
		hex = hex.slice(0, 6);
		if (!/^[0-9a-f]{6}$/i.test(hex)) return 0.6;
		const value = parseInt(hex, 16);
		const channels = [value >> 16, (value >> 8) & 255, value & 255];
		return (Math.max(...channels) + Math.min(...channels)) / 510;
	}

	const hsl = (hue: number, lightness: number) =>
		`hsl(${(((hue % 360) + 360) % 360).toFixed(1)}, 90%, ${(lightness * 100).toFixed(1)}%)`;

	const multiply = (a: number[], b: number[]) =>
		Array.from({ length: 9 }, (_, k) => {
			const row = k - (k % 3);
			const col = k % 3;
			return a[row] * b[col] + a[row + 1] * b[col + 3] + a[row + 2] * b[col + 6];
		});

	function invert(m: number[]) {
		const [a, b, c, d, e, f, g, h, i] = m;
		const A = e * i - f * h;
		const B = f * g - d * i;
		const C = d * h - e * g;
		const det = a * A + b * B + c * C;
		return [
			A,
			c * h - b * i,
			b * f - c * e,
			B,
			a * i - c * g,
			c * d - a * f,
			C,
			b * g - a * h,
			a * e - b * d
		].map((value) => value / det);
	}

	/** Applies a homography to a point. */
	function project(m: number[], x: number, y: number): [number, number] {
		const w = m[6] * x + m[7] * y + m[8];
		return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
	}

	const flatView = (width: number, height: number): View => ({
		x0: 0,
		y0: 0,
		width,
		height,
		inverse: null,
		transform: 'none',
		mist: null,
		far: FAR,
		reach: Math.hypot(width, height) / 2
	});

	/** Works out which part of the plane a box tilted by tiltX/tiltY (degrees) shows. */
	function viewFor(
		tiltX: number,
		tiltY: number,
		width: number,
		height: number,
		cellSize: number
	): View {
		if (!tiltX && !tiltY) return flatView(width, height);
		const ax = (tiltX * Math.PI) / 180;
		const ay = (tiltY * Math.PI) / 180;
		const depth = Math.max(width, height) * 1.25;
		const cx = width / 2;
		const cy = height / 2;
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
		const forward = multiply(multiply([1, 0, cx, 0, 1, cy, 0, 0, 1], tilt), [
			1,
			0,
			-cx,
			0,
			1,
			-cy,
			0,
			0,
			1
		]);
		const inverse = invert(forward);
		const facing = Math.cos(ax) * Math.cos(ay);
		// how deep into the distance the grid is drawn before it fades to nothing
		const far = clamp(Math.sqrt((facing * cellSize) / 5), 1.15, FAR);
		const near = Math.min(Math.sqrt((facing * cellSize) / 14), far - 0.35);
		const nearness = (x: number, y: number) =>
			inverse[6] * x + inverse[7] * y + inverse[8] - 1 / far;

		// bounding box, on the plane, of the part of the screen that is not beyond the horizon
		let x0 = Infinity;
		let y0 = Infinity;
		let x1 = -Infinity;
		let y1 = -Infinity;
		const include = (x: number, y: number) => {
			const [px, py] = project(inverse, x, y);
			x0 = Math.min(x0, px);
			y0 = Math.min(y0, py);
			x1 = Math.max(x1, px);
			y1 = Math.max(y1, py);
		};
		const corners = [
			[0, 0],
			[width, 0],
			[width, height],
			[0, height]
		];
		corners.forEach((a, k) => {
			const b = corners[(k + 1) % 4];
			const na = nearness(a[0], a[1]);
			const nb = nearness(b[0], b[1]);
			if (na >= 0) include(a[0], a[1]);
			if (na >= 0 !== nb >= 0) {
				const t = na / (na - nb);
				include(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
			}
		});
		if (!(x1 > x0 && y1 > y0)) return flatView(width, height);
		x0 = Math.floor(x0 / 16) * 16;
		y0 = Math.floor(y0 / 16) * 16;
		x1 = Math.ceil(x1 / 16) * 16;
		y1 = Math.ceil(y1 / 16) * 16;

		const m = multiply(forward, [1, 0, x0, 0, 1, y0, 0, 0, 1]);
		const transform = `matrix3d(${[m[0], m[3], 0, m[6], m[1], m[4], 0, m[7], 0, 0, 1, 0, m[2], m[5], 0, m[8]].join(', ')})`;
		const gx = forward[6];
		const gy = forward[7];
		const slope = Math.hypot(gx, gy);
		const mist =
			slope > 1e-9
				? [
						cx + (gx / slope) * ((near - 1) / slope),
						cy + (gy / slope) * ((near - 1) / slope),
						cx + (gx / slope) * ((far - 1) / slope),
						cy + (gy / slope) * ((far - 1) / slope)
					]
				: null;
		const reach = Math.max(
			Math.hypot(x0 - cx, y0 - cy),
			Math.hypot(x1 - cx, y0 - cy),
			Math.hypot(x1 - cx, y1 - cy),
			Math.hypot(x0 - cx, y1 - cy)
		);
		return { x0, y0, width: x1 - x0, height: y1 - y0, inverse, transform, mist, far, reach };
	}

	function layoutFor(shape: ShapeGridShape, size: number): Layout {
		const layout = { size, stepX: size, stepY: size, radius: 0, side: 0 };
		if (shape === 'hexagon') {
			layout.radius = size / SQRT3;
			layout.stepX = layout.radius * 1.5;
		} else if (shape === 'triangle') {
			layout.side = (size * 2) / SQRT3;
			layout.stepX = layout.side / 2;
		} else if (shape === 'star') {
			layout.stepX = 2 * size * COS36;
			layout.stepY = size * SIN36;
		}
		return layout;
	}

	function centerOf(
		shape: ShapeGridShape,
		{ stepX, stepY }: Layout,
		i: number,
		j: number
	): [number, number] {
		if (shape === 'hexagon')
			return [i * stepX, j * stepY + (Math.abs(i) % 2 === 1 ? stepY / 2 : 0)];
		if (shape === 'triangle')
			return [i * stepX, j * stepY + (isUp(i, j) ? stepY * (2 / 3) : stepY / 3)];
		if (shape === 'star') return [i * stepX + (j % 2 ? stepX / 2 : 0), j * stepY];
		if (shape === 'cross' || shape === 'dot') return [i * stepX, j * stepY];
		return [(i + 0.5) * stepX, (j + 0.5) * stepY];
	}

	const traceStarTile = (ctx: CanvasRenderingContext2D, size: number, x: number, y: number) => {
		for (let k = 0; k < STAR10_SEGMENTS.length; k++) {
			const [x1, y1, x2, y2] = STAR10_SEGMENTS[k];
			ctx.moveTo(x + x1 * size, y + y1 * size);
			ctx.lineTo(x + x2 * size, y + y2 * size);
		}
		for (let s = 0; s < STAR5_OWNED.length; s++) {
			const pts = STAR5_OWNED[s];
			ctx.moveTo(x + pts[0][0] * size, y + pts[0][1] * size);
			for (let m = 1; m < pts.length; m++) {
				ctx.lineTo(x + pts[m][0] * size, y + pts[m][1] * size);
			}
			ctx.closePath();
		}
		const by = y + SIN36 * size;
		const dx5 = BOWTIE_DX5 * size;
		const dy5 = BOWTIE_DY5 * size;
		const dyTip = BOWTIE_TIP * size;
		const mx = BOWTIE_MX * size;
		ctx.moveTo(x - dx5, by - dy5);
		ctx.lineTo(x + dx5, by - dy5);
		ctx.moveTo(x - dx5, by + dy5);
		ctx.lineTo(x + dx5, by + dy5);
		ctx.moveTo(x, by - dyTip);
		ctx.lineTo(x + mx, by);
		ctx.lineTo(x, by + dyTip);
		ctx.lineTo(x - mx, by);
		ctx.closePath();
	};

	/** Adds one cell's outline to the current path; inset shrinks it (a marker's size for cross and dot). */
	function traceCell(
		ctx: CanvasRenderingContext2D,
		shape: ShapeGridShape,
		layout: Layout,
		i: number,
		j: number,
		x: number,
		y: number,
		inset: number
	) {
		const { size } = layout;
		if (shape === 'hexagon') {
			const r = layout.radius - inset;
			for (let k = 0; k < 6; k++) {
				const angle = (Math.PI / 3) * k;
				const px = x + r * Math.cos(angle);
				const py = y + r * Math.sin(angle);
				if (k === 0) ctx.moveTo(px, py);
				else ctx.lineTo(px, py);
			}
			ctx.closePath();
		} else if (shape === 'triangle') {
			const up = isUp(i, j);
			const half = layout.side / 2 - inset * 1.7;
			const height = size - inset * 2.6;
			const top = up ? y - height * (2 / 3) : y + height * (2 / 3);
			const base = up ? y + height / 3 : y - height / 3;
			ctx.moveTo(x, top);
			ctx.lineTo(x + half, base);
			ctx.lineTo(x - half, base);
			ctx.closePath();
		} else if (shape === 'diamond') {
			const r = size / 2 - inset;
			ctx.moveTo(x, y - r);
			ctx.lineTo(x + r, y);
			ctx.lineTo(x, y + r);
			ctx.lineTo(x - r, y);
			ctx.closePath();
		} else if (shape === 'circle') {
			ctx.moveTo(x + size / 2 - inset, y);
			ctx.arc(x, y, Math.max(0.5, size / 2 - inset), 0, Math.PI * 2);
		} else if (shape === 'tile') {
			const half = size / 2 - Math.max(inset, size * 0.06);
			if (ctx.roundRect)
				ctx.roundRect(x - half, y - half, half * 2, half * 2, Math.min(half, size * 0.22));
			else ctx.rect(x - half, y - half, half * 2, half * 2);
		} else if (shape === 'cross') {
			const arm = size * 0.16 + inset;
			ctx.moveTo(x - arm, y);
			ctx.lineTo(x + arm, y);
			ctx.moveTo(x, y - arm);
			ctx.lineTo(x, y + arm);
		} else if (shape === 'dot') {
			const r = size * 0.05 + inset;
			ctx.moveTo(x + r, y);
			ctx.arc(x, y, r, 0, Math.PI * 2);
		} else if (shape === 'star') {
			const scale = Math.max(0.5, size - inset * 2);
			for (let k = 0; k < STAR10_POLY.length; k++) {
				const [ux, uy] = STAR10_POLY[k];
				const px = x + ux * scale;
				const py = y + uy * scale;
				if (k === 0) ctx.moveTo(px, py);
				else ctx.lineTo(px, py);
			}
			ctx.closePath();
		} else {
			const half = size / 2 - inset;
			ctx.rect(x - half, y - half, half * 2, half * 2);
		}
	}
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';

	interface Props {
		shape?: ShapeGridShape;
		/** Size of one cell, in px. */
		cellSize?: number;
		lineWidth?: number;
		/** Way the grid drifts. */
		direction?: ShapeGridDirection;
		speed?: number;
		/** Colour of the grid lines, as a hex string. */
		lineColor?: string;
		/** Outline colour of lit cells, as a hex string. */
		hoverColor?: string;
		/** Fill colour of lit cells; follows hoverColor when left out. */
		hoverFillColor?: string;
		fillOpacity?: number;
		/** Lit cells cycle through hues instead of using hoverColor. */
		rainbow?: boolean;
		/** Perspective tilt around the horizontal axis, in degrees (-70 to 70). */
		tiltX?: number;
		/** Perspective tilt around the vertical axis, in degrees (-70 to 70). */
		tiltY?: number;
		/** How far the pointer lights up, in cells. */
		radius?: number;
		/** Seconds a lit cell takes to fade out. */
		trail?: number;
		/** Glow around lit cells, 0 to 1. */
		glow?: number;
		/** Random cells flash on their own, 0 to 1. */
		twinkle?: number;
		/** Fades the grid out at the edges, 0 to 1. */
		fade?: number;
		/** A click sends a ring of light across the grid. */
		clickCascade?: boolean;
		/** Reveal the grid outward from the centre on first load. */
		intro?: boolean;
		opacity?: number;
		backgroundColor?: string;
		paused?: boolean;
		/** Device pixel ratio to draw at; defaults to the screen's, capped at 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		shape = 'square',
		cellSize = 40,
		lineWidth = 1,
		direction = 'diagonal',
		speed = 0.5,
		lineColor = '#0a5539',
		hoverColor = '#6fddad',
		hoverFillColor,
		fillOpacity = 0.15,
		rainbow = false,
		tiltX = 0,
		tiltY = 0,
		radius = 1.5,
		trail = 0.6,
		glow = 0.35,
		twinkle = 0,
		fade = 1,
		clickCascade = true,
		intro = true,
		opacity = 1,
		backgroundColor = 'transparent',
		paused = false,
		dpr,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	/** Set while the canvas is alive: refits and repaints, e.g. after a prop change. */
	let refresh: (() => void) | undefined;

	/** Props in the units the painter wants. */
	const look = $derived({
		shape: shapes.includes(shape) ? shape : 'square',
		cellSize: Math.max(8, cellSize),
		lineWidth: Math.max(0.25, lineWidth),
		direction: directions[direction] ? direction : 'diagonal',
		speed: Math.max(0, speed),
		fill: hoverFillColor ?? hoverColor,
		fillOpacity: clamp(fillOpacity, 0, 1),
		// lightness of the rainbow tints follows the hover colour so they stay readable
		tone: clamp(lightnessOf(hoverColor), 0.45, 0.68),
		tiltX: clamp(tiltX, -70, 70),
		tiltY: clamp(tiltY, -70, 70),
		radius: Math.max(0, radius),
		trail: Math.max(0.05, trail),
		glow: clamp(glow, 0, 1),
		twinkle: clamp(twinkle, 0, 1)
	});
	const mask = $derived(fadeMask(clamp(fade, 0, 1)));

	onMount(() => {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		// reduced motion stops the drift, the twinkle and the intro; the pointer still lights cells
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

		let alive = true;
		let frame = 0;
		let last = 0;
		let time = 0;
		let onScreen = true;
		let started = false;
		let startedAt = 0;
		let width = 1;
		let height = 1;
		let ratio = 1;
		let view = flatView(1, 1);
		// how far the grid has drifted
		const drift = { x: 0, y: 0 };
		let heading = 0,
			turnAt = 0,
			driftX = 0,
			driftY = 0;
		// the light follows the pointer on a spring
		const spot = { inside: false, targetX: 0, targetY: 0, x: 0, y: 0, vx: 0, vy: 0, power: 0 };
		/** Brightness 0..1 of each lit cell, and the hue it was lit with. */
		const lit = new Map<number, number>();
		const hues = new Map<number, number>();
		let cascades: Cascade[] = [];
		let cascadeHue = 0;

		const fit = () => {
			width = Math.max(1, container.clientWidth);
			height = Math.max(1, container.clientHeight);
			view = viewFor(look.tiltX, look.tiltY, width, height, look.cellSize);
			ratio = dpr ?? Math.min(devicePixelRatio || 1, 2);
			const pixels = view.width * view.height * ratio * ratio;
			if (pixels > MAX_PIXELS) ratio *= Math.sqrt(MAX_PIXELS / pixels);
			const pixelWidth = Math.max(1, Math.round(view.width * ratio));
			const pixelHeight = Math.max(1, Math.round(view.height * ratio));
			if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
				canvas.width = pixelWidth;
				canvas.height = pixelHeight;
			}
			canvas.style.width = `${view.width}px`;
			canvas.style.height = `${view.height}px`;
			canvas.style.transform = view.transform;
		};

		/** Screen point in the box to the grid plane; null beyond the horizon of a tilted grid. */
		const toPlane = (x: number, y: number): [number, number] | null => {
			const { inverse, far } = view;
			if (!inverse) return [x, y];
			if (inverse[6] * x + inverse[7] * y + inverse[8] < 1 / far) return null;
			return project(inverse, x, y);
		};

		/** Cell indices [i0, i1, j0, j1] that can show up in the view. */
		const cellRange = ({ stepX, stepY }: Layout, margin: number) => [
			Math.floor((drift.x + view.x0 - margin) / stepX) - 1,
			Math.ceil((drift.x + view.x0 + view.width + margin) / stepX) + 1,
			Math.floor((drift.y + view.y0 - margin) / stepY) - 1,
			Math.ceil((drift.y + view.y0 + view.height + margin) / stepY) + 1
		];

		const nearestCell = (layout: Layout, wx: number, wy: number) => {
			const ci = Math.round(wx / layout.stepX);
			const cj = Math.round(wy / layout.stepY);
			let best = Infinity;
			let cell = [ci, cj];
			for (let i = ci - 2; i <= ci + 2; i++) {
				for (let j = cj - 2; j <= cj + 2; j++) {
					const [x, y] = centerOf(look.shape, layout, i, j);
					const distance = (x - wx) ** 2 + (y - wy) ** 2;
					if (distance < best) {
						best = distance;
						cell = [i, j];
					}
				}
			}
			return cell;
		};

		/** Fades the lit cells, then lights those around the spot. */
		const illuminate = (layout: Layout, dt: number) => {
			const decay = Math.exp(-dt / look.trail);
			for (const [key, value] of lit) {
				const next = value * decay;
				if (next < 0.004) {
					lit.delete(key);
					hues.delete(key);
				} else lit.set(key, next);
			}
			if (spot.power < 0.01) return;
			const wx = spot.x + drift.x;
			const wy = spot.y + drift.y;
			const reach = Math.max(look.radius, 0.5) * look.cellSize;
			const [hi, hj] = nearestCell(layout, wx, wy);
			const spanI = Math.ceil(reach / layout.stepX) + 2;
			const spanJ = Math.ceil(reach / layout.stepY) + 2;
			const hue = time * 120;
			for (let i = hi - spanI; i <= hi + spanI; i++) {
				for (let j = hj - spanJ; j <= hj + spanJ; j++) {
					const [x, y] = centerOf(look.shape, layout, i, j);
					let value =
						look.radius > 0 ? smoothstep(reach, reach * 0.15, Math.hypot(x - wx, y - wy)) : 0;
					if (i === hi && j === hj) value = Math.max(value, 1);
					value *= spot.power;
					if (value <= 0.004) continue;
					const key = keyOf(i, j);
					if (value > (lit.get(key) ?? 0)) {
						lit.set(key, value);
						hues.set(key, hue + ((x + y) / look.cellSize) * 12);
					}
				}
			}
		};

		/** Brightness the click rings give a cell at plane position x, y; sets cascadeHue as a side effect. */
		const cascadeAt = (x: number, y: number) => {
			let value = 0;
			for (const cascade of cascades) {
				const ring = Math.round(Math.hypot(x - cascade.x, y - cascade.y) / look.cellSize);
				const local = time - cascade.time - ring * 0.055;
				if (local < 0) continue;
				const pulse = Math.exp(-((local / 0.085) ** 2)) * Math.max(0, 1 - ring / cascade.reach);
				if (pulse > value) {
					value = pulse;
					cascadeHue = cascade.hue + ring * 16;
				}
			}
			return value;
		};

		/** Multiplies what is drawn so far by a gradient's alpha. */
		const maskWith = (gradient: CanvasGradient) => {
			ctx.globalCompositeOperation = 'destination-in';
			ctx.fillStyle = gradient;
			ctx.fillRect(view.x0, view.y0, view.width, view.height);
			ctx.globalCompositeOperation = 'source-over';
		};

		const paint = () => {
			const layout = layoutFor(look.shape, look.cellSize);
			const { size } = layout;
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.globalCompositeOperation = 'source-over';
			ctx.globalAlpha = 1;
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			ctx.setTransform(ratio, 0, 0, ratio, -view.x0 * ratio, -view.y0 * ratio);

			const [i0, i1, j0, j1] = cellRange(layout, size);
			const markers = look.shape === 'cross' || look.shape === 'dot';
			const introRadius = intro && !reduce ? (time - startedAt) * view.reach * 1.8 : Infinity;
			const originX = width / 2;
			const originY = height / 2;

			// the grid itself: straight lines for squares, outlines for every other shape
			ctx.lineWidth = look.lineWidth;
			ctx.lineJoin = 'round';
			ctx.lineCap = 'round';
			ctx.strokeStyle = lineColor;
			ctx.fillStyle = lineColor;
			ctx.beginPath();
			if (look.shape === 'square') {
				for (let i = i0; i <= i1; i++) {
					const x = i * layout.stepX - drift.x;
					ctx.moveTo(x, view.y0 - size);
					ctx.lineTo(x, view.y0 + view.height + size);
				}
				for (let j = j0; j <= j1; j++) {
					const y = j * layout.stepY - drift.y;
					ctx.moveTo(view.x0 - size, y);
					ctx.lineTo(view.x0 + view.width + size, y);
				}
			} else {
				for (let i = i0; i <= i1; i++) {
					for (let j = j0; j <= j1; j++) {
						const [cx, cy] = centerOf(look.shape, layout, i, j);
						if (look.shape === 'star') traceStarTile(ctx, size, cx - drift.x, cy - drift.y);
						else traceCell(ctx, look.shape, layout, i, j, cx - drift.x, cy - drift.y, 0);
					}
				}
			}
			if (look.shape === 'dot') ctx.fill();
			else ctx.stroke();

			if (introRadius !== Infinity) {
				const reveal = ctx.createRadialGradient(
					originX,
					originY,
					0,
					originX,
					originY,
					Math.max(1, introRadius)
				);
				reveal.addColorStop(0, 'rgba(0, 0, 0, 1)');
				reveal.addColorStop(0.82, 'rgba(0, 0, 0, 1)');
				reveal.addColorStop(1, 'rgba(0, 0, 0, 0)');
				maskWith(reveal);
			}

			// lit cells on top: pointer trail, click rings, twinkle and the intro wave
			const glowing = look.glow > 0;
			for (let i = i0; i <= i1; i++) {
				for (let j = j0; j <= j1; j++) {
					const [cx, cy] = centerOf(look.shape, layout, i, j);
					const key = keyOf(i, j);
					let value = lit.get(key) ?? 0;
					let hue = hues.get(key) ?? 0;
					if (cascades.length) {
						const pulse = cascadeAt(cx, cy);
						if (pulse > value) {
							value = pulse;
							hue = cascadeHue;
						}
					}
					if (look.twinkle > 0 && !reduce) {
						const seed = hash(i, j);
						const wave = Math.sin(time * (0.35 + seed * 0.5) + seed * 40);
						const sparkle = look.twinkle * 0.7 * Math.max(0, wave) ** 18;
						if (sparkle > value) {
							value = sparkle;
							hue = seed * 360;
						}
					}
					if (introRadius !== Infinity) {
						const dx = cx - (originX + drift.x);
						const dy = cy - (originY + drift.y);
						const front = introRadius - Math.hypot(dx, dy);
						if (front < 0) continue;
						const wave = Math.exp(-((front / (size * 1.4)) ** 2)) * 0.85;
						if (wave > value) {
							value = wave;
							hue = (Math.atan2(dy, dx) * 180) / Math.PI + time * 120;
						}
					}
					if (value <= 0.01) continue;

					const color = rainbow ? hsl(hue, look.tone) : hoverColor;
					const x = cx - drift.x;
					const y = cy - drift.y;
					ctx.beginPath();
					traceCell(
						ctx,
						look.shape,
						layout,
						i,
						j,
						x,
						y,
						markers ? value * size * 0.08 : look.lineWidth * 0.5
					);
					if (markers) {
						ctx.globalAlpha = Math.min(1, value);
						if (glowing) {
							ctx.shadowColor = color;
							ctx.shadowBlur = look.glow * 14 * value;
						}
						if (look.shape === 'dot') {
							ctx.fillStyle = color;
							ctx.fill();
						} else {
							ctx.strokeStyle = color;
							ctx.lineWidth = look.lineWidth * (1 + value * 0.6);
							ctx.stroke();
						}
						ctx.shadowBlur = 0;
						continue;
					}
					if (look.fillOpacity > 0) {
						ctx.globalAlpha = Math.min(1, value) * look.fillOpacity;
						ctx.fillStyle = rainbow ? color : look.fill;
						ctx.fill();
					}
					ctx.globalAlpha = Math.min(1, value) * 0.85;
					if (glowing) {
						ctx.shadowColor = color;
						ctx.shadowBlur = look.glow * 16 * value;
					}
					ctx.strokeStyle = color;
					ctx.lineWidth = look.lineWidth;
					ctx.stroke();
					ctx.shadowBlur = 0;
				}
			}
			ctx.globalAlpha = 1;

			// a tilted grid dissolves toward the horizon
			if (view.mist) {
				const [mx0, my0, mx1, my1] = view.mist;
				const mist = ctx.createLinearGradient(mx0, my0, mx1, my1);
				for (let k = 0; k <= 8; k++) {
					mist.addColorStop(k / 8, `rgba(0, 0, 0, ${(1 - smootherstep(k / 8)).toFixed(3)})`);
				}
				maskWith(mist);
			}
		};

		const tick = (now: number) => {
			frame = 0;
			if (!alive) return;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			if (!started) {
				started = true;
				startedAt = time;
			}
			const layout = layoutFor(look.shape, look.cellSize);
			if (!paused) {
				time += dt;
				if (!reduce) {
					let [dx, dy] = directions[look.direction];
					if (look.direction === 'random') {
						if (time >= turnAt) {
							heading += Math.PI * (0.5 + Math.random());
							turnAt = time + 3 + Math.random() * 5;
						}
						const ease = 1 - Math.exp(-dt * 1.5);
						driftX += (Math.cos(heading) - driftX) * ease;
						driftY += (Math.sin(heading) - driftY) * ease;
						dx = driftX;
						dy = driftY;
					}
					drift.x -= dx * look.speed * 60 * dt;
					drift.y -= dy * look.speed * 60 * dt;
				}
				const want = spot.inside ? 1 : 0;
				spot.power += (want - spot.power) * (1 - Math.exp(-(want ? 10 : 5) * dt));
				const stiffness = 220;
				const damping = 2 * Math.sqrt(stiffness) * 0.85;
				spot.vx += (stiffness * (spot.targetX - spot.x) - damping * spot.vx) * dt;
				spot.vy += (stiffness * (spot.targetY - spot.y) - damping * spot.vy) * dt;
				spot.x += spot.vx * dt;
				spot.y += spot.vy * dt;
				illuminate(layout, dt);
				cascades = cascades.filter((cascade) => time - cascade.time < cascade.reach * 0.055 + 0.4);
			}
			paint();

			// keep looping while anything still changes
			const still = look.speed === 0 || look.direction === 'none' || reduce;
			const settled =
				paused ||
				(still &&
					lit.size === 0 &&
					cascades.length === 0 &&
					look.twinkle === 0 &&
					spot.power < 0.005 &&
					time - startedAt > 3);
			if (!settled && onScreen) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		const wake = () => {
			if (!frame && alive && onScreen) frame = requestAnimationFrame(tick);
		};

		/** Pointer position on the grid plane, or null when outside the box. */
		const pointFrom = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			if (x < 0 || y < 0 || x > rect.width || y > rect.height) return null;
			return toPlane(x, y);
		};
		const onMove = (event: PointerEvent) => {
			const point = pointFrom(event);
			if (point && !spot.inside && spot.power < 0.02) {
				// entering from outside: start at the cursor instead of springing in
				Object.assign(spot, { x: point[0], y: point[1], vx: 0, vy: 0 });
			}
			spot.inside = point !== null;
			if (point) {
				[spot.targetX, spot.targetY] = point;
				wake();
			}
		};
		const onLeave = () => {
			spot.inside = false;
		};
		const onDown = (event: PointerEvent) => {
			if (!clickCascade) return;
			const point = pointFrom(event);
			if (!point) return;
			cascades.push({
				x: point[0] + drift.x,
				y: point[1] + drift.y,
				time,
				reach: Math.hypot(view.width, view.height) / look.cellSize,
				hue: time * 120
			});
			if (cascades.length > 6) cascades.shift();
			wake();
		};

		refresh = () => {
			fit();
			paint();
			wake();
		};
		const resizeObserver = new ResizeObserver(refresh);
		resizeObserver.observe(container);
		const visibility = new IntersectionObserver((entries) => {
			onScreen = entries.some((entry) => entry.isIntersecting);
			if (onScreen) wake();
		});
		visibility.observe(container);
		// window-level so the grid keeps reacting when content sits on top of it
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('blur', onLeave);
		document.documentElement.addEventListener('pointerleave', onLeave);

		fit();
		wake();

		return () => {
			alive = false;
			refresh = undefined;
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			visibility.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('blur', onLeave);
			document.documentElement.removeEventListener('pointerleave', onLeave);
		};
	});

	// the loop idles when nothing moves, so changed props have to ask for a repaint
	$effect(() => {
		void [look, lineColor, hoverColor, rainbow, clickCascade, intro, paused, dpr];
		untrack(() => refresh?.());
	});
</script>

<div
	bind:this={container}
	class={['shape-grid', className]}
	style:opacity={clamp(opacity, 0, 1)}
	style:background-color={backgroundColor}
	style:mask-image={mask}
	style:-webkit-mask-image={mask}
	style:mask-composite={mask && 'intersect'}
	style:-webkit-mask-composite={mask && 'source-in'}
	{style}
>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.shape-grid {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	canvas {
		position: absolute;
		top: 0;
		left: 0;
		display: block;
		transform-origin: 0 0;
	}
</style>
