<script lang="ts">
	import AnimatedContent from '#lib/effects/AnimatedContent.svelte';
</script>

<div style="padding: 48px 24px;">
	<AnimatedContent distance={80} blur={8} duration={1}>
		<div class="nu-card" style="padding: 24px; max-width: 320px;">
			<p class="nu-heading">Muncul saat terlihat</p>
			<p class="nu-page-description">Isi ini bergeser masuk dan menajam saat digulir ke layar.</p>
		</div>
	</AnimatedContent>
</div>
