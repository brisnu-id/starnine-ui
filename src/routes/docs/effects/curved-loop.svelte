<script lang="ts">
	import CurvedLoop from '#lib/effects/CurvedLoop.svelte';
</script>

<div style="width: 100%; height: 320px; display: grid; place-items: center;">
	<CurvedLoop
		marqueeText="Satu data ✦ Semua layanan ✦"
		curveAmount={260}
		fontSize={80}
		color="var(--nu-brand-600, #149e69)"
		edgeFade={0.15}
	/>
</div>
