<script lang="ts">
	import Crosshair from '#lib/effects/Crosshair.svelte';

	let stage = $state<HTMLElement | null>(null);
</script>

<div bind:this={stage} class="stage">
	<Crosshair containerRef={stage} />
	<p class="title" data-crosshair-target>Presisi sampai piksel</p>
	<p class="nu-page-description">Gerakkan kursor, lalu arahkan ke judul dan tombol.</p>
	<div class="nu-actions">
		<button type="button" class="nu-btn nu-btn-primary">Mulai sekarang</button>
		<a class="nu-btn nu-btn-outline" href="#panel-preview">Baca dokumentasi</a>
	</div>
</div>

<style>
	.stage {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 16px;
		width: 100%;
		height: 420px;
		padding: 0 24px;
		overflow: hidden;
		text-align: center;
		user-select: none;
	}
	.title {
		margin: 0;
		font-family: var(--nu-font-heading);
		font-size: 44px;
		font-weight: 600;
		line-height: 1.05;
		letter-spacing: -1.5px;
	}
</style>
