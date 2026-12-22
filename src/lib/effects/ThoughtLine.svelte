<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type ThoughtLineGlyph = 'sparkle' | 'dot' | 'none' | Snippet | string | number | null;

	const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
	const EASE_IN_OUT: [number, number, number, number] = [0.77, 0, 0.175, 1];
	// opacity of the glyph once the thought is done
	const GLYPH_DONE = 0.55;
	const NO_STEPS: string[] = [];

	// elapsed time is kept in tenths of a second
	const format = (tenths: number) =>
		tenths < 600
			? `${(tenths / 10).toFixed(1)}s`
			: `${Math.floor(tenths / 600)}m ${((tenths % 600) / 10).toFixed(1)}s`;
	const spoken = (tenths: number) =>
		tenths < 600
			? `${(tenths / 10).toFixed(1)} detik`
			: `${Math.floor(tenths / 600)} menit ${((tenths % 600) / 10).toFixed(1)} detik`;
</script>

<script lang="ts">
	import { animate, type AnimationPlaybackControls } from 'motion';
	import { untrack } from 'svelte';

	interface Props {
		/** Shown while working. */
		label?: string;
		/** Shown once settled; the timer follows it when showTimer is on. */
		doneLabel?: string;
		/** Draws the label text yourself; gets the text and whether it is the working one. */
		renderLabel?: Snippet<[text: string, working: boolean]>;
		glyph?: ThoughtLineGlyph;
		/** A trace of what happened, folded under the line. */
		steps?: string[];
		/** Click the line to fold the steps. */
		collapsible?: boolean;
		/** Fold the steps once it settles. */
		collapseOnSettle?: boolean;
		color?: string;
		/** Colour of the glyph; the text colour when left out. */
		glyphColor?: string;
		/** In px. */
		fontSize?: number;
		/** One breath of the pulsing glyph, in seconds. */
		breathPeriod?: number;
		/** How far the breath dims, 0 to 1; 0 holds still. */
		breathDepth?: number;
		/** A highlight sweeping through the working label. */
		shimmer?: boolean;
		/** One sweep of the shimmer, in seconds. */
		shimmerDuration?: number;
		/** Cross-fade between the working and the done label, in ms. */
		settleDuration?: number;
		/** Blur of the label that fades out, in px. */
		settleBlur?: number;
		working?: boolean;
		/** Settle by itself after this many seconds of work; 0 waits for working to turn off. */
		settleAfter?: number;
		/** Seconds to show; makes the timer follow this instead of counting. */
		elapsed?: number;
		showTimer?: boolean;
		/** Called with the seconds worked once it settles. */
		onSettle?: (seconds: number) => void;
		class?: string;
		style?: string;
	}

	let {
		label = 'Berpikir…',
		doneLabel = '',
		renderLabel,
		glyph = 'sparkle',
		steps = NO_STEPS,
		collapsible = true,
		collapseOnSettle = true,
		color = 'currentColor',
		glyphColor = '',
		fontSize = 16,
		breathPeriod = 1.6,
		breathDepth = 0.45,
		shimmer = true,
		shimmerDuration = 1.8,
		settleDuration = 350,
		settleBlur = 2,
		working = true,
		settleAfter = 0,
		elapsed,
		showTimer = true,
		onSettle,
		class: className,
		style
	}: Props = $props();

	let reduce = $state(false);
	let settled = $state(false);
	let open = $state(true);
	// elapsed time in tenths of a second
	let tenths = $state(untrack(() => (elapsed != null ? Math.round(elapsed * 10) : 0)));
	let glyphNode = $state<HTMLSpanElement>();
	let breathNode = $state<HTMLSpanElement>();
	// widths that place the timer right after whichever label is showing
	let stackWidth = $state(0);
	let workWidth = $state(0);
	let doneWidth = $state(0);
	let glide = $state(false);

	const isWorking = $derived(working && !settled);
	const doneText = $derived(doneLabel || (showTimer ? 'Berpikir selama' : 'Selesai berpikir'));
	const hasTrace = $derived(steps.length > 0);
	const toggles = $derived(hasTrace && collapsible);
	const depth = $derived(reduce ? Math.min(breathDepth, 0.2) : breathDepth);
	const period = $derived(reduce ? breathPeriod * 1.5 : breathPeriod);
	const sheen = $derived(shimmer && !reduce);
	const timerShift = $derived((isWorking ? workWidth : doneWidth) - stackWidth);
	const announce = $derived(
		isWorking ? label : showTimer ? `${doneText} ${spoken(tenths)}` : doneText
	);

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	$effect(() => {
		if (working) settled = false;
	});

	$effect(() => {
		if (isWorking) open = true;
		else if (collapseOnSettle) open = false;
	});

	// the timer glides to the new label only when the label changes, not while it is first measured
	let wasWorking = untrack(() => isWorking);
	$effect(() => {
		if (isWorking === wasWorking) return;
		wasWorking = isWorking;
		glide = true;
		const timer = setTimeout(() => (glide = false), settleDuration + 50);
		return () => clearTimeout(timer);
	});

	// the breathing glyph and label, or their settled look
	$effect(() => {
		const text = breathNode;
		if (!text) return;
		const lead = glyphNode;
		const trough = 1 - depth;
		const seconds = settleDuration / 1000;
		const pulse = (node: HTMLElement, delay: number) =>
			animate(
				node,
				{ opacity: [trough, 1, trough] },
				{ duration: period, ease: EASE_IN_OUT, repeat: Infinity, delay }
			);
		const fade = (node: HTMLElement, opacity: number, duration: number) =>
			animate(node, { opacity }, { duration, ease: EASE_OUT });
		const runs: AnimationPlaybackControls[] = [];
		let cancelled = false;

		if (!isWorking) {
			if (lead) runs.push(fade(lead, GLYPH_DONE, seconds));
			runs.push(fade(text, 1, seconds));
		} else if (depth <= 0) {
			if (lead) runs.push(fade(lead, 1, 0.2));
			runs.push(fade(text, 1, 0.2));
		} else {
			// with the shimmer on, the label stays lit and only the glyph breathes
			if (sheen) runs.push(fade(text, 1, 0.2));
			if (lead) {
				const dim = fade(lead, trough, 0.2);
				runs.push(dim);
				dim.then(() => {
					if (cancelled) return;
					runs.push(pulse(lead, 0));
					if (!sheen) runs.push(pulse(text, 0.14));
				});
			} else if (!sheen) {
				runs.push(pulse(text, 0.14));
			}
		}
		return () => {
			cancelled = true;
			runs.forEach((run) => run.stop());
		};
	});

	// count while working, or follow `elapsed`
	$effect(() => {
		if (elapsed != null) {
			tenths = Math.round(elapsed * 10);
			return;
		}
		if (!isWorking) return;
		const limit = settleAfter > 0 ? Math.round(settleAfter * 10) : 0;
		const startedAt = performance.now();
		tenths = 0;
		const timer = setInterval(() => {
			tenths = Math.floor((performance.now() - startedAt) / 100);
			if (limit && tenths >= limit) settled = true;
		}, 100);
		return () => clearInterval(timer);
	});

	$effect(() => {
		if (!isWorking) untrack(() => onSettle?.(tenths / 10));
	});
