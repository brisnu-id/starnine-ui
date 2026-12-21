<script lang="ts">
	import CopyButton from './CopyButton.svelte';

	// without `html` (no Shiki in the browser) the code is shown plain
	let { code, html }: { code: string; html?: string } = $props();
</script>

<div class="nu-card flex items-start gap-3 bg-(--nu-stone) p-3">
	<div class="min-w-0 flex-1 self-center">
		{#if html}
			<!-- eslint-disable-next-line svelte/no-at-html-tags -- our own code, escaped by Shiki -->
			{@html html}
		{:else}
			<pre class="shiki"><code>{code}</code></pre>
		{/if}
	</div>
	<CopyButton text={code} />
</div>
