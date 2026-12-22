<script lang="ts">
	import PlasmaWave from '#lib/effects/PlasmaWave.svelte';
</script>

<div style="width: 100%; height: 420px; position: relative; background: #0a0a0a;">
	<PlasmaWave colors={['#19b378', '#976bfc']} />
	<div
		style="position: absolute; inset: 0; display: grid; place-content: center; text-align: center; pointer-events: none;"
	>
		<p class="nu-heading" style="color: #fff;">Laporan selesai</p>
	</div>
</div>
