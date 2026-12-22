<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type GridMotionItem =
		string | number | boolean | null | undefined | Snippet | { src: string; alt?: string };
	export type GridMotionDirection = 'alternate' | 'left' | 'right';

	type Tile =
		| { kind: 'empty' }
		| { kind: 'snippet'; render: Snippet }
		| { kind: 'image'; src: string; alt: string }
		| { kind: 'text'; text: string };

	const themes = {
		dark: { tile: '#161b19', text: 'rgb(255 255 255 / 0.8)', border: 'rgb(255 255 255 / 0.07)' },
		light: {
			tile: 'var(--nu-stone, #f4f4f4)',
			text: 'var(--nu-ink, #0a0a0a)',
			border: 'var(--nu-line, rgb(10 10 10 / 0.08))'
		}
	};

	const directions: GridMotionDirection[] = ['alternate', 'left', 'right'];
	const imageLike =
		/^(https?:\/\/|\/\/|\/|\.\.?\/|data:image\/|blob:)|\.(avif|gif|jpe?g|png|svg|webp)(\?.*)?$/i;
	const empty: Tile = { kind: 'empty' };
	// how quickly each row catches up with the pointer, and how fast it drifts relative to the others
	const inertia = [0.42, 0.32, 0.26, 0.22];
	const pace = [1, 0.86, 1.12, 0.94];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const wrap = (value: number, total: number) => ((value % total) + total) % total;
	const smoothstep = (from: number, to: number, value: number) => {
		const t = clamp((value - from) / (to - from), 0, 1);
		return t * t * (3 - 2 * t);
	};
	const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

	function toTile(item: GridMotionItem): Tile {
		if (item === null || item === undefined || item === false) return empty;
		if (typeof item === 'function') return { kind: 'snippet', render: item };
		if (typeof item === 'object') return { kind: 'image', src: item.src, alt: item.alt ?? '' };
		const text = String(item).trim();
		return imageLike.test(text) ? { kind: 'image', src: text, alt: '' } : { kind: 'text', text };
	}

	/** A mask that fades the wall out towards `side`'s edges, over `zone` percent. */
	function feather(side: string, zone: number) {
		const steps = Array.from({ length: 13 }, (_, i) => i / 12);
		const rising = steps.map(
			(t) => `rgb(0 0 0 / ${smootherstep(t).toFixed(4)}) ${(t * zone).toFixed(2)}%`
		);
		const falling = [...steps]
			.reverse()
			.map((t) => `rgb(0 0 0 / ${smootherstep(t).toFixed(4)}) ${(100 - t * zone).toFixed(2)}%`);
		return `linear-gradient(${side}, ${[...rising, ...falling].join(', ')})`;
	}
</script>

