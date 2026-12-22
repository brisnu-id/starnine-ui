<script lang="ts">
	import ThoughtLine from '#lib/effects/ThoughtLine.svelte';
	import { onMount } from 'svelte';

	const trace = ['Membaca ringkasan laporan', 'Membandingkan tiga pilihan', 'Menyusun jawaban'];
	let steps = $state<string[]>([]);
	let working = $state(true);

	onMount(() => {
		const timers = trace.map((step, i) => setTimeout(() => (steps = [...steps, step]), 900 + i * 1300));
		timers.push(setTimeout(() => (working = false), 900 + trace.length * 1300 + 500));
		return () => timers.forEach(clearTimeout);
	});
</script>

<div style="display: grid; gap: 24px; justify-items: start; padding: 48px 24px; min-width: 260px;">
	<ThoughtLine {steps} {working} />
	<button type="button" class="nu-btn nu-btn-outline" onclick={() => (working = !working)}>
		{working ? 'Selesaikan' : 'Berpikir lagi'}
	</button>
</div>
