<script lang="ts">
	import Combobox from '#lib/components/Combobox.svelte';
	import Field from '#lib/components/Field.svelte';

	const regions = [
		'Aceh',
		'Sumatera Utara',
		'Sumatera Barat',
		'Riau',
		'Jambi',
		'Sumatera Selatan',
		'Lampung',
		'DKI Jakarta',
		'Jawa Barat',
		'Jawa Tengah',
		'DI Yogyakarta',
		'Jawa Timur',
		'Banten',
		'Bali',
		'Nusa Tenggara Barat',
		'Kalimantan Barat',
		'Kalimantan Selatan',
		'Sulawesi Selatan',
		'Papua'
	].map((name) => ({ value: name.toLowerCase().replaceAll(' ', '-'), label: `PWNU ${name}` }));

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
