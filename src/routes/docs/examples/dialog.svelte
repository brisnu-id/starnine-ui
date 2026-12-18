<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';

	let open = $state(false);
</script>

<Button variant="outline" onclick={() => (open = true)}>Tutup aduan</Button>

<Dialog bind:open title="Tutup aduan?">
	<p>Aduan yang ditutup tidak dikerjakan lagi.</p>
	{#snippet actions()}
		<Button variant="outline" onclick={() => (open = false)}>Batal</Button>
		<Button variant="danger" onclick={() => (open = false)}>Tutup aduan</Button>
	{/snippet}
</Dialog>
