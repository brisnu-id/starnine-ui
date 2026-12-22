<script lang="ts">
	import SlingButton from '#lib/effects/SlingButton.svelte';

	let sent = $state(0);
</script>

<div style="display: grid; gap: 28px; justify-items: center; padding: 80px 24px;">
	<SlingButton ariaLabel="Kirim laporan" onSend={() => sent++} />
	<p class="nu-page-description">
		{sent ? `Laporan terkirim ${sent} kali` : 'Tarik tombol ke bawah lalu lepaskan.'}
	</p>
</div>
