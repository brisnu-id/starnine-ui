<script module lang="ts">
	export type SpotlightShape = 'circle' | 'beam';

	// default light colour per theme, and how strongly the fill and the edge show
	const tones = {
		dark: { light: '#6fddad', fill: 1, edge: 1 },
		light: { light: '#149e69', fill: 0.28, edge: 0.7 }
	};

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Colour stops of a radial light: opaque in the middle, easing to clear at the rim. */
	function falloff(color: string, softness: number) {
		const soft = clamp(softness, 0, 1);
		const core = (1 - soft) ** 1.5 * 0.85;
		const stop = (alpha: number, at: number) =>
			`color-mix(in srgb, ${color} ${(alpha * 100).toFixed(2)}%, transparent) ${(at * 100).toFixed(2)}%`;
		const stops = [stop(1, 0)];
		for (let i = 0; i <= 14; i++) {
			const at = core + ((1 - core) * i) / 14;
			const g = (at - core) / (1 - core);
			const crisp = 1 - g * g * (3 - 2 * g);
			const glow = Math.exp(-4.6 * g * g) * (1 - g ** 6);
			stops.push(stop(crisp + (glow - crisp) * soft, at));
		}
		return stops.join(', ');
	}

	/** A circle around the point, or a beam poured down from the top edge to it. */
	function light(shape: SpotlightShape, size: number, x: number, y: number, stops: string) {
		if (shape === 'beam') {
			const reach = Math.max(size * 0.6, y + size * 0.55);
			return `radial-gradient(${(size * 0.55).toFixed(1)}px ${reach.toFixed(1)}px at ${x.toFixed(1)}px 0px, ${stops})`;
		}
		return `radial-gradient(circle ${size.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px, ${stops})`;
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
		children?: Snippet;
		/** Any CSS colour, its alpha is respected. Brand green when left out. */
		spotlightColor?: string;
		/** Brightness of the light on the surface, 0 to 1. */
		intensity?: number;
		/** Radius of the light, in px. */
		spotlightSize?: number;
		/** 0 gives a crisp disc, 1 a glow that fades from the centre. */
		softness?: number;
		shape?: SpotlightShape;
		/** How much the card edge catches the light, 0 to 1. */
		borderGlow?: number;
		/** Distance outside the card, in px, at which the light starts to reach it; 0 lights it only while hovered. */
		proximity?: number;
		/** How far the light trails the pointer; 0 sticks to it. */
		smoothing?: number;
		/** Drift slowly across the card while nothing points at it. */
		ambient?: boolean;
		/** Swell and brighten while pressed. */
		flare?: boolean;
		/** Film grain inside the light, 0 to 1. */
		grain?: number;
		theme?: 'dark' | 'light';
	}

	let {
		children,
		spotlightColor,
		intensity = 0.15,
		spotlightSize = 240,
		softness = 0.7,
		shape = 'circle',
		borderGlow = 0.6,
		proximity = 80,
		smoothing = 0.3,
		ambient = false,
		flare = true,
		grain = 0,
		theme = 'dark',
		class: className,
		...rest
	}: Props = $props();

	let root: HTMLDivElement;
	let glow: HTMLSpanElement;
	let noise: HTMLSpanElement;
	let rim: HTMLSpanElement;

	const tone = $derived(tones[theme] ?? tones.dark);
	const look = $derived.by(() => {
		const color = spotlightColor ?? tone.light;
		return {
			shape: shape === 'beam' ? shape : 'circle',
			fill: falloff(color, softness),
			edge: falloff(color, 1),
			size: Math.max(20, spotlightSize),
			intensity: clamp(intensity, 0, 1) * tone.fill,
			borderGlow: clamp(borderGlow, 0, 1) * tone.edge,
			proximity: Math.max(0, proximity),
			smoothing: clamp(smoothing, 0, 1),
			ambient,
			flare,
			grain: clamp(grain, 0, 1)
		};
	});

	let wake = () => {};

	// a changed option repaints even when nothing is moving
	$effect(() => {
		void look;
		wake();
	});

	$effect(() => {
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		// where the light is, how present it is, and the press flare, all eased toward their targets
		const lamp = { x: 0, y: 0, presence: 0, flare: 0, drift: Math.random() * 60 };
		const pointer = { x: 0, y: 0, active: false, pressed: false };
		const painted = { fill: '', rim: '', grain: '' };
		let focused: Element | null = null;
		let visible = true;
		let frame = 0;
		let last = 0;

		function paint() {
			const o = look;
			const size = o.size * (1 + 0.2 * lamp.flare);
			const boost = 1 + 0.7 * lamp.flare;
			const fill = light(o.shape, size, lamp.x, lamp.y, o.fill);
			const edge = light(o.shape, size * 0.6, lamp.x, o.shape === 'beam' ? 0 : lamp.y, o.edge);
			if (fill !== painted.fill) glow.style.background = painted.fill = fill;
			if (edge !== painted.rim) rim.style.background = painted.rim = edge;
			glow.style.opacity = String(Math.min(1, lamp.presence * o.intensity * boost));
			rim.style.opacity = String(Math.min(1, lamp.presence * o.borderGlow * boost));
			const mask = o.grain > 0 ? light(o.shape, size, lamp.x, lamp.y, '#000 0%, transparent 100%') : 'none';
			if (mask !== painted.grain) noise.style.maskImage = noise.style.webkitMaskImage = painted.grain = mask;
			noise.style.opacity = String(lamp.presence * o.grain);
		}

		function tick(now: number) {
			frame = 0;
			const o = look;
			const dt = clamp((now - last) / 1000, 0.001, 0.05);
			last = now;
			const box = root.getBoundingClientRect();
			let goalX = lamp.x;
			let goalY = lamp.y;
			let presence = 0;
			if (focused && root.contains(focused)) {
				const at = focused.getBoundingClientRect();
				goalX = at.left + at.width / 2 - box.left;
				goalY = at.top + at.height / 2 - box.top;
				presence = 1;
			} else if (pointer.active) {
				goalX = pointer.x - box.left;
				goalY = pointer.y - box.top;
				const gap = Math.hypot(
					Math.max(0, -goalX, goalX - box.width),
					Math.max(0, -goalY, goalY - box.height)
				);
				if (gap === 0) presence = 1;
				else if (o.proximity > 0) presence = Math.max(0, 1 - gap / o.proximity) ** 2;
			}
			if (presence < 0.6 && o.ambient && visible) {
				if (!still) lamp.drift += dt;
				const share = (0.6 - presence) / 0.6;
				goalX += (box.width * (0.5 + 0.34 * Math.sin(lamp.drift * 0.43)) - goalX) * share;
				goalY += (box.height * (0.5 + 0.3 * Math.sin(lamp.drift * 0.61 + 1.3)) - goalY) * share;
				presence = 0.6;
			}
			// a light that was off appears under the pointer instead of sliding in from the corner
			if (lamp.presence < 0.02 && presence > 0 && !o.ambient) [lamp.x, lamp.y] = [goalX, goalY];

			const follow = still || o.smoothing === 0 ? 1 : 1 - Math.exp(-dt / (0.015 + o.smoothing * 0.22));
			lamp.x += (goalX - lamp.x) * follow;
			lamp.y += (goalY - lamp.y) * follow;
			const fade = still ? 1 : 1 - Math.exp(-dt / (presence > lamp.presence ? 0.1 : 0.32));
			lamp.presence += (presence - lamp.presence) * fade;
			if (Math.abs(presence - lamp.presence) < 0.002) lamp.presence = presence;
			const press = pointer.pressed && o.flare && !still ? 1 : 0;
			lamp.flare += (press - lamp.flare) * (1 - Math.exp(-dt / (press ? 0.05 : 0.28)));
			if (Math.abs(press - lamp.flare) < 0.002) lamp.flare = press;
			paint();

			const moving = Math.abs(goalX - lamp.x) > 0.1 || Math.abs(goalY - lamp.y) > 0.1;
			const settled = !moving && lamp.presence === presence && lamp.flare === press;
			if (!settled || (o.ambient && visible && !still)) frame = requestAnimationFrame(tick);
		}

		wake = () => {
			if (frame) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};

		const onMove = (event: PointerEvent) => {
			Object.assign(pointer, { x: event.clientX, y: event.clientY, active: true });
			if (lamp.presence > 0 || look.proximity > 0 || root.contains(event.target as Node | null)) wake();
		};
		// a pointer that left the window is gone; one moving between elements is not
		const onOut = (event: PointerEvent) => {
			if (event.relatedTarget) return;
			pointer.active = false;
			wake();
		};
		const onDown = (event: PointerEvent) => {
			Object.assign(pointer, { x: event.clientX, y: event.clientY, active: true, pressed: true });
			wake();
		};
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.active = false;
			if (!pointer.pressed && event.pointerType === 'mouse') return;
			pointer.pressed = false;
			wake();
		};
		const onFocusIn = (event: FocusEvent) => {
			if (!(event.target instanceof Element) || !event.target.matches(':focus-visible')) return;
			focused = event.target;
			wake();
		};
		const onFocusOut = (event: FocusEvent) => {
			if (root.contains(event.relatedTarget as Node | null)) return;
			focused = null;
			wake();
		};
		// the card moves under a still pointer when the page scrolls
		const onScroll = () => (pointer.active || lamp.presence > 0) && wake();

		const observer = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) wake();
		});
		observer.observe(root);
		addEventListener('pointermove', onMove);
		addEventListener('pointerup', onUp);
		addEventListener('pointercancel', onUp);
		addEventListener('scroll', onScroll, { capture: true, passive: true });
		document.addEventListener('pointerout', onOut);
		root.addEventListener('pointerdown', onDown);
		root.addEventListener('focusin', onFocusIn);
		root.addEventListener('focusout', onFocusOut);
		wake();

		return () => {
			wake = () => {};
			cancelAnimationFrame(frame);
			observer.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			removeEventListener('scroll', onScroll, { capture: true });
			document.removeEventListener('pointerout', onOut);
			root.removeEventListener('pointerdown', onDown);
			root.removeEventListener('focusin', onFocusIn);
			root.removeEventListener('focusout', onFocusOut);
		};
	});
