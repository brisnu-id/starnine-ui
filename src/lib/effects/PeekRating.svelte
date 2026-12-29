<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type PeekRatingShape = 'star' | 'heart' | 'bolt';

	// 24x24 filled glyphs
	const shapes: Record<PeekRatingShape, string> = {
		star: 'M13.7276 3.44418L15.4874 6.99288C15.7274 7.48687 16.3673 7.9607 16.9073 8.05143L20.0969 8.58575C22.1367 8.92853 22.6167 10.4206 21.1468 11.8925L18.6671 14.3927C18.2471 14.8161 18.0172 15.6327 18.1471 16.2175L18.8571 19.3125C19.417 21.7623 18.1271 22.71 15.9774 21.4296L12.9877 19.6452C12.4478 19.3226 11.5579 19.3226 11.0079 19.6452L8.01827 21.4296C5.8785 22.71 4.57865 21.7522 5.13859 19.3125L5.84851 16.2175C5.97849 15.6327 5.74852 14.8161 5.32856 14.3927L2.84884 11.8925C1.389 10.4206 1.85895 8.92853 3.89872 8.58575L7.08837 8.05143C7.61831 7.9607 8.25824 7.48687 8.49821 6.99288L10.258 3.44418C11.2179 1.51861 12.7777 1.51861 13.7276 3.44418Z',
		heart:
			'M10.4107 19.9677C7.58942 17.858 2 13.0348 2 8.69444C2 5.82563 4.10526 3.5 7 3.5C8.5 3.5 10 4 12 6C14 4 15.5 3.5 17 3.5C19.8947 3.5 22 5.82563 22 8.69444C22 13.0348 16.4106 17.858 13.5893 19.9677C12.6399 20.6776 11.3601 20.6776 10.4107 19.9677Z',
		bolt: 'M5.22576 11.3294L12.224 2.34651C12.7713 1.64397 13.7972 2.08124 13.7972 3.01707V9.96994C13.7972 10.5305 14.1995 10.985 14.6958 10.985H18.0996C18.8729 10.985 19.2851 12.0149 18.7742 12.6706L11.776 21.6535C11.2287 22.356 10.2028 21.9188 10.2028 20.9829V14.0301C10.2028 13.4695 9.80048 13.015 9.3042 13.015H5.90035C5.12711 13.015 4.71494 11.9851 5.22576 11.3294Z'
	};
	const easeOut = 'cubic-bezier(0.23, 1, 0.32, 1)';
	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Controlled rating; leave it out and the component keeps its own. */
		value?: number;
		/** Initial rating when uncontrolled. */
		defaultValue?: number;
		onChange?: (value: number) => void;
		/** The rating under the pointer, or null once it leaves. */
		onPreview?: (value: number | null) => void;
		/** Number of icons. */
		count?: number;
		shape?: PeekRatingShape;
		/** Your own icon in place of the shape. */
		icon?: Snippet | string | number | null;
		/** Text for each rating, shown in the tip and spoken. */
		labels?: string[];
		/** Any CSS colour. */
		activeColor?: string;
		idleColor?: string;
		tipColor?: string;
		tipTextColor?: string;
		/** Icon size in px. */
		size?: number;
		/** How far the previewed icons rise, in px. */
		lift?: number;
		/** Scale of the icon under the pointer. */
		magnify?: number;
		/** Duration of the rise, in ms. */
		riseDuration?: number;
		/** Scale the chosen icon pops to; 1 or less turns it off. */
		popScale?: number;
		showTip?: boolean;
		/** Choosing the current rating again clears it. */
		allowClear?: boolean;
		readOnly?: boolean;
		disabled?: boolean;
		ariaLabel?: string;
		class?: string;
	}

	let {
		value: valueProp,
		defaultValue = 0,
		onChange,
		onPreview,
		count = 5,
		shape = 'star',
		icon,
		labels = [],
		activeColor = 'var(--nu-brand-500, #19b378)',
		idleColor = 'rgb(10 10 10 / 0.18)',
		tipColor = 'var(--nu-ink, #0a0a0a)',
		tipTextColor = '#ffffff',
		size = 28,
		lift = 6,
		magnify = 1.15,
		riseDuration = 320,
		popScale = 1.3,
		showTip = true,
		allowClear = true,
		readOnly = false,
		disabled = false,
		ariaLabel = 'Penilaian',
		class: className
	}: Props = $props();

	let inner = $state(untrack(() => defaultValue));
	// index of the icon under the pointer
	let hover = $state<number | null>(null);
	// a rating was just chosen, so the preview stays off until the pointer moves to another icon
	let settled = $state(false);
	// no transitions, after a key press
	let instant = $state(false);
	let reduce = $state(false);
	let rtl = $state(false);
	let rowWidth = $state(0);
	let tipAt = $state(0);
	// the tip jumps to its place instead of sliding in from where it last was
	let tipJump = $state(false);
	let row = $state<HTMLDivElement>();
	let tip = $state<HTMLSpanElement>();
	const buttons = $state<(HTMLElement | undefined)[]>([]);
	const glyphs = $state<(HTMLElement | undefined)[]>([]);

	let pressing = false;
	let pointerId: number | null = null;
	let rect: DOMRect | null = null;

	const value = $derived(clamp(valueProp ?? inner, 0, count));
	const interactive = $derived(!readOnly && !disabled);
	const peek = $derived(hover !== null && !settled ? hover : null);
	const lit = $derived(peek === null ? value : peek + 1);
	const gap = $derived(Math.round(size * 0.22));
	const slot = $derived(rowWidth ? rowWidth / count : size + gap);
	const tipX = $derived(slot * ((rtl ? count - 1 - tipAt : tipAt) + 0.5));
	const tipRoom = $derived(interactive && showTip ? Math.round(size * 0.9) : 0);

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	// drop `tipJump` once the tip has been laid out in its new place without a transition
	$effect(() => {
		if (!tipJump) return;
		void tip?.offsetWidth;
		tipJump = false;
	});

	// a pointer that leaves the window or a hidden tab must not leave a preview behind
	$effect(() => {
		const reset = () => {
			pressing = false;
			pointerId = null;
			setHover(null);
		};
		const onVisibility = () => {
			if (document.hidden) reset();
		};
		document.addEventListener('visibilitychange', onVisibility);
		window.addEventListener('blur', reset);
		return () => {
			document.removeEventListener('visibilitychange', onVisibility);
			window.removeEventListener('blur', reset);
		};
	});

	function setHover(index: number | null) {
		if (index === hover) return;
		if (index !== null) {
			if (peek === null) tipJump = true;
			settled = false;
			tipAt = index;
		}
		hover = index;
		onPreview?.(index === null ? null : index + 1);
	}

	function measure() {
		if (!row) return;
		rect = row.getBoundingClientRect();
		rtl = getComputedStyle(row).direction === 'rtl';
	}

	function indexAt(x: number, y: number) {
		if (!rect || !rect.width) return null;
		// a press that drifts far above or below the row cancels
		if (pressing && (y < rect.top - size || y > rect.bottom + size)) return null;
		const index = clamp(Math.floor(((x - rect.left) / rect.width) * count), 0, count - 1);
		return rtl ? count - 1 - index : index;
	}

	function commit(next: number, pop = true) {
		if (valueProp === undefined) inner = next;
		onChange?.(next);
		settled = true;
		const glyph = glyphs[next - 1];
		if (pop && next > 0 && popScale > 1 && glyph && !reduce) {
			glyph.getAnimations().forEach((animation) => animation.cancel());
			glyph.animate(
				[
					{ transform: 'scale(1)', easing: easeOut },
					{ transform: `scale(${popScale})`, offset: 0.35, easing: easeOut },
					{ transform: 'scale(1)' }
				],
				{ duration: 300 }
			);
		}
	}

	function enter(event: PointerEvent) {
		if (!interactive || event.pointerType !== 'mouse') return;
		instant = false;
		measure();
	}

	function press(event: PointerEvent & { currentTarget: HTMLDivElement }) {
		if (!interactive || event.button !== 0 || pointerId !== null) return;
		instant = false;
		try {
			event.currentTarget.setPointerCapture(event.pointerId);
		} catch {
			// synthetic events have no active pointer to capture
		}
		pointerId = event.pointerId;
		pressing = true;
		measure();
		setHover(indexAt(event.clientX, event.clientY));
	}

	function move(event: PointerEvent) {
		if (!interactive) return;
		if (event.pointerType !== 'mouse' && !pressing) return;
		if (pressing && event.pointerId !== pointerId) return;
		if (!pressing && !rect) measure();
		setHover(indexAt(event.clientX, event.clientY));
	}

	function release(event: PointerEvent) {
		if (!pressing || event.pointerId !== pointerId) return;
		pressing = false;
		pointerId = null;
		if (event.type === 'pointerup' && hover !== null) {
			const next = hover + 1;
			commit(allowClear && next === value ? 0 : next);
		}
		if (event.pointerType !== 'mouse') setHover(null);
	}

	function keydown(event: KeyboardEvent) {
		if (!interactive) return;
		const floor = allowClear ? 0 : 1;
		let next: number;
		switch (event.key) {
			case 'ArrowRight':
			case 'ArrowUp':
				next = clamp(value + 1, floor, count);
				break;
			case 'ArrowLeft':
			case 'ArrowDown':
				next = clamp(value - 1, floor, count);
				break;
			case 'Home':
				next = 1;
				break;
			case 'End':
				next = count;
				break;
			case 'Backspace':
			case 'Delete':
				if (!allowClear) return;
				next = 0;
				break;
			case ' ':
			case 'Enter': {
				const index = buttons.indexOf(event.target as HTMLElement);
				if (index === -1) return;
				next = allowClear && index + 1 === value ? 0 : index + 1;
				break;
			}
			default:
				return;
		}
		event.preventDefault();
		instant = true;
		hover = null;
		commit(next, false);
		buttons[Math.max(next, 1) - 1]?.focus();
	}
