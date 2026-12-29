<script module lang="ts">
	type Spring = { x: number; v: number };
	type Rgba = [number, number, number, number];

	const TAU = Math.PI * 2;
	const DARK_INK = 'rgba(10, 10, 10, 0.86)';
	const LIGHT_INK = 'rgba(255, 255, 255, 0.94)';
	const places = ['top', 'bubble', 'inside', 'none'];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	const decimalsOf = (step: number) => String(step).split('.')[1]?.length ?? 0;

	/** Resistance that flattens out at `limit`: a drag of any length moves less than `limit`. */
	const rubber = (distance: number, limit: number) =>
		limit > 0 ? 2 * (1 / (1 + Math.exp(-distance / limit)) - 0.5) * limit : 0;

	/** One damped-spring step toward `target`; `period` in seconds, `damping` 1 is critical. */
	function pull(spring: Spring, target: number, period: number, damping: number, dt: number) {
		const omega = TAU / period;
		spring.v += (-omega * omega * (spring.x - target) - 2 * damping * omega * spring.v) * dt;
		spring.x += spring.v * dt;
	}

	let probe: CanvasRenderingContext2D | null = null;

	/** Any CSS colour to RGBA, through a 1px canvas when it is not plain rgb(). */
	function readColor(text: string): Rgba | null {
		const plain = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(text);
		if (plain) return [+plain[1], +plain[2], +plain[3], plain[4] === undefined ? 1 : +plain[4]];
		probe ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext(
			'2d',
			{ willReadFrequently: true }
		);
		if (!probe) return null;
		probe.clearRect(0, 0, 1, 1);
		probe.fillStyle = '#000000';
		probe.fillStyle = text;
		probe.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
		return [r, g, b, a / 255];
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		/** Makes the slider controlled: it shows this and reports changes through onChange. */
		value?: number;
		/** Starting value when uncontrolled. */
		defaultValue?: number;
		/** Value at the low end. */
		startingValue?: number;
		/** Value at the high end. */
		maxValue?: number;
		/** Snap to multiples of stepSize. */
		isStepped?: boolean;
		stepSize?: number;
		onChange?: (value: number) => void;
		/** Fires once a drag, key press or wheel gesture is done. */
		onChangeEnd?: (value: number) => void;
		orientation?: 'horizontal' | 'vertical';
		/** Icon at the low end; null for none, left out for a quiet speaker. */
		leftIcon?: Snippet | null;
		/** Icon at the high end; null for none, left out for a loud speaker. */
		rightIcon?: Snippet | null;
		/** Beside the track, or drawn on the track itself. */
		iconPlacement?: 'outside' | 'inside';
		valuePosition?: 'top' | 'bubble' | 'inside' | 'none';
		formatValue?: (value: number) => string;
		/** Dots along the track; true picks them from the step, or pass the values. */
		ticks?: boolean | number[];
		/** A round handle on the track. */
		thumb?: boolean;
		/** Where the fill starts, as a value; the low end when left out. */
		fillFrom?: number;
		/** Track thickness at rest, in px. */
		thickness?: number;
		/** Track thickness while hovered or dragged, in px. */
		activeThickness?: number;
		/** Corner radius of the track in px; fully round when left out. */
		radius?: number;
		/** Opacity of the slider at rest, 0 to 1. */
		restOpacity?: number;
		/** Thicken the track when hovered. */
		growOnHover?: boolean;
		/** Furthest the track stretches past either end, in px; 0 for a rigid one. */
		maxStretch?: number;
		/** How much the release springs back and forth, 0 to 0.95. */
		bounce?: number;
		/** A press on the track moves the handle there. */
		jumpToClick?: boolean;
		/** Scroll the wheel over it to change the value. */
		wheel?: boolean;
		trackColor?: string;
		rangeColor?: string;
		iconColor?: string;
		/** Colour of text and icons drawn on the track. */
		contentColor?: string;
		/** Colour of text and icons on the fill; 'auto' picks light or dark from the fill. */
		fillContentColor?: string;
		thumbColor?: string;
		disabled?: boolean;
		ariaLabel?: string;
		class?: string;
		style?: string;
	}

	let {
		value,
		defaultValue = 50,
		startingValue = 0,
		maxValue = 100,
		isStepped = false,
		stepSize = 1,
		onChange,
		onChangeEnd,
		orientation = 'horizontal',
		leftIcon,
		rightIcon,
		iconPlacement = 'outside',
		valuePosition = 'top',
		formatValue,
		ticks = false,
		thumb = false,
		fillFrom,
		thickness = 6,
		activeThickness = 12,
		radius,
		restOpacity = 0.7,
		growOnHover = true,
		maxStretch = 50,
		bounce = 0.5,
		jumpToClick = true,
		wheel = false,
		trackColor = 'color-mix(in srgb, currentColor 18%, transparent)',
		rangeColor = 'var(--nu-brand-500, #19b378)',
		iconColor = 'currentColor',
		contentColor = 'currentColor',
		fillContentColor = 'auto',
		thumbColor = '#ffffff',
		disabled = false,
		ariaLabel = 'Penggeser',
		class: className,
		style
	}: Props = $props();

	let hit = $state<HTMLDivElement>();
	let fillLayer = $state<HTMLDivElement>();
	let startIcon = $state<HTMLSpanElement>();
	let endIcon = $state<HTMLSpanElement>();
	// px along the slider's axis, 0 until measured
	let box = $state({ width: 0, height: 0 });
	let autoInk = $state<string>();
	let grabbing = $state(false);

	const low = $derived(Math.min(startingValue, maxValue));
	const high = $derived(Math.max(startingValue, maxValue));
	const span = $derived(high - low || 1);
	const step = $derived(isStepped && stepSize > 0 ? stepSize : 0);
	const vertical = $derived(orientation === 'vertical');
	const length = $derived(Math.max(1, vertical ? box.height : box.width));
	const reach = $derived(Math.max(0, maxStretch));

	let own = $state(untrack(() => defaultValue));
	const current = $derived(clamp(value ?? own, low, high));
	// the latest value handed out, ahead of `current` while a controlled parent catches up
	let latest = untrack(() => current);

	// the moving parts: three springs, run by hand so a drag can pin the stretch
	const fill: Spring = { x: untrack(() => (current - low) / span), v: 0 };
	const stretch: Spring = { x: 0, v: 0 };
	const grow: Spring = { x: 0, v: 0 };
	const run = {
		target: fill.x,
		/** Which end the stretch pulls from: 1 the high end, -1 the low end. */
		side: 1,
		/** A drag is holding the track past an end. */
		held: false,
		goal: 0,
		dragging: false,
		hovered: false,
		focused: false,
		reduced: false,
		frame: 0,
		last: 0
	};
	let grab: { id: number; origin: number; from: number | null } | null = null;
	let pose = $state.raw({ fill: fill.x, stretch: 0, grow: 0, side: 1 });

	function tick(now: number) {
		run.frame = 0;
		const elapsed = clamp((now - run.last) / 1000, 0, 1 / 20);
		run.last = now;
		if (run.reduced) {
			[fill.x, fill.v, grow.x, grow.v] = [run.target, 0, run.goal, 0];
			if (!run.held) [stretch.x, stretch.v] = [0, 0];
		} else {
			const steps = Math.max(1, Math.ceil(elapsed * 240));
			const dt = elapsed / steps;
			for (let i = 0; i < steps; i++) {
				pull(fill, run.target, run.dragging ? 0.09 : 0.3, run.dragging ? 1 : 0.86, dt);
				if (!run.held) pull(stretch, 0, 0.42, 1 - 0.9 * clamp(bounce, 0, 0.95), dt);
				pull(grow, run.goal, 0.32, 0.9, dt);
			}
		}
		const settled =
			Math.abs(fill.x - run.target) < 0.0004 &&
			Math.abs(fill.v) < 0.002 &&
			(run.held || (Math.abs(stretch.x) < 0.05 && Math.abs(stretch.v) < 0.5)) &&
			Math.abs(grow.x - run.goal) < 0.002 &&
			Math.abs(grow.v) < 0.005;
		if (settled) {
			[fill.x, fill.v, grow.x, grow.v] = [run.target, 0, run.goal, 0];
			if (!run.held) [stretch.x, stretch.v] = [0, 0];
		}
		pose = { fill: fill.x, stretch: stretch.x, grow: grow.x, side: run.side };
		if (!settled || run.dragging) run.frame = requestAnimationFrame(tick);
	}

	function wake() {
		if (run.frame) return;
		run.last = performance.now();
		run.frame = requestAnimationFrame(tick);
	}

	function retarget() {
		run.goal = (run.hovered && growOnHover) || run.dragging || run.focused ? 1 : 0;
		wake();
	}

	const snap = (raw: number) => {
		let next = clamp(raw, low, high);
		if (step) next = clamp(low + Math.round((next - low) / step) * step, low, high);
		return Number(next.toFixed(10));
	};

	function commit(next: number) {
		run.target = (next - low) / span;
		wake();
		if (next === latest) return;
		latest = next;
		if (value === undefined) own = next;
		onChange?.(next);
	}

	/** A small bounce on the icon at the end that was hit. */
	function pulse(side: number) {
		const icon = (side > 0 ? endIcon : startIcon)?.firstElementChild;
		if (!icon || run.reduced) return;
		icon.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], {
			duration: 280,
			easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)'
		});
	}

	/** A nudge against an end the value cannot go past, e.g. from the keyboard. */
	function bump(side: number) {
		if (!reach || run.held || Math.abs(stretch.v) > 40 || Math.abs(stretch.x) > 2) return;
		run.side = side;
		stretch.v = reach * 5.5;
		pulse(side);
		wake();
	}

	function refreshInk() {
		if (fillContentColor !== 'auto' || !fillLayer) return;
		const color = readColor(getComputedStyle(fillLayer).backgroundColor);
		autoInk = !color || color[3] < 0.5
			? undefined
			: (0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]) / 255 > 0.55
				? DARK_INK
				: LIGHT_INK;
	}

	$effect(() => {
		latest = current;
		if (!run.dragging) run.target = (current - low) / span;
		wake();
	});

	$effect(() => retarget());

	$effect(() => {
		void [rangeColor, fillContentColor];
		refreshInk();
	});

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		const change = () => (run.reduced = media.matches);
		change();
		media.addEventListener('change', change);
		return () => {
			media.removeEventListener('change', change);
			cancelAnimationFrame(run.frame);
			run.frame = 0;
		};
	});

	$effect(() => {
		if (!hit) return;
		const observer = new ResizeObserver(([entry]) => {
			box = { width: entry.contentRect.width, height: entry.contentRect.height };
		});
		observer.observe(hit);
		return () => observer.disconnect();
	});

	// not an onwheel attribute: it has to be non-passive to keep the page from scrolling
	$effect(() => {
		if (!hit || !wheel || disabled) return;
		const target = hit;
		let timer: ReturnType<typeof setTimeout>;
		const onwheel = (event: WheelEvent) => {
			event.preventDefault();
			const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? -event.deltaY : event.deltaX;
			if (!delta) return;
			const next = snap(latest + (step ? Math.sign(delta) * step : (delta * span) / 800));
			if (next === latest) return bump(Math.sign(delta));
			commit(next);
			clearTimeout(timer);
			timer = setTimeout(() => onChangeEnd?.(latest), 200);
		};
		target.addEventListener('wheel', onwheel, { passive: false });
		return () => {
			clearTimeout(timer);
			target.removeEventListener('wheel', onwheel);
		};
	});

	/** Pointer position from the low end of the track, in px. */
	function along(event: PointerEvent) {
		const rect = hit!.getBoundingClientRect();
		return vertical ? rect.bottom - event.clientY : event.clientX - rect.left;
	}

	function onpointerdown(event: PointerEvent) {
		if (disabled || event.button !== 0 || !hit) return;
		hit.setPointerCapture(event.pointerId);
		grab = { id: event.pointerId, origin: along(event), from: jumpToClick ? null : run.target };
		run.dragging = grabbing = true;
		retarget();
		if (jumpToClick) commit(snap(low + clamp(grab.origin / length, 0, 1) * span));
	}

	function onpointermove(event: PointerEvent) {
		if (!grab || grab.id !== event.pointerId) return;
		const here = along(event);
		const fraction = grab.from === null ? here / length : grab.from + (here - grab.origin) / length;
		const over = fraction < 0 ? -fraction * length : fraction > 1 ? (fraction - 1) * length : 0;
		if (over > 0 && reach > 0) {
			const side = fraction < 0 ? -1 : 1;
			if (!run.held || run.side !== side) pulse(side);
			run.held = true;
			run.side = side;
			stretch.x = rubber(over, reach);
			stretch.v = 0;
		} else {
			run.held = false;
		}
		commit(snap(low + clamp(fraction, 0, 1) * span));
	}

	function release() {
		if (!grab) return;
		grab = null;
		run.dragging = run.held = grabbing = false;
		retarget();
		onChangeEnd?.(latest);
	}

	function onkeydown(event: KeyboardEvent) {
		if (disabled) return;
		const unit = step || span / 100;
		const large = Math.max(unit, span / 10);
		const keys: Record<string, number> = {
			ArrowRight: latest + unit,
			ArrowUp: latest + unit,
			ArrowLeft: latest - unit,
			ArrowDown: latest - unit,
			PageUp: latest + large,
			PageDown: latest - large,
			Home: low,
			End: high
		};
		if (!(event.key in keys)) return;
		event.preventDefault();
		const wanted = keys[event.key];
		const next = snap(wanted);
		if (next === latest) {
			if (wanted !== latest) bump(wanted > latest ? 1 : -1);
			return;
		}
		commit(next);
		onChangeEnd?.(next);
	}

	const label = $derived(
		formatValue
			? formatValue(current)
			: step
				? current.toFixed(decimalsOf(step))
				: String(Math.round(current))
	);
	const place = $derived(places.includes(valuePosition) ? valuePosition : 'top');
	const inside = $derived(iconPlacement === 'inside');
	const hasLeft = $derived(leftIcon !== null);
	const hasRight = $derived(rightIcon !== null);
	const showStart = $derived(inside && hasLeft);
	const showLabel = $derived(place === 'inside');
	const showEnd = $derived(!showLabel && inside && hasRight);
	const marks = $derived.by(() => {
		const count = step ? Math.round((high - low) / step) : 0;
		const values = Array.isArray(ticks)
			? ticks
			: !ticks
				? []
				: count > 0 && count <= 40
					? Array.from({ length: count + 1 }, (_, index) => low + index * step)
					: Array.from({ length: 11 }, (_, index) => low + (index / 10) * (high - low));
		return values.map((tick) => (tick - low) / span).filter((at) => at > 0.001 && at < 0.999);
	});

	const thumbSize = $derived(clamp(activeThickness + 6, 16, 28));
	const vars = $derived.by(() => {
		const origin = clamp(((fillFrom ?? low) - low) / span, 0, 1);
		const thick = Math.max(1, thickness) + (Math.max(1, activeThickness) - Math.max(1, thickness)) * pose.grow;
		const pulled = pose.side > 0;
		const longer = 1 + pose.stretch / length;
		const thinner = 1 - 0.22 * clamp(pose.stretch / Math.max(1, reach), -1, 1);
		const [sx, sy] = vertical ? [thinner, longer] : [longer, thinner];
		const p = clamp(pose.fill, 0, 1);
		return [
			`--es-track: ${trackColor}`,
			`--es-range: ${rangeColor}`,
			`--es-icon: ${iconColor}`,
			`--es-content: ${contentColor}`,
			`--es-fill-ink: ${fillContentColor === 'auto' ? (autoInk ?? contentColor) : fillContentColor}`,
			`--es-thumb: ${thumbColor}`,
			`--es-thumb-size: ${thumbSize}px`,
			`--es-hit: ${Math.max(34, thickness, activeThickness)}px`,
			`--es-pad: ${Math.max(8, Math.round(thickness * 0.32))}px`,
			`--es-bubble-gap: ${(thumb ? thumbSize * 1.12 : activeThickness) / 2 + 8}px`,
			`--es-rest: ${clamp(restOpacity, 0, 1)}`,
			...(radius === undefined ? [] : [`--es-radius: ${radius}px`]),
			// the frame: thickness, stretch, fill, and where the handle and icons sit
			`--es-thick: ${thick.toFixed(2)}`,
			`--es-grow: ${pose.grow.toFixed(3)}`,
			`--es-origin: ${vertical ? (pulled ? '50% 100%' : '50% 0%') : pulled ? '0% 50%' : '100% 50%'}`,
			`--es-scale: ${sx.toFixed(4)}, ${sy.toFixed(4)}`,
			`--es-unscale: ${(1 / sx).toFixed(4)}, ${(1 / sy).toFixed(4)}`,
			`--es-from: ${(Math.min(origin, p) * 100).toFixed(3)}%`,
			`--es-to: ${((1 - Math.max(origin, p)) * 100).toFixed(3)}%`,
			`--es-pos: ${(pulled ? p * length * longer : length - (1 - p) * length * longer).toFixed(2)}`,
			`--es-start: ${(pulled ? 0 : pose.stretch).toFixed(2)}`,
			`--es-end: ${(pulled ? pose.stretch : 0).toFixed(2)}`,
			...(style ? [style] : [])
		].join('; ');
	});
