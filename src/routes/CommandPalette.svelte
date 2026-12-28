<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, tick } from 'svelte';

	interface Entry {
		title: string;
		category: string;
		href: string;
		keywords?: string;
	}

	let { docs }: { docs: { slug: string; title: string; category: string }[] } = $props();

	const pages: Entry[] = [
		{ title: 'Beranda', category: 'Halaman', href: resolve('/'), keywords: 'home' },
		{
			title: 'Pengantar',
			category: 'Halaman',
			href: resolve('/docs'),
			keywords: 'docs dokumentasi install instalasi'
		},
		{
			title: 'Semua komponen',
			category: 'Halaman',
			href: resolve('/docs/components'),
			keywords: 'components katalog'
		},
		{
			title: 'Brand kit',
			category: 'Halaman',
			href: resolve('/brand'),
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
			href: resolve('/docs/components/[name]', { name: slug }),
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
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- entries use resolve above
		void goto(entry.href);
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
	class="nu-btn nu-btn-ghost gap-2 px-3"
	aria-label="Cari di situs"
	aria-haspopup="dialog"
	aria-keyshortcuts="Meta+K Control+K"
	onclick={open}
>
	{@render searchIcon()}
	<span class="hidden md:inline">Cari</span>
	<kbd
		class="hidden rounded border border-(--nu-line) px-1.5 font-mono text-xs text-(--nu-muted) md:inline"
		aria-hidden="true"
	>
		{shortcut}
	</kbd>
</button>

<dialog
	bind:this={dialog}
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
					class="nu-btn nu-btn-ghost px-3 py-1"
					aria-label="Tutup navigasi cepat"
					onclick={() => dialog.close()}
				>
					<span aria-hidden="true">Tutup</span>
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
					bind:this={input}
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

		<div bind:this={resultsPanel} class="min-h-0 overflow-y-auto overscroll-contain p-2">
			<div id="{id}-results" role="listbox" aria-label="Tujuan navigasi">
				{#each results as entry, index (entry.href)}
					<button
						id="{id}-result-{index}"
						type="button"
						role="option"
						tabindex="-1"
						aria-selected={index === activeIndex}
						class="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-(--nu-radius-control) px-3 py-2 text-left text-sm text-(--nu-ink) hover:bg-(--nu-stone) aria-selected:bg-(--nu-success-bg)"
						onclick={() => navigate(entry)}
					>
						<span class="font-medium">{entry.title}</span>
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
