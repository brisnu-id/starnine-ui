<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Footer from '../Footer.svelte';
	import { categories, docs } from './docs';
	import { categoryIcons, gridIcon } from './icons/navigation';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// the mobile menu stays mounted between pages, so close it after each navigation
	let open = $state(false);
	afterNavigate(() => {
		open = false;
	});

	let filter = $state('');
	// '' shows every category
	let only = $state('');
	const shown = $derived(
		categories
			.filter((category) => !only || category.name === only)
			.map((category) => ({
				...category,
				docs: category.docs.filter((doc) =>
					doc.title.toLowerCase().includes(filter.trim().toLowerCase())
				)
			}))
			.filter((category) => category.docs.length)
	);

	const activeTab = $derived(only ? categories.findIndex((c) => c.name === only) + 1 : 0);

	const current = (path: string) => (page.url.pathname === path ? 'page' : undefined);

	const external = 'M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3';
	const search = 'M21 21l-4.34-4.34M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16z';
</script>

{#snippet icon(d: string)}
	<svg
		class="size-5 shrink-0"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.6"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<path {d} />
	</svg>
{/snippet}

{#snippet tab(name: string, label: string, d: string)}
	<button
		type="button"
		class="grid h-9 cursor-pointer place-items-center relative z-10 rounded-sm text-(--nu-muted) transition-colors duration-200 hover:text-(--nu-ink) aria-pressed:text-(--nu-ink)"
		aria-label={label}
		title={label}
		aria-pressed={only === name}
		onclick={() => (only = name)}
	>
		{@render icon(d)}
	</button>
{/snippet}

{#snippet menu()}
	<nav class="grid gap-6" aria-label="Dokumentasi">
		<div
			class="grid gap-2 lg:sticky lg:-top-3 lg:z-10 lg:-mx-3 lg:-mt-3 lg:bg-(--nu-stone) lg:px-3 lg:pt-3 lg:pb-3"
		>
			<a
				class="flex min-h-10 items-center gap-2 rounded-(--nu-radius-control) border border-(--nu-line-strong) bg-(--nu-canvas) px-3 text-sm font-medium text-(--nu-ink) no-underline"
				href={resolve('/docs/components')}
				aria-current={current(resolve('/docs/components'))}
			>
				<span class="text-(--nu-muted)">{@render icon(gridIcon)}</span>
				All Components
			</a>
			<div
				class="relative grid grid-cols-6 gap-1 rounded-(--nu-radius-control) border border-(--nu-line-strong) bg-(--nu-canvas) p-1"
				role="group"
				aria-label="Saring kategori"
			>
				<!-- slides under the active tab; 6 equal cells a row, 4px gap, rows as tall as the h-9 tabs -->
				<span
					class="pointer-events-none absolute top-1 left-1 h-9 w-[calc((100%-1.75rem)/6)] rounded-sm bg-(--nu-stone) shadow-[inset_0_0_0_1px_var(--nu-line)] transition-transform duration-300 ease-out motion-reduce:transition-none"
					style:transform="translate(calc({activeTab % 6} * (100% + 0.25rem)), calc({Math.floor(
						activeTab / 6
					)} * (100% + 0.25rem)))"
					aria-hidden="true"
				></span>
					{@render tab('', 'Semua kategori', gridIcon)}
				{#each categories as category (category.name)}
						{@render tab(category.name, category.name, categoryIcons[category.name] ?? gridIcon)}
				{/each}
			</div>
			<div class="relative text-(--nu-muted)">
				<span class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 [&_svg]:size-4">
					{@render icon(search)}
				</span>
				<input
					class="nu-input min-h-10 py-2 pl-9 text-sm"
					type="search"
					placeholder="Cari {docs.length} komponen"
					aria-label="Cari komponen"
					bind:value={filter}
				/>
			</div>
		</div>
		<div class="nu-nav">
			<p class="nu-label-mono px-3 pb-1">Mulai</p>
			<a href={resolve('/docs')} aria-current={current(resolve('/docs'))}>Pengantar</a>
			<a href={resolve('/llms.txt')} target="_blank" rel="noopener">
				llms.txt
				<span class="ml-auto opacity-60 [&_svg]:size-4 [&_svg]:[stroke-width:2.4]">{@render icon(external)}</span>
			</a>
		</div>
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
		class="sticky top-20 mb-8 hidden h-[calc(100dvh-6rem)] [scrollbar-width:none] self-start overflow-y-auto rounded-(--nu-radius-card) border border-(--nu-line) bg-(--nu-stone) p-3 shadow-[0_8px_24px_rgb(10_10_10/0.08)] lg:block [&_.nu-nav_a:hover]:bg-(--nu-line)! [&_.nu-nav_a[aria-current=page]]:bg-(--nu-canvas)! [&_.nu-nav_a[aria-current=page]]:text-(--nu-ink)! [&_.nu-nav_a[aria-current=page]]:shadow-[inset_0_0_0_1px_var(--nu-line)]"
	>
		{@render menu()}
	</div>
	<div class="mx-auto w-full max-w-3xl min-w-0 py-8">
		{@render children()}
		<Footer />
	</div>
</div>
