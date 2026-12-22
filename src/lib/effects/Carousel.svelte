<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type CarouselContent = string | number | Snippet;

	export interface CarouselItem {
		id?: string | number;
		title?: CarouselContent;
		description?: CarouselContent;
		/** A snippet, or the path data of a 24x24 stroke icon. */
		icon?: Snippet | string;
		image?: string;
		alt?: string;
	}

	export type CarouselEntry = CarouselItem | string | Snippet;

	type Effect = 'tilt' | 'slide' | 'scale' | 'fade' | 'cube';

	/** Everything the pose maths needs, gathered once per change of props. */
	interface Layout {
		count: number;
		mode: Effect;
		width: number;
		bleed: number;
		inset: number;
		cardWidth: number;
		/** Distance between two neighbouring cards. */
		span: number;
		loop: boolean;
		autoplay: boolean;
		autoplayDelay: number;
		pauseOnHover: boolean;
		draggable: boolean;
		bars: boolean;
		/** How dark a cube face gets when it turns away. */
		shade: number;
	}

	interface Drag {
		id: number;
		x: number;
		y: number;
		pos: number;
		from: number;
		moved: boolean;
		samples: [number, number][];
	}

	interface Engine {
		goTo: (index: number) => void;
		step: (direction: number, auto?: boolean) => void;
		sync: () => void;
	}

	const defaultItems: CarouselItem[] = [
		{
			id: 1,
			title: 'Geser dengan momentum',
			description: 'Lempar kartunya dan ia meluncur ke posisinya.',
			icon: 'M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20'
		},
		{
			id: 2,
			title: 'Putar otomatis dengan penghitung',
			description: 'Indikator terisi agar orang tahu kartu berikutnya.',
			icon: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'
		},
		{
			id: 3,
			title: 'Lima transisi',
			description: 'Miring, geser, skala, pudar, atau putar seperti kubus.',
			icon: 'M12 3 2 8l10 5 10-5-10-5zM2 12l10 5 10-5M2 16l10 5 10-5'
		},
		{
			id: 4,
			title: 'Ramah papan ketik',
			description: 'Tombol panah, Home, dan End berpindah antar kartu.',
			icon: 'M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3'
		},
		{
			id: 5,
			title: 'Bawa konten apa saja',
			description: 'Berikan teks, gambar, atau komponen Anda sebagai kartu.',
			icon: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01'
		}
	];

	const effects = ['tilt', 'slide', 'scale', 'fade', 'cube'];
	// spring constants of the glide between cards
	const stiffness = 150;
	const damping = 24;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const wrap = (value: number, count: number) => ((value % count) + count) % count;
	/** The offset to `count` positions on a ring, folded into -count/2 .. count/2. */
	const nearest = (offset: number, count: number) => wrap(offset + count / 2, count) - count / 2;
	const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

	/** A mask that fades both ends of the row, so cards bleed out softly. */
	function edgeMask(size: number) {
		const stops = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((t) => [
			smootherstep(t).toFixed(3),
			(t * size).toFixed(1)
		]);
		const left = stops.map(([alpha, x]) => `rgb(0 0 0 / ${alpha}) ${x}px`);
		const right = [...stops]
			.reverse()
			.map(([alpha, x]) => `rgb(0 0 0 / ${alpha}) calc(100% - ${x}px)`);
		return `linear-gradient(to right, ${[...left, ...right].join(', ')})`;
	}

	/** Rubber band: the position may overshoot the ends a little, with resistance. */
	function band(value: number, max: number) {
		if (value < 0) return -0.3 * (1 - Math.exp(value / 0.55));
		if (value > max) return max + 0.3 * (1 - Math.exp((max - value) / 0.55));
		return value;
	}

	/** Transform, opacity and friends of card `index` while the carousel sits at `position`. */
	function pose(index: number, position: number, layout: Layout) {
		const offset = layout.loop ? nearest(index - position, layout.count) : index - position;
		const distance = Math.abs(offset);
		const near = Math.min(distance, 1);
		const result = {
			transform: 'none',
			opacity: 1,
			visible: true,
			layer: 10 - Math.min(9, Math.round(distance * 2)),
			shade: 0,
			focus: 1
		};
		if (layout.mode === 'fade') {
			const half = Math.min(1, near * 2);
			result.visible = distance < 1;
			result.opacity = 1 - near * near * (3 - 2 * near);
			result.transform = `scale(${1 - 0.04 * near})`;
			result.focus = 1 - half * half * (3 - 2 * half);
			return result;
		}
		if (layout.mode === 'cube') {
			const half = layout.cardWidth / 2;
			const turn = Math.sin(Math.PI * (position - Math.floor(position)));
			result.visible = distance < 1;
			result.transform = `scale(${1 - 0.12 * turn}) translateZ(${-half}px) rotateY(${clamp(offset, -1, 1) * 90}deg) translateZ(${half}px)`;
			result.shade = near * layout.shade;
			return result;
		}
		let x = offset * layout.span;
		result.visible = x > -(layout.inset + layout.cardWidth + 2) && x < layout.width + layout.bleed * 2 - layout.inset + 2;
		result.focus = 1 - near * near * (3 - 2 * near);
		if (layout.mode === 'tilt') {
			result.visible = result.visible && distance < 1;
			result.transform = `translate3d(${x}px, 0, 0) rotateY(${-clamp(offset, -1, 1) * 90}deg)`;
		} else if (layout.mode === 'scale') {
			x -= Math.sign(offset) * near * layout.cardWidth * 0.06;
			result.transform = `translate3d(${x}px, 0, 0) scale(${1 - 0.12 * near})`;
			result.opacity = 1 - 0.5 * near;
		} else {
			result.transform = `translate3d(${x}px, 0, 0)`;
		}
		return result;
	}

	const keyOf = (item: CarouselEntry, index: number) =>
		typeof item === 'object' && item !== null && item.id != null ? item.id : index;

	const toItem = (item: CarouselEntry): CarouselItem =>
		typeof item === 'string' ? { image: item } : typeof item === 'function' ? {} : (item ?? {});

	/** The width a framed or round carousel may take, so the card keeps its ratio. */
	const capOf = (base: number | string, round: boolean, frame: boolean, ratio: number) =>
		typeof base === 'number' && round && frame ? 20 + (base - 20) * Math.min(1, 1 / ratio) : base;
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';

	interface Props {
		/** Objects get the built-in card, strings are image URLs and snippets render as they are. */
		items?: CarouselEntry[];
		/** In px, or any CSS width. It never grows past its container. */
		baseWidth?: number | string;
		/** Width of a card divided by its height. */
		aspectRatio?: number;
		/** Space left of and right of the active card where the neighbours show, in px. For slide and scale. */
		peek?: number;
		/** Space between cards, in px. */
		gap?: number;
		/** Corner radius of the cards, in px. */
		radius?: number;
		/** The padded panel around the cards. */
		frame?: boolean;
		effect?: Effect;
		indicator?: 'dots' | 'bars' | 'counter' | 'none';
		arrows?: boolean;
		autoplay?: boolean;
		/** In ms. */
		autoplayDelay?: number;
		pauseOnHover?: boolean;
		loop?: boolean;
		draggable?: boolean;
		/** Circular cards in a round panel. */
		round?: boolean;
		initialIndex?: number;
		theme?: 'dark' | 'light';
		onChange?: (index: number) => void;
		class?: string;
		style?: string;
	}

	let {
		items = defaultItems,
		baseWidth = 300,
		aspectRatio = 1.25,
		peek = 0,
		gap = 16,
		radius = 12,
		frame = true,
		effect: transition = 'tilt',
		indicator = 'dots',
		arrows = false,
		autoplay = false,
		autoplayDelay = 3000,
		pauseOnHover = false,
		loop = false,
		draggable = true,
		round = false,
		initialIndex = 0,
		theme = 'dark',
		onChange,
		class: className,
		style
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let stage = $state<HTMLDivElement>();
	let viewport = $state<HTMLDivElement>();
	let counter = $state<HTMLSpanElement>();
	let dragging = $state(false);
	const slides: (HTMLDivElement | null)[] = [];
	const shades: (HTMLSpanElement | null)[] = [];
	const fills: (HTMLSpanElement | null)[] = [];
	let engine: Engine | null = null;

	const count = $derived(items.length);
	const mode = $derived((effects.includes(transition) ? transition : 'tilt') as Effect);
	// fade and cube stack the cards in place instead of laying them in a row
	const stacked = $derived(mode === 'fade' || mode === 'cube');
	const ratio = $derived(clamp(aspectRatio, 0.3, 4));
	const maxWidth = $derived(capOf(baseWidth, round, frame, ratio));
	// the width the stage really has; the observer replaces this first guess
	let width = $state(
		untrack(() => {
			const cap = capOf(baseWidth, round, frame, clamp(aspectRatio, 0.3, 4));
			return typeof cap === 'number' ? cap - (frame ? 20 : 0) : 300;
		})
	);
	let active = $state(untrack(() => clamp(Math.round(initialIndex), 0, Math.max(0, items.length - 1))));
	const start = untrack(() => active);
	let reported = start;
	let previous = start;

	const side = $derived(stacked || (round && frame) ? 0 : clamp(peek, 0, width * 0.2));
	const slot = $derived(Math.max(40, width - side * 2));
	const diameter = $derived(frame ? slot : Math.min(slot, slot / ratio));
	const cardWidth = $derived(round ? diameter : slot);
	const cardHeight = $derived(round ? diameter : slot / ratio);
	// without a frame the cards bleed out of the row, softened by a mask
	const clipped = $derived(!frame && !stacked);
	const bleed = $derived(clipped ? Math.round(Math.min(48, cardWidth * 0.12)) : 0);
	const inset = $derived(bleed + (width - cardWidth) / 2);
	const layout: Layout = $derived({
		count,
		mode,
		width,
		bleed,
		inset,
		cardWidth,
		span: cardWidth + Math.max(0, gap),
		loop: loop && count > 1,
		autoplay: autoplay && count > 1,
		autoplayDelay: Math.max(600, autoplayDelay),
		pauseOnHover,
		draggable: draggable && count > 1,
		bars: indicator === 'bars',
		shade: theme === 'light' ? 0.3 : 0.6
	});

	const hasControls = $derived(count > 1 && (indicator !== 'none' || arrows));
	const atStart = $derived(!layout.loop && active === 0);
	const atEnd = $derived(!layout.loop && active === count - 1);
	const perspective = $derived(
		mode === 'cube' ? `${Math.round(cardWidth * 2.6)}px` : mode === 'tilt' ? '1000px' : undefined
	);
	const mask = $derived(clipped ? edgeMask(inset) : undefined);
	// the controls sit inside the panel, except for round ones
	const inside = $derived(frame && !round);

	onMount(() => {
		const rootNode = root;
		const stageNode = stage;
		const view = viewport;
		if (!rootNode || !stageNode || !view) return;

		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		let reduce = motion.matches;
		const onMotion = () => {
			reduce = motion.matches;
			engine?.sync();
		};
		motion.addEventListener('change', onMotion);

		const live = {
			pos: start,
			vel: 0,
			target: start,
			shown: start,
			elapsed: 0,
			hovered: false,
			focused: false,
			visible: true,
			drag: null as Drag | null,
			wheeling: false,
			wheelTimer: 0,
			swallowClick: false,
			last: 0
		};
		let frame = 0;
		let alive = true;

		// pixels of travel that move the carousel by one position
		const unit = (l: Layout) => (l.mode === 'fade' || l.mode === 'cube' ? l.cardWidth : l.span);
		const limit = (l: Layout, value: number) => (l.loop ? value : clamp(value, 0, l.count - 1));

		const paint = () => {
			const l = layout;
			for (let i = 0; i < l.count; i++) {
				const slide = slides[i];
				if (!slide) continue;
				const next = pose(i, live.pos, l);
				slide.style.transform = next.transform;
				slide.style.opacity = String(next.opacity);
				slide.style.visibility = next.visible ? 'visible' : 'hidden';
				slide.style.zIndex = String(next.layer);
				slide.style.setProperty('--carousel-focus', String(next.focus));
				const shade = shades[i];
				if (shade) shade.style.opacity = String(next.shade);
			}
			if (!l.bars) return;
			const progress = l.autoplay && !reduce ? clamp(live.elapsed / l.autoplayDelay, 0, 1) : 1;
			for (let i = 0; i < l.count; i++) {
				const fill = fills[i];
				if (fill) fill.style.transform = `scaleX(${i < live.shown ? 1 : i === live.shown ? progress : 0})`;
			}
		};

		// the integer slide the carousel is heading for drives the indicators
		const announce = () => {
			const l = layout;
			if (!l.count) return;
			const index = l.loop ? wrap(Math.round(live.target), l.count) : clamp(Math.round(live.target), 0, l.count - 1);
			if (index === live.shown) return;
			live.shown = index;
			active = index;
		};

		const paused = (l: Layout) =>
			(l.pauseOnHover && live.hovered) ||
			live.focused ||
			Boolean(live.drag) ||
			live.wheeling ||
			!live.visible ||
			document.hidden;

		const tick = (now: number) => {
			frame = 0;
			if (!alive) return;
			const l = layout;
			const dt = live.last ? Math.min(0.05, (now - live.last) / 1000) : 1 / 60;
			live.last = now;
			let busy = false;
			if (!live.drag?.moved && !live.wheeling) {
				if (reduce) {
					live.pos = live.target;
					live.vel = 0;
				} else {
					const steps = Math.ceil(dt * 240);
					const h = dt / steps;
					for (let k = 0; k < steps; k++) {
						live.vel += (stiffness * (live.target - live.pos) - damping * live.vel) * h;
						live.pos += live.vel * h;
					}
					if (Math.abs(live.target - live.pos) < 0.0004 && Math.abs(live.vel) < 0.004) {
						live.pos = live.target;
						live.vel = 0;
					} else {
						busy = true;
					}
				}
				// at rest on a ring: fold the position back into 0..count
				if (!busy && l.loop && l.count) {
					live.target = wrap(Math.round(live.target), l.count);
					live.pos = live.target;
				}
			}
			if (l.autoplay && !reduce && !paused(l)) {
				live.elapsed += dt * 1000;
				if (live.elapsed >= l.autoplayDelay) step(1, true);
				busy = true;
			}
			paint();
			if (busy) frame = requestAnimationFrame(tick);
			else live.last = 0;
		};

		const wake = () => {
			if (!frame && alive) frame = requestAnimationFrame(tick);
		};

		const moveTo = (target: number) => {
			live.target = target;
			live.elapsed = 0;
			announce();
			paint();
			wake();
		};

		function step(direction: number, auto = false) {
			const l = layout;
			if (l.count < 2) return;
			let next = Math.round(live.target) + direction;
			if (!l.loop) {
				// autoplay starts over after the last card
				if (auto && next > l.count - 1) next = 0;
				next = clamp(next, 0, l.count - 1);
			}
			moveTo(next);
		}

		const goTo = (index: number) => {
			const l = layout;
			if (!l.count) return;
			const goal = clamp(Math.round(index), 0, l.count - 1);
			const now = Math.round(live.target);
			moveTo(l.loop ? now + nearest(goal - wrap(now, l.count), l.count) : goal);
		};

		const onPointerDown = (event: PointerEvent) => {
			if (!layout.draggable || (event.pointerType === 'mouse' && event.button !== 0)) return;
			live.drag = {
				id: event.pointerId,
				x: event.clientX,
				y: event.clientY,
				pos: live.pos,
				from: 0,
				moved: false,
				samples: []
			};
		};

		const onPointerMove = (event: PointerEvent) => {
			const drag = live.drag;
			if (!drag || event.pointerId !== drag.id) return;
			const l = layout;
			if (!drag.moved) {
				const dx = event.clientX - drag.x;
				const dy = event.clientY - drag.y;
				if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
				// a vertical gesture belongs to the page
				if (Math.abs(dy) > Math.abs(dx)) {
					live.drag = null;
					return;
				}
				drag.moved = true;
				drag.x = event.clientX;
				drag.pos = live.pos;
				drag.from = Math.round(live.target);
				view.setPointerCapture?.(event.pointerId);
				dragging = true;
			}
			const raw = drag.pos - (event.clientX - drag.x) / unit(l);
			live.pos = l.loop ? raw : band(raw, l.count - 1);
			live.vel = 0;
			live.target = Math.round(limit(l, live.pos));
			drag.samples.push([event.timeStamp, event.clientX]);
			if (drag.samples.length > 8) drag.samples.shift();
			announce();
			paint();
		};

		const onPointerUp = (event: PointerEvent) => {
			const drag = live.drag;
			if (!drag || event.pointerId !== drag.id) return;
			live.drag = null;
			dragging = false;
			if (!drag.moved) {
				wake();
				return;
			}
			// the click that follows a drag must not select the card under the pointer
			live.swallowClick = true;
			setTimeout(() => (live.swallowClick = false));
			const l = layout;
			// the sample from the last 90ms gives the release velocity
			const sample: [number, number] = drag.samples.find(([time]) => event.timeStamp - time < 90) ?? [
				event.timeStamp,
				event.clientX
			];
			const elapsed = Math.max(16, event.timeStamp - sample[0]);
			const velocity = clamp(((sample[1] - event.clientX) / elapsed) * (1000 / unit(l)), -12, 12);
			const travelled = live.pos - drag.from;
			let target = Math.round(live.pos + velocity * 0.2);
			if (target === drag.from) {
				if (Math.abs(velocity) > 0.8) target += Math.sign(velocity);
				else if (Math.abs(travelled) > 0.18) target += Math.sign(travelled);
			}
			if (!l.loop) target = clamp(target, 0, l.count - 1);
			// past the ends the carry-over velocity would only fight the rubber band
			live.vel = l.loop || (live.pos >= 0 && live.pos <= l.count - 1) ? velocity : 0;
			moveTo(target);
		};

		const onClickCapture = (event: MouseEvent) => {
			if (!live.swallowClick) return;
			event.preventDefault();
			event.stopPropagation();
			live.swallowClick = false;
		};

		const onWheel = (event: WheelEvent) => {
			const l = layout;
			if (!l.draggable || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
			event.preventDefault();
			const raw = live.pos + event.deltaX / unit(l);
			live.pos = l.loop ? raw : clamp(raw, -0.15, l.count - 0.85);
			live.vel = 0;
			live.wheeling = true;
			live.target = Math.round(limit(l, live.pos));
			announce();
			paint();
			clearTimeout(live.wheelTimer);
			live.wheelTimer = window.setTimeout(() => {
				live.wheeling = false;
				moveTo(Math.round(limit(layout, live.pos)));
			}, 120);
		};

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
			const keys: Record<string, () => void> = {
				ArrowRight: () => step(1),
				ArrowLeft: () => step(-1),
				Home: () => goTo(0),
				End: () => goTo(layout.count - 1)
			};
			if (!keys[event.key]) return;
			event.preventDefault();
			keys[event.key]();
		};

		const onEnter = () => (live.hovered = true);
		const onLeave = () => {
			live.hovered = false;
			wake();
		};
		// only keyboard focus pauses autoplay, a mouse click does not
		const onFocusIn = () => {
			try {
				live.focused = rootNode.matches(':focus-visible') || Boolean(rootNode.querySelector(':focus-visible'));
			} catch {
				live.focused = false;
			}
		};
		const onFocusOut = (event: FocusEvent) => {
			if (rootNode.contains(event.relatedTarget as Node | null)) return;
			live.focused = false;
			wake();
		};
		const onVisibility = () => {
			if (document.hidden) return;
			live.last = 0;
			wake();
		};

		const resizeObserver = new ResizeObserver((entries) => {
			const box = entries[entries.length - 1]?.contentRect;
			if (box) width = Math.max(1, Math.round(box.width));
		});
		resizeObserver.observe(stageNode);
		// off-screen carousels stop autoplaying
		const visibility = new IntersectionObserver((entries) => {
			live.visible = entries.some((entry) => entry.isIntersecting);
			if (live.visible) wake();
		});
		visibility.observe(rootNode);

		const listeners: [EventTarget, string, EventListener, (AddEventListenerOptions | boolean)?][] = [
			[view, 'pointerdown', onPointerDown as EventListener],
			[view, 'pointermove', onPointerMove as EventListener],
			[view, 'pointerup', onPointerUp as EventListener],
			[view, 'pointercancel', onPointerUp as EventListener],
			[view, 'click', onClickCapture as EventListener, true],
			[view, 'wheel', onWheel as EventListener, { passive: false }],
			[rootNode, 'keydown', onKeyDown as EventListener],
			[rootNode, 'mouseenter', onEnter],
			[rootNode, 'mouseleave', onLeave],
			[rootNode, 'focusin', onFocusIn],
			[rootNode, 'focusout', onFocusOut as EventListener],
			[document, 'visibilitychange', onVisibility]
		];
		listeners.forEach(([target, name, handler, options]) => target.addEventListener(name, handler, options));

		engine = {
			goTo,
			step,
			sync: () => {
				const l = layout;
				if (!l.loop && l.count) {
					live.target = clamp(Math.round(live.target), 0, l.count - 1);
					live.pos = clamp(live.pos, -0.3, l.count - 0.7);
				}
				announce();
				paint();
				wake();
			}
		};
		engine.sync();

		return () => {
			alive = false;
			cancelAnimationFrame(frame);
			clearTimeout(live.wheelTimer);
			engine = null;
			resizeObserver.disconnect();
			visibility.disconnect();
			motion.removeEventListener('change', onMotion);
			listeners.forEach(([target, name, handler, options]) => target.removeEventListener(name, handler, options));
		};
	});

	// re-pose the cards when anything that shapes them changes
	$effect(() => {
		void [layout, active, items, hasControls, indicator];
		untrack(() => engine?.sync());
	});

	$effect(() => {
		const current = active;
		if (reported === current) return;
		reported = current;
		untrack(() => onChange?.(current));
	});

	// the counter rolls like an odometer
	$effect(() => {
		const current = active;
		const total = count;
		const looping = loop;
		untrack(() => {
			const before = previous;
			previous = current;
			if (!counter?.animate || before === current) return;
			if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
			const delta = looping && total > 1 ? nearest(current - before, total) : current - before;
			counter.animate(
				[
					{ transform: `translateY(${delta > 0 ? 70 : -70}%)`, opacity: 0 },
					{ transform: 'translateY(0)', opacity: 1 }
				],
				{ duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
			);
		});
	});
</script>

{#snippet content(value: CarouselContent | undefined)}
	{#if typeof value === 'function'}
		{@render value()}
	{:else if value !== undefined && value !== null}
		{value}
	{/if}
{/snippet}

{#snippet card(entry: CarouselEntry)}
	{#if typeof entry === 'function'}
		<div class="card custom">
			{@render entry()}
			<span class="edge"></span>
		</div>
	{:else}
		{@const data = toItem(entry)}
		{@const hasText = Boolean(data.title || data.description)}
		{@const compact = round && cardWidth < 240}
		<div class={['card', round ? 'disc' : 'plain']}>
			{#if data.image}
				<img class="image" src={data.image} alt={data.alt ?? ''} draggable="false" decoding="async" />
			{/if}
			{#if data.image && hasText}
				<span class={['scrim', { disc: round }]}></span>
			{/if}
			{#if data.icon}
				<span class={['icon', { photo: data.image }]}>
					{#if typeof data.icon === 'function'}
						{@render data.icon()}
					{:else}
						<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d={data.icon} /></svg>
					{/if}
				</span>
			{/if}
			{#if hasText}
				<div class={['text', { disc: round }]}>
					{#if data.title}
						<div class={['title', { photo: data.image }]}>{@render content(data.title)}</div>
					{/if}
					{#if data.description && !compact}
						<p class={['description', { photo: data.image }]}>{@render content(data.description)}</p>
					{/if}
				</div>
			{/if}
			<span class="edge"></span>
		</div>
	{/if}
{/snippet}

{#snippet controls()}
	<div class="controls" style:width="{cardWidth}px">
		{#if arrows}
			<button type="button" class="arrow" aria-label="Slide sebelumnya" disabled={atStart} onclick={() => engine?.step(-1)}>
				<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
			</button>
		{/if}

		{#if indicator === 'dots'}
			<div class="dots">
				{#each items as _, index (index)}
					<button
						type="button"
						class="dot"
						aria-label="Ke slide {index + 1}"
						aria-current={index === active ? 'true' : undefined}
						onclick={() => engine?.goTo(index)}
					>
						<span class={['mark', { current: index === active }]}></span>
					</button>
				{/each}
			</div>
		{/if}

		{#if indicator === 'bars'}
			<div class="bars">
				{#each items as _, index (index)}
					<button
						type="button"
						class="bar"
						aria-label="Ke slide {index + 1}"
						aria-current={index === active ? 'true' : undefined}
						onclick={() => engine?.goTo(index)}
					>
						<span class="bar-track"><span bind:this={fills[index]} class="bar-fill"></span></span>
					</button>
				{/each}
			</div>
		{/if}

		{#if indicator === 'counter'}
			<div class="counter">
				<span bind:this={counter} class="counter-now">{String(active + 1).padStart(2, '0')}</span>
				<span>/</span>
				<span>{String(count).padStart(2, '0')}</span>
			</div>
		{/if}

		{#if arrows}
			<button type="button" class="arrow" aria-label="Slide berikutnya" disabled={atEnd} onclick={() => engine?.step(1)}>
				<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
			</button>
		{/if}
	</div>
{/snippet}

<!-- the region takes focus and the keys act on it: that is the carousel pattern -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	bind:this={root}
	class={['carousel', frame ? 'framed' : 'bare', className]}
	data-theme={theme}
	role="region"
	aria-roledescription="carousel"
	aria-label="Carousel"
	tabindex="0"
	style:--carousel-radius="{round ? 9999 : Math.max(0, radius)}px"
	style:--carousel-scale={clamp(cardWidth / 300, 0.86, 1)}
	style:width={typeof maxWidth === 'number' ? '100%' : maxWidth}
	style:max-width={typeof maxWidth === 'number' ? `${maxWidth}px` : undefined}
	{style}
>
	<div bind:this={stage} class={['stage', frame ? (round ? 'round' : 'panel') : undefined]}>
		<div
			bind:this={viewport}
			class="viewport"
			data-draggable={layout.draggable ? 'true' : undefined}
			data-dragging={dragging ? 'true' : undefined}
			aria-live={layout.autoplay ? 'off' : 'polite'}
			style:height="{cardHeight}px"
			style:margin-inline={bleed ? `${-bleed}px` : undefined}
			style:perspective
			style:overflow-x={clipped ? 'clip' : 'visible'}
			style:mask-image={mask}
			style:-webkit-mask-image={mask}
		>
			{#each items as entry, index (keyOf(entry, index))}
				<!-- a pointer shortcut only: the arrow keys and the indicators do the same for the keyboard -->
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
				<div
					bind:this={slides[index]}
					class={['slide', { other: index !== active }]}
					style:left="{inset}px"
					style:width="{cardWidth}px"
					style:height="{cardHeight}px"
					role="group"
					aria-roledescription="slide"
					aria-label="{index + 1} dari {count}"
					onclick={() => index !== active && engine?.goTo(index)}
				>
					{@render card(entry)}
					{#if mode === 'cube'}
						<span bind:this={shades[index]} class="shade"></span>
					{/if}
				</div>
			{/each}
		</div>

		{#if inside && hasControls}
			{@render controls()}
		{/if}
		{#if frame}
			<span class="rim"></span>
		{/if}
	</div>

	{#if !inside && hasControls}
		{@render controls()}
	{/if}
</div>

<style>
	.carousel {
		--carousel-frame: rgb(23 23 23 / 0.72);
		--carousel-frame-edge: rgb(255 255 255 / 0.08);
		--carousel-frame-highlight: rgb(255 255 255 / 0.07);
		--carousel-frame-shadow:
			0 22px 44px -20px rgb(0 0 0 / 0.8), 0 6px 16px -8px rgb(0 0 0 / 0.5);
		--carousel-tile: linear-gradient(180deg, #2e2e2e 0%, #1f1f1f 100%);
		--carousel-tile-edge: rgb(255 255 255 / 0.07);
		--carousel-tile-highlight: rgb(255 255 255 / 0.12);
		--carousel-tile-shadow: 0 4px 10px -4px rgb(0 0 0 / 0.7);
		--carousel-ink: #fafafa;
		--carousel-accent: var(--nu-brand-400, #3dca8f);
		--carousel-muted: rgb(250 250 250 / 0.6);
		--carousel-faint: rgb(255 255 255 / 0.22);
		--carousel-soft: rgb(255 255 255 / 0.42);
		--carousel-badge: rgb(255 255 255 / 0.08);
		--carousel-hover: brightness(1.12);
		--carousel-press: brightness(0.8);

		position: relative;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: center;
		max-width: 100%;
		outline: none;
		font-family: var(--nu-font-sans, system-ui, sans-serif);
		-webkit-tap-highlight-color: transparent;
	}
	.carousel[data-theme='light'] {
		--carousel-frame: rgb(244 244 244 / 0.8);
		--carousel-frame-edge: rgb(10 10 10 / 0.07);
		--carousel-frame-highlight: rgb(255 255 255 / 0.95);
		--carousel-frame-shadow:
			0 22px 44px -22px rgb(10 10 10 / 0.3), 0 6px 16px -10px rgb(10 10 10 / 0.16);
		--carousel-tile: linear-gradient(180deg, #ffffff 0%, #fafafa 100%);
		--carousel-tile-edge: rgb(10 10 10 / 0.08);
		--carousel-tile-highlight: #ffffff;
		--carousel-tile-shadow: 0 4px 10px -5px rgb(10 10 10 / 0.25);
		--carousel-ink: var(--nu-ink, #0a0a0a);
		--carousel-accent: var(--nu-brand-500, #19b378);
		--carousel-muted: rgb(10 10 10 / 0.6);
		--carousel-faint: rgb(10 10 10 / 0.16);
		--carousel-soft: rgb(10 10 10 / 0.34);
		--carousel-badge: rgb(10 10 10 / 0.05);
		--carousel-hover: brightness(0.97);
		--carousel-press: brightness(0.92);
	}
	.framed {
		gap: 16px;
	}
	.bare {
		gap: 20px;
	}

	.stage {
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
		align-self: stretch;
		border-radius: var(--carousel-radius);
	}
	.carousel:focus-visible .stage {
		outline: 2px solid var(--carousel-accent);
		outline-offset: 4px;
	}
	.panel,
	.round {
		overflow: hidden;
		padding: 10px;
		background: var(--carousel-frame);
		box-shadow: var(--carousel-frame-shadow);
		backdrop-filter: blur(20px) saturate(1.6);
	}
	.panel {
		border-radius: calc(var(--carousel-radius) + 10px);
	}
	.round {
		border-radius: 9999px;
	}
	.rim {
		position: absolute;
		inset: 0;
		z-index: 30;
		border-radius: inherit;
		box-shadow:
			inset 0 0 0 1px var(--carousel-frame-edge),
			inset 0 1px 0 var(--carousel-frame-highlight);
		pointer-events: none;
	}

	.viewport {
		position: relative;
		align-self: stretch;
		touch-action: pan-y;
		user-select: none;
	}
	.viewport[data-draggable='true'] {
		cursor: grab;
	}
	.viewport[data-dragging='true'] {
		cursor: grabbing;
	}
	.slide {
		position: absolute;
		top: 0;
		/* shown once the first pose is written */
		visibility: hidden;
		backface-visibility: hidden;
		will-change: transform, opacity;
	}
	.other {
		cursor: pointer;
	}

	.card {
		position: relative;
		box-sizing: border-box;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: var(--carousel-radius);
		background: var(--carousel-tile);
		box-shadow: var(--carousel-tile-shadow);
		color: var(--carousel-ink);
		transition: filter 250ms;
	}
	.slide:hover .card {
		filter: var(--carousel-hover);
	}
	.card.plain {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
		padding: calc(20px * var(--carousel-scale, 1));
	}
	.card.disc {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 14%;
		text-align: center;
	}
	.card.custom {
		display: block;
		padding: 0;
	}
	.edge {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow:
			inset 0 0 0 1px var(--carousel-tile-edge),
			inset 0 1px 0 var(--carousel-tile-highlight);
		pointer-events: none;
	}
	.image {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
	}
	.scrim {
		position: absolute;
		inset: 0;
		background: linear-gradient(
			to top,
			rgb(0 0 0 / 0.62) 0%,
			rgb(0 0 0 / 0.6) 8%,
			rgb(0 0 0 / 0.54) 17%,
			rgb(0 0 0 / 0.45) 26%,
			rgb(0 0 0 / 0.34) 36%,
			rgb(0 0 0 / 0.22) 46%,
			rgb(0 0 0 / 0.11) 56%,
			rgb(0 0 0 / 0.04) 64%,
			rgb(0 0 0 / 0) 72%
		);
		opacity: var(--carousel-focus, 1);
		pointer-events: none;
	}
	.scrim.disc {
		background: rgb(0 0 0 / 0.3);
	}
	.icon {
		position: relative;
		display: grid;
		flex: none;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background: var(--carousel-badge);
		color: var(--carousel-ink);
	}
	.icon.photo {
		background: rgb(255 255 255 / 0.18);
		color: #fff;
		backdrop-filter: blur(10px);
	}
	.icon :global(svg) {
		width: 16px;
		height: 16px;
	}
	.icon path,
	.arrow path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.text {
		position: relative;
		margin-top: auto;
		opacity: var(--carousel-focus, 1);
	}
	.text.disc {
		margin-top: 0;
	}
	.title {
		font-size: calc(18px * var(--carousel-scale, 1));
		font-weight: 600;
		letter-spacing: -0.01em;
		line-height: 1.25;
	}
	.description {
		margin: 4px 0 0;
		color: var(--carousel-muted);
		font-size: calc(14px * var(--carousel-scale, 1));
		line-height: 1.45;
	}
	.title.photo {
		color: #fff;
	}
	.description.photo {
		color: rgb(255 255 255 / 0.78);
	}
	.shade {
		position: absolute;
		inset: 0;
		border-radius: var(--carousel-radius);
		background: #000;
		opacity: 0;
		pointer-events: none;
	}

	.controls {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 12px;
		max-width: 100%;
	}
	.arrow {
		display: grid;
		flex: none;
		place-items: center;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: var(--carousel-tile);
		box-shadow:
			inset 0 0 0 1px var(--carousel-tile-edge),
			inset 0 1px 0 var(--carousel-tile-highlight),
			var(--carousel-tile-shadow);
		color: var(--carousel-ink);
		cursor: pointer;
		transition:
			opacity 0.2s,
			filter 0.2s,
			transform 0.2s;
	}
	.arrow:disabled {
		cursor: default;
		opacity: 0.35;
	}
	.arrow:enabled:hover {
		filter: var(--carousel-hover);
	}
	.arrow:enabled:active {
		filter: var(--carousel-press);
		transform: scale(0.92);
		transition-duration: 0s;
	}
	.arrow:focus-visible,
	.dot:focus-visible,
	.bar:focus-visible {
		outline: 2px solid var(--carousel-accent);
		outline-offset: 2px;
	}

	.dots {
		display: flex;
		align-items: center;
	}
	.dot {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		cursor: pointer;
	}
	.mark {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--carousel-faint);
		transition:
			background-color 0.2s,
			transform 0.2s;
	}
	.dot:hover .mark {
		background: var(--carousel-soft);
	}
	.mark.current,
	.dot:hover .mark.current {
		background: var(--carousel-accent);
		transform: scale(1.2);
	}
	.bars {
		display: flex;
		flex: 1;
		gap: 6px;
		min-width: 0;
	}
	.bar {
		display: flex;
		flex: 1;
		align-items: center;
		height: 20px;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
	}
	.bar-track {
		position: relative;
		width: 100%;
		height: 3px;
		overflow: hidden;
		border-radius: 3px;
		background: var(--carousel-faint);
		transition: background-color 0.2s;
	}
	.bar:hover .bar-track {
		background: var(--carousel-soft);
	}
	.bar-fill {
		position: absolute;
		inset: 0;
		background: var(--carousel-accent);
		transform: scaleX(0);
		transform-origin: left;
	}
	.counter {
		display: flex;
		align-items: baseline;
		gap: 6px;
		overflow: hidden;
		color: var(--carousel-muted);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	.counter-now {
		display: inline-block;
		color: var(--carousel-ink);
	}

	@media (prefers-reduced-motion: reduce) {
		.card,
		.arrow,
		.mark,
		.bar-track {
			transition: none;
		}
	}
</style>
