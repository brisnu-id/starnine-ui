<script module lang="ts">
	import {
		animate,
		motionValue,
		type AnimationPlaybackControls,
		type MotionValue,
		type Transition
	} from 'motion';

	type Box = { x: number; y: number; width?: number; height?: number };
	type Glide = { box: Box; transition: Transition };

	const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
	// space between the word and the frame drawn around it, in px
	const gap = 10;
	const smoothEase = [0.65, 0, 0.35, 1] as const;
	const smoothCss = 'cubic-bezier(0.65, 0, 0.35, 1)';
	const springCss = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

	/** Fades a frame part in where it is, then glides it to each new box. */
	function glide(node: HTMLElement, initial: Glide) {
		const values = new Map<string, MotionValue<number>>();
		const runs = new Map<string, AnimationPlaybackControls>();
		for (const [key, value] of Object.entries({ ...initial.box, opacity: 0 }))
			if (value !== undefined) values.set(key, motionValue(value));
		const read = (key: string) => values.get(key)?.get() ?? 0;

		const paint = () => {
			node.style.transform = `translateX(${read('x')}px) translateY(${read('y')}px)`;
			if (values.has('width')) node.style.width = `${read('width')}px`;
			if (values.has('height')) node.style.height = `${read('height')}px`;
			node.style.opacity = String(read('opacity'));
		};
		const stops = [...values.values()].map((value) => value.on('change', paint));
		paint();

		let last: Record<string, number | undefined> = {};
		const move = ({ box, transition }: Glide) => {
			const target: Record<string, number | undefined> = { ...box, opacity: 1 };
			for (const [key, value] of values) {
				const next = target[key];
				if (next === undefined || last[key] === next) continue;
				runs.get(key)?.stop();
				runs.set(key, animate(value, next, transition));
			}
			last = target;
		};
		move(initial);

		return {
			update: move,
			destroy() {
				runs.forEach((run) => run.stop());
				stops.forEach((stop) => stop());
				values.forEach((value) => value.destroy());
			}
		};
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		sentence?: string;
		/** Splits the sentence into the parts that take focus in turn. */
		separator?: string;
		/** Focus follows the pointer instead of moving on its own. */
		manualMode?: boolean;
		focusStyle?: 'brackets' | 'box' | 'underline' | 'highlight';
		order?: 'sequential' | 'random';
		easing?: 'smooth' | 'spring';
		/** Blur on the words out of focus, in px. */
		blurAmount?: number;
		/** Scale of the word in focus. */
		focusScale?: number;
		/** Any CSS colour. */
		borderColor?: string;
		/** Fill of the highlight style; borderColor when left out. */
		highlightColor?: string;
		/** Drop shadow around the frame. */
		glowColor?: string;
		/** In seconds. */
		animationDuration?: number;
		/** Time each word holds focus, in seconds. */
		pauseBetweenAnimations?: number;
		/** In px. */
		cornerSize?: number;
		/** In px. */
		borderWidth?: number;
		/** Opacity of the words out of focus, 0 to 1. */
		unfocusedOpacity?: number;
		class?: string;
	}

	let {
		sentence = 'Fokus Sejati',
		separator = ' ',
		manualMode = false,
		focusStyle = 'brackets',
		order = 'sequential',
		easing = 'smooth',
		blurAmount = 5,
		focusScale = 1,
		borderColor = 'var(--nu-brand-500, #19b378)',
		highlightColor,
		glowColor = 'transparent',
		animationDuration = 0.5,
		pauseBetweenAnimations = 1,
		cornerSize = 16,
		borderWidth = 3,
		unfocusedOpacity = 1,
		class: className
	}: Props = $props();

	let container = $state<HTMLDivElement>();
	let wordNodes = $state<HTMLSpanElement[]>([]);
	let focused = $state(0);
	let rect = $state.raw<{ x: number; y: number; width: number; height: number }>();
	let reduce = $state(false);

	const words = $derived(sentence.split(separator).filter((word) => word.trim() !== ''));
	const active = $derived(words.length ? focused % words.length : -1);
	const duration = $derived(reduce ? 0 : animationDuration);
	const spring = $derived(easing === 'spring' && !reduce);
	const transition = $derived<Transition>(
		spring
			? { type: 'spring', visualDuration: duration, bounce: 0.38 }
			: { duration, ease: smoothEase }
	);
	const glow = $derived(`drop-shadow(0 0 4px ${glowColor})`);

	// the focused word's box, grown by focusScale around its centre
	const frame = $derived(
		rect && {
			x: rect.x - (rect.width * (focusScale - 1)) / 2,
			y: rect.y - (rect.height * (focusScale - 1)) / 2,
			width: rect.width * focusScale,
			height: rect.height * focusScale
		}
	);
	const boxes = $derived(
		frame && {
			box: {
				x: frame.x - gap,
				y: frame.y - gap,
				width: frame.width + gap * 2,
				height: frame.height + gap * 2
			},
			underline: {
				x: frame.x,
				y: frame.y + frame.height + gap * 0.4,
				width: frame.width,
				height: borderWidth
			},
			highlight: {
				x: frame.x - frame.height * 0.14,
				y: frame.y + frame.height * 0.04,
				width: frame.width + frame.height * 0.28,
				height: frame.height * 0.92
			},
			'top-left': { x: frame.x - gap, y: frame.y - gap },
			'top-right': { x: frame.x + frame.width + gap - cornerSize, y: frame.y - gap },
			'bottom-left': { x: frame.x - gap, y: frame.y + frame.height + gap - cornerSize },
			'bottom-right': {
				x: frame.x + frame.width + gap - cornerSize,
				y: frame.y + frame.height + gap - cornerSize
			}
		}
	);

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		const sync = () => (reduce = media.matches);
		sync();
		media.addEventListener('change', sync);
		return () => media.removeEventListener('change', sync);
	});

	$effect(() => {
		const count = words.length;
		const random = order === 'random';
		if (manualMode || count < 2) return;
		const timer = setInterval(
			() => {
				const current = untrack(() => focused) % count;
				if (!random) {
					focused = (current + 1) % count;
					return;
				}
				// any word but the current one
				const next = Math.floor(Math.random() * (count - 1));
				focused = next >= current ? next + 1 : next;
			},
			(animationDuration + pauseBetweenAnimations) * 1000
		);
		return () => clearInterval(timer);
	});

	$effect(() => {
		void words;
		const word = wordNodes[active];
		if (!container || !word) return;
		const measure = () => {
			const next = {
				x: word.offsetLeft,
				y: word.offsetTop,
				width: word.offsetWidth,
				height: word.offsetHeight
			};
			const prev = untrack(() => rect);
			if (prev && Object.entries(next).every(([key, value]) => prev[key as keyof Box] === value))
				return;
			rect = next;
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(container);
		wordNodes.forEach((node) => node && observer.observe(node));
		return () => observer.disconnect();
	});
</script>

<div bind:this={container} class={['true-focus', className]}>
	{#if focusStyle === 'highlight' && boxes}
		<span
			class="part highlight"
			aria-hidden="true"
			style:background-color="color-mix(in srgb, {highlightColor ?? borderColor} 30%, transparent)"
			use:glide={{ box: boxes.highlight, transition }}
		></span>
	{/if}

	{#each words as word, index (index)}
		{@const focus = index === active}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<span
			bind:this={wordNodes[index]}
			class="word"
			style:filter="blur({focus ? 0 : blurAmount}px)"
			style:opacity={focus ? 1 : unfocusedOpacity}
			style:transform={focusScale !== 1 ? `scale(${focus ? focusScale : 1})` : undefined}
			style:transition="filter {duration}s ease, opacity {duration}s ease, transform {duration}s {spring
				? springCss
				: smoothCss}"
			onmouseenter={() => {
				if (manualMode) focused = index;
			}}
		>
			{word}
		</span>
	{/each}

	{#if boxes && focusStyle !== 'highlight'}
		<div class="frame" aria-hidden="true">
			{#if focusStyle === 'box'}
				<span
					class="part box"
					style:border="{borderWidth}px solid {borderColor}"
					style:filter={glow}
					use:glide={{ box: boxes.box, transition }}
				></span>
			{:else if focusStyle === 'underline'}
				<span
					class="part"
					style:background-color={borderColor}
					style:border-radius="{borderWidth / 2}px"
					style:filter={glow}
					use:glide={{ box: boxes.underline, transition }}
				></span>
			{:else}
				{#each corners as corner (corner)}
					<span
						class="part corner"
						style:width="{cornerSize}px"
						style:height="{cornerSize}px"
						style:border-color={borderColor}
						style:border-top-width="{corner.startsWith('top') ? borderWidth : 0}px"
						style:border-bottom-width="{corner.startsWith('top') ? 0 : borderWidth}px"
						style:border-left-width="{corner.endsWith('left') ? borderWidth : 0}px"
						style:border-right-width="{corner.endsWith('left') ? 0 : borderWidth}px"
						style:filter={glow}
						use:glide={{ box: boxes[corner], transition }}
					></span>
				{/each}
			{/if}
		</div>
	{/if}
</div>

<style>
	.true-focus {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 1em;
		outline: none;
		user-select: none;
	}
	.word {
		position: relative;
		font-size: 3rem;
		font-weight: 900;
		cursor: pointer;
		outline: none;
		user-select: none;
	}
	.frame {
		position: absolute;
		top: 0;
		left: 0;
		pointer-events: none;
	}
	.part {
		position: absolute;
		top: 0;
		left: 0;
		box-sizing: border-box;
		pointer-events: none;
	}
	.highlight,
	.box {
		border-radius: var(--nu-radius-control, 4px);
	}
	.corner {
		border-style: solid;
		border-radius: 3px;
	}
</style>
