<script module lang="ts">
	import type { Snippet } from 'svelte';

	export interface GlideSelectOption {
		value: string;
		label: Snippet | string | number | null;
		/** Small text at the end of the row. */
		tag?: string;
	}

	type Phase = 'closed' | 'open' | 'closing';

	// trigger height, row height and font size, in px
	const sizes = {
		sm: { chip: 28, row: 26, font: 12 },
		md: { chip: 32, row: 30, font: 13 },
		lg: { chip: 44, row: 40, font: 14 }
	};
	// space between rows, and between the trigger and the menu, in px
	const rowGap = 1;
	const menuGap = 6;

	const normalise = (option: string | GlideSelectOption): GlideSelectOption =>
		typeof option === 'string' ? { value: option, label: option } : option;
	const textOf = (item: GlideSelectOption) =>
		typeof item.label === 'string' ? item.label : item.value;

	/** The next row after `from` whose text starts with `char`, wrapping around. */
	function typeahead(items: GlideSelectOption[], from: number, char: string) {
		const first = char.toLowerCase();
		for (let step = 1; step <= items.length; step++) {
			const index = (from + step) % items.length;
			if (textOf(items[index]).toLowerCase().startsWith(first)) return index;
		}
		return from;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Plain strings, or objects with a label and an optional tag. */
		options?: (string | GlideSelectOption)[];
		/** Controlled value; leave it out and the select keeps its own. */
		value?: string;
		defaultValue?: string;
		onChange?: (value: string, option: GlideSelectOption) => void;
		placeholder?: string;
		/** Show each option's tag. */
		showTags?: boolean;
		/** Colour of the check mark. */
		accentColor?: string;
		surfaceColor?: string;
		/** The gliding highlight. */
		highlightColor?: string;
		textColor?: string;
		size?: 'sm' | 'md' | 'lg';
		/** Corner radius of the menu, in px. */
		radius?: number;
		/** In px. */
		menuWidth?: number;
		/** Preferred side; it flips when there is no room. */
		placement?: 'top' | 'bottom';
		align?: 'left' | 'right';
		/** Fade of the menu when it is dismissed, in ms. */
		popDuration?: number;
		/** Time the highlight takes to move between rows, in ms. */
		glideDuration?: number;
		/** Keep the highlight where it was when the pointer leaves the list. */
		rememberPosition?: boolean;
		disabled?: boolean;
		ariaLabel?: string;
		class?: string;
	}

	let {
		options = ['Satu', 'Dua', 'Tiga'],
		value,
		defaultValue,
		onChange,
		placeholder = 'Pilih…',
		showTags = true,
		accentColor = 'var(--nu-brand-600, #149e69)',
		surfaceColor = 'var(--nu-stone, #f4f4f4)',
		highlightColor = '#e4e4e4',
		textColor = 'var(--nu-ink, #0a0a0a)',
		size = 'md',
		radius = 10,
		menuWidth = 176,
		placement = 'bottom',
		align = 'left',
		popDuration = 180,
		glideDuration = 220,
		rememberPosition = true,
		disabled = false,
		ariaLabel = 'Pilih',
		class: className
	}: Props = $props();

	const uid = $props.id();

	let inner = $state(untrack(() => defaultValue ?? ''));
	let phase = $state<Phase>('closed');
	// the row the highlight is on; null while no row is highlighted
	let active = $state<number | null>(null);
	// where the highlight last was, so it fades out in place
	let slideTo = $state(0);
	// move the highlight without gliding: it was hidden, or a key moved it
	let jump = $state(false);
	let side = $state<'top' | 'bottom'>(untrack(() => placement));
	let swap = $state(false);
	let root = $state<HTMLDivElement>();
	let trigger = $state<HTMLButtonElement>();
	let menu = $state<HTMLDivElement>();
	let pill = $state<HTMLSpanElement>();

	let closeTimer: ReturnType<typeof setTimeout> | undefined;
	let scrub: { pointerId: number; top: number } | null = null;

	const items = $derived(options.map(normalise));
	const current = $derived(value ?? inner);
	const selected = $derived(items.findIndex((item) => item.value === current));
	const dims = $derived(sizes[size] ?? sizes.md);
	const step = $derived(dims.row + rowGap);
	const popOut = $derived(Math.round((popDuration * 2) / 3));
	const selectedLabel = $derived(selected >= 0 ? items[selected].label : null);

	// open on the side that has room
	$effect(() => {
		if (phase !== 'open' || !menu || !root) return;
		const rect = root.getBoundingClientRect();
		const need = menu.offsetHeight + menuGap;
		side =
			placement === 'bottom' && rect.bottom + need > innerHeight
				? 'top'
				: placement === 'top' && rect.top - need < 0
					? 'bottom'
					: placement;
	});

	// drop `jump` once the highlight has been laid out in its new place without a transition
	$effect(() => {
		if (!jump) return;
		void pill?.offsetWidth;
		jump = false;
	});

	$effect(() => {
		if (phase === 'closed') return;
		const onPointerDown = (event: PointerEvent) => {
			if (root && !root.contains(event.target as Node)) close(false);
		};
		document.addEventListener('pointerdown', onPointerDown, true);
		return () => document.removeEventListener('pointerdown', onPointerDown, true);
	});

	$effect(() => {
		if (!disabled) return;
		untrack(() => {
			if (phase !== 'closed') close(true);
		});
	});

	$effect(() => () => clearTimeout(closeTimer));

	function highlight(index: number | null, snap = false) {
		if (index === active) return;
		if (index !== null) {
			if (snap || active === null) jump = true;
			slideTo = index;
		}
		active = index;
	}

	function open(viaKey: boolean) {
		if (disabled) return;
		clearTimeout(closeTimer);
		highlight(selected >= 0 ? selected : viaKey ? 0 : null, true);
		phase = 'open';
	}

	function close(immediately: boolean) {
		highlight(null);
		clearTimeout(closeTimer);
		if (immediately || !menu) {
			phase = 'closed';
			return;
		}
		phase = 'closing';
		closeTimer = setTimeout(() => (phase = 'closed'), popOut + 20);
	}

	function pick(index: number, viaKey: boolean) {
		const item = items[index];
		if (item && item.value !== current) {
			if (value === undefined) inner = item.value;
			onChange?.(item.value, item);
			if (!viaKey) swap = true;
		}
		close(true);
		trigger?.focus({ preventScroll: true });
	}

	function triggerKey(event: KeyboardEvent) {
		const { key } = event;
		const last = items.length - 1;
		const from = active ?? Math.max(0, selected);
		if (phase !== 'open') {
			if (key === 'Enter' || key === ' ' || key === 'ArrowDown' || key === 'ArrowUp') {
				event.preventDefault();
				open(true);
			}
			return;
		}
		const go = (index: number) => {
			event.preventDefault();
			highlight(Math.min(last, Math.max(0, index)), true);
		};
		if (key === 'ArrowDown' || key === 'ArrowUp') {
			go(active === null ? from : from + (key === 'ArrowDown' ? 1 : -1));
		} else if (key === 'Home' || key === 'End') {
			go(key === 'Home' ? 0 : last);
		} else if (key === 'Enter' || key === ' ') {
			event.preventDefault();
			pick(from, true);
		} else if (key === 'Escape' || key === 'Tab') {
			if (key === 'Escape') event.preventDefault();
			close(true);
		} else if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
			go(typeahead(items, from, key));
		}
	}

	// the row under a pointer while scrubbing down the list
	function rowAt(y: number) {
		if (!scrub) return null;
		const index = Math.floor((y - scrub.top) / step);
		return index >= 0 && index < items.length ? index : null;
	}

	function scrubStart(event: PointerEvent & { currentTarget: HTMLDivElement }) {
		if (scrub) return;
		try {
			event.currentTarget.setPointerCapture(event.pointerId);
		} catch {
			// synthetic events have no active pointer to capture
		}
		scrub = { pointerId: event.pointerId, top: event.currentTarget.getBoundingClientRect().top };
		highlight(rowAt(event.clientY), true);
	}

	function scrubMove(event: PointerEvent) {
		if (scrub?.pointerId === event.pointerId) highlight(rowAt(event.clientY));
	}

	function scrubEnd(event: PointerEvent) {
		if (scrub?.pointerId !== event.pointerId) return;
		const index = event.type === 'pointerup' ? rowAt(event.clientY) : null;
		scrub = null;
		if (index !== null) pick(index, false);
		else if (!rememberPosition) highlight(null);
	}

	function hoverRow(event: PointerEvent) {
		if (event.pointerType === 'touch' || scrub) return;
		const row = (event.target as HTMLElement).closest<HTMLElement>('[data-index]');
		if (row) highlight(Number(row.dataset.index));
	}
