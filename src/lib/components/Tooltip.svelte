<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tooltipBehavior } from './tooltipBehavior.js';

	interface Props {
		text: string;
		label?: string;
		href?: string;
		expanded?: boolean;
		side?: 'top' | 'right' | 'bottom' | 'left';
		tone?: 'dark' | 'light' | 'brand' | 'accent';
		delay?: number;
		arrow?: boolean;
		onClick?: () => void;
		children: Snippet;
	}
	let {
		text,
		label,
		href,
		expanded,
		side = 'top',
		tone = 'dark',
		delay = 180,
		arrow = true,
		onClick,
		children
	}: Props = $props();
	const id = $props.id();
</script>

<span class="nu-tooltip" data-side={side} data-delay={delay} {@attach tooltipBehavior}>
	{#if href}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- Consumers supply resolved URLs. -->
		<a
			{href}
			onclick={onClick}
			class="nu-btn nu-btn-outline nu-btn-sm"
			aria-label={label}
			aria-describedby={label === text ? undefined : id}
		>
			<span>{@render children()}</span>
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{:else}
		<button
			type="button"
			class="nu-btn nu-btn-outline nu-btn-sm"
			aria-label={label}
			aria-describedby={label === text ? undefined : id}
			aria-expanded={expanded}
			onclick={onClick}
		>
			<span>{@render children()}</span>
		</button>
	{/if}
	<span
		{id}
		role="tooltip"
		popover="manual"
		class="nu-tooltip-content"
		data-tone={tone}
		data-arrow={arrow}
	>
		<span class="nu-tooltip-surface" aria-hidden="true">
			<span class="nu-tooltip-previous"></span>
		</span>
		<span class="nu-tooltip-label">{text}</span>
	</span>
</span>
