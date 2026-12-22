<script lang="ts">
	import ScrollExpand from '#lib/effects/ScrollExpand.svelte';
</script>

<div style="width: 100%; height: 420px; background: #0a0a0a;">
	<ScrollExpand
		src="/effects/demo/day-landscape.webp"
		alt="Lembah hijau di bawah langit cerah"
		title="Tumbuh bersama Anda"
		scrollHint="Gulir di dalam bingkai"
	>
		<h2 style="margin: 0; color: #fff; font-size: 2rem; line-height: 1.1;">
			Satu data untuk semua layanan
		</h2>
		<p style="margin: 12px 0 0; max-width: 30rem; color: rgb(255 255 255 / 0.75);">
			Bingkai terbuka saat digulir dan memberi seluruh layar untuk gambar Anda.
		</p>
	</ScrollExpand>
</div>
