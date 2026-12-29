<script lang="ts">
	import { resolve } from '$app/paths';
	import GuideFrame from './GuideFrame.svelte';
	import GuideIcon from './GuideIcon.svelte';
	import GuideCode from './GuideCode.svelte';
	import CopyButton from './CopyButton.svelte';

	import react from './icons/react.svg';
	import svelte from './icons/svelte.svg';
	import swift from './icons/swift.svg';
	import kotlin from './icons/kotlin.svg';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const logos = { react, svelte, swift, kotlin };
	const button = resolve('/docs/components/[name]', { name: 'button' });
	const sections = $derived([
		['mulai', 'Mulai dengan Star 9 UI'],
		['pasang', 'Instalasi'],
		['pakai', 'Siapkan gaya di React'],
		['sveltekit', data.svelteKit.title],
		['tema', 'Tema'],
		['ai', 'Referensi untuk AI']
	]);
	const external = 'M11 4H4v16h16v-7M13 4h7v7M20 4 10 14';
	const file = 'M5 2h9l5 5v15H5zM13 2v6h6M9 12h6m-6 4h6';
	const code = 'm7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18';
	const resources = [
		{
			href: resolve('/llms.txt'),
			icon: file,
			title: 'Indeks dokumentasi',
			description: 'Daftar halaman untuk asisten AI.'
		},
		{
			href: resolve('/docs/rules.md'),
			icon: code,
			title: 'Aturan implementasi',
			description: 'Panduan penggunaan komponen.'
		}
	];
</script>

<svelte:head>
	<title>Pengantar · Star 9 UI</title>
</svelte:head>

<GuideFrame
	title="Star 9 UI"
	description="Komponen antarmuka untuk web, iOS, dan Android."
	eyebrow={['Dokumentasi', 'Mulai']}
	docs={data.navigationDocs}
	{sections}
