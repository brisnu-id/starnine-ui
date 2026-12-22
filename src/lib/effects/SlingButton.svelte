<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type SlingAxis = 'any' | 'horizontal' | 'vertical';

	interface Sample {
		x: number;
		y: number;
		time: number;
	}

	// px between the well and the pad
	const wellGap = 4;
	// px a press must travel to count as a pull
	const slop = { mouse: 4, touch: 8 };
	// speed limits for the pad on release, in px/s: the finger's own, and the whole throw
	const fingerMax = 3000;
	const throwMax = 6000;
	// an unarmed release recoils with this share of the launch speed
	const cancelShare = 0.5;
	// how far past the arm distance extra pull still adds power
	const powerCap = 1.5;
	const dotMs = 300;
	const easeOut = 'cubic-bezier(0.23, 1, 0.32, 1)';
	const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
	// the further past `dim` a drag goes, the less the pad follows
	const rubberband = (offset: number, dim: number, c = 0.55) =>
		(offset * dim * c) / (dim + c * Math.abs(offset));
</script>

<script lang="ts">
	import { animate, cancelFrame, frame, motionValue, styleEffect } from 'motion';
	import type { AnimationPlaybackControls } from 'motion';
	import { untrack } from 'svelte';

	interface Props {
		/** The icon or text on the pad; an arrow by default. */
		children?: Snippet | string | number | null;
		/** Fires on a tap, on Enter, or when a pull is released past the arm distance. */
		onSend?: () => void;
		/** Any CSS colour. */
		padColor?: string;
		iconColor?: string;
		/** Colour of the hot band, the arm arc and the sparks. */
		accentColor?: string;
		/** The disc behind the pad. */
		wellColor?: string;
		bandColor?: string;
		/** Pad diameter in px. */
		size?: number;
		/** Band and arc thickness, in px. */
		strokeWidth?: number;
		/** Pull distance that arms the button, in px. */
		armAt?: number;
		/** The pad never gets further from the well than this, in px. */
		maxPull?: number;
		/** Speed the pad is thrown back with, in px/s. */
		launchSpeed?: number;
		/** Bounce of the pad when it settles, 0 to 1. */
		recoil?: number;
		/** How far the sparks fly, in px. */
		flight?: number;
		/** Number of sparks. */
		particles?: number;
		/** Width of the spark cone, in degrees. */
		spread?: number;
		/** Limit the pull to one axis. */
		axis?: SlingAxis;
		/** A plain tap also sends. */
		tapSends?: boolean;
		disabled?: boolean;
		ariaLabel?: string;
		class?: string;
	}

	let {
		children,
		onSend,
		padColor = 'var(--nu-brand-500, #19b378)',
		iconColor = '#ffffff',
		accentColor = 'var(--nu-brand-500, #19b378)',
		wellColor = 'var(--nu-stone, #f4f4f4)',
		bandColor = '#c4c4c4',
		size = 56,
		strokeWidth = 3,
		armAt = 48,
		maxPull = 160,
		launchSpeed = 2600,
		recoil = 0.2,
		flight = 120,
		particles = 14,
		spread = 60,
		axis = 'any',
		tapSends = true,
		disabled = false,
		ariaLabel = 'Kirim',
		class: className
	}: Props = $props();

	let reduce = $state(false);
	let held = $state(false);
	let armed = $state(false);
	let sent = $state(false);

	let root: HTMLSpanElement;
	let layer: HTMLSpanElement;
	let pad: HTMLButtonElement;
	let icon: HTMLSpanElement;
	let tension: SVGGElement;
	let band: SVGPathElement;
	let hot: SVGPathElement;
	let arc: SVGCircleElement;
	const dots: HTMLSpanElement[] = [];

	const hintId = $props.id();
	// pad offset from the well, in px
	const px = motionValue(0);
	const py = motionValue(0);

	let grip: {
		pointerId: number;
		startX: number;
		startY: number;
		/** Page scale of the button, for when it sits inside a CSS transform. */
		scale: number;
		moved: boolean;
		samples: Sample[];
		/** Unresisted pull at the moment of the press, in case the pad was still springing. */
		origin: { x: number; y: number };
		slop: number;
	} | null = null;
	// unit vector of the current pull
	let aim = { x: 0, y: -1 };
	let skipClick = false;
	let sparksPending = false;
	let sparkPower = 0;
	let sparkTimer: ReturnType<typeof setTimeout> | undefined;
	let settleX: AnimationPlaybackControls | undefined;
	let settleY: AnimationPlaybackControls | undefined;

	const arm = $derived(Math.min(armAt, 0.8 * maxPull));
	const wellRadius = $derived(size / 2 + wellGap + strokeWidth);
	const padRadius = $derived(size / 2 - strokeWidth / 2);
	// half the side of the drawing box
	const reach = $derived(wellRadius + strokeWidth + 2);
	const sparkSize = $derived(Math.max(6, Math.round(size / 7)));
	const sparkCount = $derived(Math.max(0, Math.round(particles)));

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	$effect(() => {
		const stops = [
			styleEffect(layer, { x: px, y: py }),
			px.on('change', () => frame.render(paint, false, true)),
			py.on('change', () => frame.render(paint, false, true))
		];
		return () => {
			stops.forEach((stop) => stop());
			cancelFrame(paint);
			[px, py].forEach((value) => value.destroy());
		};
	});

	// a new geometry starts from rest
	$effect(() => {
		void [size, strokeWidth, armAt, maxPull, axis];
		untrack(() => {
			settleX?.stop();
			settleY?.stop();
			px.jump(0);
			py.jump(0);
			paint();
		});
	});

	$effect(() => () => {
		settleX?.stop();
		settleY?.stop();
		clearTimeout(sparkTimer);
	});

	function aimIcon(distance: number) {
		const angle = (Math.atan2(-aim.y, -aim.x) * 180) / Math.PI + 90;
		icon.style.transition = 'none';
		icon.style.transform = `rotate(${angle * clamp(distance / 12, 0, 1)}deg)`;
	}

	function relaxIcon() {
		icon.style.transition = reduce ? 'none' : `transform 360ms ${easeOut}`;
		icon.style.transform = 'rotate(0deg)';
	}

	/** Redraw the band, the arm arc and the glow from the pad offset. */
	function paint() {
		const x = px.get();
		const y = py.get();
		const along = x * aim.x + y * aim.y;
		const pull = clamp(along / arm, 0, 1);
		const distance = Math.hypot(x, y);

		// two tangent lines from the well's rim to the pad's rim
		let path = '';
		if (distance > 0.5) {
			const direction = Math.atan2(y, x);
			const tangent = Math.acos(clamp((wellRadius - padRadius) / distance, -1, 1));
			path = [direction + tangent, direction - tangent]
				.map((angle) => {
					const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
					return `M${(wellRadius * cos).toFixed(2)},${(wellRadius * sin).toFixed(2)}L${(x + padRadius * cos).toFixed(2)},${(y + padRadius * sin).toFixed(2)}`;
				})
				.join('');
		}
		band.setAttribute('d', path);
		hot.setAttribute('d', path);
		hot.style.opacity = String(pull);
		tension.style.opacity = String(clamp(along / 6, 0, 1));
		arc.setAttribute('stroke-dasharray', `${pull} ${1 - pull}`);
		arc.setAttribute('stroke-dashoffset', String(pull / 2));
		arc.setAttribute('transform', `rotate(${(Math.atan2(-aim.y, -aim.x) * 180) / Math.PI})`);
		arc.style.opacity = pull > 0.01 ? '1' : '0';
		if (grip) aimIcon(distance);
		if (sparksPending && along <= size / 4) launchSparks();
	}

	function launchSparks() {
		sparksPending = false;
		clearTimeout(sparkTimer);
		relaxIcon();
		const base = Math.atan2(-aim.y, -aim.x);
		const cone = (spread * Math.PI) / 180;
		const push = 0.85 + 0.35 * sparkPower;
		dots.forEach((dot, i) => {
			if (!dot) return;
			// the first spark flies straight; the rest scatter inside the cone
			const lead = i === 0;
			const angle = base + (lead ? 0 : (Math.random() + Math.random() - 1) * (cone / 2));
			const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
			const distance = (lead ? flight : flight * (0.3 + Math.random())) * push;
			const drift = lead ? 0 : (Math.random() - 0.5) * flight * 0.4;
			const from = lead ? 1 : 0.3 + Math.random() * 0.6;
			const to = lead ? 0.6 : from * (0.2 + Math.random() * 0.4);
			const duration = lead ? dotMs : dotMs * (0.7 + Math.random());
			const delay = lead ? 0 : Math.random() * 70;
			const end = wellRadius + distance;
			dot.animate(
				[
					{ transform: `translate(${cos * wellRadius}px, ${sin * wellRadius}px) scale(${from})` },
					{
						transform: `translate(${cos * end - sin * drift}px, ${sin * end + cos * drift}px) scale(${to})`
					}
				],
				{ duration, delay, easing: easeOut }
			);
			dot.animate(
				[
					{ opacity: 1, offset: 0 },
					{ opacity: 1, offset: 0.55 },
					{ opacity: 0, offset: 1 }
				],
				{ duration, delay, easing: 'linear' }
			);
		});
	}

	function settle(velocity: { x: number; y: number }) {
		if (reduce) {
			tension.style.transition = 'opacity 200ms ease';
			tension.style.opacity = '0';
			setTimeout(() => {
				px.jump(0);
				py.jump(0);
				tension.style.transition = '';
			}, 200);
			return;
		}
		const spring = { type: 'spring', duration: 0.4, bounce: recoil } as const;
		settleX = animate(px, 0, { ...spring, velocity: velocity.x });
		settleY = animate(py, 0, { ...spring, velocity: velocity.y });
	}

	function press(event: PointerEvent) {
		if (disabled || grip || event.button !== 0) return;
		const box = root.getBoundingClientRect();
		settleX?.stop();
		settleY?.stop();
		const [x, y] = [px.get(), py.get()];
		const distance = Math.hypot(x, y);
		// invert the rubber band to find the unresisted pull that put the pad here
		const capped = Math.min(distance, 0.95 * maxPull);
		const raw = distance > 0.5 ? (maxPull * capped) / (maxPull - capped) : 0;
		grip = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			scale: box.width / (root.offsetWidth || box.width) || 1,
			moved: false,
			samples: [],
			origin: distance > 0.5 ? { x: (raw * x) / distance, y: (raw * y) / distance } : { x: 0, y: 0 },
			slop: event.pointerType === 'touch' ? slop.touch : slop.mouse
		};
		try {
			pad.setPointerCapture(event.pointerId);
		} catch {
			// synthetic events have no active pointer to capture
		}
		held = true;
	}

	function pull(event: PointerEvent) {
		if (!grip || grip.pointerId !== event.pointerId) return;
		const dx = (event.clientX - grip.startX) / grip.scale;
		const dy = (event.clientY - grip.startY) / grip.scale;
		let rx = grip.origin.x + dx;
		let ry = grip.origin.y + dy;
		if (axis === 'horizontal') ry = rubberband(ry, size / 4);
		else if (axis === 'vertical') rx = rubberband(rx, size / 4);
		if (!grip.moved && Math.hypot(dx, dy) > grip.slop) grip.moved = true;
		const raw = Math.hypot(rx, ry);
		if (raw < 0.01) return;
		const distance = (maxPull * raw) / (maxPull + raw);
		aim = { x: rx / raw, y: ry / raw };
		px.set(distance * aim.x);
		py.set(distance * aim.y);

		const now = performance.now();
		grip.samples.push({ x: distance * aim.x, y: distance * aim.y, time: now });
		while (grip.samples.length > 4 || now - grip.samples[0].time > 80) grip.samples.shift();
		armed = distance >= arm;
	}

	function release(pointerId: number, cancelled: boolean) {
		if (!grip || grip.pointerId !== pointerId) return;
		const { moved, samples } = grip;
		grip = null;
		skipClick = true;
		if (pad.hasPointerCapture(pointerId)) pad.releasePointerCapture(pointerId);

		const power = Math.hypot(px.get(), py.get()) / arm;
		// speed of the pad over the last few moments before the release
		let vx = 0;
		let vy = 0;
		if (!cancelled && samples.length > 1) {
			const [first, last] = [samples[0], samples[samples.length - 1]];
			const dt = last.time - first.time;
			if (dt > 0 && performance.now() - last.time < 50) {
				vx = ((last.x - first.x) / dt) * 1000;
				vy = ((last.y - first.y) / dt) * 1000;
			}
		}
		const finger = Math.hypot(vx, vy);
		if (finger > fingerMax) {
			vx *= fingerMax / finger;
			vy *= fingerMax / finger;
		}

		if (!moved) {
			relaxIcon();
			if (tapSends && !cancelled) onSend?.();
		} else {
			const fire = armed && !cancelled;
			const launch = fire
				? launchSpeed * Math.min(power, powerCap)
				: cancelShare * launchSpeed * Math.min(power, 1);
			let vx0 = vx - aim.x * launch;
			let vy0 = vy - aim.y * launch;
			const speed = Math.hypot(vx0, vy0);
			if (speed > throwMax) {
				vx0 *= throwMax / speed;
				vy0 *= throwMax / speed;
			}
			if (!fire) {
				relaxIcon();
			} else {
				onSend?.();
				if (reduce) {
					sent = true;
					setTimeout(() => (sent = false), 200);
				} else {
					sparkPower = clamp((Math.min(power, powerCap) - 1) / (powerCap - 1), 0, 1);
					sparksPending = true;
					// fall back to a timer in case the pad never comes back near the well
					sparkTimer = setTimeout(launchSparks, 150);
				}
			}
			settle({ x: vx0, y: vy0 });
		}
		held = false;
		armed = false;
	}

	function click() {
		if (skipClick) return (skipClick = false);
		if (!disabled) onSend?.();
	}
