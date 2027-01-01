<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Button from './Button.svelte';
	import StarTexture from './StarTexture.svelte';
	import { loginMotion } from './loginMotion.js';

	interface Props extends Omit<ComponentProps<typeof Button>, 'children' | 'variant'> {
		variant?:
			| 'outline'
			| 'outline-green'
			| 'outline-purple'
			| 'outline-motion'
			| 'primary'
			| 'accent'
			| 'gradient'
			| 'gradient-motion'
			| 'star-motion'
			| 'ghost'
			| 'soft'
			| 'dark'
			| 'boxed';
		label?: string;
	}

	let {
		label = 'Continue with NU.ID',
		variant = 'outline',
		class: className,
		...props
	}: Props = $props();
</script>

<Button
	{...props}
	data-login-variant={variant}
	variant={variant === 'primary' || variant === 'accent' || variant === 'ghost'
		? variant
		: 'outline'}
	class={['nu-login', className]}
>
	<svg
		{@attach loginMotion}
		width="16"
		height="16"
		viewBox="0 0 52 52"
		fill="none"
		stroke-width="10"
		aria-hidden="true"
	>
		<path
			stroke="#B211DE"
			d="M5 21C5 21 5 21 5 21V13C5 8.582 8.582 5 13 5H39C43.418 5 47 8.582 47 13C47 15.667 47 18.333 47 21C47 21 47 21 47 21"
		/>
		<path stroke="#19B378" d="M47 26C47 26 47 26 47 26A21 21 0 0 1 5 26C5 26 5 26 5 26" />
	</svg>
	<span>
		{label}
		{#if variant === 'outline-motion'}
			<svg class="nu-login-border" fill="none" stroke-width="2" aria-hidden="true">
				<rect x="1" y="1" rx="3" stroke="#B211DE" pathLength="100" />
				<rect x="1" y="1" rx="3" stroke="#19B378" pathLength="100" />
			</svg>
		{/if}
	</span>
	{#if variant === 'star-motion'}
		<StarTexture
			paused
			cellSize={42}
			background="transparent"
			lineColor="rgb(161 255 213 / 0.65)"
		/>
	{/if}
</Button>
