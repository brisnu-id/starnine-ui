<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		open?: boolean;
		title: string;
		children: Snippet;
		actions?: Snippet;
	}

	let { open = $bindable(false), title, children, actions }: Props = $props();

	const id = $props.id();
</script>

<!-- Native dialog: focus trap and Escape come from the browser. -->
<dialog
	class="nu-dialog"
	aria-labelledby="{id}-title"
	onclose={() => (open = false)}
	{@attach (dialog: HTMLDialogElement) => {
		if (open) dialog.showModal();
		else dialog.close();
	}}
>
	<h2 class="nu-dialog-title" id="{id}-title">{title}</h2>
	{@render children()}
	{#if actions}<div class="nu-actions">{@render actions()}</div>{/if}
</dialog>
