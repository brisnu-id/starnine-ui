<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		tone?: 'neutral' | 'success' | 'info' | 'cyan' | 'warning' | 'danger' | 'accent';
		children: Snippet;
	}

	let { tone = 'neutral', children }: Props = $props();
</script>

<span class={['nu-badge', `nu-badge-${tone}`]}>{@render children()}</span>
