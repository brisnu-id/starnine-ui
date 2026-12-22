<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type PulseHeartIcon = 'heart' | 'star' | 'thumb';

	// 24x24 outline paths
	const icons: Record<PulseHeartIcon, string[]> = {
		heart: [
			'M10.4107 19.9677C7.58942 17.858 2 13.0348 2 8.69444C2 5.82563 4.10526 3.5 7 3.5C8.5 3.5 10 4 12 6C14 4 15.5 3.5 17 3.5C19.8947 3.5 22 5.82563 22 8.69444C22 13.0348 16.4106 17.858 13.5893 19.9677C12.6399 20.6776 11.3601 20.6776 10.4107 19.9677Z'
		],
		star: [
			'M13.7276 3.44418L15.4874 6.99288C15.7274 7.48687 16.3673 7.9607 16.9073 8.05143L20.0969 8.58575C22.1367 8.92853 22.6167 10.4206 21.1468 11.8925L18.6671 14.3927C18.2471 14.8161 18.0172 15.6327 18.1471 16.2175L18.8571 19.3125C19.417 21.7623 18.1271 22.71 15.9774 21.4296L12.9877 19.6452C12.4478 19.3226 11.5579 19.3226 11.0079 19.6452L8.01827 21.4296C5.8785 22.71 4.57865 21.7522 5.13859 19.3125L5.84851 16.2175C5.97849 15.6327 5.74852 14.8161 5.32856 14.3927L2.84884 11.8925C1.389 10.4206 1.85895 8.92853 3.89872 8.58575L7.08837 8.05143C7.61831 7.9607 8.25824 7.48687 8.49821 6.99288L10.258 3.44418C11.2179 1.51861 12.7777 1.51861 13.7276 3.44418Z'
		],
		thumb: [
			'M2 12.5C2 11.3954 2.89543 10.5 4 10.5C5.65685 10.5 7 11.8431 7 13.5V17.5C7 19.1569 5.65685 20.5 4 20.5C2.89543 20.5 2 19.6046 2 18.5V12.5Z',
			'M15.4787 7.80626L15.2124 8.66634C14.9942 9.37111 14.8851 9.72349 14.969 10.0018C15.0369 10.2269 15.1859 10.421 15.389 10.5487C15.64 10.7065 16.0197 10.7065 16.7791 10.7065H17.1831C19.7532 10.7065 21.0382 10.7065 21.6452 11.4673C21.7145 11.5542 21.7762 11.6467 21.8296 11.7437C22.2965 12.5921 21.7657 13.7351 20.704 16.0211C19.7297 18.1189 19.2425 19.1678 18.338 19.7852C18.2505 19.8449 18.1605 19.9013 18.0683 19.9541C17.116 20.5 15.9362 20.5 13.5764 20.5H13.0646C10.2057 20.5 8.77628 20.5 7.88814 19.6395C7 18.7789 7 17.3939 7 14.6239V13.6503C7 12.1946 7 11.4668 7.25834 10.8006C7.51668 10.1344 8.01135 9.58664 9.00069 8.49112L13.0921 3.96056C13.1947 3.84694 13.246 3.79012 13.2913 3.75075C13.7135 3.38328 14.3652 3.42464 14.7344 3.84235C14.774 3.8871 14.8172 3.94991 14.9036 4.07554C15.0388 4.27205 15.1064 4.37031 15.1654 4.46765C15.6928 5.33913 15.8524 6.37436 15.6108 7.35715C15.5838 7.46692 15.5488 7.5801 15.4787 7.80626Z'
		]
	};

	// share of the animation spent shrinking the icon, before the state swaps
	const shrink = 0.4;
	const format = (value: number) => value.toLocaleString('id-ID');

	// ease out with a tunable overshoot (c); k runs 0 to 1
	const back = (k: number, c: number) => {
		const u = k - 1;
		return 1 + (c + 1) * u ** 3 + c * u ** 2;
	};
	// 0 at full size, 1 when the icon is a dot
	const swell = (t: number, c: number) =>
		t <= 0 ? 0 : t < shrink ? 1 - (1 - t / shrink) ** 3 : 1 - back((t - shrink) / (1 - shrink), c);

	interface Roll {
		from: string;
		to: string;
		/** Index of the one digit that changes, or -1 when the whole number rolls. */
		at: number;
		up: boolean;
	}
	type Cell = { char: string } | { top: string; bottom: string };

	function cellsOf(text: string, roll: Roll | null): Cell[] {
		if (!roll) return [...text].map((char) => ({ char }));
		const stack = (a: string, b: string) => (roll.up ? { top: a, bottom: b } : { top: b, bottom: a });
		if (roll.at === -1) return [stack(roll.from, roll.to)];
		return [...roll.to].map((char, i) => (i === roll.at ? stack(roll.from[i], char) : { char }));
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Controlled state; leave it out and the button keeps its own. */
		liked?: boolean;
		/** Initial state when uncontrolled. */
		defaultLiked?: boolean;
		count?: number;
		onChange?: (liked: boolean, count: number) => void;
		showCount?: boolean;
		/** A built-in icon, or your own content. */
		icon?: PulseHeartIcon | Snippet | string | number | null;
		/** Draw the idle icon as an outline; false fills it. */
		idleOutline?: boolean;
		/** Icon size in px. */
		size?: number;
		/** Corner radius of the pill, in px. */
		corner?: number;
		/** Any CSS colour. */
		likedColor?: string;
		idleColor?: string;
		pillColor?: string;
		textColor?: string;
		/** Length of the click animation, in ms. */
		duration?: number;
		/** Size of the icon at its smallest, 0 to 1. */
		dotSize?: number;
		/** How far the icon overshoots on its way back. */
		overshoot?: number;
		/** How much the pill shrinks with it, in percent. */
		beat?: number;
		/** Length of the count roll, in ms. */
		rollDuration?: number;
		disabled?: boolean;
		/** Spoken name of the button. */
		label?: string;
		class?: string;
	}

	let {
		liked: likedProp,
		defaultLiked = false,
		count = 0,
		onChange,
		showCount = true,
		icon = 'heart',
		idleOutline = true,
		size = 40,
		corner = 32,
		likedColor = 'var(--nu-brand-500, #19b378)',
		idleColor = '#737373',
		pillColor = 'var(--nu-stone, #f4f4f4)',
		textColor = 'var(--nu-ink, #0a0a0a)',
		duration = 560,
		dotSize = 0.3,
		overshoot = 1.7,
		beat = 3,
		rollDuration = 350,
		disabled = false,
		label = 'Suka',
		class: className
	}: Props = $props();

	let inner = $state(untrack(() => defaultLiked));
	let total = $state(untrack(() => count));
	const liked = $derived(likedProp ?? inner);

	// what is drawn; it trails the real state while the click animation runs
	let shown = $state(untrack(() => ({ liked: likedProp ?? defaultLiked, count })));
	let roll = $state<Roll | null>(null);
	let pressed = $state(false);
	let running = $state(false);
	// skips the colour transition, for key presses and for the frame after the animation
	let instant = $state(false);

	let button = $state<HTMLButtonElement>();
	let pill = $state<HTMLSpanElement>();
	let glyph = $state<HTMLSpanElement>();
	let group = $state<SVGGElement>();

	let frameId = 0;
	let rollTimer: ReturnType<typeof setTimeout> | undefined;
	let viaPointer = false;

	const paths = $derived(typeof icon === 'string' ? icons[icon as PulseHeartIcon] : null);
	const cells = $derived(cellsOf(format(shown.count), roll));

	// the count prop wins whenever it changes
	$effect(() => {
		total = count;
	});

	// follow the real state whenever no animation is in charge
	$effect(() => {
		if (running || (shown.liked === liked && shown.count === total)) return;
		shown = { liked, count: total };
	});

	// drop `instant` once the new colours have been laid out without a transition
	$effect(() => {
		void shown;
		if (!instant || !button) return;
		button.getBoundingClientRect();
		instant = false;
	});

	$effect(() => () => {
		cancelAnimationFrame(frameId);
		clearTimeout(rollTimer);
	});

	function startRoll(from: number, to: number) {
		if (from === to) return;
		const a = format(from);
		const b = format(to);
		const changed = a.length === b.length ? [...b].flatMap((char, i) => (char !== a[i] ? [i] : [])) : [];
		roll = { from: a, to: b, at: changed.length === 1 ? changed[0] : -1, up: to > from };
		clearTimeout(rollTimer);
		rollTimer = setTimeout(() => (roll = null), rollDuration);
	}

	function play(nextLiked: boolean, nextCount: number) {
		if (!pill || !glyph) return;
		running = true;
		let swapped = false;
		const start = performance.now();
		const tick = (now: number) => {
			const t = Math.min(1, (now - start) / duration);
			const amount = swell(t, overshoot);
			const scale = 1 - (1 - dotSize) * amount;
			// the SVG group keeps its stroke width (non-scaling stroke); other icons scale whole
			if (group) group.setAttribute('transform', `translate(12 12) scale(${scale}) translate(-12 -12)`);
			else glyph!.style.transform = `scale(${scale})`;
			pill!.style.transform = `scale(${1 - (beat / 100) * amount})`;
			if (!swapped && t >= shrink) {
				swapped = true;
				startRoll(shown.count, nextCount);
				shown = { liked: nextLiked, count: nextCount };
			}
			if (t < 1) {
				frameId = requestAnimationFrame(tick);
				return;
			}
			frameId = 0;
			group?.removeAttribute('transform');
			glyph!.style.transform = '';
			pill!.style.transform = '';
			running = false;
		};
		frameId = requestAnimationFrame(tick);
	}

	function click(event: MouseEvent) {
		if (disabled || frameId) return;
		// a keyboard click has detail 0
		const pointer = viaPointer && event.detail !== 0;
		viaPointer = false;
		const nextLiked = !liked;
		const nextCount = total + (nextLiked ? 1 : -1);
		if (likedProp === undefined) inner = nextLiked;
		total = nextCount;
		onChange?.(nextLiked, nextCount);
		if (pointer && !matchMedia('(prefers-reduced-motion: reduce)').matches) play(nextLiked, nextCount);
		else {
			shown = { liked: nextLiked, count: nextCount };
			instant = true;
		}
	}
