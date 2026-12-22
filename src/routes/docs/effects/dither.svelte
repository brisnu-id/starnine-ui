<script lang="ts">
	import Dither from '#lib/effects/Dither.svelte';
</script>

<div style="width: 100%; height: 420px; position: relative; background: #0a0a0a;">
	<Dither ditherMode="bayer" colorNum={4} pixelSize={2} mouseRadius={0.3} />
</div>
