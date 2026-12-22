<script module lang="ts">
	export type BounceCardImage = string | { src: string; alt?: string };

	type Slot = { x: number; y: number; rotate: number };
	type Channel = 'x' | 'y' | 'rotate' | 'scale';
	type Body = { pos: Record<Channel, number>; vel: Record<Channel, number>; born: number };

	const CHANNELS: Channel[] = ['x', 'y', 'rotate', 'scale'];
	// every card leans by a different share of `rotation`, like a loose pile
	const LEAN = [1, 0.5, -0.3, -1, 0.2, 0.75, -0.6, 0.35, -0.85, 0.1];
	const POP_STIFFNESS = 170;
	const MOVE_STIFFNESS = 210;
	const TICK = 1 / 240;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Reads "rotate(5deg) translate(-150px, 10px)" into a slot. */
	function parseSlot(css: string | undefined): Slot | null {
		if (typeof css !== 'string') return null;
		const rotate = css.match(/rotate\(\s*(-?[\d.]+)deg\s*\)/);
		const translate = css.match(/translate\(\s*(-?[\d.]+)px(?:\s*,\s*(-?[\d.]+)px)?\s*\)/);
		return {
			x: translate ? Number(translate[1]) : 0,
			y: translate?.[2] ? Number(translate[2]) : 0,
			rotate: rotate ? Number(rotate[1]) : 0
		};
	}

	const toCard = (image: BounceCardImage) =>
		typeof image === 'string' ? { src: image, alt: '' } : { src: image?.src, alt: image?.alt ?? '' };
</script>

