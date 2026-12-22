<script lang="ts">
	import LiquidChrome from '#lib/effects/LiquidChrome.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<LiquidChrome />
	<h2 class="headline">Satu data untuk semua layanan</h2>
</div>

<style>
	.headline {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		margin: 0;
		padding: 24px;
		color: #ffffff;
		font-size: 32px;
		text-align: center;
		text-shadow: 0 2px 24px rgb(10 10 10 / 0.6);
		pointer-events: none;
	}
</style>
