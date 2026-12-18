<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { componentDocs, patternDocs } from './docs';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// the mobile menu stays mounted between pages, so close it after each navigation
	let open = $state(false);
	afterNavigate(() => {
		open = false;
	});

	const current = (path: string) => (page.url.pathname === path ? 'page' : undefined);
	const groups = [
		['Komponen', componentDocs],
		['Pola class CSS', patternDocs]
	] as const;
</script>

{#snippet menu()}
	<nav class="grid gap-6" aria-label="Dokumentasi">
		<div class="nu-nav">
			<p class="nu-label-mono px-3 pb-1">Mulai</p>
			<a href={resolve('/docs')} aria-current={current(resolve('/docs'))}>Pengantar</a>
			<a href={resolve('/docs/components')} aria-current={current(resolve('/docs/components'))}>
				Semua komponen
			</a>
			<a href={resolve('/llms.txt')} data-sveltekit-reload>llms.txt</a>
		</div>
		{#each groups as [label, list] (label)}
			<div class="nu-nav">
				<p class="nu-label-mono px-3 pb-1">{label}</p>
				{#each list as doc (doc.name)}
					{@const href = resolve('/docs/components/[name]', { name: doc.name })}
					<a {href} aria-current={current(href)}>{doc.title}</a>
				{/each}
			</div>
		{/each}
	</nav>
{/snippet}

<div class="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-5 py-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
	<details class="nu-card lg:hidden" bind:open>
		<summary class="nu-label cursor-pointer p-3">Menu dokumentasi</summary>
		<div class="p-2">{@render menu()}</div>
	</details>
	<div class="hidden lg:block">{@render menu()}</div>
	{@render children()}
</div>
