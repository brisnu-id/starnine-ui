<script module lang="ts">
	import type { Snippet } from 'svelte';

	export interface CardSwapItem {
		title?: string;
		image?: string;
		/** Drawn in a small round badge next to the title. */
		icon?: Snippet;
		alt?: string;
	}

	type Axis = 'x' | 'y' | 'z' | 'r' | 'p';
	type Vec = { x: number; y: number };
	/** Where a card is: offsets in px, `r` is its turn in degrees, `p` its depth in the stack. */
	type Pose = Record<Axis, number>;

	interface Bounds {
		width: number;
		height: number;
		originX: number;
		originY: number;
	}

	interface Card {
		el: HTMLDivElement | null;
		shade: HTMLSpanElement | null;
		index: number;
		/** Place in the stack, 0 is the front. */
		pos: number;
		from: number;
		/** Time until which the card stays at its previous place. */
		hold: number;
		nudge: number;
		phase: 'rest' | 'exit' | 'enter' | 'drag';
		dir: Vec;
		tilt: number;
		top: number;
		under: boolean;
		at: Pose;
		v: Pose;
	}

	interface Drag {
		id: number;
		index: number;
		startX: number;
		startY: number;
		active: boolean;
		samples: { x: number; y: number; t: number }[];
	}

	interface ShiftOptions {
		dir?: Vec;
		tilt?: number;
		velocity?: Vec;
	}

	const perspective = 900;
	const tau = Math.PI * 2;
	const tick = 1 / 240;
	const padding = 32;
	const axes: Axis[] = ['x', 'y', 'z', 'r', 'p'];
	const down: Vec = { x: 0, y: 1 };

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** The box that holds every visible card, so the stage can be sized and centred. */
	function stackBounds(o: {
		width: number;
		height: number;
		cardDistance: number;
		verticalDistance: number;
		depth: number;
		skewAmount: number;
		visible: number;
		hoverSpread: number;
	}): Bounds {
		const slope = Math.tan((o.skewAmount * Math.PI) / 180);
		const spread = 1 + Math.max(0, o.hoverSpread);
		let minX = Infinity;
		let maxX = -Infinity;
		let minY = Infinity;
		let maxY = -Infinity;
		for (let i = 0; i < o.visible; i++) {
			const scale = perspective / (perspective + i * o.depth);
			for (const u of [-o.width / 2, o.width / 2]) {
				for (const v of [-o.height / 2, o.height / 2]) {
					const x = (i * o.cardDistance * spread + u) * scale;
					const y = (-i * o.verticalDistance * spread + v + u * slope) * scale;
					minX = Math.min(minX, x);
					maxX = Math.max(maxX, x);
					minY = Math.min(minY, y);
					maxY = Math.max(maxY, y);
				}
			}
		}
		return {
			width: Math.ceil(maxX - minX + padding * 2),
			height: Math.ceil(maxY - minY + padding * 2),
			originX: padding - minX,
			originY: padding - minY
		};
	}

	/** One step of a damped spring, in small slices so it stays stable on slow frames. */
	function spring(value: number, velocity: number, goal: number, omega: number, zeta: number, dt: number) {
		const steps = Math.max(1, Math.ceil(dt / tick));
		const h = dt / steps;
		let x = value;
		let v = velocity;
		for (let i = 0; i < steps; i++) {
			v += (omega * omega * (goal - x) - 2 * zeta * omega * v) * h;
			x += v * h;
		}
		return [x, v] as const;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Cards to show when no `cards` are passed. */
		items?: CardSwapItem[];
		/** Your own card contents, one snippet per card. */
		cards?: Snippet[];
		/** Card size, in px. */
		width?: number;
		height?: number;
		/** Sideways offset between neighbouring cards, in px. */
		cardDistance?: number;
		/** Upward offset between neighbouring cards, in px. */
		verticalDistance?: number;
		/** How far each card sits behind the one in front, in px. */
		depth?: number;
		/** Vertical skew of every card, in degrees. */
		skewAmount?: number;
		/** How many cards of the stack are drawn. */
		visibleCards?: number;
		/** Time between swaps, in ms. */
		delay?: number;
		autoplay?: boolean;
		pauseOnHover?: boolean;
		/** Fling the front card away with the pointer. */
		draggable?: boolean;
		/** Speed of the motion, 0.1 to 4. */
		speed?: number;
		/** How much cards overshoot when they settle, 0 to 1. */
		bounce?: number;
		/** How far the stack follows the pointer, 0 to 1. */
		parallax?: number;
		/** How far the stack opens up while hovered, as a share of the card distance. */
		hoverSpread?: number;
		/** How much cards fade into shade toward the back, 0 to 1. */
		dim?: number;
		/** Corner radius of the cards, in px. */
		cardRadius?: number;
		/** Deal the cards out once on mount. */
		intro?: boolean;
		theme?: 'dark' | 'light';
		onCardClick?: (index: number) => void;
		onChange?: (index: number) => void;
		class?: string;
	}

	let {
		items,
		cards,
		width = 460,
		height = 340,
		cardDistance = 60,
		verticalDistance = 70,
		depth = 90,
		skewAmount = 6,
		visibleCards = 4,
		delay = 4000,
		autoplay = true,
		pauseOnHover = true,
		draggable = true,
		speed = 1,
		bounce = 0.35,
		parallax = 0.5,
		hoverSpread = 0.12,
		dim = 0.5,
		cardRadius = 18,
		intro = true,
		theme = 'dark',
		onCardClick,
		onChange,
		class: className
	}: Props = $props();

	let root: HTMLDivElement;
	let stage: HTMLDivElement;
	const slotEls: (HTMLDivElement | null)[] = [];
	const shadeEls: (HTMLSpanElement | null)[] = [];
	// the card that is in front, for the focus ring
	let front = $state(0);

	// built lazily: the icon snippets below are declared after the script runs
	const samples = $derived<CardSwapItem[]>([
		{ title: 'Langit senja', image: '/effects/demo/day-sky.webp', icon: sunset },
		{ title: 'Ladang bunga', image: '/effects/demo/day-landscape.webp', icon: sprout },
		{ title: 'Dermaga', image: '/effects/demo/day-portrait.webp', icon: waves },
		{ title: 'Malam biru', image: '/effects/demo/night-sky.webp', icon: moon }
	]);
	const entries = $derived(
		cards?.length
			? cards.map((snippet) => ({ snippet, item: undefined }))
			: (items?.length ? items : samples).map((item) => ({ item, snippet: undefined }))
	);
	const count = $derived(entries.length);
	const cardWidth = $derived(Math.max(40, Number(width) || 460));
	const cardHeight = $derived(Math.max(40, Number(height) || 340));
	const visible = $derived(clamp(Math.round(visibleCards), 1, Math.max(1, count)));

	const bounds = $derived(
		stackBounds({
			width: cardWidth,
			height: cardHeight,
			cardDistance,
			verticalDistance,
			depth: Math.max(0, depth),
			skewAmount,
			visible,
			hoverSpread
		})
	);

	const look = $derived({
		width: cardWidth,
		height: cardHeight,
		dx: cardDistance,
		dy: verticalDistance,
		dz: Math.max(0, depth),
		skew: skewAmount,
		visible,
		delay,
		autoplay,
		pauseOnHover,
		draggable,
		speed: clamp(speed, 0.1, 4),
		bounce: clamp(bounce, 0, 1),
		parallax: clamp(parallax, 0, 1),
		hoverSpread: Math.max(0, hoverSpread),
		dim: clamp(dim, 0, 1),
		bounds
	});

	let controls = { next() {}, prev() {}, refresh() {} };

	function start(total: number) {
		if (!total) return;
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const began = performance.now();

		const deck = Array.from(
			{ length: total },
			(_, index): Card => ({
				el: slotEls[index],
				shade: shadeEls[index],
				index,
				pos: index,
				from: index,
				hold: 0,
				nudge: 0,
				phase: 'rest',
				dir: down,
				tilt: 0,
				top: 0,
				under: false,
				at: { x: 0, y: 0, z: 0, r: 0, p: 0 },
				v: { x: 0, y: 0, z: 0, r: 0, p: 0 }
			})
		);
		const run = {
			order: deck.map((card) => card.index),
			raf: 0,
			last: 0,
			timer: 0,
			queue: [] as number[],
			layers: 0,
			scale: 1,
			hovered: false,
			overCard: false,
			inView: true,
			drag: null as Drag | null,
			// hover spread and parallax shift, each with its velocity
			spread: 0,
			spreadV: 0,
			px: 0,
			py: 0,
			pvx: 0,
			pvy: 0,
			tx: 0,
			ty: 0,
			dragged: false,
			autoplay: look.autoplay,
			delay: look.delay
		};

		/** Where a card at this place in the stack rests. */
		const slot = (position: number): Pose => {
			const q = Math.min(position, look.visible);
			const spread = 1 + run.spread;
			return { x: q * look.dx * spread, y: -q * look.dy * spread, z: -q * look.dz, r: 0, p: q };
		};

		// how far a card must travel along `dir` to clear the stack
		const clearance = (dir: Vec) => Math.abs(dir.x) * look.width + Math.abs(dir.y) * look.height + 12;

		const targetOf = (card: Card, time: number): Pose => {
			const home = slot(0);
			if (card.phase === 'exit') {
				const reach = clearance(card.dir) * 1.3;
				return { x: home.x + card.dir.x * reach, y: home.y + card.dir.y * reach, z: home.z, r: card.tilt, p: 0 };
			}
			if (card.phase === 'enter') return { ...home, y: home.y + clearance(down) * 1.3, r: 0, p: card.at.p };
			return slot(Math.max(0, (time < card.hold ? card.from : card.pos) + card.nudge));
		};

		const layerOf = (card: Card) => {
			if (card.top) return 1000 + card.top;
			if (card.under) return 1;
			return 10 + (total - card.pos) * 2;
		};

		const write = (card: Card) => {
			const { el, shade, at } = card;
			if (!el) return;
			el.style.transform = `translate3d(${at.x.toFixed(2)}px, ${at.y.toFixed(2)}px, ${at.z.toFixed(2)}px) rotate(${at.r.toFixed(3)}deg) skewY(${look.skew}deg)`;
			el.style.zIndex = String(layerOf(card));
			// cards beyond the visible count fade out as they sink
			const shown = clamp(look.visible - at.p, 0, 1);
			el.style.opacity = shown < 1 ? shown.toFixed(3) : '';
			el.style.visibility = shown <= 0.001 ? 'hidden' : '';
			if (shade) shade.style.opacity = (look.dim * 0.62 * clamp(at.p / Math.max(1, look.visible - 1), 0, 1)).toFixed(3);
			el.style.cursor = card.phase === 'drag' ? 'grabbing' : card.pos > 0 ? 'pointer' : look.draggable ? 'grab' : '';
		};

		const writeStage = () => {
			const x = look.bounds.originX + run.px;
			const y = look.bounds.originY + run.py;
			stage.style.perspectiveOrigin = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
		};

		const advance = (card: Card, goal: Pose, omega: number, zeta: number, dt: number) => {
			for (const axis of axes) {
				const [value, velocity] = spring(card.at[axis], card.v[axis], goal[axis], omega, zeta, dt);
				card.at[axis] = value;
				card.v[axis] = velocity;
			}
		};

		const frame = (time: number) => {
			run.raf = 0;
			const dt = run.last ? Math.min(0.05, (time - run.last) / 1000) : 1 / 60;
			run.last = time;
			const restOmega = tau * 1.7 * look.speed;
			const restZeta = still ? 1 : 1 - 0.72 * look.bounce;
			const exitOmega = tau * 1.9 * look.speed;
			let busy = false;

			const spreadGoal = run.hovered && !still ? look.hoverSpread : 0;
			[run.spread, run.spreadV] = spring(run.spread, run.spreadV, spreadGoal, tau * 1.4, 0.9, dt);
			[run.px, run.pvx] = spring(run.px, run.pvx, still ? 0 : run.tx, tau * 1.1, 1, dt);
			[run.py, run.pvy] = spring(run.py, run.pvy, still ? 0 : run.ty, tau * 1.1, 1, dt);
			if (
				Math.abs(run.spread - spreadGoal) > 0.0005 ||
				Math.abs(run.spreadV) > 0.0005 ||
				Math.abs(run.px - run.tx) > 0.05 ||
				Math.abs(run.py - run.ty) > 0.05 ||
				Math.abs(run.pvx) + Math.abs(run.pvy) > 0.05
			)
				busy = true;
			writeStage();

			for (const card of deck) {
				if (card.phase === 'drag') {
					busy = true;
					write(card);
					continue;
				}
				const goal = targetOf(card, time);
				const moving = card.phase === 'exit' || card.phase === 'enter';
				advance(card, goal, moving ? exitOmega : restOmega, moving ? 1 : restZeta, dt);
				const home = slot(0);
				if (card.phase === 'exit') {
					const travelled = (card.at.x - home.x) * card.dir.x + (card.at.y - home.y) * card.dir.y;
					if (travelled >= clearance(card.dir)) {
						card.phase = 'rest';
						card.top = 0;
						card.hold = 0;
					}
				} else if (card.phase === 'enter' && card.at.y - home.y >= clearance(down)) {
					card.phase = 'rest';
					card.under = false;
					card.hold = 0;
				}
				if (card.hold > time || card.phase !== 'rest') busy = true;
				for (const axis of axes) {
					const limit = axis === 'p' ? 0.001 : 0.02;
					if (Math.abs(goal[axis] - card.at[axis]) > limit || Math.abs(card.v[axis]) > limit) busy = true;
				}
				write(card);
			}

			if (busy) {
				run.raf = requestAnimationFrame(frame);
			} else {
				run.last = 0;
				for (const card of deck) if (card.top && card.phase === 'rest') card.top = 0;
			}
		};

		const wake = () => {
			if (!run.raf) run.raf = requestAnimationFrame(frame);
		};

		const paused = () =>
			still ||
			!look.autoplay ||
			total < 2 ||
			(look.pauseOnHover && run.overCard) ||
			run.drag ||
			!run.inView ||
			document.visibilityState === 'hidden';

		const schedule = () => {
			clearTimeout(run.timer);
			run.timer = 0;
			if (paused()) return;
			run.timer = window.setTimeout(
				() => {
					run.timer = 0;
					shift(1);
				},
				Math.max(400, look.delay)
			);
		};

		/** Hand every card its new place, the ones nearer the front moving first. */
		const settleOrder = (time: number, stagger: number) => {
			run.order.forEach((index, position) => {
				const card = deck[index];
				if (card.pos === position) return;
				card.from = card.pos;
				card.pos = position;
				card.hold = time + Math.max(0, position) * stagger;
			});
		};

		/** +1 sends the front card to the back; -1 brings the back card to the front. */
		const shift = (direction: number, options: ShiftOptions = {}) => {
			if (total < 2) return;
			const time = performance.now();
			const stagger = (0.05 / look.speed) * 1000;
			if (direction > 0) {
				const lead = deck[run.order[0]];
				run.order = [...run.order.slice(1), lead.index];
				settleOrder(time, stagger);
				Object.assign(lead, {
					phase: 'exit',
					dir: options.dir ?? down,
					tilt: options.tilt ?? 0,
					top: ++run.layers,
					under: false,
					nudge: 0,
					hold: 0
				});
				if (options.velocity) {
					lead.v.x = options.velocity.x;
					lead.v.y = options.velocity.y;
				}
			} else {
				const tail = deck[run.order[total - 1]];
				run.order = [tail.index, ...run.order.slice(0, total - 1)];
				settleOrder(time, stagger);
				Object.assign(tail, { phase: 'enter', top: 0, under: true, nudge: 0, hold: 0 });
			}
			for (const card of deck) if (card.phase === 'rest') card.nudge = 0;
			front = run.order[0];
			onChange?.(front);
			wake();
			schedule();
		};

		/** Bring the card at this place to the front by sending the ones before it away in turn. */
		const bringForward = (position: number) => {
			run.queue.forEach(clearTimeout);
			run.queue = [];
			const gap = 110 / look.speed;
			for (let i = 0; i < position; i++) run.queue.push(window.setTimeout(() => shift(1), i * gap));
		};

		// shrink the whole stage to fit a container smaller than the stack
		const fit = () => {
			const scale = Math.min(1, root.clientWidth / look.bounds.width, root.clientHeight > 0 ? root.clientHeight / look.bounds.height : 1);
			run.scale = scale > 0 ? scale : 1;
			stage.style.transform = `translate(-50%, -50%) scale(${run.scale.toFixed(4)})`;
		};

		const cardAt = (event: Event) => {
			const target = (event.target as Element | null)?.closest?.('[data-swap-index]');
			return target && root.contains(target) ? Number(target.getAttribute('data-swap-index')) : -1;
		};

		const onMove = (event: PointerEvent) => {
			if (event.pointerType !== 'touch') {
				const box = root.getBoundingClientRect();
				const nx = clamp(((event.clientX - box.left) / Math.max(1, box.width)) * 2 - 1, -1, 1);
				const ny = clamp(((event.clientY - box.top) / Math.max(1, box.height)) * 2 - 1, -1, 1);
				run.tx = nx * look.parallax * 0.35 * look.bounds.width;
				run.ty = ny * look.parallax * 0.35 * look.bounds.height;
				run.hovered = true;
				const over = cardAt(event) >= 0;
				if (over !== run.overCard) {
					run.overCard = over;
					schedule();
				}
				wake();
			}
			const drag = run.drag;
			if (!drag || drag.id !== event.pointerId) return;
			const dx = (event.clientX - drag.startX) / run.scale;
			const dy = (event.clientY - drag.startY) / run.scale;
			const card = deck[drag.index];
			if (!drag.active) {
				if (Math.hypot(dx, dy) < 5) return;
				drag.active = true;
				run.dragged = true;
				card.phase = 'drag';
				card.v = { x: 0, y: 0, z: 0, r: 0, p: 0 };
				root.setPointerCapture?.(event.pointerId);
				root.style.cursor = 'grabbing';
			}
			const home = slot(0);
			Object.assign(card.at, { x: home.x + dx, y: home.y + dy, z: home.z, r: clamp(dx * 0.035, -9, 9), p: 0 });
			const time = performance.now();
			drag.samples.push({ x: card.at.x, y: card.at.y, t: time });
			while (drag.samples.length > 2 && time - drag.samples[0].t > 90) drag.samples.shift();
			// the next card rises a little as the front one is pulled away
			const progress = clamp(Math.hypot(dx, dy) / (Math.min(look.width, look.height) * 0.3), 0, 1);
			const next = deck[run.order[1]];
			if (next && next.phase === 'rest') next.nudge = -0.22 * progress;
			wake();
		};

		const onLeave = (event: PointerEvent) => {
			if (event.pointerType === 'touch' || run.drag?.active) return;
			run.hovered = run.overCard = false;
			run.tx = run.ty = 0;
			schedule();
			wake();
		};

		const onDown = (event: PointerEvent) => {
			run.dragged = false;
			if (!look.draggable || event.button > 0 || total < 2) return;
			const index = cardAt(event);
			if (index < 0 || index !== run.order[0] || deck[index].phase !== 'rest') return;
			run.drag = { id: event.pointerId, index, startX: event.clientX, startY: event.clientY, active: false, samples: [] };
			schedule();
		};

		const onUp = (event: PointerEvent) => {
			const drag = run.drag;
			if (!drag || drag.id !== event.pointerId) return;
			run.drag = null;
			root.style.cursor = '';
			if (!drag.active) {
				schedule();
				return;
			}
			root.releasePointerCapture?.(event.pointerId);
			const card = deck[drag.index];
			const home = slot(0);
			const first = drag.samples[0];
			const latest = drag.samples[drag.samples.length - 1];
			const span = first && latest ? Math.max(0.016, (latest.t - first.t) / 1000) : 1;
			const velocity =
				first && latest && latest !== first
					? { x: (latest.x - first.x) / span, y: (latest.y - first.y) / span }
					: { x: 0, y: 0 };
			const offset = { x: card.at.x - home.x, y: card.at.y - home.y };
			const next = deck[run.order[1]];
			if (next) next.nudge = 0;
			// far enough or fast enough: throw it to the back
			if (
				event.type !== 'pointercancel' &&
				(Math.hypot(offset.x, offset.y) > Math.min(look.width, look.height) * 0.3 || Math.hypot(velocity.x, velocity.y) > 700)
			) {
				const aim = { x: offset.x + velocity.x * 0.12, y: offset.y + velocity.y * 0.12 };
				const length = Math.hypot(aim.x, aim.y) || 1;
				card.phase = 'rest';
				shift(1, { dir: { x: aim.x / length, y: aim.y / length }, tilt: card.at.r, velocity });
			} else {
				card.phase = 'rest';
				card.v.x = velocity.x;
				card.v.y = velocity.y;
				wake();
				schedule();
			}
		};

		const onClick = (event: MouseEvent) => {
			if (run.dragged) {
				run.dragged = false;
				return;
			}
			const index = cardAt(event);
			if (index < 0) return;
			onCardClick?.(index);
			const position = run.order.indexOf(index);
			if (position > 0) bringForward(position);
		};

		controls = {
			next: () => shift(1),
			prev: () => shift(-1),
			refresh: () => {
				deck.forEach((card) => {
					const el = slotEls[card.index];
					const shade = shadeEls[card.index];
					if (el === card.el && shade === card.shade) return;
					Object.assign(card, { el, shade });
					write(card);
				});
				if (look.autoplay !== run.autoplay || look.delay !== run.delay) {
					run.autoplay = look.autoplay;
					run.delay = look.delay;
					schedule();
				}
				fit();
				wake();
			}
		};

		if (intro && !still) {
			// every card starts on the front slot and fans out, nearest first
			deck.forEach((card) => {
				card.from = 0;
				card.hold = began + (card.pos * 70) / look.speed;
			});
			stage.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
		} else {
			deck.forEach((card) => Object.assign(card.at, slot(card.pos)));
		}
		fit();
		writeStage();
		deck.forEach(write);
		wake();

		const resizeObserver = new ResizeObserver(fit);
		resizeObserver.observe(root);
		const intersection = new IntersectionObserver((entries) => {
			run.inView = entries[entries.length - 1]?.isIntersecting ?? true;
			schedule();
		});
		intersection.observe(root);
		root.addEventListener('pointermove', onMove);
		root.addEventListener('pointerleave', onLeave);
		root.addEventListener('pointerdown', onDown);
		root.addEventListener('pointerup', onUp);
		root.addEventListener('pointercancel', onUp);
		root.addEventListener('click', onClick);
		document.addEventListener('visibilitychange', schedule);
		schedule();

		return () => {
			cancelAnimationFrame(run.raf);
			clearTimeout(run.timer);
			run.queue.forEach(clearTimeout);
			resizeObserver.disconnect();
			intersection.disconnect();
			root.removeEventListener('pointermove', onMove);
			root.removeEventListener('pointerleave', onLeave);
			root.removeEventListener('pointerdown', onDown);
			root.removeEventListener('pointerup', onUp);
			root.removeEventListener('pointercancel', onUp);
			root.removeEventListener('click', onClick);
			document.removeEventListener('visibilitychange', schedule);
			controls = { next() {}, prev() {}, refresh() {} };
		};
	}

	// the deck is rebuilt only when the number of cards changes
	$effect(() => {
		const total = count;
		slotEls.length = shadeEls.length = total;
		front = 0;
		return untrack(() => start(total));
	});

	// every other option is picked up by the running deck
	$effect(() => {
		void [look, entries];
		untrack(() => controls.refresh());
	});

	export function next() {
		controls.next();
	}

	export function prev() {
		controls.prev();
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
			event.preventDefault();
			controls.next();
		} else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
			event.preventDefault();
			controls.prev();
		}
	}
