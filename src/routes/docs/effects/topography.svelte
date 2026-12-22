<script lang="ts">
	import Topography from '#lib/effects/Topography.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<Topography />
	<h2 class="headline">Pantau setiap wilayah dari satu peta</h2>
</div>

<style>
	.headline {
		position: absolute;
		inset: 0 0 auto;
		margin: 0;
		padding: 40px 24px;
		color: #ffffff;
		font-size: 30px;
		text-align: center;
		pointer-events: none;
	}
</style>
