<script module lang="ts">
	export type StrikeSide = 'left' | 'center' | 'right' | 'none';

	// the strike finishes at this share of the check, so the word is crossed out just before it settles
	const ruleEnd = 0.84;
	// how much the box swells while the spring overshoots
	const swell = 0.35;
	const tick = 'M5 14L8.5 17.5L19 6.5';
	const origins: Record<StrikeSide, string> = {
		left: 'left center',
		center: 'center',
		right: 'right center',
		none: 'left center'
	};
	const clamp = (value: number) => Math.min(1, Math.max(0, value));
	// motion wants "bounce"; the author tunes by overshoot ratio, so convert it to a damping ratio first
	const dampingOf = (bounce: number) =>
		bounce <= 0 ? 1 : -Math.log(bounce) / Math.sqrt(Math.PI ** 2 + Math.log(bounce) ** 2);
</script>

<script lang="ts">
	import { animate, motionValue } from 'motion';
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		label?: Snippet | string | number | null;
		/** Controlled state; leave out to let the component keep it. */
		checked?: boolean;
		defaultChecked?: boolean;
		onChange?: (checked: boolean) => void;
		disabled?: boolean;
		/** Colour of the label and the box outline. */
		color?: string;
		fillColor?: string;
		/** Colour of the tick on the fill. */
		checkColor?: string;
		/** In px. */
		boxSize?: number;
		boxRadius?: number;
		fontSize?: number;
		/** Overshoot of the spring, 0 for none. */
		bounce?: number;
		/** Share of the check that passes before the strike starts, 0 to 1. */
		strikeLag?: number;
		/** Opacity of the label once checked. */
		doneOpacity?: number;
		strike?: StrikeSide;
		ariaLabel?: string;
		class?: string;
	}

	let {
		label = 'Selesaikan laporan',
		checked,
		defaultChecked = false,
		onChange,
		disabled = false,
		color = 'var(--nu-ink, #0a0a0a)',
		fillColor = 'var(--nu-brand-500, #19b378)',
		checkColor = '#ffffff',
		boxSize = 28,
		boxRadius = 9,
		fontSize = 18,
		bounce = 0.2,
		strikeLag = 0.12,
		doneOpacity = 0.42,
		strike = 'left',
		ariaLabel,
		class: className
	}: Props = $props();

	let inner = $state(untrack(() => defaultChecked));
	const on = $derived(checked ?? inner);

	let reduce = $state(false);
	let pressed = $state(false);
	// 0 unchecked, 1 checked; the spring may overshoot past 1
	let progress = $state(untrack(() => ((checked ?? defaultChecked) ? 1 : 0)));
	const spring = motionValue(untrack(() => progress));
	// a click from the keyboard skips the animation
	let viaPointer = false;
	let instant = false;

	const held = $derived(clamp(progress));
	const ring = $derived(boxSize >= 24 ? 2 : 1.5);
	const gap = $derived(Math.min(16, Math.max(8, Math.round(boxSize * 0.43))));
	const ruleHeight = $derived(Math.max(1.5, Math.round(fontSize / 6) / 2));

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		const stop = spring.on('change', (value) => (progress = value));
		return () => {
			media.removeEventListener('change', change);
			stop();
			spring.destroy();
		};
	});

	$effect(() => {
		const target = on ? 1 : 0;
		void [reduce, bounce];
		return untrack(() => {
			if (reduce || instant) {
				instant = false;
				spring.jump(target);
				return;
			}
			if (spring.get() === target && spring.getVelocity() === 0) return;
			const controls = animate(spring, target, {
				type: 'spring',
				visualDuration: 0.2,
				bounce: 1 - dampingOf(bounce)
			});
			return () => controls.stop();
		});
	});

	function toggle() {
		if (disabled) return;
		instant = !viaPointer;
		viaPointer = false;
		const next = !on;
		if (checked === undefined) inner = next;
		onChange?.(next);
	}

	function press(event: PointerEvent) {
		if (event.button !== 0 || disabled) return;
		viaPointer = true;
		pressed = true;
	}

	function release() {
		pressed = false;
	}

	function cancel() {
		viaPointer = false;
		pressed = false;
	}
