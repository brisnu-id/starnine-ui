<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type MagicBentoVisual =
		| 'analytics'
		| 'dashboard'
		| 'collaboration'
		| 'automation'
		| 'integration'
		| 'security';

	export interface MagicBentoItem {
		id?: string | number;
		/** Small caption at the top, next to the icon. */
		label?: string;
		title?: string;
		description?: string;
		icon?: Snippet;
		/** Photo that fills the card behind the text. */
		image?: string;
		/** One of the built-in artworks, or your own. */
		visual?: MagicBentoVisual | Snippet;
		/** Replaces everything inside the card. */
		content?: Snippet;
		/** Turns the card into a link. */
		href?: string;
		target?: string;
		rel?: string;
		onClick?: (event: MouseEvent) => void;
		/** Columns the card spans. */
		colSpan?: number;
		/** Rows the card spans. */
		rowSpan?: number;
	}

	interface Particle {
		x: number;
		y: number;
		vx: number;
		vy: number;
		size: number;
		phase: number;
		rate: number;
	}

	/** Spring-driven values of one card; each is eased towards a target every frame. */
	interface CardState {
		hot: number;
		rx: number;
		ry: number;
		tx: number;
		ty: number;
		vrx: number;
		vry: number;
		vtx: number;
		vty: number;
		press: number;
		vpress: number;
		stars: number;
		particles: Particle[] | null;
		active: boolean;
		drawn: boolean;
		/** Last value written per CSS variable, to skip redundant writes. */
		written: Record<string, string>;
	}

	type Spring = ['rx' | 'ry' | 'tx' | 'ty', 'vrx' | 'vry' | 'vtx' | 'vty'];
	type Shape = { line: string; area: string; samples: number[][] };
	type Scrub = { x: number; y: number; value: number; position: number };

	const VISUALS = new Set<string>(['analytics', 'dashboard', 'collaboration', 'automation', 'integration', 'security']);

	const SPRINGS: Spring[] = [
		['rx', 'vrx'],
		['ry', 'vry'],
		['tx', 'vtx'],
		['ty', 'vty']
	];

	/** The default glow, NU brand green. */
	const BRAND: number[] = [25, 179, 120];
	/** Narrowest card that still reads well, and the narrowest pair of cards. */
	const MIN_CELL = 150;
	const MIN_PAIR = 200;
	const STAGGER = 80;
	const TILT = 6;
	const MAGNET = 6;

	const DEFAULT_ITEMS: MagicBentoItem[] = [
		{ title: 'Analitik', description: 'Pantau perilaku pengguna', visual: 'analytics' },
		{ title: 'Dasbor', description: 'Tampilan data terpusat', visual: 'dashboard' },
		{
			title: 'Kolaborasi',
			description: 'Bekerja bersama dengan lancar',
			visual: 'collaboration',
			colSpan: 2,
			rowSpan: 2
		},
		{
			title: 'Otomatisasi',
			description: 'Rampingkan alur kerja',
			visual: 'automation',
			colSpan: 2,
			rowSpan: 2
		},
		{ title: 'Integrasi', description: 'Hubungkan alat favorit', visual: 'integration' },
		{ title: 'Keamanan', description: 'Perlindungan tingkat enterprise', visual: 'security' }
	];

	// radial falloff of the light, sampled every 15% of its radius
	const FALLOFF = [1, 0.973, 0.837, 0.593, 0.317, 0.104, 0.009];
	const glowStops = (alpha: string, weight: string) =>
		`${FALLOFF.map(
			(fall, i) => `rgba(var(--mb-glow-rgb), calc(var(${alpha}) * var(${weight}, 0) * ${fall})) ${i * 15}%`
		).join(', ')}, rgba(var(--mb-glow-rgb), 0) 100%`;

	const SPOTLIGHT = `radial-gradient(var(--mb-spot-size) circle at var(--mb-x, -999px) var(--mb-y, -999px), ${glowStops('--mb-spot-alpha', '--mb-hot')})`;

	// the click wave: a ring whose soft trailing edge is these [alpha, distance behind the front] pairs
	const WAVE: [string, string][] = [
		['0', '110px'],
		['0.1', '80px'],
		['0.32', '52px'],
		['0.68', '28px'],
		['0.94', '10px'],
		['1', '3px']
	];
	const EDGE_GLOW = `radial-gradient(var(--mb-border-size) circle at var(--mb-x, -999px) var(--mb-y, -999px), ${glowStops('--mb-glow-alpha', '--mb-near')}), radial-gradient(circle at var(--mb-wx, -999px) var(--mb-wy, -999px), ${WAVE.map(
		([alpha, offset]) =>
			`rgba(var(--mb-glow-rgb), calc(var(--mb-glow-alpha) * var(--mb-wa, 0) * ${alpha})) calc(var(--mb-wr, 0px) - ${offset})`
	).join(', ')}, rgba(var(--mb-glow-rgb), 0) var(--mb-wr, 0px))`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Reads "#rgb", "#rrggbb", "rgb(...)" or "r, g, b" into [r, g, b]. */
	function parseRgb(value?: string | null): number[] | null {
		if (!value) return null;
		const text = String(value).trim();
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
		if (hex) {
			const full = hex[1].length === 3 ? hex[1].replace(/./g, (digit) => digit + digit) : hex[1];
			return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
		}
		const numbers = text.match(/[\d.]+/g);
		if (numbers && numbers.length >= 3 && /^(rgba?\(|[\d.\s,]+$)/i.test(text)) {
			return numbers.slice(0, 3).map((channel) => clamp(Math.round(parseFloat(channel)), 0, 255));
		}
		return null;
	}

	/** Text colour that stays readable on the accent. */
	function inkFor(rgb: number[]) {
		const [r, g, b] = rgb.map((channel) => channel / 255);
		return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#0a0a0a' : '#ffffff';
	}

	const CHART = [3.1, 3.8, 3.5, 4.9, 4.4, 5.8, 5.3, 6.9, 6.5, 8.2, 9.4, 12.4];
	const LAST = CHART[CHART.length - 1].toFixed(1);
	const BARS = [42, 58, 49, 71, 63, 88, 76];
	const PEAK = Math.max(...BARS);
	const STEPS = [
		{ label: 'Pasang', time: '8s' },
		{ label: 'Bangun', time: '12s' },
		{ label: 'Uji', time: '48s' },
		{ label: 'Rilis', time: '9s' }
	];
	const APPS = [
		{ icon: 'slack', x: 17, y: 24 },
		{ icon: 'github', x: 83, y: 24 },
		{ icon: 'figma', x: 17, y: 78 },
		{ icon: 'notion', x: 83, y: 78 }
	];
	const SETTINGS = [
		{ icon: 'key', label: 'SSO' },
		{ icon: 'fingerprint', label: '2FA' }
	];
	const ARROW = 'M2.2 1.6 13.4 9.9c.5.4.3 1.2-.4 1.3l-4.6.6-2.2 4.2c-.3.6-1.2.5-1.4-.1L1.2 2.4c-.2-.6.5-1.1 1-.8Z';

	// 24x24 stroke icons, path data only
	const ICONS: Record<string, string[]> = {
		branch: ['M6 3v12', 'M15 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0', 'M3 18a3 3 0 1 0 6 0 3 3 0 1 0-6 0', 'M18 9a9 9 0 0 1-9 9'],
		tick: ['M5 12.5l4.5 4.5L19 7.5'],
		sparkles: ['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z', 'M19 15v4', 'M17 17h4'],
		key: [
			'M15.5 7.5l2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4',
			'M21 2l-9.6 9.6',
			'M2 15.5a5.5 5.5 0 1 0 11 0 5.5 5.5 0 1 0-11 0'
		],
		fingerprint: [
			'M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4',
			'M14 13.12c0 2.38 0 6.38-1 8.88',
			'M17.29 21.02c.12-.6.43-2.3.5-3.02',
			'M2 12a10 10 0 0 1 18-6',
			'M2 16h.01',
			'M21.8 16c.2-2 .131-5.354 0-6',
			'M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2',
			'M8.65 22c.21-.66.45-1.32.57-2',
			'M9 6.8a6 6 0 0 1 9 5.2v2'
		],
		slack: [
			'M14.5 2A1.5 1.5 0 0 1 16 3.5v5a1.5 1.5 0 0 1-3 0v-5A1.5 1.5 0 0 1 14.5 2Z',
			'M19 8.5V10h1.5A1.5 1.5 0 1 0 19 8.5',
			'M9.5 14a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-3 0v-5A1.5 1.5 0 0 1 9.5 14Z',
			'M5 15.5V14H3.5A1.5 1.5 0 1 0 5 15.5',
			'M15.5 13h5a1.5 1.5 0 0 1 0 3h-5a1.5 1.5 0 0 1 0-3Z',
			'M15.5 19H14v1.5a1.5 1.5 0 1 0 1.5-1.5',
			'M3.5 8h5a1.5 1.5 0 0 1 0 3h-5a1.5 1.5 0 0 1 0-3Z',
			'M8.5 5H10V3.5A1.5 1.5 0 1 0 8.5 5'
		],
		github: [
			'M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4',
			'M9 18c-4.51 2-5-2-7-2'
		],
		figma: [
			'M5 5.5A3.5 3.5 0 0 1 8.5 2H12v7H8.5A3.5 3.5 0 0 1 5 5.5z',
			'M12 2h3.5a3.5 3.5 0 1 1 0 7H12V2z',
			'M12 12.5a3.5 3.5 0 1 1 7 0 3.5 3.5 0 1 1-7 0z',
			'M5 19.5A3.5 3.5 0 0 1 8.5 16H12v3.5a3.5 3.5 0 1 1-7 0z',
			'M5 12.5A3.5 3.5 0 0 1 8.5 9H12v7H8.5A3.5 3.5 0 0 1 5 12.5z'
		],
		notion: ['M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z', 'M9 16.5v-9l6 9v-9']
	};

	/** Smooth monotone curve through the values, plus a dense sample of it for the hover readout. */
	function curve(values: number[], width: number, height: number): Shape {
		const top = 6;
		const bottom = 2;
		const low = Math.min(...values) * 0.7;
		const high = Math.max(...values);
		const points = values.map((value, i) => [
			(i / (values.length - 1)) * width,
			top + (1 - (value - low) / (high - low)) * (height - top - bottom)
		]);
		const last = points.length - 1;
		const slopes = points.slice(1).map((p, i) => (p[1] - points[i][1]) / (p[0] - points[i][0]));
		const tangents = points.map((_, i) => {
			if (i === 0) return slopes[0];
			if (i === last) return slopes[last - 1];
			return slopes[i - 1] * slopes[i] > 0 ? (slopes[i - 1] + slopes[i]) / 2 : 0;
		});
		// Fritsch-Carlson: keep the curve from overshooting between points
		for (let i = 0; i < last; i++) {
			if (slopes[i] === 0) {
				tangents[i] = tangents[i + 1] = 0;
				continue;
			}
			const a = tangents[i] / slopes[i];
			const b = tangents[i + 1] / slopes[i];
			const size = a * a + b * b;
			if (size > 9) {
				const scale = 3 / Math.sqrt(size);
				tangents[i] = scale * a * slopes[i];
				tangents[i + 1] = scale * b * slopes[i];
			}
		}
		const fix = (n: number) => n.toFixed(2);
		let line = `M${fix(points[0][0])},${fix(points[0][1])}`;
		const samples: number[][] = [];
		for (let i = 0; i < last; i++) {
			const [x0, y0] = points[i];
			const [x1, y1] = points[i + 1];
			const third = (x1 - x0) / 3;
			const c1 = [x0 + third, y0 + tangents[i] * third];
			const c2 = [x1 - third, y1 - tangents[i + 1] * third];
			line += ` C${fix(c1[0])},${fix(c1[1])} ${fix(c2[0])},${fix(c2[1])} ${fix(x1)},${fix(y1)}`;
			for (let step = 0; step < 12; step++) {
				const t = step / 12;
				const u = 1 - t;
				samples.push([
					u * u * u * x0 + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * x1,
					u * u * u * y0 + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * y1
				]);
			}
		}
		samples.push(points[last]);
		return { line, area: `${line} L${fix(width)},${fix(height)} L0,${fix(height)} Z`, samples };
	}

	/** Height of the curve at x, interpolated between its samples. */
	function sampleAt(samples: number[][], x: number) {
		let i = 1;
		while (i < samples.length - 1 && samples[i][0] < x) i++;
		const [x0, y0] = samples[i - 1];
		const [x1, y1] = samples[i];
		return y0 + (y1 - y0) * (x1 === x0 ? 0 : clamp((x - x0) / (x1 - x0), 0, 1));
	}

	const shapeFor = (size?: { width: number; height: number }) =>
		size && size.width > 4 && size.height > 4 ? curve(CHART, size.width, size.height) : null;

	const finite = (animation: Animation) => animation.effect?.getTiming?.().iterations !== Infinity;
</script>

<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';

	interface Props {
		items?: MagicBentoItem[];
		/** Columns on a wide container; fewer are used when cards would get too narrow. */
		columns?: number;
		/** Height of one grid row, in px. */
		rowHeight?: number;
		/** In px. */
		gap?: number;
		/** Corner radius of the cards, in px. */
		radius?: number;
		theme?: 'dark' | 'light';
		/** Colour of the light and the artwork accents; any hex or rgb(). */
		glowColor?: string;
		/** Clamp long titles and descriptions to one and two lines. */
		textAutoHide?: boolean;
		/** Light along the card edge that follows the pointer. */
		enableBorderGlow?: boolean;
		enableSpotlight?: boolean;
		/** Reach of the light, in px. */
		spotlightRadius?: number;
		/** Sparkles that drift around the pointer. */
		enableStars?: boolean;
		particleCount?: number;
		enableTilt?: boolean;
		/** Cards drift a few px towards the pointer. */
		enableMagnetism?: boolean;
		/** Press feedback, a light wave and a replay of the artwork on click. */
		clickEffect?: boolean;
		/** Cards rise in one after another when first scrolled into view. */
		intro?: boolean;
		/** Turns off tilt, magnetism, stars, the wave and every artwork animation. */
		disableAnimations?: boolean;
		onItemClick?: (item: MagicBentoItem, index: number) => void;
		class?: string;
		style?: string;
	}

	let {
		items = DEFAULT_ITEMS,
		columns = 4,
		rowHeight = 200,
		gap = 12,
		radius = 4,
		theme = 'dark',
		glowColor,
		textAutoHide = true,
		enableBorderGlow = true,
		enableSpotlight = true,
		spotlightRadius = 300,
		enableStars = false,
		particleCount = 24,
		enableTilt = false,
		enableMagnetism = false,
		clickEffect = true,
		intro = true,
		disableAnimations = false,
		onItemClick,
		class: className,
		style
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	const cells: (HTMLDivElement | null)[] = $state([]);
	const cards: (HTMLElement | null)[] = $state([]);
	const starNodes: (HTMLCanvasElement | null)[] = $state([]);
	let cols = $state(untrack(() => Math.max(1, Math.round(columns))));
	let reduced = $state(false);
	let entered = $state(false);
	let staggered = $state(false);
	let activeCard = $state(-1);
	let refresh: (() => void) | undefined;

	const plots: Record<number, HTMLElement> = {};
	let plotSizes = $state<Record<number, { width: number; height: number }>>({});
	let scrubs = $state<Record<number, Scrub | undefined>>({});

	const motion = $derived(!disableAnimations && !reduced);
	const light = $derived(theme === 'light');
	const glow = $derived(parseRgb(glowColor) ?? BRAND);
	const corner = $derived(Math.max(0, radius));
	const reach = $derived(Math.max(40, spotlightRadius));
	const wanted = $derived(Math.max(1, Math.round(columns)));

	/** Tracks the plot area of a chart so its curve can be drawn at the exact pixel size. */
	const watchPlot = (key: number) => (plot: HTMLElement) => {
		plots[key] = plot;
		const update = () => {
			const next = { width: plot.clientWidth, height: plot.clientHeight };
			const previous = plotSizes[key];
			if (!previous || previous.width !== next.width || previous.height !== next.height) plotSizes[key] = next;
		};
		untrack(update);
		const observer = new ResizeObserver(update);
		observer.observe(plot);
		return () => {
			observer.disconnect();
			if (plots[key] === plot) delete plots[key];
		};
	};

	function scrubTo(key: number, event: PointerEvent) {
		const plot = plots[key];
		const shape = shapeFor(plotSizes[key]);
		if (!plot || !shape) return;
		const rect = plot.getBoundingClientRect();
		const x = clamp(event.clientX - rect.left, 0, rect.width);
		const position = (x / Math.max(1, rect.width)) * (CHART.length - 1);
		const at = Math.floor(position);
		const next = Math.min(CHART.length - 1, at + 1);
		scrubs[key] = {
			x,
			y: sampleAt(shape.samples, x),
			value: CHART[at] + (CHART[next] - CHART[at]) * (position - at),
			position
		};
	}

	onMount(() => {
		const host = root;
		if (!host) return;

		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduced = media.matches;
		const onMedia = () => (reduced = media.matches);
		media.addEventListener('change', onMedia);
		const playIntro = motion && intro;

		const pointer = { x: -1e5, y: -1e5, inside: false, down: -1 };
		const glowAt = { x: -1e5, y: -1e5, near: 0, ready: false };
		const states: CardState[] = [];
		const wave = { x: 0, y: 0, t: -1, duration: 1.1, reach: 800 };
		const lastFlow: number[] = [];
		let rects: (DOMRect | null)[] = [];
		let bounds: DOMRect | null = null;
		let dirty = true;
		let frame = 0;
		let last = 0;
		let onscreen = true;
		let settleTimer = 0;
		let introTimer = 0;

		const stateFor = (index: number): CardState =>
			(states[index] ??= {
				hot: 0,
				rx: 0,
				ry: 0,
				tx: 0,
				ty: 0,
				vrx: 0,
				vry: 0,
				vtx: 0,
				vty: 0,
				press: 1,
				vpress: 0,
				stars: 0,
				particles: null,
				active: false,
				drawn: false,
				written: {}
			});

		const write = (element: HTMLElement, state: CardState, name: string, value: string) => {
			if (state.written[name] === value) return;
			state.written[name] = value;
			element.style.setProperty(name, value);
		};

		const measure = () => {
			dirty = false;
			bounds = host.getBoundingClientRect();
			rects = cells.map((cell) => cell?.getBoundingClientRect() ?? null);
			const ratio = Math.min(devicePixelRatio || 1, 2);
			starNodes.forEach((canvas, i) => {
				const rect = rects[i];
				if (!canvas || !rect) return;
				const width = Math.max(1, Math.round(rect.width * ratio));
				const height = Math.max(1, Math.round(rect.height * ratio));
				if (canvas.width !== width || canvas.height !== height) {
					canvas.width = width;
					canvas.height = height;
				}
			});
		};

		const seed = (index: number, rect: DOMRect) => {
			const count = clamp(Math.round(particleCount), 0, 120);
			const state = stateFor(index);
			if (state.particles?.length === count) return state.particles;
			return (state.particles = Array.from({ length: count }, () => ({
				x: Math.random() * rect.width,
				y: Math.random() * rect.height,
				vx: (Math.random() - 0.5) * 6,
				vy: -4 - Math.random() * 10,
				size: 0.6 + Math.random() * 1.1,
				phase: Math.random() * Math.PI * 2,
				rate: 1.2 + Math.random() * 2.4
			})));
		};

		const drawStars = (index: number, rect: DOMRect, state: CardState, lx: number, ly: number, dt: number, now: number) => {
			const context = starNodes[index]?.getContext('2d');
			if (!context) return;
			const canvas = context.canvas;
			context.setTransform(1, 0, 0, 1, 0, 0);
			context.clearRect(0, 0, canvas.width, canvas.height);
			if (state.stars < 0.004) return;
			const ratio = canvas.width / Math.max(1, rect.width);
			const range = reach * 0.75;
			const [r, g, b] = glow;
			context.setTransform(ratio, 0, 0, ratio, 0, 0);
			for (const p of seed(index, rect)) {
				p.x += p.vx * dt;
				p.y += p.vy * dt;
				if (p.y < -4) {
					p.y = rect.height + 4;
					p.x = Math.random() * rect.width;
				}
				if (p.x < -4) p.x = rect.width + 4;
				if (p.x > rect.width + 4) p.x = -4;
				const distance = Math.hypot(p.x - lx, p.y - ly) / range;
				if (distance >= 1) continue;
				const falloff = 1 - distance * distance * (3 - 2 * distance);
				const twinkle = 0.55 + 0.45 * Math.sin(now * 0.001 * p.rate + p.phase);
				const alpha = state.stars * falloff * twinkle;
				if (alpha < 0.01) continue;
				context.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
				context.beginPath();
				context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
				context.fill();
			}
		};

		/** Restarts the finite artwork animations of a card (the endless cursors keep running). */
		const replay = (card: HTMLElement) => {
			if (!motion || !card.getAnimations) return;
			for (const animation of card.getAnimations({ subtree: true })) {
				if (!finite(animation)) continue;
				const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
				if (target instanceof Element && target.classList.contains('cursor')) continue;
				animation.currentTime = 0;
				animation.play();
			}
		};

		const startWave = (x: number, y: number, duration: number) => {
			if (!motion || !bounds) return;
			// far enough to wash over the farthest corner
			const reachTo = Math.max(
				Math.hypot(x - bounds.left, y - bounds.top),
				Math.hypot(x - bounds.right, y - bounds.top),
				Math.hypot(x - bounds.left, y - bounds.bottom),
				Math.hypot(x - bounds.right, y - bounds.bottom)
			);
			Object.assign(wave, { x, y, t: 0, duration, reach: reachTo + 140 });
		};

		const tickFrame = (now: number) => {
			frame = 0;
			const dt = Math.min(0.05, (now - last) / 1000 || 0);
			last = now;
			if (dirty) measure();
			let busy = false;

			// the shared light trails the pointer and fades in near the grid
			const margin = reach * 0.5;
			const near =
				pointer.inside &&
				bounds &&
				pointer.x > bounds.left - margin &&
				pointer.x < bounds.right + margin &&
				pointer.y > bounds.top - margin &&
				pointer.y < bounds.bottom + margin
					? 1
					: 0;
			if (!glowAt.ready && near) Object.assign(glowAt, { x: pointer.x, y: pointer.y, ready: true });
			const follow = 1 - Math.exp(-dt / 0.05);
			glowAt.x += (pointer.x - glowAt.x) * follow;
			glowAt.y += (pointer.y - glowAt.y) * follow;
			glowAt.near += (near - glowAt.near) * (1 - Math.exp(-dt / (near > glowAt.near ? 0.12 : 0.4)));
			if (Math.abs(near - glowAt.near) < 0.002) glowAt.near = near;
			else busy = true;
			if (Math.abs(pointer.x - glowAt.x) + Math.abs(pointer.y - glowAt.y) > 0.3) busy = true;

			let waveRadius = 0;
			let waveAlpha = 0;
			if (wave.t >= 0) {
				wave.t += dt;
				const progress = Math.min(1, wave.t / wave.duration);
				waveRadius = wave.reach * (1 - Math.pow(1 - progress, 2.2));
				waveAlpha = Math.pow(1 - progress, 1.3);
				if (progress >= 1) {
					wave.t = -1;
					waveAlpha = 0;
				} else busy = true;
			}

			cards.forEach((card, index) => {
				const rect = rects[index];
				if (!card || !rect) return;
				const state = stateFor(index);
				const lx = glowAt.x - rect.left;
				const ly = glowAt.y - rect.top;
				const px = pointer.x - rect.left;
				const py = pointer.y - rect.top;
				const inside = pointer.inside && entered && px >= 0 && py >= 0 && px <= rect.width && py <= rect.height;

				if (inside !== state.active) {
					state.active = inside;
					if (inside) {
						activeCard = index;
						// the pipeline card replays when entered, at most every 3.2 s
						if (now - (lastFlow[index] || -1e9) > 3200 && card.querySelector('.steps')) {
							lastFlow[index] = now;
							replay(card);
						}
					} else if (activeCard === index) activeCard = -1;
				}

				const hotGoal = inside && enableSpotlight ? 1 : 0;
				state.hot += (hotGoal - state.hot) * (1 - Math.exp(-dt / (hotGoal > state.hot ? 0.14 : 0.32)));
				if (Math.abs(hotGoal - state.hot) < 0.002) state.hot = hotGoal;
				else busy = true;

				const u = clamp(px / Math.max(1, rect.width), 0, 1) - 0.5;
				const v = clamp(py / Math.max(1, rect.height), 0, 1) - 0.5;
				const tilting = inside && enableTilt && motion;
				const magnet = inside && enableMagnetism && motion;
				const goals = [
					tilting ? -v * 2 * TILT : 0,
					tilting ? u * 2 * TILT : 0,
					magnet ? u * 2 * MAGNET : 0,
					magnet ? v * 2 * MAGNET : 0
				];
				const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
				const h = dt / steps;
				SPRINGS.forEach(([key, velocity], k) => {
					for (let n = 0; n < steps; n++) {
						state[velocity] += (170 * (goals[k] - state[key]) - 20 * state[velocity]) * h;
						state[key] += state[velocity] * h;
					}
					if (Math.abs(goals[k] - state[key]) < 0.002 && Math.abs(state[velocity]) < 0.01) {
						state[key] = goals[k];
						state[velocity] = 0;
					} else busy = true;
				});
				const pressGoal = pointer.down === index && clickEffect && motion ? 0.985 : 1;
				for (let n = 0; n < steps; n++) {
					state.vpress += (420 * (pressGoal - state.press) - 28 * state.vpress) * h;
					state.press += state.vpress * h;
				}
				if (Math.abs(pressGoal - state.press) < 0.0002 && Math.abs(state.vpress) < 0.001) {
					state.press = pressGoal;
					state.vpress = 0;
				} else busy = true;

				write(card, state, '--mb-x', `${lx.toFixed(1)}px`);
				write(card, state, '--mb-y', `${ly.toFixed(1)}px`);
				write(card, state, '--mb-near', (enableBorderGlow ? glowAt.near : 0).toFixed(3));
				write(card, state, '--mb-hot', state.hot.toFixed(3));
				write(card, state, '--mb-rx', `${state.rx.toFixed(3)}deg`);
				write(card, state, '--mb-ry', `${state.ry.toFixed(3)}deg`);
				write(card, state, '--mb-tx', `${state.tx.toFixed(2)}px`);
				write(card, state, '--mb-ty', `${state.ty.toFixed(2)}px`);
				write(card, state, '--mb-press', state.press.toFixed(4));
				write(card, state, '--mb-wx', `${(wave.x - rect.left).toFixed(1)}px`);
				write(card, state, '--mb-wy', `${(wave.y - rect.top).toFixed(1)}px`);
				write(card, state, '--mb-wr', `${waveRadius.toFixed(1)}px`);
				write(card, state, '--mb-wa', waveAlpha.toFixed(3));

				if (enableStars && starNodes[index]) {
					const starGoal = inside && motion ? 1 : 0;
					state.stars += (starGoal - state.stars) * (1 - Math.exp(-dt / (starGoal ? 0.3 : 0.5)));
					if (state.stars < 0.004 && !starGoal) state.stars = 0;
					if (state.stars > 0 || starGoal) {
						drawStars(index, rect, state, lx, ly, dt, now);
						state.drawn = true;
						busy = true;
					} else if (state.drawn) {
						// one last pass clears the canvas
						drawStars(index, rect, state, lx, ly, dt, now);
						state.drawn = false;
					}
				}
			});

			if (busy && onscreen) frame = requestAnimationFrame(tickFrame);
		};

		const wake = () => {
			if (frame || !onscreen) return;
			last = performance.now();
			frame = requestAnimationFrame(tickFrame);
		};

		const cardIndex = (target: EventTarget | null) => {
			const card = target instanceof Element ? target.closest('.card') : null;
			return card instanceof HTMLElement ? cards.indexOf(card) : -1;
		};

		const onPointerMove = (event: PointerEvent) => {
			Object.assign(pointer, { x: event.clientX, y: event.clientY, inside: true });
			wake();
		};
		const onPointerOut = (event: PointerEvent) => {
			if (event.relatedTarget) return;
			Object.assign(pointer, { inside: false, down: -1 });
			wake();
		};
		const onPointerDown = (event: PointerEvent) => {
			Object.assign(pointer, { x: event.clientX, y: event.clientY, inside: true, down: cardIndex(event.target) });
			wake();
		};
		const release = () => {
			if (pointer.down < 0) return;
			pointer.down = -1;
			wake();
		};

		const onClick = (event: MouseEvent) => {
			const index = cardIndex(event.target);
			const card = cards[index];
			if (!card || !clickEffect) return;
			if (dirty) measure();
			// keyboard clicks have no pointer position: start the wave in the middle of the card
			const rect = card.getBoundingClientRect();
			const [x, y] = event.detail === 0 ? [rect.left + rect.width / 2, rect.top + rect.height / 2] : [event.clientX, event.clientY];
			startWave(x, y, 1.1);
			replay(card);
			lastFlow[index] = performance.now();
			wake();
		};

		// Enter and Space press a card that is a button, like a click would
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== 'Enter' && event.key !== ' ') return;
			const card = cards[cardIndex(event.target)];
			if (!card || event.target !== card || card.tagName === 'A') return;
			event.preventDefault();
			card.click();
		};

		const onScroll = () => {
			dirty = true;
			wake();
		};

		const resizer = new ResizeObserver(() => {
			const width = host.clientWidth;
			const gapPx = Math.max(0, gap);
			const cell = (count: number) => (width - gapPx * (count - 1)) / count;
			cols = cell(wanted) >= MIN_CELL ? wanted : wanted >= 2 && cell(2) >= MIN_PAIR ? 2 : 1;
			dirty = true;
			wake();
		});
		resizer.observe(host);

		const enter = () => {
			entered = staggered = true;
			if (dirty) measure();
			introTimer = window.setTimeout(() => {
				if (bounds) startWave(bounds.left, bounds.top, 1.7);
				wake();
			}, 260);
			settleTimer = window.setTimeout(() => (staggered = false), items.length * STAGGER + 2600);
			wake();
		};

		let gate: IntersectionObserver | undefined;
		if (playIntro) {
			gate = new IntersectionObserver(
				(entries, observer) => {
					if (!entries.some((entry) => entry.isIntersecting)) return;
					observer.disconnect();
					enter();
				},
				{ threshold: 0.15 }
			);
			gate.observe(host);
		} else {
			entered = true;
			// no intro: show the artwork finished instead of playing it
			if (motion)
				tick().then(() => {
					for (const animation of host.getAnimations?.({ subtree: true }) ?? []) {
						if (finite(animation)) animation.finish();
					}
				});
		}

		const visibility = new IntersectionObserver((entries) => {
			onscreen = entries.some((entry) => entry.isIntersecting);
			if (onscreen) {
				dirty = true;
				wake();
			}
		});
		visibility.observe(host);

		window.addEventListener('pointermove', onPointerMove, { passive: true });
		window.addEventListener('pointerdown', onPointerDown, { passive: true });
		window.addEventListener('pointerup', release, { passive: true });
		window.addEventListener('pointercancel', release, { passive: true });
		window.addEventListener('scroll', onScroll, { passive: true, capture: true });
		window.addEventListener('resize', onScroll, { passive: true });
		document.addEventListener('pointerout', onPointerOut);
		host.addEventListener('click', onClick);
		host.addEventListener('keydown', onKeyDown);

		refresh = () => {
			dirty = true;
			wake();
		};

		return () => {
			cancelAnimationFrame(frame);
			clearTimeout(settleTimer);
			clearTimeout(introTimer);
			refresh = undefined;
			media.removeEventListener('change', onMedia);
			gate?.disconnect();
			visibility.disconnect();
			resizer.disconnect();
			window.removeEventListener('pointermove', onPointerMove);
			window.removeEventListener('pointerdown', onPointerDown);
			window.removeEventListener('pointerup', release);
			window.removeEventListener('pointercancel', release);
			window.removeEventListener('scroll', onScroll, { capture: true });
			window.removeEventListener('resize', onScroll);
			document.removeEventListener('pointerout', onPointerOut);
			host.removeEventListener('click', onClick);
			host.removeEventListener('keydown', onKeyDown);
		};
	});

	// layout inputs changed: measure again on the next frame
	$effect(() => {
		void [items, cols, rowHeight, gap, radius, enableStars, enableSpotlight, enableBorderGlow];
		untrack(() => refresh?.());
	});

	const inner = $derived(Math.round(clamp(corner * 0.5, 0, 4)));
	const rootStyle = $derived(
		[
			`--mb-glow-rgb: ${glow.join(', ')}`,
			`--mb-accent-rgb: ${glow.join(', ')}`,
			`--mb-accent-ink: ${inkFor(glow)}`,
			`--mb-radius: ${corner}px`,
			`--mb-inner-radius: ${inner}px`,
			`--mb-pad: ${Math.round(clamp(corner * 0.85, 14, 20))}px`,
			`--mb-spot-size: ${reach}px`,
			`--mb-border-size: ${Math.round(reach * 0.75)}px`,
			`grid-template-columns: repeat(${cols}, minmax(0, 1fr))`,
			`grid-auto-rows: ${cols === 1 ? `minmax(${rowHeight}px, auto)` : `${rowHeight}px`}`,
			`gap: ${Math.max(0, gap)}px`,
			style
		]
			.filter(Boolean)
			.join('; ')
	);

	const isClickable = (entry: MagicBentoItem) => Boolean(entry.href || entry.onClick || onItemClick);

	function handleClick(event: MouseEvent, entry: MagicBentoItem, index: number) {
		entry.onClick?.(event);
		onItemClick?.(entry, index);
	}
