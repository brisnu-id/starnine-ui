<script module lang="ts">
	// natural frequency of the handle spring is SETTLE / glide (rad/s)
	const SETTLE = 9.23;
	// handle speed, in % of the track per second, that raises the wake to its full size
	const FULL_SPEED = 320;
	// half-width of the wake in bars at the slowest speed
	const MIN_REACH = 1.5;
	const SUBSTEP = 1 / 240;

	type Spring = { x: number; v: number };

	const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
	const smoothstep = (t: number) => t * t * (3 - 2 * t);
	const toPercent = (value: number, min: number, max: number) =>
		max > min ? ((value - min) / (max - min)) * 100 : 0;

	/** Rounds to the step grid; the last stop may be `max` itself when the grid does not end on it. */
	function snap(value: number, min: number, max: number, step: number) {
		if (!(max > min)) return min;
		if (!(step > 0)) return clamp(value, min, max);
		const lastWhole = min + Math.floor(+((max - min) / step).toFixed(6)) * step;
		const grid = clamp(Math.round((value - min) / step) * step + min, min, lastWhole);
		const nearMax = lastWhole < max && Math.abs(value - max) <= Math.abs(value - grid);
		return +(nearMax ? max : grid).toFixed(6);
	}

	/** One damped-spring step toward `target`; `zeta` 1 is critical damping. */
	function pull(spring: Spring, target: number, omega: number, zeta: number, dt: number) {
		spring.v += (-omega * omega * (spring.x - target) - 2 * zeta * omega * spring.v) * dt;
		spring.x += spring.v * dt;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Makes the slider controlled: it shows this and reports changes through onChange. */
		value?: number;
		/** Starting value when uncontrolled. */
		defaultValue?: number;
		onChange?: (value: number) => void;
		min?: number;
		max?: number;
		/** Snapping grid; a large step moves the handle in notches and the wake pulses per notch. */
		step?: number;
		/** How many bars draw the track. */
		bars?: number;
		/** Full bar height in px, the ceiling of the wake. */
		height?: number;
		/** Bar height at rest in px. */
		restHeight?: number;
		/** Space between bars in px. */
		gap?: number;
		/** Lit bars, up to the value. */
		fillColor?: string;
		/** Unlit bars. */
		trackColor?: string;
		/** Optional tint the raised bars take on by their lift; empty draws no tint layer. */
		crestColor?: string;
		/** How easily speed raises the wake: low needs a flick, high lifts it on a stroll. */
		sensitivity?: number;
		/** Half-width of the wake at full speed, in bars. */
		reach?: number;
		/** How much wider the wake is behind the handle than ahead; 0 is symmetric. */
		skew?: number;
		/** Seconds the handle takes to settle: short hugs the finger, long floats behind it. */
		glide?: number;
		/** Milliseconds of lag on the speed reading: low twitches, high lingers. */
		smoothing?: number;
		showValue?: boolean;
		formatValue?: (value: number) => string;
		disabled?: boolean;
		ariaLabel?: string;
		class?: string;
		style?: string;
	}

	let {
		value,
		defaultValue = 50,
		onChange,
		min = 0,
		max = 100,
		step = 1,
		bars = 32,
		height = 56,
		restHeight = 12,
		gap = 4,
		fillColor = 'var(--nu-brand-500, #19b378)',
		trackColor = 'color-mix(in srgb, var(--nu-ink, #0a0a0a) 10%, transparent)',
		crestColor = '',
		sensitivity = 1,
		reach = 6,
		skew = 0.6,
		glide = 0.3,
		smoothing = 100,
		showValue = false,
		formatValue,
		disabled = false,
		ariaLabel = 'Nilai',
		class: className,
		style
	}: Props = $props();

	let own = $state(untrack(() => defaultValue));
	const current = $derived(clamp(value ?? own, min, max));
	const percent = $derived(toPercent(current, min, max));
	const rest = $derived(Math.min(restHeight, height - 1) / height);
	const format = $derived(formatValue ?? String);
	// the latest value handed out, ahead of `current` while a controlled parent catches up
	let latest = untrack(() => current);
	$effect.pre(() => {
		latest = current;
	});

	let reduce = $state(false);
	let track = $state<HTMLDivElement>();
	let handle = $state<HTMLDivElement>();
	// keyboard moves skip the colour fade
	let instant = $state(false);
	// a pointer press focuses the handle without wanting a ring
	let pointing = $state(false);
	let pointerId: number | null = null;

	// the handle position in % and its smoothed speed; the wake is drawn from these two
	const head: Spring = { x: untrack(() => percent), v: 0 };
	const speed: Spring = { x: 0, v: 0 };

	function pose() {
		const at = (head.x / 100) * (bars - 1);
		const lift = reduce ? 0 : smoothstep(clamp((Math.abs(speed.x) * sensitivity) / FULL_SPEED, 0, 1));
		const direction = Math.sign(speed.x) || 1;
		const half = MIN_REACH + (reach - MIN_REACH) * lift;
		const behind = half * (1 + skew);
		const ahead = half * (1 - 0.5 * skew);
		const lifts = Array.from({ length: bars }, (_, i) => {
			const d = i - at;
			const span = d * direction < 0 ? behind : ahead;
			return Math.abs(d) < span ? lift * Math.cos((Math.PI * d) / (2 * span)) ** 2 : 0;
		});
		return { lit: Math.round(at), lifts };
	}
	let view = $state.raw(untrack(pose));

	let frame = 0;
	let last = 0;

	function tick(now: number) {
		frame = 0;
		const dt = Math.min((now - last) / 1000, 1 / 20);
		last = now;
		if (reduce) {
			[head.x, head.v, speed.x, speed.v] = [percent, 0, 0, 0];
		} else {
			const steps = Math.max(1, Math.ceil(dt / SUBSTEP));
			const omega = SETTLE / glide;
			const lag = 2000 / smoothing;
			for (let i = 0; i < steps; i++) {
				pull(head, percent, omega, 1, dt / steps);
				// the speed reading follows the handle's velocity through a second, slower spring
				pull(speed, head.v, lag, 1.25, dt / steps);
			}
		}
		const moving =
			Math.abs(head.x - percent) > 0.001 ||
			Math.abs(head.v) > 0.01 ||
			Math.abs(speed.x) > 0.01 ||
			Math.abs(speed.v) > 0.1;
		if (!moving) [head.x, head.v, speed.x, speed.v] = [percent, 0, 0, 0];
		view = pose();
		if (moving) frame = requestAnimationFrame(tick);
	}

	function wake() {
		if (frame) return;
		last = performance.now();
		frame = requestAnimationFrame(tick);
	}

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => {
			media.removeEventListener('change', change);
			cancelAnimationFrame(frame);
			frame = 0;
		};
	});

	// a new value, from the user or the parent, sends the handle after it
	$effect(() => {
		void percent;
		untrack(wake);
	});

	// redraw when a prop that shapes the wake changes while everything is at rest
	$effect(() => {
		void [bars, reach, skew, sensitivity, reduce];
		view = untrack(pose);
	});

	function commit(next: number) {
		const clean = snap(next, min, max, step);
		if (clean === latest) return;
		latest = clean;
		if (value === undefined) own = clean;
		onChange?.(clean);
	}

	function commitFromX(x: number) {
		if (!track) return;
		const rect = track.getBoundingClientRect();
		if (!rect.width) return;
		let ratio = clamp((x - rect.left) / rect.width, 0, 1);
		if (getComputedStyle(track).direction === 'rtl') ratio = 1 - ratio;
		commit(min + ratio * (max - min));
	}

	function onPointerDown(event: PointerEvent) {
		if (disabled || pointerId !== null) return;
		pointerId = event.pointerId;
		try {
			track?.setPointerCapture(event.pointerId);
		} catch {
			// a synthetic pointer cannot be captured; the drag still works over the track
		}
		instant = false;
		pointing = true;
		handle?.focus({ preventScroll: true });
		commitFromX(event.clientX);
	}

	function onPointerMove(event: PointerEvent) {
		if (event.pointerId === pointerId) commitFromX(event.clientX);
	}

	function endDrag(event: PointerEvent) {
		if (event.pointerId !== pointerId) return;
		pointerId = null;
		if (track?.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
	}

	function onKeyDown(event: KeyboardEvent) {
		if (disabled) return;
		const jumps: Record<string, number> = {
			ArrowRight: current + step,
			ArrowUp: current + step,
			ArrowLeft: current - step,
			ArrowDown: current - step,
			PageUp: current + step * 10,
			PageDown: current - step * 10,
			Home: min,
			End: max
		};
		if (!(event.key in jumps)) return;
		event.preventDefault();
		pointing = false;
		const next = snap(jumps[event.key], min, max, step);
		// the keyboard moves the handle at once, with no wake
		instant = true;
		[head.x, head.v, speed.x, speed.v] = [toPercent(next, min, max), 0, 0, 0];
		view = pose();
		commit(next);
	}
</script>

<div
	class={['wake-slider', className]}
	data-instant={instant}
	aria-disabled={disabled || undefined}
	style:--ws-fill={fillColor}
	style:--ws-track={trackColor}
	style:--ws-crest={crestColor || fillColor}
	style:--ws-height="{height}px"
	style:--ws-gap="{gap}px"
	{style}
>
	<div
		bind:this={track}
		class="track"
		role="presentation"
		onpointerdown={onPointerDown}
		onpointermove={onPointerMove}
		onpointerup={endDrag}
		onpointercancel={endDrag}
		onlostpointercapture={endDrag}
	>
		{#each view.lifts as lift, i (i)}
			<span
				class="bar"
				data-on={i <= view.lit}
				style:transform="scaleY({rest + lift * (1 - rest)})"
			>
				{#if crestColor}<span class="crest" style:opacity={lift}></span>{/if}
			</span>
		{/each}
		<div
			bind:this={handle}
			class="handle"
			role="slider"
			tabindex={disabled ? -1 : 0}
			aria-label={ariaLabel}
			aria-valuemin={min}
			aria-valuemax={max}
			aria-valuenow={current}
			aria-valuetext={format(current)}
			aria-disabled={disabled || undefined}
			data-pointing={pointing || undefined}
			onkeydown={onKeyDown}
			onblur={() => (pointing = false)}
		></div>
	</div>
	{#if showValue}
		<span class="readout" aria-hidden="true">{format(current)}</span>
	{/if}
</div>

<style>
	.wake-slider {
		display: inline-flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		color: inherit;
		font-family: var(--nu-font-sans, inherit);
	}
	.wake-slider[aria-disabled='true'] {
		pointer-events: none;
		opacity: 0.5;
	}
	.track {
		position: relative;
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--ws-gap);
		height: var(--ws-height);
		min-height: 44px;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-tap-highlight-color: transparent;
		-webkit-touch-callout: none;
	}
	@media (hover: hover) and (pointer: fine) {
		.track {
			cursor: grab;
		}
		.track:active {
			cursor: grabbing;
		}
	}
	.bar {
		position: relative;
		flex: 1;
		min-width: 0;
		height: var(--ws-height);
		border-radius: 9999px;
		background: var(--ws-track);
		transition: background-color 120ms ease;
	}
	.bar[data-on='true'] {
		background: var(--ws-fill);
	}
	[data-instant='true'] .bar {
		transition-duration: 0ms;
	}
	.crest {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background: var(--ws-crest);
		opacity: 0;
	}
	.handle {
		position: absolute;
		inset: 0;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: var(--nu-radius-control, 4px);
		background: transparent;
		cursor: inherit;
		outline: none;
		touch-action: none;
		-webkit-tap-highlight-color: transparent;
	}
	.handle:focus-visible:not([data-pointing]) {
		outline: 2px solid var(--ws-fill);
		outline-offset: 4px;
	}
	.readout {
		min-width: 3ch;
		font-size: 13px;
		text-align: right;
		font-variant-numeric: tabular-nums;
		opacity: 0.6;
	}
</style>
