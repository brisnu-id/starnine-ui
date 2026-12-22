<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type StepperText = string | Snippet;

	export interface StepItem {
		content: Snippet;
		title?: StepperText;
		description?: StepperText;
		icon?: Snippet;
	}

	export interface StepIndicatorProps {
		step: number;
		currentStep: number;
		onStepClick: (step: number) => void;
	}

	// a spring that overshoots a little; the style block holds the same curve for CSS
	const spring =
		'linear(0, 0.0603, 0.2033, 0.3821, 0.5633, 0.7258, 0.8584, 0.9574, 1.0242, 1.0634, 1.0809, 1.0828, 1.0747, 1.0613, 1.046, 1.0313, 1.0186, 1.0085, 1.0012, 0.9965, 0.994, 0.9931, 0.9933, 0.9941, 0.9953, 0.9966, 0.9978, 0.9988, 1)';
	const fallbackSpring = 'cubic-bezier(0.34, 1.4, 0.64, 1)';
	const settle = 'cubic-bezier(0.22, 1, 0.36, 1)';

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const toCss = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);
	const springEase = () =>
		typeof CSS !== 'undefined' && CSS.supports?.('transition-timing-function', 'linear(0, 1)')
			? spring
			: fallbackSpring;

	/** Text colour that reads on a hex background; anything else falls back to white. */
	function readableOn(color: string) {
		let hex = String(color || '')
			.trim()
			.replace('#', '');
		if (hex.length === 3) hex = hex.replace(/./g, (char) => char + char);
		if (!/^[0-9a-f]{6}$/i.test(hex)) return '#ffffff';
		const [r, g, b] = [0, 2, 4].map((at) => {
			const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
			return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#0a0a0a' : '#ffffff';
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes, HTMLButtonAttributes } from 'svelte/elements';

	type Status = 'complete' | 'active' | 'upcoming';
	/** One transition: which step is shown, which one is leaving, and which way. */
	interface View {
		step: number;
		previous: number | null;
		direction: number;
		id: number;
	}

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'class' | 'style'> {
		steps: StepItem[];
		/** The current step, 1-based. Set it to control the stepper from outside. */
		step?: number;
		initialStep?: number;
		onStepChange?: (step: number) => void;
		/** Fires when Continue is pressed on the last step. */
		onFinalStepCompleted?: () => void;
		indicator?: 'numbers' | 'dots' | 'bars';
		orientation?: 'horizontal' | 'vertical';
		transition?: 'slide' | 'fade' | 'none';
		/** Only steps that were already reached can be clicked. */
		linear?: boolean;
		disableStepIndicators?: boolean;
		/** Replaces the number badge of each step. */
		renderStepIndicator?: Snippet<[StepIndicatorProps]>;
		showFooter?: boolean;
		backButtonText?: string;
		nextButtonText?: string;
		completeButtonText?: string;
		backButtonProps?: HTMLButtonAttributes;
		nextButtonProps?: HTMLButtonAttributes;
		/** Shown after the last step. */
		completedContent?: Snippet;
		theme?: 'dark' | 'light';
		/** A hex colour for the filled badge, bar and button. */
		accentColor?: string;
		/** The padded card around the stepper. */
		frame?: boolean;
		/** Corner radius of the card, in px. */
		radius?: number;
		/** In px, or any CSS length. */
		width?: number | string;
		class?: string;
		/** Extra class for the card, the step list, the content and the footer. */
		stepCircleContainerClassName?: string;
		stepContainerClassName?: string;
		contentClassName?: string;
		footerClassName?: string;
		style?: string;
	}

	let {
		steps,
		step,
		initialStep = 1,
		onStepChange,
		onFinalStepCompleted,
		indicator = 'numbers',
		orientation = 'horizontal',
		transition = 'slide',
		linear = false,
		disableStepIndicators = false,
		renderStepIndicator,
		showFooter = true,
		backButtonText = 'Kembali',
		nextButtonText = 'Lanjut',
		completeButtonText = 'Selesai',
		backButtonProps = {},
		nextButtonProps = {},
		completedContent,
		theme = 'dark',
		accentColor,
		frame = true,
		radius = 24,
		width = 440,
		class: className,
		stepCircleContainerClassName,
		stepContainerClassName,
		contentClassName,
		footerClassName,
		style,
		...rest
	}: Props = $props();

	const total = $derived(steps.length);
	const controlled = $derived(typeof step === 'number');
	let own = $state(untrack(() => initialStep));
	const current = $derived(clamp(Math.round(controlled ? (step as number) : own), 1, total + 1));
	const completed = $derived(current > total);
	const vertical = $derived(orientation === 'vertical');
	const kind = $derived(vertical ? 'numbers' : indicator);
	const labelled = $derived(steps.some((entry) => entry.title));
	const last = $derived(current === total);

	// a narrow vertical stepper folds its side rail into a row
	let folded = $state(false);
	// a row that cannot fit its titles drops them and keeps the numbers
	let cramped = $state(false);
	const rail = $derived(vertical && !folded);
	const showTitles = $derived(!(cramped && !rail));
	let reached = $state(untrack(() => current));
	let view = $state.raw<View>(untrack(() => ({ step: current, previous: null, direction: 1, id: 0 })));

	$effect.pre(() => {
		const value = current;
		untrack(() => {
			if (value > reached) reached = value;
			if (view.step !== value) {
				view = {
					step: value,
					previous: view.step,
					direction: value > view.step ? 1 : -1,
					id: view.id + 1
				};
			}
		});
	});

	let root = $state<HTMLDivElement>();
	let track = $state<HTMLDivElement>();
	let glider = $state<HTMLSpanElement>();
	let viewport = $state<HTMLDivElement>();
	const segments: HTMLElement[] = [];
	const titleWidths: number[] = [];
	let viewportHeight = 0;
	let gliderPlaced = false;

	function go(target: number) {
		const next = clamp(target, 1, total + 1);
		if (next === current) return;
		if (!controlled) own = next;
		if (next > total) onFinalStepCompleted?.();
		else onStepChange?.(next);
	}

	const reachable = (number: number) =>
		!disableStepIndicators && number !== current && (!linear || number <= Math.min(reached, total));

	const statusOf = (number: number): Status =>
		completed || number < current ? 'complete' : number === current ? 'active' : 'upcoming';

	const nameOf = (entry: StepItem, number: number) =>
		typeof entry.title === 'string' && entry.title ? `Langkah ${number}: ${entry.title}` : `Langkah ${number}`;

	$effect(() => {
		void [vertical, labelled, frame, total, kind];
		const node = root;
		if (!node) return;
		return untrack(() => {
			const measure = () => {
				const narrow = vertical && node.clientWidth < 520;
				folded = narrow;
				if (!track || !labelled || (vertical && !narrow)) {
					cramped = false;
					return;
				}
				const row = segments.slice(0, total);
				// titles keep their natural width only while they are shown
				if (!cramped) {
					row.forEach((segment, index) => {
						const title = segment?.querySelector<HTMLElement>('[data-title]');
						titleWidths[index] = title ? title.scrollWidth + 8 : 0;
					});
				}
				const badges = row.reduce(
					(sum, segment) => sum + (segment?.firstElementChild?.getBoundingClientRect().width ?? 22) + 20,
					0
				);
				const titles = titleWidths.slice(0, total).reduce((sum, value) => sum + (value || 0), 0);
				const room = track.clientWidth - 8 - 4 * Math.max(0, total - 1);
				cramped = badges + titles > room + 0.5;
			};
			measure();
			const observer = new ResizeObserver(measure);
			observer.observe(node);
			return () => observer.disconnect();
		});
	});

	$effect(() => {
		const node = viewport;
		if (!node) return;
		viewportHeight = node.offsetHeight;
		const observer = new ResizeObserver(() => (viewportHeight = node.offsetHeight));
		observer.observe(node);
		return () => observer.disconnect();
	});

	const viewId = $derived(view.id);

	// play the pane transition of the step that just changed
	$effect(() => {
		const id = viewId;
		untrack(() => {
			if (id === 0) return;
			const incoming = viewport?.querySelector<HTMLElement>(':scope > [data-pane="current"]') ?? null;
			const leaving = viewport?.querySelector<HTMLElement>(':scope > [data-pane="leaving"]') ?? null;
			const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
			const mode = transition === 'none' ? 'none' : reduced ? 'fade' : transition;
			const finish = () => {
				if (view.id === id && view.previous !== null) view = { ...view, previous: null };
			};
			if (leaving && incoming && leaving.contains(document.activeElement)) {
				incoming.focus({ preventScroll: true });
			}
			if (!viewport || typeof viewport.animate !== 'function' || mode === 'none') {
				finish();
				return;
			}
			for (const element of [viewport, incoming, leaving]) {
				element?.getAnimations().forEach((animation) => animation.cancel());
			}
			const ease = springEase();
			const from = viewportHeight;
			const to = viewport.offsetHeight;
			if (Math.abs(from - to) > 0.5) {
				viewport.animate([{ height: `${from}px` }, { height: `${to}px` }], {
					duration: reduced ? 200 : 560,
					easing: reduced ? settle : ease
				});
			}
			const axis = vertical ? 'Y' : 'X';
			const shift = mode === 'slide' ? 36 : 0;
			if (incoming) {
				if (shift) {
					incoming.animate(
						[{ transform: `translate${axis}(${view.direction * shift}px)` }, { transform: 'none' }],
						{ duration: 560, easing: ease }
					);
				}
				incoming.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], {
					duration: 420,
					easing: 'ease-out'
				});
			}
			if (!leaving) {
				finish();
				return;
			}
			leaving.animate([{ opacity: 1 }, { opacity: 0 }], {
				duration: 140,
				easing: 'cubic-bezier(0.2, 0, 0.4, 1)',
				fill: 'forwards'
			});
			const exit = leaving.animate(
				[{ transform: 'none' }, { transform: `translate${axis}(${-view.direction * shift}px)` }],
				{ duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }
			);
			exit.onfinish = finish;
		});
	});

	// slide the highlight under the current step
	$effect(() => {
		void [current, total, completed, kind, labelled, vertical, folded, cramped];
		const list = track;
		const mark = glider;
		if (!list || !mark) return;
		return untrack(() => {
			const place = (animate: boolean) => {
				const segment = segments[Math.min(current, total) - 1];
				if (!segment) return;
				const ease = springEase();
				mark.style.transition = animate
					? `transform 560ms ${ease}, width 560ms ${ease}, height 560ms ${ease}, opacity 200ms ease`
					: 'opacity 200ms ease';
				mark.style.transform = `translate3d(${segment.offsetLeft}px, ${segment.offsetTop}px, 0)`;
				mark.style.width = `${segment.offsetWidth}px`;
				mark.style.height = `${segment.offsetHeight}px`;
				mark.style.opacity = completed ? '0' : '1';
			};
			place(gliderPlaced && !matchMedia('(prefers-reduced-motion: reduce)').matches);
			gliderPlaced = true;
			const observer = new ResizeObserver(() => place(false));
			observer.observe(list);
			return () => observer.disconnect();
		});
	});

	const panes = $derived(
		view.previous !== null
			? [
					{ key: view.id - 1, step: view.previous, leaving: true },
					{ key: view.id, step: view.step, leaving: false }
				]
			: [{ key: view.id, step: view.step, leaving: false }]
	);

	// the class and click handler of a button prop are merged with ours, the rest is spread
	const splitButton = ({ class: extra, onclick, ...others }: HTMLButtonAttributes) => ({
		extra,
		onclick,
		others
	});
	const back = $derived(splitButton(backButtonProps));
	const next = $derived(splitButton(nextButtonProps));

	function onBack(event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement }) {
		back.onclick?.(event);
		if (!event.defaultPrevented) go(current - 1);
	}

	function onNext(event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement }) {
		next.onclick?.(event);
		if (!event.defaultPrevented) go(current + 1);
	}
