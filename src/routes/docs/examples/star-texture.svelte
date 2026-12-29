<script lang="ts">
	import StarTexture from '#lib/components/StarTexture.svelte';

	let props: import('svelte').ComponentProps<typeof StarTexture> = $props();
</script>

<div class="relative isolate min-h-60 w-full rounded">
	<StarTexture {...props} />
</div>
