<script module lang="ts">
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';

	export type ScrollRevealSplit = 'words' | 'chars' | 'lines';
	export type ScrollRevealEffect = 'fade' | 'rise' | 'flip' | 'scale';
	export type ScrollRevealMode = 'scrub' | 'enter';

	type Look = {
		effect: ScrollRevealEffect;
		/** Rise out of a clipped word box instead of floating up. */
		masked: boolean;
		baseOpacity: number;
		blur: number;
		offset: number;
		highlightColor: string;
	};

	// share of the scrub each piece takes to reveal
	const SCRUB_SPAN = 0.5;
	// clips below the word only, so risers and accents stay visible
	const RISE_MASK = 'inset(-1em -1em -0.15em -1em)';

	// keeps a custom end from reaching past the end of the page
	const clampToScroll = (position: string) => (position.startsWith('clamp(') ? position : `clamp(${position})`);
	const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);
	const smooth = (value: number) => value * value * (3 - 2 * value);
	const easeOut = (value: number) => 1 - Math.pow(1 - value, 3);
	const easeBack = (value: number, overshoot: number) => {
		const shifted = value - 1;
		return 1 + (overshoot + 1) * shifted ** 3 + overshoot * shifted ** 2;
	};
	// the highlight flares as a piece arrives, then fades back to the text colour
	const glowAt = (t: number) =>
		t <= 0 || t >= 1 ? 0 : t < 0.35 ? smooth(t / 0.35) : 1 - smooth((t - 0.35) / 0.65);

	/** Draw one piece at progress t, 0 (hidden) to 1 (settled). */
	function paint(piece: HTMLElement, t: number, look: Look) {
		let reveal = t;
		let fadeIn = t;
		let motion = '';
		if (look.effect === 'rise') {
			reveal = easeOut(t);
			fadeIn = clamp01(reveal * 1.25);
			if (reveal < 1)
				motion = look.masked
					? `translateY(${((1 - reveal) * 100).toFixed(2)}%) translateY(${((1 - reveal) * 0.2).toFixed(3)}em)`
					: `translateY(${((1 - reveal) * 0.8).toFixed(3)}em)`;
		} else if (look.effect === 'flip') {
			reveal = easeBack(t, 1.2);
			fadeIn = clamp01(t * 2);
			if (t < 1) motion = `perspective(6em) rotateX(${((1 - reveal) * 90).toFixed(2)}deg)`;
		} else if (look.effect === 'scale') {
			reveal = easeBack(t, 1.6);
			fadeIn = clamp01(t * 1.6);
			if (t < 1) motion = `scale(${(0.35 + 0.65 * reveal).toFixed(4)})`;
		}
		if (look.highlightColor) fadeIn = Math.max(fadeIn, clamp01(t / 0.35));
		const settle = clamp01(reveal);
		const lift = look.offset * (1 - settle);
		piece.style.opacity = t >= 1 ? '' : (look.baseOpacity + (1 - look.baseOpacity) * fadeIn).toFixed(3);
		piece.style.transform = [lift && `translateY(${lift.toFixed(2)}px)`, motion].filter(Boolean).join(' ');
		piece.style.filter = look.blur && settle < 1 ? `blur(${(look.blur * (1 - settle)).toFixed(2)}px)` : '';
		if (look.highlightColor) {
			const glow = glowAt(t);
			piece.style.color =
				glow > 0.002
					? `color-mix(in srgb, ${look.highlightColor} ${(glow * 100).toFixed(1)}%, currentColor)`
					: '';
		}
	}
</script>

