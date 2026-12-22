<script module lang="ts">
	import type { MotionValue, ValueAnimationTransition } from 'motion';

	export type StackLayout = 'fan' | 'cascade' | 'deck' | 'pile';

	type Vector = [number, number];
	/** Pointer position and timestamp, for the release velocity. */
	type Sample = [number, number, number];
	type SpringKind = 'place' | 'settle' | 'tuck' | 'face' | 'lean' | 'press' | 'fling';
	type Part = 'card' | 'face' | 'shade';

	interface PlaceOptions {
		delay?: number;
		lift?: number;
		kind?: SpringKind;
		velocity?: Vector | null;
		keepZ?: boolean;
	}

	interface PlaceAllOptions {
		stagger?: number;
		lift?: number;
		released?: number;
		velocity?: Vector | null;
		kind?: SpringKind;
	}

	interface Placement {
		x: number;
		y: number;
		rotate: number;
		scale: number;
	}

	/** Everything that moves on one card. */
	interface Motion {
		x: MotionValue<number>;
		y: MotionValue<number>;
		rotate: MotionValue<number>;
		scale: MotionValue<number>;
		tiltX: MotionValue<number>;
		tiltY: MotionValue<number>;
		spin: MotionValue<number>;
		lift: MotionValue<number>;
		grabX: MotionValue<number>;
		grabY: MotionValue<number>;
		z: MotionValue<number>;
		opacity: MotionValue<number>;
		shade: MotionValue<number>;
	}

	interface Nodes {
		card?: HTMLDivElement;
		face?: HTMLDivElement;
		shade?: HTMLDivElement;
		paint?: () => void;
	}

	interface Drag {
		card: number;
		id: number;
		element: HTMLDivElement;
		startX: number;
		startY: number;
		originX: number;
		originY: number;
		homeX: number;
		homeY: number;
		vx: number;
		vy: number;
		idle: ReturnType<typeof setTimeout> | 0;
		moved: boolean;
		progress: number;
		samples: Sample[];
	}

	const PHOTOS = [
		'/effects/demo/day-portrait.webp',
		'/effects/demo/night-portrait.webp',
		'/effects/demo/day-landscape.webp',
		'/effects/demo/night-sky.webp'
	];

	/** Transform origin of each layout, as a share of the card. */
	const ORIGINS: Record<StackLayout, Vector> = {
		fan: [0.9, 0.9],
		cascade: [0.5, 0.5],
		deck: [0.5, 0],
		pile: [0.5, 0.5]
	};
	/** Where a card leaves to when sent to the back without a throw. */
	const EXITS: Partial<Record<StackLayout, Vector>> = { fan: [1, -0.3], cascade: [0.8, 0.6], deck: [0, 1] };
	const SHADOW = '0 14px 34px -10px rgb(10 10 10 / 0.45), 0 3px 8px -2px rgb(10 10 10 / 0.18)';
	const CLICK_SLOP = 6;
	const FLICK_SPEED = 650;
	const LEAN_SPEED = 1300;
	const LEAN_REACH = 260;
	const PRESS_SCALE = 1.035;
	/** Spring [stiffness, damping] per kind of move. */
	const SPRINGS: Record<SpringKind, Vector> = {
		place: [260, 24],
		settle: [320, 34],
		tuck: [240, 28],
		face: [240, 30],
		lean: [240, 28],
		press: [420, 34],
		fling: [650, 42]
	};

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const mix = (a: number, b: number, t: number) => a + (b - a) * t;

	/** Stable pseudo-random number in 0..1 for a seed. */
	function noise(seed: number) {
		const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
		return value - Math.floor(value);
	}

	function placement(layout: StackLayout, position: number, card: number, spread: number, depth: number): Placement {
		if (layout === 'cascade') {
			return { x: -position * spread * 28, y: -position * spread * 28, rotate: 0, scale: 1 - position * depth * 0.07 };
		}
		if (layout === 'deck') {
			return { x: 0, y: -position * spread * 32, rotate: 0, scale: 1 - position * depth * 0.1 };
		}
		if (layout === 'pile') {
			return {
				x: (noise(card + 1) - 0.5) * spread * 56,
				y: (noise(card + 2) - 0.5) * spread * 44,
				rotate: (noise(card + 3) - 0.5) * spread * 40,
				scale: 1 - position * depth * 0.03
			};
		}
		return { x: 0, y: 0, rotate: position * spread * 8, scale: 1 - position * depth * 0.12 };
	}

	/** Pointer velocity in px/s over the last 100 ms. */
	function releaseVelocity(samples: Sample[], time: number): Vector {
		const recent = samples.filter((sample) => time - sample[2] <= 100);
		if (recent.length < 2) return [0, 0];
		const first = recent[0];
		const last = recent[recent.length - 1];
		const elapsed = Math.max((last[2] - first[2]) / 1000, 0.008);
		return [(last[0] - first[0]) / elapsed, (last[1] - first[1]) / elapsed];
	}
