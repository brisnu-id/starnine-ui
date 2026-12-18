<script lang="ts">
	import '#lib/styles/fonts.css';
	import './layout.css';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import favicon from '#lib/assets/brand/mark.svg';
	import { Logo } from '#lib';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="nu-root min-h-screen">
	<header class="border-b border-(--nu-line)">
		<div class="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-5 py-3">
			<a href={resolve('/')}><Logo /></a>
			<nav class="flex gap-6" aria-label="Utama">
				<a
					class="nu-label-mono py-3 aria-[current=page]:text-(--nu-ink)"
					href={resolve('/')}
					aria-current={page.url.pathname === resolve('/') ? 'page' : undefined}
				>
					Komponen
				</a>
				<a
					class="nu-label-mono py-3 aria-[current=page]:text-(--nu-ink)"
					href={resolve('/brand')}
					aria-current={page.url.pathname === resolve('/brand') ? 'page' : undefined}
				>
					Brand kit
				</a>
			</nav>
		</div>
	</header>
	{@render children()}
</div>
