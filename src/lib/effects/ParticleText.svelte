<script module lang="ts">
	export type ParticleTextIntro = 'gather' | 'rain' | 'spiral' | 'scan';
	export type ParticleTextShape = 'circle' | 'square' | 'line';
	export type ParticleTextTrigger = 'mount' | 'hover' | 'click';
	export type ParticleTextHighlightMode = 'motion' | 'gradient';
	export type ParticleTextStyle = Record<string, string | number | null | undefined>;

	interface Target {
		x: number;
		y: number;
		/** Glyph coverage at the point, 0 to 1. */
		weight: number;
	}

	interface Particle {
		/** Where it is drawn now. */
		x: number;
		y: number;
		/** Where it rests, inside the text. */
		homeX: number;
		homeY: number;
		/** Where its intro starts. */
		fromX: number;
		fromY: number;
		weight: number;
		/** Position in the highlight gradient, 0 to 1. */
		tone: number;
		/** Fixed random numbers: seed spreads timing, depth spreads distances and drift. */
		seed: number;
		depth: number;
		delay: number;
		/** Click burst: offset from home and velocity. */
		offX: number;
		offY: number;
		velX: number;
		velY: number;
		/** Line shape: heading and length. */
		angle: number;
		length: number;
		/** Spiral intro: polar position around the centre, and the turns it unwinds. */
		radius: number;
		heading: number;
		startRadius: number;
		twist: number;
	}

	const TONES = 12; // colour steps between the resting and the highlight colour
	const FADES = 8; // opacity steps while an intro fades particles in
	const HEAT_RANGE = 36; // px away from home that lights a particle fully
	const HEAT_DEADZONE = 3;
	const TAU = Math.PI * 2;
	const REST_ANGLE = -Math.PI / 4;
	const BURST_SPRING = 18;
	const BURST_DAMPING = 7.5;
	const SCAN_FADE = [0, 0.12, 0.42, 0.78, 1, 0.78, 0.42, 0.12, 0];
	// opacity share the intro starts from, by intro
	const FADE_FLOOR: Record<ParticleTextIntro, number> = {
		gather: 0,
		rain: 0.55,
		spiral: 0.45,
		scan: 0.35
	};
	const UNITLESS =
		/^(opacity|zIndex|fontWeight|lineHeight|flex|flexGrow|flexShrink|order|scale|aspectRatio)$/;

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
	const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
	const easeInFall = (t: number) => t ** 1.7;
	const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
	const fadeAlpha = (level: number) => 0.35 + (0.65 * level) / (FADES - 1);
	/** Folds an angle into -90deg to 90deg: a line looks the same turned half a circle. */
	const foldHalfTurn = (angle: number) =>
		(((angle % Math.PI) + Math.PI * 1.5) % Math.PI) - Math.PI / 2;
	const sizeOf = (particleSize: number) => Math.max(0.1, Number(particleSize) || 0);

	function inline(style: string | ParticleTextStyle | undefined) {
		if (typeof style !== 'object' || !style) return style || undefined;
		return (
			Object.entries(style)
				.filter(([, value]) => value != null && value !== '')
				.map(([key, value]) => {
					const name = key.startsWith('--')
						? key
						: key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
					return `${name}:${typeof value === 'number' && !UNITLESS.test(key) ? `${value}px` : value}`;
				})
				.join(';') || undefined
		);
	}

	/** A CSS font size such as 'clamp(3rem, 12vw, 8rem)' as px, by measuring it in place. */
	function fontPx(
		size: number | string,
		host: HTMLElement,
		weight: number | string,
		family: string
	) {
		if (typeof size === 'number') return size;
		const probe = document.createElement('span');
		probe.textContent = 'M';
		Object.assign(probe.style, {
			position: 'absolute',
			visibility: 'hidden',
			pointerEvents: 'none',
			fontSize: size,
			fontWeight: String(weight),
			fontFamily: family
		});
		host.append(probe);
		const px = parseFloat(getComputedStyle(probe).fontSize) || 96;
		probe.remove();
		return px;
	}

	async function loadFont(font: string) {
		await document.fonts?.load(font).catch(() => {});
		await document.fonts?.ready;
	}

	/** Draws the text off screen and returns a thinned grid of the points it covers, centred in the box. */
	async function sampleGlyphs(options: {
		text: string;
		weight: number | string;
		family: string;
		size: number;
		boxWidth: number;
		boxHeight: number;
		step: number;
		stale: () => boolean;
	}): Promise<Target[] | null> {
		const { weight, family, boxWidth, boxHeight, step, stale } = options;
		let size = options.size;
		let font = `${weight} ${size}px ${family}`;
		await loadFont(font);
		if (stale()) return null;

		const canvas = document.createElement('canvas');
		const ctx = canvas.getContext('2d', { willReadFrequently: true });
		if (!ctx) return null;

		const content = options.text || ' ';
		ctx.font = font;
		let metrics = ctx.measureText(content);
		const room = boxWidth * 0.92;
		if (metrics.width > room) {
			size = Math.max(18, size * (room / metrics.width));
			font = `${weight} ${size}px ${family}`;
			await loadFont(font);
			if (stale()) return null;
			ctx.font = font;
			metrics = ctx.measureText(content);
		}

		const left = Math.ceil(metrics.actualBoundingBoxLeft || 0);
		const right = Math.ceil(metrics.actualBoundingBoxRight || metrics.width);
		const ascent = Math.ceil(metrics.actualBoundingBoxAscent || size * 0.78);
		const descent = Math.ceil(metrics.actualBoundingBoxDescent || size * 0.22);
		const pad = Math.max(12, Math.ceil(size * 0.08));
		canvas.width = Math.max(1, left + right) + pad * 2;
		canvas.height = Math.max(1, ascent + descent) + pad * 2;

		// resizing a canvas resets its state
		ctx.font = font;
		ctx.textBaseline = 'alphabetic';
		ctx.fillStyle = '#ffffff';
		ctx.fillText(content, pad - left, pad + ascent);

		const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
		const originX = boxWidth / 2 - width / 2;
		const originY = boxHeight / 2 - height / 2;
		const targets: Target[] = [];
		for (let y = 0; y < height; y += step)
			for (let x = 0; x < width; x += step) {
				const alpha = data[(y * width + x) * 4 + 3];
				if (alpha > 40) targets.push({ x: originX + x, y: originY + y, weight: alpha / 255 });
			}

		const limit = clamp(Math.floor((boxWidth * boxHeight) / 90), 900, 5200);
		const stride = Math.max(1, Math.ceil(targets.length / limit));
		return targets.filter((_, index) => index % stride === 0);
	}

	/** Adds one batch of same-looking particles to the current path and paints it. */
	function plot(
		ctx: CanvasRenderingContext2D,
		group: Particle[],
		size: number,
		shape: ParticleTextShape
	) {
		ctx.beginPath();
		if (shape === 'line') {
			for (const p of group) {
				const dx = Math.cos(p.angle) * p.length * 0.5;
				const dy = Math.sin(p.angle) * p.length * 0.5;
				ctx.moveTo(p.x - dx, p.y - dy);
				ctx.lineTo(p.x + dx, p.y + dy);
			}
			ctx.stroke();
			return;
		}
		for (const p of group) {
			const d = shape === 'square' ? size : Math.max(0.6, size * (0.75 + p.weight * 0.45));
			if (shape === 'square' || d <= 2.1) {
				ctx.rect(p.x - d / 2, p.y - d / 2, d, d);
			} else {
				ctx.moveTo(p.x + d / 2, p.y);
				ctx.arc(p.x, p.y, d / 2, 0, TAU);
			}
		}
		ctx.fill();
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';

	interface Props {
		/** One line; it is shrunk to fit the box when too wide. */
		text?: string;
		/** In px. */
		particleSize?: number;
		/** Pixels between sampled points; lower makes more particles. */
		density?: number;
		/** Colour at rest; any CSS colour, 'currentColor' follows the text colour. */
		color?: string;
		/** Colour of particles in motion, of the glow and of the scan line. */
		highlightColor?: string;
		/** 'motion' lights particles while they are away from home, 'gradient' blends the colour across the text. */
		highlightMode?: ParticleTextHighlightMode;
		shape?: ParticleTextShape;
		intro?: ParticleTextIntro;
		/** How far particles start from home in the gather and spiral intros, in px. */
		scatter?: number;
		/** Time for the text to form, in ms. */
		gatherDuration?: number;
		/** Longest delay before a particle starts moving, in ms. */
		stagger?: number;
		/** Pressing blows particles away from the pointer, and they spring back. */
		clickBurst?: boolean;
		burstStrength?: number;
		/** How hard the pointer pushes particles away, in px. */
		pointerRepel?: number;
		/** How far the pointer reaches, in px. */
		repelRadius?: number;
		/** Size of the resting wobble, in px. */
		idleDrift?: number;
		/** What plays the intro again after the first time. */
		trigger?: ParticleTextTrigger;
		/** A number is px; a string is any CSS size. */
		fontSize?: number | string;
		fontWeight?: number | string;
		/** 'inherit' takes the font of the surroundings. */
		fontFamily?: string;
		/** A soft bloom in the highlight colour. */
		glow?: boolean;
		class?: string;
		style?: string | ParticleTextStyle;
	}

	type Config = Required<Omit<Props, 'class' | 'style'>>;

	let {
		text = 'NU UI',
		particleSize = 2,
		density = 4,
		color = 'currentColor',
		highlightColor = '#19b378',
		highlightMode = 'motion',
		shape = 'circle',
		intro = 'gather',
		scatter = 180,
		gatherDuration = 1600,
		stagger = 420,
		clickBurst = true,
		burstStrength = 1,
		pointerRepel = 40,
		repelRadius = 120,
		idleDrift = 0.7,
		trigger = 'mount',
		fontSize = 'clamp(3rem, 12vw, 8rem)',
		fontWeight = 800,
		fontFamily = 'inherit',
		glow = true,
		class: className,
		style
	}: Props = $props();

	let host: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set while mounted: restarts the draw loop after a prop changed
	let wake = () => {};

	// the loop reads the props through this, a frame at a time
	const live: Config = $derived({
		text,
		particleSize,
		density,
		color,
		highlightColor,
		highlightMode,
		shape,
		intro,
		scatter,
		gatherDuration,
		stagger,
		clickBurst,
		burstStrength,
		pointerRepel,
		repelRadius,
		idleDrift,
		trigger,
		fontSize,
		fontWeight,
		fontFamily,
		glow
	});

	$effect(() => {
		void live;
		wake();
	});

	onMount(() => {
		const ctx = canvas.getContext('2d');
		const glowLayer = document.createElement('canvas');
		const glowCtx = glowLayer.getContext('2d');
		const probe = document.createElement('canvas');
		probe.width = probe.height = 1;
		const probeCtx = probe.getContext('2d', { willReadFrequently: true });
		if (!ctx || !glowCtx || !probeCtx) return; // no canvas: leave the box empty

		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		let reduced = motion.matches;
		let particles: Particle[] = [];
		let loop = 0; // frame id of the draw loop
		let queued = 0; // frame id of a sampling waiting to start
		let build = 0; // bumped to drop a sampling that was overtaken
		let replay = true; // the next sampling starts with the intro
		let sampledLayout = '';
		let sampledText = '';
		let sampledSize = '';
		let forming = false;
		let formStart = 0;
		let formIntro: ParticleTextIntro = 'gather';
		let bursting = false;
		let width = 0;
		let height = 0;
		let dpr = 1;
		let lastTime = 0;
		let visible = true;
		let alive = true;
		let paletteKey = '';
		let palette: string[] = [];
		let glowColor = '#000000';
		let accent = { r: 0, g: 0, b: 0 };
		const bounds = { left: 0, right: 0, top: 0, bottom: 0 };
		const swirl = { x: 0, y: 0, aspect: 1 };
		const scan = { from: 0, to: 0, top: 0, bottom: 0, duration: 1 };
		const pointer = { active: false, x: 0, y: 0, smoothX: 0, smoothY: 0 };
		// particles sorted by opacity step and colour step, so each batch is drawn in one path
		const buckets: Particle[][] = Array.from({ length: TONES * FADES }, () => []);

		const familyOf = (cfg: Config) =>
			!cfg.fontFamily || cfg.fontFamily === 'inherit'
				? getComputedStyle(host).fontFamily || 'sans-serif'
				: cfg.fontFamily;
		const layoutKey = (cfg: Config) =>
			[cfg.text, cfg.fontSize, cfg.fontWeight, familyOf(cfg), cfg.density].join('|');
		const sizeKey = () => {
			const rect = host.getBoundingClientRect();
			return `${Math.floor(rect.width)}x${Math.floor(rect.height)}@${Math.min(devicePixelRatio || 1, 2)}`;
		};

		/** Any CSS colour as rgb, by painting it; unknown values come out black. */
		const toRgb = (value: string) => {
			probeCtx.clearRect(0, 0, 1, 1);
			probeCtx.fillStyle = '#000000';
			probeCtx.fillStyle = value;
			probeCtx.fillRect(0, 0, 1, 1);
			const [r, g, b] = probeCtx.getImageData(0, 0, 1, 1).data;
			return { r, g, b };
		};

		function refreshPalette(cfg: Config) {
			const ink = getComputedStyle(host).color || '#000000';
			const resolve = (value: string) =>
				!value || /^(currentcolor|inherit)$/i.test(value.trim()) ? ink : value;
			const resting = resolve(cfg.color);
			const lit = resolve(cfg.highlightColor);
			if (`${resting}|${lit}` === paletteKey) return;
			paletteKey = `${resting}|${lit}`;
			const from = toRgb(resting);
			accent = toRgb(lit);
			glowColor = `rgb(${accent.r}, ${accent.g}, ${accent.b})`;
			palette = Array.from({ length: TONES }, (_, i) => {
				const t = i / (TONES - 1);
				const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
				return `rgb(${mix(from.r, accent.r)}, ${mix(from.g, accent.g)}, ${mix(from.b, accent.b)})`;
			});
		}

		const travelTime = (cfg: Config, p: Particle) => {
			if (reduced) return 1;
			if (formIntro === 'scan') return cfg.gatherDuration * 0.4;
			if (formIntro === 'rain') return cfg.gatherDuration * (0.45 + p.depth * 0.3);
			return cfg.gatherDuration;
		};

		/** Sends every particle to its starting place and lets it travel home. */
		function startIntro(initial: boolean) {
			const cfg = live;
			if (!particles.length) return;
			formIntro = cfg.intro;
			const spread = reduced ? 0 : cfg.scatter;
			const tall = Math.max(1, bounds.bottom - bounds.top);
			swirl.x = (bounds.left + bounds.right) / 2;
			swirl.y = (bounds.top + bounds.bottom) / 2;
			swirl.aspect = clamp(width / Math.max(1, height), 1, 2.5);
			scan.from = bounds.left - 24;
			scan.to = bounds.right + 24;
			scan.top = bounds.top - tall * 0.3;
			scan.bottom = bounds.bottom + tall * 0.3;
			scan.duration = Math.max(200, cfg.gatherDuration * 0.8);

			let reach = 1;
			if (formIntro === 'spiral')
				for (const p of particles) {
					const dx = p.homeX - swirl.x;
					const dy = (p.homeY - swirl.y) * swirl.aspect;
					p.radius = Math.hypot(dx, dy);
					p.heading = Math.atan2(dy, dx);
					reach = Math.max(reach, p.radius);
				}

			for (const p of particles) {
				let delay = p.seed * cfg.stagger;
				if (formIntro === 'rain') {
					p.fromX = p.homeX + (p.depth - 0.9) * 16;
					p.fromY = -12 - p.depth * 30 - p.seed * height * 0.22;
					delay = p.seed * cfg.stagger * 1.3;
				} else if (formIntro === 'spiral') {
					p.startRadius = p.radius * (1.04 + p.depth * 0.22) + spread * 0.3 * p.seed;
					p.twist = (1.5 + 2.6 * (1 - p.radius / reach)) * (0.85 + p.seed * 0.3);
					const angle = p.heading + p.twist;
					p.fromX = swirl.x + Math.cos(angle) * p.startRadius;
					p.fromY = swirl.y + (Math.sin(angle) * p.startRadius) / swirl.aspect;
				} else if (formIntro === 'scan') {
					const along = (p.homeX - scan.from) / Math.max(1, scan.to - scan.from);
					p.fromX = p.homeX + 3 + p.seed * 8;
					p.fromY = scan.top + ((p.seed * 7.31 + p.depth * 3.7) % 1) * (scan.bottom - scan.top);
					delay = along * scan.duration + p.seed * cfg.stagger * 0.15;
				} else {
					const angle = p.seed * TAU;
					const distance = spread * (0.35 + p.depth * 0.75);
					p.fromX = p.homeX + Math.cos(angle) * distance + (p.seed - 0.5) * spread * 0.45;
					p.fromY = p.homeY + Math.sin(angle) * distance + (p.depth - 0.9) * spread * 0.45;
				}
				p.delay = reduced ? 0 : delay;
				if (initial) {
					p.x = p.fromX;
					p.y = p.fromY;
				}
			}

			formStart = performance.now();
			forming = true;
			wakeLoop();
		}

		/** Kicks nearby particles away from a point; the spring in update() brings them back. */
		function burst(x: number, y: number) {
			const cfg = live;
			const strength = Math.max(0, Number(cfg.burstStrength) || 0);
			if (!strength || !particles.length) return;
			const reach = 90 + 70 * Math.sqrt(strength) + cfg.repelRadius * 0.25;
			for (const p of particles) {
				const dx = p.x - x;
				const dy = p.y - y;
				const distance = Math.hypot(dx, dy);
				if (distance > reach) continue;
				const falloff = 1 - distance / reach;
				const power = 950 * strength * (0.2 + 0.8 * falloff * falloff) * (0.65 + p.depth * 0.45);
				const angle = Math.atan2(dy, dx) + (p.seed - 0.5) * 0.9;
				p.velX += Math.cos(angle) * power;
				p.velY += Math.sin(angle) * power;
			}
			bursting = true;
			wakeLoop();
		}

		/** Moves every particle one frame and sorts it into a bucket. Returns whether anything is still going on. */
		function update(now: number, cfg: Config) {
			const dt = lastTime ? clamp((now - lastTime) / 1000, 0, 0.05) : 1 / 60;
			lastTime = now;
			refreshPalette(cfg);

			// blend factors per frame, so motion looks the same at any frame rate
			const frames = Math.max(dt * 60, 0.001);
			const follow = reduced ? 1 : 1 - 0.78 ** frames;
			const chase = 1 - 0.82 ** frames;
			const turn = 1 - 0.72 ** frames;
			pointer.smoothX += (pointer.x - pointer.smoothX) * chase;
			pointer.smoothY += (pointer.y - pointer.smoothY) * chase;

			const repelling = pointer.active && !reduced && cfg.pointerRepel > 0 && cfg.repelRadius > 0;
			const drifting = !reduced && cfg.idleDrift > 0;
			const byMotion = cfg.highlightMode !== 'gradient';
			const lines = cfg.shape === 'line';
			const floor = forming ? FADE_FLOOR[formIntro] : 0;
			const time = now * 0.001;
			const restLength = Math.max(
				2,
				sizeOf(cfg.particleSize) * 0.8 + Math.max(2, Math.floor(Number(cfg.density) || 0)) * 0.7
			);
			let arrived = true;
			let moving = false;
			let settling = false;

			for (const bucket of buckets) bucket.length = 0;

			for (const p of particles) {
				let goalX = p.homeX;
				let goalY = p.homeY;
				let progress = 1;
				let hidden = false;

				if (forming) {
					const local = (now - formStart - p.delay) / Math.max(1, travelTime(cfg, p));
					progress = clamp(local, 0, 1);
					if (formIntro === 'scan' && local < 0) hidden = true;
					if (formIntro === 'spiral') {
						const eased = easeInOutCubic(progress);
						const radius = p.startRadius + (p.radius - p.startRadius) * eased;
						const angle = p.heading + p.twist * (1 - eased);
						goalX = swirl.x + Math.cos(angle) * radius;
						goalY = swirl.y + (Math.sin(angle) * radius) / swirl.aspect;
					} else {
						const eased = formIntro === 'rain' ? easeInFall(progress) : easeOutCubic(progress);
						goalX = p.fromX + (p.homeX - p.fromX) * eased;
						goalY = p.fromY + (p.homeY - p.fromY) * eased;
					}
					if (progress < 1) arrived = false;
				} else if (drifting) {
					goalX += Math.sin(time * 0.9 + p.seed * 10) * cfg.idleDrift * p.depth;
					goalY += Math.cos(time * 0.75 + p.depth * 10) * cfg.idleDrift * p.depth;
				}

				if (bursting) {
					p.velX += (-BURST_SPRING * p.offX - BURST_DAMPING * p.velX) * dt;
					p.velY += (-BURST_SPRING * p.offY - BURST_DAMPING * p.velY) * dt;
					p.offX += p.velX * dt;
					p.offY += p.velY * dt;
					if (
						Math.abs(p.offX) + Math.abs(p.offY) > 0.05 ||
						Math.abs(p.velX) + Math.abs(p.velY) > 1
					) {
						settling = true;
					} else {
						p.offX = p.offY = p.velX = p.velY = 0;
					}
					goalX += p.offX;
					goalY += p.offY;
				}

				if (repelling) {
					const dx = goalX - pointer.smoothX;
					const dy = goalY - pointer.smoothY;
					const distance = Math.hypot(dx, dy);
					if (distance > 0 && distance < cfg.repelRadius) {
						const force = (1 - distance / cfg.repelRadius) ** 2 * cfg.pointerRepel;
						goalX += (dx / distance) * force;
						goalY += (dy / distance) * force;
					}
				}

				const stepX = (goalX - p.x) * follow;
				const stepY = (goalY - p.y) * follow;
				p.x += stepX;
				p.y += stepY;
				if (Math.abs(stepX) + Math.abs(stepY) > 0.02) moving = true;

				if (lines) {
					// strokes lean into their motion and relax to a diagonal hatch
					const speed = Math.hypot(stepX, stepY) / frames;
					const aim = speed > 0.3 ? Math.atan2(stepY, stepX) : REST_ANGLE;
					const offset = foldHalfTurn(aim - p.angle);
					p.angle += offset * turn;
					if (Math.abs(offset) > 0.01) moving = true;
					p.length = restLength + Math.min(restLength * 4, speed * 1.6);
				}

				if (hidden) continue;

				const heat = byMotion
					? clamp((Math.hypot(p.x - p.homeX, p.y - p.homeY) - HEAT_DEADZONE) / HEAT_RANGE, 0, 1)
					: p.tone;
				const tone = Math.round(heat * (TONES - 1));
				const fade = Math.round((floor + (1 - floor) * progress) * (FADES - 1));
				buckets[fade * TONES + tone].push(p);
			}

			if (forming && arrived) forming = false;
			if (bursting && !settling) bursting = false;
			return forming || moving || repelling || drifting || bursting;
		}

		/** The scan intro's bright line; returns whether it is still on screen. */
		const drawScanLine = (now: number, cfg: Config) => {
			const progress = (now - formStart) / scan.duration;
			if (formIntro !== 'scan' || progress < 0 || progress > 1.3 || reduced) return false;
			const x = scan.from + (scan.to - scan.from) * clamp(progress, 0, 1);
			const gradient = ctx.createLinearGradient(0, scan.top, 0, scan.bottom);
			SCAN_FADE.forEach((level, i) => {
				gradient.addColorStop(
					i / (SCAN_FADE.length - 1),
					`rgba(${accent.r}, ${accent.g}, ${accent.b}, ${level})`
				);
			});
			ctx.globalAlpha = clamp(progress / 0.08, 0, 1) * clamp((1.3 - progress) / 0.3, 0, 1) * 0.85;
			ctx.fillStyle = gradient;
			if (cfg.glow) {
				ctx.shadowColor = glowColor;
				ctx.shadowBlur = 8 * dpr;
			}
			ctx.fillRect(x - 0.75, scan.top, 1.5, scan.bottom - scan.top);
			ctx.shadowBlur = 0;
			ctx.shadowColor = 'transparent';
			ctx.globalAlpha = 1;
			return true;
		};

		/** Paints the buckets; returns whether the scan line is still moving. */
		const render = (now: number, cfg: Config) => {
			const size = sizeOf(cfg.particleSize);
			const lines = cfg.shape === 'line';
			const strokeWidth = Math.max(1, size * 0.65);

			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.globalAlpha = 1;
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			if (lines) {
				ctx.lineWidth = strokeWidth;
				ctx.lineCap = 'round';
			}

			if (cfg.glow) {
				// the lit particles go on their own layer so only they bloom
				glowCtx.setTransform(1, 0, 0, 1, 0, 0);
				glowCtx.clearRect(0, 0, glowLayer.width, glowLayer.height);
				glowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
				glowCtx.fillStyle = glowColor;
				glowCtx.strokeStyle = glowColor;
				glowCtx.lineWidth = strokeWidth;
				glowCtx.lineCap = 'round';
				let lit = false;
				for (let fade = 0; fade < FADES; fade++)
					for (let tone = 1; tone < TONES; tone++) {
						const group = buckets[fade * TONES + tone];
						if (!group.length) continue;
						glowCtx.globalAlpha = (tone / (TONES - 1)) * fadeAlpha(fade);
						plot(glowCtx, group, size, cfg.shape);
						lit = true;
					}
				glowCtx.globalAlpha = 1;
				if (lit) {
					ctx.shadowColor = glowColor;
					ctx.shadowBlur = (3 + size * 1.5) * dpr;
					ctx.drawImage(glowLayer, 0, 0, width, height);
					ctx.shadowBlur = 0;
					ctx.shadowColor = 'transparent';
				}
			}

			for (let fade = 0; fade < FADES; fade++) {
				ctx.globalAlpha = fadeAlpha(fade);
				for (let tone = 0; tone < TONES; tone++) {
					const group = buckets[fade * TONES + tone];
					if (!group.length) continue;
					if (lines) ctx.strokeStyle = palette[tone];
					else ctx.fillStyle = palette[tone];
					plot(ctx, group, size, cfg.shape);
				}
			}
			ctx.globalAlpha = 1;

			return drawScanLine(now, cfg);
		};

		const draw = (now: number) => {
			const cfg = live;
			const busy = update(now, cfg);
			return render(now, cfg) || busy;
		};

		function frame(now: number) {
			loop = 0;
			if (!alive) return;
			const cfg = live;
			const key = layoutKey(cfg);
			if (key !== sampledLayout) {
				queueSampling(cfg.text !== sampledText);
				sampledLayout = key;
				sampledText = cfg.text;
			}
			if (draw(now) && visible && alive) loop = requestAnimationFrame(frame);
		}

		function wakeLoop() {
			if (loop || !visible || !alive) return;
			lastTime = 0;
			loop = requestAnimationFrame(frame);
		}
		wake = wakeLoop;

		async function sample() {
			const cfg = live;
			const id = ++build;
			const rect = host.getBoundingClientRect();
			const boxWidth = Math.floor(rect.width);
			const boxHeight = Math.floor(rect.height);
			sampledSize = sizeKey();
			sampledLayout = layoutKey(cfg);
			sampledText = cfg.text;
			if (boxWidth <= 0 || boxHeight <= 0) return;

			const family = familyOf(cfg);
			const targets = await sampleGlyphs({
				text: cfg.text,
				weight: cfg.fontWeight,
				family,
				size: fontPx(cfg.fontSize, host, cfg.fontWeight, family),
				boxWidth,
				boxHeight,
				step: Math.max(2, Math.floor(cfg.density)),
				stale: () => id !== build || !alive
			});
			if (!targets) return;

			const withIntro = replay && !reduced;
			replay = false;
			width = boxWidth;
			height = boxHeight;
			dpr = Math.min(devicePixelRatio || 1, 2);
			canvas.width = glowLayer.width = Math.max(1, Math.floor(width * dpr));
			canvas.height = glowLayer.height = Math.max(1, Math.floor(height * dpr));

			bounds.left = bounds.top = Infinity;
			bounds.right = bounds.bottom = -Infinity;
			for (const t of targets) {
				bounds.left = Math.min(bounds.left, t.x);
				bounds.right = Math.max(bounds.right, t.x);
				bounds.top = Math.min(bounds.top, t.y);
				bounds.bottom = Math.max(bounds.bottom, t.y);
			}
			if (!targets.length) {
				bounds.left = bounds.right = width / 2;
				bounds.top = bounds.bottom = height / 2;
			}

			particles = targets.map((t, index) => {
				const seed = ((index * 9301 + 49297) % 233280) / 233280;
				return {
					x: t.x,
					y: t.y,
					homeX: t.x,
					homeY: t.y,
					fromX: t.x,
					fromY: t.y,
					weight: t.weight,
					tone: clamp(t.x / Math.max(1, width) + (seed - 0.5) * 0.35, 0, 1),
					seed,
					depth: 0.45 + (((index * 233 + 97) % 1000) / 1000) * 0.9,
					delay: 0,
					offX: 0,
					offY: 0,
					velX: 0,
					velY: 0,
					angle: REST_ANGLE,
					length: 0,
					radius: 0,
					heading: 0,
					startRadius: 0,
					twist: 0
				};
			});
			bursting = false;

			if (!pointer.active) {
				pointer.x = pointer.smoothX = width / 2;
				pointer.y = pointer.smoothY = height / 2;
			}

			if (withIntro) startIntro(true);
			else forming = false;

			draw(performance.now());
			wakeLoop();
		}

		function queueSampling(withIntro: boolean) {
			if (withIntro) replay = true;
			if (queued) cancelAnimationFrame(queued);
			queued = requestAnimationFrame(() => {
				queued = 0;
				void sample();
			});
		}

		const localPoint = (event: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			return { x: event.clientX - rect.left, y: event.clientY - rect.top };
		};

		function track(event: PointerEvent) {
			Object.assign(pointer, localPoint(event));
			if (!pointer.active) {
				pointer.smoothX = pointer.x;
				pointer.smoothY = pointer.y;
			}
			pointer.active = true;
			wakeLoop();
		}

		const events = new AbortController();
		const { signal } = events;
		motion.addEventListener(
			'change',
			(event) => {
				reduced = event.matches;
				if (reduced) {
					forming = bursting = false;
					for (const p of particles) {
						[p.x, p.y] = [p.homeX, p.homeY];
						p.offX = p.offY = p.velX = p.velY = 0;
					}
				}
				wakeLoop();
			},
			{ signal }
		);
		canvas.addEventListener(
			'pointerenter',
			(event) => {
				track(event);
				if (live.trigger === 'hover') startIntro(false);
			},
			{ signal }
		);
		canvas.addEventListener('pointermove', track, { signal });
		canvas.addEventListener(
			'pointerleave',
			() => {
				pointer.active = false;
				wakeLoop();
			},
			{ signal }
		);
		canvas.addEventListener(
			'pointerdown',
			(event) => {
				const cfg = live;
				if (cfg.trigger === 'click' || !cfg.clickBurst || reduced) return;
				const { x, y } = localPoint(event);
				burst(x, y);
			},
			{ signal }
		);
		canvas.addEventListener(
			'click',
			() => {
				if (live.trigger === 'click') startIntro(false);
			},
			{ signal }
		);

		const resizeObserver = new ResizeObserver(() => {
			if (sizeKey() !== sampledSize) queueSampling(false);
		});
		resizeObserver.observe(host);

		const visibility = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			wakeLoop();
		});
		visibility.observe(host);

		// a theme switch can change what 'currentColor' means
		const themeObserver = new MutationObserver(wakeLoop);
		for (const node of [document.documentElement, document.body])
			themeObserver.observe(node, {
				attributes: true,
				attributeFilter: ['class', 'style', 'data-theme']
			});
		matchMedia('(prefers-color-scheme: dark)').addEventListener('change', wakeLoop, { signal });

		void sample();

		return () => {
			alive = false;
			build++;
			wake = () => {};
			events.abort();
			resizeObserver.disconnect();
			visibility.disconnect();
			themeObserver.disconnect();
			cancelAnimationFrame(loop);
			cancelAnimationFrame(queued);
		};
	});
</script>

<div bind:this={host} class={['particle-text', className]} style={inline(style)}>
	<canvas bind:this={canvas} class="canvas" aria-hidden="true"></canvas>
	<span class="sr-only">{text}</span>
</div>

<style>
	.particle-text {
		position: relative;
		isolation: isolate;
		display: block;
		width: 100%;
		height: 100%;
		min-height: 240px;
		overflow: hidden;
		touch-action: pan-y;
	}
	.canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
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
