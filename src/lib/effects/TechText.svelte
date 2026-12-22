<script module lang="ts">
	export type TechTextAlign = 'left' | 'center' | 'right';
	export type TechTextLineStyle = 'dashed' | 'solid';
	export type TechTextReveal = 'area' | 'letter' | 'off';
	export type TechTextIntro = 'none' | 'type' | 'assemble' | 'metrics';

	interface Box {
		x1: number;
		y1: number;
		x2: number;
		y2: number;
	}
	interface Vec {
		x: number;
		y: number;
	}
	/** A letter pre-rendered to its own canvas; left and top place it, in CSS px. */
	interface Sprite {
		image: HTMLCanvasElement;
		left: number;
		top: number;
	}
	/** One square of a letter that flies in during the 'assemble' intro. */
	interface Cell extends Vec {
		size: number;
		dx: number;
		dy: number;
		start: number;
		land: number;
	}
	interface Glyph {
		char: string;
		/** Position in the text, spaces included. */
		index: number;
		x: number;
		box: Box;
		offset: Vec;
		velocity: Vec;
		/** 0 is the solid letter, 1 its dashed outline. */
		outline: number;
		/** 0 to 1, how much the 'type' intro has typed. */
		shown: number;
		cells: Cell[] | null;
		/** Intro progress at which the last cell has landed. */
		settleAt: number;
		fill: Sprite;
		dashes: Sprite;
	}
	interface Guide {
		y: number;
		label: string;
	}
	/** A horizontal zone between two font lines that the 'metrics' intro fills in. */
	interface Band {
		from: number;
		to: number;
		up: boolean;
		order: number;
	}
	interface Layout {
		size: number;
		baseline: number;
		left: number;
		right: number;
		top: number;
		bottom: number;
		guides: Guide[];
		bands: Band[];
	}
	/** A delayed upward push on one letter, from a click. */
	interface Kick {
		index: number;
		at: number;
		velocity: number;
	}

	const LABEL_FONT = '10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
	const FALLOFF_STEPS = 8;
	// stiffness of the spring that pulls a dragged letter home
	const SPRING = 320;
	const INTRO_DELAY = 0.15;
	// each neighbour of a clicked letter is kicked this much less than the last
	const KICK_DECAY = 0.62;
	const INHERIT = /^(currentcolor|inherit)$/i;

	/** Frame-rate independent ease toward a target; `seconds` is the time constant. */
	const approach = (current: number, target: number, dt: number, seconds: number) =>
		current + (target - current) * (1 - Math.exp(-dt / seconds));

	const clamp01 = (value: number) => Math.min(1, Math.max(0, Number(value) || 0));

	const smoothstep = (edge0: number, edge1: number, value: number) => {
		const t = clamp01((value - edge0) / (edge1 - edge0));
		return t * t * (3 - 2 * t);
	};

	/** Deterministic hash noise in [0, 1) so the specks of one letter look the same every time. */
	function noise(...values: number[]) {
		let h = 2166136261;
		for (const value of values) {
			h = Math.imul(h ^ (value | 0), 16777619);
			h ^= h >>> 13;
			h = Math.imul(h, 0x5bd1e995);
			h ^= h >>> 15;
		}
		return (h >>> 0) / 4294967296;
	}

	const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0');

	/** Radial alpha mask that is solid in the middle and eases to nothing at `radius`. */
	function falloff(
		target: CanvasRenderingContext2D,
		cx: number,
		cy: number,
		radius: number,
		strength: number,
		softness: number
	) {
		const inner = clamp01(1 - softness);
		const gradient = target.createRadialGradient(cx, cy, 0, cx, cy, radius);
		gradient.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
		if (inner > 0.995) {
			gradient.addColorStop(0.995, `rgba(0, 0, 0, ${strength})`);
			gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
			return gradient;
		}
		for (let i = 0; i <= FALLOFF_STEPS; i++) {
			const t = i / FALLOFF_STEPS;
			const eased = t * t * (3 - 2 * t);
			gradient.addColorStop(inner + (1 - inner) * t, `rgba(0, 0, 0, ${strength * (1 - eased)})`);
		}
		return gradient;
	}

	/** A point on the rectangle's outline, walked clockwise from its top-left corner, with its outward normal. */
	function perimeterPoint(box: Box, distance: number): [number, number, number, number] {
		const w = box.x2 - box.x1;
		const h = box.y2 - box.y1;
		const length = 2 * (w + h);
		let d = ((distance % length) + length) % length;
		if (d < w) return [box.x1 + d, box.y1, 0, -1];
		d -= w;
		if (d < h) return [box.x2, box.y1 + d, 1, 0];
		d -= h;
		if (d < w) return [box.x2 - d, box.y2, 0, 1];
		d -= w;
		return [box.x1, box.y2 - d, -1, 0];
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		text?: string;
		/** Leave empty to inherit the font of the container. */
		fontFamily?: string;
		fontWeight?: number;
		/** Largest size in px; the wordmark shrinks to fit a smaller box. */
		fontSize?: number;
		/** In em. */
		letterSpacing?: number;
		/** Colour of the letters and their outlines; follows the surrounding text by default. */
		color?: string;
		/** Colour of the frame, specks, guides and labels. */
		accentColor?: string;
		align?: TechTextAlign;
		/** Radius around the pointer where letters turn into outlines, in px (reveal 'area'). */
		reach?: number;
		/** How gradually fill hands over to outline, 0 is a hard edge. */
		softness?: number;
		/** In px. */
		dashLength?: number;
		/** In px. */
		dashGap?: number;
		/** In px. */
		strokeWidth?: number;
		lineStyle?: TechTextLineStyle;
		/** 'area' outlines everything near the pointer, 'letter' only the active letter, 'off' none. */
		reveal?: TechTextReveal;
		/** Blinking squares around the active letter; 0 turns them off. */
		specks?: number;
		/** Frame the letter under the pointer. */
		selection?: boolean;
		/** Label the frame with the letter's size, or its offset while dragged. */
		labels?: boolean;
		/** Let letters be dragged off the baseline; they spring back on release. */
		draggable?: boolean;
		/** Overshoot of a released letter on its way home, 0 to 1. */
		bounce?: number;
		/** Move the reveal across the wordmark by itself while the pointer is away. */
		sweep?: boolean;
		/** Speed of the sweep. */
		speed?: number;
		/** Clicking a letter kicks it and ripples through its neighbours. */
		clickKick?: boolean;
		/** Entrance played once the wordmark is in view. */
		intro?: TechTextIntro;
		/** In seconds. */
		introDuration?: number;
		/** Rule baseline, x-height, cap height and descender while a letter is active. */
		guides?: boolean;
		class?: string;
		style?: string;
	}

	let {
		text = 'NU UI',
		fontFamily = '',
		fontWeight = 600,
		fontSize = 150,
		letterSpacing = -0.05,
		color = 'currentColor',
		accentColor = '#19b378',
		align = 'center',
		reach = 200,
		softness = 0.7,
		dashLength = 4,
		dashGap = 2,
		strokeWidth = 1.5,
		lineStyle = 'dashed',
		reveal = 'letter',
		specks = 15,
		selection = true,
		labels = true,
		draggable = true,
		bounce = 0.4,
		sweep = true,
		speed = 1,
		clickKick = true,
		intro = 'none',
		introDuration = 2,
		guides = false,
		class: className,
		style
	}: Props = $props();

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let cursor = $state('');
	let wake: () => void = () => {};

	// read by the frame loop, which runs outside any effect, so it always sees the latest values
	const options = $derived({
		text,
		fontFamily,
		fontWeight,
		fontSize,
		letterSpacing,
		color,
		accentColor,
		align,
		reach,
		softness,
		dashLength,
		dashGap,
		strokeWidth,
		lineStyle,
		reveal,
		specks,
		selection,
		labels,
		draggable,
		bounce,
		sweep,
		speed,
		clickKick,
		intro,
		introDuration,
		guides
	});
	type Options = typeof options;

	$effect(() => {
		void options;
		wake();
	});

	$effect(() => {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		return untrack(() => run(root, canvas, ctx));
	});

	function run(host: HTMLDivElement, surface: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
		const buffer = document.createElement('canvas');
		const bufferCtx = buffer.getContext('2d');
		if (!bufferCtx) return;

		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		let width = 1;
		let height = 1;
		let dpr = 1;
		let frameId = 0;
		let last = performance.now();
		let inView = false;
		let alive = true;
		let sizeDirty = true;
		let layoutKey = '';
		let requestedFont = '';
		let layout: Layout | null = null;
		let glyphs: Glyph[] = [];
		let fontsReady = !document.fonts;

		// animation state
		let lensAlpha = 0;
		let sweepClock = 0;
		let age = 0;
		let lensPlaced = false;
		let dragging = -1;
		let introClock = 0;
		let introKind: TechTextIntro | '' = '';
		let introducing = false;
		let introProgress = 1;
		let typing = -1;
		let focus = -1;
		let active = false;
		let moving = false;
		let guideAlpha = 0;
		const kicks: Kick[] = [];
		const press = { x: 0, y: 0, time: 0, index: -1 };
		const pointer = { x: 0, y: 0, inside: false };
		const grab: Vec = { x: 0, y: 0 };
		const lens: Vec = { x: 0, y: 0 };
		const frame = { x1: 0, y1: 0, x2: 0, y2: 0, alpha: 0, index: -1 };

		const refit = () => {
			layoutKey = '';
			wake();
		};

		const familyOf = (o: Options) =>
			o.fontFamily || getComputedStyle(host).fontFamily || 'sans-serif';
		const fontOf = (o: Options, size: number) => `${o.fontWeight} ${size}px ${familyOf(o)}`;

		function palette(o: Options) {
			const inherited = getComputedStyle(host).color || '#000000';
			const pick = (value: string) => (!value || INHERIT.test(value.trim()) ? inherited : value);
			return { ink: pick(o.color), accent: pick(o.accentColor) };
		}

		function setFont(pen: CanvasRenderingContext2D, o: Options, size: number) {
			pen.font = fontOf(o, size);
			if ('letterSpacing' in pen) pen.letterSpacing = `${o.letterSpacing * size}px`;
			pen.textAlign = 'left';
			pen.textBaseline = 'alphabetic';
		}

		/** Draws one letter as solid fill, or as the dashed trace of its silhouette. */
		function sprite(
			o: Options,
			view: Layout,
			glyph: Pick<Glyph, 'char' | 'x' | 'box'>,
			outlined: boolean,
			ink: string
		): Sprite {
			const pad = Math.ceil(o.strokeWidth * 2 + 4);
			const left = glyph.box.x1 - pad;
			const top = glyph.box.y1 - pad;
			const image = document.createElement('canvas');
			image.width = Math.max(1, Math.ceil((glyph.box.x2 - glyph.box.x1 + pad * 2) * dpr));
			image.height = Math.max(1, Math.ceil((glyph.box.y2 - glyph.box.y1 + pad * 2) * dpr));
			const pen = image.getContext('2d');
			if (!pen) return { image, left, top };
			pen.setTransform(dpr, 0, 0, dpr, -left * dpr, -top * dpr);
			setFont(pen, o, view.size);
			if (outlined) {
				// stroke is centred on the edge: draw it double width, then cut the fill away so only the outer half remains
				pen.lineJoin = 'round';
				pen.lineWidth = o.strokeWidth * 2;
				pen.lineCap = 'butt';
				pen.strokeStyle = ink;
				if (o.lineStyle !== 'solid') pen.setLineDash([Math.max(1, o.dashLength), Math.max(1, o.dashGap)]);
				pen.strokeText(glyph.char, glyph.x, view.baseline);
				pen.setLineDash([]);
				pen.globalCompositeOperation = 'destination-out';
				pen.fillStyle = '#000000';
				pen.fillText(glyph.char, glyph.x, view.baseline);
			} else {
				pen.fillStyle = ink;
				pen.fillText(glyph.char, glyph.x, view.baseline);
			}
			return { image, left, top };
		}

		/** Measures the wordmark and rebuilds every letter sprite when something it depends on changed. */
		function layoutFor(o: Options, ink: string): Layout {
			const key = [
				o.text,
				familyOf(o),
				o.fontWeight,
				o.fontSize,
				o.letterSpacing,
				o.align,
				ink,
				o.dashLength,
				o.dashGap,
				o.strokeWidth,
				o.lineStyle,
				width,
				height,
				dpr
			].join('|');
			if (key === layoutKey && layout) return layout;
			layoutKey = key;

			const wanted = fontOf(o, 64);
			if (document.fonts && wanted !== requestedFont) {
				requestedFont = wanted;
				document.fonts.load(wanted, o.text).then(refit, refit);
			}

			setFont(bufferCtx!, o, o.fontSize);
			let m = bufferCtx!.measureText(o.text);
			const fit = Math.min(
				1,
				(width * 0.9) / Math.max(m.actualBoundingBoxLeft + m.actualBoundingBoxRight, 1),
				(height * 0.66) / Math.max(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, 1)
			);
			const size = o.fontSize * fit;
			setFont(bufferCtx!, o, size);
			m = bufferCtx!.measureText(o.text);
			const inkWidth = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
			const inkHeight = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
			const margin = width * 0.05;
			const start =
				o.align === 'left'
					? margin
					: o.align === 'right'
						? width - margin - inkWidth
						: (width - inkWidth) / 2;
			const x = start + m.actualBoundingBoxLeft;
			const baseline = (height - inkHeight) / 2 + m.actualBoundingBoxAscent;
			const ascentOf = (sample: string) =>
				baseline - bufferCtx!.measureText(sample).actualBoundingBoxAscent;
			const xHeight = ascentOf('x');
			const capHeight = ascentOf('H');
			const ascender = ascentOf('d');
			const descender = baseline + bufferCtx!.measureText('p').actualBoundingBoxDescent;
			const top = baseline - m.actualBoundingBoxAscent;
			const bottom = baseline + m.actualBoundingBoxDescent;
			const inkTop = Math.min(top, capHeight) - 2;
			const inkBottom = Math.max(bottom, baseline) + 2;
			const next: Layout = {
				size,
				baseline,
				left: x - m.actualBoundingBoxLeft,
				right: x + m.actualBoundingBoxRight,
				top,
				bottom,
				guides: [
					{ y: baseline, label: 'garis dasar' },
					{ y: xHeight, label: 'tinggi x' },
					{ y: capHeight, label: 'tinggi kapital' },
					// skip the ascender line when it would sit right on top of the cap height
					...(capHeight - ascender > Math.max(11, size * 0.06)
						? [{ y: ascender, label: 'ascender' }]
						: []),
					{ y: descender, label: 'descender' }
				],
				bands: [
					{ from: xHeight, to: baseline, up: true, order: 0 },
					{ from: capHeight, to: xHeight, up: true, order: 1 },
					{ from: inkTop, to: capHeight, up: true, order: 2 },
					{ from: baseline, to: inkBottom, up: false, order: 1 }
				].filter((band) => band.to - band.from > 0.5)
			};
			layout = next;

			// keep spring state across a rebuild when the same letter is still there
			const previous = glyphs;
			glyphs = [];
			let prefix = '';
			Array.from(o.text).forEach((char, index) => {
				prefix += char;
				const own = bufferCtx!.measureText(char);
				const gx = x + bufferCtx!.measureText(prefix).width - own.width;
				if (!char.trim()) return;
				const shape = {
					char,
					x: gx,
					box: {
						x1: gx - own.actualBoundingBoxLeft,
						y1: baseline - own.actualBoundingBoxAscent,
						x2: gx + own.actualBoundingBoxRight,
						y2: baseline + own.actualBoundingBoxDescent
					}
				};
				const kept = previous[glyphs.length];
				const same = kept?.char === char && kept.index === index;
				glyphs.push({
					...shape,
					index,
					offset: same ? kept.offset : { x: 0, y: 0 },
					velocity: same ? kept.velocity : { x: 0, y: 0 },
					outline: same ? kept.outline : 0,
					shown: same ? kept.shown : 1,
					cells: null,
					settleAt: 0,
					fill: sprite(o, next, shape, false, ink),
					dashes: sprite(o, next, shape, true, ink)
				});
			});
			if (dragging >= 0 && glyphs[dragging]?.index !== previous[dragging]?.index) dragging = -1;
			if (frame.index >= 0 && glyphs[frame.index]?.char !== previous[frame.index]?.char) frame.index = -1;
			return next;
		}

		/** The letter nearest to x, if it is within reach of it and the pointer is near the word's height. */
		function glyphAt(x: number, y: number) {
			if (!layout || y < layout.top - 24 || y > layout.bottom + 24) return -1;
			let best = -1;
			let bestDistance = 28;
			glyphs.forEach((glyph, i) => {
				const x1 = glyph.box.x1 + glyph.offset.x;
				const x2 = glyph.box.x2 + glyph.offset.x;
				const d = x < x1 ? x1 - x : x > x2 ? x - x2 : 0;
				if (d < bestDistance) {
					bestDistance = d;
					best = i;
				}
			});
			return best;
		}

		function blit(
			target: CanvasRenderingContext2D,
			art: Sprite,
			dx: number,
			dy: number,
			originX = 0,
			originY = 0
		) {
			target.drawImage(
				art.image,
				Math.round((art.left + dx) * dpr - originX),
				Math.round((art.top + dy) * dpr - originY)
			);
		}

		/** Cuts a soft hole in what is drawn so far and lets the dashed outlines show through it. */
		function drawLens(o: Options) {
			const radius = o.reach * dpr;
			const cx = lens.x * dpr;
			const cy = lens.y * dpr;
			ctx.globalCompositeOperation = 'destination-out';
			ctx.fillStyle = falloff(ctx, cx, cy, radius, lensAlpha, o.softness);
			ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
			ctx.globalCompositeOperation = 'source-over';

			const x0 = Math.max(0, Math.floor(cx - radius));
			const y0 = Math.max(0, Math.floor(cy - radius));
			const w = Math.min(surface.width, Math.ceil(cx + radius)) - x0;
			const h = Math.min(surface.height, Math.ceil(cy + radius)) - y0;
			if (w <= 0 || h <= 0) return;
			if (buffer.width < w || buffer.height < h) {
				buffer.width = Math.max(buffer.width, w);
				buffer.height = Math.max(buffer.height, h);
			}
			bufferCtx!.setTransform(1, 0, 0, 1, 0, 0);
			bufferCtx!.globalCompositeOperation = 'source-over';
			bufferCtx!.clearRect(0, 0, w, h);
			for (const glyph of glyphs) blit(bufferCtx!, glyph.dashes, glyph.offset.x, glyph.offset.y, x0, y0);
			bufferCtx!.globalCompositeOperation = 'destination-in';
			bufferCtx!.fillStyle = falloff(bufferCtx!, cx - x0, cy - y0, radius, 1, o.softness);
			bufferCtx!.fillRect(0, 0, w, h);
			bufferCtx!.globalCompositeOperation = 'source-over';
			ctx.globalAlpha = lensAlpha;
			ctx.drawImage(buffer, 0, 0, w, h, x0, y0, w, h);
			ctx.globalAlpha = 1;
		}

		// snap a CSS-px coordinate to the middle of a device pixel so 1px lines stay sharp
		const crisp = (value: number) => (Math.round(value * dpr) + 0.5) / dpr;

		function drawSpecks(o: Options, alpha: number, accent: string) {
			const w = frame.x2 - frame.x1;
			const h = frame.y2 - frame.y1;
			if (w < 2 || h < 2) return;
			const perimeter = 2 * (w + h);
			const seed = frame.index + 1;
			const grid = 3;
			ctx.fillStyle = accent;
			ctx.strokeStyle = accent;

			for (let k = 0; k < o.specks; k++) {
				const period = 0.5 + noise(seed, k, 11) * 1.2;
				const t = age / period + noise(seed, k, 17);
				const cycle = Math.floor(t);
				const life = t - cycle;
				if (life > 0.7) continue;
				const [px, py, nx, ny] = perimeterPoint(frame, noise(seed, k, cycle) * perimeter);
				const pick = noise(seed, k, cycle, 2);
				const size = pick < 0.46 ? 2 : pick < 0.7 ? 3 : pick < 0.84 ? 5 : pick < 0.94 ? 8 : 11;
				const large = size >= 8;
				const out = (large ? 9 : 4) + Math.floor(noise(seed, k, cycle, 1) * 5) * grid;
				const x = frame.x1 + Math.round((px + nx * out - frame.x1) / grid) * grid;
				const y = frame.y1 + Math.round((py + ny * out - frame.y1) / grid) * grid;
				const tone = noise(seed, k, cycle, 3);
				const blink = life < 0.06 || (life > 0.32 && life < 0.36) ? 0.35 : 1;
				const left = Math.round(x - size / 2);
				const top = Math.round(y - size / 2);
				ctx.globalAlpha = alpha * (large ? 0.3 + 0.4 * tone : 0.3 + 0.6 * tone) * blink;
				if (tone < 0.26 || (large && tone < 0.78)) {
					ctx.strokeRect(left + 0.5, top + 0.5, size, size);
					if (large && tone > 0.5) ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
				} else {
					ctx.fillRect(left, top, size, size);
				}
			}

			// two short comets circling the frame
			for (let j = 0; j < 2; j++) {
				const head = (age * 0.42 * o.speed + j * 0.5) * perimeter;
				for (let i = 0; i < 4; i++) {
					const [x, y] = perimeterPoint(frame, head - i * 6);
					const size = i === 0 ? 3 : 2;
					ctx.globalAlpha = alpha * [0.95, 0.55, 0.32, 0.16][i];
					ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
				}
			}
			ctx.globalAlpha = 1;
		}

		function drawFrame(o: Options, accent: string) {
			const glyph = glyphs[frame.index];
			if (!glyph || frame.alpha < 0.01) return;
			const a = frame.alpha;
			const x1 = crisp(frame.x1);
			const y1 = crisp(frame.y1);
			const x2 = crisp(frame.x2);
			const y2 = crisp(frame.y2);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.fillStyle = accent;
			ctx.strokeStyle = accent;
			ctx.lineWidth = 1;

			// while a letter is away from home, a dashed line ties it back to its origin
			const away = Math.hypot(glyph.offset.x, glyph.offset.y);
			if (away > 1) {
				const hx = (glyph.box.x1 + glyph.box.x2) / 2;
				const hy = (glyph.box.y1 + glyph.box.y2) / 2;
				ctx.beginPath();
				ctx.moveTo(hx, hy);
				ctx.lineTo(hx + glyph.offset.x, hy + glyph.offset.y);
				ctx.setLineDash([3, 4]);
				ctx.globalAlpha = 0.45 * a;
				ctx.stroke();
				ctx.setLineDash([]);
				ctx.beginPath();
				ctx.rect(Math.round(hx) - 2, Math.round(hy) - 2, 4, 4);
				ctx.globalAlpha = 0.7 * a;
				ctx.fill();
			}

			ctx.beginPath();
			ctx.rect(x1, y1, x2 - x1, y2 - y1);
			ctx.globalAlpha = 0.5 * a;
			ctx.stroke();

			ctx.beginPath();
			for (const [cx, cy] of [
				[x1, y1],
				[x2, y1],
				[x2, y2],
				[x1, y2]
			]) {
				ctx.rect(Math.round(cx) - 2, Math.round(cy) - 2, 5, 5);
			}
			ctx.globalAlpha = 0.95 * a;
			ctx.fill();
			ctx.globalAlpha = 1;

			if (o.specks > 0) drawSpecks(o, a, accent);
			if (!o.labels) return;

			ctx.font = LABEL_FONT;
			ctx.textAlign = 'left';
			ctx.textBaseline = 'bottom';
			ctx.fillStyle = accent;
			ctx.globalAlpha = 0.62 * a;
			const label =
				away > 1
					? `${signed(Math.round(glyph.offset.x))}, ${signed(Math.round(-glyph.offset.y))}`
					: `${glyph.char}  ${Math.round(glyph.box.x2 - glyph.box.x1)} × ${Math.round(glyph.box.y2 - glyph.box.y1)}`;
			ctx.fillText(label, Math.round(frame.x1), Math.round(frame.y1) - 7);
			ctx.globalAlpha = 1;
		}

		/** Rules the font lines across the word; `growth(k)` is how far line k has drawn, 0 to 1. */
		function drawGuides(o: Options, view: Layout, accent: string, alpha: number, growth: (k: number) => number) {
			const pad = Math.max(12, view.size * 0.12);
			const x1 = Math.round(view.left - pad);
			const x2 = Math.round(view.right + pad);
			const roomRight = width - x2 > x1;
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.strokeStyle = accent;
			ctx.fillStyle = accent;
			ctx.lineWidth = 1;
			ctx.font = LABEL_FONT;
			ctx.textBaseline = 'middle';
			ctx.textAlign = roomRight ? 'left' : 'right';
			view.guides.forEach((line, k) => {
				const grow = growth(k);
				if (grow <= 0.001) return;
				const y = crisp(line.y);
				const end = x1 + (x2 - x1) * grow;
				ctx.globalAlpha = alpha * 0.4;
				ctx.beginPath();
				ctx.moveTo(x1, y);
				ctx.lineTo(end, y);
				ctx.stroke();
				ctx.globalAlpha = alpha * 0.9;
				ctx.fillRect(x1 - 1, Math.round(line.y) - 1, 3, 3);
				ctx.fillRect(Math.round(end) - 1, Math.round(line.y) - 1, 3, 3);
				if (o.labels) {
					ctx.globalAlpha = alpha * 0.62 * smoothstep(0.7, 1, grow);
					ctx.fillText(line.label, roomRight ? x2 + 8 : x1 - 8, Math.round(line.y));
				}
			});
			ctx.textAlign = 'left';
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.globalAlpha = 1;
		}

		/** Splits a letter's filled pixels into small squares, each with its own flight path and timing. */
		function cellsOf(glyph: Glyph, view: Layout): Cell[] {
			if (glyph.cells) return glyph.cells;
			const art = glyph.fill;
			const size = Math.max(3, Math.round(view.size / 26));
			const { width: w, height: h } = art.image;
			const cells: Cell[] = [];
			glyph.cells = cells;
			glyph.settleAt = 0;
			const source = art.image.getContext('2d');
			if (!source || w < 2 || h < 2) return cells;
			const data = source.getImageData(0, 0, w, h).data;
			const gx = Math.floor(art.left / size) * size;
			const gy = Math.floor(art.top / size) * size;
			const cols = Math.ceil((art.left + w / dpr - gx) / size) + 1;
			const rows = Math.ceil((art.top + h / dpr - gy) / size) + 1;
			const hit = new Uint8Array(cols * rows);
			for (let py = 0; py < h; py++) {
				for (let px = 0; px < w; px++) {
					if (data[(py * w + px) * 4 + 3] < 24) continue;
					const cx = Math.floor((art.left + px / dpr - gx) / size);
					const cy = Math.floor((art.top + py / dpr - gy) / size);
					hit[cy * cols + cx] = 1;
				}
			}
			// letters further right start later
			const along = clamp01(
				((glyph.box.x1 + glyph.box.x2) / 2 - view.left) / Math.max(1, view.right - view.left)
			);
			hit.forEach((filled, k) => {
				if (!filled) return;
				const angle = noise(glyph.index, k, 1) * Math.PI * 2;
				const distance = view.size * (0.25 + 0.6 * noise(glyph.index, k, 2));
				const start = 0.03 + 0.36 * along + 0.12 * noise(glyph.index, k, 3);
				const land = start + 0.3 + 0.14 * noise(glyph.index, k, 4);
				cells.push({
					x: gx + (k % cols) * size,
					y: gy + Math.floor(k / cols) * size,
					size,
					dx: Math.cos(angle) * distance,
					dy: Math.sin(angle) * distance * 0.7,
					start,
					land
				});
				glyph.settleAt = Math.max(glyph.settleAt, land);
			});
			return cells;
		}

		const cellRect = (x: number, y: number, size: number): [number, number, number, number] => {
			const left = Math.round(x * dpr);
			const top = Math.round(y * dpr);
			return [left, top, Math.round((x + size) * dpr) - left, Math.round((y + size) * dpr) - top];
		};

		function drawAssembling(glyph: Glyph, progress: number, accent: string) {
			const cells = glyph.cells ?? [];
			// landed squares reveal the real letter through a clip, in flight they are plain squares
			ctx.save();
			ctx.beginPath();
			let landed = 0;
			for (const cell of cells) {
				if (progress < cell.land) continue;
				ctx.rect(...cellRect(cell.x, cell.y, cell.size));
				landed++;
			}
			if (landed) {
				ctx.clip();
				blit(ctx, glyph.fill, 0, 0);
			}
			ctx.restore();
			ctx.fillStyle = accent;
			for (const cell of cells) {
				if (progress < cell.start || progress >= cell.land) continue;
				const u = (progress - cell.start) / (cell.land - cell.start);
				const eased = 1 - Math.pow(1 - u, 4);
				const size = cell.size * (0.4 + 0.6 * eased);
				const x = cell.x + (cell.size - size) / 2 + cell.dx * (1 - eased);
				const y = cell.y + (cell.size - size) / 2 + cell.dy * (1 - eased);
				const [left, top, w, h] = cellRect(x, y, size);
				ctx.globalAlpha = Math.min(1, u * 4) * (0.55 + 0.45 * eased);
				ctx.fillRect(left, top, Math.max(1, w), Math.max(1, h));
			}
			ctx.globalAlpha = 1;
		}

		function drawFilling(glyph: Glyph, lead: number, progress: number, view: Layout) {
			const art = glyph.fill;
			const left = Math.floor(art.left * dpr);
			const top = Math.floor(art.top * dpr);
			const w = art.image.width + 2;
			const h = art.image.height + 2;
			const fill = clamp01((progress - 0.24 - 0.28 * lead) / 0.48);
			const spans: [number, number][] = [];
			for (const band of view.bands) {
				const amount = smoothstep(0.3 * band.order, 0.3 * band.order + 0.4, fill);
				if (amount <= 0) continue;
				const span = (band.to - band.from) * amount;
				const y0 = Math.round((band.up ? band.to - span : band.from) * dpr);
				const y1 = Math.round((band.up ? band.to : band.from + span) * dpr);
				if (y1 > y0) spans.push([y0, y1 - y0]);
			}
			// the outline shows everywhere except where a zone has already been filled
			const outline = smoothstep(0.08 + 0.2 * lead, 0.22 + 0.2 * lead, progress);
			if (outline > 0.001) {
				ctx.save();
				ctx.beginPath();
				ctx.rect(left - 2, top - 2, w + 2, h + 2);
				for (const [y, span] of spans) ctx.rect(left - 2, y, w + 2, span);
				ctx.clip('evenodd');
				ctx.globalAlpha = outline;
				blit(ctx, glyph.dashes, 0, 0);
				ctx.restore();
			}
			if (spans.length) {
				ctx.save();
				ctx.beginPath();
				for (const [y, span] of spans) ctx.rect(left - 2, y, w + 2, span);
				ctx.clip();
				blit(ctx, glyph.fill, 0, 0);
				ctx.restore();
			}
			ctx.globalAlpha = 1;
		}

		function kick(index: number) {
			const strength = (layout ? layout.size : 120) * 11;
			kicks.push({ index, at: age, velocity: strength });
			for (let d = 1; d < glyphs.length; d++) {
				const velocity = strength * Math.pow(KICK_DECAY, d);
				if (velocity < 30) break;
				for (const j of [index - d, index + d]) {
					if (j >= 0 && j < glyphs.length) kicks.push({ index: j, at: age + d * 0.055, velocity });
				}
			}
			wake();
		}

		/** Advances every animation by dt and reports whether another frame is needed. */
		function advance(o: Options, view: Layout, dt: number) {
			const damping = 2 * Math.sqrt(SPRING) * (1 - clamp01(o.bounce) * 0.96);

			if (o.intro !== introKind) {
				introKind = o.intro;
				introClock = 0;
			}
			const introOn = introKind !== 'none' && !calm && glyphs.length > 0;
			if (introOn && fontsReady) introClock += dt;
			introProgress = introOn ? clamp01((introClock - INTRO_DELAY) / Math.max(0.3, o.introDuration)) : 1;
			introducing = introOn && introProgress < 1;

			const sweeping = !introducing && o.sweep && !calm && !pointer.inside && dragging < 0;
			if (sweeping) sweepClock += dt * o.speed;
			age += dt;
			let targetX = pointer.x;
			let targetY = pointer.y;
			if (sweeping) {
				targetX = view.left + (view.right - view.left) * (0.5 - 0.5 * Math.cos(sweepClock * 0.45));
				targetY = view.top + (view.bottom - view.top) * (0.45 + 0.1 * Math.sin(sweepClock * 0.8));
			}
			active = !introducing && (pointer.inside || sweeping || dragging >= 0);
			if (active && !lensPlaced) {
				lens.x = targetX;
				lens.y = targetY;
			}
			if (active) {
				const lag = pointer.inside ? 0.05 : 0.22;
				lens.x = approach(lens.x, targetX, dt, lag);
				lens.y = approach(lens.y, targetY, dt, lag);
			}
			lensPlaced = active;
			const lensGoal = o.reveal === 'area' && active && dragging < 0 ? 1 : 0;
			lensAlpha = approach(lensAlpha, lensGoal, dt, 0.16);

			for (let k = kicks.length - 1; k >= 0; k--) {
				if (kicks[k].at > age) continue;
				const glyph = glyphs[kicks[k].index];
				if (glyph) glyph.velocity.y -= kicks[k].velocity;
				kicks.splice(k, 1);
			}

			moving = false;
			glyphs.forEach((glyph, i) => {
				const { offset, velocity } = glyph;
				if (i === dragging) {
					offset.x = approach(offset.x, pointer.x - grab.x, dt, 0.03);
					offset.y = approach(offset.y, pointer.y - grab.y, dt, 0.03);
					velocity.x = velocity.y = 0;
					moving = true;
					return;
				}
				if (Math.abs(offset.x) < 0.05 && Math.abs(offset.y) < 0.05 && Math.hypot(velocity.x, velocity.y) < 0.5) {
					offset.x = offset.y = velocity.x = velocity.y = 0;
					return;
				}
				velocity.x += (-SPRING * offset.x - damping * velocity.x) * dt;
				velocity.y += (-SPRING * offset.y - damping * velocity.y) * dt;
				offset.x += velocity.x * dt;
				offset.y += velocity.y * dt;
				moving = true;
			});

			typing = -1;
			if (introducing && introKind === 'type') {
				const step = 0.86 / glyphs.length;
				const cursorAt = Math.min(glyphs.length - 1, Math.floor(introProgress / step));
				typing = introProgress < 0.93 ? cursorAt : -1;
				glyphs.forEach((glyph, i) => {
					glyph.shown =
						i < cursorAt ? 1 : i === cursorAt ? smoothstep(0, step * 0.3, introProgress - i * step) : 0;
				});
			} else {
				for (const glyph of glyphs) glyph.shown = 1;
			}

			focus = introducing ? typing : dragging >= 0 ? dragging : active ? glyphAt(lens.x, lens.y) : -1;
			if (focus >= 0 && o.selection) {
				const glyph = glyphs[focus];
				const target: Box = {
					x1: glyph.box.x1 + glyph.offset.x - 6,
					y1: glyph.box.y1 + glyph.offset.y - 6,
					x2: glyph.box.x2 + glyph.offset.x + 6,
					y2: glyph.box.y2 + glyph.offset.y + 6
				};
				// start from the target when nothing was framed, otherwise glide from the old letter
				if (frame.index < 0 || frame.alpha < 0.02) Object.assign(frame, target);
				const glide = focus === dragging ? 0.02 : 0.08;
				for (const side of ['x1', 'y1', 'x2', 'y2'] as const) {
					frame[side] = approach(frame[side], target[side], dt, glide);
				}
				frame.index = focus;
			}
			frame.alpha = approach(frame.alpha, focus >= 0 && o.selection ? 1 : 0, dt, 0.1);

			glyphs.forEach((glyph, i) => {
				const target = introducing
					? introKind === 'type' && (i === typing || (typing >= 0 && i > typing))
						? 1
						: 0
					: o.reveal === 'letter' && i === focus && i !== dragging
						? 1
						: 0;
				if (introducing && glyph.shown === 0) glyph.outline = target;
				glyph.outline = approach(glyph.outline, target, dt, 0.09);
				if (Math.abs(glyph.outline - target) > 0.002) moving = true;
				else glyph.outline = target;
			});

			guideAlpha = approach(
				guideAlpha,
				o.guides && !introducing && (focus >= 0 || lensAlpha > 0.4) ? 1 : 0,
				dt,
				0.14
			);

			const hovering = !introducing && focus >= 0 && pointer.inside;
			cursor =
				dragging >= 0 ? 'grabbing' : hovering && o.draggable ? 'grab' : hovering && o.clickKick ? 'pointer' : '';

			return (
				moving ||
				introducing ||
				kicks.length > 0 ||
				(guideAlpha > 0.005 && guideAlpha < 0.995) ||
				Math.abs(lensAlpha - lensGoal) > 0.002 ||
				(frame.alpha > 0.01 && frame.alpha < 0.99)
			);
		}

		function paint(o: Options, view: Layout, accent: string) {
			const progress = introProgress;
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.globalCompositeOperation = 'source-over';
			ctx.globalAlpha = 1;
			ctx.clearRect(0, 0, surface.width, surface.height);

			// a faint trail of outline where a letter has been pushed away from home
			for (const glyph of glyphs) {
				const away = Math.hypot(glyph.offset.x, glyph.offset.y);
				if (away <= 1) continue;
				ctx.globalAlpha = Math.min(1, away / 24) * 0.55;
				blit(ctx, glyph.dashes, 0, 0);
				ctx.globalAlpha = 1;
			}

			if (introducing && introKind === 'metrics') {
				drawGuides(o, view, accent, 1 - smoothstep(0.84, 1, progress), (k) =>
					smoothstep(0.02 + 0.04 * k, 0.2 + 0.04 * k, progress)
				);
			} else if (guideAlpha > 0.005) {
				drawGuides(o, view, accent, guideAlpha * 0.6, () => 1);
			}

			glyphs.forEach((glyph, i) => {
				if (introducing && introKind === 'assemble') {
					cellsOf(glyph, view);
					if (progress < glyph.settleAt) {
						drawAssembling(glyph, progress, accent);
						return;
					}
				}
				if (introducing && introKind === 'metrics') {
					const lead = glyphs.length > 1 ? i / (glyphs.length - 1) : 0;
					if (progress < 0.72 + 0.28 * lead) {
						drawFilling(glyph, lead, progress, view);
						return;
					}
				}
				if (glyph.shown < 0.001) return;
				if (glyph.outline < 0.999) {
					ctx.globalAlpha = (1 - glyph.outline) * glyph.shown;
					blit(ctx, glyph.fill, glyph.offset.x, glyph.offset.y);
				}
				if (glyph.outline > 0.001) {
					ctx.globalAlpha = glyph.outline * glyph.shown;
					blit(ctx, glyph.dashes, glyph.offset.x, glyph.offset.y);
				}
				ctx.globalAlpha = 1;
			});

			if (lensAlpha > 0.001) drawLens(o);
			drawFrame(o, accent);
		}

		function tick(now: number) {
			frameId = 0;
			const o = options;
			if (sizeDirty) {
				sizeDirty = false;
				width = Math.max(1, host.clientWidth);
				height = Math.max(1, host.clientHeight);
				dpr = Math.min(devicePixelRatio || 1, 2);
				const pixelWidth = Math.round(width * dpr);
				const pixelHeight = Math.round(height * dpr);
				if (surface.width !== pixelWidth) surface.width = pixelWidth;
				if (surface.height !== pixelHeight) surface.height = pixelHeight;
			}
			const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
			last = now;
			const { ink, accent } = palette(o);
			const view = layoutFor(o, ink);
			const settling = advance(o, view, dt);
			paint(o, view, accent);
			if ((active || settling) && inView && alive) frameId = requestAnimationFrame(tick);
		}

		wake = () => {
			if (frameId || !inView || !alive) return;
			last = performance.now();
			frameId = requestAnimationFrame(tick);
		};

		// stable reference for observers and listeners, since `wake` is swapped out on teardown
		const nudge = () => wake();
		const resize = () => {
			sizeDirty = true;
			wake();
		};

		function locate(event: PointerEvent) {
			const rect = host.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
		}
		const onMove = (event: PointerEvent) => {
			locate(event);
			pointer.inside = true;
			wake();
		};
		const onLeave = () => {
			if (dragging >= 0) return;
			pointer.inside = false;
			wake();
		};
		const onDown = (event: PointerEvent) => {
			locate(event);
			pointer.inside = true;
			const primary = event.pointerType !== 'mouse' || event.button === 0;
			const index = introducing || !primary ? -1 : glyphAt(pointer.x, pointer.y);
			Object.assign(press, { x: pointer.x, y: pointer.y, time: performance.now(), index });
			if (draggable && index >= 0) {
				dragging = index;
				grab.x = pointer.x - glyphs[index].offset.x;
				grab.y = pointer.y - glyphs[index].offset.y;
				host.setPointerCapture?.(event.pointerId);
			}
			wake();
		};
		const onUp = (event: PointerEvent) => {
			if (dragging >= 0) {
				dragging = -1;
				host.releasePointerCapture?.(event.pointerId);
				const rect = host.getBoundingClientRect();
				pointer.inside =
					event.clientX >= rect.left &&
					event.clientX <= rect.right &&
					event.clientY >= rect.top &&
					event.clientY <= rect.bottom;
			}
			// a short press that barely moved is a click, not a drag
			if (
				event.type === 'pointerup' &&
				press.index >= 0 &&
				clickKick &&
				!calm &&
				performance.now() - press.time < 450
			) {
				const rect = host.getBoundingClientRect();
				if (Math.hypot(event.clientX - rect.left - press.x, event.clientY - rect.top - press.y) < 6) {
					kick(press.index);
				}
			}
			press.index = -1;
			wake();
		};

		const passive = { passive: true };
		host.addEventListener('pointermove', onMove, passive);
		host.addEventListener('pointerenter', onMove, passive);
		host.addEventListener('pointerdown', onDown, passive);
		host.addEventListener('pointerup', onUp, passive);
		host.addEventListener('pointercancel', onUp, passive);
		host.addEventListener('pointerleave', onLeave, passive);

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(host);
		const viewObserver = new IntersectionObserver(([entry]) => {
			inView = entry.isIntersecting;
			wake();
		});
		viewObserver.observe(host);
		// colour inherited from the page can change with a theme class or attribute
		const themeObserver = new MutationObserver(nudge);
		themeObserver.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['class', 'style', 'data-theme']
		});
		const scheme = matchMedia('(prefers-color-scheme: dark)');
		scheme.addEventListener('change', nudge);
		const fontsDone = () => {
			fontsReady = true;
			refit();
		};
		document.fonts?.ready.then(fontsDone, fontsDone);

		resize();

		return () => {
			alive = false;
			cancelAnimationFrame(frameId);
			wake = () => {};
			cursor = '';
			resizeObserver.disconnect();
			viewObserver.disconnect();
			themeObserver.disconnect();
			scheme.removeEventListener('change', nudge);
			host.removeEventListener('pointermove', onMove);
			host.removeEventListener('pointerenter', onMove);
			host.removeEventListener('pointerdown', onDown);
			host.removeEventListener('pointerup', onUp);
			host.removeEventListener('pointercancel', onUp);
			host.removeEventListener('pointerleave', onLeave);
		};
	}
</script>

<div
	bind:this={root}
	class={['tech-text', className]}
	style:cursor={cursor || undefined}
	{style}
	role="img"
	aria-label={text}
>
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	.tech-text {
		position: relative;
		width: 100%;
		height: 100%;
		touch-action: pan-y;
		user-select: none;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
