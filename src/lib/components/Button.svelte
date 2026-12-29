<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Props extends HTMLButtonAttributes {
		variant?: 'primary' | 'accent' | 'outline' | 'ghost' | 'danger';
		size?: 'sm' | 'md' | 'lg';
		loading?: boolean;
	}

	let {
		variant = 'primary',
		size = 'md',
		loading = false,
		type = 'button',
		disabled,
		class: className,
		children,
		...rest
	}: Props = $props();

	// CSS :first-child and :last-child ignore bare text next to an icon.
	function trackIcons(button: HTMLButtonElement) {
		function update() {
			const content = Array.from(button.childNodes).filter(
				(node) =>
					node instanceof Element || (node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
			);
			const leading = content[0] instanceof SVGElement;
			const trailing = content.at(-1) instanceof SVGElement;
			button.toggleAttribute('data-leading-icon', leading);
			button.toggleAttribute('data-trailing-icon', trailing);
			button.toggleAttribute('data-icon-only', leading && content.length === 1);
		}

		update();
		const observer = new MutationObserver(update);
		observer.observe(button, { childList: true, characterData: true, subtree: true });
		return () => observer.disconnect();
	}
</script>

<button
	{...rest}
	{@attach trackIcons}
	{type}
	class={['nu-btn', `nu-btn-${variant}`, size !== 'md' && `nu-btn-${size}`, className]}
	disabled={disabled || loading}
	aria-busy={loading || undefined}
>
	{@render children?.()}
</button>
