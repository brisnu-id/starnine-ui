<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Props extends HTMLButtonAttributes {
		variant?: 'primary' | 'accent' | 'outline' | 'ghost' | 'danger';
		loading?: boolean;
	}

	let {
		variant = 'primary',
		loading = false,
		type = 'button',
		disabled,
		class: className,
		children,
		...rest
	}: Props = $props();
</script>

<button
	{...rest}
	{type}
	class={['nu-btn', `nu-btn-${variant}`, className]}
	disabled={disabled || loading}
	aria-busy={loading || undefined}
>
	{@render children?.()}
</button>
