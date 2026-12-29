<script module lang="ts">
	import { motionValue, type MotionValue, type Transition } from 'motion';

	export type RotatingTextEffect = 'slide' | 'flip' | 'blur' | 'scale' | 'drop';
	export type RotatingTextTarget = Record<string, string | number>;

	interface Preset {
		initial: RotatingTextTarget;
		animate: RotatingTextTarget;
		exit: RotatingTextTarget;
		transition: Transition;
		exitTransition?: Transition;
	}

	interface Word {
		characters: string[];
		needsSpace: boolean;
	}

	/** One rendered text: it enters, stays, and leaves as a unit. */
	interface Block {
		id: number;
		index: number;
		words: Word[];
		/** Characters in all words. */
		total: number;
		/** A random start order, for staggerFrom 'random'. */
		shuffled: number[];
		/** Index of each word's first character. */
		offsets: number[];
		enter: boolean;
		mounted: boolean;
		exiting: boolean;
		charStyle: string;
		el: HTMLSpanElement | null;
		chars: Map<number, HTMLSpanElement>;
		x: MotionValue<number>;
		y: MotionValue<number>;
	}

	type Point = { x: number; y: number };

	const layoutSpring: Transition = { type: 'spring', damping: 25, stiffness: 300 };
	const widthSpring: Transition = { type: 'spring', damping: 34, stiffness: 320 };
	const blockGlide: Transition = { duration: 0.45, ease: [0.4, 0, 0.1, 1] };
	// flips turn around a point behind the letter, like a drum
	const flipStyle = 'transform-origin: 50% 50% -0.45em; backface-visibility: hidden;';

	const presets: Record<RotatingTextEffect, (up: boolean) => Preset> = {
		slide: (up) => ({
			initial: { y: up ? '100%' : '-100%', opacity: 0 },
			animate: { y: 0, opacity: 1 },
			exit: { y: up ? '-120%' : '120%', opacity: 0 },
			transition: { type: 'spring', damping: 25, stiffness: 300 }
		}),
		flip: (up) => ({
			initial: { rotateX: up ? -90 : 90, opacity: 0, transformPerspective: 480 },
			animate: { rotateX: 0, opacity: 1, transformPerspective: 480 },
			exit: { rotateX: up ? 90 : -90, opacity: 0, transformPerspective: 480 },
			transition: { type: 'tween', duration: 0.6, ease: [0.34, 1.4, 0.64, 1] },
			exitTransition: { type: 'tween', duration: 0.32, ease: [0.5, 0, 0.75, 0] }
		}),
		blur: (up) => ({
			initial: { y: up ? '45%' : '-45%', opacity: 0 },
			animate: { y: 0, opacity: 1 },
			exit: { y: up ? '-45%' : '45%', opacity: 0 },
			transition: { type: 'tween', duration: 0.55, ease: [0.22, 1, 0.36, 1] }
		}),
		scale: (up) => ({
			initial: { scale: up ? 0.35 : 1.7, opacity: 0 },
			animate: { scale: 1, opacity: 1 },
			exit: { scale: up ? 1.7 : 0.35, opacity: 0 },
			transition: { type: 'spring', damping: 17, stiffness: 240 }
		}),
		drop: () => ({
			initial: { y: '-110%', opacity: 0 },
			animate: { y: 0, opacity: 1 },
			exit: { y: '110%', opacity: 0 },
			transition: { type: 'spring', damping: 18, stiffness: 320, mass: 0.9 },
			exitTransition: { type: 'tween', duration: 0.3, ease: [0.55, 0, 1, 0.45] }
		})
	};

	const transformOrder = [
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
	// values that move the layout; they jump instead of animating under reduced motion
	const positional = new Set([
		'x',
		'y',
		'translateX',
		'translateY',
		'top',
		'left',
		'right',
		'bottom',
		'width',
		'height'
	]);
	const unitless = new Set([
		'opacity',
		'zIndex',
		'fontWeight',
		'lineHeight',
		'flexGrow',
		'flexShrink',
		'order'
	]);

	const unitOf = (key: string) =>
		key.startsWith('scale')
			? ''
			: key.startsWith('rotate') || key.startsWith('skew')
				? 'deg'
				: 'px';

	/** A motion target as inline CSS, so characters render in their first frame before motion runs. */
	function styleOf(state: RotatingTextTarget) {
		const transforms = transformOrder
			.filter((key) => key in state)
			.map((key) => {
				const value = state[key];
				return `${transformNames[key] ?? key}(${typeof value === 'number' ? value + unitOf(key) : value})`;
			});
		const rules = Object.entries(state)
			.filter(([key]) => !transformOrder.includes(key) && key !== 'transition')
			.map(([key, value]) => {
				const name = key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
				return `${name}: ${typeof value === 'number' && !unitless.has(key) ? `${value}px` : value};`;
			});
		if (transforms.length) rules.push(`transform: ${transforms.join(' ')};`);
		return rules.join(' ');
	}

	let segmenter: Intl.Segmenter | null | undefined;
	function graphemes(text: string) {
		segmenter ??=
			typeof Intl.Segmenter === 'function'
				? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
				: null;
		return segmenter
			? Array.from(segmenter.segment(text), (part) => part.segment)
			: Array.from(text);
	}

	function split(text: string, by: string): Word[] {
		const separator = by === 'characters' || by === 'words' ? ' ' : by === 'lines' ? '\n' : by;
		const parts = text.split(separator);
		return parts.map((part, i) => ({
			characters: by === 'characters' ? graphemes(part) : [part],
			needsSpace: i !== parts.length - 1
		}));
	}

	function layoutOf(words: Word[]) {
		const offsets: number[] = [];
		let total = 0;
		for (const word of words) {
			offsets.push(total);
			total += word.characters.length;
		}
		const shuffled = Array.from({ length: total }, (_, i) => i).sort(() => Math.random() - 0.5);
		return { total, shuffled, offsets };
	}

	/** Near-black or white, whichever reads better on the colour; undefined if it cannot be parsed. */
	function readableOn(color: string) {
		const value = String(color ?? '').trim();
		let rgb: number[] | undefined;
		const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i)?.[1];
		if (hex) {
			const digits =
				hex.length < 6 ? [...hex.slice(0, 3)].map((c) => c + c).join('') : hex.slice(0, 6);
			rgb = [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16));
		} else {
			rgb = value
				.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i)
				?.slice(1, 4)
				.map(Number);
		}
		if (!rgb) return undefined;
		const [r, g, b] = rgb.map((channel) => {
			const c = Math.min(Math.max(channel / 255, 0), 1);
			return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#0b0b0c' : '#ffffff';
	}

	const relative = (el: Element, parent: Element): Point => {
		const a = el.getBoundingClientRect();
		const b = parent.getBoundingClientRect();
		return { x: a.left - b.left, y: a.top - b.top };
	};
</script>

<script lang="ts">
	import { animate } from 'motion';
	import { tick, untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLSpanElement>, 'style' | 'children'> {
		texts: string[];
		/** Motion transition for the characters; replaces the effect's. */
		transition?: Transition;
		/** Motion target characters enter from; replaces the effect's. */
		initial?: RotatingTextTarget;
		/** Motion target characters rest at; replaces the effect's. */
		animate?: RotatingTextTarget;
		/** Motion target characters leave to; replaces the effect's. */
		exit?: RotatingTextTarget;
		effect?: RotatingTextEffect;
		direction?: 'up' | 'down';
		/** Put the text on a block of colour that resizes to fit each one. */
		highlight?: boolean;
		/** Hex or rgb(); the text turns dark or light to match. */
		highlightColor?: string;
		/** 'wait' brings the next text in after the last has left, 'sync' at the same time. */
		animatePresenceMode?: 'sync' | 'wait';
		/** Animate the first text in on mount. */
		animatePresenceInitial?: boolean;
		/** In ms. */
		rotationInterval?: number;
		/** Delay between characters, in seconds. */
		staggerDuration?: number;
		/** Where the stagger starts; a number is a character index. */
		staggerFrom?: 'first' | 'last' | 'center' | 'random' | number;
		loop?: boolean;
		/** Rotate on a timer; off, call next() yourself. */
		auto?: boolean;
		pauseOnHover?: boolean;
		/** Blur characters while they move, in px. */
		blur?: number;
		/** 'characters', 'words', 'lines' or any separator string. */
		splitBy?: string;
		onNext?: (index: number) => void;
		mainClassName?: string;
		splitLevelClassName?: string;
		elementLevelClassName?: string;
		style?: string;
	}

	let {
		texts,
		transition,
		initial,
		animate: restState,
		exit,
		effect: kind = 'slide',
		direction = 'up',
		highlight = false,
		highlightColor = '#19b378',
		animatePresenceMode = 'wait',
		animatePresenceInitial = false,
		rotationInterval = 2000,
		staggerDuration = 0,
		staggerFrom = 'first',
		loop = true,
		auto = true,
		pauseOnHover = false,
		blur = 0,
		splitBy = 'characters',
		onNext,
		onmouseenter,
		onmouseleave,
		mainClassName,
		splitLevelClassName,
		elementLevelClassName,
		class: className,
		style,
		...rest
	}: Props = $props();

	let current = $state(0);
	let hovered = $state(false);
	let reduce = $state(false);
	let outer = $state<HTMLSpanElement>();
	let content = $state<HTMLSpanElement>();
	let boxWidth = $state<string>();
	let shift = $state<string>();
	let blocks = $state.raw<Block[]>([]);
	// the index last navigated to, ahead of the render
	let shown = 0;
	let nextId = 0;
	let destroyed = false;

	const width = motionValue<number | string>('auto');
	const outerX = motionValue(0);
	const outerY = motionValue(0);

	const lastIndex = $derived(Math.max(texts.length - 1, 0));
	const activeIndex = $derived(Math.min(current, lastIndex));
	const preset = $derived((presets[kind] ?? presets.slide)(direction !== 'down'));
	const blurPx = $derived(blur > 0 ? blur : kind === 'blur' ? 10 : 0);
	const blurred = (state: RotatingTextTarget, px: number) =>
		blurPx > 0 ? { ...state, filter: `blur(${px}px)` } : state;
	const enterFrom = $derived(blurred(initial ?? preset.initial, blurPx));
	const enterTo = $derived(blurred(restState ?? preset.animate, 0));
	const leaveTo = $derived(blurred(exit ?? preset.exit, blurPx));
	const enterTransition = $derived(transition ?? preset.transition);
	const leaveTransition = $derived(
		transition || exit ? enterTransition : (preset.exitTransition ?? enterTransition)
	);
	const paused = $derived(pauseOnHover && hovered);
	const ink = $derived(highlight ? readableOn(highlightColor) : undefined);

	const staggerDelay = (block: Block, index: number) => {
		const { total, shuffled } = block;
		if (staggerFrom === 'first') return index * staggerDuration;
		if (staggerFrom === 'last') return (total - 1 - index) * staggerDuration;
		if (staggerFrom === 'center') return Math.abs(Math.floor(total / 2) - index) * staggerDuration;
		if (staggerFrom === 'random') return shuffled[index] * staggerDuration;
		return Math.abs(staggerFrom - index) * staggerDuration;
	};

	const gentle = (options: Transition, state: RotatingTextTarget): Transition => {
		if (!reduce) return options;
		const next: Record<string, unknown> = { ...options };
		for (const key of Object.keys(state)) if (positional.has(key)) next[key] = { type: false };
		return next as Transition;
	};

	function enterChar(block: Block, el: HTMLSpanElement, index: number) {
		const keyframes = Object.fromEntries(
			Object.entries(enterTo).map(([key, value]) => [
				key,
				key in enterFrom ? [enterFrom[key], value] : value
			])
		);
		const options = { ...enterTransition, delay: staggerDelay(block, index) } as Transition;
		animate(el, keyframes as never, gentle(options, enterTo) as never);
	}

	function exitChar(block: Block, el: HTMLSpanElement, index: number) {
		const options = { ...leaveTransition, delay: staggerDelay(block, index) } as Transition;
		const run = animate(el, leaveTo as never, gentle(options, leaveTo) as never);
		return Promise.resolve(run.finished).catch(() => undefined);
	}

	function character(el: HTMLSpanElement, { block, index }: { block: Block; index: number }) {
		block.chars.set(index, el);
		if (block.enter || block.mounted) enterChar(block, el, index);
		else animate(el, enterTo as never, { duration: 0 } as never);
		return {
			destroy() {
				if (block.chars.get(index) === el) block.chars.delete(index);
			}
		};
	}

	function blockNode(el: HTMLSpanElement, block: Block) {
		block.el = el;
		const write = () => {
			const x = block.x.get();
			const y = block.y.get();
			el.style.transform = x || y ? `translateX(${x}px) translateY(${y}px)` : '';
		};
		const stops = [block.x.on('change', write), block.y.on('change', write)];
		return {
			destroy() {
				stops.forEach((stop) => stop());
				block.x.stop();
				block.y.stop();
				block.el = null;
			}
		};
	}

	function createBlock(index: number, enter: boolean): Block {
		const words = split(texts[index] ?? '', splitBy);
		return {
			id: ++nextId,
			index,
			words,
			...layoutOf(words),
			enter,
			mounted: false,
			exiting: false,
			charStyle:
				`${kind === 'flip' ? flipStyle : ''} ${styleOf(enter ? enterFrom : enterTo)}`.trim(),
			el: null,
			chars: new Map(),
			x: motionValue(0),
			y: motionValue(0)
		};
	}

	/** Animates whatever a change moves from where it was, like motion's layout prop. */
	async function withLayout(change: () => void) {
		const layout = !highlight;
		const parent = outer?.parentElement;
		const before = {
			outer: layout && outer && parent ? relative(outer, parent) : null,
			blocks: new Map(
				layout && outer
					? blocks
							.filter((block) => block.el)
							.map((block) => [block.id, relative(block.el!, outer!)])
					: []
			)
		};
		change();
		await tick();
		if (destroyed || !layout || highlight || !outer) return;
		const glide = (
			from: Point,
			to: Point,
			x: MotionValue<number>,
			y: MotionValue<number>,
			options: Transition
		) => {
			const dx = from.x - (to.x - x.get());
			const dy = from.y - (to.y - y.get());
			if (Math.abs(dx) >= 0.5) {
				x.set(dx);
				animate(x, 0, options as never);
			}
			if (Math.abs(dy) >= 0.5) {
				y.set(dy);
				animate(y, 0, options as never);
			}
		};
		if (before.outer && outer.parentElement)
			glide(
				before.outer,
				relative(outer, outer.parentElement),
				outerX,
				outerY,
				transition ?? layoutSpring
			);
		for (const block of blocks) {
			const from = before.blocks.get(block.id);
			if (from && block.el) glide(from, relative(block.el, outer), block.x, block.y, blockGlide);
		}
	}

	function mountBlock(index: number, enter: boolean) {
		const block = createBlock(index, enter);
		blocks = [...blocks, block];
		tick().then(() => (block.mounted = true));
	}

	async function exitBlock(block: Block) {
		block.exiting = true;
		const leaving = [...block.chars].map(([index, el]) => exitChar(block, el, index));
		await Promise.all(leaving);
		if (destroyed) return;
		await withLayout(() => {
			blocks = blocks.filter((item) => item.id !== block.id);
			// in 'wait' mode the next text comes in once nothing is left
			if (animatePresenceMode === 'wait' && !blocks.length) mountBlock(activeIndex, true);
		});
	}

	function present(index: number, words: Word[]) {
		if (!blocks.length) return mountBlock(index, animatePresenceInitial);
		const staying = blocks.find((block) => !block.exiting);
		if (staying?.index === index) {
			// same text, new content: swap it in place
			if (JSON.stringify(staying.words) === JSON.stringify(words)) return;
			const updated = { ...staying, words, ...layoutOf(words) };
			withLayout(
				() => (blocks = blocks.map((block) => (block.id === staying.id ? updated : block)))
			);
			return;
		}
		if (staying) exitBlock(staying);
		if (animatePresenceMode === 'sync') withLayout(() => mountBlock(index, true));
	}

	$effect(() => {
		const index = activeIndex;
		const words = split(texts[index] ?? '', splitBy);
		untrack(() => present(index, words));
	});

	function goTo(index: number) {
		if (index === shown) return;
		shown = index;
		current = index;
		onNext?.(index);
	}

	export function next() {
		const at = Math.min(shown, lastIndex);
		goTo(at < lastIndex ? at + 1 : loop ? 0 : at);
	}

	export function previous() {
		const at = Math.min(shown, lastIndex);
		goTo(at > 0 ? at - 1 : loop ? lastIndex : at);
	}

	export function jumpTo(index: number) {
		goTo(Math.max(0, Math.min(index, lastIndex)));
	}

	export function reset() {
		goTo(0);
	}

	$effect(() => {
		void [activeIndex, lastIndex, loop];
		if (!auto || paused) return;
		const timer = setTimeout(next, rotationInterval);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		const sync = () => (reduce = media.matches);
		sync();
		media.addEventListener('change', sync);
		const moveOuter = () => {
			const x = outerX.get();
			const y = outerY.get();
			shift = x || y ? `translateX(${x}px) translateY(${y}px)` : undefined;
		};
		const stops = [
			width.on('change', (value) => (boxWidth = typeof value === 'number' ? `${value}px` : value)),
			outerX.on('change', moveOuter),
			outerY.on('change', moveOuter)
		];
		return () => {
			destroyed = true;
			media.removeEventListener('change', sync);
			stops.forEach((stop) => stop());
			[width, outerX, outerY].forEach((value) => value.destroy());
		};
	});

	// switching the highlight rebuilds the markup, so start over with a fresh text
	let wasHighlighted = untrack(() => highlight);
	$effect.pre(() => {
		if (highlight === wasHighlighted) return;
		wasHighlighted = highlight;
		untrack(() => {
			blocks = [];
			mountBlock(activeIndex, animatePresenceInitial);
		});
	});

	$effect(() => {
		const node = content;
		const still = reduce;
		if (!highlight || !node) {
			width.set('auto');
			return;
		}
		let run: ReturnType<typeof animate> | undefined;
		let first = true;
		const fit = () => {
			const target = node.offsetWidth + 1;
			run?.stop();
			if (first || still) {
				first = false;
				width.set(target);
				return;
			}
			run = animate(width, target, widthSpring as never);
		};
		fit();
		const observer = new ResizeObserver(fit);
		observer.observe(node);
		return () => {
			observer.disconnect();
			run?.stop();
		};
	});

	$effect(() => {
		if (!highlight) return;
		outerX.stop();
		outerY.stop();
		outerX.set(0);
		outerY.set(0);
	});
</script>

{#snippet presence()}
	{#each blocks as block (block.id)}
		<span
			use:blockNode={block}
			class={['block', splitBy === 'lines' && 'lines']}
			aria-hidden="true"
		>
			{#each block.words as word, w (w)}
				<span class={['word', splitLevelClassName]}>
					{#each word.characters as char, c (c)}
						<span
							use:character={{ block, index: block.offsets[w] + c }}
							class={['char', elementLevelClassName]}
							style={block.charStyle}
						>
							{char}
						</span>
					{/each}
					{#if word.needsSpace}<span class="space">{' '}</span>{/if}
				</span>
			{/each}
		</span>
	{/each}
{/snippet}

<span
	bind:this={outer}
	class={['rotating-text', highlight && 'highlight', mainClassName, className]}
	{...rest}
	{style}
	style:width={highlight ? boxWidth : undefined}
	style:background-color={highlight ? highlightColor : undefined}
	style:color={ink}
	style:transform={highlight ? undefined : shift}
	onmouseenter={(event) => {
		if (pauseOnHover) hovered = true;
		onmouseenter?.(event);
	}}
	onmouseleave={(event) => {
		hovered = false;
		onmouseleave?.(event);
	}}
>
	<span class="sr-only">{texts[activeIndex]}</span>
	{#if highlight}
		<span bind:this={content} class="content">{@render presence()}</span>
	{:else}
		{@render presence()}
	{/if}
</span>

<style>
	.rotating-text {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		white-space: pre-wrap;
	}
	.highlight {
		box-sizing: content-box;
		flex-wrap: nowrap;
		justify-content: center;
		overflow: hidden;
		padding: 0.1em 0.28em;
		border-radius: min(4px, 0.16em);
	}
	.content {
		display: flex;
		flex-shrink: 0;
		white-space: pre;
	}
	.block {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		white-space: pre-wrap;
	}
	.lines {
		flex-direction: column;
		width: 100%;
	}
	.word {
		display: inline-flex;
	}
	.char {
		display: inline-block;
	}
	.space {
		white-space: pre;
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
