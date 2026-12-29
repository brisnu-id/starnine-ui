<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Texture from './Texture.svelte';

	let { cellSize = 108, ...props }: Omit<ComponentProps<typeof Texture>, 'shape'> = $props();
</script>

<Texture {...props} shape="star" {cellSize} />
