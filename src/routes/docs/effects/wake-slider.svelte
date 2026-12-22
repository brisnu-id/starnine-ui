<script lang="ts">
	import WakeSlider from '#lib/effects/WakeSlider.svelte';

	let brightness = $state(60);
</script>

<div style="display: grid; gap: 12px; max-width: 360px; margin: 0 auto; padding: 72px 24px;">
	<p class="nu-heading">Kecerahan layar</p>
	<WakeSlider
		value={brightness}
		onChange={(next) => (brightness = next)}
		showValue
		formatValue={(v) => `${v}%`}
		ariaLabel="Kecerahan layar"
	/>
	<p class="nu-page-description">Geser dengan cepat dan batang di sekitar penggeser ikut terangkat.</p>
</div>
