<script lang="ts">
	import HeroSection from '#lib/components/HeroSection.svelte';
</script>

<HeroSection
	layout="overlap"
	heading="h2"
	eyebrow="Pameran fotografi"
	title="Sepanjang cakrawala"
	description="Satu bentang alam, dua waktu yang berbeda."
>
	{#snippet actions()}
		<a
			class="nu-btn nu-btn-primary"
			href="/effects/demo/night-landscape.webp"
			target="_blank"
			rel="external noopener"
		>
			Lihat versi malam ↗
		</a>
	{/snippet}
	{#snippet media()}
		<img src="/effects/demo/day-landscape.webp" alt="Hamparan bunga kuning di bawah langit biru" />
	{/snippet}
</HeroSection>
