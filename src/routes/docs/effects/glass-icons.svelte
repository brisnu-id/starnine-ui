<script lang="ts">
	import GlassIcons, { type GlassIconsItem } from '#lib/effects/GlassIcons.svelte';

	const items: GlassIconsItem[] = [
		{ icon: berkas, color: 'brand', label: 'Berkas' },
		{ icon: panduan, color: 'green', label: 'Panduan' },
		{ icon: pesan, color: 'purple', label: 'Pesan' },
		{ icon: laporan, color: 'graphite', label: 'Laporan' },
		{ icon: cuaca, color: 'teal', label: 'Cuaca' },
		{ icon: statistik, color: 'silver', label: 'Statistik' }
	];
</script>

{#snippet berkas()}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
		<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
	</svg>
{/snippet}
{#snippet panduan()}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
		<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11" />
	</svg>
{/snippet}
{#snippet pesan()}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
		<path d="M4 5h16v11H9l-5 4z" />
	</svg>
{/snippet}
{#snippet laporan()}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
		<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7" />
	</svg>
{/snippet}
{#snippet cuaca()}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
		<path d="M7 18a4 4 0 0 1-.5-7.97A6 6 0 0 1 18 9.5 4.25 4.25 0 0 1 17.5 18z" />
	</svg>
{/snippet}
{#snippet statistik()}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
		<path d="M4 20h16M7 16v-4M12 16V6M17 16v-7" />
	</svg>
{/snippet}

<div style="box-sizing: border-box; width: 100%; padding: 72px 64px 96px; background: #0a0a0a;">
	<GlassIcons {items} labels="hover" />
</div>
