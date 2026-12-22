<script module lang="ts">
	export type DodgeAxis = 'both' | 'x' | 'y';
	export type DodgeWall = 'clamp' | 'bounce';
	export type DodgeFieldState = {
		/** How many times it has darted away. */
		dodges: number;
		/** It has given up running. */
		gave: boolean;
		/** It was clicked and is showing its prize. */
		caught: boolean;
		/** The pointer is close and it is running. */
		fleeing: boolean;
	};

	// share of the radius inside which an approach counts as one dodge
	const COUNT_LINE = 0.55;
	// px around the home spot where the bearing is not updated, so it does not flip on top of it
	const DEAD_ZONE = 6;
	const CAUGHT_HOLD_MS = 760;
	// px kept free at the edge of the field
	const INSET = 12;
	const DEFAULT_TAUNTS = ['Tangkap aku', 'Tidak kena', 'Terlalu lambat', 'Hampir', 'Oke, oke'];

	/** Keeps `offset` inside ±room, either by stopping dead or by folding the overflow back. */
	function bound(offset: number, room: number, wall: DodgeWall) {
		if (wall === 'bounce') {
			if (offset > room) return Math.max(-room, 2 * room - offset);
			if (offset < -room) return Math.min(room, -2 * room - offset);
			return offset;
		}
		return Math.min(room, Math.max(-room, offset));
	}

	/** Unit direction from the pointer to the home spot, limited to the allowed axis. */
	function bearingOf(dx: number, dy: number, distance: number, axis: DodgeAxis) {
		if (axis === 'x') return { x: Math.sign(dx) || 1, y: 0 };
		if (axis === 'y') return { x: 0, y: Math.sign(dy) || 1 };
		return { x: dx / distance, y: dy / distance };
	}
</script>

