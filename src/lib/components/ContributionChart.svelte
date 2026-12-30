<script lang="ts">
	import { maxIndex, sum } from 'd3-array';
	import { utcDay, utcSunday } from 'd3-time';
	import { utcFormat } from 'd3-time-format';
	import { prefersReducedMotion } from 'svelte/motion';

	interface Contribution {
		/** YYYY-MM-DD */
		date: string;
		value: number;
	}
	interface Props {
		data: readonly Contribution[];
		/** Last visible day (YYYY-MM-DD), defaults to the latest date in data. */
		endDate?: string;
		label?: string;
		duration?: number;
		view?: 'both' | '3d' | 'calendar';
	}
	let { data, endDate, label = 'Kontribusi', duration = 650, view = 'both' }: Props = $props();
	const colors = ['#eaedef', '#c4e794', '#85cb74', '#44a85b', '#137442', '#06492f'];
	const iso = utcFormat('%Y-%m-%d');
	const dateLabel = new Intl.DateTimeFormat('id-ID', {
		day: 'numeric',
		month: 'short',
		timeZone: 'UTC'
	});
	const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'UTC' });
	const count = new Intl.NumberFormat('id-ID');
	const speed = $derived(prefersReducedMotion.current ? 0 : Math.max(0, duration));
	let active = $state<number | null>(null);

	function calendar(entries: readonly Contribution[], until?: string) {
		const totals: Record<string, number> = {};
		let latest = '';
		for (const { date, value } of entries) {
			const parsed = new Date(date);
			if (!Number.isFinite(+parsed) || iso(parsed) !== date || !Number.isFinite(value) || value < 0)
				continue;
			totals[date] = (totals[date] ?? 0) + value;
			if (date > latest) latest = date;
		}
		const end = new Date(until ?? latest);
		if (!Number.isFinite(+end) || iso(end) !== (until ?? latest)) return [];
		const start = utcDay.offset(end, -364);
		return utcDay.range(start, utcDay.offset(end, 1)).map((date) => ({
			date,
			value: totals[iso(date)] ?? 0,
			week: utcSunday.count(start, date),
			row: date.getUTCDay()
		}));
	}
	const days = $derived(calendar(data, endDate));
	const peak = $derived(days[maxIndex(days, (d) => d.value)]);
	const total = $derived(sum(days, (d) => d.value));
	const width = $derived(((days.at(-1)?.week ?? 52) + 8) * 10);
	const streak = $derived.by(() => {
		let current = 0,
			longest = 0,
			last = 0;
		for (const [i, day] of days.entries()) {
			current = day.value > 0 ? current + 1 : 0;
			if (current > longest) {
				longest = current;
				last = i;
			}
		}
		return { current, longest, last };
	});
	function range(end: number, length: number) {
		if (!length) return '—';
		const finish = dateLabel.format(days[end].date);
		return length === 1 ? finish : dateLabel.format(days[end - length + 1].date) + ' – ' + finish;
	}
	function level(value: number) {
		return value ? Math.ceil(5 * Math.sqrt(value / peak.value)) : 0;
	}

	// One compound path per colour keeps the calendar visible before hydration.
	const cells = $derived.by(() => {
		const paths = colors.map(() => '');
		for (const day of days) {
			paths[level(day.value)] +=
				'M' + (30 + day.week * 10) + ' ' + (16 + day.row * 10) + 'h8.5v8.5h-8.5Z';
		}
		return paths;
	});
	const months = $derived(days.filter((d) => d.date.getUTCDate() === 1 && d.week < 51));
	function point(event: PointerEvent, w: number, h: number) {
		const rect = (event.currentTarget as Element).getBoundingClientRect();
		return {
			x: ((event.clientX - rect.left) * w) / rect.width,
			y: ((event.clientY - rect.top) * h) / rect.height
		};
	}
	function calendarHover(event: PointerEvent) {
		const { x, y } = point(event, width - 36, 88);
		const row = Math.floor((y - 16) / 10);
		const index = Math.floor((x - 30) / 10) * 7 + row - days[0].row;
		active = row >= 0 && row < 7 && days[index] ? index : null;
	}
	const towers = $derived(
		days.map((day) => ({
			x: (day.week - day.row + 7) * 10,
			y: 78 + (day.week + day.row) * 4.7,
			h: day.value ? 4 + (68 * day.value) / peak.value : 2,
			week: day.week,
			shade: level(day.value)
		}))
	);
	function towerHover(event: PointerEvent) {
		const { x, y } = point(event, width, 366);
		// Test the frontmost faces first, in reverse paint order.
		const index = towers.findLastIndex((t) => {
			const dx = Math.abs(x - t.x);
			const edge = 4.2 * (1 - dx / 9);
			return dx <= 9 && y >= t.y - t.h - edge && y <= t.y + edge;
		});
		active = index < 0 ? null : index;
	}

	function landscape(canvas: HTMLCanvasElement) {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		const w = width,
			ms = speed;
		const side = ['#b6b9ba', '#99b473', '#689e5a', '#358347', '#0f5a34', '#053925'];
		const top = ['#f6f7f8', '#d6fca1', '#91dd7e', '#4ab763', '#157e48', '#075034'];
		const tiles = towers.map((t) => ({
			...t,
			left: new Path2D('M-9 0v-' + t.h + 'l9 4.2v' + t.h + 'Z'),
			right: new Path2D('M9 0v-' + t.h + 'l-9 4.2v' + t.h + 'Z'),
			roof: new Path2D('M-9 ' + -t.h + 'l9 -4.2 9 4.2 -9 4.2Z')
		}));
		let frame = 0;
		const start = performance.now();
		const draw = (now: number) => {
			frame = 0;
			const elapsed = ms ? Math.min(1, (now - start) / ms) : 1;
			const scale = canvas.width / w;
			ctx.clearRect(0, 0, w, 366);
			for (const [i, t] of tiles.entries()) {
				const progress =
					elapsed === 1 ? 1 : Math.max(0, Math.min(1, (elapsed - t.week / 95) / 0.44));
				const grow = 1 - 0.975 * (1 - progress) ** 3;
				ctx.setTransform(scale, 0, 0, scale * grow, t.x * scale, t.y * scale);
				ctx.fillStyle = i === active ? '#ffb443' : colors[t.shade];
				ctx.fill(t.left);
				ctx.fillStyle = i === active ? '#cb8421' : side[t.shade];
				ctx.fill(t.right);
				ctx.fillStyle = i === active ? '#ffd78b' : top[t.shade];
				ctx.fill(t.roof);
			}
			ctx.setTransform(scale, 0, 0, scale, 0, 0);
			if (elapsed < 1) frame = requestAnimationFrame(draw);
		};
		function schedule() {
			if (!frame) frame = requestAnimationFrame(draw);
		}
		function highlight() {
			void active;
			schedule();
		}
		$effect(highlight);
		const observer = new ResizeObserver(([entry]) => {
			const pixels = Math.round(entry.contentRect.width * Math.min(2, window.devicePixelRatio));
			if (!pixels || (pixels === canvas.width && canvas.height === Math.ceil((pixels * 366) / w)))
				return;
			canvas.width = pixels;
			canvas.height = Math.ceil((pixels * 366) / w);
			schedule();
		});
		observer.observe(canvas);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
		};
	}
	const detail = $derived(
		active === null || !days[active]
			? ''
			: dateLabel.format(days[active].date) +
					' · ' +
					count.format(days[active].value) +
					' ' +
					label.toLowerCase()
	);
