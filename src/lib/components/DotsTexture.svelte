<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Texture from './Texture.svelte';

	let { cellSize = 20, ...props }: Omit<ComponentProps<typeof Texture>, 'shape'> = $props();
</script>

<Texture {...props} shape="dot" {cellSize} />
