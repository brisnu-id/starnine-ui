<script lang="ts">
	import DotsTexture from '#lib/components/DotsTexture.svelte';

	let props: import('svelte').ComponentProps<typeof DotsTexture> = $props();
</script>

<div class="relative isolate min-h-60 w-full rounded">
	<DotsTexture {...props} />
</div>
