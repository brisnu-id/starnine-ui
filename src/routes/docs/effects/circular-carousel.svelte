<script lang="ts">
	import CircularCarousel, {
		type CircularCarouselItem
	} from '#lib/effects/CircularCarousel.svelte';

	const items: CircularCarouselItem[] = [
		{
			src: '/effects/demo/day-landscape.webp',
			alt: 'Ladang kuning di bawah langit biru',
			title: 'Hamparan Ladang',
			subtitle: 'Lanskap'
		},
		{
			src: '/effects/demo/day-portrait.webp',
			alt: 'Dermaga kayu yang menjorok ke laut',
			title: 'Dermaga Pagi',
			subtitle: 'Pesisir'
		},
		{
			src: '/effects/demo/day-sky.webp',
			alt: 'Awan dan cahaya jam keemasan',
			title: 'Awan Senja',
			subtitle: 'Langit'
		},
		{
			src: '/effects/demo/night-landscape.webp',
			alt: 'Ladang kuning diterangi bulan',
			title: 'Ladang Bulan',
			subtitle: 'Lanskap'
		},
		{
			src: '/effects/demo/night-portrait.webp',
			alt: 'Dermaga saat senja',
			title: 'Dermaga Senja',
			subtitle: 'Pesisir'
		},
		{
			src: '/effects/demo/night-sky.webp',
			alt: 'Langit malam dengan awan gelap',
			title: 'Langit Malam',
			subtitle: 'Langit'
		}
	];
</script>

<div style="width: 100%; height: 420px; position: relative;">
	<CircularCarousel {items} captions />
</div>
