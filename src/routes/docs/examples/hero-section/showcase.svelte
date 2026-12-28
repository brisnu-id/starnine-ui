<script lang="ts">
	import HeroSection from '#lib/components/HeroSection.svelte';
</script>

<HeroSection
	layout="showcase"
	heading="h2"
	eyebrow="Analitik produk"
	title="Kenali pengunjungmu"
	description="Pantau jumlah kunjungan, sumber trafik, dan konversi dari satu dasbor."
>
	{#snippet actions()}
		<a
			class="nu-btn nu-btn-primary"
			href="/showcase/analytics.webp"
			target="_blank"
			rel="external noopener"
		>
			Perbesar dasbor ↗
		</a>
	{/snippet}
	{#snippet media()}
		<img
			src="/showcase/analytics.webp"
			alt="Dasbor dengan grafik kunjungan dan ringkasan konversi"
			width="2260"
			height="1010"
		/>
	{/snippet}
</HeroSection>
