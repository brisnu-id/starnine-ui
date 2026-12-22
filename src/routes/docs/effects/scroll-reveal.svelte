<script lang="ts">
	import ScrollReveal from '#lib/effects/ScrollReveal.svelte';
</script>

<!-- mode="enter" plays once in view; the default "scrub" follows the scroll position -->
<div style="width: 100%; padding: 24px 48px;">
	<ScrollReveal mode="enter" effect="rise" stagger={0.06} highlightColor="#19b378" textClassName="reveal-text">
		Satu data untuk semua layanan. Laporan selesai sebelum rapat dimulai, dan tim bergerak dari angka
		yang sama.
	</ScrollReveal>
</div>

<style>
	:global(.reveal-text) {
		font-family: var(--nu-font-heading);
		font-size: 2rem;
		line-height: 1.4;
	}
</style>
