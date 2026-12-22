<script module lang="ts">
	export interface CircularCarouselItem {
		src: string;
		/** Announced to screen readers. */
		alt?: string;
		title?: string;
		subtitle?: string;
	}

	export type CircularCarouselPreset = 'cylinder' | 'orbit' | 'wheel' | 'panorama';
	export type CircularCarouselIntro = 'assemble' | 'rise' | 'spin' | 'none';
	export type CircularCarouselAutoplay = 'drift' | 'step' | 'off';

	type Vec3 = [number, number, number];

	/** What a preset fixes about the geometry. */
	interface Layout {
		axis: 'x' | 'y';
		tilt: number;
		perspective: number;
		curve: number;
		/** Multiplies the card pitch, to open orbit-style rings up. */
		spread: number;
		/** Cards face the centre, so the camera sits inside the ring. */
		inward: boolean;
		/** Cards keep facing the viewer as the ring turns. */
		billboard: boolean;
		backfaces: boolean;
		/** Cards beyond this many steps from the front are not drawn (wheel only); 0 draws all. */
		window: number;
	}

	/** One vertical (or horizontal) strip of a card; bending a card means placing several strips. */
	interface Tile {
		index: number;
		total: number;
		start: number;
		end: number;
		size: number;
		move: string;
	}

	interface Press {
		id: number;
		x: number;
		y: number;
		angle: number;
		moved: boolean;
		origin: number;
		samples: { time: number; angle: number }[];
	}

	interface Spin {
		angle: number;
		velocity: number;
		/** Angle a spring is pulling toward, or null when free. */
		target: number | null;
		/** Sign of the autoplay direction. */
		dir: number;
		press: Press | null;
		drag: boolean;
		hover: boolean;
		pointer: { inside: boolean; x: number; y: number };
		yaw: number;
		pitch: number;
		intro: { type: CircularCarouselIntro; start: number } | null;
		introDone: boolean;
		holdUntil: number;
		stepAt: number;
		suppressClick: boolean;
		wheelTimer: ReturnType<typeof setTimeout> | undefined;
		/** Scale that fits the ring in the box. */
		fit: number;
		shift: number;
		/** Distance cards start below or beside their place for the "rise" intro. */
		drop: number;
		last: number;
	}

	interface Settings {
		count: number;
		step: number;
		radius: number;
		layout: Layout;
		axis: 'x' | 'y';
		tilt: number;
		perspective: number;
		cardW: number;
		cardH: number;
		intro: CircularCarouselIntro;
		autoplay: CircularCarouselAutoplay;
		speed: number;
		interval: number;
		draggable: boolean;
		momentum: number;
		snap: boolean;
		pauseOnHover: boolean;
		parallax: number;
		stretch: number;
		depthFade: number;
		captions: boolean;
		reduced: boolean;
	}

	/** Old images fading out while a same-length list of new ones takes their place. */
	interface Leaving {
		id: number;
		items: CircularCarouselItem[];
		delays: number[];
	}

	export const DEFAULT_ITEMS: CircularCarouselItem[] = [
		{
			src: '/effects/demo/night-sky.webp',
			alt: 'Langit malam dengan awan gelap',
			title: 'Langit Malam',
			subtitle: 'Langit'
		},
		{
			src: '/effects/demo/day-landscape.webp',
			alt: 'Ladang kuning di bawah langit biru',
			title: 'Hamparan Ladang',
			subtitle: 'Lanskap'
		},
		{
			src: '/effects/demo/day-portrait.webp',
			alt: 'Dermaga kayu yang menjorok ke laut',
			title: 'Dermaga Pagi',
			subtitle: 'Pesisir'
		},
		{
			src: '/effects/demo/night-landscape.webp',
			alt: 'Ladang kuning diterangi bulan',
			title: 'Ladang Bulan',
			subtitle: 'Lanskap'
		},
		{
			src: '/effects/demo/poster.webp',
			alt: 'Pita cahaya ungu yang berkilau',
			title: 'Pita Cahaya',
			subtitle: 'Abstrak'
		},
		{
			src: '/effects/demo/day-sky.webp',
			alt: 'Awan dan cahaya jam keemasan',
			title: 'Awan Senja',
			subtitle: 'Langit'
		},
		{
			src: '/effects/demo/night-portrait.webp',
			alt: 'Dermaga saat senja',
			title: 'Dermaga Senja',
			subtitle: 'Pesisir'
		},
		{
			src: '/effects/demo/person.webp',
			alt: 'Seorang pria berjaket kotak-kotak',
			title: 'Potret',
			subtitle: 'Studio'
		}
	];

	const presets: Record<CircularCarouselPreset, Layout> = {
		cylinder: {
			axis: 'y',
			tilt: -5,
			perspective: 2500,
			curve: 1,
			spread: 1,
			inward: false,
			billboard: false,
			backfaces: true,
			window: 0
		},
		orbit: {
			axis: 'y',
			tilt: -16,
			perspective: 1500,
			curve: 0,
			spread: 1.45,
			inward: false,
			billboard: true,
			backfaces: false,
			window: 0
		},
		wheel: {
			axis: 'x',
			tilt: 0,
			perspective: 1800,
			curve: 0,
			spread: 1,
			inward: false,
			billboard: false,
			backfaces: true,
			window: 1.7
		},
		panorama: {
			axis: 'y',
			tilt: 0,
			perspective: 0,
			curve: 1,
			spread: 1,
			inward: true,
			billboard: false,
			backfaces: false,
			window: 0
		}
	};

	// the wheel and panorama fade out at the edges of the box
	const edgeMasks: Partial<Record<CircularCarouselPreset, string>> = {
		wheel: 'linear-gradient(to bottom, transparent, #000 18%, #000 82%, transparent)',
		panorama: 'linear-gradient(to right, transparent, #000 12%, #000 88%, transparent)'
	};

	const introLength: Record<CircularCarouselIntro, number> = {
		assemble: 1500,
		rise: 1400,
		spin: 1800,
		none: 0
	};
	// strips per bendable card, and the px they overlap so no seam shows between them
	const STRIPS = 8;
	const STRIP_OVERLAP = 2.5;
	const DRAG_THRESHOLD = 5;
	const SPRING = 118;
	const SETTLE_SPEED = 9;
	const CAPTION_SPACE = 76;
	const SWAP_LENGTH = 700;
	const SWAP_SPREAD = 420;
	const RAD = Math.PI / 180;
	const digitReel = '0123456789'.split('');

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	/** Degrees folded into -180..180. */
	const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;
	const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);
	const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5);

	const rotateX = (p: Vec3, degrees: number): Vec3 => {
		const [c, s] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
		return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
	};
	const rotateY = (p: Vec3, degrees: number): Vec3 => {
		const [c, s] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
		return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
	};
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';

	interface Props {
		/** Images around the ring; a new list of the same length crossfades card by card. */
		items?: CircularCarouselItem[];
		preset?: CircularCarouselPreset;
		/** How the ring arrives; ignored with reduced motion. */
		intro?: CircularCarouselIntro;
		/** In px. */
		cardWidth?: number;
		/** Width divided by height. */
		aspectRatio?: number;
		/** Space between cards, in px. */
		gap?: number;
		/** 0 keeps cards flat, 1 bends them around the ring; the preset decides when left out. */
		curve?: number;
		/** Camera pitch in degrees; the preset decides when left out. */
		tilt?: number;
		/** CSS perspective in px; the preset decides when left out. */
		perspective?: number;
		autoplay?: CircularCarouselAutoplay;
		/** Drift speed, in degrees per second. */
		speed?: number;
		/** Seconds between steps, for `autoplay="step"`. */
		interval?: number;
		direction?: 'left' | 'right';
		draggable?: boolean;
		/** How long a flick keeps gliding, 0 to 1. */
		momentum?: number;
		/** Settle on a card after dragging. */
		snap?: boolean;
		pauseOnHover?: boolean;
		/** Bring the clicked card to the front. */
		focusOnClick?: boolean;
		/** How far the ring leans toward the pointer, 0 to 1. */
		parallax?: number;
		/** How much the ring swells while spinning fast, 0 to 1. */
		stretch?: number;
		/** How strongly far cards fade toward `fadeColor`, 0 to 1. */
		depthFade?: number;
		/** Match this to the surface behind the carousel. */
		fadeColor?: string;
		/** Darkness of the backs of the cards, 0 to 1. */
		innerShade?: number;
		/** In px. */
		cornerRadius?: number;
		/** Title, subtitle and a counter under the ring. */
		captions?: boolean;
		onChange?: (index: number) => void;
		onItemClick?: (item: CircularCarouselItem, index: number) => void;
		class?: string;
		style?: string;
	}

	let {
		items = DEFAULT_ITEMS,
		preset = 'cylinder',
		intro = 'rise',
		cardWidth = 220,
		aspectRatio = 1,
		gap = 25,
		curve,
		tilt,
		perspective,
		autoplay = 'drift',
		speed = 14,
		interval = 3,
		direction = 'left',
		draggable = true,
		momentum = 0.6,
		snap = true,
		pauseOnHover = true,
		focusOnClick = true,
		parallax = 0.3,
		stretch = 0.5,
		depthFade = 0.55,
		fadeColor = 'var(--nu-canvas, #ffffff)',
		innerShade = 0.6,
		cornerRadius = 12,
		captions = false,
		onChange,
		onItemClick,
		class: className,
		style
	}: Props = $props();

	const incoming = $derived(items && items.length ? items : DEFAULT_ITEMS);
	// what is on the ring right now; lags `incoming` until the new images have loaded
	let list = $state.raw<CircularCarouselItem[]>(untrack(() => incoming));
	let leaving = $state.raw<Leaving | null>(null);
	let reduced = $state(false);
	let ready = $state(false);
	let dragging = $state(false);
	let active = $state(0);

	let root = $state<HTMLDivElement>();
	let stage = $state<HTMLDivElement>();
	let camera = $state<HTMLDivElement>();
	let ring = $state<HTMLDivElement>();
	const cards: (HTMLDivElement | null)[] = [];
	let wake: () => void = () => {};
	let measure: () => void = () => {};

	const count = $derived(list.length);
	const shape = $derived<CircularCarouselPreset>(presets[preset] ? preset : 'cylinder');
	const layout = $derived(presets[shape]);
	const axis = $derived(layout.axis);
	const tiltDeg = $derived(tilt ?? layout.tilt);
	const curveAmount = $derived(layout.billboard ? 0 : clamp(curve ?? layout.curve, 0, 1));

	const cardW = $derived(Math.max(40, cardWidth));
	const cardH = $derived(cardW / clamp(aspectRatio, 0.2, 5));
	// the card's extent along the direction of travel
	const along = $derived(axis === 'x' ? cardH : cardW);
	const step = $derived(360 / count);

	// radius of the ring: between a polygon of flat cards and a smooth arc, depending on `curve`
	const radius = $derived.by(() => {
		const n = Math.max(count, 3);
		const pitch = (along + gap) * layout.spread;
		const chord = pitch / (2 * Math.sin(Math.PI / n));
		const arc = (n * pitch) / (2 * Math.PI);
		return Math.max(chord + (arc - chord) * curveAmount, along * 0.6);
	});

	const tiles: Tile[] = $derived.by(() => {
		const total = curveAmount > 0.001 ? STRIPS : 1;
		const length = along / total;
		const bend = curveAmount > 0.001 ? radius / curveAmount : 0;
		return Array.from({ length: total }, (_, index) => {
			const start = index * length - (index > 0 ? STRIP_OVERLAP / 2 : 0);
			const end = (index + 1) * length + (index < total - 1 ? STRIP_OVERLAP / 2 : 0);
			const center = (start + end) / 2 - along / 2;
			const alpha = bend ? center / bend : 0;
			const shift = bend ? bend * Math.sin(alpha) : center;
			const sink = bend ? bend * (1 - Math.cos(alpha)) : 0;
			const depth = layout.inward ? sink : -sink;
			const turn = ((layout.inward ? -alpha : alpha) * 180) / Math.PI;
			const move =
				axis === 'x'
					? `translate3d(0px, ${shift}px, ${depth}px) rotateX(${-turn}deg)`
					: `translate3d(${shift}px, 0px, ${depth}px) rotateY(${turn}deg)`;
			return { index, total, start, end, size: end - start, move };
		});
	});

	// flat cards need a back face; the panorama is seen from inside and has none
	const faces = $derived(
		layout.backfaces
			? [
					...tiles.map((tile) => ({ tile, back: false })),
					...tiles.map((tile) => ({ tile, back: true }))
				]
			: tiles.map((tile) => ({ tile, back: false }))
	);

	const settings: Settings = $derived({
		count,
		step,
		radius,
		layout,
		axis,
		tilt: tiltDeg,
		perspective: layout.inward ? radius : (perspective ?? layout.perspective),
		cardW,
		cardH,
		intro: reduced ? 'none' : intro in introLength ? intro : 'rise',
		autoplay: reduced ? 'off' : autoplay,
		speed,
		interval: Math.max(0.5, interval),
		draggable,
		momentum: clamp(momentum, 0, 1),
		snap,
		pauseOnHover,
		parallax: reduced ? 0 : clamp(parallax, 0, 1),
		stretch: reduced ? 0 : clamp(stretch, 0, 1),
		depthFade: clamp(depthFade, 0, 1),
		captions,
		reduced
	});

	const spin: Spin = {
		angle: 0,
		velocity: 0,
		target: null,
		dir: 0,
		press: null,
		drag: false,
		hover: false,
		pointer: { inside: false, x: 0, y: 0 },
		yaw: 0,
		pitch: 0,
		intro: null,
		introDone: false,
		holdUntil: 0,
		stepAt: 0,
		suppressClick: false,
		wheelTimer: undefined,
		fit: 1,
		shift: 0,
		drop: 0,
		last: 0
	};

	// dragging a panorama (seen from inside) turns it the other way
	const dragSign = $derived(layout.inward ? -1 : 1);
	const directionSign = $derived((direction === 'right' ? 1 : -1) * dragSign);
	spin.dir = untrack(() => directionSign);

	$effect(() => {
		const value = directionSign;
		untrack(() => {
			spin.dir = value;
			wake();
		});
	});

	// Preload before showing: a new list of another length restarts the intro, one of the same length crossfades.
	const sourcesKey = $derived(incoming.map((item) => item.src).join('|'));

	$effect(() => {
		void sourcesKey;
		let cancelled = false;
		untrack(() => {
			const next = incoming;
			const crossfade = ready && next.length === list.length;
			if (!crossfade) {
				ready = false;
				leaving = null;
				list = next;
			}
			const load = (src: string) =>
				new Promise<void>((resolve) => {
					const image = new Image();
					image.decoding = 'async';
					image.onload = () => (image.decode ? image.decode().then(resolve, resolve) : resolve());
					image.onerror = () => resolve();
					image.src = src;
				});
			// a slow image must not hold the carousel back forever
			const patience = new Promise<void>((resolve) => setTimeout(resolve, 2400));
			Promise.race([Promise.all(next.slice(0, 16).map((item) => load(item.src))), patience]).then(
				() => {
					if (cancelled) return;
					if (crossfade) {
						const previous = list;
						if (!settings.reduced && previous !== next) {
							leaving = {
								id: (leaving?.id || 0) + 1,
								items: previous,
								// cards near the front swap first
								delays: previous.map(
									(_, index) =>
										(Math.abs(wrap(index * settings.step + spin.angle)) / 180) * SWAP_SPREAD
								)
							};
						}
						list = next;
						wake();
						return;
					}
					spin.introDone = false;
					spin.intro = null;
					ready = true;
					wake();
				}
			);
		});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		if (!leaving) return;
		const timer = setTimeout(() => (leaving = null), SWAP_LENGTH + SWAP_SPREAD + 80);
		return () => clearTimeout(timer);
	});

	onMount(() => {
		const query = matchMedia('(prefers-reduced-motion: reduce)');
		const syncReduced = () => (reduced = query.matches);
		syncReduced();
		query.addEventListener('change', syncReduced);
		const stopQuery = () => query.removeEventListener('change', syncReduced);

		const [rootEl, stageEl, cameraEl, ringEl] = [root, stage, camera, ring];
		if (!rootEl || !stageEl || !cameraEl || !ringEl) return stopQuery;
		let frame = 0;
		let visible = true;

		const nearest = (angle: number) => Math.round(angle / settings.step) * settings.step;

		// Fits the whole ring (projected through the perspective) into the box and centres it.
		measure = () => {
			const s = settings;
			const rect = rootEl.getBoundingClientRect();
			if (!rect.width || !rect.height) return;
			const room = s.captions ? CAPTION_SPACE : 0;
			const width = rect.width * 0.94;
			const height = (rect.height - room) * 0.92;
			const P = s.perspective;
			let minX = Infinity;
			let maxX = -Infinity;
			let minY = Infinity;
			let maxY = -Infinity;
			if (s.layout.inward) {
				[minX, maxX, minY, maxY] = [-width / 2, width / 2, -s.cardH / 2, s.cardH / 2];
			} else {
				const corners: [number, number][] = [
					[-s.cardW / 2, -s.cardH / 2],
					[s.cardW / 2, -s.cardH / 2],
					[-s.cardW / 2, s.cardH / 2],
					[s.cardW / 2, s.cardH / 2]
				];
				const limit = s.layout.window ? s.layout.window * s.step : 180;
				for (let a = -limit; a <= limit; a += limit / 24) {
					for (const [cx, cy] of corners) {
						let p: Vec3;
						if (s.axis === 'x') {
							p = rotateY(rotateX([cx, cy, s.radius], -a), s.tilt);
						} else if (s.layout.billboard) {
							const c = rotateY([0, 0, s.radius], a);
							p = rotateX([c[0] + cx, cy, c[2]], s.tilt);
						} else {
							p = rotateX(rotateY([cx, cy, s.radius], a), s.tilt);
						}
						p = [p[0], p[1], p[2] - s.radius];
						if (p[2] >= P * 0.95) continue; // behind the camera
						const k = P / (P - p[2]);
						minX = Math.min(minX, p[0] * k);
						maxX = Math.max(maxX, p[0] * k);
						minY = Math.min(minY, p[1] * k);
						maxY = Math.max(maxY, p[1] * k);
					}
				}
			}
			const fit = Math.min(1, width / Math.max(maxX - minX, 1), height / Math.max(maxY - minY, 1));
			spin.fit = fit;
			spin.shift = -((minY + maxY) / 2) * fit - room / 2;
			spin.drop =
				s.axis === 'x' ? (rect.width / fit) * 0.55 + s.cardW : (rect.height / fit) * 0.55 + s.cardH;
			stageEl.style.perspective = `${P}px`;
			stageEl.style.transform = `translate3d(0, ${spin.shift}px, 0) scale(${fit})`;
		};

		/** Per-card intro offsets: `radius` scales its distance from the centre, `lift` pushes it aside. */
		const introPose = (elapsed: number, landing: number) => {
			if (!spin.intro) return { radius: 1, lift: 0 };
			const reach = Math.abs(wrap(landing + spin.angle));
			switch (spin.intro.type) {
				case 'assemble': {
					const p = easeOutQuart(clamp((elapsed - (reach / 180) * 420) / 1080, 0, 1));
					return { radius: 1 + 0.6 * (1 - p), lift: 0 };
				}
				case 'rise': {
					const p = easeOutQuint(clamp((elapsed - (reach / 180) * 480) / 900, 0, 1));
					return { radius: 1, lift: (1 - p) * spin.drop };
				}
				case 'spin': {
					const p = easeOutQuart(clamp(elapsed / introLength.spin, 0, 1));
					return { radius: 1 + 0.28 * (1 - p), lift: 0 };
				}
				default:
					return { radius: 1, lift: 0 };
			}
		};

		/** Physics: returns true while something is still moving. */
		const advance = (s: Settings, dt: number, now: number) => {
			if (!spin.introDone && ready) {
				if (!spin.intro) {
					if (s.intro === 'none') spin.introDone = true;
					else spin.intro = { type: s.intro, start: now };
				}
				if (spin.intro && now - spin.intro.start >= introLength[spin.intro.type]) {
					spin.intro = null;
					spin.introDone = true;
				}
			}

			const paused = (s.pauseOnHover && spin.hover) || spin.drag || now < spin.holdUntil;
			const cruise = s.autoplay === 'drift' && !paused && !spin.intro ? s.speed * spin.dir : 0;
			let busy = Boolean(spin.intro) || spin.drag;

			if (spin.drag || spin.intro) {
				spin.velocity = spin.drag ? spin.velocity : 0;
			} else if (spin.target !== null) {
				// critically damped spring toward the target angle
				const damping = 2 * Math.sqrt(SPRING);
				for (let remaining = dt; remaining > 0;) {
					const h = Math.min(remaining, 1 / 240);
					spin.velocity += (SPRING * (spin.target - spin.angle) - damping * spin.velocity) * h;
					spin.angle += spin.velocity * h;
					remaining -= h;
				}
				if (Math.abs(spin.target - spin.angle) < 0.004 && Math.abs(spin.velocity) < 0.03) {
					[spin.angle, spin.velocity, spin.target] = [spin.target, 0, null];
				}
				busy = true;
			} else {
				const tau = 0.18 + s.momentum * 1.5;
				spin.velocity += (cruise - spin.velocity) * (1 - Math.exp(-dt / tau));
				spin.angle += spin.velocity * dt;
				if (cruise === 0 && s.snap && Math.abs(spin.velocity) < SETTLE_SPEED) {
					spin.target = nearest(spin.angle);
				}
				busy = busy || cruise !== 0 || Math.abs(spin.velocity) > 0.01 || spin.target !== null;
			}

			if (s.autoplay === 'step' && !paused && !spin.intro && spin.introDone) {
				if (!spin.stepAt) spin.stepAt = now + s.interval * 1000;
				if (now >= spin.stepAt) {
					spin.target = (spin.target ?? nearest(spin.angle)) + s.step * spin.dir;
					spin.stepAt = now + s.interval * 1000;
				}
				busy = true;
			} else {
				spin.stepAt = 0;
			}

			if (now < spin.holdUntil) busy = true;

			// the whole ring leans toward the pointer
			const ease = 1 - Math.exp(-dt / 0.35);
			const aimYaw = spin.pointer.inside ? spin.pointer.x * s.parallax * 9 : 0;
			const aimPitch = spin.pointer.inside ? -spin.pointer.y * s.parallax * 6 : 0;
			spin.yaw += (aimYaw - spin.yaw) * ease;
			spin.pitch += (aimPitch - spin.pitch) * ease;
			if (Math.abs(aimYaw - spin.yaw) > 0.01 || Math.abs(aimPitch - spin.pitch) > 0.01) busy = true;

			return busy;
		};

		/** Writes every transform for the current state. */
		const draw = (s: Settings, now: number) => {
			const elapsed = spin.intro ? now - spin.intro.start : 0;
			const swell = 1 + s.stretch * 0.12 * Math.min(1, Math.abs(spin.velocity) / 420);
			let introSpin = 0;
			if (spin.intro?.type === 'spin') {
				introSpin = -300 * spin.dir * (1 - easeOutQuart(clamp(elapsed / introLength.spin, 0, 1)));
			} else if (spin.intro?.type === 'assemble') {
				introSpin =
					-32 * spin.dir * (1 - easeOutQuart(clamp(elapsed / introLength.assemble, 0, 1)));
			}
			const angle = spin.angle + introSpin;
			const R = s.radius * swell;

			if (s.axis === 'x') {
				cameraEl.style.transform = `translate3d(0, 0, ${-R}px) rotateY(${s.tilt + spin.yaw}deg) rotateX(${spin.pitch}deg)`;
				ringEl.style.transform = `rotateX(${-angle}deg)`;
			} else if (s.layout.inward) {
				cameraEl.style.transform = `translate3d(0, 0, ${s.perspective - 1}px) rotateX(${s.tilt + spin.pitch}deg) rotateY(${spin.yaw}deg)`;
				ringEl.style.transform = `rotateY(${angle}deg)`;
			} else {
				cameraEl.style.transform = `translate3d(0, 0, ${-R}px) rotateX(${s.tilt + spin.pitch}deg) rotateY(${spin.yaw}deg)`;
				ringEl.style.transform = `rotateY(${angle}deg)`;
			}

			for (let index = 0; index < s.count; index++) {
				const card = cards[index];
				if (!card) continue;
				const base = index * s.step;
				const pose = introPose(elapsed, base);
				const r = R * pose.radius;
				let transform: string;
				if (s.axis === 'x') transform = `rotateX(${-base}deg) translateZ(${r}px)`;
				else if (s.layout.inward) transform = `rotateY(${base}deg) translateZ(${-r}px)`;
				else {
					transform = `rotateY(${base}deg) translateZ(${r}px)`;
					if (s.layout.billboard) transform += ` rotateY(${-(base + angle)}deg)`;
				}
				if (pose.lift)
					transform +=
						s.axis === 'x' ? ` translateX(${pose.lift}px)` : ` translateY(${pose.lift}px)`;
				card.style.transform = transform;

				// 1 at the front, 0 at the back: far cards fade toward fadeColor
				const world = wrap(base + angle);
				const facing = Math.cos(world * RAD);
				if (s.layout.inward) card.style.visibility = Math.abs(world) > 86 ? 'hidden' : '';
				card.style.setProperty(
					'--cc-depth',
					(s.depthFade * Math.pow((1 - facing) / 2, 1.25)).toFixed(3)
				);
			}

			const front = ((Math.round(-spin.angle / s.step) % s.count) + s.count) % s.count || 0;
			if (front !== active) {
				active = front;
				onChange?.(front);
			}
		};

		const tick = (now: number) => {
			frame = 0;
			const dt = spin.last ? Math.min((now - spin.last) / 1000, 0.05) : 1 / 60;
			spin.last = now;
			const busy = advance(settings, dt, now);
			draw(settings, now);
			if (busy && visible && !document.hidden) frame = requestAnimationFrame(tick);
			else spin.last = 0;
		};

		const pause = () => {
			cancelAnimationFrame(frame);
			frame = 0;
			spin.last = 0;
		};
		wake = () => {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const onVisibility = () => (document.hidden ? pause() : wake());
		const resizeObserver = new ResizeObserver(() => {
			measure();
			wake();
		});
		resizeObserver.observe(rootEl);
		const intersection = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			if (visible) wake();
			else pause();
		});
		intersection.observe(rootEl);

		// horizontal trackpad swipes turn the ring; vertical ones keep scrolling the page
		const onWheel = (event: WheelEvent) => {
			const s = settings;
			const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : 0;
			if (!s.draggable || !delta) return;
			event.preventDefault();
			const sign = s.layout.inward ? -1 : 1;
			const perPixel = 180 / (Math.PI * s.radius * spin.fit);
			spin.target = null;
			spin.angle -= delta * perPixel * sign;
			spin.velocity = -delta * perPixel * sign * 30;
			spin.holdUntil = performance.now() + 1600;
			clearTimeout(spin.wheelTimer);
			spin.wheelTimer = setTimeout(() => {
				if (settings.snap) spin.target = nearest(spin.angle + spin.velocity * 0.12);
				wake();
			}, 140);
			wake();
		};
		rootEl.addEventListener('wheel', onWheel, { passive: false });
		document.addEventListener('visibilitychange', onVisibility);

		measure();
		draw(settings, performance.now());
		wake();

		return () => {
			pause();
			resizeObserver.disconnect();
			intersection.disconnect();
			clearTimeout(spin.wheelTimer);
			rootEl.removeEventListener('wheel', onWheel);
			document.removeEventListener('visibilitychange', onVisibility);
			stopQuery();
			wake = () => {};
			measure = () => {};
		};
	});

	$effect(() => {
		void [radius, cardW, cardH, tiltDeg, perspective, preset, captions, count];
		untrack(() => {
			measure();
			wake();
		});
	});

	$effect(() => {
		void [settings, list, leaving, tiles, active, ready, dragging];
		untrack(() => wake());
	});

	function focusIndex(index: number) {
		// aim at the nearest equivalent angle so the ring takes the short way round
		let target = -index * settings.step;
		target += 360 * Math.round((spin.angle - target) / 360);
		spin.target = target;
		spin.holdUntil = performance.now() + 2800;
		wake();
	}

	function stepBy(delta: number) {
		const s = settings;
		const base = spin.target ?? Math.round(spin.angle / s.step) * s.step;
		spin.target = base - delta * s.step * (s.layout.inward ? -1 : 1);
		spin.holdUntil = performance.now() + 2800;
		wake();
	}

	function updatePointer(event: PointerEvent) {
		if (!root) return;
		const rect = root.getBoundingClientRect();
		spin.pointer.x = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
		spin.pointer.y = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
	}

	function onpointerdown(event: PointerEvent) {
		spin.suppressClick = false;
		if (!draggable || event.button !== 0) return;
		spin.press = {
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			angle: spin.angle,
			moved: false,
			origin: 0,
			samples: [{ time: performance.now(), angle: spin.angle }]
		};
	}

	function onpointermove(event: PointerEvent) {
		if (event.pointerType === 'mouse') {
			spin.pointer.inside = true;
			updatePointer(event);
		}
		const press = spin.press;
		if (!press || press.id !== event.pointerId) return wake();
		const s = settings;
		const delta = s.axis === 'x' ? event.clientY - press.y : event.clientX - press.x;
		const across = s.axis === 'x' ? event.clientX - press.x : event.clientY - press.y;
		if (!press.moved) {
			if (Math.abs(delta) < DRAG_THRESHOLD) return;
			// a mostly perpendicular touch is a page scroll, not a drag
			if (Math.abs(across) > Math.abs(delta) * 1.2 && event.pointerType !== 'mouse') {
				spin.press = null;
				return;
			}
			press.moved = true;
			press.origin = delta;
			spin.drag = true;
			spin.target = null;
			spin.velocity = 0;
			dragging = true;
			try {
				root?.setPointerCapture(event.pointerId);
			} catch {
				// capture is a nicety; the drag still works without it
			}
		}
		const perPixel = 180 / (Math.PI * s.radius * spin.fit);
		spin.angle = press.angle + (delta - press.origin) * perPixel * (s.layout.inward ? -1 : 1);
		const now = performance.now();
		press.samples.push({ time: now, angle: spin.angle });
		// release velocity comes from the last ~110ms of movement
		while (press.samples.length > 2 && now - press.samples[0].time > 110) press.samples.shift();
		wake();
	}

	function onpointerup(event: PointerEvent) {
		const press = spin.press;
		if (!press || press.id !== event.pointerId) return;
		spin.press = null;
		if (!press.moved) return;
		spin.drag = false;
		dragging = false;
		spin.suppressClick = true;
		const s = settings;
		const [first, last] = [press.samples[0], press.samples[press.samples.length - 1]];
		const span = (last.time - first.time) / 1000;
		const velocity = span > 0.008 ? clamp((last.angle - first.angle) / span, -1400, 1400) : 0;
		spin.velocity = velocity;
		if (Math.abs(velocity) > 60) spin.dir = Math.sign(velocity);
		const coasting =
			s.autoplay === 'drift' && !(s.pauseOnHover && spin.hover && event.pointerType === 'mouse');
		if (s.snap && !coasting) {
			const tau = 0.18 + s.momentum * 1.5;
			spin.target = Math.round((spin.angle + velocity * tau * 0.55) / s.step) * s.step;
		}
		wake();
	}

	function onpointerenter(event: PointerEvent) {
		if (event.pointerType !== 'mouse') return;
		spin.hover = true;
		wake();
	}

	function onpointerleave(event: PointerEvent) {
		if (event.pointerType === 'mouse') {
			spin.hover = false;
			spin.pointer.inside = false;
		}
		wake();
	}

	function onclick(event: MouseEvent) {
		// the click that ends a drag is not a selection
		if (spin.suppressClick) {
			spin.suppressClick = false;
			return;
		}
		const card = (event.target as HTMLElement).closest('[data-index]');
		if (!card) return;
		const index = Number(card.getAttribute('data-index'));
		if (focusOnClick) focusIndex(index);
		onItemClick?.(list[index], index);
	}

	function onkeydown(event: KeyboardEvent) {
		const [forward, backward] =
			axis === 'x' ? ['ArrowDown', 'ArrowUp'] : ['ArrowRight', 'ArrowLeft'];
		if (event.key === forward) stepBy(1);
		else if (event.key === backward) stepBy(-1);
		else if (event.key === 'Home') focusIndex(0);
		else if (event.key === 'End') focusIndex(count - 1);
		else if (event.key === 'Enter' || event.key === ' ') onItemClick?.(list[active], active);
		else return;
		event.preventDefault();
	}

	const current = $derived(list[active] || list[0]);
	const nameOf = (item: CircularCarouselItem | undefined, index: number) =>
		item?.title || item?.alt || `Gambar ${index + 1}`;
	const announcement = $derived(`${nameOf(current, active)}, ${active + 1} dari ${count}`);
	const activeDigits = $derived(
		String(active + 1)
			.padStart(2, '0')
			.split('')
	);

	// strip placement; `back` strips are mirrored copies for the reverse side of a flat card
	function tileStyle(tile: Tile, back: boolean) {
		const flip = axis === 'x' ? ' rotateX(180deg)' : ' rotateY(180deg)';
		const box =
			axis === 'x'
				? `left: ${-cardW / 2}px; top: ${-tile.size / 2}px; width: ${cardW}px; height: ${tile.size}px;`
				: `left: ${-tile.size / 2}px; top: ${-cardH / 2}px; width: ${tile.size}px; height: ${cardH}px;`;
		return `${box} transform: ${tile.move + (back ? flip : '')};`;
	}

	// only the first and last strip of a card keep rounded corners
	function frameStyle(tile: Tile, back: boolean) {
		const strip = back ? tile.total - 1 - tile.index : tile.index;
		const [first, last] = [strip === 0, strip === tile.total - 1];
		const r = 'var(--cc-radius)';
		const corners =
			axis === 'x'
				? `${first ? r : 0} ${first ? r : 0} ${last ? r : 0} ${last ? r : 0}`
				: `${first ? r : 0} ${last ? r : 0} ${last ? r : 0} ${first ? r : 0}`;
		return `height: ${axis === 'x' ? tile.size : cardH}px; border-radius: ${corners};`;
	}

	// every strip shows the same full-size photo, offset so the strips line up into one picture
	function photoStyle(tile: Tile, back: boolean) {
		const offset = back ? along - tile.end : tile.start;
		return axis === 'x'
			? `left: 0px; top: ${-offset}px; width: ${cardW}px; height: ${cardH}px;`
			: `left: ${-offset}px; top: 0px; width: ${cardW}px; height: ${cardH}px;`;
	}

	const edgeMask = $derived(
		edgeMasks[shape]
			? `mask-image: ${edgeMasks[shape]}; -webkit-mask-image: ${edgeMasks[shape]};`
			: undefined
	);
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	bind:this={root}
	class={['circular-carousel', className]}
	{style}
	style:--cc-fade={fadeColor}
	style:--cc-radius="{Math.max(0, cornerRadius)}px"
	style:--cc-inner={(1 - clamp(innerShade, 0, 1)).toFixed(3)}
	role="region"
	aria-roledescription="korosel"
	aria-label="Korosel gambar"
	tabindex="0"
	data-axis={axis}
	data-ready={ready || undefined}
	data-draggable={draggable || undefined}
	data-dragging={dragging || undefined}
	{onpointerdown}
	{onpointermove}
	{onpointerup}
	onpointercancel={onpointerup}
	{onpointerenter}
	{onpointerleave}
	{onclick}
	{onkeydown}
