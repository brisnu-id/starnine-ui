<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { heroLayouts } from '../../hero';
	import { tailwindNote } from '../../tailwindNote';
	import GuideCode from '../../GuideCode.svelte';
	import GuideIcon from '../../GuideIcon.svelte';
	import CopyButton from '../../CopyButton.svelte';
	import Code from '../../Code.svelte';
	import type { PageProps } from './$types';
	let {
		data,
		framework = $bindable(),
		runner = $bindable()
	}: {
		data: PageProps['data'];
		framework: string;
		runner: number;
	} = $props();

	const reactExample = `import Button from '@/lib/nu-ui/components/Button';

export function SaveButton({ saving }: { saving: boolean }) {
  return (
    <Button type="submit" variant="primary" loading={saving}>
      Simpan perubahan
    </Button>
  );
}`;
	const properties = {
		React: [
			['variant', 'primary  |  accent  |  outline  |  ghost  |  danger', 'primary'],
			['type', 'button  |  submit  |  reset', 'button'],
			['disabled', 'boolean', 'false'],
			['loading', 'boolean', 'false']
		],
		Swift: [
			['title', 'String', '—'],
			['variant', 'NuButtonVariant', '.primary'],
			['loading', 'Bool', 'false'],
			['action', '() -> Void', '—']
		],
		Kotlin: [
			['text', 'String', '—'],
			['onClick', '() -> Unit', '—'],
			['modifier', 'Modifier', 'Modifier'],
			['variant', 'NuButtonVariant', 'Primary'],
			['enabled', 'Boolean', 'true'],
			['loading', 'Boolean', 'false']
		]
	};
	const current = $derived(
		data.examples.find((example) => example.framework === framework) ?? data.examples[0]
	);
	const platform = $derived(current.framework);
	const isButton = $derived(data.doc.name === 'button');
	const web = $derived(platform === 'React' || platform === 'Svelte');
	const extensions: Record<string, string> = {
		React: 'tsx',
		Svelte: 'svelte',
		Swift: 'swift',
		Kotlin: 'kt'
	};
</script>

