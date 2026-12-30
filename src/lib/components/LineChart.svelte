<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Chart from './Chart.svelte';

	let props: Omit<ComponentProps<typeof Chart>, 'type'> = $props();
</script>

<Chart {...props} type="line" />