</script>

<button
	type="button"
	role="checkbox"
	aria-checked={on}
	aria-label={ariaLabel}
	{disabled}
	class={['spring-check', className]}
	data-pressed={pressed || undefined}
	style:--sc-ink={color}
	style:--sc-fill={fillColor}
	style:--sc-check={checkColor}
	style:--sc-box="{boxSize}px"
	style:--sc-radius="{boxRadius}px"
	style:--sc-font="{fontSize}px"
	style:--sc-ring="{ring}px"
	style:--sc-gap="{gap}px"
	style:--sc-row="{Math.max(44, boxSize + 16)}px"
	style:--sc-rule="{ruleHeight}px"
	onpointerdown={press}
	onpointerup={release}
	onpointercancel={cancel}
	onpointerleave={cancel}
	onclick={toggle}
>
	<span class="frame">
		<span class="box" style:transform="scale({1 + swell * Math.max(0, progress - 1)})">
			<span class="outline"></span>
			<span class="fill" style:transform="scale({Math.max(progress, 0)})"></span>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d={tick} pathLength="1" style:stroke-dashoffset={1 - held}></path>
			</svg>
		</span>
	</span>
	<span class="text">
		<span class="word" style:opacity={1 - (1 - doneOpacity) * held}>
			{#if typeof label === 'function'}{@render label()}{:else}{label ?? ''}{/if}
		</span>
		{#if strike !== 'none'}
			<span
				class="rule"
				aria-hidden="true"
				style:transform-origin={origins[strike]}
				style:transform="scaleX({clamp((held - strikeLag) / (ruleEnd - strikeLag))})"
			></span>
		{/if}
	</span>
</button>

<style>
	.spring-check {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: var(--sc-gap);
		min-height: var(--sc-row);
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--sc-ink);
		font: inherit;
		font-size: var(--sc-font);
		font-weight: 500;
		line-height: 1.2;
		letter-spacing: -0.01em;
		text-align: left;
		cursor: pointer;
		outline: none;
		user-select: none;
		touch-action: manipulation;
		-webkit-touch-callout: none;
		-webkit-tap-highlight-color: transparent;
	}
	.spring-check:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}
	.frame {
		flex: none;
		width: var(--sc-box);
		height: var(--sc-box);
		border-radius: var(--sc-radius);
		transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	[data-pressed] .frame {
		transform: scale(0.95);
	}
	.spring-check:focus-visible .frame {
		outline: 2px solid color-mix(in srgb, var(--sc-ink) 45%, transparent);
		outline-offset: 3px;
	}
	.box {
		position: relative;
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: inherit;
		transform-origin: center;
	}
	.outline {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow: inset 0 0 0 var(--sc-ring) var(--sc-ink);
		opacity: 0.28;
		transition: opacity 120ms ease;
	}
	@media (hover: hover) and (pointer: fine) {
		.spring-check:enabled:hover .outline {
			opacity: 0.5;
		}
	}
	.fill {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background: var(--sc-fill);
		transform-origin: center;
	}
	svg {
		position: relative;
		width: 68%;
		height: 68%;
		overflow: visible;
		fill: none;
		stroke: var(--sc-check);
		stroke-width: 2.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	path {
		stroke-dasharray: 1;
	}
	.text {
		position: relative;
		display: inline-block;
	}
	.word {
		display: inline-block;
	}
	.rule {
		position: absolute;
		inset-inline: 0;
		top: 46%;
		height: var(--sc-rule);
		border-radius: 2px;
		background: currentColor;
		pointer-events: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.frame {
			transition: none;
		}
		[data-pressed] .frame {
			transform: none;
		}
	}
</style>
