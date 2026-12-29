<script module lang="ts">
	export interface FlowingMenuItem {
		text: string;
		link?: string;
		/** Shown in the marquee next to the text. */
		image?: string;
		/** Marquee text when it should differ from `text`. */
		marquee?: string;
		/** Small text on the right of the row. */
		meta?: string;
	}

	export type FlowingMenuDirection = 'left' | 'right' | 'alternate';
	export type FlowingMenuImageShape = 'pill' | 'rounded' | 'circle';

	interface Span {
		top: number;
		height: number;
	}

	interface Ticker {
		/** Scroll offset of the marquee, in px. */
		x: number;
		/** Width of one repeat of the text. */
		part: number;
		/** 0 while still, 1 at full speed; eased. */
		spin: number;
		/** The band is currently over this row. */
		covered: boolean;
	}

	type Edge = 'top' | 'bottom' | 'center';

	const directions: FlowingMenuDirection[] = ['left', 'right', 'alternate'];
	const shapes: FlowingMenuImageShape[] = ['pill', 'rounded', 'circle'];
	const easing = 'cubic-bezier(0.2, 0.9, 0.2, 1)';

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';

	interface Props {
		items?: FlowingMenuItem[];
		/** Marquee speed, in px per second. */
		speed?: number;
		direction?: FlowingMenuDirection;
		/** How much horizontal pointer speed pushes the marquee, 0 to 1. */
		followCursor?: number;
		/** Time the band takes to settle on a row, in seconds. */
		duration?: number;
		/** How far the band stretches while it travels, 0 to 1. */
		stretch?: number;
		/** How far the band leans toward the pointer inside a row, 0 to 1. */
		magnet?: number;
		/** Space between the band and the row edges, in px. */
		bandInset?: number;
		/** Corner radius of the band, in px. */
		bandRadius?: number;
		/** One band is shared by all rows and slides its content along, instead of each row clipping its own. */
		carryContent?: boolean;
		textColor?: string;
		bgColor?: string;
		marqueeBgColor?: string;
		marqueeTextColor?: string;
		borderColor?: string;
		dividers?: boolean;
		/** Fade the other rows while one is under the band. */
		dimInactive?: boolean;
		align?: 'center' | 'left';
		showIndex?: boolean;
		showArrow?: boolean;
		imageShape?: FlowingMenuImageShape;
		/** Slide the rows in and sweep the band over them once. */
		intro?: boolean;
		/** Index of the current page; gets a dot. */
		activeIndex?: number;
		onItemClick?: (item: FlowingMenuItem, index: number, event: MouseEvent) => void;
		ariaLabel?: string;
		class?: string;
		style?: string;
	}

	let {
		items = [],
		speed = 60,
		direction = 'left',
		followCursor = 0.4,
		duration = 0.5,
		stretch = 0.6,
		magnet = 0.25,
		bandInset = 0,
		bandRadius = 0,
		carryContent = false,
		textColor = '#ffffff',
		bgColor = '#0a0a0a',
		marqueeBgColor = '#19b378',
		marqueeTextColor = '#0a0a0a',
		borderColor = 'rgb(255 255 255 / 0.14)',
		dividers = true,
		dimInactive = false,
		align = 'center',
		showIndex = false,
		showArrow = false,
		imageShape = 'pill',
		intro = true,
		activeIndex,
		onItemClick,
		ariaLabel = 'Menu',
		class: className,
		style
	}: Props = $props();

	let root: HTMLElement;
	let list: HTMLUListElement;
	let floating: HTMLDivElement | undefined = $state();
	const itemEls: (HTMLLIElement | null)[] = [];
	const bandEls: (HTMLDivElement | null)[] = [];
	const trackEls: (HTMLDivElement | null)[] = [];
	const layerEls: (HTMLDivElement | null)[] = [];
	const layerTrackEls: (HTMLDivElement | null)[] = [];

	// how many copies of each row's text fill its marquee
	let copies = $state<number[]>([]);
	// row index shown by each of the two floating layers of `carryContent`
	let layerRows = $state<number[]>([-1, -1]);
	// row under the band, -1 when it is away
	let hovered = $state(-1);
	// the band as a share of a row's height, so marquee content shrinks with an inset band
	let bandScale = $state('1');

	const look = $derived({
		speed: Math.max(0, speed),
		direction: directions.includes(direction) ? direction : 'left',
		followCursor: clamp(followCursor, 0, 1),
		duration: Math.max(0.1, duration),
		stretch: clamp(stretch, 0, 1),
		magnet: clamp(magnet, 0, 1),
		bandInset: Math.max(0, bandInset),
		bandRadius: Math.max(0, bandRadius),
		carryContent
	});
	const shape = $derived(shapes.includes(imageShape) ? imageShape : 'pill');

	// the liquid band: its top and bottom edges are springs of their own
	const glide = { top: 0, bottom: 0, vTop: 0, vBottom: 0, toTop: 0, toBottom: 0, lead: 1, shown: false, index: -1, rest: 0 };
	const cursor: { x: number; y: number | null; at: number; vx: number } = { x: 0, y: null, at: 0, vx: 0 };
	// carried content cross-fades between two layers
	const swap = { current: 0, progress: 1, dir: 1, rows: [-1, -1], fromOpacity: 0, fromOffset: 0 };
	const tickers: Ticker[] = [];
	let spans: (Span | null)[] = [];
	let raf = 0;
	let lastFrame = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];
	let touched = false;

	const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
	const tickerOf = (index: number) => (tickers[index] ??= { x: 0, part: 0, spin: 0, covered: false });
	const insetFor = (height: number) => Math.min(look.bandInset, Math.max(0, height / 2 - 2));
	const rowHeight = () => spans.find(Boolean)?.height ?? 0;
	const slide = (x: number) => `translate3d(${x.toFixed(2)}px, 0, 0)`;

	function paintFloating() {
		const g = glide;
		const o = look;
		if (!floating) return;
		if (!g.shown || g.bottom - g.top < 0.25) {
			floating.style.visibility = 'hidden';
			return;
		}
		const height = rowHeight();
		const side = insetFor(height);
		const radius = Math.min(o.bandRadius, (g.bottom - g.top) / 2, Math.max(0, list.clientWidth / 2 - side));
		floating.style.visibility = 'visible';
		floating.style.clipPath = `inset(${g.top.toFixed(2)}px ${side}px ${(list.clientHeight - g.bottom).toFixed(2)}px ${side}px round ${radius.toFixed(2)}px)`;
		const middle = (g.top + g.bottom) / 2;
		const eased = easeOutCubic(swap.progress);
		const travel = height * 0.8 * swap.dir;
		for (const slot of [0, 1]) {
			const layer = layerEls[slot];
			const index = swap.rows[slot];
			if (!layer) continue;
			const front = slot === swap.current;
			const shown = index >= 0 && (front || swap.progress < 1);
			layer.style.visibility = shown ? 'visible' : 'hidden';
			if (!shown) continue;
			const offset = front ? (1 - eased) * travel : swap.fromOffset - eased * travel;
			layer.style.height = `${height}px`;
			layer.style.opacity = (front ? eased : swap.fromOpacity * (1 - eased)).toFixed(3);
			layer.style.transform = `translate3d(0, ${(middle - height / 2 + offset).toFixed(2)}px, 0)`;
			const ticker = tickerOf(index);
			ticker.covered = true;
			const track = layerTrackEls[slot];
			if (track) track.style.transform = slide(ticker.x);
		}
	}

	/** Clip each row's marquee to the part of the band that lies over it. */
	function paint() {
		const g = glide;
		const o = look;
		const bandHeight = Math.max(0, g.bottom - g.top);
		itemEls.forEach((item, index) => {
			const span = spans[index];
			const band = bandEls[index];
			if (!item || !band || !span) return;
			const ticker = tickerOf(index);
			ticker.covered = false;
			const from = Math.max(g.top, span.top);
			const to = Math.min(g.bottom, span.top + span.height);
			if (o.carryContent || !g.shown || to - from < 0.25) {
				band.style.visibility = 'hidden';
			} else {
				const side = insetFor(span.height);
				const radius = Math.min(o.bandRadius, bandHeight / 2, Math.max(0, item.clientWidth / 2 - side));
				band.style.visibility = 'visible';
				band.style.clipPath = `inset(${(g.top - span.top).toFixed(2)}px ${side}px ${(span.top + span.height - g.bottom).toFixed(2)}px ${side}px round ${radius.toFixed(2)}px)`;
				ticker.covered = (to - from) / span.height > 0.04;
			}
			const track = trackEls[index];
			if (track) track.style.transform = slide(ticker.x);
		});
		if (o.carryContent) paintFloating();
		else if (floating) floating.style.visibility = 'hidden';
	}

	function tick(now: number) {
		raf = 0;
		const o = look;
		const g = glide;
		const still = reduced();
		const dt = clamp((now - lastFrame) / 1000, 0, 1 / 20);
		lastFrame = now;
		let busy = false;

		if (g.shown) {
			const span = g.index >= 0 ? spans[g.index] : null;
			if (span) {
				const inset = insetFor(span.height);
				const lean =
					cursor.y === null || still
						? 0
						: clamp((cursor.y - (span.top + span.height / 2)) * o.magnet, -span.height * 0.3, span.height * 0.3);
				g.toTop = span.top + inset + lean;
				g.toBottom = span.top + span.height - inset + lean;
			} else if (g.index < 0) {
				g.toTop = g.toBottom = g.rest;
			}
			// the edge that leads the move is the stiffer spring, which stretches the band
			const gap = (g.toTop + g.toBottom) / 2 - (g.top + g.bottom) / 2;
			if (Math.abs(gap) > 2) g.lead = gap > 0 ? 1 : -1;
			if (still) {
				g.top = g.toTop;
				g.bottom = g.toBottom;
				g.vTop = g.vBottom = 0;
			} else {
				const omega = (Math.PI * 2) / o.duration;
				const fast = omega * (1 + 1.1 * o.stretch);
				const slow = omega * (1 - 0.4 * o.stretch);
				const zeta = 1 - 0.3 * o.stretch;
				const wTop = g.lead > 0 ? slow : fast;
				const wBottom = g.lead > 0 ? fast : slow;
				const steps = Math.max(1, Math.ceil(dt * 240));
				const h = dt / steps;
				for (let i = 0; i < steps; i++) {
					g.vTop += (-wTop * wTop * (g.top - g.toTop) - 2 * zeta * wTop * g.vTop) * h;
					g.vBottom += (-wBottom * wBottom * (g.bottom - g.toBottom) - 2 * zeta * wBottom * g.vBottom) * h;
					g.top += g.vTop * h;
					g.bottom += g.vBottom * h;
					if (g.bottom < g.top) {
						const mid = (g.top + g.bottom) / 2;
						g.top = g.bottom = mid;
						g.vTop = g.vBottom = (g.vTop + g.vBottom) / 2;
					}
				}
			}
			const settled =
				Math.abs(g.top - g.toTop) < 0.1 &&
				Math.abs(g.bottom - g.toBottom) < 0.1 &&
				Math.abs(g.vTop) < 2 &&
				Math.abs(g.vBottom) < 2;
			if (settled) {
				g.top = g.toTop;
				g.bottom = g.toBottom;
				g.vTop = g.vBottom = 0;
				if (g.index < 0 && g.bottom - g.top < 0.5) g.shown = false;
			} else {
				busy = true;
			}
		}

		if (swap.progress < 1) {
			swap.progress = still ? 1 : Math.min(1, swap.progress + dt / (o.duration * 0.8));
			busy = true;
		}

		cursor.vx *= Math.exp(-dt / 0.3);
		const push = clamp(cursor.vx * o.followCursor * 0.55, -1600, 1600);

		tickers.forEach((ticker, index) => {
			if (!ticker) return;
			const goal = ticker.covered ? 1 : 0;
			ticker.spin += (goal - ticker.spin) * (1 - Math.exp(-dt / 0.35));
			if (Math.abs(goal - ticker.spin) < 0.002) ticker.spin = goal;
			if (!ticker.covered && ticker.spin === 0) return;
			busy = true;
			if (ticker.part <= 0 || still) return;
			const flow = o.direction === 'alternate' ? (index % 2 ? 1 : -1) : o.direction === 'right' ? 1 : -1;
			ticker.x += (flow * o.speed + push) * ticker.spin * dt;
			// wrap into [-part, 0) so the repeats line up
			ticker.x = (((ticker.x % ticker.part) + ticker.part) % ticker.part) - ticker.part;
		});

		paint();
		if (busy) raf = requestAnimationFrame(tick);
	}

	function wake() {
		if (raf) return;
		lastFrame = performance.now();
		raf = requestAnimationFrame(tick);
	}

	/** Send the band to a row, entering from the given edge when it was away. */
	function goTo(index: number, from: Edge) {
		const span = spans[index];
		if (!span) return;
		const g = glide;
		const inset = insetFor(span.height);
		const top = span.top + inset;
		const bottom = span.top + span.height - inset;
		const showing = swap.rows[swap.current];
		if (look.carryContent && showing !== index) {
			if (!g.shown || showing < 0) {
				swap.rows[swap.current] = index;
				swap.progress = 1;
			} else {
				const eased = easeOutCubic(swap.progress);
				swap.fromOpacity = eased;
				swap.fromOffset = (1 - eased) * span.height * 0.8 * swap.dir;
				swap.dir = index > showing ? 1 : -1;
				swap.current = 1 - swap.current;
				swap.rows[swap.current] = index;
				swap.progress = 0;
			}
			layerRows = [...swap.rows];
		}
		if (!g.shown) {
			g.top = g.bottom = from === 'bottom' ? bottom : from === 'center' ? (top + bottom) / 2 : top;
			g.vTop = g.vBottom = 0;
			g.shown = true;
		}
		const shift = (top + bottom) / 2 - (g.top + g.bottom) / 2;
		g.lead = Math.abs(shift) > 0.5 ? (shift > 0 ? 1 : -1) : from === 'bottom' ? -1 : 1;
		g.toTop = top;
		g.toBottom = bottom;
		g.index = hovered = index;
		wake();
	}

	/** Collapse the band into one edge of the row it was on. */
	function release(toward: Edge) {
		const g = glide;
		if (!g.shown) return;
		const point = toward === 'top' ? g.toTop : toward === 'bottom' ? g.toBottom : (g.toTop + g.toBottom) / 2;
		g.lead = toward === 'top' ? -1 : 1;
		g.rest = g.toTop = g.toBottom = point;
		g.index = hovered = -1;
		cursor.y = null;
		wake();
	}

	const rowAt = (clientY: number) => {
		const y = clientY - list.getBoundingClientRect().top;
		return spans.findIndex((span) => span && y >= span.top && y < span.top + span.height);
	};

	const halfOf = (clientY: number, index: number): 'top' | 'bottom' => {
		const span = spans[index];
		if (!span) return 'top';
		return clientY - list.getBoundingClientRect().top - span.top < span.height / 2 ? 'top' : 'bottom';
	};

	function stopIntro() {
		touched = true;
		timers.forEach(clearTimeout);
		timers = [];
	}

	function measure() {
		spans = itemEls.map((item) => (item ? { top: item.offsetTop, height: item.offsetHeight } : null));
		const first = spans[0];
		if (first) bandScale = String(first.height ? (first.height - insetFor(first.height) * 2) / first.height : 1);
		const next = itemEls.map((item, index) => {
			const ticker = tickerOf(index);
			const width = trackEls[index]?.firstElementChild?.getBoundingClientRect().width ?? 0;
			const total = item?.getBoundingClientRect().width ?? 0;
			if (width > 0) {
				ticker.part = width;
				ticker.x = (((ticker.x % width) + width) % width) - width;
			}
			return width > 0 ? Math.max(2, Math.ceil(total / width) + 1) : 3;
		});
		const current = untrack(() => copies);
		if (current.length !== next.length || current.some((value, index) => value !== next[index])) copies = next;
		const span = glide.shown && glide.index >= 0 ? spans[glide.index] : null;
		if (span) {
			const inset = insetFor(span.height);
			glide.toTop = span.top + inset;
			glide.toBottom = span.top + span.height - inset;
		}
		paint();
		wake();
	}

	// measure again when the rows, the inset, the size or a marquee's text change
	$effect(() => {
		void items;
		void bandInset;
		untrack(() => {
			itemEls.length = bandEls.length = trackEls.length = items.length;
			tickers.length = items.length;
			measure();
		});
		const observer = new ResizeObserver(() => measure());
		observer.observe(root);
		for (const track of trackEls) if (track?.firstElementChild) observer.observe(track.firstElementChild);
		return () => observer.disconnect();
	});

	$effect(() => {
		void [items, copies, layerRows, look];
		untrack(paint);
	});

	// the rows slide in, then the band sweeps down them once
	$effect(() => {
		if (!untrack(() => intro) || reduced()) return;
		root.querySelectorAll('[data-intro-line]').forEach((node, index) => {
			node.animate([{ transform: 'translateY(110%)' }, { transform: 'none' }], {
				duration: 900,
				delay: index * 70,
				easing,
				fill: 'backwards'
			});
		});
		root.querySelectorAll('[data-intro-fade]').forEach((node, index) => {
			node.animate([{ opacity: 0 }, { opacity: 1 }], {
				duration: 700,
				delay: 200 + index * 40,
				easing: 'ease',
				fill: 'backwards'
			});
		});
		root.querySelectorAll('[data-intro-rule]').forEach((node, index) => {
			node.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], {
				duration: 1100,
				delay: index * 70,
				easing,
				fill: 'backwards'
			});
		});
		const count = itemEls.filter(Boolean).length;
		const begin = 650 + count * 70;
		for (let index = 0; index < count; index++)
			timers.push(setTimeout(() => !touched && goTo(index, 'top'), begin + index * 170));
		timers.push(setTimeout(() => !touched && release('bottom'), begin + count * 170 + 120));
		return () => {
			timers.forEach(clearTimeout);
			timers = [];
		};
	});

	onMount(() => () => cancelAnimationFrame(raf));

	function onPointerMove(event: PointerEvent) {
		if (event.pointerType === 'touch') return;
		stopIntro();
		const now = performance.now();
		const elapsed = (now - cursor.at) / 1000;
		if (elapsed > 0 && elapsed < 0.1) {
			const instant = (event.clientX - cursor.x) / elapsed;
			cursor.vx += (instant - cursor.vx) * (1 - Math.exp(-elapsed / 0.08));
		}
		cursor.x = event.clientX;
		cursor.at = now;
		cursor.y = event.clientY - list.getBoundingClientRect().top;
		const index = rowAt(event.clientY);
		if (index >= 0 && index !== glide.index) goTo(index, halfOf(event.clientY, index));
		else wake();
	}

	function onPointerLeave(event: PointerEvent) {
		if (event.pointerType === 'touch' || glide.index < 0) return;
		const rect = list.getBoundingClientRect();
		if (event.clientY <= rect.top) release('top');
		else if (event.clientY >= rect.bottom) release('bottom');
		else release(halfOf(event.clientY, glide.index));
	}

	function onLinkPointerDown(event: PointerEvent, index: number) {
		if (event.pointerType !== 'touch') return;
		stopIntro();
		goTo(index, halfOf(event.clientY, index));
	}

	function onLinkFocus(event: FocusEvent, index: number) {
		if (!(event.currentTarget as HTMLElement).matches(':focus-visible')) return;
		stopIntro();
		goTo(index, 'top');
	}

	function onLinkBlur(event: FocusEvent) {
		const next = event.relatedTarget as Node | null;
		if (!next || !list.contains(next)) release('bottom');
	}
