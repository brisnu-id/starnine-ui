<script lang="ts">
	import { area, arc, curveMonotoneX, line, pie } from 'd3-shape';
	import { max, min, sum } from 'd3-array';
	import { easeCubicInOut, easeCubicOut } from 'd3-ease';
	import { format } from 'd3-format';
	import { interpolateNumber } from 'd3-interpolate';
	import { scaleLinear } from 'd3-scale';
	import { untrack } from 'svelte';
	import { Tween, prefersReducedMotion } from 'svelte/motion';

	interface ChartPoint {
		label: string;
		value: number;
		color?: string;
	}
	interface Props {
		label: string;
		data: readonly ChartPoint[];
		type?: 'area' | 'line' | 'bar' | 'dot' | 'donut';
		height?: number;
		windowSize?: number;
		color?: string;
		duration?: number;
		formatValue?: (value: number) => string;
	}
	const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
	let {
		label,
		data,
		type = 'area',
		height = 260,
		windowSize,
		color = 'var(--nu-primary, #19b378)',
		duration = 850,
		formatValue = (v) => number.format(v)
	}: Props = $props();
	const id = $props.id();
	const palette = [
		'var(--nu-accent, #7c4dfc)',
		'#0099bf',
		'#e59426',
		'#e26378',
		'#3272ca',
		'#008365'
	];
	const compact = format('.3~s');
	let width = $state(520);
	let active = $state<number | null>(null);
	const trend = $derived(type === 'area' || type === 'line');
	const bars = $derived(type === 'bar');
	const dots = $derived(type === 'dot');
	const ring = $derived(type === 'donut');
	const points = $derived(data.filter((d) => Number.isFinite(d.value)));
	const values = $derived(points.map((d) => d.value));
	const invalid = $derived(ring && (values.some((v) => v < 0) || !sum(values)));
	const last = $derived(points.length - 1);
	const first = $derived(
		!ring && windowSize && Number.isFinite(windowSize)
			? Math.max(0, points.length - Math.max(2, Math.floor(windowSize)))
			: 0
	);
	const selected = $derived(active !== null && active >= first ? points[active] : undefined);
	const speed = $derived(prefersReducedMotion.current ? 0 : Math.max(0, duration));
	const bottom = $derived(height - 30);
	const radius = $derived(Math.max(1, Math.min(width, height) / 2 - 10));
	const left = 38;
	const right = $derived(Math.max(left + 1, width - 19));
	const span = $derived(bars ? points.length : last);
	// Interpolate the scale in log space so zooming in and out have the same rhythm.
	const zoom = new Tween(0, { easing: easeCubicInOut });
	function changeWindow() {
		// A bar fills a band, whereas a line spans the gaps between dates.

		const scale = span > 0 ? span / (span - first) : 1;
		void zoom.set(Math.log(scale), { duration: Math.min(speed, 720) });
	}
	$effect(changeWindow);
	const step = $derived(((right - left) * Math.exp(zoom.current)) / Math.max(1, span));
	const barWidth = $derived(Math.min(68, step * 0.76));
	const center = (i: number) =>
		bars
			? right - (last - i + 0.5) * step
			: last > 0
				? right - (last - i) * step
				: (left + right) / 2;

	const y = $derived(
		scaleLinear()
			.domain([
				Math.min(0, min(values) ?? 0),
				Math.max(0, max(values) ?? 0) || (!min(values) ? 1 : 0)
			])
			.nice(4)
			.clamp(true)
			.range([bottom, 16])
	);
	const dotRadius = $derived(Math.min(6, Math.max(2.5, step * 0.34)));
	// Space labels evenly while keeping both ends of the date range visible.
	const ticks = $derived.by(() => {
		const intervals = Math.max(1, Math.min(7, last - first, Math.floor((right - left) / 68)));
		return new Set(
			Array.from(
				{ length: intervals + 1 },
				(_, i) => first + Math.round((i * (last - first)) / intervals)
			)
		);
	});
	// Wait for enough room before revealing the denser set of dates.
	const tickGap = $derived(Math.max(1, Math.floor((last - first) / Math.max(1, ticks.size - 1))));
	const path = line<number>()
		.x((_, i) => center(i))
		.y((v) => y(v))
		.curve(curveMonotoneX);
	const shade = area<number>()
		.x((_, i) => center(i))
		.y0(() => y(0))
		.y1((v) => y(v))
		.curve(curveMonotoneX);
	const sector = $derived(
		arc<{ startAngle: number; endAngle: number; padAngle: number }>()
			.innerRadius(radius * 0.68)
			.outerRadius(radius)
			.cornerRadius(5)
	);

	// Restart from the visible values if a new update interrupts the previous one.
	const motion = new Tween<number[]>([], {
		interpolate: (from, to) => {
			const mix = to.map((v, i) => interpolateNumber(from[i] ?? 0, v));
			return (t) =>
				mix.map((fn, i) =>
					fn(easeCubicOut(Math.max(0, Math.min(1, (t - (0.28 * i) / to.length) / 0.72))))
				);
		}
	});
	const sweep = new Tween(0);
	function updateValues() {
		void motion.set(values, { duration: speed });
	}
	$effect(updateValues);
	function reveal() {
		void sweep.set(0, { duration: 0 });
		void sweep.set(1, { duration: type === 'dot' ? speed * 0.8 : speed, easing: easeCubicOut });
	}
	$effect(reveal);
	const frame = $derived(values.map((_, i) => motion.current[i] ?? 0));
	const slices = $derived(
		pie<number>()
			.sort(null)
			.padAngle(0.024)
			.endAngle(2 * Math.PI * sweep.current)(frame)
	);
	// Share a single animated position between the marker, guide and popover.
	const cursor = new Tween(-1, { easing: easeCubicOut });
	function follow() {
		const target = !ring && selected && active !== null ? active : -1;
		const snap = target < 0 || untrack(() => cursor.current) < 0;
		void cursor.set(target, { duration: snap ? 0 : Math.min(165, speed) });
	}
	$effect(follow);
	// Match the monotone cubic spline used by D3 between uniformly spaced points.
	function curveValue(i: number, t: number) {
		if (!t || last < 2) return frame[i] + ((frame[i + 1] ?? frame[i]) - frame[i]) * t;
		const slope = (j: number) => {
			const a = frame[j] - frame[j - 1],
				b = frame[j + 1] - frame[j];
			return (
				(Math.sign(a) + Math.sign(b)) * Math.min(Math.abs(a), Math.abs(b), Math.abs(a + b) / 4)
			);
		};
		const delta = frame[i + 1] - frame[i];
		const start = i === 0 ? (3 * delta - slope(1)) / 2 : slope(i);
		const end = i + 1 === last ? (3 * delta - slope(i)) / 2 : slope(i + 1);
		return frame[i] + t * delta + t * (1 - t) * ((1 - t) * (start - delta) + t * (delta - end));
	}
	const marker = $derived.by(() => {
		if (ring || !selected || active === null) return null;
		const index = cursor.current < 0 ? active : Math.min(last, Math.max(first, cursor.current));
		const i = Math.floor(index);
		const fraction = index - i;
		const v = !trend
			? frame[i] + ((frame[i + 1] ?? frame[i]) - frame[i]) * fraction
			: curveValue(i, fraction);
		return { x: Math.max(left, center(index)), y: y(v) };
	});
	const tipX = $derived(marker ? Math.max(65, Math.min(width - 65, marker.x)) : 0);
	function track(event: PointerEvent) {
		if (ring) return;
		const offset =
			event.clientX - (event.currentTarget as SVGSVGElement).getBoundingClientRect().left;
		active = Math.min(points.length - 1, Math.max(first, Math.round((offset - center(0)) / step)));
	}
