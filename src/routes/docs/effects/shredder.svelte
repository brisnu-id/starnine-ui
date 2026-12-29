<script lang="ts">
	import Shredder from '#lib/effects/Shredder.svelte';

	interface Doc {
		id: number;
		title: string;
		meta: string;
		size: string;
		image: string;
	}

	let docs = $state<Doc[]>([
		{ id: 1, title: 'Laporan kegiatan Maret', meta: 'Diubah kemarin', size: '4,1 MB', image: '/effects/demo/cs1.webp' },
		{ id: 2, title: 'Rekap data layanan', meta: 'Diubah 2 hari lalu', size: '2,8 MB', image: '/effects/demo/cs2.webp' },
		{ id: 3, title: 'Arsip surat masuk', meta: 'Diubah minggu lalu', size: '6,3 MB', image: '/effects/demo/cs3.webp' },
		{ id: 4, title: 'Dokumentasi lapangan', meta: 'Diubah 12 Maret', size: '3,5 MB', image: '/effects/demo/day-landscape.webp' }
	]);
</script>

{#snippet row(doc: Doc)}
	<div
		style="display: flex; align-items: center; gap: 12px; padding: 6px 14px 6px 6px; border-radius: var(--nu-radius-control, 4px); background: #f4f4f4; box-sizing: border-box;"
	>
		<img
			src={doc.image}
			alt=""
			draggable="false"
			style="width: 48px; height: 48px; border-radius: var(--nu-radius-control, 4px); object-fit: cover; flex: none; display: block;"
		/>
		<div style="display: grid; gap: 4px; min-width: 0; flex: 1; text-align: left;">
			<span style="font-size: 14px; font-weight: 500; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">{doc.title}</span>
			<span style="font-size: 12px; line-height: 1.2; opacity: 0.5;">{doc.meta}</span>
		</div>
		<span style="font-size: 12px; opacity: 0.45; flex: none;">{doc.size}</span>
	</div>
{/snippet}

<div style="display: grid; justify-items: center; padding: 8px 16px;">
	<Shredder items={docs} renderItem={row} height={420} fallHeight={120} loop onReorder={(next) => (docs = next)} />
</div>
