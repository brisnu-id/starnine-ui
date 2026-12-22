<script module lang="ts">
	export type CallChipStatus = 'idle' | 'running' | 'done' | 'error';
	export type CallChipIcon = 'terminal' | 'file' | 'search' | 'edit';
	type Glyph = 'tool' | 'check' | 'retry';

	// inner markup of 24x24 stroke icons
	const icons: Record<CallChipIcon | 'check' | 'retry', string> = {
		terminal: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7.5 9.5 2.5 2.5-2.5 2.5M13 15.5h4"/>',
		file: '<path d="M14 3H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7z"/><path d="M14 3v4h4M9 13h6M9 17h4"/>',
		search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
		edit: '<path d="M12 20h8"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
		check: '<path d="M5 14l3.5 3.5L19 6.5"/>',
		retry: '<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 4v4h-4"/>'
	};
	// a running call crawls to this share of the bar and waits there for its result
	const holdAt = 0.9;
	const shakeKeys = [0, -1, 1, -0.66, 0.66, -0.33, 0];
	const spoken: Record<CallChipStatus, string> = {
		idle: 'mengantre',
		running: 'berjalan',
		done: 'selesai',
		error: 'gagal'
	};
	const format = (ms: number) =>
		ms < 10000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
	const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		/** One of the built-in icons, or your own. */
		icon?: CallChipIcon | Snippet | string | number | null;
		name?: string;
		argument?: string;
		status?: CallChipStatus;
		/** How long a call usually takes, in ms; the bar crawls over this time. */
		expectedMs?: number;
		/** Height in px. */
		size?: number;
		radius?: number;
		color?: string;
		surfaceColor?: string;
		/** Colour of the bar while running. */
		progressColor?: string;
		/** Opacity of that bar, 0 to 1. */
		progressOpacity?: number;
		doneColor?: string;
		errorColor?: string;
		/** Opacity of the wash left behind when done or failed, 0 to 1. */
		washOpacity?: number;
		/** Sideways travel of the error shake in px, 0 to switch it off. */
		shake?: number;
		showTimer?: boolean;
		/** Makes a failed chip pressable. */
		onRetry?: () => void;
		class?: string;
		style?: string;
	}

	let {
		icon = 'terminal',
		name = 'bash',
		argument = 'npm test',
		status = 'running',
		expectedMs = 2500,
		size = 34,
		radius = 10,
		color = 'var(--nu-ink, #0a0a0a)',
		surfaceColor = 'var(--nu-stone, #f4f4f4)',
		progressColor = 'var(--nu-brand-500, #19b378)',
		progressOpacity = 0.14,
		doneColor = 'var(--nu-brand-600, #149e69)',
		errorColor = 'var(--nu-danger-text, #b91c1c)',
		washOpacity = 0.14,
		shake = 6,
		showTimer = true,
		onRetry,
		class: className,
		style
	}: Props = $props();

	let chip: HTMLSpanElement;
	let fill: HTMLSpanElement;
	let shaking: Animation | null = null;
	let fraction = 0;
	// stays false until the first state is in place, so nothing animates on load
	let mounted = $state(false);
	let pressed = $state(false);
	// ms of the current or last run; null shows a dash
	let elapsed = $state<number | null>(null);
	let announce = $state('');

	const glyphOf = (value: CallChipStatus): Glyph =>
		value === 'done' ? 'check' : value === 'error' ? 'retry' : 'tool';
	// the glyph in view and the one rolling out
	let roll = $state<{ now: Glyph; before: Glyph | null }>({ now: untrack(() => glyphOf(status)), before: null });

	const font = $derived(Math.max(11, Math.round(size * 0.38)));
	const iconSize = $derived(font + 2);
	const toolPaths = $derived(typeof icon === 'string' ? (icons[icon as CallChipIcon] ?? icons.terminal) : null);
	const glyphState = (glyph: Glyph) =>
		glyph === roll.now ? 'in' : glyph === roll.before ? 'out' : undefined;

	$effect.pre(() => {
		const next = glyphOf(status);
		if (next !== untrack(() => roll.now)) roll = { now: next, before: untrack(() => roll.now) };
	});

	function setFraction(value: number, instant: boolean) {
		fraction = value;
		if (instant) fill.style.transition = 'none';
		fill.style.transform = `scaleX(${value})`;
		if (instant) {
			// commit the jump before transitions come back
			void fill.getBoundingClientRect();
			fill.style.transition = '';
		}
	}

	function apply(next: CallChipStatus, animated: boolean) {
		if (next === 'running') {
			shaking?.cancel();
			setFraction(0, true);
			if (animated) setFraction(holdAt, false);
		} else if (next === 'done') {
			setFraction(1, !animated);
		} else if (next === 'error') {
			// freeze the bar wherever the crawl had got to
			const live = new DOMMatrix(getComputedStyle(fill).transform).a;
			setFraction(Math.min(1, Math.max(0, live)), true);
			if (animated && shake > 0 && !prefersReducedMotion()) {
				shaking = chip.animate(
					shakeKeys.map((step) => ({
						transform: `translateX(${step * shake}px)`,
						easing: 'cubic-bezier(0.77, 0, 0.175, 1)'
					})),
					{ duration: 450, composite: 'add' }
				);
			}
		} else {
			setFraction(0, true);
		}
	}

	$effect(() => {
		const next = status;
		untrack(() => {
			apply(next, mounted || next === 'running');
			mounted = true;
		});
	});

	$effect(() => () => shaking?.cancel());

	$effect(() => {
		if (status !== 'running') {
			if (status === 'idle') elapsed = null;
			return;
		}
		const start = performance.now();
		const update = () => (elapsed = performance.now() - start);
		update();
		if (prefersReducedMotion()) {
			const interval = setInterval(update, 100);
			return () => {
				clearInterval(interval);
				update();
			};
		}
		let frame = requestAnimationFrame(function tick() {
			update();
			frame = requestAnimationFrame(tick);
		});
		return () => {
			cancelAnimationFrame(frame);
			update();
		};
	});

	// said once per change of state, not on every tick of the timer
	$effect(() => {
		void [status, name, argument, showTimer];
		untrack(() => {
			const ms = showTimer && elapsed ? Math.round(elapsed) : 0;
			const when =
				status === 'done' && ms ? ` dalam ${ms} ms` : status === 'error' && ms ? ` setelah ${ms} ms` : '';
			announce = `${name} ${argument}, ${spoken[status]}${when}`;
		});
	});
