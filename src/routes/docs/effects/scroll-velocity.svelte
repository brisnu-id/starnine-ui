<script lang="ts">
	import ScrollVelocity from '#lib/effects/ScrollVelocity.svelte';
</script>

<div style="width: 100%; padding: 48px 0;">
	<ScrollVelocity
		texts={['Satu data untuk semua layanan', 'Laporan selesai']}
		velocity={80}
		skewWithVelocity={16}
		scaleWithVelocity={0.18}
		fontSize={72}
		fontWeight={800}
		separator="·"
		draggable
	/>
</div>
