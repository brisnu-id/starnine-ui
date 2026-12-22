<script module lang="ts">
	export type CounterStyle = string | Record<string, string | number | undefined | null>;

	type Direction = 'auto' | 'up' | 'down' | 'shortest';

	/** One place in the formatted number: a rolling digit or a fixed symbol. */
	interface Slot {
		key: string;
		kind: 'digit' | 'symbol';
		digit: number;
		text: string;
		/** Sort key from the left; also the order digits start rolling in. */
		rank: number;
	}

	interface Cell extends Slot {
		/** Digit the numerals were laid out at when the cell first rendered. */
		start: number;
	}

	/** Animation state of one slot, driven by springs and painted straight onto its element. */
	interface Part {
		kind: Slot['kind'];
		rank: number;
		pos: number;
		vel: number;
		target: number;
		shown: number;
		shownVel: number;
		shownTarget: number;
		wait: number;
		exiting: boolean;
		natural: number;
		el: HTMLElement | null;
		numerals: HTMLElement[] | null;
		strip: HTMLElement | null;
		blur: SVGFEGaussianBlurElement | null;
		filter: string;
		blurred: boolean;
	}

	interface Engine {
		parts: Map<string, Part>;
		frame: number;
		last: number;
		ready: boolean;
		value: number;
		widths: number[];
		em: number;
	}

	const TAU = Math.PI * 2;
	const NUMERIC = new Set(['integer', 'group', 'decimal', 'fraction']);
	const DIRECTIONS = ['auto', 'up', 'down', 'shortest'];
	const UNITLESS = /^(opacity|zIndex|fontWeight|lineHeight|flex|flexGrow|flexShrink|order|scale|aspectRatio)$/;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const mod = (value: number, base: number) => ((value % base) + base) % base;
	/** Shortest signed distance on the ring of ten numerals, in -5..5. */
	const wrap = (offset: number) => mod(offset + 5, 10) - 5;

	function toCss(value: CounterStyle | undefined) {
		if (!value) return '';
		if (typeof value === 'string') return value;
		return Object.entries(value)
			.filter(([, v]) => v !== undefined && v !== null && v !== '')
			.map(([key, v]) => {
				const name = key.startsWith('--') ? key : key.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
				return `${name}: ${typeof v === 'number' && !UNITLESS.test(key) ? `${v}px` : v}`;
			})
			.join('; ');
	}

	/** Steps from one digit to another on the ring: always up, always down, or the short way round. */
	function travel(from: number, to: number, direction: string) {
		const up = mod(to - from, 10);
		if (direction === 'up') return up;
		if (direction === 'down') return up === 0 ? 0 : up - 10;
		return up > 5 ? up - 10 : up;
	}

	function formatterFor(locale: string | string[], options: Intl.NumberFormatOptions) {
		try {
			return new Intl.NumberFormat(locale, options);
		} catch {
			return new Intl.NumberFormat('en-US');
		}
	}

	/** The ten digit glyphs of the formatter's numbering system, so Arabic or Devanagari numerals roll too. */
	function glyphsFor(formatter: Intl.NumberFormat) {
		const { locale, numberingSystem } = formatter.resolvedOptions();
		const plain = formatterFor(locale, { numberingSystem, useGrouping: false } as Intl.NumberFormatOptions);
		return Array.from({ length: 10 }, (_, digit) => plain.format(digit));
	}

	function slotsFor(formatter: Intl.NumberFormat, glyphs: string[], value: number): Slot[] {
		const parts = formatter.formatToParts(value);
		let first = -1;
		let last = -1;
		let place = 0;
		parts.forEach((part, index) => {
			if (!NUMERIC.has(part.type)) return;
			if (first < 0) first = index;
			last = index;
			if (part.type === 'integer') place += [...part.value].length;
		});

		let fraction = 0;
		const seen: Record<string, number> = {};
		const slots: Slot[] = [];
		parts.forEach((part, index) => {
			if (part.type === 'integer' || part.type === 'fraction') {
				for (const char of part.value) {
					const digit = Math.max(0, glyphs.indexOf(char));
					if (part.type === 'integer') {
						place -= 1;
						slots.push({ key: `i${place}`, kind: 'digit', digit, text: '', rank: -2 * place });
					} else {
						slots.push({ key: `f${fraction}`, kind: 'digit', digit, text: '', rank: 1 + fraction });
						fraction += 1;
					}
				}
			} else if (part.type === 'group') {
				slots.push({ key: `g${place}`, kind: 'symbol', digit: 0, text: part.value, rank: 1 - 2 * place });
			} else if (part.type === 'decimal') {
				slots.push({ key: 'd', kind: 'symbol', digit: 0, text: part.value, rank: 0.5 });
			} else {
				// currency sign, minus, percent and so on, before or after the digits
				const before = first < 0 || index < first;
				const name = `${before ? 'p' : 's'}-${part.type}`;
				seen[name] = (seen[name] || 0) + 1;
				slots.push({
					key: `${name}-${seen[name]}`,
					kind: 'symbol',
					digit: 0,
					text: part.value,
					rank: before ? -10000 - (first - index) : 10000 + (index - last)
				});
			}
		});
		return slots;
	}

	const spawn = (slot: Slot, position: number, shown: number): Part => ({
		kind: slot.kind,
		rank: slot.rank,
		pos: position,
		vel: 0,
		target: position,
		shown,
		shownVel: 0,
		shownTarget: shown,
		wait: 0,
		exiting: false,
		natural: 0,
		el: null,
		numerals: null,
		strip: null,
		blur: null,
		filter: '',
		blurred: false
	});
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		value?: number;
		/** BCP 47 locale tag, or a list of them. */
		locale?: string | string[];
		/** Any Intl.NumberFormat options: currency, percent, compact and so on. */
		format?: Intl.NumberFormatOptions;
		/** Fixed number of fraction digits. */
		decimals?: number;
		/** Pad the integer part with zeros up to this many digits. */
		minDigits?: number;
		prefix?: string | number | Snippet;
		suffix?: string | number | Snippet;
		/** Which way digits roll when the value changes; auto follows the change in size. */
		direction?: Direction;
		/** Seconds one roll takes. */
		duration?: number;
		/** Overshoot of the roll, 0 to 0.9. */
		bounce?: number;
		/** Seconds between neighbouring digits starting to roll. */
		stagger?: number;
		/** Smear fast-moving digits vertically. */
		motionBlur?: boolean;
		/** Roll the digits in once when scrolled into view. */
		intro?: boolean;
		/** Height of the soft fade at the top and bottom of each digit, in em. */
		fade?: number;
		/** A number is px. */
		fontSize?: number | string;
		fontWeight?: number | string;
		textColor?: string;
		/** Extra space between digits, in px. */
		gap?: number;
		/** Extra height of each digit window, in px. */
		padding?: number;
		/** Give every digit the same width so the number does not wobble while rolling. */
		tabular?: boolean;
		/** Extra style for every digit, for example a tile background. */
		digitStyle?: CounterStyle;
		class?: string;
		style?: CounterStyle;
	}

	let {
		value = 0,
		locale = 'en-US',
		format,
		decimals,
		minDigits = 1,
		prefix,
		suffix,
		direction = 'auto',
		duration = 0.7,
		bounce = 0.2,
		stagger = 0.04,
		motionBlur = true,
		intro = true,
		fade = 0.3,
		fontSize = 100,
		fontWeight = 'inherit',
		textColor = 'inherit',
		gap = 0,
		padding = 0,
		tabular = true,
		digitStyle,
		class: className,
		style
	}: Props = $props();

	let root = $state<HTMLSpanElement>();
	let row = $state<HTMLSpanElement>();
	let ruler = $state<HTMLSpanElement>();
	let still = $state(false);
	const uid = $props.id();
	const blurId = uid.replace(/[^a-zA-Z0-9_-]/g, '');

	const amount = $derived(Object.is(value, -0) ? 0 : Number(value));
	// a stable key, so an inline `format={{ ... }}` object does not rebuild the formatter every render
	const formatKey = $derived(JSON.stringify(format ?? {}));

	const formatter = $derived.by(() => {
		const options: Intl.NumberFormatOptions = JSON.parse(formatKey);
		if (decimals !== undefined) {
			const fixed = clamp(Math.round(decimals), 0, 20);
			options.minimumFractionDigits = fixed;
			options.maximumFractionDigits = fixed;
		}
		if (minDigits > 1) options.minimumIntegerDigits = clamp(Math.round(minDigits), 1, 21);
		return formatterFor(locale, options);
	});

	const glyphs = $derived(glyphsFor(formatter));
	const slots = $derived(slotsFor(formatter, glyphs, amount));
	const spoken = $derived(formatter.format(amount));

	// slots that already left the number stay in the list until their exit animation ends
	let cells = $state.raw<Cell[]>(
		untrack(() => slots.map((slot) => ({ ...slot, start: slot.kind === 'digit' ? slot.digit : 0 })))
	);

	const rootStyle = $derived(
		[
			toCss({
				fontSize: typeof fontSize === 'number' ? `${fontSize}px` : fontSize,
				fontWeight,
				color: textColor,
				fontVariantNumeric: tabular ? 'tabular-nums' : undefined,
				'--counter-fade': `${Math.max(0, fade)}em`,
				'--counter-gap': `${Math.max(0, gap)}px`,
				'--counter-padding': `${Math.max(0, padding)}px`
			}),
			toCss(style)
		]
			.filter(Boolean)
			.join('; ')
	);
	const digitCss = $derived(toCss(digitStyle));

	const engine: Engine = {
		parts: new Map(),
		frame: 0,
		last: 0,
		ready: false,
		value: untrack(() => amount),
		widths: [],
		em: 16
	};

	const motion = () => ({
		direction: DIRECTIONS.includes(direction) ? direction : 'auto',
		duration: Math.max(0.05, duration),
		bounce: clamp(bounce, 0, 0.9),
		stagger: Math.max(0, stagger),
		motionBlur,
		tabular
	});

	function paint(part: Part) {
		const el = part.el;
		if (!el) return;
		const options = motion();
		const shown = clamp(part.shown, 0, 1);

		if (part.kind === 'digit') {
			part.numerals?.forEach((numeral, n) => {
				numeral.style.transform = `translateY(${(wrap(n - part.pos) * 100).toFixed(3)}%)`;
			});
			const resting = part.pos === part.target && part.vel === 0;
			if (shown >= 1 && (options.tabular || resting)) {
				el.style.width = '';
			} else {
				// proportional digits: ease the width between the two glyphs being rolled past
				const at = mod(part.pos, 10);
				const low = Math.floor(at);
				const from = engine.widths[low % 10] ?? 0;
				const to = engine.widths[(low + 1) % 10] ?? from;
				el.style.width = `${((from + (to - from) * (at - low)) * shown).toFixed(2)}px`;
			}
			if (part.blur && part.strip) {
				const radius = options.motionBlur ? clamp((Math.abs(part.vel) - 3) * 0.006, 0, 0.09) * engine.em : 0;
				if (radius > 0.25) {
					part.blur.setAttribute('stdDeviation', `0 ${radius.toFixed(2)}`);
					if (!part.blurred) {
						part.strip.style.filter = `url(#${part.filter})`;
						part.blurred = true;
					}
				} else if (part.blurred) {
					part.strip.style.filter = '';
					part.blurred = false;
				}
			}
		} else {
			el.style.width = shown >= 1 ? '' : `${(part.natural * shown).toFixed(2)}px`;
		}
		el.style.setProperty('--counter-shown', shown >= 1 ? '' : shown.toFixed(3));
	}

	function tick(now: number) {
		engine.frame = 0;
		const options = motion();
		const elapsed = clamp((now - engine.last) / 1000, 0, 1 / 20);
		engine.last = now;
		const omega = TAU / options.duration;
		const zeta = 1 - options.bounce;
		const presence = TAU / (options.duration * 0.85);
		const finished: string[] = [];
		let busy = false;

		engine.parts.forEach((part, key) => {
			if (still) {
				Object.assign(part, { wait: 0, pos: part.target, vel: 0, shown: part.shownTarget, shownVel: 0 });
			} else {
				let left = elapsed;
				if (part.wait > 0) {
					const used = Math.min(part.wait, left);
					part.wait -= used;
					left -= used;
				}
				if (left > 0) {
					const steps = Math.ceil(left * 240);
					const dt = left / steps;
					for (let i = 0; i < steps; i++) {
						part.vel += (-omega * omega * (part.pos - part.target) - 2 * zeta * omega * part.vel) * dt;
						part.pos += part.vel * dt;
						part.shownVel +=
							(-presence * presence * (part.shown - part.shownTarget) - 2 * presence * part.shownVel) * dt;
						part.shown += part.shownVel * dt;
					}
				}
			}
			const settled =
				part.wait <= 0 &&
				Math.abs(part.pos - part.target) < 0.002 &&
				Math.abs(part.vel) < 0.02 &&
				Math.abs(part.shown - part.shownTarget) < 0.002 &&
				Math.abs(part.shownVel) < 0.02;
			if (settled) {
				// fold the unwrapped target back onto 0..9 so it never grows without bound
				Object.assign(part, {
					target: mod(Math.round(part.target), 10),
					vel: 0,
					shown: part.shownTarget,
					shownVel: 0
				});
				part.pos = part.target;
				if (part.exiting) finished.push(key);
			} else busy = true;
			paint(part);
		});

		if (finished.length) {
			finished.forEach((key) => engine.parts.delete(key));
			cells = cells.filter((cell) => !finished.includes(cell.key));
		}
		if (busy) engine.frame = requestAnimationFrame(tick);
	}

	function wake() {
		if (engine.frame) return;
		engine.last = performance.now();
		engine.frame = requestAnimationFrame(tick);
	}

	/** Reconciles the animation parts with the slots of the new number and starts the rolls. */
	function update(next: Slot[]) {
		const options = motion();
		if (!engine.ready) {
			next.forEach((slot) => engine.parts.set(slot.key, spawn(slot, slot.kind === 'digit' ? slot.digit : 0, 1)));
			engine.ready = true;
			engine.value = amount;
			return;
		}

		const previous = engine.value;
		engine.value = amount;
		const trend =
			options.direction !== 'auto'
				? options.direction
				: Math.abs(amount) > Math.abs(previous)
					? 'up'
					: Math.abs(amount) < Math.abs(previous)
						? 'down'
						: 'shortest';

		const keys = new Set(next.map((slot) => slot.key));
		const rolling: Part[] = [];
		for (const slot of next) {
			let part = engine.parts.get(slot.key);
			if (!part) {
				part = spawn(slot, 0, 0);
				engine.parts.set(slot.key, part);
			}
			part.exiting = false;
			part.shownTarget = 1;
			part.rank = slot.rank;
			if (slot.kind !== 'digit') continue;
			const step = travel(mod(Math.round(part.target), 10), slot.digit, trend);
			if (step !== 0 || part.shown < 1) {
				part.target += step;
				rolling.push(part);
			}
		}
		engine.parts.forEach((part, key) => {
			if (keys.has(key) || part.exiting) return;
			part.exiting = true;
			part.shownTarget = 0;
			if (part.kind !== 'digit') return;
			part.target += travel(mod(Math.round(part.target), 10), 0, trend);
			rolling.push(part);
		});
		// the lowest digits roll first
		rolling
			.sort((a, b) => b.rank - a.rank)
			.forEach((part, order) => {
				part.wait = order * options.stagger;
			});
		// a thousands separator appears and leaves together with the digit that owns it
		engine.parts.forEach((part, key) => {
			if (part.kind !== 'symbol' || key[0] !== 'g') return;
			const owner = engine.parts.get(`i${key.slice(1)}`);
			if (owner && (owner.shown < 1 || owner.shownTarget < 1)) part.wait = owner.wait;
		});

		const known = new Map(cells.map((cell) => [cell.key, cell]));
		const merged: Cell[] = next.map((slot) => ({ ...slot, start: known.get(slot.key)?.start ?? 0 }));
		cells.forEach((cell) => {
			if (!keys.has(cell.key)) merged.push(cell);
		});
		merged.sort((a, b) => a.rank - b.rank);
		const same =
			merged.length === cells.length &&
			merged.every(
				(cell, i) => cell.key === cells[i].key && cell.digit === cells[i].digit && cell.text === cells[i].text
			);
		if (!same) cells = merged;
		wake();
	}

	/** Hands the freshly rendered elements to their parts. */
	function attach() {
		row?.querySelectorAll<HTMLElement>('[data-slot]').forEach((el) => {
			const part = engine.parts.get(el.dataset.slot ?? '');
			if (!part) return;
			part.el = el;
			if (part.kind === 'digit') {
				part.numerals = [...el.querySelectorAll<HTMLElement>('[data-numeral]')];
				part.strip = el.querySelector<HTMLElement>('[data-strip]');
				part.blur = el.querySelector('feGaussianBlur');
				part.filter = el.querySelector('filter')?.id ?? '';
				if (!part.blur && part.strip) part.strip.style.filter = '';
				part.blurred = Boolean(part.blur && part.strip?.style.filter);
			} else if (part.shown < 1 || part.shownTarget < 1) {
				part.natural = el.firstElementChild?.getBoundingClientRect().width ?? 0;
			}
			paint(part);
		});
	}

	$effect.pre(() => {
		const next = slots;
		untrack(() => update(next));
	});

	$effect(() => {
		void [cells, motionBlur, row];
		untrack(attach);
	});

	$effect(() => {
		const query = matchMedia('(prefers-reduced-motion: reduce)');
		still = query.matches;
		const change = () => (still = query.matches);
		query.addEventListener('change', change);
		return () => {
			query.removeEventListener('change', change);
			cancelAnimationFrame(engine.frame);
		};
	});

	// glyph widths for proportional digits, and the font size for the blur
	$effect(() => {
		const box = ruler;
		const host = root;
		if (!box || !host) return;
		const measure = () => {
			engine.widths = [...box.children].map((child) => child.getBoundingClientRect().width);
			engine.em = parseFloat(getComputedStyle(host).fontSize) || 16;
		};
		measure();
		document.fonts?.ready.then(measure).catch(() => {});
		const observer = new ResizeObserver(measure);
		observer.observe(box);
		return () => observer.disconnect();
	});

	// roll the digits in once the number scrolls into view
	$effect(() => {
		if (!intro || !root || still) return;
		const spin = () => {
			const options = motion();
			const turn = options.direction === 'down' ? -10 : 10;
			[...engine.parts.values()]
				.filter((part) => part.kind === 'digit' && !part.exiting)
				.sort((a, b) => a.rank - b.rank)
				.forEach((part, order) => {
					part.target += turn;
					part.wait = order * options.stagger;
				});
			wake();
		};
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				observer.disconnect();
				spin();
			},
			{ threshold: 0.5 }
		);
		observer.observe(root);
		return () => observer.disconnect();
	});