<script lang="ts">
	interface Props {
		/** Tile content: image URLs and `{ src }` objects become photos, other values text, snippets are rendered as is. Items repeat to fill the wall. */
		items?: GridMotionItem[];
		rows?: number;
		/** Tile width divided by height. */
		aspectRatio?: number;
		/** Space between tiles, in px. */
		gap?: number;
		/** Corner radius of the tiles, in px. */
		radius?: number;
		/** Rotation of the whole wall, in degrees. */
		angle?: number;
		/** Lean of the wall in 3D, in degrees; 0 keeps it flat. */
		tilt?: number;
		/** Drift speed of the rows, in px per second. */
		speed?: number;
		direction?: GridMotionDirection;
		/** How far the rows slide against each other as the pointer crosses the page, 0 to 1. */
		parallax?: number;
		/** Size of the area around the pointer where tiles return to full colour, 0 to 1. */
		spotlight?: number;
		/** How much the tiles outside the spotlight fade, 0 to 1. */
		dim?: number;
		/** Show the tiles in grayscale until the spotlight reaches them. */
		grayscale?: boolean;
		/** How far the edges of the wall fade out, 0 to 1. */
		fade?: number;
		/** Background of text and empty tiles; follows the theme when left out. */
		tileColor?: string;
		/** Colour of text tiles; follows the theme when left out. */
		textColor?: string;
		theme?: 'dark' | 'light';
		class?: string;
		style?: string;
	}

	let {
		items = [],
		rows = 4,
		aspectRatio = 1.33,
		gap = 16,
		radius = 14,
		angle = -12,
		tilt = 0,
		speed = 24,
		direction = 'alternate',
		parallax = 0.5,
		spotlight = 0.6,
		dim = 0.35,
		grayscale = false,
		fade = 0.5,
		tileColor,
		textColor,
		theme = 'dark',
		class: className,
		style
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let plane = $state<HTMLDivElement>();
	let size = $state({ width: 0, height: 0 });

	// per-frame state is kept out of $state: nothing in the template reads it
	const pointer = { x: 0, y: 0, active: false };
	const drift = { offsets: [] as number[], shifts: [] as number[], intro: 0 };

	const palette = $derived(themes[theme] ?? themes.dark);
	const rowCount = $derived(clamp(Math.round(rows), 1, 12));
	const gapSize = $derived(Math.max(0, gap));
	const lean = $derived(clamp(tilt, 0, 75));
	const feel = $derived({
		direction: directions.includes(direction) ? direction : 'alternate',
		parallax: clamp(parallax, 0, 1),
		spotlight: clamp(spotlight, 0, 1),
		dim: clamp(dim, 0, 1)
	});

	// the plane is larger than the box so the rotation and lean never show its corners
	const layout = $derived.by(() => {
		const { width, height } = size;
		if (!width || !height) return null;
		const turn = (angle * Math.PI) / 180;
		const lift = (lean * Math.PI) / 180;
		const cos = Math.abs(Math.cos(turn));
		const sin = Math.abs(Math.sin(turn));
		const planeHeight = ((width * sin + height * cos) / Math.max(0.3, Math.cos(lift))) * 1.12;
		const planeWidth = (width * cos + height * sin) * (1 + Math.sin(lift) * 0.9) * 1.12;
		const tileHeight = Math.max(16, (planeHeight - gapSize * (rowCount - 1)) / rowCount);
		const tileWidth = tileHeight * clamp(aspectRatio, 0.3, 4);
		const step = tileWidth + gapSize;
		const perRow = Math.ceil(planeWidth / step) + 1;
		const period = perRow * step;
		return {
			planeWidth,
			planeHeight,
			tileWidth,
			tileHeight,
			step,
			period,
			copies: Math.ceil(planeWidth / period) + 2,
			perRow,
			top: (planeHeight - rowCount * tileHeight - (rowCount - 1) * gapSize) / 2,
			perspective: Math.max(width, height) * 1.5
		};
	});

	const tiles = $derived(items.map(toTile));

	// each row repeats one sequence of tiles so it can wrap around seamlessly
	const wall = $derived.by(() => {
		if (!layout) return [];
		const { perRow, copies } = layout;
		return Array.from({ length: rowCount }, (_, r) => {
			const sequence = Array.from({ length: perRow }, (_, j) =>
				tiles.length ? tiles[(r * perRow + j) % tiles.length] : empty
			);
			return Array.from({ length: copies * perRow }, (_, k) => sequence[k % perRow]);
		});
	});

	const fadeMask = $derived(
		fade > 0
			? `${feather('to right', clamp(fade, 0, 1) * 34)}, ${feather('to bottom', clamp(fade, 0, 1) * 44)}`
			: undefined
	);

	$effect(() => {
		if (!root) return;
		const box = root;
		const resizer = new ResizeObserver(() => {
			const width = Math.round(box.clientWidth);
			const height = Math.round(box.clientHeight);
			if (size.width !== width || size.height !== height) size = { width, height };
		});
		resizer.observe(box);

		const onMove = (event: PointerEvent) => {
			pointer.x = event.clientX;
			pointer.y = event.clientY;
			pointer.active = true;
		};
		const onUp = (event: PointerEvent) => {
			if (event.pointerType === 'touch') pointer.active = false;
		};
		const onLeave = () => (pointer.active = false);
		// the wall reacts to the pointer anywhere on the page, not only over itself
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerdown', onMove, { passive: true });
		window.addEventListener('pointerup', onUp);
		window.addEventListener('blur', onLeave);
		document.documentElement.addEventListener('pointerleave', onLeave);
		return () => {
			resizer.disconnect();
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onMove);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('blur', onLeave);
			document.documentElement.removeEventListener('pointerleave', onLeave);
		};
	});

	$effect(() => {
		void tiles; // new tiles are new elements
		if (!root || !plane || !layout) return;
		const box = root;
		const current = layout;
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const rowEls = [...plane.children] as HTMLElement[];
		const tileEls = rowEls.map((row) => [...row.children] as HTMLElement[]);
		const spots = tileEls.map((list) => new Float32Array(list.length));
		const written = tileEls.map((list) => new Float32Array(list.length));
		let frame = 0;
		let last = performance.now();
		let visible = true;
		if (drift.intro >= 1) plane.style.opacity = '1';

		const tick = (now: number) => {
			frame = 0;
			const dt = clamp((now - last) / 1000, 0.001, 0.05);
			last = now;

			if (drift.intro < 1) {
				drift.intro = Math.min(1, drift.intro + dt / 0.9);
				plane!.style.opacity = String(1 - (1 - drift.intro) ** 3);
			}

			// pointer position in the box's own coordinates, with the box centre as origin
			const rect = box.getBoundingClientRect();
			const scale = rect.width ? box.clientWidth / rect.width : 1;
			const halfWidth = box.clientWidth / 2 || 1;
			const halfHeight = box.clientHeight / 2 || 1;
			const px = (pointer.x - rect.left) * scale - halfWidth;
			const py = (pointer.y - rect.top) * scale - halfHeight;
			const inside = pointer.active && Math.abs(px) <= halfWidth && Math.abs(py) <= halfHeight;

			// undo the lean and rotation to find where the pointer lands on the wall
			const lift = (lean * Math.PI) / 180;
			const turn = (angle * Math.PI) / 180;
			const depth = current.perspective;
			let flatX = px;
			let flatY = py;
			if (lift > 0.0001) {
				flatY = (py * depth) / (depth * Math.cos(lift) + py * Math.sin(lift));
				flatX = (px * (depth - flatY * Math.sin(lift))) / depth;
			}
			const planeX = flatX * Math.cos(turn) + flatY * Math.sin(turn);
			const planeY = -flatX * Math.sin(turn) + flatY * Math.cos(turn);
			const nudge = pointer.active ? clamp(px / halfWidth, -1, 1) : 0;
			const reach = (0.6 + 2.2 * feel.spotlight) * Math.max(current.tileWidth, current.tileHeight);
			const settle = 1 - Math.exp(-dt / 0.22);

			rowEls.forEach((row, r) => {
				const way =
					feel.direction === 'left' ? -1 : feel.direction === 'right' ? 1 : r % 2 ? 1 : -1;
				if (drift.offsets[r] === undefined) {
					drift.offsets[r] = r * current.step * 0.37;
					drift.shifts[r] = 0;
				}
				if (!still) drift.offsets[r] += speed * way * pace[r % pace.length] * dt;
				const goal = still ? 0 : feel.parallax * current.tileWidth * 1.2 * nudge * (r % 2 ? -1 : 1);
				drift.shifts[r] +=
					(goal - drift.shifts[r]) * (1 - Math.exp(-dt / inertia[r % inertia.length]));
				const x = -current.period + wrap(drift.offsets[r] + drift.shifts[r], current.period);
				row.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;

				const rowY =
					current.top +
					r * (current.tileHeight + gapSize) +
					current.tileHeight / 2 -
					current.planeHeight / 2;
				const left = x - current.planeWidth / 2 + current.tileWidth / 2;
				const list = tileEls[r];
				const values = spots[r];
				const marks = written[r];
				for (let k = 0; k < list.length; k++) {
					let wanted = 0;
					if (inside && feel.spotlight > 0) {
						const distance = Math.hypot(left + k * current.step - planeX, rowY - planeY) / reach;
						wanted = 1 - smoothstep(0.25, 1, distance);
					}
					values[k] += (wanted - values[k]) * settle;
					// only touch the DOM when the tile's light visibly changed
					if (
						Math.abs(values[k] - marks[k]) > 0.004 ||
						(wanted === 0 && values[k] < 0.004 && marks[k] !== 0)
					) {
						marks[k] = values[k] < 0.004 ? 0 : values[k];
						list[k].style.setProperty('--spot', marks[k].toFixed(3));
					}
				}
			});

			if (visible) frame = requestAnimationFrame(tick);
		};

		const viewer = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible && !frame) {
				last = performance.now();
				frame = requestAnimationFrame(tick);
			}
		});
		viewer.observe(box);
		frame = requestAnimationFrame(tick);

		return () => {
			cancelAnimationFrame(frame);
			viewer.disconnect();
		};
	});
