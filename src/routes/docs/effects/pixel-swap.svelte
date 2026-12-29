<script lang="ts">
	import PixelSwap from '#lib/effects/PixelSwap.svelte';
</script>

<div style="width: 100%; max-width: 528px; margin: 0 auto; padding: 40px 24px; box-sizing: border-box;">
	<PixelSwap style="border-radius: var(--nu-radius-control, 4px);">
		{#snippet firstContent()}
			<img
				src="/effects/demo/day-sky.webp"
				alt="Langit siang"
				style="display: block; width: 100%; height: 100%; object-fit: cover;"
			/>
		{/snippet}
		{#snippet secondContent()}
			<img
				src="/effects/demo/night-sky.webp"
				alt="Langit malam"
				style="display: block; width: 100%; height: 100%; object-fit: cover;"
			/>
		{/snippet}
	</PixelSwap>
</div>
