<script lang="ts">
	import TextType from '#lib/effects/TextType.svelte';

	const lines = ['Satu data untuk semua layanan', 'Laporan selesai otomatis', 'Tim bergerak lebih cepat'];
</script>

<div style="width: 100%; padding: 64px 48px; font-family: var(--nu-font-heading); font-size: 2.25rem; font-weight: 600;">
	<TextType
		text={lines}
		typingSpeed={75}
		pauseDuration={1500}
		deletingSpeed={50}
		typeEffect="fade"
		mistakes={0.2}
		cursorStyle="bar"
		cursorColor="#19b378"
	/>
</div>
