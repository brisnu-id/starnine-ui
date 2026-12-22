<script lang="ts">
	import Carousel from '#lib/effects/Carousel.svelte';

	const items = [
		{
			id: 1,
			image: '/effects/demo/day-landscape.webp',
			title: 'Layanan keliling',
			description: 'Petugas datang ke desa saat musim tanam.'
		},
		{
			id: 2,
			image: '/effects/demo/night-landscape.webp',
			title: 'Pusat data malam hari',
			description: 'Cadangan berjalan selagi kantor tutup.'
		},
		{
			id: 3,
			image: '/effects/demo/day-portrait.webp',
			title: 'Loket yang lebih singkat',
			description: 'Antrean pagi selesai separuh waktu.'
		},
		{
			id: 4,
			image: '/effects/demo/night-portrait.webp',
			title: 'Laporan selesai',
			description: 'Satu data untuk semua layanan.'
		}
	];
</script>

<div style="width: 100%; display: grid; place-items: center; padding: 40px 24px;">
	<Carousel {items} baseWidth={420} aspectRatio={1.3} indicator="bars" arrows loop autoplay theme="light" />
</div>
