<script lang="ts">
	import FuseButton from '#lib/effects/FuseButton.svelte';
</script>

<div style="display: grid; place-items: center; min-height: 240px; padding: 48px 24px;">
	<FuseButton label="Arsipkan laporan" undoLabel="Urungkan" doneLabel="Laporan diarsipkan" undoWindow={5000} />
</div>
