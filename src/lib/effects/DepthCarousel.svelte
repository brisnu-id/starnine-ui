<script module lang="ts">
	export type DepthCarouselItem = string | { image: string; alt?: string };
	export type TiltDirection = 'left' | 'right';

	const defaultItems: DepthCarouselItem[] = [
		{ image: '/effects/demo/day-sky.webp', alt: 'Langit siang' },
		{ image: '/effects/demo/day-landscape.webp', alt: 'Lanskap siang' },
		{ image: '/effects/demo/day-portrait.webp', alt: 'Potret siang' },
		{ image: '/effects/demo/night-sky.webp', alt: 'Langit malam' },
		{ image: '/effects/demo/night-landscape.webp', alt: 'Lanskap malam' },
		{ image: '/effects/demo/night-portrait.webp', alt: 'Potret malam' }
	];

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
	const wrap = (value: number, size: number) => ((value % size) + size) % size;
	const toSlide = (item: DepthCarouselItem) =>
		typeof item === 'string' ? { image: item, alt: '' } : item;
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { untrack } from 'svelte';

	interface Props {
		/** Image URLs, or objects with an image URL and alt text. */
		items?: DepthCarouselItem[];
		/** Card size, in px. */
		cardWidth?: number;
		cardHeight?: number;
		/** Corner radius of the cards, in px. */
		radius?: number;
		/** Colour multiplied over a card as it recedes. */
		tint?: string;
		/** How far each card steps back, in px. */
		depth?: number;
		/** How far each card steps sideways, in px. */
		spread?: number;
		/** Turn of the card behind the front one, in degrees. */
		tilt?: number;
		tiltDirection?: TiltDirection;
		/** CSS perspective, in px. */
		perspective?: number;
		/** How many cards show behind the front one. */
		visibleCards?: number;
		/** Brightness lost per step back, 0 to 1. */
		falloff?: number;
		/** Blur of the furthest visible card, in px. */
		blur?: number;
		/** Time to move to the next card, in ms. */
		duration?: number;
		/** A GSAP ease name. */
		ease?: string;
		autoplay?: boolean;
		/** In ms. */
		autoplayDelay?: number;
		loop?: boolean;
		showControls?: boolean;
		showIndicators?: boolean;
		onChange?: (index: number, item: { image: string; alt?: string }) => void;
		class?: string;
	}

	let {
		items = defaultItems,
		cardWidth = 300,
		cardHeight = 380,
		radius = 18,
		tint = '#0a0a0a',
		depth = 220,
		spread = 90,
		tilt = 22,
		tiltDirection = 'right',
		perspective = 1400,
		visibleCards = 4,
		falloff = 0.2,
		blur = 6,
		duration = 700,
		ease = 'power3.out',
		autoplay = false,
		autoplayDelay = 3200,
		loop = true,
		showControls = true,
		showIndicators = true,
		onChange,
		class: className
	}: Props = $props();

	const slides = $derived((Array.isArray(items) ? items : []).map(toSlide));
	const count = $derived(slides.length);

	let root = $state<HTMLDivElement>();
	let stage = $state<HTMLDivElement>();
	let active = $state(0);
	let reduced = $state(false);

	const cards: HTMLElement[] = [];
	const veils: HTMLElement[] = [];
	// the position is a float while a tween or a drag is moving between cards
	let position = 0;
	let fit = 1;
	let boxWidth = 0;
	let tween: gsap.core.Tween | undefined;
	let wheelTimer: ReturnType<typeof setTimeout> | undefined;
	let drag: { x: number; from: number; lastX: number; lastTime: number; speed: number; moved: boolean; id: number } | null =
		null;
	let swallowClick = false;

	function layout(at: number) {
		if (!count || !stage) return;
		const side = tiltDirection === 'left' ? -1 : 1;
		for (let i = 0; i < count; i++) {
			const card = cards[i];
			if (!card) continue;
			let offset = i - at;
			if (loop && count > 1) {
				offset = wrap(offset, count);
				if (offset > count / 2) offset -= count;
			}
			const behind = Math.max(0, offset);
			const shown = Math.abs(offset) <= visibleCards + 0.5;
			const opacity = shown ? (offset < 0 ? Math.max(0, 1 + offset) : 1) : 0;
			const dim = Math.max(0.15, 1 - behind * falloff);
			const soften = blur > 0 ? Math.min(blur, (behind / Math.max(1, visibleCards)) * blur) : 0;

			card.style.transform = `translate(-50%, -50%) scale(${fit}) translateX(${(side * spread * offset).toFixed(2)}px) translateZ(${(-depth * offset).toFixed(2)}px) rotateY(${(side * tilt * clamp(offset, 0, 1)).toFixed(3)}deg)`;
			card.style.opacity = opacity.toFixed(3);
			card.style.filter = `brightness(${dim.toFixed(3)}) blur(${soften.toFixed(2)}px)`;
			card.style.zIndex = String(Math.round(2000 - offset * 20));
			card.style.pointerEvents = shown && opacity > 0.05 ? 'auto' : 'none';
			if (veils[i]) veils[i].style.opacity = clamp(behind * falloff * 1.25, 0, 0.86).toFixed(3);
		}
	}

	function glideTo(target: number, animate: boolean) {
		tween?.kill();
		const proxy = { value: position };
		tween = gsap.to(proxy, {
			value: target,
			duration: animate && !reduced ? duration / 1000 : 0,
			ease,
			onUpdate: () => {
				position = proxy.value;
				layout(position);
			},
			onComplete: () => {
				if (count > 0) position = wrap(position, count);
				layout(position);
			}
		});
	}

	function goTo(raw: number) {
		if (!count) return;
		const index = loop ? wrap(raw, count) : clamp(raw, 0, count - 1);
		let delta = index - position;
		if (loop && count > 1) {
			delta = wrap(delta, count);
			if (delta > count / 2) delta -= count;
		}
		glideTo(position + delta, true);
		if (index === active) return;
		active = index;
		onChange?.(index, slides[index]);
	}

	const step = (by: number) => goTo(active + by);
	// pixels of drag that move one card
	const dragSpan = () => Math.max(cardWidth * 0.55 * fit, 40);

	function onPointerDown(event: PointerEvent) {
		if (count < 2) return;
		tween?.kill();
		drag = {
			x: event.clientX,
			from: position,
			lastX: event.clientX,
			lastTime: performance.now(),
			speed: 0,
			moved: false,
			id: event.pointerId
		};
	}

	function onPointerMove(event: PointerEvent) {
		if (!drag) return;
		const dx = event.clientX - drag.x;
		if (!drag.moved && Math.abs(dx) > 4) {
			drag.moved = true;
			root?.setPointerCapture(drag.id);
		}
		if (!drag.moved) return;
		const now = performance.now();
		drag.speed = (event.clientX - drag.lastX) / Math.max(now - drag.lastTime, 1);
		drag.lastX = event.clientX;
		drag.lastTime = now;
		position = drag.from - dx / dragSpan();
		layout(position);
	}

	function onPointerEnd() {
		const finished = drag;
		drag = null;
		if (!finished?.moved) return;
		// a drag that ends over a card must not count as a click on it
		swallowClick = true;
		setTimeout(() => (swallowClick = false));
		goTo(Math.round(position - (finished.speed * 180) / dragSpan()));
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		event.preventDefault();
		step(event.key === 'ArrowLeft' ? -1 : 1);
	}

	function onCardClick(index: number) {
		if (!swallowClick) goTo(index);
	}

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduced = media.matches;
		const change = () => (reduced = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	// cards shrink to fit the width the carousel is given
	function refit() {
		if (boxWidth) fit = clamp(boxWidth / (cardWidth + Math.abs(spread) * 2 + 120), 0.4, 1);
	}

	$effect(() => {
		if (!root) return;
		const observer = new ResizeObserver(([entry]) => {
			boxWidth = entry.contentRect.width;
			refit();
			layout(position);
		});
		observer.observe(root);
		return () => observer.disconnect();
	});

	$effect(() => {
		const node = root;
		if (!node) return;
		const onWheel = (event: WheelEvent) => {
			if (count < 2) return;
			event.preventDefault();
			tween?.kill();
			const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
			position += clamp((event.deltaMode === 1 ? delta * 24 : delta) / (cardWidth * 0.9), -0.6, 0.6);
			layout(position);
			clearTimeout(wheelTimer);
			wheelTimer = setTimeout(() => goTo(Math.round(position)), 130);
		};
		node.addEventListener('wheel', onWheel, { passive: false });
		return () => {
			node.removeEventListener('wheel', onWheel);
			clearTimeout(wheelTimer);
			tween?.kill();
		};
	});

	$effect(() => {
		const node = root;
		if (!node || !autoplay || reduced || count < 2) return;
		const delay = Math.max(autoplayDelay, 600);
		let paused = false;
		const pause = () => (paused = true);
		const resume = () => (paused = false);
		const events = [
			['mouseenter', pause],
			['mouseleave', resume],
			['focusin', pause],
			['focusout', resume]
		] as const;
		events.forEach(([name, handler]) => node.addEventListener(name, handler));
		const timer = setInterval(() => {
			if (!paused) step(1);
		}, delay);
		return () => {
			clearInterval(timer);
			events.forEach(([name, handler]) => node.removeEventListener(name, handler));
		};
	});

	$effect(() => {
		void [depth, spread, tilt, tiltDirection, visibleCards, falloff, blur, cardWidth, cardHeight, radius, count, loop, stage];
		untrack(() => {
			refit();
			layout(position);
		});
	});
</script>

<!-- the group takes focus and the drag and keys act on it: that is the carousel pattern -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	bind:this={root}
	class={['depth-carousel', className]}
	style:perspective="{perspective}px"
	role="group"
	aria-roledescription="carousel"
	aria-label="Carousel kedalaman"
	tabindex="0"
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerEnd}
	onpointercancel={onPointerEnd}
	onkeydown={onKeyDown}
