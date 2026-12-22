<script lang="ts">
	import GhostFibers from '#lib/effects/GhostFibers.svelte';
</script>

<div style="width: 100%; height: 420px; position: relative; background: #0a0a0a;">
	<GhostFibers secondaryColor="#976bfc" />
	<div
		style="position: absolute; inset: 0; display: grid; place-content: center; text-align: center; pointer-events: none;"
	>
		<p class="nu-heading" style="color: #fff;">Satu data untuk semua layanan</p>
	</div>
</div>
