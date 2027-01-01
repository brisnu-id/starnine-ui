<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { SvelteSet } from 'svelte/reactivity';
	import LoginButton from '#lib/components/LoginButton.svelte';

	const variants = [
		'outline',
		'outline-green',
		'outline-purple',
		'primary',
		'dark',
		'soft',
		'accent',
		'ghost',
		'boxed',
		'outline-motion',
		'gradient',
		'gradient-motion',
		'star-motion'
	] as const;
	const sizes = ['sm', 'md', 'lg'] as const;
	type Example = (typeof variants)[number] | (typeof sizes)[number];
	const pending = new SvelteSet<Example>();
	let previewLoading = $state(false);

	function loopLoading() {
		if (prefersReducedMotion.current) return;
		const timer = setInterval(() => {
			previewLoading = !previewLoading;
		}, 1500);
		return () => clearInterval(timer);
	}

	async function login(key: Example) {
		if (pending.has(key)) return;
		pending.add(key);
		try {
			// Ganti jeda ini dengan proses login NU.ID aplikasi.
			await new Promise((resolve) => setTimeout(resolve, 1500));
		} finally {
			pending.delete(key);
		}
	}
</script>

<div class="login-demo">
	<h3>Variasi</h3>
	<div class="variants" role="group" aria-label="Variasi">
		{#each variants as variant (variant)}
			<div class="option">
				<LoginButton {variant} loading={pending.has(variant)} onclick={() => login(variant)} />
				<code>{variant}</code>
			</div>
		{/each}
	</div>
	<h3>Ukuran</h3>
	<div class="sizes" role="group" aria-label="Ukuran">
		{#each sizes as size (size)}
			<div class="option">
				<LoginButton {size} loading={pending.has(size)} onclick={() => login(size)} />
				<code>{size}</code>
			</div>
		{/each}
	</div>
	<h3>Loading</h3>
	<div class="loading" role="group" aria-label="Loading" {@attach loopLoading}>
		<LoginButton loading={prefersReducedMotion.current || previewLoading} />
		<LoginButton variant="accent" loading={prefersReducedMotion.current || previewLoading} />
		<LoginButton
			variant="outline-motion"
			loading={prefersReducedMotion.current || previewLoading}
		/>
	</div>
</div>

<style>
	.login-demo {
		width: min(100%, 44.25rem);
	}
	h3 {
		font: 600 14px/20px var(--nu-font-sans);
		margin: 0 0 16px;
	}
	div + h3 {
		border-top: 1px solid var(--nu-line-strong);
		margin-top: 24px;
		padding-top: 20px;
	}
	.variants,
	.loading {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 12rem), 1fr));
		gap: 20px 24px;
	}
	.sizes {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 20px 24px;
	}
	.option {
		display: grid;
		gap: 8px;
	}
	code {
		text-align: center;
		color: var(--nu-ink-soft);
		font-size: 12px;
	}
</style>
