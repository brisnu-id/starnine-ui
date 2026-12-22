<script module lang="ts">
	export type FusePosition = 'outline' | 'bottom' | 'top';
	export type FuseCommitOn = 'press' | 'fuseEnd';
	export type FuseSettle = 'reset' | 'stay';
	export type FusePhase = 'idle' | 'armed' | 'settled';
	export type FuseSize = 'sm' | 'md' | 'lg';

	const sizes: Record<FuseSize, { height: number; font: number; icon: number; px: number }> = {
		sm: { height: 36, font: 13, icon: 14, px: 16 },
		md: { height: 44, font: 14, icon: 15, px: 20 },
		lg: { height: 52, font: 15, icon: 17, px: 24 }
	};
	const lineBurn: Keyframe[] = [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }];
	const rimBurn: Keyframe[] = [{ strokeDashoffset: 0 }, { strokeDashoffset: -1 }];
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		label?: string;
		undoLabel?: string;
		doneLabel?: string;
		/** Replaces the archive icon on the idle button. */
		icon?: Snippet | string | number | null;
		color?: string;
		background?: string;
		fuseColor?: string;
		size?: FuseSize;
		/** In px. */
		radius?: number;
		/** How long the undo stays available, in ms. */
		undoWindow?: number;
		/** Burn around the whole button, or along its bottom or top edge. */
		fuse?: FusePosition;
		/** Width of the fuse line, in px. */
		fuseThickness?: number;
		/** Crossfade between the three states, in ms. */
		crossfadeMs?: number;
		/** Fire onCommit on the press, or only once the fuse has run out. */
		commitOn?: FuseCommitOn;
		/** Hold the fuse while a mouse hovers the button. */
		pauseOnHover?: boolean;
		/** After the fuse: go back to the idle button, or stay done. */
		settle?: FuseSettle;
		disabled?: boolean;
		onCommit?: (reason: FuseCommitOn) => void;
		onUndo?: () => void;
		onFuseEnd?: () => void;
		onPhaseChange?: (phase: FusePhase) => void;
		class?: string;
		type?: 'button' | 'submit' | 'reset';
	}

	let {
		label = 'Arsipkan',
		undoLabel = 'Urungkan',
		doneLabel = 'Diarsipkan',
		icon,
		color = '#ffffff',
		background = 'var(--nu-ink, #0a0a0a)',
		fuseColor = 'var(--nu-brand-400, #3dca8f)',
		size = 'md',
		radius = 22,
		undoWindow = 4000,
		fuse = 'outline',
		fuseThickness = 1.5,
		crossfadeMs = 200,
		commitOn = 'press',
		pauseOnHover = true,
		settle = 'reset',
		disabled = false,
		onCommit,
		onUndo,
		onFuseEnd,
		onPhaseChange,
		class: className,
		type = 'button'
	}: Props = $props();

	const statusId = $props.id();
	const preset = $derived(sizes[size] ?? sizes.md);

	let phase = $state<FusePhase>('idle');
	// a keyboard-driven change skips the crossfade
	let instant = $state(false);
	let pressed = $state(false);
	let root: HTMLSpanElement;
	let idleButton: HTMLButtonElement;
	let undoButton: HTMLButtonElement;
	// these two sit inside {#if} blocks, so they are bound through state
	let line = $state<HTMLElement>();
	let rim = $state<SVGRectElement>();

	let burn: Animation | null = null;
	let burnMs = untrack(() => undoWindow);
	let keyboard = false;
	let hovering = false;
	let hidden = false;
	// right after a press the pointer still rests on the button, which must not pause the fuse
	let canHoverPause = false;

	function go(next: FusePhase) {
		instant = keyboard;
		phase = next;
		onPhaseChange?.(next);
	}

	function syncPlayState() {
		if (!burn) return;
		if (hovering || hidden) {
			if (burn.playState === 'running') burn.pause();
		} else if (burn.playState === 'paused') {
			burn.play();
		}
	}

	function light(from = 0) {
		const target = fuse === 'outline' ? rim : line;
		if (!target) return;
		burn?.cancel();
		const animation = target.animate(fuse === 'outline' ? rimBurn : lineBurn, {
			duration: burnMs,
			easing: 'linear',
			fill: 'forwards'
		});
		if (from) animation.currentTime = from;
		animation.onfinish = () => {
			onFuseEnd?.();
			if (commitOn === 'fuseEnd') onCommit?.('fuseEnd');
			keyboard = false;
			go(settle === 'stay' ? 'settled' : 'idle');
		};
		burn = animation;
		syncPlayState();
	}

	function arm() {
		if (disabled || phase !== 'idle') return;
		burnMs = undoWindow;
		light();
		canHoverPause = false;
		hovering = false;
		if (commitOn === 'press') onCommit?.('press');
		go('armed');
	}

	function undo() {
		if (phase !== 'armed') return;
		if (burn) {
			burn.onfinish = null;
			burn.pause();
		}
		onUndo?.();
		go('idle');
	}

	// keep focus on whichever button is showing
	$effect(() => {
		void phase;
		untrack(() => {
			const inside = root.contains(document.activeElement);
			if (phase === 'armed') undoButton.focus({ preventScroll: true });
			else if (inside) (phase === 'idle' ? idleButton : root).focus({ preventScroll: true });
		});
	});

	$effect(() => {
		const onVisibility = () => {
			hidden = document.hidden;
			syncPlayState();
		};
		document.addEventListener('visibilitychange', onVisibility);
		return () => {
			document.removeEventListener('visibilitychange', onVisibility);
			burn?.cancel();
		};
	});

	// switching the fuse style mid-burn carries on from the same moment
	$effect(() => {
		void fuse;
		untrack(() => {
			if (burn && phase === 'armed') light(Number(burn.currentTime) || 0);
		});
	});

	$effect(() => {
		if (pauseOnHover) return;
		hovering = false;
		untrack(syncPlayState);
	});

	function onpointerdown(event: PointerEvent) {
		keyboard = false;
		const pressable = phase === 'armed' || (phase === 'idle' && !disabled);
		if (event.button === 0 && pressable) pressed = true;
	}

	function onpointerenter(event: PointerEvent) {
		if (pauseOnHover && event.pointerType === 'mouse' && canHoverPause) {
			hovering = true;
			syncPlayState();
		}
	}

	function onpointerleave(event: PointerEvent) {
		pressed = false;
		if (event.pointerType !== 'mouse') return;
		canHoverPause = true;
		hovering = false;
		syncPlayState();
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' || event.key === ' ') keyboard = true;
		if (event.key === 'Escape' && phase === 'armed') {
			event.preventDefault();
			keyboard = true;
			undo();
		}
	}
