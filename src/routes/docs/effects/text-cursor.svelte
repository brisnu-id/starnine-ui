<script lang="ts">
	import TextCursor from '#lib/effects/TextCursor.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px;">
	<p
		class="nu-page-description"
		style="position: absolute; inset: 0; display: grid; place-items: center; margin: 0;"
	>
		Gerakkan kursor di area ini
	</p>
	<TextCursor text="Halo" color="#19b378" fontSize={32} />
</div>