</script>

<span
	bind:this={root}
	class={['sling-button', className]}
	data-armed={armed || undefined}
	data-sent={sent || undefined}
	style:--sl-size="{size}px"
	style:--sl-box="{2 * reach}px"
	style:--sl-pad={padColor}
	style:--sl-icon={iconColor}
	style:--sl-accent={accentColor}
	style:--sl-well={wellColor}
	style:--sl-band={bandColor}
	style:--sl-stroke="{strokeWidth}px"
	style:--sl-dot="{sparkSize}px"
>
	<svg class="stage" viewBox="{-reach} {-reach} {2 * reach} {2 * reach}" aria-hidden="true">
		<g bind:this={tension} style="opacity: 0">
			<path bind:this={band} class="band"></path>
			<path bind:this={hot} class="band hot"></path>
		</g>
		<circle class="well" r={wellRadius}></circle>
		<circle
			bind:this={arc}
			class="arc"
			r={wellRadius}
			pathLength="1"
			stroke-dasharray="0 1"
			style="opacity: 0"
		></circle>
	</svg>
	{#each { length: sparkCount } as _, i (i)}
		<span bind:this={dots[i]} class="spark" aria-hidden="true"></span>
	{/each}
	<span bind:this={layer} class="layer">
		<button
			bind:this={pad}
			type="button"
			class="pad"
			aria-label={ariaLabel}
			aria-describedby={hintId}
			aria-disabled={disabled || undefined}
			data-held={held || undefined}
			data-armed={armed || undefined}
			onpointerdown={press}
			onpointermove={pull}
			onpointerup={(event) => release(event.pointerId, false)}
			onpointercancel={(event) => release(event.pointerId, true)}
			onlostpointercapture={(event) => release(event.pointerId, true)}
			onkeydown={(event) => {
				if (event.key === 'Escape' && grip) release(grip.pointerId, true);
			}}
			onclick={click}
		>
			<span class="face">
				<span bind:this={icon} class="icon">
					{#if children == null}
						<svg
							width={Math.round(size * 0.4)}
							height={Math.round(size * 0.4)}
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2.2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M12 5.5V19M18 11s-4.419-6-6-6-6 6-6 6" />
						</svg>
					{:else if typeof children === 'function'}
						{@render children()}
					{:else}
						{children}
					{/if}
				</span>
			</span>
		</button>
	</span>
	<span id={hintId} class="sr-only">Tekan Enter untuk mengirim, atau tarik menjauh lalu lepas.</span>
</span>

<style>
	.sling-button {
		position: relative;
		display: inline-block;
		width: var(--sl-size);
		height: var(--sl-size);
		font-family: var(--nu-font-sans, inherit);
	}
	.stage {
		position: absolute;
		top: 50%;
		left: 50%;
		width: var(--sl-box);
		height: var(--sl-box);
		margin: calc(var(--sl-box) / -2) 0 0 calc(var(--sl-box) / -2);
		overflow: visible;
		pointer-events: none;
		shape-rendering: geometricPrecision;
	}
	.band,
	.arc {
		fill: none;
		stroke-width: var(--sl-stroke);
		transition: stroke-width 160ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	.band {
		stroke: var(--sl-band);
		stroke-linecap: round;
	}
	.hot {
		stroke: var(--sl-accent);
	}
	.arc {
		stroke: var(--sl-accent);
		stroke-linecap: butt;
	}
	[data-armed] :is(.band, .arc) {
		stroke-width: calc(var(--sl-stroke) * 1.5);
	}
	.well {
		fill: var(--sl-well);
		transition: fill 200ms ease;
	}
	[data-sent] .well {
		fill: var(--sl-accent);
	}
	.spark {
		position: absolute;
		top: 50%;
		left: 50%;
		width: var(--sl-dot);
		height: var(--sl-dot);
		margin: calc(var(--sl-dot) / -2) 0 0 calc(var(--sl-dot) / -2);
		border-radius: 50%;
		background: var(--sl-accent);
		opacity: 0;
		pointer-events: none;
	}
	.layer {
		position: absolute;
		inset: 0;
	}
	.pad {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		outline: none;
		cursor: grab;
		user-select: none;
		touch-action: none;
		-webkit-tap-highlight-color: transparent;
		-webkit-touch-callout: none;
	}
	/* a larger hit area than the face */
	.pad::after {
		content: '';
		position: absolute;
		inset: -6px;
		border-radius: 50%;
	}
	.pad[data-held] {
		cursor: grabbing;
	}
	.pad[aria-disabled] {
		cursor: not-allowed;
		opacity: 0.5;
	}
	.face {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		border-radius: 50%;
		background: var(--sl-pad);
		color: var(--sl-icon);
		transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	.pad:focus-visible .face {
		outline: 2px solid var(--sl-accent);
		outline-offset: 3px;
	}
	@media (hover: hover) and (pointer: fine) {
		.pad:hover:not([data-held], [aria-disabled]) .face {
			transform: scale(1.02);
		}
	}
	.pad[data-held] .face {
		transform: scale(0.97);
	}
	.pad[data-armed] .face {
		transform: scale(1.04);
	}
	.icon {
		display: inline-flex;
		will-change: transform;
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
		.face {
			transform: none !important;
			transition: none;
		}
	}
</style>
