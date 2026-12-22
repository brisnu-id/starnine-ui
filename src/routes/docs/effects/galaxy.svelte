<script lang="ts">
	import Galaxy from '#lib/effects/Galaxy.svelte';
</script>

<div style="width: 100%; height: 420px; position: relative; background: #0a0a0a;">
	<Galaxy starSpeed={0.6} />
	<div
		style="position: absolute; inset: 0; display: grid; place-content: center; text-align: center; pointer-events: none;"
	>
		<p class="nu-heading" style="color: #fff;">Satu data untuk semua layanan</p>
	</div>
</div>
