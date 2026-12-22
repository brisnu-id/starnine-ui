<script lang="ts">
	import CRTWarp from '#lib/effects/CRTWarp.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<CRTWarp />
	<div
		style="position: absolute; inset: 0; display: grid; place-content: center; pointer-events: none;"
	>
		<div
			style="padding: 20px 28px; border-radius: var(--nu-radius-card, 12px); background: rgb(10 10 10 / 0.72); text-align: center;"
		>
			<p class="nu-heading" style="color: #fff;">Pantau laporan secara langsung</p>
			<p class="nu-page-description" style="color: rgb(255 255 255 / 0.7);">
				Klik layar untuk berganti kanal.
			</p>
		</div>
	</div>
</div>
