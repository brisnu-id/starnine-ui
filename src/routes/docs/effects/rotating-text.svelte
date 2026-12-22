<script lang="ts">
	import RotatingText from '#lib/effects/RotatingText.svelte';
</script>

<div class="line">
	<span>Satu data untuk</span>
	<RotatingText
		texts={['semua layanan', 'tiap desa', 'warga', 'Indonesia']}
		highlight
		staggerFrom="last"
		staggerDuration={0.025}
		rotationInterval={2200}
	/>
</div>

<style>
	.line {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		padding: 96px 24px;
		font-family: var(--nu-font-heading, inherit);
		font-size: 28px;
		font-weight: 700;
		white-space: nowrap;
	}
</style>
