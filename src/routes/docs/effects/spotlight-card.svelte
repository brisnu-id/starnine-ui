<script lang="ts">
	import SpotlightCard from '#lib/effects/SpotlightCard.svelte';
</script>

<div style="display: grid; place-items: center; padding: 48px 24px;">
	<SpotlightCard ambient style="width: 100%; max-width: 320px; color: #fff;">
		<img
			src="/effects/demo/person.webp"
			alt="Rina Wulandari"
			style="width: 56px; height: 56px; border-radius: 50%; object-fit: cover; background: #f4f4f4;"
		/>
		<p class="nu-heading" style="margin: 16px 0 0; font-size: 20px;">Rina Wulandari</p>
		<p class="nu-page-description" style="color: rgb(255 255 255 / 0.6);">Analis layanan publik</p>
		<div class="nu-actions" style="margin-top: 24px;">
			<button type="button" class="nu-btn nu-btn-outline">Hubungi</button>
		</div>
	</SpotlightCard>
</div>
