<script module lang="ts">
	const MAX_LAYERS = 64;
	const INTRO_MS = 1200;
	const PUSH_STIFFNESS = 260;
	const PUSH_DAMPING = 17;
	// extra sink while the pointer is pressed
	const PRESS_EXTRA = 0.25;
	// time constant of the float blending in and out, in seconds
	const FLOAT_EASE = 0.7;

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

	/** Solid extrusion: face colour fading into the depth colour toward the back. */
	function solidColor(face: string, depth: string, index: number, total: number) {
		const progress = total <= 1 ? 1 : index / total;
		const faceShare = Math.round((1 - progress * progress) * 72 + 4);
		return `color-mix(in srgb, color-mix(in srgb, ${face} ${faceShare}%, ${depth}) 92%, black)`;
	}

	/** Translucent extrusion whose stacked layers add up to a smooth fade. */
	function fadeColor(depth: string, index: number, total: number, outline: boolean) {
		const reach = (layer: number) => Math.pow(clamp(1 - (layer - 0.5) / total, 0, 1), 1.6);
		const here = reach(index);
		const behind = index >= total ? 0 : reach(index + 1);
		const alpha = outline ? here : behind >= 1 ? 1 : 1 - (1 - here) / (1 - behind);
		return `color-mix(in srgb, ${depth} ${(clamp(alpha, 0, 1) * 100).toFixed(2)}%, transparent)`;
	}

	function transform(rotateX: number, rotateY: number, lift = 0, roll = 0, sink = 0) {
		return [
			lift && `translateY(${lift.toFixed(2)}px)`,
			roll && `rotateZ(${roll.toFixed(3)}deg)`,
			`rotateX(${rotateX.toFixed(3)}deg) rotateY(${rotateY.toFixed(3)}deg)`,
			sink && `translateZ(${(-sink).toFixed(2)}px)`
		]
			.filter(Boolean)
			.join(' ');
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		text?: string;
		/** Copies stacked behind the face, 2 to 64. */
		layers?: number;
		/** Gap between layers in px, 0 to 12. */
		depth?: number;
		/** Any CSS colour. */
		faceColor?: string;
		/** Colour of the extrusion. */
		depthColor?: string;
		/** Fade the extrusion out toward the back instead of shading it solid. */
		gradientDepth?: boolean;
		/** Largest tilt in degrees, 0 to 12. */
		tilt?: number;
		/** Tilt toward the pointer anywhere on the page. */
		pointerTracking?: boolean;
		/** Share of the distance to the target covered each frame, 0.02 to 0.35. */
		smoothing?: number;
		/** In px. */
		perspective?: number;
		/** Sway on its own while the pointer is away. */
		autoOrbit?: boolean;
		/** Orbits per second, 0 to 2. */
		orbitSpeed?: number;
		/** How far the face sinks into the extrusion on hover, 0 to 1. */
		hoverPush?: number;
		/** Bob gently while not hovered. */
		float?: boolean;
		/** Any CSS font size. */
		fontSize?: string;
		fontWeight?: number | string;
		shadow?: boolean;
		/** Draw the extrusion as outlines. */
		outline?: boolean;
		/** Grow the extrusion out from the face on mount. */
		intro?: boolean;
		class?: string;
		style?: string;
	}

	let {
		text = 'Bangkit',
		layers = 34,
		depth = 2.4,
		faceColor = 'currentColor',
		depthColor = '#19b378',
		gradientDepth = false,
		tilt = 7.5,
		pointerTracking = true,
		smoothing = 0.14,
		perspective = 900,
		autoOrbit = true,
		orbitSpeed = 0.35,
		hoverPush = 0,
		float = false,
		fontSize = 'clamp(3rem, 12vw, 7rem)',
		fontWeight = 900,
		shadow = true,
		outline = false,
		intro = true,
		class: className,
		style
	}: Props = $props();

	let root: HTMLSpanElement;
	let stage: HTMLSpanElement;

	const count = $derived(clamp(Math.round(Number(layers) || 1), 2, MAX_LAYERS));
	const gap = $derived(clamp(Number(depth) || 0, 0, 12));
	const maxTilt = $derived(clamp(Number(tilt) || 0, 0, 12));
	const follow = $derived(clamp(Number(smoothing) || 0.14, 0.02, 0.35));
	const orbitRate = $derived(clamp(Number(orbitSpeed) || 0, 0, 2));
	const push = $derived(clamp(Number(hoverPush) || 0, 0, 1));
	const extent = $derived(count * gap);

	// back to front, so later layers paint over earlier ones
	const stack = $derived(
		Array.from({ length: count }, (_, i) => {
			const index = count - i;
			return {
				index,
				color: gradientDepth
					? fadeColor(depthColor, index, count, outline)
					: solidColor(faceColor, depthColor, index, count),
				offset: (-index * gap).toFixed(2)
			};
		})
	);

	// written once; the animation loop owns the stage transform afterwards
	const restTilt = untrack(() => clamp(Number(tilt) || 0, 0, 12));
	const restTransform = transform(-restTilt * 0.32, restTilt * 0.42);
	const restGrow = untrack(() => (intro ? '0' : '1'));

	// kept across effect re-runs so a prop change does not snap the pose or replay the intro
	let rotation: { x: number; y: number } | undefined;
	let introProgress = untrack(() => (intro ? 0 : 1));
	const motion = { push: 0, velocity: 0, float: 0 };

	$effect(() => {
		const tiltAmount = maxTilt;
		const smoothingAmount = follow;
		const rate = orbitRate;
		const pushAmount = push;
		const sinkExtent = extent;
		const orbiting = autoOrbit;
		const floating = float;
		const tracking = pointerTracking;

		const base = { x: -tiltAmount * 0.32, y: tiltAmount * 0.42 };
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
		const trackPointer = tracking && finePointer && !reduce;
		const watchHover = (pushAmount > 0 || floating) && !reduce;

		let frame = 0;
		let visible = true;
		let pointerActive = false;
		let hovered = false;
		let pressed = false;
		let lastTime = 0;
		let height = root.offsetHeight;
		const startTime = performance.now();
		const current = rotation ?? { ...base };
		const target = { ...base };
		rotation = current;

		const sink = () => clamp(motion.push, -0.25, 1);

		const applyTransform = (now = performance.now()) => {
			const time = (now - startTime) / 1000;
			const drift = motion.float;
			stage.style.transform = transform(
				current.x + (drift ? Math.cos(time * 1.19) * 2 * drift : 0),
				current.y + (drift ? Math.sin(time * 0.86 + 2.1) * 4 * drift : 0),
				drift ? Math.sin(time * 1.43) * height * 0.045 * drift : 0,
				drift ? Math.sin(time * 1.03 + 0.8) * 1.6 * drift : 0,
				sink() * sinkExtent
			);
		};

		const applyGrow = () => {
			const grow = introProgress >= 1 ? 1 : 1 - Math.pow(1 - introProgress, 3);
			const value = grow * (1 - sink());
			stage.style.setProperty('--dt-grow', value === 1 ? '1' : value.toFixed(4));
		};

		if (reduce) {
			introProgress = 1;
			Object.assign(motion, { push: 0, velocity: 0, float: 0 });
			Object.assign(current, base);
			applyGrow();
			applyTransform();
			return;
		}

		const tick = (now: number) => {
			const delta = lastTime ? Math.min(now - lastTime, 50) : 16;
			lastTime = now;
			if (introProgress < 1) introProgress = Math.min(1, introProgress + delta / INTRO_MS);

			if (orbiting && (!trackPointer || !pointerActive)) {
				const orbit = ((now - startTime) / 1000) * rate * Math.PI * 2;
				// a smaller sway when the pointer can take over
				const amount = trackPointer ? 0.18 : 0.55;
				target.x = base.x + Math.sin(orbit) * tiltAmount * amount;
				target.y = base.y + Math.cos(orbit * 0.85) * tiltAmount * amount;
			}
			current.x += (target.x - current.x) * smoothingAmount;
			current.y += (target.y - current.y) * smoothingAmount;

			const pushGoal =
				pushAmount > 0 && (hovered || pressed) ? Math.min(1, pushAmount + (pressed ? PRESS_EXTRA : 0)) : 0;
			// fixed substeps keep the spring stable on slow frames
			for (let remaining = delta / 1000; remaining > 0; remaining -= 1 / 120) {
				const step = Math.min(remaining, 1 / 120);
				motion.velocity += (PUSH_STIFFNESS * (pushGoal - motion.push) - PUSH_DAMPING * motion.velocity) * step;
				motion.push += motion.velocity * step;
			}
			const springIdle = Math.abs(pushGoal - motion.push) < 0.0005 && Math.abs(motion.velocity) < 0.002;
			if (springIdle) Object.assign(motion, { push: pushGoal, velocity: 0 });

			const floatGoal = floating && !hovered && !pressed ? 1 : 0;
			motion.float += (floatGoal - motion.float) * (1 - Math.exp(-delta / 1000 / FLOAT_EASE));
			if (Math.abs(floatGoal - motion.float) < 0.001) motion.float = floatGoal;

			applyGrow();
			applyTransform(now);

			const settled = Math.abs(target.x - current.x) < 0.001 && Math.abs(target.y - current.y) < 0.001;
			if (!orbiting && !motion.float && settled && springIdle && introProgress >= 1) {
				frame = 0;
				return;
			}
			frame = requestAnimationFrame(tick);
		};

		const start = () => {
			if (frame || !visible) return;
			lastTime = 0;
			frame = requestAnimationFrame(tick);
		};

		const onPointerMove = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			if (!rect.width || !rect.height) return;
			pointerActive = true;
			const x = clamp((event.clientX - (rect.left + rect.width / 2)) / (rect.width * 0.8), -1, 1);
			const y = clamp((event.clientY - (rect.top + rect.height / 2)) / (rect.height * 0.8), -1, 1);
			target.x = base.x - y * tiltAmount;
			target.y = base.y + x * tiltAmount;
			start();
		};
		const onPointerGone = () => {
			pointerActive = false;
			Object.assign(target, base);
			start();
		};
		// the pointer left the window
		const onPointerOut = (event: PointerEvent) => {
			if (!event.relatedTarget) onPointerGone();
		};

		const hoverPointer = (event: PointerEvent) => event.pointerType === 'mouse' || event.pointerType === 'pen';
		const onEnter = (event: PointerEvent) => {
			if (!hoverPointer(event)) return;
			hovered = true;
			start();
		};
		const onLeave = () => {
			hovered = pressed = false;
			start();
		};
		const onDown = () => {
			pressed = true;
			start();
		};
		const onUp = (event: PointerEvent) => {
			pressed = false;
			if (!hoverPointer(event)) hovered = false;
			start();
		};

		const pageListeners = [
			['pointermove', onPointerMove],
			['pointerout', onPointerOut],
			['blur', onPointerGone]
		] as const;
		const rootListeners = [
			['pointerenter', onEnter],
			['pointerleave', onLeave],
			['pointerdown', onDown],
			['pointerup', onUp],
			['pointercancel', onLeave]
		] as const;
		if (trackPointer)
			for (const [type, listener] of pageListeners) window.addEventListener(type, listener as EventListener);
		if (watchHover)
			for (const [type, listener] of rootListeners) root.addEventListener(type, listener as EventListener);

		const visibility = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			if (visible) start();
			else {
				cancelAnimationFrame(frame);
				frame = 0;
			}
		});
		visibility.observe(root);
		const sizing = new ResizeObserver(() => (height = root.offsetHeight));
		sizing.observe(root);

		applyGrow();
		applyTransform();
		start();

		return () => {
			for (const [type, listener] of pageListeners) window.removeEventListener(type, listener as EventListener);
			for (const [type, listener] of rootListeners) root.removeEventListener(type, listener as EventListener);
			visibility.disconnect();
			sizing.disconnect();
			cancelAnimationFrame(frame);
		};
	});
