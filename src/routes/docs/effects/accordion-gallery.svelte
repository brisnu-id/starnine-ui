<script lang="ts">
	import AccordionGallery from '#lib/effects/AccordionGallery.svelte';

	const items = [
		{ image: '/effects/demo/day-sky.webp', label: 'Pagi di loket' },
		{ image: '/effects/demo/night-sky.webp', label: 'Ruang data' },
		{ image: '/effects/demo/day-landscape.webp', label: 'Layanan desa' },
		{ image: '/effects/demo/night-landscape.webp', label: 'Jaga malam' },
		{ image: '/effects/demo/day-portrait.webp', label: 'Pelabuhan' }
	];
</script>

<div style="width: 100%; padding: 24px; box-sizing: border-box;">
	<AccordionGallery {items} height={380} />
</div>
