<script lang="ts">
	import GooeyNav from '#lib/effects/GooeyNav.svelte';

	const items = [
		{ label: 'Beranda', href: '#' },
		{ label: 'Layanan', href: '#' },
		{ label: 'Laporan', href: '#' },
		{ label: 'Bantuan', href: '#' }
	];
</script>

<!-- the goo can fly up to 72px outside the bar, so leave room around it -->
<div style="display: grid; place-items: center; padding: 96px 24px;">
	<GooeyNav {items} theme="light" />
</div>
