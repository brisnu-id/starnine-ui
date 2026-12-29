<script lang="ts">
	import '#lib/styles/fonts.css';
	import './layout.css';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { prefersReducedMotion } from 'svelte/motion';
	import favicon from '#lib/assets/brand/favicon.svg';
	import { Logo } from '#lib';
	import CommandPalette from './CommandPalette.svelte';
	import Footer from './Footer.svelte';
	import { fadeBetweenPages, revealOnScroll } from './reveal';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const home = $derived(page.route.id === '/');
	const guide = $derived(page.route.id === '/docs' || page.route.id === '/docs/components/[name]');
	const description = $derived(
		home || guide
			? 'Star 9 UI menyediakan komponen siap pakai untuk membangun aplikasi web, iOS, dan Android.'
			: 'Komponen untuk nu.id, helpdesk, dan form.nu.id. Hijau dan putih dengan aksen ungu, tanpa gradient. Salin kodenya, ubah, jadikan milikmu.'
	);

	let scrollY = $state(0);
	let menuOpen = $state(false);
	let closeInstantly = $state(false);
	afterNavigate(({ from, to, type }) => {
		if (
			type === 'link' &&
			from?.route.id === '/' &&
			to?.route.id === '/brand' &&
			to.url.hash === '#tipografi'
		) {
			window.scrollTo({ top: 0, behavior: prefersReducedMotion.current ? 'instant' : 'smooth' });
		}
		closeInstantly = from?.url.pathname !== to?.url.pathname;
		menuOpen = false;
		revealOnScroll();
	});
	onNavigate(fadeBetweenPages);

	const links = $derived.by(() => {
		const path = page.url.pathname;
		const inComponents = !guide && path.startsWith(resolve('/docs/components'));
		return [
			...(guide ? [{ href: '/', label: 'Beranda', active: false } as const] : []),
			{
				href: '/docs',
				label: home ? 'Mulai' : guide ? 'Dokumentasi' : 'Docs',
				active: path.startsWith(resolve('/docs')) && !inComponents
			},
			{ href: '/docs/components', label: 'Komponen', active: inComponents },
			{ href: '/brand', label: 'Brand kit', active: path === resolve('/brand') },
			...(home ? [{ href: '/docs#ai', label: 'Panduan AI', active: false } as const] : [])
		] as const;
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
		id="top"
		class:home
		class:guide
		class="sticky top-0 z-50 border-b border-(--nu-line) px-[clamp(20px,5vw,48px)] transition-[background-color,backdrop-filter] duration-200 {scrollY >
		0
			? 'bg-(--nu-canvas)/80 backdrop-blur-xl'
			: 'bg-transparent'}"
	>
		<div class="mx-auto flex h-16 max-w-4xl items-center justify-between lg:max-w-[75rem]">
			<a class="flex [&>.nu-logo]:text-lg" href={resolve('/')}>
				<Logo size={home ? 42 : guide ? 38 : 40} />
			</a>
			<nav class="mr-6 ml-auto hidden gap-6 md:flex" aria-label="Utama">
				{#each links as link (link.href)}
					<a
						class="font-mono text-xs tracking-wider text-(--nu-muted) uppercase hover:text-(--nu-ink) aria-[current=page]:text-(--nu-ink)"
						href={resolve(link.href)}
						aria-current={link.active ? 'page' : undefined}
					>
						{link.label}
					</a>
				{/each}
			</nav>
			<div class="flex items-center gap-1">
				{#if home}<a class="hidden md:inline" href="https://github.com/pradityaaldi/nuix">
						GitHub ↗
					</a>{/if}
				<CommandPalette
					docs={data.navigationDocs}
					placeholder={home || guide ? 'Cari dokumentasi' : undefined}
				/>
				{#if guide}
					<a
						class="repo"
						href="https://github.com/pradityaaldi/nuix"
						aria-label="GitHub Star 9 UI"
						target="_blank"
						rel="noopener"
					>
						<svg
							width="20"
							height="20"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.7"
							aria-hidden="true"
						>
							<path d="M11 4H4v16h16v-7M13 4h7v7M20 4 10 14" />
						</svg>
					</a>
				{/if}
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
				<a
					class="flex items-center gap-4 py-5"
					style:--i={index}
					href={resolve(link.href)}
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
	{#if !home && !page.url.pathname.startsWith('/docs')}<Footer />{/if}
</div>

<style>
	header.guide {
		background: white;
		padding: 0 clamp(20px, 2.15vw, 31px);
		border-color: #e8e8e8;
	}
	.guide > div {
		height: 75px;
		max-width: 1538px;
	}
	.guide :global(.nu-logo) {
		font-size: 22px;
		letter-spacing: -1px;
		gap: 9px;
	}
	.guide nav {
		height: 100%;
		gap: clamp(20px, 3.85vw, 56px);
		margin: 0 auto 0 clamp(36px, 10.8vw, 156px);
	}
	.guide nav a {
		display: flex;
		align-items: center;
		font: 500 16px var(--nu-font-sans);
		text-transform: none;
		letter-spacing: -0.018em;
		color: #525252;
	}
	.guide nav a[aria-current] {
		color: #0c6e49;
		font-weight: 600;
		box-shadow: inset 0 -3px #0c6e49;
	}
	.guide nav a:hover,
	.repo:hover {
		color: #0c6e49;
	}
	.repo {
		display: grid;
		place-items: center;
		width: 56px;
		height: 44px;
		margin-left: 21px;
		color: #525252;
	}
	.guide :global(button[aria-label='Cari di situs']) {
		height: 41px;
		background: #f8faf9;
		border-radius: 4px;
		letter-spacing: -0.018em;
	}
	.guide :global(kbd) {
		height: 25px;
		box-shadow: none;
	}
	@media (min-width: 1024px) {
		.guide :global(button[aria-label='Cari di situs']) {
			width: clamp(235px, 20vw, 286px);
		}
	}
	@media (max-width: 1199px) {
		.guide nav {
			margin-inline: auto;
			gap: 24px;
		}
		.repo {
			margin: 0;
			width: 40px;
		}
	}
	@media (max-width: 1023px) {
		.guide > div {
			height: 63px;
		}
		.guide :global(.nu-logo) {
			font-size: 18px;
		}
		.guide nav {
			gap: 18px;
		}
		.guide nav a {
			font-size: 14px;
		}
		.repo,
		.guide :global(button[aria-label='Cari di situs'] kbd) {
			display: none;
		}
	}
	header.home {
		position: relative;
		background: white;
		color: #111412;
		padding: 0 max(20px, 4.444vw);
		border-color: #e8e8e8;
	}
	.home > div {
		height: 83px;
		max-width: 1312px;
		font-weight: 500;
		letter-spacing: -0.018em;
	}
	.home :global(.nu-logo) {
		font-size: 23px;
		letter-spacing: -0.055em;
		gap: 10px;
	}
	.home nav {
		margin: 0 auto 0 min(7vw, 101px);
		gap: min(3.125vw, 45px);
	}
	.home nav a {
		font: inherit;
		letter-spacing: inherit;
		text-transform: none;
		color: inherit;
	}
	.home a:hover,
	.home nav a:hover {
		color: #0c6e49;
	}
	.home > div > div > a {
		order: 1;
		margin-left: min(4.55vw, 66px);
	}
	.home :global(button[aria-label='Cari di situs']) {
		background: #f8faf9;
		border-radius: 4px;
		color: #383838;
	}
	.home :global(kbd) {
		border: none;
		background: none;
		box-shadow: none;
	}
	@media (min-width: 1100px) {
		.home :global(button[aria-label='Cari di situs']) {
			width: 228px;
			height: 42px;
		}
	}
	@media (max-width: 1099px) {
		.home nav {
			margin-inline: auto;
			gap: 2vw;
		}
		.home > div > div > a {
			margin-left: 1vw;
		}
		.home :global(button[aria-label='Cari di situs']) {
			width: 40px;
			padding: 0;
			justify-content: center;
		}
		.home :global(button[aria-label='Cari di situs'] :is(span, kbd)) {
			display: none;
		}
	}
	@media (max-width: 950px) {
		.home > div {
			height: 71px;
			font-size: 14px;
		}
		.home :global(.nu-logo) {
			font-size: 18px;
		}
	}
</style>
