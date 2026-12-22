<script lang="ts">
	import ScrollStack from '#lib/effects/ScrollStack.svelte';
</script>

{#snippet collect()}
	<p class="nu-heading">1. Kumpulkan data</p>
	<p class="nu-page-description">Satu formulir untuk semua layanan, tanpa input berulang.</p>
{/snippet}
{#snippet verify()}
	<p class="nu-heading">2. Verifikasi</p>
	<p class="nu-page-description">Petugas memeriksa berkas dan menandainya selesai.</p>
{/snippet}
{#snippet publish()}
	<p class="nu-heading">3. Terbitkan</p>
	<p class="nu-page-description">Laporan siap dibagikan dan diunduh warga.</p>
{/snippet}
{#snippet archive()}
	<p class="nu-heading">4. Arsipkan</p>
	<p class="nu-page-description">Semua riwayat tersimpan rapi dan mudah dicari.</p>
{/snippet}

<div style="height: 480px; position: relative;">
	<ScrollStack
		itemDistance={40}
		stackPosition="10%"
		itemStackDistance={22}
		dimAmount={0.15}
		cards={[
			{ content: collect, style: 'height: 260px; background: var(--nu-brand-50, #e9fbf3);' },
			{ content: verify, style: 'height: 260px; background: var(--nu-brand-100, #d0f6e4);' },
			{ content: publish, style: 'height: 260px; background: var(--nu-brand-200, #a3eccb);' },
			{ content: archive, style: 'height: 260px; background: var(--nu-brand-300, #6fddad);' }
		]}
	/>
</div>