</script>

{#snippet text(value: StepperText | undefined)}
	{#if typeof value === 'function'}{@render value()}{:else}{value}{/if}
{/snippet}

{#snippet titles(entry: StepItem, status: Status)}
	{#if entry.title && showTitles}
		<span class={['titles', { lead: rail }]}>
			<span class="title" data-status={status} data-title>{@render text(entry.title)}</span>
			{#if rail && entry.description}
				<span class="description">{@render text(entry.description)}</span>
			{/if}
		</span>
	{/if}
{/snippet}

{#snippet tick()}
	<svg class="icon check" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
		<path d="M5 12.5l4.5 4.5L19 7" pathLength="1" />
	</svg>
{/snippet}

<div
	{...rest}
	bind:this={root}
	class={['stepper', frame ? 'framed' : 'bare', { rail }, stepCircleContainerClassName, className]}
	data-theme={theme}
	data-completed={completed ? '' : undefined}
	style:--stepper-radius="{Math.max(0, radius)}px"
	style:--stepper-width={toCss(width)}
	style:--stepper-solid={accentColor}
	style:--stepper-solid-ink={accentColor ? readableOn(accentColor) : undefined}
	{style}
>
	<div class={['header', { padded: kind !== 'numbers', side: rail }, stepContainerClassName]}>
		{#if kind === 'dots'}
			<div class="dots">
				{#each steps as entry, index (index)}
					{@const number = index + 1}
					<button
						type="button"
						class="dot"
						aria-label={nameOf(entry, number)}
						aria-current={number === current ? 'step' : undefined}
						disabled={!reachable(number)}
						onclick={() => go(number)}
					>
						<span class="dot-mark" data-status={statusOf(number)}></span>
					</button>
				{/each}
			</div>
		{:else if kind === 'bars'}
			<div class="bars">
				{#each steps as entry, index (index)}
					{@const number = index + 1}
					<button
						type="button"
						class="bar"
						aria-label={nameOf(entry, number)}
						aria-current={number === current ? 'step' : undefined}
						disabled={!reachable(number)}
						onclick={() => go(number)}
					>
						<span class="bar-track">
							<span class="bar-fill" data-filled={completed || number <= current ? '' : undefined}></span>
						</span>
					</button>
				{/each}
			</div>
		{:else}
			<div bind:this={track} class={['track', { stacked: rail }]}>
				<span bind:this={glider} class="glider" aria-hidden="true"></span>
				{#each steps as entry, index (index)}
					{@const number = index + 1}
					{@const status = statusOf(number)}
					{#if renderStepIndicator}
						<div bind:this={segments[index]} class={['segment', rail ? 'stacked' : 'row']} data-status={status}>
							{@render renderStepIndicator({
								step: number,
								currentStep: current,
								onStepClick: (clicked) => go(clicked)
							})}
							{@render titles(entry, status)}
						</div>
					{:else}
						<button
							bind:this={segments[index]}
							type="button"
							class={['segment', rail ? 'stacked' : 'row']}
							data-status={status}
							aria-label={nameOf(entry, number)}
							aria-current={number === current ? 'step' : undefined}
							disabled={!reachable(number)}
							onclick={() => go(number)}
						>
							<span class="badge" data-status={status}>
								{#if status === 'complete'}
									{@render tick()}
								{:else if entry.icon}
									{@render entry.icon()}
								{:else}
									{number}
								{/if}
							</span>
							{@render titles(entry, status)}
						</button>
					{/if}
				{/each}
			</div>
		{/if}
	</div>

	<div class={['body', { beside: rail }]}>
		<div bind:this={viewport} class={['viewport', contentClassName]} aria-live="polite">
			{#each panes as pane (pane.key)}
				<div
					class={['pane', { leaving: pane.leaving }]}
					data-pane={pane.leaving ? 'leaving' : 'current'}
					aria-hidden={pane.leaving ? 'true' : undefined}
					tabindex="-1"
				>
					{#if pane.step > total}
						{@render completedContent?.()}
					{:else}
						<div class="content">{@render steps[pane.step - 1]?.content()}</div>
					{/if}
				</div>
			{/each}
		</div>

		{#if showFooter}
			<div class="footer-wrap" data-hidden={completed ? '' : undefined} aria-hidden={completed ? true : undefined}>
				<div class="footer-clip">
					<div class={['footer', footerClassName]}>
						<button
							type="button"
							{...back.others}
							class={['button', 'back', back.extra]}
							data-hidden={current <= 1 ? '' : undefined}
							tabindex={completed ? -1 : back.others.tabindex}
							onclick={onBack}
						>
							<svg class="icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
								<path d="M15 5l-7 7 7 7" />
							</svg>
							<span>{backButtonText}</span>
						</button>
						<button
							type="button"
							{...next.others}
							class={['button', 'next', next.extra]}
							tabindex={completed ? -1 : next.others.tabindex}
							onclick={onNext}
						>
							<span>{last ? completeButtonText : nextButtonText}</span>
							{#if last}
								{@render tick()}
							{:else}
								<svg class="icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
									<path d="M9 5l7 7-7 7" />
								</svg>
							{/if}
						</button>
					</div>
				</div>
			</div>
		{/if}
	</div>

	{#if frame}
		<span class="rim" aria-hidden="true"></span>
	{/if}
</div>

<style>
	.stepper {
		--stepper-spring: cubic-bezier(0.34, 1.4, 0.64, 1);
		--stepper-settle: cubic-bezier(0.22, 1, 0.36, 1);
		--stepper-well-radius: max(6px, calc(var(--stepper-radius) - 8px));
		--stepper-tile-radius: max(4px, calc(var(--stepper-well-radius) - 4px));

		--stepper-frame: rgb(23 23 23 / 0.72);
		--stepper-frame-edge: rgb(255 255 255 / 0.08);
		--stepper-frame-highlight: rgb(255 255 255 / 0.07);
		--stepper-frame-shadow:
			0 22px 44px -20px rgb(0 0 0 / 0.8), 0 6px 16px -8px rgb(0 0 0 / 0.5);
		--stepper-tile: linear-gradient(180deg, #2e2e2e 0%, #1f1f1f 100%);
		--stepper-tile-edge: rgb(255 255 255 / 0.07);
		--stepper-tile-highlight: rgb(255 255 255 / 0.12);
		--stepper-tile-shadow: 0 4px 10px -4px rgb(0 0 0 / 0.7);
		--stepper-well: rgb(255 255 255 / 0.07);
		--stepper-track: rgb(255 255 255 / 0.1);
		--stepper-ink: #fafafa;
		--stepper-muted: rgb(250 250 250 / 0.55);
		--stepper-faint: rgb(255 255 255 / 0.22);
		--stepper-solid: var(--nu-brand-500, #19b378);
		--stepper-solid-ink: #ffffff;
		--stepper-hover: brightness(1.12);
		--stepper-hover-fill: rgb(255 255 255 / 0.04);
		--stepper-solid-hover: brightness(0.9);
		--stepper-press: brightness(0.85);

		position: relative;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: min(100%, var(--stepper-width));
		max-width: 100%;
		min-width: 0;
		border-radius: var(--stepper-radius);
		color: var(--stepper-ink);
		font-family: var(--nu-font-sans, system-ui, sans-serif);
		-webkit-tap-highlight-color: transparent;
	}
	@supports (transition-timing-function: linear(0, 1)) {
		.stepper {
			--stepper-spring: linear(
				0,
				0.0603,
				0.2033,
				0.3821,
				0.5633,
				0.7258,
				0.8584,
				0.9574,
				1.0242,
				1.0634,
				1.0809,
				1.0828,
				1.0747,
				1.0613,
				1.046,
				1.0313,
				1.0186,
				1.0085,
				1.0012,
				0.9965,
				0.994,
				0.9931,
				0.9933,
				0.9941,
				0.9953,
				0.9966,
				0.9978,
				0.9988,
				1
			);
		}
	}
	.stepper[data-theme='light'] {
		--stepper-frame: rgb(244 244 244 / 0.8);
		--stepper-frame-edge: rgb(10 10 10 / 0.07);
		--stepper-frame-highlight: rgb(255 255 255 / 0.95);
		--stepper-frame-shadow:
			0 22px 44px -22px rgb(10 10 10 / 0.3), 0 6px 16px -10px rgb(10 10 10 / 0.16);
		--stepper-tile: linear-gradient(180deg, #ffffff 0%, #fafafa 100%);
		--stepper-tile-edge: rgb(10 10 10 / 0.08);
		--stepper-tile-highlight: #ffffff;
		--stepper-tile-shadow: 0 4px 10px -5px rgb(10 10 10 / 0.25);
		--stepper-well: rgb(10 10 10 / 0.05);
		--stepper-track: rgb(10 10 10 / 0.08);
		--stepper-ink: var(--nu-ink, #0a0a0a);
		--stepper-muted: rgb(10 10 10 / 0.55);
		--stepper-faint: rgb(10 10 10 / 0.16);
		--stepper-hover: brightness(0.97);
		--stepper-hover-fill: rgb(10 10 10 / 0.035);
		--stepper-press: brightness(0.92);
	}
	.rail {
		flex-direction: row;
		align-items: stretch;
	}
	.framed {
		--stepper-bleed: 20px;
		--stepper-inset: 12px;
		--stepper-pad: 8px;
		padding: var(--stepper-pad);
		background: var(--stepper-frame);
		box-shadow: var(--stepper-frame-shadow);
		backdrop-filter: blur(20px) saturate(1.6);
	}
	.bare {
		--stepper-bleed: 8px;
		--stepper-inset: 0px;
		--stepper-pad: 0px;
	}
	.rim {
		position: absolute;
		inset: 0;
		z-index: 2;
		border-radius: inherit;
		box-shadow:
			inset 0 0 0 1px var(--stepper-frame-edge),
			inset 0 1px 0 var(--stepper-frame-highlight);
		pointer-events: none;
	}

	.header.padded {
		padding: var(--stepper-inset) var(--stepper-inset) 0;
	}
	.header.side {
		display: flex;
		flex: none;
		width: 212px;
		max-width: 42%;
	}

	/* the numbered row, or the rail when vertical */
	.track {
		position: relative;
		display: flex;
		gap: 4px;
		padding: 4px;
		border-radius: var(--stepper-well-radius);
		background: var(--stepper-well);
	}
	.track.stacked {
		flex: 1;
		flex-direction: column;
	}
	.glider {
		position: absolute;
		top: 0;
		left: 0;
		border-radius: var(--stepper-tile-radius);
		background: var(--stepper-tile);
		box-shadow:
			inset 0 0 0 1px var(--stepper-tile-edge),
			inset 0 1px 0 var(--stepper-tile-highlight),
			var(--stepper-tile-shadow);
		opacity: 0;
		pointer-events: none;
	}
	.segment {
		position: relative;
		box-sizing: border-box;
		display: flex;
		min-width: 0;
		border: 0;
		border-radius: var(--stepper-tile-radius);
		background: transparent;
		color: var(--stepper-muted);
		font: inherit;
		cursor: pointer;
		transition: background-color 0.2s ease;
	}
	.segment:disabled {
		cursor: default;
	}
	.segment.row {
		flex: 1 1 auto;
		align-items: center;
		justify-content: center;
		gap: 8px;
		height: 40px;
		padding: 0 10px;
	}
	.segment.stacked {
		flex: none;
		align-items: flex-start;
		justify-content: flex-start;
		gap: 10px;
		height: auto;
		padding: 10px;
	}
	.badge {
		display: grid;
		flex: none;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		color: var(--stepper-muted);
		font-size: 11.5px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		line-height: 1;
		box-shadow: inset 0 0 0 1px var(--stepper-faint);
		transition:
			background-color 0.15s ease,
			box-shadow 0.15s ease,
			color 0.15s ease;
	}
	.badge[data-status='active'] {
		color: var(--stepper-ink);
		box-shadow: inset 0 0 0 1.5px var(--stepper-ink);
	}
	.badge[data-status='complete'] {
		background: var(--stepper-solid);
		color: var(--stepper-solid-ink);
		box-shadow: none;
	}
	.titles {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		text-align: left;
	}
	.titles.lead {
		padding-top: 3px;
	}
	.title {
		overflow: hidden;
		color: var(--stepper-ink);
		font-size: 13px;
		font-weight: 600;
		line-height: 1.2;
		text-overflow: ellipsis;
		white-space: nowrap;
		transition: color 0.2s ease;
	}
	.title[data-status='upcoming'],
	.description {
		color: var(--stepper-muted);
	}
	.description {
		overflow: hidden;
		font-size: 12px;
		line-height: 1.35;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.dots {
		display: flex;
		justify-content: center;
		gap: 2px;
	}
	.dot {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		cursor: pointer;
	}
	.dot:disabled,
	.bar:disabled {
		cursor: default;
	}
	.dot-mark {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--stepper-faint);
		transition:
			background-color 0.25s ease,
			transform 0.45s var(--stepper-spring);
	}
	.dot-mark[data-status='active'] {
		background: var(--stepper-solid);
		transform: scale(1.3);
	}
	.dot-mark[data-status='complete'] {
		background: var(--stepper-muted);
	}
	.bars {
		display: flex;
		gap: 6px;
	}
	.bar {
		display: flex;
		flex: 1;
		align-items: center;
		height: 18px;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
	}
	.bar-track {
		position: relative;
		width: 100%;
		height: 4px;
		overflow: hidden;
		border-radius: 4px;
		background: var(--stepper-track);
	}
	.bar-fill {
		position: absolute;
		inset: 0;
		background: var(--stepper-solid);
		transform: scaleX(0);
		transform-origin: left;
		transition: transform 560ms var(--stepper-spring);
	}
	.bar-fill[data-filled] {
		transform: none;
	}
	@media (hover: hover) {
		.segment:not(:disabled):hover {
			background: var(--stepper-hover-fill);
		}
		.dot:not(:disabled):hover .dot-mark {
			transform: scale(1.3);
		}
		.bar:not(:disabled):hover .bar-track {
			background: var(--stepper-faint);
		}
	}
	.segment:focus-visible,
	.dot:focus-visible,
	.bar:focus-visible,
	.button:focus-visible {
		outline: 2px solid var(--stepper-ink);
		outline-offset: 2px;
	}

	.body {
		display: flex;
		flex-direction: column;
		min-width: 0;
		padding: 20px var(--stepper-inset) var(--stepper-inset);
	}
	.body.beside {
		flex: 1;
		padding: var(--stepper-inset) var(--stepper-inset) var(--stepper-inset) 20px;
	}
	.viewport {
		position: relative;
		margin: -6px calc(var(--stepper-bleed) * -1);
		overflow: hidden;
	}
	.pane {
		box-sizing: border-box;
		padding: 6px var(--stepper-bleed);
		outline: none;
	}
	.leaving {
		position: absolute;
		top: 0;
		right: 0;
		left: 0;
		pointer-events: none;
	}
	.content {
		min-width: 0;
	}

	.footer-wrap {
		display: grid;
		grid-template-rows: 1fr;
		transition:
			grid-template-rows 480ms var(--stepper-spring),
			opacity 0.2s ease;
	}
	.footer-wrap[data-hidden] {
		grid-template-rows: 0fr;
		opacity: 0;
		pointer-events: none;
	}
	.footer-clip {
		min-height: 0;
	}
	.footer-wrap[data-hidden] .footer-clip {
		overflow: hidden;
	}
	.footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding-top: 20px;
	}
	.button {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 6px;
		height: 38px;
		padding: 0 14px;
		border: 0;
		border-radius: max(8px, calc(var(--stepper-radius) * 0.5));
		font: inherit;
		font-size: 13.5px;
		font-weight: 600;
		line-height: 1;
		cursor: pointer;
		transition:
			filter 0.2s ease,
			transform 0.2s ease,
			opacity 0.2s ease;
	}
	.button:disabled {
		cursor: not-allowed;
		opacity: 0.4;
	}
	.back {
		padding-left: 10px;
		background: var(--stepper-tile);
		color: var(--stepper-ink);
		box-shadow:
			inset 0 0 0 1px var(--stepper-tile-edge),
			inset 0 1px 0 var(--stepper-tile-highlight),
			var(--stepper-tile-shadow);
	}
	.back:hover:enabled {
		filter: var(--stepper-hover);
	}
	.back[data-hidden] {
		visibility: hidden;
		opacity: 0;
		transition:
			opacity 0.2s ease,
			visibility 0s 0.2s;
	}
	.next {
		margin-left: auto;
		padding-right: 11px;
		background: var(--stepper-solid);
		color: var(--stepper-solid-ink);
		box-shadow: 0 4px 12px -6px rgb(0 0 0 / 0.5);
	}
	.next:hover:enabled {
		filter: var(--stepper-solid-hover);
	}
	.button:active:enabled {
		filter: var(--stepper-press);
		transform: scale(0.96);
		transition-duration: 0s;
	}

	.icon {
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.check {
		stroke-width: 2.4;
	}
	.check path {
		stroke-dasharray: 1;
		animation: draw 360ms var(--stepper-settle);
	}
	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.dot-mark,
		.bar-fill,
		.footer-wrap {
			transition-duration: 0.01ms;
		}
		.check path {
			animation: none;
		}
	}
</style>
