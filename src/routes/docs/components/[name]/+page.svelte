<script lang="ts">
	import { resolve } from '$app/paths';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import GuideFrame from '../../GuideFrame.svelte';
	import GuideIcon from '../../GuideIcon.svelte';
	import ButtonUsage from './ButtonUsage.svelte';
	import ComponentCode from './ComponentCode.svelte';
	import ComponentUsage from './ComponentUsage.svelte';
	import ComponentArt from './ComponentArt.svelte';
	import { playgrounds } from '../../playground';
	import type { PageProps } from './$types';

	type Tab = 'preview' | 'code';
	let { data }: PageProps = $props();
	let tab = $state<Tab>('preview');
	let framework = $state('React');
	let runner = $state(0);
	const settings = $state(
		Object.fromEntries(
			Object.entries(playgrounds).map(([name, { values }]) => [name, { ...values }])
		)
	);
	const isButton = $derived(data.doc.name === 'button');
	const category = $derived(
		data.navigationDocs.find((item) => item.slug === data.doc.name)?.category ?? 'Komponen'
	);

	const tabOptions = [
		['preview', 'Penggunaan', 'M2 12Q12 -5 22 12Q12 29 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
		['code', 'Kode', 'm7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18']
	] as const;
	const sections = $derived({
		preview: [
			['pratinjau', 'Pratinjau'],
			...(data.layout ? [['pilihan', 'Pilihan layout']] : []),
			...(isButton
				? [['padding', 'Padding']]
				: [
						['panduan', 'Panduan penggunaan'],
						['praktik', 'Praktik yang disarankan']
					]),
			['aksesibilitas', 'Aksesibilitas']
		],
		code: [
			['pasang', 'Instalasi'],
			['contoh', 'Contoh penggunaan'],
			...(data.props ? [['props', 'Properti']] : []),
			...(isButton
				? [['status', 'Status proses']]
				: [...(data.doc.classes ? [['class', 'Class CSS']] : []), ['dependensi', 'Dependensi']])
		]
	});
	async function followHash() {
		const id = location.hash.slice(1);
		const target = tabOptions.find(([key]) => sections[key].some(([slug]) => slug === id))?.[0];
		if (!target || target === tab) return;
		tab = target;
		await tick();
		document.getElementById(id)?.scrollIntoView();
	}
	afterNavigate(() => {
		void followHash();
	});

	function select(next: Tab, fromFooter = false) {
		if (tab === next) return;
		if (page.url.hash)
			void goto(
				data.layout
					? resolve(`/docs/components/[name]?layout=${data.layout}`, { name: data.doc.name })
					: resolve('/docs/components/[name]', { name: data.doc.name }),
				{ state: page.state, shallow: true, replace: true }
			);
		tab = next;
		const control = document.getElementById('tab-' + tab);
		control?.focus({ preventScroll: true });
		if (fromFooter)
			window.scrollTo({ top: 0, behavior: prefersReducedMotion.current ? 'instant' : 'smooth' });
	}
	function onKey(event: KeyboardEvent) {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		event.preventDefault();
		select(tab === 'preview' ? 'code' : 'preview');
	}
</script>

<svelte:head><title>{data.doc.title} · Star 9 UI</title></svelte:head>
<svelte:window onhashchange={followHash} />

<GuideFrame
	docs={data.navigationDocs}
	title={data.doc.title}
	description={data.doc.description}
	component={data.doc.name}
	layout={data.layout}
	eyebrow={[data.doc.effect ? 'Efek' : 'Komponen', category]}
	sections={sections[tab]}
>
	{#snippet artwork()}
		{#if isButton}<div class="sample">
				<span>
					<GuideIcon size={20} path="M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7" />
				</span>
				<span>Kembali</span>
				<span>Simpan</span>
			</div>{:else}<ComponentArt name={data.doc.name} {category} />{/if}
	{/snippet}
	{#snippet tabs()}
		<div role="tablist" aria-label="Tampilan" class:code={tab === 'code'}>
			{#each tabOptions as [key, label, icon] (key)}
				<button
					role="tab"
					id="tab-{key}"
					aria-controls="panel-{key}"
					aria-selected={tab === key}
					tabindex={tab === key ? 0 : -1}
					onclick={() => select(key)}
					onkeydown={onKey}
				>
					<GuideIcon path={icon} />{label}
				</button>
			{/each}
		</div>
	{/snippet}
	{#snippet navigation()}
		{#if tab === 'preview'}
			{#if data.previous}
				<a href={resolve('/docs/components/[name]', { name: data.previous.name })}>
					← &nbsp; {data.previous.title}
				</a>
			{:else}<a href={resolve('/docs')}>← &nbsp; Pengantar</a>{/if}
			<button onclick={() => select('code', true)}>Kode {data.doc.title} &nbsp; →</button>
		{:else}
			<button onclick={() => select('preview', true)}>← &nbsp; Penggunaan</button>
			{#if data.next}<a href={resolve('/docs/components/[name]', { name: data.next.name })}>
					{data.next.title} &nbsp; →
				</a>
			{:else}<a href={resolve('/docs/components')}>Semua komponen &nbsp; →</a>{/if}
		{/if}
	{/snippet}

	{#key data.doc.name}<div
			class="component-docs"
			class:button-docs={isButton}
			class:badge-docs={data.doc.name === 'badge'}
			class:select-docs={data.doc.name === 'select'}
		>
			<div
				class="switch-in"
				role="tabpanel"
				id="panel-preview"
				aria-labelledby="tab-preview"
				hidden={tab !== 'preview'}
			>
				{#if isButton}<ButtonUsage />
				{:else if !data.doc.effect || tab === 'preview'}<ComponentUsage
						doc={data.doc}
						layout={data.layout}
						{category}
						bind:values={settings[data.doc.name]}
					/>{/if}
			</div>
			<div
				class="switch-in"
				role="tabpanel"
				id="panel-code"
				aria-labelledby="tab-code"
				hidden={tab !== 'code'}
			>
				<ComponentCode {data} bind:framework bind:runner />
			</div>
		</div>
	{/key}
</GuideFrame>

<style>
	.sample {
		display: grid;
		grid-template-columns: 46px 1fr 1.3fr;
		gap: 10px;
		font-size: 16px;
		font-weight: 600;
		letter-spacing: -0.018em;
		color: #0a0a0a;
		width: 100%;
	}
	.sample span {
		display: grid;
		place-items: center;
		height: 46px;
		border-radius: 4px;
		border: 1px solid #d6d6d6;
	}
	.sample span:first-child {
		color: #bf2424;
	}
	.sample span:last-child {
		background: var(--green);
		border-color: var(--green);
		color: white;
	}
	[role='tablist'] {
		height: 100%;
		position: relative;
		display: flex;
		gap: 38px;
	}
	[role='tablist']::after {
		content: '';
		position: absolute;
		bottom: 0;
		left: 0;
		height: 3px;
		width: 122px;
		background: var(--green);
		pointer-events: none;
	}
	[role='tablist'].code::after {
		transform: translateX(160px);
		width: 66px;
	}
	[role='tab'] {
		display: flex;
		align-items: center;
		gap: 9px;
		width: 122px;
	}
	[role='tab']:last-child {
		width: 66px;
	}
	[role='tab'][aria-selected='true'],
	button:hover {
		color: var(--green);
	}
	[role='tab'][aria-selected='true'] {
		font-weight: 600;
	}
	@media (prefers-reduced-motion: no-preference) {
		[role='tablist']::after {
			transition:
				var(--indicator-transition),
				width 260ms ease;
		}
		[role='tab'] {
			transition:
				color 180ms ease,
				font-weight 180ms ease;
		}
	}
	.component-docs {
		--nu-primary: var(--green);
		--nu-primary-hover: #09593b;
		--nu-accent: #08748a;
		--nu-accent-hover: #065d70;
		--nu-radius-control: 4px;
		--nu-radius-card: 4px;
	}
	.component-docs:not(.badge-docs) {
		--nu-accent-line: #abdfe6;
		--nu-accent-bg: #edfafa;
		--nu-accent-text: #066274;
	}
	.component-docs :global(.preview-panel) {
		border: 1px solid var(--line);
		border-radius: 4px;
		background: #f8f8f8;
		padding: 24px;
		min-width: 0;
	}
	@media (max-width: 740px) {
		.component-docs :global(.preview-panel) {
			padding-inline: 16px;
		}
	}
	.component-docs :global(section[id]) {
		scroll-margin-top: 44px;
	}
	.component-docs :global(section[id] ~ section[id]) {
		margin-top: var(--section-spacing, 44px);
	}
	.component-docs :global(section[id] > h2),
	.component-docs :global(section[id] > .heading > h2) {
		font: 600 27px/34px var(--nu-font-heading);
		letter-spacing: -0.055em;
		color: #0a0a0a;
	}
	.component-docs :global(section[id] > p) {
		font-size: 17px;
		line-height: 27px;
		color: var(--soft);
		letter-spacing: -0.2px;
		margin-top: var(--description-spacing, 17px);
	}
	.button-docs,
	.select-docs {
		--section-spacing: 48px;
		--description-spacing: 8px;
		--content-spacing: 16px;
	}
	.select-docs {
		--description-spacing: 4px;
	}
	.select-docs :global(section[id] > .switch-in + p) {
		margin-top: var(--content-spacing);
	}
	@media (max-width: 980px) {
		.sample {
			grid-template-columns: 34px 1fr 1.1fr;
			font-size: 13px;
			gap: 6px;
		}
		.sample span {
			height: 36px;
		}
	}
	@media (max-width: 740px) {
		.sample {
			grid-template-columns: 1fr;
			font-size: 12px;
		}
		.sample span {
			height: 30px;
		}
		.sample span:first-child {
			display: none;
		}
		.component-docs :global(section[id] ~ section[id]) {
			margin-top: var(--section-spacing, 36px);
		}
		.button-docs,
		.select-docs {
			--section-spacing: 40px;
		}
		.component-docs :global(section[id] > h2),
		.component-docs :global(section[id] > .heading > h2) {
			font-size: 23px;
			line-height: 30px;
		}
		.component-docs :global(section[id] > p) {
			font-size: 16px;
			line-height: 25px;
		}
	}
</style>
