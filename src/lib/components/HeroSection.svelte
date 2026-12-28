<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		eyebrow?: string;
		description?: string;
		heading?: 'h1' | 'h2';
		layout?:
			| 'split'
			| 'centered'
			| 'cover'
			| 'showcase'
			| 'reverse'
			| 'gallery'
			| 'stats'
			| 'form'
			| 'editorial'
			| 'search'
			| 'overlap'
			| 'banner';
		actions?: Snippet;
		media?: Snippet;
	}

	let {
		title,
		eyebrow,
		description,
		heading = 'h1',
		layout = 'centered',
		actions,
		media
	}: Props = $props();
</script>

<section class="nu-hero">
	<div class="nu-hero-inner nu-hero-{layout}">
		<div class="nu-hero-copy">
			<div>
				{#if eyebrow}<p class="nu-label-mono">{eyebrow}</p>{/if}
				<svelte:element this={heading} class="nu-hero-title">{title}</svelte:element>
			</div>
			{#if description}<p class="nu-hero-description">{description}</p>{/if}
			{#if actions}<div class="nu-actions">{@render actions()}</div>{/if}
		</div>
		{#if media}<div class="nu-hero-media">{@render media()}</div>{/if}
	</div>
</section>
