<script lang="ts">
	import Logo from '#lib/components/Logo.svelte';
	import Navbar from '#lib/components/Navbar.svelte';

	const items = [
		{ label: 'Beranda', href: '/' },
		{ label: 'Komponen', href: '/docs/components' },
		{
			label: 'Lainnya',
			items: [
				{ label: 'Spasi', href: '/docs/spacing' },
				{ label: 'Pedoman brand', href: '/brand' }
			]
		}
	];
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Standalone Svelte example for the registry. -->
<Navbar {items} current="/docs/components">
	{#snippet brand()}<a href="/" aria-label="Starnine UI"><Logo color="green" /></a>{/snippet}
	{#snippet actions()}<a class="nu-btn nu-btn-primary nu-btn-sm" href="/docs">Panduan</a>{/snippet}
</Navbar>
