<script lang="ts">
	import type { Component } from 'svelte';

	let { Preview }: { Preview: Component } = $props();
	let width = $state(180);
</script>

<!-- Render the same component as the live preview at a consistent desktop width. -->
<div class="thumbnail" inert aria-hidden="true" bind:clientWidth={width}>
	<div style:transform={`scale(${width / 900})`}><Preview /></div>
</div>

<style>
	.thumbnail {
		position: relative;
		aspect-ratio: 2;
		overflow: hidden;
		pointer-events: none;
		border-bottom: 1px solid var(--line, var(--nu-line));
	}
	.thumbnail > div {
		position: absolute;
		inset: 0 auto auto 0;
		display: grid;
		align-items: center;
		width: 900px;
		height: 450px;
		transform-origin: top left;
	}
</style>
