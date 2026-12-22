<script module lang="ts">
	export type GradientTextVariant = 'linear' | 'flow' | 'conic';

	const angles = { horizontal: 90, vertical: 180, diagonal: 135 };
	const TAU = Math.PI * 2;
	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		children?: Snippet;
		/** Any CSS colours; the gradient loops back to the first. */
		colors?: string[];
		/** Seconds per cycle; higher is slower. */
		animationSpeed?: number;
		/** A sliding sweep, drifting blobs or a swinging conic fan. */
		variant?: GradientTextVariant;
		/** Gradient angle in degrees. */
		angle?: number;
		/** Shorthand for angle; wins when set. */
		direction?: 'horizontal' | 'vertical' | 'diagonal';
		/** Size of the gradient relative to the text, 1 to 6. */
		scale?: number;
		/** Swing back and forth instead of looping one way. */
		yoyo?: boolean;
		/** Blurred copy behind the text, 0 to 1. */
		glow?: number;
		/** Draw a gradient pill border around the text. */
		showBorder?: boolean;
		/** In px. */
		borderWidth?: number;
		pauseOnHover?: boolean;
		/** Pull the gradient toward the pointer while hovering. */
		followPointer?: boolean;
		class?: string;
		style?: string;
	}

	let {
		children,
		colors = ['#149e69', '#a3eccb', '#3dca8f'],
		animationSpeed = 8,
		variant = 'linear',
		angle = 90,
		direction,
		scale = 3,
		yoyo = true,
		glow = 0,
		showBorder = false,
		borderWidth = 1.5,
		pauseOnHover = false,
		followPointer = false,
		class: className,
		style
	}: Props = $props();

	let root: HTMLSpanElement;
	let wake: (() => void) | undefined;

	const palette = $derived(colors.length > 1 ? colors : [colors[0] ?? '#ffffff', colors[0] ?? '#ffffff']);
	const tilt = $derived(direction ? angles[direction] : angle);
	// the server-rendered frame, replaced by the animated one on mount
	const still = $derived(`linear-gradient(${tilt}deg, ${[...palette, palette[0]].join(', ')})`);

	const state = { time: 0, inside: false, visible: true, x: 0.5, y: 0.5, px: 0.5, py: 0.5, vx: 0, vy: 0, pull: 0 };

	function gradient() {
		const list = palette;
		const size = clamp(scale, 1, 6);
		const cycle = state.time / Math.max(0.2, animationSpeed);
		if (variant === 'flow') {
			const blobs = list.map((color, i) => {
				const spin = cycle * TAU;
				const rate = 0.55 + ((i * 0.618) % 1) * 0.5;
				let x = 50 + 44 * Math.sin(spin * rate + i * 2.1);
				let y = 50 + 40 * Math.sin(spin * (rate * 0.83 + 0.21) + i * 1.3);
				if (i === 0) {
					x += (state.px * 100 - x) * state.pull;
					y += (state.py * 100 - y) * state.pull;
				}
				const [w, h] = [22 + 12 * size, 60 + 30 * size];
				return `radial-gradient(ellipse ${w.toFixed(1)}% ${h.toFixed(1)}% at ${x.toFixed(2)}% ${y.toFixed(2)}%, ${color} 0%, transparent 100%)`;
			});
			return `${blobs.join(', ')}, linear-gradient(${tilt}deg, ${list.join(', ')})`;
		}
		if (variant === 'conic') {
			const sway = yoyo ? Math.sin(cycle * Math.PI) * 50 : cycle * 360;
			// the fan's centre sits far below the text so the bands read as gentle arcs
			const cx = 50 + (state.px * 100 - 50) * state.pull;
			const cy = 260 + (state.py * 100 - 260) * state.pull;
			const stops = [...list, list[0]].map(
				(color, i) => `${color} ${((i / list.length) * 60 * (3 / size)).toFixed(2)}deg`
			);
			return `repeating-conic-gradient(from ${(sway - 30).toFixed(2)}deg at ${cx.toFixed(2)}% ${cy.toFixed(2)}%, ${stops.join(', ')})`;
		}
		const loop = [...list, list[0]];
		const period = 100 * size;
		let offset: number;
		if (yoyo) {
			const swing = cycle % 2;
			const t = swing < 1 ? swing : 2 - swing;
			offset = (0.5 - Math.cos(Math.PI * t) / 2) * (period - 100);
		} else {
			offset = (cycle % 1) * period;
		}
		offset += (state.px - 0.5) * period * 0.5 * state.pull;
		const stops = loop.map((color, i) => `${color} ${((i / (loop.length - 1)) * period - offset).toFixed(2)}%`);
		return `repeating-linear-gradient(${tilt}deg, ${stops.join(', ')})`;
	}

	$effect(() => {
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const paint = () => root.style.setProperty('--gt-gradient', gradient());
		let frame = 0;
		let last = 0;

		const tick = (now: number) => {
			frame = 0;
			const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
			last = now;
			const paused = reduce || (pauseOnHover && state.inside);
			if (!paused) state.time += dt;
			const target = followPointer && state.inside ? 1 : 0;
			state.pull += (target - state.pull) * (1 - Math.exp(-dt * 6));
			// critically damped spring so the pull trails the pointer softly
			const stiffness = 160;
			state.vx += ((state.x - state.px) * stiffness - state.vx * 2 * Math.sqrt(stiffness)) * dt;
			state.vy += ((state.y - state.py) * stiffness - state.vy * 2 * Math.sqrt(stiffness)) * dt;
			state.px += state.vx * dt;
			state.py += state.vy * dt;
			paint();
			const settling =
				Math.abs(state.pull - target) > 0.001 || Math.abs(state.vx) + Math.abs(state.vy) > 0.001;
			if (state.visible && (!paused || settling)) frame = requestAnimationFrame(tick);
		};
		wake = () => {
			paint();
			if (frame) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};

		const locate = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			state.x = clamp((event.clientX - rect.left) / rect.width, 0, 1);
			state.y = clamp((event.clientY - rect.top) / rect.height, 0, 1);
		};
		const onEnter = (event: PointerEvent) => {
			locate(event);
			if (!state.inside) [state.px, state.py] = [state.x, state.y];
			state.inside = true;
			wake?.();
		};
		const onMove = (event: PointerEvent) => {
			locate(event);
			wake?.();
		};
		const onLeave = () => {
			state.inside = false;
			wake?.();
		};

		const observer = new IntersectionObserver((entries) => {
			state.visible = entries.some((entry) => entry.isIntersecting);
			if (state.visible) wake?.();
		});
		observer.observe(root);
		root.addEventListener('pointerenter', onEnter);
		root.addEventListener('pointermove', onMove);
		root.addEventListener('pointerleave', onLeave);

		return () => {
			cancelAnimationFrame(frame);
			wake = undefined;
			observer.disconnect();
			root.removeEventListener('pointerenter', onEnter);
			root.removeEventListener('pointermove', onMove);
			root.removeEventListener('pointerleave', onLeave);
		};
	});

	// repaint and resume when any look-related prop changes
	$effect(() => {
		void [palette, tilt, variant, scale, animationSpeed, yoyo, pauseOnHover, followPointer, still];
		wake?.();
	});
