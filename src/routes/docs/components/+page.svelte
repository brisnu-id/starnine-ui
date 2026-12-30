<script lang="ts">
	import type { Component } from 'svelte';
	import { resolve } from '$app/paths';
	import GuideFrame from '../GuideFrame.svelte';
	import type { PageProps } from './$types';
	import Card from '#lib/components/Card.svelte';
	import HeroThumbnail from './HeroThumbnail.svelte';
	import { categories, docs } from '../docs';

	let { data }: PageProps = $props();
	const sections = categories.map(({ name }) => [name.toLowerCase().replaceAll(' ', '-'), name]);
	const previews = import.meta.glob<Component>('../examples/*.svelte', {
		import: 'default',
		eager: true
	});
</script>

<svelte:head>
	<title>Komponen · Starnine UI</title>
</svelte:head>

<GuideFrame
	title="Komponen"
	description="{docs.length} komponen dan pola siap pakai. Pilih komponen untuk mencoba dan menyalin kodenya."
	eyebrow={['Dokumentasi', 'Komponen']}
	docs={data.navigationDocs}
	{sections}
>
	{#snippet navigation()}
		<a href={resolve('/docs')}>← &nbsp; Pengantar</a>
		<a href={resolve('/docs/components/[name]', { name: 'button' })}>Button &nbsp; →</a>
	{/snippet}
	{#each categories as category, index (category.name)}
		<section id={sections[index][0]} class="grid gap-4">
			<h2>{category.name}</h2>
			<ul data-reveal class="grid gap-4 sm:grid-cols-2">
				{#each category.docs as doc (doc.name)}
					{@const Preview = previews[`../examples/${doc.name}.svelte`]}
					<li class="nu-card group relative grid overflow-hidden hover:border-(--nu-brand-500)">
						<!-- a picture of the component: not focusable, not read out, clicks go to the link -->
						<!-- effects have no picture: hundreds of live canvases would stall the page -->
						{#if Preview}
							<div
								class="pointer-events-none flex h-44 items-center justify-center overflow-hidden border-b border-(--nu-line) bg-(--nu-stone)/50"
								inert
								aria-hidden="true"
							>
								{#if doc.name === 'button'}
									<div class="flex gap-3">
										<span class="nu-btn nu-btn-outline">Batal</span><span
											class="nu-btn nu-btn-primary"
										>
											Simpan
										</span>
									</div>
								{:else if doc.name === 'card'}
									<div class="w-[90%] max-w-80">
										<Card title="Aduan saya">Akses Persuratan terkunci</Card>
									</div>
								{:else if doc.name === 'hero-section'}
									<div class="w-[90%] max-w-80">
										<HeroThumbnail {Preview} />
									</div>
								{:else}
									<div
										class:dialog-preview={doc.name === 'dialog'}
										class="max-h-[260px] w-[150%] shrink-0 origin-center scale-[0.6] p-4"
									>
										<Preview />
									</div>
								{/if}
							</div>
						{/if}
						<div class="p-4">
							<a
								class="nu-heading block after:absolute after:inset-0"
								href={resolve('/docs/components/[name]', { name: doc.name })}
							>
								{doc.title}
							</a>
							<span class="mt-1 block text-sm text-(--nu-muted)">{doc.description}</span>
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</GuideFrame>

<style>
	.dialog-preview {
		display: grid;
		justify-items: center;
	}
	section {
		scroll-margin-top: 44px;
	}
	section + section {
		margin-top: 44px;
	}
	h2 {
		font-size: 28px;
		font-weight: 600;
		letter-spacing: -0.04em;
	}
</style>
