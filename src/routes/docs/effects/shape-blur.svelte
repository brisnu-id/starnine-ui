<script lang="ts">
	import ShapeBlur from '#lib/effects/ShapeBlur.svelte';
</script>

<div style="width: 100%; height: 420px; position: relative;">
	<ShapeBlur shape="star" sides={5} size={0.6} roundness={0.4} fill echoes={3} spacing={14} />
</div>
