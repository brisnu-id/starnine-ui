<script lang="ts">
	import type { Snippet } from 'svelte';

	/** Spread onto a native input, select or textarea. */
	interface Control {
		id: string;
		'aria-describedby': string | undefined;
		'aria-invalid': true | undefined;
	}

	interface Props {
		label: string;
		hint?: string;
		error?: string;
		children: Snippet<[Control]>;
	}

	let { label, hint, error, children }: Props = $props();

	const id = $props.id();
	const message = $derived(error || hint);
</script>

<div class="nu-field">
	<label class="nu-label" for={id}>{label}</label>
	{@render children({
		id,
		'aria-describedby': message ? `${id}-message` : undefined,
		'aria-invalid': error ? true : undefined
	})}
	{#if message}
		<p id="{id}-message" class={error ? 'nu-error' : 'nu-hint'}>{message}</p>
	{/if}
</div>
