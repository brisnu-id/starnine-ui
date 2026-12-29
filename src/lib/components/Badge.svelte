<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		size?: 'sm' | 'md' | 'lg';
		tone?: 'neutral' | 'success' | 'info' | 'cyan' | 'warning' | 'danger' | 'accent';
		children: Snippet;
	}

	let { tone = 'neutral', size = 'md', children }: Props = $props();
</script>

<span data-size={size} class={['nu-badge', `nu-badge-${tone}`]}>{@render children()}</span>
