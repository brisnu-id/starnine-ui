<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type SlideCommitPhase = 'idle' | 'pending' | 'done' | 'error';

	type Sample = [time: number, x: number];

	// px between the track edge and the handle
	const pad = 4;
	// how far the handle squashes when it springs past the start, and the px that reach it
	const squashMax = 0.08;
	const squashRange = 110;
	// handle scale while the mouse is over it
	const hoverScale = 1.03;
	// a pending state shows for at least this long (ms), so it never just flashes
	const minPending = 300;
	const easeOut: [number, number, number, number] = [0.23, 1, 0.32, 1];
	const shakeKeys = [0, -5, 5, -3, 3, -1, 0];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const isThenable = (value: unknown): value is PromiseLike<unknown> =>
		typeof (value as { then?: unknown } | null)?.then === 'function';

	/** Ink or white, whichever reads better on the given hex colour. */
	const onColor = (hex: string) => {
		const raw = hex.replace('#', '');
		const full = raw.length === 3 ? [...raw].map((char) => char + char).join('') : raw.slice(0, 6);
		const rgb = parseInt(full, 16);
		if (Number.isNaN(rgb)) return '#ffffff';
		const luma = (((rgb >> 16) & 255) * 299 + ((rgb >> 8) & 255) * 587 + (rgb & 255) * 114) / 1000;
		return luma >= 128 ? '#0a0a0a' : '#ffffff';
	};
	const velocityOf = (samples: Sample[]) => {
		if (samples.length < 2) return 0;
		const [[t0, x0], [t1, x1]] = [samples[0], samples[samples.length - 1]];
		return ((x1 - x0) / Math.max(1, t1 - t0)) * 1000;
	};
</script>

