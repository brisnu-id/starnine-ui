<script module lang="ts">
	export type ClickSparkShape = 'line' | 'streak' | 'dot' | 'star';
	export type ClickSparkEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'spring';

	export interface ClickSparkHandle {
		spark: (x?: number, y?: number) => void;
	}

	interface Look {
		colors: string[];
		size: number;
		radius: number;
		count: number;
		width: number;
		duration: number;
		ease: (t: number) => number;
		shape: ClickSparkShape;
		randomness: number;
		gravity: number;
		spread: number;
		direction: number;
		glow: number;
		ring: boolean;
	}

	interface Spark {
		angle: number;
		reach: number;
		scale: number;
		life: number;
		spin: number;
		color: string;
		/** The same colour, fully transparent, for the comet tails. */
		clear: string;
		glow: number;
	}

	interface Burst {
		x: number;
		y: number;
		start: number;
		sparks: Spark[];
		look: Look;
		canvas: HTMLCanvasElement;
		ctx: CanvasRenderingContext2D;
		ratio: number;
		left: number;
		top: number;
	}

	const easings: Record<ClickSparkEasing, (t: number) => number> = {
		linear: (t) => t,
		'ease-in': (t) => t * t,
		'ease-out': (t) => 1 - (1 - t) ** 3,
		'ease-in-out': (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
		spring: (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2
	};
	const shapes: ClickSparkShape[] = ['line', 'streak', 'dot', 'star'];
	const maxBursts = 32;
	/** px/s² at gravity 1. */
	const fallRate = 500;
	/** With reduced motion every spark is a short static flash of this many ms. */
	const flashMs = 320;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smoothstep = (a: number, b: number, x: number) => {
		const t = clamp((x - a) / (b - a), 0, 1);
		return t * t * (3 - 2 * t);
	};
	const drop = (look: Look, seconds: number) => 0.5 * look.gravity * fallRate * seconds * seconds;

	/** A four-pointed star with pinched sides. */
	function tracePinchedStar(
		ctx: CanvasRenderingContext2D,
		x: number,
		y: number,
		radius: number,
		rotation: number
	) {
		const pinch = radius * 0.16;
		ctx.beginPath();
		ctx.moveTo(x + Math.cos(rotation) * radius, y + Math.sin(rotation) * radius);
		for (let i = 1; i <= 4; i++) {
			const tip = rotation + (i * Math.PI) / 2;
			const waist = tip - Math.PI / 4;
			ctx.quadraticCurveTo(
				x + Math.cos(waist) * pinch,
				y + Math.sin(waist) * pinch,
				x + Math.cos(tip) * radius,
				y + Math.sin(tip) * radius
			);
		}
		ctx.closePath();
	}

	/** Any CSS colour as [r, g, b], normalised by the canvas. */
	function channels(ctx: CanvasRenderingContext2D, color: string): number[] {
		ctx.fillStyle = color;
		const normal = String(ctx.fillStyle);
		const hex = /^#([0-9a-f]{6})$/i.exec(normal);
		if (hex) {
			const value = parseInt(hex[1], 16);
			return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
		}
		const rgb = /^rgba?\(([^)]+)\)$/i.exec(normal);
		return rgb ? rgb[1].split(',').slice(0, 3).map(parseFloat) : [0, 0, 0];
	}

	function at(burst: Burst, spark: Spark, distance: number, seconds: number) {
		return [
			burst.x + Math.cos(spark.angle) * distance,
			burst.y + Math.sin(spark.angle) * distance + drop(burst.look, seconds)
		];
	}

	/** Paints one spark; false once it has burnt out. */
	function paintSpark(
		ctx: CanvasRenderingContext2D,
		burst: Burst,
		spark: Spark,
		elapsed: number,
		reduced: boolean
	) {
		const look = burst.look;
		const life = reduced ? flashMs : look.duration * spark.life;
		const p = elapsed / life;
		if (p >= 1) return false;
		const e = reduced ? 0.55 : look.ease(clamp(p, 0, 1));
		const seconds = reduced ? 0 : elapsed / 1000;
		const distance = look.radius * spark.reach * e;
		const width = look.width * spark.scale;
		const fade = reduced ? 1 - p : 1 - smoothstep(look.shape === 'line' ? 0.55 : 0.7, 1, p);
		if (fade <= 0) return true;
		ctx.strokeStyle = ctx.fillStyle = spark.color;

		if (look.shape === 'line') {
			const length = look.size * spark.scale * (reduced ? 0.5 : (1 - p) ** 1.6);
			const [x1, y1] = at(burst, spark, distance, seconds);
			const [x2, y2] = at(burst, spark, distance + Math.max(0.01, length), seconds);
			const line = (lineWidth: number, alpha: number) => {
				ctx.globalAlpha = alpha;
				ctx.lineWidth = lineWidth;
				ctx.beginPath();
				ctx.moveTo(x1, y1);
				ctx.lineTo(x2, y2);
				ctx.stroke();
			};
			ctx.lineCap = 'round';
			if (spark.glow > 0) line(width * 4.5, fade * 0.14 * spark.glow);
			line(width, fade);
			return true;
		}

		if (look.shape === 'streak') {
			const lag = reduced ? 0 : Math.min(elapsed, 70 + look.size * 4 * spark.scale);
			const back = reduced ? 0.4 : look.ease(clamp((elapsed - lag) / life, 0, 1));
			const [hx, hy] = at(burst, spark, distance, seconds);
			const [tx, ty] = at(burst, spark, look.radius * spark.reach * back, Math.max(0, seconds - lag / 1000));
			const length = Math.hypot(hx - tx, hy - ty) || 1;
			const nx = (-(hy - ty) / length) * width * 0.5;
			const ny = ((hx - tx) / length) * width * 0.5;
			const comet = (swell: number, alpha: number) => {
				const tail = ctx.createLinearGradient(tx, ty, hx, hy);
				tail.addColorStop(0, spark.clear);
				tail.addColorStop(1, spark.color);
				ctx.globalAlpha = alpha;
				ctx.fillStyle = tail;
				ctx.beginPath();
				ctx.moveTo(tx, ty);
				ctx.lineTo(hx + nx * swell, hy + ny * swell);
				ctx.lineTo(hx - nx * swell, hy - ny * swell);
				ctx.closePath();
				ctx.fill();
				ctx.fillStyle = spark.color;
				ctx.beginPath();
				ctx.arc(hx, hy, width * 0.5 * swell, 0, Math.PI * 2);
				ctx.fill();
			};
			if (spark.glow > 0) comet(3.2, fade * 0.16 * spark.glow);
			comet(1, fade);
			return true;
		}

		const [x, y] = at(burst, spark, distance, seconds);
		const disc = (radius: number, alpha: number) => {
			ctx.globalAlpha = alpha;
			ctx.beginPath();
			ctx.arc(x, y, radius, 0, Math.PI * 2);
			ctx.fill();
		};

		if (look.shape === 'dot') {
			const radius = width * 1.25 * (1 - 0.5 * e);
			if (spark.glow > 0) disc(radius * 2.6, fade * 0.18 * spark.glow);
			disc(radius, fade);
			return true;
		}

		const twinkle = reduced ? 1 - p : Math.sin(Math.PI * clamp(p * 1.1, 0, 1)) ** 0.7;
		const radius = look.size * 0.6 * spark.scale * twinkle;
		if (radius <= 0.05) return true;
		if (spark.glow > 0) disc(radius * 1.1, fade * 0.2 * spark.glow);
		ctx.globalAlpha = fade;
		tracePinchedStar(ctx, x, y, radius, spark.angle + spark.spin * p * Math.PI * 0.5);
		ctx.fill();
		return true;
	}

	function paintRing(ctx: CanvasRenderingContext2D, burst: Burst, elapsed: number, reduced: boolean) {
		const look = burst.look;
		const p = elapsed / (reduced ? flashMs : look.duration * 0.8);
		if (p >= 1) return false;
		ctx.globalAlpha = (1 - p) ** 2 * 0.7;
		ctx.strokeStyle = burst.sparks[0]?.color ?? look.colors[0];
		ctx.lineWidth = Math.max(0.5, look.width * (1 - p) * 0.9);
		ctx.beginPath();
		ctx.arc(burst.x, burst.y, 2 + look.radius * 0.6 * (reduced ? 0.6 : easings['ease-out'](p)), 0, Math.PI * 2);
		ctx.stroke();
		return true;
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		/** One CSS colour, or several to cycle through. */
		sparkColor?: string | string[];
		/** Length of a spark, in px. */
		sparkSize?: number;
		/** How far the sparks fly, in px. */
		sparkRadius?: number;
		sparkCount?: number;
		/** Stroke width, in px. */
		sparkWidth?: number;
		/** In ms. */
		duration?: number;
		easing?: ClickSparkEasing;
		/** Multiplies sparkRadius. */
		extraScale?: number;
		shape?: ClickSparkShape;
		/** Variation in angle, reach, size and life, 0 to 1. */
		randomness?: number;
		/** Pulls the sparks down as they fly; 0 is none. */
		gravity?: number;
		/** Arc the sparks fan out over, in degrees. */
		spread?: number;
		/** Centre of that arc, in degrees clockwise from up. */
		direction?: number;
		/** Soft halo around each spark, 0 to 1. */
		glow?: number;
		/** Add an expanding ring at the click. */
		ring?: boolean;
		/** Draw the sparks above or behind the content. */
		layer?: 'front' | 'back';
		disabled?: boolean;
		class?: string;
		style?: string;
		children?: Snippet;
	}

	let {
		sparkColor = '#19b378',
		sparkSize = 14,
		sparkRadius = 30,
		sparkCount = 8,
		sparkWidth = 2,
		duration = 500,
		easing = 'ease-out',
		extraScale = 1,
		shape = 'line',
		randomness = 0.2,
		gravity = 0,
		spread = 360,
		direction = 0,
		glow = 0,
		ring = false,
		layer = 'front',
		disabled = false,
		class: className,
		style,
		children
	}: Props = $props();

	let root: HTMLDivElement;
	let sky: HTMLSpanElement;
	const bursts: Burst[] = [];
	let frame = 0;
	let reduced = false;

	const colors = $derived((Array.isArray(sparkColor) ? sparkColor : [sparkColor]).filter(Boolean));
	const look: Look = $derived({
		colors: colors.length ? colors : ['#19b378'],
		size: Math.max(0, sparkSize),
		radius: Math.max(0, sparkRadius) * Math.max(0, extraScale),
		count: clamp(Math.round(sparkCount), 1, 64),
		width: Math.max(0.5, sparkWidth),
		duration: Math.max(60, duration),
		ease: easings[easing] ?? easings['ease-out'],
		shape: shapes.includes(shape) ? shape : 'line',
		randomness: clamp(randomness, 0, 1),
		gravity: Math.max(0, gravity),
		spread: clamp(spread, 0, 360),
		direction,
		glow: clamp(glow, 0, 1),
		ring
	});

	function remove(burst: Burst) {
		burst.canvas.remove();
		bursts.splice(bursts.indexOf(burst), 1);
	}

	function tick(now: number) {
		frame = 0;
		for (const burst of [...bursts]) {
			const { ctx, canvas, ratio } = burst;
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			ctx.setTransform(ratio, 0, 0, ratio, -burst.left * ratio, -burst.top * ratio);
			const elapsed = now - burst.start;
			let alive = burst.look.ring && paintRing(ctx, burst, elapsed, reduced);
			for (const spark of burst.sparks) alive = paintSpark(ctx, burst, spark, elapsed, reduced) || alive;
			ctx.globalAlpha = 1;
			if (!alive) remove(burst);
		}
		if (bursts.length) frame = requestAnimationFrame(tick);
	}

	/** Bursts at a viewport point, on a canvas just big enough for it. */
	function burst(clientX: number, clientY: number) {
		if (disabled) return;
		const s = look;
		const full = s.spread >= 359.5;
		const arc = (s.spread * Math.PI) / 180;
		const heading = ((s.direction - 90) * Math.PI) / 180;
		const step = full ? (Math.PI * 2) / s.count : s.count > 1 ? arc / (s.count - 1) : 0;
		const first = Math.floor(Math.random() * s.colors.length);
		const sparks: Spark[] = Array.from({ length: s.count }, (_, i) => {
			const base = full ? heading + step * i : s.count > 1 ? heading - arc / 2 + step * i : heading;
			const vary = (amount: number) => 1 + (Math.random() - 0.5) * amount * s.randomness;
			return {
				angle: base + (Math.random() - 0.5) * s.randomness * (step || arc || 1) * 0.9,
				reach: vary(0.7),
				scale: vary(0.8),
				life: vary(0.5),
				spin: Math.random() - 0.5,
				color: s.colors[(i + first) % s.colors.length],
				clear: '',
				glow: 0
			};
		});

		const fall = drop(s, (s.duration * (1 + 0.25 * s.randomness)) / 1000);
		const reach =
			s.radius * (1 + 0.35 * s.randomness) * (s.ease === easings.spring ? 1.15 : 1) +
			s.size * (1 + 0.4 * s.randomness) +
			s.width * (s.glow > 0 ? 6 : 2) +
			6;
		const left = Math.max(clientX - reach, 0);
		const top = Math.max(clientY - reach, 0);
		const width = Math.min(clientX + reach, innerWidth) - left;
		const height = Math.min(clientY + reach + fall, innerHeight) - top;
		if (width < 1 || height < 1) return;

		const ratio = Math.min(devicePixelRatio || 1, 2);
		const box = root.getBoundingClientRect();
		const canvas = document.createElement('canvas');
		canvas.width = Math.ceil(width * ratio);
		canvas.height = Math.ceil(height * ratio);
		Object.assign(canvas.style, {
			left: `${left - box.left}px`,
			top: `${top - box.top}px`,
			width: `${width}px`,
			height: `${height}px`
		});
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		sky.append(canvas);
		for (const spark of sparks) {
			const [r, g, b] = channels(ctx, spark.color);
			spark.clear = `rgba(${r}, ${g}, ${b}, 0)`;
			// light colours glow more than dark ones
			spark.glow = s.glow * (0.35 + 0.65 * ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255));
		}
		bursts.push({ x: clientX, y: clientY, start: performance.now(), sparks, look: s, canvas, ctx, ratio, left, top });
		while (bursts.length > maxBursts) remove(bursts[0]);
		frame ||= requestAnimationFrame(tick);
	}

	/** Fires a burst by hand, at a point inside the element (its centre by default). */
	export function spark(x?: number, y?: number) {
		if (!root) return;
		const box = root.getBoundingClientRect();
		burst(box.left + (x ?? box.width / 2), box.top + (y ?? box.height / 2));
	}

	$effect(() => {
		reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		let press = { time: -1e9, x: 0, y: 0 };

		// mouse bursts on press for snappy feedback; touch, pen and keyboard burst on click
		const onPointerDown = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse' || event.button !== 0) return;
			press = { time: performance.now(), x: event.clientX, y: event.clientY };
			burst(event.clientX, event.clientY);
		};
		const onClick = (event: MouseEvent) => {
			if ((event as PointerEvent).pointerType === 'mouse') return;
			if (event.detail === 0) {
				const target = event.target instanceof Element ? event.target : root;
				const box = target.getBoundingClientRect();
				burst(box.left + box.width / 2, box.top + box.height / 2);
				return;
			}
			const pressed =
				performance.now() - press.time < 700 &&
				Math.hypot(event.clientX - press.x, event.clientY - press.y) < 12;
			if (!pressed) burst(event.clientX, event.clientY);
		};

		root.addEventListener('pointerdown', onPointerDown);
		root.addEventListener('click', onClick);
		return () => {
			cancelAnimationFrame(frame);
			frame = 0;
			root.removeEventListener('pointerdown', onPointerDown);
			root.removeEventListener('click', onClick);
			[...bursts].forEach(remove);
		};
	});
</script>

<div bind:this={root} class={['click-spark', className]} {style}>
	{@render children?.()}
	<span bind:this={sky} class={['sky', layer]} aria-hidden="true"></span>
</div>

<style>
	.click-spark {
		position: relative;
		isolation: isolate;
		width: 100%;
		height: 100%;
	}
	.sky {
		position: absolute;
		inset: 0;
		z-index: 1;
		overflow: visible;
		pointer-events: none;
	}
	.back {
		z-index: -1;
	}
	.sky :global(canvas) {
		position: absolute;
		display: block;
		pointer-events: none;
	}
</style>
