<script lang="ts">
	import SquishSwitch from '#lib/effects/SquishSwitch.svelte';

	let airplane = $state(false);
</script>

<div style="display: grid; gap: 20px; justify-items: center; padding: 64px 24px;">
	<SquishSwitch label="Mode luring" checked={airplane} onChange={(value) => (airplane = value)} />
	<SquishSwitch label="Notifikasi laporan" defaultChecked />
	<p class="nu-page-description">Ketuk atau seret tuasnya ke samping.</p>
</div>
