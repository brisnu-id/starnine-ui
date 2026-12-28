<script lang="ts">
	import HeroSection from '#lib/components/HeroSection.svelte';
	import Illustration from '#lib/components/Illustration.svelte';
</script>

<HeroSection
	layout="reverse"
	heading="h2"
	eyebrow="Kelas daring"
	title="Belajar bikin situs pertamamu"
	description="Bangun halaman pribadi mulai dari sketsa hingga siap terbit dalam tiga pertemuan."
>
	{#snippet actions()}
		<details>
			<summary class="nu-btn nu-btn-primary">Lihat materi</summary>
			<ol class="nu-page-description">
				<li>01 · Membuat sketsa halaman</li>
				<li>02 · Menulis HTML dan CSS</li>
				<li>03 · Menerbitkan situs</li>
			</ol>
		</details>
	{/snippet}
	{#snippet media()}
		<Illustration name="laptop" />
	{/snippet}
</HeroSection>
