<script module lang="ts">
	export type SplitFlapAlign = 'left' | 'center' | 'right';
	export type SplitFlapOrder = 'left' | 'right' | 'center' | 'random';
	export type SplitFlapTileStyle = 'board' | 'minimal';

	interface Tile {
		current: string;
		next: string;
		flipping: boolean;
		/** Bumped on every flip so the flap elements restart their animation. */
		tick: number;
	}

	interface Flip {
		index: number;
		from: string;
		target: string;
		sequence: string[];
		start: number;
		step: number;
	}

	const defaultWords = ['SIAP RILIS', 'DATA SINKRON', 'SINYAL AKTIF'];
	const charsets: Record<string, string> = {
		alpha: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
		alphanumeric: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
		numeric: '0123456789'
	};

	const unit = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);
	const clamp01 = (value: number) => Math.min(1, Math.max(0, Number(value) || 0));
	const round = (value: number) => Number(value.toFixed(3));
	const pick = (glyphs: string) => glyphs.charAt(Math.floor(Math.random() * glyphs.length)) || ' ';

	function pad(phrase: string, width: number, align: SplitFlapAlign = 'left') {
		const text = String(phrase ?? '').slice(0, width);
		if (align === 'right') return text.padStart(width);
		if (align === 'center') return text.padStart(text.length + Math.floor((width - text.length) / 2)).padEnd(width);
		return text.padEnd(width);
	}

	const settled = (phrase: string): Tile[] =>
		phrase.split('').map((char) => ({ current: char, next: char, flipping: false, tick: 0 }));

	function shuffled(count: number) {
		const list = Array.from({ length: count }, (_, i) => i);
		for (let i = count - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[list[i], list[j]] = [list[j], list[i]];
		}
		return list;
	}

	/** How many stagger steps tile `index` waits before it starts flipping. */
	function wait(index: number, width: number, order: SplitFlapOrder, random: number[] | null) {
		if (order === 'right') return width - 1 - index;
		if (order === 'center') return Math.floor(Math.abs(index - (width - 1) / 2));
		if (order === 'random' && random) return random[index];
		return index;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Phrases the board cycles through. */
		words?: string[];
		/** A single phrase; takes over from `words`. */
		text?: string;
		/** One flap turn, in seconds. */
		flipDuration?: number;
		/** Delay between neighbouring tiles, in seconds. */
		stagger?: number;
		/** How long each phrase holds, in ms. */
		cycleDelay?: number;
		/** A preset name or the literal characters to shuffle through. */
		charset?: 'alpha' | 'alphanumeric' | 'numeric' | (string & {});
		/** Random characters each tile shows before landing. */
		flipsPerChar?: number;
		tileColor?: string;
		textColor?: string;
		/** A number is px. */
		tileRadius?: number | string;
		/** A number is px. */
		gap?: number | string;
		/** A number is px. */
		fontSize?: number | string;
		loop?: boolean;
		/** Minimum number of tiles. */
		padTo?: number;
		align?: SplitFlapAlign;
		/** Start from a blank board and flip in the first phrase. */
		intro?: boolean;
		/** Light sweep across a turning flap, 0 to 1. */
		glare?: number;
		/** Shading and shadow strength, 0 to 1. */
		depth?: number;
		/** Which tiles start first. */
		order?: SplitFlapOrder;
		tileStyle?: SplitFlapTileStyle;
	}

	let {
		words = defaultWords,
		text,
		flipDuration = 0.12,
		stagger = 0.06,
		cycleDelay = 2400,
		charset = 'alphanumeric',
		flipsPerChar = 8,
		tileColor = 'var(--nu-ink, #0a0a0a)',
		textColor = 'var(--nu-brand-50, #e9fbf3)',
		tileRadius = 4,
		gap = 6,
		fontSize = 52,
		loop = true,
		padTo = 12,
		align = 'left',
		intro = true,
		glare = 0,
		depth = 0.5,
		order = 'left',
		tileStyle = 'board',
		class: className,
		style,
		...rest
	}: Props = $props();

	// joined into one string so an equal list passed again does not restart the board
	const joined = $derived(
		typeof text === 'string' ? text : (words?.length ? words : defaultWords).map((word) => String(word ?? '')).join('\u001f')
	);
	const phrases = $derived(joined.split('\u001f'));
	const width = $derived(
		Math.max(1, Math.ceil(Number(padTo) || 0), ...phrases.map((phrase) => phrase.length))
	);
	// compared by identity below: a new array means new phrases, so the cycle starts over
	const board = $derived(phrases.map((phrase) => pad(phrase, width, align)));

	let tiles = $state.raw<Tile[]>(untrack(() => settled(intro ? ' '.repeat(width) : board[0])));
	let active = $state(0);
	let reduced = $state(false);

	// kept across runs, so a prop change carries on from what is on the board
	let shown: string | null = null;
	let flippingFrom: string | null = null;
	let current = 0;
	let lastBoard: string[] | null = null;
	let frame = 0;

	/** Starts flipping the board to `target`; returns how long that takes, in ms. */
	function flipTo(target: string) {
		const flipMs = Math.max(40, (Number(flipDuration) || 0.12) * 1000);
		const staggerMs = Math.max(0, (Number(stagger) || 0) * 1000);
		const flips = Math.max(0, Math.floor(Number(flipsPerChar) || 0));
		const glyphs = charsets[charset] ?? (charset || charsets.alphanumeric);
		const from = pad(shown ?? target, target.length);
		const random = order === 'random' ? shuffled(target.length) : null;

		cancelAnimationFrame(frame);
		shown = target;
		flippingFrom = null;

		const flipsNeeded: Flip[] = reduced
			? []
			: target.split('').flatMap((char, index) =>
					from[index] === char
						? []
						: {
								index,
								from: from[index],
								target: char,
								sequence: [...Array.from({ length: flips }, () => pick(glyphs)), char],
								start: wait(index, target.length, order, random) * staggerMs,
								step: -1
							}
				);

		if (!flipsNeeded.length) {
			tiles = settled(target);
			return 0;
		}

		flippingFrom = from;
		tiles = settled(from);
		const started = performance.now();

		const tick = (now: number) => {
			let next: Tile[] | null = null;
			let running = false;
			for (const flip of flipsNeeded) {
				const elapsed = now - started - flip.start;
				const step = Math.min(Math.floor(elapsed / flipMs), flip.sequence.length);
				const done = step === flip.sequence.length;
				if (!done) running = true;
				if (elapsed < 0 || step === flip.step) continue;
				flip.step = step;
				next ??= [...tiles];
				const count = next[flip.index].tick + 1;
				next[flip.index] = done
					? { current: flip.target, next: flip.target, flipping: false, tick: count }
					: {
							current: step === 0 ? flip.from : flip.sequence[step - 1],
							next: flip.sequence[step],
							flipping: true,
							tick: count
						};
			}
			if (next) tiles = next;
			if (running) frame = requestAnimationFrame(tick);
			else flippingFrom = null;
		};
		frame = requestAnimationFrame(tick);

		return Math.max(...flipsNeeded.map((flip) => flip.start + flip.sequence.length * flipMs));
	}

	function run(list: string[], blank: string, cycle: boolean) {
		let timer: ReturnType<typeof setTimeout> | undefined;

		const show = (index: number) => {
			current = active = index;
			return flipTo(list[index]);
		};
		const hold = () => Math.max(400, Number(cycleDelay) || 2400);
		const queue = (delay: number) => {
			timer = setTimeout(() => {
				if (document.hidden) return queue(hold());
				const next = current + 1;
				if (next >= list.length && !cycle) return;
				queue(hold() + show(next % list.length));
			}, delay);
		};

		shown ??= blank;
		if (lastBoard !== list || current >= list.length) current = 0;
		// interrupted mid-flip: start over from where that flip began
		else if (flippingFrom !== null) shown = flippingFrom;
		lastBoard = list;

		let first = 0;
		if (shown === list[current]) {
			cancelAnimationFrame(frame);
			flippingFrom = null;
			active = current;
			tiles = settled(shown);
		} else first = show(current);
		if (list.length > 1) queue(hold() + first);

		return () => {
			clearTimeout(timer);
			cancelAnimationFrame(frame);
		};
	}

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		const sync = () => (reduced = media.matches);
		sync();
		media.addEventListener('change', sync);
		return () => media.removeEventListener('change', sync);
	});

	$effect(() => {
		const args = [board, intro ? ' '.repeat(width) : board[0], loop] as const;
		void reduced;
		return untrack(() => run(...args));
	});

	const label = $derived((phrases[active] ?? phrases[0] ?? '').trim());
	const minimal = $derived(tileStyle === 'minimal');
	const level = $derived(clamp01(depth));
	const flat = $derived(Math.min(1, level * 2));
	const deep = $derived(Math.max(0, level - 0.5) * 2);
	const sheen = $derived(minimal ? 0 : clamp01(glare));
	const shaded = $derived(!minimal && deep > 0);
