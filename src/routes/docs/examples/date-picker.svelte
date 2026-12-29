<script lang="ts">
	import DatePicker from '#lib/components/DatePicker.svelte';

	let deadline = $state(new Date(2003, 0, 17));
</script>

<DatePicker label="Tenggat tugas" bind:selected={deadline} floating />