</script>

{#snippet icon(name: string, size: number, weight: number)}
	<svg
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width={weight}
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		{#each ICONS[name] as d (d)}<path {d} />{/each}
	</svg>
{/snippet}

{#snippet arrow()}
	<svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
		<path d={ARROW} stroke-width="1.2" stroke-linejoin="round" />
	</svg>
{/snippet}

{#snippet analytics(key: number)}
	{@const shape = shapeFor(plotSizes[key])}
	{@const scrub = scrubs[key]}
	<div
		class="chart"
		role="presentation"
		data-scrub={scrub ? '' : undefined}
		onpointermove={(event) => scrubTo(key, event)}
		onpointerdown={(event) => scrubTo(key, event)}
		onpointerleave={() => (scrubs[key] = undefined)}
	>
		<div class="figure">
			<span class="value">{scrub ? scrub.value.toFixed(1) : LAST}k</span>
			<span class="note">{scrub ? `Okt ${Math.round(scrub.position) + 1}` : '+18%'}</span>
		</div>
		<div class="plot" {@attach watchPlot(key)}>
			{#if shape && plotSizes[key]}
				<svg viewBox="0 0 {plotSizes[key].width} {plotSizes[key].height}" aria-hidden="true">
					<path class="area" d={shape.area} />
					<path class="stroke" d={shape.line} pathLength="1" />
				</svg>
			{/if}
			<span class="scrub" style:transform="translateX({scrub?.x ?? 0}px)">
				<span class="dot" style:transform="translateY({scrub?.y ?? 0}px)"></span>
			</span>
		</div>
	</div>
{/snippet}

{#snippet dashboard()}
	<div class="bars">
		<div class="figure">
			<span class="value">Rp48,2jt</span>
			<span class="note">Mingguan</span>
		</div>
		<div class="bars-plot">
			{#each BARS as height, i (i)}
				<span class="bar" data-peak={height === PEAK ? '' : undefined} style="--h: {height / 100}; --i: {i}"></span>
			{/each}
		</div>
	</div>
{/snippet}

{#snippet collaboration()}
	<div class="collab">
		<span class="doc-title">Rencana peluncuran</span>
		<div class="lines">
			<span class="rule" style="--w: 92%"></span>
			<span class="rule" style="--w: 78%"></span>
			<span class="rule" style="--w: 86%"></span>
			<span class="rule" style="--w: 44%"></span>
			<span class="rule spaced" style="--w: 88%"></span>
			<span class="rule" style="--w: 70%">
				<span class="selection" style="--from: 18%; --span: 58%"><span class="caret"></span></span>
			</span>
			<span class="rule" style="--w: 82%"></span>
		</div>
		<span class="cursor cursor-a" style="--x: 58%; --y: 52%; --i: 0">
			{@render arrow()}
			<span class="name">Maya</span>
		</span>
		<span class="cursor cursor-b secondary" style="--x: 30%; --y: 24%; --i: 1">
			{@render arrow()}
			<span class="name">Leo</span>
		</span>
	</div>
{/snippet}

{#snippet automation()}
	<div class="flow" style="--n: {STEPS.length}">
		<div class="trigger tile">
			<span class="glyph">{@render icon('branch', 15, 1.8)}</span>
			<span class="copy">
				<span class="name-line">Push ke main</span>
				<span class="hash">a1c9f3e</span>
			</span>
		</div>
		<ol class="steps">
			<span class="rail" aria-hidden="true"><span class="rail-fill"></span></span>
			{#each STEPS as step, i (step.label)}
				<li class="step" style="--i: {i}">
					<span class="status">
						<span class="pending"></span>
						<span class="spinner"></span>
						<span class="done">{@render icon('tick', 11, 2.6)}</span>
					</span>
					{step.label}
					<span class="step-time">{step.time}</span>
				</li>
			{/each}
		</ol>
	</div>
{/snippet}

{#snippet integration()}
	<div class="hub">
		<svg class="links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
			{#each APPS as app (app.icon)}
				<line x1={app.x} y1={app.y} x2="50" y2="51" pathLength="1" />
			{/each}
		</svg>
		{#each APPS as app, i (app.icon)}
			<span class="packet" style="--x: {app.x}%; --y: {app.y}%; --i: {i}"></span>
		{/each}
		{#each APPS as app, i (app.icon)}
			<span class="hub-node tile" style="--x: {app.x}%; --y: {app.y}%; --s: 26px; --i: {i + 1}">
				{@render icon(app.icon, 14, 1.8)}
			</span>
		{/each}
		<span class="hub-node tile" style="--x: 50%; --y: 51%; --s: 34px; --i: 0">
			{@render icon('sparkles', 17, 1.8)}
		</span>
	</div>
{/snippet}

{#snippet security()}
	<div class="shield">
		{#each SETTINGS as setting, i (setting.label)}
			<div class="setting tile">
				{@render icon(setting.icon, 14, 1.8)}
				<span class="setting-label">{setting.label}</span>
				<span class="switch" style="--i: {i}"></span>
			</div>
		{/each}
	</div>
{/snippet}

{#snippet artwork(name: string, key: number)}
	{#if name === 'analytics'}
		{@render analytics(key)}
	{:else if name === 'dashboard'}
		{@render dashboard()}
	{:else if name === 'collaboration'}
		{@render collaboration()}
	{:else if name === 'automation'}
		{@render automation()}
	{:else if name === 'integration'}
		{@render integration()}
	{:else if name === 'security'}
		{@render security()}
	{/if}
{/snippet}

{#snippet body(entry: MagicBentoItem, index: number)}
	{@const visual = entry.visual}
	{@const hasVisual = typeof visual === 'function' || (typeof visual === 'string' && VISUALS.has(visual))}
	{#if entry.image}
		<img class="photo" src={entry.image} alt="" draggable="false" />
		<span class="scrim"></span>
	{/if}
	{#if enableSpotlight}
		<span class="light" style:background={SPOTLIGHT}></span>
	{/if}
	{#if enableStars}
		<canvas bind:this={starNodes[index]} class="stars" aria-hidden="true"></canvas>
	{/if}
	<div class="content">
		{#if entry.content}
			{@render entry.content()}
		{:else}
			{#if entry.icon || entry.label}
				<div class="header">
					{#if entry.icon}<span class="icon">{@render entry.icon()}</span>{/if}
					{#if entry.label}<span class="label">{entry.label}</span>{/if}
				</div>
			{/if}
			{#if hasVisual}
				<div class="visual" aria-hidden="true">
					{#if typeof visual === 'string'}
						{@render artwork(visual, index)}
					{:else if typeof visual === 'function'}
						{@render visual()}
					{/if}
				</div>
			{/if}
			{#if entry.title || entry.description}
				<div class="text">
					{#if entry.title}<h3 class="title">{entry.title}</h3>{/if}
					{#if entry.description}<p class="description">{entry.description}</p>{/if}
				</div>
			{/if}
		{/if}
	</div>
	<span class="rim"></span>
	<span class="border" style:background={EDGE_GLOW}></span>
{/snippet}

<div
	bind:this={root}
	class={['magic-bento', className]}
	data-theme={light ? 'light' : 'dark'}
	data-autohide={textAutoHide ? '' : undefined}
	data-motion={motion ? '' : undefined}
	data-intro={intro && motion ? '' : undefined}
	style={rootStyle}
>
	{#each items as item, index (item?.id ?? index)}
		{@const entry = item ?? {}}
		{@const clickable = isClickable(entry)}
		<div
			bind:this={cells[index]}
			class="cell"
			data-state={entered ? 'in' : undefined}
			style:grid-column="span {Math.min(cols, Math.max(1, Math.round(entry.colSpan ?? 1)))}"
			style:grid-row="span {Math.max(1, Math.round(entry.rowSpan ?? 1))}"
			style:--mb-delay="{staggered ? index * STAGGER : 0}ms"
		>
			<svelte:element
				this={entry.href ? 'a' : 'div'}
				bind:this={cards[index]}
				class="card"
				data-clickable={clickable ? '' : undefined}
				data-image={entry.image ? '' : undefined}
				data-active={activeCard === index ? '' : undefined}
				href={entry.href}
				target={entry.target}
				rel={entry.rel}
				role={!entry.href && clickable ? 'button' : undefined}
				tabindex={!entry.href && clickable ? 0 : undefined}
				aria-label={!entry.href && clickable ? entry.title : undefined}
				onclick={clickable ? (event: MouseEvent) => handleClick(event, entry, index) : undefined}
			>
				{@render body(entry, index)}
			</svelte:element>
		</div>
	{/each}
</div>

<style>
	.magic-bento {
		--mb-spring: cubic-bezier(0.34, 1.4, 0.64, 1);
		position: relative;
		box-sizing: border-box;
		display: grid;
		width: 100%;
		grid-auto-flow: row dense;
		color: var(--mb-ink);
		-webkit-tap-highlight-color: transparent;
	}
	@supports (transition-timing-function: linear(0, 1)) {
		.magic-bento {
			--mb-spring: linear(
				0,
				0.0603,
				0.2033,
				0.3821,
				0.5633,
				0.7258,
				0.8584,
				0.9574,
				1.0242,
				1.0634,
				1.0809,
				1.0828,
				1.0747,
				1.0613,
				1.046,
				1.0313,
				1.0186,
				1.0085,
				1.0012,
				0.9965,
				0.994,
				0.9931,
				0.9933,
				0.9941,
				0.9953,
				0.9966,
				0.9978,
				0.9988,
				1
			);
		}
	}

	/* theme tokens */
	.magic-bento[data-theme='dark'] {
		--mb-surface: linear-gradient(180deg, #161616 0%, #0e0e0e 100%);
		--mb-edge: rgb(255 255 255 / 0.07);
		--mb-highlight: rgb(255 255 255 / 0.06);
		--mb-shadow: 0 18px 36px -22px rgb(0 0 0 / 0.85);
		--mb-tile: linear-gradient(180deg, #2e2e2e 0%, #202020 100%);
		--mb-tile-edge: rgb(255 255 255 / 0.07);
		--mb-tile-highlight: rgb(255 255 255 / 0.12);
		--mb-tile-shadow: 0 4px 10px -4px rgb(0 0 0 / 0.7);
		--mb-well: rgb(255 255 255 / 0.03);
		--mb-well-edge: rgb(255 255 255 / 0.06);
		--mb-ink: #f4f4f4;
		--mb-muted: rgb(244 244 244 / 0.6);
		--mb-faint: rgb(244 244 244 / 0.3);
		--mb-line: rgb(244 244 244 / 0.1);
		--mb-secondary: #a3a3a3;
		--mb-secondary-ink: #0a0a0a;
		--mb-cursor-stroke: rgb(10 10 10 / 0.9);
		--mb-ring: rgb(10 10 10 / 0.85);
		--mb-focus: rgb(244 244 244 / 0.5);
		--mb-glow-alpha: 0.85;
		--mb-spot-alpha: 0.07;
	}
	.magic-bento[data-theme='light'] {
		--mb-surface: linear-gradient(180deg, #ffffff 0%, #f4f4f4 100%);
		--mb-edge: rgb(10 10 10 / 0.08);
		--mb-highlight: #ffffff;
		--mb-shadow: 0 18px 36px -24px rgb(10 10 10 / 0.3);
		--mb-tile: linear-gradient(180deg, #ffffff 0%, #f6f6f6 100%);
		--mb-tile-edge: rgb(10 10 10 / 0.08);
		--mb-tile-highlight: #ffffff;
		--mb-tile-shadow: 0 4px 10px -5px rgb(10 10 10 / 0.22);
		--mb-well: rgb(10 10 10 / 0.025);
		--mb-well-edge: rgb(10 10 10 / 0.06);
		--mb-ink: #0a0a0a;
		--mb-muted: rgb(10 10 10 / 0.6);
		--mb-faint: rgb(10 10 10 / 0.3);
		--mb-line: rgb(10 10 10 / 0.08);
		--mb-secondary: #737373;
		--mb-secondary-ink: #ffffff;
		--mb-cursor-stroke: #ffffff;
		--mb-ring: #ffffff;
		--mb-focus: rgb(10 10 10 / 0.4);
		--mb-glow-alpha: 0.5;
		--mb-spot-alpha: 0.035;
	}

	/* cells and cards */
	.cell {
		--mb-delay: 0ms;
		position: relative;
		min-width: 0;
		min-height: 0;
	}
	.magic-bento[data-intro] .cell {
		opacity: 0;
		transform: translate3d(0, 16px, 0) scale(0.97);
	}
	.magic-bento[data-intro] .cell[data-state='in'] {
		opacity: 1;
		transform: none;
		transition:
			opacity 420ms cubic-bezier(0.22, 1, 0.36, 1) var(--mb-delay),
			transform 760ms var(--mb-spring) var(--mb-delay);
	}
	.card {
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: var(--mb-radius);
		background: var(--mb-surface);
		box-shadow: var(--mb-shadow);
		color: var(--mb-ink);
		text-decoration: none;
		outline: none;
		user-select: none;
		transform: perspective(900px) translate3d(var(--mb-tx, 0px), var(--mb-ty, 0px), 0)
			rotateX(var(--mb-rx, 0deg)) rotateY(var(--mb-ry, 0deg)) scale(var(--mb-press, 1));
	}
	.card[data-clickable] {
		cursor: pointer;
	}
	.card:focus-visible {
		box-shadow:
			var(--mb-shadow),
			0 0 0 2px var(--mb-focus);
	}
	.photo,
	.scrim,
	.light,
	.stars,
	.rim,
	.border {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.photo {
		z-index: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.scrim {
		z-index: 0;
		background: linear-gradient(
			to top,
			rgb(10 10 10 / 0.82) 0%,
			rgb(10 10 10 / 0.7) 14%,
			rgb(10 10 10 / 0.46) 30%,
			rgb(10 10 10 / 0.2) 46%,
			rgb(10 10 10 / 0.05) 60%,
			rgb(10 10 10 / 0) 72%
		);
	}
	.light {
		z-index: 1;
		border-radius: inherit;
	}
	.stars {
		z-index: 1;
		display: block;
		width: 100%;
		height: 100%;
	}
	.rim {
		z-index: 3;
		border-radius: inherit;
		box-shadow:
			inset 0 0 0 1px var(--mb-edge),
			inset 0 1px 0 var(--mb-highlight);
	}
	/* the glow shows only in a 1px ring: the gradient is masked to the border box minus the content box */
	.border {
		z-index: 4;
		box-sizing: border-box;
		padding: 1px;
		border-radius: inherit;
		-webkit-mask:
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		-webkit-mask-composite: xor;
		mask:
			linear-gradient(#000 0 0) content-box exclude,
			linear-gradient(#000 0 0);
	}
	.content {
		position: relative;
		z-index: 2;
		box-sizing: border-box;
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 12px;
		min-height: 0;
		padding: var(--mb-pad);
	}
	.header {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		color: var(--mb-muted);
		font-size: 12px;
		font-weight: 500;
		line-height: 16px;
	}
	.icon {
		display: grid;
		flex: none;
		width: 16px;
		height: 16px;
		place-items: center;
		color: var(--mb-ink);
	}
	.label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.visual {
		position: relative;
		display: flex;
		flex: 1;
		flex-direction: column;
		justify-content: center;
		min-height: 0;
		container-type: size;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-top: auto;
	}
	.title {
		margin: 0;
		color: var(--mb-ink);
		font-size: 15px;
		font-weight: 600;
		line-height: 20px;
		letter-spacing: -0.01em;
	}
	.description {
		margin: 0;
		color: var(--mb-muted);
		font-size: 13px;
		line-height: 1.45;
	}
	.card[data-image] :is(.header, .description) {
		color: rgb(244 244 244 / 0.72);
	}
	.card[data-image] :is(.icon, .title) {
		color: #f4f4f4;
	}
	.magic-bento[data-autohide] :is(.title, .description) {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
	}
	.magic-bento[data-autohide] .title {
		-webkit-line-clamp: 1;
		line-clamp: 1;
	}
	.magic-bento[data-autohide] .description {
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	/* shared surfaces */
	.tile {
		background: var(--mb-tile);
		box-shadow: var(--mb-tile-shadow);
	}
	.tile::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow:
			inset 0 0 0 1px var(--mb-tile-edge),
			inset 0 1px 0 var(--mb-tile-highlight);
		pointer-events: none;
	}
	.figure {
		display: flex;
		align-items: baseline;
		gap: 6px;
		min-width: 0;
		white-space: nowrap;
	}
	.value {
		color: var(--mb-ink);
		font-size: 15px;
		font-weight: 600;
		line-height: 18px;
		letter-spacing: -0.02em;
		font-variant-numeric: tabular-nums;
	}
	.note {
		min-width: 0;
		overflow: hidden;
		color: var(--mb-muted);
		font-size: 11.5px;
		line-height: 14px;
		text-overflow: ellipsis;
		font-variant-numeric: tabular-nums;
	}

	/* analytics */
	.chart {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
		touch-action: pan-y;
	}
	.plot {
		position: relative;
		flex: 1;
		min-height: 0;
		margin-top: 6px;
	}
	.plot svg {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.area {
		fill: rgba(var(--mb-accent-rgb), 0.14);
	}
	.stroke {
		fill: none;
		stroke: rgb(var(--mb-accent-rgb));
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-width: 1.6;
	}
	.scrub {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 0;
		width: 1px;
		background: linear-gradient(to bottom, rgba(var(--mb-accent-rgb), 0), rgba(var(--mb-accent-rgb), 0.35));
		opacity: 0;
		pointer-events: none;
		transition: opacity 180ms;
	}
	.chart[data-scrub] .scrub {
		opacity: 1;
	}
	.dot {
		position: absolute;
		top: 0;
		left: 0;
		width: 7px;
		height: 7px;
		margin-top: -3.5px;
		margin-left: -3px;
		border-radius: 50%;
		background: rgb(var(--mb-accent-rgb));
		box-shadow: 0 0 0 3px var(--mb-ring);
	}

	/* dashboard */
	.bars {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
	}
	.bars-plot {
		display: flex;
		flex: 1;
		align-items: flex-end;
		gap: 5px;
		min-height: 0;
		margin-top: 8px;
	}
	.bar {
		position: relative;
		flex: 1;
		height: calc(var(--h) * 100%);
		min-height: 3px;
		border-radius: 3px 3px 2px 2px;
		background: rgba(var(--mb-accent-rgb), 0.18);
		transform-origin: bottom;
		transition:
			background-color 200ms,
			filter 200ms;
	}
	.bar:hover {
		background: rgba(var(--mb-accent-rgb), 0.42);
	}
	.bar[data-peak] {
		background: rgb(var(--mb-accent-rgb));
	}
	.bar[data-peak]:hover {
		filter: brightness(1.1);
	}

	/* collaboration */
	.collab {
		position: relative;
		display: flex;
		flex-direction: column;
		min-height: 0;
		overflow: hidden;
		padding: 16px 16px 22px;
		border-radius: var(--mb-inner-radius);
		background: var(--mb-well);
		box-shadow: inset 0 0 0 1px var(--mb-well-edge);
		/* a short card crops the document instead of squeezing it */
		mask-image: linear-gradient(to bottom, #000 calc(100% - 24px), transparent);
	}
	.collab > *,
	.lines > * {
		flex: none;
	}
	.doc-title {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--mb-ink);
		font-size: 13px;
		font-weight: 600;
		line-height: 18px;
	}
	.lines {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-top: 18px;
	}
	.rule {
		position: relative;
		width: var(--w);
		height: 6px;
		border-radius: 3px;
		background: var(--mb-line);
	}
	.rule.spaced {
		margin-top: 8px;
	}
	.selection {
		position: absolute;
		top: -4px;
		bottom: -4px;
		left: var(--from);
		width: var(--span);
		border-radius: 3px;
		background: rgba(var(--mb-accent-rgb), 0.16);
	}
	.caret {
		position: absolute;
		top: -5px;
		right: -1px;
		bottom: -5px;
		width: 1.5px;
		border-radius: 1px;
		background: rgb(var(--mb-accent-rgb));
	}
	.cursor {
		position: absolute;
		top: var(--y);
		left: var(--x);
		z-index: 2;
		display: flex;
		align-items: flex-start;
		pointer-events: none;
	}
	.cursor svg {
		display: block;
		flex: none;
	}
	.cursor path {
		fill: rgb(var(--mb-accent-rgb));
		stroke: var(--mb-cursor-stroke);
	}
	.cursor.secondary path {
		fill: var(--mb-secondary);
	}
	.name {
		margin-top: 13px;
		margin-left: -2px;
		padding: 2px 7px;
		border-radius: var(--nu-radius-control, 4px);
		background: rgb(var(--mb-accent-rgb));
		color: var(--mb-accent-ink);
		font-size: 10.5px;
		font-weight: 600;
		line-height: 14px;
		white-space: nowrap;
	}
	.secondary .name {
		background: var(--mb-secondary);
		color: var(--mb-secondary-ink);
	}

	/* automation */
	.flow {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-height: 0;
	}
	.trigger {
		position: relative;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 10px 8px 8px;
		border-radius: var(--mb-inner-radius);
	}
	.glyph {
		display: grid;
		flex: none;
		width: 26px;
		height: 26px;
		place-items: center;
		border-radius: max(0px, calc(var(--mb-inner-radius) - 2px));
		background: var(--mb-well);
		color: var(--mb-ink);
	}
	.copy {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.name-line {
		overflow: hidden;
		color: var(--mb-ink);
		font-size: 12.5px;
		font-weight: 600;
		line-height: 17px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.hash {
		overflow: hidden;
		color: var(--mb-muted);
		font-family: var(--nu-font-mono, ui-monospace, monospace);
		font-size: 11px;
		line-height: 15px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.steps {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 0;
		padding: 2px 0 0;
		list-style: none;
		border-radius: var(--mb-inner-radius);
		background: var(--mb-well);
		box-shadow: inset 0 0 0 1px var(--mb-well-edge);
	}
	.rail {
		position: absolute;
		top: 16px;
		bottom: 16px;
		left: 21px;
		width: 1px;
		background: var(--mb-line);
	}
	.rail-fill {
		position: absolute;
		inset: 0;
		background: rgba(var(--mb-accent-rgb), 0.55);
		transform-origin: top;
	}
	.step {
		position: relative;
		display: flex;
		align-items: center;
		gap: 10px;
		height: 33px;
		padding-right: 12px;
		padding-left: 14px;
		color: var(--mb-ink);
		font-size: 13px;
		line-height: 16px;
	}
	.status {
		position: relative;
		display: grid;
		flex: none;
		width: 16px;
		height: 16px;
		place-items: center;
	}
	.status > * {
		grid-area: 1 / 1;
	}
	.pending {
		box-sizing: border-box;
		width: 12px;
		height: 12px;
		border: 1.5px dashed var(--mb-faint);
		border-radius: 50%;
		opacity: 0;
	}
	.spinner {
		box-sizing: border-box;
		width: 14px;
		height: 14px;
		border: 1.5px solid rgba(var(--mb-accent-rgb), 0.22);
		border-top-color: rgb(var(--mb-accent-rgb));
		border-radius: 50%;
		opacity: 0;
	}
	.done {
		display: grid;
		width: 16px;
		height: 16px;
		place-items: center;
		border-radius: 50%;
		background: rgb(var(--mb-accent-rgb));
		color: var(--mb-accent-ink);
	}
	.step-time {
		margin-left: auto;
		color: var(--mb-muted);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}

	/* integration */
	.hub {
		position: relative;
		flex: 1;
		width: 100%;
		max-width: 240px;
		min-height: 0;
		margin-inline: auto;
	}
	.links {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.links line {
		stroke: var(--mb-line);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}
	.hub-node {
		--size: min(var(--s), 30cqh);
		position: absolute;
		top: var(--y);
		left: var(--x);
		box-sizing: border-box;
		display: grid;
		width: var(--size);
		height: var(--size);
		margin-top: calc(var(--size) * -0.5);
		margin-left: calc(var(--size) * -0.5);
		place-items: center;
		border-radius: min(4px, calc(var(--size) * 0.3));
		color: var(--mb-ink);
	}
	.packet {
		position: absolute;
		top: var(--y);
		left: var(--x);
		width: 4px;
		height: 4px;
		margin-top: -2px;
		margin-left: -2px;
		border-radius: 50%;
		background: rgb(var(--mb-accent-rgb));
		opacity: 0;
	}

	/* security */
	.shield {
		display: flex;
		flex: 1;
		flex-direction: column;
		justify-content: center;
		gap: 8px;
		width: 100%;
		max-width: 320px;
		min-height: 0;
	}
	.setting {
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex: none;
		align-items: center;
		gap: 8px;
		height: 32px;
		padding: 0 8px 0 10px;
		border-radius: var(--mb-inner-radius);
		color: var(--mb-ink);
		font-size: 12.5px;
		font-weight: 500;
		line-height: 16px;
	}
	.setting-label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.switch {
		position: relative;
		flex: none;
		width: 26px;
		height: 16px;
		margin-left: auto;
		border-radius: var(--nu-radius-control, 4px);
		background: rgb(var(--mb-accent-rgb));
	}
	.switch::after {
		content: '';
		position: absolute;
		top: 2px;
		left: 2px;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--mb-accent-ink);
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.3);
		transform: translateX(10px);
	}

	/* small cards drop the parts of the artwork that no longer fit */
	@container (max-height: 78px) {
		.setting ~ .setting {
			display: none;
		}
	}
	@container (max-height: 60px) {
		.hub {
			display: none;
		}
	}
	@container (max-height: 38px) {
		.shield,
		.chart,
		.bars {
			visibility: hidden;
		}
	}

	/* artwork animations: paused until the card has entered, then played once (the cursors, caret and packets loop while the card is hovered) */
	.magic-bento[data-motion] .stroke {
		stroke-dasharray: 1;
		animation: draw 1100ms cubic-bezier(0.65, 0, 0.35, 1) calc(var(--mb-delay) + 220ms) both paused;
	}
	.magic-bento[data-motion] .area {
		animation: fade 700ms ease calc(var(--mb-delay) + 700ms) both paused;
	}
	.magic-bento[data-motion] .bar {
		animation: grow 760ms var(--mb-spring) calc(var(--mb-delay) + 200ms + var(--i) * 55ms) both paused;
	}
	.magic-bento[data-motion] .cursor-a {
		animation:
			pop 420ms var(--mb-spring) calc(var(--mb-delay) + 600ms) both paused,
			drift-a 9s ease-in-out 0s infinite paused;
	}
	.magic-bento[data-motion] .cursor-b {
		animation:
			pop 420ms var(--mb-spring) calc(var(--mb-delay) + 760ms) both paused,
			drift-b 9s ease-in-out -3s infinite paused;
	}
	.magic-bento[data-motion] .selection {
		animation: select 900ms cubic-bezier(0.65, 0, 0.35, 1) calc(var(--mb-delay) + 760ms) both paused;
	}
	.magic-bento[data-motion] .caret {
		animation: blink 1.1s steps(1) infinite paused;
	}
	.magic-bento[data-motion] .pending {
		animation: wait 1ms linear calc(var(--mb-delay) + 360ms + var(--i, 0) * 520ms) both paused;
	}
	.magic-bento[data-motion] .spinner {
		animation:
			run 520ms linear calc(var(--mb-delay) + 360ms + var(--i, 0) * 520ms) both paused,
			spin 520ms linear calc(var(--mb-delay) + 360ms + var(--i, 0) * 520ms) both paused;
	}
	.magic-bento[data-motion] .done {
		animation: check 420ms var(--mb-spring) calc(var(--mb-delay) + 880ms + var(--i, 0) * 520ms) both paused;
	}
	.magic-bento[data-motion] .step-time {
		animation: fade 300ms ease calc(var(--mb-delay) + 880ms + var(--i, 0) * 520ms) both paused;
	}
	.magic-bento[data-motion] .rail-fill {
		animation: rail calc(var(--n) * 520ms) linear calc(var(--mb-delay) + 360ms) both paused;
	}
	.magic-bento[data-motion] .hub-node {
		animation: pop 520ms var(--mb-spring) calc(var(--mb-delay) + 200ms + var(--i) * 70ms) both paused;
	}
	.magic-bento[data-motion] .links line {
		stroke-dasharray: 1;
		animation: draw 700ms cubic-bezier(0.65, 0, 0.35, 1) calc(var(--mb-delay) + 360ms) both paused;
	}
	.magic-bento[data-motion] .card[data-active] .packet {
		animation: packet 1.8s cubic-bezier(0.45, 0, 0.55, 1) calc(var(--i) * 0.45s) infinite;
	}
	.magic-bento[data-motion] .switch {
		animation: switch-track 420ms ease calc(var(--mb-delay) + 520ms + var(--i) * 200ms) both paused;
	}
	.magic-bento[data-motion] .switch::after {
		animation: switch-knob 520ms var(--mb-spring) calc(var(--mb-delay) + 520ms + var(--i) * 200ms) both paused;
	}
	.magic-bento[data-motion] .cell[data-state='in'] :is(.stroke, .area, .bar, .selection, .pending, .spinner, .done, .step-time, .rail-fill, .hub-node, .links line, .switch, .switch::after) {
		animation-play-state: running;
	}
	/* the cursors fade in at once but only wander while the card is hovered */
	.magic-bento[data-motion] .cell[data-state='in'] .cursor {
		animation-play-state: running, paused;
	}
	.magic-bento[data-motion] .cell[data-state='in'] .card[data-active] .cursor {
		animation-play-state: running, running;
	}
	.magic-bento[data-motion] .card[data-active] .caret {
		animation-play-state: running;
	}

	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}
		to {
			stroke-dashoffset: 0;
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
	@keyframes grow {
		from {
			transform: scaleY(0);
		}
		to {
			transform: scaleY(1);
		}
	}
	@keyframes pop {
		from {
			opacity: 0;
			scale: 0.6;
		}
		to {
			opacity: 1;
			scale: 1;
		}
	}
	@keyframes select {
		from {
			clip-path: inset(0 100% 0 0);
		}
		to {
			clip-path: inset(0 0 0 0);
		}
	}
	@keyframes blink {
		0% {
			opacity: 1;
		}
		50% {
			opacity: 0;
		}
	}
	@keyframes wait {
		from {
			opacity: 1;
		}
		to {
			opacity: 0;
		}
	}
	@keyframes run {
		0% {
			opacity: 0;
		}
		1%,
		92% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes spin {
		to {
			rotate: 360deg;
		}
	}
	@keyframes check {
		from {
			opacity: 0;
			scale: 0.4;
		}
		to {
			opacity: 1;
			scale: 1;
		}
	}
	@keyframes rail {
		from {
			transform: scaleY(0);
		}
		to {
			transform: scaleY(1);
		}
	}
	@keyframes packet {
		0% {
			top: var(--y);
			left: var(--x);
			opacity: 0;
		}
		15%,
		80% {
			opacity: 1;
		}
		100% {
			top: 50%;
			left: 50%;
			opacity: 0;
		}
	}
	@keyframes switch-track {
		from {
			background-color: var(--mb-line);
		}
		to {
			background-color: rgb(var(--mb-accent-rgb));
		}
	}
	@keyframes switch-knob {
		from {
			background: var(--mb-ink);
			transform: none;
		}
		to {
			background: var(--mb-accent-ink);
			transform: translateX(10px);
		}
	}
	@keyframes drift-a {
		0%,
		100% {
			translate: 0 0;
		}
		30% {
			translate: 46px -18px;
		}
		62% {
			translate: 12px 26px;
		}
	}
	@keyframes drift-b {
		0%,
		100% {
			translate: 0 0;
		}
		35% {
			translate: -40px 14px;
		}
		70% {
			translate: -8px -22px;
		}
	}
</style>
