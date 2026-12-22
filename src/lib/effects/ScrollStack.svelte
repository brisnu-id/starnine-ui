<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type ScrollStackItem = {
		content: Snippet;
		/** Extra class names for the card. */
		itemClassName?: string;
		/** Inline styles for the card. */
		style?: string;
	};
	export type ScrollStackCard = Snippet | ScrollStackItem;

	const asItem = (card: ScrollStackCard): ScrollStackItem =>
		typeof card === 'function' ? { content: card } : card;

	/** A number is px; a "%" string is a share of `size`. */
	const toPx = (value: number | string, size: number) => {
		if (typeof value === 'number') return value;
		const text = value.trim();
		return text.endsWith('%') ? (parseFloat(text) / 100) * size : parseFloat(text) || 0;
	};
	const toCss = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);

	/** True when a nested scroller under the wheel can still move in that direction. */
	function canScrollInside(from: Element | null, stop: Element, delta: number) {
		for (let node = from; node && node !== stop; node = node.parentElement) {
			if (node.scrollHeight <= node.clientHeight + 1) continue;
			const overflow = getComputedStyle(node).overflowY;
			if (overflow !== 'auto' && overflow !== 'scroll') continue;
			const room =
				delta > 0 ? node.scrollTop + node.clientHeight < node.scrollHeight - 1 : node.scrollTop > 0;
			if (room) return true;
		}
		return false;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** One snippet per card, or `{ content, itemClassName, style }` to style a card. */
		cards: ScrollStackCard[];
		class?: string;
		/** Gap between cards before they stack, in px. */
		itemDistance?: number;
		/** How far each card rests below the one before it, in px. */
		itemStackDistance?: number;
		/** Where the stack pins from the top; a number is px, a string like "15%" a share of the view. */
		stackPosition?: number | string;
		/** How much a card shrinks for each card stacked on top of it. */
		itemScale?: number;
		/** The smallest a buried card can shrink to. */
		baseScale?: number;
		/** How much a card darkens per card on top, 0 to 1. */
		dimAmount?: number;
		/** Blur per card on top, in px. */
		blurAmount?: number;
		/** How far buried cards lean back in 3D, in degrees. */
		tiltAmount?: number;
		/** How far buried cards turn, alternating sides, in degrees. */
		rotationAmount?: number;
		/** How long the finished stack stays pinned, in px of scrolling. */
		holdDistance?: number;
		/** Glide mouse-wheel scrolling; touch, keyboard and scrollbar stay native. */
		smoothScroll?: boolean;
		/** When scrolling stops near a card, glide the rest of the way onto the stack. */
		snap?: boolean;
		/** Stack as the page scrolls instead of inside its own container. */
		useWindowScroll?: boolean;
		/** Called when the last card lands on the stack. */
		onStackComplete?: () => void;
	}

	let {
		cards,
		class: className,
		itemDistance = 100,
		itemStackDistance = 24,
		stackPosition = '15%',
		itemScale = 0.05,
		baseScale = 0.8,
		dimAmount = 0.2,
		blurAmount = 0,
		tiltAmount = 0,
		rotationAmount = 0,
		holdDistance = 200,
		smoothScroll = true,
		snap = false,
		useWindowScroll = false,
		onStackComplete
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let inner = $state<HTMLDivElement>();
	let tail = $state<HTMLDivElement>();
	let relayout: (() => void) | undefined;

	const items = $derived(cards.map(asItem));

	// any option change re-runs the layout pass
	$effect(() => {
		void [items, itemDistance, itemStackDistance, stackPosition, itemScale, baseScale, dimAmount];
		void [
			blurAmount,
			tiltAmount,
			rotationAmount,
			holdDistance,
			smoothScroll,
			snap,
			onStackComplete
		];
		untrack(() => relayout?.());
	});

	$effect(() => {
		if (!root || !inner || !tail) return;
		const [rootEl, innerEl, tailEl, windowed] = [root, inner, tail, useWindowScroll];
		return untrack(() => run(rootEl, innerEl, tailEl, windowed));
	});

	function run(rootEl: HTMLElement, innerEl: HTMLElement, tailEl: HTMLElement, windowed: boolean) {
		const scroller: Window | HTMLElement = windowed ? window : rootEl;
		const calm = matchMedia('(prefers-reduced-motion: reduce)');
		// last value written to the DOM per key, so unchanged values cost nothing
		const written = new Map<string, string | number>();
		let layoutFrame = 0;
		let glideFrame = 0;
		let settleTimer = 0;
		let stacked = false;
		let gliding = false;
		let pressed = false;
		let position = 0;
		let goal = 0;
		let lastScrollTop = 0;
		let lastTick = 0;
		let snapPoints: number[] = [];
		let snapReach = 0;

		const scrollTop = () => (windowed ? scrollY : rootEl.scrollTop);
		const scrollMax = () =>
			windowed
				? document.documentElement.scrollHeight - innerHeight
				: rootEl.scrollHeight - rootEl.clientHeight;
		const scrollTo = (top: number) => {
			lastScrollTop = top;
			scroller.scrollTo({ top, behavior: 'instant' });
		};

		const put = <T extends string | number>(key: string, value: T, apply: (value: T) => void) => {
			if (written.get(key) === value) return false;
			written.set(key, value);
			apply(value);
			return true;
		};

		function layout() {
			layoutFrame = 0;
			const slots = [...innerEl.querySelectorAll<HTMLElement>(':scope > [data-slot]')];
			if (!slots.length) return;

			const viewHeight = windowed ? innerHeight : rootEl.clientHeight;
			const viewTop = windowed ? 0 : rootEl.getBoundingClientRect().top + rootEl.clientTop;
			const pin = toPx(stackPosition, viewHeight);
			const heights = slots.map((slot) => slot.offsetHeight);
			const tops = slots.map((slot) => slot.getBoundingClientRect().top);
			const lastPin = pin + (slots.length - 1) * itemStackDistance;
			const padTop = windowed ? 0 : pin;
			const tailHeight =
				holdDistance +
				(windowed ? 0 : Math.max(0, viewHeight - lastPin - heights[heights.length - 1]));

			let moved = put('pad', padTop, (px) => (innerEl.style.paddingTop = `${px}px`));
			moved = put('tail', tailHeight, (px) => (tailEl.style.height = `${px}px`)) || moved;

			// scroll offsets at which each card sits exactly on its pin
			let flow = innerEl.getBoundingClientRect().top - viewTop + scrollTop() + padTop;
			snapPoints = heights.map((height, i) => {
				const point = flow - pin - i * itemStackDistance;
				flow += height + itemDistance;
				return point;
			});
			snapReach = Math.max(40, (heights[0] + itemDistance - itemStackDistance) / 2);

			// how deeply each card is buried: one unit per card that fully covers it
			const depths = slots.map(() => 0);
			let lastCover = 0;
			for (let j = 1; j < slots.length; j++) {
				const pinned = viewTop + pin + (j - 1) * itemStackDistance;
				const from = pinned + heights[j - 1];
				const span = Math.max(1, from - pinned - itemStackDistance);
				const cover = Math.min(1, Math.max(0, (from - tops[j]) / span));
				for (let i = 0; i < j; i++) depths[i] += cover;
				lastCover = cover;
			}

			const dimStep = Math.min(Math.max(dimAmount, 0), 1);
			slots.forEach((slot, i) => {
				const card = slot.firstElementChild as HTMLElement | null;
				if (!card) return;
				const depth = depths[i];
				const lean = Math.min(depth, 1);
				const scale = Math.max(Math.min(baseScale, 1), 1 - depth * itemScale);
				const tilt = -lean * tiltAmount;
				const turn = lean * rotationAmount * (i % 2 ? -1 : 1);
				const transform =
					depth < 0.0005
						? ''
						: `perspective(1200px) rotateX(${tilt.toFixed(2)}deg) rotate(${turn.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
				const blur = depth * blurAmount;
				put(`transform${i}`, transform, (value) => (card.style.transform = value));
				put(`filter${i}`, blur > 0.01 ? `blur(${blur.toFixed(2)}px)` : '', (value) => {
					card.style.filter = value;
				});
				put(`dim${i}`, (1 - Math.pow(1 - dimStep, depth)).toFixed(3), (value) => {
					card.style.setProperty('--ss-dim', value);
				});
			});

			const done = slots.length > 1 && lastCover >= 0.999;
			if (done !== stacked) {
				stacked = done;
				if (done) onStackComplete?.();
			}
			// padding or tail height changed the scroll range: measure once more
			if (moved) schedule();
		}

		const schedule = () => {
			if (!layoutFrame) layoutFrame = requestAnimationFrame(layout);
		};

		function settle() {
			settleTimer = 0;
			if (!snap || gliding || pressed || !snapPoints.length) return;
			const now = scrollTop();
			const nearest = snapPoints.reduce((best, point) =>
				Math.abs(point - now) < Math.abs(best - now) ? point : best
			);
			const gap = Math.abs(nearest - now);
			if (gap > 1 && gap < snapReach) glideTo(nearest);
		}
		const settleSoon = () => {
			clearTimeout(settleTimer);
			settleTimer = window.setTimeout(settle, 140);
		};

		function glide(now: number) {
			const dt = Math.min(0.05, Math.max(0, (now - lastTick) / 1000));
			lastTick = now;
			// the user scrolled by other means: let go
			if (Math.abs(scrollTop() - lastScrollTop) > 2) {
				gliding = false;
				glideFrame = 0;
				settleSoon();
				return;
			}
			position += (goal - position) * (1 - Math.pow(0.9, dt * 60));
			if (Math.abs(goal - position) < 0.5) position = goal;
			scrollTo(position);
			if (position === goal) {
				gliding = false;
				glideFrame = 0;
				settleSoon();
				return;
			}
			glideFrame = requestAnimationFrame(glide);
		}

		function glideTo(top: number) {
			goal = Math.min(Math.max(top, 0), scrollMax());
			if (calm.matches) return scrollTo(goal);
			if (gliding) return;
			gliding = true;
			position = scrollTop();
			lastScrollTop = position;
			lastTick = performance.now();
			glideFrame = requestAnimationFrame(glide);
		}

		const onScroll = () => {
			schedule();
			if (!gliding) settleSoon();
		};

		function onWheel(event: WheelEvent) {
			if (!smoothScroll || calm.matches || event.defaultPrevented || event.ctrlKey) return;
			if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
			const page = windowed ? innerHeight : rootEl.clientHeight;
			const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? page : 1;
			const delta = event.deltaY * unit;
			const stop = windowed ? document.body : rootEl;
			if (!delta || canScrollInside(event.target as Element | null, stop, delta)) return;
			const base = gliding ? goal : scrollTop();
			if ((delta < 0 && base <= 0) || (delta > 0 && base >= scrollMax() - 0.5)) return;
			event.preventDefault();
			clearTimeout(settleTimer);
			glideTo(base + delta);
		}

		const onPress = () => {
			pressed = true;
			clearTimeout(settleTimer);
		};
		const onRelease = () => {
			if (!pressed) return;
			pressed = false;
			settleSoon();
		};

		const observer = new ResizeObserver(schedule);
		observer.observe(rootEl);
		observer.observe(innerEl);
		scroller.addEventListener('scroll', onScroll, { passive: true });
		scroller.addEventListener('wheel', onWheel as EventListener, { passive: false });
		scroller.addEventListener('pointerdown', onPress, { passive: true });
		window.addEventListener('pointerup', onRelease, { passive: true });
		window.addEventListener('pointercancel', onRelease, { passive: true });
		window.addEventListener('resize', schedule);
		relayout = schedule;
		layout();

		return () => {
			cancelAnimationFrame(layoutFrame);
			cancelAnimationFrame(glideFrame);
			clearTimeout(settleTimer);
			observer.disconnect();
			scroller.removeEventListener('scroll', onScroll);
			scroller.removeEventListener('wheel', onWheel as EventListener);
			scroller.removeEventListener('pointerdown', onPress);
			window.removeEventListener('pointerup', onRelease);
			window.removeEventListener('pointercancel', onRelease);
			window.removeEventListener('resize', schedule);
			relayout = undefined;
		};
	}
</script>

<div
	bind:this={root}
	class={['scroll-stack', className]}
	data-window={useWindowScroll || undefined}
>
	<div bind:this={inner} class="inner">
		{#each items as item, index (index)}
			{@const gap = itemDistance - (items.length - index) * itemStackDistance}
			{#if index > 0}
				<div
					class="spacer"
					aria-hidden="true"
					style="height: {Math.max(0, gap)}px; margin-top: {Math.min(0, gap)}px;"
				></div>
			{/if}
			<div
				class="slot"
				data-slot=""
				style:top="calc({toCss(stackPosition)} + {index * itemStackDistance}px)"
				style:margin-bottom="{(items.length - 1 - index) * itemStackDistance}px"
				style:z-index={index + 1}
			>
				<div class={['card', item.itemClassName]} style={item.style}>
					{@render item.content()}
					<span class="dim" aria-hidden="true"></span>
				</div>
			</div>
		{/each}
		<div bind:this={tail} aria-hidden="true"></div>
	</div>
</div>

<style>
	.scroll-stack {
		position: relative;
		width: 100%;
		height: 100%;
		overflow-x: hidden;
		overflow-y: auto;
	}
	.scroll-stack[data-window] {
		height: auto;
		overflow: visible;
	}
	.inner {
		position: relative;
		padding-inline: clamp(1rem, 6%, 5rem);
	}
	.slot {
		position: sticky;
	}
	.card {
		position: relative;
		box-sizing: border-box;
		width: 100%;
		height: 20rem;
		padding: 2.5rem;
		border-radius: calc(var(--nu-radius-card, 12px) * 2);
		background: var(--nu-canvas, #ffffff);
		color: var(--nu-ink, #0a0a0a);
		box-shadow:
			0 0 0 1px var(--nu-line, rgb(10 10 10 / 0.08)),
			0 -12px 40px -16px rgb(10 10 10 / 0.3),
			0 24px 48px -24px rgb(10 10 10 / 0.35);
		transform-origin: top;
		will-change: transform;
	}
	.dim {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background: #0a0a0a;
		opacity: var(--ss-dim, 0);
		pointer-events: none;
	}
</style>
