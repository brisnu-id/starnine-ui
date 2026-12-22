<script module lang="ts">
	export type ChromaItem = {
		image: string;
		title?: string;
		subtitle?: string;
		/** Colour of the glow and border light on this card. */
		accent?: string;
		/** Turns the whole card into a link that opens in a new tab. */
		url?: string;
		alt?: string;
		borderColor?: string;
	};

	const sampleItems: ChromaItem[] = [
		{
			image: '/effects/demo/day-landscape.webp',
			title: 'Hamparan Sawah',
			subtitle: 'Siang hari',
			accent: '#3dca8f'
		},
		{
			image: '/effects/demo/day-portrait.webp',
			title: 'Dermaga Pagi',
			subtitle: 'Langit cerah',
			accent: '#19b378'
		},
		{
			image: '/effects/demo/day-sky.webp',
			title: 'Langit Terbuka',
			subtitle: 'Jam keemasan',
			accent: '#6fddad'
		},
		{
			image: '/effects/demo/night-landscape.webp',
			title: 'Hamparan Sawah',
			subtitle: 'Bulan terbit',
			accent: '#149e69'
		},
		{
			image: '/effects/demo/night-portrait.webp',
			title: 'Dermaga Senja',
			subtitle: 'Senja',
			accent: '#976bfc'
		},
		{
			image: '/effects/demo/night-sky.webp',
			title: 'Langit Terbuka',
			subtitle: 'Jam biru',
			accent: '#0f8a5b'
		}
	];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Mask stops for a circle that fades out over the outer `softness` share of its radius. */
	function falloff(softness: number) {
		const core = clamp(1 - softness, 0, 0.95);
		const stops: string[] = [];
		for (let i = 0; i <= 12; i++) {
			const t = i / 12;
			const u = clamp((t - core) / Math.max(0.0001, 1 - core), 0, 1);
			const alpha = 1 - u * u * u * (u * (u * 6 - 15) + 10); // smootherstep
			stops.push(`rgba(0, 0, 0, ${alpha.toFixed(3)}) ${(t * 100).toFixed(1)}%`);
		}
		return stops.join(', ');
	}
</script>

