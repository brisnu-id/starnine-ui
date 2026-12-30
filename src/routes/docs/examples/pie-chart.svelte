<script lang="ts">
	import { Tween, prefersReducedMotion } from 'svelte/motion';
	import { cubicInOut } from 'svelte/easing';
	import PieChart from '#lib/components/PieChart.svelte';

	const modes = { pie: 'Penuh', ring: 'Cincin', semi: 'Setengah' };
	let variant = $state<keyof typeof modes>('pie');
	const periods = [7, 14, 30] as const;
	let days = $state<(typeof periods)[number]>(30);
	const labels = ['Produk', 'Layanan', 'Lisensi', 'Lainnya'];
	const sales = {
		7: { values: [319, 354, 165, 122], previous: 864 },
		14: { values: [762, 531, 258, 273], previous: 1590 },
		30: { values: [1640, 912, 660, 438], previous: 3248 }
	};
	const data = $derived(sales[days].values.map((value, i) => ({ label: labels[i], value })));
	const total = $derived(sales[days].values.reduce((a, b) => a + b, 0));
	const previous = $derived(sales[days].previous);
	const delta = $derived((total - previous) / previous);
	const metrics = Tween.of(() => ({ total, delta }), {
		get duration() {
			return prefersReducedMotion.current ? 0 : 680;
		},
		easing: cubicInOut
	});
	const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });
</script>

<section class="traffic" aria-label="Statistik penjualan">
	<header>
		<div>
			<h3>Total penjualan</h3>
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
	<PieChart label="Total penjualan" {data} {variant} showTotal={false} duration={680} />
	<div class="modes" role="group" aria-label="Bentuk diagram">
		{#each Object.entries(modes) as [key, title] (key)}
			<button
				type="button"
				aria-pressed={variant === key}
				onclick={() => (variant = key as keyof typeof modes)}
			>
				<svg
					aria-hidden="true"
					width="15"
					height="15"
					viewBox="0 0 16 16"
					fill="none"
					stroke="currentColor"
				>
					{#if key === 'pie'}
						<path
							d="M7 1.5A6.5 6.5 0 1 0 14.5 9H7Z M9 1.5V7H14.5A6.5 6.5 0 0 0 9 1.5Z"
							fill="currentColor"
							stroke="none"
						/>
					{:else if key === 'ring'}
						<circle cx="8" cy="8" r="5.5" stroke-width="3" />
					{:else}
						<path d="M2 11a6 6 0 1 1 12 0" stroke-width="3" />
					{/if}
				</svg>
				{title}
			</button>
		{/each}
	</div>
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
	.modes {
		display: flex;
		gap: 4px;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		margin-top: 16px;
	}
	.modes button {
		display: flex;
		gap: 6px;
		align-items: center;
		padding: 7px 11px;
		color: var(--nu-muted, #666);
		border: 1px solid transparent;
	}
	.modes button[aria-pressed='true'] {
		background: white;
		color: var(--nu-brand-800, #08754d);
		border-color: var(--nu-line-strong, #ddd);
	}
	@container (max-width:380px) {
		.modes button {
			padding-inline: 6px;
			gap: 4px;
		}
	}
</style>
