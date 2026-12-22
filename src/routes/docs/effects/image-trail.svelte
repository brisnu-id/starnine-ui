<script lang="ts">
	import ImageTrail from '#lib/effects/ImageTrail.svelte';

	const items = [
		'/effects/demo/day-landscape.webp',
		'/effects/demo/night-landscape.webp',
		'/effects/demo/day-portrait.webp',
		'/effects/demo/night-portrait.webp',
		'/effects/demo/day-sky.webp',
		'/effects/demo/night-sky.webp',
		'/effects/demo/poster.webp',
		'/effects/demo/person.webp'
	];
</script>

<div style="width: 100%; height: 420px; position: relative; display: grid; place-items: center;">
	<p class="nu-heading" style="position: absolute; margin: 0; font-size: 40px;">Gerakkan kursor</p>
	<ImageTrail {items} size={170} threshold={80} appearScale={0} zoom={2.4} flash={0.6} />
</div>