<script lang="ts">
	import { animate, motionValue } from 'motion';
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		/** What flees; the built-in pill when left out. A function gets the live state. */
		children?: Snippet<[state: DodgeFieldState]> | string | number | null;
		/** Labels of the built-in pill: the first at rest, then one per dodge, the last once it gives up. */
		taunts?: string[];
		/** One line shown under it on touch devices, where nothing dodges. */
		notice?: string;
		/** Tint and text of the built-in pill, and its focus ring. */
		inkColor?: string;
		/** Text colour of the built-in pill once it is caught. */
		contrastColor?: string;
		/** Height of the field in px; its width is the container. */
		fieldHeight?: number;
		/** How far it bolts, in px. */
		reach?: number;
		/** Distance from home at which it starts to react, in px. */
		radius?: number;
		/** Exponent of the reaction curve: 1 drifts away early, 4 only flinches at the last moment. */
		falloff?: number;
		/** Settle time of the dart, in ms. */
		fleeDuration?: number;
		/** Settle time of the glide home, in ms. */
		returnDuration?: number;
		/** Overshoot on the way home: 0.1 a hair, 0.3 a visible wobble. */
		returnBounce?: number;
		axis?: DodgeAxis;
		/** At the edge of the field: stop dead, or fold the overflow back. */
		wall?: DodgeWall;
		/** Dodges before it gives up. */
		patience?: number;
		disabled?: boolean;
		onDodge?: (count: number) => void;
		onRelent?: () => void;
		onCatch?: () => void;
		class?: string;
		style?: string;
	}

	let {
		children,
		taunts = DEFAULT_TAUNTS,
		notice = '',
		inkColor = 'var(--nu-brand-700, #0f8a5b)',
		contrastColor = 'var(--nu-canvas, #ffffff)',
		fieldHeight = 240,
		reach = 72,
		radius = 120,
		falloff = 2,
		fleeDuration = 130,
		returnDuration = 620,
		returnBounce = 0.1,
		axis = 'both',
		wall = 'clamp',
		patience = 4,
		disabled = false,
		onDodge,
		onRelent,
		onCatch,
		class: className,
		style
	}: Props = $props();

	let field = $state<HTMLDivElement>();
	let mover = $state<HTMLDivElement>();
	let reduce = $state(false);
	let fine = $state(true);
	let inside = $state(false);
	let dodges = $state(0);
	let caught = $state(false);

	const gave = $derived(dodges >= Math.max(1, patience));
	const still = $derived(gave || caught || disabled || reduce);
	const fieldState = $derived<DodgeFieldState>({ dodges, gave, caught, fleeing: inside && !still });
	const shown = $derived(
		gave || caught ? taunts.length - 1 : Math.min(dodges, Math.max(0, taunts.length - 2))
	);

	const offsetX = motionValue(0);
	const offsetY = motionValue(0);

	let pointer: { x: number; y: number } | null = null;
	let bearing = { x: 1, y: 0 };
	// one dodge per approach: re-armed once the pointer backs out of the outer ring
	let armed = true;
	let room = { x: 0, y: 0 };
	let frame = 0;
	let hold: ReturnType<typeof setTimeout> | undefined;

	function place() {
		if (mover) mover.style.transform = `translate(${offsetX.get()}px, ${offsetY.get()}px)`;
	}

	function step() {
		frame = 0;
		if (!field) return;
		const rect = field.getBoundingClientRect();
		// a scaled ancestor shrinks the rect but not the offsets we apply
		const zoom = rect.width / (field.offsetWidth || rect.width) || 1;
		const dx = pointer ? (pointer.x - (rect.left + rect.width / 2)) / zoom : Infinity;
		const dy = pointer ? (pointer.y - (rect.top + rect.height / 2)) / zoom : Infinity;
		const distance = Math.hypot(dx, dy);
		const near = distance <= radius;
		if (!near && !inside) return;

		if (!still) {
			if (distance < radius * COUNT_LINE) {
				if (armed) {
					armed = false;
					dodges += 1;
					onDodge?.(dodges);
					if (dodges === Math.max(1, patience)) onRelent?.();
				}
			} else if (distance > radius) {
				armed = true;
			}
		}
		if (Number.isFinite(distance) && distance > DEAD_ZONE) {
			bearing = bearingOf(dx, dy, distance, axis);
		}
		const flee = near && !still ? (1 - distance / radius) ** falloff : 0;
		const x = bound(-bearing.x * flee * reach, room.x, wall);
		const y = bound(-bearing.y * flee * reach, room.y, wall);
		if (reduce) {
			offsetX.jump(0);
			offsetY.jump(0);
		} else {
			const spring =
				flee > 0
					? { type: 'spring' as const, duration: fleeDuration / 1000, bounce: 0 }
					: { type: 'spring' as const, duration: returnDuration / 1000, bounce: returnBounce };
			animate(offsetX, x, spring);
			animate(offsetY, y, spring);
		}
		inside = near;
	}

	function schedule() {
		if (!frame) frame = requestAnimationFrame(step);
	}

	function catchIt() {
		caught = true;
		onCatch?.();
		clearTimeout(hold);
		hold = setTimeout(() => {
			caught = false;
			dodges = 0;
			armed = false;
		}, CAUGHT_HOLD_MS);
	}

	$effect(() => {
		const stops = [offsetX, offsetY].map((value) => value.on('change', place));
		return () => {
			stops.forEach((stop) => stop());
			clearTimeout(hold);
			offsetX.destroy();
			offsetY.destroy();
		};
	});

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	$effect(() => {
		const query = matchMedia('(hover: hover) and (pointer: fine)');
		fine = query.matches;
		const change = () => (fine = query.matches);
		query.addEventListener('change', change);
		return () => query.removeEventListener('change', change);
	});

	// how much room it has before the field's edge
	$effect(() => {
		if (!field || !mover) return;
		const [box, thing] = [field, mover];
		const measure = () => {
			room = {
				x: Math.max(0, (box.clientWidth - thing.offsetWidth) / 2 - INSET),
				y: Math.max(0, (box.clientHeight - thing.offsetHeight) / 2 - INSET)
			};
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(box);
		observer.observe(thing);
		return () => observer.disconnect();
	});

	// follow the pointer, on devices that have one
	$effect(() => {
		if (!fine || disabled) return;
		const onMove = (event: PointerEvent) => {
			if (event.pointerType === 'touch') return;
			pointer = { x: event.clientX, y: event.clientY };
			schedule();
		};
		const onLeave = () => {
			pointer = null;
			schedule();
		};
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('scroll', schedule, { passive: true, capture: true });
		document.addEventListener('pointerleave', onLeave);
		window.addEventListener('blur', onLeave);
		return () => {
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('scroll', schedule, { capture: true });
			document.removeEventListener('pointerleave', onLeave);
			window.removeEventListener('blur', onLeave);
			cancelAnimationFrame(frame);
			frame = 0;
		};
	});

	// going still (given up, caught, disabled) sends it home
	$effect(() => {
		void still;
		untrack(schedule);
	});
</script>

<div
	bind:this={field}
	class={['dodge-field', className]}
	style:--df-ink={inkColor}
	style:--df-contrast={contrastColor}
	style:--df-height="{fieldHeight}px"
	{style}
>
	<!-- clicks bubble up from the focusable child; the field itself needs no key handler -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div
		bind:this={mover}
		class="mover"
		data-fled={inside && !still}
		data-relented={gave}
		data-caught={caught}
		onclick={catchIt}
	>
		{#if typeof children === 'function'}
			{@render children(fieldState)}
		{:else if children != null}
			{children}
		{:else}
			<button type="button" class="pill" aria-label={taunts[0]}>
				<span class="taunts">
					{#each taunts as taunt, i (i)}
						<span class="taunt" data-active={i === shown} aria-hidden="true">{taunt}</span>
					{/each}
				</span>
			</button>
		{/if}
	</div>
	{#if !fine && notice}
		<p class="notice">{notice}</p>
	{/if}
</div>

<style>
	.dodge-field {
		--df-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
		position: relative;
		display: grid;
		place-items: center;
		width: 100%;
		height: var(--df-height);
		font-family: var(--nu-font-sans, inherit);
	}
	.mover {
		display: inline-grid;
		will-change: transform;
	}
	.pill {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 52px;
		margin: 0;
		padding: 0 28px;
		border: 0;
		border-radius: 9999px;
		background: color-mix(in srgb, var(--df-ink) 8%, transparent);
		color: color-mix(in srgb, var(--df-ink) 72%, transparent);
		font: inherit;
		font-size: 18px;
		font-weight: 500;
		line-height: 1;
		letter-spacing: -0.012em;
		cursor: pointer;
		user-select: none;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
		transition:
			transform 160ms var(--df-ease-out),
			background-color 220ms ease,
			color 220ms ease;
	}
	.pill:active {
		transform: scale(0.97);
	}
	.pill:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--df-ink) 60%, transparent);
		outline-offset: 3px;
	}
	@media (hover: hover) and (pointer: fine) {
		.pill:hover {
			color: color-mix(in srgb, var(--df-ink) 90%, transparent);
		}
	}
	[data-relented='true'] .pill,
	[data-relented='true'] .pill:hover {
		color: var(--df-ink);
	}
	[data-caught='true'] .pill,
	[data-caught='true'] .pill:hover {
		background: var(--df-ink);
		color: var(--df-contrast);
	}
	.taunts {
		display: grid;
	}
	.taunt {
		grid-area: 1 / 1;
		white-space: nowrap;
		transition:
			opacity 200ms ease,
			filter 200ms ease;
	}
	.taunt[data-active='false'] {
		opacity: 0;
		filter: blur(2px);
	}
	.notice {
		position: absolute;
		inset-inline: 0;
		bottom: 12px;
		margin: 0;
		color: color-mix(in srgb, var(--df-ink) 55%, transparent);
		font-size: 12px;
		text-align: center;
		pointer-events: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.pill {
			transition:
				background-color 220ms ease,
				color 220ms ease;
		}
		.pill:active {
			transform: none;
		}
		.taunt[data-active='false'] {
			filter: none;
		}
	}
</style>