</script>

{#snippet glyph(kind: Glyph, paths: string | null, width: number)}
	<span class="glyph" data-state={glyphState(kind)}>
		<svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="none" stroke="currentColor" stroke-width={width} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			{@html paths}
		</svg>
	</span>
{/snippet}

<span
	bind:this={chip}
	role="status"
	aria-busy={status === 'running' || undefined}
	class={['call-chip', className]}
	data-status={status}
	data-mounted={mounted || undefined}
	data-pressed={pressed || undefined}
	style:--cc-size="{size}px"
	style:--cc-font="{font}px"
	style:--cc-pad="{Math.round(size * 0.35)}px"
	style:--cc-gap="{Math.round(font * 0.55)}px"
	style:--cc-radius="{radius}px"
	style:--cc-color={color}
	style:--cc-surface={surfaceColor}
	style:--cc-progress={progressColor}
	style:--cc-progress-pct="{progressOpacity * 100}%"
	style:--cc-done={doneColor}
	style:--cc-error={errorColor}
	style:--cc-wash-pct="{washOpacity * 100}%"
	style:--cc-expected="{expectedMs}ms"
	{style}
>
	<span bind:this={fill} class="fill" aria-hidden="true"></span>
	<span class="glyphs" aria-hidden="true">
		{#if toolPaths}
			{@render glyph('tool', toolPaths, 1.8)}
		{:else}
			<span class="glyph" data-state={glyphState('tool')}>
				{#if typeof icon === 'function'}{@render icon()}{:else}{icon ?? ''}{/if}
			</span>
		{/if}
		{@render glyph('check', icons.check, 2.2)}
		{@render glyph('retry', icons.retry, 2)}
	</span>
	<span class="name" aria-hidden="true">{name}</span>
	<span class="argument" aria-hidden="true">{argument}</span>
	{#if showTimer}
		<span class="timer" aria-hidden="true">{elapsed === null ? '—' : format(elapsed)}</span>
	{/if}
	{#if status === 'error' && onRetry}
		<button
			type="button"
			class="retry"
			aria-label="Coba lagi {name} {argument}"
			onclick={() => onRetry()}
			onpointerdown={() => (pressed = true)}
			onpointerup={() => (pressed = false)}
			onpointercancel={() => (pressed = false)}
		></button>
	{/if}
	<span class="sr-only">{announce}</span>
</span>

<style>
	.call-chip {
		position: relative;
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: var(--cc-gap);
		height: var(--cc-size);
		padding: 0 var(--cc-pad);
		overflow: hidden;
		border-radius: var(--cc-radius);
		background: var(--cc-surface);
		color: var(--cc-color);
		font-family: var(--nu-font-sans, inherit);
		font-size: var(--cc-font);
		line-height: 1;
		white-space: nowrap;
		user-select: none;
		-webkit-touch-callout: none;
		transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	.call-chip[data-pressed] {
		transform: scale(0.97);
	}
	.fill {
		position: absolute;
		inset: 0;
		background: color-mix(in srgb, var(--cc-progress) var(--cc-progress-pct), transparent);
		clip-path: inset(0);
		transform: scaleX(0);
		transform-origin: left;
		pointer-events: none;
	}
	[data-status='running'] .fill {
		transition: transform var(--cc-expected) linear;
	}
	[data-status='done'] .fill {
		background: color-mix(in srgb, var(--cc-done) var(--cc-wash-pct), transparent);
		clip-path: inset(100% 0 0 0);
		transition:
			transform 200ms cubic-bezier(0.23, 1, 0.32, 1),
			background-color 120ms ease,
			clip-path 400ms cubic-bezier(0.23, 1, 0.32, 1) 200ms;
	}
	[data-status='error'] .fill {
		background: color-mix(in srgb, var(--cc-error) var(--cc-wash-pct), transparent);
		transition: background-color 200ms ease;
	}
	.glyphs {
		position: relative;
		flex: none;
		width: calc(var(--cc-font) + 2px);
		height: calc(var(--cc-font) + 2px);
		overflow: hidden;
	}
	.glyph {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		opacity: 0;
		filter: blur(3px);
		transform: translateY(70%);
	}
	.glyph[data-state='in'] {
		opacity: 1;
		filter: none;
		transform: none;
		transition:
			opacity 240ms cubic-bezier(0.23, 1, 0.32, 1),
			transform 240ms cubic-bezier(0.23, 1, 0.32, 1),
			filter 240ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	.glyph[data-state='out'] {
		transform: translateY(-70%);
		transition:
			opacity 160ms cubic-bezier(0.23, 1, 0.32, 1),
			transform 160ms cubic-bezier(0.23, 1, 0.32, 1),
			filter 160ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	[data-status='done'] .glyph[data-state='in'] {
		color: var(--cc-done);
	}
	[data-status='error'] .glyph[data-state='in'] {
		color: var(--cc-error);
	}
	.call-chip:not([data-mounted]) :is(.fill, .glyph) {
		transition: none !important;
	}
	.name,
	.argument,
	.timer {
		position: relative;
	}
	.name {
		font-weight: 500;
	}
	.argument {
		opacity: 0.72;
	}
	.timer {
		min-width: 6ch;
		text-align: right;
		font-variant-numeric: tabular-nums;
		opacity: 0.5;
	}
	.retry {
		position: absolute;
		inset: -5px;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: var(--cc-radius);
		background: transparent;
		appearance: none;
		cursor: pointer;
		outline: none;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}
	.retry:focus-visible {
		outline: 2px solid var(--cc-error);
		outline-offset: -3px;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@media (prefers-reduced-motion: reduce) {
		.call-chip[data-pressed] {
			transform: none;
		}
		.glyph {
			filter: none !important;
			transform: none !important;
		}
		[data-status='done'] .fill {
			clip-path: inset(0);
			transition: background-color 120ms ease;
		}
	}
</style>
