<script module lang="ts">
	export type GlitchMode = 'slices' | 'rgb' | 'scan' | 'noise';
	export type GlitchTrigger = 'always' | 'hover' | 'click';

	/** A short random tear that overrides the steady motion for a few steps. */
	interface Tear {
		until: number;
		aTop: number;
		aHeight: number;
		bTop: number;
		bHeight: number;
		ax: number;
		bx: number;
		ay: number;
		by: number;
		skew: number;
		fresh: boolean;
	}

	const modes: GlitchMode[] = ['slices', 'rgb', 'scan', 'noise'];
	const glyphs = '#%&@$?<>/\\=+*~^!';
	// [top, bottom] insets in %, swept back and forth in the slices mode
	const sweep: [number, number][] = [
		[20, 50], [10, 60], [15, 55], [25, 35], [30, 40], [40, 20], [10, 60],
		[15, 55], [25, 35], [30, 40], [20, 50], [10, 60], [15, 55], [25, 35],
		[30, 40], [40, 20], [20, 50], [10, 60], [15, 55], [25, 35], [30, 40]
	];
	const resting: Record<string, string> = {
		'a-top': '0%',
		'a-bottom': '100%',
		'b-top': '0%',
		'b-bottom': '100%',
		'a-x': '0px',
		'a-y': '0px',
		'b-x': '0px',
		'b-y': '0px',
		'a-shadow': 'none',
		'b-shadow': 'none',
		skew: '0deg',
		alpha: '1',
		split: '0'
	};

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function sweepAt(u: number): [number, number] {
		const x = clamp(u, 0, 1) * (sweep.length - 1);
		const i = Math.min(sweep.length - 2, Math.floor(x));
		const f = x - i;
		const [[t0, b0], [t1, b1]] = [sweep[i], sweep[i + 1]];
		return [t0 + (t1 - t0) * f, b0 + (b1 - b0) * f];
	}

	/** 1 to 0 and back, once per period. */
	function pingPong(time: number, period: number) {
		const p = (time / period) % 2;
		return p < 1 ? 1 - p : p - 1;
	}

	/** Insets that would cross over collapse to an empty band. */
	function fit([top, bottom]: [number, number]): [number, number] {
		const t = clamp(top, 0, 100);
		const b = clamp(bottom, 0, 100);
		return t + b >= 100 ? [0, 100] : [t, b];
	}

	function tearAt(now: number, ms: number): Tear {
		const r = Math.random;
		const sign = () => (r() < 0.5 ? -1 : 1);
		return {
			until: now + ms * (1 + Math.floor(r() * 3)),
			aTop: r() * 80,
			aHeight: 5 + r() * 22,
			bTop: r() * 85,
			bHeight: 3 + r() * 14,
			ax: sign() * (1.3 + r() * 1.5),
			bx: sign() * (1.1 + r() * 1.2),
			ay: (r() - 0.5) * 0.5,
			by: (r() - 0.5) * 0.5,
			skew: sign() * (0.4 + r() * 0.6),
			fresh: true
		};
	}

	/** Time between glitch steps, in ms. */
	const stepLength = (speed: number) => 70 * Math.sqrt(Math.max(0.05, speed) / 0.5);
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		text: string;
		/** Length of a glitch cycle; higher is slower. */
		speed?: number;
		/** Tint the torn slices with shadowColors. */
		enableShadows?: boolean;
		/** Glitch only while hovered, like trigger="hover". */
		enableOnHover?: boolean;
		/** How far the slices tear sideways, in px. */
		offset?: number;
		shadowColors?: [string, string];
		mode?: GlitchMode;
		/** 0 to 1. */
		intensity?: number;
		/** Slant of a tear, in degrees. */
		skew?: number;
		/** Dip the opacity now and then. */
		flicker?: boolean;
		trigger?: GlitchTrigger;
		/** Length of a click burst, in seconds. */
		burstDuration?: number;
		color?: string;
		/** A number is in px. */
		fontSize?: number | string;
		fontWeight?: number | string;
		class?: string;
	}

	let {
		text,
		speed = 0.5,
		enableShadows = true,
		enableOnHover = false,
		offset = 10,
		shadowColors = ['#19b378', '#7c4dfc'],
		mode = 'slices',
		intensity = 0.5,
		skew = 0,
		flicker = false,
		trigger = 'always',
		burstDuration = 0.6,
		color,
		fontSize,
		fontWeight,
		class: className
	}: Props = $props();

	let root: HTMLDivElement;
	let face: HTMLSpanElement;

	const active = $derived(modes.includes(mode) ? mode : 'slices');
	const when = $derived<GlitchTrigger>(
		trigger === 'hover' || trigger === 'click' ? trigger : enableOnHover ? 'hover' : 'always'
	);
	const chars = $derived(active === 'noise' ? Array.from(text) : null);
	const layer = $derived(active === 'rgb' ? 'split' : active === 'noise' ? 'hidden' : 'band');

	$effect(() => {
		const options = { mode: active, when, count: chars?.length ?? 0 };
		return untrack(() => run(options.mode, options.when, options.count));
	});

	function run(glitch: GlitchMode, when: GlitchTrigger, count: number) {
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const cells = [...face.children].slice(0, count) as HTMLElement[];
		const written = new Map<string, string>();
		// cell index -> when its stand-in glyph goes back to the letter
		const swapped = new Map<number, number>();
		let frame = 0;
		let last = 0;
		let clock = 0;
		let visible = true;
		let hovering = false;
		let burstStart = 0;
		let burstEnd = 0;
		let nextStep = 0;
		let tear: Tear | null = null;
		let alpha = 1;
		let jitter = [1, 1, 0, 0];

		const paint = (vars: Record<string, string>) => {
			for (const [name, value] of Object.entries(vars)) {
				if (written.get(name) === value) continue;
				written.set(name, value);
				root.style.setProperty(`--glitch-${name}`, value);
			}
		};

		const settle = () => {
			paint(resting);
			swapped.forEach((_, i) => cells[i].removeAttribute('data-glyph'));
			swapped.clear();
			tear = null;
		};

		const running = (now: number) =>
			!reduce && visible && (when === 'always' || (when === 'hover' && hovering) || now < burstEnd);

		const swap = (i: number, now: number, ms: number) => {
			const cell = cells[i];
			if (!cell || cell.textContent === ' ') return;
			cell.setAttribute('data-glyph', glyphs[Math.floor(Math.random() * glyphs.length)]);
			cell.style.setProperty('--glitch-glyph', enableShadows ? shadowColors[i % 2] : 'currentColor');
			swapped.set(i, now + ms * (1 + Math.floor(Math.random() * 3)));
		};

		const step = (now: number, power: number) => {
			const ms = stepLength(speed);
			if (tear && now >= tear.until) tear = null;
			if (!tear && Math.random() < power * power * 0.35) tear = tearAt(now, ms);
			jitter = [0.6 + Math.random() * 0.8, 0.6 + Math.random() * 0.8, Math.random() * 2 - 1, Math.random() * 2 - 1];
			alpha = flicker && Math.random() < 0.04 + 0.16 * power ? 0.45 + Math.random() * 0.35 : 1;

			if (cells.length) {
				swapped.forEach((until, i) => {
					if (now < until) return;
					cells[i].removeAttribute('data-glyph');
					swapped.delete(i);
				});
				const chance = 0.01 + 0.16 * power * power;
				cells.forEach((_, i) => {
					if (Math.random() < (swapped.has(i) ? 0.35 : chance)) swap(i, now, ms);
				});
				// a fresh tear scrambles a short run of letters at once
				if (tear?.fresh) {
					const start = Math.floor(Math.random() * cells.length);
					const run = 2 + Math.floor(Math.random() * 3);
					for (let k = 0; k < run; k++) swap((start + k) % cells.length, now, ms);
				}
			}
			if (tear) tear.fresh = false;
			nextStep = now + ms * (0.7 + Math.random() * 0.6);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!running(now)) {
				settle();
				last = 0;
				return;
			}
			const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
			last = now;
			clock += dt;

			const burstLeft =
				now < burstEnd ? 1 - ((now - burstStart) / Math.max(1, burstEnd - burstStart)) * 0.55 : 0;
			const power = Math.max(clamp(intensity, 0, 1), burstLeft);
			if (now >= nextStep) step(now, power);

			const live = tear && now < tear.until ? tear : null;
			const scale = 0.4 + 1.2 * power;
			const off = Math.max(0, offset);
			const pace = Math.max(0.05, speed);
			let a: [number, number] = [0, 100];
			let b: [number, number] = [0, 100];
			let [ax, ay, bx, by, split] = [0, 0, 0, 0, 0];

			if (glitch === 'slices') {
				a = sweepAt(pingPong(clock, 3 * pace));
				b = sweepAt(pingPong(clock, 2 * pace));
				ax = off * scale;
				bx = -off * scale;
				if (live) {
					a = [live.aTop, 100 - live.aTop - live.aHeight];
					b = [live.bTop, 100 - live.bTop - live.bHeight];
					ax = off * scale * live.ax;
					bx = off * scale * live.bx;
					ay = off * live.ay;
					by = off * live.by;
				}
			} else if (glitch === 'rgb') {
				const spread = off * (0.22 + 0.45 * power);
				ax = spread * jitter[0];
				bx = -spread * jitter[1];
				ay = off * 0.06 * jitter[2];
				by = off * 0.06 * jitter[3];
				if (live) {
					ax = off * scale * Math.abs(live.ax);
					bx = -off * scale * Math.abs(live.bx);
					ay = off * live.ay;
					by = off * live.by;
				}
				split = enableShadows ? 0.9 : 0.4;
			} else if (glitch === 'scan') {
				// a bright band rolls down the text, then rests longer the lower the power
				const pass = 2.4 * pace;
				const cycle = pass * (1 + (1 - power) * 1.2);
				const local = clock % cycle;
				const height = 9 + 9 * power;
				if (local < pass) {
					const heading = Math.floor(clock / cycle) % 2 ? -1 : 1;
					const center = -height + (local / pass) * (100 + 2 * height);
					const trail = center - height * 1.5;
					const thin = height * 0.35;
					a = [center - height / 2, 100 - (center + height / 2)];
					b = [trail - thin / 2, 100 - (trail + thin / 2)];
					ax = off * scale * 1.5 * heading * (0.75 + 0.25 * Math.sin(clock * 23));
					bx = -ax * 0.5;
				}
				if (live) {
					b = [live.bTop, 100 - live.bTop - live.bHeight];
					bx = off * scale * live.bx * 1.4;
				}
			}

			a = fit(a);
			b = fit(b);
			const shadows = enableShadows && glitch !== 'rgb';
			const px = (value: number) => `${value.toFixed(2)}px`;
			paint({
				'a-top': `${a[0].toFixed(2)}%`,
				'a-bottom': `${a[1].toFixed(2)}%`,
				'b-top': `${b[0].toFixed(2)}%`,
				'b-bottom': `${b[1].toFixed(2)}%`,
				'a-x': px(ax),
				'a-y': px(ay),
				'b-x': px(bx),
				'b-y': px(by),
				'a-shadow': shadows ? `${px(-ax / 2)} 0 ${shadowColors[0]}` : 'none',
				'b-shadow': shadows ? `${px(-bx / 2)} 0 ${shadowColors[1]}` : 'none',
				skew: `${(live ? skew * live.skew : 0).toFixed(2)}deg`,
				alpha: alpha.toFixed(2),
				split: String(split)
			});
			frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (frame || !running(performance.now())) return;
			last = 0;
			frame = requestAnimationFrame(tick);
		};
		const enter = () => {
			hovering = true;
			wake();
		};
		const leave = () => (hovering = false);
		const burst = () => {
			const now = performance.now();
			burstStart = now;
			burstEnd = now + Math.max(0.1, burstDuration) * 1000;
			tear = tearAt(now, stepLength(speed));
			nextStep = now;
			wake();
		};

		if (when === 'hover') {
			root.addEventListener('pointerenter', enter);
			root.addEventListener('pointerleave', leave);
		}
		if (when === 'click') root.addEventListener('click', burst);
		const observer = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			if (visible) wake();
		});
		observer.observe(root);
		wake();

		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			root.removeEventListener('pointerenter', enter);
			root.removeEventListener('pointerleave', leave);
			root.removeEventListener('click', burst);
			settle();
		};
	}
