<script lang="ts">
	import FallingText from '#lib/effects/FallingText.svelte';
</script>

<div style="width: 100%; height: 360px; position: relative; background: #0a0a0a;">
	<FallingText
		text="Arahkan kursor ke sini dan lihat kalimat ini berhamburan."
		highlightWords={['berhamburan']}
		variant="tiles"
		trigger="hover"
		fontSize="1.5rem"
		restoreDelay={2}
	/>
</div>