</script>

<div
	{...rest}
	class={['split-flap', minimal && 'minimal', sheen > 0 && 'glare', className]}
	style:--sf-tile={tileColor}
	style:--sf-text={textColor}
	style:--sf-radius={unit(tileRadius)}
	style:--sf-gap={unit(gap)}
	style:--sf-size={unit(fontSize)}
	style:--sf-duration="{Math.max(0.04, Number(flipDuration) || 0.12)}s"
	style:--sf-front-from={round(1 + 0.08 * flat)}
	style:--sf-front-to={round(1 - 0.48 * flat - 0.3 * deep)}
	style:--sf-back-from={round(1 - 0.42 * flat - 0.3 * deep)}
	style:--sf-hinge="calc(1px + {round(deep * 0.05)}em)"
	style:--sf-hinge-shade={round(0.25 + 0.39 * flat + 0.21 * deep)}
	style:--sf-drop={round(0.28 * flat + 0.2 * deep)}
	style:--sf-lift={round(0.4 + 0.6 * flat + 0.7 * deep)}
	style:--sf-cast={round(deep * 0.62)}
	style:--sf-edge="{round(deep * 0.035)}em"
	style:--sf-split="{round(0.015 + level * 0.06)}em"
	style:--sf-glare={round(sheen * 0.55)}
	{style}
