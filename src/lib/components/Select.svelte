<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import Combobox from './Combobox.svelte';

	interface Option {
		value: string;
		label: string;
		group?: string;
	}

	interface Props extends Omit<HTMLButtonAttributes, 'value' | 'type'> {
		options: Option[];
		value?: string;
		/** Name used when submitting the form. */
		name?: string;
		placeholder?: string;
		empty?: string;
	}

	let { value = $bindable(''), ...props }: Props = $props();
</script>

<div class="select">
	<Combobox {...props} bind:value searchable={false} />
</div>

<style>
	.select {
		width: var(--nu-select-width, 12rem);
		max-width: 100%;
	}
</style>
