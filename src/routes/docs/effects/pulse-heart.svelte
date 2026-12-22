<script lang="ts">
	import PulseHeart from '#lib/effects/PulseHeart.svelte';
</script>

<div style="display: flex; gap: 16px; justify-content: center; align-items: center; padding: 64px 24px;">
	<PulseHeart count={128} label="Suka laporan ini" />
	<PulseHeart count={9} icon="star" defaultLiked label="Tandai laporan ini" />
	<PulseHeart count={2410} icon="thumb" likedColor="var(--nu-accent-500, #7c4dfc)" label="Setuju" />
</div>
