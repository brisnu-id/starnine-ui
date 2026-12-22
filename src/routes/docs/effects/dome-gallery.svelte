<script lang="ts">
	import DomeGallery from '#lib/effects/DomeGallery.svelte';

	const images = [
		{ src: '/effects/demo/day-sky.webp', alt: 'Langit pagi di atas kantor layanan' },
		{ src: '/effects/demo/night-sky.webp', alt: 'Langit malam di atas pusat data' },
		{ src: '/effects/demo/day-landscape.webp', alt: 'Lanskap kota saat siang' },
		{ src: '/effects/demo/night-landscape.webp', alt: 'Lanskap kota saat malam' },
		{ src: '/effects/demo/day-portrait.webp', alt: 'Petugas loket yang sedang melayani warga' },
		{ src: '/effects/demo/night-portrait.webp', alt: 'Petugas jaga malam di ruang kontrol' }
	];
</script>

<div style="width: 100%; height: 480px; background: #0a0a0a;">
	<DomeGallery {images} />
</div>
