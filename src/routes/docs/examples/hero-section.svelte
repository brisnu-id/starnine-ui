<script lang="ts">
	import HeroSection from '#lib/components/HeroSection.svelte';
</script>

<HeroSection
	layout="split"
	heading="h2"
	eyebrow="Wisata desa"
	title="Pagi di kaki gunung"
	description="Susuri pematang sawah saat matahari terbit, lalu nikmati sarapan bersama warga desa."
>
	{#snippet actions()}
		<details>
			<summary class="nu-btn nu-btn-primary">Lihat rute →</summary>
			<p class="nu-page-description">06.00 Balai desa · 06.30 Terasering · 08.00 Saung sarapan</p>
		</details>
	{/snippet}
	{#snippet media()}
		<img src="/hero/terasering.webp" alt="Saung di tengah sawah dengan latar gunung" />
	{/snippet}
</HeroSection>
