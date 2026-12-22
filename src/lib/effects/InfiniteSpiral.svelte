<script module lang="ts">
	export interface InfiniteSpiralItem {
		id?: string | number;
		src: string;
		alt?: string;
		href?: string;
		target?: '_blank' | '_self' | '_parent' | '_top';
		/** Accessible name; falls back to alt. */
		label?: string;
	}

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
	const wrap = (value: number, period: number) => ((value % period) + period) % period;
	const smoothstep = (min: number, max: number, value: number) => {
		const x = clamp((value - min) / (max - min || 1), 0, 1);
		return x * x * (3 - 2 * x);
	};
</script>

<script lang="ts">
	interface Props {
		/** Image URLs or full items. */
		items?: Array<string | InfiniteSpiralItem>;
		/** Cards per second along the helix. */
		speed?: number;
		direction?: 'up' | 'down';
		/** What moves the spiral: its own clock, dragging, page scroll, or all three. */
		animationMode?: 'auto' | 'drag' | 'scroll' | 'all';
		/** Helix radius in px; shrinks on narrow boxes. */
		radius?: number;
		cardWidth?: number;
		cardHeight?: number;
		/** Vertical distance between neighbouring cards, in px. */
		verticalSpacing?: number;
		/** CSS perspective, in px. */
		perspective?: number;
		/** Cards that make one full turn of the helix. */
		cardsPerTurn?: number;
		/** Starting angle of the helix, in degrees. */
		rotation?: number;
		/** Tilt of every card, in degrees. */
		cardTilt?: number;
		/** Corner radius of a card, in px. */
		cardRadius?: number;
		/** Scale of the card in the middle. */
		centerScale?: number;
		/** Share of the helix, from its ends, that fades out, 0 to 1. */
		edgeFade?: number;
		/** Blur at the faded ends, in px. */
		edgeBlur?: number;
		pauseOnHover?: boolean;
		imageFit?: 'fill' | 'contain' | 'cover' | 'none' | 'scale-down';
		/** 0 to 1. */
		grayscale?: number;
		class?: string;
	}

	let {
		items = [],
		speed = 0.55,
		direction = 'up',
		animationMode = 'auto',
		radius = 170,
		cardWidth = 100,
		cardHeight = 100,
		verticalSpacing = 60,
		perspective = 1000,
		cardsPerTurn = 7,
		rotation = 0,
		cardTilt = 0,
		cardRadius = 10,
		centerScale = 1.2,
		edgeFade = 0.3,
		edgeBlur = 6,
		pauseOnHover = true,
		imageFit = 'cover',
		grayscale = 0,
		class: className
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let dragging = $state(false);

	// position along the helix: `target` is where input pushes, `current` eases toward it
	let current = 0;
	let target = 0;
	let hovered = false;
	let dragMoved = false;
	let lastY = 0;

	const cards = $derived(
		items.map((item, index) => ({
			alt: `Gambar spiral ${index + 1}`,
			...(typeof item === 'string' ? { src: item } : item)
		}))
	);
	const draggable = $derived(animationMode === 'drag' || animationMode === 'all');

	$effect(() => {
		const box = root;
		const count = cards.length;
		if (!box || !count) return;

		const nodes = [...box.querySelectorAll<HTMLElement>('.card')];
		const still = matchMedia('(prefers-reduced-motion: reduce)');
		let bounds = box.getBoundingClientRect();
		let visible = true;
		let scrollY = window.scrollY;
		let autoSpeed = 0;
		let frame = 0;
		let last = performance.now();

		const resizeObserver = new ResizeObserver(() => (bounds = box.getBoundingClientRect()));
		resizeObserver.observe(box);
		const visibility = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
		visibility.observe(box);

		const onScroll = () => {
			const delta = window.scrollY - scrollY;
			scrollY = window.scrollY;
			if (!(animationMode === 'scroll' || animationMode === 'all') || !visible || !delta) return;
			const gain = Math.max(speed, 0) / 0.55;
			target += clamp((delta * gain) / Math.max(verticalSpacing * 2, 1), -1.5, 1.5);
		};
		window.addEventListener('scroll', onScroll, { passive: true });

		const draw = (now: number) => {
			const dt = Math.min((now - last) / 1000, 0.05);
			last = now;

			const auto = animationMode === 'auto' || animationMode === 'all';
			const paused = dragging || (pauseOnHover && hovered);
			const wanted =
				auto && visible && !still.matches && !paused ? speed * (direction === 'down' ? -1 : 1) : 0;
			autoSpeed += (wanted - autoSpeed) * (1 - Math.exp(-dt * 7));
			target += autoSpeed * dt;
			current += (target - current) * (1 - Math.exp(-dt * (dragging ? 22 : 11)));

			const half = count / 2;
			const width = Math.max(bounds.width, 1);
			const height = Math.max(bounds.height, 1);
			// shrink the whole helix when the box is too small for it
			const fit = Math.min(1, width / (cardWidth * 2.8), height / (cardHeight * 2.35));
			const turnRadius = Math.min(radius, Math.max(72, width * 0.36)) * fit;
			const fadeFrom = clamp(1 - edgeFade, 0, 0.98);
			const perTurn = Math.max(cardsPerTurn, 1);

			nodes.forEach((node, index) => {
				const offset = wrap(index - current + half, count) - half;
				const edge = Math.min(Math.abs(offset) / Math.max(half, 1), 1);
				const opacity = 1 - smoothstep(fadeFrom, 1, edge);
				const focus = 1 - Math.min(Math.abs(offset) / Math.max(perTurn * 0.65, 1), 1);
				const angle = ((offset * (360 / perTurn) + rotation) * Math.PI) / 180;
				const x = Math.sin(angle) * turnRadius;
				const z = Math.cos(angle) * turnRadius;
				const depth = clamp(perspective / Math.max(perspective - z, 1), 0.72, 1.45);
				const scale = (1 + (centerScale - 1) * focus) * fit * depth;
				const blur = edgeBlur * smoothstep(0.35, 1, edge);

				node.style.transform = `translate(-50%, -50%) translate3d(${x}px, ${offset * verticalSpacing * fit}px, 0) rotateZ(${cardTilt}deg) scale(${scale})`;
				node.style.opacity = opacity.toFixed(3);
				node.style.filter = blur > 0.01 ? `blur(${blur.toFixed(2)}px)` : 'none';
				node.style.zIndex = String(Math.round(((z / Math.max(turnRadius, 1) + 1) / 2) * 100000) + index);
				node.style.pointerEvents = opacity > 0.25 ? 'auto' : 'none';
			});
			frame = requestAnimationFrame(draw);
		};
		frame = requestAnimationFrame(draw);

		return () => {
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			visibility.disconnect();
			window.removeEventListener('scroll', onScroll);
		};
	});

	function onPointerDown(event: PointerEvent) {
		if (!draggable || event.button !== 0) return;
		dragging = true;
		dragMoved = false;
		lastY = event.clientY;
		target = current;
		root?.setPointerCapture(event.pointerId);
	}

	function onPointerMove(event: PointerEvent) {
		if (!dragging) return;
		const delta = event.clientY - lastY;
		lastY = event.clientY;
		if (Math.abs(delta) > 0.5) dragMoved = true;
		target -= delta / Math.max(verticalSpacing, 1);
	}

	function onPointerEnd(event: PointerEvent) {
		if (!dragging) return;
		dragging = false;
		if (root?.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
	}

	// a drag that ends over a link must not follow it
	function onClickCapture(event: MouseEvent) {
		if (!dragMoved) return;
		event.preventDefault();
		event.stopPropagation();
		dragMoved = false;
	}
</script>

<div
	bind:this={root}
	class={['infinite-spiral', className]}
	data-draggable={draggable || undefined}
	data-dragging={dragging || undefined}
	style:perspective="{perspective}px"
	style:--is-width="{cardWidth}px"
	style:--is-height="{cardHeight}px"
	style:--is-radius="{cardRadius}px"
	role="presentation"
	onmouseenter={() => (hovered = true)}
	onmouseleave={() => (hovered = false)}
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerEnd}
	onpointercancel={onPointerEnd}
	onclickcapture={onClickCapture}
>
	<div class="stage" role="list" aria-label="Galeri spiral tak berujung">
		{#each cards as item, index (item.id ?? `${item.src}-${index}`)}
			<svelte:element
				this={item.href ? 'a' : 'div'}
				class="card"
				href={item.href}
				target={item.href ? item.target : undefined}
				rel={item.href && item.target === '_blank' ? 'noreferrer' : undefined}
				role="listitem"
				aria-label={item.label ?? item.alt}
			>
				<img
					src={item.src}
					alt={item.alt}
					loading={index < 6 ? 'eager' : 'lazy'}
					draggable="false"
					style:object-fit={imageFit}
					style:filter="grayscale({clamp(grayscale, 0, 1)})"
				/>
			</svelte:element>
		{/each}
	</div>
</div>

<style>
	.infinite-spiral {
		position: relative;
		isolation: isolate;
		width: 100%;
		height: 100%;
		min-height: 20rem;
		overflow: hidden;
		cursor: default;
	}
	.infinite-spiral[data-draggable] {
		cursor: grab;
		user-select: none;
		/* vertical drags are ours, horizontal pans stay with the browser */
		touch-action: pan-x;
	}
	.infinite-spiral[data-dragging] {
		cursor: grabbing;
	}
	.stage {
		position: absolute;
		inset: 0;
		transform-style: preserve-3d;
	}
	.card {
		position: absolute;
		top: 50%;
		left: 50%;
		display: block;
		width: var(--is-width);
		height: var(--is-height);
		overflow: hidden;
		border: 1px solid rgb(255 255 255 / 0.25);
		border-radius: var(--is-radius);
		background: rgb(255 255 255 / 0.1);
		box-shadow: 0 14px 38px rgb(10 10 10 / 0.2);
		backface-visibility: hidden;
		transform-style: preserve-3d;
		will-change: transform, opacity, filter;
	}
	img {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		max-width: none;
		max-height: none;
		object-position: center;
		user-select: none;
	}
</style>