</script>

<div
	bind:this={root}
	class={['glide-select', className]}
	data-disabled={disabled || undefined}
	style:--gs-accent={accentColor}
	style:--gs-surface={surfaceColor}
	style:--gs-highlight={highlightColor}
	style:--gs-text={textColor}
	style:--gs-radius="{radius}px"
	style:--gs-inner-radius="{Math.max(3, radius - 4)}px"
	style:--gs-chip="{dims.chip}px"
	style:--gs-row="{dims.row}px"
	style:--gs-font="{dims.font}px"
	style:--gs-menu-width="{menuWidth}px"
	style:--gs-pop="{popDuration}ms"
	style:--gs-pop-out="{popOut}ms"
	style:--gs-glide="{glideDuration}ms"
	style:--gs-origin="{side === 'bottom' ? 'top' : 'bottom'} {align}"
>
	<button
		bind:this={trigger}
		type="button"
		class="trigger"
		role="combobox"
		aria-haspopup="listbox"
		aria-expanded={phase === 'open'}
		aria-controls="{uid}-list"
		aria-activedescendant={active !== null ? `${uid}-${active}` : undefined}
		aria-label={ariaLabel}
		{disabled}
		onpointerdown={(event) => {
			if (event.button !== 0 || disabled) return;
			event.currentTarget.focus({ preventScroll: true });
			if (phase === 'open') close(false);
			else open(false);
		}}
		onkeydown={triggerKey}
	>
		<span
			class="label"
			data-empty={selected < 0 || undefined}
			data-swap={swap || undefined}
			onanimationend={() => (swap = false)}
		>
			{#if selectedLabel === null}
				{placeholder}
			{:else if typeof selectedLabel === 'function'}
				{@render selectedLabel()}
			{:else}
				{selectedLabel}
			{/if}
		</span>
		<svg class="chevron" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
			<path d="M6 9l6 6 6-6" />
		</svg>
	</button>

	{#if phase !== 'closed'}
		<div
			bind:this={menu}
			class="menu"
			data-state={phase === 'open' ? 'open' : 'closed'}
			data-side={side}
			data-align={align}
		>
			<div
				id="{uid}-list"
				class="list"
				role="listbox"
				tabindex="-1"
				aria-label={ariaLabel}
				data-live={active !== null || undefined}
				onpointerover={hoverRow}
				onpointerleave={() => {
					if (!scrub && !rememberPosition) highlight(null);
				}}
				onpointerdown={scrubStart}
				onpointermove={scrubMove}
				onpointerup={scrubEnd}
				onpointercancel={scrubEnd}
				onlostpointercapture={scrubEnd}
			>
				<span
					bind:this={pill}
					class="pill"
					aria-hidden="true"
					data-on={active !== null || undefined}
					data-jump={jump || undefined}
					style:transform="translateY({slideTo * step}px)"
				></span>
				{#each items as item, index}
					<div
						id="{uid}-{index}"
						class="option"
						role="option"
						tabindex="-1"
						aria-selected={index === selected}
						data-index={index}
					>
						<span class="text">
							{#if typeof item.label === 'function'}
								{@render item.label()}
							{:else}
								{item.label}
							{/if}
						</span>
						{#if showTags && item.tag}
							<span class="tag">{item.tag}</span>
						{/if}
						<svg
							class="check"
							width="13"
							height="13"
							viewBox="0 0 24 24"
							aria-hidden="true"
							data-on={index === selected || undefined}
						>
							<path d="M5 14l3.5 3.5L19 6.5" />
						</svg>
					</div>
				{/each}
			</div>
		</div>
	{/if}
</div>

<style>
	.glide-select {
		--gs-ease: cubic-bezier(0.23, 1, 0.32, 1);
		position: relative;
		display: inline-block;
		font-family: var(--nu-font-sans, inherit);
	}
	.glide-select[data-disabled] {
		opacity: 0.5;
	}
	.trigger {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: var(--gs-chip);
		margin: 0;
		padding: 0 8px 0 10px;
		border: 0;
		border-radius: var(--gs-inner-radius);
		background: var(--gs-surface);
		color: var(--gs-text);
		font-family: inherit;
		font-size: var(--gs-font);
		font-weight: 500;
		line-height: 1;
		outline: none;
		cursor: pointer;
		user-select: none;
		touch-action: manipulation;
		transition:
			background-color 100ms ease,
			transform 160ms var(--gs-ease);
		-webkit-tap-highlight-color: transparent;
	}
	.trigger:disabled {
		cursor: default;
	}
	.trigger:enabled:active {
		transform: scale(0.97);
	}
	.trigger:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--gs-accent) 55%, transparent);
		outline-offset: 2px;
	}
	.trigger[aria-expanded='true'] {
		background: color-mix(in srgb, var(--gs-highlight) 60%, var(--gs-surface));
	}
	@media (hover: hover) and (pointer: fine) {
		.trigger:enabled:hover {
			background: color-mix(in srgb, var(--gs-highlight) 60%, var(--gs-surface));
		}
	}
	.label[data-empty] {
		opacity: 0.6;
	}
	.label[data-swap] {
		animation: swap 160ms ease;
	}
	.chevron,
	.check {
		flex-shrink: 0;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.chevron {
		color: color-mix(in srgb, var(--gs-text) 55%, transparent);
		transition: transform 200ms var(--gs-ease);
	}
	.trigger[aria-expanded='true'] .chevron {
		transform: rotate(180deg);
	}
	.menu {
		position: absolute;
		z-index: 20;
		box-sizing: border-box;
		min-width: 100%;
		width: var(--gs-menu-width);
		padding: 4px;
		border-radius: var(--gs-radius);
		background: var(--gs-surface);
		box-shadow:
			0 4px 16px rgb(0 0 0 / 0.14),
			0 0 0 1px var(--nu-line, rgb(10 10 10 / 0.08));
		transform: scale(0.95);
		transform-origin: var(--gs-origin);
		opacity: 0;
		transition:
			opacity var(--gs-pop) var(--gs-ease),
			transform var(--gs-pop) var(--gs-ease);
	}
	/* the menu appears at once; it only eases out when dismissed */
	.menu[data-state='open'] {
		transform: none;
		opacity: 1;
	}
	.menu[data-state='closed'] {
		pointer-events: none;
		transition-duration: var(--gs-pop-out);
	}
	.menu[data-side='bottom'] {
		top: calc(100% + 6px);
	}
	.menu[data-side='top'] {
		bottom: calc(100% + 6px);
	}
	.menu[data-align='left'] {
		left: 0;
	}
	.menu[data-align='right'] {
		right: 0;
	}
	.list {
		position: relative;
		display: grid;
		gap: 1px;
		outline: none;
		touch-action: none;
	}
	.pill {
		position: absolute;
		top: 0;
		right: 0;
		left: 0;
		height: var(--gs-row);
		border-radius: var(--gs-inner-radius);
		background: var(--gs-highlight);
		opacity: 0;
		pointer-events: none;
		transition:
			transform var(--gs-glide) var(--gs-ease),
			opacity 150ms ease;
	}
	.pill[data-on] {
		opacity: 1;
	}
	.pill[data-jump] {
		transition: opacity 150ms ease;
	}
	.option {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: 8px;
		height: var(--gs-row);
		padding: 0 8px 0 10px;
		border-radius: var(--gs-inner-radius);
		color: var(--gs-text);
		font-size: var(--gs-font);
		cursor: pointer;
		user-select: none;
		transition: background-color 150ms ease;
		-webkit-tap-highlight-color: transparent;
	}
	.option[aria-selected='true'] {
		background: color-mix(in srgb, var(--gs-highlight) 60%, transparent);
	}
	/* once the highlight is out, it marks the row itself */
	[data-live] .option[aria-selected='true'] {
		background: transparent;
	}
	.text {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tag {
		flex-shrink: 0;
		color: color-mix(in srgb, var(--gs-text) 55%, transparent);
		font-size: calc(var(--gs-font) - 2px);
	}
	.check {
		color: var(--gs-accent);
		visibility: hidden;
	}
	.check[data-on] {
		visibility: visible;
	}
	@keyframes swap {
		from {
			opacity: 0.6;
			filter: blur(2px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.trigger:enabled:active {
			transform: none;
		}
		.trigger {
			transition: background-color 100ms ease;
		}
		.chevron {
			transition: none;
		}
		.label[data-swap] {
			animation: none;
		}
		.menu {
			transform: none;
			transition: opacity var(--gs-pop) ease;
		}
		.pill {
			transition: opacity 150ms ease;
		}
	}
</style>
