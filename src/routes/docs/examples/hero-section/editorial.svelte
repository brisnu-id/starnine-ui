<script lang="ts">
	import HeroSection from '#lib/components/HeroSection.svelte';
</script>

<HeroSection
	layout="editorial"
	heading="h2"
	eyebrow="Catatan perjalanan · 01"
	title="Di antara petak sawah"
	description="Sebelum matahari melewati puncak gunung, jalan setapak ini sudah ramai oleh warga yang menuju ladang."
>
	{#snippet actions()}
		<details>
			<summary class="nu-btn nu-btn-outline">Baca selengkapnya</summary>
			<p class="nu-page-description">
				Dari saung, kami melihat air mengalir dari petak paling tinggi ke petak di bawahnya.
				Suaranya terdengar sampai ke jalan desa.
			</p>
		</details>
	{/snippet}
	{#snippet media()}
		<img src="/hero/terasering.webp" alt="Pematang dan sawah berundak di lereng gunung" />
	{/snippet}
</HeroSection>
