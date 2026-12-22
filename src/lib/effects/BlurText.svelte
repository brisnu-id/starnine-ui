<script module lang="ts">
	import type { Easing, Transition } from 'motion';

	export type BlurTextEffect = 'blur' | 'zoom' | 'tilt' | 'focus' | 'drift';
	export type BlurTextStaggerFrom = 'start' | 'center' | 'end' | 'random';
	export type BlurTextTrigger = 'view' | 'load' | 'hover' | 'click';

	type Frame = Record<string, string | number>;
	type Keyframes = Record<string, (string | number)[]>;
	type Target = Frame | Keyframes;
	type Phase = 'from' | 'in' | 'out' | 'rest';
	type Direction = 'top' | 'bottom' | 'left' | 'right';

	interface Recipe {
		from: Frame;
		steps: Frame[];
		exit: Frame;
		/** Keyframe offsets for from + steps, 0 to 1. */
		times: number[];
		fade: Easing;
		/** Spring bounce for the movement; null moves with the fade. */
		bounce: number | null;
		/** Share of the step duration the spring takes to settle. */
		settle: number;
		origin?: string;
		exitEase: Easing;
	}

	const axes: Record<Direction, ['x' | 'y', number]> = {
		top: ['y', -1],
		bottom: ['y', 1],
		left: ['x', -1],
		right: ['x', 1]
	};
	const easeOut: Easing = [0.33, 1, 0.68, 1];
	const easeInOut: Easing = [0.65, 0, 0.35, 1];
	const easeIn: Easing = [0.55, 0, 0.9, 0.45];
	const cssEase = 'cubic-bezier(0.22, 1, 0.36, 1)';
	const springKeys = ['x', 'y', 'scale', 'rotateX', 'rotateY', 'skewX'];
	const instant: Transition = { duration: 0 };
	// written in this order, like motion does
	const transformKeys = [
		'transformPerspective',
		'x',
		'y',
		'z',
		'translateX',
		'translateY',
		'translateZ',
		'scale',
		'scaleX',
		'scaleY',
		'rotate',
		'rotateX',
		'rotateY',
		'rotateZ',
		'skew',
		'skewX',
		'skewY'
	];
	const transformNames: Record<string, string> = {
		transformPerspective: 'perspective',
		x: 'translateX',
		y: 'translateY',
		z: 'translateZ'
	};

	const blurBy = (px: number) => `blur(${Math.max(0, px)}px)`;
	const unitOf = (key: string) =>
		key.startsWith('scale') ? '' : key.startsWith('rotate') || key.startsWith('skew') ? 'deg' : 'px';

	/** Writes a frame straight to the element, so nothing flashes before motion takes over. */
	function paint(el: HTMLElement, frame: Frame) {
		const transform: string[] = [];
		for (const [key, value] of Object.entries(frame))
			if (!transformKeys.includes(key))
				el.style.setProperty(key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), String(value));
		for (const key of transformKeys) {
			const value = frame[key];
			if (value === undefined) continue;
			const name = transformNames[key] ?? key;
			transform.push(`${name}(${typeof value === 'number' ? value + unitOf(key) : value})`);
		}
		el.style.transform = transform.join(' ') || 'none';
	}

	const lastFrame = (target: Target): Frame =>
		Object.fromEntries(
			Object.entries(target).map(([key, value]) => [
				key,
				Array.isArray(value) ? value[value.length - 1] : value
			])
		);

	const sameValue = (a: unknown, b: unknown) =>
		Array.isArray(a) && Array.isArray(b)
			? a.length === b.length && a.every((v, i) => v === b[i])
			: a === b;

	const changes = (prev: Target, next: Target): Target =>
		Object.fromEntries(Object.entries(next).filter(([key, value]) => !sameValue(prev[key], value)));

	function recipe(effect: BlurTextEffect, direction: Direction, amount: number, d: number): Recipe {
		const [axis, sign] = axes[direction] ?? axes.top;
		const b = Math.max(0, amount);

		if (effect === 'zoom')
			return {
				from: { filter: blurBy(b * 1.2), opacity: 0, scale: 1.4, [axis]: sign * d * 0.35 },
				steps: [
					{ filter: blurBy(b * 0.2), opacity: 0.9, scale: 0.97, [axis]: -sign * d * 0.03 },
					{ filter: blurBy(0), opacity: 1, scale: 1, [axis]: 0 }
				],
				exit: { filter: blurBy(b), opacity: 0, scale: 0.82, [axis]: -sign * d * 0.2 },
				times: [0, 0.6, 1],
				fade: easeOut,
				bounce: 0.25,
				settle: 0.5,
				exitEase: easeIn
			};

		if (effect === 'tilt') {
			const rotate = axis === 'y' ? 'rotateX' : 'rotateY';
			const lean = axis === 'y' ? -sign : sign;
			const depth = { transformPerspective: 600 };
			const end = sign < 0 ? 0 : 100;
			return {
				from: { ...depth, filter: blurBy(b), opacity: 0, [rotate]: lean * 55, [axis]: sign * d * 0.5 },
				steps: [
					{
						...depth,
						filter: blurBy(b * 0.15),
						opacity: 0.95,
						[rotate]: -lean * 8,
						[axis]: -sign * d * 0.04
					},
					{ ...depth, filter: blurBy(0), opacity: 1, [rotate]: 0, [axis]: 0 }
				],
				exit: { ...depth, filter: blurBy(b), opacity: 0, [rotate]: -lean * 40, [axis]: -sign * d * 0.3 },
				times: [0, 0.6, 1],
				fade: easeOut,
				bounce: 0.3,
				settle: 0.8,
				// hinge on the edge the words come from
				origin: axis === 'x' ? `${end}% 50% 0` : `50% ${end}% 0`,
				exitEase: easeIn
			};
		}

		if (effect === 'focus') {
			const soft = { filter: blurBy(b * 1.4), opacity: 0.32, scale: 1.12 };
			return {
				from: soft,
				steps: [
					{ filter: blurBy(b * 0.1), opacity: 0.95, scale: 0.995 },
					{ filter: blurBy(0), opacity: 1, scale: 1 }
				],
				exit: soft,
				times: [0, 0.72, 1],
				fade: easeInOut,
				bounce: null,
				settle: 1,
				exitEase: easeInOut
			};
		}

		if (effect === 'drift') {
			const h = direction === 'right' ? 1 : -1;
			const v = axis === 'y' ? sign : 0;
			return {
				from: { filter: blurBy(b), opacity: 0, x: h * d * 1.6, y: v * d * 0.3, skewX: h * 28 },
				steps: [
					{ filter: blurBy(b * 0.15), opacity: 0.95, x: -h * d * 0.06, y: 0, skewX: -h * 7 },
					{ filter: blurBy(0), opacity: 1, x: 0, y: 0, skewX: 0 }
				],
				exit: { filter: blurBy(b), opacity: 0, x: -h * d * 1.2, y: -v * d * 0.2, skewX: h * 20 },
				times: [0, 0.62, 1],
				fade: easeOut,
				bounce: 0.3,
				settle: 0.55,
				exitEase: easeIn
			};
		}

		return {
			from: { filter: blurBy(b), opacity: 0, [axis]: sign * d },
			steps: [
				{ filter: blurBy(b / 2), opacity: 0.5, [axis]: (-sign * d) / 10 },
				{ filter: blurBy(0), opacity: 1, [axis]: 0 }
			],
			exit: { filter: blurBy(b), opacity: 0, [axis]: -sign * d * 0.6 },
			times: [0, 0.5, 1],
			fade: 'linear',
			bounce: 0.35,
			settle: 0.5,
			exitEase: easeIn
		};
	}

	function keyframes(from: Frame, steps: Frame[]): Keyframes {
		const keys = new Set([...Object.keys(from), ...steps.flatMap(Object.keys)]);
		return Object.fromEntries([...keys].map((key) => [key, [from[key], ...steps.map((s) => s[key])]]));
	}

	/** The order each piece starts in; a seeded shuffle keeps 'random' stable between renders. */
	function order(count: number, from: BlurTextStaggerFrom, seedText: string): number[] {
		const ranks = Array.from({ length: count }, (_, i) => i);
		if (from === 'end') return ranks.map((i) => count - 1 - i);
		if (from === 'center') {
			const mid = (count - 1) / 2;
			const offset = count % 2 === 0 ? 0.5 : 0;
			return ranks.map((i) => Math.abs(i - mid) - offset);
		}
		if (from !== 'random') return ranks;
		let seed = 2166136261;
		for (let i = 0; i < seedText.length; i++)
			seed = Math.imul(seed ^ seedText.charCodeAt(i), 16777619) >>> 0;
		const next = () => {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
			return seed / 4294967296;
		};
		const shuffled = ranks.slice();
		for (let i = shuffled.length - 1; i > 0; i--) {
			const j = Math.floor(next() * (i + 1));
			[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
		}
		shuffled.forEach((piece, rank) => (ranks[piece] = rank));
		return ranks;
	}
</script>

<script lang="ts">
	import { animate, type AnimationPlaybackControls } from 'motion';
	import { untrack } from 'svelte';

	interface Props {
		text?: string;
		/** Gap between pieces starting, in ms. */
		delay?: number;
		class?: string;
		animateBy?: 'words' | 'letters';
		/** Side the pieces come in from. */
		direction?: Direction;
		/** Share of the text that must be in view to start, 0 to 1. */
		threshold?: number;
		rootMargin?: string;
		/** Your own starting frame; replaces the effect's. */
		animationFrom?: Frame;
		/** Your own frames to animate through; replaces the effect's. */
		animationTo?: Frame[];
		easing?: Easing | Easing[];
		onAnimationComplete?: () => void;
		/** Time between two frames, in seconds. */
		stepDuration?: number;
		/** Blur to start from, in px. */
		blur?: number;
		/** Distance to travel, in px. */
		distance?: number;
		effect?: BlurTextEffect;
		staggerFrom?: BlurTextStaggerFrom;
		/** Start when scrolled into view, on load, or replay on hover or click. */
		trigger?: BlurTextTrigger;
		/** Play out and in again forever. */
		loop?: boolean;
		/** Pause before looping, in seconds. */
		loopDelay?: number;
		color?: string;
		/** Colour the pieces fade in from. */
		fromColor?: string;
		/** Blur the other words while one is hovered. */
		focusOnHover?: boolean;
	}

	let {
		text = '',
		delay = 200,
		class: className,
		animateBy = 'words',
		direction = 'top',
		threshold = 0.1,
		rootMargin = '0px',
		animationFrom,
		animationTo,
		easing,
		onAnimationComplete,
		stepDuration = 0.35,
		blur = 10,
		distance = 50,
		effect: kind = 'blur',
		staggerFrom = 'start',
		trigger = 'view',
		loop = false,
		loopDelay = 2,
		color,
		fromColor,
		focusOnHover = false
	}: Props = $props();

	const startPhase = (value: BlurTextTrigger): Phase =>
		value === 'load' ? 'in' : value === 'hover' || value === 'click' ? 'rest' : 'from';
	const firstPhase = untrack(() => startPhase(trigger));

	let root = $state<HTMLParagraphElement>();
	let pieceNodes = $state<HTMLSpanElement[]>([]);
	let phase = $state<Phase>(firstPhase);
	let hovered = $state(-1);
	let reduce = $state(false);
	// true once the text has finished coming in and may replay
	let settled = firstPhase === 'rest';
	const applied = new Map<HTMLElement, Target>();
	const running = new Set<AnimationPlaybackControls>();

	const fx = $derived(recipe(kind, direction, blur, distance));
	const custom = $derived(Boolean(animationFrom || animationTo || easing));
	const from = $derived(animationFrom ?? fx.from);
	const steps = $derived(animationTo ?? fx.steps);
	const exit = $derived(animationFrom ?? fx.exit);
	const rest = $derived(steps[steps.length - 1]);
	const entrance = $derived(keyframes(from, custom ? steps : [rest]));
	const duration = $derived(stepDuration * steps.length);
	const times = $derived(
		animationTo ? Array.from({ length: steps.length + 1 }, (_, i) => i / steps.length) : fx.times
	);
	const stagger = $derived(Math.max(0, delay) / 1000);
	const exitDuration = $derived(stepDuration * 1.3);
	const exitStagger = $derived(stagger * 0.4);

	const words = $derived(text.split(' '));
	const pieces = $derived(
		words.flatMap((word, w) => {
			const last = w === words.length - 1;
			if (animateBy === 'words')
				return [{ word: w, content: last ? word : `${word}\u00A0`, key: `word-${w}` }];
			const letters = Array.from(word, (char, c) => ({ word: w, content: char, key: `char-${w}-${c}` }));
			return last ? letters : [...letters, { word: w, content: '\u00A0', key: `space-${w}` }];
		})
	);
	const groups = $derived(
		words.map((_, w) => pieces.flatMap((piece, index) => (piece.word === w ? [index] : [])))
	);
	const ranks = $derived(order(pieces.length, staggerFrom, text));
	const lastRank = $derived(Math.max(0, ...ranks));
	const inTime = $derived(
		(duration * (custom ? 1 : Math.max(1, fx.settle * 2.2)) + lastRank * stagger) * 1000
	);
	const outTime = $derived((exitDuration + lastRank * exitStagger) * 1000);

	const target = $derived<Target>(
		phase === 'in' ? entrance : phase === 'out' ? exit : phase === 'rest' ? rest : from
	);
	const tinted = $derived(Boolean(fromColor) && (phase === 'from' || phase === 'out'));
	const dim = $derived(Math.min(6, Math.max(2, blur * 0.3)));
	const origin = $derived(custom ? undefined : fx.origin);

	$effect(() => {
		reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
	});

	$effect(() => {
		if (phase !== 'from') return;
		if (reduce) {
			// no entrance: show the text as it ends up
			phase = 'rest';
			untrack(() => onAnimationComplete?.());
			return;
		}
		if (trigger !== 'view') {
			phase = startPhase(trigger);
			return;
		}
		if (!root) return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry.isIntersecting) return;
				if (phase === 'from') phase = 'in';
				observer.disconnect();
			},
			{ threshold, rootMargin }
		);
		observer.observe(root);
		return () => observer.disconnect();
	});

	$effect(() => {
		const repeat = loop && !reduce;
		const hold = Math.max(0, loopDelay) * 1000;
		let timer = 0;
		if (phase === 'in') {
			settled = false;
			const inMs = inTime;
			timer = window.setTimeout(() => {
				settled = true;
				onAnimationComplete?.();
				if (repeat) timer = window.setTimeout(() => (phase = 'out'), hold);
			}, inMs);
		} else if (phase === 'rest') {
			settled = true;
			if (repeat) timer = window.setTimeout(() => (phase = 'out'), hold);
		} else if (phase === 'out') {
			settled = false;
			timer = window.setTimeout(() => (phase = 'in'), outTime);
		}
		return () => clearTimeout(timer);
	});

	function replay() {
		if (!settled || reduce || phase === 'out' || phase === 'from') return;
		phase = 'out';
	}

	function transitionFor(rank: number): Transition {
		if (phase === 'out') return { duration: exitDuration, ease: fx.exitEase, delay: rank * exitStagger };
		if (phase !== 'in') return instant;
		const wait = rank * stagger;
		if (custom) return { duration, times, delay: wait, ease: easing ?? 'linear' };
		const transition: Record<string, unknown> = { duration, delay: wait, ease: fx.fade };
		if (fx.bounce === null) return transition;
		// movement springs into place while blur and opacity follow the keyframes
		const spring = { type: 'spring', visualDuration: duration * fx.settle, bounce: fx.bounce, delay: wait };
		for (const key of springKeys) if (key in from) transition[key] = spring;
		return transition;
	}

	function colorTransition(rank: number) {
		if (phase === 'in') return `color ${duration * 0.9}s ${cssEase} ${rank * stagger}s`;
		if (phase === 'out') return `color ${exitDuration}s ${cssEase} ${rank * exitStagger}s`;
		return 'none';
	}

	$effect(() => {
		const next = target;
		const start = firstPhase === 'rest' ? lastFrame(next) : from;
		const jobs = pieces.map((_, index) => [pieceNodes[index], transitionFor(ranks[index])] as const);
		untrack(() => {
			for (const [el, transition] of jobs) {
				if (!el) continue;
				let prev = applied.get(el);
				if (!prev) {
					paint(el, start);
					animate(el, start, instant);
					prev = start;
				}
				const diff = changes(prev, next);
				applied.set(el, next);
				if (!Object.keys(diff).length) continue;
				const run = animate(el, diff, transition);
				running.add(run);
				run.finished.then(() => running.delete(run));
			}
		});
	});

	$effect(() => () => {
		running.forEach((run) => run.stop());
		running.clear();
		applied.clear();
	});
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<p
	bind:this={root}
	class={['blur-text', className]}
	class:clickable={trigger === 'click'}
	style:color
	onpointerenter={trigger === 'hover' ? replay : undefined}
	onclick={trigger === 'click' ? replay : undefined}