<script lang="ts">
	import { tick, type Snippet } from 'svelte';

	interface Props {
		/** Plain text, or a snippet; a snippet of plain text is still split, richer markup reveals as one piece. */
		children?: Snippet | string;
		/** The scrolling element; the page when left out. */
		scrollContainerRef?: HTMLElement | null;
		enableBlur?: boolean;
		/** Opacity of pieces not yet revealed, 0 to 1. */
		baseOpacity?: number;
		/** Starting tilt of the whole block, in degrees. */
		baseRotation?: number;
		/** In px. */
		blurStrength?: number;
		/** Starting drop of each piece, in px. */
		baseOffset?: number;
		/** Between pieces, as a share of the scroll (scrub) or in seconds (enter). */
		stagger?: number;
		/** Seconds the scrub lags behind the scroll; 0 follows it exactly. */
		smoothing?: number;
		splitBy?: ScrollRevealSplit;
		effect?: ScrollRevealEffect;
		/** Tie the reveal to the scroll position, or play it once on entering. */
		mode?: ScrollRevealMode;
		/** Per piece in 'enter' mode, in seconds. */
		duration?: number;
		/** Pieces flash this colour as they arrive. */
		highlightColor?: string;
		class?: string;
		containerClassName?: string;
		textClassName?: string;
		/** ScrollTrigger end of the rotation. */
		rotationEnd?: string;
		/** ScrollTrigger end of the reveal. */
		wordAnimationEnd?: string;
	}

	let {
		children,
		scrollContainerRef,
		enableBlur = true,
		baseOpacity = 0.1,
		baseRotation = 3,
		blurStrength = 4,
		baseOffset = 0,
		stagger = 0.05,
		smoothing = 0,
		splitBy = 'words',
		effect: effectName = 'fade',
		mode = 'scrub',
		duration = 0.8,
		highlightColor = '',
		class: className,
		containerClassName,
		textClassName,
		rotationEnd = 'bottom bottom',
		wordAnimationEnd = 'bottom bottom'
	}: Props = $props();

	let container = $state<HTMLHeadingElement>();
	let body = $state<HTMLSpanElement>();
	let snippetText = $state<string | null>(null);
	let probed = $state(false);

	const text = $derived((typeof children === 'string' ? children : snippetText)?.trim() ?? null);
	// words and the whitespace between them, so the spacing survives
	const words = $derived(text === null ? null : text.split(/(\s+)/));

	// render a snippet once, then take its text if it is plain
	$effect(() => {
		if (!body || typeof children !== 'function' || probed) return;
		const plain = Array.from(body.childNodes).every(
			(child) => child.nodeType === Node.TEXT_NODE || child.nodeType === Node.COMMENT_NODE
		);
		snippetText = plain ? (body.textContent ?? '') : null;
		probed = true;
	});

	$effect(() => {
		const el = container;
		const textNode = body;
		const ready = typeof children !== 'function' || probed;
		const scroller = scrollContainerRef;
		void words;
		const look: Look = {
			effect: effectName,
			masked: false,
			baseOpacity,
			blur: enableBlur ? blurStrength : 0,
			offset: baseOffset,
			highlightColor
		};
		const o = { splitBy, mode, duration, baseRotation, stagger, smoothing, rotationEnd, wordAnimationEnd };
		if (!el || !textNode || !ready) return;
		// a container was asked for but is not bound yet
		if (scrollContainerRef !== undefined && !scroller) return;

		let media: gsap.MatchMedia | undefined;
		let cancelled = false;
		// the snippet probe can change `words` in this same flush, before the split spans render
		tick().then(() => {
			if (cancelled) return;
			gsap.registerPlugin(ScrollTrigger);
			const target: HTMLElement | Window = scroller || window;
			const wrappers = [...el.querySelectorAll<HTMLElement>('[data-word]')];
			const pieces = wrappers.length ? [...el.querySelectorAll<HTMLElement>('[data-piece]')] : [textNode];
			const viewHeight = () => (target instanceof HTMLElement ? target.clientHeight : innerHeight);
			const scrub = o.smoothing > 0 ? o.smoothing : true;
			const span = o.mode === 'enter' ? Math.max(0.05, o.duration) : SCRUB_SPAN;
			const gap = Math.max(0, o.stagger);
			look.masked = look.effect === 'rise' && wrappers.length > 0;
			media = gsap.matchMedia();

			// with reduced motion nothing is set up, so the text stays plainly visible
			media.add('(prefers-reduced-motion: no-preference)', () => {
				// the slot each piece reveals in; whole lines share one when splitting by lines
				const order = pieces.map((_, index) => index);
				const last = pieces.map(() => -1);
				const state = { p: 0 };
				let slots = pieces.length;

				const measure = () => {
					if (o.splitBy !== 'lines' || !wrappers.length) return;
					let line = -1;
					let top = -Infinity;
					wrappers.forEach((wrapper, index) => {
						if (Math.abs(wrapper.offsetTop - top) > 2) {
							line += 1;
							top = wrapper.offsetTop;
						}
						order[index] = line;
					});
					slots = line + 1;
				};
				const total = () => span + Math.max(0, slots - 1) * gap;
				const render = () => {
					const at = state.p * total();
					pieces.forEach((piece, index) => {
						const t = clamp01((at - order[index] * gap) / span);
						if (t === last[index]) return;
						last[index] = t;
						paint(piece, t, look);
					});
				};

				measure();
				for (const piece of pieces) {
					piece.style.willChange =
						pieces.length > 80 ? '' : look.effect === 'fade' && !look.offset ? 'opacity' : 'opacity, transform';
					piece.style.transformOrigin = look.effect === 'flip' ? '50% 100%' : '';
				}
				if (look.masked) for (const wrapper of wrappers) wrapper.style.clipPath = RISE_MASK;
				render();

				if (o.mode === 'enter') {
					let played = false;
					const play = () => {
						if (played) return;
						played = true;
						gsap.to(state, { p: 1, duration: total(), ease: 'none', onUpdate: render });
						if (o.baseRotation) gsap.to(el, { rotate: 0, duration: Math.min(total(), 1.4), ease: 'power3.out' });
					};
					// when a fifth of the block is in view, but never past the end of the scroll
					const startAt = () => {
						const view = viewHeight();
						const top =
							el.getBoundingClientRect().top -
							(target instanceof HTMLElement
								? target.getBoundingClientRect().top + target.clientTop - target.scrollTop
								: -scrollY);
						const raw = top - view + 0.2 * Math.min(el.offsetHeight, view);
						return Math.min(raw, ScrollTrigger.maxScroll(target) - 1);
					};
					if (o.baseRotation) gsap.set(el, { transformOrigin: '0% 50%', rotate: o.baseRotation });
					ScrollTrigger.create({
						trigger: el,
						scroller: target,
						start: startAt,
						onEnter: play,
						onLeave: play,
						onRefresh: (self) => {
							if (self.progress > 0) play();
						}
					});
				} else {
					if (o.baseRotation) {
						gsap.fromTo(
							el,
							{ transformOrigin: '0% 50%', rotate: o.baseRotation },
							{
								ease: 'none',
								rotate: 0,
								scrollTrigger: {
									trigger: el,
									scroller: target,
									start: 'top bottom',
									end: clampToScroll(o.rotationEnd),
									scrub
								}
							}
						);
					}
					gsap.to(state, {
						p: 1,
						ease: 'none',
						onUpdate: render,
						scrollTrigger: {
							trigger: el,
							scroller: target,
							start: () => `top bottom-=${0.2 * Math.min(el.offsetHeight, viewHeight())}`,
							end: clampToScroll(o.wordAnimationEnd),
							scrub
						}
					});
				}

				// line slots move when the text rewraps
				const resize =
					o.splitBy === 'lines'
						? new ResizeObserver(() => {
								measure();
								last.fill(-1);
								render();
							})
						: null;
				resize?.observe(textNode);

				return () => {
					resize?.disconnect();
					for (const piece of pieces)
						for (const property of ['opacity', 'transform', 'transformOrigin', 'filter', 'color', 'willChange'] as const)
							piece.style[property] = '';
					for (const wrapper of wrappers) wrapper.style.clipPath = '';
				};
			});

		});

		return () => {
			cancelled = true;
			media?.revert();
		};
	});
</script>

<h2 bind:this={container} class={['scroll-reveal', className, containerClassName]} aria-label={text ?? undefined}>
	<span bind:this={body} class={['body', textClassName]} aria-hidden={text === null ? undefined : true}
		>{#if words !== null}{#each words as word, index (index)}{#if word.trim() === ''}{word}{:else}<span
						class="word"
						data-word
						>{#if splitBy === 'chars'}{#each Array.from(word) as char, charIndex (charIndex)}<span
									class="piece"
									data-piece>{char}</span
								>{/each}{:else}<span class="piece" data-piece>{word}</span>{/if}</span
					>{/if}{/each}{:else if typeof children === 'function'}{@render children()}{/if}</span
	>
</h2>

<style>
	/* :where keeps these defaults below any class the consumer passes */
	:where(.scroll-reveal) {
		margin: 1.25rem 0;
	}
	:where(.body) {
		display: block;
		font-size: clamp(1.6rem, 4vw, 3rem);
		font-weight: 600;
		line-height: 1.5;
	}
	.word,
	.piece {
		display: inline-block;
	}
</style>
