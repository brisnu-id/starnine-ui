<script lang="ts">
	import ShapeGrid from '#lib/effects/ShapeGrid.svelte';
</script>

<div class="texture" aria-hidden="true">
	<ShapeGrid
		shape="star"
		direction="random"
		lineColor="rgb(7 59 50 / 0.14)"
		hoverColor="#19b378"
		fillOpacity={0.14}
		cellSize={108}
		speed={0.15}
		lineWidth={0.75}
		trail={1.9}
		glow={0}
		fade={0.1}
		intro={false}
	/>
</div>

<style>
	.texture {
		position: absolute;
		inset: 0;
		z-index: -1;
		pointer-events: none;
		background: #eff7f3;
		border-radius: inherit;
		overflow: hidden;
	}
</style>
