<script lang="ts">
	import HalftoneReveal from '#lib/effects/HalftoneReveal.svelte';
</script>

<div style="width: 100%; height: 420px;">
	<HalftoneReveal src="/effects/demo/person.webp" fit="contain" cellSize={6} revealRadius={140} />
</div>
