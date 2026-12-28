<script lang="ts">
	import HeroSection from '#lib/components/HeroSection.svelte';
</script>

<HeroSection
	layout="cover"
	heading="h2"
	eyebrow="Koleksi latar layar"
	title="Langit selepas senja"
	description="Bawa suasana malam yang tenang ke layar komputermu."
>
	{#snippet actions()}
		<a
			class="nu-btn nu-btn-outline"
			href="/effects/demo/night-landscape.webp"
			rel="external"
			download
		>
			Unduh gambar ↓
		</a>
	{/snippet}
	{#snippet media()}
		<img src="/effects/demo/night-landscape.webp" alt="" />
	{/snippet}
</HeroSection>
