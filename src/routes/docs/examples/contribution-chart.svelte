<script lang="ts">
	import ContributionChart from '#lib/components/ContributionChart.svelte';
	const views = { both: 'Gabungan', '3d': '3D', calendar: 'Kalender' };
	let view = $state<keyof typeof views>('both');
	let refresh = $state(0);
	const data = Array.from({ length: 365 }, (_, i) => {
		const wave = Math.sin(i * 23.5) * Math.cos(i * 0.21);
		return {
			date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
			value:
				i === 153
					? 53
					: wave > 0 || (i > 128 && i < 145) || i >= 361
						? 1 + Math.round(Math.abs(wave) ** 2 * (i > 95 && i < 215 ? 46 : 18))
						: 0
		};
	});
</script>

<div style="width:100%;min-width:0">
	<div class="nu-actions" style="margin-bottom:20px">
		{#each Object.entries(views) as [key, title] (key)}
			<button
				type="button"
				class="nu-btn nu-btn-sm"
				class:nu-btn-primary={view === key}
				class:nu-btn-outline={view !== key}
				aria-pressed={view === key}
				onclick={() => (view = key as keyof typeof views)}
			>
				{title}
			</button>
		{/each}
		<button
			type="button"
			class="nu-btn nu-btn-sm nu-btn-outline replay"
			aria-label="Refresh pratinjau"
			title="Refresh pratinjau"
			onclick={() => refresh++}
		>
			{#key refresh}
				<svg
					class:spin={refresh > 0}
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8M21 3v5h-5" />
				</svg>
			{/key}
		</button>
	</div>
	{#key refresh}
		<ContributionChart {data} {view} />
	{/key}
</div>

<style>
	.replay {
		margin-left: auto;
		width: 32px;
		padding: 0;
	}
	@media (prefers-reduced-motion: no-preference) {
		.spin {
			animation: spin 450ms ease-out;
		}
	}
	@keyframes spin {
		from {
			transform: rotate(-360deg);
		}
	}
</style>
