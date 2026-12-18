<script lang="ts">
	import type { Component } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { PageHeader } from '#lib';
	import Code from '../../Code.svelte';
	import CopyButton from '../../CopyButton.svelte';
	import Toc from '../../Toc.svelte';
	import { installCommand, markdown, tailwindNote } from '../../docs';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const previews = import.meta.glob<Component>('../../examples/*.svelte', {
		import: 'default',
		eager: true
	});

	const doc = $derived(data.doc);
	const Preview = $derived(previews[`../../examples/${doc.name}.svelte`]);
	const sections = $derived<[string, string][]>([
		['contoh', 'Contoh'],
		['pasang', 'Pasang'],
		...(doc.props ? [['props', 'Props'] satisfies [string, string]] : []),
		['class', 'Class CSS']
	]);
</script>

<svelte:head>
	<title>{doc.title} · NU UI Kit</title>
</svelte:head>

<div class="grid min-w-0 grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_10rem]">
	<main class="flex min-w-0 flex-col gap-10">
		<PageHeader title={doc.title} description={doc.description}>
			{#snippet actions()}
				<CopyButton text={markdown(doc, page.url.origin)} label="Salin halaman" />
				<a
					class="nu-btn nu-btn-outline"
					href={resolve('/docs/components/[name].md', { name: doc.name })}
					data-sveltekit-reload
				>
					.md
				</a>
			{/snippet}
		</PageHeader>

		<section class="flex flex-col gap-3" id="contoh" aria-label="Contoh">
			<div class="nu-card p-6">
				<!-- keyed so one example's state never carries over to the next page -->
				{#key doc.name}<Preview />{/key}
			</div>
			<Code code={doc.code} />
			<p class="nu-page-description">{tailwindNote}</p>
		</section>

		<section class="flex flex-col gap-3" id="pasang">
			<h2 class="nu-heading text-xl">Pasang</h2>
			<Code code={installCommand(page.url.origin, ...doc.install)} />
		</section>

		{#if doc.props}
			<section class="flex flex-col gap-3" id="props">
				<h2 class="nu-heading text-xl">Props</h2>
				<Code code={doc.props} />
			</section>
		{/if}

		<section class="flex flex-col gap-3" id="class">
			<h2 class="nu-heading text-xl">Class CSS</h2>
			<p class="nu-page-description">Untuk React dan HTML biasa.</p>
			<Code code={doc.classes} />
		</section>

		<nav class="flex justify-between gap-3" aria-label="Komponen lain">
			{#if data.previous}
				<a
					class="nu-btn nu-btn-outline"
					href={resolve('/docs/components/[name]', { name: data.previous.name })}
				>
					← {data.previous.title}
				</a>
			{/if}
			{#if data.next}
				<a
					class="nu-btn nu-btn-outline ml-auto"
					href={resolve('/docs/components/[name]', { name: data.next.name })}
				>
					{data.next.title} →
				</a>
			{/if}
		</nav>
	</main>

	<Toc {sections} />
</div>
