<script lang="ts">
	import ModelViewer from '#lib/effects/ModelViewer.svelte';
</script>

<div style="width: 100%; height: 420px;">
	<ModelViewer
		url="/effects/3d/sneaker.glb"
		width="100%"
		height="100%"
		startAngle={-35}
		tilt={12}
		environment="studio"
	/>
</div>
