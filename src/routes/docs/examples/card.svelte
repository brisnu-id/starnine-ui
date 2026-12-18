<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
</script>

<Card title="Aduan saya">
	{#snippet actions()}
		<Button variant="outline">Buat aduan</Button>
	{/snippet}
	Tidak bisa masuk ke Persuratan. Sedang ditinjau tim support.
</Card>
