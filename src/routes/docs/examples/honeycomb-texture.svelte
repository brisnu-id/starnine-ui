<script lang="ts">
	import HoneycombTexture from '#lib/components/HoneycombTexture.svelte';

	let props: import('svelte').ComponentProps<typeof HoneycombTexture> = $props();
</script>

<div class="relative isolate min-h-60 w-full rounded">
	<HoneycombTexture {...props} />
</div>