</script>

{#snippet sunset()}
	<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">
		<path d="M12 3v3M4.2 8.2l2.1 2.1M19.8 8.2l-2.1 2.1M7 15a5 5 0 0 1 10 0M3 15h18M6 19h12" />
	</svg>
{/snippet}
{#snippet sprout()}
	<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">
		<path d="M12 21v-9M12 12c0-3.5-2.5-5-6-5 0 3.5 2.5 5 6 5ZM12 15c0-3 2.2-5 6-5 0 3-2.2 5-6 5Z" />
	</svg>
{/snippet}
{#snippet waves()}
	<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">
		<path d="M3 8c2 0 2-2 4.5-2S10 8 12 8s2.5-2 4.5-2S19 8 21 8M3 14c2 0 2-2 4.5-2s2.5 2 4.5 2 2.5-2 4.5-2 2.5 2 4.5 2M3 20c2 0 2-2 4.5-2s2.5 2 4.5 2 2.5-2 4.5-2 2.5 2 4.5 2" />
	</svg>
{/snippet}
{#snippet moon()}
	<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">
		<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
	</svg>
{/snippet}

{#snippet itemCard(item: CardSwapItem)}
	<div class="item-card">
		{#if item.icon || item.title}
			<div class="header">
				{#if item.icon}
					<span class="badge">{@render item.icon()}</span>
				{/if}
				{#if item.title}
					<span class="title">{item.title}</span>
				{/if}
			</div>
		{/if}
		{#if item.image}
			<div class="media">
				<img src={item.image} alt={item.alt ?? item.title ?? ''} draggable="false" />
				<span class="media-rim" aria-hidden="true"></span>
			</div>
		{/if}
	</div>
{/snippet}

<div
	bind:this={root}
	class={['card-swap', className]}
	data-theme={theme === 'light' ? 'light' : 'dark'}
	style:--swap-w="{cardWidth}px"
	style:--swap-h="{cardHeight}px"
	style:--swap-ox="{bounds.originX}px"
	style:--swap-oy="{bounds.originY}px"
	style:--swap-stage-w="{bounds.width}px"
	style:--swap-stage-h="{bounds.height}px"
	style:--swap-ratio="{bounds.width} / {bounds.height}"
	style:--swap-radius="{Math.max(0, cardRadius)}px"
	tabindex="0"
	role="region"
	aria-roledescription="carousel"
	aria-label="Tumpukan kartu"
	onkeydown={onKeyDown}
>
	<div class="sizer" aria-hidden="true"><span></span></div>
	<div bind:this={stage} class="stage">
		{#each entries as entry, index (index)}
			<div
				bind:this={slotEls[index]}
				class="slot"
				data-swap-index={index}
				data-front={index === front ? '' : undefined}
			>
				<div class="tile">
					{#if entry.snippet}
						{@render entry.snippet()}
					{:else}
						{@render itemCard(entry.item)}
					{/if}
					<span class="tile-rim" aria-hidden="true"></span>
				</div>
				<span bind:this={shadeEls[index]} class="shade" aria-hidden="true"></span>
			</div>
		{/each}
	</div>
</div>

<style>
	.card-swap {
		--swap-tile: linear-gradient(180deg, #232323 0%, #121212 100%);
		--swap-tile-edge: rgb(255 255 255 / 0.07);
		--swap-tile-highlight: rgb(255 255 255 / 0.12);
		--swap-shadow:
			0 30px 60px -24px rgb(0 0 0 / 0.8),
			0 10px 24px -12px rgb(0 0 0 / 0.55);
		--swap-media-edge: rgb(255 255 255 / 0.06);
		--swap-ink: #f5f5f5;
		--swap-badge: rgb(255 255 255 / 0.08);
		--swap-shade: #0a0a0a;
		position: relative;
		width: 100%;
		height: 100%;
		outline: none;
		-webkit-tap-highlight-color: transparent;
	}
	.card-swap[data-theme='light'] {
		--swap-tile: linear-gradient(180deg, var(--nu-canvas, #ffffff) 0%, var(--nu-stone, #f4f4f4) 100%);
		--swap-tile-edge: var(--nu-line, rgb(10 10 10 / 0.08));
		--swap-tile-highlight: #ffffff;
		--swap-shadow:
			0 30px 60px -28px rgb(10 10 10 / 0.35),
			0 10px 24px -14px rgb(10 10 10 / 0.2);
		--swap-media-edge: rgb(10 10 10 / 0.06);
		--swap-ink: var(--nu-ink, #0a0a0a);
		--swap-badge: rgb(10 10 10 / 0.05);
		--swap-shade: #ffffff;
	}
	/* keeps the component as tall as the stack when the parent has no height */
	.sizer {
		max-height: 100%;
		overflow: hidden;
		pointer-events: none;
	}
	.sizer span {
		display: block;
		width: 100%;
		max-width: var(--swap-stage-w);
		aspect-ratio: var(--swap-ratio);
	}
	.stage {
		position: absolute;
		top: 50%;
		left: 50%;
		width: var(--swap-stage-w);
		height: var(--swap-stage-h);
		perspective: 900px;
		transform: translate(-50%, -50%);
		pointer-events: none;
	}
	.slot {
		position: absolute;
		top: var(--swap-oy);
		left: var(--swap-ox);
		isolation: isolate;
		width: var(--swap-w);
		height: var(--swap-h);
		margin: calc(var(--swap-h) / -2) 0 0 calc(var(--swap-w) / -2);
		overflow: hidden;
		border-radius: var(--swap-radius);
		box-shadow: var(--swap-shadow);
		backface-visibility: hidden;
		-webkit-backface-visibility: hidden;
		pointer-events: auto;
		touch-action: pan-y;
		user-select: none;
	}
	.card-swap:focus-visible .slot[data-front] {
		outline: 2px solid var(--swap-ink);
		outline-offset: 3px;
	}
	.tile {
		position: relative;
		isolation: isolate;
		box-sizing: border-box;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: inherit;
		background: var(--swap-tile);
		color: var(--swap-ink);
	}
	.tile-rim,
	.media-rim {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		pointer-events: none;
	}
	.tile-rim {
		z-index: 2;
		box-shadow:
			inset 0 0 0 1px var(--swap-tile-edge),
			inset 0 1px 0 var(--swap-tile-highlight);
	}
	.media-rim {
		box-shadow: inset 0 0 0 1px var(--swap-media-edge);
	}
	.shade {
		position: absolute;
		inset: 0;
		z-index: 3;
		border-radius: inherit;
		background: var(--swap-shade);
		opacity: 0;
		pointer-events: none;
	}
	.item-card {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 6px;
		height: 100%;
		padding: 6px;
	}
	.header {
		display: flex;
		flex: none;
		align-items: center;
		gap: 10px;
		min-width: 0;
		height: 30px;
		padding-inline: 6px;
	}
	.badge {
		display: grid;
		flex: none;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		background: var(--swap-badge);
	}
	.glyph {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.title {
		overflow: hidden;
		font-size: 14px;
		font-weight: 500;
		line-height: 1.2;
		letter-spacing: -0.01em;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.media {
		position: relative;
		flex: 1;
		min-height: 0;
		overflow: hidden;
		border-radius: max(0px, calc(var(--swap-radius) - 6px));
		background: var(--swap-badge);
	}
	.media img {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		user-select: none;
		-webkit-user-drag: none;
	}
</style>
