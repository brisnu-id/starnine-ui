<script lang="ts">
	import { Tween, prefersReducedMotion } from 'svelte/motion';
	import { cubicInOut } from 'svelte/easing';
	import DotChart from '#lib/components/DotChart.svelte';

	const latency = [
		142, 131, 118, 156, 122, 134, 119, 128, 145, 111, 139, 130, 147, 116, 128, 152, 117, 125, 141,
		138, 127, 119, 155, 140, 116, 125, 120, 146, 136, 124, 105, 128, 92, 111, 136, 86, 117, 99, 133,
		104, 123, 84, 98, 128, 109, 103, 116, 94, 124, 86, 135, 102, 114, 94, 126, 72, 109, 88, 143, 67
	];
	let days = $state(30);
	const data = latency.slice(-30).map((value, i) => ({ label: i + 1 + ' Jun', value }));
	const periods = [7, 14, 30];
	const mean = (samples: number[]) => samples.reduce((a, b) => a + b, 0) / samples.length;
	const average = $derived(mean(latency.slice(-days)));
	const previous = $derived(mean(latency.slice(-days * 2, -days)));
	const delta = $derived((average - previous) / previous);
	const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
	const metrics = Tween.of(() => ({ average, delta }), {
		get duration() {
			return prefersReducedMotion.current ? 0 : 680;
		},
		easing: cubicInOut
	});
	const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });
</script>

<section class="traffic" aria-label="Statistik waktu respons">
	<header>
		<div>
			<h3>Waktu respons harian</h3>
			<div class="metric">
				<strong>{number.format(metrics.current.average)} <small>ms</small></strong>
				<span
					aria-label={percent.format(Math.abs(metrics.current.delta)) +
						(metrics.current.delta > 0 ? ' lebih lambat' : ' lebih cepat')}
					class:slower={metrics.current.delta > 0}
				>
					<svg
						width="14"
						height="14"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						stroke-width="1.7"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M2 12l4-4 3 2 5-6m-5 0h5v5" />
					</svg>
					{percent.format(Math.abs(metrics.current.delta))}
				</span>
			</div>
			<p>Rata-rata dibanding {days} hari sebelumnya</p>
		</div>
		<div
			class="period"
			role="group"
			aria-label="Rentang waktu"
			style:--index={periods.indexOf(days)}
		>
			{#each periods as period (period)}
				<button type="button" aria-pressed={days === period} onclick={() => (days = period)}>
					{period} hari
				</button>
			{/each}
		</div>
	</header>
	<DotChart
		windowSize={days}
		formatValue={(value) => value + ' ms'}
		label="Waktu respons harian"
		{data}
		color="var(--nu-brand-600, #099768)"
		height={270}
	/>
</section>

<style>
	.traffic {
		width: 100%;
		min-width: 0;
		container-type: inline-size;
	}
	header,
	.metric,
	.period,
	.metric span {
		display: flex;
		align-items: center;
	}
	header {
		justify-content: space-between;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: 10px;
		margin-bottom: 6px;
	}
	h3,
	p {
		margin: 0;
		color: var(--nu-muted, #666);
		font-size: 13px;
	}
	h3 {
		font-weight: 500;
		color: var(--nu-ink-soft, #444);
		font-size: 14px;
	}
	.metric {
		gap: 12px;
		margin: 5px 0 3px;
	}
	strong {
		font-size: 34px;
		line-height: 1.12;
		letter-spacing: -0.05em;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.metric span {
		gap: 5px;
		background: white;
		border: 1px solid currentColor;
		color: #08754d;
		font-size: 12px;
		font-weight: 600;
		border-radius: 4px;
		padding: 2px 7px;
	}
	small {
		font-size: 18px;
		letter-spacing: 0;
		font-weight: 500;
	}
	.metric .slower {
		color: #aa392f;
	}
	.metric span:not(.slower) svg {
		transform: scaleY(-1);
	}
	.period {
		position: relative;
		isolation: isolate;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		padding: 3px;
		background: var(--nu-line, #eee);
		border-radius: 4px;
		gap: 2px;
	}
	.period::before {
		content: '';
		position: absolute;
		inset: 3px auto 3px 3px;
		width: calc((100% - 10px) / 3);
		transform: translateX(calc(var(--index) * (100% + 2px)));
		background: white;
		box-shadow: 0 1px 3px #0002;
		border-radius: 4px;
		z-index: -1;
	}
	@media (prefers-reduced-motion: no-preference) {
		.period::before {
			transition: transform 420ms cubic-bezier(0.2, 0.86, 0.28, 1.08);
		}
	}
	button {
		border: none;
		border-radius: 4px;
		background: transparent;
		font-size: 13px;
		font-weight: 500;
		padding: 6px 13px;
		cursor: pointer;
		color: var(--nu-ink-soft, #444);
	}
	button:hover {
		background: #ffffff80;
	}
	button[aria-pressed='true'] {
		color: var(--nu-ink, #111);
	}
	@container (max-width:450px) {
		.period {
			width: 100%;
		}
		button {
			padding-inline: 6px;
		}
	}
</style>
