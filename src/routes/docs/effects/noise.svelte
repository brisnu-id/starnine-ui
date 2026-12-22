<script lang="ts">
	import Noise from '#lib/effects/Noise.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; overflow: hidden;">
	<img
		src="/effects/demo/day-landscape.webp"
		alt=""
		style="width: 100%; height: 100%; object-fit: cover; display: block;"
	/>
	<Noise opacity={0.25} dust={0.4} scratches={0.4} flicker={0.2} />
</div>
