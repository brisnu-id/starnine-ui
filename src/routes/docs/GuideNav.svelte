<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import GuideIcon from './GuideIcon.svelte';
	import type { PageProps } from './$types';

	let {
		active,
		docs,
		component
	}: { active: string; component?: string; docs: PageProps['data']['navigationDocs'] } = $props();
	let open = $state(false);

	const start = [
		['mulai', 'Pengantar'],
		['pasang', 'Instalasi'],
		['tema', 'Tema'],
		['ai', 'Panduan AI']
	];
	const current = $derived(
		start.findIndex(
			([id]) => id === (active === 'pakai' || active === 'sveltekit' ? 'pasang' : active)
		)
	);
	const catalog = $derived(page.route.id === '/docs/components');
	let categoryFilter = $state('');
	const categoriesList = $derived([...new Set(docs.map((doc) => doc.category))]);
	const components = $derived(
		docs.filter((doc) => ['Aksi', 'Isian', 'Status', 'Tata letak', 'Brand'].includes(doc.category))
	);
	const matches = (doc: PageProps['data']['navigationDocs'][number]) =>
		(!categoryFilter || doc.category === categoryFilter) &&
		doc.title.toLowerCase().includes(search.trim().toLowerCase());
	const charts = $derived(docs.filter((doc) => doc.category === 'Chart'));
	const textures = $derived(docs.filter((doc) => doc.category === 'Texture'));
	const effects = $derived(
		docs.filter(
			(doc) => !components.includes(doc) && !charts.includes(doc) && !textures.includes(doc)
		)
	);
	const categories = $derived([...new Set(effects.map((doc) => doc.category))]);
	let search = $state('');
	afterNavigate(() => {
		open = false;
		search = '';
		categoryFilter = '';
		const panel = document.querySelector('.guide-layout > aside');
		const link = panel?.querySelector('a[aria-current="page"]');
		if (!link || !panel) return;
		const { top, bottom } = link.getBoundingClientRect();
		if (top < panel.getBoundingClientRect().top || bottom > innerHeight) {
			panel.scrollTop += top - panel.getBoundingClientRect().top - panel.clientHeight / 2;
		}
	});
</script>

