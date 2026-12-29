<script lang="ts">
	import DiamondTexture from '#lib/components/DiamondTexture.svelte';

	let props: import('svelte').ComponentProps<typeof DiamondTexture> = $props();
</script>

<div class="relative isolate min-h-60 w-full rounded">
	<DiamondTexture {...props} />
</div>
