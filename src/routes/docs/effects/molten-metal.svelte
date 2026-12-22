<script lang="ts">
	import MoltenMetal from '#lib/effects/MoltenMetal.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<MoltenMetal />
	<h2 class="headline">Laporan selesai, siap dikirim</h2>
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
		pointer-events: none;
	}
</style>
