<script lang="ts">
	import { resolve } from '$app/paths';
	import Select from '#lib/components/Select.svelte';
	import GuideFrame from '../GuideFrame.svelte';
	import CopyButton from '../CopyButton.svelte';
	import GuideIcon from '../GuideIcon.svelte';
	import { principle, scale, spacingMarkdown } from './scale';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let uniform = $state(false);
	let showGaps = $state(true);
	let example = $state('account');
	const examples = [
		{
			value: 'account',
			label: 'Pengaturan akun',
			rule: 'Beri jarak 4 px dari judul ke deskripsi, 16 px dari deskripsi ke tombol, dan 24 px antarkelompok.'
		},
		{
			value: 'form',
			label: 'Formulir kontak',
			rule: 'Beri jarak 8 px dari label ke kolom, 4 px dari kolom ke petunjuk, dan 24 px antargrup isian.'
		},
		{
			value: 'events',
			label: 'Agenda rapat',
			rule: 'Beri jarak 12 px dari tanggal ke judul, 4 px dari judul ke waktu rapat, dan 32 px antarhari.'
		}
	];
	const selected = $derived(examples.find((item) => item.value === example) ?? examples[0]);
	const copyPrompt = $derived(
		[
			'Terapkan panduan spacing Starnine UI pada antarmuka yang sedang dikerjakan. Pertahankan isi dan perilaku komponen.',
			spacingMarkdown,
			'## Contoh penerapan — ' + selected.label,
			selected.rule,
			'Gunakan skala di atas untuk tata letak akhir. Penanda jarak dan mode seragam 16 px hanya untuk demonstrasi.'
		].join('\n\n')
	);
	const button = resolve('/docs/components/[name]', { name: 'button' });
	const sections = [
		['kelompok', 'Pengelompokan'],
		['skala', 'Skala jarak'],
		['penerapan', 'Contoh Button']
	];
</script>

<svelte:head><title>Spacing · Starnine UI</title></svelte:head>

<GuideFrame
	title="Spacing"
	description="Jarak antarelemen membantu pembaca mengenali kelompok informasi."
	eyebrow={['Dokumentasi', 'Mulai']}
	docs={data.navigationDocs}
	{sections}
