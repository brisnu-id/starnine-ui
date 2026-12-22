<script lang="ts">
	import StaggeredMenu from '#lib/effects/StaggeredMenu.svelte';

	const items = [
		{ label: 'Beranda', ariaLabel: 'Ke bagian Beranda', link: '#beranda' },
		{ label: 'Layanan', ariaLabel: 'Ke bagian Layanan', link: '#layanan' },
		{ label: 'Laporan', ariaLabel: 'Ke bagian Laporan', link: '#laporan' },
		{ label: 'Kontak', ariaLabel: 'Ke bagian Kontak', link: '#kontak' }
	];
	const socialItems = [
		{ label: 'GitHub', link: 'https://github.com/' },
		{ label: 'LinkedIn', link: 'https://linkedin.com/' },
		{ label: 'Instagram', link: 'https://instagram.com/' }
	];
</script>

<div style="position: relative; width: 100%; height: 540px; background: #f4f4f4;">
	<div style="position: absolute; top: 0; left: 0; padding: 2em;">
		<p class="nu-heading" style="margin: 0; font-size: 1.5rem;">Satu data untuk semua layanan</p>
		<p class="nu-page-description">Buka menu di pojok kanan atas.</p>
	</div>
	<StaggeredMenu {items} {socialItems} />
</div>
