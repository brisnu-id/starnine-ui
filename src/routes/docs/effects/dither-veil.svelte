<script lang="ts">
	import DitherVeil from '#lib/effects/DitherVeil.svelte';
</script>

<div style="width: 100%; height: 420px; background: #0a0a0a;">
	<DitherVeil src="/effects/demo/day-landscape.webp" fit="cover" revealRadius={140} wander />
</div>
