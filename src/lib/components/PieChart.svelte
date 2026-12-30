<script lang="ts">
	import { arc, pie } from 'd3-shape';
	import { sum } from 'd3-array';
	import { easeCubicInOut } from 'd3-ease';
	import { interpolateNumber } from 'd3-interpolate';
	import { Tween, prefersReducedMotion } from 'svelte/motion';

	interface PieSlice {
		label: string;
		value: number;
		color?: string;
	}
	interface Props {
		data: readonly PieSlice[];
		label: string;
		showTotal?: boolean;
		variant?: 'pie' | 'ring' | 'semi';
		duration?: number;
		formatValue?: (value: number) => string;
	}
	const palette = ['#0e996d', '#6580e7', '#f4aa50', '#b295e5', '#26b6ba', '#e76b99'];
	const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
	let {
		data,
		label,
		showTotal = true,
		variant = 'pie',
		duration = 850,
		formatValue = (v) => number.format(v)
	}: Props = $props();
	let hovered = $state<number | null>(null);
	let pinned = $state<number | null>(null);
	let focusedIndex = $state<number | null>(null);
	const selected = $derived(hovered ?? focusedIndex ?? pinned);
	const color = (i: number) => data[i].color ?? palette[i % palette.length];
	function toggle(i: number) {
		pinned = pinned === i ? null : i;
	}
	function dismiss() {
		hovered = null;
		focusedIndex = null;
		pinned = null;
	}
	const total = $derived(sum(data, (d) => d.value));
	const valid = $derived(total > 0 && data.every((d) => Number.isFinite(d.value) && d.value >= 0));
	const speed = $derived(prefersReducedMotion.current ? 0 : Math.max(0, duration));
	const shape = new Tween({ hole: 0, angle: 0 }, { easing: easeCubicInOut });
	const weights = new Tween<number[]>([], {
		easing: easeCubicInOut,
		interpolate: (a, b) => {
			const mix = b.map((v, i) => interpolateNumber(a[i] ?? 0, v));
			return (t) => mix.map((fn) => fn(t));
		}
	});
	function resize() {
		const semi = variant === 'semi';
		void shape.set(
			{
				hole: variant === 'pie' ? 0 : semi ? 94 : 79,
				angle: semi ? Math.PI : 2 * Math.PI
			},
			{ duration: speed }
		);
	}
	function update() {
		void weights.set(valid ? data.map((d) => d.value) : [], { duration: speed });
	}
	$effect(resize);
	$effect(update);
	const frame = $derived(data.map((_, i) => weights.current[i] ?? 0));
	const frameTotal = $derived(sum(frame));
	const wholeNumbers = $derived(data.every((d) => Number.isInteger(d.value)));
	const display = (value: number) => formatValue(wholeNumbers ? Math.round(value) : value);
	const geometry = $derived(shape.current);
	const plotHeight = $derived(166 + 124 * Math.max(0, -Math.cos(geometry.angle / 2)));
	const slices = $derived(
		pie<number>()
			.sort(null)
			.startAngle(Math.min(0, geometry.angle / 2 - Math.PI))
			.endAngle(Math.min(0, geometry.angle / 2 - Math.PI) + geometry.angle)
			.padAngle(0.024)(frame)
	);
	const sector = $derived(
		arc<{ startAngle: number; endAngle: number; padAngle: number }>()
			.innerRadius(geometry.hole)
			.outerRadius(124)
			.cornerRadius(4)
	);
	const current = $derived(selected === null ? undefined : data[selected]);
	const percent = (v: number) => Math.round(v * 100) + '%';
	const fractions = $derived(
		frame.map((v, i) => (frameTotal ? v / frameTotal : data[i].value / total))
	);
	const midAngle = (i: number) => (slices[i].startAngle + slices[i].endAngle) / 2;
	const tip = $derived.by(() => {
		if (!current || selected === null) return null;
		const angle = midAngle(selected);
		const x = 50 + Math.sin(angle) * 32;
		const y = ((145 - Math.cos(angle) * 105) / plotHeight) * 100;
		return { x, y, below: y < 26 };
	});
</script>

<div
	class="pie"
	role="group"
	aria-label={label}
	style:--duration={speed + 'ms'}
	onpointerleave={() => (hovered = null)}
