<script lang="ts">
	import CopyButton from './CopyButton.svelte';

	let { code }: { code: string } = $props();
</script>

<div class="nu-card flex items-start gap-3 bg-(--nu-stone) p-3">
	<pre class="m-0 max-h-96 min-w-0 flex-1 self-center overflow-auto text-sm leading-relaxed"><code
			>{code}</code
		></pre>
	<CopyButton text={code} />
</div>