>
	<span class="sr-only">{text}</span>
	{#each groups as indices, w (w)}
		{@const dimmed = focusOnHover && hovered !== -1 && hovered !== w}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<span
			class="word"
			style:filter={focusOnHover ? `blur(${dimmed ? dim : 0}px)` : undefined}
			style:opacity={focusOnHover ? (dimmed ? 0.3 : 1) : undefined}
			style:transition={focusOnHover ? `filter 0.45s ${cssEase}, opacity 0.45s ${cssEase}` : undefined}
			onpointerenter={focusOnHover ? () => (hovered = w) : undefined}
			onpointerleave={focusOnHover ? () => (hovered = -1) : undefined}
		>
			{#each indices as index (pieces[index].key)}
				<span
					bind:this={pieceNodes[index]}
					class="piece"
					aria-hidden="true"
					style:transform-origin={origin}
					style:color={fromColor && tinted ? fromColor : undefined}
					style:transition={fromColor ? colorTransition(ranks[index]) : undefined}
					>{pieces[index].content}</span
				>
			{/each}
		</span>
	{/each}
</p>

<style>
	.blur-text {
		display: flex;
		flex-wrap: wrap;
		margin: 0;
	}
	.clickable {
		cursor: pointer;
	}
	.word {
		display: inline-flex;
	}
	.piece {
		display: inline-block;
		will-change: transform, filter, opacity;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
		user-select: none;
	}
</style>