</script>

<span
	bind:this={root}
	class={['gradient-text', showBorder && 'bordered', className]}
	style:--gt-gradient={still}
	style:--gt-border="{borderWidth}px"
	style:--gt-glow={clamp(glow, 0, 1)}
	{style}
>
	<span class="body">
		<span class="fill">{@render children?.()}</span>
		{#if glow > 0}
			<span class="fill glow" aria-hidden="true">{@render children?.()}</span>
		{/if}
	</span>
</span>

<style>
	.gradient-text {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		max-width: 100%;
		isolation: isolate;
	}
	.bordered {
		padding: 0.35em 0.75em;
		border-radius: 9999px;
	}
	/* a gradient ring: the padding box minus the content box */
	.bordered::before {
		content: '';
		position: absolute;
		inset: 0;
		padding: var(--gt-border);
		border-radius: inherit;
		background-image: var(--gt-gradient);
		-webkit-mask:
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		-webkit-mask-composite: xor;
		mask:
			linear-gradient(#000 0 0) content-box exclude,
			linear-gradient(#000 0 0);
		pointer-events: none;
	}
	.body {
		position: relative;
		display: inline-block;
	}
	.fill {
		display: inline-block;
		background-image: var(--gt-gradient);
		-webkit-background-clip: text;
		background-clip: text;
		-webkit-text-fill-color: transparent;
	}
	.glow {
		position: absolute;
		inset: 0;
		z-index: -1;
		filter: blur(0.3em) saturate(1.4);
		opacity: var(--gt-glow);
		pointer-events: none;
		user-select: none;
	}
</style>