</script>

<script lang="ts">
	import { animate, cancelFrame, frame as frameloop, motionValue } from 'motion';
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		/** One snippet per card; a set of photos is shown when left out. */
		cards?: Snippet[];
		layout?: StackLayout;
		/** How many cards of the pile show. */
		visible?: number;
		/** How far the cards underneath fan out, 0 to 2. */
		spread?: number;
		/** How much the cards underneath shrink and darken, 0 to 1. */
		depth?: number;
		/** Corner radius, in px. */
		radius?: number;
		/** Width of a border around each card, in px. */
		frame?: number;
		frameColor?: string;
		shadow?: boolean;
		/** How far the dragged card leans, in degrees. */
		tilt?: number;
		/** Distance, in px, after which a released card goes to the back. */
		threshold?: number;
		/** Speed of the springs; 1 is normal. */
		speed?: number;
		sendToBackOnClick?: boolean;
		autoplay?: boolean;
		/** In ms. */
		autoplayDelay?: number;
		pauseOnHover?: boolean;
		/** Called with the index of the card that came to the top. */
		onChange?: (index: number) => void;
		class?: string;
		style?: string;
	}

	let {
		cards,
		layout = 'fan',
		visible = 4,
		spread = 0.5,
		depth = 0.5,
		radius = 16,
		frame = 0,
		frameColor = '#ffffff',
		shadow = true,
		tilt = 30,
		threshold = 90,
		speed = 1,
		sendToBackOnClick = false,
		autoplay = false,
		autoplayDelay = 3000,
		pauseOnHover = false,
		onChange,
		class: className,
		style
	}: Props = $props();

	const items = $derived<{ snippet?: Snippet; src?: string }[]>(
		cards?.length ? cards.map((snippet) => ({ snippet })) : PHOTOS.map((src) => ({ src }))
	);
	const count = $derived(items.length);
	const shape = $derived<StackLayout>(layout in ORIGINS ? layout : 'fan');

	let root = $state<HTMLDivElement>();
	let still = $state(false);
	let dragging = $state(false);
	let hovered = $state(false);
	/** Card indexes from the top of the pile down. */
	let order = $state.raw<number[]>(untrack(() => Array.from({ length: count }, (_, index) => index)));

	const motions = new Map<number, Motion>();
	const nodes = new Map<number, Nodes>();
	/** Cards that were thrown and have not landed yet; `turned` once they head back under the pile. */
	const flights = new Map<number, { turned: boolean }>();
	const unsubscribe: (() => void)[] = [];
	let drag: Drag | null = null;
	let alive = true;
	let placed = false;

	const config = $derived({
		layout: shape,
		visible: clamp(Math.round(visible), 1, Math.max(count, 1)),
		spread: clamp(spread, 0, 2),
		depth: clamp(depth, 0, 1),
		tilt: clamp(tilt, 0, 89),
		threshold: Math.max(threshold, 0),
		speed: clamp(speed, 0.2, 4),
		count,
		still
	});

	const slot = (position: number, card: number) =>
		placement(config.layout, position, card, config.spread, config.depth);

	function nodesFor(index: number) {
		let entry = nodes.get(index);
		if (!entry) nodes.set(index, (entry = {}));
		return entry;
	}

	function paint(index: number) {
		const motion = motions.get(index);
		const entry = nodes.get(index);
		if (!motion || !entry) return;
		const [originX, originY] = ORIGINS[shape];
		if (entry.card) {
			const { style: css } = entry.card;
			css.transform = `translateX(${motion.x.get()}px) translateY(${motion.y.get()}px) scale(${motion.scale.get()}) rotate(${motion.rotate.get()}deg)`;
			css.transformOrigin = `${originX * 100}% ${originY * 100}% 0`;
			css.zIndex = String(Math.round(motion.z.get()));
			css.opacity = String(motion.opacity.get());
		}
		if (entry.face) {
			const { style: css } = entry.face;
			css.transform = `perspective(800px) scale(${motion.lift.get()}) rotate(${motion.spin.get()}deg) rotateX(${motion.tiltX.get()}deg) rotateY(${motion.tiltY.get()}deg)`;
			css.transformOrigin = `${motion.grabX.get() * 100}% ${motion.grabY.get() * 100}% 0`;
		}
		if (entry.shade) entry.shade.style.opacity = String(motion.shade.get());
	}

	function motionFor(index: number): Motion {
		let motion = motions.get(index);
		if (motion) return motion;
		const position = Math.max(0, order.indexOf(index));
		// cards start on top of each other and fan out as the first placement runs
		const start = slot(config.still ? Math.min(position, config.visible - 1) : 0, index);
		motion = {
			x: motionValue(start.x),
			y: motionValue(start.y),
			rotate: motionValue(start.rotate),
			scale: motionValue(start.scale),
			tiltX: motionValue(0),
			tiltY: motionValue(0),
			spin: motionValue(0),
			lift: motionValue(1),
			grabX: motionValue(0.5),
			grabY: motionValue(0.5),
			z: motionValue(config.count - position),
			opacity: motionValue(position < config.visible ? 1 : 0),
			shade: motionValue(0)
		};
		motions.set(index, motion);
		const entry = nodesFor(index);
		entry.paint = () => paint(index);
		// motion batches the writes into its own frame loop
		const schedule = () => entry.paint && frameloop.render(entry.paint);
		for (const value of Object.values(motion)) unsubscribe.push(value.on('change', schedule));
		return motion;
	}

	/** Attachment that registers one element of a card and paints it with the card's current motion. */
	const part = (index: number, name: Part) => (element: HTMLDivElement) =>
		untrack(() => {
			const entry = nodesFor(index);
			entry[name] = element;
			motionFor(index);
			paint(index);
			return () => {
				if (entry[name] === element) delete entry[name];
			};
		});

	function spring(kind: SpringKind, extra: ValueAnimationTransition<number> = {}): ValueAnimationTransition<number> {
		if (config.still) return { duration: 0.2, ease: 'easeOut', delay: extra.delay || 0 };
		const [stiffness, damping] = SPRINGS[kind];
		return {
			type: 'spring',
			stiffness: stiffness * config.speed * config.speed,
			damping: damping * config.speed,
			restDelta: 0.01,
			restSpeed: 0.5,
			...extra
		};
	}

	function settleFace(motion: Motion, delay = 0) {
		const transition = spring('face', { delay });
		animate(motion.tiltX, 0, transition);
		animate(motion.tiltY, 0, transition);
		animate(motion.spin, 0, transition);
		animate(motion.lift, 1, transition);
	}

	function place(
		index: number,
		position: number,
		{ delay = 0, lift = 0, kind = 'place', velocity = null, keepZ = false }: PlaceOptions = {}
	) {
		const motion = motionFor(index);
		const shown = Math.min(position, config.visible - 1);
		const target = slot(shown, index);
		if (lift > 0 && shown > 0) {
			// the pile leans towards the card in front while one is being dragged
			const ahead = slot(shown - 1, index);
			target.x = mix(target.x, ahead.x, lift);
			target.y = mix(target.y, ahead.y, lift);
			target.rotate = mix(target.rotate, ahead.rotate, lift);
			target.scale = mix(target.scale, ahead.scale, lift);
		}
		const move = spring(kind, { delay });
		const fade: ValueAnimationTransition<number> = {
			duration: config.still ? 0.2 : 0.35 / config.speed,
			ease: 'easeOut',
			delay
		};
		if (!keepZ) motion.z.set(config.count - position);
		animate(motion.x, target.x, velocity ? { ...move, velocity: velocity[0] } : move);
		animate(motion.y, target.y, velocity ? { ...move, velocity: velocity[1] } : move);
		animate(motion.rotate, target.rotate, move);
		animate(motion.scale, target.scale, move);
		settleFace(motion, delay);
		animate(motion.opacity, position < config.visible ? 1 : 0, fade);
		animate(motion.shade, Math.min(0.6, shown * config.depth * 0.14 * (1 - lift)), fade);
	}

	function placeAll({ stagger = 0, lift = 0, released = -1, velocity = null, kind = 'place' }: PlaceAllOptions = {}) {
		order.forEach((index, position) => {
			const flight = flights.get(index);
			if (flight && !flight.turned) return;
			if (drag?.moved && drag.card === index) return;
			const isReleased = index === released;
			place(index, position, {
				delay: position * stagger,
				lift: position > 0 ? lift : 0,
				kind: flight ? 'tuck' : isReleased ? 'settle' : kind,
				velocity: isReleased ? velocity : null,
				keepZ: !!flight
			});
		});
	}

	function sendToBack(direction: Vector | null, velocity: Vector | null = null) {
		if (order.length < 2) return;
		const top = order[0];
		if (flights.has(top)) return;
		const next = [...order.slice(1), top];
		if (config.still) {
			order = next;
			return;
		}

		let [dx, dy] = direction || EXITS[config.layout] || [Math.cos(noise(top + 9) * 6.283), Math.sin(noise(top + 9) * 6.283)];
		const length = Math.hypot(dx, dy) || 1;
		dx /= length;
		dy /= length;
		const bounds = root?.getBoundingClientRect();
		const width = bounds?.width || 240;
		const height = bounds?.height || 240;
		// far enough to clear the pile along (dx, dy)
		const clearance = Math.min(width / Math.max(Math.abs(dx), 0.01), height / Math.max(Math.abs(dy), 0.01));
		const home = slot(0, top);
		const travel = clearance * 1.12 + 40;
		const out: Vector = [home.x + dx * travel, home.y + dy * travel];

		const motion = motionFor(top);
		const launch = spring('fling');
		const flight = { turned: false };
		flights.set(top, flight);
		motion.z.set(config.count + 1);
		animate(motion.x, out[0], velocity ? { ...launch, velocity: velocity[0] } : launch);
		animate(motion.y, out[1], velocity ? { ...launch, velocity: velocity[1] } : launch);
		settleFace(motion);
		order = next;

		const span = Math.max(Math.hypot(out[0] - motion.x.get(), out[1] - motion.y.get()), 1);
		let landed = false;
		// at the far end the card tucks under the pile
		const turn = () => {
			flight.turned = true;
			const position = order.indexOf(top);
			if (position >= 0) place(top, position, { kind: 'tuck', keepZ: !landed });
		};
		const land = () => {
			landed = true;
			if (flights.get(top) === flight) flights.delete(top);
			const position = order.indexOf(top);
			if (position >= 0) motion.z.set(config.count - position);
		};
		const fallback = setTimeout(() => {
			if (!flight.turned) turn();
			if (!landed) land();
		}, 1500 / config.speed);
		const clearOfPile = () => {
			const mine = nodes.get(top)?.card?.getBoundingClientRect();
			if (!mine) return true;
			for (const [index, entry] of nodes) {
				const other = entry.card;
				if (!other || index === top || flights.has(index) || motionFor(index).opacity.get() < 0.5) continue;
				const box = other.getBoundingClientRect();
				if (mine.left < box.right && mine.right > box.left && mine.top < box.bottom && mine.bottom > box.top) {
					return false;
				}
			}
			return true;
		};
		const watch = () => {
			if (!alive || (flight.turned && landed)) {
				clearTimeout(fallback);
				return;
			}
			const outward = motion.x.getVelocity() * dx + motion.y.getVelocity() * dy;
			const remaining = Math.hypot(out[0] - motion.x.get(), out[1] - motion.y.get());
			if (!flight.turned && (remaining <= span * 0.06 || outward < 0)) turn();
			if (!landed && (clearOfPile() || (flight.turned && outward < 0))) land();
			requestAnimationFrame(watch);
		};
		requestAnimationFrame(watch);
	}

	/** Leans the dragged card into the direction and speed of the pointer. */
	function lean(grab: Drag) {
		if (config.still) return;
		const motion = motionFor(grab.card);
		const offsetX = motion.x.get() - grab.homeX;
		const offsetY = motion.y.get() - grab.homeY;
		const sideways = clamp(grab.vx / LEAN_SPEED, -1, 1) * 0.7 + clamp(offsetX / LEAN_REACH, -1, 1) * 0.3;
		const upward = clamp(-grab.vy / LEAN_SPEED, -1, 1) * 0.7 + clamp(-offsetY / LEAN_REACH, -1, 1) * 0.3;
		const follow = spring('lean');
		animate(motion.tiltY, sideways * config.tilt, follow);
		animate(motion.tiltX, upward * config.tilt, follow);
		animate(motion.spin, clamp(offsetX / LEAN_REACH, -1, 1) * 6, follow);
	}

	function onMove(event: PointerEvent) {
		const grab = drag;
		if (!grab || event.pointerId !== grab.id) return;
		const dx = event.clientX - grab.startX;
		const dy = event.clientY - grab.startY;
		const motion = motionFor(grab.card);
		if (!grab.moved) {
			if (Math.hypot(dx, dy) < CLICK_SLOP) return;
			grab.moved = true;
			motion.x.stop();
			motion.y.stop();
			grab.originX = motion.x.get() - dx;
			grab.originY = motion.y.get() - dy;
			try {
				grab.element.setPointerCapture(grab.id);
			} catch {
				// the pointer is already gone; the window listeners still finish the drag
			}
			dragging = true;
		}
		motion.x.set(grab.originX + dx);
		motion.y.set(grab.originY + dy);
		grab.samples.push([event.clientX, event.clientY, event.timeStamp]);
		if (grab.samples.length > 12) grab.samples.shift();
		[grab.vx, grab.vy] = releaseVelocity(grab.samples, event.timeStamp);
		lean(grab);
		// no events while the pointer rests: let the lean relax
		clearTimeout(grab.idle);
		grab.idle = setTimeout(() => {
			if (drag !== grab) return;
			grab.vx = grab.vy = 0;
			lean(grab);
		}, 70);
		const progress = clamp(Math.hypot(dx, dy) / Math.max(config.threshold, 1), 0, 1);
		if (Math.abs(progress - grab.progress) > 0.02) {
			grab.progress = progress;
			placeAll({ lift: progress * 0.4, kind: 'settle' });
		}
	}

	function onUp(event: PointerEvent) {
		const grab = drag;
		if (!grab || event.pointerId !== grab.id) return;
		drag = null;
		clearTimeout(grab.idle);
		stopListening();
		try {
			grab.element.releasePointerCapture(grab.id);
		} catch {
			// capture was never taken
		}
		if (!grab.moved) {
			if (event.type === 'pointerup' && sendToBackOnClick) sendToBack(null);
			else settleFace(motionFor(grab.card));
			return;
		}
		dragging = false;
		const dx = event.clientX - grab.startX;
		const dy = event.clientY - grab.startY;
		const [vx, vy] = releaseVelocity(grab.samples, event.timeStamp);
		const distance = Math.hypot(dx, dy);
		const pace = Math.hypot(vx, vy);
		const flick = pace > FLICK_SPEED && distance > 16 && vx * dx + vy * dy > 0;
		if (event.type === 'pointerup' && config.count > 1 && (distance > config.threshold || flick)) {
			sendToBack(pace > 300 ? [vx, vy] : [dx, dy], [vx, vy]);
		} else {
			placeAll({ released: grab.card, velocity: [clamp(vx, -3000, 3000), clamp(vy, -3000, 3000)] });
		}
	}

	function stopListening() {
		window.removeEventListener('pointermove', onMove);
		window.removeEventListener('pointerup', onUp);
		window.removeEventListener('pointercancel', onUp);
	}

	function onDown(event: PointerEvent, index: number) {
		if (event.button !== 0 || drag) return;
		if (order[0] !== index || flights.has(index)) return;
		const element = event.currentTarget as HTMLDivElement;
		const motion = motionFor(index);
		const home = slot(0, index);
		const bounds = element.getBoundingClientRect();
		// the card pivots around the point that was grabbed
		motion.grabX.set(clamp((event.clientX - bounds.left) / Math.max(bounds.width, 1), 0, 1));
		motion.grabY.set(clamp((event.clientY - bounds.top) / Math.max(bounds.height, 1), 0, 1));
		if (!config.still) animate(motion.lift, PRESS_SCALE, spring('press'));
		drag = {
			card: index,
			id: event.pointerId,
			element,
			startX: event.clientX,
			startY: event.clientY,
			originX: 0,
			originY: 0,
			homeX: home.x,
			homeY: home.y,
			vx: 0,
			vy: 0,
			idle: 0,
			moved: false,
			progress: 0,
			samples: [[event.clientX, event.clientY, event.timeStamp]]
		};
		if (event.pointerType === 'mouse') event.preventDefault();
		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
		window.addEventListener('pointercancel', onUp);
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.target !== event.currentTarget) return;
		if (['ArrowRight', 'ArrowDown', 'Enter', ' '].includes(event.key)) {
			event.preventDefault();
			sendToBack(null);
		}
	}

	// keep `order` a permutation of the cards when their number changes
	$effect.pre(() => {
		const total = count;
		untrack(() => {
			if (order.length === total && order.every((index) => index < total)) return;
			const next = order.filter((index) => index < total);
			for (let index = 0; index < total; index++) if (!next.includes(index)) next.push(index);
			order = next;
		});
	});

	$effect(() => {
		void [order, shape, visible, spread, depth, speed, count];
		untrack(() => {
			// the first placement fans the cards out one after another
			placeAll({ stagger: placed ? 0 : 0.06 });
			placed = true;
		});
	});

	$effect(() => {
		void shape;
		untrack(() => nodes.forEach((entry) => entry.paint?.()));
	});

	const top = $derived(order[0]);
	let first = true;
	$effect(() => {
		const current = top;
		untrack(() => {
			if (first) first = false;
			else if (current !== undefined) onChange?.(current);
		});
	});

	$effect(() => {
		void order;
		if (!autoplay || count < 2 || dragging || still || (pauseOnHover && hovered)) return;
		const timer = setTimeout(() => sendToBack(null), Math.max(300, autoplayDelay));
		return () => clearTimeout(timer);
	});

	$effect(() => {
		alive = true;
		const query = matchMedia('(prefers-reduced-motion: reduce)');
		still = query.matches;
		const change = (event: MediaQueryListEvent) => (still = event.matches);
		query.addEventListener('change', change);
		return () => {
			alive = false;
			query.removeEventListener('change', change);
			if (drag) clearTimeout(drag.idle);
			stopListening();
			nodes.forEach((entry) => {
				if (entry.paint) cancelFrame(entry.paint);
				entry.paint = undefined;
			});
			unsubscribe.forEach((stop) => stop());
			motions.forEach((motion) => Object.values(motion).forEach((value) => value.stop()));
		};
	});

	const innerRadius = $derived(Math.max(0, radius - frame));