>
	<div class="mask" style={edgeMask}>
		<div bind:this={stage} class="stage">
			<div bind:this={camera} class="camera">
				<div bind:this={ring} class="ring">
					{#each list as item, index (index)}
						<div
							bind:this={cards[index]}
							class="card"
							data-index={index}
							role="group"
							aria-roledescription="slide"
							aria-label="{nameOf(item, index)}, {index + 1} dari {count}"
						>
							{#each faces as face (`${face.back ? 'b' : 'f'}${face.tile.index}`)}
								<div class="tile" style={tileStyle(face.tile, face.back)} aria-hidden="true">
									<div class="frame" style={frameStyle(face.tile, face.back)}>
										<img
											class="photo"
											src={item.src}
											alt=""
											draggable="false"
											decoding="async"
											style={photoStyle(face.tile, face.back)}
										/>
										{#if leaving && leaving.items[index]}
											{#key leaving.id}
												<img
													class="photo leaving"
													src={leaving.items[index].src}
													alt=""
													draggable="false"
													decoding="async"
													style="{photoStyle(face.tile, face.back)} animation-delay: {Math.round(
														leaving.delays[index]
													)}ms;"
												/>
											{/key}
										{/if}
										{#if face.back}<div class="shade inner"></div>{/if}
										<div class="shade depth"></div>
									</div>
								</div>
							{/each}
						</div>
					{/each}
				</div>
			</div>
		</div>
	</div>
	{#if captions && current}
		<div class="captions" aria-hidden="true">
			{#key active}
				<span class="title">
					{current.title || current.alt}
					{#if current.subtitle}<span class="subtitle">{current.subtitle}</span>{/if}
				</span>
			{/key}
			<span class="counter">
				<span class="digits">
					{#each activeDigits as digit, index (index)}
						<span class="digit">
							<span class="reel" style="transform: translateY({-Number(digit) * 10}%);">
								{#each digitReel as n (n)}<span>{n}</span>{/each}
							</span>
						</span>
					{/each}
				</span>
				<span class="slash">/</span>
				<span>{String(count).padStart(2, '0')}</span>
			</span>
		</div>
	{/if}
	<div class="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
</div>

<style>
	.circular-carousel {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		outline: none;
		user-select: none;
		touch-action: pan-y;
		-webkit-tap-highlight-color: transparent;
	}
	.circular-carousel[data-axis='x'] {
		touch-action: pan-x;
	}
	.circular-carousel[data-draggable] {
		cursor: grab;
	}
	.circular-carousel[data-dragging] {
		cursor: grabbing;
	}
	.circular-carousel:focus-visible {
		box-shadow: inset 0 0 0 2px rgb(25 179 120 / 0.55);
	}

	.mask {
		position: absolute;
		inset: 0;
	}
	/* hidden until the images are in, so the ring never builds itself in front of the user */
	.stage {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		opacity: 0;
		transition: opacity 450ms ease;
	}
	.circular-carousel[data-ready] .stage {
		opacity: 1;
	}
	.camera,
	.ring,
	.card {
		transform-style: preserve-3d;
	}
	.camera {
		position: relative;
		width: 0;
		height: 0;
	}
	.ring,
	.card {
		position: absolute;
		top: 0;
		left: 0;
		width: 0;
		height: 0;
	}

	.tile {
		position: absolute;
		outline: 1px solid transparent;
		-webkit-backface-visibility: hidden;
		backface-visibility: hidden;
	}
	.frame {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		overflow: hidden;
	}
	.photo {
		position: absolute;
		display: block;
		max-width: none;
		object-fit: cover;
		pointer-events: none;
		user-select: none;
		-webkit-user-drag: none;
	}
	.photo.leaving {
		animation: leave 700ms cubic-bezier(0.33, 1, 0.68, 1) both;
	}
	.shade {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.shade.inner {
		background: #0a0a0a;
		opacity: var(--cc-inner);
	}
	.shade.depth {
		background: var(--cc-fade);
		opacity: var(--cc-depth, 0);
	}

	.captions {
		position: absolute;
		right: 0;
		bottom: 22px;
		left: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 0 16px;
		color: var(--nu-ink, #0a0a0a);
		font-family: var(--nu-font-sans, inherit);
		text-align: center;
		pointer-events: none;
		animation: reveal 900ms ease both;
	}
	.title {
		display: flex;
		flex-direction: column;
		align-items: center;
		max-width: 100%;
		font-size: 15px;
		font-weight: 500;
		line-height: 1.35;
		animation: rise-in 520ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.subtitle {
		font-weight: 400;
		opacity: 0.6;
	}
	.counter {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-size: 12px;
		line-height: 1;
		font-variant-numeric: tabular-nums;
		opacity: 0.5;
	}
	.digits {
		display: inline-flex;
	}
	.digit {
		display: inline-block;
		height: 1em;
		overflow: hidden;
	}
	.reel {
		display: flex;
		flex-direction: column;
		transition: transform 600ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.reel span {
		height: 1em;
	}
	.slash {
		opacity: 0.6;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	@keyframes rise-in {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}
	@keyframes leave {
		to {
			opacity: 0;
		}
	}
	@keyframes reveal {
		from {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.stage,
		.reel {
			transition: none;
		}
		.captions,
		.title {
			animation: none;
		}
	}
</style>