>
	{#snippet artwork()}
		<div class="ruler">
			{#each [4, 8, 12, 16, 24] as n (n)}
				<span style:height={n * 2 + 'px'}>{n}</span>
			{/each}
		</div>
	{/snippet}
	{#snippet navigation()}
		<a href={resolve('/docs')}>← Pengantar</a>
		<a href={button}>Button →</a>
	{/snippet}

	<section id="kelompok">
		<h2>Pengelompokan</h2>
		<p>{principle}</p>
		<div class="controls">
			<Select aria-label="Pilih contoh" options={examples} bind:value={example} />
			<label><input type="checkbox" bind:checked={showGaps} /> Tampilkan penanda jarak</label>
			<label><input type="checkbox" bind:checked={uniform} /> Jarak seragam 16 px</label>
		</div>
		<div class="demo">
			<div class="preview-header">
				<strong>{selected.label}</strong>
				<CopyButton text={copyPrompt} label="Copy for AI" size="sm" enhanced>
					{#snippet icon()}
						<GuideIcon
							path="M8 8V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2M6 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"
							size={16}
						/>
					{/snippet}
				</CopyButton>
			</div>
			<div class="example" class:clean={!showGaps}>
				{#if example === 'form'}
					{#each [['Nama lengkap', 'Ayu Pratama', 'Gunakan nama sesuai identitas.'], ['Email', 'ayu@example.com', 'Kami akan mengirim konfirmasi ke alamat ini.']] as [name, value, hint], i (name)}
						{#if i}{@render gap(24)}{/if}
						<strong>{name}</strong>
						{@render gap(8)}
						<div class="field">{value}</div>
						{@render gap(4)}
						<p class="hint">{hint}</p>
					{/each}
				{:else if example === 'events'}
					{#each [['Senin, 12 Juli', 'Tinjauan desain', '09.00–10.00 WIB'], ['Selasa, 13 Juli', 'Perencanaan sprint', '13.00–14.00 WIB']] as [day, title, time], i (day)}
						{#if i}{@render gap(32)}{/if}
						<strong class="day">{day}</strong>
						{@render gap(12)}
						<h3>{title}</h3>
						{@render gap(4)}
						<p>{time}</p>
					{/each}
				{:else}
					{#each [['Profil', 'Nama dan foto yang terlihat oleh pengguna lain.', 'Edit profil'], ['Keamanan', 'Kata sandi untuk masuk ke akun.', 'Ubah kata sandi']] as [title, description, action], i (title)}
						{#if i}{@render gap(24)}{/if}
						<h3>{title}</h3>
						{@render gap(4)}
						<p>{description}</p>
						{@render gap(16)}
						<span class="action">{action}</span>
					{/each}
				{/if}
			</div>
		</div>
		<p aria-live="polite">
			{#if example === 'form'}
				{uniform
					? 'Petunjuk nama kini sama dekatnya dengan kolom nama dan label Email.'
					: 'Jarak 4 px mengaitkan petunjuk dengan kolomnya. Jarak 24 px memisahkan dua isian.'}
			{:else if example === 'events'}
				{uniform
					? 'Jarak seragam membuat pergantian hari lebih sulit dikenali.'
					: 'Waktu rapat berada 4 px di bawah judul. Jarak 32 px menandai pergantian hari.'}
			{:else}
				{uniform
					? 'Dengan jarak yang sama, tombol Edit profil sama dekatnya dengan deskripsi Profil dan judul Keamanan.'
					: 'Jarak 4 px menyatukan judul dan deskripsi. Jarak 24 px setelah tombol Edit profil menandai awal kelompok Keamanan.'}
			{/if}
		</p>
	</section>

	<section id="skala">
		<h2>Skala jarak</h2>
		<p>
			Pilih jarak sesuai hubungan antarelemen. Garis hijau menunjukkan panjang sebenarnya dalam
			piksel CSS.
		</p>
		<dl>
			{#each scale as [px, use] (px)}
				<div>
					<dt>{px} px<span style:width={px + 'px'}></span></dt>
					<dd>{use}</dd>
				</div>
			{/each}
		</dl>
	</section>

	<section id="penerapan">
		<h2>Contoh Button</h2>
		<p>
			Di <a href={button}>halaman Button</a>, label ukuran berada 4 px di bawah tombol. Tombol dalam
			satu baris berjarak 12 px. Kelompok berikutnya dimulai setelah 24 px.
		</p>
		<p>
			Jarak ke bagian <a href="{button}#padding">Padding</a> mengikuti lebar layar. Pada layar ini
			jaraknya <strong class="desktop">48 px</strong><strong class="mobile">40 px</strong>. Padding
			di dalam tombol tetap mengikuti ukuran tombol.
		</p>
	</section>
</GuideFrame>

{#snippet gap(size: number)}
	{@const px = uniform ? 16 : size}
	<div class="gap" style:height={px + 'px'}><span>{px} px</span></div>
{/snippet}

<style>
	.ruler {
		display: flex;
		align-items: end;
		justify-content: space-around;
		width: 100%;
		padding-top: 20px;
	}
	.ruler span {
		width: 15%;
		background: var(--green);
		color: var(--green);
		text-align: center;
		font: 12px/16px var(--nu-font-mono);
		text-indent: 0;
		line-height: 0;
		padding: 0;
		position: relative;
	}
	.ruler span::before {
		content: '';
		display: block;
		margin-top: -10px;
	}
	section {
		scroll-margin-top: 64px;
	}
	section + section {
		margin-top: 48px;
	}
	h2 {
		font: 600 27px/34px var(--nu-font-heading);
		letter-spacing: -0.055em;
	}
	p {
		color: var(--soft);
		font-size: 17px;
		line-height: 1.55;
	}
	h2 + p {
		margin-top: 4px;
	}
	.controls,
	.demo,
	dl,
	.demo + p,
	p + p {
		margin-top: 16px;
	}
	.demo {
		border: 1px solid var(--line);
		border-radius: 4px;
		background: #f8f8f8;
		padding: 12px 24px 24px;
		--nu-radius-control: 4px;
	}
	.preview-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
		margin: 0 -12px 16px 0;
		font-size: 14px;
	}
	.preview-header :global(.copy-ai) {
		margin-left: auto;
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px 24px;
		--nu-radius-control: 4px;
		font-size: 14px;
	}
	label {
		display: flex;
		align-items: center;
		gap: 8px;
		cursor: pointer;
	}
	.field {
		background: white;
		border: 1px solid #c9cecb;
		border-radius: 4px;
		padding: 8px 12px;
		overflow-wrap: anywhere;
	}
	.example .hint,
	.day {
		font-size: 14px;
		line-height: 20px;
	}
	.day {
		color: var(--green);
	}
	.clean .gap {
		visibility: hidden;
	}
	input {
		accent-color: var(--green);
		width: 16px;
		height: 16px;
		flex: none;
	}
	.example {
		padding-right: 64px;
	}
	h3 {
		font: 600 20px/26px var(--nu-font-heading);
		letter-spacing: -0.03em;
	}
	.example p {
		font-size: 16px;
		line-height: 24px;
	}
	.action {
		display: block;
		width: fit-content;
		background: var(--green);
		color: white;
		font: 600 14px/20px var(--nu-font-sans);
		padding: 10px 24px;
		border-radius: 4px;
	}
	.gap {
		color: #704700;
		background: #ffca28;
		position: relative;
		border-right: 2px solid currentColor;
	}
	.gap span {
		position: absolute;
		left: calc(100% + 12px);
		top: 50%;
		transform: translateY(-50%);
		white-space: nowrap;
		font: 600 13px/16px var(--nu-font-mono);
	}
	dl div {
		display: grid;
		grid-template-columns: 116px 1fr;
		gap: 16px;
		border-top: 1px solid var(--line);
		padding: 12px 0;
	}
	dt {
		display: grid;
		grid-template-columns: 56px 1fr;
		align-items: center;
		font: 500 14px/20px var(--nu-font-mono);
	}
	dt span {
		background: var(--green);
		height: 8px;
	}
	a {
		color: var(--green);
	}
	p a {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.mobile {
		display: none;
	}
	@media (max-width: 740px) {
		section + section {
			margin-top: 40px;
		}
		h2 {
			font-size: 23px;
			line-height: 30px;
		}
		p,
		dd {
			font-size: 16px;
		}
		.desktop {
			display: none;
		}
		.mobile {
			display: inline;
		}
		.demo {
			padding-inline: 16px;
		}
		.preview-header {
			margin-right: -4px;
		}
		.controls {
			flex-direction: column;
			align-items: flex-start;
			--nu-select-width: 100%;
		}
		.example {
			padding-right: 52px;
		}
		.ruler span:nth-child(even) {
			display: none;
		}
		dl div {
			grid-template-columns: 100px 1fr;
			gap: 12px;
		}
	}
</style>
