<script lang="ts">
	import { Tween, prefersReducedMotion } from 'svelte/motion';
	import { cubicInOut } from 'svelte/easing';
	import LineChart from '#lib/components/LineChart.svelte';

	const registrations = [
		32, 46, 41, 55, 44, 38, 34, 51, 47, 56, 63, 49, 40, 43, 52, 68, 57, 45, 58, 66, 73, 59, 51, 47,
		54, 68, 64, 72, 81, 62, 39, 51, 64, 61, 47, 53, 79, 88, 71, 52, 46, 59, 65, 62, 78, 93, 85, 66,
		63, 72, 81, 67, 53, 69, 86, 82, 76, 89, 97, 91
	];
	let days = $state(30);
	const data = registrations.slice(-30).map((value, i) => ({ label: i + 1 + ' Jun', value }));
	const periods = [7, 14, 30];
	const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
	const total = $derived(sum(registrations.slice(-days)));
	const previous = $derived(sum(registrations.slice(-days * 2, -days)));
	const delta = $derived((total - previous) / previous);
	const metrics = Tween.of(() => ({ total, delta }), {
		get duration() {
			return prefersReducedMotion.current ? 0 : 680;
		},
		easing: cubicInOut
	});
	const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });
</script>

<section class="traffic" aria-label="Statistik pendaftar">
	<header>
		<div>
			<h3>Pendaftar harian</h3>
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
	<LineChart
		windowSize={days}
		label="Pendaftar harian"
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
