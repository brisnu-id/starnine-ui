<script module lang="ts">
	import { cubicBezier } from 'motion';

	export type CountUpEasing = 'easeOut' | 'linear' | 'expo' | 'spring';

	/** One rolling digit place; place 0 is the ones, negative places are decimals. */
	type Column = {
		slot: number;
		index: number;
		place: number;
		from: number;
		to: number;
		enter: boolean;
		leave: boolean;
		/** Signed distance to roll, in digits, including whole extra turns. */
		delta: number;
	};
	/** A static character; follow ties a separator to the column it groups. */
	type Mark = { char: string; enter?: boolean; leave?: boolean; follow?: number };
	type Slot = Column | Mark;
	type Roll = { slots: Slot[]; columns: Column[]; label: string };
	type Play = { id: number; from: number; to: number; spin: boolean; wait?: boolean };

	// height of one digit cell, in em
	const CELL = 1.2;
	const STAGGER = 0.07;
	// each strip holds the digits around the current one
	const OFFSETS = [-1, 0, 1, 2];
	const UNITS: [number, string][] = [
		[1e12, 'T'],
		[1e9, 'B'],
		[1e6, 'M'],
		[1e3, 'K']
	];

	const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
	const smoothstep = (edge0: number, edge1: number, value: number) => {
		const t = clamp01((value - edge0) / (edge1 - edge0));
		return t * t * (3 - 2 * t);
	};
	const mod10 = (value: number) => ((value % 10) + 10) % 10;

	/** A damped spring that overshoots by about `overshoot` and lands exactly at t = 1. */
	function springEase(overshoot: number) {
		const log = Math.log(Math.min(0.5, Math.max(0.001, overshoot)));
		const zeta = -log / Math.sqrt(Math.PI * Math.PI + log * log);
		const damped = Math.PI / 0.52;
		const natural = damped / Math.sqrt(1 - zeta * zeta);
		const raw = (t: number) =>
			1 -
			Math.exp(-zeta * natural * t) *
				(Math.cos(damped * t) + ((zeta * natural) / damped) * Math.sin(damped * t));
		const residual = 1 - raw(1);
		return (t: number) => (t >= 1 ? 1 : raw(t) + residual * t * t * t);
	}

	const easings: Record<CountUpEasing, (t: number) => number> = {
		linear: (t) => t,
		easeOut: cubicBezier(0.33, 1, 0.68, 1),
		expo: (t) => (t >= 1 ? 1 : (1 - Math.pow(2, -10 * t)) / (1 - Math.pow(2, -10))),
		spring: springEase(0.06)
	};

	function decimalPlaces(value: number) {
		const fraction = value.toString().split('.')[1];
		return fraction && parseInt(fraction) !== 0 ? fraction.length : 0;
	}

	function scaleFor(value: number, compact: boolean, decimals: number | undefined, places: number) {
		if (!compact) return { size: 1, label: '', digits: places };
		const [size, label] = UNITS.find(([unit]) => Math.abs(value) >= unit * 0.9995) ?? [1, ''];
		const digits = decimals ?? (label ? (Math.abs(value) / size < 100 ? 1 : 0) : places);
		return { size, label, digits };
	}

	function splitNumber(value: number, digits: number, size: number) {
		const fixed = (Math.abs(value) / size).toFixed(digits);
		const [int, frac = ''] = fixed.split('.');
		return { negative: value < 0 && Number(fixed) !== 0, int, frac };
	}

	const group = (int: string, separator: string) =>
		separator ? int.replace(/\B(?=(\d{3})+(?!\d))/g, separator) : int;

	const isMark = (slot: Slot): slot is Mark => 'char' in slot;

	type RollOptions = { compact: boolean; decimals: number | undefined; places: number; separator: string };

	/** Lay out the digit columns for a roll from a to b. */
	function buildRoll(a: number, b: number, spin: boolean, options: RollOptions): Roll {
		const { size, label, digits } = scaleFor(b, options.compact, options.decimals, options.places);
		const start = splitNumber(a, digits, size);
		const end = splitNumber(b, digits, size);
		const length = Math.max(start.int.length, end.int.length);
		const slots: Slot[] = [];
		const columns: Column[] = [];
		const digitAt = (parts: { int: string; frac: string }, place: number) => {
			if (place < 0) return Number(parts.frac[-place - 1]);
			const index = parts.int.length - 1 - place;
			return index >= 0 ? Number(parts.int[index]) : null;
		};
		if (start.negative || end.negative)
			slots.push({ char: '-', enter: !start.negative, leave: !end.negative });
		for (let place = length - 1; place >= -digits; place--) {
			if (place === -1) slots.push({ char: '.' });
			const first = digitAt(start, place);
			const last = digitAt(end, place);
			const column: Column = {
				slot: slots.length,
				index: columns.length,
				place,
				from: first ?? 0,
				to: last ?? 0,
				enter: first === null,
				leave: last === null,
				delta: 0
			};
			slots.push(column);
			columns.push(column);
			if (options.separator && place > 0 && place % 3 === 0)
				slots.push({ char: options.separator, follow: column.index });
		}
		const up = spin || b >= a;
		columns.forEach((column, index) => {
			const rank = columns.length - 1 - index;
			const base = up ? mod10(column.to - column.from) : -mod10(column.from - column.to);
			// higher places turn fewer times, so the ones column visibly races
			const turns = spin
				? Math.max(1, 3 - rank)
				: Math.min(
						Math.floor(Math.abs(b - a) / (size * 10 ** (column.place + 1))),
						Math.max(0, 3 - rank)
					);
			column.delta = base + (up ? 10 : -10) * turns;
		});
		return { slots, columns, label };
	}

	/** Slots that grow in during the roll start collapsed. */
	function collapsed(slot: Slot, roll: Roll) {
		const hidden = isMark(slot)
			? slot.enter || (slot.follow !== undefined && roll.columns[slot.follow].enter)
			: slot.enter;
		return hidden ? 'width: 0; opacity: 0' : undefined;
	}
