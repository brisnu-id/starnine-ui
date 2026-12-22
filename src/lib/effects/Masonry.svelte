<script module lang="ts">
	export interface MasonryItem {
		id: string | number;
		img: string;
		/** Natural size of the image; with both, the layout does not have to wait for it to load. */
		width?: number;
		height?: number;
		title?: string;
		description?: string;
		alt?: string;
		/** Where the card links to when the lightbox is off. */
		url?: string;
		/** Columns the tile takes up. */
		span?: number;
	}

	type Columns = 'auto' | number;
	type AnimateFrom = 'bottom' | 'top' | 'left' | 'right' | 'center' | 'random' | 'none';
	type HoverEffect = 'zoom' | 'lift' | 'tilt' | 'none';
	type Captions = 'hover' | 'always' | 'none';
	/** Height over width of images whose size was not given. */
	type Measured = Record<string, number>;

	interface Grid {
		count: number;
		size: number;
	}

	interface Rect {
		x: number;
		y: number;
		w: number;
		h: number;
	}

	interface Tile extends Rect {
		item: MasonryItem;
		id: string;
	}

	interface Layout {
		tiles: Tile[];
		height: number;
	}

	/** Position, size and velocity of a tile; it chases its slot like a spring. */
	interface Spring {
		x: number;
		y: number;
		s: number;
		vx: number;
		vy: number;
		vs: number;
		tx: number;
		ty: number;
		w: number;
		h: number;
		shown: boolean;
		dragging: boolean;
		blur: boolean;
		reveal: number;
		start: number;
	}

	/** A tile that left the list and fades out where it stood. */
	interface Ghost {
		id: string;
		item: MasonryItem;
		x: number;
		y: number;
		s: number;
		w: number;
		h: number;
	}

	interface Drag {
		id: string;
		pointerId: number;
		startX: number;
		startY: number;
		offsetX: number;
		offsetY: number;
		active: boolean;
		moved: boolean;
	}

	const directions = ['bottom', 'top', 'left', 'right'];
	const animateFroms: AnimateFrom[] = ['bottom', 'top', 'left', 'right', 'center', 'random', 'none'];
	const hoverEffects: HoverEffect[] = ['zoom', 'lift', 'tilt', 'none'];
	const captionModes: Captions[] = ['hover', 'always', 'none'];
	const boxEase = 'cubic-bezier(0.2, 0.9, 0.2, 1)';

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const keyOf = (item: MasonryItem) => String(item.id);
	const needsMeasure = (item: MasonryItem) => !((item.height ?? 0) > 0);
	const prefersReducedMotion = () =>
		typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	const aspectOf = (item: MasonryItem, measured: Measured) => {
		const width = item.width ?? 0;
		const height = item.height ?? 0;
		if (width > 0 && height > 0) return height / width;
		if (measured[keyOf(item)]) return measured[keyOf(item)];
		if (height > 0) return height / 600;
		return 1;
	};

	const gridOf = (width: number, columns: Columns, columnWidth: number, gap: number): Grid => {
		const fixed = Number(columns);
		const count =
			columns !== 'auto' && fixed > 0
				? Math.max(1, Math.round(fixed))
				: Math.max(1, Math.floor((width + gap) / (Math.max(40, columnWidth) + gap)));
		return { count, size: Math.max(1, (width - gap * (count - 1)) / count) };
	};

	/** Puts a tile in the shortest run of columns; `commit` also raises those columns. */
	const place = (
		heights: number[],
		item: MasonryItem,
		grid: Grid,
		gap: number,
		measured: Measured,
		commit: boolean
	): Rect => {
		const { count, size } = grid;
		const span = Math.min(count, Math.max(1, Math.round(item.span || 1)));
		let column = 0;
		let top = Infinity;
		for (let start = 0; start <= count - span; start++) {
			let y = 0;
			for (let k = start; k < start + span; k++) y = Math.max(y, heights[k]);
			if (y < top - 0.5) {
				top = y;
				column = start;
			}
		}
		const w = size * span + gap * (span - 1);
		const h = Math.max(1, w * aspectOf(item, measured));
		if (commit) for (let k = column; k < column + span; k++) heights[k] = top + h + gap;
		return { x: Math.round(column * (size + gap)), y: Math.round(top), w, h };
	};

	const layoutOf = (
		list: MasonryItem[],
		width: number,
		columns: Columns,
		columnWidth: number,
		gap: number,
		measured: Measured
	): Layout => {
		const grid = gridOf(width, columns, columnWidth, gap);
		const heights: number[] = new Array(grid.count).fill(0);
		const tiles = list.map((item) => ({
			item,
			id: keyOf(item),
			...place(heights, item, grid, gap, measured, true)
		}));
		return { tiles, height: Math.max(0, Math.max(...heights) - gap) };
	};

	/** Centres of the slots a dragged tile could drop into, one for each position in the list. */
	const slotsFor = (
		others: MasonryItem[],
		dragged: MasonryItem,
		width: number,
		columns: Columns,
		columnWidth: number,
		gap: number,
		measured: Measured
	) => {
		const grid = gridOf(width, columns, columnWidth, gap);
		const heights: number[] = new Array(grid.count).fill(0);
		const slots: { x: number; y: number }[] = [];
		for (let i = 0; i <= others.length; i++) {
			const slot = place(heights, dragged, grid, gap, measured, false);
			slots.push({ x: slot.x + slot.w / 2, y: slot.y + slot.h / 2 });
			if (i < others.length) place(heights, others[i], grid, gap, measured, true);
		}
		return slots;
	};

	const scrollerOf = (element: HTMLElement | null): HTMLElement | null => {
		let node = element?.parentElement;
		while (node && node !== document.body && node !== document.documentElement) {
			const overflow = getComputedStyle(node).overflowY;
			if (
				(overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay') &&
				node.scrollHeight > node.clientHeight
			)
				return node;
			node = node.parentElement;
		}
		return null;
	};
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';

	interface Props {
		items?: MasonryItem[];
		/** A number of columns, or 'auto' to fit as many as columnWidth allows. */
		columns?: Columns;
		/** Target width of a column when columns is 'auto', in px. */
		columnWidth?: number;
		/** Space between tiles, in px. */
		gap?: number;
		/** Corner radius of the tiles, in px. */
		radius?: number;
		/** Where tiles fly in from. */
		animateFrom?: AnimateFrom;
		/** Seconds between one tile and the next when they come in. */
		stagger?: number;
		/** Seconds a spring takes to settle. */
		duration?: number;
		/** Overshoot of the spring, 0 to 0.9. */
		bounce?: number;
		/** Sharpen tiles from a blur while they come in. */
		blurToFocus?: boolean;
		/** Hold tiles back until they are scrolled into view. */
		revealOnScroll?: boolean;
		hoverEffect?: HoverEffect;
		/** Dim the other tiles while one is hovered. */
		focusOnHover?: boolean;
		captions?: Captions;
		/** How much the images shift against the scroll, 0 to 1. */
		parallax?: number;
		/** Open a tile in a full-screen viewer on click. */
		lightbox?: boolean;
		/** Drag a tile to reorder; touch screens keep scrolling instead. */
		draggable?: boolean;
		onItemClick?: (item: MasonryItem, index: number, event: MouseEvent) => void;
		/** Called after a drag ended with a new order. */
		onReorder?: (items: MasonryItem[]) => void;
		class?: string;
		style?: string;
	}

	let {
		items = [],
		columns = 'auto',
		columnWidth = 240,
		gap = 12,
		radius = 12,
		animateFrom = 'bottom',
		stagger = 0.05,
		duration = 0.6,
		bounce = 0.15,
		blurToFocus = true,
		revealOnScroll = true,
		hoverEffect = 'zoom',
		focusOnHover = false,
		captions = 'hover',
		parallax = 0,
		lightbox = true,
		draggable = true,
		onItemClick,
		onReorder,
		class: className,
		style
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let box = $state<HTMLDivElement>();
	let viewWidth = $state(0);
	let viewHeight = $state(0);

	// imperative bookkeeping, outside the reactive graph
	const nodes = new Map<string, HTMLDivElement>();
	const springs = new Map<string, Spring>();
	const waiting = new Set<string>(); // revealed as soon as their image has loaded
	const pending = new Set<string>(); // revealed on the next frame
	const previous = new Map<string, { item: MasonryItem; w: number; h: number }>();
	const clock = { raf: 0, last: 0, flush: 0 };
	let drag: Drag | null = null;
	let suppressClick = false;
	let token = 0;
	let lastShown: string | null = null;
	let opened: string | null = null;

	const loaded = new SvelteSet<string>();
	let width = $state(0);
	let order = $state.raw<string[] | null>(null);
	let measured = $state.raw<Measured>({});
	let ready = $state(untrack(() => !items.some(needsMeasure)));
	let ghosts = $state.raw<Ghost[]>([]);
	let openId = $state<string | null>(null);
	let closing = $state(false);
	let dimId = $state<string | null>(null);
	let dragId = $state<string | null>(null);

	const look = $derived({
		gap: Math.max(0, gap),
		animateFrom: animateFroms.includes(animateFrom) ? animateFrom : 'bottom',
		stagger: Math.max(0, stagger),
		duration: Math.max(0.05, duration),
		bounce: clamp(bounce, 0, 0.9),
		blurToFocus,
		revealOnScroll,
		hoverEffect: hoverEffects.includes(hoverEffect) ? hoverEffect : 'zoom',
		focusOnHover,
		parallax: clamp(parallax, 0, 1),
		lightbox,
		draggable,
		captions: captionModes.includes(captions) ? captions : 'hover'
	});

	const itemsKey = $derived(items.map(keyOf).join('\u0000'));

	// the list in the order the user dragged it to
	const ordered = $derived.by<MasonryItem[]>(() => {
		if (!order) return items;
		const byId = new Map(items.map((item) => [keyOf(item), item]));
		const list = order.flatMap((id) => byId.get(id) ?? []);
		for (const item of items) if (!order.includes(keyOf(item))) list.push(item);
		return list;
	});

	const layout = $derived<Layout | null>(
		width && ready ? layoutOf(ordered, width, columns, columnWidth, look.gap, measured) : null
	);

	const openIndex = $derived(openId ? ordered.findIndex((item) => keyOf(item) === openId) : -1);
	const openItem = $derived(openIndex >= 0 ? ordered[openIndex] : null);
	const frame = $derived(openItem && viewWidth ? frameFor(openItem) : null);

	const syncNodes = () => {
		nodes.clear();
		root?.querySelectorAll<HTMLDivElement>(':scope > [data-id]').forEach((node) => {
			const id = node.getAttribute('data-id');
			if (id !== null) nodes.set(id, node);
		});
	};

	$effect(() => {
		if (!root) return;
		const observer = new ResizeObserver(([entry]) => (width = Math.round(entry.contentRect.width)));
		observer.observe(root);
		width = Math.round(root.getBoundingClientRect().width);
		return () => observer.disconnect();
	});

	// images without a height wait for their natural size; after 2.5 s the layout goes ahead anyway
	$effect(() => {
		void itemsKey;
		return untrack(() => {
			const missing = items.filter((item) => needsMeasure(item) && !measured[keyOf(item)]);
			if (!missing.length) {
				ready = true;
				return;
			}
			let cancelled = false;
			const timer = setTimeout(() => !cancelled && (ready = true), 2500);
			for (const item of missing) {
				const image = new Image();
				image.onload = () => {
					if (cancelled || !image.naturalWidth) return;
					measured = { ...measured, [keyOf(item)]: image.naturalHeight / image.naturalWidth };
				};
				image.src = item.img;
			}
			return () => {
				cancelled = true;
				clearTimeout(timer);
			};
		});
	});

	$effect(() => {
		if (ready) return;
		if (items.every((item) => !needsMeasure(item) || measured[keyOf(item)])) ready = true;
	});

	const paint = (id: string, spring: Spring) => {
		const node = nodes.get(id);
		if (!node) return;
		node.style.transform = `translate3d(${spring.x}px, ${spring.y}px, 0) scale(${spring.s})`;
		if (spring.reveal < 1) {
			const eased = 1 - (1 - Math.max(0, spring.reveal)) ** 3;
			node.style.opacity = String(eased);
			node.style.filter = spring.blur ? `blur(${((1 - eased) * 12).toFixed(2)}px)` : '';
		} else if (node.style.opacity !== '') {
			node.style.opacity = '';
			node.style.filter = '';
		}
	};

	const step = (now: number) => {
		clock.raf = 0;
		const elapsed = clamp((now - clock.last) / 1000, 0, 1 / 20);
		clock.last = now;
		const omega = (Math.PI * 2) / look.duration;
		const zeta = clamp(1 - look.bounce, 0.1, 1);
		const steps = Math.max(1, Math.ceil(elapsed / (1 / 240)));
		const dt = elapsed / steps;
		let active = false;
		springs.forEach((spring, id) => {
			if (!spring.shown) return;
			if (spring.dragging) {
				paint(id, spring);
				return;
			}
			if (now < spring.start) {
				active = true;
				return;
			}
			for (let i = 0; i < steps; i++) {
				spring.vx += (-omega * omega * (spring.x - spring.tx) - 2 * zeta * omega * spring.vx) * dt;
				spring.vy += (-omega * omega * (spring.y - spring.ty) - 2 * zeta * omega * spring.vy) * dt;
				spring.vs += (-omega * omega * (spring.s - 1) - 2 * zeta * omega * spring.vs) * dt;
				spring.x += spring.vx * dt;
				spring.y += spring.vy * dt;
				spring.s += spring.vs * dt;
			}
			const resting =
				Math.abs(spring.x - spring.tx) < 0.05 &&
				Math.abs(spring.y - spring.ty) < 0.05 &&
				Math.abs(spring.s - 1) < 0.0005 &&
				Math.abs(spring.vx) + Math.abs(spring.vy) < 0.05 &&
				Math.abs(spring.vs) < 0.001;
			if (resting) {
				spring.x = spring.tx;
				spring.y = spring.ty;
				spring.s = 1;
				spring.vx = spring.vy = spring.vs = 0;
			} else active = true;
			if (spring.reveal < 1) {
				spring.reveal = clamp((now - spring.start) / (look.duration * 1000), 0, 1);
				if (spring.reveal < 1) active = true;
			}
			paint(id, spring);
		});
		if (active) clock.raf = requestAnimationFrame(step);
	};

	const kick = () => {
		if (clock.raf || typeof window === 'undefined') return;
		clock.last = performance.now();
		clock.raf = requestAnimationFrame(step);
	};

	// middle of the part of the grid that is on screen, where tiles fly in from for 'center'
	const visibleCenter = () => {
		if (!root) return 0;
		const rect = root.getBoundingClientRect();
		const top = Math.max(0, -rect.top);
		const bottom = Math.min(rect.height, window.innerHeight - rect.top);
		return bottom > top ? (top + bottom) / 2 : rect.height / 2;
	};

	// tiles that became ready in the same frame come in together, top to bottom, left to right
	const flushReveals = () => {
		clock.flush = 0;
		const batch: { id: string; spring: Spring }[] = [];
		pending.forEach((id) => {
			const spring = springs.get(id);
			if (spring && !spring.shown) batch.push({ id, spring });
		});
		pending.clear();
		if (!batch.length) return;
		batch.sort((a, b) => a.spring.ty - b.spring.ty || a.spring.tx - b.spring.tx);
		const now = performance.now();
		const still = prefersReducedMotion() || look.animateFrom === 'none';
		const rootWidth = root?.clientWidth ?? 0;
		const centerY = visibleCenter();
		batch.forEach(({ id, spring }, rank) => {
			spring.shown = true;
			spring.blur = look.blurToFocus && !still;
			if (still) {
				spring.x = spring.tx;
				spring.y = spring.ty;
				spring.s = 1;
				spring.reveal = 1;
				spring.start = now;
				paint(id, spring);
				return;
			}
			const direction =
				look.animateFrom === 'random'
					? directions[Math.floor(Math.random() * directions.length)]
					: look.animateFrom;
			const distance = 60 + Math.min(spring.h, 280) * 0.35;
			spring.x = spring.tx;
			spring.y = spring.ty;
			spring.s = 0.96;
			if (direction === 'center') {
				spring.x = rootWidth / 2 - spring.w / 2;
				spring.y = centerY - spring.h / 2;
				spring.s = 0.55;
			} else if (direction === 'bottom') spring.y += distance;
			else if (direction === 'top') spring.y -= distance;
			else if (direction === 'left') spring.x -= distance;
			else if (direction === 'right') spring.x += distance;
			spring.vx = spring.vy = spring.vs = 0;
			spring.reveal = 0;
			spring.start = now + rank * look.stagger * 1000;
			paint(id, spring);
		});
		kick();
	};

	const requestReveal = (id: string) => {
		const spring = springs.get(id);
		if (!spring || spring.shown) return;
		if (!loaded.has(id)) {
			waiting.add(id);
			return;
		}
		waiting.delete(id);
		pending.add(id);
		if (!clock.flush) clock.flush = requestAnimationFrame(flushReveals);
	};

	const markLoaded = (id: string) => {
		loaded.add(id);
		if (waiting.has(id)) requestReveal(id);
	};

	// an image that was cached never fires `load` after hydration
	const checkLoaded = (id: string) => (image: HTMLImageElement) => {
		if (image.complete && image.naturalWidth) untrack(() => markLoaded(id));
	};

	// the viewer is moved to <body> so that no transformed ancestor can offset it
	const portal = (node: HTMLElement) => {
		document.body.append(node);
		return () => node.remove();
	};

	// tiles that left the list stay on screen as ghosts while they fade out
	$effect.pre(() => {
		void itemsKey;
		untrack(() => {
			const live = new Set(items.map(keyOf));
			const leaving: Ghost[] = [];
			previous.forEach((entry, id) => {
				if (live.has(id)) return;
				const spring = springs.get(id);
				previous.delete(id);
				if (!spring?.shown) return;
				leaving.push({ id, item: entry.item, x: spring.x, y: spring.y, s: spring.s, w: entry.w, h: entry.h });
				springs.delete(id);
			});
			if (leaving.length) ghosts = [...ghosts.filter((ghost) => !live.has(ghost.id)), ...leaving];
			order = null;
		});
	});

	// give every tile a spring and point it at its slot in the new layout
	$effect(() => {
		const current = layout;
		if (!current) return;
		untrack(() => {
			syncNodes();
			const instant = prefersReducedMotion();
			for (const tile of current.tiles) {
				const node = nodes.get(tile.id);
				let spring = springs.get(tile.id);
				if (!spring) {
					spring = {
						x: tile.x,
						y: tile.y,
						s: 1,
						vx: 0,
						vy: 0,
						vs: 0,
						tx: tile.x,
						ty: tile.y,
						w: tile.w,
						h: tile.h,
						shown: false,
						dragging: false,
						blur: false,
						reveal: 0,
						start: 0
					};
					springs.set(tile.id, spring);
					if (node) {
						node.style.opacity = '0';
						node.style.transform = `translate3d(${tile.x}px, ${tile.y}px, 0)`;
					}
				} else if (spring.shown && Math.abs(spring.w - tile.w) > 0.5 && !instant) {
					// the tile changed size: start from the old size so it grows into the new one
					spring.s *= spring.w / tile.w;
				}
				spring.tx = tile.x;
				spring.ty = tile.y;
				spring.w = tile.w;
				spring.h = tile.h;
				if (!spring.shown) {
					spring.x = tile.x;
					spring.y = tile.y;
					if (node) node.style.transform = `translate3d(${tile.x}px, ${tile.y}px, 0)`;
				} else if (instant && !spring.dragging) {
					spring.x = tile.x;
					spring.y = tile.y;
					spring.s = 1;
					paint(tile.id, spring);
				}
				previous.set(tile.id, { item: tile.item, w: tile.w, h: tile.h });
			}
			kick();
		});
	});

	$effect(() => {
		const current = layout;
		void revealOnScroll;
		if (!current) return;
		return untrack(() => {
			const ids = current.tiles.map((tile) => tile.id);
			if (!look.revealOnScroll || typeof IntersectionObserver === 'undefined') {
				ids.forEach(requestReveal);
				return;
			}
			const observer = new IntersectionObserver(
				(entries) => {
					for (const entry of entries) {
						if (!entry.isIntersecting) continue;
						const id = entry.target.getAttribute('data-id');
						if (id) requestReveal(id);
						observer.unobserve(entry.target);
					}
				},
				{ rootMargin: '0px 0px -6% 0px' }
			);
			for (const id of ids) {
				const node = nodes.get(id);
				if (node && !springs.get(id)?.shown) observer.observe(node);
			}
			return () => observer.disconnect();
		});
	});

	// a tile whose image never loads is revealed after 2.5 s
	$effect(() => {
		void layout;
		return untrack(() => {
			const timers = [...waiting].map((id) =>
				setTimeout(() => {
					if (!waiting.has(id)) return;
					loaded.add(id);
					requestReveal(id);
				}, 2500)
			);
			return () => timers.forEach(clearTimeout);
		});
	});

	$effect(() => {
		const list = ghosts;
		untrack(() => {
			for (const ghost of list) {
				const node = root?.querySelector<HTMLDivElement>(`:scope > [data-ghost="${CSS.escape(ghost.id)}"]`);
				if (!node || node.hasAttribute('data-leaving')) continue;
				node.setAttribute('data-leaving', '');
				const from = `translate3d(${ghost.x}px, ${ghost.y}px, 0) scale(${ghost.s})`;
				const to = `translate3d(${ghost.x + ghost.w * 0.04}px, ${ghost.y + ghost.h * 0.04}px, 0) scale(${ghost.s * 0.92})`;
				node
					.animate(
						[
							{ transform: from, opacity: 1 },
							{ transform: to, opacity: 0 }
						],
						{
							duration: prefersReducedMotion() ? 1 : 320,
							easing: 'cubic-bezier(0.4, 0, 1, 1)',
							fill: 'forwards'
						}
					)
					.finished.then(() => (ghosts = ghosts.filter((entry) => entry.id !== ghost.id)))
					.catch(() => {});
			}
		});
	});

	// shifts each image inside its tile while the page scrolls
	$effect(() => {
		const current = layout;
		const strength = look.parallax;
		return untrack(() => {
			const layers = () =>
				[...nodes.values()].map((node) => node.querySelector<HTMLElement>('.parallax'));
			if (!strength || !current) {
				for (const layer of layers()) if (layer) layer.style.transform = '';
				return;
			}
			let raf = 0;
			const scroller = scrollerOf(root ?? null);
			const update = () => {
				raf = 0;
				const bounds = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
				const top = Math.max(bounds.top, 0);
				const bottom = Math.min(bounds.bottom, window.innerHeight);
				const center = (top + bottom) / 2;
				nodes.forEach((node) => {
					const layer = node.querySelector<HTMLElement>('.parallax');
					if (!layer) return;
					const rect = node.getBoundingClientRect();
					if (rect.bottom < top - 200 || rect.top > bottom + 200) return;
					const reach = strength * 0.2 * rect.height;
					const shift = clamp(-(rect.top + rect.height / 2 - center) * strength * 0.25, -reach, reach);
					layer.style.transform = `translate3d(0, ${shift.toFixed(2)}px, 0) scale(${(1 + strength * 0.4 + 0.002).toFixed(3)})`;
				});
			};
			const schedule = () => {
				if (!raf) raf = requestAnimationFrame(update);
			};
			update();
			window.addEventListener('scroll', schedule, { capture: true, passive: true });
			window.addEventListener('resize', schedule, { passive: true });
			return () => {
				cancelAnimationFrame(raf);
				window.removeEventListener('scroll', schedule, { capture: true });
				window.removeEventListener('resize', schedule);
			};
		});
	});

	$effect(() => {
		return () => {
			cancelAnimationFrame(clock.raf);
			cancelAnimationFrame(clock.flush);
			window.removeEventListener('pointermove', moveDrag);
			window.removeEventListener('pointerup', finishDrag);
			window.removeEventListener('pointercancel', finishDrag);
		};
	});

	const onEnter = (id: string) => {
		if (look.focusOnHover && !drag?.active) dimId = id;
	};

	const onLeave = (event: PointerEvent) => {
		if (look.focusOnHover) dimId = null;
		const card = event.currentTarget as HTMLElement;
		card.style.removeProperty('--masonry-tilt-x');
		card.style.removeProperty('--masonry-tilt-y');
	};

	const onTilt = (event: PointerEvent) => {
		if (look.hoverEffect !== 'tilt' || drag?.active) return;
		const card = event.currentTarget as HTMLElement;
		const rect = card.getBoundingClientRect();
		const px = (event.clientX - rect.left) / rect.width - 0.5;
		const py = (event.clientY - rect.top) / rect.height - 0.5;
		card.style.setProperty('--masonry-tilt-x', `${(-py * 10).toFixed(2)}deg`);
		card.style.setProperty('--masonry-tilt-y', `${(px * 10).toFixed(2)}deg`);
	};

	function finishDrag() {
		const current = drag;
		window.removeEventListener('pointermove', moveDrag);
		window.removeEventListener('pointerup', finishDrag);
		window.removeEventListener('pointercancel', finishDrag);
		drag = null;
		if (!current?.active) return;
		const spring = springs.get(current.id);
		if (spring) spring.dragging = false;
		dragId = null;
		// the click that ends a drag must not open the lightbox
		suppressClick = true;
		setTimeout(() => (suppressClick = false), 0);
		kick();
		if (current.moved) onReorder?.(ordered);
	}

	function moveDrag(event: PointerEvent) {
		const current = drag;
		if (!current || !root || event.pointerId !== current.pointerId) return;
		if (!current.active) {
			if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 6) return;
			const spring = springs.get(current.id);
			if (!spring?.shown) return;
			current.active = true;
			spring.dragging = true;
			spring.vx = spring.vy = spring.vs = 0;
			dragId = current.id;
			dimId = null;
		}
		const rect = root.getBoundingClientRect();
		const spring = springs.get(current.id);
		if (!spring) return;
		spring.x = event.clientX - rect.left - current.offsetX;
		spring.y = event.clientY - rect.top - current.offsetY;
		spring.s = 1;
		paint(current.id, spring);
		kick();

		// move the dragged tile to the slot whose centre is closest to it
		const list = ordered;
		const dragged = list.find((item) => keyOf(item) === current.id);
		if (!dragged || !width) return;
		const others = list.filter((item) => keyOf(item) !== current.id);
		const slots = slotsFor(others, dragged, width, columns, columnWidth, look.gap, measured);
		const cx = spring.x + spring.w / 2;
		const cy = spring.y + spring.h / 2;
		const index = list.indexOf(dragged);
		let best = index;
		let nearest = Math.hypot(slots[index].x - cx, slots[index].y - cy);
		const threshold = nearest * 0.8 - 6;
		slots.forEach((slot, slotIndex) => {
			const distance = Math.hypot(slot.x - cx, slot.y - cy);
			if (distance < nearest && distance < threshold) {
				nearest = distance;
				best = slotIndex;
			}
		});
		if (best === index) return;
		const ids = others.map(keyOf);
		ids.splice(best, 0, current.id);
		current.moved = true;
		order = ids;
	}

	const startDrag = (event: PointerEvent, id: string) => {
		if (!look.draggable || event.button !== 0 || event.pointerType === 'touch' || openId) return;
		const spring = springs.get(id);
		if (!root || !spring) return;
		const rect = root.getBoundingClientRect();
		drag = {
			id,
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			offsetX: event.clientX - rect.left - spring.x,
			offsetY: event.clientY - rect.top - spring.y,
			active: false,
			moved: false
		};
		window.addEventListener('pointermove', moveDrag);
		window.addEventListener('pointerup', finishDrag);
		window.addEventListener('pointercancel', finishDrag);
	};

	const onCardClick = (event: MouseEvent, item: MasonryItem, index: number) => {
		if (suppressClick) {
			event.preventDefault();
			return;
		}
		onItemClick?.(item, index, event);
		if (event.defaultPrevented || !look.lightbox) return;
		event.preventDefault();
		token += 1;
		closing = false;
		openId = keyOf(item);
	};

	const mediaRect = (id: string) => nodes.get(id)?.querySelector('.media')?.getBoundingClientRect() ?? null;

	/** Where the image sits in the viewer: as large as fits, with room below for the caption. */
	function frameFor(item: MasonryItem) {
		const aspect = aspectOf(item, measured);
		const pad = viewWidth < 640 ? 16 : 72;
		const room = item.title || item.description || item.url ? 64 : 0;
		const maxW = Math.max(40, viewWidth - pad * 2);
		const maxH = Math.max(40, viewHeight - pad * 2 - room);
		let w = maxW;
		let h = w * aspect;
		if (h > maxH) {
			h = maxH;
			w = h / aspect;
		}
		return { left: (viewWidth - w) / 2, top: (viewHeight - room - h) / 2, width: w, height: h, room };
	}

	// the viewer grows out of the tile that was clicked and shrinks back into it
	const closeBox = () => {
		const id = openId;
		if (!id || closing) return;
		token += 1;
		const current = token;
		const image = box?.querySelector<HTMLElement>('.box-image');
		const rect = mediaRect(id);
		closing = true;
		if (!image || !rect || prefersReducedMotion()) {
			openId = null;
			closing = false;
			return;
		}
		const bounds = image.getBoundingClientRect();
		const scale = rect.width / bounds.width;
		image.getAnimations().forEach((animation) => animation.cancel());
		const animation = image.animate(
			[
				{ transform: 'none', borderRadius: '6px' },
				{
					transform: `translate(${rect.left - bounds.left}px, ${rect.top - bounds.top}px) scale(${scale})`,
					borderRadius: `${radius / Math.max(scale, 0.01)}px`
				}
			],
			{ duration: 380, easing: boxEase, fill: 'forwards' }
		);
		box
			?.querySelector('.box-backdrop')
			?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease', fill: 'forwards' });
		box
			?.querySelectorAll('.fade')
			.forEach((node) => node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }));
		animation.finished
			.then(() => {
				if (current !== token) return;
				openId = null;
				closing = false;
			})
			.catch(() => {});
	};

	const stepBox = (direction: number) => {
		if (!openItem || closing || ordered.length < 2) return;
		openId = keyOf(ordered[(openIndex + direction + ordered.length) % ordered.length]);
	};

	$effect.pre(() => {
		if (openId) lastShown = openId;
	});

	// the tile under the viewer hides while it is open
	$effect(() => {
		if (!openId) return;
		const id = openId;
		const node = untrack(() => nodes.get(id));
		if (node) node.style.visibility = 'hidden';
		return () => node?.style.removeProperty('visibility');
	});

	$effect(() => {
		const id = openId;
		const layer = box;
		untrack(() => {
			if (!id || !layer) {
				opened = null;
				return;
			}
			if (layer.parentNode !== document.body) document.body.append(layer);
			const image = layer.querySelector<HTMLElement>('.box-image');
			if (!image) return;
			if (opened) {
				// stepping to another image
				if (opened === id) return;
				image.animate(
					[
						{ opacity: 0, transform: 'scale(0.97)' },
						{ opacity: 1, transform: 'none' }
					],
					{ duration: prefersReducedMotion() ? 1 : 320, easing: boxEase }
				);
				opened = id;
				return;
			}
			opened = id;
			layer.querySelector<HTMLElement>('.box-close')?.focus({ preventScroll: true });
			const rect = mediaRect(id);
			const target = image.getBoundingClientRect();
			if (!rect || prefersReducedMotion()) return;
			const scale = rect.width / target.width;
			image.animate(
				[
					{
						transform: `translate(${rect.left - target.left}px, ${rect.top - target.top}px) scale(${scale})`,
						borderRadius: `${radius / Math.max(scale, 0.01)}px`
					},
					{ transform: 'none', borderRadius: '6px' }
				],
				{ duration: 520, easing: boxEase }
			);
			layer.querySelector('.box-backdrop')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: 'ease' });
			layer
				.querySelectorAll('.fade')
				.forEach((node) =>
					node.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { duration: 560, easing: 'ease' })
				);
		});
	});

	// no page scroll behind the viewer; focus goes back to the tile afterwards
	$effect(() => {
		if (!openId) return;
		return untrack(() => {
			const before = document.documentElement.style.overflow;
			document.documentElement.style.overflow = 'hidden';
			return () => {
				document.documentElement.style.overflow = before;
				nodes.get(lastShown ?? '')?.querySelector<HTMLElement>('.card')?.focus({ preventScroll: true });
			};
		});
	});

	const onKey = (event: KeyboardEvent) => {
		if (!openId) return;
		if (event.key === 'Escape') closeBox();
		else if (event.key === 'ArrowRight') stepBox(1);
		else if (event.key === 'ArrowLeft') stepBox(-1);
	};

	const cardTag = (item: MasonryItem) => (!lightbox && item.url ? 'a' : lightbox || onItemClick ? 'button' : 'div');

	const cardAttrs = (item: MasonryItem): Record<string, unknown> => {
		const label = item.title || item.alt || undefined;
		const tag = cardTag(item);
		if (tag === 'a')
			return { href: item.url, target: '_blank', rel: 'noopener noreferrer', draggable: 'false', 'aria-label': label };
		if (tag === 'button') return { type: 'button', 'aria-label': label };
		return {};
	};
