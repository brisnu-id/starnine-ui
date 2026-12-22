<script lang="ts">
	import MorphSlider from '#lib/effects/MorphSlider.svelte';

	const items = [
		{ image: '/effects/demo/day-landscape.webp', caption: 'Padang pagi' },
		{ image: '/effects/demo/night-landscape.webp', caption: 'Bulan terbit' },
		{ image: '/effects/demo/day-sky.webp', caption: 'Langit cerah' },
		{ image: '/effects/demo/night-sky.webp', caption: 'Bintang malam' }
	];
</script>

<div style="width: 100%; height: 420px; position: relative;">
	<MorphSlider {items} radius={0} />
</div>
