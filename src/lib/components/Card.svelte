<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title?: string;
		actions?: Snippet;
		children: Snippet;
	}

	let { title, actions, children }: Props = $props();
</script>

<div class="nu-card">
	{#if title || actions}
		<div class="nu-card-header">
			{#if title}<h3 class="nu-card-title">{title}</h3>{/if}
			{@render actions?.()}
		</div>
	{/if}
	<div class="nu-card-body">{@render children()}</div>
</div>