<script lang="ts">
	import { animate, cancelFrame, frame, motionValue } from 'motion';
	import { untrack } from 'svelte';

	interface Props {
		/** Text on the track. */
		label?: Snippet | string | number | null;
		doneLabel?: Snippet | string | number | null;
		errorLabel?: Snippet | string | number | null;
		/** Runs on commit. Return a promise to show the pending state until it settles. */
		onConfirm?: () => void | Promise<unknown>;
		onDone?: () => void;
		onError?: (reason: unknown) => void;
		trackColor?: string;
		handleColor?: string;
		/** Hex colour: it also picks the text colour on top of it. */
		successColor?: string;
		/** Hex colour: it also picks the text colour on top of it. */
		dangerColor?: string;
		/** Size in px. */
		width?: number;
		height?: number;
		/** Corner radius in px, capped at half the height. */
		radius?: number;
		/** Spring speed, 0 to 100. */
		speed?: number;
		/** Overshoot when a released handle springs back, 0 to 0.5. */
		returnBounce?: number;
		/** How much the track dips when the commit lands, 0 to switch off. */
		landingDip?: number;
		/** How long the done state stays, in ms; 0 keeps it. */
		holdMs?: number;
		disabled?: boolean;
		/** Replaces the arrow on the handle. */
		icon?: Snippet | string | number | null;
		class?: string;
	}

	let {
		label = 'Geser untuk bayar',
		doneLabel = 'Lunas',
		errorLabel = 'Pembayaran gagal',
		onConfirm,
		onDone,
		onError,
		trackColor = '#0a0a0a',
		handleColor = '#ffffff',
		successColor = '#19b378',
		dangerColor = '#e5484d',
		width = 280,
		height = 56,
		radius = 28,
		speed = 50,
		returnBounce = 0.38,
		landingDip = 0.026,
		holdMs = 1500,
		disabled = false,
		icon,
		class: className
	}: Props = $props();

	let reduce = $state(false);
	let phase = $state<SlideCommitPhase>('idle');
	let held = $state(false);
	let hot = $state(false);
	let percent = $state(0);

	let track: HTMLDivElement;
	let hint: HTMLSpanElement;
	let capsule: HTMLDivElement;
	let content: HTMLDivElement;
	let arrow: HTMLSpanElement;
	let spinner: HTMLSpanElement;

	let grip: { pointerId: number; grab: number; moved: boolean; samples: Sample[] } | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let homeTimer: ReturnType<typeof setTimeout> | undefined;
	// bumped on every commit and on destroy, so a late promise cannot act on a newer state
	let run = 0;

	const handle = $derived(height - pad * 2);
	const inner = $derived(width - pad * 2);
	const travel = $derived(Math.max(1, inner - handle));
	const cornerRadius = $derived(clamp(radius, 0, height / 2));
	const handleRadius = $derived(Math.max(0, cornerRadius - pad));
	const stiffness = $derived(260 + (clamp(speed, 0, 100) / 100) * 640);
	const critical = $derived(2 * Math.sqrt(stiffness * 0.9));
	const commitSpring = $derived({
		type: 'spring' as const,
		stiffness,
		damping: critical,
		mass: 0.9
	});
	const homeSpring = $derived({
		...commitSpring,
		damping: critical * (1 - clamp(returnBounce, 0, 0.5))
	});
	const fontSize = $derived(clamp(Math.round(height * 0.25), 13, 17));
	const iconSize = $derived(Math.round(handle * 0.42));
	const labelText = $derived(typeof label === 'string' ? label : 'Geser untuk konfirmasi');

	// x: handle offset in px, anchor: where the fill stays while the handle returns,
	// shown: arrow visibility, spin: spinner visibility, pulse/shake: track dip and shake
	const x = motionValue(0);
	const anchor = motionValue(0);
	const shown = motionValue(1);
	const spin = motionValue(0);
	const pulse = motionValue(1);
	const shake = motionValue(0);
	const swell = motionValue(1);
	const values = [x, anchor, shown, spin, pulse, shake, swell];

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	// every change of a motion value, and of the geometry, redraws the handle
	$effect(() => {
		void [width, height, radius];
		const stops = values.map((value) => value.on('change', () => frame.render(paint, false, true)));
		untrack(paint);
		return () => {
			stops.forEach((stop) => stop());
			cancelFrame(paint);
		};
	});

	$effect(() => {
		const target = hot && !held && phase === 'idle' && !reduce ? hoverScale : 1;
		const controls = animate(swell, target, { duration: 0.16, ease: easeOut });
		return () => controls.stop();
	});

	$effect(() => () => {
		clearTimeout(timer);
		clearTimeout(homeTimer);
		run += 1;
		values.forEach((value) => value.destroy());
	});

	function paint() {
		const at = clamp(x.get(), 0, travel);
		// the fill reaches from the start to the handle's far edge, or to the anchor while that is further
		const edge = at + handle + clamp(anchor.get() - at, 0, travel);
		const squash = 1 - Math.min(squashMax, Math.max(0, -x.get()) / squashRange);
		const grow = swell.get();

		track.style.transform = `translateX(${shake.get()}px) scale(${pulse.get()})`;
		hint.style.opacity = String(clamp(1 - at / (travel * 0.55), 0, 1));
		capsule.style.clipPath = `inset(0 ${inner - edge}px 0 0 round ${handleRadius}px)`;
		capsule.style.transform = `scale(${squash * grow}, ${grow / squash})`;
		capsule.style.transformOrigin = `${at}px 50%`;
		content.style.transform = `translateX(${(at + edge) / 2 - inner / 2}px)`;
		arrow.style.opacity = String(
			shown.get() * clamp(1 - (at - travel * 0.55) / (travel * 0.4), 0, 1)
		);
		spinner.style.opacity = String(spin.get());

		const next = Math.round((at / travel) * 100);
		if (next !== percent) percent = next;
	}

	function goHome(velocity: number) {
		if (reduce) animate(x, 0, { duration: 0.2, ease: easeOut });
		else animate(x, 0, { ...homeSpring, velocity: Math.min(0, velocity) });
	}

	function settle() {
		phase = 'idle';
		animate(shown, 1, { duration: 0.2, delay: 0.12 });
		if (reduce) anchor.set(0);
		else animate(anchor, 0, { type: 'spring', duration: 0.3, bounce: 0 });
	}

	function resolve(viaKey: boolean) {
		phase = 'done';
		anchor.set(x.get());
		animate(spin, 0, { duration: 0.12 });
		if (reduce) {
			x.set(0);
		} else {
			animate(x, 0, commitSpring);
			if (!viaKey && landingDip > 0) {
				animate(pulse, [1, 1 - landingDip, 1], {
					duration: 0.46,
					times: [0, 0.62, 1],
					ease: easeOut,
					delay: 0.1
				});
			}
		}
		onDone?.();
		if (holdMs > 0) timer = setTimeout(settle, holdMs);
	}

	function reject(reason: unknown) {
		phase = 'error';
		onError?.(reason);
		animate(spin, 0, { duration: 0.12 });
		animate(shown, 1, { duration: 0.2, delay: 0.12 });
		if (reduce) {
			goHome(0);
		} else {
			animate(shake, shakeKeys, { duration: 0.45, ease: easeOut });
			homeTimer = setTimeout(() => {
				if (!grip) goHome(0);
			}, 300);
		}
		timer = setTimeout(() => (phase = 'idle'), Math.max(holdMs, 1500));
	}

	function commit(viaKey: boolean) {
		clearTimeout(timer);
		const id = ++run;
		x.set(travel);
		let outcome: unknown;
		try {
			outcome = onConfirm?.();
		} catch (reason) {
			return reject(reason);
		}
		if (!isThenable(outcome)) {
			animate(shown, 0, { duration: 0.12 });
			return resolve(viaKey);
		}
		phase = 'pending';
		animate(shown, 0, { duration: 0.2 });
		animate(spin, 1, { duration: 0.2 });
		const started = performance.now();
		const later = (fn: () => void) =>
			setTimeout(
				() => {
					if (id === run) fn();
				},
				Math.max(0, minPending - (performance.now() - started))
			);
		outcome.then(
			() => later(() => resolve(viaKey)),
			(reason) => later(() => reject(reason))
		);
	}

	// pointer position along the track, undoing any CSS scale on it
	function localX(clientX: number) {
		const rect = track.getBoundingClientRect();
		return (clientX - rect.left) / (rect.width / width || 1);
	}

	function press(event: PointerEvent) {
		if (disabled || grip || phase === 'pending' || phase === 'done' || event.button !== 0) return;
		x.stop();
		grip = {
			pointerId: event.pointerId,
			grab: localX(event.clientX) - x.get(),
			moved: false,
			samples: []
		};
		held = true;
		try {
			track.setPointerCapture(event.pointerId);
		} catch {
			// synthetic events have no active pointer to capture
		}
	}

	function drag(event: PointerEvent) {
		if (!grip || grip.pointerId !== event.pointerId) return;
		const next = clamp(localX(event.clientX) - grip.grab, 0, travel);
		if (Math.abs(next - x.get()) > 0.5) grip.moved = true;
		grip.samples.push([event.timeStamp, next]);
		if (grip.samples.length > 4) grip.samples.shift();
		x.set(next);
	}

	function release(pointerId: number) {
		if (!grip || grip.pointerId !== pointerId) return;
		const { moved, samples } = grip;
		grip = null;
		held = false;
		if (track.hasPointerCapture(pointerId)) track.releasePointerCapture(pointerId);
		if (x.get() >= travel) commit(false);
		else if (moved) goHome(velocityOf(samples));
	}

	function keydown(event: KeyboardEvent) {
		if (disabled || phase === 'pending' || phase === 'done') return;
		const step = travel / 10;
		if (event.key === 'End') {
			event.preventDefault();
			commit(true);
		} else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
			event.preventDefault();
			const next = Math.min(travel, x.get() + step);
			x.set(next);
			if (next >= travel) commit(true);
		} else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
			event.preventDefault();
			x.set(Math.max(0, x.get() - step));
		} else if (event.key === 'Home' || event.key === 'Escape') {
			event.preventDefault();
			if (grip) release(grip.pointerId);
			else x.set(0);
		}
	}
