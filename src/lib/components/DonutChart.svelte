<script lang="ts">
	import { sum } from 'd3-array';
	import { interpolateNumber } from 'd3-interpolate';
	import { arc, pie, type PieArcDatum } from 'd3-shape';
	import { cubicInOut, cubicOut } from 'svelte/easing';
	import { Tween, prefersReducedMotion } from 'svelte/motion';

	interface ChartPoint {
		label: string;
		value: number;
		color?: string;
	}
	interface Props {
		label: string;
		data: readonly ChartPoint[];
		height?: number;
		color?: string;
		duration?: number;
		formatValue?: (value: number) => string;
	}

	const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
	const share = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });
	const palette = ['#6c66d8', '#f2ac41', '#57b8c8', '#e76b99', '#318de0', '#70bd86'];
	let {
		label,
		data,
		height = 260,
		color = 'var(--nu-primary, #19b378)',
		duration = 850,
		formatValue = (value) => number.format(value)
	}: Props = $props();
	let hovered = $state<number | null>(null);
	let focused = $state<number | null>(null);
	let pinned = $state<number | null>(null);
	const selected = $derived(hovered ?? focused ?? pinned);
	const current = $derived(selected === null ? undefined : data[selected]);
	const speed = $derived(prefersReducedMotion.current ? 0 : Math.max(0, duration));
	const finalTotal = $derived(sum(data, (d) => d.value));
	const integers = $derived(data.every((d) => Number.isInteger(d.value)));
	const valid = $derived(
		data.every((d) => d.value >= 0 && Number.isFinite(d.value)) && finalTotal > 0
	);
	const paint = (i: number) =>
		data[i].color ?? (i === 0 ? color : palette[(i - 1) % palette.length]);
	const sweep = new Tween(0, { easing: cubicOut });
	// Keep the previous on-screen proportions when the range changes mid-transition.
	const values = Tween.of(
		() => data.map((d) => (Number.isFinite(d.value) ? Math.max(0, d.value) : 0)),
		{
			get duration() {
				return speed;
			},
			easing: cubicInOut,
			interpolate: (from, to) => {
				const interpolate = to.map((v, i) => interpolateNumber(from[i] ?? 0, v));
				return (t) => interpolate.map((fn) => fn(t));
			}
		}
	);
	function reveal() {
		void sweep.set(valid ? 1 : 0, { duration: valid ? speed : 0 });
	}
	$effect(reveal);
	const frame = $derived(data.map((_, i) => values.current[i] ?? 0));
	const total = $derived(sum(frame));
	const ratio = (i: number) => (total ? frame[i] / total : 0);
	const slices = $derived(
		pie<number>()
			.sort(null)
			.endAngle(2 * Math.PI * sweep.current)
			.padAngle(0.028)(frame)
	);
	const sector = arc<PieArcDatum<number>>().innerRadius(87).outerRadius(122).cornerRadius(4);
	const shown = $derived(current && selected !== null ? frame[selected] : total);
	const display = (n: number) => formatValue(integers ? Math.round(n) : n);
	function toggle(i: number) {
		pinned = pinned === i ? null : i;
	}
	function navigate(event: KeyboardEvent, i: number) {
		if (event.key === 'Escape') {
			pinned = hovered = focused = null;
			return;
		}
		const step =
			event.key === 'ArrowUp' || event.key === 'ArrowLeft'
				? -1
				: event.key === 'ArrowDown' || event.key === 'ArrowRight'
					? 1
					: 0;
		if (!step) return;
		event.preventDefault();
		hovered = null;
		const buttons = (event.currentTarget as HTMLButtonElement).parentElement?.querySelectorAll(
			'button'
		);
		buttons?.[(i + step + data.length) % data.length].focus();
	}
</script>

<div
	class="donut"
	role="group"
	aria-label={label}
	style:--size={height + 'px'}
	style:--duration={speed + 'ms'}
