<script lang="ts">
	import SplashCursor from '#lib/effects/SplashCursor.svelte';
</script>

<div
	style="position: relative; width: 100%; height: 420px; background: #0a0a0a; display: grid; place-content: center; cursor: crosshair;"
>
	<p class="nu-heading" style="margin: 0; color: #fff;">Gerakkan kursor, lalu klik</p>
	<SplashCursor contained />
</div>
