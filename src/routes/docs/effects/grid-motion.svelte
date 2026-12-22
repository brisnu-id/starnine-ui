<script lang="ts">
	import GridMotion from '#lib/effects/GridMotion.svelte';

	const items = [
		'/effects/demo/day-sky.webp',
		'Satu data',
		'/effects/demo/day-landscape.webp',
		'Layanan publik',
		'/effects/demo/night-sky.webp',
		'Laporan selesai',
		'/effects/demo/night-landscape.webp',
		'Transparan',
		'/effects/demo/day-portrait.webp',
		'Terintegrasi',
		'/effects/demo/night-portrait.webp',
		'Cepat'
	];
</script>

<div style="width: 100%; height: 420px; position: relative; background: #0a0a0a;">
	<GridMotion {items} />
</div>