</script>

<div bind:this={root} class={['spotlight-card', className]} data-theme={theme} {...rest}>
	<span bind:this={glow} class="light" aria-hidden="true"></span>
	<span bind:this={noise} class="grain" aria-hidden="true"></span>
	{@render children?.()}
	<span class="rim" aria-hidden="true"></span>
	<span bind:this={rim} class="rim edge" aria-hidden="true"></span>
</div>

<style>
	.spotlight-card {
		--sc-surface: #101010;
		--sc-border: rgb(255 255 255 / 0.08);
		--sc-shadow: 0 24px 48px -24px rgb(0 0 0 / 0.6);
		position: relative;
		isolation: isolate;
		overflow: hidden;
		padding: 32px;
		border-radius: var(--nu-radius-control, 4px);
		background-color: var(--spotlight-card-surface, var(--sc-surface));
		box-shadow: var(--sc-shadow);
	}
	.spotlight-card[data-theme='light'] {
		--sc-surface: var(--nu-canvas, #ffffff);
		--sc-border: var(--nu-line, rgb(10 10 10 / 0.08));
		--sc-shadow:
			0 1px 2px rgb(10 10 10 / 0.04),
			0 18px 40px -20px rgb(10 10 10 / 0.16);
	}
	.light,
	.grain {
		position: absolute;
		inset: 0;
		z-index: -1;
		border-radius: inherit;
		opacity: 0;
		pointer-events: none;
	}
	.grain {
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
		background-size: 160px 160px;
		mix-blend-mode: overlay;
	}
	/* a 1px ring: the padding box minus the content box */
	.rim {
		position: absolute;
		inset: 0;
		z-index: 1;
		padding: 1px;
		border-radius: inherit;
		background: var(--spotlight-card-border, var(--sc-border));
		pointer-events: none;
		-webkit-mask:
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		-webkit-mask-composite: xor;
		mask:
			linear-gradient(#000 0 0) content-box exclude,
			linear-gradient(#000 0 0);
	}
	.edge {
		background: none;
		opacity: 0;
	}
</style>
