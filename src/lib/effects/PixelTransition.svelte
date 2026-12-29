<script module lang="ts">
	export type PixelTransitionPattern = 'random' | 'dither' | 'ripple' | 'wipe';
	export type PixelTransitionAnimation = 'pop' | 'grow' | 'fade';
	export type PixelTransitionShape = 'square' | 'rounded' | 'circle';

	type Point = { x: number; y: number };
	type Edge = 'left' | 'right' | 'top' | 'bottom';

	const PATTERNS: PixelTransitionPattern[] = ['random', 'dither', 'ripple', 'wipe'];
	const ANIMATIONS: PixelTransitionAnimation[] = ['pop', 'grow', 'fade'];
	const SHAPES: PixelTransitionShape[] = ['square', 'rounded', 'circle'];
	const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
	// share of each half of the transition one pixel spends growing or fading
	const WINDOW = 0.35;
	// share at the end of covering, and the start of clearing, where the gaps close up
	const SEAL = 0.22;
	const TONES = 5;
	// opacity steps for the fade animation, so pixels batch into few fills
	const LEVELS = 16;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smooth = (t: number) => t * t * (3 - 2 * t);
	const pick = <T,>(options: T[], value: T) => (options.includes(value) ? value : options[0]);

	const hash = (x: number, y: number, seed: number) => {
		let h =
			Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 1, 0x165667b1) ^ Math.imul(seed + 1, 0x2c1b3c6d);
		h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
		h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
		return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
	};
</script>

