<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Logo from '#lib/components/Logo.svelte';
	import Texture from '#lib/components/Texture.svelte';
	import GuideNav from './GuideNav.svelte';
	import GuideIcon from './GuideIcon.svelte';
	import { categoryIcons, gridIcon } from './icons/navigation';
	import type { PageProps } from './$types';

	let {
		docs,
		sections,
		title,
		description,
		eyebrow,
		component,
		layout,
		tabs,
		artwork,
		navigation,
		children
	}: {
		docs: PageProps['data']['navigationDocs'];
		sections: string[][];
		title: string;
		description: string;
		eyebrow?: [string, string];
		component?: string;
		layout?: string;
		tabs?: Snippet;
		artwork?: Snippet;
		navigation: Snippet;
		children: Snippet;
	} = $props();
	const route = $derived(page.route.id);
	const book = 'M2 5q5-2 10 0 5-2 10 0v14q-5-2-10 0-5-2-10 0zM12 5v14';
	const external = 'M11 4H4v16h16v-7M13 4h7v7M20 4 10 14';
	const file = 'M5 2h9l5 5v15H5zM13 2v6h6M9 12h6m-6 4h6';
	const code = 'm7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18';
	const shortcuts = $derived([
		{
			href:
				component && layout
					? resolve('/docs/components/[name].md', { name: `${component}-${layout}` })
					: component
						? resolve('/docs/components/[name].md', { name: component })
						: route === '/docs/spacing'
							? resolve('/docs/spacing.md')
							: resolve('/docs.md'),
			icon: file,
			title: 'Buka Markdown'
		},
		{ href: resolve('/docs/rules.md'), icon: code, title: 'Aturan untuk AI' },
		{ href: resolve('/docs/components'), icon: gridIcon, title: 'Semua komponen' }
	]);
	let active = $state('');
	const currentSection = $derived(sections.findIndex(([id]) => id === (active || sections[0][0])));

	function trackSections(article: HTMLElement, entries: string[][]) {
		const targets = Array.from(article.querySelectorAll<HTMLElement>('section[id]')).filter((el) =>
			entries.some(([id]) => el.id === id)
		);
		function update() {
			const atEnd =
				window.scrollY > 0 &&
				window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
			const current = targets
				.filter((el) => el.offsetHeight && el.getBoundingClientRect().top <= 135)
				.at(-1);
			// The last sections can share the same scroll position on taller screens.
			const selected = targets.find(
				(el) => el.matches(':target') && el.getBoundingClientRect().top >= 64
			);
			active = atEnd
				? (selected?.id ?? entries[entries.length - 1][0])
				: (current?.id ?? entries[0][0]);
		}
		update();
		window.addEventListener('scroll', update);
		window.addEventListener('resize', update);
		window.addEventListener('hashchange', update);
		return () => {
			window.removeEventListener('scroll', update);
			window.removeEventListener('resize', update);
			window.removeEventListener('hashchange', update);
		};
	}
</script>

