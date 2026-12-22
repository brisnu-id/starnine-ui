<script module lang="ts">
	export type StatusMarkStatus = 'pending' | 'running' | 'done' | 'failed' | 'cancelled';

	const spring = { type: 'spring' as const, duration: 0.3, bounce: 0 };
	const morph = { duration: 0.3, ease: [0.77, 0, 0.175, 1] as [number, number, number, number] };
	const check = 'M7.5 12.25 10.5 15.25 16.75 8.75';
	const cross = 'M8.5 8.5 15.5 15.5M15.5 8.5 8.5 15.5';
	const spoken: Record<StatusMarkStatus, string> = {
		pending: 'Menunggu',
		running: 'Berjalan',
		done: 'Selesai',
		failed: 'Gagal',
		cancelled: 'Dibatalkan'
	};
	// share of each dash period that is drawn while idle
	const idleDash = 0.3;
	const clamp = (value: number) => Math.min(1, Math.max(0, value));
</script>

<script lang="ts">
	import { animate, motionValue } from 'motion';
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		status?: StatusMarkStatus;
		/** 0 to 1 while running; left out, the ring spins instead. */
		progress?: number;
		/** Text next to the mark; struck through when done. */
		label?: Snippet | string | number | null;
		/** Any CSS colour. */
		color?: string;
		doneColor?: string;
		errorColor?: string;
		/** In px. */
		size?: number;
		strokeWidth?: number;
		/** Dashes in the idle ring. */
		dashes?: number;
		/** Label size in px. */
		fontSize?: number;
		/** One turn of the spinner, in ms. */
		spinDuration?: number;
		/** Share of the ring the spinner draws, 0 to 1. */
		arcLength?: number;
		/** Time to draw the check or cross, in ms. */
		drawDuration?: number;
		/** Fill of the disc when done or failed, 0 to 1. */
		fillOpacity?: number;
		/** Strike the label through when done. */
		strike?: boolean;
		/** Extra wait before the strike, in ms. */
		strikeDelay?: number;
		class?: string;
		style?: string;
	}

	let {
		status = 'pending',
		progress,
		label,
		color = 'currentColor',
		doneColor = 'var(--nu-brand-600, #149e69)',
		errorColor = 'var(--nu-danger-text, #b91c1c)',
		size = 20,
		strokeWidth = 2,
		dashes = 8,
		fontSize = 14,
		spinDuration = 1100,
		arcLength = 0.68,
		drawDuration = 240,
		fillOpacity = 0.06,
		strike = true,
		strikeDelay = 60,
		class: className,
		style
	}: Props = $props();

	let reduce = $state(false);
	let ring = $state<SVGCircleElement>();

	const radius = $derived(10 - strokeWidth / 2);
	const circumference = $derived(2 * Math.PI * radius);
	const period = $derived(circumference / Math.max(1, dashes));
	const determinate = $derived(
		status === 'running' && typeof progress === 'number' && Number.isFinite(progress)
	);
	const indeterminate = $derived(status === 'running' && !determinate);
	const solid = $derived(status === 'running' || status === 'done' || status === 'failed');
	const target = $derived(indeterminate ? arcLength : determinate ? clamp(progress!) : 1);
	const text = $derived(
		spoken[status] + (determinate ? `, ${Math.round(clamp(progress!) * 100)}%` : '')
	);
	const labelled = $derived(label !== undefined && label !== null);

	// mode blends the dashed idle ring (0) into one solid arc (1)
	const mode = motionValue(untrack(() => (solid ? 1 : 0)));
	const arc = motionValue(untrack(() => target));
	const travel = motionValue(0);

	function paint() {
		if (!ring) return;
		const blend = mode.get();
		const drawn = arc.get();
		const dash = idleDash * period + (drawn * circumference - idleDash * period) * blend;
		const gap =
			(1 - idleDash) * period + ((1 - drawn) * circumference - (1 - idleDash) * period) * blend;
		ring.setAttribute('stroke-dasharray', `${Math.max(0, dash)} ${Math.max(0, gap)}`);
		ring.setAttribute('stroke-dashoffset', String(travel.get()));
	}

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		const stops = [mode, arc, travel].map((value) => value.on('change', paint));
		return () => {
			media.removeEventListener('change', change);
			stops.forEach((stop) => stop());
			[mode, arc, travel].forEach((value) => value.destroy());
		};
	});

	// repaint when the geometry changes
	$effect(() => {
		void [ring, circumference, period];
		untrack(paint);
	});

	let generation = 0;
	$effect(() => {
		void [status, target, reduce, circumference, period, spinDuration];
		untrack(() => {
			const current = ++generation;
			if (reduce) {
				mode.jump(solid ? 1 : 0);
				arc.jump(target);
				travel.jump(0);
				return;
			}
			if (mode.get() === 0) arc.jump(target);
			animate(mode, solid ? 1 : 0, morph);
			animate(arc, target, spring);
			if (indeterminate) {
				const start = travel.get();
				animate(travel, [start, start - circumference], {
					duration: spinDuration / 1000,
					ease: 'linear',
					repeat: Infinity
				});
				return;
			}
			// settle on a whole dash so the ring does not jump when the offset resets
			const unit = determinate ? circumference : period;
			animate(travel, Math.floor(travel.get() / unit) * unit, spring).then(() => {
				if (generation === current) travel.jump(0);
			});
		});
	});
