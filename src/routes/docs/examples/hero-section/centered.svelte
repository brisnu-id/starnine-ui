<script lang="ts">
	import HeroSection from '#lib/components/HeroSection.svelte';
	import Logo from '#lib/components/Logo.svelte';
</script>

<HeroSection
	layout="centered"
	heading="h2"
	eyebrow="Starnine UI"
	title="Mulai dari satu komponen"
	description="Pilih komponen, salin kode, lalu sesuaikan warna dan tipografi dengan identitas produkmu."
>
	{#snippet actions()}
		<a class="nu-btn nu-btn-primary" href="#pasang">Mulai pasang</a>
		<a class="nu-btn nu-btn-outline" href="#contoh">Lihat kode</a>
	{/snippet}
	{#snippet media()}
		<Logo color="green" size={48} wordmark={false} />
	{/snippet}
</HeroSection>