<div class="guide-layout">
	<GuideNav active={active || sections[0][0]} {component} {docs} />
	<main>
		<div
			class="hero"
			class:compact-hero={component === 'button' ||
				component === 'select' ||
				route === '/docs/spacing'}
			class:long={title.length > 14}
		>
			<div class="hero-text">
				{#if eyebrow}
					<p class="eyebrow">{eyebrow[0]} <span>/</span> {eyebrow[1]}</p>
				{/if}
				<h1>{title}</h1>
				<p>{description}</p>
			</div>
			<div class="blueprint" aria-hidden="true">
				<Texture />
				<div class="mark" class:wide={!!artwork}>
					{#if artwork}{@render artwork()}{:else}<Logo
							wordmark={false}
							color="green"
							size={156}
						/>{/if}
					<i></i><i></i><i></i><i></i>
				</div>
			</div>
		</div>
		<nav class="tabs" aria-label="Halaman dokumentasi">
			{#if tabs}{@render tabs()}{:else}<a
					href={resolve('/docs')}
					aria-current={route === '/docs' ? 'page' : undefined}
				>
					<GuideIcon path={book} /> Pengantar
				</a>
				<a
					href={resolve('/docs/components')}
					aria-current={route === '/docs/components' ? 'page' : undefined}
				>
					<GuideIcon path={gridIcon} /> Komponen
				</a>
				<a href={resolve('/brand')} aria-current={route === '/brand' ? 'page' : undefined}>
					<GuideIcon path={categoryIcons.Brand} /> Brand kit
				</a>{/if}
		</nav>
		<div class="guide-body">
			<article {@attach (node: HTMLElement) => trackSections(node, sections)}>
				{@render children()}
			</article>
			<aside>
				<nav aria-label="Di halaman ini">
					<h2 class="eyebrow">Di halaman ini</h2>
					<div class="sections" style:--row={currentSection}>
						{#each sections as [id, title], index (id)}
							<a href={'#' + id} aria-current={currentSection === index ? 'location' : undefined}>
								{title}
							</a>
						{/each}
					</div>
				</nav>
				<h2 class="eyebrow">Pintasan</h2>
				{#each shortcuts as item (item.title)}
					<a href={item.href} target="_blank" rel="noopener">
						<GuideIcon path={item.icon} size={16} />
						{item.title}
						<GuideIcon path={external} size={13} />
					</a>
				{/each}
				<a
					class="figma"
					href="https://www.figma.com/design/zojm4uq7pIMNgDvuwLdeqp/Design-System?node-id={component &&
					component !== 'button'
						? '22-2238'
						: '22-2239'}"
					target="_blank"
					rel="noopener"
				>
					<span class="eyebrow">Figma</span>
					Komponen Starnine UI
					<span>
						{component && component !== 'button'
							? 'Buka desain dokumentasi'
							: 'Lihat varian tombol'} →
					</span>
				</a>
			</aside>
			<footer>
				<nav aria-label="Navigasi bawah">
					{@render navigation()}
				</nav>
				<div>
					Starnine UI &nbsp; / &nbsp; Dokumentasi <a href="https://github.com/brisnu-id/starnine-ui">
						GitHub ↗
					</a>
				</div>
			</footer>
		</div>
	</main>
</div>

<style>
	@media (prefers-reduced-motion: no-preference) {
		:global(html):has(.guide-body) {
			scroll-behavior: smooth;
		}
		.sections::before {
			transition: var(--indicator-transition);
		}
		.sections a {
			transition: var(--link-transition);
		}
		.sections a:is(:hover, :focus-visible) {
			padding-left: 24px;
		}
	}
	.guide-layout {
		--indicator-transition: transform 340ms cubic-bezier(0.22, 1, 0.36, 1);
		--link-transition: color 180ms ease, font-weight 220ms ease, padding-left 220ms ease;
		--green: #0c6e49;
		--line: #e8e8e8;
		--soft: #525252;
		--gutter: clamp(32px, calc(10vw - 84px), 60px);
		--rail: clamp(226px, 18.34vw, 264px);
		width: 100%;
		max-width: 1600px;
		margin-inline: auto;
		display: grid;
		grid-template-columns: var(--rail) minmax(0, 1fr);
		letter-spacing: -0.018em;
		background: linear-gradient(
			to right,
			white calc(var(--rail) - 1px),
			var(--line) calc(var(--rail) - 1px) var(--rail),
			white var(--rail)
		);
	}
	.eyebrow {
		font: 500 12px/18px var(--nu-font-mono);
		letter-spacing: 1.2px;
		text-transform: uppercase;
	}
	.hero,
	.tabs {
		display: flex;
		align-items: center;
		border-bottom: 1px solid var(--line);
	}
	.hero {
		background: #f9fcfa;
		min-height: 236px;
		position: relative;
		padding-inline: var(--gutter) 31px;
	}
	.hero::before,
	.hero::after {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: min(31px, calc(var(--gutter) / 2));
		background: repeating-linear-gradient(-45deg, transparent 0 5.5px, #dceae2 5.5px 6.5px);
	}
	.hero::after {
		left: auto;
		right: 0;
	}
	.hero-text {
		min-width: 0;
		overflow-wrap: anywhere;
		padding-block: 28px;
		flex: 1;
		padding-right: 24px;
		padding-top: 34px;
		font-size: 19px;
		line-height: 25px;
		color: var(--soft);
	}
	.hero-text .eyebrow {
		color: var(--green);
	}
	.hero-text span {
		margin-inline: 24px;
	}
	h1 {
		font: 600 27px/34px var(--nu-font-heading);
		letter-spacing: -0.055em;
		color: #0a0a0a;
	}
	h1 {
		font-size: 56px;
		line-height: 70px;
		margin: 13px 0 12px -2px;
	}
	.compact-hero h1 {
		margin-block: 12px 8px;
	}
	.long h1 {
		font-size: clamp(36px, 3.4vw, 48px);
		line-height: 1.15;
	}
	.blueprint {
		align-self: stretch;
		width: 48%;
		display: grid;
		place-items: center;
		position: relative;
		isolation: isolate;
	}
	.mark {
		position: relative;
		display: grid;
		place-items: center;
		width: 160px;
		aspect-ratio: 1;
		border: 1px solid #00bd72;
	}
	.mark.wide {
		width: min(84%, 384px);
		aspect-ratio: auto;
		padding: 7px;
		background: white;
	}
	.mark i {
		position: absolute;
		width: 7px;
		height: 7px;
		background: white;
		border: 1px solid #00bd72;
	}
	.mark i:nth-of-type(odd) {
		left: -4px;
	}
	.mark i:nth-of-type(even) {
		right: -4px;
	}
	.mark i:nth-of-type(-n + 2) {
		top: -4px;
	}
	.mark i:nth-of-type(n + 3) {
		bottom: -4px;
	}
	.tabs {
		height: 59px;
		gap: clamp(24px, 4vw, 54px);
		padding-inline: var(--gutter);
		color: var(--soft);
		font-weight: 500;
	}
	.tabs > a {
		display: flex;
		align-items: center;
		gap: 9px;
		height: 100%;
	}
	.tabs [aria-current] {
		color: var(--green);
		font-weight: 600;
		box-shadow: inset 0 -3px currentColor;
	}
	.guide-body {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 250px;
		column-gap: clamp(32px, 3.61vw, 52px);
		padding: 40px calc(var(--gutter) / 2) 0 var(--gutter);
	}
	footer {
		margin-top: 51px;
		border-top: 1px solid var(--line);
		color: var(--soft);
	}
	footer nav,
	footer div {
		display: flex;
		justify-content: space-between;
		align-items: center;
		height: 78px;
		font-weight: 600;
	}
	footer nav {
		gap: 16px;
	}
	footer nav > :global(*) {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	footer div {
		height: 64px;
		font-weight: 500;
		font-size: 13px;
		color: #737373;
		padding-bottom: 14px;
	}
	footer nav > :global(:last-child),
	footer :global(a:hover),
	footer :global(button:hover),
	aside a:hover,
	.tabs a:hover {
		color: var(--green);
	}
	aside {
		grid-column: 2;
		grid-row: 1 / span 2;
		position: sticky;
		top: 108px;
		align-self: start;
		padding: 0 3px 32px 20px;
		max-height: calc(100dvh - 124px);
		overflow: auto;
		scrollbar-width: thin;
		border-left: 1px solid var(--line);
		color: var(--soft);
		font-size: 14px;
		font-weight: 500;
	}
	aside .eyebrow {
		color: #737373;
		margin-bottom: 13px;
	}
	aside nav {
		margin-bottom: 24px;
		padding-bottom: 36px;
		border-bottom: 1px solid var(--line);
	}
	aside a:not(.figma) {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--row-height, 39px);
		padding-right: 15px;
	}
	.sections {
		--row-height: 37px;
		position: relative;
		margin-left: -20px;
	}
	.sections a {
		padding-left: 20px;
	}
	.sections a[aria-current],
	.sections a:focus-visible {
		color: var(--green);
	}
	.sections::before {
		content: '';
		position: absolute;
		top: calc(var(--row-height) / 2);
		height: 30px;
		width: 3px;
		left: 0;
		background: #0bc472;
		transform: translateY(calc(var(--row) * var(--row-height) - 50%));
	}
	aside :global(svg) {
		color: #737373;
	}
	aside :global(svg:last-child) {
		margin-left: auto;
	}
	.figma:hover {
		border-color: var(--green);
	}
	.figma {
		border: 1px solid var(--line);
		border-radius: 4px;
		display: grid;
		background: #f8faf9;
		color: #0a0a0a;
		margin: 33px 8px 0 0;
		padding: 12px 14px 16px;
		gap: 7px;
		font-size: 15px;
	}
	.figma .eyebrow {
		margin: 0;
	}
	.figma span:last-child {
		font-size: 13px;
		color: var(--green);
	}
	@media (max-width: 1279px) {
		.guide-body {
			display: block;
			padding-right: var(--gutter);
		}
		aside {
			position: static;
			max-height: none;
			margin-top: 40px;
			padding: 0;
			border: none;
		}
		.figma {
			margin: 16px 0 0;
		}
		aside nav {
			display: none;
		}
		.blueprint {
			width: 38%;
		}
	}
	@media (max-width: 1023px) {
		.guide-layout {
			display: block;
			background: white;
			--gutter: clamp(20px, 5vw, 42px);
		}
		.hero {
			padding-right: calc(var(--gutter) / 2);
		}
	}
	@media (max-width: 740px) {
		.hero {
			height: auto;
			min-height: 200px;
			padding-block: 30px;
		}
		.hero-text {
			font-size: 16px;
			line-height: 23px;
			padding-right: 12px;
		}
		.hero-text span {
			margin: 0 6px;
		}
		.hero-text .eyebrow {
			font-size: 10px;
		}
		h1,
		.long h1 {
			font-size: clamp(32px, 8vw, 44px);
			line-height: 1.25;
			margin: 12px 0;
		}
		.blueprint {
			position: absolute;
			inset-block: 0;
			right: calc(var(--gutter) / 2);
			width: 30%;
			background-size: 28px 28px;
		}
		.hero-text {
			max-width: 70%;
			padding-block: 0;
		}
		.mark:not(.wide) {
			width: clamp(72px, 18vw, 112px);
		}
		.mark:not(.wide) :global(svg) {
			width: 100%;
			height: auto;
		}
		.tabs {
			font-size: 14px;
			height: 52px;
			gap: 20px;
		}
		.tabs > a {
			gap: 6px;
		}
		.guide-body {
			padding-top: 30px;
		}
	}
	@media (max-width: 520px) {
		.tabs {
			gap: 12px;
			justify-content: space-between;
		}
		.eyebrow {
			letter-spacing: 0.5px;
		}
	}
	@media (max-width: 380px) {
		.tabs > a :global(svg) {
			display: none;
		}
	}
</style>
