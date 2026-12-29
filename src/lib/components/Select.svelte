<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import Combobox from './Combobox.svelte';

	interface Option {
		value: string;
		label: string;
		group?: string;
		/** Decorative icon shown beside the label in the list and selected value. */
		icon?: Snippet;
		disabled?: boolean;
	}

	interface Props extends Omit<HTMLButtonAttributes, 'value' | 'type'> {
		options: Option[];
		size?: 'sm' | 'md' | 'lg';
		value?: string;
		/** Name used when submitting the form. */
		name?: string;
		placeholder?: string;
		empty?: string;
	}

	let { value = $bindable(''), size = 'md', ...props }: Props = $props();
</script>

<div class="select" data-size={size}>
	<Combobox {...props} bind:value searchable={false} />
</div>

<style>
	.select {
		width: var(--nu-select-width, 12rem);
		max-width: 100%;
	}
	.select[data-size='sm'] :global(.nu-combobox-trigger) {
		padding: 7px 32px 7px 12px;
		font-size: 14px;
		line-height: 20px;
		background-position: right 10px center;
	}
	.select[data-size='lg'] :global(.nu-combobox-trigger) {
		padding: 15px 44px 15px 20px;
		background-position: right 18px center;
	}
	.select[data-size='sm'] {
		--option-font: 13px;
		--option-line: 20px;
		--option-inset: 8px;
		--option-check: 14px;
	}
	.select[data-size='lg'] {
		--option-font: 16px;
		--option-line: 24px;
		--option-padding: 12px;
		--option-inset: 16px;
		--option-check: 18px;
		--list-height: 304px;
	}
	@media (max-width: 40rem) {
		.select:not([data-size='lg']) {
			--option-padding: 12px;
			--list-height: 280px;
		}
	}
	.select :global(.nu-combobox-list) {
		max-height: var(--list-height, 208px);
	}
	.select :global(.nu-combobox-group) {
		padding-inline: var(--option-inset, 12px);
	}
	.select :global(.nu-combobox-option),
	.select :global(.nu-combobox-empty) {
		font-size: var(--option-font, 14px);
		line-height: var(--option-line, 20px);
		padding-block: var(--option-padding, 6px);
		padding-inline: var(--option-inset, 12px);
	}
	.select :global(.nu-combobox-option) {
		padding-right: calc(var(--option-inset, 12px) + var(--option-check, 16px) + 8px);
		background-size: var(--option-check, 16px);
		background-position: right var(--option-inset, 12px) center;
	}
	.select :global(.nu-combobox-trigger:focus) {
		box-shadow: none;
	}
	.select :global(.nu-combobox-trigger:focus:not([aria-invalid='true'])) {
		border-color: var(--nu-line-strong);
	}
	.select :global(.nu-combobox-trigger[aria-invalid='true']:focus) {
		border-color: #f87171;
	}
	.select :global(.nu-combobox-trigger:is(:focus-visible, [aria-expanded='true'])) {
		outline: 2px solid var(--nu-primary);
		outline-offset: 2px;
	}
	.select :global(.nu-combobox-trigger:disabled) {
		color: var(--nu-muted);
	}
</style>