>
	<span class="sr-only">{label}</span>
	{#each tiles as tile, i (`${i}/${tiles.length}`)}
		<span class={['tile', tile.flipping && 'flipping']} aria-hidden="true">
			<!-- the minimal style animates the halves themselves, so they restart on every flip -->
			{#key minimal ? tile.tick : 'top'}
				<span class="half top"><span class="char">{tile.flipping ? tile.next : tile.current}</span></span>
			{/key}
			{#key minimal ? tile.tick : 'bottom'}
				<span class="half bottom"><span class="char">{tile.current}</span></span>
			{/key}
			{#if tile.flipping}
				{#key tile.tick}
					{#if shaded}
						<span class="shade top"></span>
						<span class="shade bottom"></span>
					{/if}
					<span class="flap front"><span class="char">{tile.current}</span></span>
					<span class="flap back"><span class="char">{tile.next}</span></span>
				{/key}
			{/if}
		</span>
	{/each}
</div>

<style>
	.split-flap {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: var(--sf-gap);
		font-family: var(--nu-font-mono, ui-monospace, 'SFMono-Regular', Menlo, monospace);
		font-size: var(--sf-size);
		font-weight: 760;
		line-height: 1;
		letter-spacing: 0.035em;
		font-variant-numeric: tabular-nums;
		white-space: pre;
		user-select: none;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.tile {
		position: relative;
		flex: none;
		width: 0.78em;
		height: 1.08em;
		overflow: hidden;
		border-radius: var(--sf-radius);
		background:
			radial-gradient(circle at 50% 0%, rgb(255 255 255 / 0.16), transparent 44%),
			linear-gradient(180deg, color-mix(in srgb, var(--sf-tile) 82%, white), var(--sf-tile));
		box-shadow:
			0 0.035em 0.08em rgb(255 255 255 / 0.08) inset,
			0 -0.05em 0.1em rgb(0 0 0 / 0.38) inset,
			0 calc(0.16em * var(--sf-lift)) calc(0.38em * var(--sf-lift)) rgb(0 0 0 / var(--sf-drop));
		perspective: 10em;
		transform-style: preserve-3d;
		isolation: isolate;
	}
	/* the hinge line */
	.tile::before {
		content: '';
		position: absolute;
		z-index: 8;
		top: calc(50% - var(--sf-hinge) / 2);
		left: 0;
		width: 100%;
		height: var(--sf-hinge);
		background: linear-gradient(
			90deg,
			transparent,
			rgb(255 255 255 / 0.18) 18%,
			rgb(0 0 0 / var(--sf-hinge-shade)) 50%,
			rgb(255 255 255 / 0.14) 82%,
			transparent
		);
		box-shadow:
			0 -1px 0 rgb(255 255 255 / 0.08),
			0 1px 0 rgb(0 0 0 / 0.5);
		pointer-events: none;
	}
	.tile::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 9;
		border: 1px solid rgb(255 255 255 / 0.08);
		border-radius: inherit;
		box-shadow: 0 0 0 1px rgb(0 0 0 / 0.2) inset;
		pointer-events: none;
	}
	.half,
	.flap {
		position: absolute;
		left: 0;
		width: 100%;
		height: 50%;
		overflow: hidden;
		background: linear-gradient(180deg, rgb(255 255 255 / 0.07), transparent 34%), var(--sf-tile);
		backface-visibility: hidden;
	}
	.top,
	.front {
		top: 0;
	}
	.bottom,
	.back {
		bottom: 0;
	}
	.half.bottom,
	.back {
		background:
			linear-gradient(0deg, rgb(255 255 255 / 0.06), transparent 38%),
			color-mix(in srgb, var(--sf-tile) 92%, black);
	}
	.char {
		position: absolute;
		left: 0;
		width: 100%;
		height: 200%;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--sf-text);
		text-shadow:
			0 0.025em 0 rgb(255 255 255 / 0.16),
			0 0.09em 0.16em rgb(0 0 0 / 0.42);
	}
	.top .char,
	.front .char {
		top: 0;
	}
	.bottom .char,
	.back .char {
		bottom: 0;
	}
	.flap {
		z-index: 6;
		will-change: transform, filter;
		transform-style: preserve-3d;
	}
	.front {
		transform-origin: center bottom;
		box-shadow: inset 0 var(--sf-edge) 0 rgb(255 255 255 / 0.16);
		animation: front var(--sf-duration) linear both;
	}
	.back {
		transform-origin: center top;
		transform: rotateX(90deg);
		box-shadow: inset 0 calc(var(--sf-edge) * -1) 0 rgb(0 0 0 / 0.4);
		animation: back var(--sf-duration) linear both;
	}
	.shade {
		position: absolute;
		z-index: 4;
		left: 0;
		width: 100%;
		height: 50%;
		pointer-events: none;
	}
	.shade.top {
		background: linear-gradient(0deg, rgb(0 0 0 / var(--sf-cast)), transparent 85%);
		animation: shade-top var(--sf-duration) linear both;
	}
	.shade.bottom {
		background: linear-gradient(180deg, rgb(0 0 0 / var(--sf-cast)), transparent 90%);
		animation: shade-bottom var(--sf-duration) linear both;
	}
	.glare .flap::after {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: linear-gradient(
				180deg,
				transparent 32%,
				rgb(255 255 255 / var(--sf-glare)) 50%,
				transparent 68%
			)
			0 100% / 100% 300% no-repeat;
		animation: glare-front var(--sf-duration) linear both;
	}
	.glare .back::after {
		animation-name: glare-back;
	}

	/* minimal: bare characters split by a thin gap, no tile */
	.minimal .tile {
		background: none;
		box-shadow: none;
		--sf-half: calc(50% - var(--sf-split) / 2);
		mask:
			linear-gradient(#000 0 0) top / 100% var(--sf-half) no-repeat,
			linear-gradient(#000 0 0) bottom / 100% var(--sf-half) no-repeat;
	}
	.minimal .tile::before,
	.minimal .tile::after,
	.minimal .flap::after {
		display: none;
	}
	.minimal .half,
	.minimal .flap {
		background: none;
		box-shadow: none;
	}
	.minimal .char {
		text-shadow: none;
	}
	.minimal .flipping .half.top {
		animation: reveal var(--sf-duration) linear both;
	}
	.minimal .flipping .half.bottom {
		animation: cover var(--sf-duration) linear both;
	}

	@keyframes front {
		0% {
			transform: rotateX(0deg);
			filter: brightness(var(--sf-front-from));
			animation-timing-function: cubic-bezier(0.55, 0.055, 0.675, 0.19);
		}
		50%,
		100% {
			transform: rotateX(-90deg);
			filter: brightness(var(--sf-front-to));
		}
	}
	@keyframes back {
		0%,
		50% {
			transform: rotateX(90deg);
			filter: brightness(var(--sf-back-from));
			animation-timing-function: cubic-bezier(0.215, 0.61, 0.355, 1);
		}
		100% {
			transform: rotateX(0deg);
			filter: brightness(1);
		}
	}
	@keyframes shade-top {
		0%,
		32% {
			opacity: 1;
		}
		50%,
		100% {
			opacity: 0;
		}
	}
	@keyframes shade-bottom {
		0% {
			opacity: 0;
			animation-timing-function: cubic-bezier(0.55, 0.055, 0.675, 0.19);
		}
		50%,
		100% {
			opacity: 1;
		}
	}
	@keyframes glare-front {
		0% {
			background-position: 0 100%;
			opacity: 0;
		}
		30% {
			opacity: 1;
		}
		50%,
		100% {
			background-position: 0 0%;
			opacity: 0.75;
		}
	}
	@keyframes glare-back {
		0%,
		50% {
			background-position: 0 100%;
			opacity: 0.75;
		}
		100% {
			background-position: 0 0%;
			opacity: 0;
		}
	}
	/* the clip steps trace the projected edge of a flap turning on its hinge */
	@keyframes reveal {
		0% {
			clip-path: inset(0 0 100% 0);
		}
		23.14% {
			clip-path: inset(0 0 99.21% 0);
		}
		29.67% {
			clip-path: inset(0 0 95.55% 0);
		}
		33.95% {
			clip-path: inset(0 0 89.09% 0);
		}
		37.41% {
			clip-path: inset(0 0 79.46% 0);
		}
		40.56% {
			clip-path: inset(0 0 66.05% 0);
		}
		43.73% {
			clip-path: inset(0 0 47.69% 0);
		}
		47.38% {
			clip-path: inset(0 0 21.22% 0);
		}
		50%,
		100% {
			clip-path: inset(0 0 0 0);
		}
	}
	@keyframes cover {
		0%,
		50% {
			clip-path: inset(0 0 0 0);
		}
		54.42% {
			clip-path: inset(35.75% 0 0 0);
		}
		57.44% {
			clip-path: inset(55.86% 0 0 0);
		}
		60.39% {
			clip-path: inset(70.63% 0 0 0);
		}
		63.65% {
			clip-path: inset(81.86% 0 0 0);
		}
		67.65% {
			clip-path: inset(90.23% 0 0 0);
		}
		73.17% {
			clip-path: inset(96% 0 0 0);
		}
		82.62% {
			clip-path: inset(99.25% 0 0 0);
		}
		100% {
			clip-path: inset(100% 0 0 0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.flap,
		.flap::after,
		.shade,
		.half {
			animation: none !important;
		}
	}
</style>