</script>

<!-- the pile is operated from the keyboard (arrows, Enter, Space), so it takes focus as a whole -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	bind:this={root}
	class={['stack', className]}
	{style}
	tabindex="0"
	role="group"
	aria-label="Tumpukan kartu"
	onkeydown={onKeyDown}
	onmouseenter={() => (hovered = true)}
	onmouseleave={() => (hovered = false)}
>
	{#each items as item, index (index)}
		{@const isTop = order[0] === index}
		<div
			{@attach part(index, 'card')}
			class={['card', isTop && 'top']}
			aria-hidden={isTop ? undefined : true}
			style:cursor={isTop ? (dragging ? 'grabbing' : 'grab') : 'default'}
			style:touch-action={isTop ? 'pan-y' : 'auto'}
			onpointerdown={(event) => onDown(event, index)}
		>
			<div
				{@attach part(index, 'face')}
				class="face"
				style:border-radius="{radius}px"
				style:padding="{frame}px"
				style:background-color={frame > 0 ? frameColor : 'transparent'}
				style:box-shadow={shadow ? SHADOW : 'none'}
			>
				<div class="content" style:border-radius="{innerRadius}px">
					{#if item.snippet}
						{@render item.snippet()}
					{:else}
						<img src={item.src} alt="Kartu {index + 1}" draggable="false" />
					{/if}
				</div>
				<div {@attach part(index, 'shade')} class="shade" style:border-radius="{radius}px"></div>
			</div>
		</div>
	{/each}
</div>

<style>
	.stack {
		position: relative;
		width: 100%;
		height: 100%;
		outline: none;
	}
	.card {
		position: absolute;
		inset: 0;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
		will-change: transform;
	}
	.face {
		position: absolute;
		inset: 0;
		overflow: hidden;
		will-change: transform;
	}
	.stack:focus-visible .top .face {
		outline: 2px solid var(--nu-brand-500, #19b378);
		outline-offset: 4px;
	}
	.content {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	/* photos can come from the consumer's own snippets */
	.content :global(img) {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		-webkit-user-drag: none;
	}
	.shade {
		position: absolute;
		inset: 0;
		background: var(--nu-ink, #0a0a0a);
		pointer-events: none;
	}
</style>