</script>

{#snippet text(value: Snippet | string | number | null | undefined)}
	{#if typeof value === 'function'}
		{@render value()}
	{:else}
		{value ?? ''}
	{/if}
{/snippet}

<div
	class={['slide-commit', className]}
	data-phase={phase}
	data-held={held || undefined}
	data-disabled={disabled || undefined}
	style:width="{width}px"
	style:height="{height}px"
	style:--sc-track={trackColor}
	style:--sc-ink={handleColor}
	style:--sc-ok={successColor}
	style:--sc-no={dangerColor}
	style:--sc-on-ink={onColor(handleColor)}
	style:--sc-on-ok={onColor(successColor)}
	style:--sc-on-no={onColor(dangerColor)}
	style:--sc-radius="{cornerRadius}px"
	style:--sc-handle-radius="{handleRadius}px"
	style:--sc-pad="{pad}px"
	style:--sc-inner="{inner}px"
	style:--sc-handle="{handle}px"
	style:--sc-font="{fontSize}px"
>
	<div
		bind:this={track}
		class="track"
		role="presentation"
		onpointerdown={press}
		onpointermove={drag}
		onpointerup={(event) => release(event.pointerId)}
		onpointercancel={(event) => release(event.pointerId)}
		onlostpointercapture={(event) => release(event.pointerId)}
	>
		<span bind:this={hint} class="hint" aria-hidden="true">
			<span class="idle">{@render text(label)}</span>
			<span class="failed">{@render text(errorLabel)}</span>
		</span>
		<div
			bind:this={capsule}
			class="capsule"
			role="slider"
			tabindex={disabled ? -1 : 0}
			aria-label={labelText}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={percent}
			aria-valuetext="{labelText}, {percent}%"
			aria-busy={phase === 'pending' || undefined}
			aria-disabled={disabled || undefined}
			onpointerenter={(event) => {
				if (event.pointerType === 'mouse' && matchMedia('(hover: hover) and (pointer: fine)').matches)
					hot = true;
			}}
			onpointerleave={() => (hot = false)}
			onkeydown={keydown}
		>
			<div bind:this={content} class="content">
				<span bind:this={arrow} class="layer arrow" aria-hidden="true">
					{#if icon != null}
						{@render text(icon)}
					{:else}
						<svg
							width={iconSize}
							height={iconSize}
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path d="M18.5 12H5M13 18s6-4.419 6-6-6-6-6-6" />
						</svg>
					{/if}
				</span>
				<span bind:this={spinner} class="layer working" aria-hidden="true">
					<svg class="spinner" width={iconSize} height={iconSize} viewBox="0 0 24 24">
						<circle
							cx="12"
							cy="12"
							r="9"
							fill="none"
							stroke="currentColor"
							stroke-width="2.4"
							stroke-opacity="0.25"
						></circle>
						<path
							d="M12 3a9 9 0 0 1 9 9"
							fill="none"
							stroke="currentColor"
							stroke-width="2.4"
							stroke-linecap="round"
						></path>
					</svg>
				</span>
				<span class="layer done" aria-hidden="true">
					<svg
						width={Math.round(handle * 0.38)}
						height={Math.round(handle * 0.38)}
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2.5"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M5 14l3.5 3.5L19 6.5" />
					</svg>
					{@render text(doneLabel)}
				</span>
			</div>
		</div>
		<span class="sr-only" aria-live="polite">
			{#if phase === 'pending'}
				Memproses
			{:else if phase === 'done'}
				{@render text(doneLabel)}
			{:else if phase === 'error'}
				{@render text(errorLabel)}
			{/if}
		</span>
	</div>
</div>

<style>
	.slide-commit {
		position: relative;
		display: inline-block;
		vertical-align: middle;
		font-family: var(--nu-font-sans, inherit);
	}
	.slide-commit[data-disabled] {
		pointer-events: none;
		opacity: 0.55;
	}
	.track {
		position: relative;
		width: 100%;
		height: 100%;
		border-radius: var(--sc-radius);
		background: var(--sc-track);
		cursor: grab;
		user-select: none;
		touch-action: none;
		-webkit-touch-callout: none;
		-webkit-tap-highlight-color: transparent;
	}
	[data-held] .track {
		cursor: grabbing;
	}
	:is([data-phase='pending'], [data-phase='done']) .track {
		cursor: default;
	}
	.hint {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		font-size: var(--sc-font);
		font-weight: 500;
		letter-spacing: -0.006em;
		line-height: 1;
		white-space: nowrap;
		pointer-events: none;
	}
	.idle,
	.failed {
		grid-area: 1 / 1;
		transition:
			opacity 200ms ease,
			filter 200ms ease;
	}
	.idle {
		color: color-mix(in srgb, var(--sc-ink) 45%, transparent);
	}
	.failed {
		color: var(--sc-no);
		opacity: 0;
		filter: blur(2px);
	}
	[data-phase='error'] .idle {
		opacity: 0;
		filter: blur(2px);
	}
	[data-phase='error'] .failed {
		opacity: 1;
		filter: none;
	}
	.capsule {
		position: absolute;
		top: var(--sc-pad);
		left: var(--sc-pad);
		width: var(--sc-inner);
		height: calc(100% - var(--sc-pad) * 2);
		background: var(--sc-ink);
		color: var(--sc-on-ink);
		outline: none;
		/* the handle before the script takes over (server render) */
		clip-path: inset(0 calc(var(--sc-inner) - var(--sc-handle)) 0 0 round var(--sc-handle-radius));
		transition:
			background-color 200ms ease,
			color 200ms ease;
	}
	[data-phase='done'] .capsule {
		background: var(--sc-ok);
		color: var(--sc-on-ok);
	}
	[data-phase='error'] .capsule {
		background: var(--sc-no);
		color: var(--sc-on-no);
	}
	.capsule:focus-visible {
		box-shadow: inset 0 0 0 2px var(--sc-track);
	}
	.content {
		position: absolute;
		inset: 0;
		transform: translateX(calc((var(--sc-handle) - var(--sc-inner)) / 2));
	}
	.layer {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		font-size: var(--sc-font);
		font-weight: 600;
		letter-spacing: -0.006em;
		line-height: 1;
		white-space: nowrap;
		pointer-events: none;
	}
	.layer :global(svg) {
		display: block;
	}
	.arrow,
	.working {
		transition: filter 200ms ease;
	}
	[data-phase='pending'] .arrow {
		filter: blur(2px);
	}
	.working {
		opacity: 0;
		filter: blur(2px);
	}
	[data-phase='pending'] .working {
		filter: none;
	}
	.done {
		opacity: 0;
		transform: scale(0.95);
		transition:
			opacity 200ms cubic-bezier(0.23, 1, 0.32, 1),
			transform 200ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	[data-phase='done'] .done {
		opacity: 1;
		transform: none;
	}
	.spinner {
		animation: spin 1s linear infinite;
		animation-play-state: paused;
	}
	[data-phase='pending'] .spinner {
		animation-play-state: running;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@keyframes breathe {
		50% {
			opacity: 0.4;
		}
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@media (prefers-reduced-motion: reduce) {
		.done {
			transform: none;
		}
		.spinner {
			animation-name: breathe;
			animation-duration: 1.4s;
			animation-timing-function: ease-in-out;
		}
	}
</style>
