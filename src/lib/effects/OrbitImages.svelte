<script module lang="ts">
	export type OrbitShape =
		| 'ellipse'
		| 'circle'
		| 'square'
		| 'rectangle'
		| 'triangle'
		| 'star'
		| 'heart'
		| 'infinity'
		| 'wave'
		| 'custom';

	export type OrbitImage = string | { src: string; alt?: string };

	type Drag = {
		id: number;
		x: number;
		y: number;
		active: boolean;
		samples: [time: number, along: number][];
		rate: number;
		anchor: number;
		manual: number;
	};

	const SAMPLES = 720;
	const FRONT_GROW = 0.3;
	const BACK_SHRINK = 0.45;
	const BACK_DIM = 0.55;
	const INTRO_SPREAD = 1.3;
	const INTRO_FADE = 0.45;
	const DRAG_THRESHOLD = 5;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const cssLength = (value: number | string | undefined) =>
		typeof value === 'number' ? `${value}px` : value;
	// distance to the nearest whole lap, in -0.5..0.5
	const wrapSigned = (value: number) => value - Math.round(value);
	const easeOutQuint = (t: number) => 1 - (1 - t) ** 5;

	function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
		const at = (a1: number, a2: number, t: number) =>
			((1 - 3 * a2 + 3 * a1) * t + (3 * a2 - 6 * a1)) * t * t + 3 * a1 * t;
		const slope = (a1: number, a2: number, t: number) =>
			3 * (1 - 3 * a2 + 3 * a1) * t * t + 2 * (3 * a2 - 6 * a1) * t + 3 * a1;
		return (x: number) => {
			if (x <= 0 || x >= 1) return x;
			let t = x;
			for (let i = 0; i < 8; i++) {
				const s = slope(x1, x2, t);
				if (Math.abs(s) < 1e-6) break;
				t = clamp(t - (at(x1, x2, t) - x) / s, 0, 1);
			}
			return at(y1, y2, t);
		};
	}

	const easings: Record<string, (t: number) => number> = {
		linear: (t) => t,
		easeIn: cubicBezier(0.42, 0, 1, 1),
		easeOut: cubicBezier(0, 0, 0.58, 1),
		easeInOut: cubicBezier(0.42, 0, 0.58, 1)
	};

	type Geometry = {
		radius: number;
		radiusX: number;
		radiusY: number;
		starPoints: number;
		starInnerRatio: number;
		customPath?: string;
	};

	/** SVG path data for a shape centred on (c, c). */
	function orbitPath(shape: OrbitShape, c: number, g: Geometry) {
		const { radius: r, radiusX: rx, radiusY: ry } = g;
		const ellipse = (ex: number, ey: number) =>
			`M ${c - ex} ${c} A ${ex} ${ey} 0 1 0 ${c + ex} ${c} A ${ex} ${ey} 0 1 0 ${c - ex} ${c}`;
		const box = (hw: number, hh: number) =>
			`M ${c - hw} ${c - hh} L ${c + hw} ${c - hh} L ${c + hw} ${c + hh} L ${c - hw} ${c + hh} Z`;
		switch (shape) {
			case 'circle':
				return ellipse(r, r);
			case 'square':
				return box(r, r);
			case 'rectangle':
				return box(rx, ry);
			case 'triangle': {
				const h = r * Math.sqrt(3);
				return `M ${c} ${c - h / 1.5} L ${c + r} ${c + h / 3} L ${c - r} ${c + h / 3} Z`;
			}
			case 'star': {
				const points = Array.from({ length: 2 * g.starPoints }, (_, i) => {
					const length = i % 2 ? r * g.starInnerRatio : r;
					const angle = (i * Math.PI) / g.starPoints - Math.PI / 2;
					return `${c + length * Math.cos(angle)} ${c + length * Math.sin(angle)}`;
				});
				return `M ${points.join(' L ')} Z`;
			}
			case 'heart': {
				const s = r / 15;
				return `M ${c} ${c + 12 * s} C ${c - 20 * s} ${c - 5 * s}, ${c - 12 * s} ${c - 18 * s}, ${c} ${c - 8 * s} C ${c + 12 * s} ${c - 18 * s}, ${c + 20 * s} ${c - 5 * s}, ${c} ${c + 12 * s}`;
			}
			case 'infinity':
				return `M ${c} ${c} C ${c + rx * 0.5} ${c - ry}, ${c + rx} ${c - ry}, ${c + rx} ${c} C ${c + rx} ${c + ry}, ${c + rx * 0.5} ${c + ry}, ${c} ${c} C ${c - rx * 0.5} ${c + ry}, ${c - rx} ${c + ry}, ${c - rx} ${c} C ${c - rx} ${c - ry}, ${c - rx * 0.5} ${c - ry}, ${c} ${c}`;
			case 'wave': {
				// three waves out along the top, back along the mirrored bottom
				const segments = 60;
				const point = (i: number, sign: number) =>
					`${c - rx + (2 * rx * i) / segments} ${c + sign * Math.sin((i / segments) * 6 * Math.PI) * ry}`;
				const top = Array.from({ length: segments + 1 }, (_, i) => point(i, 1));
				const bottom = Array.from({ length: segments + 1 }, (_, i) => point(segments - i, -1));
				return `M ${[...top, ...bottom].join(' L ')} Z`;
			}
			case 'custom':
				return g.customPath || ellipse(r, r);
			default:
				return ellipse(rx, ry);
		}
	}

	/** Width over height before the path is measured, so the box does not jump. */
	function estimateAspect(shape: OrbitShape, g: Geometry, itemSize: number) {
		const wide = ['ellipse', 'rectangle', 'infinity', 'wave'].includes(shape);
		const w = (wide ? g.radiusX : g.radius) * 2 + itemSize * 1.6;
		const h = (wide ? g.radiusY : g.radius) * 2 + itemSize * 1.6;
		return w > 0 && h > 0 ? w / h : 1;
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		images?: OrbitImage[];
		/** Alt text for images without one, followed by the number. */
		altPrefix?: string;
		shape?: OrbitShape;
		/** SVG path data, for shape 'custom', in a baseWidth square. */
		customPath?: string;
		/** Size of the square the path is drawn in, in path units. */
		baseWidth?: number;
		/** For ellipse, rectangle, infinity and wave. */
		radiusX?: number;
		radiusY?: number;
		/** For circle, square, triangle, star and heart. */
		radius?: number;
		starPoints?: number;
		/** Inner radius of the star, as a share of the outer. */
		starInnerRatio?: number;
		/** Tilt of the path, in degrees. */
		rotation?: number;
		/** Seconds per lap. */
		duration?: number;
		/** Image size, in path units. */
		itemSize?: number;
		direction?: 'normal' | 'reverse';
		/** Spread the images evenly round the whole path, or keep them in a row. */
		fill?: boolean;
		width?: number | string;
		/** 'auto' follows the shape's aspect ratio. */
		height?: number | string;
		class?: string;
		showPath?: boolean;
		/** Any CSS colour. */
		pathColor?: string;
		/** In px. */
		pathWidth?: number;
		/** Dash length in px; 0 draws a solid line. */
		pathDash?: number;
		/** Easing of each lap. */
		easing?: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';
		paused?: boolean;
		/** How much images grow in front and shrink and dim behind, 0 to 1. */
		depth?: number;
		/** Corner radius, in path units or any CSS length. */
		itemRadius?: number | string;
		/** Drop shadow strength, 0 to 1. */
		shadow?: number;
		hoverScale?: number;
		/** Share of the speed kept while hovered, 0 to 1. */
		hoverSpeed?: number;
		/** Drag sideways to spin the orbit and fling it. */
		draggable?: boolean;
		/** Clicking an image glides it to the front. */
		clickToFront?: boolean;
		/** Makes the images buttons. */
		onItemClick?: (index: number, src: string) => void;
		/** Turn each image along the path. */
		alignToPath?: boolean;
		/** Fan the images out from the front when first seen. */
		intro?: boolean;
		/** Shown in the middle; with depth, images pass in front of and behind it. */
		centerContent?: Snippet;
	}

	let {
		images = [],
		altPrefix = 'Gambar orbit',
		shape = 'ellipse',
		customPath,
		baseWidth = 1400,
		radiusX = 700,
		radiusY = 170,
		radius = 300,
		starPoints = 5,
		starInnerRatio = 0.5,
		rotation = -8,
		duration = 40,
		itemSize = 64,
		direction = 'normal',
		fill = true,
		width = '100%',
		height = 'auto',
		class: className,
		showPath = false,
		pathColor = 'rgb(115 115 115 / 0.35)',
		pathWidth = 2,
		pathDash = 0,
		easing = 'linear',
		paused = false,
		depth = 0.5,
		itemRadius = 12,
		shadow = 0.3,
		hoverScale = 1.08,
		hoverSpeed = 0.3,
		draggable = true,
		clickToFront = true,
		onItemClick,
		alignToPath = false,
		intro = true,
		centerContent
	}: Props = $props();

	const uid = $props.id();
	const clipId = `orbit-clip-${uid}`;
	const center = $derived(baseWidth / 2);
	const geometry = $derived({ radius, radiusX, radiusY, starPoints, starInnerRatio, customPath });
	const d = $derived(orbitPath(shape, center, geometry));
	const items = $derived(
		images.map((image, index) => {
			const { src, alt } = typeof image === 'string' ? { src: image, alt: undefined } : image;
			return { src, alt: alt ?? `${altPrefix} ${index + 1}` };
		})
	);
	const interactive = $derived(!!onItemClick);
	const clickable = $derived(clickToFront || interactive);
	const layered = $derived(depth > 0 && !!centerContent);
	const autoHeight = $derived(height === 'auto' || height === undefined);

	let root: HTMLDivElement;
	let guide: SVGPathElement;
	const tiles: HTMLDivElement[] = $state([]);
	// items stay hidden until the intro places them, so they do not flash at the corner
	let pending = $state(untrack(() => intro));
	let dragging = $state(false);
	let measuredAspect = $state<number>();
	const aspect = $derived(measuredAspect ?? estimateAspect(shape, geometry, itemSize));
	// set from the measured path on layout
	let view = $state({ box: '0 0 1 1', clip: [0, 0, 0, 0], size: 0, stroke: 0, dash: 0, length: 0 });
	// how much of the path is drawn, 0 to 1, during the intro
	let reveal = $state(untrack(() => (intro ? 0 : 1)));
	const stroke = $derived.by(() => {
		if (reveal < 1 && !view.dash)
			return { array: `${view.length} ${view.length}`, offset: view.length * (1 - reveal) };
		return {
			array: view.dash ? `${view.dash} ${view.dash * 1.6}` : undefined,
			opacity: reveal < 1 ? reveal : undefined
		};
	});

	let refresh = () => {};
	let wake = () => {};

	$effect(() => {
		void [d, rotation, baseWidth, itemSize, depth, hoverScale, items.length, showPath];
		void [pathWidth, pathDash, measuredAspect, width, height, centerContent, tiles.length];
		untrack(() => refresh());
	});

	$effect(() => {
		void [paused, duration, direction, easing, fill, hoverSpeed, alignToPath, draggable, intro];
		wake();
	});

	$effect(() => {
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const s = {
			lut: null as Float32Array | null,
			length: 0,
			front: 0,
			yMid: 0,
			yHalf: 1,
			bbox: [0, 0, 1, 1],
			width: 0,
			height: 0,
			scale: 0,
			lap: 0,
			manual: 0,
			glide: 0,
			speed: untrack(() => paused) || motion.matches ? 0 : 1,
			drag: null as Drag | null,
			seek: null as { from: number; delta: number; t: number; duration: number } | null,
			hovered: false,
			hoverIndex: -1,
			suppressUntil: 0,
			introAt: -1,
			introDone: !untrack(() => intro),
			visible: false,
			reduced: motion.matches,
			frame: 0,
			last: 0
		};
		// last written styles per item, to skip writes that would not change anything
		let written: { el: HTMLDivElement; transform: string; opacity: string; z: string }[] = [];

		const build = () => {
			let length = 0;
			try {
				length = guide.getTotalLength();
			} catch {
				// not rendered yet
			}
			if (!length || !Number.isFinite(length)) {
				s.lut = null;
				return;
			}
			// the guide is rotated by an SVG transform, which getPointAtLength ignores
			const lut = new Float32Array(SAMPLES * 2);
			const angle = (rotation * Math.PI) / 180;
			const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
			const origin = baseWidth / 2;
			let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
			let front = 0;
			for (let i = 0; i < SAMPLES; i++) {
				const point = guide.getPointAtLength((i / SAMPLES) * length);
				const [dx, dy] = [point.x - origin, point.y - origin];
				const x = origin + dx * cos - dy * sin;
				const y = origin + dx * sin + dy * cos;
				lut.set([x, y], i * 2);
				[x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
				// the lowest point on screen is the front
				if (y > lut[front * 2 + 1] + 1e-6) front = i;
			}
			const margin =
				(itemSize / 2) * (1 + clamp(depth, 0, 1) * FRONT_GROW) * Math.max(1, hoverScale) + 2;
			Object.assign(s, {
				lut,
				length,
				front: front / SAMPLES,
				yMid: (y0 + y1) / 2,
				yHalf: Math.max(1e-3, (y1 - y0) / 2),
				bbox: [x0 - margin, y0 - margin, x1 + margin, y1 + margin]
			});
			measuredAspect = (x1 - x0 + margin * 2) / (y1 - y0 + margin * 2);
		};

		const layout = () => {
			s.width = root.clientWidth;
			s.height = root.clientHeight;
			if (!s.lut) return;
			const [x0, y0, x1, y1] = s.bbox;
			const fit = Math.min(s.width / (x1 - x0), s.height / (y1 - y0));
			s.scale = fit > 0 && Number.isFinite(fit) ? fit : 0;
			if (!s.scale) {
				view.size = 0;
				return;
			}
			const vw = s.width / s.scale;
			const vh = s.height / s.scale;
			const cx = (x0 + x1) / 2;
			const cy = (y0 + y1) / 2;
			view = {
				box: `${cx - vw / 2} ${cy - vh / 2} ${vw} ${vh}`,
				// the front overlay only draws the half of the path below the middle
				clip: [cx - vw, s.yMid, vw * 2, vh * 2],
				size: itemSize * s.scale,
				stroke: pathWidth / s.scale,
				dash: pathDash > 0 ? pathDash / s.scale : 0,
				length: s.length
			};
		};

		const sample = (u: number) => {
			const lut = s.lut!;
			const f = (((u % 1) + 1) % 1) * SAMPLES;
			const i0 = Math.floor(f) % SAMPLES;
			const i1 = (i0 + 1) % SAMPLES;
			const t = f - Math.floor(f);
			return [
				lut[i0 * 2] + (lut[i1 * 2] - lut[i0 * 2]) * t,
				lut[i0 * 2 + 1] + (lut[i1 * 2 + 1] - lut[i0 * 2 + 1]) * t
			];
		};
		const heading = (u: number) => {
			const [ax, ay] = sample(u - 2 / SAMPLES);
			const [bx, by] = sample(u + 2 / SAMPLES);
			return (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
		};
		const progress = () => {
			const whole = Math.floor(s.lap);
			const eased = whole + (easings[easing] ?? easings.linear)(s.lap - whole);
			return eased * (direction === 'reverse' ? -1 : 1) + s.manual;
		};
		const offsetOf = (index: number, count: number) =>
			fill ? index / Math.max(1, count) : (-index * itemSize * 1.3) / Math.max(1, s.length);

		const render = (now: number) => {
			if (!s.lut || !s.scale) return;
			const p = progress();
			const amount = clamp(depth, 0, 1);
			const [x0, y0, x1, y1] = s.bbox;
			const half = (itemSize * s.scale) / 2;
			const running = s.introAt >= 0;
			const elapsed = running ? (now - s.introAt) / 1000 : 0;
			const spread = running ? easeOutQuint(clamp(elapsed / INTRO_SPREAD, 0, 1)) : 1;
			const appear = running ? clamp(elapsed / INTRO_FADE, 0, 1) : 1;
			written.forEach((item, i) => {
				let u = p + offsetOf(i, written.length);
				if (running) u = s.front + wrapSigned(u - s.front) * spread;
				const [x, y] = sample(u);
				const near = clamp((y - s.yMid) / s.yHalf, -1, 1);
				const w = (near + 1) / 2;
				let scale = 1 + amount * (FRONT_GROW * w - BACK_SHRINK * (1 - w));
				let opacity = 1 - amount * BACK_DIM * (1 - w);
				if (running) {
					scale *= 0.7 + 0.3 * appear;
					opacity *= appear * appear * (3 - 2 * appear);
				}
				const sx = (x - (x0 + x1) / 2) * s.scale + s.width / 2 - half;
				const sy = (y - (y0 + y1) / 2) * s.scale + s.height / 2 - half;
				const turn = alignToPath ? heading(u) : 0;
				// the overlay path sits at 105: back items below it, front items above
				let z = amount > 0 ? (near <= 0 ? 10 + Math.round((near + 1) * 80) : 110 + Math.round(near * 80)) : 1;
				if (i === s.hoverIndex) z += 200;
				const transform = `translate3d(${sx.toFixed(2)}px, ${sy.toFixed(2)}px, 0px)${turn ? ` rotate(${turn.toFixed(2)}deg)` : ''} scale(${scale.toFixed(4)})`;
				const fade = opacity > 0.999 ? '' : opacity.toFixed(3);
				if (item.transform !== transform) item.el.style.transform = item.transform = transform;
				if (item.opacity !== fade) item.el.style.opacity = item.opacity = fade;
				if (item.z !== String(z)) item.el.style.zIndex = item.z = String(z);
			});
			if (running) reveal = spread;
		};

		const draw = (now: number) => {
			s.frame = 0;
			const dt = s.last ? clamp((now - s.last) / 1000, 0, 0.1) : 0;
			s.last = now;
			let busy = false;
			if (s.lut && s.scale && s.introAt === -1 && !s.introDone && s.visible) {
				if (intro && !s.reduced) s.introAt = now;
				else {
					s.introDone = true;
					reveal = 1;
				}
				pending = false;
			}
			if (s.introAt >= 0) {
				if ((now - s.introAt) / 1000 >= INTRO_SPREAD) {
					s.introAt = -1;
					s.introDone = true;
					reveal = 1;
				} else busy = true;
			}
			const want = paused || s.reduced ? 0 : s.hovered ? clamp(hoverSpeed, 0, 1) : 1;
			if (s.speed !== want) {
				s.speed += (want - s.speed) * (1 - Math.exp(-dt / 0.35));
				if (Math.abs(s.speed - want) < 0.002) s.speed = want;
				busy = true;
			}
			if (s.speed > 0 && duration > 0) {
				s.lap += (dt * s.speed) / duration;
				busy = true;
			}
			if (s.drag?.active) busy = true;
			else if (s.seek) {
				const seek = s.seek;
				seek.t = Math.min(1, seek.t + dt / seek.duration);
				const eased = seek.t < 0.5 ? 4 * seek.t ** 3 : 1 - (-2 * seek.t + 2) ** 3 / 2;
				s.manual = seek.from + seek.delta * eased;
				if (seek.t >= 1) s.seek = null;
				busy = true;
			} else if (s.glide) {
				s.manual += s.glide * dt;
				s.glide *= Math.exp(-dt / 0.7);
				if (Math.abs(s.glide) < 0.0004) s.glide = 0;
				busy = true;
			}
			render(now);
			s.lap -= Math.floor(s.lap);
			if (!s.drag && !s.seek) s.manual -= Math.floor(s.manual);
			if (busy && s.visible) s.frame = requestAnimationFrame(draw);
		};

		wake = () => {
			if (s.frame || !s.visible) return;
			s.last = 0;
			s.frame = requestAnimationFrame(draw);
		};
		refresh = () => {
			written = tiles
				.slice(0, items.length)
				.filter(Boolean)
				.map((el) => ({ el, transform: '', opacity: '', z: '' }));
			build();
			layout();
			render(performance.now());
			wake();
		};

		const local = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			// undo any CSS scale on an ancestor
			const k = root.offsetWidth ? rect.width / root.offsetWidth || 1 : 1;
			return [(event.clientX - rect.left) / k, (event.clientY - rect.top) / k];
		};
		// px of horizontal drag per lap, measured at the front of the path
		const dragRate = () => {
			if (!s.lut || !s.scale) return 0;
			const [ax] = sample(s.front - 3 / SAMPLES);
			const [bx] = sample(s.front + 3 / SAMPLES);
			const along = ((bx - ax) / (6 / SAMPLES)) * s.scale;
			const least = s.length * s.scale * 0.35;
			return Math.abs(along) < least ? Math.sign(along || 1) * least : along;
		};
		const indexOf = (target: EventTarget | null) => {
			const el = target instanceof Element ? target.closest('[data-orbit-item]') : null;
			return el && root.contains(el) ? Number(el.getAttribute('data-orbit-item')) : -1;
		};
		const bringToFront = (index: number) => {
			if (!s.lut || index < 0) return;
			const delta = wrapSigned(s.front - (progress() + offsetOf(index, written.length)));
			s.glide = 0;
			s.seek = { from: s.manual, delta, t: 0, duration: 0.45 + Math.abs(delta) * 1.4 };
			wake();
		};
		const activate = (index: number) => {
			if (index < 0) return;
			if (clickToFront) bringToFront(index);
			onItemClick?.(index, items[index].src);
		};
		const endDrag = (event: PointerEvent, cancelled: boolean) => {
			const drag = s.drag;
			if (!drag || event.pointerId !== drag.id) return;
			s.drag = null;
			if (!drag.active) return;
			dragging = false;
			if (root.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
			const now = performance.now();
			// the click that ends a drag should not also bring an image forward
			s.suppressUntil = now + 400;
			const samples = drag.samples;
			if (!cancelled && samples.length > 1 && drag.rate) {
				const [t0, a0] = samples[0];
				const [t1, a1] = samples[samples.length - 1];
				if (t1 > t0 && now - t1 < 80)
					s.glide = clamp((((a1 - a0) / (t1 - t0)) * 1000) / drag.rate, -3, 3);
			}
			wake();
		};

		const handlers: Partial<Record<keyof HTMLElementEventMap, (event: never) => void>> = {
			pointerenter: () => {
				s.hovered = true;
				wake();
			},
			pointerleave: () => {
				s.hovered = false;
				s.hoverIndex = -1;
				wake();
			},
			pointerover: (event: PointerEvent) => {
				const index = indexOf(event.target);
				if (index === s.hoverIndex) return;
				s.hoverIndex = index;
				render(performance.now());
			},
			pointerdown: (event: PointerEvent) => {
				if (!draggable || (event.pointerType === 'mouse' && event.button !== 0)) return;
				if (event.target instanceof Element && event.target.closest('[data-orbit-center]')) return;
				const [x, y] = local(event);
				s.drag = { id: event.pointerId, x, y, active: false, samples: [], rate: dragRate(), anchor: 0, manual: 0 };
			},
			pointermove: (event: PointerEvent) => {
				const drag = s.drag;
				if (!drag || event.pointerId !== drag.id) return;
				const [x, y] = local(event);
				const along = x - drag.x;
				if (!drag.active) {
					if (Math.abs(along) < DRAG_THRESHOLD) return;
					// a mostly vertical move is a page scroll, not a spin
					if (Math.abs(y - drag.y) > Math.abs(along)) {
						s.drag = null;
						return;
					}
					Object.assign(drag, { active: true, anchor: along, manual: s.manual });
					s.seek = null;
					s.glide = 0;
					root.setPointerCapture(event.pointerId);
					dragging = true;
				}
				if (drag.rate) s.manual = drag.manual + (along - drag.anchor) / drag.rate;
				const now = performance.now();
				drag.samples.push([now, along]);
				while (drag.samples.length > 2 && now - drag.samples[0][0] > 100) drag.samples.shift();
				wake();
			},
			pointerup: (event: PointerEvent) => endDrag(event, false),
			pointercancel: (event: PointerEvent) => endDrag(event, true),
			lostpointercapture: (event: PointerEvent) => endDrag(event, true),
			click: (event: MouseEvent) => {
				if (performance.now() < s.suppressUntil) {
					event.preventDefault();
					event.stopPropagation();
					s.suppressUntil = 0;
					return;
				}
				activate(indexOf(event.target));
			},
			keydown: (event: KeyboardEvent) => {
				if (event.key !== 'Enter' && event.key !== ' ') return;
				const index = indexOf(event.target);
				if (index < 0) return;
				event.preventDefault();
				activate(index);
			},
			focusin: (event: FocusEvent) => {
				const index = indexOf(event.target);
				if (index >= 0 && clickToFront && (event.target as Element).matches(':focus-visible'))
					bringToFront(index);
			}
		};
		const entries = Object.entries(handlers) as [string, EventListener][];
		for (const [type, handler] of entries) root.addEventListener(type, handler);
		const onMotion = () => {
			s.reduced = motion.matches;
			wake();
		};
		motion.addEventListener('change', onMotion);

		const resizer = new ResizeObserver(() => {
			layout();
			render(performance.now());
			wake();
		});
		resizer.observe(root);
		const watcher = new IntersectionObserver(
			(records) => {
				s.visible = records[records.length - 1].isIntersecting;
				wake();
			},
			{ threshold: 0.05 }
		);
		watcher.observe(root);
		untrack(() => refresh());

		return () => {
			cancelAnimationFrame(s.frame);
			wake = refresh = () => {};
			for (const [type, handler] of entries) root.removeEventListener(type, handler);
			motion.removeEventListener('change', onMotion);
			resizer.disconnect();
			watcher.disconnect();
		};
	});
</script>

<div
	bind:this={root}
	class={['orbit-images', draggable && 'draggable', dragging && 'dragging', className]}
	style:width={cssLength(width)}
	style:height={autoHeight ? undefined : cssLength(height)}
	style:aspect-ratio={autoHeight ? aspect : undefined}
	style:--orbit-radius={typeof itemRadius === 'number'
		? `${(itemRadius / Math.max(1, itemSize)) * 100}%`
		: itemRadius}
	style:--orbit-shadow={clamp(shadow, 0, 1)}
	style:--orbit-hover-scale={hoverScale}
	aria-hidden={interactive ? undefined : true}
	data-pending={pending || undefined}
>
	<svg
		viewBox={view.box}
		preserveAspectRatio="none"
		style:z-index="0"
		style:visibility={showPath ? undefined : 'hidden'}
		aria-hidden="true"
	>
		<path
			bind:this={guide}
			{d}
			transform="rotate({rotation} {center} {center})"
			style:stroke={pathColor}
			style:stroke-width={view.stroke}
			style:stroke-dasharray={stroke.array}
			style:stroke-dashoffset={stroke.offset}
			style:opacity={stroke.opacity}
		/>
	</svg>
	{#if showPath && layered}
		<svg viewBox={view.box} preserveAspectRatio="none" style:z-index="105" aria-hidden="true">
			<defs>
				<clipPath id={clipId} clipPathUnits="userSpaceOnUse">
					<rect x={view.clip[0]} y={view.clip[1]} width={view.clip[2]} height={view.clip[3]} />
				</clipPath>
			</defs>
			<!-- clipped on a group, so the clip rect is not rotated with the path -->
			<g clip-path="url(#{clipId})">
				<path
					{d}
					transform="rotate({rotation} {center} {center})"
					style:stroke={pathColor}
					style:stroke-width={view.stroke}
					style:stroke-dasharray={stroke.array}
					style:stroke-dashoffset={stroke.offset}
					style:opacity={stroke.opacity}
				/>
			</g>
		</svg>
	{/if}
	{#each items as item, index (index)}
		<div
			bind:this={tiles[index]}
			class={['item', clickable && 'clickable']}
			data-orbit-item={index}
			style:width="{view.size}px"
			style:height="{view.size}px"
			{...interactive && { role: 'button', tabindex: 0, 'aria-label': item.alt }}
		>
			<div class="tile">
				<img src={item.src} alt={item.alt} draggable="false" decoding="async" />
			</div>
		</div>
	{/each}
	{#if centerContent}
		<div class="center" data-orbit-center>
			{@render centerContent()}
		</div>
	{/if}
</div>

<style>
	.orbit-images {
		position: relative;
		isolation: isolate;
		margin-inline: auto;
		user-select: none;
		-webkit-user-select: none;
		-webkit-tap-highlight-color: transparent;
	}
	.draggable {
		cursor: grab;
		touch-action: pan-y pinch-zoom;
	}
	.dragging,
	.dragging :global(*) {
		cursor: grabbing;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
	}
	path {
		fill: none;
		stroke-linecap: round;
	}
	.item {
		position: absolute;
		top: 0;
		left: 0;
		will-change: transform, opacity;
	}
	[data-pending] .item {
		opacity: 0;
	}
	.item:focus-visible {
		outline: none;
	}
	.clickable {
		cursor: pointer;
	}
	.tile {
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: var(--orbit-radius);
		box-shadow: 0 calc(var(--orbit-shadow) * 16px) calc(var(--orbit-shadow) * 36px)
			rgb(0 0 0 / calc(var(--orbit-shadow) * 0.45));
		transition: transform 450ms cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.item:hover .tile,
	.item:focus-visible .tile {
		transform: scale(var(--orbit-hover-scale));
	}
	.item:focus-visible .tile {
		outline: 2px solid currentColor;
		outline-offset: 3px;
	}
	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		-webkit-user-drag: none;
	}
	.center {
		position: absolute;
		inset: 0;
		z-index: 100;
		display: flex;
		align-items: center;
		justify-content: center;
		pointer-events: none;
	}
	.center > :global(*) {
		pointer-events: auto;
	}
	@media (prefers-reduced-motion: reduce) {
		.tile {
			transition: none;
		}
	}
</style>
