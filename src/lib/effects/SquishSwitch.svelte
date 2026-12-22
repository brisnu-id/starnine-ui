<script module lang="ts">
	const flowSpring = { stiffness: 320, damping: 40, mass: 0.6 };
	const swellSpring = { stiffness: 520, damping: 34, mass: 0.6 };
	// the thumb never stretches by more than this, whatever its speed
	const maxStretch = 0.4;
	// thumb speed in px/s that reaches the maximum stretch
	const stretchSpeed = 600;
	// pointer travel in px that still counts as a tap
	const tapSlop = { mouse: 4, touch: 8 };
	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
</script>

<script lang="ts">
	import { animate, cancelFrame, frame, motionValue, springValue } from 'motion';
	import { untrack } from 'svelte';

	interface Props {
		/** Controlled state; leave it out and the switch keeps its own. */
		checked?: boolean;
		/** Initial state when uncontrolled. */
		defaultChecked?: boolean;
		/** Called on a tap, a drag past the middle or a key. */
		onChange?: (checked: boolean) => void;
		/** Text beside the switch, wired to it. */
		label?: string;
		disabled?: boolean;
		/** Any CSS colour. */
		trackColor?: string;
		trackOnColor?: string;
		thumbColor?: string;
		thumbOnColor?: string;
		/** Track size in px. */
		width?: number;
		height?: number;
		/** Corner radius in px, capped at half the height. */
		radius?: number;
		/** Spring speed of the thumb, 0 to 100. */
		speed?: number;
		/** How far the thumb stretches while it moves, 0 to 100. */
		stretch?: number;
		/** Scale of the thumb while the mouse is over it. */
		hoverScale?: number;
		/** Colour fade, in ms. */
		colorDuration?: number;
		ariaLabel?: string;
		class?: string;
		id?: string;
	}

	let {
		checked,
		defaultChecked = false,
		onChange,
		label = '',
		disabled = false,
		trackColor = 'rgb(10 10 10 / 0.16)',
		trackOnColor = 'var(--nu-brand-500, #19b378)',
		thumbColor = '#ffffff',
		thumbOnColor = '#ffffff',
		width = 76,
		height = 38,
		radius = 19,
		speed = 50,
		stretch = 36,
		hoverScale = 1.035,
		colorDuration = 320,
		ariaLabel,
		class: className,
		id
	}: Props = $props();

	let reduce = $state(false);
	let held = $state(false);
	let track = $state<HTMLSpanElement>();
	let thumb = $state<HTMLSpanElement>();
	let inner = $state(untrack(() => defaultChecked));

	const on = $derived(checked ?? inner);
	const inset = $derived(Math.max(3, Math.round(height * 0.11)));
	const size = $derived(height - inset * 2);
	const min = $derived(inset);
	const max = $derived(width - inset - size);
	const trackRadius = $derived(Math.min(radius, height / 2));
	const gain = $derived(reduce ? 0 : clamp(stretch, 0, 100) / 100);
	const autoId = $props.id();

	// x is the thumb offset in px; flow is its smoothed speed, swell the hover scale
	const x = motionValue(untrack(() => (on ? max : min)));
	const flow = springValue(0, flowSpring);
	const swell = springValue(1, swellSpring);

	let grip: {
		pointerId: number;
		grab: number;
		moved: boolean;
		startX: number;
		wasOn: boolean;
		side: boolean;
		slop: number;
	} | null = null;
	let skipClick = false;

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	$effect(() => () => [x, flow, swell].forEach((value) => value.destroy()));

	// squash and stretch along the direction of travel
	$effect(() => {
		const node = thumb;
		if (!node) return;
		const paint = () => {
			const along = 1 + Math.min(maxStretch, Math.abs(flow.get()) / stretchSpeed) * gain;
			const grow = swell.get();
			node.style.transform = `translateX(${x.get()}px) scale(${along * grow}, ${grow / along})`;
		};
		const sample = () => {
			const velocity = x.getVelocity();
			flow.set(velocity);
			if (velocity) frame.update(sample);
		};
		const stops = [
			x.on('change', paint),
			x.on('change', () => frame.update(sample, false, true)),
			flow.on('change', paint),
			swell.on('change', paint)
		];
		paint();
		return () => {
			stops.forEach((stop) => stop());
			cancelFrame(sample);
		};
	});

	$effect(() => {
		if (held) return;
		const target = on ? max : min;
		if (reduce) return void x.jump(target);
		const controls = animate(x, target, {
			type: 'spring',
			stiffness: 170 - (50 - clamp(speed, 0, 100)) * 1.1,
			damping: 21.5,
			mass: 0.9,
			restDelta: 0.001,
			restSpeed: 0.01
		});
		return () => controls.stop();
	});

	function commit(next: boolean) {
		if (next === on) return;
		if (checked === undefined) inner = next;
		onChange?.(next);
	}

	// pointer position inside the track, undoing any CSS scale on it
	function localX(clientX: number) {
		if (!track) return 0;
		const rect = track.getBoundingClientRect();
		const scale = rect.width / (track.offsetWidth || rect.width) || 1;
		return (clientX - rect.left) / scale;
	}

	function press(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
		if (disabled || grip || event.button !== 0) return;
		grip = {
			pointerId: event.pointerId,
			grab: localX(event.clientX) - x.get(),
			moved: false,
			startX: event.clientX,
			wasOn: on,
			side: on,
			slop: event.pointerType === 'touch' ? tapSlop.touch : tapSlop.mouse
		};
		try {
			event.currentTarget.setPointerCapture(event.pointerId);
		} catch {
			// synthetic events have no active pointer to capture
		}
		held = true;
	}

	function drag(event: PointerEvent) {
		if (!grip || grip.pointerId !== event.pointerId) return;
		if (!grip.moved && Math.abs(event.clientX - grip.startX) > grip.slop) grip.moved = true;
		if (!grip.moved) return;
		const next = clamp(localX(event.clientX) - grip.grab, min, max);
		x.set(next);
		const side = next > (min + max) / 2;
		if (side !== grip.side) {
			grip.side = side;
			commit(side);
		}
	}

	function release(pointerId: number, button: HTMLButtonElement, cancelled: boolean) {
		if (!grip || grip.pointerId !== pointerId) return;
		const { moved, wasOn } = grip;
		grip = null;
		if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
		if (cancelled) commit(wasOn);
		// a plain tap is toggled by the click that follows; a drag or a cancel must not toggle twice
		if (cancelled || moved) {
			skipClick = true;
			setTimeout(() => (skipClick = false));
		}
		held = false;
	}

	function toggle() {
		if (skipClick) return (skipClick = false);
		if (!disabled) commit(!on);
	}
