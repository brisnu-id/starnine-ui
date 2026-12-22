<script module lang="ts">
	export type ScrubFieldSize = 'sm' | 'md' | 'lg';

	interface Drag {
		pointer: number;
		/** Where the scrub is measured from, in px. */
		x: number;
		/** Unbent value at that point. */
		raw: number;
		multiplier: number;
		moved: boolean;
		before: number;
		/** Pointer travel before a press turns into a scrub. */
		slack: number;
		/** Left edge of the field, for placing the delta bubble. */
		left: number;
	}

	// sideways nudge in px when the value is pulled past its range
	const lean = 4;
	const sizes: Record<ScrubFieldSize, { height: number; font: number; radius: number; width: number }> = {
		sm: { height: 28, font: 12, radius: 6, width: 104 },
		md: { height: 34, font: 13, radius: 8, width: 128 },
		lg: { height: 44, font: 16, radius: 10, width: 160 }
	};
	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const decimalsOf = (n: number) => {
		const text = String(n);
		const dot = text.indexOf('.');
		return dot < 0 ? 0 : text.length - dot - 1;
	};
	// readable text colour on a hex background; anything else falls back to white
	const inkOn = (hex: string) => {
		const raw = hex.replace('#', '');
		const full = raw.length === 3 ? [...raw].map((ch) => ch + ch).join('') : raw.slice(0, 6);
		const n = parseInt(full, 16);
		if (Number.isNaN(n)) return '#ffffff';
		const luma = (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
		return luma >= 128 ? '#0a0a0a' : '#ffffff';
	};
</script>

<script lang="ts">
	import { animate, motionValue } from 'motion';
	import { untrack } from 'svelte';

	interface Props {
		label?: string;
		suffix?: string;
		/** Controlled value; leave out to let the field keep it. */
		value?: number;
		defaultValue?: number;
		min?: number;
		max?: number;
		step?: number;
		size?: ScrubFieldSize;
		/** Pointer px per step while scrubbing. */
		sensitivity?: number;
		/** How far the value can be pulled past min or max, in percent of the range. */
		rubberReach?: number;
		/** Time to spring back after a pull, in ms. */
		returnDuration?: number;
		/** Step multiplier while Shift is held. */
		coarseMultiplier?: number;
		/** Step multiplier while Alt is held. */
		fineMultiplier?: number;
		/** Bubble with the change since the scrub began. */
		showDelta?: boolean;
		/** Outline the field while it differs from defaultValue. */
		showDirty?: boolean;
		/** Fill the field up to the value. */
		showFill?: boolean;
		/** Plain hex: the text on the delta bubble is picked from it. */
		accent?: string;
		chipColor?: string;
		disabled?: boolean;
		onChange?: (value: number) => void;
		/** Called when a scrub or an edit is finished. */
		onCommit?: (value: number) => void;
		class?: string;
	}

	let {
		label = 'Radius',
		suffix = 'px',
		value: valueProp,
		defaultValue = 24,
		min = 0,
		max = 100,
		step = 1,
		size = 'md',
		sensitivity = 2,
		rubberReach = 8,
		returnDuration = 300,
		coarseMultiplier = 10,
		fineMultiplier = 0.1,
		showDelta = true,
		showDirty = false,
		showFill = true,
		accent = '#19b378',
		chipColor = 'var(--nu-stone, #f4f4f4)',
		disabled = false,
		onChange,
		onCommit,
		class: className
	}: Props = $props();

	const id = $props.id();
	const controlled = $derived(valueProp !== undefined);
	let value = $state(untrack(() => valueProp ?? defaultValue));
	// the number on screen; unlike value it may sit past the range while pulled
	let shown = $state(untrack(() => value));
	const display = motionValue(untrack(() => value));
	let reduce = $state(false);
	let dragging = $state(false);
	// the text while the user types; null otherwise
	let draft = $state<string | null>(null);
	let bubble = $state({ x: 0, text: '' });
	let drag: Drag | null = null;
	let input: HTMLInputElement;
	let field: HTMLDivElement;

	const preset = $derived(sizes[size] ?? sizes.md);
	const baseDecimals = $derived(decimalsOf(step));
	const fineDecimals = $derived(Math.min(6, baseDecimals + decimalsOf(fineMultiplier)));
	const range = $derived(Math.max(max - min, Number.EPSILON));
	const reach = $derived((rubberReach / 100) * range);
	const over = $derived(shown < min || shown > max);
	const dirty = $derived(showDirty && value !== defaultValue);
	const nudge = $derived(
		reduce || !reach ? 0 : clamp((shown - clamp(shown, min, max)) / reach, -1, 1) * lean
	);
	const filled = $derived((clamp(shown, min, max) - min) / range);

	function fmt(n: number) {
		const scaled = n * 10 ** baseDecimals;
		return n.toFixed(Math.abs(scaled - Math.round(scaled)) < 1e-6 ? baseDecimals : fineDecimals);
	}
	const signed = (delta: number) => (delta < 0 ? '−' : '+') + fmt(Math.abs(delta));

	// past the range the value is bent logarithmically, which feels like pulling rubber
	const bend = (raw: number) =>
		reach ? Math.sign(raw) * reach * Math.log1p(Math.abs(raw) / reach) : 0;
	const unbend = (over: number) =>
		reach ? Math.sign(over) * reach * Math.expm1(Math.abs(over) / reach) : 0;
	const toShown = (raw: number) => {
		const inside = clamp(raw, min, max);
		return inside + bend(raw - inside);
	};
	const toRaw = (bent: number) => {
		const inside = clamp(bent, min, max);
		return inside + unbend(bent - inside);
	};
	const multiplierOf = (event: { shiftKey: boolean; altKey: boolean }) =>
		event.shiftKey ? coarseMultiplier : event.altKey ? fineMultiplier : 1;

	function commit(next: number) {
		const rounded = clamp(Number(next.toFixed(fineDecimals)), min, max);
		if (rounded === value) return;
		value = rounded;
		onChange?.(rounded);
	}

	// take a value from outside without calling onChange
	function adopt(next: number) {
		value = next;
		display.jump(next);
	}

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		const stop = display.on('change', (latest) => (shown = latest));
		return () => {
			media.removeEventListener('change', change);
			stop();
			display.destroy();
		};
	});

	$effect(() => {
		const next = valueProp;
		untrack(() => {
			if (next !== undefined && !drag && next !== value) adopt(clamp(next, min, max));
		});
	});

	let lastDefault = untrack(() => defaultValue);
	$effect(() => {
		const next = defaultValue;
		untrack(() => {
			if (next === lastDefault) return;
			lastDefault = next;
			if (!controlled && !drag) adopt(clamp(next, min, max));
		});
	});

	// Escape cancels a scrub; the cursor stays a resize arrow for as long as it lasts
	$effect(() => {
		if (!dragging) return;
		const onEscape = (event: KeyboardEvent) => event.key === 'Escape' && end(true);
		window.addEventListener('keydown', onEscape);
		document.documentElement.style.cursor = 'ew-resize';
		return () => {
			window.removeEventListener('keydown', onEscape);
			document.documentElement.style.cursor = '';
		};
	});

	function onpointerdown(event: PointerEvent) {
		if (disabled || drag || event.button !== 0 || draft !== null) return;
		if (event.pointerType !== 'touch') event.preventDefault();
		display.stop();
		drag = {
			pointer: event.pointerId,
			x: event.clientX,
			raw: toRaw(display.get()),
			multiplier: multiplierOf(event),
			moved: false,
			before: value,
			slack: event.pointerType === 'touch' ? 8 : 3,
			left: field.getBoundingClientRect().left
		};
		try {
			field.setPointerCapture(event.pointerId);
		} catch {
			// a pointer that is already gone cannot be captured
		}
	}

	function onpointermove(event: PointerEvent) {
		if (!drag || event.pointerId !== drag.pointer) return;
		if (!drag.moved) {
			if (Math.abs(event.clientX - drag.x) < drag.slack) return;
			drag.moved = dragging = true;
			drag.x = event.clientX;
		}
		const multiplier = multiplierOf(event);
		if (multiplier !== drag.multiplier) {
			// re-anchor so changing modifier does not make the value jump
			drag.multiplier = multiplier;
			drag.raw = toRaw(display.get());
			drag.x = event.clientX;
		}
		const raw = drag.raw + Math.round((event.clientX - drag.x) / sensitivity) * step * multiplier;
		const bent = toShown(raw);
		display.set(bent);
		commit(clamp(raw, min, max));
		bubble = { x: event.clientX - drag.left, text: signed(bent - drag.before) };
	}

	function end(cancel = false) {
		const current = drag;
		if (!current) return;
		drag = null;
		dragging = false;
		if (cancel) {
			commit(current.before);
			display.jump(current.before);
			return;
		}
		if (!current.moved) {
			input.focus();
			return;
		}
		const bound = clamp(display.get(), min, max);
		if (display.get() !== bound) {
			if (reduce) display.jump(bound);
			else animate(display, bound, { type: 'spring', duration: returnDuration / 1000, bounce: 0 });
		}
		if (value !== current.before) onCommit?.(value);
	}

	function leaveTyping() {
		draft = null;
	}

	function onkeydown(event: KeyboardEvent) {
		const typed = draft !== null && draft.trim() !== '' ? Number(draft) : NaN;
		const from = Number.isNaN(typed) ? value : typed;
		const deltas: Record<string, number> = {
			ArrowUp: step * multiplierOf(event),
			ArrowDown: -step * multiplierOf(event),
			PageUp: step * coarseMultiplier,
			PageDown: -step * coarseMultiplier
		};
		const delta = deltas[event.key];
		if (delta !== undefined || event.key === 'Home' || event.key === 'End') {
			event.preventDefault();
			leaveTyping();
			commit(delta !== undefined ? from + delta : event.key === 'Home' ? min : max);
			display.jump(value);
			onCommit?.(value);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			input.blur();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			leaveTyping();
			input.blur();
		}
	}

	function onfocus() {
		draft = input.value;
		input.select();
	}

	function onblur() {
		const parsed = draft === null ? NaN : parseFloat(draft.replace(/[^\d.-]/g, ''));
		if (!Number.isNaN(parsed)) {
			commit(parsed);
			onCommit?.(value);
		}
		leaveTyping();
		display.jump(value);
	}
