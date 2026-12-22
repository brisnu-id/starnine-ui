<script lang="ts">
	import PeekRating from '#lib/effects/PeekRating.svelte';

	const labels = ['Buruk', 'Kurang', 'Cukup', 'Baik', 'Sangat baik'];
	let rating = $state(3);
</script>

<div style="display: grid; gap: 12px; justify-items: center; padding: 72px 24px 56px;">
	<PeekRating value={rating} onChange={(value) => (rating = value)} {labels} />
	<p class="nu-page-description">
		{rating ? `Layanan dinilai ${labels[rating - 1].toLowerCase()}` : 'Belum ada penilaian'}
	</p>
</div>
