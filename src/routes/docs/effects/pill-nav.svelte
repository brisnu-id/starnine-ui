<script lang="ts">
	import PillNav from '#lib/effects/PillNav.svelte';

	const items = [
		{ label: 'Beranda', href: '#beranda' },
		{ label: 'Layanan', href: '#layanan' },
		{ label: 'Laporan', href: '#laporan' },
		{ label: 'Bantuan', href: '#bantuan' }
	];
</script>

<div
	style="display: grid; place-items: center; width: 100%; height: 320px; padding: 0 24px; box-sizing: border-box; background: var(--nu-stone, #f4f4f4);"
>
	<PillNav
		logo="/effects/demo/nu-mark.svg"
		logoAlt="Starnine UI"
		{items}
		defaultActiveIndex={0}
		onItemClick={(_item, _index, event: MouseEvent) => event.preventDefault()}
	/>
</div>