</script>

<div
	bind:this={root}
	class={['grid-motion', grayscale && 'grayscale', className]}
	style:--gm-tile={tileColor ?? palette.tile}
	style:--gm-text={textColor ?? palette.text}
	style:--gm-border={palette.border}
	style:--gm-radius="{Math.max(0, radius)}px"
	style:--gm-dim={feel.dim}
	style:perspective={layout && lean > 0 ? `${layout.perspective}px` : undefined}
	style:mask-image={fadeMask}
	style:-webkit-mask-image={fadeMask}
	style:mask-composite={fadeMask ? 'intersect' : undefined}
	style:-webkit-mask-composite={fadeMask ? 'source-in' : undefined}
	{style}
>
	{#if layout}
		<div
			bind:this={plane}
			class="plane"
			aria-hidden="true"
			style:width="{layout.planeWidth}px"
			style:height="{layout.planeHeight}px"
			style:transform="translate(-50%, -50%) rotateX({lean}deg) rotateZ({angle}deg)"
			style:--gm-gap="{gapSize}px"
			style:--gm-tile-w="{layout.tileWidth}px"
			style:--gm-tile-h="{layout.tileHeight}px"
			style:--gm-font="{clamp(layout.tileHeight * 0.12, 12, 32)}px"
		>
			{#each wall as sequence, r (r)}
				<div class="row" style:top="{layout.top + r * (layout.tileHeight + gapSize)}px">
					{#each sequence as tile, k (k)}
						<div class="tile">
							{#if tile.kind === 'image'}
								<img src={tile.src} alt={tile.alt} draggable="false" decoding="async" />
							{:else if tile.kind === 'text'}
								<span class="text">{tile.text}</span>
							{:else if tile.kind === 'snippet'}
								{@render tile.render()}
							{/if}
						</div>
					{/each}
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.grid-motion {
		position: relative;
		isolation: isolate;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.plane {
		position: absolute;
		top: 50%;
		left: 50%;
		opacity: 0;
	}
	.row {
		position: absolute;
		left: 0;
		display: flex;
		gap: var(--gm-gap);
		will-change: transform;
	}
	.tile {
		position: relative;
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: var(--gm-tile-w);
		height: var(--gm-tile-h);
		overflow: hidden;
		border-radius: var(--gm-radius);
		background: var(--gm-tile);
		color: var(--gm-text);
		font-size: var(--gm-font);
		line-height: 1.2;
		text-align: center;
		/* --spot is written per tile every frame: 1 under the pointer, 0 far away */
		opacity: calc(1 - var(--gm-dim) * (1 - var(--spot, 0)));
	}
	.grayscale .tile {
		filter: grayscale(calc(1 - var(--spot, 0)));
	}
	.tile::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow: inset 0 0 0 1px var(--gm-border);
		pointer-events: none;
	}
	.text {
		padding-inline: 1em;
	}
	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		user-select: none;
	}
</style>
