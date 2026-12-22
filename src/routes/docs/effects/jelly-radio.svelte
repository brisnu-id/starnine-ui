<script lang="ts">
	import JellyRadio from '#lib/effects/JellyRadio.svelte';

	const levels = ['Mati', 'Rendah', 'Sedang', 'Tinggi', 'Maks'];
	let level = $state('Rendah');
</script>

<div style="display: grid; place-items: center; min-height: 240px; padding: 48px 24px;">
	<JellyRadio items={levels} value={level} onChange={(next) => (level = next)} ariaLabel="Prioritas laporan" />
</div>
