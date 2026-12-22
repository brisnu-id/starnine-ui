<script lang="ts">
	import LightTunnel from '#lib/effects/LightTunnel.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<LightTunnel />
	<div
		style="position: absolute; inset: 0; display: grid; place-content: center; padding: 24px; text-align: center; pointer-events: none;"
	>
		<p class="nu-heading" style="color: #fff;">Satu data untuk semua layanan</p>
		<p class="nu-page-description" style="color: rgb(255 255 255 / 0.7);">
			Gerakkan kursor untuk mengarahkan, klik untuk mengirim cahaya.
		</p>
	</div>
</div>
