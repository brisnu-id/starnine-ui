<script lang="ts">
	import Dropdown from '#lib/components/Dropdown.svelte';
</script>

<Dropdown
	label="Sumber daya"
	items={[
		{ label: 'Panduan', href: '/docs' },
		{ label: 'Komponen', href: '/docs/components' },
		{ label: 'Spasi', href: '/docs/spacing' },
		{ label: 'Pedoman brand', href: '/brand' }
	]}
/>
