<script lang="ts">
	import PixelTransition from '#lib/effects/PixelTransition.svelte';
</script>

<div style="display: grid; place-items: center; padding: 40px 24px;">
	<PixelTransition gridSize={12} aspectRatio="125%" style="width: 280px;">
		{#snippet firstContent()}
			<img
				src="/effects/demo/day-portrait.webp"
				alt="Kota di siang hari"
				draggable="false"
				style="display: block; width: 100%; height: 100%; object-fit: cover;"
			/>
		{/snippet}
		{#snippet secondContent()}
			<img
				src="/effects/demo/night-portrait.webp"
				alt="Kota di malam hari"
				draggable="false"
				style="display: block; width: 100%; height: 100%; object-fit: cover;"
			/>
		{/snippet}
	</PixelTransition>
</div>
