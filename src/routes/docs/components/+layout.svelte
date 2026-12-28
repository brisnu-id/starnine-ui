<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Footer from '../../Footer.svelte';
	import { categories, docs } from '../docs';
	import { categoryIcons, gridIcon } from '../icons/navigation';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	const hasGuide = $derived(page.route.id === '/docs/components/[name]');

	// the mobile menu stays mounted between pages, so close it after each navigation
	let open = $state(false);
	afterNavigate(() => {
		open = false;
	});

	let filter = $state('');
	const groups = [
		{ label: 'Semua kategori', icon: gridIcon, names: [] },
		{ label: 'Aksi dan isian', icon: categoryIcons.Aksi, names: ['Aksi', 'Isian'] },
		{
			label: 'Status dan tata letak',
			icon: categoryIcons['Tata letak'],
			names: ['Status', 'Tata letak']
		},
		{ label: 'Brand dan latar', icon: categoryIcons.Brand, names: ['Brand', 'Latar'] },
		{
			label: 'Teks bergerak dan animasi',
			icon: categoryIcons.Animasi,
			names: ['Teks bergerak', 'Animasi']
		},
		{
			label: 'Interaktif dan mikro',
			icon: categoryIcons.Interaktif,
			names: ['Interaktif', 'Mikro']
		}
	];
	let activeTab = $state(0);
	const selected = $derived(groups[activeTab].names);
	const shown = $derived(
		categories
			.filter((category) => !selected.length || selected.includes(category.name))
			.map((category) => ({
				...category,
				docs: category.docs.filter((doc) =>
					doc.title.toLowerCase().includes(filter.trim().toLowerCase())
				)
			}))
			.filter((category) => category.docs.length)
	);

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

{#snippet tab(index: number, label: string, d: string)}
	<button
		type="button"
		class="relative z-10 grid h-9 cursor-pointer place-items-center rounded-sm text-(--nu-muted) transition-colors duration-200 hover:text-(--nu-ink) aria-pressed:text-(--nu-brand-700) aria-pressed:[&_svg]:stroke-[2.4]"
		aria-label={label}
		title={label}
		aria-pressed={activeTab === index}
		onclick={() => (activeTab = index)}
	>
		{@render icon(d)}
	</button>
{/snippet}

{#snippet menu()}
	<nav class="grid gap-6" aria-label="Dokumentasi">
		<div
			class="grid gap-2 lg:sticky lg:-top-3 lg:z-10 lg:-mx-3 lg:-mt-3 lg:bg-(--sidebar-bg) lg:px-3 lg:pt-3 lg:pb-3"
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
				<span
					class="pointer-events-none absolute top-1 left-1 h-9 w-[calc((100%-1.75rem)/6)] rounded-sm bg-(--nu-stone) shadow-[inset_0_0_0_1px_var(--nu-line)] transition-transform duration-300 ease-out motion-reduce:transition-none"
					style:transform="translateX(calc({activeTab} * (100% + 0.25rem)))"
					aria-hidden="true"
				></span>
				{#each groups as group, index (group.label)}
					{@render tab(index, group.label, group.icon)}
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
				<span class="ml-auto opacity-60 [&_svg]:size-4 [&_svg]:[stroke-width:2.4]">
					{@render icon(external)}
				</span>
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

<!-- Keep one mounted page so switching layouts preserves the selected tab and framework. -->
<div
	style:display={hasGuide ? 'contents' : undefined}
	class="grid grid-cols-1 gap-8 px-[clamp(20px,5vw,48px)] lg:grid-cols-[16rem_minmax(0,var(--docs-content-width))] lg:justify-center lg:gap-12"
	style:--docs-content-width="56rem"
>
	{#if !hasGuide}
		<details class="nu-card mt-8 lg:hidden" bind:open>
			<summary class="nu-label cursor-pointer p-3">Menu dokumentasi</summary>
			<div class="p-2">{@render menu()}</div>
		</details>
		<div
			class="sticky top-[calc(6rem+1px)] my-8 hidden h-[calc(100dvh-7rem-1px)] [scrollbar-width:none] self-start overflow-y-auto rounded-(--nu-radius-card) border border-(--nu-line) bg-(--sidebar-bg) p-3 [--sidebar-bg:#fafafa] lg:block [&_.nu-nav_a:hover]:bg-(--nu-line)! [&_.nu-nav_a[aria-current=page]]:bg-(--nu-canvas)! [&_.nu-nav_a[aria-current=page]]:text-(--nu-ink)! [&_.nu-nav_a[aria-current=page]]:shadow-[inset_0_0_0_1px_var(--nu-line)]"
		>
			{@render menu()}
		</div>
	{/if}
	<div
		class="mx-auto w-full max-w-(--docs-content-width) min-w-0 py-8"
		style:display={hasGuide ? 'contents' : undefined}
	>
		{@render children()}
		{#if !hasGuide}<Footer />{/if}
	</div>
</div>
