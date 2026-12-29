<script module lang="ts">
	export type TiltedCardAxis = 'both' | 'horizontal' | 'vertical';

	// shifts a layer against the tilt; --tc-px/--tc-py are written on the card body each frame
	const layerShift =
		'translate3d(calc(var(--tc-px, 0) * var(--tc-depth, 0) * 1px), calc(var(--tc-py, 0) * var(--tc-depth, 0) * 1px), 0)';

	/** Svelte action: lays a node over the card face and floats it `depth` px against the tilt. */
	export function tiltedCardLayer(node: HTMLElement, depth: number = 20) {
		node.style.position = 'absolute';
		node.style.inset = '0';
		node.style.setProperty('--tc-depth', String(depth));
		node.style.transform = layerShift;
		return {
			update(next: number = 20) {
				node.style.setProperty('--tc-depth', String(next));
			}
		};
	}

	type Spring = { value: number; velocity: number };
	const spring = (value = 0): Spring => ({ value, velocity: 0 });

	/** Moves a damped spring toward `target` in small sub-steps; true while it is still moving. */
	function advance(s: Spring, target: number, omega: number, zeta: number, dt: number) {
		const steps = Math.max(1, Math.ceil(dt * 240));
		const h = dt / steps;
		for (let i = 0; i < steps; i++) {
			s.velocity += (omega * omega * (target - s.value) - 2 * zeta * omega * s.velocity) * h;
			s.value += s.velocity * h;
		}
		const resting = Math.abs(target - s.value) < 0.001 && Math.abs(s.velocity) < 0.01;
		if (resting) [s.value, s.velocity] = [target, 0];
		return !resting;
	}

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smootherstep = (t: number) => {
		const x = clamp(t, 0, 1);
		return x * x * x * (x * (x * 6 - 15) + 10);
	};
	const toCss = (value: number | string | undefined) =>
		typeof value === 'number' ? `${value}px` : value;

	/** Hex or rgb() to "r g b" for use inside rgb(... / a); white when unreadable. */
	function channels(color: string) {
		const text = color.trim();
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
		if (hex) {
			const full = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
			return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)).join(' ');
		}
		const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
		if (rgb)
			return rgb
				.slice(1, 4)
				.map((c) => clamp(Math.round(parseFloat(c)), 0, 255))
				.join(' ');
		return '255 255 255';
	}

	/** Pointer travel, in px, beyond which a press counts as a drag and does not flip. */
	const DRAG_SLOP = 6;
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { untrack } from 'svelte';

	interface Props {
		imageSrc?: string;
		altText?: string;
		/** Shown in a tooltip that follows the pointer. */
		captionText?: string;
		/** A number is px; a string is any CSS length. */
		containerHeight?: number | string;
		containerWidth?: number | string;
		imageHeight?: number | string;
		imageWidth?: number | string;
		scaleOnHover?: number;
		/** Largest tilt, in degrees. */
		rotateAmplitude?: number;
		showTooltip?: boolean;
		/** Floats above the image; needs `displayOverlayContent`. */
		overlayContent?: Snippet;
		displayOverlayContent?: boolean;
		/** How far the overlay floats toward the viewer, in px. */
		overlayDepth?: number;
		/** Drawn on the front face, over the image; use `tiltedCardLayer` to float parts of it. */
		children?: Snippet;
		/** The reverse side; makes the card flippable. */
		backContent?: Snippet;
		flipOnClick?: boolean;
		/** Controls the flip from outside; leave out to let the card manage it. */
		flipped?: boolean;
		onFlip?: (flipped: boolean) => void;
		/** Corner radius; a number is px. */
		radius?: number | string;
		/** CSS perspective; a number is px. */
		perspective?: number | string;
		/** 0 is snappy, 1 is slow and loose. */
		smoothness?: number;
		/** Strength of the light that slides across the face, 0 to 1. */
		glare?: number;
		glareColor?: string;
		/** Strength of the shadow underneath, 0 to 1. */
		shadow?: number;
		/** How much layers shift against the tilt. */
		parallax?: number;
		axis?: TiltedCardAxis;
		/** Tilt away from the pointer instead of toward it. */
		reverse?: boolean;
		/** Follow the pointer anywhere in the window, not only over the card. */
		trackWindow?: boolean;
		/** Drift gently while idle. */
		floating?: boolean;
		/** Tilt with the device on touch screens. */
		gyroscope?: boolean;
		/** Swing in when first scrolled into view. */
		intro?: boolean;
		/** In ms. */
		introDelay?: number;
		onClick?: (event: MouseEvent | KeyboardEvent) => void;
		class?: string;
		style?: string;
	}

	let {
		imageSrc,
		altText = 'Gambar kartu miring',
		captionText = '',
		containerHeight = '300px',
		containerWidth = '100%',
		imageHeight = '300px',
		imageWidth = '300px',
		scaleOnHover = 1.05,
		rotateAmplitude = 12,
		showTooltip = true,
		overlayContent,
		displayOverlayContent = false,
		overlayDepth = 30,
		children,
		backContent,
		flipOnClick = true,
		flipped,
		onFlip,
		radius = 4,
		perspective = 800,
		smoothness = 0.6,
		glare = 0.5,
		glareColor = '#ffffff',
		shadow = 0.5,
		parallax = 1,
		axis = 'both',
		reverse = false,
		trackWindow = false,
		floating = false,
		gyroscope = true,
		intro = true,
		introDelay = 0,
		onClick,
		class: className,
		style
	}: Props = $props();

	let figure = $state<HTMLElement>();
	let body = $state<HTMLDivElement>();
	let shade = $state<HTMLDivElement>();
	let caption = $state<HTMLElement>();
	let ownFlip = $state(false);
	// mirrored into the DOM as data-active so the card rises above its neighbours while lifted
	let raised = $state(false);
	let wake: (() => void) | undefined;
	let dragged = false;

	const controlled = $derived(typeof flipped === 'boolean');
	const showingBack = $derived(Boolean(backContent) && (controlled ? Boolean(flipped) : ownFlip));
	const flippable = $derived(Boolean(backContent) && flipOnClick);
	const interactive = $derived(flippable || Boolean(onClick));

	// everything the frame loop reads, clamped once
	const config = $derived({
		amplitude: clamp(rotateAmplitude, 0, 60),
		scale: Math.max(0.5, scaleOnHover),
		smoothness: clamp(smoothness, 0, 1),
		glare: clamp(glare, 0, 1),
		shadow: clamp(shadow, 0, 1),
		parallax: Math.max(0, parallax),
		axis,
		reverse,
		trackWindow,
		floating,
		gyroscope,
		intro,
		introDelay: Math.max(0, introDelay),
		flippable,
		interactive,
		flipped: showingBack,
		tooltip: showTooltip && Boolean(captionText)
	});

	$effect(() => {
		void config;
		untrack(() => wake?.());
	});

	$effect(() => {
		if (!figure || !body) return;
		const [root, card] = [figure, body];
		return untrack(() => run(root, card));
	});

	function run(root: HTMLElement, card: HTMLDivElement) {
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const touchOnly = matchMedia('(hover: none) and (pointer: coarse)').matches;
		const tiltX = spring();
		const tiltY = spring();
		const lift = spring();
		const bob = spring();
		const turn = spring();
		const squash = spring();
		const label = spring();
		const sway = spring();
		const caret = { x: 0, y: 0 };
		const pointer = {
			nx: 0,
			ny: 0,
			x: 0,
			y: 0,
			vx: 0,
			last: 0,
			inside: false,
			mouse: false,
			seen: false
		};
		const press = { active: false, x: 0, y: 0 };
		const device = {
			gamma: 0,
			beta: 0,
			baseGamma: 0,
			baseBeta: 0,
			calibrated: false,
			live: false,
			asked: false
		};
		let opacity = 1;
		let entered = true;
		let introAt = -1;
		let clock = Math.random() * 10;
		let focused = false;
		let frame = 0;
		let last = 0;
		let visible = true;

		if (config.intro && !calm) {
			entered = false;
			opacity = 0;
			tiltX.value = 16;
			bob.value = 22;
			card.style.opacity = '0';
		}

		const tick = (now: number) => {
			frame = 0;
			const c = config;
			const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
			last = Math.max(last, now);
			clock += dt;
			let busy = false;

			const amplitude = c.amplitude * (calm ? 0.3 : 1);
			const hovering = pointer.inside && pointer.mouse;
			const touching = press.active && !pointer.mouse;
			const following = hovering || touching || (c.trackWindow && pointer.seen && !touchOnly);
			let inputX = 0;
			let inputY = 0;
			if (following) {
				inputX = pointer.nx;
				inputY = pointer.ny;
			} else if (device.live && c.gyroscope) {
				inputX = clamp((device.gamma - device.baseGamma) / 22, -1, 1);
				inputY = clamp((device.beta - device.baseBeta) / 22, -1, 1);
				// the resting pose slowly follows the device so holding it still means "flat"
				device.baseGamma += (device.gamma - device.baseGamma) * (1 - Math.exp(-dt / 4));
				device.baseBeta += (device.beta - device.baseBeta) * (1 - Math.exp(-dt / 4));
				busy = true;
			} else if (c.floating && !calm && visible) {
				inputX = 0.32 * Math.sin(clock * 0.62) + 0.12 * Math.sin(clock * 1.31 + 0.7);
				inputY = 0.26 * Math.sin(clock * 0.83 + 1.9) + 0.1 * Math.sin(clock * 1.57);
				busy = true;
			}
			if (c.axis === 'horizontal') inputY = 0;
			if (c.axis === 'vertical') inputX = 0;
			const sign = c.reverse ? -1 : 1;

			const omega = 20 * Math.pow(0.2, c.smoothness);
			const zeta = 1 - 0.3 * c.smoothness;
			const raisedNow = hovering || touching || focused;

			if (!entered && introAt >= 0 && now >= introAt) entered = true;
			const settled = entered || !c.intro || calm;
			const drifting = c.floating && !following && !calm;
			busy =
				advance(tiltX, settled ? -inputY * amplitude * sign : tiltX.value, omega, zeta, dt) || busy;
			busy =
				advance(tiltY, settled ? inputX * amplitude * sign : tiltY.value, omega, zeta, dt) || busy;
			busy =
				advance(
					bob,
					settled ? (drifting ? -4 * Math.sin(clock * 0.9) : 0) : bob.value,
					omega * 0.8,
					0.9,
					dt
				) || busy;
			busy = advance(lift, raisedNow ? 1 : 0, omega, Math.max(zeta, 0.85), dt) || busy;
			busy = advance(turn, c.flipped ? 180 : 0, calm ? 18 : 9.5, 0.72, dt) || busy;
			busy =
				advance(squash, press.active && !dragged && c.interactive ? 1 : 0, 26, 0.8, dt) || busy;
			if (settled && opacity < 1) {
				opacity = Math.min(1, opacity + dt / 0.45);
				busy = true;
			}
			const fade = opacity < 1 ? smootherstep(opacity) : 1;

			raised = raisedNow || lift.value > 0.01;
			const scale = 1 + (c.scale - 1) * lift.value - 0.02 * squash.value;
			const [rx, ry] = [tiltX.value, tiltY.value];
			const [radX, radY] = [(rx * Math.PI) / 180, (ry * Math.PI) / 180];
			card.style.transform = `translate3d(0, ${bob.value.toFixed(2)}px, 0) rotateX(${rx.toFixed(3)}deg) rotateY(${(ry + turn.value).toFixed(3)}deg) scale(${scale.toFixed(4)})`;
			card.style.opacity = opacity < 1 ? fade.toFixed(3) : '';
			card.style.setProperty('--tc-px', (Math.sin(radY) * c.parallax).toFixed(4));
			card.style.setProperty('--tc-py', (-Math.sin(radX) * c.parallax).toFixed(4));
			const reach = Math.max(amplitude, 1);
			card.style.setProperty('--tc-gx', `${(50 + (ry / reach) * 46).toFixed(2)}%`);
			card.style.setProperty('--tc-gy', `${(50 - (rx / reach) * 46).toFixed(2)}%`);
			const energy = Math.min(1, Math.hypot(rx, ry) / reach);
			card.style.setProperty(
				'--tc-glare',
				(c.glare * Math.max(lift.value, energy) * fade).toFixed(3)
			);

			if (shade) {
				const offsetX = -Math.sin(radY) * 22;
				const offsetY = 12 + 16 * lift.value + Math.sin(radX) * 18 - bob.value * 0.6;
				const edgeOn = Math.abs(Math.cos((turn.value * Math.PI) / 180));
				const spread = scale * (0.86 + 0.04 * lift.value);
				shade.style.transform = `translate3d(${offsetX.toFixed(2)}px, ${offsetY.toFixed(2)}px, 0) scale(${(spread * (0.2 + 0.8 * edgeOn)).toFixed(4)}, ${spread.toFixed(4)})`;
				shade.style.opacity = (c.shadow * fade * (0.6 + 0.4 * lift.value)).toFixed(3);
			}

			if (caption) {
				busy = advance(label, c.tooltip && hovering ? 1 : 0, 16, 1, dt) || busy;
				const follow = 1 - Math.exp(-dt / 0.035);
				caret.x += (pointer.x - caret.x) * follow;
				caret.y += (pointer.y - caret.y) * follow;
				if (Math.abs(pointer.x - caret.x) + Math.abs(pointer.y - caret.y) > 0.2) busy = true;
				// the tooltip swings with horizontal pointer speed
				pointer.vx *= Math.exp(-dt / 0.08);
				busy = advance(sway, calm ? 0 : clamp(-pointer.vx * 0.012, -14, 14), 18, 0.62, dt) || busy;
				caption.style.transform = `translate3d(${caret.x.toFixed(1)}px, ${caret.y.toFixed(1)}px, 0) rotate(${sway.value.toFixed(2)}deg)`;
				caption.style.opacity = Math.max(0, label.value).toFixed(3);
			}

			if ((busy || (!settled && c.intro)) && visible) frame = requestAnimationFrame(tick);
		};

		wake = () => {
			if (frame || !visible) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};

		const locate = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			return {
				x: event.clientX - rect.left,
				y: event.clientY - rect.top,
				width: Math.max(1, rect.width),
				height: Math.max(1, rect.height)
			};
		};
		const isMouse = (event: PointerEvent) =>
			event.pointerType === 'mouse' || event.pointerType === 'pen';
		const track = (event: PointerEvent) => {
			const spot = locate(event);
			const now = performance.now();
			const elapsed = Math.max(8, now - (pointer.last || now - 16)) / 1000;
			pointer.vx += ((spot.x - pointer.x) / elapsed - pointer.vx) * 0.5;
			pointer.last = now;
			pointer.x = spot.x;
			pointer.y = spot.y;
			pointer.nx = clamp((spot.x - spot.width / 2) / (spot.width / 2), -1, 1);
			pointer.ny = clamp((spot.y - spot.height / 2) / (spot.height / 2), -1, 1);
		};
		// the tooltip starts under the pointer instead of flying in from the corner
		const enter = (event: PointerEvent) => {
			pointer.inside = true;
			const spot = locate(event);
			[pointer.x, pointer.y, caret.x, caret.y, pointer.vx] = [spot.x, spot.y, spot.x, spot.y, 0];
		};

		const onEnter = (event: PointerEvent) => {
			pointer.mouse = isMouse(event);
			enter(event);
			track(event);
			wake?.();
		};
		const onMove = (event: PointerEvent) => {
			pointer.mouse = isMouse(event);
			if (!pointer.inside && pointer.mouse) enter(event);
			track(event);
			if (
				press.active &&
				Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_SLOP
			) {
				dragged = true;
			}
			wake?.();
		};
		const onLeave = () => {
			pointer.inside = false;
			pointer.vx = 0;
			wake?.();
		};
		const onWindowMove = (event: PointerEvent) => {
			if (pointer.inside && pointer.mouse && !root.contains(event.target as Node)) onLeave();
			if (!config.trackWindow || pointer.inside) return;
			const rect = root.getBoundingClientRect();
			pointer.seen = true;
			pointer.nx = clamp(
				(event.clientX - (rect.left + rect.width / 2)) / Math.max(1, innerWidth / 2),
				-1,
				1
			);
			pointer.ny = clamp(
				(event.clientY - (rect.top + rect.height / 2)) / Math.max(1, innerHeight / 2),
				-1,
				1
			);
			wake?.();
		};
		const onWindowLeave = () => {
			pointer.seen = false;
			wake?.();
		};

		// iOS only delivers orientation after a permission prompt that needs a user gesture
		const askMotion = () => {
			if (!config.gyroscope || !touchOnly || device.asked) return;
			device.asked = true;
			const request = (
				window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
			)?.requestPermission;
			if (typeof request === 'function')
				request.call(window.DeviceOrientationEvent).catch(() => {});
		};
		const onDown = (event: PointerEvent) => {
			press.active = true;
			dragged = false;
			[press.x, press.y] = [event.clientX, event.clientY];
			pointer.mouse = isMouse(event);
			if (!pointer.mouse) {
				pointer.inside = true;
				track(event);
			}
			askMotion();
			wake?.();
		};
		const onUp = (event: PointerEvent) => {
			if (!press.active) return;
			press.active = false;
			if (!isMouse(event)) pointer.inside = false;
			wake?.();
		};
		const onCancel = () => {
			press.active = false;
			dragged = true;
			pointer.inside = false;
			wake?.();
		};
		const onOrientation = (event: DeviceOrientationEvent) => {
			if (event.gamma == null || event.beta == null) return;
			[device.gamma, device.beta] = [event.gamma, event.beta];
			if (!device.calibrated) {
				[device.baseGamma, device.baseBeta, device.calibrated] = [event.gamma, event.beta, true];
			}
			device.live = touchOnly;
			wake?.();
		};
		const onFocus = () => {
			focused = root.matches(':focus-visible');
			wake?.();
		};
		const onBlur = () => {
			focused = false;
			wake?.();
		};

		const listeners: [EventTarget, string, EventListener, AddEventListenerOptions?][] = [
			[root, 'pointerenter', onEnter as EventListener],
			[root, 'pointermove', onMove as EventListener],
			[root, 'pointerleave', onLeave],
			[root, 'pointerdown', onDown as EventListener],
			[root, 'focus', onFocus],
			[root, 'blur', onBlur],
			[window, 'pointerup', onUp as EventListener, { passive: true }],
			[window, 'pointercancel', onCancel, { passive: true }],
			[window, 'pointermove', onWindowMove as EventListener, { passive: true }],
			[document.documentElement, 'pointerleave', onWindowLeave],
			[window, 'deviceorientation', onOrientation as EventListener]
		];
		for (const [target, type, handler, options] of listeners)
			target.addEventListener(type, handler, options);

		// only animate while on screen; the intro starts when the card first appears
		const observer = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible && !entered && introAt < 0) introAt = performance.now() + config.introDelay;
			wake?.();
		});
		observer.observe(root);
		wake();

		return () => {
			cancelAnimationFrame(frame);
			wake = undefined;
			observer.disconnect();
			for (const [target, type, handler] of listeners) target.removeEventListener(type, handler);
		};
	}

	function flip() {
		const next = !showingBack;
		if (!controlled) ownFlip = next;
		onFlip?.(next);
	}

	function onclick(event: MouseEvent) {
		if (!interactive || dragged) return;
		if (flippable) flip();
		onClick?.(event);
	}

	function onkeydown(event: KeyboardEvent) {
		if (!interactive || event.target !== event.currentTarget) return;
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		if (event.repeat) return;
		if (flippable) flip();
		onClick?.(event);
	}

	const corner = $derived(toCss(radius));
	const glareChannels = $derived(channels(glareColor));
	// the photo is drawn a little larger so parallax never shows its edge
	const bleed = $derived(
		Math.ceil(
			Math.sin((clamp(rotateAmplitude, 0, 60) * Math.PI) / 180) * 24 * Math.max(0, parallax)
		) + 1
	);