</script>

{#snippet affix(node: string | number | Snippet)}{#if typeof node === 'function'}{@render node()}{:else}{node}{/if}{/snippet}

<span bind:this={root} class={['counter', className]} style={rootStyle}
	><span class="sr"
		>{#if prefix != null}{@render affix(prefix)}{/if}{spoken}{#if suffix != null}{@render affix(suffix)}{/if}</span
	><span bind:this={row} class="row" aria-hidden="true"
		>{#if prefix != null}<span class="affix">{@render affix(prefix)}</span>{/if}{#each cells as cell (cell.key)}{#if cell.kind === 'digit'}<span
					class="digit"
					data-slot={cell.key}
					style={digitCss || undefined}
					><span class="sizer">{glyphs[cell.digit]}</span><span class="window"
						><span class="strip" data-strip=""
							>{#each glyphs as glyph, n (n)}<span
									class="numeral"
									data-numeral=""
									style="transform: translateY({wrap(n - cell.start) * 100}%)">{glyph}</span
								>{/each}</span
						></span
					>{#if motionBlur}<svg class="blur" aria-hidden="true"
							><filter
								id="{blurId}-{cell.key}"
								x="-10%"
								y="-50%"
								width="120%"
								height="200%"
								color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="0 0" /></filter
							></svg
						>{/if}</span
				>{:else}<span class="symbol" data-slot={cell.key}><span class="symbol-text">{cell.text}</span></span
				>{/if}{/each}{#if suffix != null}<span class="affix">{@render affix(suffix)}</span>{/if}</span
	><span bind:this={ruler} class="ruler" aria-hidden="true"
		>{#each glyphs as glyph, n (n)}<span>{glyph}</span>{/each}</span
	></span
>

<style>
	.counter {
		position: relative;
		display: inline-flex;
		align-items: baseline;
		line-height: 1;
		white-space: nowrap;
		direction: ltr;
		unicode-bidi: isolate;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		border: 0;
		white-space: nowrap;
		clip-path: inset(50%);
	}
	.row {
		display: inline-flex;
		align-items: baseline;
		margin-inline: calc(var(--counter-gap, 0px) / -2);
		user-select: none;
	}
	.affix,
	.digit,
	.symbol {
		margin-inline: calc(var(--counter-gap, 0px) / 2 * var(--counter-shown, 1));
		opacity: var(--counter-shown, 1);
	}
	.affix {
		white-space: pre;
	}
	.digit {
		position: relative;
		box-sizing: content-box;
		display: inline-block;
		text-align: center;
		line-height: calc(1em + var(--counter-padding, 0px));
	}
	.sizer {
		visibility: hidden;
	}
	.window {
		/* eased fade at both ends, as wide as --counter-fade */
		--mask: linear-gradient(
			to bottom,
			rgb(0 0 0 / 0) 0,
			rgb(0 0 0 / 0.0355) calc(var(--counter-fade, 0em) * 0.1667),
			rgb(0 0 0 / 0.2099) calc(var(--counter-fade, 0em) * 0.3333),
			rgb(0 0 0 / 0.5) calc(var(--counter-fade, 0em) * 0.5),
			rgb(0 0 0 / 0.7901) calc(var(--counter-fade, 0em) * 0.6667),
			rgb(0 0 0 / 0.9645) calc(var(--counter-fade, 0em) * 0.8333),
			#000 var(--counter-fade, 0em),
			#000 calc(100% - var(--counter-fade, 0em)),
			rgb(0 0 0 / 0.9645) calc(100% - var(--counter-fade, 0em) * 0.8333),
			rgb(0 0 0 / 0.7901) calc(100% - var(--counter-fade, 0em) * 0.6667),
			rgb(0 0 0 / 0.5) calc(100% - var(--counter-fade, 0em) * 0.5),
			rgb(0 0 0 / 0.2099) calc(100% - var(--counter-fade, 0em) * 0.3333),
			rgb(0 0 0 / 0.0355) calc(100% - var(--counter-fade, 0em) * 0.1667),
			rgb(0 0 0 / 0) 100%
		);
		position: absolute;
		inset: calc(var(--counter-fade, 0em) * -1) 0;
		overflow: hidden;
		pointer-events: none;
		-webkit-mask-image: var(--mask);
		mask-image: var(--mask);
	}
	.strip {
		position: absolute;
		inset: 0;
	}
	.numeral {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		will-change: transform;
	}
	.symbol {
		position: relative;
		display: inline-flex;
		justify-content: center;
		clip-path: inset(-0.5em 0);
	}
	.symbol-text {
		display: inline-block;
		white-space: pre;
	}
	.blur {
		position: absolute;
		width: 0;
		height: 0;
		overflow: hidden;
	}
	.ruler {
		position: absolute;
		top: 0;
		left: 0;
		height: 0;
		overflow: hidden;
		white-space: nowrap;
		visibility: hidden;
		pointer-events: none;
	}
	.ruler span {
		display: inline-block;
	}
</style>
