<script lang="ts">
	import Avatar from '#lib/components/Avatar.svelte';
	import Logo from '#lib/components/Logo.svelte';
	import GuideIcon from '../../GuideIcon.svelte';
	import { categoryIcons } from '../../icons/navigation';
	let { name, category }: { name: string; category: string } = $props();
	const symbols: Record<string, string> = {
		'grid-texture': 'M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18',
		'dots-texture':
			'M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M5 19h.01M12 19h.01M19 19h.01',
		'honeycomb-texture': 'M2 12l5-8h10l5 8-5 8H7z',
		'diamond-texture': 'M12 2l10 10-10 10L2 12z',
		'star-texture': 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
		dropdown: 'M3 4h18v6H3zM15 6l2 2 2-2M5 14h14M5 18h10',
		tooltip: 'M3 4h18v12h-6l-3 4-3-4H3zM7 10h10',
		dialog: 'M3 4h18v16H3zM7 8h7M7 11h10m-4 5h4',
		form: 'M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h3',
		'date-picker': 'M4 5h16v16H4ZM8 3v4M16 3v4M4 10h16M9 15l2 2 4-4',
		combobox: 'M3 5h18v14H3zM7 12h4m3-1 2 2 2-2',
		'input-group': 'M2 6h20v12H2zM10 6v12M4 12h4m-2-2v4m7 0v4',
		choice: 'M3 3h18v18H3zM7 12l3 3 7-7',
		switch: 'M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6ZM16 9a3 3 0 1 1 0 6 3 3 0 1 1 0-6',
		range: 'M2 12h10m6 0h4M12 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
		file: 'M5 3h9l5 5v13H5ZM14 3v6h5M12 18v-6m-3 3 3-3 3 3',
		avatar:
			'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM6 19a6 6 0 0 1 12 0',
		badge: 'M4 7h16v10H4zM8 12h8',
		'empty-state': 'M3 13l4-9h10l4 9v7H3ZM3 13h6l1 3h4l1-3h6',
		card: 'M3 4h18v16H3zM3 9h18M7 14h5',
		'hero-section': 'M2 4h20v16H2zM5 8h5M5 11h3M5 15h4M13 8h6v8h-6z',
		'page-header': 'M3 5h18M3 10h10M3 15h6',
		table: 'M3 4h18v16H3zM3 9h18M3 14h18M9 4v16',
		navbar: 'M3 4h18v16H3zM3 10h18M6 7h2m5 0h1m2 0h2',
		nav: 'M3 4h18v16H3zM11 4v16M6 9h2m-2 4h2'
	};
	const icon = $derived(symbols[name] ?? categoryIcons[category]);
	const fields: Record<string, string> = {
		field: 'nama@contoh.id',
		combobox: 'Bandung',
		'input-group': '812 3456 7890',
		'date-picker': '17  /  01  /  2003',
		file: 'Dokumen.pdf'
	};
</script>

