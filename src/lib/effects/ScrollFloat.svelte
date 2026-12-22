<script module lang="ts">
	export type ScrollFloatEffect = 'float' | 'flip' | 'scatter' | 'blur' | 'wave';
	export type ScrollFloatSplit = 'chars' | 'words';
	export type ScrollFloatDirection = 'up' | 'down';
	export type ScrollFloatOrder = 'start' | 'end' | 'center' | 'edges' | 'random';

	// the end is clamped so text already in place on load starts finished
	const clamped = (position: string) => (position.startsWith('clamp(') ? position : `clamp(${position})`);
	const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

	function smoothstep(from: number, to: number, value: number) {
		const k = clamp01((value - from) / (to - from));
		return k * k * (3 - 2 * k);
	}

	/** Stable pseudo-random 0..1 per piece, so a scrub back and forth replays the same path. */
	function random(index: number, salt: number) {
		const value = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453;
		return value - Math.floor(value);
	}

	/** Start offset of each piece, in timeline seconds. */
	function delays(count: number, order: ScrollFloatOrder, stagger: number) {
		const middle = (count - 1) / 2;
		const ranks = Array.from({ length: count }, (_, i) =>
			order === 'end'
				? count - 1 - i
				: order === 'center'
					? Math.abs(i - middle)
					: order === 'edges'
						? middle - Math.abs(i - middle)
						: i
		);
		if (order === 'random') {
			const shuffled = ranks.map((_, i) => i).sort((a, b) => random(a, 9) - random(b, 9));
			shuffled.forEach((target, rank) => (ranks[target] = rank));
		}
		const first = Math.min(...ranks);
		return ranks.map((rank) => (rank - first) * Math.max(0, stagger));
	}
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		/** Plain text, or a snippet; a snippet of plain text is split as well. */
		children?: string | Snippet;
		/** The scrolling element; null waits for it, left out uses the page. */
		scrollContainerRef?: HTMLElement | null;
		containerClassName?: string;
		textClassName?: string;
		effect?: ScrollFloatEffect;
		splitBy?: ScrollFloatSplit;
		direction?: ScrollFloatDirection;
		order?: ScrollFloatOrder;
		/** Colour the pieces start in before blending to the text colour. */
		fromColor?: string;
		/** Length of one piece's tween, against the stagger. */
		animationDuration?: number;
		/** A GSAP ease name. */
		ease?: string;
		/** ScrollTrigger start position. */
		scrollStart?: string;
		/** ScrollTrigger end position. */
		scrollEnd?: string;
		/** Offset between pieces, against animationDuration. */
		stagger?: number;
		/** Travel of the pieces; 120 is the base. */
		distance?: number;
		/** Vertical stretch the pieces start with. */
		stretch?: number;
		/** Seconds the scrub trails the scroll; 0 follows it exactly. */
		smoothing?: number;
		class?: string;
	}

	let {
		children,
		scrollContainerRef,
		containerClassName,
		textClassName,
		effect: kind = 'float',
		splitBy = 'chars',
		direction = 'up',
		order = 'start',
		fromColor = 'currentColor',
		animationDuration = 1,
		ease = 'back.inOut(2)',
		scrollStart = 'center bottom+=50%',
		scrollEnd = 'bottom bottom-=40%',
		stagger = 0.03,
		distance = 120,
		stretch = 2.3,
		smoothing = 0,
		class: className
	}: Props = $props();

	let container: HTMLHeadingElement;
	let face: HTMLSpanElement;
	let probe = $state<HTMLSpanElement>();
	let probed = $state<string | null>(null);

	const snippet = $derived(typeof children === 'function' ? children : null);
	// null when the snippet holds markup: it is then animated as one piece
	const text = $derived(typeof children === 'string' ? children : snippet ? probed : '');
	const words = $derived(text === null ? null : text.split(/(\s+)/));
	const shiftColor = $derived(fromColor && fromColor !== 'currentColor' ? fromColor : null);
	const shift = $derived(
		shiftColor
			? `color-mix(in oklab, ${shiftColor} calc(var(--scroll-float-mix, 0) * 100%), currentColor)`
			: undefined
	);

	// read the snippet's text from a hidden copy, so it can be split like a string
	$effect(() => {
		const node = probe;
		if (!node) {
			probed = null;
			return;
		}
		const read = () => {
			const nodes = [...node.childNodes].filter((child) => child.nodeType !== Node.COMMENT_NODE);
			probed = nodes.every((child) => child.nodeType === Node.TEXT_NODE)
				? (node.textContent ?? '').trim()
				: null;
		};
		read();
		const observer = new MutationObserver(read);
		observer.observe(node, { childList: true, characterData: true, subtree: true });
		return () => observer.disconnect();
	});

	$effect(() => {
		const options = {
			text,
			kind,
			splitBy,
			direction,
			order,
			shiftColor,
			animationDuration,
			ease,
			scrollStart,
			scrollEnd,
			stagger,
			distance,
			stretch,
			smoothing
		};
		const source = scrollContainerRef;
		if (source === null) return;
		return untrack(() => play(options, source ?? window));
	});

	function play(
		o: {
			kind: ScrollFloatEffect;
			splitBy: ScrollFloatSplit;
			direction: ScrollFloatDirection;
			order: ScrollFloatOrder;
			shiftColor: string | null;
			animationDuration: number;
			ease: string;
			scrollStart: string;
			scrollEnd: string;
			stagger: number;
			distance: number;
			stretch: number;
			smoothing: number;
		},
		scroller: HTMLElement | Window
	) {
		gsap.registerPlugin(ScrollTrigger);
		const pieces = container.querySelectorAll<HTMLElement>(o.splitBy === 'words' ? '[data-word]' : '[data-char]');
		const targets = pieces.length ? [...pieces] : [face];
		const indexOf = new Map<Element, number>(targets.map((target, i) => [target, i]));
		const each = (fn: (index: number) => number) => (_: number, target: Element) => fn(indexOf.get(target) ?? 0);
		const middle = (targets.length - 1) / 2;
		// -1 at the first piece, 1 at the last
		const edge = (i: number) => (middle > 0 ? (i - middle) / middle : 0);
		const offsets = delays(targets.length, o.order, o.stagger);
		const sign = o.direction === 'down' ? -1 : 1;
		const reach = Math.max(0, Number(o.distance) || 0) / 120;
		const squeeze = o.stretch > 0 ? o.stretch ** -0.43 : 1;
		const baseEase = gsap.parseEase(o.ease) || ((p: number) => p);
		const timing = (p: number) => clamp01(baseEase(p));
		const size = () => parseFloat(getComputedStyle(face).fontSize) || 16;
		// a damped bounce that settles at 1, and the sideways sway that goes with it
		const swell = (p: number) => 1 - Math.cos(timing(p) * Math.PI * 2.5) * Math.pow(1 - timing(p), 2.6);
		const sway = (p: number) => Math.sin(timing(p) * Math.PI * 2.5) * Math.pow(1 - timing(p), 2.6);
		const media = gsap.matchMedia();

		// with reduced motion nothing is set, so the text simply stays in place
		media.add('(prefers-reduced-motion: no-preference)', () => {
			const timeline = gsap.timeline({
				scrollTrigger: {
					trigger: container,
					scroller,
					start: o.scrollStart,
					end: clamped(o.scrollEnd),
					scrub: o.smoothing > 0 ? o.smoothing : true,
					invalidateOnRefresh: true
				}
			});
			const add = (from: gsap.TweenVars, to: gsap.TweenVars) => {
				gsap.set(targets, { willChange: 'opacity, transform', ...from });
				timeline.fromTo(
					targets,
					{ willChange: 'opacity, transform', ...from },
					{ duration: o.animationDuration, stagger: (i: number) => offsets[i] || 0, ...to },
					0
				);
			};

			if (o.kind === 'flip') {
				add(
					{
						rotationX: -90 * sign,
						transformPerspective: () => size() * 4,
						transformOrigin: () => `50% 50% ${(-size() * 0.55 * reach).toFixed(2)}`,
						backfaceVisibility: 'hidden'
					},
					{ ease: o.ease, rotationX: 0 }
				);
				add({ opacity: 0 }, { ease: (p: number) => smoothstep(0.05, 0.55, timing(p)), opacity: 1 });
			} else if (o.kind === 'scatter') {
				add(
					{
						x: each((i) => ((random(i, 1) * 2 - 1) * 1.3 - edge(i) * 0.9) * size() * reach),
						y: each((i) => sign * (0.35 + random(i, 2)) * size() * 1.1 * reach),
						rotation: each((i) => (random(i, 3) < 0.5 ? -1 : 1) * (40 + random(i, 4) * 120)),
						scale: each((i) => 0.35 + random(i, 5) * 0.9),
						transformOrigin: '50% 50%'
					},
					{ ease: o.ease, x: 0, y: 0, rotation: 0, scale: 1 }
				);
				add({ opacity: 0 }, { ease: (p: number) => smoothstep(0, 0.4, timing(p)), opacity: 1 });
			} else if (o.kind === 'blur') {
				add(
					{
						willChange: 'opacity, transform, filter',
						opacity: 0,
						y: () => sign * size() * 0.3 * reach,
						scale: 1.45,
						filter: () => `blur(${(size() * 0.2).toFixed(2)}px)`,
						transformOrigin: '50% 50%'
					},
					{ ease: o.ease, opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
				);
			} else if (o.kind === 'wave') {
				add(
					{
						yPercent: 120 * reach * sign,
						scaleY: o.stretch,
						scaleX: squeeze,
						transformOrigin: sign > 0 ? '50% 100%' : '50% 0%'
					},
					{ ease: swell, yPercent: 0, scaleY: 1, scaleX: 1 }
				);
				add({ rotation: 0 }, { ease: sway, rotation: -16 * sign });
				add({ opacity: 0 }, { ease: (p: number) => clamp01(timing(p) * 2.5), opacity: 1 });
			} else {
				add(
					{
						opacity: 0,
						yPercent: 120 * reach * sign,
						scaleY: o.stretch,
						scaleX: squeeze,
						transformOrigin: sign > 0 ? '50% 0%' : '50% 100%'
					},
					{ ease: o.ease, opacity: 1, yPercent: 0, scaleY: 1, scaleX: 1 }
				);
			}

			if (o.shiftColor) {
				add(
					{ '--scroll-float-mix': 1 },
					{ ease: (p: number) => smoothstep(0.5, 1, timing(p)), '--scroll-float-mix': 0 }
				);
			}
		});

		return () => media.revert();
	}
</script>

<h2
	bind:this={container}
	class={['scroll-float', kind === 'float' && 'clip', containerClassName, className]}
>
	{#if text !== null}<span class="sr-only">{text}</span>{/if}<span
		bind:this={face}
		class={['face', textClassName]}
		style:color={text === null ? shift : undefined}
		aria-hidden={text !== null ? 'true' : undefined}
		>{#if words !== null}{#each words as word, w (w)}{#if word.trim() === ''}{word}{:else}<span
						class="word"
						data-word
						>{#each Array.from(word) as char, c (c)}<span class="char" data-char style:color={shift}
								>{char}</span
							>{/each}</span
					>{/if}{/each}{:else if snippet}{@render snippet()}{/if}</span
	>{#if snippet}<span bind:this={probe} hidden>{@render snippet()}</span>{/if}
</h2>

<style>
	.scroll-float {
		margin-block: 1.25rem;
		overflow-x: clip;
		overflow-y: visible;
	}
	.clip {
		overflow: hidden;
	}
	.face {
		display: inline-block;
		font-size: clamp(1.6rem, 8vw, 10rem);
		font-weight: 900;
		line-height: 1.5;
		text-align: center;
	}
	.word {
		display: inline-block;
		white-space: nowrap;
	}
	.char {
		display: inline-block;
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
