<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		eyebrow?: string;
		description?: string;
		actions?: Snippet;
	}

	let { title, eyebrow, description, actions }: Props = $props();
</script>

<header class="nu-page-header">
	<div>
		{#if eyebrow}<p class="nu-label-mono">{eyebrow}</p>{/if}
		<h1 class="nu-page-title">{title}</h1>
		{#if description}<p class="nu-page-description">{description}</p>{/if}
	</div>
	{#if actions}<div class="nu-actions">{@render actions()}</div>{/if}
</header>
