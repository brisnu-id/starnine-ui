<script lang="ts">
	import SlideCommit from '#lib/effects/SlideCommit.svelte';

	// stands in for a request to the server
	const send = () => new Promise((resolve) => setTimeout(resolve, 1200));
</script>

<div style="display: grid; gap: 16px; justify-items: center; padding: 72px 24px;">
	<SlideCommit
		label="Geser untuk mengirim laporan"
		doneLabel="Laporan terkirim"
		errorLabel="Gagal mengirim"
		width={300}
		onConfirm={send}
	/>
	<p class="nu-page-description">Geser sampai ujung, atau fokus lalu tekan End.</p>
</div>