{#snippet links()}
	<nav aria-label="Dokumentasi">
		<h2>Mulai</h2>
		<div class:sections={current >= 0 && !component} style:--row={current}>
			{#each start as [id, title], index (id)}
				<a
					href="{resolve('/docs')}#{id}"
					onclick={() => (open = false)}
					aria-current={!component && current === index ? 'location' : undefined}
				>
					{title}
				</a>
			{/each}
			<a
				href={resolve('/docs/spacing')}
				aria-current={page.route.id === '/docs/spacing' ? 'page' : undefined}
			>
				Spacing
			</a>
		</div>
		<h2>Komponen</h2>
		{#if catalog}
			<input
				type="search"
				bind:value={search}
				placeholder="Cari {docs.length} komponen"
				aria-label="Cari komponen"
			/>
			<select bind:value={categoryFilter} aria-label="Kategori komponen">
				<option value="">Semua kategori</option>
				{#each categoriesList as name (name)}
					<option value={name}>{name}</option>
				{/each}
			</select>
		{/if}
		{#each [components, charts, textures] as group (group)}
			{@const list = catalog ? group.filter(matches) : group}
			{@const index = list.findIndex((doc) => doc.slug === component)}
			{#if list.length}
				{#if group !== components}<h2>{list[0].category}</h2>{/if}
				<div class:sections={index >= 0} style:--row={index}>
					{#each list as doc (doc.slug)}
						<a
							aria-current={component === doc.slug ? 'page' : undefined}
							href={resolve('/docs/components/[name]', { name: doc.slug })}
						>
							{doc.title}
						</a>
					{/each}
				</div>
			{/if}
		{/each}
		{#if !catalog || effects.some(matches)}<h2>Efek</h2>{/if}
		{#if !catalog}<input
				type="search"
				bind:value={search}
				placeholder="Cari efek"
				aria-label="Cari efek"
			/>{/if}
		{#each categories as category (category)}
			{@const list = effects.filter((doc) => doc.category === category && matches(doc))}
			{#if list.length}
				<details
					class="effects"
					open={!!search || !!categoryFilter || list.some((doc) => doc.slug === component)}
				>
					<summary><GuideIcon path="m9 5 7 7-7 7" size={16} />{category}</summary>
					<div class="effect-links">
						{#each list as doc (doc.slug)}
							<a
								href={resolve('/docs/components/[name]', { name: doc.slug })}
								aria-current={doc.slug === component ? 'page' : undefined}
							>
								{doc.title}
							</a>
						{/each}
					</div>
				</details>
			{/if}
		{/each}
		{#if catalog && !docs.some(matches)}
			<p>Tidak ada komponen yang cocok.</p>
		{:else if !catalog && search && !effects.some(matches)}
			<p>Tidak ada efek yang cocok.</p>
		{/if}
		<h2 class="identity">Identitas</h2>
		<div>
			<a href={resolve('/brand')} aria-current={page.route.id === '/brand' ? 'page' : undefined}>
				Brand kit
			</a>
			<a href="{resolve('/brand')}#logo">Logo</a>
		</div>
	</nav>
{/snippet}

<aside>{@render links()}</aside>
<details class="mobile" bind:open>
	<summary>Menu dokumentasi</summary>
	{@render links()}
</details>

<style>
	aside {
		position: sticky;
		top: var(--site-nav-height);
		height: calc(100dvh - var(--site-nav-height));
		padding: 32px 31px;
		overflow-y: auto;
		scrollbar-width: thin;
	}
	aside,
	.mobile {
		background: white;
		border-right: 1px solid #e8e8e8;
	}
	.mobile {
		display: none;
	}
	h2 {
		font-size: 16px;
		font-weight: 600;
		line-height: 21px;
		margin-bottom: 15px;
	}
	nav {
		--row-height: 40px;
	}
	div {
		border-left: 1px solid #dde3e0;
		margin-left: 1px;
	}
	input,
	select {
		width: 100%;
		min-width: 0;
		padding: 7px 10px;
		border: 1px solid #dde3e0;
		border-radius: 4px;
		background: #fff;
		margin-bottom: 10px;
		font-size: 14px;
	}
	.effects {
		font-size: 14px;
	}
	.effects summary {
		display: flex;
		align-items: center;
		gap: 9px;
		min-height: var(--row-height);
		list-style: none;
		cursor: pointer;
		user-select: none;
		font-weight: 500;
	}
	.effects summary::-webkit-details-marker {
		display: none;
	}
	.effects summary:is(:hover, :focus-visible),
	.effects[open] summary {
		color: var(--green);
	}
	.effects[open] summary :global(svg) {
		transform: rotate(90deg);
	}
	.effect-links {
		min-height: 0;
		overflow: clip;
		border: none;
		margin-left: 5px;
		padding-left: 2px;
	}
	.effects a {
		border-left: 1px solid #dde3e0;
		overflow-wrap: anywhere;
		outline-offset: -2px;
	}
	.identity,
	div + h2 {
		margin-top: 31px;
	}
	a {
		display: flex;
		align-items: center;
		padding-left: 18px;
		color: #525252;
		font-size: 15px;
		min-height: var(--row-height);
	}
	a:hover,
	a:focus-visible,
	a[aria-current] {
		color: #0c6e49;
	}
	a[aria-current] {
		font-weight: 600;
	}
	.sections,
	.effects a[aria-current='page'] {
		position: relative;
	}
	.sections::before,
	.effects a[aria-current='page']::before {
		content: '';
		position: absolute;
		top: calc(var(--row-height) / 2);
		left: -1.5px;
		width: 2px;
		height: 28px;
		background: var(--green);
		transform: translateY(calc(var(--row, 0) * var(--row-height) - 50%));
	}
	@media (prefers-reduced-motion: no-preference) {
		.effects summary {
			transition: color 180ms ease;
		}
		.effects summary :global(svg) {
			transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
		}
		.effects::details-content {
			display: grid;
			grid-template-rows: 0fr;
			opacity: 0;
			transition:
				grid-template-rows 280ms cubic-bezier(0.22, 1, 0.36, 1),
				opacity 180ms ease,
				content-visibility 280ms allow-discrete;
		}
		.effects[open]::details-content {
			grid-template-rows: 1fr;
			opacity: 1;
		}
		.sections::before {
			transition: var(--indicator-transition);
		}
		a {
			transition: var(--link-transition);
		}
		a:is(:hover, :focus-visible) {
			padding-left: 22px;
		}
		.mobile[open] nav {
			animation: enter 220ms ease-out;
		}
	}
	@keyframes enter {
		from {
			opacity: 0;
			transform: translateY(-6px);
		}
	}
	@media (max-width: 1023px) {
		aside {
			display: none;
		}
		.mobile {
			display: block;
			border: 0;
			border-bottom: 1px solid #e8e8e8;
			padding-inline: var(--gutter);
		}
		.mobile > summary {
			font-size: 14px;
			font-weight: 500;
			padding: 12px 0;
		}
		nav {
			padding: 16px 0 24px;
		}
	}
</style>
