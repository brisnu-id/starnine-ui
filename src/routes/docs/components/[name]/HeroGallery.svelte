<script lang="ts">
	import type { Component } from 'svelte';
	import { resolve } from '$app/paths';
	import { heroLayouts, type HeroLayout } from '../../hero';
	import GuideIcon from '../../GuideIcon.svelte';
	import Split from '../../examples/hero-section.svelte';
	import PreviewHeader from './PreviewHeader.svelte';
	import HeroThumbnail from '../HeroThumbnail.svelte';

	let { layout, prompt }: { layout: HeroLayout; prompt: string } = $props();
	const previews = import.meta.glob<Component>('../../examples/hero-section/*.svelte', {
		import: 'default',
		eager: true
	});
	const layouts = (Object.keys(heroLayouts) as HeroLayout[]).map((id) => ({
		id,
		label: heroLayouts[id],
		Preview: id === 'split' ? Split : previews[`../../examples/hero-section/${id}.svelte`]
	}));
	const index = $derived(layouts.findIndex(({ id }) => id === layout));
	const Preview = $derived(layouts[index].Preview);
	const previous = $derived(layouts[(index + layouts.length - 1) % layouts.length]);
	const next = $derived(layouts[(index + 1) % layouts.length]);
	let mobile = $state(false);
</script>

<section id="pratinjau" class="preview-panel" aria-label="Pratinjau">
	<PreviewHeader title="Layout" {prompt} />
	<div class="tools">
		<div class="switcher" data-sveltekit-reset="false" data-sveltekit-replacestate>
			<a
				href="{resolve('/docs/components/[name]', {
					name: 'hero-section'
				})}?layout={previous.id}#pratinjau"
				aria-label="Layout sebelumnya"
				title={previous.label}
			>
				<GuideIcon path="m15 6-6 6 6 6" />
			</a>
			<span aria-live="polite" aria-atomic="true">
				{heroLayouts[layout]}
				<small>{index + 1} / {layouts.length}</small>
			</span>
			<a
				href="{resolve('/docs/components/[name]', {
					name: 'hero-section'
				})}?layout={next.id}#pratinjau"
				aria-label="Layout berikutnya"
				title={next.label}
			>
				<GuideIcon path="m9 6 6 6-6 6" />
			</a>
		</div>
		<div class="viewport" role="group" aria-label="Lebar pratinjau">
			<button
				aria-label="Lebar penuh"
				title="Lebar penuh"
				aria-pressed={!mobile}
				onclick={() => (mobile = false)}
			>
				<GuideIcon path="M3 4h18v13H3zM12 17v4M8 21h8" />
			</button>
			<button
				aria-label="Ponsel"
				title="Ponsel"
				aria-pressed={mobile}
				onclick={() => (mobile = true)}
			>
				<GuideIcon
					path="M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1M11 18h2"
				/>
			</button>
		</div>
		<a class="source" href="#pasang" aria-label="Lihat kode">
			<GuideIcon path="m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18" size={16} />
			<span>Lihat </span>kode
		</a>
	</div>
	<div class="stage" class:mobile>
		{#key layout}
			<div class="sample switch-in"><Preview /></div>
		{/key}
	</div>
</section>

<section id="pilihan">
	<div class="heading">
		<h2>Pilihan layout</h2>
		<span>{layouts.length} contoh</span>
	</div>
	<ul>
		{#each layouts as item (item.id)}
			<li class:chosen={item.id === layout}>
				<HeroThumbnail Preview={item.Preview} />
				<a
					href="{resolve('/docs/components/[name]', {
						name: 'hero-section'
					})}?layout={item.id}#pratinjau"
					aria-current={item.id === layout ? 'true' : undefined}
					data-sveltekit-replacestate
				>
					{item.label}
					{#if layout === item.id}
						<GuideIcon path="m5 12 4 4L19 6" size={16} />
					{/if}
				</a>
			</li>
		{/each}
	</ul>
</section>

<style>
	li {
		border-radius: var(--nu-radius-card);
		border: 1px solid var(--nu-line-strong);
		background: var(--nu-canvas);
		overflow: clip;
	}
	.tools,
	.switcher,
	.viewport,
	.heading,
	li a {
		display: flex;
		align-items: center;
	}
	.tools {
		gap: 12px;
		margin: 8px 0 12px;
		flex-wrap: wrap;
		font-weight: 500;
		font-size: 14px;
	}
	.switcher {
		gap: 6px;
		margin-right: auto;
	}
	.switcher span {
		display: flex;
		gap: 9px;
		align-items: baseline;
	}
	small,
	.heading span {
		color: var(--soft);
		font: 400 12px var(--nu-font-mono);
		letter-spacing: 0;
	}
	.tools a,
	button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: var(--soft);
		border-radius: var(--nu-radius-control);
		min-width: 34px;
		height: 34px;
	}
	.tools a:hover,
	button:hover,
	button[aria-pressed='true'] {
		background: var(--nu-brand-50);
		color: var(--green);
	}
	.tools .source {
		color: var(--green);
		padding: 0 10px;
		border: 1px solid var(--nu-line-strong);
	}
	.source :global(svg) {
		margin-right: 7px;
	}
	.source span {
		margin-right: 0.23em;
	}
	.stage {
		background: var(--nu-canvas);
		border-radius: 4px;
		overflow: clip;
	}
	.stage.mobile {
		background: var(--nu-stone);
		padding-block: 20px;
	}
	.mobile .sample {
		max-width: 375px;
		margin-inline: auto;
		outline: 1px solid var(--nu-line);
	}
	.heading,
	li a {
		justify-content: space-between;
	}
	ul {
		margin-top: 20px;
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 14px;
	}
	li {
		position: relative;
	}
	li a {
		padding: 10px 12px;
		gap: 4px;
		font-size: 14px;
		font-weight: 500;
	}
	li a::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	li:hover,
	.chosen {
		border-color: var(--green);
		color: var(--green);
	}
	li:focus-within {
		outline: 2px solid var(--green);
		outline-offset: 3px;
	}
	.chosen {
		background: var(--nu-brand-50);
		box-shadow: 0 0 0 1px var(--green);
	}
	@media (max-width: 740px) {
		ul {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 12px;
		}
		li a {
			font-size: 13px;
			padding: 9px;
		}
		.viewport,
		.source span {
			display: none;
		}
		.tools {
			padding: 0;
			gap: 4px;
			font-size: 13px;
		}
		.switcher {
			gap: 0;
		}
		.switcher span {
			gap: 6px;
		}
		.tools .source {
			padding-inline: 8px;
			text-transform: capitalize;
		}
	}
	@media (max-width: 370px) {
		small,
		.heading span {
			display: none;
		}
	}
</style>
