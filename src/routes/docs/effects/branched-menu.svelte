<script lang="ts">
	import BranchedMenu from '#lib/effects/BranchedMenu.svelte';

	let chosen = $state('install');
</script>

<div style="display: grid; gap: 16px; justify-items: start; padding: 40px 48px;">
	<BranchedMenu defaultActive="install" onSelect={(value) => (chosen = value)} />
	<p class="nu-page-description">Dipilih: {chosen}</p>
</div>
