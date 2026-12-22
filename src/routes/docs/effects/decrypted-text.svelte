<script lang="ts">
	import DecryptedText from '#lib/effects/DecryptedText.svelte';
</script>

<div style="display: grid; gap: 12px; place-items: center; padding: 72px 24px; text-align: center;">
	<p class="nu-heading" style="margin: 0; font-size: 30px; font-family: var(--nu-font-mono);">
		<DecryptedText
			text="Akses data terenkripsi dibuka"
			animateOn="inViewHover"
			sequential
			speed={60}
			hoverRadius={100}
			scrambleColor="#19b378"
		/>
	</p>
	<p class="nu-page-description" style="margin: 0;">Arahkan kursor ke teks untuk mengacaknya lagi.</p>
</div>
