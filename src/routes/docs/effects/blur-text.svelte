<script lang="ts">
	import BlurText from '#lib/effects/BlurText.svelte';
</script>

<div style="padding: 64px 32px; font-size: 40px; font-weight: 600; line-height: 1.2;">
	<BlurText
		text="Satu data untuk semua layanan"
		delay={150}
		loop
		onAnimationComplete={() => console.log('Teks selesai muncul')}
	/>
</div>
