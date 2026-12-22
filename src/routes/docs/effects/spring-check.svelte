<script lang="ts">
	import SpringCheck from '#lib/effects/SpringCheck.svelte';

	const tasks = [
		{ label: 'Kirim laporan bulanan', done: true },
		{ label: 'Periksa data layanan', done: false },
		{ label: 'Jadwalkan rapat tim', done: false }
	];
</script>

<div style="display: grid; justify-items: start; width: max-content; margin: 0 auto; padding: 48px 24px;">
	{#each tasks as task (task.label)}
		<SpringCheck label={task.label} defaultChecked={task.done} />
	{/each}
</div>
