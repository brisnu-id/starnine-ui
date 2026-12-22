<script lang="ts">
	import StatusMark, { type StatusMarkStatus } from '#lib/effects/StatusMark.svelte';

	const steps: StatusMarkStatus[] = ['pending', 'running', 'done', 'failed', 'cancelled'];
	let status = $state<StatusMarkStatus>('running');
</script>

<div style="display: grid; gap: 24px; justify-items: center; padding: 48px 24px;">
	<StatusMark {status} label="Mengirim laporan bulanan" size={22} />
	<div class="nu-actions" role="group" aria-label="Status">
		{#each steps as step (step)}
			<button
				type="button"
				class="nu-btn nu-btn-outline"
				aria-pressed={status === step}
				onclick={() => (status = step)}
			>
				{step}
			</button>
		{/each}
	</div>
</div>
