<script lang="ts">
	import CallChip, { type CallChipStatus } from '#lib/effects/CallChip.svelte';

	let status = $state<CallChipStatus>('running');

	// the call finishes after a moment
	$effect(() => {
		if (status !== 'running') return;
		const timer = setTimeout(() => (status = 'done'), 2600);
		return () => clearTimeout(timer);
	});
</script>

<div style="display: grid; place-items: center; min-height: 240px;">
	<CallChip icon="search" name="cari" argument="data layanan" {status} expectedMs={2600} />
</div>
