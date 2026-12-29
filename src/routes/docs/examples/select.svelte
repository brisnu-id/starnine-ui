<script lang="ts">
	import Select from '#lib/components/Select.svelte';

	const options = [
		{ value: 'biru', icon: biru, label: 'Biru' },
		{ value: 'hijau', icon: hijau, label: 'Hijau', disabled: true },
		{ value: 'merah', icon: merah, label: 'Merah' }
	];

	let color = $state('');
</script>

{#snippet biru()}<svg viewBox="0 0 16 16">
		<circle cx="8" cy="8" r="6" fill="#2563eb" />
	</svg>{/snippet}
{#snippet hijau()}<svg viewBox="0 0 16 16">
		<circle cx="8" cy="8" r="6" fill="#16805c" />
	</svg>{/snippet}
{#snippet merah()}<svg viewBox="0 0 16 16">
		<circle cx="8" cy="8" r="6" fill="#dc3535" />
	</svg>{/snippet}

<div class="nu-field">
	<label class="nu-label" for="select-warna">Warna</label>
	<Select
		id="select-warna"
		name="warna"
		size="md"
		{options}
		bind:value={color}
		placeholder="Pilih warna"
	/>
</div>
