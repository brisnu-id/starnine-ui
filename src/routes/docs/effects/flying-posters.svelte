<script lang="ts">
	import FlyingPosters from '#lib/effects/FlyingPosters.svelte';

	const items = [
		'/effects/demo/day-portrait.webp',
		'/effects/demo/night-landscape.webp',
		'/effects/demo/day-sky.webp',
		'/effects/demo/day-landscape.webp',
		'/effects/demo/night-portrait.webp'
	];
</script>

<div style="width: 100%; height: 420px; background: #0a0a0a;">
	<FlyingPosters {items} planeWidth={200} planeHeight={260} columns={3} columnGap={32} radius={12} speed={30} />
</div>
