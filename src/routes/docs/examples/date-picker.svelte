<script lang="ts">
	import DatePicker from '#lib/components/DatePicker.svelte';

	let deadline = $state(new Date(2026, 11, 18));
</script>

<DatePicker label="Tenggat tugas" bind:selected={deadline} open />