</script>

{#snippet stat(title: string, value: number, caption: string)}
	<div><span>{title}</span><strong>{count.format(value)}</strong><small>{caption}</small></div>
{/snippet}

<div class="contributions" role="group" aria-label={label} onpointerleave={() => (active = null)}>
	{#if days.length}
		<div class="top">
			<h3>{count.format(total)} {label.toLowerCase()}</h3>
			<span>{iso(days[0].date)} – {iso(days[364].date)}</span>
		</div>
		<div class="scene" class:flat={view === 'calendar'}>
			{#if view !== 'calendar'}
				<div class="landscape" role="img" aria-label={label + ' selama 365 hari'}>
					<canvas
						{@attach landscape}
						style:aspect-ratio={width + ' / 366'}
						onpointermove={towerHover}
						onpointerleave={() => (active = null)}
					></canvas>
				</div>
			{/if}
			<div class="stats peak">
				{@render stat('Hari tersibuk', peak.value, peak.value ? dateLabel.format(peak.date) : '—')}
				{@render stat('Hari aktif', days.filter((d) => d.value > 0).length, 'dari 365 hari')}
			</div>
			<div class="stats run">
				{@render stat(
					'Hari beruntun terpanjang',
					streak.longest,
					range(streak.last, streak.longest)
				)}
				{@render stat('Hari beruntun saat ini', streak.current, range(364, streak.current))}
			</div>
		</div>
		<div class="info">
			<output>{detail || 'Aktivitas harian'}</output>
			<span>
				Rendah {#each colors as color (color)}<i style:background={color}></i>{/each} Tinggi
			</span>
		</div>
		{#if view !== '3d'}
			<div class="scroll">
				<svg
					onpointermove={calendarHover}
					onpointerleave={() => (active = null)}
					viewBox={'0 0 ' + (width - 36) + ' 88'}
					role="img"
					aria-label={'Kalender ' + label}
				>
					{#each ['Sen', 'Rab', 'Jum'] as text, i (text)}
						<text x="0" y={33 + i * 20}>{text}</text>
					{/each}
					{#each months as day (day.week)}
						<text x={30 + day.week * 10} y="10">{monthLabel.format(day.date)}</text>
					{/each}
					{#each cells as path, i (i)}<path fill={colors[i]} d={path} />{/each}
					{#if active !== null && days[active]}
						<rect
							class="lit"
							x={30 + days[active].week * 10}
							y={16 + days[active].row * 10}
							width="8.5"
							height="8.5"
						/>
					{/if}
				</svg>
			</div>
		{/if}
		<input
			type="range"
			aria-label={'Pilih hari ' + label}
			aria-valuetext={detail || dateLabel.format(days[364].date)}
			min="0"
			max="364"
			value={active ?? 364}
			onfocus={() => (active = 364)}
			oninput={(event) => (active = event.currentTarget.valueAsNumber)}
			onblur={() => (active = null)}
		/>
	{:else}
		<p role="status">Belum ada data.</p>
	{/if}
</div>

<style>
	.contributions {
		width: 100%;
		min-width: 0;
		position: relative;
		container-type: inline-size;
		font: 13px var(--nu-font-sans, system-ui);
		font-variant-numeric: tabular-nums;
		color: var(--nu-ink, #161a18);
	}
	.top,
	.info,
	.info span,
	.stats {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex-wrap: wrap;
	}
	h3 {
		margin: 0;
		font-size: 20px;
		letter-spacing: -0.04em;
		font-weight: 600;
	}
	span,
	small,
	text {
		color: var(--nu-muted, #666);
		fill: currentColor;
	}
	canvas,
	svg {
		display: block;
		width: 100%;
	}
	.scene {
		position: relative;
		margin: 12px 0;
	}
	.stats {
		position: absolute;
		gap: clamp(12px, 4cqw, 50px);
		pointer-events: none;
	}
	.peak {
		right: 2%;
		top: 5%;
		text-align: right;
	}
	.run {
		left: 2%;
		bottom: 6%;
	}
	.flat,
	.flat .stats {
		display: flex;
		position: static;
		flex-wrap: wrap;
		justify-content: space-around;
		text-align: left;
		gap: 16px;
	}
	.flat {
		padding-block: 20px;
	}
	strong {
		display: block;
		color: #11653c;
		font-size: clamp(22px, 4.6cqw, 46px);
		letter-spacing: -0.045em;
		line-height: 1.2;
	}
	small {
		font-size: 12px;
	}
	.lit {
		stroke: #1a3784;
		stroke-width: 1.4;
		fill: #ffb443;
	}
	.info {
		border-top: 1px solid var(--nu-line, #ddd);
		padding: 14px 0;
		font-size: 12px;
	}
	.info span {
		gap: 4px;
	}
	i {
		width: 10px;
		height: 10px;
		border-radius: 2px;
	}
	.scroll {
		overflow-x: auto;
	}
	.scroll svg {
		min-width: 530px;
		font-size: 9px;
	}
	input {
		position: absolute;
		width: 1px;
		height: 1px;
		clip-path: inset(50%);
	}
	.contributions:has(input:focus-visible) {
		outline: 2px solid #16814d;
		outline-offset: 4px;
	}
	@container (max-width:560px) {
		.scene {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 12px;
		}
		.scene .landscape {
			grid-column: 1/-1;
		}
		.stats {
			position: static;
			display: grid;
			gap: 12px;
			text-align: left;
		}
	}
	@container (max-width:300px) {
		.scene {
			grid-template-columns: 1fr;
		}
	}
</style>
