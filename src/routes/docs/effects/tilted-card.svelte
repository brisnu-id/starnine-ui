<script lang="ts">
	import TiltedCard, { tiltedCardLayer } from '#lib/effects/TiltedCard.svelte';
</script>

<div style="display: grid; place-items: center; padding: 40px 24px;">
	<TiltedCard
		imageSrc="/effects/demo/night-portrait.webp"
		altText="Dermaga saat senja"
		captionText="Dermaga Senja"
		containerWidth="260px"
		containerHeight="320px"
		imageWidth="260px"
		imageHeight="320px"
		radius={16}
	>
		<div use:tiltedCardLayer={30}>
			<strong style="position: absolute; left: 18px; bottom: 16px; color: #fff; font-size: 18px;">
				Dermaga Senja
			</strong>
		</div>

		{#snippet backContent()}
			<div style="height: 100%; padding: 22px; background: #0a0a0a; color: #fff;">
				<p class="nu-heading" style="color: inherit;">Sisi belakang</p>
				<p style="margin-top: 8px; opacity: 0.7;">Klik kartu untuk membaliknya kembali.</p>
			</div>
		{/snippet}
	</TiltedCard>
</div>