</script>

<span
	bind:this={root}
	class={['depth-text', outline && 'outlined', className]}
	style:perspective="{clamp(Number(perspective) || 900, 300, 2000)}px"
	style:--dt-size={fontSize}
	style:--dt-weight={fontWeight}
	{style}
>
	<span bind:this={stage} class="stage" style:transform={restTransform} style:--dt-grow={restGrow}>
		{#each stack as layer (layer.index)}
			<span
				class="ink layer"
				aria-hidden="true"
				style:color={layer.color}
				style:transform="translateZ(calc(var(--dt-grow, 1) * {layer.offset}px))"
				style:text-shadow={shadow && !gradientDepth && layer.index === count
					? `0 0.18em 0.32em color-mix(in srgb, ${depthColor} 24%, rgba(0, 0, 0, 0.42))`
					: undefined}>{text}</span
			>
		{/each}
		<span class={['ink', 'face', shadow && 'shaded']} style:color={faceColor}>{text}</span>
	</span>
</span>

<style>
	.depth-text {
		display: inline-block;
		perspective-origin: 50% 48%;
		isolation: isolate;
	}
	.stage {
		position: relative;
		display: inline-grid;
		place-items: center;
		transform-style: preserve-3d;
		transform-origin: 50% 50%;
		will-change: transform;
	}
	.ink {
		display: inline-block;
		font-size: var(--dt-size);
		font-weight: var(--dt-weight);
		line-height: 0.86;
		letter-spacing: -0.065em;
		white-space: nowrap;
		user-select: none;
		transform-style: preserve-3d;
		backface-visibility: hidden;
		font-kerning: normal;
		text-rendering: geometricPrecision;
	}
	.layer {
		position: absolute;
		inset: 0;
		z-index: 0;
		pointer-events: none;
	}
	.outlined .layer {
		-webkit-text-fill-color: transparent;
		-webkit-text-stroke: max(1px, 0.012em) currentColor;
	}
	.face {
		position: relative;
		z-index: 1;
		transform: translateZ(0.6px);
	}
	.shaded {
		text-shadow: 0 0.035em 0.07em rgb(0 0 0 / 0.28);
	}
</style>
