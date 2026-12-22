<script lang="ts">
	import PrismaticBurst from '#lib/effects/PrismaticBurst.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<PrismaticBurst animationType="rotate3d" intensity={2} speed={0.5} />
	<p
		class="nu-heading"
		style="position: absolute; inset: auto 0 32px; margin: 0; text-align: center; color: #fff; pointer-events: none;"
	>
		Satu data untuk semua layanan
	</p>
</div>
