<script module lang="ts">
	export type GlareHoverVariant = 'streak' | 'twin' | 'sheen';
	export type GlareHoverMode = 'hover' | 'follow' | 'loop' | 'click';

	interface Sweep {
		from: number;
		to: number;
		start: number;
		duration: number;
	}

	const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
	// a smooth hump of height 1 at `center`, reaching zero `half` away on each side
	const bump = (t: number, center: number, half: number) => {
		const distance = Math.abs(t - center);
		return distance >= half ? 0 : smootherstep(1 - distance / half);
	};
	const profiles: Record<GlareHoverVariant, (t: number, soft: number) => number> = {
		streak: (t, soft) => bump(t, 0.5, 0.06 + 0.16 * soft) + 0.32 * bump(t, 0.5, 0.5),
		twin: (t, soft) =>
			bump(t, 0.36, 0.08 + 0.18 * soft) +
			0.85 * bump(t, 0.7, 0.03 + 0.06 * soft) +
			0.26 * bump(t, 0.5, 0.5),
		sheen: (t, soft) => 0.55 * bump(t, 0.5, 0.25 + 0.25 * soft) + 0.3 * bump(t, 0.5, 0.5)
	};

	/** The band's cross-section as a 33-stop gradient. */
	function bandGradient(color: string, opacity: number, variant: GlareHoverVariant, soft: number) {
		const profile = profiles[variant] ?? profiles.streak;
		const stops = Array.from({ length: 33 }, (_, index) => {
			const t = index / 32;
			const alpha = Math.round(Math.min(1, profile(t, soft) * opacity) * 1000) / 10;
			return `color-mix(in srgb, ${color} ${alpha}%, transparent) ${(t * 100).toFixed(1)}%`;
		});
		return `linear-gradient(90deg, ${stops.join(', ')})`;
	}

	const easeInOut = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		/** Any CSS width. */
		width?: string;
		/** Any CSS height. */
		height?: string;
		background?: string;
		borderRadius?: string;
		borderColor?: string;
		children?: Snippet;
		/** Any CSS colour. */
		glareColor?: string;
		/** 0 to 1. */
		glareOpacity?: number;
		/** Direction the band travels, in degrees. */
		glareAngle?: number;
		/** Band width, in % of the diagonal. */
		glareSize?: number;
		/** How soft the band's edges are, 0 to 1. */
		softness?: number;
		variant?: GlareHoverVariant;
		/** A CSS mix-blend-mode for the glare. */
		blendMode?: string;
		/** Run a brighter glint along the border with the band. */
		rimGlint?: boolean;
		/** Sweep on hover, trail the pointer, sweep on a timer, or sweep on click. */
		mode?: GlareHoverMode;
		/** Length of a full sweep, in ms. */
		transitionDuration?: number;
		/** Seconds between sweeps in loop mode. */
		interval?: number;
		/** In hover mode, sweep in but not back out. */
		playOnce?: boolean;
		/** Sweep once when it first scrolls into view. */
		intro?: boolean;
		class?: string;
		style?: string;
	}

	let {
		width = 'auto',
		height = 'auto',
		background = 'transparent',
		borderRadius = '10px',
		borderColor = 'transparent',
		children,
		glareColor = '#ffffff',
		glareOpacity = 0.5,
		glareAngle = -45,
		glareSize = 30,
		softness = 0.6,
		variant = 'streak',
		blendMode = 'screen',
		rimGlint = true,
		mode = 'hover',
		transitionDuration = 650,
		interval = 3,
		playOnce = false,
		intro = false,
		class: className,
		style
	}: Props = $props();

	let root: HTMLDivElement;
	let glare: HTMLSpanElement;
	let streak: HTMLSpanElement;
	let rim = $state<HTMLSpanElement>();
	let measure = () => {};
	let introPlayed = false;

	const gradient = $derived(bandGradient(glareColor, glareOpacity, variant, softness));
	const rimGradient = $derived(
		bandGradient(glareColor, Math.min(1, glareOpacity * 1.8), variant, softness)
	);

	// a new mode starts a fresh engine; geometry changes only re-measure it
	$effect(() => {
		const current = mode;
		return untrack(() => run(current));
	});
	$effect(() => {
		void [glareAngle, glareSize, rim];
		untrack(() => measure());
	});

	function run(mode: GlareHoverMode) {
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const axis = { reach: 0, ux: 0, uy: -1, angle: 0 };
		// pos is the band's offset along the axis, in px from the centre
		let pos = -1e4;
		let velocity = 0;
		let target = 0;
		let presence = mode === 'follow' ? 0 : 1;
		let presenceTarget = presence;
		let sweep: Sweep | null = null;
		let visible = true;
		let frame = 0;
		let last = 0;
		let timer = 0;

		const bands = () => (rim ? [streak, rim] : [streak]);
		const write = () => {
			const transform = `translate(-50%, -50%) rotate(${axis.angle - 90}deg) translateX(${pos.toFixed(2)}px)`;
			for (const band of bands()) band.style.transform = transform;
			glare.style.opacity = presence.toFixed(3);
		};

		measure = () => {
			const { clientWidth: w, clientHeight: h } = root;
			const radians = (glareAngle * Math.PI) / 180;
			const ux = Math.sin(radians);
			const uy = -Math.cos(radians);
			const diagonal = Math.hypot(w, h);
			const size = Math.max(8, (diagonal * glareSize) / 100);
			const reach = (Math.abs(w * ux) + Math.abs(h * uy)) / 2 + size / 2 + 2;
			Object.assign(axis, { reach, ux, uy, angle: glareAngle });
			for (const band of bands()) {
				band.style.width = `${size}px`;
				band.style.height = `${diagonal + size}px`;
			}
			// at rest the band waits just outside whichever edge it last left by
			if (!sweep && mode !== 'follow') pos = pos > 0 ? reach : -reach;
			write();
		};

		const tick = (now: number) => {
			const dt = Math.min(0.05, (now - last) / 1000 || 0);
			last = now;
			let moving = false;
			if (sweep) {
				const t = Math.min(1, (now - sweep.start) / sweep.duration);
				pos = sweep.from + (sweep.to - sweep.from) * easeInOut(t);
				if (t < 1) moving = true;
				else sweep = null;
			} else if (mode === 'follow') {
				// a damped spring, stepped at 120 Hz so slow frames stay stable
				const steps = Math.max(1, Math.ceil(dt * 120));
				const h = dt / steps;
				for (let i = 0; i < steps; i++) {
					velocity += (170 * (target - pos) - 24 * velocity) * h;
					pos += velocity * h;
				}
				const tau = presenceTarget > presence ? 0.18 : 0.4;
				presence += (presenceTarget - presence) * (1 - Math.exp(-dt / tau));
				moving =
					Math.abs(target - pos) > 0.05 ||
					Math.abs(velocity) > 0.05 ||
					Math.abs(presenceTarget - presence) > 0.002;
				if (!moving) presence = presenceTarget;
			}
			write();
			frame = moving ? requestAnimationFrame(tick) : 0;
		};
		const wake = () => {
			if (frame) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};

		const sweepTo = (sign: number) => {
			if (reduced || !axis.reach) return;
			const end = sign * axis.reach;
			const from = sweep || Math.abs(pos) < axis.reach ? pos : -end;
			if (from === end) return;
			const share = Math.abs(end - from) / (2 * axis.reach);
			sweep = {
				from,
				to: end,
				start: performance.now(),
				duration: Math.max(120, transitionDuration * share)
			};
			wake();
		};

		const along = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			const dx = event.clientX - (rect.left + rect.width / 2);
			const dy = event.clientY - (rect.top + rect.height / 2);
			return dx * axis.ux + dy * axis.uy;
		};
		const limit = (value: number) => Math.max(-axis.reach, Math.min(axis.reach, value));
		const follow = (event: PointerEvent) => {
			target = limit(along(event));
			wake();
		};

		const onEnter = (event: PointerEvent) => {
			if (mode === 'hover') sweepTo(along(event) > 0 ? -1 : 1);
			if (mode !== 'follow') return;
			if (presence < 0.02) {
				pos = limit(along(event));
				velocity = 0;
			}
			presenceTarget = reduced ? 0 : 1;
			follow(event);
		};
		const onMove = (event: PointerEvent) => {
			if (mode === 'follow') follow(event);
		};
		const onLeave = (event: PointerEvent) => {
			if (mode === 'hover' && !playOnce) sweepTo(along(event) > 0 ? 1 : -1);
			if (mode === 'follow') {
				presenceTarget = 0;
				wake();
			}
		};
		const onDown = (event: PointerEvent) => {
			if (mode === 'click') sweepTo(along(event) > 0 ? -1 : 1);
		};
		const onFocus = (event: FocusEvent) => {
			if (mode !== 'follow' && (event.target as Element | null)?.matches?.(':focus-visible'))
				sweepTo(1);
		};

		const schedule = () => {
			clearTimeout(timer);
			if (mode !== 'loop' || reduced) return;
			timer = window.setTimeout(
				() => {
					if (visible && !document.hidden) sweepTo(1);
					schedule();
				},
				Math.max(0.5, interval) * 1000
			);
		};

		const listeners = [
			['pointerenter', onEnter],
			['pointermove', onMove],
			['pointerleave', onLeave],
			['pointerdown', onDown],
			['focusin', onFocus]
		] as const;
		for (const [type, listener] of listeners)
			root.addEventListener(type, listener as EventListener);

		const resizer = new ResizeObserver(() => measure());
		resizer.observe(root);
		const watcher = new IntersectionObserver(
			([entry]) => {
				visible = entry.isIntersecting;
				if (visible && intro && !introPlayed) {
					introPlayed = true;
					sweepTo(1);
				}
			},
			{ threshold: 0.4 }
		);
		watcher.observe(root);

		measure();
		schedule();

		return () => {
			cancelAnimationFrame(frame);
			clearTimeout(timer);
			resizer.disconnect();
			watcher.disconnect();
			for (const [type, listener] of listeners)
				root.removeEventListener(type, listener as EventListener);
			measure = () => {};
		};
	}
