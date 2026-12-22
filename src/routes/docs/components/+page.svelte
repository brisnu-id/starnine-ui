<script lang="ts">
	import type { Component } from 'svelte';
	import { resolve } from '$app/paths';
	import { PageHeader } from '#lib';
	import { categories, docs } from '../docs';

	const previews = import.meta.glob<Component>('../examples/*.svelte', {
		import: 'default',
		eager: true
	});
</script>

<svelte:head>
	<title>Komponen · Design System 9</title>
</svelte:head>

<main data-reveal class="grid min-w-0 content-start gap-10">
	<PageHeader
		eyebrow="Dokumentasi"
		title="Komponen"
		description="{docs.length} komponen dan pola NU UI. Buka satu untuk mengatur props-nya, lalu salin kodenya."
	/>

	{#each categories as category (category.name)}
		<section data-reveal class="grid gap-4">
			<h2 class="nu-heading text-xl">{category.name}</h2>
			<ul data-reveal class="grid gap-4 sm:grid-cols-2">
				{#each category.docs as doc (doc.name)}
					{@const Preview = previews[`../examples/${doc.name}.svelte`]}
					<li class="nu-card group relative grid overflow-hidden hover:border-(--nu-brand-500)">
						<!-- a picture of the component: not focusable, not read out, clicks go to the link -->
						<!-- effects have no picture: hundreds of live canvases would stall the page -->
						{#if Preview}
						<div
							class="pointer-events-none grid h-44 place-items-center overflow-hidden border-b border-(--nu-line) bg-(--nu-stone)/50"
							inert
							aria-hidden="true"
						>
							<div class="w-[150%] origin-center scale-[0.6] p-4">
								<Preview />
							</div>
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
</main>