</script>

{#snippet parts(item: FlowingMenuItem, count: number)}
	{#each { length: count }, copy}
		<div class="part">
			<span class="part-text">{item.marquee ?? item.text}</span>
			{#if item.image}
				<span class="image" style:background-image="url({item.image})"></span>
			{/if}
		</div>
	{/each}
{/snippet}

<nav
	bind:this={root}
	class={['flowing-menu', className]}
	{style}
	style:background-color={bgColor}
	style:color={textColor}
	style:--flowing-menu-border={borderColor}
	style:--flowing-menu-band={bandScale}
	aria-label={ariaLabel}
	data-align={align === 'left' ? 'left' : 'center'}
	data-shape={shape}
>
	<ul bind:this={list} class="list" onpointermove={onPointerMove} onpointerleave={onPointerLeave}>
		{#each items as item, index (`${item.text}-${index}`)}
			{@const current = index === activeIndex}
			<li
				bind:this={itemEls[index]}
				class="item"
				data-current={index === hovered ? '' : undefined}
				data-dimmed={dimInactive && hovered >= 0 && index !== hovered ? '' : undefined}
			>
				{#if dividers && index > 0}
					<span class="divider" data-intro-rule aria-hidden="true"></span>
				{/if}
				<svelte:element
					this={item.link ? 'a' : 'button'}
					class="link"
					href={item.link || undefined}
					type={item.link ? undefined : 'button'}
					aria-current={current ? 'page' : undefined}
					onpointerdown={(event: PointerEvent) => onLinkPointerDown(event, index)}
					onfocus={(event: FocusEvent) => onLinkFocus(event, index)}
					onblur={onLinkBlur}
					onclick={(event: MouseEvent) => onItemClick?.(item, index, event)}
				>
					<span class="index" data-intro-fade aria-hidden="true">
						{showIndex ? String(index + 1).padStart(2, '0') : ''}
					</span>
					<span class="label">
						<span class="label-text" data-intro-line>{item.text}</span>
						{#if current}
							<span class="dot" aria-hidden="true"></span>
						{/if}
					</span>
					<span class="end" data-intro-fade aria-hidden="true">
						{#if item.meta}
							<span class="meta">{item.meta}</span>
						{/if}
						{#if showArrow}
							<svg
								class="arrow"
								viewBox="0 0 24 24"
								width="22"
								height="22"
								fill="none"
								stroke="currentColor"
								stroke-width="1.75"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path d="M7 17 17 7M8 7h9v9" />
							</svg>
						{/if}
					</span>
				</svelte:element>
				<div
					bind:this={bandEls[index]}
					class="band"
					aria-hidden="true"
					style:background-color={marqueeBgColor}
					style:color={marqueeTextColor}
				>
					<div bind:this={trackEls[index]} class="track">
						{@render parts(item, copies[index] ?? 3)}
					</div>
				</div>
			</li>
		{/each}
	</ul>
	{#if carryContent}
		<div
			bind:this={floating}
			class="band"
			aria-hidden="true"
			style:background-color={marqueeBgColor}
			style:color={marqueeTextColor}
		>
			{#each [0, 1] as slot (slot)}
				{@const row = layerRows[slot] >= 0 ? items[layerRows[slot]] : null}
				<div bind:this={layerEls[slot]} class="layer">
					<div bind:this={layerTrackEls[slot]} class="track">
						{#if row}
							{@render parts(row, copies[layerRows[slot]] ?? 3)}
						{/if}
					</div>
				</div>
			{/each}
		</div>
	{/if}
</nav>

<style>
	.flowing-menu {
		position: relative;
		box-sizing: border-box;
		width: 100%;
		height: 100%;
		overflow: hidden;
		font-family: var(--nu-font-sans, inherit);
	}
	.list {
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	/* a size container: the text below scales with the row's height (cqh) and width (cqw) */
	.item {
		position: relative;
		flex: 1 1 0;
		min-height: 3.5rem;
		overflow: hidden;
		container-type: size;
	}
	.divider {
		position: absolute;
		top: 0;
		right: 0;
		left: 0;
		height: 1px;
		background: var(--flowing-menu-border, rgb(255 255 255 / 0.14));
		transform-origin: left;
		pointer-events: none;
	}
	.link {
		position: relative;
		box-sizing: border-box;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 16px;
		width: 100%;
		height: 100%;
		padding: 0 clamp(16px, 4cqw, 40px);
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		text-decoration: none;
		outline: none;
		cursor: pointer;
		transition: opacity 450ms ease;
		-webkit-tap-highlight-color: transparent;
	}
	[data-align='left'] .link {
		grid-template-columns: auto 1fr auto;
	}
	[data-dimmed] .link {
		opacity: 0.32;
	}
	.link:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: -4px;
	}
	.index,
	.meta {
		font-size: clamp(11px, 12cqh, 15px);
		font-variant-numeric: tabular-nums;
		opacity: 0.5;
	}
	.index {
		min-width: 1.6em;
		justify-self: start;
	}
	.label {
		display: flex;
		align-items: center;
		gap: 0.28em;
		justify-self: center;
		overflow: hidden;
		padding-block: 0.06em;
		font-size: clamp(16px, 40cqh, 140px);
		font-weight: 500;
		line-height: 1.1;
		letter-spacing: -0.035em;
		white-space: nowrap;
	}
	[data-align='left'] .label {
		justify-self: start;
	}
	.label-text {
		display: block;
	}
	.dot {
		display: block;
		flex-shrink: 0;
		width: 0.2em;
		height: 0.2em;
		border-radius: 50%;
		background: currentColor;
	}
	.end {
		display: flex;
		align-items: center;
		gap: 14px;
		justify-self: end;
	}
	.arrow {
		opacity: 0.55;
	}
	/* the marquee layer, clipped to nothing until the band reaches it */
	.band {
		position: absolute;
		inset: 0;
		z-index: 1;
		overflow: hidden;
		visibility: hidden;
		clip-path: inset(50% 0 50% 0);
		pointer-events: none;
	}
	.track {
		display: flex;
		align-items: center;
		width: max-content;
		height: 100%;
		will-change: transform;
	}
	.part {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		height: 100%;
	}
	.part-text {
		padding-inline: 0.4em;
		font-size: clamp(14px, calc(38cqh * var(--flowing-menu-band, 1)), 130px);
		font-weight: 400;
		line-height: 1.1;
		letter-spacing: -0.025em;
		white-space: nowrap;
	}
	.image {
		display: block;
		flex-shrink: 0;
		height: calc(56cqh * var(--flowing-menu-band, 1));
		margin-inline: calc(3.5cqh * var(--flowing-menu-band, 1));
		aspect-ratio: 2.2 / 1;
		border-radius: 9999px;
		background-position: center;
		background-size: cover;
	}
	[data-shape='circle'] .image {
		aspect-ratio: 1;
	}
	[data-shape='rounded'] .image {
		aspect-ratio: 3 / 2;
		border-radius: min(4px, calc(10cqh * var(--flowing-menu-band, 1)));
	}
	.layer {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 25%;
		container-type: size;
		will-change: transform, opacity;
	}
</style>
