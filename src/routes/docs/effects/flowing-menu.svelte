<script lang="ts">
	import FlowingMenu from '#lib/effects/FlowingMenu.svelte';

	const items = [
		{ text: 'Layanan', link: '#', image: '/effects/demo/day-sky.webp' },
		{ text: 'Pengaduan', link: '#', image: '/effects/demo/day-landscape.webp' },
		{ text: 'Data Terbuka', link: '#', image: '/effects/demo/day-portrait.webp' },
		{ text: 'Kontak', link: '#', image: '/effects/demo/night-sky.webp' }
	];
</script>

<div style="width: 100%; height: 420px; position: relative;">
	<FlowingMenu {items} />
</div>
