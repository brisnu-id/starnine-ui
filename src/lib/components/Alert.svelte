<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		tone?: 'success' | 'info' | 'warning' | 'danger';
		title?: string;
		children: Snippet;
	}

	let { tone = 'info', title, children }: Props = $props();
</script>

<div class={['nu-alert', `nu-alert-${tone}`]} role={tone === 'danger' ? 'alert' : 'status'}>
	{#if title}<strong class="nu-alert-title">{title}</strong>{/if}
	{@render children()}
</div>