<script lang="ts">
	interface Props {
		/** Photos for the cards, from left to right. */
		images?: BounceCardImage[];
		/** Width of the container, in px. */
		containerWidth?: number;
		/** Height of the container, in px. */
		containerHeight?: number;
		/** Width and height of each card, in px. */
		cardSize?: number;
		/** Horizontal distance between cards, in px. */
		spread?: number;
		/** Largest tilt, in degrees. */
		rotation?: number;
		/** Drops the outer cards by this many px so the fan curves; negative curves it up. */
		arc?: number;
		/** Seconds before the first card pops in. */
		animationDelay?: number;
		/** Seconds between cards popping in. */
		animationStagger?: number;
		/** How far cards overshoot as they pop in, 0 to 1. */
		bounciness?: number;
		/** Spread the cards apart around the hovered one. */
		enableHover?: boolean;
		/** How far the other cards slide away from the hovered one, in px. */
		pushDistance?: number;
		/** Scale of the hovered card. */
		hoverScale?: number;
		/** In px. */
		borderWidth?: number;
		borderColor?: string;
		/** Corner radius of the cards, in px. */
		radius?: number;
		shadow?: boolean;
		/** Custom slots such as "rotate(5deg) translate(-150px)"; overrides spread, rotation and arc. */
		transformStyles?: string[];
		/** Makes the cards focusable buttons. */
		onCardClick?: (index: number) => void;
		class?: string;
		style?: string;
	}

	let {
		images = [],
		containerWidth = 400,
		containerHeight = 400,
		cardSize = 200,
		spread = 85,
		rotation = 10,
		arc = 0,
		animationDelay = 0.5,
		animationStagger = 0.06,
		bounciness = 0.6,
		enableHover = true,
		pushDistance = 160,
		hoverScale = 1.06,
		borderWidth = 5,
		borderColor = '#ffffff',
		radius = 25,
		shadow = true,
		transformStyles,
		onCardClick,
		class: className,
		style
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let cardNodes: (HTMLDivElement | null)[] = $state([]);
	let hovered = $state(-1);
	let wake: (() => void) | undefined;

	const cards = $derived(images.map(toCard));
	const size = $derived(Math.max(10, cardSize));
	const clickable = $derived(typeof onCardClick === 'function');
	const lifted = $derived(enableHover ? hovered : -1);

	const slots = $derived.by(() => {
		const middle = (cards.length - 1) / 2;
		const reach = Math.max(1, middle);
		return cards.map((_, i): Slot => {
			const custom = parseSlot(transformStyles?.[i]);
			if (custom) return custom;
			const offset = i - middle;
			return {
				x: offset * spread,
				y: arc * (offset / reach) ** 2,
				rotate: rotation * LEAN[i % LEAN.length]
			};
		});
	});

	const rootStyle = $derived(
		[
			`width: ${containerWidth}px`,
			`height: ${containerHeight}px`,
			`--bc-size: ${size}px`,
			`--bc-border: ${Math.max(0, borderWidth)}px`,
			`--bc-border-color: ${borderColor}`,
			`--bc-radius: ${Math.max(0, radius)}px`,
			`--bc-shadow: ${shadow ? '0 1px 2px rgb(10 10 10 / 0.12), 0 10px 28px -6px rgb(10 10 10 / 0.32)' : 'none'}`,
			`--bc-shadow-active: ${shadow ? '0 2px 4px rgb(10 10 10 / 0.14), 0 22px 44px -10px rgb(10 10 10 / 0.42)' : 'none'}`,
			style
		]
			.filter(Boolean)
			.join('; ')
	);

	$effect(() => {
		const host = root;
		if (!host) return;

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const bodies: Body[] = [];
		let clock = 0;
		let frame = 0;
		let last = performance.now();
		let alive = true;

		const bodyFor = (i: number): Body => {
			if (!bodies[i]) {
				const { x, y, rotate } = slots[i] ?? { x: 0, y: 0, rotate: 0 };
				const zero = { x: 0, y: 0, rotate: 0, scale: 0 };
				bodies[i] = { pos: { x, y, rotate, scale: still ? 1 : 0 }, vel: zero, born: clock };
			}
			return bodies[i];
		};

		const tick = (now: number) => {
			frame = 0;
			if (!alive) return;
			const elapsed = Math.max(0, now - last) / 1000;
			last = now;
			// a stalled frame must not skew the delays, but the springs stay stable with a capped step
			clock += elapsed;
			const dt = clamp(elapsed, TICK, 1 / 30);

			const steps = Math.ceil(dt / TICK);
			const h = dt / steps;
			const popDamping = 2 * (1 - 0.85 * clamp(bounciness, 0, 1)) * Math.sqrt(POP_STIFFNESS);
			const moveDamping = 2 * (still ? 1 : 0.72) * Math.sqrt(MOVE_STIFFNESS);
			const scaleHover = clamp(hoverScale, 0.5, 2);
			let unrest = 0;

			slots.forEach((slot, i) => {
				const node = cardNodes[i];
				if (!node) {
					// the node binds a moment after the first frame; keep looping briefly until it does
					if (clock < 1) unrest += 1;
					return;
				}
				const body = bodyFor(i);
				const appeared = still || clock - body.born >= Math.max(0, animationDelay) + i * Math.max(0, animationStagger);
				const goal: Record<Channel, number> = { ...slot, scale: appeared ? 1 : 0 };
				if (lifted >= 0 && appeared) {
					if (i === lifted) {
						goal.y = slot.y - size * 0.04;
						goal.rotate = 0;
						goal.scale = scaleHover;
					} else goal.x = slot.x + Math.sign(i - lifted) * pushDistance;
				}

				for (const channel of CHANNELS) {
					const pop = channel === 'scale';
					if (pop && still) {
						body.pos.scale = goal.scale;
						body.vel.scale = 0;
					} else {
						const [k, c] = pop ? [POP_STIFFNESS, popDamping] : [MOVE_STIFFNESS, moveDamping];
						for (let n = 0; n < steps; n++) {
							body.vel[channel] += ((goal[channel] - body.pos[channel]) * k - body.vel[channel] * c) * h;
							body.pos[channel] += body.vel[channel] * h;
						}
					}
					unrest += (Math.abs(body.vel[channel]) + Math.abs(goal[channel] - body.pos[channel])) * (pop ? 100 : 1);
				}
				if (!appeared) unrest += 1;

				const { x, y, rotate, scale } = body.pos;
				node.style.transform = `translate(-50%, -50%) translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${rotate.toFixed(3)}deg) scale(${Math.max(0, scale).toFixed(4)})`;
			});

			if (unrest > 0.02) frame = requestAnimationFrame(tick);
		};

		wake = () => {
			if (frame || !alive) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};

		// the card under the pointer by column, with a little hysteresis so neighbours do not flicker
		const cardAt = (event: MouseEvent) => {
			const rect = host.getBoundingClientRect();
			const px = event.clientX - rect.left - rect.width / 2;
			const py = event.clientY - rect.top - rect.height / 2;
			let best = -1;
			let gap = Infinity;
			slots.forEach((slot, i) => {
				const away = Math.abs(px - slot.x);
				if (away < gap) [best, gap] = [i, away];
			});
			if (best < 0) return -1;
			const reach = size / 2 + 12;
			if (Math.abs(py - slots[best].y) > reach || gap > reach) return -1;
			const current = slots[hovered];
			if (current && hovered !== best && Math.abs(px - current.x) - gap < 6) return hovered;
			return best;
		};

		const hover = (event: PointerEvent) => {
			const next = cardAt(event);
			if (next !== hovered) hovered = next;
		};
		const clear = () => (hovered = -1);
		const press = (index: number) => {
			if (!still) bodyFor(index).vel.scale -= 2.2;
			wake?.();
			onCardClick?.(index);
		};
		const click = (event: MouseEvent) => {
			const index = cardAt(event);
			if (index >= 0) press(index);
		};
		const focus = (event: FocusEvent) => {
			const index = cardNodes.indexOf(event.target as HTMLDivElement);
			if (index >= 0) hovered = index;
		};
		const key = (event: KeyboardEvent) => {
			if (event.key !== 'Enter' && event.key !== ' ') return;
			const index = cardNodes.indexOf(event.target as HTMLDivElement);
			if (index < 0 || !clickable) return;
			event.preventDefault();
			press(index);
		};

		host.addEventListener('pointermove', hover);
		host.addEventListener('pointerdown', hover);
		host.addEventListener('pointerleave', clear);
		host.addEventListener('click', click);
		host.addEventListener('focusin', focus);
		host.addEventListener('focusout', clear);
		host.addEventListener('keydown', key);
		wake();

		return () => {
			alive = false;
			wake = undefined;
			cancelAnimationFrame(frame);
			host.removeEventListener('pointermove', hover);
			host.removeEventListener('pointerdown', hover);
			host.removeEventListener('pointerleave', clear);
			host.removeEventListener('click', click);
			host.removeEventListener('focusin', focus);
			host.removeEventListener('focusout', clear);
			host.removeEventListener('keydown', key);
		};
	});

	// restart the loop when anything it reads changes
	$effect(() => {
		void [slots, lifted, size, animationDelay, animationStagger, bounciness, hoverScale, pushDistance];
		wake?.();
	});
</script>

<div bind:this={root} class={['bounce-cards', className]} style={rootStyle}>
	{#each cards as card, i (i)}
		<div
			bind:this={cardNodes[i]}
			class={['card', clickable && 'clickable']}
			data-active={lifted === i || undefined}
			style:z-index={lifted === i ? cards.length + 1 : i + 1}
			{...clickable ? { role: 'button', tabindex: 0, 'aria-label': card.alt || `Kartu ${i + 1}` } : {}}
		>
			{#if card.src}
				<img src={card.src} alt={card.alt} draggable="false" />
			{/if}
		</div>
	{/each}
</div>

<style>
	.bounce-cards {
		position: relative;
		touch-action: pan-y;
		-webkit-tap-highlight-color: transparent;
	}
	.card {
		position: absolute;
		top: 50%;
		left: 50%;
		box-sizing: border-box;
		width: var(--bc-size);
		aspect-ratio: 1;
		overflow: hidden;
		border: var(--bc-border) solid var(--bc-border-color);
		border-radius: var(--bc-radius);
		background: var(--bc-border-color);
		box-shadow: var(--bc-shadow);
		transform: translate(-50%, -50%) scale(0);
		transition: box-shadow 300ms;
		will-change: transform;
	}
	.card[data-active] {
		box-shadow: var(--bc-shadow-active);
	}
	.clickable {
		cursor: pointer;
	}
	.clickable:focus-visible {
		outline: 2px solid var(--bc-border-color);
		outline-offset: 3px;
	}
	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		user-select: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.card {
			transition: none;
		}
	}
</style>
