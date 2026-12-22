<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type JellyRadioItem =
		| string
		| {
				value: string;
				label: Snippet | string | number | null;
				icon?: Snippet | string | number | null;
				disabled?: boolean;
		  };

	type Entry = Exclude<JellyRadioItem, string>;

	const defaultItems: JellyRadioItem[] = ['Mati', 'Rendah', 'Sedang', 'Tinggi', 'Maks'];
	// chip height, font size and horizontal padding in px
	const sizes = { sm: [28, 12, 12], md: [36, 13, 16], lg: [44, 14, 20] } as const;

	const springOf = (stiffness: number, mass: number, bounce: number) => ({
		type: 'spring' as const,
		stiffness,
		damping: 2 * Math.sqrt(stiffness * mass) * (1 - bounce),
		mass
	});
</script>

<script lang="ts">
	import { animate, motionValue, type MotionValue } from 'motion';
	import { untrack } from 'svelte';

	interface Props {
		items?: JellyRadioItem[];
		/** Selected value; leave out to let the component keep it. */
		value?: string;
		defaultValue?: string;
		onChange?: (value: string, index: number) => void;
		chipColor?: string;
		activeColor?: string;
		textColor?: string;
		activeTextColor?: string;
		size?: 'sm' | 'md' | 'lg';
		/** Space between chips, in px. */
		gap?: number;
		radius?: number;
		/** How much the selected chip grows, 0 to 1. */
		swell?: number;
		/** Extra px the neighbours are pushed aside. */
		barge?: number;
		/** How much the other chips shrink, 0 to 1. */
		shrink?: number;
		/** Squash and stretch of the selected chip, 0 to switch it off. */
		jelly?: number;
		/** Overshoot of the springs, 0 to 1. */
		bounce?: number;
		/** Delay in ms for each chip of distance from the selection. */
		stagger?: number;
		stiffness?: number;
		disabled?: boolean;
		ariaLabel?: string;
		class?: string;
	}

	let {
		items = defaultItems,
		value,
		defaultValue,
		onChange,
		chipColor = 'var(--nu-stone, #f4f4f4)',
		activeColor = 'var(--nu-brand-500, #19b378)',
		textColor = 'var(--nu-ink, #0a0a0a)',
		activeTextColor = '#ffffff',
		size = 'md',
		gap = 8,
		radius = 18,
		swell = 0.2,
		barge = 6,
		shrink = 0.05,
		jelly = 1,
		bounce = 0.25,
		stagger = 22,
		stiffness = 580,
		disabled = false,
		ariaLabel = 'Pilihan',
		class: className
	}: Props = $props();

	const list: Entry[] = $derived(
		items.map((item) => (typeof item === 'string' ? { value: item, label: item } : item))
	);
	let inner = $state(untrack(() => defaultValue ?? list[0]?.value));
	const current = $derived(value ?? inner);
	const at = $derived(
		Math.max(
			0,
			list.findIndex((item) => item.value === current)
		)
	);
	const [height, font, padding] = $derived(sizes[size] ?? sizes.md);
	const itemsKey = $derived(list.map((item) => item.value).join('|'));

	let reduce = $state(false);
	// room around the row for the chips to swell into
	let room = $state({ x: 0, y: 0 });
	let group: HTMLDivElement;
	const chips: (HTMLButtonElement | null)[] = [];
	const springs: { x: MotionValue<number>; sx: MotionValue<number>; sy: MotionValue<number> }[] = [];
	let widths: number[] = [];
	// the index the springs are currently aimed at
	let applied = untrack(() => at);

	const springsOf = (i: number) =>
		(springs[i] ??= { x: motionValue(0), sx: motionValue(1), sy: motionValue(1) });

	// paints a chip from its three springs without going through Svelte
	const chip = (i: number) => (element: HTMLButtonElement) => {
		chips[i] = element;
		const { x, sx, sy } = springsOf(i);
		const paint = () =>
			(element.style.transform = `translateX(${x.get()}px) scale(${sx.get()}, ${sy.get()})`);
		const stops = [x, sx, sy].map((spring) => spring.on('change', paint));
		paint();
		return () => {
			stops.forEach((stop) => stop());
			if (chips[i] === element) chips[i] = null;
		};
	};

	function aim(selected: number, instant: boolean) {
		const rtl = getComputedStyle(group).direction === 'rtl';
		const push = ((widths[selected] ?? 0) * swell) / 2 + barge;
		list.forEach((_, i) => {
			const { x, sx, sy } = springsOf(i);
			const far = Math.abs(i - selected);
			const toX = Math.sign(i - selected) * (rtl ? -1 : 1) * push;
			const toScale = i === selected ? 1 + swell : 1 - shrink;
			if (instant || reduce) {
				x.jump(toX);
				sx.jump(toScale);
				sy.jump(toScale);
				return;
			}
			const k = stiffness * (1 - 0.12 * Math.min(far, 3));
			// a chip already moving keeps going; only a fresh one waits for the ripple
			const moving = x.isAnimating() || sx.isAnimating() || sy.isAnimating();
			const delay = moving ? 0 : (far * stagger) / 1000;
			animate(x, toX, { ...springOf(k, 0.9, bounce), delay });
			animate(sx, toScale, {
				...springOf(k * (1 + 0.24 * jelly), 0.9 - 0.1 * jelly, Math.min(0.85, bounce + 0.3 * jelly)),
				delay
			});
			animate(sy, toScale, {
				...springOf(k * (1 - 0.14 * jelly), 0.9 + 0.05 * jelly, bounce),
				delay: delay + 0.05 * jelly
			});
		});
	}

	function measure() {
		widths = chips.map((chip) => chip?.offsetWidth ?? 0);
		const tallest = chips[0]?.offsetHeight ?? 0;
		const widest = Math.max(0, ...widths);
		const next = {
			x: Math.ceil((widest * swell * 1.3) / 2 + barge) + 2,
			y: Math.ceil((tallest * swell) / 2) + 2
		};
		if (next.x !== room.x || next.y !== room.y) room = next;
	}

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	// lay the chips out, then park them on the selection; again whenever their size could change
	$effect(() => {
		void [itemsKey, size, gap, swell, barge, shrink];
		return untrack(() => {
			const settle = () => {
				if (!group) return;
				measure();
				aim(applied, true);
			};
			settle();
			const observer = new ResizeObserver(settle);
			observer.observe(group);
			document.fonts?.ready.then(settle);
			return () => observer.disconnect();
		});
	});

	// a value changed from outside lands without the ripple
	$effect(() => {
		const selected = at;
		untrack(() => {
			if (applied === selected) return;
			applied = selected;
			aim(selected, true);
		});
	});

	$effect(() => () => {
		springs.forEach(({ x, sx, sy }) => [x, sx, sy].forEach((spring) => spring.destroy()));
		springs.length = 0;
	});

	function select(i: number, instant: boolean) {
		const item = list[i];
		if (disabled || i === at || !item || item.disabled) return;
		applied = i;
		aim(i, instant);
		if (value === undefined) inner = item.value;
		onChange?.(item.value, i);
	}

	// next enabled chip in a direction, wrapping around
	function stepFrom(i: number, direction: number) {
		let next = i;
		for (let tries = 0; tries < list.length; tries++) {
			next = (next + direction + list.length) % list.length;
			if (!list[next].disabled) return next;
		}
		return i;
	}

	function onkeydown(event: KeyboardEvent, i: number) {
		const targets: Record<string, number> = {
			ArrowRight: stepFrom(i, 1),
			ArrowDown: stepFrom(i, 1),
			ArrowLeft: stepFrom(i, -1),
			ArrowUp: stepFrom(i, -1),
			Home: stepFrom(-1, 1),
			End: stepFrom(list.length, -1),
			' ': i,
			Enter: i
		};
		const next = targets[event.key];
		if (next === undefined) return;
		event.preventDefault();
		select(next, true);
		chips[next]?.focus();
	}
