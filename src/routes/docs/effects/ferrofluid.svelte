<script lang="ts">
	import Ferrofluid from '#lib/effects/Ferrofluid.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<Ferrofluid />
	<div
		style="position: absolute; inset: 0; display: grid; place-content: center; padding: 24px; text-align: center; pointer-events: none;"
	>
		<p class="nu-heading" style="color: #fff;">Laporan selesai</p>
		<p class="nu-page-description" style="color: rgb(255 255 255 / 0.7);">
			Gerakkan kursor untuk mengangkat mahkota cairan.
		</p>
	</div>
</div>