>
	{#if !data.length}
		<p role="status">Belum ada data.</p>
	{:else if !valid}
		<p role="status">Diagram donat memerlukan nilai nonnegatif dengan total di atas nol.</p>
	{:else}
		<div class="layout">
			<div class="plot">
				<svg viewBox="-135 -135 270 270" role="img" aria-label={label}>
					{#each slices as slice, i (i)}
						<path
							role="presentation"
							d={sector(slice)}
							fill={paint(i)}
							class:highlight={selected === i}
							class:dim={current && selected !== i}
							onpointerenter={() => (hovered = i)}
							onpointerleave={() => (hovered = null)}
							onpointerdown={() => toggle(i)}
						/>
					{/each}
				</svg>
				<output aria-live="off">
					{#key current?.label}
						<span>{current?.label ?? 'Total'}</span>
					{/key}
					<strong>{display(shown)}</strong>
					{#if current && selected !== null}
						<b>{share.format(ratio(selected))}</b>
					{/if}
				</output>
			</div>
			<div class="legend">
				{#each data as item, i (i)}
					<button
						type="button"
						class:active={selected === i}
						aria-pressed={pinned === i}
						aria-label={item.label +
							', ' +
							formatValue(item.value) +
							', ' +
							share.format(item.value / finalTotal)}
						onpointerenter={() => (hovered = i)}
						onpointerleave={() => (hovered = null)}
						onfocus={() => (focused = i)}
						onblur={() => (focused = null)}
						onclick={() => toggle(i)}
						onkeydown={(e) => navigate(e, i)}
					>
						<span class="label">{item.label}</span>
						<b>{display(frame[i])}</b>
						<span class="share">{share.format(ratio(i))}</span>
						<span class="track">
							<span
								style:background={paint(i)}
								style:transform={'scaleX(' + ratio(i) * sweep.current + ')'}
							></span>
						</span>
					</button>
				{/each}
			</div>
		</div>
	{/if}
</div>

<style>
	.donut {
		width: 100%;
		min-width: 0;
		container-type: inline-size;
		font: 14px var(--nu-font-sans, system-ui);
		color: var(--nu-ink, #111);
		font-variant-numeric: tabular-nums;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		align-items: center;
		gap: clamp(16px, 4cqw, 48px);
	}
	.plot {
		position: relative;
		width: min(100%, var(--size));
		justify-self: center;
	}
	svg {
		display: block;
		width: 100%;
		overflow: visible;
	}
	path {
		cursor: pointer;
		transition:
			transform min(var(--duration), 285ms) cubic-bezier(0.18, 0.85, 0.28, 1.2),
			opacity min(var(--duration), 190ms) ease-out;
	}
	.highlight {
		transform: scale(1.055);
	}
	.dim {
		opacity: 0.48;
	}
	output {
		position: absolute;
		inset: 0 20%;
		pointer-events: none;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
		gap: 4px;
	}
	output span {
		font-size: 13px;
		max-width: 100%;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		animation: enter min(var(--duration), 180ms) ease-out;
	}
	@keyframes enter {
		from {
			opacity: 0;
			transform: translateY(3px);
		}
	}
	output strong {
		font-size: clamp(16px, calc(var(--size) * 0.11), 32px);
		font-weight: 600;
		letter-spacing: -0.04em;
		line-height: 1.15;
	}
	output b {
		color: var(--nu-ink-soft, #444);
		font-size: 13px;
	}
	.legend {
		display: grid;
		gap: 4px;
		min-width: 0;
	}
	button {
		cursor: pointer;
		background: transparent;
		border: 1px solid transparent;
		color: inherit;
		font: inherit;
		display: grid;
		align-items: center;
		grid-template-columns: minmax(0, 1fr) auto 7ch;
		gap: 10px 16px;
		padding: 10px 12px;
		text-align: left;
		border-radius: 4px;
		min-width: 0;
		transition:
			background min(var(--duration), 170ms),
			border-color min(var(--duration), 170ms);
	}
	.active {
		background: var(--nu-canvas, white);
		border-color: var(--nu-line, #eee);
	}
	.label {
		overflow-wrap: anywhere;
		font-weight: 500;
	}
	.share,
	output span {
		color: var(--nu-muted, #666);
	}
	.share {
		font-size: 13px;
		text-align: right;
	}
	b {
		font-weight: 600;
	}
	.track,
	.track span {
		height: 5px;
		border-radius: 4px;
		display: block;
	}
	.track {
		grid-column: 1/-1;
		background: var(--nu-line, #eee);
	}
	.track span {
		transform-origin: left;
	}
	@container (max-width:540px) {
		.layout {
			grid-template-columns: 1fr;
			gap: 8px;
		}
		.plot {
			max-width: 235px;
		}
		button {
			padding-inline: 8px;
			gap: 8px;
		}
	}
</style>