</script>

<svelte:window onkeydown={onKey} bind:innerWidth={viewWidth} bind:innerHeight={viewHeight} />

<div
	bind:this={root}
	class={['masonry', className]}
	{style}
	style:--masonry-radius="{Math.max(0, radius)}px"
	style:height={layout ? `${layout.height}px` : undefined}
	data-hover={look.hoverEffect}
	role="list"
>
	{#each layout?.tiles ?? [] as tile, index (tile.id)}
		<div
			class="item"
			style:width="{tile.w}px"
			style:height="{tile.h}px"
			data-id={tile.id}
			data-dimmed={(dimId !== null && dimId !== tile.id) || undefined}
			data-dragging={dragId === tile.id || undefined}
			role="listitem"
		>
			<svelte:element
				this={cardTag(tile.item)}
				{...cardAttrs(tile.item)}
				class="card"
				onclick={(event: MouseEvent) => onCardClick(event, tile.item, index)}
				onpointerdown={(event: PointerEvent) => startDrag(event, tile.id)}
				onpointerenter={() => onEnter(tile.id)}
				onpointerleave={onLeave}
				onpointermove={onTilt}
			>
				<span class="media">
					<span class="parallax">
						<img
							{@attach checkLoaded(tile.id)}
							class="image"
							src={tile.item.img}
							alt={tile.item.alt ?? tile.item.title ?? ''}
							draggable="false"
							decoding="async"
							data-loaded={loaded.has(tile.id) || undefined}
							onload={() => markLoaded(tile.id)}
							onerror={() => markLoaded(tile.id)}
						/>
					</span>
					{#if look.captions !== 'none' && (tile.item.title || tile.item.description)}
						<span class="caption" data-mode={look.captions}>
							{#if tile.item.title}<span class="title">{tile.item.title}</span>{/if}
							{#if tile.item.description}<span class="text">{tile.item.description}</span>{/if}
						</span>
					{/if}
				</span>
			</svelte:element>
		</div>
	{/each}
	{#each ghosts as ghost (ghost.id)}
		<div
			class="ghost"
			data-ghost={ghost.id}
			style:width="{ghost.w}px"
			style:height="{ghost.h}px"
			style:transform="translate3d({ghost.x}px, {ghost.y}px, 0) scale({ghost.s})"
			aria-hidden="true"
		>
			<div class="media">
				<img class="image" src={ghost.item.img} alt="" data-loaded="" draggable="false" />
			</div>
		</div>
	{/each}
	{#if openItem && frame}
		<div
			bind:this={box}
			{@attach portal}
			class="box"
			role="dialog"
			aria-modal="true"
			aria-label={openItem.title || openItem.alt || 'Gambar'}
		>
			<!-- the viewer closes on Escape too, so the backdrop and the image need no key handler -->
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<div class="box-backdrop" onclick={closeBox}></div>
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
			<img
				class="box-image"
				src={openItem.img}
				alt={openItem.alt ?? openItem.title ?? ''}
				draggable="false"
				style:width="{frame.width}px"
				style:height="{frame.height}px"
				style:left="{frame.left}px"
				style:top="{frame.top}px"
				onclick={closeBox}
			/>
			{#if frame.room > 0}
				<div class="box-caption fade" style:top="{frame.top + frame.height + 18}px">
					{#if openItem.title}<span>{openItem.title}</span>{/if}
					{#if openItem.description}<span class="muted">{openItem.description}</span>{/if}
					{#if openItem.url}
						<a href={openItem.url} target="_blank" rel="noopener noreferrer">
							Buka
							<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
						</a>
					{/if}
				</div>
			{/if}
			<button type="button" class="box-button box-close fade" aria-label="Tutup" onclick={closeBox}>
				<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
			</button>
			{#if ordered.length > 1}
				<button type="button" class="box-button box-prev fade" aria-label="Sebelumnya" onclick={() => stepBox(-1)}>
					<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
				</button>
				<button type="button" class="box-button box-next fade" aria-label="Berikutnya" onclick={() => stepBox(1)}>
					<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.masonry {
		position: relative;
		width: 100%;
	}
	.item {
		position: absolute;
		top: 0;
		left: 0;
		will-change: transform;
	}
	.item[data-dragging] {
		z-index: 10;
	}

	.card {
		--masonry-ease: cubic-bezier(0.2, 0.8, 0.2, 1);

		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		padding: 0;
		border: 0;
		border-radius: var(--masonry-radius, 12px);
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		outline: none;
		-webkit-tap-highlight-color: transparent;
		transform: perspective(900px) rotateX(var(--masonry-tilt-x, 0deg)) rotateY(var(--masonry-tilt-y, 0deg))
			translateY(var(--masonry-lift, 0px)) scale(var(--masonry-scale, 1));
		transition:
			transform 0.5s var(--masonry-ease),
			box-shadow 0.5s var(--masonry-ease),
			opacity 0.35s ease;
	}
	.card:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 3px;
	}
	.masonry[data-hover='lift'] .item:hover .card {
		--masonry-lift: -6px;
		--masonry-scale: 1.02;
		box-shadow: 0 22px 40px -22px rgb(0 0 0 / 0.55);
	}
	.masonry[data-hover='tilt'] .card {
		transition:
			transform 0.25s var(--masonry-ease),
			box-shadow 0.5s var(--masonry-ease),
			opacity 0.35s ease;
	}
	.masonry[data-hover='tilt'] .item:hover .card {
		--masonry-scale: 1.03;
		box-shadow: 0 26px 44px -24px rgb(0 0 0 / 0.55);
	}
	.item[data-dimmed] .card {
		opacity: 0.35;
	}
	.item[data-dragging] .card {
		--masonry-scale: 1.05;
		box-shadow: 0 34px 60px -26px rgb(0 0 0 / 0.6);
		cursor: grabbing;
	}

	.media {
		position: relative;
		isolation: isolate;
		display: block;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: var(--masonry-radius, 12px);
		background: rgb(127 127 127 / 0.14);
	}
	.parallax {
		position: absolute;
		inset: 0;
		display: block;
	}
	.image {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		opacity: 0;
		pointer-events: none;
		user-select: none;
		-webkit-user-drag: none;
		transition:
			opacity 0.5s ease,
			transform 0.8s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.image[data-loaded] {
		opacity: 1;
	}
	.masonry[data-hover='zoom'] .item:hover .image {
		transform: scale(1.07);
	}

	.caption {
		position: absolute;
		right: 0;
		bottom: 0;
		left: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 40px 14px 12px;
		background: linear-gradient(
			180deg,
			rgb(0 0 0 / 0) 0%,
			rgb(0 0 0 / 0.02) 15%,
			rgb(0 0 0 / 0.08) 30%,
			rgb(0 0 0 / 0.18) 45%,
			rgb(0 0 0 / 0.3) 60%,
			rgb(0 0 0 / 0.42) 75%,
			rgb(0 0 0 / 0.5) 88%,
			rgb(0 0 0 / 0.54) 100%
		);
		color: #fff;
		pointer-events: none;
		transition:
			opacity 0.35s ease,
			transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.caption[data-mode='hover'] {
		opacity: 0;
		transform: translateY(6px);
	}
	.item:hover .caption[data-mode='hover'],
	.card:focus-visible .caption[data-mode='hover'] {
		opacity: 1;
		transform: none;
	}
	.title {
		font-size: 14px;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: -0.01em;
	}
	.text {
		font-size: 12px;
		line-height: 1.4;
		opacity: 0.8;
	}

	.ghost {
		position: absolute;
		top: 0;
		left: 0;
		pointer-events: none;
	}
	.ghost .image {
		opacity: 1;
	}

	/* the viewer lives in <body>, so it is styled by its own classes only */
	.box {
		position: fixed;
		inset: 0;
		z-index: 1000;
	}
	.box-backdrop {
		position: absolute;
		inset: 0;
		background: rgb(9 9 11 / 0.9);
	}
	.box-image {
		position: fixed;
		top: 0;
		left: 0;
		display: block;
		object-fit: cover;
		transform-origin: top left;
		cursor: zoom-out;
		user-select: none;
		-webkit-user-drag: none;
		will-change: transform;
	}
	.box-caption {
		position: fixed;
		right: 0;
		left: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 0 72px;
		color: #fff;
		font-size: 14px;
		line-height: 1.4;
		text-align: center;
		pointer-events: none;
	}
	.box-caption .muted {
		opacity: 0.6;
	}
	.box-caption a {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: inherit;
		font-weight: 600;
		text-decoration: none;
		opacity: 0.8;
		pointer-events: auto;
		transition: opacity 0.15s;
	}
	.box-caption a:hover,
	.box-caption a:focus-visible {
		opacity: 1;
	}
	.box-button {
		position: absolute;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: rgb(255 255 255 / 0.08);
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.1);
		color: #fff;
		cursor: pointer;
		transition: background-color 0.15s;
	}
	.box-button:hover {
		background: rgb(255 255 255 / 0.16);
	}
	.box-button:focus-visible {
		outline: 2px solid #fff;
		outline-offset: 2px;
	}
	.box-close {
		top: 16px;
		right: 16px;
	}
	.box-prev,
	.box-next {
		top: calc(50% - 22px);
	}
	.box-prev {
		left: 16px;
	}
	.box-next {
		right: 16px;
	}
	.box svg,
	.box-caption svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	@media (prefers-reduced-motion: reduce) {
		.card,
		.image,
		.caption {
			transition: none;
		}
	}
</style>
