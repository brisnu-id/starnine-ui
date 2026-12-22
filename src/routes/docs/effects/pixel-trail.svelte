<script lang="ts">
	import PixelTrail from '#lib/effects/PixelTrail.svelte';
</script>

<div style="width: 100%; height: 420px; position: relative; display: grid; place-items: center;">
	<p class="nu-page-description" style="position: absolute; margin: 0;">Gerakkan kursor di sini</p>
	<PixelTrail gridSize={50} maxAge={4000} trailColor="#6fddad" />
</div>
