<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		description?: string;
		actions?: Snippet;
	}

	let { title, description, actions }: Props = $props();
</script>

<div class="nu-empty">
	<p class="nu-empty-title">{title}</p>
	{#if description}<p class="nu-empty-description">{description}</p>{/if}
	{#if actions}<div class="nu-actions">{@render actions()}</div>{/if}
</div>