>
	<div bind:this={stage} class="stage">
		{#each slides as slide, index (index)}
			<!-- a pointer shortcut only: the arrow keys and the indicators do the same for the keyboard -->
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
			<div
				bind:this={cards[index]}
				class="card"
				style:width="{cardWidth}px"
				style:height="{cardHeight}px"
				style:border-radius="{radius}px"
				role="group"
				aria-roledescription="slide"
				aria-label="{index + 1} dari {count}"
				aria-hidden={active !== index}
				onclick={() => onCardClick(index)}
			>
				<img class="photo" src={slide.image} alt={slide.alt || ''} draggable="false" />
				<span bind:this={veils[index]} class="veil" style:background={tint}></span>
			</div>
		{/each}
	</div>

	{#if showControls && count > 1}
		<button type="button" class="arrow prev" aria-label="Slide sebelumnya" onclick={() => step(-1)}>
			<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
				<path d="M15 5l-7 7 7 7" />
			</svg>
		</button>
		<button type="button" class="arrow next" aria-label="Slide berikutnya" onclick={() => step(1)}>
			<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
				<path d="M9 5l7 7-7 7" />
			</svg>
		</button>
	{/if}

	{#if showIndicators && count > 1}
		<div class="dots" role="tablist" aria-label="Slide">
			{#each slides as _, index (index)}
				<button
					type="button"
					role="tab"
					class={['dot', { current: active === index }]}
					aria-selected={active === index}
					aria-label="Ke slide {index + 1}"
					onclick={() => goTo(index)}
				></button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.depth-carousel {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		min-height: 320px;
		outline: none;
		cursor: grab;
		touch-action: pan-y;
		user-select: none;
		perspective-origin: 50% 50%;
	}
	.depth-carousel:active {
		cursor: grabbing;
	}
	.depth-carousel:focus-visible {
		border-radius: var(--nu-radius-card, 12px);
		outline: 2px solid var(--nu-brand-500, #19b378);
		outline-offset: 4px;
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
		overflow: hidden;
		background: var(--nu-ink, #0a0a0a);
		box-shadow:
			0 30px 60px -20px rgb(0 0 0 / 0.65),
			0 8px 20px -10px rgb(0 0 0 / 0.5);
		transform: translate(-50%, -50%);
		transform-origin: center;
		cursor: pointer;
		will-change: transform, opacity, filter;
	}
	.photo {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		user-select: none;
		-webkit-user-drag: none;
	}
	.veil {
		position: absolute;
		inset: 0;
		opacity: 0;
		mix-blend-mode: multiply;
		pointer-events: none;
	}

	.arrow {
		position: absolute;
		top: 50%;
		z-index: 3000;
		display: grid;
		place-items: center;
		width: 42px;
		height: 42px;
		padding: 0;
		border: 1px solid rgb(255 255 255 / 0.2);
		border-radius: 50%;
		background: rgb(10 10 10 / 0.55);
		color: #fff;
		cursor: pointer;
		backdrop-filter: blur(12px);
		transform: translateY(-50%);
		transition:
			background 0.2s ease,
			border-color 0.2s ease,
			transform 0.2s ease;
	}
	.arrow:hover {
		border-color: rgb(255 255 255 / 0.4);
		background: rgb(10 10 10 / 0.85);
	}
	.arrow:active {
		transform: translateY(-50%) scale(0.95);
	}
	.arrow:focus-visible,
	.dot:focus-visible {
		outline: 2px solid var(--nu-brand-300, #6fddad);
		outline-offset: 2px;
	}
	.arrow path {
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.prev {
		left: 16px;
	}
	.next {
		right: 16px;
	}

	.dots {
		position: absolute;
		bottom: 16px;
		left: 50%;
		z-index: 3000;
		display: flex;
		gap: 8px;
		padding: 8px 12px;
		border-radius: 999px;
		background: rgb(10 10 10 / 0.4);
		backdrop-filter: blur(4px);
		transform: translateX(-50%);
	}
	.dot {
		width: 7px;
		height: 7px;
		padding: 0;
		border: 0;
		border-radius: 999px;
		background: rgb(255 255 255 / 0.3);
		cursor: pointer;
		transition:
			width 0.25s ease,
			background 0.25s ease;
	}
	.current {
		width: 20px;
		background: #fff;
	}

	@media (prefers-reduced-motion: reduce) {
		.arrow,
		.dot {
			transition: none;
		}
	}
</style>