</script>

<span class={['squish-switch', className]}>
	<button
		id={id ?? autoId}
		type="button"
		role="switch"
		aria-checked={on}
		aria-disabled={disabled || undefined}
		aria-label={ariaLabel}
		data-on={on || undefined}
		data-held={held || undefined}
		style:--ss-w="{width}px"
		style:--ss-h="{height}px"
		style:--ss-inset="{inset}px"
		style:--ss-thumb="{size}px"
		style:--ss-radius="{trackRadius}px"
		style:--ss-thumb-radius="{Math.max(2, trackRadius - inset)}px"
		style:--ss-track={trackColor}
		style:--ss-track-on={trackOnColor}
		style:--ss-thumb-color={thumbColor}
		style:--ss-thumb-on={thumbOnColor}
		style:--ss-fade="{colorDuration}ms"
		onpointerdown={press}
		onpointermove={drag}
		onpointerup={(event) => release(event.pointerId, event.currentTarget, false)}
		onpointercancel={(event) => release(event.pointerId, event.currentTarget, true)}
		onpointerenter={(event) => {
			if (event.pointerType === 'mouse' && !disabled) swell.set(hoverScale);
		}}
		onpointerleave={() => swell.set(1)}
		onkeydown={(event) => {
			if (event.key === 'Escape' && grip) release(grip.pointerId, event.currentTarget, true);
		}}
		onclick={toggle}
	>
		<span bind:this={track} class="track">
			<span bind:this={thumb} class="thumb" aria-hidden="true"></span>
		</span>
	</button>
	{#if label}
		<label for={id ?? autoId}>{label}</label>
	{/if}
</span>

<style>
	.squish-switch {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		font-family: var(--nu-font-sans, inherit);
		font-size: 14px;
		color: var(--nu-ink, #0a0a0a);
	}
	button {
		position: relative;
		display: inline-block;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		outline: none;
		cursor: pointer;
		user-select: none;
		touch-action: pan-y;
		-webkit-tap-highlight-color: transparent;
		-webkit-touch-callout: none;
	}
	/* a larger hit area than the track */
	button::after {
		content: '';
		position: absolute;
		inset: -8px;
	}
	button[data-held] {
		cursor: grabbing;
	}
	button[aria-disabled] {
		cursor: not-allowed;
		opacity: 0.5;
	}
	.track {
		position: relative;
		display: block;
		width: var(--ss-w);
		height: var(--ss-h);
		border-radius: var(--ss-radius);
		background: var(--ss-track);
		transition: background-color var(--ss-fade) ease;
	}
	button:focus-visible .track {
		outline: 2px solid var(--nu-brand-500, #19b378);
		outline-offset: 3px;
	}
	[data-on] .track {
		background: var(--ss-track-on);
	}
	.thumb {
		position: absolute;
		top: var(--ss-inset);
		left: 0;
		width: var(--ss-thumb);
		height: var(--ss-thumb);
		border-radius: var(--ss-thumb-radius);
		background: var(--ss-thumb-color);
		box-shadow: 0 1px 3px rgb(10 10 10 / 0.25);
		transition: background-color var(--ss-fade) ease;
		/* where the thumb sits before the script takes over (server render) */
		transform: translateX(var(--ss-inset));
	}
	[data-on] .thumb {
		background: var(--ss-thumb-on);
		transform: translateX(calc(var(--ss-w) - var(--ss-inset) - var(--ss-thumb)));
	}
	label {
		cursor: pointer;
		user-select: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.track,
		.thumb {
			transition-duration: 1ms;
		}
	}
</style>
