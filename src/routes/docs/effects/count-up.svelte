<script lang="ts">
	import CountUp from '#lib/effects/CountUp.svelte';
</script>

<div style="display: grid; justify-items: center; gap: 4px; padding: 56px 24px;">
	<CountUp
		to={12480}
		separator="."
		mode="roll"
		replayOnHover
		style="font-family: var(--nu-font-heading); font-size: 4.5rem; font-weight: 600;"
	/>
	<p class="nu-page-description">Laporan selesai bulan ini</p>
</div>