</script>

<!-- the tags touch on purpose: whitespace between them would shift the overlaid slices -->
<div
	bind:this={root}
	class={['glitch', className]}
	data-layer={layer}
	style:color
	style:font-size={typeof fontSize === 'number' ? `${fontSize}px` : fontSize}
	style:font-weight={fontWeight}
	style:--glitch-color-a={enableShadows ? shadowColors[0] : 'currentColor'}
	style:--glitch-color-b={enableShadows ? shadowColors[1] : 'currentColor'}
	><span bind:this={face} class="face" aria-hidden={chars ? 'true' : undefined}
		>{#if chars}{#each chars as char, i (i)}<span class="char">{char}</span>{/each}{:else}{text}{/if}</span
	>{#if chars}<span class="sr-only">{text}</span>{/if}<span class="slice b" aria-hidden="true"
		>{text}</span
	><span class="slice a" aria-hidden="true">{text}</span></div
>

<style>
	.glitch {
		/* each band shows everything except the strip between its insets */
		--glitch-mask-a: linear-gradient(
			#000 var(--glitch-a-top, 0%),
			transparent var(--glitch-a-top, 0%),
			transparent calc(100% - var(--glitch-a-bottom, 100%)),
			#000 calc(100% - var(--glitch-a-bottom, 100%))
		);
		--glitch-mask-b: linear-gradient(
			#000 var(--glitch-b-top, 0%),
			transparent var(--glitch-b-top, 0%),
			transparent calc(100% - var(--glitch-b-bottom, 100%)),
			#000 calc(100% - var(--glitch-b-bottom, 100%))
		);
		position: relative;
		margin-inline: auto;
		font-size: clamp(2rem, 10vw, 8rem);
		font-weight: 900;
		white-space: nowrap;
		cursor: pointer;
		user-select: none;
	}
	.face {
		display: block;
		opacity: var(--glitch-alpha, 1);
		transform: skewX(var(--glitch-skew, 0deg));
		transform-origin: 0 50%;
	}
	[data-layer='band'] .face,
	[data-layer='hidden'] .face {
		-webkit-mask-image: var(--glitch-mask-a), var(--glitch-mask-b);
		-webkit-mask-composite: source-in;
		mask-image: var(--glitch-mask-a), var(--glitch-mask-b);
		mask-composite: intersect;
	}
	[data-layer='split'] .face {
		position: relative;
		z-index: 1;
	}
	.char {
		position: relative;
	}
	.char:global([data-glyph]) {
		visibility: hidden;
	}
	.char:global([data-glyph])::after {
		content: attr(data-glyph);
		position: absolute;
		top: 0;
		right: 0;
		left: 0;
		overflow: hidden;
		color: var(--glitch-glyph, currentColor);
		text-align: center;
		visibility: visible;
	}
	.slice {
		position: absolute;
		top: 0;
		left: 0;
		overflow: hidden;
		opacity: var(--glitch-alpha, 1);
		transform-origin: 0 50%;
		pointer-events: none;
	}
	.a {
		transform: translate3d(var(--glitch-a-x, 0px), var(--glitch-a-y, 0px), 0) skewX(var(--glitch-skew, 0deg));
	}
	.b {
		transform: translate3d(var(--glitch-b-x, 0px), var(--glitch-b-y, 0px), 0) skewX(var(--glitch-skew, 0deg));
	}
	[data-layer='band'] .a {
		clip-path: inset(var(--glitch-a-top, 0%) 0 var(--glitch-a-bottom, 100%) 0);
		text-shadow: var(--glitch-a-shadow, none);
	}
	[data-layer='band'] .b {
		-webkit-mask-image: var(--glitch-mask-a);
		mask-image: var(--glitch-mask-a);
		clip-path: inset(var(--glitch-b-top, 0%) 0 var(--glitch-b-bottom, 100%) 0);
		text-shadow: var(--glitch-b-shadow, none);
	}
	[data-layer='split'] .a {
		color: var(--glitch-color-a, currentColor);
		opacity: calc(var(--glitch-alpha, 1) * var(--glitch-split, 0));
	}
	[data-layer='split'] .b {
		color: var(--glitch-color-b, currentColor);
		opacity: calc(var(--glitch-alpha, 1) * var(--glitch-split, 0));
	}
	[data-layer='hidden'] .slice {
		display: none;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
