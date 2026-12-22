<script lang="ts">
	import SwarmCursor from '#lib/effects/SwarmCursor.svelte';
</script>

<div style="width: 100%; height: 420px; background: #0a0a0a;">
	<SwarmCursor>
		<div class="hero">
			<p class="nu-heading">Satu data untuk semua layanan</p>
			<div class="nu-actions">
				<button type="button" class="nu-btn nu-btn-primary">Mulai sekarang</button>
				<button type="button" class="nu-btn nu-btn-outline">Pelajari</button>
			</div>
		</div>
	</SwarmCursor>
</div>

<style>
	.hero {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 24px;
		height: 100%;
	}
	p {
		margin: 0;
		color: #ffffff;
		font-size: 28px;
	}
</style>
