<script lang="ts">
	import Dock, { type DockItemData } from '#lib/effects/Dock.svelte';

	let dibuka = $state('Beranda');

	const items: DockItemData[] = [
		{
			icon: beranda,
			label: 'Beranda',
			active: true,
			onClick: () => (dibuka = 'Beranda'),
			menu: [
				{ label: 'Jendela baru', onClick: () => (dibuka = 'Jendela baru') },
				{ separator: true },
				{
					label: 'Opsi',
					items: [{ label: 'Buka saat masuk', checked: true }, { label: 'Tampilkan di folder' }]
				},
				{ separator: true },
				{ label: 'Keluar' }
			]
		},
		{ icon: layanan, label: 'Layanan', onClick: () => (dibuka = 'Layanan') },
		{ icon: pesan, label: 'Pesan', badge: 3, active: true, onClick: () => (dibuka = 'Pesan') },
		{ icon: laporan, label: 'Laporan', onClick: () => (dibuka = 'Laporan') },
		{ separator: true },
		{ icon: pengaturan, label: 'Pengaturan', onClick: () => (dibuka = 'Pengaturan') }
	];
</script>

{#snippet beranda()}
	<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
		<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />
	</svg>
{/snippet}
{#snippet layanan()}
	<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
		<path d="M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v5H4zM13 14h7v5h-7z" />
	</svg>
{/snippet}
{#snippet pesan()}
	<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
		<path d="M4 5h16v11H9l-5 4z" />
	</svg>
{/snippet}
{#snippet laporan()}
	<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
		<path d="M4 20h16M7 16v-4M12 16V6M17 16v-7" />
	</svg>
{/snippet}
{#snippet pengaturan()}
	<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
		<path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
		<circle cx="16" cy="7" r="2" />
		<circle cx="8" cy="17" r="2" />
	</svg>
{/snippet}

<div
	style="position: relative; width: 100%; height: 360px; background: #0a0a0a url('/effects/demo/day-landscape.webp') center / cover;"
>
	<p style="margin: 0; padding: 20px 24px; color: #ffffff; font-size: 14px;">Dibuka: {dibuka}</p>
	<Dock {items} />
</div>
