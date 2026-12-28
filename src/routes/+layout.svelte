<script lang="ts">
	import '#lib/styles/fonts.css';
	import './layout.css';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import favicon from '#lib/assets/brand/favicon.svg';
	import { Logo } from '#lib';
	import CommandPalette from './CommandPalette.svelte';
	import Footer from './Footer.svelte';
	import { fadeBetweenPages, revealOnScroll } from './reveal';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const description =
		'Komponen untuk nu.id, helpdesk, dan form.nu.id. Hijau dan putih dengan aksen ungu, tanpa gradient. Salin kodenya, ubah, jadikan milikmu.';

	let scrollY = $state(0);
	let menuOpen = $state(false);
	let closeInstantly = $state(false);
	afterNavigate(({ from, to }) => {
		closeInstantly = from?.url.pathname !== to?.url.pathname;
		menuOpen = false;
		revealOnScroll();
	});
	onNavigate(fadeBetweenPages);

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
	<meta name="description" content={description} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Star 9 UI" />
	<meta property="og:title" content="Star 9 UI" />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={page.url.origin + page.url.pathname} />
	<meta property="og:image" content="{page.url.origin}/og.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="Star 9 UI: satu fondasi untuk UI" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<svelte:window bind:scrollY />

<div class="nu-root flex min-h-screen flex-col">
	<header
		class="sticky top-0 z-50 border-b border-(--nu-line) px-[clamp(20px,5vw,48px)] transition-[background-color,backdrop-filter] duration-200 {scrollY > 0
			? 'bg-(--nu-canvas)/80 backdrop-blur-xl'
			: 'bg-transparent'}"
	>
		<div class="mx-auto flex h-16 max-w-4xl items-center justify-between lg:max-w-[75rem]">
			<a class="flex [&>.nu-logo]:text-lg" href={resolve('/')}><Logo size={40} /></a>
			<nav class="mr-6 ml-auto hidden gap-6 md:flex" aria-label="Utama">
				{#each links as link (link.href)}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
					<a
						class="font-mono text-xs tracking-wider text-(--nu-muted) uppercase hover:text-(--nu-ink) aria-[current=page]:text-(--nu-ink)"
						href={link.href}
						aria-current={link.active ? 'page' : undefined}
					>
						{link.label}
					</a>
				{/each}
			</nav>
			<div class="flex items-center gap-1">
				<CommandPalette docs={data.navigationDocs} />
				<button
					type="button"
					class="nu-btn nu-btn-ghost -mr-3 px-3 md:hidden"
					aria-label="Buka menu"
					onclick={() => {
						closeInstantly = false;
						menuOpen = true;
					}}
				>
					<svg
						viewBox="0 0 24 24"
						class="menu-icon size-5"
						fill="none"
						stroke="currentColor"
						stroke-width="1.6"
						stroke-linecap="round"
						aria-hidden="true"
					>
						<path d="M4 8h16" />
						<path d="M4 16h16" />
					</svg>
				</button>
			</div>
		</div>
	</header>

	<!-- phones: a full-page sheet; the native dialog brings the focus trap and Escape -->
	<dialog
		class="site-menu m-0 h-dvh max-h-none w-full max-w-none bg-(--nu-canvas) text-(--nu-ink)"
		aria-label="Menu"
		data-instant={closeInstantly || undefined}
		onclose={() => (menuOpen = false)}
		{@attach (dialog: HTMLDialogElement) => {
			if (menuOpen) dialog.showModal();
			else dialog.close();
		}}
	>
		<div class="nu-container flex h-16 items-center justify-between [&>.nu-logo]:text-lg">
			<Logo size={40} />
			<button
				type="button"
				class="nu-btn nu-btn-ghost -mr-3 px-3"
				aria-label="Tutup menu"
				onclick={() => (menuOpen = false)}
			>
				<svg
					viewBox="0 0 24 24"
					class="menu-icon size-5"
					fill="none"
					stroke="currentColor"
					stroke-width="1.6"
					stroke-linecap="round"
					aria-hidden="true"
				>
					<path d="M4 8h16" />
					<path d="M4 16h16" />
				</svg>
			</button>
		</div>
		<nav class="nu-container divide-y divide-(--nu-line) pt-4" aria-label="Utama">
			{#each links as link, index (link.href)}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
				<a
					class="flex items-center gap-4 py-5"
					style:--i={index}
					href={link.href}
					aria-current={link.active ? 'page' : undefined}
				>
					<span class="font-mono text-xs text-(--nu-faint)">0{index + 1}</span>
					<span class="menu-label -my-1 overflow-hidden py-1">
						<span class="nu-heading text-2xl">{link.label}</span>
					</span>
				</a>
			{/each}
		</nav>
	</dialog>

	<div class="flex-1">{@render children()}</div>

	<!-- the docs pages render it inside their content column -->
	{#if !page.url.pathname.startsWith('/docs')}<Footer />{/if}
</div>
