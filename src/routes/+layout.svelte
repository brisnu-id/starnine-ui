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

	const socialImage = $derived(page.url.origin + '/og.png?v=2');
	const socialImageAlt =
		'Star 9 UI — Fondasi Produk Digital. Desain layar ponsel dan kode React untuk tampilan yang sama.';
	const home = $derived(page.route.id === '/');
	const docs = $derived(page.route.id?.startsWith('/docs') ?? false);
	const guide = $derived(docs || page.route.id === '/brand');
	const description = $derived(
		home || docs
			? 'Star 9 UI menyediakan komponen siap pakai untuk membangun aplikasi web, iOS, dan Android.'
			: 'Komponen untuk nu.id, helpdesk, dan form.nu.id. Hijau dan putih dengan aksen ungu, tanpa gradient. Salin kodenya, ubah, jadikan milikmu.'
	);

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
		revealOnScroll({ repeat: home });
	});
	onNavigate(fadeBetweenPages);

	const links = $derived.by(() => {
		const path = page.url.pathname;
		const inComponents = path.startsWith(resolve('/docs/components'));
		const inAI = page.route.id === '/docs' && page.url.hash === '#ai';
		return [
			{
				href: '/docs',
				label: 'Mulai',
				active: docs && !inComponents && !inAI
			},
			{ href: '/docs/components', label: 'Komponen', active: inComponents },
			{ href: '/brand', label: 'Brand kit', active: path === resolve('/brand') },
			{ href: '/docs#ai', label: 'Panduan AI', active: inAI }
		] as const;
	});

	function positionIndicator(link: HTMLAnchorElement) {
		const nav = link.parentElement!;
		function update() {
			const rect = link.getBoundingClientRect();
			if (!rect.width) return;
			nav.style.setProperty('--active-x', `${rect.left - nav.getBoundingClientRect().left}px`);
			nav.style.setProperty('--active-width', `${rect.width}px`);
		}
		update();
		const observer = new ResizeObserver(update);
		observer.observe(nav);
		observer.observe(link);
		return () => observer.disconnect();
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<meta name="description" content={description} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Star 9 UI" />
	<meta property="og:title" content="Star 9 UI" />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={page.url.origin + page.url.pathname} />
	<meta property="og:image" content={socialImage} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={socialImageAlt} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:image" content={socialImage} />
	<meta name="twitter:image:alt" content={socialImageAlt} />
</svelte:head>

<div class="nu-root flex min-h-screen flex-col">
	<header
		id="top"
		class:home
		class:guide
		class="siteNav sticky top-0 z-50 border-b px-[clamp(20px,5vw,48px)]"
	>
		<div class="mx-auto flex h-16 max-w-4xl items-center justify-between lg:max-w-[75rem]">
			<a class="flex [&>.nu-logo]:text-lg" href={resolve('/')}>
				<Logo size={42} />
			</a>
			<nav class="mr-6 ml-auto hidden gap-6 md:flex" aria-label="Utama">
				{#each links as link (link.href)}
					<a
						{@attach link.active ? positionIndicator : undefined}
						href={resolve(link.href)}
						aria-current={link.active ? 'page' : undefined}
					>
						{link.label}
					</a>
				{/each}
			</nav>
			<div class="flex items-center gap-1">
				<CommandPalette docs={data.navigationDocs} placeholder="Cari dokumentasi" />
				<a
					class="hidden md:inline"
					href="https://github.com/pradityaaldi/nuix"
					target="_blank"
					rel="noopener"
				>
					GitHub ↗
				</a>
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
	{#if !home && !guide}<Footer />{/if}
</div>

<style>
	header.guide {
		padding: 0 clamp(20px, 2.15vw, 31px);
	}
	.guide > div {
		max-width: 1538px;
	}
	header.home {
		position: relative;
		padding: 0 max(20px, 4.444vw);
	}
	.home > div {
		max-width: 1312px;
	}
	header.siteNav {
		background: white;
		color: #111412;
		border-color: #e8e8e8;
	}
	.siteNav > div {
		height: calc(var(--site-nav-height) - 1px);
		font-weight: 500;
		letter-spacing: -0.018em;
	}
	.siteNav :global(.nu-logo) {
		font-size: 23px;
		letter-spacing: -0.055em;
		gap: 10px;
	}
	.siteNav nav {
		position: relative;
		height: 100%;
		margin: 0 auto 0 min(7vw, 101px);
		gap: min(3.125vw, 45px);
	}
	.siteNav nav:has(a[aria-current])::after {
		content: '';
		position: absolute;
		bottom: 0;
		left: 0;
		width: var(--active-width);
		height: 3px;
		background: #0c6e49;
		transform: translateX(var(--active-x));
		pointer-events: none;
	}
	@media (prefers-reduced-motion: no-preference) {
		.siteNav nav {
			view-transition-name: primary-nav;
		}
		/* Keep the moving underline visible during the page cross-fade. */
		:global(::view-transition-old(primary-nav)) {
			display: none;
		}
		:global(::view-transition-new(primary-nav)) {
			animation: none;
			mix-blend-mode: normal;
		}
		.siteNav nav::after {
			transition:
				transform 360ms cubic-bezier(0.22, 1, 0.36, 1),
				width 360ms cubic-bezier(0.22, 1, 0.36, 1);
		}
		.siteNav nav a {
			transition: color 180ms ease;
		}
	}
	.siteNav nav a {
		display: flex;
		align-items: center;
		color: inherit;
	}
	.site-menu a[aria-current] .menu-label {
		color: #0c6e49;
		box-shadow: inset 0 -3px currentColor;
	}
	.siteNav nav a[aria-current] {
		color: #0c6e49;
		font-weight: 600;
	}
	.siteNav a:hover,
	.siteNav nav a:hover {
		color: #0c6e49;
	}
	.siteNav > div > div > a {
		margin-left: min(4.55vw, 66px);
	}
	.siteNav :global(button[aria-label='Cari di situs']) {
		background: #f8faf9;
		border-radius: 4px;
		color: #383838;
	}
	.siteNav :global(kbd) {
		border: none;
		background: none;
		box-shadow: none;
	}
	@media (min-width: 1100px) {
		.siteNav :global(button[aria-label='Cari di situs']) {
			width: 228px;
			height: 42px;
		}
	}
	@media (max-width: 1099px) {
		.siteNav nav {
			margin-inline: auto;
			gap: 2vw;
		}
		.siteNav > div > div > a {
			margin-left: 1vw;
		}
		.siteNav :global(button[aria-label='Cari di situs']) {
			width: 40px;
			padding: 0;
			justify-content: center;
		}
		.siteNav :global(button[aria-label='Cari di situs'] :is(span, kbd)) {
			display: none;
		}
	}
	@media (max-width: 950px) {
		.siteNav > div {
			font-size: 14px;
		}
		.siteNav :global(.nu-logo) {
			font-size: 18px;
		}
	}
</style>
