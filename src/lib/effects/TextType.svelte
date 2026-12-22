<script module lang="ts">
	export type TextTypeCursor = 'character' | 'bar' | 'block' | 'underscore';
	export type TextTypeEffect = 'none' | 'fade' | 'blur' | 'rise';

	/** A typo in progress: the planned wrong keys, those typed so far, and whether it is being erased. */
	type Typo = { plan: string[]; tail: string[]; fixing: boolean };

	// nearby keys on a QWERTY layout, for believable typos
	const neighbors: Record<string, string> = {
		a: 'qwsz',
		b: 'vghn',
		c: 'xdfv',
		d: 'serfcx',
		e: 'wsdr',
		f: 'drtgvc',
		g: 'ftyhbv',
		h: 'gyujnb',
		i: 'ujko',
		j: 'huikmn',
		k: 'jiolm',
		l: 'kop',
		m: 'njk',
		n: 'bhjm',
		o: 'iklp',
		p: 'ol',
		q: 'wa',
		r: 'edft',
		s: 'awedxz',
		t: 'rfgy',
		u: 'yhji',
		v: 'cfgb',
		w: 'qase',
		x: 'zsdc',
		y: 'tghu',
		z: 'asx',
		0: '9p',
		1: '2q',
		2: '13w',
		3: '24e',
		4: '35r',
		5: '46t',
		6: '57y',
		7: '68u',
		8: '79i',
		9: '80o'
	};

	const effects: Record<Exclude<TextTypeEffect, 'none'>, [Keyframe[], KeyframeAnimationOptions]> = {
		fade: [[{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' }],
		blur: [
			[
				{ opacity: 0, filter: 'blur(0.3em)' },
				{ opacity: 1, filter: 'blur(0em)' }
			],
			{ duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
		],
		rise: [
			[
				{ opacity: 0, top: '0.6em' },
				{ opacity: 1, top: '0em' }
			],
			{ duration: 480, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' }
		]
	};

	/** Split into user-perceived characters, so emoji and accents type as one key. */
	function graphemes(value: string) {
		if (typeof Intl === 'undefined' || !Intl.Segmenter) return Array.from(value);
		const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
		return Array.from(segmenter.segment(value), (part) => part.segment);
	}

	function typoFor(char: string) {
		const keys = neighbors[char.toLowerCase()];
		if (!keys) return null;
		const pick = keys[Math.floor(Math.random() * keys.length)];
		return char === char.toLowerCase() ? pick : pick.toUpperCase();
	}
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLElement>, 'class'> {
		/** One sentence, or several typed one after another. */
		text: string | string[];
		/** The element to render. */
		as?: string;
		class?: string;
		/** Delay per character in ms. */
		typingSpeed?: number;
		/** Before the first character, in ms. */
		initialDelay?: number;
		/** Hold on a finished sentence, in ms. */
		pauseDuration?: number;
		/** Delay per deleted character in ms. */
		deletingSpeed?: number;
		/** Erase key by key, or select the sentence and clear it at once. */
		deleteMode?: 'backspace' | 'select';
		/** Start over after the last sentence. */
		loop?: boolean;
		showCursor?: boolean;
		hideCursorWhileTyping?: boolean;
		cursorStyle?: TextTypeCursor;
		/** Shown when cursorStyle is 'character'. */
		cursorCharacter?: string;
		cursorColor?: string;
		/** One blink, in seconds; 0 keeps it solid. */
		cursorBlinkDuration?: number;
		cursorClassName?: string;
		/** Slide the cursor to each new character instead of jumping. */
		cursorGlide?: boolean;
		/** How each typed character appears. */
		typeEffect?: TextTypeEffect;
		/** Chance of a typo that gets corrected, 0 to 1. */
		mistakes?: number;
		/** Fixed text before the typed part. */
		prefix?: string;
		prefixColor?: string;
		/** One colour per sentence, cycled. */
		textColors?: string[];
		/** Random delay per character between min and max ms; overrides typingSpeed. */
		variableSpeed?: { min: number; max: number };
		onSentenceComplete?: (sentence: string, index: number) => void;
		/** Wait until scrolled into view. */
		startOnVisible?: boolean;
		/** Type from the end of the sentence back to the start. */
		reverseMode?: boolean;
	}

	let {
		text,
		as = 'div',
		typingSpeed = 50,
		initialDelay = 0,
		pauseDuration = 2000,
		deletingSpeed = 30,
		deleteMode = 'backspace',
		loop = true,
		class: className,
		showCursor = true,
		hideCursorWhileTyping = false,
		cursorStyle = 'character',
		cursorCharacter = '|',
		cursorColor = 'currentColor',
		cursorClassName,
		cursorBlinkDuration = 0.5,
		cursorGlide = true,
		typeEffect = 'none',
		mistakes = 0,
		prefix = '',
		prefixColor = 'currentColor',
		textColors = [],
		variableSpeed,
		onSentenceComplete,
		startOnVisible = false,
		reverseMode = false,
		...rest
	}: Props = $props();

	let sentence = $state(0);
	let count = $state(0);
	let selected = $state(0);
	let typo = $state.raw<Typo | null>(null);
	let deleting = $state(false);
	let visible = $state(untrack(() => !startOnVisible));
	let reduce = $state(false);

	let root = $state<HTMLElement>();
	let caret = $state<HTMLSpanElement>();
	let cursor = $state<HTMLSpanElement>();
	let blink = $state<HTMLSpanElement>();
	let blinking: gsap.core.Timeline | undefined;
	let resume: gsap.core.Tween | undefined;
	let caretAt: { x: number; y: number } | null = null;
	// do not stumble twice on the same character
	let lastTypo = -1;

	const sentences = $derived(Array.isArray(text) ? text : [String(text ?? '')]);
	const index = $derived(sentence % sentences.length);
	const chars = $derived(graphemes(sentences[index]));
	const total = $derived(chars.length);
	const typed = $derived(Math.min(count, total));
	const minSpeed = $derived(variableSpeed?.min ?? typingSpeed);
	const maxSpeed = $derived(variableSpeed?.max ?? typingSpeed);
	const glideTime = $derived(Math.min(0.18, Math.max(0.06, ((minSpeed + maxSpeed) / 2) * 0.0016)));
	const color = $derived(textColors.length ? textColors[index % textColors.length] : 'inherit');
	const cursorHidden = $derived(hideCursorWhileTyping && (typed < total || deleting || typo !== null));

	const pieces = $derived.by(() => {
		const start = reverseMode ? total - typed : 0;
		const marked = Math.min(selected, typed);
		const correct = chars.slice(start, start + typed).map((char, i) => ({
			key: `${start + i}`,
			char,
			marked: reverseMode ? i < marked : i >= typed - marked
		}));
		const wrong = (typo?.tail ?? []).map((char, i) => ({ key: `typo-${i}`, char, marked: false }));
		if (reverseMode) wrong.reverse();
		return reverseMode ? [...wrong, ...correct] : [...correct, ...wrong];
	});

	$effect(() => {
		const query = matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => (reduce = query.matches);
		update();
		query.addEventListener('change', update);
		return () => query.removeEventListener('change', update);
	});

	$effect(() => {
		if (!startOnVisible || !root) return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry.isIntersecting) return;
				visible = true;
				observer.disconnect();
			},
			{ threshold: 0.1 }
		);
		observer.observe(root);
		return () => observer.disconnect();
	});

	$effect(() => {
		const node = blink;
		const duration = cursorBlinkDuration;
		if (!showCursor || !node) return;
		gsap.set(node, { opacity: 1 });
		if (reduce || duration <= 0) return;
		const hold = duration * 0.7;
		const fade = duration * 0.45;
		const timeline = gsap
			.timeline({ repeat: -1 })
			.to(node, { opacity: 0, duration: fade, ease: 'sine.inOut' }, hold)
			.to(node, { opacity: 1, duration: fade, ease: 'sine.inOut' }, hold + fade + duration * 0.4);
		blinking = timeline;
		return () => {
			timeline.kill();
			resume?.kill();
			gsap.killTweensOf(node);
			blinking = undefined;
		};
	});

	$effect.pre(() => {
		void showCursor;
		caretAt = null;
	});

	/** Move the cursor onto the zero-width caret that trails the typed text. */
	function placeCursor(instant: boolean) {
		if (!caret || !cursor) return;
		const x = caret.offsetLeft;
		const y = caret.offsetTop;
		const last = caretAt;
		if (last && Math.abs(last.x - x) < 0.5 && Math.abs(last.y - y) < 0.5) return;
		caretAt = { x, y };

		// jump on line breaks; gliding across the whole line looks wrong
		if (instant || !last || !cursorGlide || reduce || Math.abs(last.y - y) > 1) {
			gsap.killTweensOf(cursor);
			gsap.set(cursor, { x, y });
		} else {
			gsap.to(cursor, { x, y, duration: glideTime, ease: 'power3.out', overwrite: true });
		}

		// stay solid while typing, then pick the blink back up
		if (instant || !blinking || !blink) return;
		const timeline = blinking;
		timeline.pause();
		resume?.kill();
		gsap.to(blink, { opacity: 1, duration: 0.12, ease: 'power1.out' });
		resume = gsap.delayedCall(0.12, () => timeline.restart());
	}

	$effect(() => {
		void [pieces, prefix, prefixColor, color, reverseMode, showCursor, cursorStyle, cursorCharacter];
		void [className, as, caret, cursor, cursorGlide, reduce, glideTime];
		untrack(() => placeCursor(false));
	});

	$effect(() => {
		if (!root) return;
		const observer = new ResizeObserver(() => placeCursor(true));
		observer.observe(root);
		return () => observer.disconnect();
	});

	// one step of the typist per run: schedule the next change, which re-runs this effect
	$effect(() => {
		if (!visible) return;
		const typedNow = typed;
		const totalNow = total;
		const charsNow = chars;
		const current = typo;
		const indexNow = index;
		const list = sentences;
		const eraseSpeed = deletingSpeed;
		const [min, max] = [minSpeed, maxSpeed];
		const instant = reduce;
		const speed = () => min + Math.random() * (max - min);

		let timeout: ReturnType<typeof setTimeout> | undefined;
		const wait = (ms: number, next: () => void) => (timeout = setTimeout(next, ms));

		if (!deleting) {
			if (current) {
				if (instant) wait(0, () => (typo = null));
				else if (!current.fixing) {
					if (current.tail.length < current.plan.length) {
						const tail = current.plan.slice(0, current.tail.length + 1);
						wait(speed(), () => (typo = { ...current, tail }));
					} else {
						// the typist notices the slip
						wait(260 + Math.random() * 320, () => (typo = { ...current, fixing: true }));
					}
				} else if (current.tail.length) {
					wait(Math.max(45, eraseSpeed), () => (typo = { ...current, tail: current.tail.slice(0, -1) }));
				} else {
					wait(90 + Math.random() * 140, () => (typo = null));
				}
			} else if (typedNow < totalNow) {
				const lead = typedNow === 0 ? initialDelay : 0;
				const next = reverseMode ? totalNow - typedNow - 1 : typedNow;
				const wrong =
					mistakes > 0 && typedNow > 0 && lastTypo !== next ? typoFor(charsNow[next]) : null;
				if (instant) {
					wait(lead, () => (count = totalNow));
				} else if (wrong && Math.random() < Math.min(1, mistakes) * 0.16) {
					lastTypo = next;
					const plan = [wrong];
					// sometimes the next key also lands before the typist notices
					const follow = charsNow[reverseMode ? next - 1 : next + 1];
					if (follow && follow.trim() && Math.random() < 0.4) plan.push(follow);
					wait(lead + speed(), () => (typo = { plan, tail: [wrong], fixing: false }));
				} else {
					wait(lead + speed(), () => (count = typedNow + 1));
				}
			} else if (loop || indexNow < list.length - 1) {
				wait(pauseDuration, () => (deleting = true));
			}
		} else if (typedNow > 0) {
			if (instant) wait(0, () => (count = 0));
			else if (deleteMode === 'select') {
				if (selected < typedNow) wait(eraseSpeed, () => (selected += 1));
				else
					wait(Math.max(160, eraseSpeed * 8), () => {
						selected = 0;
						count = 0;
					});
			} else {
				wait(eraseSpeed, () => (count = typedNow - 1));
			}
		} else {
			untrack(() => onSentenceComplete?.(list[indexNow], indexNow));
			lastTypo = -1;
			selected = 0;
			deleting = false;
			sentence = (indexNow + 1) % list.length;
		}

		return () => clearTimeout(timeout);
	});

	// re-runs, and so replays, when typeEffect or the motion preference changes
	function appear(node: HTMLElement) {
		if (typeEffect === 'none' || reduce || typeof node.animate !== 'function') return;
		node.animate(...effects[typeEffect]);
	}
</script>

{#snippet caretMark()}<span bind:this={caret} class="caret">&#8203;</span>{/snippet}

<svelte:element this={as} bind:this={root} class={['text-type', className]} {...rest}
	><span class="sr-only">{prefix + sentences.join(' ')}</span><span aria-hidden="true"
		>{#if prefix}<span style:color={prefixColor}>{prefix}</span>{/if}{#if reverseMode}{@render caretMark()}{/if}<span
			style:color
			>{#each pieces as piece (piece.key)}<span {@attach appear} class={['char', piece.marked && 'marked']}
					>{piece.char}</span
				>{/each}</span
		>{#if !reverseMode}{@render caretMark()}{/if}</span
	>{#if showCursor}<span
			bind:this={cursor}
			aria-hidden="true"
			class={['cursor', cursorHidden && 'concealed', cursorClassName]}
			style:color={cursorColor === 'currentColor' ? undefined : cursorColor}
			><span bind:this={blink} class={['blink', cursorStyle === 'character' && 'spaced']}
				>{#if cursorStyle === 'character'}{cursorCharacter}{:else}<span class={['shape', cursorStyle]}
					></span>{/if}</span
			></span
		>{/if}</svelte:element
>

<style>
	.text-type {
		position: relative;
		display: inline-block;
		white-space: pre-wrap;
	}
	.char {
		position: relative;
	}
	.marked {
		background: color-mix(in srgb, currentColor 25%, transparent);
	}
	.caret {
		display: inline-block;
		width: 0;
	}
	.cursor {
		position: absolute;
		left: 0;
		top: 0;
		white-space: pre;
		pointer-events: none;
		transition: opacity 200ms;
		will-change: transform;
	}
	.concealed {
		opacity: 0;
	}
	.blink {
		display: inline-block;
	}
	.spaced {
		margin-left: 0.25rem;
	}
	.shape {
		display: inline-block;
		margin-left: 0.06em;
		width: max(2px, 0.07em);
		height: 1.1em;
		border-radius: 1px;
		background: currentColor;
		vertical-align: -0.2em;
	}
	.shape.block {
		width: 0.56em;
		border-radius: 0.06em;
	}
	.shape.underscore {
		width: 0.56em;
		height: max(2px, 0.075em);
		vertical-align: -0.12em;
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
