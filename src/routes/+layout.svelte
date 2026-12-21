<script lang="ts">
	import '#lib/styles/fonts.css';
	import './layout.css';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import favicon from '#lib/assets/brand/mark.svg';
	import { Logo } from '#lib';
	import { fadeBetweenPages, revealOnScroll } from './reveal';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const description =
		'Komponen untuk nu.id, helpdesk, dan form.nu.id. Hijau dan putih dengan aksen ungu, tanpa gradient. Salin kodenya, ubah, jadikan milikmu.';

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

	interface FooterColumn {
		title: string;
		items: { label: string; href: string; file?: boolean; newTab?: boolean }[];
	}

	const footer: FooterColumn[] = [
		{
			title: 'Dokumentasi',
			items: [
				{ label: 'Pengantar', href: resolve('/docs') },
				{ label: 'Komponen', href: resolve('/docs/components') },
				{ label: 'Brand kit', href: resolve('/brand') }
			]
		},
		{
			title: 'Untuk AI agent',
			items: [
				{ label: 'llms.txt', href: resolve('/llms.txt'), file: true, newTab: true },
				{ label: 'Aturan', href: resolve('/docs/rules.md'), file: true }
			]
		},
		{
			title: 'NU.ID',
			items: [
				{ label: 'nu.id', href: 'https://nu.id' },
				{ label: 'doc.nu.id', href: 'https://doc.nu.id/docs/intro' }
			]
		}
	];
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<meta name="description" content={description} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="NU UI Kit" />
	<meta property="og:title" content="NU UI Kit" />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={page.url.origin + page.url.pathname} />
	<meta property="og:image" content="{page.url.origin}/og.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="NU UI Library: satu fondasi untuk UI ekosistem NU" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<div class="nu-root flex min-h-screen flex-col">
	<header
		class="sticky top-0 z-50 border-b border-(--nu-line) bg-(--nu-canvas)/80 backdrop-blur-xl"
	>
		<div class="nu-container flex h-16 items-center justify-between">
			<a class="flex" href={resolve('/')}><Logo /></a>
			<nav class="hidden gap-6 md:flex" aria-label="Utama">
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
		<div class="nu-container flex h-16 items-center justify-between border-b border-(--nu-line)">
			<Logo />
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

	<footer class="border-t border-(--nu-line) bg-(--nu-stone)/40">
		<div class="nu-container py-14">
			<div class="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
				<div>
					<a class="inline-block" href={resolve('/')}><Logo /></a>
					<p class="nu-page-description max-w-xs">
						Komponen antarmuka untuk ekosistem digital Nahdlatul Ulama.
					</p>
				</div>
				{#each footer as column (column.title)}
					<div>
						<h2 class="nu-label-mono">{column.title}</h2>
						<ul class="mt-4 grid gap-3">
							{#each column.items as item (item.href)}
								<li>
									<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved above, or external -->
									<a
										class="text-sm text-(--nu-muted) hover:text-(--nu-link)"
										href={item.href}
										data-sveltekit-reload={item.file}
										target={item.newTab ? '_blank' : undefined}
										rel={item.newTab ? 'noopener' : undefined}
									>
										{item.label}
									</a>
									<!-- eslint-enable svelte/no-navigation-without-resolve -->
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</div>
			<div
				class="mt-12 flex flex-col items-center justify-between gap-4 border-t border-(--nu-line) pt-6 font-mono text-xs text-(--nu-muted) sm:flex-row"
			>
				<p class="m-0">NU UI Kit</p>
				<p class="m-0">Visi <span class="text-(--nu-link)">Satu Data NU</span></p>
			</div>
		</div>
	</footer>
</div>