</script>

<div
	bind:this={group}
	role="radiogroup"
	aria-label={ariaLabel}
	class={['jelly-radio', className]}
	data-disabled={disabled || undefined}
	style:--jr-chip={chipColor}
	style:--jr-active={activeColor}
	style:--jr-text={textColor}
	style:--jr-active-text={activeTextColor}
	style:--jr-gap="{gap}px"
	style:--jr-radius="{radius}px"
	style:--jr-h="{height}px"
	style:--jr-font="{font}px"
	style:--jr-px="{padding}px"
	style:--jr-pad-x="{room.x}px"
	style:--jr-pad-y="{room.y}px"
>
	{#each list as item, i (item.value)}
		<button
			{@attach chip(i)}
			type="button"
			role="radio"
			aria-checked={i === at}
			tabindex={i === at ? 0 : -1}
			disabled={disabled || !!item.disabled}
			class="chip"
			data-on={i === at || undefined}
			onclick={(event) => select(i, event.detail === 0)}
			onkeydown={(event) => onkeydown(event, i)}
		>
			<span class="face">
				{#if item.icon}
					<span class="icon">
						{#if typeof item.icon === 'function'}{@render item.icon()}{:else}{item.icon}{/if}
					</span>
				{/if}
				<span>{#if typeof item.label === 'function'}{@render item.label()}{:else}{item.label}{/if}</span>
			</span>
		</button>
	{/each}
</div>

<style>
	.jelly-radio {
		display: inline-flex;
		align-items: center;
		gap: var(--jr-gap);
		padding: var(--jr-pad-y) var(--jr-pad-x);
		user-select: none;
		-webkit-touch-callout: none;
	}
	.jelly-radio[data-disabled] {
		pointer-events: none;
		opacity: 0.5;
	}
	.chip {
		position: relative;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		cursor: pointer;
		outline: none;
		transform-origin: center;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}
	.chip[data-on],
	.chip:disabled {
		cursor: default;
	}
	.chip:disabled {
		opacity: 0.4;
	}
	[data-disabled] .chip:disabled {
		opacity: 1;
	}
	.chip:focus-visible .face {
		outline: 2px solid var(--nu-brand-500, #19b378);
		outline-offset: 2px;
	}
	.face {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4em;
		height: var(--jr-h);
		padding: 0 var(--jr-px);
		overflow: hidden;
		border-radius: var(--jr-radius);
		background: var(--jr-chip);
		color: var(--jr-text);
		font-family: var(--nu-font-sans, inherit);
		font-size: var(--jr-font);
		font-weight: 500;
		line-height: 1;
		white-space: nowrap;
		transition:
			transform 160ms cubic-bezier(0.23, 1, 0.32, 1),
			background-color 200ms ease,
			color 200ms ease;
	}
	.face::before {
		content: '';
		position: absolute;
		inset: 0;
		background: var(--jr-text);
		opacity: 0;
		pointer-events: none;
		transition: opacity 160ms ease;
	}
	.chip[data-on] .face {
		background: var(--jr-active);
		color: var(--jr-active-text);
	}
	.chip:active .face {
		transform: scale(0.97);
	}
	@media (hover: hover) and (pointer: fine) {
		.chip:enabled:not([data-on]):hover .face::before {
			opacity: 0.11;
		}
	}
	.icon {
		display: inline-flex;
	}
	@media (prefers-reduced-motion: reduce) {
		.chip:active .face {
			transform: none;
		}
	}
</style>