</script>

<!-- the field is scrubbed with the pointer; the input inside carries the keyboard and screen reader use -->
<div
	bind:this={field}
	role="presentation"
	class={['scrub-field', className]}
	data-dirty={dirty || undefined}
	data-dragging={dragging || undefined}
	data-typing={draft !== null || undefined}
	data-disabled={disabled || undefined}
	data-over={over || undefined}
	style:--sf-accent={accent}
	style:--sf-chip={chipColor}
	style:--sf-ghost-ink={inkOn(accent)}
	style:--sf-h="{preset.height}px"
	style:--sf-fs="{preset.font}px"
	style:--sf-r="{preset.radius}px"
	style:--sf-w="{preset.width}px"
	style:transform={nudge ? `translateX(${nudge}px)` : undefined}
	{onpointerdown}
	{onpointermove}
	onpointerup={() => end()}
	onpointercancel={() => end(true)}
	onlostpointercapture={() => end()}
>
	{#if showFill}
		<span class="fill-clip" aria-hidden="true">
			<span class="fill" style:transform="scaleX({filled})"></span>
		</span>
	{/if}
	<label for={id}>{label}</label>
	<input
		bind:this={input}
		{id}
		type="text"
		inputmode="decimal"
		role="spinbutton"
		aria-valuenow={value}
		aria-valuemin={min}
		aria-valuemax={max}
		aria-valuetext="{fmt(value)}{suffix ? ` ${suffix}` : ''}"
		value={draft ?? fmt(shown)}
		{disabled}
		{onfocus}
		oninput={(event) => (draft = event.currentTarget.value)}
		{onkeydown}
		{onblur}
	/>
	{#if suffix}<span class="suffix" aria-hidden="true">{suffix}</span>{/if}
	{#if showDelta}
		<span class="bubble" aria-hidden="true" style:translate="calc({bubble.x}px - 50%) -100%">{bubble.text}</span>
	{/if}
</div>

<style>
	.scrub-field {
		--sf-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
		position: relative;
		isolation: isolate;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		width: var(--sf-w);
		height: var(--sf-h);
		padding: 0 8px 0 4px;
		border-radius: var(--sf-r);
		background: var(--sf-chip);
		box-shadow: 0 0 0 1px transparent;
		font-family: var(--nu-font-sans, inherit);
		font-size: var(--sf-fs);
		line-height: 1;
		cursor: ew-resize;
		user-select: none;
		touch-action: pan-y;
		-webkit-touch-callout: none;
		-webkit-tap-highlight-color: transparent;
		transition:
			background-color 200ms ease,
			box-shadow 200ms ease;
	}
	.scrub-field[data-dirty] {
		box-shadow: 0 0 0 1px color-mix(in srgb, var(--sf-accent) 55%, transparent);
		transition-duration: 0ms;
	}
	.scrub-field[data-typing] {
		background: color-mix(in srgb, currentColor 7%, var(--sf-chip));
		cursor: text;
	}
	.scrub-field[data-disabled] {
		cursor: default;
		opacity: 0.5;
	}
	.scrub-field:has(input:focus-visible) {
		outline: 2px solid color-mix(in srgb, var(--sf-accent) 60%, transparent);
		outline-offset: 1px;
	}
	.fill-clip {
		position: absolute;
		inset: 0;
		z-index: -1;
		overflow: hidden;
		border-radius: inherit;
		pointer-events: none;
	}
	.fill {
		position: absolute;
		inset: 0;
		background: color-mix(in srgb, var(--sf-accent) 16%, transparent);
		transform-origin: left;
	}
	label {
		display: inline-flex;
		align-items: center;
		height: 100%;
		padding: 0 6px;
		border-radius: calc(var(--sf-r) - 2px);
		color: color-mix(in srgb, currentColor 55%, transparent);
		font-weight: 500;
		white-space: nowrap;
		cursor: inherit;
		transition:
			color 120ms ease,
			transform 160ms var(--sf-ease-out);
	}
	@media (hover: hover) and (pointer: fine) {
		.scrub-field:not([data-disabled]):hover label {
			color: color-mix(in srgb, currentColor 85%, transparent);
		}
	}
	.scrub-field:not([data-disabled], [data-typing]):active label,
	.scrub-field[data-dragging] label {
		color: currentColor;
		transform: scale(0.96);
	}
	input {
		flex: 1;
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		font-weight: 500;
		font-variant-numeric: tabular-nums;
		text-align: right;
		cursor: inherit;
		outline: 0;
		transition: color 120ms ease;
	}
	.scrub-field[data-typing] input {
		cursor: text;
	}
	.scrub-field[data-over] input {
		color: color-mix(in srgb, currentColor 55%, transparent);
	}
	.suffix {
		color: color-mix(in srgb, currentColor 45%, transparent);
		font-weight: 500;
	}
	.bubble {
		position: absolute;
		top: -6px;
		left: 0;
		padding: 2px 6px;
		border-radius: 9999px;
		background: var(--sf-accent);
		color: var(--sf-ghost-ink);
		font-size: 11px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		line-height: 1.4;
		white-space: nowrap;
		opacity: 0;
		pointer-events: none;
		translate: 0 -100%;
		scale: 0.95;
		transform-origin: bottom;
		transition:
			opacity 125ms var(--sf-ease-out),
			scale 125ms var(--sf-ease-out);
	}
	.scrub-field[data-dragging] .bubble {
		opacity: 1;
		scale: 1;
	}
	@media (prefers-reduced-motion: reduce) {
		label {
			transition: color 120ms ease;
		}
		.scrub-field:not([data-disabled], [data-typing]):active label,
		.scrub-field[data-dragging] label {
			transform: none;
		}
		.bubble {
			scale: 1;
			transition: opacity 200ms ease;
		}
	}
</style>
