<script lang="ts">
	import HeroSection from '#lib/components/HeroSection.svelte';
</script>

<HeroSection
	layout="banner"
	heading="h2"
	eyebrow="Rilis terbaru"
	title="Hero Section sudah tersedia"
	description="Pilih dari 12 layout untuk halaman depanmu."
>
	{#snippet actions()}
		<a class="nu-btn nu-btn-outline" href="#pilihan">Pilih layout →</a>
	{/snippet}
</HeroSection>
