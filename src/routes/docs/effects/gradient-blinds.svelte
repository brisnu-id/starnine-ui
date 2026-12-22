<script lang="ts">
	import GradientBlinds from '#lib/effects/GradientBlinds.svelte';
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<GradientBlinds gradientColors={['#a3eccb', '#19b378', '#0c6e49']} angle={20} blindCount={14} />
	<p
		class="nu-heading"
		style="position: absolute; inset: auto 0 40px; margin: 0; text-align: center; color: #fff; pointer-events: none;"
	>
		Laporan selesai
	</p>
</div>