</script>

<div
	bind:this={root}
	class={['glare-hover', className]}
	style:width
	style:height
	style:background
	style:border-radius={borderRadius}
	style:border-color={borderColor}
	{style}
>
	{@render children?.()}
	<span bind:this={glare} class="glare" style:mix-blend-mode={blendMode} aria-hidden="true">
		<span bind:this={streak} class="band" style:background={gradient}></span>
		{#if rimGlint}
			<span class="rim">
				<span bind:this={rim} class="band" style:background={rimGradient}></span>
			</span>
		{/if}
	</span>
</div>

<style>
	.glare-hover {
		position: relative;
		isolation: isolate;
		display: inline-grid;
		place-items: center;
		overflow: hidden;
		border: 1px solid;
		vertical-align: top;
	}
	.glare {
		position: absolute;
		inset: 0;
		z-index: 2;
		border-radius: inherit;
		opacity: 0;
		pointer-events: none;
	}
	.band {
		position: absolute;
		top: 50%;
		left: 50%;
		will-change: transform;
	}
	/* only the 1px ring between the padding and the border box shows */
	.rim {
		position: absolute;
		inset: 0;
		padding: 1px;
		border-radius: inherit;
		-webkit-mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0);
		-webkit-mask-clip: content-box, border-box;
		-webkit-mask-composite: xor;
		mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0);
		mask-clip: content-box, border-box;
		mask-composite: exclude;
	}
</style>