</script>

{#snippet actionIcon()}
	{#if icon != null}
		{#if typeof icon === 'function'}{@render icon()}{:else}{icon}{/if}
	{:else}
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<rect x="3" y="4" width="18" height="4.5" rx="1.2" />
			<path d="M5 8.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5M10 12.5h4" />
		</svg>
	{/if}
{/snippet}

<!-- the wrapper only listens for events bubbling up from the buttons inside it -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<span
	bind:this={root}
	tabindex="-1"
	class={['fuse-button', className]}
	data-phase={phase}
	data-fuse={fuse}
	data-instant={instant || undefined}
	data-disabled={disabled || undefined}
	data-pressed={pressed || undefined}
	aria-disabled={phase === 'settled' || undefined}
	style:--fb-ink={color}
	style:--fb-bg={background}
	style:--fb-fuse={fuseColor}
	style:--fb-fuse-h="{fuseThickness}px"
	style:--fb-radius="{radius}px"
	style:--fb-fade="{crossfadeMs}ms"
	style:--fb-h="{preset.height}px"
	style:--fb-fs="{preset.font}px"
	style:--fb-icon="{preset.icon}px"
	style:--fb-px="{preset.px}px"
	{onpointerdown}
	onpointerup={() => (pressed = false)}
	onpointercancel={() => (pressed = false)}
	{onpointerenter}
	{onpointerleave}
	{onkeydown}
>
	<button
		bind:this={idleButton}
		{type}
		class="layer idle"
		{disabled}
		inert={phase !== 'idle'}
		onclick={arm}
	>
		<span class="icon" aria-hidden="true">{@render actionIcon()}</span>
		{label}
	</button>
	<button
		bind:this={undoButton}
		type="button"
		class="layer undo"
		aria-describedby={statusId}
		aria-keyshortcuts="Escape"
		inert={phase !== 'armed'}
		onclick={undo}
	>
		<span class="icon turn" aria-hidden="true">
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M9 14 4 9l5-5" />
				<path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
			</svg>
		</span>
		{undoLabel}
		{#if fuse !== 'outline'}<i bind:this={line} class="line" aria-hidden="true"></i>{/if}
	</button>
	<span class="layer done" inert={phase !== 'settled'}>
		<span class="icon" aria-hidden="true">
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M5 14l3.5 3.5L19 6.5" />
			</svg>
		</span>
		{doneLabel}
	</span>
	{#if fuse === 'outline'}
		<svg class="rim-frame" aria-hidden="true">
			<rect bind:this={rim} class="rim" pathLength="1" />
		</svg>
	{/if}
	<span class="sr-only" id={statusId} role="status" aria-live="polite">
		{phase === 'idle' ? '' : doneLabel}
	</span>
</span>

<style>
	.fuse-button {
		--fb-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
		position: relative;
		isolation: isolate;
		display: inline-grid;
		grid-template-columns: minmax(0, 1fr);
		height: var(--fb-h);
		overflow: hidden;
		border-radius: var(--fb-radius);
		background: var(--fb-bg);
		color: var(--fb-ink);
		font-family: var(--nu-font-sans, inherit);
		font-size: var(--fb-fs);
		font-weight: 500;
		line-height: 1;
		letter-spacing: 0.01em;
		outline: none;
		user-select: none;
		touch-action: manipulation;
		-webkit-touch-callout: none;
		-webkit-tap-highlight-color: transparent;
		transition: transform 160ms var(--fb-ease-out);
	}
	.fuse-button[data-pressed] {
		transform: scale(0.97);
	}
	.fuse-button:has(:focus-visible) {
		outline: 2px solid color-mix(in srgb, var(--fb-ink) 60%, transparent);
		outline-offset: 3px;
	}
	.fuse-button[data-phase='idle'][data-disabled] {
		opacity: 0.55;
	}
	.layer {
		position: relative;
		grid-area: 1 / 1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		width: 100%;
		height: 100%;
		min-width: 0;
		margin: 0;
		padding: 0 var(--fb-px);
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		letter-spacing: inherit;
		white-space: nowrap;
		cursor: pointer;
		visibility: hidden;
		opacity: 0;
		filter: blur(2px);
		transition:
			opacity var(--fb-fade) ease,
			filter var(--fb-fade) ease,
			visibility 0s linear var(--fb-fade),
			background-color 160ms ease;
	}
	.layer:focus-visible {
		outline: none;
	}
	[data-instant] .layer {
		transition-duration: 0s;
	}
	[data-phase='idle'] .idle,
	[data-phase='armed'] .undo,
	[data-phase='settled'] .done {
		visibility: visible;
		opacity: 1;
		filter: blur(0);
		transition-delay: 0s;
	}
	.idle:disabled,
	.done {
		cursor: default;
	}
	@media (hover: hover) and (pointer: fine) {
		.idle:enabled:hover,
		.undo:hover {
			background: color-mix(in srgb, var(--fb-ink) 7%, transparent);
		}
	}
	.icon {
		display: inline-flex;
		width: var(--fb-icon);
		height: var(--fb-icon);
	}
	.icon :global(svg) {
		width: 100%;
		height: 100%;
	}
	.turn {
		transform: rotate(-70deg);
		transition: transform var(--fb-fade) var(--fb-ease-out);
	}
	[data-phase='armed'] .turn {
		transform: rotate(0deg);
	}
	.line {
		position: absolute;
		inset-inline: 0;
		bottom: 0;
		height: var(--fb-fuse-h);
		background: var(--fb-fuse);
		box-shadow: 0 0 6px color-mix(in srgb, var(--fb-fuse) 55%, transparent);
		transform-origin: left;
		pointer-events: none;
	}
	[data-fuse='top'] .line {
		top: 0;
		bottom: auto;
	}
	.rim-frame {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		opacity: 0;
		filter: drop-shadow(0 0 3px color-mix(in srgb, var(--fb-fuse) 60%, transparent));
		pointer-events: none;
		transition: opacity var(--fb-fade) ease;
	}
	[data-phase='armed'] .rim-frame {
		opacity: 1;
	}
	[data-instant] .rim-frame {
		transition-duration: 0s;
	}
	.rim {
		x: calc(var(--fb-fuse-h) / 2);
		y: calc(var(--fb-fuse-h) / 2);
		width: calc(100% - var(--fb-fuse-h));
		height: calc(100% - var(--fb-fuse-h));
		rx: max(0px, calc(var(--fb-radius) - var(--fb-fuse-h) / 2));
		fill: none;
		stroke: var(--fb-fuse);
		stroke-width: var(--fb-fuse-h);
		stroke-linecap: round;
		stroke-dasharray: 1;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@media (prefers-contrast: more) {
		.fuse-button {
			box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fb-ink) 40%, transparent);
		}
	}
	@media (forced-colors: active) {
		.line {
			background: Highlight;
		}
		.rim {
			stroke: Highlight;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.fuse-button[data-pressed] {
			transform: none;
		}
		.layer {
			filter: none;
			transition:
				opacity var(--fb-fade) ease,
				visibility 0s linear var(--fb-fade);
		}
		.turn {
			transform: none;
			transition: none;
		}
	}
</style>
