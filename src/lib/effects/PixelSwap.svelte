<script module lang="ts">
	export type PixelSwapPattern =
		| 'pointer'
		| 'random'
		| 'center'
		| 'edges'
		| 'left-to-right'
		| 'right-to-left'
		| 'top-to-bottom'
		| 'bottom-to-top'
		| 'diagonal'
		| 'spiral';
	export type PixelSwapTrigger = 'hover' | 'click' | 'none';

	interface Point {
		x: number;
		y: number;
	}

	/** Pixel centres in px (cx, cy) and as 0..1 grid positions (gx, gy). */
	interface Grid {
		count: number;
		size: number;
		gap: number;
		width: number;
		height: number;
		cx: Float32Array;
		cy: Float32Array;
		gx: Float32Array;
		gy: Float32Array;
	}

	/** One running reveal: a spring per pixel that flips at its own time. */
	interface Run {
		mode: 'intro' | 'swap';
		grid: Grid;
		value: Float32Array;
		velocity: Float32Array;
		flipAt: Float64Array;
		target: Uint8Array;
		goal: number;
		last: number;
		running: boolean;
		frame: number;
	}

	const MAX_PIXELS = 600;
	const STEP = 1 / 240;
	const PATTERNS: PixelSwapPattern[] = [
		'pointer',
		'random',
		'center',
		'edges',
		'left-to-right',
		'right-to-left',
		'top-to-bottom',
		'bottom-to-top',
		'diagonal',
		'spiral'
	];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smoothstep = (from: number, to: number, value: number) => {
		const t = clamp((value - from) / (to - from), 0, 1);
		return t * t * (3 - 2 * t);
	};
	const hash = (index: number) => {
		let h = Math.imul(index + 1, 0x27d4eb2d);
		h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
		h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
		return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
	};
	const round = (value: number) => Math.round(value * 10) / 10;

	function buildGrid(width: number, height: number, pixelSize: number, gap: number): Grid {
		let size = pixelSize;
		const fit = () => [
			Math.max(1, Math.ceil((width + gap) / (size + gap))),
			Math.max(1, Math.ceil((height + gap) / (size + gap)))
		];
		let [columns, rows] = fit();
		if (columns * rows > MAX_PIXELS) {
			size = Math.ceil(size * Math.sqrt((columns * rows) / MAX_PIXELS));
			[columns, rows] = fit();
		}
		const stride = size + gap;
		const left = (width - (columns * stride - gap)) / 2;
		const top = (height - (rows * stride - gap)) / 2;
		const count = columns * rows;
		const grid: Grid = {
			count,
			size,
			gap,
			width,
			height,
			cx: new Float32Array(count),
			cy: new Float32Array(count),
			gx: new Float32Array(count),
			gy: new Float32Array(count)
		};
		for (let row = 0; row < rows; row++)
			for (let column = 0; column < columns; column++) {
				const i = row * columns + column;
				grid.cx[i] = left + column * stride + size / 2;
				grid.cy[i] = top + row * stride + size / 2;
				grid.gx[i] = columns > 1 ? column / (columns - 1) : 0.5;
				grid.gy[i] = rows > 1 ? row / (rows - 1) : 0.5;
			}
		return grid;
	}

	/** When a pixel flips, 0 (first) to 1 (last). */
	function orderOf(grid: Grid, i: number, pattern: PixelSwapPattern, point: Point | null) {
		const x = grid.gx[i];
		const y = grid.gy[i];
		switch (pattern) {
			case 'random':
				return hash(i + 11);
			case 'center':
				return Math.hypot(x - 0.5, y - 0.5) / Math.SQRT1_2;
			case 'edges':
				return 1 - Math.min(x, 1 - x, y, 1 - y) * 2;
			case 'left-to-right':
				return x;
			case 'right-to-left':
				return 1 - x;
			case 'top-to-bottom':
				return y;
			case 'bottom-to-top':
				return 1 - y;
			case 'diagonal':
				return (x + y) / 2;
			case 'spiral': {
				const angle = (Math.atan2(y - 0.5, x - 0.5) + Math.PI) / (Math.PI * 2);
				return (angle + Math.hypot(x - 0.5, y - 0.5) / Math.SQRT1_2) / 2;
			}
		}
		// pointer: a ripple out from where the cursor came in, or from the centre
		const px = point?.x ?? grid.width / 2;
		const py = point?.y ?? grid.height / 2;
		const { width: w, height: h } = grid;
		const reach = Math.max(
			Math.hypot(px, py),
			Math.hypot(w - px, py),
			Math.hypot(px, h - py),
			Math.hypot(w - px, h - py),
			1
		);
		return Math.hypot(grid.cx[i] - px, grid.cy[i] - py) / reach;
	}

	/** An SVG path for one square pixel, optionally rounded and turned by `angle` radians. */
	function pixelPath(x: number, y: number, half: number, radius: number, angle: number) {
		if (!angle) {
			const [x0, x1, y0, y1] = [x - half, x + half, y - half, y + half].map(round);
			if (radius < 0.2) return `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
			const r = round(radius);
			const arc = `A${r} ${r} 0 0 1`;
			return `M${round(x0 + r)} ${y0}H${round(x1 - r)}${arc} ${x1} ${round(y0 + r)}V${round(y1 - r)}${arc} ${round(x1 - r)} ${y1}H${round(x0 + r)}${arc} ${x0} ${round(y1 - r)}V${round(y0 + r)}${arc} ${round(x0 + r)} ${y0}Z`;
		}
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		const at = (u: number, v: number) => `${round(x + u * cos - v * sin)} ${round(y + u * sin + v * cos)}`;
		const h = half;
		if (radius < 0.2) return `M${at(-h, -h)}L${at(h, -h)}L${at(h, h)}L${at(-h, h)}Z`;
		const r = round(radius);
		const k = h - radius;
		const arc = `A${r} ${r} 0 0 1`;
		return `M${at(-k, -h)}L${at(k, -h)}${arc} ${at(h, -k)}L${at(h, k)}${arc} ${at(k, h)}L${at(-k, h)}${arc} ${at(-h, k)}L${at(-h, -k)}${arc} ${at(-k, -h)}Z`;
	}
</script>

<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';

	interface Props {
		/** Shown at rest. */
		firstContent?: Snippet;
		/** Built in pixel by pixel when active. */
		secondContent?: Snippet;
		/** Order the pixels flip in. */
		pattern?: PixelSwapPattern;
		/** Edge of one pixel, in px; grows on large boxes to stay under 600 pixels. */
		pixelSize?: number;
		/** Space between pixels, in px. */
		gap?: number;
		/** Corner rounding while a pixel grows, 0 (square) to 50 (round). */
		pixelRadius?: number;
		/** Size a pixel pops in at, 0 to 0.9. */
		pixelScale?: number;
		/** Turn a pixel makes while it grows, in degrees. */
		pixelSpin?: number;
		/** Time from the first pixel flipping to the last, in ms. */
		duration?: number;
		/** Spring period of one pixel, in ms. */
		pixelDuration?: number;
		/** Mix of random order into the pattern, 0 to 1. */
		randomness?: number;
		/** Overshoot of each pixel, 0 to 1. */
		bounce?: number;
		/** What swaps it; 'none' leaves it to `active`. */
		trigger?: PixelSwapTrigger;
		/** Build the first content in on mount. */
		intro?: boolean;
		/** Start on the second content. */
		initialActive?: boolean;
		/** Controls which content shows; leave out to let the trigger decide. */
		active?: boolean;
		onActiveChange?: (active: boolean) => void;
		onComplete?: (active: boolean) => void;
		/** A CSS aspect-ratio. */
		aspectRatio?: string;
		class?: string;
		style?: string;
	}

	let {
		firstContent,
		secondContent,
		pattern = 'pointer',
		pixelSize = 48,
		gap = 0,
		pixelRadius = 0,
		pixelScale = 0,
		pixelSpin = 0,
		duration = 400,
		pixelDuration = 350,
		randomness = 0.2,
		bounce = 0.3,
		trigger = 'hover',
		intro = true,
		initialActive = false,
		active,
		onActiveChange,
		onComplete,
		aspectRatio = '16 / 10',
		class: className,
		style
	}: Props = $props();

	const startShown = untrack(() => active ?? initialActive);
	// `shown` drives the markup; the plain copies below are read by the frame loop
	let shown = $state(startShown);
	let root: HTMLDivElement;
	let first: HTMLDivElement;
	let second: HTMLDivElement;
	let showing = startShown;
	let wanted = startShown;
	let entry: Point | null = null;
	let run: Run | null = null;
	let waiting = false;

	const controlled = $derived(active !== undefined);
	const options = $derived({
		pattern: PATTERNS.includes(pattern) ? pattern : 'pointer',
		pixelSize: Math.max(8, Math.round(pixelSize)),
		gap: Math.max(0, gap),
		pixelRadius: clamp(pixelRadius, 0, 50),
		pixelScale: clamp(pixelScale, 0, 0.9),
		pixelSpin: (clamp(pixelSpin, -360, 360) * Math.PI) / 180,
		duration: Math.max(0, duration),
		pixelDuration: Math.max(60, pixelDuration),
		randomness: clamp(randomness, 0, 1),
		bounce: clamp(bounce, 0, 1)
	});

	function setLayer(layer: HTMLDivElement, visible: boolean, clip = '') {
		layer.dataset.visible = String(visible);
		layer.style.clipPath = clip;
	}

	function settle(to: boolean) {
		setLayer(second, to);
		setLayer(first, !to);
		showing = shown = to;
		onComplete?.(to);
	}

	function finish() {
		const current = run!;
		current.running = false;
		root.removeAttribute('data-swapping');
		if (current.mode === 'intro') {
			setLayer(first, !showing);
			current.mode = 'swap';
			if (wanted !== showing) request(wanted, entry);
			return;
		}
		settle(current.goal === 1);
	}

	function tick(now: number) {
		const current = run;
		if (!current) return;
		const o = options;
		const { grid, value, velocity, flipAt, target } = current;
		const elapsed = clamp((now - current.last) / 1000, 0, 1 / 20);
		current.last = now;
		const omega = (Math.PI * 2) / (o.pixelDuration / 1000);
		const zeta = clamp(1 - o.bounce, 0.15, 1);
		const steps = Math.max(1, Math.ceil(elapsed / STEP));
		const dt = elapsed / steps;
		const pop = o.pixelScale;
		const half = grid.size / 2;
		// grown pixels swell by half the gap plus a hair, so neighbours close without seams
		const cover = grid.gap / 2 + 0.5;
		let moving = false;
		let path = '';

		for (let i = 0; i < grid.count; i++) {
			if (now >= flipAt[i] && target[i] !== current.goal) {
				target[i] = current.goal;
				if (target[i] === 1 && value[i] < pop) value[i] = pop;
			}
			let x = value[i];
			let v = velocity[i];
			const goal = target[i];
			for (let n = 0; n < steps; n++) {
				v += (-omega * omega * (x - goal) - 2 * zeta * omega * v) * dt;
				x += v * dt;
			}
			if (goal === 0 && x <= pop) x = v = 0;
			if (Math.abs(x - goal) > 0.001 || Math.abs(v) > 0.01 || now < flipAt[i]) moving = true;
			else {
				x = goal;
				v = 0;
			}
			value[i] = x;
			velocity[i] = v;
			if (x <= 0.002) continue;
			const grown = smoothstep(0.6, 0.93, x);
			const size = Math.min(x * 1.08, 1.25) * (half + cover * grown);
			const radius = Math.min(size, (o.pixelRadius / 50) * size * (1 - grown));
			path += pixelPath(grid.cx[i], grid.cy[i], size, radius, o.pixelSpin * (1 - x));
		}

		setLayer(current.mode === 'intro' ? first : second, path !== '', path ? `path('${path}')` : '');
		if (moving) current.frame = requestAnimationFrame(tick);
		else finish();
	}

	function launch(mode: Run['mode'], to: boolean, point: Point | null) {
		const { clientWidth: width, clientHeight: height } = root;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches || !width || !height) return false;
		const o = options;
		const now = performance.now();
		let current = run;
		// a swap that is still running is turned around in place
		if (!current?.running) {
			const grid = buildGrid(width, height, o.pixelSize, o.gap);
			const start = mode === 'intro' || !showing ? 0 : 1;
			current = run = {
				mode,
				grid,
				value: new Float32Array(grid.count).fill(start),
				velocity: new Float32Array(grid.count),
				flipAt: new Float64Array(grid.count),
				target: new Uint8Array(grid.count).fill(start),
				goal: start,
				last: now,
				running: true,
				frame: run?.frame ?? 0
			};
		}
		current.goal = to ? 1 : 0;
		const { grid } = current;
		const orders = new Float32Array(grid.count);
		let earliest = Infinity;
		for (let i = 0; i < grid.count; i++) {
			orders[i] =
				orderOf(grid, i, o.pattern, point) * (1 - o.randomness) + hash(i) * o.randomness;
			const settled =
				current.target[i] === current.goal && Math.abs(current.value[i] - current.goal) < 0.001;
			if (!settled) earliest = Math.min(earliest, orders[i]);
		}
		if (earliest === Infinity) earliest = 0;
		for (let i = 0; i < grid.count; i++)
			current.flipAt[i] = now + Math.max(0, orders[i] - earliest) * o.duration;
		root.setAttribute('data-swapping', '');
		if (mode === 'swap') setLayer(first, true);
		cancelAnimationFrame(current.frame);
		current.frame = requestAnimationFrame(tick);
		return true;
	}
	function request(to: boolean, point: Point | null) {
		if (waiting || (run?.running && run.mode === 'intro')) return;
		if (!run?.running && showing === to) return;
		if (!launch('swap', to, point)) settle(to);
	}

	function ask(next: boolean, point: Point | null) {
		wanted = next;
		entry = point;
		onActiveChange?.(next);
		if (!controlled) request(next, point);
	}

	$effect(() => {
		const next = active;
		if (next === undefined) return;
		untrack(() => {
			wanted = next;
			request(next, entry);
		});
	});

	onMount(() => {
		const stop = () => {
			if (run) {
				cancelAnimationFrame(run.frame);
				run.running = false;
			}
		};
		if (!untrack(() => intro) || showing) return stop;

		// wait for images in the first layer so the intro does not build in blank pixels
		const images = [...first.querySelectorAll('img')].filter((image) => !image.complete);
		let started = false;
		let timer = 0;
		const begin = () => {
			if (started) return;
			started = true;
			clearTimeout(timer);
			waiting = false;
			if (launch('intro', true, null)) return;
			setLayer(first, true);
			if (wanted !== showing) request(wanted, entry);
		};
		let left = images.length;
		const loaded = () => {
			if (--left <= 0) begin();
		};
		setLayer(first, false);
		if (!images.length) begin();
		else {
			waiting = true;
			for (const image of images) {
				image.addEventListener('load', loaded, { once: true });
				image.addEventListener('error', loaded, { once: true });
			}
			timer = window.setTimeout(begin, 3000);
		}
		return () => {
			started = true;
			clearTimeout(timer);
			waiting = false;
			for (const image of images) {
				image.removeEventListener('load', loaded);
				image.removeEventListener('error', loaded);
			}
			stop();
		};
	});

	function pointOf(event: MouseEvent): Point | null {
		// keyboard clicks report 0,0: no point, so the ripple starts in the centre
		if (event.detail === 0 && event.clientX === 0 && event.clientY === 0) return null;
		const rect = root.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	const handlers = $derived.by((): Record<string, unknown> => {
		if (trigger === 'hover')
			return {
				tabindex: 0,
				onpointerenter: (event: PointerEvent) => {
					if (event.pointerType !== 'touch') ask(true, pointOf(event));
				},
				onpointerleave: (event: PointerEvent) => {
					if (event.pointerType !== 'touch') ask(false, pointOf(event));
				},
				// touch and keyboard toggle instead of hovering
				onclick: (event: MouseEvent) => {
					const touch = (event as PointerEvent).pointerType === 'touch';
					if (event.detail === 0 || touch) ask(!wanted, pointOf(event));
				},
				onfocusin: (event: FocusEvent) => {
					const target = event.currentTarget as HTMLElement;
					if (event.target === target && target.matches(':focus-visible')) ask(true, null);
				},
				onfocusout: () => ask(false, null)
			};
		if (trigger === 'click')
			return {
				role: 'button',
				tabindex: 0,
				'aria-pressed': shown,
				onclick: (event: MouseEvent) => ask(!wanted, pointOf(event)),
				onkeydown: (event: KeyboardEvent) => {
					if (event.key !== 'Enter' && event.key !== ' ') return;
					event.preventDefault();
					ask(!wanted, null);
				}
			};
		return {};
	});
</script>

<div
	bind:this={root}
	class={['pixel-swap', className]}
	style:aspect-ratio={aspectRatio}
	{style}
	data-active={shown ? '' : undefined}
	{...handlers}
>
	<div bind:this={first} class="layer" data-visible={String(!shown)} aria-hidden={shown}>
		{@render firstContent?.()}
	</div>
	<div bind:this={second} class="layer second" data-visible={String(shown)} aria-hidden={!shown}>
		{@render secondContent?.()}
	</div>
</div>

<style>
	.pixel-swap {
		position: relative;
		isolation: isolate;
		width: 100%;
		overflow: hidden;
		outline: none;
	}
	.pixel-swap:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 3px;
	}
	.layer {
		position: absolute;
		inset: 0;
		z-index: 0;
		width: 100%;
		height: 100%;
	}
	.second {
		z-index: 1;
	}
	.layer[data-visible='false'] {
		visibility: hidden;
	}
</style>
