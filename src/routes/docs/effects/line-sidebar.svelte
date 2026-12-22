<script lang="ts">
	import LineSidebar from '#lib/effects/LineSidebar.svelte';

	const items = ['Beranda', 'Layanan publik', 'Perizinan', 'Laporan warga', 'Pengaduan', 'Panduan'];
</script>

<div style="padding: 48px 40px;">
	<LineSidebar {items} defaultActive={1} />
</div>