>
	{#snippet navigation()}
		<a href={resolve('/')}>← &nbsp; Beranda</a>
		<a href={button}>Button &nbsp; →</a>
	{/snippet}
	<section id="mulai">
		<h2>Mulai dengan Star 9 UI</h2>
		<p>{data.introduction}</p>
		<div class="actions">
			<a href={button}>Lihat Button →</a>
			<a href={resolve('/docs/components')}>Semua komponen</a>
		</div>
	</section>

	<section id="pasang">
		<h2>Instalasi</h2>
		<p>Pilih platform, lalu jalankan perintahnya dari direktori utama proyek.</p>
		<div class="installs">
			{#each data.platforms as platform (platform.id)}
				<div class="platform">
					<img src={logos[platform.id]} width="25" height="25" alt="" />
					<details>
						<summary>{platform.title} <span>{platform.target}</span></summary>
						<p>{platform.note}</p>
					</details>
					<div class="copy">
						<CopyButton text={platform.command} label={'Salin perintah ' + platform.title}>
							Salin
						</CopyButton>
					</div>
					<code>{platform.command}</code>
				</div>
			{/each}
		</div>
	</section>

	<section id="pakai">
		<h2>Siapkan gaya di React</h2>
		<p>Impor kedua berkas CSS, lalu bungkus aplikasi dengan kelas nu-root.</p>
		<GuideCode filename="main.tsx" code={data.imports} label="Salin kode React" />
	</section>

	<section id="sveltekit">
		<h2>{data.svelteKit.title}</h2>
		<p>{data.svelteKit.description}</p>
		<GuideCode
			filename={data.svelteKit.filename}
			code={data.svelteKit.code}
			label="Salin kode SvelteKit"
		/>
	</section>

	<section id="tema">
		<h2>Tema</h2>
		<p>Untuk mengubah warna tombol, timpa token di stylesheet yang dimuat setelah tokens.css.</p>
		<GuideCode filename="styles.css" code={data.theme} label="Salin tema" />
	</section>
	<section id="ai">
		<h2>Referensi untuk AI</h2>
		<div class="resources">
			{#each resources as item (item.href)}
				<a href={item.href} target="_blank" rel="noopener">
					<div>
						<GuideIcon path={item.icon} size={22} />
						<GuideIcon path={external} size={16} />
					</div>
					<strong>{item.title}</strong>
					{item.description}
				</a>
			{/each}
		</div>
	</section>
</GuideFrame>

<style>
	h2 {
		font: 600 27px/34px var(--nu-font-heading);
		letter-spacing: -0.055em;
		color: #0a0a0a;
	}
	section {
		scroll-margin-top: 44px;
	}
	section + section {
		margin-top: 44px;
	}
	section p {
		font: 400 17px/27px var(--nu-font-sans);
		letter-spacing: -0.2px;
		color: var(--soft);
		margin: 17px 0 20px;
	}
	#mulai p {
		font-size: 18px;
		line-height: 29px;
		margin: 19px 0 26px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 13px;
	}
	.actions a {
		font-weight: 600;
		text-align: center;
		padding: 10px 29px;
		border: 1px solid #d6d6d6;
		border-radius: 4px;
	}
	.actions a:first-child {
		background: var(--green);
		color: white;
		border-color: var(--green);
		padding-inline: 31px;
	}
	.actions a:first-child:hover {
		background: #09593b;
	}
	.actions a:hover,
	.resources a:hover {
		border-color: var(--green);
	}
	#pasang {
		margin-top: 56px;
	}
	.installs,
	.resources a {
		border: 1px solid var(--line);
		border-radius: 4px;
	}
	.platform {
		display: grid;
		grid-template-columns: 25px minmax(0, 1fr) auto;
		gap: 12px 14px;
		align-items: start;
		min-height: 105px;
		padding: 21px 23px;
	}
	.platform + .platform {
		border-top: 1px solid var(--line);
		min-height: 106px;
	}
	summary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 14px;
		font-size: 17px;
		font-weight: 600;
		line-height: 26px;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary:hover {
		color: var(--green);
	}
	summary span {
		font-size: 13px;
		font-weight: 500;
		background: #f1f3f2;
		color: var(--soft);
		padding: 0 12px;
		border-radius: 4px;
	}
	details p {
		font-size: 15px;
		line-height: 24px;
		margin: 12px 0 0;
	}
	.platform code {
		grid-column: 2/-1;
		color: var(--green);
		font: 500 15px/20px var(--nu-font-mono);
		overflow-wrap: anywhere;
		user-select: all;
	}
	.copy {
		margin-block: -3px;
		color: var(--green);
	}
	@media (hover: hover) {
		.platform:not(:hover, :focus-within) .copy {
			opacity: 0;
		}
	}
	#tema:not(:target) {
		display: none;
	}
	.resources {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 20px;
		margin-top: 23px;
	}
	.resources a {
		padding: 19px 20px 23px;
		color: var(--soft);
	}
	.resources a div {
		display: flex;
		justify-content: space-between;
		color: var(--green);
	}
	.resources :global(svg:last-child) {
		color: #737373;
		margin-top: 3px;
	}
	.resources strong {
		display: block;
		margin: 16px 0 7px;
		font-size: 18px;
		line-height: 23px;
		color: #0a0a0a;
		font-weight: 600;
	}
	@media (max-width: 740px) {
		h2 {
			font-size: 23px;
			line-height: 30px;
		}
		section p,
		#mulai p {
			font-size: 16px;
			line-height: 25px;
			margin: 14px 0 20px;
		}
		.actions {
			gap: 8px;
		}
		.actions a,
		.actions a:first-child {
			font-size: 14px;
			padding: 11px 14px;
		}
		#pasang,
		section + section {
			margin-top: 36px;
		}
		.platform {
			padding: 18px 15px;
			grid-template-columns: 22px 1fr auto;
			column-gap: 9px;
		}
		summary {
			font-size: 15px;
			gap: 6px;
		}
		summary span {
			padding: 0 6px;
			font-size: 12px;
		}
		.platform code {
			grid-column: 1/-1;
			font-size: 13px;
		}
		.resources {
			grid-template-columns: 1fr;
			gap: 12px;
			margin-top: 16px;
		}
	}
	@media (max-width: 440px) {
		.actions a {
			flex-grow: 1;
		}
	}
</style>