>
	{#if valid}
		<div class="plot">
			<svg
				onpointerleave={() => (hovered = null)}
				viewBox={'0 0 290 ' + plotHeight}
				role="img"
				aria-label={label}
			>
				<g transform="translate(145 145)">
					{#each slices as slice, i (i)}
						{@const angle = midAngle(i)}
						{@const focused = selected === i}
						<g
							class="segment"
							style:transform={focused
								? 'translate(' + Math.sin(angle) * 10 + 'px,' + -Math.cos(angle) * 10 + 'px)'
								: 'none'}
							opacity={current && !focused ? 0.64 : 1}
						>
							<path
								d={sector(slice)}
								fill={color(i)}
								role="presentation"
								onpointerenter={() => (hovered = i)}
								onpointerdown={() => toggle(i)}
							/>
							{#if slice.endAngle - slice.startAngle > 0.53}
								{@const r = 77 + geometry.hole * 0.34}
								<g
									transform={'translate(' + Math.sin(angle) * r + ' ' + -Math.cos(angle) * r + ')'}
									pointer-events="none"
								>
									<rect x="-18" y="-10" width="36" height="20" rx="4" fill="white" />
									<text y="4">{percent(fractions[i])}</text>
								</g>
							{/if}
						</g>
					{/each}
					{#if geometry.hole > 65}
						<g
							transform={'translate(0 ' + -24 * Math.max(0, 2 - geometry.angle / Math.PI) + ')'}
							opacity={Math.min(1, (geometry.hole - 65) / 12)}
							pointer-events="none"
						>
							<text y="-10" class="caption">{current?.label ?? 'Total'}</text>
							<text y="17" class="value">
								{display(selected !== null && current ? frame[selected] : frameTotal)}
							</text>
						</g>
					{/if}
				</g>
			</svg>
			{#if tip && current && selected !== null}
				<output
					style:left={'clamp(min(45%,82px), ' + tip.x + '%, max(55%, 100% - 82px))'}
					style:top={tip.y + '%'}
					class:below={tip.below}
				>
					{#key selected}
						<span>{current.label}</span>
						<b>{formatValue(current.value)}</b>
					{/key}
				</output>
			{/if}
		</div>
		<div class="summary">
			{#if showTotal}<span>{label}</span><strong>{formatValue(total)}</strong>{/if}
			<div class="head" aria-hidden="true">
				<span>Kategori</span><span>Porsi</span><span>Jumlah</span>
			</div>
			{#each data as d, i (i)}
				<button
					type="button"
					aria-label={d.label + ', ' + percent(d.value / total) + ', ' + formatValue(d.value)}
					aria-pressed={pinned === i}
					class:active={selected === i}
					onpointerenter={() => (hovered = i)}
					onpointerleave={() => (hovered = null)}
					onfocus={(event) => {
						if (event.currentTarget.matches(':focus-visible')) focusedIndex = i;
					}}
					onblur={() => (focusedIndex = null)}
					onkeydown={(event) => {
						if (event.key === 'Escape') dismiss();
					}}
					onclick={() => toggle(i)}
					style:--slice={color(i)}
				>
					<span class="category"><i></i>{d.label}</span>
					<span>{percent(fractions[i])}</span>
					<b>{display(frame[i])}</b>
					<span class="meter" aria-hidden="true">
						<span style:transform={'scaleX(' + fractions[i] + ')'}></span>
					</span>
				</button>
			{/each}
		</div>
	{:else}
		<p role="status">Masukkan nilai nonnegatif dengan total di atas nol.</p>
	{/if}
</div>

<style>
	.pie {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 12px 5%;
		width: 100%;
		font: 14px var(--nu-font-sans, system-ui);
		font-variant-numeric: tabular-nums;
	}
	.plot {
		flex: 1 1 240px;
		min-width: 0;
		max-width: 310px;
		position: relative;
	}
	svg {
		width: 100%;
		display: block;
	}
	output {
		position: absolute;
		pointer-events: none;
		display: flex;
		align-items: center;
		border-radius: 4px;
		padding: 8px 11px;
		background: var(--nu-canvas, white);
		color: var(--nu-ink, #111);
		border: 1px solid var(--nu-line, #eee);
		box-shadow:
			0 5px 18px #10291d10,
			0 2px 4px #10291d0a;
		transform: translate(-50%, calc(-100% - 16px));
		max-width: 95%;
		font-size: 13px;
		gap: 9px;
		transition:
			left min(210ms, var(--duration)) ease-out,
			top min(210ms, var(--duration)) ease-out,
			transform min(185ms, var(--duration)) ease;
	}
	output.below {
		transform: translate(-50%, 16px);
	}
	output span {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--nu-ink-soft, #444);
	}
	output b {
		border-left: 1px solid var(--nu-line-strong, #ddd);
		padding-left: 9px;
	}
	output > * {
		animation: enter min(170ms, var(--duration)) ease-out;
	}
	@keyframes enter {
		from {
			opacity: 0.3;
			transform: translateY(3px);
		}
	}

	.segment {
		transition:
			transform min(210ms, var(--duration)) ease-out,
			opacity min(210ms, var(--duration));
		cursor: pointer;
	}
	text {
		text-anchor: middle;
		fill: #232439;
		font-size: 11px;
		font-weight: 600;
	}
	.caption,
	span {
		fill: var(--nu-muted, #666);
		color: var(--nu-muted, #666);
		font-weight: 400;
	}
	.caption {
		font-size: 13px;
	}
	.value {
		font-size: 23px;
		letter-spacing: -0.04em;
	}
	.summary {
		flex: 1 1 238px;
		max-width: 395px;
		min-width: 0;
	}
	strong {
		display: block;
		font-size: 30px;
		font-weight: 650;
		letter-spacing: -0.045em;
		margin: 4px 0 14px;
	}
	.head,
	button {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 20% minmax(18%, auto);
		text-align: right;
		align-items: center;
		column-gap: 12px;
		padding: 8px 10px;
	}
	.head {
		font-size: 12px;
		border-bottom: 1px solid var(--nu-line, #ddd);
		margin-bottom: 4px;
	}
	.head span:first-child {
		text-align: left;
	}
	button {
		width: 100%;
		color: inherit;
		border: none;
		background: transparent;
		font: inherit;
		cursor: pointer;
		border-radius: 4px;
		padding-block: 11px;
		row-gap: 8px;
		overflow-wrap: anywhere;
		transition: background min(180ms, var(--duration));
	}
	button.active {
		background: color-mix(in srgb, var(--slice) 9%, transparent);
	}
	button:focus-visible {
		outline: 2px solid var(--slice);
	}
	.category {
		display: flex;
		gap: 9px;
		align-items: center;
		text-align: left;
		color: inherit;
	}
	.category i {
		display: block;
		width: 9px;
		height: 9px;
		border-radius: 2px;
		background: var(--slice);
		flex-shrink: 0;
	}
	b {
		font-weight: 600;
	}
	.meter {
		grid-column: 1/-1;
		height: 3px;
		background: var(--nu-line, #eee);
		border-radius: 4px;
		overflow: hidden;
	}
	.meter span {
		display: block;
		transform-origin: left;
		width: 100%;
		height: 100%;
		background: var(--slice);
		border-radius: 4px;
	}
</style>
