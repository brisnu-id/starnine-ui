<script lang="ts">
	import '#lib/styles/fonts.css';
	import './layout.css';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import favicon from '#lib/assets/brand/mark.svg';
	import { Logo } from '#lib';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const links = $derived.by(() => {
		const path = page.url.pathname;
		const inComponents = path.startsWith(resolve('/docs/components'));
		return [
			{
				href: resolve('/docs'),
				label: 'Docs',
				active: path.startsWith(resolve('/docs')) && !inComponents
			},
			{ href: resolve('/docs/components'), label: 'Komponen', active: inComponents },
			{ href: resolve('/brand'), label: 'Brand kit', active: path === resolve('/brand') }
		];
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="nu-root min-h-screen">
	<header class="border-b border-(--nu-line)">
		<div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3">
			<a href={resolve('/')}><Logo /></a>
			<nav class="flex gap-6" aria-label="Utama">
				{#each links as link (link.href)}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
					<a
						class="nu-label-mono py-3 aria-[current=page]:text-(--nu-ink)"
						href={link.href}
						aria-current={link.active ? 'page' : undefined}
					>
						{link.label}
					</a>
				{/each}
			</nav>
		</div>
	</header>
	{@render children()}
</div>
