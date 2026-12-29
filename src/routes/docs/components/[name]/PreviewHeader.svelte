<script lang="ts">
	import type { Snippet } from 'svelte';
	import CopyButton from '../../CopyButton.svelte';
	import GuideIcon from '../../GuideIcon.svelte';

	let {
		title,
		id,
		prompt,
		controls
	}: { title: string; id?: string; prompt: string; controls?: Snippet } = $props();
</script>

<div class="preview-header">
	{#if title}<h2 {id}>{title}</h2>{/if}
	<div class="actions">
		{@render controls?.()}
		<CopyButton text={prompt} label="Copy for AI" size="sm" enhanced>
			{#snippet icon()}
				<GuideIcon
					path="M8 8V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2M6 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"
					size={16}
				/>
			{/snippet}
		</CopyButton>
	</div>
</div>

<style>
	.preview-header,
	.actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.preview-header {
		align-items: flex-start;
		justify-content: space-between;
		margin-right: -12px;
		row-gap: 20px;
	}
	h2 {
		font: 600 14px/20px var(--nu-font-sans);
		letter-spacing: normal;
	}
	.actions {
		align-items: center;
		justify-content: flex-end;
		margin: -12px 0 0 auto;
	}
	@media (max-width: 740px) {
		.preview-header {
			margin-right: -8px;
		}
	}
</style>
