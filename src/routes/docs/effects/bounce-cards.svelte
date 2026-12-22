<script lang="ts">
	import BounceCards from '#lib/effects/BounceCards.svelte';

	const images = [
		{ src: '/effects/demo/day-sky.webp', alt: 'Langit senja' },
		{ src: '/effects/demo/night-sky.webp', alt: 'Langit malam berawan' },
		{ src: '/effects/demo/day-landscape.webp', alt: 'Ladang bunga kuning' },
		{ src: '/effects/demo/night-landscape.webp', alt: 'Ladang di bawah bulan' },
		{ src: '/effects/demo/day-portrait.webp', alt: 'Dermaga di atas laut' }
	];
</script>

<div style="display: grid; place-items: center; height: 420px;">
	<BounceCards {images} containerWidth={560} containerHeight={340} cardSize={190} />
</div>
