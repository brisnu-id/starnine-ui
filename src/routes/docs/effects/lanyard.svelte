<script lang="ts">
	import Lanyard from '#lib/effects/Lanyard.svelte';
</script>

<div class="stage">
	<Lanyard
		frontImage="/effects/images/lanyard/front.svg"
		backImage="/effects/images/lanyard/back.svg"
		strapImage="/effects/images/lanyard/band.svg"
	/>
	<p>Seret kartunya, atau klik untuk membaliknya</p>
</div>

<style>
	.stage {
		position: relative;
		width: 100%;
		height: 480px;
		background: var(--nu-stone, #f4f4f4);
	}
	p {
		position: absolute;
		bottom: 20px;
		left: 50%;
		margin: 0;
		transform: translateX(-50%);
		color: var(--nu-muted, #737373);
		font-size: 14px;
		pointer-events: none;
		user-select: none;
	}
</style>
