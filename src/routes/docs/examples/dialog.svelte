<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';

	let open = $state(false);
	let closed = $state(false);
</script>

<div class="ticket">
	<span class={['nu-badge', closed ? 'nu-badge-success' : 'nu-badge-info']} role="status">
		{closed ? 'Selesai' : 'Dikerjakan'}
	</span>
	<h3>Gagal mengunggah berkas</h3>
	<p>{closed ? 'Aduan sudah ditutup.' : 'Tutup aduan jika masalah sudah teratasi.'}</p>
	{#if closed}
		<Button variant="outline" onclick={() => (closed = false)}>Buka kembali</Button>
	{:else}
		<Button variant="outline" onclick={() => (open = true)}>Tutup aduan</Button>
	{/if}
</div>
<Dialog bind:open title="Tutup aduan?">
	<p>Aduan yang ditutup tidak dikerjakan lagi.</p>
	{#snippet actions()}
		<Button variant="outline" onclick={() => (open = false)}>Batal</Button>
		<Button
			variant="danger"
			onclick={() => {
				open = false;
				closed = true;
			}}
		>
			Tutup aduan
		</Button>
	{/snippet}
</Dialog>

<style>
	.ticket {
		background: #fff;
		border: 1px solid var(--nu-line);
		border-radius: 4px;
		width: min(100%, 420px);
		padding: 24px;
	}
	.ticket h3 {
		margin: 14px 0 6px;
		font: 600 22px/1.3 var(--nu-font-heading);
		letter-spacing: -0.04em;
	}
	.ticket p {
		margin-bottom: 22px;
		color: var(--nu-ink-soft);
	}
	@media (max-width: 740px) {
		.ticket {
			padding: 16px;
		}
	}
</style>