<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';

	interface Props {
		/** Shown at rest. */
		firstContent: Snippet;
		/** Shown once the pixels clear. */
		secondContent: Snippet;
		/** Pixels across, 2 to 80. */
		gridSize?: number;
		/** Any CSS colour. */
		pixelColor?: string;
		/** Mixes lighter or darker tones into the pixels, 0 to 1. */
		mosaic?: number;
		/** Time to cover, and again to clear, in seconds. */
		animationStepDuration?: number;
		/** Order the pixels come and go in. */
		pattern?: PixelTransitionPattern;
		/** Noise mixed into the ripple and wipe orders, 0 to 1. */
		randomness?: number;
		pixelAnimation?: PixelTransitionAnimation;
		pixelShape?: PixelTransitionShape;
		/** Space between pixels while they move, in px. */
		gap?: number;
		/** Frame rate cap for a choppier look; 0 draws every frame. */
		fps?: number;
		trigger?: 'hover' | 'click';
		/** Shows the second content; left out, the trigger decides. */
		active?: boolean;
		/** Stay on the second content once it shows. */
		once?: boolean;
		onActiveChange?: (active: boolean) => void;
		/** Height as a share of the width ('125%'), or a CSS aspect ratio ('4 / 5'). */
		aspectRatio?: string;
		class?: string;
		style?: string;
	}

	let {
		firstContent,
		secondContent,
		gridSize = 10,
		pixelColor = 'var(--nu-brand-500, #19b378)',
		mosaic = 0,
		animationStepDuration = 0.4,
		pattern = 'random',
		randomness = 0.3,
		pixelAnimation = 'pop',
		pixelShape = 'square',
		gap = 0,
		fps = 0,
		trigger = 'hover',
		active,
		once = false,
		onActiveChange,
		aspectRatio = '100%',
		class: className,
		style = ''
	}: Props = $props();

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;

	const initial = untrack(() => (active ? 1 : 0));
	/** Which content is visible: 0 first, 1 second. */
	let shown = $state(initial);
	/** Which content the transition is heading to. */
	let goal = initial;
	let go: ((next: number, point: Point | null) => void) | undefined;
	let pendingPoint: Point | null = null;
	let hovering = false;
	let focused = false;
	let pointerType = 'mouse';

	const hover = $derived(trigger !== 'click');
	const ratio = $derived(String(aspectRatio).trim());
	// a percentage pads the height; anything else is a CSS aspect-ratio
	const padded = $derived(ratio.endsWith('%'));

	onMount(() => {
		const ctx = canvas.getContext('2d');
		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		if (!ctx) return;
		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const run = {
			progress: 0,
			base: initial,
			seed: 1,
			origin: { x: 0.5, y: 0.5 },
			edge: 'left' as Edge,
			tones: [] as string[],
			toneKey: '',
			dpr: 1
		};
		let raf = 0;
		let last = 0;
		let drawnAt = 0;

		// read the colour through CSS so custom properties work, then fade it towards black or white
		const resolveTones = () => {
			canvas.style.color = pixelColor;
			const computed = getComputedStyle(canvas).color;
			canvas.style.color = '';
			let rgba = [255, 255, 255, 1];
			if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = computed;
				probe.fillRect(0, 0, 1, 1);
				const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
				rgba = [r, g, b, a / 255];
			}
			const amount = clamp(mosaic, 0, 1);
			const light = (0.2126 * rgba[0] + 0.7152 * rgba[1] + 0.0722 * rgba[2]) / 255 > 0.5;
			const toward = light ? 0 : 255;
			run.tones = Array.from({ length: TONES }, (_, index) => {
				const mix = amount * 0.5 * (index / (TONES - 1));
				const [r, g, b] = rgba.slice(0, 3).map((value) => Math.round(value + (toward - value) * mix));
				return `rgba(${r}, ${g}, ${b}, ${rgba[3]})`;
			});
			run.toneKey = `${pixelColor}|${mosaic}`;
		};

		/** Delay of one pixel in its half of the transition, 0 to 1. */
		const delayOf = (col: number, row: number, cx: number, cy: number, far: number) => {
			const noise = hash(col, row, run.seed);
			const order = pick(PATTERNS, pattern);
			if (order === 'random') return noise;
			if (order === 'dither') return (BAYER[(row & 3) * 4 + (col & 3)] + noise) / 16;
			const { width, height } = canvas;
			const along =
				order === 'ripple'
					? Math.hypot(cx - run.origin.x * width, cy - run.origin.y * height) / Math.max(1, far)
					: { left: cx / width, right: 1 - cx / width, top: cy / height, bottom: 1 - cy / height }[
							run.edge
						];
			const mix = clamp(randomness, 0, 1);
			return clamp(along, 0, 1) * (1 - mix) + noise * mix;
		};

		const draw = () => {
			const { width, height } = canvas;
			ctx.globalAlpha = 1;
			ctx.clearRect(0, 0, width, height);
			const { progress } = run;
			if (progress <= 0 || progress >= 1) return;
			if (run.toneKey !== `${pixelColor}|${mosaic}`) resolveTones();

			const animation = pick(ANIMATIONS, pixelAnimation);
			const shape = pick(SHAPES, pixelShape);
			const covering = progress < 0.5;
			const local = covering ? progress * 2 : progress * 2 - 1;
			const seal = covering
				? smooth(clamp((local - 1 + SEAL) / SEAL, 0, 1))
				: 1 - smooth(clamp(local / SEAL, 0, 1));
			const cols = clamp(Math.round(gridSize), 2, 80);
			const cell = width / cols;
			const rows = Math.ceil(height / cell);
			const top = (height - rows * cell) / 2;
			const spacing = Math.min(cell * 0.8, Math.max(0, gap) * run.dpr) * (1 - seal);
			const ox = run.origin.x * width;
			const oy = run.origin.y * height;
			const far = Math.max(
				Math.hypot(ox, oy),
				Math.hypot(width - ox, oy),
				Math.hypot(ox, height - oy),
				Math.hypot(width - ox, height - oy)
			);
			// one path per tone and opacity, so the whole grid takes a handful of fills
			const paths = new Map<number, Path2D>();

			for (let row = 0; row < rows; row++) {
				const y0 = top + row * cell;
				const cy = y0 + cell / 2;
				for (let col = 0; col < cols; col++) {
					const x0 = col * cell;
					const cx = x0 + cell / 2;
					const delay = delayOf(col, row, cx, cy, far);
					let amount: number;
					if (animation === 'pop') amount = local >= delay === covering ? 1 : 0;
					else {
						const t = smooth(clamp((local - delay * (1 - WINDOW)) / WINDOW, 0, 1));
						amount = covering ? t : 1 - t;
					}
					if (amount <= 0.002) continue;

					const side = (animation === 'grow' ? cell * amount : cell) - spacing;
					if (side <= 0) continue;
					const level = animation === 'fade' ? Math.max(1, Math.round(amount * LEVELS)) : LEVELS;
					const tone = mosaic > 0 ? Math.floor(hash(col, row, 7) * TONES) : 0;
					const key = tone * (LEVELS + 1) + level;
					let path = paths.get(key);
					if (!path) paths.set(key, (path = new Path2D()));

					if (shape === 'circle') {
						const radius = (side / 2) * (1 + 0.45 * seal);
						path.moveTo(cx + radius, cy);
						path.arc(cx, cy, radius, 0, Math.PI * 2);
					} else if (shape === 'rounded' && seal < 1 && path.roundRect) {
						path.roundRect(cx - side / 2, cy - side / 2, side, side, side * 0.3 * (1 - seal));
					} else if (side >= cell - 0.01) {
						// whole pixels snap to device pixels so no hairlines show between them
						const left = Math.round(x0);
						const upper = Math.round(y0);
						path.rect(left, upper, Math.round(x0 + cell) - left, Math.round(y0 + cell) - upper);
					} else {
						path.rect(cx - side / 2, cy - side / 2, side, side);
					}
				}
			}

			paths.forEach((path, key) => {
				ctx.globalAlpha = (key % (LEVELS + 1)) / LEVELS;
				ctx.fillStyle = run.tones[Math.floor(key / (LEVELS + 1))] ?? run.tones[0];
				ctx.fill(path);
			});
			ctx.globalAlpha = 1;
		};

		const frame = (now: number) => {
			raf = 0;
			const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
			last = now;
			const aim = goal === run.base ? 0 : 1;
			// reduced motion swaps the content in one step
			const step = still.matches ? 1 : dt / (2 * Math.max(0.05, animationStepDuration));
			run.progress =
				aim > run.progress ? Math.min(aim, run.progress + step) : Math.max(aim, run.progress - step);
			const settled = run.progress === aim;
			if (settled && aim === 1) {
				run.base = 1 - run.base;
				run.progress = 0;
			}
			const cap = clamp(fps, 0, 120);
			if (settled || !cap || now - drawnAt >= 1000 / cap - 2) {
				drawnAt = now;
				shown = run.progress >= 0.5 ? 1 - run.base : run.base;
				draw();
			}
			if (!settled) raf = requestAnimationFrame(frame);
		};

		const begin = (point: Point | null) => {
			const rect = root.getBoundingClientRect();
			const x = point ? clamp((point.x - rect.left) / Math.max(1, rect.width), 0, 1) : 0.5;
			const y = point ? clamp((point.y - rect.top) / Math.max(1, rect.height), 0, 1) : 0.5;
			run.origin = { x, y };
			run.seed = Math.floor(Math.random() * 65536);
			const distances: [Edge, number][] = [
				['left', x * rect.width],
				['right', (1 - x) * rect.width],
				['top', y * rect.height],
				['bottom', (1 - y) * rect.height]
			];
			// a wipe starts from the edge nearest the pointer
			run.edge = point ? distances.reduce((a, b) => (b[1] < a[1] ? b : a))[0] : 'left';
			resolveTones();
		};

		go = (next, point) => {
			if (next === goal || (!next && once)) return;
			goal = next;
			if (run.progress === 0 && next !== run.base) begin(point);
			if (raf) return;
			last = drawnAt = 0;
			raf = requestAnimationFrame(frame);
		};

		const resize = () => {
			run.dpr = Math.min(devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(root.clientWidth * run.dpr));
			canvas.height = Math.max(1, Math.round(root.clientHeight * run.dpr));
			draw();
		};
		const observer = new ResizeObserver(resize);
		observer.observe(root);

		return () => {
			cancelAnimationFrame(raf);
			observer.disconnect();
			go = undefined;
		};
	});

	// controlled use: follow the active prop, starting from where the pointer was
	$effect(() => {
		const next = active;
		untrack(() => {
			if (next === undefined) return;
			go?.(next ? 1 : 0, pendingPoint);
			pendingPoint = null;
		});
	});

	function request(next: boolean, point: Point | null) {
		if (!go || (!next && once && goal === 1)) return;
		if (active === undefined) go(next ? 1 : 0, point);
		else pendingPoint = point;
		onActiveChange?.(next);
	}

	const pointOf = (event: MouseEvent): Point => ({ x: event.clientX, y: event.clientY });

	function onpointerenter(event: PointerEvent) {
		if (event.pointerType === 'touch') return;
		hovering = true;
		if (hover) request(true, pointOf(event));
	}

	function onpointerleave(event: PointerEvent) {
		if (event.pointerType === 'touch') return;
		hovering = false;
		if (hover && !focused) request(false, pointOf(event));
	}

	function onclick(event: MouseEvent) {
		// hover mode still toggles on tap, where there is no hover
		if (hover && pointerType !== 'touch') return;
		request(goal !== 1, pointOf(event));
	}

	function onfocusin(event: FocusEvent) {
		const current = event.currentTarget as HTMLElement;
		if (!hover || current.contains(event.relatedTarget as Node | null)) return;
		if (!(event.target as HTMLElement).matches(':focus-visible')) return;
		focused = true;
		request(true, null);
	}

	function onfocusout(event: FocusEvent) {
		const current = event.currentTarget as HTMLElement;
		if (!focused || current.contains(event.relatedTarget as Node | null)) return;
		focused = false;
		if (!hovering) request(false, null);
	}

	function onkeydown(event: KeyboardEvent) {
		if (hover || event.target !== event.currentTarget) return;
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		request(goal !== 1, null);
	}
</script>

<!-- focusable in hover mode too, so keyboard users get the swap on focus -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	bind:this={root}
	class={['pixel-transition', className]}
	style={padded ? style : `aspect-ratio: ${ratio}; ${style}`}
	tabindex="0"
	role={hover ? undefined : 'button'}
	{onpointerenter}
	{onpointerleave}
	onpointerdown={(event) => (pointerType = event.pointerType)}
	{onclick}
	{onfocusin}
	{onfocusout}
	{onkeydown}
>
	{#if padded}
		<div style:padding-top={ratio}></div>
	{/if}
	<div class="layer" style:visibility={shown === 0 ? undefined : 'hidden'}>
		{@render firstContent()}
	</div>
	<div class="layer" style:visibility={shown === 1 ? undefined : 'hidden'}>
		{@render secondContent()}
	</div>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.pixel-transition {
		position: relative;
		isolation: isolate;
		width: 300px;
		max-width: 100%;
		overflow: hidden;
		border-radius: var(--nu-radius-control, 4px);
		-webkit-tap-highlight-color: transparent;
	}
	.pixel-transition:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 3px;
	}
	.layer {
		position: absolute;
		inset: 0;
	}
	canvas {
		position: absolute;
		inset: 0;
		z-index: 1;
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
</style>
