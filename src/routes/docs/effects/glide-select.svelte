<script lang="ts">
	import GlideSelect from '#lib/effects/GlideSelect.svelte';

	const options = [
		{ value: 'harian', label: 'Laporan harian', tag: '24 jam' },
		{ value: 'mingguan', label: 'Laporan mingguan', tag: '7 hari' },
		{ value: 'bulanan', label: 'Laporan bulanan', tag: '30 hari' },
		{ value: 'tahunan', label: 'Laporan tahunan', tag: '12 bulan' }
	];
</script>

<div style="display: grid; justify-items: center; padding: 56px 24px 120px;">
	<GlideSelect {options} defaultValue="mingguan" menuWidth={232} ariaLabel="Jenis laporan" />
</div>
