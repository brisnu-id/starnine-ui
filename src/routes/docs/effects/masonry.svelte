<script lang="ts">
	import Masonry, { type MasonryItem } from '#lib/effects/Masonry.svelte';

	const items: MasonryItem[] = [
		{ id: 1, img: '/effects/demo/day-portrait.webp', width: 960, height: 1200, title: 'Dermaga pagi', description: 'Pelabuhan Sunda Kelapa' },
		{ id: 2, img: '/effects/demo/night-landscape.webp', width: 1536, height: 1024, title: 'Padang malam' },
		{ id: 3, img: '/effects/demo/day-sky.webp', width: 1536, height: 1024, title: 'Langit cerah', description: 'Prakiraan cuaca' },
		{ id: 4, img: '/effects/demo/person.webp', width: 732, height: 914, title: 'Petugas lapangan' },
		{ id: 5, img: '/effects/demo/night-portrait.webp', width: 960, height: 1200, title: 'Lampu kota' },
		{ id: 6, img: '/effects/demo/day-landscape.webp', width: 1536, height: 1024, title: 'Lahan pertanian' },
		{ id: 7, img: '/effects/demo/cs1.webp', width: 1201, height: 631, title: 'Studi kasus' },
		{ id: 8, img: '/effects/demo/night-sky.webp', width: 1536, height: 1024, title: 'Bintang malam' }
	];
</script>

<div style="width: 100%; height: 440px; padding: 16px; overflow-y: auto; box-sizing: border-box;">
	<Masonry {items} columnWidth={170} />
</div>
