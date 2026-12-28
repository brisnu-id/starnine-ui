<script lang="ts">
	import HeroSection from '#lib/components/HeroSection.svelte';
</script>

<HeroSection
	layout="stats"
	heading="h2"
	eyebrow="Gerakan literasi"
	title="Buku untuk tiap desa"
	description="Bersama relawan setempat, kami membuka ruang baca dan mengantar buku ke pelosok."
>
	{#snippet media()}
		<dl>
			<div>
				<dt>Buku tersalurkan</dt>
				<dd>12.480</dd>
			</div>
			<div>
				<dt>Ruang baca</dt>
				<dd>64</dd>
			</div>
			<div>
				<dt>Relawan aktif</dt>
				<dd>320</dd>
			</div>
		</dl>
	{/snippet}
</HeroSection>