</script>

<div
	class="chart"
	class:trend={!ring}
	style:--series={color}
	role="group"
	aria-label={label}
	bind:clientWidth={width}
	style:--speed={speed + 'ms'}
	onpointerleave={() => (active = null)}
>
	{#if !points.length || invalid}
		<p role="status">
			{invalid && points.length
				? 'Diagram donat memerlukan nilai nonnegatif dengan total di atas nol.'
				: 'Belum ada data.'}
		</p>
	{:else}
		<svg width="100%" {height} role="img" aria-label={label} onpointermove={track}>
			{#if ring}
				<g transform={'translate(' + width / 2 + ',' + height / 2 + ')'}>
					{#each slices as slice, i (i)}
						<path
							class="slice"
							role="presentation"
							class:focus={i === active}
							fill={points[i].color ?? (i ? palette[(i - 1) % palette.length] : color)}
							d={sector(slice)}
							onpointerenter={() => (active = i)}
						/>
					{/each}
					<text y="-10">{selected?.label ?? 'Total'}</text>
					<text y="19" class="total">{formatValue(selected?.value ?? sum(frame))}</text>
				</g>
			{:else}
				{#each y.ticks(4) as tick (tick)}
					<line
						x1={left}
						x2={right}
						y1={y(tick)}
						y2={y(tick)}
						stroke-dasharray={tick ? '3 4' : 'none'}
					/>
					<text x={left - 10} y={y(tick) + 4} class="axis">{compact(tick)}</text>
				{/each}
				{#if trend}
					{#if type === 'area'}
						<defs>
							<linearGradient
								id={id + '-area'}
								gradientUnits="userSpaceOnUse"
								x1="0"
								x2="0"
								y1="16"
								y2={bottom}
							>
								<stop stop-color={color} stop-opacity=".32" />
								<stop offset=".55" stop-color={color} stop-opacity=".13" />
								<stop offset="1" stop-color={color} stop-opacity=".015" />
							</linearGradient>
						</defs>
					{/if}
					<clipPath {id}>
						<rect x={left} width={(right - left) * sweep.current} {height} />
					</clipPath>
					<g clip-path={'url(#' + id + ')'} fill={color}>
						{#if type === 'area'}<path d={shade(frame)} fill={'url(#' + id + '-area)'} />{/if}
						<path
							d={path(frame)}
							fill="none"
							stroke={color}
							stroke-width="2.6"
							stroke-linecap="round"
						/>
					</g>
				{/if}
				{#if bars}
					<defs>
						<clipPath {id}>
							<path d={'M' + left + ' 0H' + right + 'V' + height + 'H' + left + 'Z'} />
						</clipPath>
						<linearGradient id={id + '-bar'} x1="0" y1="0" x2="0" y2="1">
							<stop stop-color={color} stop-opacity=".96" />
							<stop offset="1" stop-color={color} stop-opacity=".53" />
						</linearGradient>
					</defs>
				{/if}
				{#if trend && marker}
					<line class="guide" x1={marker.x} x2={marker.x} y1={marker.y} y2={bottom} />
					<g
						transform={'translate(' + marker.x + ' ' + marker.y + ')'}
						fill={selected?.color ?? color}
					>
						<circle class="halo" r="12" opacity=".15" />
						<circle r="5.5" stroke="var(--nu-canvas,white)" stroke-width="2.5" />
					</g>
				{/if}
				{#each points as point, i (i)}
					{@const px = center(i)}
					{@const py = y(frame[i])}
					{@const progress = Math.min(
						1,
						Math.max(0, sweep.current * 1.5 - (0.5 * i) / points.length)
					)}
					<g fill={point.color ?? color}>
						{#if bars}
							{#if px + barWidth / 2 > left}
								{@const end = y(0) + (py - y(0)) * progress}
								{@const focused = active === i}
								<g clip-path={'url(#' + id + ')'}>
									<rect
										class="bar"
										class:negative={point.value < 0}
										x={px - barWidth / 2}
										y={Math.min(y(0), end)}
										width={barWidth}
										height={Math.abs(end - y(0))}
										fill={point.color ?? (focused ? color : 'url(#' + id + '-bar)')}
										opacity={selected && !focused ? 0.5 : 1}
									/>
									{#if step >= 52 && point.value !== 0}
										<text
											class="amount"
											x={px}
											y={end + (point.value < 0 ? 14 : -7)}
											opacity={selected ? 0 : Math.min(1, (step - 52) / 24) * progress}
										>
											{formatValue(point.value)}
										</text>
									{/if}
								</g>
							{/if}
						{:else if trend}
							{#if !selected && i === last && sweep.current >= px / width}
								<circle cx={px} cy={py} r="9" opacity=".15" />
								<circle
									cx={px}
									cy={py}
									r="4.5"
									stroke="var(--nu-canvas,white)"
									stroke-width="2.5"
								/>
							{/if}
						{:else if dots && px >= left - 0.01}
							{@const focused = active === i}
							<g class="sample" opacity={selected && !focused ? 0.46 : 1}>
								<line
									class="stem"
									class:highlight={focused}
									x1={px}
									x2={px}
									y1={py}
									y2={y(0)}
									style:stroke={point.color ?? color}
									stroke-dasharray="2 4"
								/>
								<circle
									cx={px}
									cy={py}
									r={progress * (focused ? 12 : dotRadius * 1.65)}
									opacity={focused ? 0.24 : 0.11}
								/>
								<circle
									class="dot"
									cx={px}
									cy={py}
									r={progress * (focused ? 6.5 : dotRadius)}
									stroke="var(--nu-canvas,white)"
									stroke-width={step < 12 ? 1 : 1.6}
								/>
								{#if step >= 62}
									<text
										class="amount"
										x={px}
										y={py > 30 ? py - 15 : py + 22}
										opacity={selected ? 0 : Math.min(1, (step - 62) / 20) * progress}
									>
										{formatValue(point.value)}
									</text>
								{/if}
							</g>
						{/if}
						{#if px >= left - 0.01}
							<text
								class="date"
								class:current={active === i}
								opacity={ticks.has(i) && (i === last || step * tickGap >= 38) ? 1 : 0}
								aria-hidden={!ticks.has(i)}
								x={px}
								y={height - 7}
							>
								{point.label}
							</text>
						{/if}
					</g>
				{/each}
			{/if}
		</svg>
		<input
			type="range"
			aria-label={label}
			min={first}
			max={points.length - 1}
			value={selected ? active : first}
			aria-valuetext={(selected ?? points[first]).label +
				', ' +
				formatValue((selected ?? points[first]).value)}
			onfocus={() => (active = first)}
			onblur={() => (active = null)}
			oninput={(e) => (active = e.currentTarget.valueAsNumber)}
			onkeydown={(e) => {
				if (e.key === 'Escape') active = null;
			}}
		/>
		{#if ring}
			<div class="legend">
				{#each points as point, i (i)}
					<button
						type="button"
						onpointerenter={() => (active = i)}
						onclick={() => (active = i)}
						onfocus={() => (active = i)}
						onblur={() => (active = null)}
					>
						<i style:background={point.color ?? (i ? palette[(i - 1) % palette.length] : color)}
						></i>{point.label} <strong>{formatValue(point.value)}</strong>
					</button>
				{/each}
			</div>
		{:else if marker && selected}
			<output
				class:below={marker.y < 52}
				style:left={tipX + 'px'}
				style:top={marker.y - 55 + 'px'}
				style:--arrow={marker.x - tipX + 'px'}
			>
				{#key active}
					<span>{selected.label}</span>
					<strong>{formatValue(selected.value)}</strong>
				{/key}
			</output>
		{/if}
	{/if}
</div>

<style>
	.chart {
		position: relative;
		width: 100%;
		min-width: 0;
		font: 12px var(--nu-font-sans, system-ui);
		font-variant-numeric: tabular-nums;
	}
	svg {
		display: block;
		overflow: visible;
		touch-action: pan-y;
	}
	text {
		fill: var(--nu-muted, #737373);
		text-anchor: middle;
	}
	.axis {
		text-anchor: end;
	}
	.total {
		font-size: 22px;
		font-weight: 650;
		fill: currentColor;
	}
	line {
		stroke: var(--nu-line-strong, #ddd);
	}
	.guide {
		stroke: currentColor;
		opacity: 0.4;
	}
	.slice {
		transition: transform min(180ms, var(--speed)) ease-out;
	}
	rect {
		transition: opacity min(180ms, var(--speed)) ease-out;
	}
	output {
		transition: all min(180ms, var(--speed)) ease-out;
	}
	.slice.focus {
		transform: scale(1.05);
	}
	.legend {
		display: flex;
		gap: 6px 16px;
		flex-wrap: wrap;
		justify-content: center;
	}
	button {
		display: flex;
		align-items: center;
		gap: 6px;
		background: none;
		border: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
		padding: 4px;
	}
	i {
		width: 9px;
		height: 9px;
		border-radius: 50%;
	}
	input {
		position: absolute;
		width: 1px;
		height: 1px;
		clip-path: inset(50%);
	}
	.chart:has(input:focus-visible) {
		outline: 2px solid var(--nu-primary, green);
		outline-offset: 4px;
	}
	output {
		position: absolute;
		transform: translateX(-50%);
		background: var(--nu-ink, #111);
		color: var(--nu-canvas, white);
		padding: 8px 12px;
		border-radius: 8px;
		pointer-events: none;
		white-space: nowrap;
	}
	strong {
		margin-left: 4px;
		font-weight: 650;
	}
	.trend line {
		stroke: var(--nu-line, #e5e7eb);
	}
	.trend .guide {
		stroke: var(--series);
		opacity: 0.6;
		stroke-dasharray: 4 4;
	}
	.trend text {
		font-size: 11px;
	}
	.sample,
	.stem {
		transition: opacity min(180ms, var(--speed)) ease-out;
	}
	.stem {
		opacity: 0.25;
	}
	.stem.highlight {
		opacity: 0.75;
	}
	.bar {
		clip-path: inset(0 round 4px 4px 0 0) fill-box;
	}
	.bar.negative {
		clip-path: inset(0 round 0 0 4px 4px) fill-box;
	}
	.trend .amount {
		transition: opacity min(140ms, var(--speed)) ease-out;
		fill: var(--nu-ink-soft, #444);
		font-weight: 550;
	}
	.trend .current {
		fill: var(--series);
		font-weight: 600;
	}
	.date {
		transition: opacity min(190ms, var(--speed)) ease;
	}
	.halo {
		animation: focus-in min(350ms, var(--speed)) ease-out;
	}
	@keyframes focus-in {
		from {
			r: 5px;
			opacity: 0.35;
		}
	}
	.trend output {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		min-width: 108px;
		box-sizing: border-box;
		background: var(--nu-canvas, white);
		border: 1px solid var(--nu-line, #eee);
		border-radius: 4px;
		padding: 8px 12px;
		color: var(--nu-ink-soft, #545454);
		box-shadow:
			0 5px 18px #10291d10,
			0 2px 4px #10291d0a;
		transition: translate min(155ms, var(--speed)) ease-out;
		animation: tip-in min(195ms, var(--speed)) cubic-bezier(0.2, 0.9, 0.3, 1.2);
		transform-origin: calc(50% + var(--arrow)) bottom;
	}
	.trend output::after {
		content: '';
		position: absolute;
		left: calc(50% + var(--arrow));
		bottom: -5px;
		width: 8px;
		height: 8px;
		background: inherit;
		transform: translateX(-50%) rotate(45deg);
		border-bottom: inherit;
		border-right: inherit;
	}
	.trend output.below {
		translate: 0 74px;
		transform-origin: calc(50% + var(--arrow)) top;
	}
	.trend output.below::after {
		top: -5px;
		bottom: auto;
		transform: translateX(-50%) rotate(225deg);
	}
	.trend output span {
		animation: slide-in min(135ms, var(--speed)) ease-out;
	}
	.trend output strong {
		border-left: 1px solid var(--nu-line-strong, #ddd);
		padding-left: 10px;
		margin: 0;
		color: var(--nu-ink, #111);
		font-size: 14px;
		line-height: 18px;
		animation: slide-in min(185ms, var(--speed)) cubic-bezier(0.16, 0.84, 0.3, 1);
	}
	@keyframes tip-in {
		from {
			opacity: 0;
			transform: translate(-50%, 6px) scale(0.93);
		}
	}
	@keyframes slide-in {
		from {
			opacity: 0.45;
			transform: translateY(3px);
		}
	}
</style>
