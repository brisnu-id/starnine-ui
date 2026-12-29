<script lang="ts">
	import ShapeGrid from '../effects/ShapeGrid.svelte';

	interface Props {
		background?: string;
		lineColor?: string;
		hoverColor?: string;
		cellSize?: number;
		speed?: number;
		paused?: boolean;
	}

	let {
		shape = 'star',
		background = '#eff7f3',
		lineColor = 'rgb(7 59 50 / 0.14)',
		hoverColor = '#19b378',
		cellSize = 108,
		speed = 0.15,
		paused = false
	}: Props & { shape?: 'star' | 'hexagon' | 'diamond' | 'square' | 'dot' } = $props();
</script>

<div class="nu-texture" data-shape={shape} style:background aria-hidden="true">
	<ShapeGrid
		{shape}
		direction="random"
		{lineColor}
		{hoverColor}
		fillOpacity={0.14}
		{cellSize}
		{speed}
		{paused}
		lineWidth={0.5}
		trail={1.9}
		glow={0}
		fade={0.1}
		intro={false}
	/>
</div>

<style>
	.nu-texture {
		position: absolute;
		inset: 0;
		z-index: -1;
		pointer-events: none;
		border-radius: inherit;
		overflow: hidden;
	}
</style>
