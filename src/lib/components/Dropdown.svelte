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
		onSelect?: (item: DropdownItem) => void;
	}

	let { label, items, current, align = 'start', onSelect }: Props = $props();
	const id = $props.id();
	function select(item: DropdownItem) {
		item.onSelect?.();
		onSelect?.(item);
	}
</script>

<div class="nu-dropdown" data-align={align} {@attach dropdownMenu}>
	<button
		type="button"
		class="nu-btn nu-btn-outline nu-dropdown-trigger"
		aria-haspopup="menu"
		popovertarget={id}
		aria-controls={id}
		aria-expanded="false"
		disabled={!items.length}
		data-current={items.some((item) => item.href && item.href === current)}
	>
		<span>{label}</span>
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