</script>

<div
	class={['peek-rating', className]}
	role={readOnly ? 'img' : 'radiogroup'}
	aria-label={readOnly ? `${value} dari ${count}` : ariaLabel}
	aria-disabled={disabled || undefined}
	data-instant={instant || undefined}
	style:--pr-active={activeColor}
	style:--pr-idle={idleColor}
	style:--pr-tip={tipColor}
	style:--pr-tip-text={tipTextColor}
	style:--pr-size="{size}px"
	style:--pr-gap="{gap}px"
	style:--pr-room="{lift + tipRoom}px"
	style:--pr-rise="{riseDuration}ms"
	style:--pr-ease={easeOut}
	onkeydown={readOnly ? undefined : keydown}
>
	<div
		bind:this={row}
		bind:clientWidth={rowWidth}
		class="row"
		role="presentation"
		onpointerenter={enter}
		onpointerdown={press}
		onpointermove={move}
		onpointerup={release}
		onpointercancel={release}
		onlostpointercapture={release}
		onpointerleave={() => {
			if (!pressing) setHover(null);
		}}
	>
		{#if interactive && showTip}
			<span
				bind:this={tip}
				class="tip"
				aria-hidden="true"
				data-show={peek !== null || undefined}
				data-jump={tipJump || undefined}
				style:transform="translate({tipX}px, 0) translateX(-50%)"
			>
				{labels[tipAt] ?? tipAt + 1}
			</span>
		{/if}
		{#each { length: count } as _, i (i)}
			{@const checked = value === i + 1}
			{@const raised = peek !== null && !reduce && i <= peek}
			<svelte:element
				this={readOnly ? 'span' : 'button'}
				bind:this={buttons[i]}
				class="star"
				type={readOnly ? undefined : 'button'}
				role={readOnly ? undefined : 'radio'}
				aria-checked={readOnly ? undefined : checked}
				aria-label={readOnly
					? undefined
					: labels[i]
						? `${i + 1} dari ${count}, ${labels[i]}`
						: `${i + 1} dari ${count}`}
				aria-hidden={readOnly || undefined}
				tabindex={!interactive ? -1 : (value === 0 ? i === 0 : checked) ? 0 : -1}
			>
				<span
					class="lift"
					style:transform={raised
						? `translateY(${-lift}px) scale(${i === peek ? magnify : 1})`
						: undefined}
				>
					<span bind:this={glyphs[i]} class="glyph" data-lit={i < lit}>
						{#if icon != null}
							{#if typeof icon === 'function'}
								{@render icon()}
							{:else}
								{icon}
							{/if}
						{:else}
							<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
								<path
									d={shapes[shape] ?? shapes.star}
									stroke="currentColor"
									stroke-width="1.5"
									stroke-linecap="round"
									stroke-linejoin="round"
								></path>
							</svg>
						{/if}
					</span>
				</span>
			</svelte:element>
		{/each}
	</div>
</div>

<style>
	.peek-rating {
		display: inline-flex;
		font-family: var(--nu-font-sans, inherit);
		color: inherit;
	}
	.peek-rating[aria-disabled] {
		pointer-events: none;
		opacity: 0.5;
	}
	.row {
		position: relative;
		display: inline-flex;
		align-items: flex-end;
		padding-top: var(--pr-room);
		user-select: none;
		touch-action: pan-y;
		-webkit-tap-highlight-color: transparent;
		-webkit-touch-callout: none;
	}
	.tip {
		position: absolute;
		top: 0;
		left: 0;
		display: inline-flex;
		align-items: center;
		height: calc(var(--pr-size) * 0.6);
		padding: 0 calc(var(--pr-size) * 0.3);
		border-radius: 999px;
		background: var(--pr-tip);
		color: var(--pr-tip-text);
		font-size: calc(var(--pr-size) * 0.38);
		font-weight: 600;
		letter-spacing: 0.01em;
		line-height: 1;
		white-space: nowrap;
		box-shadow: 0 2px 10px rgb(0 0 0 / 0.18);
		opacity: 0;
		pointer-events: none;
		transition:
			transform var(--pr-rise) var(--pr-ease),
			opacity 180ms ease;
	}
	.tip[data-show] {
		opacity: 1;
	}
	.tip[data-jump] {
		transition: opacity 180ms ease;
	}
	.star {
		display: grid;
		place-items: center;
		width: calc(var(--pr-size) + var(--pr-gap));
		height: calc(var(--pr-size) + 8px);
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		outline: none;
		touch-action: manipulation;
	}
	@media (hover: hover) and (pointer: fine) {
		.star {
			cursor: pointer;
		}
	}
	@media (pointer: coarse) {
		.star {
			min-width: 44px;
			min-height: 44px;
		}
	}
	.star:focus-visible {
		border-radius: var(--nu-radius-control, 4px);
		outline: 2px solid color-mix(in srgb, var(--pr-active) 70%, transparent);
		outline-offset: 2px;
	}
	.lift {
		display: block;
		transform-origin: bottom;
		transition: transform var(--pr-rise) var(--pr-ease);
	}
	.glyph {
		display: block;
		width: var(--pr-size);
		height: var(--pr-size);
		color: var(--pr-idle);
		transition: color 160ms ease;
	}
	.glyph[data-lit='true'] {
		color: var(--pr-active);
	}
	.glyph :global(svg) {
		display: block;
		width: 100%;
		height: 100%;
	}
	[data-instant] :is(.tip, .lift, .glyph) {
		transition-duration: 0ms;
	}
	@media (prefers-reduced-motion: reduce) {
		.tip {
			transition: opacity 180ms ease;
		}
		.lift {
			transition: none;
		}
	}
</style>
