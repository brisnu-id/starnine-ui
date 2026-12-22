<script module lang="ts">
	export interface DriftWallItem {
		image: string;
		title?: string;
		href?: string;
	}

	const PHOTOS = [
		'/effects/demo/day-sky.webp',
		'/effects/demo/night-landscape.webp',
		'/effects/demo/day-portrait.webp',
		'/effects/demo/night-sky.webp',
		'/effects/demo/day-landscape.webp',
		'/effects/demo/night-portrait.webp'
	];
	// stepping by five mixes the photos so neighbouring columns do not repeat each other
	const DEFAULT_ITEMS: DriftWallItem[] = Array.from({ length: 15 }, (_, i) => ({
		image: PHOTOS[(i * 5) % PHOTOS.length],
		title: `Gambar ${i + 1}`
	}));

	/** A pseudo-random speed multiplier around 1 that stays the same for a given column. */
	const columnFactor = (index: number, variance: number) =>
		1 + variance * (((index * 0.6180339887 + 0.35) % 1) * 2 - 1);
</script>

<script lang="ts">
	interface Props {
		items?: DriftWallItem[];
		columns?: number;
		/** In px. */
		tileWidth?: number;
		/** In px. */
		tileHeight?: number;
		/** Space between tiles and columns, in px. */
		gap?: number;
		/** Corner radius of the tiles, in px. */
		radius?: number;
		/** Pitch of the wall (rotateX), in degrees. */
		tilt?: number;
		/** Yaw of the wall (rotateY), in degrees. */
		turn?: number;
		/** In-plane rotation of the wall (rotateZ), in degrees. */
		roll?: number;
		/** Perspective distance in px; smaller is more dramatic. */
		perspective?: number;
		/** How far the wall sits back from the viewer, in px. */
		depth?: number;
		/** Base drift speed, in px per second. */
		speed?: number;
		/** Primary direction; neighbouring columns alternate around it. */
		direction?: 'up' | 'down';
		/** How much column speeds differ from each other, 0 to 1. */
		variance?: number;
		/** How strongly the wall leans towards the pointer; 0 switches it off. */
		parallax?: number;
		/** Hold the whole wall still while the pointer is over it. */
		pauseOnHover?: boolean;
		/** How far a hovered tile lifts towards the viewer, in px. */
		lift?: number;
		/** Strength of the edge dissolve, 0 to 1. */
		fade?: number;
		/** Opacity of resting tiles, 0 to 1. */
		dim?: number;
		/** Desaturate resting tiles; hover brings the colour back. */
		grayscale?: boolean;
		/** Tint over resting tiles, cleared on hover. */
		overlayColor?: string;
		class?: string;
		style?: string;
	}

	let {
		items = DEFAULT_ITEMS,
		columns = 5,
		tileWidth = 200,
		tileHeight = 132,
		gap = 18,
		radius = 14,
		tilt = 16,
		turn = -14,
		roll = 0,
		perspective = 1200,
		depth = 120,
		speed = 42,
		direction = 'up',
		variance = 0.45,
		parallax = 0.6,
		pauseOnHover = false,
		lift = 64,
		fade = 0.6,
		dim = 0.55,
		grayscale = false,
		overlayColor = '#0a0a0a',
		class: className,
		style
	}: Props = $props();

	let wall = $state<HTMLDivElement>();
	let plane = $state<HTMLDivElement>();
	let tracks: (HTMLDivElement | null)[] = $state([]);
	let wallHeight = $state(600);
	let still = $state(false);
	let active = $state<{ id: string; column: number } | null>(null);

	// the loop reads these without being re-created, so they are plain variables
	const offsets: number[] = [];
	const velocities: number[] = [];
	let hovering = false;
	const pointer = { x: 0, y: 0 };
	const lean = { x: 0, y: 0 };

	const split = $derived.by(() => {
		const lists: DriftWallItem[][] = Array.from({ length: columns }, () => []);
		items.forEach((item, i) => lists[i % columns].push(item));
		return lists.map((list) => (list.length ? list : items.slice(0, 1)));
	});

	// enough copies of a column to cover the wall, so it can loop without a seam
	const loops = $derived(
		split.map((list) => {
			const unit = tileHeight + gap;
			const copyHeight = Math.max(unit, list.length * unit);
			return { copyHeight, copies: Math.max(2, Math.ceil((wallHeight * 1.6) / copyHeight) + 1) };
		})
	);

	const speeds = $derived(
		split.map((_, c) => speed * columnFactor(c, variance) * (direction === 'up' ? 1 : -1) * (c % 2 ? -1 : 1))
	);

	$effect(() => {
		const query = matchMedia('(prefers-reduced-motion: reduce)');
		still = query.matches;
		const change = () => (still = query.matches);
		query.addEventListener('change', change);
		return () => query.removeEventListener('change', change);
	});

	$effect(() => {
		if (!wall) return;
		const observer = new ResizeObserver(([entry]) => (wallHeight = entry.contentRect.height || 600));
		observer.observe(wall);
		return () => observer.disconnect();
	});

	$effect(() => {
		const host = plane;
		if (!host || !wall) return;
		// everything the loop uses is read here, so a change restarts it from the current offsets
		const [pitch, yaw, spin, push, range] = [tilt, turn, roll, depth, parallax * 8];
		const [columnLoops, columnSpeeds, holdOnHover, hold] = [loops, speeds, pauseOnHover, still];

		const paint = () => {
			host.style.transform = `translate(-50%, -50%) scale(1.18) rotateX(${pitch + lean.y}deg) rotateY(${yaw + lean.x}deg) rotateZ(${spin}deg) translateZ(${-push}px)`;
			tracks.forEach((track, c) => {
				if (track) track.style.transform = `translate3d(0, ${-(offsets[c] ?? 0)}px, 0)`;
			});
		};

		// start each column at its own phase
		columnLoops.forEach((loop, c) => (offsets[c] ??= loop.copyHeight * ((c * 0.37) % 1)));

		let frame = 0;
		let last = 0;

		const tick = (now: number) => {
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;

			const follow = 1 - Math.exp(-dt / 0.12);
			lean.x += (pointer.x * range - lean.x) * follow;
			lean.y += (-pointer.y * range - lean.y) * follow;

			columnLoops.forEach((loop, c) => {
				const paused = (hovering && holdOnHover) || active?.column === c;
				const goal = paused ? 0 : columnSpeeds[c];
				const velocity = velocities[c] ?? 0;
				velocities[c] = velocity + (goal - velocity) * (1 - Math.exp(-dt / (goal === 0 ? 0.16 : 0.28)));
				const next = (offsets[c] ?? 0) + velocities[c] * dt;
				offsets[c] = ((next % loop.copyHeight) + loop.copyHeight) % loop.copyHeight;
			});
			paint();
			frame = requestAnimationFrame(tick);
		};
		const stop = () => {
			cancelAnimationFrame(frame);
			frame = 0;
			last = 0;
		};

		if (hold) {
			// one static frame, once the columns are bound
			frame = requestAnimationFrame(paint);
			return stop;
		}
		// no point drifting while off screen
		const visibility = new IntersectionObserver(([entry]) => {
			if (!entry.isIntersecting) stop();
			else if (!frame) frame = requestAnimationFrame(tick);
		});
		visibility.observe(wall);
		frame = requestAnimationFrame(tick);

		return () => {
			visibility.disconnect();
			stop();
		};
	});

	function leanTo(event: PointerEvent) {
		if (!wall || !parallax || still) return;
		const rect = wall.getBoundingClientRect();
		pointer.x = (event.clientX - rect.left) / rect.width - 0.5;
		pointer.y = (event.clientY - rect.top) / rect.height - 0.5;
	}

	function leave() {
		hovering = false;
		pointer.x = pointer.y = 0;
		active = null;
	}

	const choose = (id: string, column: number) => (active = { id, column });
	const release = (id: string) => {
		if (active?.id === id) active = null;
	};
