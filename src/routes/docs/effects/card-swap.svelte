<script lang="ts">
	import CardSwap from '#lib/effects/CardSwap.svelte';

	const items = [
		{ title: 'Langit senja', image: '/effects/demo/day-sky.webp', alt: 'Langit senja berawan' },
		{ title: 'Ladang bunga', image: '/effects/demo/day-landscape.webp', alt: 'Ladang bunga kuning' },
		{ title: 'Dermaga', image: '/effects/demo/day-portrait.webp', alt: 'Dermaga di tepi laut' },
		{ title: 'Malam biru', image: '/effects/demo/night-sky.webp', alt: 'Langit malam' }
	];
</script>

<div style="width: 100%; height: 420px; position: relative;">
	<CardSwap {items} width={360} height={260} theme="light" />
</div>