<section id="pasang">
	<div class="heading">
		<h2>Instalasi</h2>
		<label>
			<select
				aria-label="Framework"
				value={platform}
				onchange={(event) => (framework = event.currentTarget.value)}
			>
				{#each data.examples as example (example.framework)}
					<option>{example.framework}</option>
				{/each}
			</select>
			<GuideIcon path="m6 9 6 6 6-6" size={14} />
		</label>
	</div>
	<p>Jalankan perintah ini dari direktori utama proyek.</p>
	<GuideCode
		filename="Terminal"
		code={current.install[runner].code}
		label="Salin perintah instalasi"
	>
		{#snippet tools()}
			<label>
				<select aria-label="Package manager" bind:value={runner}>
					{#each data.runners as name, i (name)}
						<option value={i}>{name}</option>
					{/each}
				</select>
				<GuideIcon path="m6 9 6 6 6-6" size={14} />
			</label>
		{/snippet}
	</GuideCode>
</section>
<section id="contoh">
	{#if data.layout && web}
		<div class="heading">
			<h2>Contoh penggunaan</h2>
			<label>
				<select
					aria-label="Layout hero"
					value={data.layout}
					onchange={(event) =>
						void goto(
							resolve(`/docs/components/[name]?layout=${event.currentTarget.value}#contoh`, {
								name: 'hero-section'
							}),
							{ reset: false, replace: true }
						)}
				>
					{#each Object.entries(heroLayouts) as [id, label] (id)}
						<option value={id}>{label}</option>
					{/each}
				</select>
				<GuideIcon path="m6 9 6 6 6-6" size={14} />
			</label>
		</div>
		<p>
			Ganti teks, tautan, dan media sesuai kebutuhan. Gunakan <code>heading="h1"</code> untuk judul utama
			halaman.
		</p>
	{:else}
		<h2>Contoh penggunaan</h2>
		{#if data.layout}<p>
				Contoh {platform} memakai layout split. Pilihan lainnya adalah centered, reverse, showcase, dan
				banner.
			</p>{/if}
	{/if}
	{#if isButton}<p>Gunakan loading saat formulir diproses untuk mencegah pengiriman ganda.</p>{/if}
	{#key platform + (data.layout ?? '')}
		<div class="switch-in">
			<GuideCode
				filename={isButton && platform === 'React'
					? 'ProfileForm.tsx'
					: 'Example.' + extensions[platform]}
				code={isButton && platform === 'React' ? reactExample : current.example.code}
				label="Salin contoh penggunaan"
			/>
		</div>
	{/key}
	{#if !isButton && !data.layout && web && /\bclass(Name)?=/.test(current.example.code)}<p>
			{tailwindNote}
		</p>{/if}
</section>
{#if isButton}
	<section id="props">
		<h2>Properti</h2>
		<div class="table-wrap">
			<table aria-label="Properti Button untuk {platform}">
				<thead><tr><th>Properti</th><th>Tipe atau nilai</th><th>Default</th></tr></thead>
				<tbody>
					{#each properties[platform as keyof typeof properties] as [key, options, initial] (key)}
						<tr><th scope="row">{key}</th><td>{options}</td><td>{initial}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
	<section id="status">
		<GuideIcon path="m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18" size={24} />
		<div>
			<h3>Saat loading aktif</h3>
			{#if platform === 'React'}
				Button menonaktifkan klik dan menetapkan aria-busy="true".
			{:else}
				NuButton menampilkan indikator proses dan menonaktifkan tombol.
			{/if}
		</div>
	</section>
	<details>
		<summary>Referensi lengkap dan Markdown</summary>
		<div class="grid gap-4">
			{#if platform === 'React'}
				<h3>Contoh formulir dan tombol ikon</h3>
				<Code {...current.example} />
				<h3>Class CSS</h3>
				<code>{data.doc.classes}</code>
				{#if data.props}<Code {...data.props} />{/if}
			{/if}
			<p>
				Dependensi tambahan{data.dependencies.length
					? ' · ' + data.dependencies.join(', ')
					: ' tidak diperlukan.'}
			</p>
			<div><CopyButton text={data.markdown} label="Salin halaman" /></div>
		</div>
	</details>
{:else}
	{#if data.props}
		<section id="props">
			<h2>Properti</h2>
			{#if !web}<p>
					Berikut referensi properti React. Untuk {platform}, lihat contoh penggunaan di atas.
				</p>{/if}
			<GuideCode
				filename="Props.ts"
				code={platform === 'Svelte' && data.doc.svelteProps
					? data.doc.svelteProps
					: data.props.code}
				label="Salin properti"
			/>
		</section>
	{/if}
	{#if data.doc.classes}
		<section id="class">
			<h2>Class CSS</h2>
			<p>Gunakan class berikut untuk React atau HTML.</p>
			<code>{data.doc.classes}</code>
		</section>
	{/if}
	<section id="dependensi">
		<h2>Dependensi</h2>
		{#if data.dependencies.length}
			<p>Instalasi versi web menyertakan paket berikut.</p>
			<ul class="nu-actions">
				{#each data.dependencies as dependency (dependency)}
					<li class="nu-badge font-mono">{dependency}</li>
				{/each}
			</ul>
		{:else}
			<p>Tidak ada paket tambahan yang diperlukan.</p>
		{/if}
		<div class="copy-page"><CopyButton text={data.markdown} label="Salin halaman" /></div>
	</section>
{/if}

<style>
	.copy-page {
		margin-top: var(--content-spacing, 20px);
	}
	#contoh > h2,
	#contoh .heading,
	#props h2 {
		margin-bottom: var(--description-spacing, 20px);
	}
	#contoh > h2:has(+ .switch-in),
	#props h2:has(+ :global(.source)) {
		margin-bottom: var(--content-spacing, 20px);
	}
	#class code {
		display: block;
		padding: 16px 20px;
		border-radius: 4px;
		background: #f4f8f6;
		color: var(--green);
		font-size: 14px;
		line-height: 24px;
	}
	.heading {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 24px;
	}
	label {
		position: relative;
		display: inline-flex;
		align-items: center;
		font: 500 13px/20px var(--nu-font-sans);
	}
	select {
		color: inherit;
		appearance: none;
		cursor: pointer;
		field-sizing: content;
		padding: 4px 26px 4px 12px;
		border-radius: 4px;
		background: #ffffff0d;
	}
	select:hover {
		box-shadow: inset 0 0 0 1px currentColor;
	}
	option {
		color: #171717;
		background: white;
	}
	label :global(svg) {
		position: absolute;
		right: 7px;
		pointer-events: none;
	}
	.heading select {
		color: var(--green);
		background: #e9faf2;
	}
	.heading label {
		color: var(--green);
	}
	section > p {
		margin-bottom: var(--content-spacing, 20px);
	}
	.table-wrap {
		border: 1px solid var(--line);
		border-radius: 4px;
		overflow: auto;
		margin-top: var(--content-spacing, 24px);
	}
	table {
		width: 100%;
		color: var(--soft);
		text-align: left;
	}
	th,
	td {
		padding: 14px 20px;
		text-align: left;
	}
	thead {
		background: #f7f9f8;
	}
	thead th {
		height: 51px;
		font-weight: 500;
	}
	tbody tr {
		border-top: 1px solid var(--line);
		height: 67px;
		font: 400 14px/22px var(--nu-font-mono);
		white-space: pre-wrap;
	}
	tbody th {
		font-weight: 500;
		color: var(--green);
	}
	section#status {
		margin-top: 32px;
		display: flex;
		gap: 14px;
		padding: 19px 22px 22px;
		border-radius: 4px;
		background: #f2faf6;
		border: 1px solid var(--line);
		color: var(--soft);
	}
	#status :global(svg) {
		color: var(--green);
		flex-shrink: 0;
	}
	h3 {
		font-size: 17px;
		color: var(--green);
		font-weight: 600;
		margin-bottom: 8px;
	}
	details {
		margin-top: 15px;
	}
	summary {
		color: var(--green);
		font-weight: 500;
		font-size: 14px;
	}
	details[open] summary {
		margin-bottom: 20px;
	}
	code {
		overflow-wrap: anywhere;
	}
	@media (max-width: 740px) {
		th,
		td {
			padding: 10px 8px;
		}
		thead {
			font-size: 13px;
		}
		tbody th,
		tbody td:last-child {
			white-space: nowrap;
		}
		tbody tr {
			font-size: 12px;
			white-space: normal;
			overflow-wrap: anywhere;
		}
		section#status {
			padding: 16px;
			gap: 10px;
			font-size: 15px;
		}
		.heading {
			gap: 16px;
		}
	}
</style>