</script>

{#snippet speaker(waves: number)}
	<svg
		viewBox="0 0 24 24"
		width="20"
		height="20"
		fill="none"
		stroke="currentColor"
		stroke-width="1.75"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4H4Z" />
		<path d="M15.5 9.5a3.5 3.5 0 0 1 0 5" />
		{#if waves > 1}<path d="M18 7a7 7 0 0 1 0 10" />{/if}
	</svg>
{/snippet}

{#snippet lowIcon()}
	{#if leftIcon}{@render leftIcon()}{:else}{@render speaker(1)}{/if}
{/snippet}

{#snippet highIcon()}
	{#if rightIcon}{@render rightIcon()}{:else}{@render speaker(2)}{/if}
{/snippet}

<!-- drawn twice, once under the fill and once clipped to it, so it stays legible on both -->
{#snippet overlay(kind: 'base' | 'fill')}
	{#if showStart || showLabel || showEnd}
		<span class={['overlay', kind]}>
			<span>{#if showStart}{@render lowIcon()}{/if}</span>
			<span>
				{#if showLabel}<span>{label}</span>{:else if showEnd}{@render highIcon()}{/if}
			</span>
		</span>
	{/if}
{/snippet}

{#snippet dots(kind: 'base' | 'fill')}
	{#each marks as at (at)}
		<span
			class={['dot', kind]}
			style:left={vertical ? undefined : `${at * 100}%`}
			style:bottom={vertical ? `${at * 100}%` : undefined}
		></span>
	{/each}
{/snippet}

<div
	class={['elastic-slider', className]}
	style={vars}
	data-orientation={vertical ? 'vertical' : 'horizontal'}
	data-disabled={disabled || undefined}
	role="presentation"
	onpointerenter={() => {
		run.hovered = true;
		refreshInk();
		retarget();
	}}
	onpointerleave={() => {
		run.hovered = false;
		retarget();
	}}
>
	{#if place === 'top'}
		<span class="value" aria-hidden="true">{label}</span>
	{/if}
	<div class="body">
		{#if !inside && hasLeft}
			<span class="icon" data-side="start" bind:this={startIcon} aria-hidden="true">
				<span>{@render lowIcon()}</span>
			</span>
		{/if}
		<div
			bind:this={hit}
			class="hit"
			data-dragging={grabbing || undefined}
			role="slider"
			tabindex={disabled ? -1 : 0}
			aria-label={ariaLabel}
			aria-valuemin={low}
			aria-valuemax={high}
			aria-valuenow={current}
			aria-valuetext={label}
			aria-orientation={vertical ? 'vertical' : 'horizontal'}
			aria-disabled={disabled || undefined}
			{onpointerdown}
			{onpointermove}
			onpointerup={release}
			onpointercancel={release}
			onlostpointercapture={release}
			{onkeydown}
			onfocus={(event) => {
				run.focused = event.currentTarget.matches(':focus-visible');
				retarget();
			}}
			onblur={() => {
				run.focused = false;
				retarget();
			}}
		>
			<div class="track">
				{@render dots('base')}
				{@render overlay('base')}
				<div class="range" bind:this={fillLayer}>
					{@render dots('fill')}
					{@render overlay('fill')}
				</div>
			</div>
			{#if thumb}
				<span class="thumb" aria-hidden="true"></span>
			{/if}
			{#if place === 'bubble'}
				<span class="bubble" aria-hidden="true">{label}</span>
			{/if}
		</div>
		{#if !inside && hasRight}
			<span class="icon" data-side="end" bind:this={endIcon} aria-hidden="true">
				<span>{@render highIcon()}</span>
			</span>
		{/if}
	</div>
</div>

<style>
	.elastic-slider {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		width: 12rem;
		color: inherit;
		font-family: var(--nu-font-sans, inherit);
		touch-action: none;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
	}
	.elastic-slider[data-orientation='vertical'] {
		width: auto;
		height: 12rem;
	}
	.elastic-slider[data-disabled] {
		pointer-events: none;
		opacity: 0.45;
	}
	.value {
		font-size: 12px;
		font-weight: 500;
		line-height: 1;
		font-variant-numeric: tabular-nums;
		opacity: 0.6;
	}
	.body {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 0;
		opacity: calc(var(--es-rest) + (1 - var(--es-rest)) * var(--es-grow));
	}
	[data-orientation='vertical'] .body {
		flex-direction: column-reverse;
		width: auto;
		height: 100%;
	}

	.icon {
		display: grid;
		flex-shrink: 0;
		place-items: center;
		color: var(--es-icon);
		will-change: transform;
		transform: translate3d(calc(var(--es-start) * -1px), 0, 0) scale(calc(1 + 0.08 * var(--es-grow)));
	}
	.icon[data-side='end'] {
		transform: translate3d(calc(var(--es-end) * 1px), 0, 0) scale(calc(1 + 0.08 * var(--es-grow)));
	}
	[data-orientation='vertical'] .icon {
		transform: translate3d(0, calc(var(--es-start) * 1px), 0) scale(calc(1 + 0.08 * var(--es-grow)));
	}
	[data-orientation='vertical'] .icon[data-side='end'] {
		transform: translate3d(0, calc(var(--es-end) * -1px), 0) scale(calc(1 + 0.08 * var(--es-grow)));
	}
	.icon > span {
		display: grid;
		place-items: center;
	}

	.hit {
		position: relative;
		display: flex;
		flex: 1;
		align-items: center;
		min-width: 0;
		height: var(--es-hit);
		outline: none;
		cursor: grab;
		touch-action: none;
	}
	.hit[data-dragging] {
		cursor: grabbing;
	}
	[data-orientation='vertical'] .hit {
		flex-direction: column;
		justify-content: flex-end;
		width: var(--es-hit);
		height: auto;
		min-height: 0;
	}

	.track {
		position: relative;
		flex-shrink: 0;
		width: 100%;
		height: calc(var(--es-thick) * 1px);
		overflow: hidden;
		border-radius: var(--es-radius, 999px);
		background: var(--es-track);
		transform: scale(var(--es-scale));
		transform-origin: var(--es-origin);
		will-change: transform;
	}
	[data-orientation='vertical'] .track {
		width: calc(var(--es-thick) * 1px);
		height: 100%;
	}
	.hit:focus-visible .track {
		outline: 2px solid currentColor;
		outline-offset: 3px;
	}
	.range {
		position: absolute;
		inset: 0;
		background: var(--es-range);
		clip-path: inset(0 var(--es-to) 0 var(--es-from) round var(--es-radius, calc(var(--es-thick) * 0.5px)));
	}
	[data-orientation='vertical'] .range {
		clip-path: inset(var(--es-to) 0 var(--es-from) 0 round var(--es-radius, calc(var(--es-thick) * 0.5px)));
	}

	.overlay {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-inline: var(--es-pad);
		color: var(--es-content);
		font-size: 13px;
		font-weight: 600;
		line-height: 1;
		font-variant-numeric: tabular-nums;
		pointer-events: none;
		/* the text only shows once the track is thick enough to hold it */
		opacity: clamp(0, calc((var(--es-thick) - 14) / 10), 1);
	}
	.overlay.fill {
		color: var(--es-fill-ink);
	}
	[data-orientation='vertical'] .overlay {
		flex-direction: column-reverse;
		padding-inline: 0;
		padding-block: var(--es-pad);
	}
	/* cancel the track's stretch so glyphs do not squash */
	.overlay > * {
		display: grid;
		place-items: center;
		transform: scale(var(--es-unscale));
	}

	.dot {
		position: absolute;
		top: 50%;
		width: 3px;
		height: 3px;
		margin: -1.5px 0 0 -1.5px;
		border-radius: 50%;
		background: var(--es-content);
		opacity: 0.4;
	}
	.dot.fill {
		background: var(--es-fill-ink);
		opacity: 0.5;
	}
	[data-orientation='vertical'] .dot {
		top: auto;
		left: 50%;
		margin: 0 0 -1.5px -1.5px;
	}

	.thumb {
		position: absolute;
		top: 50%;
		left: 0;
		width: var(--es-thumb-size);
		height: var(--es-thumb-size);
		margin: calc(var(--es-thumb-size) / -2) 0 0 calc(var(--es-thumb-size) / -2);
		border-radius: 50%;
		background: var(--es-thumb);
		box-shadow:
			0 1px 4px rgb(0 0 0 / 0.28),
			0 0 0 0.5px rgb(0 0 0 / 0.12);
		pointer-events: none;
		will-change: transform;
		transform: translate3d(calc(var(--es-pos) * 1px), 0, 0) scale(calc(1 + 0.12 * var(--es-grow)));
	}
	[data-orientation='vertical'] .thumb {
		top: auto;
		bottom: 0;
		left: 50%;
		margin: 0 0 calc(var(--es-thumb-size) / -2) calc(var(--es-thumb-size) / -2);
		transform: translate3d(0, calc(var(--es-pos) * -1px), 0) scale(calc(1 + 0.12 * var(--es-grow)));
	}

	.bubble {
		position: absolute;
		bottom: calc(50% + var(--es-bubble-gap));
		left: 0;
		padding: 5px 8px;
		border-radius: var(--nu-radius-control, 4px);
		background: var(--es-range);
		color: var(--es-fill-ink);
		font-size: 12px;
		font-weight: 600;
		line-height: 1.2;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		pointer-events: none;
		transform-origin: bottom;
		will-change: transform, opacity;
		opacity: clamp(0, calc(var(--es-grow) * 1.4 - 0.2), 1);
		transform: translate3d(calc(var(--es-pos) * 1px), 0, 0) translate(-50%, 0)
			scale(calc(0.7 + 0.3 * var(--es-grow)));
	}
	[data-orientation='vertical'] .bubble {
		bottom: 0;
		left: calc(50% + var(--es-bubble-gap));
		transform-origin: left;
		transform: translate3d(0, calc(var(--es-pos) * -1px), 0) translate(0, 50%)
			scale(calc(0.7 + 0.3 * var(--es-grow)));
	}
</style>
