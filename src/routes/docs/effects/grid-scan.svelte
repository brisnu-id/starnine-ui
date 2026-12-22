<script lang="ts">
	import GridScan from '#lib/effects/GridScan.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<GridScan cells={8} depth={3} scanDuration={2.4} scanDelay={1.6} clickEffect="ping" />
	<p
		class="nu-heading"
		style="position: absolute; inset: auto 0 32px; margin: 0; text-align: center; color: #fff; pointer-events: none;"
	>
		Memindai laporan yang belum selesai
	</p>
</div>
