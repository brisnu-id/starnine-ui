<script lang="ts">
	import Select from '#lib/components/Select.svelte';
	import CopyButton from '../../CopyButton.svelte';
	import GuideIcon from '../../GuideIcon.svelte';

	let { code }: { code: string } = $props();
	let validatedValue = $state('');
	const options = [
		{ value: 'biru', label: 'Biru' },
		{ value: 'hijau', label: 'Hijau' },
		{ value: 'merah', label: 'Merah' }
	];
	const limited = options.map((option) => ({ ...option, disabled: option.value === 'hijau' }));
	const iconExamples = [
		{
			label: 'Tema',
			options: [
				{ value: 'light', label: 'Terang', icon: sun },
				{ value: 'dark', label: 'Gelap', icon: moon },
				{ value: 'system', label: 'Sistem', icon: monitor }
			]
		},
		{
			label: 'Perangkat',
			options: [
				{ value: 'desktop', label: 'Desktop', icon: monitor },
				{ value: 'phone', label: 'Ponsel', icon: phone },
				{ value: 'tablet', label: 'Tablet', icon: tablet }
			]
		},
		{
			label: 'Warna',
			options: [
				{ value: 'biru', label: 'Biru', icon: biru },
				{ value: 'hijau', label: 'Hijau', icon: hijau, disabled: true },
				{ value: 'merah', label: 'Merah', icon: merah }
			]
		}
	];
	const sizes = [
		['sm', 36],
		['md', 46],
		['lg', 56]
	] as const;
	const states = ['Default', 'Selected', 'Disabled', 'Error', 'Disabled option', 'Empty'] as const;
	const prompt = $derived(
		[
			'## Star 9 UI — Select (Svelte 5)',
			'Gunakan Select untuk memilih satu nilai. Hubungkan label dengan id dan simpan nilai dengan bind:value.',
			'Tinggi kontrol dan opsi di desktop masing-masing 36/32 px untuk sm, 46/32 px untuk md (default), dan 56/48 px untuk lg. Di layar hingga 40rem, tinggi opsi sm dan md menjadi 44 px. Gunakan disabled untuk seluruh kontrol atau disabled: true pada opsi tertentu. Opsi nonaktif dilewati saat navigasi keyboard.',
			'Properti icon menerima snippet Svelte yang tampil di sebelah label opsi dan nilai terpilih. Tetap isi label teks untuk pembaca layar.',
			'Untuk validasi, pasang aria-invalid="true" dan hubungkan pesan melalui aria-describedby. Untuk daftar kosong, gunakan options={[]} dan properti empty.',
			'```svelte\n' + code + '\n```',
			'```bash\nnpx shadcn@latest add https://star9.nuwaira.id/r/select.json\n```'
		].join('\n\n')
	);
</script>

{#snippet biru()}<svg viewBox="0 0 16 16">
		<circle cx="8" cy="8" r="6" fill="#2563eb" />
	</svg>{/snippet}
{#snippet hijau()}<svg viewBox="0 0 16 16">
		<circle cx="8" cy="8" r="6" fill="#16805c" />
	</svg>{/snippet}
{#snippet merah()}<svg viewBox="0 0 16 16">
		<circle cx="8" cy="8" r="6" fill="#dc3535" />
	</svg>{/snippet}

{#snippet sun()}<GuideIcon
		path="M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"
	/>{/snippet}
{#snippet moon()}<GuideIcon path="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z" />{/snippet}
{#snippet monitor()}<GuideIcon
		path="M4 4h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM12 17v4m-4 0h8"
	/>{/snippet}
{#snippet phone()}<GuideIcon
		path="M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2Zm3 17h2"
	/>{/snippet}
{#snippet tablet()}<GuideIcon
		path="M6 2h12q2 0 2 2v16q0 2-2 2H6q-2 0-2-2V4q0-2 2-2Zm6 17h.01"
	/>{/snippet}

<section id="pratinjau" aria-label="Pratinjau">
	<div class="header">
		<h2 id="select-state">State</h2>
		<CopyButton text={prompt} label="Copy for AI" size="sm" enhanced>
			{#snippet icon()}
				<GuideIcon
					path="M8 8V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2M6 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"
					size={16}
				/>
			{/snippet}
		</CopyButton>
	</div>
	<div class="examples" role="group" aria-labelledby="select-state">
		{#each states as state (state)}
			<div>
				{#if state === 'Error'}
					<Select
						{options}
						aria-label="Error"
						placeholder="Pilih warna"
						bind:value={validatedValue}
						aria-invalid={!validatedValue}
						aria-describedby={validatedValue ? undefined : 'select-error'}
					/>
				{:else}
					<Select
						aria-label={state}
						options={state === 'Disabled option' ? limited : state === 'Empty' ? [] : options}
						value={state === 'Selected' || state === 'Disabled' ? 'biru' : ''}
						disabled={state === 'Disabled'}
						placeholder="Pilih warna"
						empty="Belum ada warna"
					/>
				{/if}
				<span>{state}</span>
				{#if state === 'Error' && !validatedValue}<p id="select-error" class="nu-error">
						Pilih satu warna.
					</p>
				{:else if state === 'Disabled option'}<p class="nu-hint">Hijau tidak tersedia.</p>{/if}
			</div>
		{/each}
	</div>
	<h2 id="select-icon">Icon</h2>
	<div class="examples" role="group" aria-labelledby="select-icon">
		{#each iconExamples as example (example.label)}
			<div>
				<Select
					aria-label={example.label}
					options={example.options}
					value={example.options[0].value}
				/>
				<span>{example.label}</span>
			</div>
		{/each}
	</div>
	<h2 id="select-size">Size</h2>
	<div class="examples sizes" role="group" aria-labelledby="select-size">
		{#each sizes as [size, height] (size)}
			<div>
				<Select {size} {options} aria-label={'Ukuran ' + size} placeholder="Pilih warna" />
				<span>{size} · {height} px</span>
			</div>
		{/each}
	</div>
</section>

<style>
	section {
		container-type: inline-size;
		--nu-select-width: 100%;
		border: 1px solid var(--line);
		border-radius: 4px;
		background: #f8f8f8;
		padding: 12px 24px 24px;
	}
	.header {
		display: flex;
		align-items: center;
		gap: 12px;
		justify-content: space-between;
		margin-right: -12px;
		flex-wrap: wrap;
	}
	section#pratinjau h2 {
		font: 600 14px/20px var(--nu-font-sans);
		letter-spacing: normal;
	}
	.examples {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 12px;
		margin-top: 8px;
	}
	.examples > div {
		min-width: 0;
	}
	.sizes {
		align-items: end;
	}
	.examples + h2 {
		margin-top: 24px;
	}
	span {
		display: block;
		color: var(--soft);
		font: 400 12px/16px var(--nu-font-mono);
		margin-top: var(--description-spacing, 4px);
	}
	p {
		margin-top: var(--description-spacing, 4px);
	}
	@media (max-width: 740px) {
		section {
			padding-inline: 16px;
		}
		.header {
			margin-right: -4px;
		}
	}
	@container (max-width: 570px) {
		.examples {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@container (max-width: 380px) {
		.examples {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
