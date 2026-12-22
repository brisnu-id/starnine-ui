<script lang="ts">
	import OrbitImages from '#lib/effects/OrbitImages.svelte';

	const images = [
		'/effects/demo/day-landscape.webp',
		'/effects/demo/night-sky.webp',
		'/effects/demo/day-portrait.webp',
		'/effects/demo/night-landscape.webp',
		'/effects/demo/day-sky.webp',
		'/effects/demo/night-portrait.webp'
	];
</script>

<div style="width: 100%; height: 420px; padding: 24px; box-sizing: border-box;">
	<OrbitImages
		{images}
		height="100%"
		radiusX={340}
		radiusY={80}
		duration={30}
		itemSize={90}
		depth={0.6}
		itemRadius={14}
		showPath
	>
		{#snippet centerContent()}
			<p class="nu-heading">Satu data untuk semua layanan</p>
		{/snippet}
	</OrbitImages>
</div>
