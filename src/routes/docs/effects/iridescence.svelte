<script lang="ts">
	import Iridescence from '#lib/effects/Iridescence.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px;">
	<Iridescence speed={0.8} />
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
		color: #0a0a0a;
		font-size: 32px;
		text-align: center;
		pointer-events: none;
	}
</style>
