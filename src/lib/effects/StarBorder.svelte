<script module lang="ts">
	export type StarBorderTheme = 'dark' | 'light';
	export type StarBorderHover = 'lap' | 'brighten' | 'reveal' | 'none';

	type Rgb = [number, number, number];
	/** A straight side, or a quarter circle when angle is set. */
	type Segment = { length: number; x: number; y: number; dx: number; dy: number; angle: number | null };
	type Outline = { r: number; segments: Segment[]; total: number };
	type Spot = { x: number; y: number; nx: number; ny: number };
	type Mote = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; seed: number };

	const themes: Record<StarBorderTheme, { surface: string; text: string; track: string; star: string }> = {
		dark: {
			surface: 'var(--nu-ink, #0a0a0a)',
			text: 'var(--nu-canvas, #ffffff)',
			track: 'rgb(255 255 255 / 0.1)',
			star: '#6fddad'
		},
		light: {
			surface: 'var(--nu-canvas, #ffffff)',
			text: 'var(--nu-ink, #0a0a0a)',
			track: 'rgb(10 10 10 / 0.12)',
			star: '#19b378'
		}
	};
	const hovers: StarBorderHover[] = ['lap', 'brighten', 'reveal', 'none'];
	/** Room around the element for the glow, in px. */
	const bleed = 48;
	/** Length of the extra lap on hover, in seconds. */
	const lapTime = 0.9;
	const TAU = Math.PI * 2;
	const white: Rgb = [255, 255, 255];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const wrap = (value: number, total: number) => ((value % total) + total) % total;
	const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);
	const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
		a[0] + (b[0] - a[0]) * t,
		a[1] + (b[1] - a[1]) * t,
		a[2] + (b[2] - a[2]) * t
	];
	const rgba = ([r, g, b]: Rgb, alpha: number) =>
		`rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${clamp(alpha, 0, 1).toFixed(3)})`;

	let probe: CanvasRenderingContext2D | null = null;
	/** Any CSS colour as [r, g, b], normalised by a canvas. */
	function toRgb(color: string): Rgb {
		probe ??= document.createElement('canvas').getContext('2d');
		if (!probe) return white;
		probe.fillStyle = '#000000';
		probe.fillStyle = color;
		const value = String(probe.fillStyle);
		if (value.startsWith('#')) {
			const hex = parseInt(value.slice(1, 7), 16);
			return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
		}
		const [r = 255, g = 255, b = 255] = value.match(/[\d.]+/g)?.map(Number) ?? [];
		return [r, g, b];
	}

	/** The rounded rectangle as eight segments, clockwise from the top left. */
	function outline(width: number, height: number, radius: number): Outline {
		const r = Math.max(0, Math.min(radius, width / 2, height / 2));
		const arc = (Math.PI * r) / 2;
		const across = Math.max(0, width - 2 * r);
		const down = Math.max(0, height - 2 * r);
		const segments: Segment[] = [
			{ length: across, x: r, y: 0, dx: 1, dy: 0, angle: null },
			{ length: arc, x: width - r, y: r, dx: 0, dy: 0, angle: -Math.PI / 2 },
			{ length: down, x: width, y: r, dx: 0, dy: 1, angle: null },
			{ length: arc, x: width - r, y: height - r, dx: 0, dy: 0, angle: 0 },
			{ length: across, x: width - r, y: height, dx: -1, dy: 0, angle: null },
			{ length: arc, x: r, y: height - r, dx: 0, dy: 0, angle: Math.PI / 2 },
			{ length: down, x: 0, y: height - r, dx: 0, dy: -1, angle: null },
			{ length: arc, x: r, y: r, dx: 0, dy: 0, angle: Math.PI }
		];
		const total = segments.reduce((sum, segment) => sum + segment.length, 0);
		return { r, segments, total: Math.max(1, total) };
	}

	/** Writes the point at a distance along the outline, and its outward normal, into spot. */
	function pointAt(shape: Outline, distance: number, spot: Spot) {
		let s = wrap(distance, shape.total);
		for (const segment of shape.segments) {
			if (segment.length > 0 && s <= segment.length) {
				if (segment.angle === null) {
					spot.x = segment.x + segment.dx * s;
					spot.y = segment.y + segment.dy * s;
					spot.nx = segment.dy;
					spot.ny = -segment.dx;
				} else {
					const angle = segment.angle + s / shape.r;
					spot.nx = Math.cos(angle);
					spot.ny = Math.sin(angle);
					spot.x = segment.x + spot.nx * shape.r;
					spot.y = segment.y + spot.ny * shape.r;
				}
				return spot;
			}
			s -= segment.length;
		}
		return spot;
	}

	/** Distance along the outline of the point nearest to (px, py). */
	function nearest(shape: Outline, px: number, py: number) {
		let best = Infinity;
		let found = 0;
		let offset = 0;
		for (const segment of shape.segments) {
			if (segment.length > 0) {
				let s: number;
				let x: number;
				let y: number;
				if (segment.angle === null) {
					s = clamp((px - segment.x) * segment.dx + (py - segment.y) * segment.dy, 0, segment.length);
					x = segment.x + segment.dx * s;
					y = segment.y + segment.dy * s;
				} else {
					let angle = wrap(Math.atan2(py - segment.y, px - segment.x) - segment.angle, TAU);
					if (angle > Math.PI / 2) angle = angle > Math.PI * 1.25 ? 0 : Math.PI / 2;
					s = angle * shape.r;
					x = segment.x + Math.cos(segment.angle + angle) * shape.r;
					y = segment.y + Math.sin(segment.angle + angle) * shape.r;
				}
				const distance = (px - x) ** 2 + (py - y) ** 2;
				if (distance < best) [best, found] = [distance, offset + s];
			}
			offset += segment.length;
		}
		return found;
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLElement>, 'color'> {
		/** The element to render, a button by default. */
		as?: string;
		children?: Snippet;
		/** Colour of the star; follows the theme when left out. */
		color?: string;
		/** Colour the trail fades into; the star colour when left out. */
		trailColor?: string;
		/** Seconds per lap. */
		duration?: number;
		/** Width of the border and trail, in px. */
		thickness?: number;
		/** Corner radius, in px. */
		radius?: number;
		/** Length of the trail as a share of the lap, 0 to 1. */
		trailLength?: number;
		/** Stars spaced evenly round the border, 1 to 6. */
		stars?: number;
		/** Glow around the star, 0 to 1. */
		glow?: number;
		/** A twinkling star head that sheds stardust. */
		sparkle?: boolean;
		direction?: 'clockwise' | 'counterclockwise';
		/** On hover or focus: run an extra lap, glow brighter, appear only then, or nothing. */
		hover?: StarBorderHover;
		/** A press sends light both ways round from that point. */
		clickPulse?: boolean;
		theme?: StarBorderTheme;
		backgroundColor?: string;
		textColor?: string;
		/** Colour of the faint border track. */
		borderColor?: string;
		[key: string]: unknown;
	}

	let {
		as = 'button',
		children,
		class: className,
		style,
		color,
		trailColor,
		duration = 4,
		thickness = 1,
		radius = 12,
		trailLength = 0.3,
		stars = 1,
		glow = 0.6,
		sparkle = false,
		direction = 'clockwise',
		hover = 'lap',
		clickPulse = true,
		theme = 'dark',
		backgroundColor,
		textColor,
		borderColor,
		...rest
	}: Props = $props();

	// state so the loop restarts when `as` swaps the element
	let root = $state<HTMLElement>();
	let canvas = $state<HTMLCanvasElement>();
	let wake: (() => void) | undefined;

	const palette = $derived(themes[theme] ?? themes.dark);
	const look = $derived({
		light: theme === 'light',
		color: color ?? palette.star,
		trailColor: trailColor ?? color ?? palette.star,
		duration: Math.max(0.3, duration),
		thickness: Math.max(0.5, thickness),
		radius: Math.max(0, radius),
		trailLength: clamp(trailLength, 0, 1),
		stars: clamp(Math.round(stars), 1, 6),
		glow: clamp(glow, 0, 1),
		sparkle,
		sign: direction === 'counterclockwise' ? -1 : 1,
		hover: hovers.includes(hover) ? hover : 'lap',
		clickPulse
	});
	type Look = typeof look;

	$effect(() => {
		const node = root;
		const ctx = canvas?.getContext('2d');
		if (!node || !canvas || !ctx) return;
		const surface = canvas;

		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const spot: Spot = { x: 0, y: 0, nx: 0, ny: -1 };
		const box = { width: 0, height: 0, dpr: 1, stale: true };
		const run = {
			phase: 0,
			velocity: 0,
			motion: 0,
			lap: -1,
			time: 0,
			reveal: 0,
			boost: 0,
			flash: 0,
			emit: 0,
			hovered: false,
			focused: false,
			visible: true
		};
		const pulses: { origin: number; age: number }[] = [];
		const dust: Mote[] = [];
		const tones = { key: '', head: white, tail: white };
		let frame = 0;
		let last = performance.now();
		let alive = true;

		const measure = () => {
			box.width = node.offsetWidth;
			box.height = node.offsetHeight;
			box.dpr = Math.min(devicePixelRatio || 1, 2);
			surface.width = Math.max(1, Math.round((box.width + bleed * 2) * box.dpr));
			surface.height = Math.max(1, Math.round((box.height + bleed * 2) * box.dpr));
		};

		const local = (event: MouseEvent): [number, number] => {
			const rect = node.getBoundingClientRect();
			const sx = rect.width ? box.width / rect.width : 1;
			const sy = rect.height ? box.height / rect.height : 1;
			return [(event.clientX - rect.left) * sx, (event.clientY - rect.top) * sy];
		};

		// the path runs down the middle of the border line
		const shapeOf = (s: Look) =>
			outline(
				Math.max(1, box.width - s.thickness),
				Math.max(1, box.height - s.thickness),
				s.radius - s.thickness / 2
			);

		const line = (x1: number, y1: number, x2: number, y2: number, width: number, paint: string | CanvasGradient) => {
			ctx.lineWidth = width;
			ctx.strokeStyle = paint;
			ctx.beginPath();
			ctx.moveTo(x1, y1);
			ctx.lineTo(x2, y2);
			ctx.stroke();
		};

		const trail = (s: Look, shape: Outline, head: number, length: number, sign: number, strength: number, capped = true) => {
			if (length < 0.5 || strength <= 0) return;
			const steps = clamp(Math.ceil(length / 2), 2, 90);
			pointAt(shape, head, spot);
			let [px, py] = [spot.x, spot.y];
			for (let i = 1; i <= steps; i++) {
				pointAt(shape, head - sign * length * (i / steps), spot);
				const u = 1 - (i - 0.5) / steps;
				const fade = u * u * strength;
				let tone = mix(tones.tail, tones.head, u);
				if (!s.light) tone = mix(tone, white, u ** 6 * 0.65);
				ctx.lineCap = capped && i === 1 ? 'round' : 'butt';
				line(px, py, spot.x, spot.y, 2 + 6 * s.glow, rgba(tone, fade * (s.light ? 0.1 : 0.2) * s.glow));
				line(px, py, spot.x, spot.y, s.thickness, rgba(tone, fade));
				[px, py] = [spot.x, spot.y];
			}
		};

		const star = (s: Look, x: number, y: number, strength: number, twinkle: number) => {
			if (strength <= 0) return;
			const tone = tones.head;
			const reach = (12 + 40 * s.glow) * (s.light ? 0.6 : 1);
			const peak = (s.light ? 0.08 : 0.4) * s.glow * strength;
			const bloom = ctx.createRadialGradient(x, y, 0, x, y, reach);
			bloom.addColorStop(0, rgba(tone, peak));
			bloom.addColorStop(0.2, rgba(tone, peak * 0.4));
			bloom.addColorStop(0.5, rgba(tone, peak * 0.1));
			bloom.addColorStop(1, rgba(tone, 0));
			ctx.fillStyle = bloom;
			ctx.fillRect(x - reach, y - reach, reach * 2, reach * 2);
			if (!s.sparkle) return;

			const size = (1 + s.thickness * 0.6) * (s.light ? 0.85 : 1);
			const core = ctx.createRadialGradient(x, y, 0, x, y, size * 2.2);
			core.addColorStop(0, rgba(s.light ? tone : white, strength));
			core.addColorStop(s.light ? 0.3 : 0.4, rgba(s.light ? tone : mix(tone, white, 0.5), strength * 0.9));
			core.addColorStop(s.light ? 0.55 : 1, rgba(tone, s.light ? strength * 0.12 : 0));
			core.addColorStop(1, rgba(tone, 0));
			ctx.fillStyle = core;
			ctx.beginPath();
			ctx.arc(x, y, size * 2.2, 0, TAU);
			ctx.fill();

			// a four-point glint: one soft line each way
			const spike = (3 + 4 * s.glow + s.thickness * 1.5) * twinkle;
			const center = s.light ? tone : white;
			for (const [dx, dy] of [[1, 0], [0, 1]]) {
				const glint = ctx.createLinearGradient(x - spike * dx, y - spike * dy, x + spike * dx, y + spike * dy);
				glint.addColorStop(0, rgba(tone, 0));
				glint.addColorStop(0.5, rgba(center, strength * 0.95));
				glint.addColorStop(1, rgba(tone, 0));
				line(x - spike * dx, y - spike * dy, x + spike * dx, y + spike * dy, s.light ? 0.75 : 1, glint);
			}
		};

		const shed = (x: number, y: number, nx: number, ny: number, speed: number) => {
			if (dust.length > 48) return;
			const push = 3 + Math.random() * 10;
			const drift = (Math.random() - 0.5) * 8;
			dust.push({
				x: x + nx * (Math.random() * 3 - 1),
				y: y + ny * (Math.random() * 3 - 1),
				vx: nx * push - ny * drift + speed * ny * 0.04,
				vy: ny * push + nx * drift - speed * nx * 0.04,
				age: 0,
				life: 0.35 + Math.random() * 0.5,
				size: 0.45 + Math.random() * 0.7,
				seed: Math.random() * TAU
			});
		};

		const paint = (base: Look, shape: Outline) => {
			const s = run.boost > 0.001 ? { ...base, glow: Math.min(1.5, base.glow + 0.4 * run.boost) } : base;
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.clearRect(0, 0, surface.width, surface.height);
			if (box.width < 2 || box.height < 2) return;
			const offset = (bleed + s.thickness / 2) * box.dpr;
			ctx.setTransform(box.dpr, 0, 0, box.dpr, offset, offset);
			ctx.globalCompositeOperation = s.light ? 'source-over' : 'lighter';
			ctx.lineCap = 'butt';

			const total = shape.total;
			const spacing = total / s.stars;
			const speed = Math.abs(run.motion);
			const sign = run.motion >= 0 ? 1 : -1;
			const length = Math.min(speed * s.trailLength * s.duration, spacing * 0.92, total * 0.6);
			const strength = run.reveal * (1 + 0.4 * run.boost + 0.6 * run.flash);

			const ring = run.flash * (s.light ? 0.18 : 0.32) + run.boost * run.reveal * (s.light ? 0.07 : 0.12);
			if (ring > 0.005) {
				ctx.lineWidth = s.thickness + 2 * s.glow;
				ctx.strokeStyle = rgba(tones.head, ring);
				ctx.beginPath();
				ctx.roundRect(0, 0, Math.max(1, box.width - s.thickness), Math.max(1, box.height - s.thickness), Math.max(0, shape.r));
				ctx.stroke();
			}

			// a resting star spreads a short glow both ways instead of a trail
			const still = clamp(1 - speed / Math.max(1, (total / s.duration) * 0.6), 0, 1) * Math.min(1, strength);
			const rest = (10 + 14 * s.glow + s.thickness * 2) * still;
			for (let i = 0; i < s.stars; i++) {
				const head = run.phase + i * spacing;
				trail(s, shape, head, length, sign, Math.min(1, strength));
				if (still > 0.01) {
					trail(s, shape, head, rest, 1, still, false);
					trail(s, shape, head, rest, -1, still, false);
				}
			}

			for (const pulse of pulses) {
				const fade = (1 - pulse.age / 0.65) ** 2;
				const travel = (total / 2) * (1 - (1 - Math.min(1, pulse.age / 0.5)) ** 2);
				for (const way of [1, -1]) {
					const front = pulse.origin + way * travel;
					trail(s, shape, front, Math.min(travel, total * 0.16), way, fade);
					pointAt(shape, front, spot);
					star(s, spot.x, spot.y, fade * 0.8, 0.8);
				}
			}

			for (let i = 0; i < s.stars; i++) {
				pointAt(shape, run.phase + i * spacing, spot);
				const twinkle = 0.82 + 0.18 * Math.sin(run.time * 6.1 + i * 2.3) * Math.sin(run.time * 2.7 + i);
				star(s, spot.x, spot.y, Math.min(1.3, strength), twinkle);
			}

			for (const mote of dust) {
				const left = 1 - mote.age / mote.life;
				const shimmer = 0.45 + 0.55 * Math.sin(run.time * 20 + mote.seed);
				const alpha = left * shimmer * run.reveal * (s.light ? 0.35 : 0.9);
				if (alpha <= 0.01) continue;
				ctx.fillStyle = rgba(s.light ? tones.head : mix(tones.tail, white, 0.6), alpha);
				ctx.beginPath();
				ctx.arc(mote.x, mote.y, mote.size * (0.6 + 0.4 * left), 0, TAU);
				ctx.fill();
			}
		};

		const tick = (now: number) => {
			frame = 0;
			if (!alive) return;
			if (box.stale) {
				box.stale = false;
				measure();
			}
			const s = look;
			const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
			last = now;
			run.time += dt;

			const key = `${s.color}|${s.trailColor}`;
			if (key !== tones.key) Object.assign(tones, { key, head: toRgb(s.color), tail: toRgb(s.trailColor) });

			const shape = shapeOf(s);
			const total = shape.total;
			const spacing = total / s.stars;
			const engaged = run.hovered || run.focused;
			const cruise = reduce ? 0 : (s.sign * total) / s.duration;
			const approach = (value: number, target: number, rise: number, fall: number) =>
				value + (target - value) * (1 - Math.exp(-dt / (target > value ? rise : fall)));

			const revealTarget = s.hover === 'reveal' && !engaged ? 0 : 1;
			run.reveal = approach(run.reveal, revealTarget, 0.16, 0.45);
			const boostTarget = s.hover === 'brighten' && engaged ? 1 : 0;
			run.boost = approach(run.boost, boostTarget, 0.18, 0.5);
			run.flash *= Math.exp(-dt / 0.22);

			run.velocity += (cruise - run.velocity) * (1 - Math.exp(-dt / 0.45));
			let extra = 0;
			if (run.lap >= 0) {
				const before = ease(Math.min(1, run.lap / lapTime));
				run.lap += dt;
				extra = (ease(Math.min(1, run.lap / lapTime)) - before) * total * s.sign;
				if (run.lap >= lapTime) run.lap = -1;
			}
			run.motion = run.velocity + extra / dt;
			run.phase = wrap(run.phase + run.velocity * dt + extra, total);

			const pace = Math.abs(run.motion) / Math.max(1, Math.abs(total / s.duration));
			if (s.sparkle && !reduce && run.reveal > 0.05) {
				run.emit += dt * (2 + 6 * Math.min(2, pace)) * s.stars;
				for (; run.emit > 1; run.emit--) {
					pointAt(shape, run.phase + Math.floor(Math.random() * s.stars) * spacing, spot);
					shed(spot.x, spot.y, spot.nx, spot.ny, run.motion);
				}
			}
			for (let i = dust.length - 1; i >= 0; i--) {
				const mote = dust[i];
				mote.age += dt;
				mote.x += mote.vx * dt;
				mote.y += mote.vy * dt;
				mote.vx *= Math.exp(-dt * 2.2);
				mote.vy *= Math.exp(-dt * 2.2);
				if (mote.age >= mote.life) dust.splice(i, 1);
			}
			for (let i = pulses.length - 1; i >= 0; i--) {
				pulses[i].age += dt;
				if (pulses[i].age >= 0.65) pulses.splice(i, 1);
			}

			paint(s, shape);

			const settling =
				Math.abs(revealTarget - run.reveal) > 0.002 ||
				Math.abs(boostTarget - run.boost) > 0.002 ||
				run.flash > 0.01 ||
				pulses.length > 0 ||
				dust.length > 0;
			const moving = Math.abs(run.motion) > 0.05 || cruise !== 0 || run.lap >= 0;
			const showing = run.reveal > 0.002 || revealTarget > 0;
			if (run.visible && (settling || (moving && showing) || run.hovered)) frame = requestAnimationFrame(tick);
		};

		const start = () => {
			if (frame || !alive || !run.visible) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};
		wake = start;

		const onEnter = (event: PointerEvent) => {
			const s = look;
			run.hovered = true;
			if (s.hover === 'reveal' && run.reveal < 0.15) {
				// appear where the pointer came in
				const [x, y] = local(event);
				run.phase = nearest(shapeOf(s), x - s.thickness / 2, y - s.thickness / 2);
				run.velocity = 0;
			}
			if (s.hover === 'lap' && run.lap < 0 && !reduce) run.lap = 0;
			start();
		};
		const onLeave = () => {
			run.hovered = false;
			start();
		};
		const pulse = (origin: number) => {
			if (!look.clickPulse) return;
			pulses.push({ origin, age: 0 });
			if (pulses.length > 4) pulses.shift();
			run.flash = 1;
			start();
		};
		const onDown = (event: PointerEvent) => {
			if (event.button !== 0 && event.pointerType === 'mouse') return;
			const [x, y] = local(event);
			pulse(nearest(shapeOf(look), x - look.thickness / 2, y - look.thickness / 2));
		};
		// keyboard clicks pulse from the star itself
		const onClick = (event: MouseEvent) => {
			if (event.detail === 0) pulse(run.phase);
		};
		const onFocus = () => {
			run.focused = node.matches(':focus-visible');
			if (run.focused && look.hover === 'lap' && run.lap < 0 && !reduce) run.lap = 0;
			start();
		};
		const onBlur = () => {
			run.focused = false;
			start();
		};

		const resizer = new ResizeObserver(() => {
			box.stale = true;
			start();
		});
		resizer.observe(node);
		const watcher = new IntersectionObserver((entries) => {
			run.visible = entries.some((entry) => entry.isIntersecting);
			start();
		});
		watcher.observe(node);
		node.addEventListener('pointerenter', onEnter);
		node.addEventListener('pointerleave', onLeave);
		node.addEventListener('pointerdown', onDown);
		node.addEventListener('click', onClick);
		node.addEventListener('focus', onFocus);
		node.addEventListener('blur', onBlur);
		start();

		return () => {
			alive = false;
			wake = undefined;
			cancelAnimationFrame(frame);
			resizer.disconnect();
			watcher.disconnect();
			node.removeEventListener('pointerenter', onEnter);
			node.removeEventListener('pointerleave', onLeave);
			node.removeEventListener('pointerdown', onDown);
			node.removeEventListener('click', onClick);
			node.removeEventListener('focus', onFocus);
			node.removeEventListener('blur', onBlur);
		};
	});

	$effect(() => {
		void look;
		wake?.();
	});
</script>

<svelte:element
	this={as}
	bind:this={root}
	class={['star-border', className]}
	class:clickable={as === 'button' || as === 'a'}
	style:--sb-radius="{look.radius}px"
	style:--sb-thickness="{look.thickness}px"
	style:--sb-surface={backgroundColor ?? palette.surface}
	style:--sb-text={textColor ?? palette.text}
	style:--sb-track={borderColor ?? palette.track}
	{style}
	{...as === 'button' && rest.type === undefined ? { type: 'button' } : null}
	{...rest}
>
	<canvas bind:this={canvas} class="light" aria-hidden="true"></canvas>
	{@render children?.()}
</svelte:element>

<style>
	.star-border {
		position: relative;
		isolation: isolate;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		margin: 0;
		padding: 14px 24px;
		border: 0;
		border-radius: var(--sb-radius);
		background: var(--sb-surface);
		color: var(--sb-text);
		font: inherit;
		font-weight: 500;
		line-height: 1.25;
		text-decoration: none;
		-webkit-tap-highlight-color: transparent;
	}
	/* the faint track the star runs along */
	.star-border::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		border-radius: inherit;
		box-shadow: inset 0 0 0 var(--sb-thickness) var(--sb-track);
		pointer-events: none;
	}
	.star-border:focus-visible {
		outline: 2px solid var(--sb-track);
		outline-offset: 3px;
	}
	.star-border:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}
	.clickable {
		cursor: pointer;
	}
	.light {
		position: absolute;
		top: -48px;
		left: -48px;
		z-index: -1;
		width: calc(100% + 96px);
		height: calc(100% + 96px);
		pointer-events: none;
	}
</style>
