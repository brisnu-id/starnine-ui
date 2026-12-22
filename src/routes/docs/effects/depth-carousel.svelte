<script lang="ts">
	import DepthCarousel from '#lib/effects/DepthCarousel.svelte';

	const items = [
		{ image: '/effects/demo/day-sky.webp', alt: 'Langit pagi di atas kantor layanan' },
		{ image: '/effects/demo/day-landscape.webp', alt: 'Lanskap kota saat siang' },
		{ image: '/effects/demo/day-portrait.webp', alt: 'Petugas loket yang sedang melayani warga' },
		{ image: '/effects/demo/night-sky.webp', alt: 'Langit malam di atas pusat data' },
		{ image: '/effects/demo/night-landscape.webp', alt: 'Lanskap kota saat malam' },
		{ image: '/effects/demo/night-portrait.webp', alt: 'Petugas jaga malam di ruang kontrol' }
	];
</script>

<div style="width: 100%; height: 460px; background: #0a0a0a;">
	<DepthCarousel {items} autoplay />
</div>
