<script lang="ts">
	import GlowCursor from '#lib/effects/GlowCursor.svelte';
</script>

<div style="width: 100%; height: 420px; background: #0a0a0a;">
	<GlowCursor linger={2.4} trailWidth={4}>
		<div
			style="display: grid; place-content: center; gap: 8px; height: 100%; text-align: center; color: #fff;"
		>
			<p class="nu-heading" style="margin: 0; font-size: 28px;">Jejak cahaya</p>
			<p style="margin: 0; color: rgb(255 255 255 / 0.6);">Gerakkan kursor lalu klik</p>
		</div>
	</GlowCursor>
</div>
