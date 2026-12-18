<script lang="ts">
	import type { Component } from 'svelte';
	import { resolve } from '$app/paths';
	import { PageHeader } from '#lib';
	import Code from '../../Code.svelte';
	import CopyButton from '../../CopyButton.svelte';
	import Toc from '../../Toc.svelte';
	import { tailwindNote } from '../../docs';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const previews = import.meta.glob<Component>('../../examples/*.svelte', {
		import: 'default',
		eager: true
	});

	const doc = $derived(data.doc);
	const Preview = $derived(previews[`../../examples/${doc.name}.svelte`]);
	// kept while moving between components: the page itself stays mounted
	let framework = $state('Svelte');
	const current = $derived(data.examples.find((item) => item.framework === framework)!);
	const propsCode = $derived(framework === 'Svelte' ? data.props : undefined);
	const sections = $derived<[string, string][]>([
		['contoh', 'Contoh'],
		['pasang', 'Pasang'],
		...(propsCode ? [['props', 'Props'] satisfies [string, string]] : []),
		['class', 'Class CSS']
	]);
</script>

<svelte:head>
	<title>{doc.title} · NU UI Kit</title>
</svelte:head>

<div class="grid min-w-0 grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_10rem]">
	<!-- keyed so each component animates in and no example's state carries over -->
	{#key doc.name}
		<main data-reveal class="flex min-w-0 flex-col gap-10">
			<PageHeader title={doc.title} description={doc.description}>
				{#snippet actions()}
					<CopyButton text={data.markdown} label="Salin halaman" />
					<a
						class="nu-btn nu-btn-outline"
						href={resolve('/docs/components/[name].md', { name: doc.name })}
						data-sveltekit-reload
					>
						.md
					</a>
				{/snippet}
			</PageHeader>

			<section data-reveal class="flex flex-col gap-3" id="contoh" aria-label="Contoh">
				<div class="nu-card p-6">
					<Preview />
				</div>
				<div class="flex flex-wrap gap-1" role="group" aria-label="Framework">
					{#each data.examples as item (item.framework)}
						<button
							type="button"
							class="nu-btn nu-btn-ghost aria-pressed:bg-(--nu-stone) aria-pressed:text-(--nu-ink)"
							aria-pressed={item.framework === framework}
							onclick={() => (framework = item.framework)}
						>
							{item.framework}
						</button>
					{/each}
				</div>
				<Code {...current.example} />
				<p class="nu-page-description">{tailwindNote}</p>
			</section>

			<section data-reveal class="flex flex-col gap-3" id="pasang">
				<h2 class="nu-heading text-xl">Pasang</h2>
				<Code {...current.install} />
			</section>

			{#if propsCode}
				<section data-reveal class="flex flex-col gap-3" id="props">
					<h2 class="nu-heading text-xl">Props</h2>
					<Code {...propsCode} />
				</section>
			{/if}

			<section data-reveal class="flex flex-col gap-3" id="class">
				<h2 class="nu-heading text-xl">Class CSS</h2>
				<p class="nu-page-description">Untuk React, Vue, dan HTML biasa.</p>
				<p class="m-0 font-mono text-sm leading-relaxed">{doc.classes}</p>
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
	{/key}

	<Toc {sections} />
</div>
