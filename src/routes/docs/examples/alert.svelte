<script lang="ts">
	import Alert from '#lib/components/Alert.svelte';
</script>

<div class="grid gap-3">
	<Alert tone="success" title="Tersimpan">Perubahan profil sudah disimpan.</Alert>
	<Alert tone="info">Tim support membalas di hari kerja.</Alert>
	<Alert tone="warning" title="Belum lengkap">Lampirkan tangkapan layar bila ada.</Alert>
	<Alert tone="danger" title="Gagal mengirim">Periksa koneksi lalu coba lagi.</Alert>
</div>
