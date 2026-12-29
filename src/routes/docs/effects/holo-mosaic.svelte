<script lang="ts">
	import HoloMosaic from '#lib/effects/HoloMosaic.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<HoloMosaic />
	<div class="overlay">
		<h2>Satu data untuk semua layanan</h2>
	</div>
</div>

<style>
	.overlay {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		pointer-events: none;
	}
	h2 {
		margin: 0;
		padding: 12px 20px;
		border-radius: var(--nu-radius-control, 4px);
		background: rgb(10 10 10 / 0.7);
		color: #ffffff;
		font-size: 28px;
		text-align: center;
	}
</style>