<script lang="ts">
	interface Props {
		/** The cards; six sample photos when left out. */
		items?: ChromaItem[];
		/** The most columns the grid shows. */
		columns?: number;
		/** Narrowest a card can get, in px; the grid drops columns to keep it. */
		minCardWidth?: number;
		/** In px. */
		gap?: number;
		/** Size of the colour spotlight, in px. */
		radius?: number;
		/** 0 for a crisp circle up to 1 for a soft glow. */
		softness?: number;
		/** How smoothly the spotlight trails the pointer; 0 follows it exactly. */
		damping?: number;
		/** Seconds the colour takes to fade back after the pointer leaves. */
		fadeOut?: number;
		/** How much colour is drained outside the spotlight, 0 to 1. */
		grayscale?: number;
		/** How much images darken outside the spotlight. */
		dim?: number;
		/** Strength of the accent glow rising from the bottom of a revealed card. */
		glow?: number;
		/** Strength of the border light near the pointer. */
		borderGlow?: number;
		/** One soft spotlight over the whole grid, or one whole card at a time. */
		reveal?: 'spotlight' | 'card';
		/** Any CSS aspect-ratio value. */
		aspectRatio?: string;
		/** Corner radius of the cards, in px. */
		cardRadius?: number;
		showInfo?: boolean;
		/** Wrap the grid in a frosted panel. */
		frame?: boolean;
		theme?: 'dark' | 'light';
		class?: string;
	}

	let {
		items,
		columns = 3,
		minCardWidth = 180,
		gap = 12,
		radius = 260,
		softness = 0.6,
		damping = 0.45,
		fadeOut = 0.6,
		grayscale = 1,
		dim = 0.12,
		glow = 0.5,
		borderGlow = 1,
		reveal = 'spotlight',
		aspectRatio = '3 / 2',
		cardRadius = 22,
		showInfo = true,
		frame = false,
		theme = 'dark',
		class: className
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let place: (() => void) | undefined;

	const cards = $derived(items?.length ? items : sampleItems);

	$effect(() => {
		const el = root;
		if (!el) return;
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		// x/y trail tx/ty; power eases between 0 and target (pointer inside or not)
		const spot = { x: 0, y: 0, tx: 0, ty: 0, power: 0, target: 0, primed: false };
		let frame = 0;
		let last = 0;

		const publish = () => {
			el.style.setProperty('--chroma-x', `${spot.x.toFixed(2)}px`);
			el.style.setProperty('--chroma-y', `${spot.y.toFixed(2)}px`);
			el.style.setProperty('--chroma-power', spot.power.toFixed(4));
		};

		// every masked layer needs the pointer in its own coordinates, so tell each area where it sits
		place = () => {
			if (spot.primed) publish();
			const box = el.getBoundingClientRect();
			for (const area of el.querySelectorAll<HTMLElement>('[data-area]')) {
				const rect = area.getBoundingClientRect();
				area.style.setProperty('--chroma-ox', `${rect.left - box.left}px`);
				area.style.setProperty('--chroma-oy', `${rect.top - box.top}px`);
			}
		};

		const tick = (now: number) => {
			frame = 0;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			const follow = calm ? 1 : 1 - Math.exp(-dt / Math.max(0.01, damping * 0.32));
			spot.x += (spot.tx - spot.x) * follow;
			spot.y += (spot.ty - spot.y) * follow;
			const span = spot.target > spot.power ? 0.1 : Math.max(0.02, fadeOut * 0.35);
			spot.power += (spot.target - spot.power) * (calm ? 1 : 1 - Math.exp(-dt / span));
			const settled =
				Math.abs(spot.tx - spot.x) < 0.1 &&
				Math.abs(spot.ty - spot.y) < 0.1 &&
				Math.abs(spot.target - spot.power) < 0.002;
			if (settled) {
				spot.power = spot.target;
				last = 0;
			} else frame = requestAnimationFrame(tick);
			publish();
		};
		const wake = () => {
			if (!frame) frame = requestAnimationFrame(tick);
		};

		const onMove = (event: PointerEvent) => {
			if (reveal === 'card') return;
			const box = el.getBoundingClientRect();
			spot.tx = event.clientX - box.left;
			spot.ty = event.clientY - box.top;
			// entering from outside: start under the pointer instead of sliding in
			if (!spot.primed || spot.power < 0.02) {
				spot.x = spot.tx;
				spot.y = spot.ty;
				spot.primed = true;
			}
			spot.target = 1;
			wake();
		};
		const onLeave = () => {
			spot.target = 0;
			wake();
		};

		const observer = new ResizeObserver(place);
		observer.observe(el);
		el.addEventListener('pointermove', onMove);
		el.addEventListener('pointerdown', onMove);
		el.addEventListener('pointerleave', onLeave);
		el.addEventListener('pointercancel', onLeave);
		place();

		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			el.removeEventListener('pointermove', onMove);
			el.removeEventListener('pointerdown', onMove);
			el.removeEventListener('pointerleave', onLeave);
			el.removeEventListener('pointercancel', onLeave);
			place = undefined;
		};
	});

	// card positions change with any layout option
	$effect(() => {
		void [cards, columns, minCardWidth, gap, aspectRatio, cardRadius, showInfo, frame, reveal];
		place?.();
	});
</script>