</script>

{#snippet drawGlyph()}
	{#if glyph === 'sparkle'}
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
			<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"></path>
			<path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"></path>
		</svg>
	{:else if glyph === 'dot'}
		<span class="dot"></span>
	{:else if typeof glyph === 'function'}
		{@render glyph()}
	{:else}
		{glyph ?? ''}
	{/if}
{/snippet}

{#snippet line()}
	{#if glyph !== 'none'}
		<span bind:this={glyphNode} class="glyph" aria-hidden="true">{@render drawGlyph()}</span>
	{/if}
	<span bind:offsetWidth={stackWidth} class="stack" aria-hidden="true">
		<span bind:offsetWidth={workWidth} class="text work" data-active={isWorking || undefined}>
			<span bind:this={breathNode} class="breath" data-shimmer={sheen || undefined}>
				{#if renderLabel}{@render renderLabel(label, true)}{:else}{label}{/if}
			</span>
		</span>
		<span bind:offsetWidth={doneWidth} class="text done" data-active={!isWorking || undefined}>
			{#if renderLabel}{@render renderLabel(doneText, false)}{:else}{doneText}{/if}
		</span>
	</span>
	{#if showTimer}
		<span
			class="timer"
			data-done={!isWorking || undefined}
			data-glide={glide || undefined}
			style:transform="translateX({timerShift}px)"
			aria-hidden="true"
		>
			{format(tenths)}
		</span>
	{/if}
	{#if collapsible}
		<span class="chevron" data-on={hasTrace || undefined} aria-hidden="true">
			<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
				<path d="M6 9l6 6 6-6"></path>
			</svg>
		</span>
	{/if}
	<span class="sr-only" role="status">{announce}</span>
{/snippet}

<div
	class={['thought-line', className]}
	data-working={isWorking || undefined}
	data-open={(open && hasTrace) || undefined}
	style:--tl-color={color}
	style:--tl-glyph={glyphColor || color}
	style:--tl-font="{fontSize}px"
	style:--tl-settle="{settleDuration}ms"
	style:--tl-blur="{settleBlur}px"
	style:--tl-shimmer="{shimmerDuration}s"
	{style}
>
	{#if collapsible}
		<button
			type="button"
			class="head"
			data-toggle={toggles || undefined}
			aria-expanded={toggles ? open : undefined}
			tabindex={toggles ? 0 : -1}
			onclick={() => toggles && (open = !open)}
		>
			{@render line()}
		</button>
	{:else}
		<div class="head">{@render line()}</div>
	{/if}
	{#if hasTrace}
		<div class="trace" data-open={open || undefined} aria-hidden={!open}>
			<div class="trace-clip">
				<div class="steps">
					{#each steps as text, i (i)}
						{@const done = !isWorking || i < steps.length - 1}
						<div class="step" data-done={done || undefined}>
							<span class="mark" aria-hidden="true">
								{#if done}
									<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
										<path d="M5 12.5l4.5 4.5L19 7"></path>
									</svg>
								{:else}
									<i class="pulse"></i>
								{/if}
							</span>
							<span class="step-text">{text}</span>
						</div>
					{/each}
				</div>
			</div>
		</div>
	{/if}
</div>

<style>
	.thought-line {
		--tl-done: 0.75;
		--tl-timer: 0.55;
		display: inline-flex;
		flex-direction: column;
		align-items: flex-start;
		color: var(--tl-color);
		font-family: var(--nu-font-sans, inherit);
		font-size: var(--tl-font);
		font-weight: 500;
		line-height: 1.2;
	}
	.head {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 0.3em;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		white-space: nowrap;
		cursor: default;
		outline: none;
	}
	.head[data-toggle] {
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	.head[data-toggle]:focus-visible {
		border-radius: 4px;
		outline: 2px solid currentColor;
		outline-offset: 4px;
	}
	.glyph {
		display: inline-flex;
		flex: none;
		width: 1.1em;
		height: 1.1em;
		margin-right: 0.2em;
		color: var(--tl-glyph);
	}
	.glyph :global(svg) {
		display: block;
		width: 100%;
		height: 100%;
	}
	.dot {
		width: 0.5em;
		height: 0.5em;
		margin: auto;
		border-radius: 9999px;
		background: currentColor;
	}
	.stack {
		display: inline-grid;
	}
	/* both labels share one grid cell and cross-fade */
	.text {
		grid-area: 1 / 1;
		width: max-content;
		opacity: 0;
		filter: blur(var(--tl-blur));
		transition:
			opacity var(--tl-settle) cubic-bezier(0.23, 1, 0.32, 1),
			filter var(--tl-settle) cubic-bezier(0.23, 1, 0.32, 1);
	}
	.text[data-active] {
		opacity: 1;
		filter: blur(0);
	}
	.done[data-active] {
		opacity: var(--tl-done);
	}
	.breath {
		display: inline-block;
	}
	[data-working] .breath[data-shimmer] {
		background-image: linear-gradient(
			100deg,
			color-mix(in srgb, var(--tl-color) 50%, transparent) 30%,
			var(--tl-color) 50%,
			color-mix(in srgb, var(--tl-color) 50%, transparent) 70%
		);
		background-position: 125% 0;
		background-size: 250% 100%;
		background-clip: text;
		-webkit-background-clip: text;
		color: transparent;
		-webkit-text-fill-color: transparent;
		animation: shimmer var(--tl-shimmer) linear infinite;
	}
	.timer {
		font-variant-numeric: tabular-nums;
		opacity: var(--tl-timer);
		transition: opacity var(--tl-settle) ease;
	}
	.timer[data-glide] {
		transition:
			opacity var(--tl-settle) ease,
			transform var(--tl-settle) cubic-bezier(0.77, 0, 0.175, 1);
	}
	.timer[data-done] {
		opacity: var(--tl-done);
	}
	.chevron {
		display: inline-flex;
		margin-left: 0.1em;
		opacity: 0;
		transition:
			opacity 200ms ease,
			transform 200ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	.chevron[data-on] {
		opacity: 0.55;
	}
	[data-open] > .head .chevron {
		transform: rotate(180deg);
	}
	.trace {
		display: grid;
		grid-template-rows: 0fr;
		width: 0;
		min-width: 100%;
		transition: grid-template-rows var(--tl-settle) cubic-bezier(0.23, 1, 0.32, 1);
	}
	.trace[data-open] {
		grid-template-rows: 1fr;
	}
	.trace-clip {
		min-height: 0;
		overflow-x: visible;
		overflow-y: clip;
	}
	.steps {
		display: flex;
		flex-direction: column;
		gap: 0.45em;
		width: max-content;
		padding: 0.6em 0 0.2em 1.6em;
		font-size: 0.875em;
		font-weight: 400;
		white-space: nowrap;
	}
	.step {
		display: flex;
		align-items: center;
		gap: 0.5em;
		opacity: 1;
		transform: none;
		transition:
			opacity 200ms cubic-bezier(0.23, 1, 0.32, 1),
			transform 200ms cubic-bezier(0.23, 1, 0.32, 1);
		@starting-style {
			opacity: 0;
			transform: translateY(-4px);
		}
	}
	.mark {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 1em;
		height: 1em;
		opacity: 0.55;
	}
	.pulse {
		display: block;
		width: 0.4em;
		height: 0.4em;
		border-radius: 9999px;
		background: currentColor;
		animation: pulse 1.6s cubic-bezier(0.77, 0, 0.175, 1) infinite;
	}
	.step-text {
		transition: opacity var(--tl-settle) ease;
	}
	.step[data-done] .step-text {
		opacity: 0.55;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@keyframes pulse {
		0%,
		100% {
			opacity: 0.55;
		}
		50% {
			opacity: 1;
		}
	}
	@keyframes shimmer {
		to {
			background-position: -125% 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.text {
			filter: none;
			transition: opacity var(--tl-settle) ease;
		}
		.timer[data-glide] {
			transition: opacity var(--tl-settle) ease;
		}
		.step {
			transform: none;
			transition: opacity 200ms ease;
		}
		.pulse {
			animation-duration: 2.4s;
		}
	}
</style>
