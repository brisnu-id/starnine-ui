<script lang="ts">
	import Ribbons from '#lib/effects/Ribbons.svelte';
</script>

<div style="width: 100%; height: 420px; position: relative; display: grid; place-items: center;">
	<p class="nu-heading" style="position: absolute; margin: 0; font-size: 40px;">Arahkan kursor</p>
	<Ribbons thickness={30} length={1.4} />
</div>
