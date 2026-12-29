<script lang="ts">
	import LaserFlow from '#lib/effects/LaserFlow.svelte';

	let card = $state<HTMLElement | null>(null);
</script>

<div style="position: relative; width: 100%; height: 420px; overflow: hidden; background: #0a0a0a;">
	<LaserFlow surfaceRef={card} revealImage="/effects/demo/laser-ui.svg" />
	<div
		bind:this={card}
		style="position: absolute; left: 22%; right: 22%; top: 52%; bottom: -24px; padding: 28px; border-radius: var(--nu-radius-control, 4px); background: #101012; border: 1px solid rgb(255 255 255 / 0.08); color: #fff;"
	>
		<p class="nu-heading" style="margin: 0; color: #fff;">Satu data untuk semua layanan</p>
		<p class="nu-page-description" style="margin: 8px 0 0; color: #a3a3a3;">
			Laporan selesai dan siap dibagikan ke seluruh unit kerja.
		</p>
	</div>
</div>