{#snippet body(item: ChromaItem)}
	<span class="wash" aria-hidden="true"></span>
	<div class="media" data-area="">
		<img
			class="photo"
			src={item.image}
			alt={item.alt ?? item.title ?? ''}
			loading="lazy"
			draggable="false"
		/>
		<img
			class="photo color"
			src={item.image}
			alt=""
			aria-hidden="true"
			loading="lazy"
			draggable="false"
		/>
		<span class="media-rim" aria-hidden="true"></span>
	</div>
	{#if showInfo && (item.title || item.subtitle)}
		<div class="info">
			{#if item.title}<span class="title">{item.title}</span>{/if}
			{#if item.subtitle}<span class="subtitle">{item.subtitle}</span>{/if}
		</div>
	{/if}
	<span class="rim" aria-hidden="true"></span>
	<span class="glow" aria-hidden="true"></span>
{/snippet}

<div
	bind:this={root}
	class={['chroma-grid', className]}
	data-theme={theme === 'light' ? 'light' : 'dark'}
	data-reveal={reveal === 'card' ? 'card' : 'spotlight'}
	data-frame={frame || undefined}
	style:--chroma-cols={Math.max(1, Math.round(columns))}
	style:--chroma-min="{Math.max(80, minCardWidth)}px"
	style:--chroma-gap="{Math.max(0, gap)}px"
	style:--chroma-r="{Math.max(20, radius)}px"
	style:--chroma-stops={falloff(clamp(softness, 0, 1))}
	style:--chroma-gray={clamp(grayscale, 0, 1)}
	style:--chroma-dim={clamp(dim, 0, 0.9)}
	style:--chroma-glow={clamp(glow, 0, 1)}
	style:--chroma-border={clamp(borderGlow, 0, 1)}
	style:--chroma-fade="{Math.max(0, fadeOut)}s"
	style:--chroma-ratio={aspectRatio}
	style:--chroma-radius="{Math.max(0, cardRadius)}px"
>
	<div class="grid">
		{#each cards as item, index (index)}
			{#if item.url}
				<a
					class="card"
					data-area=""
					style:--chroma-accent={item.accent ?? item.borderColor}
					href={item.url}
					target="_blank"
					rel="noopener noreferrer"
				>
					{@render body(item)}
				</a>
			{:else}
				<article class="card" data-area="" style:--chroma-accent={item.accent ?? item.borderColor}>
					{@render body(item)}
				</article>
			{/if}
		{/each}
	</div>
	{#if frame}<span class="frame-rim" aria-hidden="true"></span>{/if}
</div>

<style>
	.chroma-grid {
		--chroma-accent-fallback: var(--nu-brand-400, #3dca8f);

		position: relative;
		box-sizing: border-box;
		width: 100%;
		font-family: var(--nu-font-sans, inherit);
		-webkit-tap-highlight-color: transparent;
	}
	.chroma-grid[data-theme='dark'] {
		--chroma-frame: rgb(20 20 20 / 0.66);
		--chroma-frame-edge: rgb(255 255 255 / 0.08);
		--chroma-frame-highlight: rgb(255 255 255 / 0.07);
		--chroma-frame-shadow: 0 22px 44px -20px rgb(0 0 0 / 0.8), 0 6px 16px -8px rgb(0 0 0 / 0.5);
		--chroma-tile: linear-gradient(180deg, #262626 0%, #171717 100%);
		--chroma-tile-edge: rgb(255 255 255 / 0.07);
		--chroma-tile-highlight: rgb(255 255 255 / 0.12);
		--chroma-tile-shadow: 0 4px 10px -4px rgb(0 0 0 / 0.7);
		--chroma-media-edge: rgb(255 255 255 / 0.06);
		--chroma-well: rgb(255 255 255 / 0.08);
		--chroma-ink: #fafafa;
		--chroma-muted: rgb(250 250 250 / 0.55);
		--chroma-hover: brightness(1.12);
		--chroma-press: brightness(0.85);
	}
	.chroma-grid[data-theme='light'] {
		--chroma-frame: rgb(244 244 244 / 0.8);
		--chroma-frame-edge: rgb(10 10 10 / 0.07);
		--chroma-frame-highlight: rgb(255 255 255 / 0.95);
		--chroma-frame-shadow:
			0 22px 44px -22px rgb(10 10 10 / 0.3), 0 6px 16px -10px rgb(10 10 10 / 0.16);
		--chroma-tile: linear-gradient(180deg, #ffffff 0%, #f4f4f4 100%);
		--chroma-tile-edge: rgb(10 10 10 / 0.08);
		--chroma-tile-highlight: #ffffff;
		--chroma-tile-shadow: 0 4px 10px -5px rgb(10 10 10 / 0.25);
		--chroma-media-edge: rgb(10 10 10 / 0.06);
		--chroma-well: rgb(10 10 10 / 0.05);
		--chroma-ink: var(--nu-ink, #0a0a0a);
		--chroma-muted: rgb(10 10 10 / 0.55);
		--chroma-hover: brightness(0.97);
		--chroma-press: brightness(0.92);
	}
	.chroma-grid[data-frame] {
		padding: 10px;
		border-radius: calc(var(--chroma-radius) + 10px);
		background: var(--chroma-frame);
		box-shadow: var(--chroma-frame-shadow);
		-webkit-backdrop-filter: blur(20px) saturate(1.6);
		backdrop-filter: blur(20px) saturate(1.6);
	}
	.grid {
		display: grid;
		gap: var(--chroma-gap);
		grid-template-columns: repeat(
			auto-fill,
			minmax(
				min(
					100%,
					max(
						var(--chroma-min),
						calc((100% - (var(--chroma-cols) - 1) * var(--chroma-gap)) / var(--chroma-cols))
					)
				),
				1fr
			)
		);
	}

	.card {
		--chroma-accent: var(--chroma-accent-fallback);

		position: relative;
		isolation: isolate;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
		overflow: hidden;
		padding: 8px;
		border-radius: var(--chroma-radius);
		background: var(--chroma-tile);
		box-shadow: var(--chroma-tile-shadow);
		color: var(--chroma-ink);
		text-decoration: none;
		transition: filter 250ms ease;
	}
	.card:hover {
		filter: var(--chroma-hover);
	}
	a.card:active {
		filter: var(--chroma-press);
	}
	a.card:focus-visible {
		outline: 2px solid var(--chroma-ink);
		outline-offset: 2px;
	}

	.wash,
	.rim,
	.glow,
	.media-rim {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		pointer-events: none;
	}
	.wash {
		z-index: 0;
		background: radial-gradient(130% 70% at 50% 100%, var(--chroma-accent), transparent 72%);
	}
	.rim,
	.glow {
		z-index: 2;
	}
	.rim {
		box-shadow:
			inset 0 0 0 1px var(--chroma-tile-edge),
			inset 0 1px 0 var(--chroma-tile-highlight);
	}
	.glow {
		box-shadow:
			inset 0 0 0 1px var(--chroma-accent),
			inset 0 0 16px -8px var(--chroma-accent);
	}
	.media-rim {
		box-shadow: inset 0 0 0 1px var(--chroma-media-edge);
	}

	.media {
		position: relative;
		z-index: 1;
		overflow: hidden;
		aspect-ratio: var(--chroma-ratio);
		border-radius: max(0px, calc(var(--chroma-radius) - 8px));
		background: var(--chroma-well);
	}
	.photo {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		user-select: none;
		-webkit-user-drag: none;
		filter: grayscale(var(--chroma-gray)) brightness(calc(1 - var(--chroma-dim)));
	}
	/* the full-colour copy that the spotlight or hover uncovers */
	.photo.color {
		filter: none;
	}

	.info {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		padding: 2px 6px 4px;
	}
	.title,
	.subtitle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.title {
		font-size: 15px;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: -0.01em;
	}
	.subtitle {
		color: var(--chroma-muted);
		font-size: 13px;
		line-height: 1.35;
	}

	.frame-rim {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow:
			inset 0 0 0 1px var(--chroma-frame-edge),
			inset 0 1px 0 var(--chroma-frame-highlight);
		pointer-events: none;
	}

	/* spotlight: one soft circle under the pointer uncovers colour, glow and border light */
	[data-reveal='spotlight'] :is(.wash, .color, .glow) {
		-webkit-mask-image: radial-gradient(
			circle var(--chroma-r) at calc(var(--chroma-x, -9999px) - var(--chroma-ox, 0px))
				calc(var(--chroma-y, -9999px) - var(--chroma-oy, 0px)),
			var(--chroma-stops)
		);
		mask-image: radial-gradient(
			circle var(--chroma-r) at calc(var(--chroma-x, -9999px) - var(--chroma-ox, 0px))
				calc(var(--chroma-y, -9999px) - var(--chroma-oy, 0px)),
			var(--chroma-stops)
		);
	}
	[data-reveal='spotlight'] .wash {
		opacity: calc(var(--chroma-glow) * var(--chroma-power, 0) * 0.45);
	}
	[data-reveal='spotlight'] .color {
		opacity: var(--chroma-power, 0);
	}
	[data-reveal='spotlight'] .glow {
		opacity: calc(var(--chroma-border) * var(--chroma-power, 0));
	}

	/* card: the hovered card fades its own colour in */
	[data-reveal='card'] :is(.wash, .color, .glow) {
		opacity: 0;
		transition: opacity var(--chroma-fade) ease;
	}
	[data-reveal='card'] .card:hover :is(.wash, .color, .glow) {
		transition-duration: 300ms;
	}
	[data-reveal='card'] .card:hover .wash {
		opacity: calc(var(--chroma-glow) * 0.45);
	}
	[data-reveal='card'] .card:hover .color {
		opacity: 1;
	}
	[data-reveal='card'] .card:hover .glow {
		opacity: var(--chroma-border);
	}
</style>
