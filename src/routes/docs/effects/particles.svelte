<script lang="ts">
	import Particles from '#lib/effects/Particles.svelte';
</script>

<div style="width: 100%; height: 420px; position: relative; background: #0a0a0a;">
	<Particles
		particleCount={260}
		particleColors={['#6fddad', '#a3eccb', '#b392ff']}
		connections
		hoverEffect="repel"
	/>
	<div
		style="position: absolute; inset: 0; display: grid; place-content: center; text-align: center; pointer-events: none;"
	>
		<p class="nu-heading" style="color: #fff;">Satu data untuk semua layanan</p>
	</div>
</div>
