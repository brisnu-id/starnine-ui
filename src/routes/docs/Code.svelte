<script lang="ts">
	import CopyButton from './CopyButton.svelte';

	let { code, html }: { code: string; html: string } = $props();
</script>

<div class="nu-card flex items-start gap-3 bg-(--nu-stone) p-3">
	<div class="min-w-0 flex-1 self-center">
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- our own code, escaped by Shiki -->
		{@html html}
	</div>
	<CopyButton text={code} />
</div>
