<script lang="ts">
	import { onDestroy, type Snippet } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import GuideIcon from './GuideIcon.svelte';

	let {
		text,
		label = 'Salin',
		size = 'md',
		enhanced = false,
		icon,
		children
	}: {
		text: string;
		label?: string;
		size?: 'sm' | 'md' | 'lg';
		enhanced?: boolean;
		icon?: Snippet;
		children?: Snippet;
	} = $props();
	let status = $state<'idle' | 'copied' | 'failed'>('idle');
	let reset: ReturnType<typeof setTimeout> | undefined;
	const messages = $derived({
		idle: '',
		copied: enhanced ? 'Copied' : 'Tersalin',
		failed: enhanced ? 'Copy failed' : 'Gagal menyalin'
	});
	const result = $derived(messages[status]);

	onDestroy(() => clearTimeout(reset));

	function copyWithSelection() {
		const previousFocus = document.activeElement;
		const field = document.createElement('textarea');
		field.value = text;
		field.readOnly = true;
		field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
		document.body.append(field);

		try {
			field.focus({ preventScroll: true });
			field.select();
			return document.execCommand('copy');
		} finally {
			field.remove();
			if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
		}
	}

	async function copy() {
		let copied = false;
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
		} catch {
			copied = copyWithSelection();
		}
		status = copied ? 'copied' : 'failed';
		clearTimeout(reset);
		reset = setTimeout(() => (status = 'idle'), 2000);
	}
</script>

{#snippet feedback()}
	<span class="feedback-track" class:enhanced data-status={status} aria-hidden="true">
		<span class="idle">
			{#if children}
				{@render children()}
			{:else}
				{@render icon?.()}
				{label}
			{/if}
		</span>
		<span class="copied">
			<svg
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2.2"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path d="m4 12 5 5L20 6" pathLength="1" />
			</svg>
			{#if !children && (enhanced || size === 'md')}<span>{messages.copied}</span>{/if}
		</span>
		<span class="failed">
			<GuideIcon path="M6 6l12 12M6 18 18 6" size={16} />
			{#if enhanced}<span>{messages.failed}</span>{/if}
		</span>
	</span>
	<span class="sr-only" aria-live="polite">{result}</span>
{/snippet}

{#if children}
	<button
		type="button"
		class="copy-feedback inline-flex min-h-8 items-center rounded px-1 text-sm hover:underline"
		data-copy-status={status}
		aria-label={result || label}
		title={result || label}
		onclick={copy}
	>
		{@render feedback()}
	</button>
{:else}
	<Button
		variant="outline"
		{size}
		class={enhanced ? 'copy-feedback copy-ai' : 'copy-feedback'}
		data-copy-status={status}
		aria-label={result || label}
		title={result || label}
		onclick={copy}
	>
		{@render feedback()}
	</Button>
{/if}

<style>
	:global(.copy-feedback) {
		position: relative;
		transition:
			background-color 0.38s ease,
			border-color 0.38s ease,
			color 0.3s ease,
			box-shadow 0.45s ease,
			transform 0.16s ease-out;
	}
	:global(.copy-feedback[data-copy-status='copied']),
	:global(.copy-feedback[data-copy-status='copied']:hover:enabled) {
		background-color: var(--nu-success-bg);
		border-color: var(--nu-success-text);
		color: var(--nu-success-text);
	}
	:global(.copy-feedback[data-copy-status='failed']) {
		background-color: #fff1f1;
		color: var(--nu-danger-text);
	}
	.feedback-track {
		display: grid;
		overflow: clip;
		overflow-clip-margin: 2px;
	}
	.feedback-track > span {
		display: inline-flex;
		grid-area: 1 / 1;
		align-items: center;
		justify-content: center;
		gap: 8px;
		white-space: nowrap;
		transition:
			opacity 0.24s ease,
			transform 0.4s cubic-bezier(0.22, 0.8, 0.3, 1),
			filter 0.28s ease;
	}
	.copied,
	.failed {
		opacity: 0;
		transform: translateY(125%) scale(0.85);
		filter: blur(2px);
	}
	.feedback-track:not([data-status='idle']) .idle {
		opacity: 0;
		transform: translateY(-125%) scale(0.9);
		filter: blur(2px);
	}
	[data-status='copied'] .copied,
	[data-status='failed'] .failed {
		opacity: 1;
		transform: none;
		filter: none;
	}
	.copied path {
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
		transition: stroke-dashoffset 0.28s ease;
	}
	[data-status='copied'] .copied path {
		stroke-dashoffset: 0;
		transition-delay: 0.12s;
	}
	:global(.copy-ai) {
		padding-inline-start: var(--nu-btn-icon-padding);
		isolation: isolate;
		overflow: hidden;
	}
	:global(.copy-ai::after) {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: linear-gradient(110deg, transparent 28%, #ffffffb3 50%, transparent 72%);
		transform: translateX(-120%);
	}
	:global(.copy-ai[data-copy-status='copied']) {
		animation: copy-pulse 0.72s ease-out;
	}
	:global(.copy-ai[data-copy-status='copied']::after) {
		animation: copy-sweep 0.76s cubic-bezier(0.22, 0.65, 0.3, 1) both;
	}
	.enhanced > span {
		gap: 6px;
		transition-duration: 0.32s, 0.54s, 0.34s;
	}
	.enhanced[data-status='idle'] .idle {
		transition-delay: 0.07s;
	}
	.enhanced[data-status='copied'] .copied svg {
		animation: copy-pop 0.6s cubic-bezier(0.2, 0.8, 0.3, 1) both;
	}
	.enhanced[data-status='copied'] .copied span {
		animation: copy-reveal 0.45s 0.1s cubic-bezier(0.18, 0.84, 0.25, 1) both;
	}
	@keyframes copy-sweep {
		to {
			transform: translateX(120%);
		}
	}
	@keyframes copy-pulse {
		0% {
			box-shadow: 0 0 0 0 rgb(25 179 120 / 32%);
		}
		100% {
			box-shadow: 0 0 0 7px rgb(25 179 120 / 0%);
		}
	}
	@keyframes copy-pop {
		0% {
			transform: scale(0.55) rotate(-18deg);
		}
		65% {
			transform: scale(1.18) rotate(4deg);
		}
		100% {
			transform: none;
		}
	}
	@keyframes copy-reveal {
		from {
			opacity: 0;
			transform: translateY(5px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		:global(.copy-feedback),
		:global(.copy-ai[data-copy-status='copied']),
		:global(.copy-ai[data-copy-status='copied']::after),
		.enhanced[data-status='copied'] .copied svg,
		.enhanced[data-status='copied'] .copied span,
		.feedback-track > span,
		.copied path {
			animation: none;
			transition: none;
		}
	}
</style>
