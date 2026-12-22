<script module lang="ts">
	export type DecryptedTextTrigger = 'view' | 'hover' | 'inViewHover' | 'click';
	export type DecryptedTextEffect = 'scramble' | 'flip' | 'fade';

	interface Frame {
		shown: string[];
		revealed: boolean[];
		/** 0 to 1: how much of scrambleColor a letter wears. */
		tint: number[];
		/** Opacity in the fade effect. */
		dim: number[];
		/** Horizontal squeeze so a wide glyph fits the slot of a narrow letter. */
		squeeze: number[];
	}

	interface Run {
		forward: boolean;
		/** Part of a loop: hiding again leads straight into the next reveal. */
		cycle: boolean;
		iteration: number;
		/** Sequential mode: letters still to flip, in order; null entries are pauses. */
		queue: (number | null)[];
	}

	type Group = string | { key: number; letters: number[] };

	// opacity of hidden letters in the fade effect, at rest and right at the reveal front
	const fadeFloor = 0.16;
	const fadePeak = 0.62;
	// how many letters ahead of a sequential reveal start to brighten
	const fadeLead = 6;
	const settle =
		'color 0.7s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.6s cubic-bezier(0.22, 1, 0.36, 1)';

	const isSpace = (char: string) => /\s/.test(char);
	const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	// glyph widths per font, shared by every instance
	const widths = new Map<string, Map<string, number>>();
	let measurer: CanvasRenderingContext2D | null = null;

	function fontOf(node: Element) {
		const style = getComputedStyle(node);
		return {
			font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
			spacing: parseFloat(style.letterSpacing) || 0
		};
	}

	function advance(font: string, glyph: string) {
		let table = widths.get(font);
		if (!table) widths.set(font, (table = new Map()));
		let width = table.get(glyph);
		if (width === undefined) {
			measurer ??= document.createElement('canvas').getContext('2d');
			if (!measurer) return 0;
			measurer.font = font;
			table.set(glyph, (width = measurer.measureText(glyph).width));
		}
		return width;
	}

	// a card turning over on a hinge set back from the glyph
	const flipFrames = (angle: number, opacity: number): Keyframe[] => [
		{ transform: `perspective(4em) translateZ(-0.42em) rotateX(${angle}deg) translateZ(0.42em)`, opacity },
		{ transform: 'perspective(4em) translateZ(-0.42em) rotateX(0deg) translateZ(0.42em)', opacity: 1 }
	];
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLSpanElement> {
		text: string;
		/** Time between scramble steps, in ms. */
		speed?: number;
		/** Steps before every letter has resolved (not sequential). */
		maxIterations?: number;
		/** Resolve letters one at a time instead of all at once. */
		sequential?: boolean;
		revealDirection?: 'start' | 'end' | 'center' | 'random';
		/** Scramble with the letters of the text itself. */
		useOriginalCharsOnly?: boolean;
		/** Characters to scramble with. */
		characters?: string;
		/** Class for resolved letters. */
		className?: string;
		/** Class for the wrapper; `class` works too. */
		parentClassName?: string;
		/** Class for scrambled letters. */
		encryptedClassName?: string;
		animateOn?: DecryptedTextTrigger;
		/** With animateOn 'click': reveal once, or scramble again on the next click. */
		clickMode?: 'once' | 'toggle';
		effect?: DecryptedTextEffect;
		/** Colour of scrambled letters; empty keeps the text colour. */
		scrambleColor?: string;
		/** Scramble again after loopDelay and keep cycling. */
		loop?: boolean;
		/** In ms. */
		loopDelay?: number;
		/** With hover: scramble only the letters within this many px of the pointer; 0 scrambles all. */
		hoverRadius?: number;
	}

	let {
		text,
		speed = 50,
		maxIterations = 10,
		sequential = false,
		revealDirection = 'start',
		useOriginalCharsOnly = false,
		characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!@#$%^&*()_+',
		className = '',
		parentClassName = '',
		encryptedClassName = '',
		animateOn = 'hover',
		clickMode = 'once',
		// renamed: a local `effect` would clash with the $effect rune
		effect: look = 'scramble',
		scrambleColor = '',
		loop = false,
		loopDelay = 2000,
		hoverRadius = 0,
		class: wrapperClass,
		...rest
	}: Props = $props();

	const chars = $derived(Array.from(String(text ?? '')));
	const pool = $derived.by(() => {
		const letters = chars.filter((char) => !isSpace(char));
		const source = useOriginalCharsOnly ? [...new Set(letters)] : Array.from(characters);
		return source.length ? source : letters;
	});
	const hoverable = $derived(animateOn === 'hover' || animateOn === 'inViewHover');
	const local = $derived(hoverable && hoverRadius > 0);
	const step = $derived(Math.max(16, speed));
	const startsHidden = (mode: DecryptedTextTrigger) =>
		mode === 'click' || mode === 'view' || mode === 'inViewHover';

	// the first frame is deterministic so server and client render the same scramble
	let frame = $state.raw<Frame>(
		untrack(() => {
			const hidden = startsHidden(animateOn);
			const revealed = chars.map((char) => !hidden || isSpace(char));
			return {
				shown: chars.map((char, i) =>
					revealed[i] ? char : pool[((char.codePointAt(0) ?? 0) + i * 7) % pool.length]
				),
				revealed,
				tint: revealed.map((open) => (open ? 0 : 1)),
				dim: revealed.map((open) => (open ? 1 : fadeFloor)),
				squeeze: revealed.map(() => 1)
			};
		})
	);

	let container = $state<HTMLSpanElement>();
	const cells: (HTMLSpanElement | null)[] = [];
	let centers: ({ x: number; y: number } | null)[] = [];
	/** Which letters are resolved, before hover heat is applied. */
	let open: boolean[] = untrack(() => frame.revealed);
	/** Hover scramble strength per letter, 0 to 1, cooling every step. */
	let heat: number[] = [];
	let warm = false;
	let pointer: { x: number; y: number } | null = null;
	let run: Run | null = null;
	let timer: ReturnType<typeof setInterval> | undefined;
	let hold: ReturnType<typeof setTimeout> | undefined;
	let pending: (() => void) | null = null;
	let visible = true;
	/** Where the current or last run heads: true is resolved. */
	let target = untrack(() => !startsHidden(animateOn));
	let played = false;
	let metrics: ReturnType<typeof fontOf> | null = null;
	let previous: Frame = untrack(() => frame);

	function revealOrder() {
		const order = chars.flatMap((char, i) => (isSpace(char) ? [] : i));
		if (revealDirection === 'end') return order.reverse();
		if (revealDirection === 'center') {
			const middle = Math.floor(chars.length / 2);
			return order.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
		}
		if (revealDirection === 'random')
			for (let i = order.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				[order[i], order[j]] = [order[j], order[i]];
			}
		return order;
	}

	function fit(index: number, glyph: string) {
		if (!metrics && container) metrics = fontOf(container);
		if (!metrics) return 1;
		const room = advance(metrics.font, chars[index] ?? glyph) + metrics.spacing;
		const need = advance(metrics.font, glyph) + metrics.spacing;
		return need > room + 0.01 ? Math.round(Math.max(0.05, room / need) * 1000) / 1000 : 1;
	}

	function paint() {
		const ranks = run?.forward && sequential ? new Map(run.queue.map((i, rank) => [i, rank])) : null;
		const ramp = run?.forward && !sequential ? Math.min(1, run.iteration / Math.max(1, maxIterations)) : 0;
		const next: Frame = { shown: [], revealed: [], tint: [], dim: [], squeeze: [] };

		chars.forEach((char, i) => {
			const blank = isSpace(char);
			const hot = blank ? 0 : heat[i] || 0;
			const hidden = !blank && !open[i];
			const scrambled = hidden || (hot > 0 && Math.random() < hot * 2);
			const glyph = scrambled ? pool[Math.floor(Math.random() * pool.length)] : char;
			next.revealed.push(!scrambled);
			next.shown.push(glyph);
			next.squeeze.push(scrambled ? fit(i, glyph) : 1);

			if (!scrambled) {
				next.tint.push(0);
				next.dim.push(1);
			} else if (!hidden) {
				const level = Math.min(1, hot * 1.5);
				next.tint.push(level);
				next.dim.push(1 - (1 - fadeFloor) * level);
			} else {
				// hidden letters brighten as the reveal approaches them
				const rank = ranks?.get(i);
				const lift = rank === undefined ? ramp : Math.max(0, 1 - rank / fadeLead);
				next.tint.push(1);
				next.dim.push(fadeFloor + (fadePeak - fadeFloor) * lift);
			}
		});
		frame = next;
	}

	const stopTicker = () => {
		clearInterval(timer);
		timer = undefined;
	};
	const startTicker = () => (timer ??= setInterval(tick, step));

	function stopRun() {
		run = null;
		clearTimeout(hold);
		hold = undefined;
		pending = null;
	}

	/** Runs `task` after `delay`, or once the text is back on screen. */
	function later(task: () => void, delay: number) {
		clearTimeout(hold);
		hold = setTimeout(() => {
			hold = undefined;
			if (visible) task();
			else pending = task;
		}, delay);
	}

	function startRun(forward: boolean, { from, cycle = false, lead = 0 }: { from?: boolean[]; cycle?: boolean; lead?: number } = {}) {
		stopRun();
		target = forward;
		if (from) open = from;
		if (reduceMotion()) {
			open = chars.map((char) => forward || isSpace(char));
			paint();
			return;
		}
		const order = forward ? revealOrder() : revealOrder().reverse();
		const current = open;
		const queue = sequential ? order.filter((i) => current[i] !== forward) : [];
		run = { forward, cycle, iteration: 0, queue: [...Array<null>(lead).fill(null), ...queue] };
		paint();
		startTicker();
	}

	function finishRun(finished: Run) {
		if (!loop) return;
		if (finished.forward) later(() => startRun(false, { cycle: true }), Math.max(0, loopDelay));
		else if (finished.cycle)
			startRun(true, { cycle: true, lead: sequential ? Math.max(2, Math.round(320 / step)) : 0 });
	}

	function cool() {
		const box = pointer && container ? container.getBoundingClientRect() : null;
		const fall = 1 / Math.max(1, maxIterations);
		warm = false;
		chars.forEach((char, i) => {
			if (isSpace(char)) return;
			let goal = 0;
			const center = centers[i];
			if (box && center && pointer) {
				const d = Math.hypot(box.left + center.x - pointer.x, box.top + center.y - pointer.y) / Math.max(1, hoverRadius);
				if (d < 1) goal = 1 - d * d * (3 - 2 * d);
			}
			const value = Math.max((heat[i] || 0) - fall, goal);
			heat[i] = value > 0.001 ? value : 0;
			if (heat[i] > 0) warm = true;
		});
	}

	function tick() {
		const current = run;
		if (current) {
			current.iteration += 1;
			let next = open;
			let done: boolean;
			if (sequential) {
				const index = current.queue.shift();
				if (index != null) {
					next = next.slice();
					next[index] = current.forward;
				}
				done = current.queue.length === 0;
			} else if (current.forward) {
				done = current.iteration >= maxIterations;
				if (done) next = chars.map(() => true);
			} else {
				// hide a random handful of the letters still showing
				const showing = next.flatMap((shown, i) => (shown && !isSpace(chars[i]) ? i : []));
				const letters = chars.filter((char) => !isSpace(char)).length;
				const count = Math.max(1, Math.ceil(letters / Math.max(1, maxIterations)));
				next = next.slice();
				for (let k = 0; k < count && showing.length; k++)
					next[showing.splice(Math.floor(Math.random() * showing.length), 1)[0]] = false;
				done = showing.length === 0 || current.iteration >= maxIterations;
				if (done) next = chars.map(isSpace);
			}
			open = next;
			if (done) {
				run = null;
				finishRun(current);
			}
		}
		if (local) cool();
		else warm = false;
		paint();
		if (!run && !warm) stopTicker();
	}

	function measure() {
		if (!container) return;
		const box = container.getBoundingClientRect();
		centers = chars.map((char, i) => {
			const cell = cells[i];
			if (isSpace(char) || !cell) return null;
			const rect = cell.getBoundingClientRect();
			return { x: rect.left - box.left + rect.width / 2, y: rect.top - box.top + rect.height / 2 };
		});
	}

	// a new text or trigger starts over
	$effect(() => {
		const mode = animateOn;
		const list = chars;
		untrack(() => {
			stopRun();
			played = false;
			const hidden = mode === 'click' || (startsHidden(mode) && !reduceMotion());
			target = !hidden;
			open = list.map((char) => !hidden || isSpace(char));
			heat = list.map(() => 0);
			pointer = null;
			paint();
		});
	});

	$effect(() => () => {
		clearInterval(timer);
		clearTimeout(hold);
	});

	// glyph widths change with the font size
	$effect(() => {
		const node = container;
		if (!node) return;
		const observer = new ResizeObserver(() => {
			const next = fontOf(node);
			widths.delete(next.font);
			metrics = next;
			untrack(() => {
				frame = {
					...frame,
					squeeze: frame.shown.map((glyph, i) => (frame.revealed[i] ? 1 : fit(i, glyph)))
				};
			});
		});
		observer.observe(node);
		return () => observer.disconnect();
	});

	$effect(() => {
		void step;
		untrack(() => {
			if (!timer) return;
			stopTicker();
			startTicker();
		});
	});

	$effect(() => {
		if (loop) return;
		clearTimeout(hold);
		hold = undefined;
		pending = null;
	});

	// starts the view trigger, and holds loop pauses while the text is off screen
	$effect(() => {
		const onView = animateOn === 'view' || animateOn === 'inViewHover';
		const looping = loop;
		void chars;
		const node = container;
		if ((!onView && !looping) || !node) return;
		const observer = new IntersectionObserver(
			(entries) => {
				visible = entries.some((entry) => entry.isIntersecting);
				if (!visible) return;
				untrack(() => {
					if (onView && !played) {
						played = true;
						startRun(true);
					}
					const resume = pending;
					pending = null;
					resume?.();
				});
				if (!looping) observer.disconnect();
			},
			{ threshold: 0.1 }
		);
		observer.observe(node);
		return () => {
			observer.disconnect();
			visible = true;
		};
	});

	// flip effect: each changed glyph turns over like a card
	$effect(() => {
		const current = frame;
		untrack(() => {
			const before = previous;
			previous = current;
			if (look !== 'flip' || before.shown === current.shown || reduceMotion()) return;
			current.revealed.forEach((revealed, i) => {
				const node = cells[i];
				if (!node || isSpace(chars[i] ?? ' ')) return;
				if (!revealed)
					node.animate(flipFrames(58 + Math.random() * 26, 0.3), {
						duration: Math.min(step * 0.92, 240),
						easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)'
					});
				else if (before.revealed[i] === false)
					node.animate(flipFrames(90, 0), {
						duration: Math.min(Math.max(step * 7, 360), 760),
						easing: 'cubic-bezier(0.34, 1.45, 0.64, 1)'
					});
			});
		});
	});

	function follow(event: MouseEvent) {
		if (reduceMotion()) return;
		if (!pointer) measure();
		pointer = { x: event.clientX, y: event.clientY };
		startTicker();
	}

	function enter(event: MouseEvent) {
		if (local) return follow(event);
		if (!run) startRun(true, { from: chars.map(isSpace) });
	}

	function leave() {
		if (local) {
			pointer = null;
			return;
		}
		stopRun();
		target = true;
		open = chars.map(() => true);
		paint();
		if (loop && animateOn === 'inViewHover') later(() => startRun(false, { cycle: true }), Math.max(0, loopDelay));
	}

	function click() {
		if (clickMode === 'toggle') startRun(!target);
		else if (!target) startRun(true);
	}

	// words stay whole when the text wraps
	const groups = $derived.by(() => {
		const result: Group[] = [];
		let word: Exclude<Group, string> | null = null;
		chars.forEach((char, i) => {
			if (isSpace(char)) {
				result.push(char);
				word = null;
				return;
			}
			if (!word) result.push((word = { key: i, letters: [] }));
			word.letters.push(i);
		});
		return result;
	});

	const tinted = $derived(Boolean(scrambleColor));
	const fading = $derived(look === 'fade');
	const flipping = $derived(look === 'flip');

	function cellStyle(i: number, revealed: boolean) {
		const style: string[] = [];
		if (tinted || fading)
			style.push(`transition: ${revealed ? settle : `color 0.12s linear, opacity ${step}ms linear`}`);
		if (tinted && !revealed) {
			const amount = Math.round((frame.tint[i] ?? 1) * 100);
			style.push(
				`color: ${amount >= 100 ? scrambleColor : `color-mix(in srgb, ${scrambleColor} ${amount}%, currentColor)`}`
			);
		}
		if (fading) style.push(`opacity: ${revealed ? 1 : (frame.dim[i] ?? fadeFloor)}`);
		return style.join('; ') || undefined;
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<span
	bind:this={container}
	class={['decrypted-text', parentClassName, wrapperClass]}
	role="presentation"
	onmouseenter={hoverable ? enter : undefined}
	onmousemove={local ? follow : undefined}
	onmouseleave={hoverable ? leave : undefined}
	onclick={animateOn === 'click' ? click : undefined}
	{...rest}
	><span class="sr-only">{chars.join('')}</span><span aria-hidden="true"
		>{#each groups as group, g (typeof group === 'string' ? `s${g}` : group.key)}{#if typeof group === 'string'}{group}{:else}<span
					class="word"
					>{#each group.letters as i (i)}{@const revealed = frame.revealed[i] ?? true}<span
							bind:this={cells[i]}
							class={[(!revealed || flipping) && 'cell', revealed ? className : encryptedClassName]}
							style={cellStyle(i, revealed)}
							>{#if revealed}{chars[i]}{:else}<span class="slot">{chars[i]}</span><span
									class="glyph"
									style:transform={frame.squeeze[i] < 1 ? `scaleX(${frame.squeeze[i]})` : undefined}
									>{frame.shown[i] ?? chars[i]}</span
								>{/if}</span
						>{/each}</span
				>{/if}{/each}</span
	></span
>

<style>
	.decrypted-text {
		display: inline-block;
		white-space: pre-wrap;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.word {
		white-space: nowrap;
	}
	.cell {
		position: relative;
		display: inline-block;
	}
	/* keeps the real letter's width so the line does not shift while scrambling */
	.slot {
		visibility: hidden;
	}
	.glyph {
		position: absolute;
		top: 0;
		left: 50%;
		translate: -50% 0;
	}
</style>
