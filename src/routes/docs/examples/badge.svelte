<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	const sizes = ['sm', 'md', 'lg'] as const;
</script>

<div>
	<div class="nu-actions">
		<Badge>Diterima</Badge>
		<Badge tone="cyan">Ditinjau</Badge>
		<Badge tone="warning">Diteruskan</Badge>
		<Badge tone="info">Dikerjakan</Badge>
		<Badge tone="success">Selesai</Badge>
		<Badge tone="danger">Ditutup</Badge>
		<Badge tone="accent">Baru</Badge>
	</div>
	<h2>Size</h2>
	<div class="nu-actions sizes">
		{#each sizes as size (size)}
			<div>
				<Badge tone="success" {size}>Selesai</Badge>
				<span>{size}</span>
			</div>
		{/each}
	</div>
</div>

<style>
	h2 {
		margin: 24px 0 8px;
		font: 600 14px/20px var(--nu-font-sans);
	}
	.nu-actions {
		gap: 12px;
	}
	.sizes {
		align-items: end;
	}
	.sizes > div {
		display: grid;
		justify-items: center;
		gap: 4px;
	}
	.sizes span {
		color: var(--nu-ink-soft);
		font: 400 12px/16px var(--nu-font-mono);
	}
</style>
