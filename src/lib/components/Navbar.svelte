<script lang="ts">
	import Dropdown from './Dropdown.svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		brand: Snippet;
		items: readonly (
			| { label: string; href: string }
			| { label: string; items: readonly { label: string; href: string }[] }
		)[];
		current?: string;
		actions?: Snippet;
		label?: string;
	}

	let { brand, items, current, actions, label = 'Navigasi utama' }: Props = $props();
	const id = $props.id();
	let open = $state(false);
	function keyboard(nav: HTMLElement) {
		function escape(event: KeyboardEvent) {
			if (event.key === 'Escape' && open) {
				open = false;
				nav.querySelector<HTMLButtonElement>('.nu-navbar-toggle')?.focus();
			}
		}
		nav.addEventListener('keydown', escape);
		return () => nav.removeEventListener('keydown', escape);
	}
</script>

<nav {@attach keyboard} class="nu-navbar" aria-label={label}>
	<div class="nu-navbar-row">
		{@render brand()}
		<button
			type="button"
			class="nu-btn nu-btn-outline nu-navbar-toggle"
			aria-expanded={open}
			aria-controls={id}
			onclick={() => (open = !open)}
		>
			<svg
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				aria-hidden="true"
			>
				<path d={open ? 'M5 5l14 14M5 19L19 5' : 'M3 6h18M3 12h18M3 18h18'} />
			</svg>
			<span>Menu</span>
		</button>
		<div {id} class="nu-navbar-panel" data-open={open}>
			<div class="nu-nav">
				{#each items as item ('items' in item ? item.label : item.href)}
					{#if 'items' in item}
						<Dropdown
							label={item.label}
							items={item.items}
							{current}
							onSelect={() => (open = false)}
						/>
					{:else}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- Consumers supply resolved URLs without a SvelteKit dependency. -->
						<a
							href={item.href}
							aria-current={current === item.href ? 'page' : undefined}
							onclick={() => (open = false)}
						>
							{item.label}
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/if}
				{/each}
			</div>
			{#if actions}<div class="nu-actions">{@render actions()}</div>{/if}
		</div>
	</div>
</nav>
