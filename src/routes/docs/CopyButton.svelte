<script lang="ts">
	import Button from '#lib/components/Button.svelte';

	let { text, label = 'Salin' }: { text: string; label?: string } = $props();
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

<Button variant="outline" onclick={copy}><span aria-live="polite">{result || label}</span></Button>
