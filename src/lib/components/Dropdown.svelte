<script lang="ts">
	import { dropdownMenu } from './dropdownMenu.js';

	interface DropdownItem {
		label: string;
		href?: string;
		disabled?: boolean;
		onSelect?: () => void;
	}

	interface Props {
		label: string;
		items: readonly DropdownItem[];
		current?: string;
		align?: 'start' | 'end';
		variant?: 'primary' | 'accent' | 'outline' | 'ghost';
		size?: 'sm' | 'md' | 'lg';
		disabled?: boolean;
		/** Show an ellipsis and use label as its accessible name. */
		iconOnly?: boolean;
		onSelect?: (item: DropdownItem) => void;
	}

	let {
		label,
		items,
		current,
		align = 'start',
		variant = 'outline',
		size = 'md',
		disabled = false,
		iconOnly = false,
		onSelect
	}: Props = $props();
	const id = $props.id();
	function select(item: DropdownItem) {
		item.onSelect?.();
		onSelect?.(item);
	}
</script>

<div class="nu-dropdown" data-align={align} {@attach dropdownMenu}>
	<button
		type="button"
		class={['nu-btn nu-dropdown-trigger', `nu-btn-${variant}`, size !== 'md' && `nu-btn-${size}`]}
		aria-haspopup="menu"
		popovertarget={id}
		aria-controls={id}
		aria-expanded="false"
		disabled={disabled || !items.length}
		aria-label={iconOnly ? label : undefined}
		title={iconOnly ? label : undefined}
		data-current={items.some((item) => item.href && item.href === current)}
	>
		{#if iconOnly}<svg
				aria-hidden="true"
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="currentColor"
			>
				<circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle
					cx="19"
					cy="12"
					r="2"
				/>
			</svg>{:else}<span>{label}</span>
			<svg
				aria-hidden="true"
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path d="m6 9 6 6 6-6" />
			</svg>
		{/if}
	</button>
	<div {id} class="nu-dropdown-menu" role="menu" aria-label={label} tabindex="-1" popover="auto">
		{#each items as item (item)}
			{#if item.href && !item.disabled}
				<!-- eslint-disable svelte/no-navigation-without-resolve -- Consumers supply resolved URLs. -->
				<a
					href={item.href}
					role="menuitem"
					tabindex="-1"
					aria-current={item.href === current ? 'page' : undefined}
					onclick={() => select(item)}
				>
					{item.label}
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{:else}
				<button
					type="button"
					role="menuitem"
					tabindex="-1"
					disabled={item.disabled}
					onclick={() => select(item)}
				>
					{item.label}
				</button>
			{/if}
		{/each}
	</div>
</div>
