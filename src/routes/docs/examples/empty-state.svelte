<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<EmptyState title="Belum ada aduan" description="Aduan yang kamu kirim muncul di sini.">
	{#snippet actions()}
		<Button>Buat aduan</Button>
	{/snippet}
</EmptyState>
