<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
</script>

<PageHeader eyebrow="Helpdesk" title="Aduan saya" description="Semua aduan yang pernah kamu kirim.">
	{#snippet actions()}
		<Button>Buat aduan</Button>
	{/snippet}
</PageHeader>
