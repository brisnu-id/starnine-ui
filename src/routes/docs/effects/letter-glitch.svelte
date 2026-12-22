<script lang="ts">
	import LetterGlitch from '#lib/effects/LetterGlitch.svelte';
</script>

<div style="width: 100%; height: 420px; position: relative; background: #0a0a0a;">
	<LetterGlitch glitchColors={['#ffffff', '#6fddad', '#3dca8f']} glitchAmount={0.5} clickEffect="tear" />
</div>
