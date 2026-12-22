<script lang="ts">
	import ElasticSlider from '#lib/effects/ElasticSlider.svelte';

	let volume = $state(65);
	let exposure = $state(0);
</script>

<div style="display: grid; gap: 40px; justify-items: center; width: 100%; padding: 48px 24px; box-sizing: border-box;">
	<div class="nu-card" style="display: grid; gap: 8px; width: 320px; padding: 20px;">
		<p class="nu-heading">Volume pengumuman</p>
		<ElasticSlider
			value={volume}
			onChange={(next) => (volume = next)}
			style="width: 100%;"
			ariaLabel="Volume pengumuman"
		/>
	</div>
	<ElasticSlider
		defaultValue={0}
		startingValue={-50}
		maxValue={50}
		fillFrom={0}
		leftIcon={null}
		rightIcon={null}
		valuePosition="bubble"
		isStepped
		stepSize={10}
		ticks
		thumb
		thickness={6}
		activeThickness={10}
		restOpacity={1}
		onChange={(next) => (exposure = next)}
		style="width: 320px;"
		ariaLabel="Penyesuaian cahaya"
	/>
	<p class="nu-page-description">Penyesuaian cahaya: {exposure}</p>
</div>
