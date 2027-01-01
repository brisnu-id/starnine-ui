<script lang="ts">
	import type { Component } from 'svelte';
	import { browser } from '$app/env';
	import PreviewHeader from './PreviewHeader.svelte';
	import GuideIcon from '../../GuideIcon.svelte';
	import Customize from '../../Customize.svelte';
	import TexturePreview from './TexturePreview.svelte';
	import SelectPreview from './SelectPreview.svelte';
	import HeroGallery from './HeroGallery.svelte';
	import type { HeroLayout } from '../../hero';
	import { playgrounds, type Values } from '../../playground';
	import type { Doc } from '../../docs';
	import { guidance } from './guidance';

	let {
		doc,
		Preview,
		category,
		layout,
		values = $bindable()
	}: {
		doc: Doc;
		Preview?: Component;
		category: string;
		layout?: HeroLayout;
		values: Values;
	} = $props();
	const effects = import.meta.glob<Component>('../../effects/*.svelte', { import: 'default' });

	const playground = $derived(playgrounds[doc.name]);
	const guide = $derived(guidance(doc.name, category));
	let editing = $state(false);

	const trendPreview = $derived(category === 'Chart' && doc.name !== 'contribution-chart');
	const variants = ['badge', 'alert', 'logo', 'illustration', 'choice', 'dropdown'];
	const title = $derived(
		doc.name === 'tooltip'
			? 'Variasi ' + doc.title
			: doc.name === 'avatar'
				? 'Pratinjau'
				: variants.includes(doc.name)
					? 'Variant'
					: ''
	);
	const prompt = $derived(
		[
			'## Starnine UI — ' + doc.title + ' (Svelte 5)',
			doc.description,
			guide.access,
			...(doc.name === 'avatar'
				? ['Ganti contoh foto di /avatars/ dengan URL foto masing-masing pengguna.']
				: []),
			...(doc.name === 'dropdown'
				? ['Gunakan href untuk tautan, onSelect untuk aksi, dan disabled untuk opsi nonaktif.']
				: []),
			...(doc.name === 'navbar'
				? [
						'Gunakan brand untuk logo, items untuk tautan atau submenu, current untuk href aktif, dan actions untuk aksi utama.'
					]
				: []),
			...(editing ? ['Pengaturan contoh: ' + JSON.stringify(values)] : []),
			'```svelte\n' + doc.code + '\n```',
			'```bash\nnpx shadcn@latest add ' +
				doc.install
					.map((name) => 'https://brisnu-id.github.io/starnine-ui/r/' + name + '.json')
					.join(' ') +
				'\n```'
		].join('\n\n')
	);
</script>