</script>

<script lang="ts">
	import { animate, inView } from 'motion';
	import { tick, untrack } from 'svelte';

	interface Props {
		to: number;
		from?: number;
		/** Count from `to` down to `from` instead. */
		direction?: 'up' | 'down';
		/** In seconds. */
		delay?: number;
		/** In seconds. */
		duration?: number;
		class?: string;
		style?: string;
		/** Hold the count until this turns true. */
		startWhen?: boolean;
		/** Thousands separator; empty for none. */
		separator?: string;
		prefix?: string;
		suffix?: string;
		/** Tick the value, or roll each digit like an odometer. */
		mode?: 'count' | 'roll';
		easing?: CountUpEasing;
		/** Fixed decimal places; by default as many as from or to has. */
		decimals?: number;
		/** Compact shortens to K, M, B and T. */
		format?: 'standard' | 'compact';
		/** Start when scrolled into view, or right away. */
		trigger?: 'view' | 'load';
		replayOnHover?: boolean;
		onStart?: () => void;
		onEnd?: () => void;
	}

	let {
		to,
		from = 0,
		direction = 'up',
		delay = 0,
		duration = 2,
		class: className,
		style,
		startWhen = true,
		separator = '',
		prefix = '',
		suffix = '',
		mode = 'count',
		easing = 'easeOut',
		decimals,
		format = 'standard',
		trigger = 'view',
		replayOnHover = false,
		onStart,
		onEnd
	}: Props = $props();

	const id = $props.id();
	const uid = id.replace(/[^\w-]/g, '');
	let root: HTMLSpanElement;
	let plain = $state<HTMLSpanElement>();

	const startValue = $derived(direction === 'down' ? to : from);
	const endValue = $derived(direction === 'down' ? from : to);
	const compact = $derived(format === 'compact');
	const places = $derived(decimals ?? Math.max(decimalPlaces(from), decimalPlaces(to)));

	let seen = $state(false);
	let play = $state.raw<Play>();
	// the value on screen, carried between plays
	let shown = untrack(() => startValue);
	let started = false;
	let running = false;

	const active = $derived(trigger === 'load' || seen);

	const formatValue = $derived.by(() => {
		const options = { compact, decimals, places, separator, prefix, suffix };
		return (value: number) => {
			const { size, label, digits } = scaleFor(value, options.compact, options.decimals, options.places);
			const parts = splitNumber(value, digits, size);
			const body = `${parts.negative ? '-' : ''}${group(parts.int, options.separator)}${parts.frac ? `.${parts.frac}` : ''}`;
			return `${options.prefix}${body}${label}${options.suffix}`;
		};
	});

	const roll = $derived(
		mode === 'roll'
			? buildRoll(play ? play.from : startValue, play ? play.to : endValue, !!play?.spin, {
					compact,
					decimals,
					places,
					separator
				})
			: null
	);
	const initialText = untrack(() => formatValue(startValue));
	const finalText = $derived(formatValue(play ? play.to : endValue));

	$effect(() => {
		const stop = inView(root, () => {
			seen = true;
			stop();
		});
		return stop;
	});

	// keep the plain text in step with the props while idle
	$effect(() => {
		const start = startValue;
		const format = formatValue;
		const node = plain;
		untrack(() => {
			if (!started) shown = start;
			if (node && !running) node.textContent = format(shown);
		});
	});

	$effect(() => {
		if (!active || !startWhen) return;
		const target = endValue;
		untrack(() => {
			started = true;
			play = { id: (play?.id ?? 0) + 1, from: shown, to: target, spin: false, wait: true };
		});
	});

	$effect(() => {
		const current = play;
		if (!current) return;
		let cancelled = false;
		let stop: (() => void) | undefined;
		// wait for the keyed roll markup of this play to be in the DOM
		tick().then(() => {
			if (!cancelled) stop = untrack(() => run(current));
		});
		return () => {
			cancelled = true;
			stop?.();
		};
	});

	function rollRenderer(layout: Roll, current: Play, ease: (t: number) => number, total: number) {
		const slotNodes = [...root.querySelectorAll<HTMLSpanElement>('[data-slot]')];
		const blurNodes = [...root.querySelectorAll<SVGFEGaussianBlurElement>('feGaussianBlur')];
		const fontSize = parseFloat(getComputedStyle(root).fontSize) || 16;
		const cell = CELL * fontSize;
		const count = layout.columns.length;
		const stagger = count > 1 ? Math.min(STAGGER, (total * 0.4) / (count - 1)) : 0;
		const span = Math.max(0.001, total - stagger * (count - 1));

		const columns = layout.columns.map((column) => {
			const box = slotNodes[column.slot];
			const strip = box?.firstElementChild as HTMLSpanElement | null;
			return {
				...column,
				box,
				strip,
				blur: blurNodes[column.index],
				digits: strip ? Array.from(strip.children, (node) => node.firstChild) : [],
				width: box?.scrollWidth ?? 0,
				// big jumps get less overshoot so the spring does not wobble past many digits
				ease:
					easing === 'spring'
						? springEase(Math.min(0.12, Math.max(0.01, 0.35 / Math.max(1, Math.abs(column.delta)))))
						: ease,
				base: Math.floor(column.from),
				sigma: 0,
				presence: column.enter ? 0 : 1
			};
		});
		const marks = layout.slots
			.map((slot, index) => ({ slot, node: slotNodes[index] }))
			.filter(
				(item): item is { slot: Mark; node: HTMLSpanElement } =>
					isMark(item.slot) &&
					!!item.node &&
					(!!item.slot.enter || !!item.slot.leave || item.slot.follow !== undefined)
			)
			.map(({ slot, node }) => ({ ...slot, node, width: node.scrollWidth }));

		const fade = (node: HTMLSpanElement | undefined, width: number, presence: number, settled: boolean) => {
			if (!node) return;
			node.style.width = settled ? '' : `${(presence * width).toFixed(2)}px`;
			node.style.opacity = settled ? '' : presence.toFixed(3);
		};

		return (t: number) => {
			columns.forEach((column, index) => {
				if (!column.strip) return;
				const u = clamp01((t - index * stagger) / span);
				const position = column.from + column.delta * column.ease(u);
				const base = Math.floor(position);
				if (base !== column.base) {
					column.base = base;
					column.digits.forEach((node, offset) => {
						if (node) node.nodeValue = String(mod10(base + offset - 1));
					});
				}
				column.strip.style.transform = `translateY(${(-(1 + position - base) * CELL).toFixed(4)}em)`;

				// vertical motion blur from the current roll speed
				const [u0, u1] = [Math.max(0, u - 0.004), Math.min(1, u + 0.004)];
				const speed =
					u1 > u0
						? (Math.abs(column.delta) * Math.abs(column.ease(u1) - column.ease(u0))) / (u1 - u0) / span
						: 0;
				const sigma = u > 0 && u < 1 ? Math.min(cell * 0.05, (speed * cell) / 600) : 0;
				if (Math.abs(sigma - column.sigma) > 0.05 || (sigma === 0 && column.sigma !== 0)) {
					column.sigma = sigma;
					if (sigma > 0.2 && column.blur) {
						column.blur.setAttribute('stdDeviation', `0 ${sigma.toFixed(2)}`);
						column.strip.style.filter = `url(#${uid}-${index})`;
					} else {
						column.strip.style.filter = '';
					}
				}

				if (column.enter || column.leave) {
					column.presence = column.enter ? smoothstep(0, 0.45, u) : 1 - smoothstep(0.55, 1, u);
					fade(column.box, column.width, column.presence, column.enter && u >= 1);
				}
			});

			const overall = total > 0 ? clamp01(t / total) : 1;
			for (const mark of marks) {
				if (mark.follow !== undefined) {
					const column = columns[mark.follow];
					if (column && (column.enter || column.leave))
						fade(mark.node, mark.width, column.presence, column.enter && column.presence >= 1);
				} else {
					const presence = mark.enter ? smoothstep(0, 0.3, overall) : 1 - smoothstep(0.7, 1, overall);
					fade(mark.node, mark.width, presence, !!mark.enter && overall >= 1);
				}
			}
			shown = current.from + (current.to - current.from) * ease(overall);
		};
	}

	function run(current: Play) {
		const ease = easings[easing] ?? easings.easeOut;
		const total = Math.max(0, duration);
		const render =
			roll && mode === 'roll'
				? rollRenderer(roll, current, ease, total)
				: (t: number) => {
						shown = current.from + (current.to - current.from) * ease(total > 0 ? clamp01(t / total) : 1);
						if (plain) plain.textContent = formatValue(shown);
					};

		running = true;
		onStart?.();
		const finish = () => {
			render(Infinity);
			shown = current.to;
			running = false;
			onEnd?.();
		};

		if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
			finish();
			return;
		}

		const controls = animate(0, total, {
			duration: total,
			delay: current.wait ? delay : 0,
			ease: 'linear',
			onUpdate: render,
			onComplete: finish
		});
		return () => {
			controls.stop();
			running = false;
		};
	}

	// a decorative flourish for pointers only, so a listener rather than an interactive element
	$effect(() => {
		if (!replayOnHover) return;
		root.addEventListener('pointerenter', replay);
		return () => root.removeEventListener('pointerenter', replay);
	});

	function replay() {
		if (running || !started) return;
		const id = (play?.id ?? 0) + 1;
		// a roll spins every digit a full turn back to the same value
		play =
			mode === 'roll'
				? { id, from: shown, to: shown, spin: true }
				: { id, from: startValue, to: endValue, spin: false };
	}
