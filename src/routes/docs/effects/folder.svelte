<script lang="ts">
	import Folder from '#lib/effects/Folder.svelte';

	const items = [
		{ title: 'Pagi', image: '/effects/demo/day-sky.webp', alt: 'Langit siang yang cerah' },
		{ title: 'Ladang', image: '/effects/demo/day-landscape.webp', alt: 'Ladang bunga kuning' },
		{ title: 'Senja', image: '/effects/demo/night-sky.webp', alt: 'Langit senja' }
	];
</script>

<div style="display: grid; place-items: center; padding: 88px 24px 56px;">
	<Folder {items} label="Foto liburan" theme="light" intro={false} />
</div>
