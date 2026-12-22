<script lang="ts">
	import CursorGrid from '#lib/effects/CursorGrid.svelte';
</script>

<div style="width: 100%; height: 420px; background: #0a0a0a;">
	<CursorGrid>
		<div class="title">
			<p>Satu data untuk semua layanan</p>
		</div>
	</CursorGrid>
</div>

<style>
	.title {
		display: grid;
		height: 100%;
		place-items: center;
		pointer-events: none;
	}
	p {
		margin: 0;
		color: #ffffff;
		font: 600 28px/1.2 var(--nu-font-heading, sans-serif);
		letter-spacing: -0.02em;
	}
</style>