</script>

{#snippet tile(item: DriftWallItem)}
	<span class="inner">
		<img src={item.image} alt={item.title ?? ''} loading="lazy" decoding="async" draggable="false" />
		<span class="overlay" aria-hidden="true"></span>
	</span>
{/snippet}

<div
	bind:this={wall}
	class={['drift-wall', className]}
	style:--dw-tile-w="{tileWidth}px"
	style:--dw-tile-h="{tileHeight}px"
	style:--dw-gap="{gap}px"
	style:--dw-radius="{radius}px"
	style:--dw-lift="{lift}px"
	style:--dw-dim={dim}
	style:--dw-gray={grayscale ? 1 : 0}
	style:--dw-overlay={overlayColor}
	style:--dw-edge="{Math.max(0, (1 - fade) * 100)}%"
	style:--dw-perspective="{perspective}px"
	{style}
	onpointermove={leanTo}
	onpointerenter={() => (hovering = true)}
	onpointerleave={leave}
	role="group"
	aria-label="Dinding kartu yang bergerak"
>
	<div bind:this={plane} class="plane">
		{#each split as list, c (c)}
			<div class="column">
				<div bind:this={tracks[c]} class="track">
					{#each { length: loops[c].copies } as _, copy (copy)}
						{#each list as item, n (n)}
							{@const id = `${c}-${copy}-${n}`}
							{#if item.href}
								<a
									class={['tile', active?.id === id && 'active']}
									href={item.href}
									target="_blank"
									rel="noreferrer noopener"
									onpointerenter={() => choose(id, c)}
									onpointerleave={() => release(id)}
									onfocus={() => choose(id, c)}
									onblur={() => release(id)}
								>
									{@render tile(item)}
								</a>
							{:else}
								<div
									class={['tile', active?.id === id && 'active']}
									tabindex="0"
									role="button"
									aria-label={item.title ?? 'kartu'}
									onpointerenter={() => choose(id, c)}
									onpointerleave={() => release(id)}
									onfocus={() => choose(id, c)}
									onblur={() => release(id)}
								>
									{@render tile(item)}
								</div>
							{/if}
						{/each}
					{/each}
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	.drift-wall {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		perspective: var(--dw-perspective);
		perspective-origin: 50% 50%;
		/* dissolve towards the edges and the bottom */
		--dw-mask:
			radial-gradient(ellipse 78% 82% at 50% 46%, #000 var(--dw-edge), transparent 100%),
			linear-gradient(to top, #000 var(--dw-edge), transparent 100%);
		-webkit-mask-image: var(--dw-mask);
		mask-image: var(--dw-mask);
		-webkit-mask-composite: source-in;
		mask-composite: intersect;
	}
	.plane {
		position: absolute;
		top: 50%;
		left: 50%;
		display: flex;
		flex-direction: row;
		cursor: pointer;
		transform: translate(-50%, -50%);
		transform-origin: 50% 50%;
		transform-style: preserve-3d;
		will-change: transform;
	}
	.column {
		position: relative;
		width: calc(var(--dw-tile-w) + var(--dw-gap));
		transform-style: preserve-3d;
	}
	.track {
		display: flex;
		flex-direction: column;
		transform-style: preserve-3d;
		will-change: transform;
	}
	.tile {
		position: relative;
		display: block;
		flex: none;
		width: 100%;
		height: calc(var(--dw-tile-h) + var(--dw-gap));
		cursor: pointer;
		outline: none;
		transform-style: preserve-3d;
	}
	.inner {
		position: absolute;
		inset: calc(var(--dw-gap) / 2);
		display: block;
		overflow: hidden;
		border-radius: var(--dw-radius);
		background: var(--nu-ink, #0a0a0a);
		opacity: var(--dw-dim);
		pointer-events: none;
		transform: translateZ(0);
		transition:
			transform 420ms cubic-bezier(0.22, 1, 0.36, 1),
			opacity 420ms cubic-bezier(0.22, 1, 0.36, 1),
			box-shadow 420ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.active .inner,
	.tile:focus-visible .inner {
		opacity: 1;
		transform: translateZ(var(--dw-lift));
		box-shadow: 0 24px 60px -18px rgb(10 10 10 / 0.7);
	}
	.tile:focus-visible .inner {
		box-shadow:
			0 24px 60px -18px rgb(10 10 10 / 0.7),
			0 0 0 2px var(--nu-brand-500, #19b378);
	}
	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		user-select: none;
		filter: grayscale(var(--dw-gray)) saturate(0.92);
		transition: filter 420ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.active img,
	.tile:focus-visible img {
		filter: grayscale(0) saturate(1.05);
	}
	.overlay {
		position: absolute;
		inset: 0;
		background: var(--dw-overlay);
		opacity: 0.42;
		pointer-events: none;
		transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.active .overlay,
	.tile:focus-visible .overlay {
		opacity: 0;
	}
	@media (prefers-reduced-motion: reduce) {
		.inner,
		img,
		.overlay {
			transition: none;
		}
	}
</style>
