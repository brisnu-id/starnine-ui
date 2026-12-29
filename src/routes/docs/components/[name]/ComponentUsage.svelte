<script lang="ts">
	import type { Component } from 'svelte';
	import { browser } from '$app/env';
	import CopyButton from '../../CopyButton.svelte';
	import GuideIcon from '../../GuideIcon.svelte';
	import Customize from '../../Customize.svelte';
	import Playground from '../../Playground.svelte';
	import SelectPreview from './SelectPreview.svelte';
	import HeroGallery from './HeroGallery.svelte';
	import type { HeroLayout } from '../../hero';
	import { playgrounds, type Values } from '../../playground';
	import type { Doc } from '../../docs';
	import { guidance } from './guidance';

	let {
		doc,
		category,
		layout,
		values = $bindable()
	}: { doc: Doc; category: string; layout?: HeroLayout; values: Values } = $props();
	const previews = import.meta.glob<Component>('../../examples/*.svelte', {
		import: 'default',
		eager: true
	});
	const effects = import.meta.glob<Component>('../../effects/*.svelte', { import: 'default' });
	const Preview = $derived(previews[`../../examples/${doc.name}.svelte`]);
	const playground = $derived(playgrounds[doc.name]);
	const guide = $derived(guidance(doc.name, category));
	let replay = $state(0);
	let editing = $state(false);
</script>

{#if layout}
	<HeroGallery {layout} />
{:else if doc.name === 'select'}
	<SelectPreview code={doc.code} />
{:else}
	<section id="pratinjau" aria-label="Pratinjau" class="nu-card preview" class:effect={doc.effect}>
		<div class="tools">
			{#if doc.name === 'navbar' || doc.name === 'dropdown'}
				{@const prompt = [
					'## Star 9 UI — ' + doc.title + ' (Svelte 5)',
					doc.name === 'dropdown'
						? 'Gunakan Dropdown untuk daftar tautan atau aksi. Isi label dan items. Gunakan href untuk tautan, onSelect untuk aksi, dan disabled untuk opsi nonaktif.'
						: 'Buat navigasi atas responsif dengan Navbar. Gunakan brand untuk logo, items untuk daftar tautan, dan actions untuk aksi utama. Isi current dengan href halaman aktif sesuai rute aplikasi.',
					doc.name === 'dropdown'
						? 'Pertahankan navigasi panah dan Escape untuk kembali ke pemicu.'
						: 'Pertahankan tombol Menu di layar kecil dan dukungan tombol Escape untuk menutup menu.',
					'```svelte\n' + doc.code + '\n```',
					'```bash\nnpx shadcn@latest add ' +
						doc.install.map((name) => 'https://star9.nuwaira.id/r/' + name + '.json').join(' ') +
						'\n```'
				].join('\n\n')}
				<CopyButton text={prompt} label="Copy for AI" size="sm" enhanced>
					{#snippet icon()}
						<GuideIcon
							path="M8 8V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2M6 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"
							size={16}
						/>
					{/snippet}
				</CopyButton>
			{:else}
				<button onclick={() => replay++}>
					<GuideIcon path="M3 11a9 9 0 1 1 2 7M3 4v7h7" size={16} />Ulangi
				</button>
			{/if}
			{#if playground}
				<button
					aria-expanded={editing}
					aria-controls="pengaturan"
					onclick={() => (editing = !editing)}
				>
					<GuideIcon
						size={16}
						path="M3 6h3m5 0h10M3 18h10m5 0h3M11 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0"
					/>
					{editing ? 'Tutup' : 'Atur'}
				</button>
			{/if}
		</div>
		{#key replay}
			<div class="demo switch-in">
				{#if doc.effect}
					{#if browser}
						{#await effects[`../../effects/${doc.name}.svelte`]()}
							<span role="status">Memuat contoh…</span>
						{:then Effect}
							<Effect />
						{:catch}
							<p>Contoh gagal dimuat. Pilih Ulangi untuk mencoba lagi.</p>
						{/await}
					{/if}
				{:else if playground && editing}
					<Playground name={doc.name} {values} />
				{:else}
					<Preview />
				{/if}
			</div>
		{/key}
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
	.preview,
	dl,
	.tips > div {
		background: #fff;
		border: 1px solid var(--line);
		border-radius: 4px;
	}
	.preview {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: center;
		min-height: 298px;
		padding: 56px clamp(16px, 3vw, 40px) 44px;
	}
	.tools {
		position: absolute;
		z-index: 2;
		top: 8px;
		right: 10px;
		display: flex;
		gap: 4px;
	}
	.tools button {
		background: #fff;
		color: #486457;
		border-radius: 4px;
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 14px;
		font-weight: 500;
		padding: 5px 8px;
	}
	.tools button:hover,
	.tools button[aria-expanded='true'] {
		background: #edf7f1;
		color: var(--green);
	}
	.demo {
		display: flex;
		justify-content: center;
		min-width: 0;
	}
	.demo :global(> *) {
		min-width: 0;
		max-width: 100%;
	}
	.effect {
		overflow: hidden;
		padding: 0;
		min-height: 320px;
	}
	.effect .tools button {
		border: 1px solid var(--line);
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
