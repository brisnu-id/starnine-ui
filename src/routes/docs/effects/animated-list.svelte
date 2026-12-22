<script lang="ts">
	import AnimatedList from '#lib/effects/AnimatedList.svelte';

	const items = [
		{ image: '/effects/demo/day-landscape.webp', title: 'Padang pagi', description: 'Survei lahan', meta: '3:42' },
		{ image: '/effects/demo/night-landscape.webp', title: 'Bulan terbit', description: 'Patroli malam', meta: '4:05' },
		{ image: '/effects/demo/day-portrait.webp', title: 'Dermaga', description: 'Inspeksi pelabuhan', meta: '3:18' },
		{ image: '/effects/demo/night-portrait.webp', title: 'Lampu menyala', description: 'Penerangan jalan', meta: '5:01' },
		{ image: '/effects/demo/day-sky.webp', title: 'Langit cerah', description: 'Prakiraan cuaca', meta: '2:57' },
		{ image: '/effects/demo/night-sky.webp', title: 'Bintang malam', description: 'Pemantauan udara', meta: '4:20' }
	];

	let chosen = $state('');
</script>

<div style="display: grid; justify-items: center; gap: 16px; padding: 24px;">
	<AnimatedList
		{items}
		theme="light"
		maxHeight={380}
		radius={16}
		onItemSelect={(item) => typeof item === 'object' && (chosen = String(item.title))}
	/>
	<p class="nu-page-description" style="margin: 0;">
		{chosen ? `Dipilih: ${chosen}` : 'Klik baris atau gunakan tombol panah.'}
	</p>
</div>
