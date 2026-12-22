<script lang="ts">
	import RefineFrame, { type RefineFrameStatus } from '#lib/effects/RefineFrame.svelte';

	const steps: [RefineFrameStatus, number][] = [
		['queued', 0],
		['generating', 700],
		['refining', 2300],
		['complete', 3500]
	];
	let status = $state<RefineFrameStatus>('queued');
	let timers: ReturnType<typeof setTimeout>[] = [];

	function walk() {
		timers.forEach(clearTimeout);
		timers = steps.map(([next, delay]) => setTimeout(() => (status = next), delay));
	}

	$effect(() => {
		walk();
		return () => timers.forEach(clearTimeout);
	});
</script>

<div style="display: grid; gap: 20px; justify-items: center; padding: 40px 24px;">
	<RefineFrame {status} width={360} onRetry={walk}>
		<img src="/effects/demo/day-landscape.webp" alt="Lanskap pagi hari" />
	</RefineFrame>
	<div class="nu-actions">
		<button type="button" class="nu-btn nu-btn-outline" onclick={walk}>Ulangi</button>
		<button type="button" class="nu-btn nu-btn-outline" onclick={() => (status = 'error')}>Gagal</button>
	</div>
</div>