</script>

<span
	class={['status-mark', className]}
	data-status={status}
	data-indeterminate={indeterminate || undefined}
	data-strike={strike || undefined}
	style:--sm-size="{size}px"
	style:--sm-stroke={strokeWidth}
	style:--sm-color={color}
	style:--sm-done={doneColor}
	style:--sm-error={errorColor}
	style:--sm-fill={fillOpacity}
	style:--sm-font="{fontSize}px"
	style:--sm-draw="{drawDuration}ms"
	style:--sm-strike-delay="{120 + strikeDelay}ms"
	{style}
>
	<svg
		viewBox="0 0 24 24"
		width={size}
		height={size}
		role={labelled ? undefined : 'img'}
		aria-label={labelled ? undefined : text}
		aria-hidden={labelled || undefined}
	>
		<circle class="disc" cx="12" cy="12" r={radius} transform="rotate(-90 12 12)"></circle>
		<circle
			bind:this={ring}
			class="ring"
			cx="12"
			cy="12"
			r={radius}
			transform="rotate(-90 12 12)"
		></circle>
		<path class="glyph check" d={check} pathLength="1"></path>
		<path class="glyph cross" d={cross} pathLength="1"></path>
	</svg>
	{#if labelled}
		<span class="sr-only">{text}: </span>
		<span class="label">
			{#if typeof label === 'function'}{@render label()}{:else}{label}{/if}
			<span class="strike" aria-hidden="true"></span>
		</span>
	{/if}
</span>

<style>
	.status-mark {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: calc(var(--sm-size) * 0.5);
		vertical-align: middle;
		line-height: 1;
	}
	svg {
		flex-shrink: 0;
		overflow: visible;
		color: var(--sm-color);
		transition: color 200ms ease;
	}
	[data-status='done'] svg {
		color: var(--sm-done);
	}
	[data-status='failed'] svg {
		color: var(--sm-error);
	}
	circle,
	path {
		stroke: currentColor;
		stroke-width: var(--sm-stroke);
		stroke-linecap: round;
	}
	.disc {
		fill: currentColor;
		fill-opacity: 0;
		stroke-opacity: 0;
		transition:
			fill-opacity 180ms ease,
			stroke-opacity 200ms ease;
	}
	[data-status='running'] .disc {
		stroke-opacity: 0.2;
	}
	:is([data-status='done'], [data-status='failed']) .disc {
		fill-opacity: var(--sm-fill);
	}
	.ring {
		fill: none;
		opacity: 0.55;
		transition: opacity 200ms ease;
	}
	:is([data-status='running'], [data-status='done'], [data-status='failed']) .ring {
		opacity: 1;
	}
	.glyph {
		fill: none;
		stroke-linejoin: round;
		stroke-dasharray: 1 2;
		stroke-dashoffset: 1.05;
		opacity: 0;
		transition:
			stroke-dashoffset 160ms cubic-bezier(0.23, 1, 0.32, 1),
			opacity 0ms linear 160ms;
	}
	[data-status='done'] .check,
	:is([data-status='failed'], [data-status='cancelled']) .cross {
		stroke-dashoffset: 0;
		opacity: 1;
		transition:
			stroke-dashoffset var(--sm-draw) cubic-bezier(0.23, 1, 0.32, 1) 120ms,
			opacity 0ms linear 120ms;
	}
	.label {
		position: relative;
		color: var(--sm-color);
		font-size: var(--sm-font);
		line-height: 1.25;
		opacity: 0.65;
		transition: opacity 200ms ease;
	}
	:is([data-status='running'], [data-status='failed']) .label {
		opacity: 1;
	}
	[data-status='done'] .label {
		opacity: 0.6;
	}
	[data-status='cancelled'] .label {
		opacity: 0.55;
	}
	.strike {
		position: absolute;
		inset-inline: 0;
		top: 50%;
		height: max(1px, calc(var(--sm-font) / 14));
		background: currentColor;
		pointer-events: none;
		transform: translateY(-50%) scaleX(0);
		transform-origin: left;
		transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	[data-status='done'][data-strike] .strike {
		transform: translateY(-50%) scaleX(1);
		transition: transform 280ms cubic-bezier(0.23, 1, 0.32, 1) var(--sm-strike-delay);
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@keyframes breathe {
		50% {
			opacity: 0.45;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.glyph,
		[data-status] .glyph {
			stroke-dashoffset: 0;
			transition: opacity 200ms ease;
		}
		[data-indeterminate] .ring {
			animation: breathe 1400ms cubic-bezier(0.77, 0, 0.175, 1) infinite;
		}
		.strike,
		[data-status='done'][data-strike] .strike {
			transform: translateY(-50%) scaleX(1);
			opacity: 0;
			transition: opacity 200ms ease;
		}
		[data-status='done'][data-strike] .strike {
			opacity: 1;
		}
	}
</style>
