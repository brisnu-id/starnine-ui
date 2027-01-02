<script lang="ts">
	import AnimatedButton from '#lib/components/AnimatedButton.svelte';

	let saved = $state(false);
</script>

<div
	style="display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 12px"
>
	<AnimatedButton
		label="GitHub"
		icon="↗"
		href="https://github.com/brisnu-id/starnine-ui"
		target="_blank"
		rel="noopener"
	/>
	<AnimatedButton
		variant="accent"
		size="sm"
		speed={1.5}
		label={saved ? 'Tersimpan' : 'Simpan'}
		icon={saved ? '✓' : '+'}
		aria-pressed={saved}
		onclick={() => (saved = !saved)}
	/>
</div>
