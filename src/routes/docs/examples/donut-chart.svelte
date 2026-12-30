<script lang="ts">
	import { Tween, prefersReducedMotion } from 'svelte/motion';
	import { cubicInOut } from 'svelte/easing';
	import DonutChart from '#lib/components/DonutChart.svelte';

	const labels = ['Pencarian', 'Media sosial', 'Langsung', 'Rujukan'];
	const periods = [7, 14, 30] as const;
	const visits = {
		7: { values: [472, 294, 187, 105], previous: 1048 },
		14: { values: [796, 685, 312, 313], previous: 1825 },
		30: { values: [2072, 950, 1348, 634], previous: 4201 }
	};
	let days = $state<(typeof periods)[number]>(30);
	const data = $derived(labels.map((label, i) => ({ label, value: visits[days].values[i] })));
	const total = $derived(visits[days].values.reduce((sum, n) => sum + n, 0));
	const previous = $derived(visits[days].previous);
	const delta = $derived((total - previous) / previous);
	const metrics = Tween.of(() => ({ total, delta }), {
		get duration() {
			return prefersReducedMotion.current ? 0 : 680;
		},
		easing: cubicInOut
	});
	const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });
</script>

<section class="traffic" aria-label="Statistik kunjungan">
	<header>
		<div>
			<h3>Sumber kunjungan</h3>
			<div class="metric">
				<strong>{Math.round(metrics.current.total).toLocaleString('id-ID')}</strong>
				<span class:negative={delta < 0}>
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
					{percent.format(metrics.current.delta)}
				</span>
			</div>
			<p>dibanding {days} hari sebelumnya</p>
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
	<DonutChart
		duration={680}
		label="Sumber kunjungan"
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
		margin-bottom: 20px;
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
	.metric .negative {
		color: #aa392f;
	}
	.negative svg {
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
