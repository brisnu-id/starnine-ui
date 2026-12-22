<script lang="ts">
	import ShapeGrid from '#lib/effects/ShapeGrid.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<ShapeGrid shape="square" direction="diagonal" cellSize={40} />
	<p
		class="nu-heading"
		style="position: absolute; inset: auto 0 32px; margin: 0; text-align: center; color: #fff; pointer-events: none;"
	>
		Setiap sudut layanan, terhubung
	</p>
</div>