</script>

{#snippet sheen()}
	<span class="glare" aria-hidden="true"></span>
	<span class="rim" aria-hidden="true"></span>
	<span class="edge" aria-hidden="true"></span>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<figure
	bind:this={figure}
	class={['tilted-card', className]}
	{style}
	style:width={toCss(containerWidth)}
	style:height={toCss(containerHeight)}
	style:perspective={toCss(perspective)}
	data-interactive={interactive || undefined}
	data-active={raised || undefined}
	data-flipped={showingBack || undefined}
	tabindex={interactive ? 0 : undefined}
	role={interactive ? 'button' : undefined}
	aria-pressed={flippable ? showingBack : undefined}
	aria-label={interactive ? captionText || altText : undefined}
	{onclick}
	{onkeydown}
>
	<div
		bind:this={shade}
		class="shadow"
		aria-hidden="true"
		style:width={toCss(imageWidth)}
		style:height={toCss(imageHeight)}
		style:border-radius={corner}
	></div>
	<div
		bind:this={body}
		class="body"
		style:width={toCss(imageWidth)}
		style:height={toCss(imageHeight)}
		style:--tc-radius={corner}
		style:--tc-glare-rgb={glareChannels}
	>
		<div class="face">
			{#if imageSrc}
				<img
					class="photo"
					src={imageSrc}
					alt={altText}
					draggable="false"
					style:--tc-depth="-24"
					style:top="-{bleed}px"
					style:left="-{bleed}px"
					style:width="calc(100% + {bleed * 2}px)"
					style:height="calc(100% + {bleed * 2}px)"
				/>
			{/if}
			{@render children?.()}
			{@render sheen()}
		</div>
		{#if backContent}
			<div class="face back" aria-hidden={!showingBack}>
				{@render backContent()}
				{@render sheen()}
			</div>
		{/if}
		{#if displayOverlayContent && overlayContent}
			<div class="overlay" style:transform="translateZ({overlayDepth}px)">
				{@render overlayContent()}
			</div>
		{/if}
	</div>
	{#if showTooltip && captionText}
		<figcaption bind:this={caption} class="caption">{captionText}</figcaption>
	{/if}
</figure>

<style>
	.tilted-card {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		margin: 0;
		outline: none;
		user-select: none;
		touch-action: pan-y pinch-zoom;
		-webkit-tap-highlight-color: transparent;
	}
	.tilted-card[data-active] {
		z-index: 2;
	}
	.tilted-card[data-interactive] {
		cursor: pointer;
	}

	.shadow {
		position: absolute;
		inset: 0;
		max-width: 100%;
		max-height: 100%;
		margin: auto;
		background: var(--tc-shadow-color, rgb(10 10 10 / 0.55));
		filter: blur(20px);
		opacity: 0;
		pointer-events: none;
		will-change: transform, opacity;
	}
	.body {
		position: relative;
		max-width: 100%;
		max-height: 100%;
		transform-style: preserve-3d;
	}

	.face {
		position: absolute;
		inset: 0;
		isolation: isolate;
		overflow: hidden;
		border-radius: var(--tc-radius);
		-webkit-backface-visibility: hidden;
		backface-visibility: hidden;
	}
	.back {
		transform: rotateY(180deg);
	}
	.photo {
		position: absolute;
		display: block;
		max-width: none;
		object-fit: cover;
		pointer-events: none;
		transform: translate3d(
			calc(var(--tc-px, 0) * var(--tc-depth, 0) * 1px),
			calc(var(--tc-py, 0) * var(--tc-depth, 0) * 1px),
			0
		);
	}
	.overlay {
		position: absolute;
		inset: 0;
		z-index: 2;
		-webkit-backface-visibility: hidden;
		backface-visibility: hidden;
	}

	/* light that slides across the face as the card tilts */
	.glare,
	.rim,
	.edge {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		pointer-events: none;
	}
	.glare {
		z-index: 5;
		mix-blend-mode: screen;
		background: radial-gradient(
			farthest-corner circle at var(--tc-gx, 50%) var(--tc-gy, 50%),
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.34)) 0%,
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.331)) 9%,
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.285)) 18%,
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.202)) 27%,
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.108)) 36%,
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.035)) 45%,
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.003)) 54%,
			rgb(var(--tc-glare-rgb, 255 255 255) / 0) 60%
		);
	}
	.rim {
		z-index: 6;
		box-shadow:
			inset 0 0 0 1px var(--tc-rim-color, rgb(255 255 255 / 0.08)),
			inset 0 1px 0 var(--tc-rim-light, rgb(255 255 255 / 0.12));
	}
	.tilted-card:focus-visible .rim {
		box-shadow:
			inset 0 0 0 2px rgb(255 255 255 / 0.7),
			inset 0 0 0 3px rgb(10 10 10 / 0.35);
	}
	/* a 1px ring of the same light, so the border catches it too */
	.edge {
		z-index: 7;
		box-sizing: border-box;
		padding: 1px;
		background: radial-gradient(
			farthest-side circle at var(--tc-gx, 50%) var(--tc-gy, 50%),
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.85)) 0%,
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.71)) 18%,
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.43)) 36%,
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.16)) 54%,
			rgb(var(--tc-glare-rgb, 255 255 255) / calc(var(--tc-glare, 0) * 0.02)) 72%,
			rgb(var(--tc-glare-rgb, 255 255 255) / 0) 85%
		);
		-webkit-mask:
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		-webkit-mask-composite: xor;
		mask:
			linear-gradient(#000 0 0) content-box exclude,
			linear-gradient(#000 0 0);
	}

	.caption {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 3;
		margin: 16px 0 0 14px;
		padding: 5px 9px;
		border-radius: var(--nu-radius-control, 4px);
		background: #ffffff;
		box-shadow:
			0 0 0 1px rgb(10 10 10 / 0.08),
			0 8px 18px -8px rgb(10 10 10 / 0.45);
		color: var(--nu-ink, #0a0a0a);
		font-family: var(--nu-font-sans, inherit);
		font-size: 12px;
		font-weight: 500;
		line-height: 16px;
		white-space: nowrap;
		opacity: 0;
		pointer-events: none;
		transform-origin: 0 0;
		will-change: transform, opacity;
	}
</style>
