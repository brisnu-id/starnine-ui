<script lang="ts">
	import FlexCarousel from '#lib/effects/FlexCarousel.svelte';

	const items = [
		{ src: '/effects/demo/day-sky.webp', alt: 'Langit senja berawan', title: 'Langit Senja' },
		{ src: '/effects/demo/day-portrait.webp', alt: 'Dermaga di tepi laut', title: 'Dermaga Pagi' },
		{
			src: '/effects/demo/day-landscape.webp',
			alt: 'Ladang bunga kuning',
			title: 'Ladang Bunga',
			subtitle: 'Kebun 04'
		},
		{ src: '/effects/demo/night-portrait.webp', alt: 'Dermaga berlampu', title: 'Dermaga Senja' },
		{ src: '/effects/demo/night-sky.webp', alt: 'Langit malam berbintang', title: 'Malam Biru' }
	];
</script>

<div style="width: 100%; height: 420px; position: relative;">
	<FlexCarousel {items} />
</div>
