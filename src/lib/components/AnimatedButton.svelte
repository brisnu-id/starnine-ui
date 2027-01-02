<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes, HTMLAnchorAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLElement> {
		label?: string;
		children?: Snippet;
		icon?: string;
		variant?: 'dark' | 'primary' | 'accent';
		size?: 'sm' | 'md' | 'lg';
		speed?: number;
		href?: string;
		target?: HTMLAnchorAttributes['target'];
		rel?: string;
		type?: 'button' | 'submit' | 'reset';
		disabled?: boolean;
	}

	let {
		label,
		children,
		icon,
		variant = 'dark',
		size = 'md',
		speed = 1,
		href,
		target,
		rel,
		type = 'button',
		disabled = false,
		class: className,
		...rest
	}: Props = $props();

	const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
	const letters = $derived(Array.from(segmenter.segment(label ?? ''), (part) => part.segment));
	const classes = $derived([
		'nu-btn',
		'animated',
		variant === 'dark' ? 'dark' : 'nu-btn-' + variant,
		size === 'md' ? 'medium' : 'nu-btn-' + size,
		className
	]);
</script>

{#snippet content()}
	<span class="label" aria-hidden={label ? true : undefined}>
		{#if label}
			{#each letters as letter, index (index)}
				<span style:--delay={`${Math.min(index * 32, 240)}ms`}>{letter}</span>
			{/each}
		{:else}
			<span>{@render children?.()}</span>
		{/if}
	</span>
	{#if icon}
		<span class="icon" aria-hidden="true"><span>{icon}</span></span>
	{/if}
{/snippet}

{#if href !== undefined && !disabled}
	<!-- eslint-disable svelte/no-navigation-without-resolve -- Consumers supply resolved URLs. -->
	<a
		{href}
		{target}
		{rel}
		aria-label={label}
		{...rest}
		class={classes}
		style:--speed={speed > 0 ? speed : 1}
	>
		{@render content()}
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
{:else}
	<button
		{type}
		{disabled}
		aria-label={label}
		{...rest}
		class={classes}
		style:--speed={speed > 0 ? speed : 1}
	>
		{@render content()}
	</button>
{/if}

<style>
	.animated {
		position: relative;
		overflow: hidden;
		gap: 4px;
		white-space: pre;
	}
	.animated.medium {
		padding-inline: 16px;
		font-size: 16px;
	}
	.animated.dark {
		background: var(--nu-ink);
		color: white;
	}
	.animated.dark:is(:hover, :focus-visible):not(:disabled) {
		background: #102c23;
		--icon-color: var(--nu-brand-300);
	}
	.label,
	.icon {
		display: flex;
		overflow: hidden;
	}
	.icon {
		min-width: 1em;
		justify-content: center;
	}
	@media (prefers-reduced-motion: no-preference) {
		.animated::before {
			content: '';
			position: absolute;
			inset: 0;
			background: linear-gradient(115deg, transparent 25%, rgb(111 221 173 / 35%), transparent 75%);
			transform: translateX(-100%);
			transition: transform calc(650ms / var(--speed)) ease;
		}
		.animated:is(:hover, :focus-visible):not(:disabled)::before {
			transform: translateX(100%);
		}
		.label span {
			text-shadow: 0 1lh currentColor;
			transition: transform calc(360ms / var(--speed)) cubic-bezier(0.22, 1, 0.36, 1)
				calc(var(--delay, 0ms) / var(--speed));
		}
		.animated:is(:hover, :focus-visible):not(:disabled) .label span {
			transform: translateY(-100%);
		}
		.icon span {
			text-shadow: -1lh 1lh var(--icon-color, currentColor);
			transition: transform calc(420ms / var(--speed)) cubic-bezier(0.22, 1, 0.36, 1)
				calc(150ms / var(--speed));
		}
		.animated:is(:hover, :focus-visible):not(:disabled) .icon span {
			transform: translate(1lh, -1lh);
		}
	}
</style>
