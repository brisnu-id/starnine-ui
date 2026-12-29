<script lang="ts">
	import Dropdown from '#lib/components/Dropdown.svelte';

	const links = [
		{ label: 'Panduan', href: '/docs' },
		{ label: 'Komponen', href: '/docs/components' },
		{ label: 'Spasi', href: '/docs/spacing' },
		{ label: 'Pedoman brand', href: '/brand' }
	];
	const variants = [
		['primary', 'Panduan', links.slice(0, 3)],
		['accent', 'Desain', links.slice(2)],
		['outline', 'Sumber daya', links],
		['ghost', 'Lainnya', links.slice(1)]
	] as const;
	const sizes = ['sm', 'md', 'lg'] as const;
	let pinned = $state(false);
	let archived = $state(false);
</script>

<div class="grid w-full gap-6">
	<div role="group" aria-label="Variant" class="flex flex-wrap items-end gap-3">
		{#each variants as [variant, label, items] (variant)}
			<div class="grid justify-items-center gap-1">
				<Dropdown {variant} {label} {items} />
				<span class="font-mono text-xs text-(--nu-muted)">{variant}</span>
			</div>
		{/each}
	</div>

	<div>
		<h2 class="mb-2 text-sm font-semibold">State</h2>
		<div role="group" aria-label="State" class="flex flex-wrap items-end gap-3">
			<div class="grid justify-items-center gap-1">
				<Dropdown
					label="Dokumentasi"
					current="/docs/components/dropdown"
					items={[
						{ label: 'Button', href: '/docs/components/button' },
						{ label: 'Dropdown', href: '/docs/components/dropdown' },
						{ label: 'Select', href: '/docs/components/select' }
					]}
				/>
				<span class="font-mono text-xs text-(--nu-muted)">Halaman aktif</span>
			</div>
			<div class="grid justify-items-center gap-1">
				<Dropdown
					label="Katalog"
					items={[links[1], { label: 'Template', disabled: true }, links[2]]}
				/>
				<span class="font-mono text-xs text-(--nu-muted)">Opsi nonaktif</span>
			</div>
			<div class="grid justify-items-center gap-1">
				<Dropdown label="Ekspor" disabled items={[{ label: 'PDF' }, { label: 'CSV' }]} />
				<span class="font-mono text-xs text-(--nu-muted)">Nonaktif</span>
			</div>
		</div>
	</div>

	<div>
		<h2 class="mb-2 text-sm font-semibold">Size</h2>
		<div role="group" aria-label="Size" class="flex flex-wrap items-end gap-3">
			{#each sizes as size (size)}
				<div class="grid justify-items-center gap-1">
					<Dropdown label="Menu" {size} items={links} />
					<span class="font-mono text-xs text-(--nu-muted)">{size}</span>
				</div>
			{/each}
		</div>
	</div>

	<div>
		<h2 class="mb-2 text-sm font-semibold">Aksi dokumen</h2>
		<div class="nu-card flex items-center gap-3 p-3">
			<svg
				width="22"
				height="22"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.6"
				stroke-linejoin="round"
				class="shrink-0 text-(--nu-brand-800)"
				aria-hidden="true"
			>
				<path d="M5 2h9l5 5v15H5zM14 2v6h5M8 12h8m-8 4h6" />
			</svg>
			<div class="min-w-0 flex-1">
				<p class="text-sm font-medium wrap-anywhere">Laporan bulanan.pdf</p>
				<p role="status" class="text-xs text-(--nu-muted)">
					{archived ? 'Diarsipkan' : pinned ? 'Disematkan' : 'Aktif'}
				</p>
			</div>
			<Dropdown
				label="Aksi dokumen"
				iconOnly
				size="sm"
				align="end"
				items={[
					{
						label: pinned ? 'Lepas sematan' : 'Sematkan',
						disabled: archived,
						onSelect: () => (pinned = !pinned)
					},
					{ label: archived ? 'Pulihkan' : 'Arsipkan', onSelect: () => (archived = !archived) }
				]}
			/>
		</div>
	</div>
</div>
