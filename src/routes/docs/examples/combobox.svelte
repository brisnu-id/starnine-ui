<script lang="ts">
	import Combobox from '#lib/components/Combobox.svelte';
	import Field from '#lib/components/Field.svelte';

	const islands: Record<string, string[]> = {
		Sumatera: ['Aceh', 'Sumatera Utara', 'Sumatera Barat', 'Riau', 'Sumatera Selatan', 'Lampung'],
		Jawa: ['DKI Jakarta', 'Jawa Barat', 'Jawa Tengah', 'DI Yogyakarta', 'Jawa Timur', 'Banten'],
		'Bali dan Nusa Tenggara': ['Bali', 'Nusa Tenggara Barat', 'Nusa Tenggara Timur'],
		Kalimantan: ['Kalimantan Barat', 'Kalimantan Selatan', 'Kalimantan Timur'],
		Sulawesi: ['Sulawesi Selatan', 'Sulawesi Tengah', 'Gorontalo'],
		Papua: ['Papua', 'Papua Barat']
	};
	const regions = Object.entries(islands).flatMap(([group, names]) =>
		names.map((name) => ({
			value: name.toLowerCase().replaceAll(' ', '-'),
			label: `PWNU ${name}`,
			group
		}))
	);

	let region = $state('jawa-timur');
</script>

<div class="grid gap-4 sm:grid-cols-2">
	<Field label="Wilayah" hint="Buka, lalu ketik untuk mencari.">
		{#snippet children(control)}
			<Combobox options={regions} bind:value={region} name="wilayah" {...control} />
		{/snippet}
	</Field>
	<Field label="Wilayah tujuan">
		{#snippet children(control)}
			<Combobox options={regions} placeholder="Pilih wilayah" search="Cari wilayah…" {...control} />
		{/snippet}
	</Field>
</div>
