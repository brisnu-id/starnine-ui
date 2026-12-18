<script lang="ts">
	import { resolve } from '$app/paths';
	import { PageHeader } from '#lib';
	import { componentDocs, patternDocs } from '../docs';

	const groups = [
		['Komponen Svelte', componentDocs],
		['Pola class CSS', patternDocs]
	] as const;
</script>

<svelte:head>
	<title>Komponen · NU UI Kit</title>
</svelte:head>

<main data-reveal class="grid min-w-0 content-start gap-10">
	<PageHeader
		eyebrow="Dokumentasi"
		title="Komponen"
		description="Semua yang ada di NU UI. Tiap halaman berisi contoh, kode, dan perintah pasang."
	/>

	{#each groups as [label, list] (label)}
		<section data-reveal class="grid gap-4">
			<h2 class="nu-heading text-xl">{label}</h2>
			<ul data-reveal class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
				{#each list as doc (doc.name)}
					<li class="grid">
						<a
							class="nu-card p-4 hover:border-(--nu-brand-500)"
							href={resolve('/docs/components/[name]', { name: doc.name })}
						>
							<span class="nu-heading block">{doc.title}</span>
							<span class="mt-1 block text-sm text-(--nu-muted)">{doc.description}</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</main>
