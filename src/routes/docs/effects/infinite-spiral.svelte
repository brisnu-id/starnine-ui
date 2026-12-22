<script lang="ts">
	import InfiniteSpiral from '#lib/effects/InfiniteSpiral.svelte';

	const items = [
		{ src: '/effects/demo/day-sky.webp', alt: 'Langit pagi' },
		{ src: '/effects/demo/day-landscape.webp', alt: 'Lanskap siang' },
		{ src: '/effects/demo/day-portrait.webp', alt: 'Potret siang' },
		{ src: '/effects/demo/night-sky.webp', alt: 'Langit malam' },
		{ src: '/effects/demo/night-landscape.webp', alt: 'Lanskap malam' },
		{ src: '/effects/demo/night-portrait.webp', alt: 'Potret malam' },
		{ src: '/effects/demo/cs1.webp', alt: 'Studi kasus pertama' },
		{ src: '/effects/demo/cs2.webp', alt: 'Studi kasus kedua' },
		{ src: '/effects/demo/cs3.webp', alt: 'Studi kasus ketiga' },
		{ src: '/effects/demo/poster.webp', alt: 'Poster layanan' }
	];
</script>

<div style="width: 100%; height: 480px; position: relative;">
	<InfiniteSpiral {items} animationMode="all" cardWidth={120} cardHeight={120} />
</div>