<div class="mini">
	{#if fields[name]}
		<div class="field">
			{#if name === 'date-picker'}<GuideIcon path="M4 5h16v16H4ZM8 3v4M16 3v4M4 10h16" />
			{:else if name === 'input-group'}<b>+62</b>
			{:else if name === 'file'}<GuideIcon path="M5 3h9l5 5v13H5ZM14 3v6h5" />
			{/if}
			{fields[name]}
			{#if name === 'combobox' || name === 'date-picker'}<span class="ml-auto">
					<GuideIcon path="m6 9 6 6 6-6" />
				</span>{/if}
		</div>
	{:else if name === 'hero-section'}
		<svg viewBox="0 0 270 96" fill="currentColor" class="hero-art" aria-hidden="true">
			<rect x="8" y="8" width="32" height="4" rx="2" />
			<path fill="var(--nu-ink)" d="M8 21h100v7H8zm0 11h77v7H8z" />
			<path fill="var(--nu-line-strong)" d="M8 48h103v4H8zm0 8h84v4H8z" />
			<rect x="8" y="70" width="54" height="17" rx="3" />
			<path stroke="white" stroke-width="2" d="M22 78.5h26" />
			<rect x="132" width="138" height="96" fill="var(--nu-brand-50)" rx="3" />
			<circle cx="228" cy="26" r="12" fill="var(--nu-brand-300)" />
			<path d="M132 85l45-49 54 60h-99z" fill="var(--nu-brand-400)" />
			<path d="M169 96l58-46 43 36v10z" />
		</svg>
	{:else if name === 'avatar'}
		<div class="nu-avatar-group">
			<Avatar name="Raka Putra" src="/avatars/raka.webp" size="lg" decorative /><Avatar
				name="Ayu Lestari"
				src="/avatars/ayu.webp"
				tone="purple"
				size="lg"
				decorative
			/><Avatar name="Dimas Ali" src="/avatars/dimas.webp" size="lg" status="online" decorative />
		</div>
	{:else if name === 'badge'}
		<b>Aktif</b><b class="wait">Menunggu</b><b class="info">Baru</b>
	{:else if name === 'alert'}
		<div class="field success">
			<GuideIcon path="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7" />Perubahan disimpan
		</div>
	{:else if name === 'logo'}
		<Logo color="green" size={52} />
	{:else if name === 'switch' || name === 'choice'}
		<span class="toggle" class:choice={name === 'choice'}>
			{#if name === 'choice'}<GuideIcon path="m4 12 5 5L20 6" />{/if}
		</span>
		Notifikasi email
	{:else if name === 'range'}
		<div class="range"></div>
		60%
	{:else if name === 'dropdown'}
		<b>Sumber daya</b><GuideIcon path="m6 9 6 6 6-6" />
	{:else if name === 'tooltip'}
		<div class="grid justify-items-center gap-3">
			<div class="relative rounded bg-neutral-900 px-3 py-2 text-sm text-white">
				Salin tautan
				<span class="absolute -bottom-1 left-1/2 size-2 -translate-x-1/2 rotate-45 bg-neutral-900"
				></span>
			</div>
			<div class="rounded border border-(--nu-line) bg-white p-2">
				<GuideIcon path="M8 8V4h12v12h-4M4 8h12v12H4z" />
			</div>
		</div>
	{:else if name === 'breadcrumbs'}
		<GuideIcon path="M3 10 12 3l9 7v11h-7v-7h-4v7H3z" />
		<GuideIcon path="m9 6 6 6-6 6" /> Komponen <GuideIcon path="m9 6 6 6-6 6" />
		<strong>Button</strong>
	{:else if name === 'navbar'}
		<Logo color="green" wordmark={false} size={20} /> <b>Beranda</b> Artikel <span>Agenda</span>
	{:else if name === 'nav'}
		<b>Profil</b> Pesan <span>Pengaturan</span>
	{:else if name === 'dialog' || name === 'form' || name === 'card' || name === 'page-header' || name === 'table'}
		<div class="sheet" class:table-art={name === 'table'}>
			<strong>
				{name === 'dialog'
					? 'Simpan perubahan?'
					: name === 'form'
						? 'Nama lengkap'
						: name === 'table'
							? 'Nama'
							: 'Profil pengguna'}
			</strong>
			{#if name === 'table'}<strong>Status</strong>{/if}
			<span class:box={name === 'form'}></span>
			{#if name === 'dialog'}<div class="actions"><b>Batal</b><b>Simpan</b></div>
			{:else if name === 'table'}<b>Aktif</b>
			{:else if name === 'page-header'}<b>Edit profil</b>
			{:else}<span class="short"></span>{/if}
		</div>
	{:else}
		<GuideIcon path={icon} size={42} />
		{category === 'Texture'
			? name[0].toUpperCase() + name.slice(1, -8) + ' Texture'
			: name === 'empty-state'
				? 'Belum ada data'
				: name === 'illustration'
					? 'Ilustrasi'
					: category}
	{/if}
</div>
<div class="compact">
	{#if name === 'logo'}<Logo wordmark={false} color="green" size={36} />{:else}<GuideIcon
			path={icon}
			size={34}
		/>{/if}
</div>

<style>
	.compact {
		display: none;
	}
	.hero-art {
		color: var(--green);
		width: 100%;
		max-height: 114px;
	}
	.mini {
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 6px;
		font-weight: 500;
		font-size: 16px;
		letter-spacing: -0.02em;
		color: #172b22;
	}
	.field,
	b,
	.actions {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.field {
		width: 100%;
		border: 1px solid var(--green);
		padding: 11px 14px;
		border-radius: 4px;
	}
	b,
	.success {
		color: var(--green);
		background: #e4f6ec;
		border-radius: 4px;
		font-weight: 600;
	}
	b {
		padding: 5px 12px;
		font-size: 14px;
	}
	.wait {
		background: #fff3de;
		color: #9f5712;
	}
	.info {
		background: #e6f0ff;
		color: #2861a9;
	}
	.toggle {
		width: 42px;
		height: 24px;
		background: var(--green);
		border-radius: var(--nu-radius-control, 4px);
		padding: 3px;
		color: white;
	}
	.toggle:not(.choice)::after {
		display: block;
		content: '';
		width: 18px;
		height: 18px;
		margin-left: auto;
		background: white;
		border-radius: 50%;
	}
	.choice {
		border-radius: 4px;
		width: 24px;
	}
	.range {
		width: 76%;
		height: 6px;
		background: linear-gradient(to right, var(--green) 60%, #dbe9e0 60%);
		border-radius: 4px;
	}
	.range::after {
		display: block;
		content: '';
		width: 18px;
		height: 18px;
		background: var(--green);
		border-radius: 50%;
		margin: -6px 0 0 56%;
	}
	.sheet {
		width: 100%;
		display: grid;
		gap: 12px;
		padding: 8px;
		align-items: center;
	}
	.sheet span {
		height: 8px;
		border-radius: 4px;
		background: #dce8e2;
	}
	.sheet .short {
		width: 60%;
	}
	.sheet .box {
		height: 34px;
		background: white;
		border: 1px solid var(--green);
	}
	.actions,
	.sheet > b {
		justify-self: end;
	}
	.actions b:last-child {
		background: var(--green);
		color: white;
	}
	.table-art {
		grid-template-columns: 1fr auto;
		column-gap: 20%;
	}
	@media (max-width: 1100px) {
		.mini {
			font-size: 14px;
			gap: 6px;
			padding: 0;
		}
		b {
			padding: 4px 6px;
			font-size: 12px;
		}
	}
	@media (max-width: 740px) {
		.mini {
			display: none;
		}
		.compact {
			display: block;
			color: var(--green);
			padding: 6px 0;
		}
	}
</style>