{#if layout}
	<HeroGallery {layout} {prompt} />
{:else if doc.name === 'select'}
	<SelectPreview code={doc.code} />
{:else if doc.textureSize && Preview}
	<TexturePreview Example={Preview} size={doc.textureSize} {title} {prompt} />
{:else}
	<section
		id="pratinjau"
		aria-label="Pratinjau"
		class="nu-card preview-panel"
		class:compact-preview={doc.name === 'breadcrumbs' ||
			doc.name === 'login-button' ||
			trendPreview}
		class:trend-preview={trendPreview}
	>
		<PreviewHeader {title} {prompt}>
			{#snippet controls()}
				{#if playground}
					<button
						class="tool"
						aria-label={editing ? 'Tutup' : 'Atur'}
						title={editing ? 'Tutup' : 'Atur'}
						aria-expanded={editing}
						aria-controls="pengaturan"
						onclick={() => (editing = !editing)}
					>
						<GuideIcon
							size={16}
							path="M3 6h3m5 0h10M3 18h10m5 0h3M11 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0"
						/>
						<span>{editing ? 'Tutup' : 'Atur'}</span>
					</button>
				{/if}
			{/snippet}
		</PreviewHeader>
		<div
			class="demo switch-in"
			class:effect={doc.effect}
			class:justify-center={doc.name === 'date-picker'}
		>
			{#if doc.effect}
				{#if browser}
					{#await effects[`../../effects/${doc.name}.svelte`]()}
						<span role="status">Memuat contoh…</span>
					{:then Effect}
						<Effect />
					{:catch}
						<p>Contoh gagal dimuat. Muat ulang halaman untuk mencoba lagi.</p>
					{/await}
				{/if}
			{:else if playground && editing}
				{#await import('../../Playground.svelte') then { default: Playground }}
					<Playground name={doc.name} {values} />
				{/await}
			{:else if Preview}
				<Preview />
			{/if}
		</div>
	</section>
	{#if playground}
		<div id="pengaturan" hidden={!editing}>
			{#if editing}<Customize {playground} bind:values />{/if}
		</div>
	{/if}
{/if}

<section id="panduan">
	<h2>Panduan penggunaan</h2>
	<dl>
		{#each guide.parts as [part, detail] (part)}
			<div>
				<dt>{part}</dt>
				<dd>{detail}</dd>
			</div>
		{/each}
	</dl>
</section>
<section id="praktik">
	<h2>Praktik yang disarankan</h2>
	<div class="tips">
		<div>
			<h3><GuideIcon path="m4 12 5 5L20 6" />Disarankan</h3>
			<p>{guide.good}</p>
		</div>
		<div>
			<h3><GuideIcon path="m5 5 14 14M19 5 5 19" />Hindari</h3>
			<p>{guide.avoid}</p>
		</div>
	</div>
</section>
<section id="aksesibilitas">
	<h2>Aksesibilitas</h2>
	<p>{guide.access}</p>
</section>

<style>
	dl,
	.tips > div {
		background: #fff;
		border: 1px solid var(--line);
		border-radius: 4px;
	}
	.tool {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 32px;
		padding: 4px 8px;
		color: var(--soft);
		font: 500 14px/20px var(--nu-font-sans);
		border-radius: 4px;
	}
	.tool:hover,
	.tool[aria-expanded='true'] {
		background: var(--nu-brand-50);
		color: var(--green);
	}
	@media (max-width: 740px) {
		.tool span {
			display: none;
		}
	}
	.demo {
		margin-top: 8px;
		display: flex;
		min-width: 0;
	}
	.compact-preview {
		display: grid;
	}
	.compact-preview :global(.preview-header) {
		grid-area: 1 / 1;
		place-self: start end;
		z-index: 1;
	}
	.compact-preview .demo {
		grid-area: 1 / 1;
		margin-top: 0;
	}
	@media (max-width: 360px) {
		.trend-preview .demo {
			grid-area: 2/1;
			margin-top: 8px;
		}
	}
	.trend-preview :global(.preview-header) {
		margin-right: 0;
	}
	.trend-preview :global(.preview-header .actions) {
		margin-top: 0;
	}
	.demo :global(> *) {
		min-width: 0;
		max-width: 100%;
	}
	.demo :global(> .nu-actions) {
		gap: 12px;
	}
	.effect {
		align-items: center;
		justify-content: center;
		overflow: hidden;
		min-height: 320px;
		position: relative;
		border-radius: 4px;
	}
	#pengaturan {
		margin-top: 16px;
	}
	dl,
	.tips {
		margin-top: var(--content-spacing, 22px);
		line-height: 1.6;
		color: var(--soft);
	}
	dl > div {
		display: grid;
		grid-template-columns: 28% 1fr;
		gap: 16px;
		padding: 18px 22px;
	}
	dl > div + div {
		border-top: 1px solid var(--line);
	}
	dt,
	.tips h3 {
		color: var(--green);
		font-weight: 600;
	}
	.tips {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 16px;
	}
	.tips > div {
		padding: 20px 22px;
	}
	.tips h3 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: var(--description-spacing, 10px);
	}
	.tips > div + div h3 {
		color: #b32424;
	}
	@media (max-width: 740px) {
		.tips,
		dl > div {
			grid-template-columns: 1fr;
		}
		dl > div {
			gap: var(--description-spacing, 6px);
			padding: 16px;
		}
		.tips > div {
			padding: 16px;
		}
	}
</style>
