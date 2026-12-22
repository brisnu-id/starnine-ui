<script lang="ts">
	import BubbleMenu from '#lib/effects/BubbleMenu.svelte';
</script>

{#snippet logo()}
	<strong style="font-family: var(--nu-font-heading); letter-spacing: -0.02em;">NU UI</strong>
{/snippet}

<div style="position: relative; width: 100%; height: 640px; background: var(--nu-stone, #f4f4f4);">
	<BubbleMenu {logo} style="top: 56px;" />
</div>
