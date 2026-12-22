<script lang="ts">
	import ChromaGrid, { type ChromaItem } from '#lib/effects/ChromaGrid.svelte';

	const items: ChromaItem[] = [
		{
			image: '/effects/demo/day-landscape.webp',
			title: 'Hamparan Sawah',
			subtitle: 'Siang hari',
			accent: '#3dca8f'
		},
		{
			image: '/effects/demo/day-portrait.webp',
			title: 'Dermaga Pagi',
			subtitle: 'Langit cerah',
			accent: '#19b378'
		},
		{
			image: '/effects/demo/day-sky.webp',
			title: 'Langit Terbuka',
			subtitle: 'Jam keemasan',
			accent: '#6fddad'
		},
		{
			image: '/effects/demo/night-landscape.webp',
			title: 'Hamparan Sawah',
			subtitle: 'Bulan terbit',
			accent: '#149e69'
		},
		{
			image: '/effects/demo/night-portrait.webp',
			title: 'Dermaga Senja',
			subtitle: 'Senja',
			accent: '#976bfc'
		},
		{
			image: '/effects/demo/night-sky.webp',
			title: 'Langit Terbuka',
			subtitle: 'Jam biru',
			accent: '#0f8a5b'
		}
	];
</script>

<div style="width: 100%; padding: 24px; background: #0a0a0a;">
	<ChromaGrid {items} minCardWidth={140} />
</div>
