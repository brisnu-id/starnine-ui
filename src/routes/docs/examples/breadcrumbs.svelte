<script lang="ts">
	import Breadcrumbs from '#lib/components/Breadcrumbs.svelte';

	const home = { label: 'Beranda', href: '/' };
	const docs = { label: 'Dokumentasi', href: '/docs' };
	const components = { label: 'Komponen', href: '/docs/components' };

	const examples = [
		{ label: 'Standar', items: [docs, components, { label: 'Breadcrumbs' }] },
		{ label: 'Ikon beranda', homeIcon: true, items: [home, docs, { label: 'Spasi' }] },
		{
			label: 'Garis miring',
			separator: 'slash',
			items: [home, { label: 'Pedoman brand', href: '/brand' }, { label: 'Tipografi' }]
		},
		{
			label: 'Titik dan kategori tanpa tautan',
			separator: 'dot',
			items: [components, { label: 'Isian' }, { label: 'Date Picker' }]
		},
		{
			label: 'Jalur panjang yang bisa diringkas',
			collapsible: true,
			items: [home, docs, components, { label: 'Texture' }, { label: 'Star Texture' }]
		}
	] as const;
</script>

<div class="grid w-full divide-y divide-(--nu-line)">
	{#each examples as example (example.label)}
		<div class="grid gap-2 py-5 first:pt-0 last:pb-0">
			<h3 class="text-xs font-medium text-(--nu-muted)">{example.label}</h3>
			<Breadcrumbs {...example} />
		</div>
	{/each}
</div>
