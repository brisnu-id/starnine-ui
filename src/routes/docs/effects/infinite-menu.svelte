<script lang="ts">
	import InfiniteMenu, { type InfiniteMenuItem } from '#lib/effects/InfiniteMenu.svelte';

	const items: InfiniteMenuItem[] = [
		{ image: '/effects/demo/day-sky.webp', title: 'Langit senja', description: 'Awan tipis di atas kota saat matahari turun.' },
		{ image: '/effects/demo/night-sky.webp', title: 'Malam berawan', description: 'Langit gelap menjelang hujan.' },
		{ image: '/effects/demo/day-landscape.webp', title: 'Ladang kuning', description: 'Hamparan bunga di bawah langit biru.' },
		{ image: '/effects/demo/night-landscape.webp', title: 'Ladang berbulan', description: 'Satu tiang listrik di bawah bulan purnama.' },
		{ image: '/effects/demo/day-portrait.webp', title: 'Dermaga pagi', description: 'Beton dan air terbuka di bawah langit cerah.' },
		{ image: '/effects/demo/night-portrait.webp', title: 'Dermaga senja', description: 'Lampu dermaga menyala di langit ungu.' }
	];
	let dibuka = $state('');
</script>

<div style="position: relative; width: 100%; height: 420px; background: #0a0a0a;">
	<InfiniteMenu {items} count={96} onItemClick={(item) => (dibuka = item.title ?? '')} />
	{#if dibuka}
		<p style="position: absolute; top: 16px; left: 16px; margin: 0; color: #fff; font-size: 13px;" aria-live="polite">
			Dibuka: {dibuka}
		</p>
	{/if}
</div>
