<script lang="ts">
	import GridTexture from '#lib/components/GridTexture.svelte';

	let props: import('svelte').ComponentProps<typeof GridTexture> = $props();
</script>

<div class="relative isolate min-h-60 w-full rounded">
	<GridTexture {...props} />
</div>
