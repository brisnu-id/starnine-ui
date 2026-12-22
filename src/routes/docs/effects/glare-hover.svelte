<script lang="ts">
	import GlareHover from '#lib/effects/GlareHover.svelte';
</script>

<div style="display: grid; place-items: center; padding: 48px 24px;">
	<GlareHover width="360px" height="240px" borderRadius="20px">
		<img
			src="/effects/demo/night-sky.webp"
			alt="Langit malam berbintang"
			draggable="false"
			style="display: block; width: 100%; height: 100%; object-fit: cover;"
		/>
	</GlareHover>
</div>