</script>

<span bind:this={root} class={['count-up', className]} {style}>
	{#if roll}
		{#key play?.id ?? 0}
			<span class="roll" aria-hidden="true">
				{#if prefix}<span class="cell">{prefix}</span>{/if}
				{#each roll.slots as slot, index (index)}
					{#if isMark(slot)}
						<span class="cell clipped" data-slot style={collapsed(slot, roll)}>{slot.char}</span>
					{:else}
						<span class="cell clipped digit" data-slot style={collapsed(slot, roll)}
							><span class="strip" style:transform="translateY({-CELL}em)"
								>{#each OFFSETS as offset (offset)}<span>{mod10(slot.from + offset)}</span>{/each}</span
							></span
						>
					{/if}
				{/each}
				{#if roll.label}<span class="cell">{roll.label}</span>{/if}
				{#if suffix}<span class="cell">{suffix}</span>{/if}
			</span>
		{/key}
		<span class="sr-only">{finalText}</span>
		<svg class="filters" aria-hidden="true" width="0" height="0">
			<defs>
				{#each roll.columns as column (column.index)}
					<filter
						id="{uid}-{column.index}"
						x="-20%"
						y="-50%"
						width="140%"
						height="200%"
						color-interpolation-filters="sRGB"
					>
						<feGaussianBlur stdDeviation="0 0" />
					</filter>
				{/each}
			</defs>
		</svg>
	{:else}
		<span bind:this={plain}>{initialText}</span>
	{/if}
</span>

<style>
	.count-up {
		font-variant-numeric: tabular-nums;
	}
	.roll {
		display: inline-flex;
		white-space: pre;
		user-select: none;
	}
	.cell {
		display: inline-block;
		height: 1.2em;
		line-height: 1.2em;
	}
	.clipped {
		overflow: hidden;
	}
	.digit {
		position: relative;
	}
	.strip {
		display: flex;
		flex-direction: column;
	}
	.strip > span {
		height: 1.2em;
	}
	.filters {
		position: absolute;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
