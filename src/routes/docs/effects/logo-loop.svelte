<script lang="ts">
	import LogoLoop, { type LogoItem } from '#lib/effects/LogoLoop.svelte';

	const logos: LogoItem[] = [
		{ node: health, title: 'Kesehatan', hoverColor: '#19b378' },
		{ node: school, title: 'Pendidikan', hoverColor: '#19b378' },
		{ node: transit, title: 'Transportasi', hoverColor: '#19b378' },
		{ node: permit, title: 'Perizinan', hoverColor: '#19b378' },
		{ node: finance, title: 'Keuangan', hoverColor: '#19b378' },
		{ node: residents, title: 'Kependudukan', hoverColor: '#19b378' }
	];
	const svg = {
		width: '1em',
		height: '1em',
		viewBox: '0 0 24 24',
		fill: 'none',
		stroke: 'currentColor',
		'stroke-width': 1.75,
		'stroke-linecap': 'round' as const,
		'stroke-linejoin': 'round' as const
	};
</script>

{#snippet health()}<svg {...svg}><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" /></svg>{/snippet}
{#snippet school()}<svg {...svg}><path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3Zm18 0h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7Z" /></svg>{/snippet}
{#snippet transit()}<svg {...svg}><rect x="5" y="3" width="14" height="14" rx="2" /><path d="M5 11h14M8 17v3m8-3v3" /></svg>{/snippet}
{#snippet permit()}<svg {...svg}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Zm0 0v5h5M9 14l2 2 4-4" /></svg>{/snippet}
{#snippet finance()}<svg {...svg}><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18m-5 4.5h2" /></svg>{/snippet}
{#snippet residents()}<svg {...svg}><circle cx="9" cy="8" r="3.5" /><path d="M3 20a6 6 0 0 1 12 0M16 4.5a3.5 3.5 0 0 1 0 7m2 2.5c2 .6 3 2.8 3 6" /></svg>{/snippet}

<div style="display: grid; align-content: center; gap: 32px; width: 100%; height: 300px;">
	<LogoLoop {logos} labels="inline" logoHeight={28} gap={48} speed={60} ariaLabel="Layanan terhubung" />
	<LogoLoop {logos} direction="right" focus={0.5} muted={0.6} labels="hover" logoHeight={32} gap={40} speed={40} />
</div>
