<script lang="ts">
	import FadeContent from '#lib/effects/FadeContent.svelte';
</script>

<div style="display: grid; place-items: center; padding: 48px 24px;">
	<FadeContent effect="dissolve" duration={1.6} trigger="mount">
		<div class="nu-card" style="width: 320px; overflow: hidden;">
			<img
				src="/effects/demo/day-landscape.webp"
				alt="Pemandangan bukit di siang hari"
				style="display: block; width: 100%; height: 180px; object-fit: cover;"
			/>
			<div style="padding: 16px 20px;">
				<p class="nu-heading">Laporan selesai</p>
				<p class="nu-page-description">Data kuartal ini sudah siap dibaca.</p>
			</div>
		</div>
	</FadeContent>
</div>
