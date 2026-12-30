<script lang="ts">
	import { flushSync } from 'svelte';
	import { toggleBreadcrumbs } from './breadcrumbMotion.js';
	import Tooltip from './Tooltip.svelte';

	interface Props {
		items: readonly { label: string; href?: string }[];
		label?: string;
		separator?: 'chevron' | 'slash' | 'dot';
		homeIcon?: boolean;
		highlight?: boolean;
		collapsible?: boolean;
	}

	let {
		items,
		label = 'Jejak navigasi',
		separator = 'chevron',
		homeIcon = false,
		highlight = false,
		collapsible = false
	}: Props = $props();
	let list = $state<HTMLOListElement>();
	let expanded = $state(false);
	const toggleLabel = $derived(expanded ? 'Ringkas jalur' : 'Tampilkan jalur lengkap');
	const compact = $derived(collapsible && items.length > 3);
</script>

{#if items.length}
	<nav
		class="nu-breadcrumbs"
		aria-label={label}
		data-separator={separator}
		data-highlight={highlight}
	>
		<ol bind:this={list}>
			{#each items as item, index (index)}
				{@const current = index === items.length - 1}
				{@const hidden = compact && !expanded && index !== 0 && !current}
				<li inert={hidden}>
					{#if current}
						<span aria-current="page">{item.label}</span>
					{:else if item.href && homeIcon && index === 0}
						<Tooltip href={item.href} text={item.label} label={item.label}>
							<svg
								width="17"
								height="17"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<path d="M3 10 12 3l9 7v11h-7v-7h-4v7H3z" />
							</svg>
						</Tooltip>
					{:else if item.href}
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- Consumers supply resolved URLs. -->
						<a href={item.href}>{item.label}</a>
					{:else}
						<span>{item.label}</span>
					{/if}
				</li>
				{#if compact && index === 0}
					<li>
						<Tooltip
							text={toggleLabel}
							label={toggleLabel}
							{expanded}
							onClick={() =>
								toggleBreadcrumbs(list!, () => flushSync(() => (expanded = !expanded)))}
						>
							<svg
								width="18"
								height="18"
								viewBox="0 0 24 24"
								fill="currentColor"
								aria-hidden="true"
							>
								<circle cx="5" cy="12" r="2" />
								<rect x="10" y="10" width="4" height="4" rx="2" />
								<circle cx="19" cy="12" r="2" />
							</svg>
						</Tooltip>
					</li>
				{/if}
			{/each}
		</ol>
	</nav>
{/if}