</script>

<button
	bind:this={button}
	type="button"
	class={['pulse-heart', className]}
	aria-pressed={liked}
	{disabled}
	data-liked={shown.liked}
	data-solid={!idleOutline || undefined}
	data-no-count={!showCount || undefined}
	data-pressed={pressed || undefined}
	data-running={running || undefined}
	data-instant={instant || undefined}
	style:--ph-size="{size}px"
	style:--ph-corner="{corner}px"
	style:--ph-pill={pillColor}
	style:--ph-idle={idleColor}
	style:--ph-liked={likedColor}
	style:--ph-text={textColor}
	style:--ph-roll="{rollDuration}ms"
	style:--ph-stroke="{(1.5 * size) / 24}px"
	onpointerdown={(event) => {
		if (event.button !== 0 || disabled) return;
		viaPointer = true;
		pressed = true;
	}}
	onpointerup={() => (pressed = false)}
	onpointerleave={() => (pressed = false)}
	onpointercancel={() => {
		viaPointer = false;
		pressed = false;
	}}
	onkeydown={() => (viaPointer = false)}
	onclick={click}
>
	<span bind:this={pill} class="pill">
		<span bind:this={glyph} class="icon" aria-hidden="true">
			{#if paths}
				<svg viewBox="0 0 24 24">
					<g bind:this={group}>
						{#each paths as d (d)}
							<path {d} vector-effect="non-scaling-stroke"></path>
						{/each}
					</g>
				</svg>
			{:else if typeof icon === 'function'}
				{@render icon()}
			{:else}
				{icon ?? ''}
			{/if}
		</span>
		{#if showCount}
			<span class="count" aria-hidden="true">
				{#each cells as cell}
					{#if 'char' in cell}
						<span>{cell.char}</span>
					{:else}
						<span class="window">
							<span class="stack" data-up={roll?.up || undefined}>
								<span>{cell.top}</span>
								<span>{cell.bottom}</span>
							</span>
						</span>
					{/if}
				{/each}
			</span>
		{/if}
		<span class="sr-only">{showCount ? `${label}, ${format(total)}` : label}</span>
	</span>
</button>

<style>
	.pulse-heart {
		--ph-ease: cubic-bezier(0.23, 1, 0.32, 1);
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: var(--ph-corner);
		background: transparent;
		color: var(--ph-text);
		font-family: var(--nu-font-sans, inherit);
		outline: none;
		cursor: pointer;
		user-select: none;
		touch-action: manipulation;
		transition: transform 160ms var(--ph-ease);
		-webkit-tap-highlight-color: transparent;
		-webkit-touch-callout: none;
	}
	.pulse-heart[data-pressed] {
		transform: scale(0.97);
	}
	.pulse-heart:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--ph-liked) 60%, transparent);
		outline-offset: 3px;
	}
	.pulse-heart:disabled {
		cursor: default;
		opacity: 0.55;
	}
	@media (pointer: coarse) {
		.pulse-heart {
			min-width: 44px;
			min-height: 44px;
		}
	}
	.pill {
		display: inline-flex;
		align-items: center;
		gap: calc(var(--ph-size) * 0.25);
		padding: calc(var(--ph-size) * 0.3);
		padding-inline-end: calc(var(--ph-size) * 0.4);
		border-radius: var(--ph-corner);
		background: var(--ph-pill);
		transform-origin: center;
	}
	[data-no-count] .pill {
		padding-inline-end: calc(var(--ph-size) * 0.3);
	}
	@media (prefers-contrast: more) {
		.pill {
			box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ph-text) 25%, transparent);
		}
	}
	.icon {
		display: block;
		width: var(--ph-size);
		height: var(--ph-size);
		color: var(--ph-idle);
		transform-origin: center;
		transition: color 160ms ease;
	}
	.icon svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
		fill: none;
		stroke: currentColor;
		stroke-width: var(--ph-stroke);
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	[data-liked='true'] .icon {
		color: var(--ph-liked);
	}
	[data-liked='true'] .icon svg,
	[data-solid] .icon svg {
		fill: currentColor;
	}
	@media (hover: hover) and (pointer: fine) {
		.pulse-heart:enabled:hover[data-liked='false'] .icon {
			color: color-mix(in srgb, var(--ph-idle) 45%, var(--ph-liked));
		}
	}
	[data-running] .icon,
	[data-instant] .icon {
		transition: none;
	}
	.count {
		display: inline-flex;
		color: var(--ph-text);
		font-size: calc(var(--ph-size) * 0.5);
		font-weight: 600;
		letter-spacing: -0.1px;
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}
	.count > span,
	.stack > span {
		display: block;
		height: 1em;
		line-height: 1;
	}
	.window {
		position: relative;
		overflow: hidden;
	}
	.stack {
		display: flex;
		flex-direction: column;
		animation: roll-down var(--ph-roll) var(--ph-ease) both;
	}
	.stack[data-up] {
		animation-name: roll-up;
	}
	@keyframes roll-up {
		to {
			transform: translateY(-1em);
		}
	}
	@keyframes roll-down {
		from {
			transform: translateY(-1em);
		}
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@media (prefers-reduced-motion: reduce) {
		.pulse-heart {
			transition: none;
		}
		.icon {
			transition: color 200ms ease;
		}
		.stack {
			animation: none;
		}
	}
</style>
