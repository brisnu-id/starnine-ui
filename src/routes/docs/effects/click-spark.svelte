<script lang="ts">
	import ClickSpark from '#lib/effects/ClickSpark.svelte';
</script>

<div style="width: 100%; height: 320px;">
	<ClickSpark sparkColor={['#19b378', '#3dca8f', '#7c4dfc']} sparkCount={10} sparkRadius={36}>
		<div style="display: grid; place-content: center; justify-items: center; gap: 16px; height: 100%;">
			<p class="nu-heading" style="margin: 0;">Klik di mana saja</p>
			<div class="nu-actions">
				<button type="button" class="nu-btn nu-btn-outline">Simpan draf</button>
				<button type="button" class="nu-btn nu-btn-outline">Kirim laporan</button>
			</div>
		</div>
	</ClickSpark>
</div>
