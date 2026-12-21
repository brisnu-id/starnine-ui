<script setup>
// Without Svelte: the browser's own search list, no JavaScript needed.
const regions = ['Jawa Barat', 'Jawa Tengah', 'Jawa Timur', 'DI Yogyakarta', 'Banten'];
</script>

<template>
	<div class="nu-field">
		<label class="nu-label" for="wilayah">Wilayah</label>
		<input
			class="nu-input"
			id="wilayah"
			name="wilayah"
			list="wilayah-list"
			placeholder="Ketik untuk mencari"
		/>
		<datalist id="wilayah-list">
			<option v-for="region in regions" :key="region" :value="`PWNU ${region}`" />
		</datalist>
	</div>
</template>
