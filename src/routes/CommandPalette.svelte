<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, tick } from 'svelte';
	import { categoryIcons, gridIcon } from './docs/icons/navigation';

	interface Entry {
		title: string;
		category: string;
		route:
			| ['/']
			| ['/docs']
			| ['/docs/spacing']
			| ['/docs/components']
			| ['/brand']
			| ['/docs/components/[name]', { name: string }];
		icon: string;
		keywords?: string;
	}

	let {
		docs,
		placeholder = 'Cari…'
	}: { placeholder?: string; docs: { slug: string; title: string; category: string }[] } = $props();

	const pages: Entry[] = [
		{
			title: 'Beranda',
			category: 'Halaman',
			route: ['/'],
			icon: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM9 21v-7h6v7',
			keywords: 'home'
		},
		{
			title: 'Pengantar',
			category: 'Halaman',
			route: ['/docs'],
			icon: 'M4 19V5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0 0 4h14M8 7h8m-8 4h6',
			keywords: 'docs dokumentasi install instalasi'
		},
		{
			title: 'Spacing',
			category: 'Halaman',
			route: ['/docs/spacing'],
			icon: 'M3 4h18M3 20h18M12 7v10m-3-7 3-3 3 3m-6 4 3 3 3-3',
			keywords: 'jarak kelompok judul subtitle proximity'
		},
		{
			title: 'All Components',
			category: 'Halaman',
			route: ['/docs/components'],
			icon: gridIcon,
			keywords: 'components katalog'
		},
		{
			title: 'Brand kit',
			category: 'Halaman',
			route: ['/brand'],
			icon: 'M5 7V4h3m8 0h3v3m0 10v3h-3m-8 0H5v-3m3-1 4-8 4 8m-6-3h4',
			keywords: 'pedoman logo warna tipografi'
		}
	];

	const id = $props.id();
	let dialog: HTMLDialogElement;
	let input: HTMLInputElement;
	let resultsPanel: HTMLDivElement;
	let shortcut = $state('⌘K');
	let query = $state('');
	let activeIndex = $state(0);

	const entries = $derived([
		...pages,
		...docs.map(({ slug, title, category }): Entry => ({
			title,
			category,
			route: ['/docs/components/[name]', { name: slug }],
			icon: categoryIcons[category] ?? gridIcon,
			keywords: slug
		}))
	]);

	const normalize = (text: string) =>
		text
			.toLowerCase()
			.trim()
			.replace(/[-\s]+/g, ' ');
	const results = $derived.by(() => {
		const search = normalize(query);
		if (!search) return pages;

		const words = search.split(' ');
		const matches = entries
			.map((entry) => {
				const title = normalize(entry.title);
				const keywords = normalize(entry.keywords ?? '');
				const haystack = `${title} ${keywords} ${normalize(entry.category)}`;
				if (!words.every((word) => haystack.includes(word))) return { entry, rank: 0 };
				if (title === search) return { entry, rank: 4 };
				if (title.startsWith(search)) return { entry, rank: 3 };
				if (title.includes(search) || keywords.includes(search)) return { entry, rank: 2 };
				return { entry, rank: 1 };
			})
			.filter(({ rank }) => rank > 0);
		return matches.sort((a, b) => b.rank - a.rank).map(({ entry }) => entry);
	});

	onMount(() => {
		if (!/Mac|iPhone|iPad/.test(navigator.platform)) shortcut = 'Ctrl K';
	});

	afterNavigate(() => dialog?.close());

	function open() {
		if (dialog.open) return;
		query = '';
		activeIndex = 0;
		dialog.showModal();
		input.focus();
		resultsPanel.scrollTop = 0;
	}

	function handleShortcut(event: KeyboardEvent) {
		if (
			event.defaultPrevented ||
			event.isComposing ||
			event.altKey ||
			event.shiftKey ||
			!(event.metaKey || event.ctrlKey) ||
			event.key.toLowerCase() !== 'k'
		)
			return;

		event.preventDefault();
		if (event.repeat) return;
		if (dialog.open) dialog.close();
		else open();
	}

	function navigate(entry: Entry) {
		dialog.close();
		void goto(resolve(...entry.route));
	}

	async function handleResultsKey(event: KeyboardEvent) {
		if (event.isComposing || !results.length) return;

		if (event.key === 'Enter') {
			event.preventDefault();
			navigate(results[activeIndex]);
		} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const direction = event.key === 'ArrowDown' ? 1 : -1;
			activeIndex = (activeIndex + direction + results.length) % results.length;
			await tick();
			document.getElementById(`${id}-result-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
		}
	}
</script>

<svelte:window onkeydown={handleShortcut} />

{#snippet searchIcon()}
	<svg
		viewBox="0 0 24 24"
		class="size-5 shrink-0"
		fill="none"
		stroke="currentColor"
		stroke-width="1.7"
		stroke-linecap="round"
		aria-hidden="true"
	>
		<circle cx="10.5" cy="10.5" r="6" />
		<path d="m15 15 4.5 4.5" />
	</svg>
{/snippet}

<button
	type="button"
	class="inline-flex size-10 cursor-pointer items-center justify-center gap-2 rounded-(--nu-radius-control) border border-(--nu-line) bg-(--nu-stone) text-sm text-(--nu-muted) transition-colors hover:border-(--nu-line-strong) hover:text-(--nu-ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--nu-brand-500) md:h-9 md:w-40 md:justify-start md:pr-2 md:pl-2.5"
	aria-label="Cari di situs"
	aria-haspopup="dialog"
	aria-keyshortcuts="Meta+K Control+K"
	onclick={open}
>
	{@render searchIcon()}
	<span class="hidden md:inline">{placeholder}</span>
	<kbd
		class="ml-auto hidden h-5 items-center rounded border border-(--nu-line) bg-(--nu-canvas) px-1.5 font-mono text-xs text-(--nu-muted) shadow-xs md:inline-flex"
		aria-hidden="true"
	>
		{shortcut}
	</kbd>
</button>

<dialog
	{@attach (node: HTMLDialogElement) => {
		dialog = node;
	}}
	class="nu-dialog command-palette overflow-hidden p-0"
	aria-labelledby="{id}-title"
	onpointerdown={(event) => {
		if (event.target === dialog) dialog.close();
	}}
>
	<div class="grid max-h-[min(34rem,calc(100dvh-3rem))] grid-rows-[auto_minmax(0,1fr)_auto]">
		<div class="border-b border-(--nu-line) p-3">
			<div class="mb-2 flex items-center justify-between gap-3">
				<h2 id="{id}-title" class="nu-dialog-title m-0 px-1">Navigasi cepat</h2>
				<button
					type="button"
					class="nu-btn nu-btn-ghost size-11 p-0"
					aria-label="Tutup navigasi cepat"
					onclick={() => dialog.close()}
				>
					<svg
						viewBox="0 0 24 24"
						class="size-5"
						fill="none"
						stroke="currentColor"
						stroke-width="1.6"
						stroke-linecap="round"
						aria-hidden="true"
					>
						<path d="m6 6 12 12M18 6 6 18" />
					</svg>
				</button>
			</div>
			<label class="nu-label sr-only" for="{id}-search">Cari halaman atau komponen</label>
			<div class="relative">
				<span
					class="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-(--nu-muted)"
				>
					{@render searchIcon()}
				</span>
				<input
					{@attach (node: HTMLInputElement) => {
						input = node;
					}}
					id="{id}-search"
					class="nu-input pl-10"
					placeholder="Cari halaman atau komponen…"
					type="text"
					role="combobox"
					autocomplete="off"
					aria-autocomplete="list"
					aria-controls="{id}-results"
					aria-expanded="true"
					aria-activedescendant={results.length ? `${id}-result-${activeIndex}` : undefined}
					value={query}
					oninput={(event) => {
						query = event.currentTarget.value;
						activeIndex = 0;
						resultsPanel.scrollTop = 0;
					}}
					onkeydown={handleResultsKey}
				/>
			</div>
		</div>

		<div
			{@attach (node: HTMLDivElement) => {
				resultsPanel = node;
			}}
			class="min-h-0 overflow-y-auto overscroll-contain p-2"
		>
			<div id="{id}-results" role="listbox" aria-label="Tujuan navigasi">
				{#each results as entry, index (entry.route)}
					<button
						id="{id}-result-{index}"
						type="button"
						role="option"
						tabindex="-1"
						aria-selected={index === activeIndex}
						class="group flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-(--nu-radius-control) px-3 py-2 text-left text-sm text-(--nu-ink) hover:bg-(--nu-stone) aria-selected:bg-(--nu-success-bg)"
						onclick={() => navigate(entry)}
					>
						<svg
							viewBox="0 0 24 24"
							class="size-4 shrink-0 text-(--nu-muted) group-aria-selected:text-(--nu-success-text)"
							fill="none"
							stroke="currentColor"
							stroke-width="1.6"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d={entry.icon} />
						</svg>
						<span class="min-w-0 flex-1 font-medium">{entry.title}</span>
						<span class="shrink-0 text-xs text-(--nu-muted)">{entry.category}</span>
					</button>
				{/each}
			</div>
			{#if !results.length}
				<p role="status" class="m-0 px-3 py-6 text-center text-(--nu-muted)">
					Tidak ada hasil. Coba kata kunci lain.
				</p>
			{/if}
		</div>

		<div
			class="hidden flex-wrap gap-x-4 gap-y-1 border-t border-(--nu-line) px-4 py-3 text-xs text-(--nu-muted) sm:flex"
		>
			<span><kbd>↑</kbd> <kbd>↓</kbd> Pilih</span>
			<span><kbd>Enter</kbd> Buka</span>
			<span><kbd>Esc</kbd> Tutup</span>
		</div>
	</div>
</dialog>

<style>
	.command-palette {
		width: min(36rem, calc(100vw - 32px));
		margin-block: clamp(12px, 10dvh, 6rem) auto;
	}
</style>
