<script lang="ts">
	import MagicBento, { type MagicBentoItem } from '#lib/effects/MagicBento.svelte';

	const items: MagicBentoItem[] = [
		{ title: 'Otomatisasi', description: 'Rampingkan alur kerja', visual: 'automation', rowSpan: 2 },
		{ title: 'Kolaborasi', description: 'Bekerja bersama dengan lancar', visual: 'collaboration', colSpan: 2 },
		{ title: 'Analitik', description: 'Pantau perilaku pengguna', visual: 'analytics' },
		{ title: 'Integrasi', description: 'Hubungkan layanan favorit', visual: 'integration' }
	];
</script>

<!-- the preview shrink-wraps its child, and the grid reads its own width, so the wrapper needs one -->
<div style="box-sizing: border-box; width: 100%; padding: 16px; background: #0a0a0a;">
	<MagicBento {items} columns={3} rowHeight={190} />
</div>
