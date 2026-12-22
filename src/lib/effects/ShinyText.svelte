<script module lang="ts">
	type Rgba = [number, number, number, number];
	type Phase = 'idle' | 'sweep' | 'wait' | 'follow';

	const eases = {
		linear: (t: number) => t,
		smooth: (t: number) => 0.5 - Math.cos(Math.PI * t) / 2,
		snappy: (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2)
	};
	// stops from the edge of a band (0) to its core (1)
	const falloff = [0, 0.2, 0.4, 0.6, 0.8, 1];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	let probe: CanvasRenderingContext2D | null = null;

	/** Any colour the canvas understands, as [r, g, b, a]. */
	function parse(value: string): Rgba | null {
		probe ??= document.createElement('canvas').getContext('2d');
		if (!probe) return null;
		probe.fillStyle = '#000000';
		probe.fillStyle = value;
		const resolved = String(probe.fillStyle);
		if (resolved.startsWith('#'))
			return [...[1, 3, 5].map((i) => parseInt(resolved.slice(i, i + 2), 16)), 1] as Rgba;
		const parts = resolved.match(/[\d.]+/g)?.map(Number);
		if (!parts || parts.length < 3) return null;
		return [parts[0], parts[1], parts[2], parts[3] ?? 1];
	}

	/** Mixes in linear light so the band does not go muddy midway. */
	function mix(from: Rgba, to: Rgba, amount: number) {
		const alpha = from[3] * (1 - amount) + to[3] * amount;
		if (alpha <= 0) return 'rgba(0, 0, 0, 0)';
		const channel = (i: number) =>
			from[3] === to[3]
				? Math.round(((from[i] / 255) ** 2.2 * (1 - amount) + (to[i] / 255) ** 2.2 * amount) ** (1 / 2.2) * 255)
				: Math.round((from[i] * from[3] * (1 - amount) + to[i] * to[3] * amount) / alpha);
		return `rgba(${channel(0)}, ${channel(1)}, ${channel(2)}, ${Math.round(alpha * 1000) / 1000})`;
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		text?: string;
		/** Rendered instead of text. */
		children?: Snippet;
		/** Text colour; any CSS colour but var(). */
		color?: string;
		/** Colour at the core of the sheen; any CSS colour but var(). */
		shineColor?: string;
		/** One sweep, in seconds. */
		speed?: number;
		/** Pause between sweeps, in seconds. */
		delay?: number;
		/** Angle of the sheen, in degrees. */
		angle?: number;
		/** Width of a band, as a percentage of the text box. */
		shineWidth?: number;
		/** 0 for a hard edge, 1 for a soft one. */
		softness?: number;
		/** Parallel bands, 1 to 3. */
		bands?: number;
		/** Blurred halo along the sheen, 0 to 1. */
		glow?: number;
		/** Side the sheen leaves from. */
		direction?: 'left' | 'right';
		easing?: 'smooth' | 'linear' | 'snappy';
		/** Sweep on a loop, on pointer enter, or once when scrolled into view. */
		trigger?: 'loop' | 'hover' | 'view';
		/** Sweep back and forth instead of always the same way. */
		yoyo?: boolean;
		/** The sheen follows the pointer over the text. */
		followPointer?: boolean;
		pauseOnHover?: boolean;
		disabled?: boolean;
		class?: string;
		style?: string;
	}

	let {
		text,
		children,
		color = '#737373',
		shineColor = '#19b378',
		speed = 2,
		delay = 0,
		angle = 120,
		shineWidth = 40,
		softness = 0.8,
		bands = 1,
		glow = 0,
		direction = 'left',
		easing = 'smooth',
		trigger = 'loop',
		yoyo = false,
		followPointer = false,
		pauseOnHover = false,
		disabled = false,
		class: className,
		style
	}: Props = $props();

	let root: HTMLSpanElement;
	let halo = $state<HTMLSpanElement>();
	let redraw: (() => void) | undefined;

	const s = $derived({
		color,
		shineColor,
		speed: Math.max(0.1, speed),
		delay: Math.max(0, delay),
		angle,
		width: clamp(shineWidth, 2, 200),
		softness: clamp(softness, 0, 1),
		bands: clamp(Math.round(bands), 1, 3),
		glow: clamp(glow, 0, 1),
		sign: direction === 'right' ? 1 : -1,
		ease: eases[easing] ?? eases.smooth,
		trigger: ['loop', 'hover', 'view'].includes(trigger) ? trigger : 'loop',
		yoyo,
		followPointer,
		pauseOnHover,
		disabled
	});

	$effect(() => untrack(start));

	// Svelte rewrites the style attribute on prop changes, which wipes the painted gradient
	$effect(() => {
		void [s, style, halo];
		redraw?.();
	});

	function start() {
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const state = {
			pos: null as number | null,
			velocity: 0,
			phase: 'idle' as Phase,
			from: 0,
			to: 0,
			start: 0,
			length: 1,
			resume: 0,
			back: false,
			inside: false,
			aim: 0,
			visible: true,
			seen: false
		};
		let colors = '';
		let base: Rgba | null = null;
		let shine: Rgba | null = null;
		let raf = 0;
		let timer = 0;
		let last = 0;
		let alive = true;

		// how far past the edge (in %) the whole sheen must travel to be out of sight
		const reach = () => s.width / 2 + (s.bands - 1) * s.width * 1.3 + 2;
		const entry = () => (s.sign > 0 ? -reach() : 100 + reach());
		const exit = () => (s.sign > 0 ? 100 + reach() : -reach());
		const nearest = () => (state.aim < 50 ? -reach() : 100 + reach());

		const gradient = (pos: number, fill: Rgba, light: Rgba) => {
			const half = s.width / 2;
			const core = half * (1 - s.softness);
			const fade = half - core;
			const stops: [number, number][] = [];
			for (let band = 0; band < s.bands; band++) {
				const center = pos - s.sign * band * s.width * 1.3;
				const strength = 1 - band * 0.28;
				for (const side of [-1, 1])
					for (const f of falloff)
						stops.push([center + side * (core + fade * (1 - f)), f * f * (3 - 2 * f) * strength]);
			}
			stops.sort((a, b) => a[0] - b[0]);
			const edge = mix(fill, light, 0);
			const list = stops.map(([at, amount]) => `${mix(fill, light, amount)} ${at.toFixed(2)}%`);
			return `linear-gradient(${s.angle}deg, ${edge} 0%, ${list.join(', ')}, ${edge} 100%)`;
		};

		const draw = () => {
			const key = `${s.color}|${s.shineColor}`;
			if (key !== colors) {
				colors = key;
				base = parse(s.color);
				shine = parse(s.shineColor);
			}
			if (!base || !shine || state.pos === null || s.disabled) {
				root.style.backgroundImage = `linear-gradient(${s.color}, ${s.color})`;
				if (halo) halo.style.backgroundImage = 'none';
				return;
			}
			root.style.backgroundImage = gradient(state.pos, base, shine);
			if (halo) {
				// the halo carries only the sheen, fading to transparent shine colour
				halo.style.backgroundImage = gradient(state.pos, [shine[0], shine[1], shine[2], 0], shine);
				halo.style.opacity = String(s.glow);
			}
		};

		const sweep = (from: number, to: number, now: number) => {
			const span = Math.abs(exit() - entry()) || 1;
			Object.assign(state, { phase: 'sweep', from, to, start: now });
			state.length = s.speed * 1000 * Math.max(0.15, Math.abs(to - from) / span);
		};

		const wake = () => {
			if (raf || !alive) return;
			clearTimeout(timer);
			timer = 0;
			last = performance.now();
			raf = requestAnimationFrame(tick);
		};
		const again = () => (raf = requestAnimationFrame(tick));

		function tick(now: number) {
			raf = 0;
			if (!alive) return;
			const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
			last = now;
			if (s.disabled) {
				state.pos = null;
				state.phase = 'idle';
				draw();
				return;
			}
			if (s.followPointer && state.inside) {
				// critically damped spring towards the pointer
				const stiffness = 220;
				state.pos ??= nearest();
				state.velocity +=
					((state.aim - state.pos) * stiffness - state.velocity * 2 * Math.sqrt(stiffness)) * dt;
				state.pos += state.velocity * dt;
				state.phase = 'follow';
				draw();
				again();
				return;
			}
			if (state.phase === 'follow') {
				state.velocity = 0;
				sweep(state.pos ?? nearest(), nearest(), now);
			}
			if (state.phase === 'sweep') {
				if (s.pauseOnHover && state.inside) {
					state.start += dt * 1000;
					again();
					return;
				}
				const t = clamp((now - state.start) / state.length, 0, 1);
				state.pos = state.from + (state.to - state.from) * s.ease(t);
				draw();
				if (t < 1) {
					again();
					return;
				}
				if (s.trigger !== 'loop' || reduce) {
					state.phase = 'idle';
					state.pos = null;
					draw();
					return;
				}
				state.phase = 'wait';
				state.resume = now + s.delay * 1000;
			}
			if (state.phase === 'wait') {
				if (!state.visible) return;
				if (now < state.resume) {
					clearTimeout(timer);
					timer = window.setTimeout(wake, state.resume - now);
					return;
				}
				if (s.yoyo) state.back = !state.back;
				sweep(state.back ? exit() : entry(), state.back ? entry() : exit(), now);
				again();
				return;
			}
			if (state.phase === 'idle' && s.trigger === 'loop' && !reduce && state.visible) {
				state.back = false;
				sweep(entry(), exit(), now);
				again();
			}
		}

		/** Pointer position along the sheen's axis, as a percentage of the text box. */
		const locate = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			const radians = (s.angle * Math.PI) / 180;
			const dx = Math.sin(radians);
			const dy = -Math.cos(radians);
			const length = Math.abs(rect.width * dx) + Math.abs(rect.height * dy) || 1;
			const along =
				(event.clientX - rect.left - rect.width / 2) * dx +
				(event.clientY - rect.top - rect.height / 2) * dy;
			return 50 + (along / length) * 100;
		};

		const onEnter = (event: PointerEvent) => {
			state.inside = true;
			state.aim = locate(event);
			if (s.disabled) return;
			if (s.followPointer) state.pos ??= nearest();
			else if (s.trigger === 'hover' && state.phase === 'idle' && !reduce)
				sweep(entry(), exit(), performance.now());
			wake();
		};
		const onMove = (event: PointerEvent) => {
			state.aim = locate(event);
			if (s.followPointer) wake();
		};
		const onLeave = () => {
			state.inside = false;
			wake();
		};

		const observer = new IntersectionObserver((entries) => {
			state.visible = entries.some((entry) => entry.isIntersecting);
			if (!state.visible) return;
			if (s.trigger === 'view' && !state.seen && !reduce && !s.disabled) {
				state.seen = true;
				sweep(entry(), exit(), performance.now());
			}
			wake();
		});
		observer.observe(root);
		root.addEventListener('pointerenter', onEnter);
		root.addEventListener('pointermove', onMove);
		root.addEventListener('pointerleave', onLeave);

		redraw = () => {
			if (s.disabled || (s.trigger !== 'loop' && state.phase === 'wait')) {
				state.pos = null;
				state.phase = 'idle';
			}
			draw();
			wake();
		};
		draw();
		wake();

		return () => {
			alive = false;
			redraw = undefined;
			cancelAnimationFrame(raf);
			clearTimeout(timer);
			observer.disconnect();
			root.removeEventListener('pointerenter', onEnter);
			root.removeEventListener('pointermove', onMove);
			root.removeEventListener('pointerleave', onLeave);
		};
	}
</script>

{#snippet content()}{#if children}{@render children()}{:else}{text}{/if}{/snippet}

<span
	bind:this={root}
	class={['shiny-text', className]}
	style:background-image="linear-gradient({color}, {color})"
	{style}
	>{@render content()}{#if glow > 0}<span bind:this={halo} class="halo" aria-hidden="true"
			>{@render content()}</span
		>{/if}</span
>

<style>
	.shiny-text,
	.halo {
		background-repeat: no-repeat;
		background-size: 100% 100%;
		background-clip: text;
		-webkit-background-clip: text;
	}
	.shiny-text {
		position: relative;
		display: inline-block;
		-webkit-text-fill-color: transparent;
	}
	.halo {
		position: absolute;
		inset: 0;
		filter: blur(0.14em);
		pointer-events: none;
		user-select: none;
	}
</style>
