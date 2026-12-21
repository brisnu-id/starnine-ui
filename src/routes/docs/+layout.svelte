<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { categories, docs } from './docs';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// the mobile menu stays mounted between pages, so close it after each navigation
	let open = $state(false);
	afterNavigate(() => {
		open = false;
	});

	let filter = $state('');
	const shown = $derived(
		categories
			.map((category) => ({
				...category,
				docs: category.docs.filter((doc) =>
					doc.title.toLowerCase().includes(filter.trim().toLowerCase())
				)
			}))
			.filter((category) => category.docs.length)
	);

	const current = (path: string) => (page.url.pathname === path ? 'page' : undefined);
</script>

{#snippet menu()}
	<nav class="grid gap-6" aria-label="Dokumentasi">
		<div class="nu-nav">
			<p class="nu-label-mono px-3 pb-1">Mulai</p>
			<a href={resolve('/docs')} aria-current={current(resolve('/docs'))}>Pengantar</a>
			<a href={resolve('/docs/components')} aria-current={current(resolve('/docs/components'))}>
				Semua komponen
			</a>
			<a href={resolve('/llms.txt')} target="_blank" rel="noopener">llms.txt</a>
		</div>
		<input
			class="nu-input min-h-10 py-2 text-sm"
			type="search"
			placeholder="Cari {docs.length} komponen"
			aria-label="Cari komponen"
			bind:value={filter}
		/>
		{#each shown as category (category.name)}
			<div class="nu-nav">
				<p class="nu-label-mono px-3 pb-1">{category.name}</p>
				{#each category.docs as doc (doc.name)}
					{@const href = resolve('/docs/components/[name]', { name: doc.name })}
					<a {href} aria-current={current(href)}>{doc.title}</a>
				{/each}
			</div>
		{:else}
			<p class="nu-page-description px-3">Tidak ada yang cocok.</p>
		{/each}
	</nav>
{/snippet}

<!-- full width with the header's gutter; the right column is kept free for Toc, so content is centred on the screen -->
<div
	class="grid grid-cols-1 gap-8 px-[clamp(20px,5vw,48px)] lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12 xl:grid-cols-[16rem_minmax(0,1fr)_16rem]"
>
	<details class="nu-card mt-8 lg:hidden" bind:open>
		<summary class="nu-label cursor-pointer p-3">Menu dokumentasi</summary>
		<div class="p-2">{@render menu()}</div>
	</details>
	<div
		class="nu-card sticky top-20 mb-8 hidden max-h-[calc(100dvh-6rem)] [scrollbar-width:none] self-start overflow-y-auto p-3 lg:block"
	>
		{@render menu()}
	</div>
	<div class="mx-auto w-full max-w-3xl min-w-0 py-8">{@render children()}</div>
</div>
