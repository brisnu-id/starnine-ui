<script lang="ts">
	import type { Snippet } from 'svelte';
	import Button from '#lib/components/Button.svelte';

	let {
		text,
		label = 'Salin',
		children
	}: { text: string; label?: string; children?: Snippet } = $props();
	let result = $state('');

	async function copy() {
		try {
			// navigator.clipboard only exists on https and localhost
			await navigator.clipboard.writeText(text);
			result = 'Tersalin';
		} catch {
			result = 'Gagal menyalin';
		}
		setTimeout(() => (result = ''), 2000);
	}
</script>

{#if children}
	<button
		type="button"
		class="inline-flex min-h-8 items-center px-1 text-sm hover:underline"
		aria-label={result || label}
		title={result || label}
		onclick={copy}
	>
		<span aria-live="polite">{result}</span>
		{#if !result}{@render children()}{/if}
	</button>
{:else}
	<Button variant="outline" onclick={copy}>
		<span aria-live="polite">{result || label}</span>
	</Button>
{/if}
