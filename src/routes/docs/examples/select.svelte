<script lang="ts">
	import Select from '#lib/components/Select.svelte';

	const options = [
		{ value: 'surat', label: 'Persuratan' },
		{ value: 'pengurus', label: 'Kepengurusan' },
		{ value: 'kegiatan', label: 'Kegiatan' }
	];

	let application = $state('');
</script>

<div class="nu-field">
	<label class="nu-label" for="select-aplikasi">Aplikasi</label>
	<Select
		id="select-aplikasi"
		name="aplikasi"
		{options}
		bind:value={application}
		placeholder="Pilih aplikasi"
	/>
</div>
