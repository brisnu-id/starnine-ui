<script module lang="ts">
	export type TextLoopShape = 'wave' | 'circle' | 'infinity' | 'arch' | 'line';
	export type TextLoopDirection = 'forward' | 'reverse';

	// the path is drawn in a fixed view box that the svg scales to its width
	const viewW = 1200;
	const viewH = 520;
	const cx = viewW / 2;
	const cy = viewH / 2;
	const edgePad = 6;
	const fadeSteps = 8;
	const maxFling = 2600;
	const maxBoost = 1600;

	const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const wrap = (value: number, length: number) => ((value % length) + length) % length;
	/** Half the height left for the curve once the ribbon fits in the view box. */
	const room = (ribbonWidth: number) => Math.max(20, cy - Math.max(0, ribbonWidth) / 2 - edgePad);
	const circleRadius = (curviness: number, ribbonWidth: number) =>
		Math.min(90 + Math.max(0, curviness) * 0.95, room(ribbonWidth));

	/** The built-in shapes; mirrored is the crossing ribbon's counterpart. */
	function shapePath(shape: TextLoopShape, curviness: number, ribbonWidth: number, mirrored = false) {
		const c = Math.max(0, curviness);
		const flip = mirrored ? -1 : 1;
		if (shape === 'circle') {
			const r = circleRadius(curviness, ribbonWidth);
			const [rx, ry] = mirrored ? [r * 1.22, r * 0.42] : [r, r];
			return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 1 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 1 ${cx - rx} ${cy} Z`;
		}
		if (shape === 'infinity') {
			const r = 150 + c * 1.4;
			const h = Math.min(60 + c * 0.95, room(ribbonWidth));
			return [
				`M ${cx} ${cy}`,
				`C ${cx + r * 0.55} ${cy - h} ${cx + r} ${cy - h} ${cx + r} ${cy}`,
				`C ${cx + r} ${cy + h} ${cx + r * 0.55} ${cy + h} ${cx} ${cy}`,
				`C ${cx - r * 0.55} ${cy - h} ${cx - r} ${cy - h} ${cx - r} ${cy}`,
				`C ${cx - r} ${cy + h} ${cx - r * 0.55} ${cy + h} ${cx} ${cy}`,
				'Z'
			].join(' ');
		}
		if (shape === 'arch') {
			const rise = Math.min(120 + c * 1.1, room(ribbonWidth) * 2) * flip;
			return `M 120 ${cy + rise / 2} Q ${cx} ${cy - rise * 1.5} ${viewW - 120} ${cy + rise / 2}`;
		}
		if (shape === 'line') return `M -320 ${cy} L ${viewW + 320} ${cy}`;
		const a = Math.min(c * 2.2, room(ribbonWidth) * 2) * flip;
		return `M -320 ${cy} Q -160 ${cy - a} 0 ${cy} T 320 ${cy} T 640 ${cy} T 960 ${cy} T 1280 ${cy} T ${viewW + 320} ${cy}`;
	}

	/** Gradient stops that fade both ends; empty when there is no fade. */
	function fadeStops(edgeFade: number) {
		const width = Math.min(1, Math.max(0, edgeFade)) * 0.3;
		if (width <= 0) return [];
		const ramp = Array.from({ length: fadeSteps + 1 }, (_, i) => i / fadeSteps);
		return [
			...ramp.map((t) => ({ offset: t * width, opacity: smootherstep(t) })),
			...ramp.reverse().map((t) => ({ offset: 1 - t * width, opacity: smootherstep(t) }))
		];
	}

	function parseHex(value?: string) {
		const match = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(String(value || '').trim());
		if (!match) return null;
		const hex = match[1].length === 3 ? match[1].replace(/./g, (ch) => ch + ch) : match[1];
		return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
	}

	/** Mix a hex colour towards white by amount, 0 to 1. */
	function tint(color: string, amount: number) {
		const rgb = parseHex(color);
		if (!rgb) return color;
		return `#${rgb.map((v) => Math.round(v + (255 - v) * amount).toString(16).padStart(2, '0')).join('')}`;
	}

	/** Ink or white, whichever reads on the given hex background. */
	function inkOn(color: string) {
		const rgb = parseHex(color);
		if (!rgb) return '#ffffff';
		const [r, g, b] = rgb.map((v) => {
			const c = v / 255;
			return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? '#0a0a0a' : '#ffffff';
	}
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { untrack } from 'svelte';

	interface Props {
		text?: string;
		shape?: TextLoopShape;
		/** Custom SVG path in a 1200 by 520 view box; overrides shape. */
		path?: string;
		/** In view box units per second. */
		speed?: number;
		direction?: TextLoopDirection;
		/** Between repeats of the text. */
		separator?: string;
		/** Depth of the curve. */
		curviness?: number;
		/** Rotation of the whole loop, in degrees. */
		tilt?: number;
		/** In view box units. */
		fontSize?: number;
		fontWeight?: number | string;
		letterSpacing?: number;
		uppercase?: boolean;
		/** Text colour; white on a ribbon, the text colour without one. */
		color?: string;
		/** Draw a band behind the text. */
		ribbon?: boolean;
		/** As a hex, so the crossing ribbon can be derived from it. */
		ribbonColor?: string;
		ribbonWidth?: number;
		/** Fade the ends of the loop, 0 to 1. */
		edgeFade?: number;
		pauseOnHover?: boolean;
		/** Add a second ribbon that crosses the first and runs the other way. */
		cross?: boolean;
		/** Defaults to a light tint of ribbonColor. */
		crossColor?: string;
		/** Angle between the two ribbons, in degrees. */
		crossAngle?: number;
		/** Drag and throw the text along the path. */
		draggable?: boolean;
		/** Speed-up from page scrolling; 0 switches it off. */
		scrollBoost?: number;
		/** Draw the letters as outlines. */
		outline?: boolean;
		outlineWidth?: number;
		class?: string;
		style?: string;
	}

	let {
		text = 'Satu Data ✦ Semua Layanan',
		shape = 'wave',
		path,
		speed = 90,
		direction = 'forward',
		separator = '✦',
		curviness = 90,
		tilt = 0,
		fontSize = 46,
		fontWeight = 800,
		letterSpacing = 2,
		uppercase = true,
		color,
		ribbon = true,
		ribbonColor = '#19b378',
		ribbonWidth = 86,
		edgeFade = 0,
		pauseOnHover = true,
		cross = false,
		crossColor,
		crossAngle = 16,
		draggable = false,
		scrollBoost = 0,
		outline = false,
		outlineWidth = 1.5,
		class: className,
		style
	}: Props = $props();

	let root: HTMLDivElement;
	let svg: SVGSVGElement;
	let track: SVGPathElement;
	let ruler: SVGTextElement;
	let head: SVGTextPathElement;
	let tail: SVGTextPathElement;
	let crossTrack = $state<SVGPathElement>();
	let crossHead = $state<SVGTextPathElement>();
	let crossTail = $state<SVGTextPathElement>();
	// how far along the path the text is, 0 to 1; kept when the loop is rebuilt
	let progress = 0;
	let metrics = $state({ length: 0, reps: 1, crossLength: 0, crossReps: 1 });

	const uid = $props.id();
	const id = `text-loop-${uid}`;
	const d = $derived(path || shapePath(shape, curviness, ribbonWidth));
	const crossD = $derived(
		!cross
			? ''
			: path || shapePath(shape, curviness, ribbonWidth, shape === 'wave' || shape === 'arch' || shape === 'circle')
	);
	const fade = $derived(fadeStops(edgeFade));
	const fill = $derived(color || (ribbon ? '#ffffff' : 'currentColor'));
	const half = $derived(cross ? crossAngle / 2 : 0);
	const mainAngle = $derived(tilt + half);
	const mainTurn = $derived(mainAngle ? `rotate(${mainAngle} ${cx} ${cy})` : undefined);
	const crossTurn = $derived(tilt - half ? `rotate(${tilt - half} ${cx} ${cy})` : undefined);
	const crossTape = $derived(crossColor || tint(ribbonColor, 0.62));
	const crossFill = $derived(ribbon ? inkOn(crossTape) : crossColor || 'currentColor');
	const crossDim = $derived(!ribbon && !crossColor ? 0.45 : 1);
	const unit = $derived(
		`${uppercase ? String(text).toUpperCase() : String(text)}${separator ? `\u00A0${separator}\u00A0` : '\u00A0\u00A0\u00A0'}`
	);
	const font = $derived(`font-size:${fontSize}px;font-weight:${fontWeight};letter-spacing:${letterSpacing}px`);
	const paint = (ink: string, opacity: number): Record<string, string | number> =>
		outline
			? { fill: 'none', stroke: ink, 'stroke-opacity': opacity, 'stroke-width': outlineWidth, 'stroke-linejoin': 'round' }
			: { fill: ink, 'fill-opacity': opacity };
	const mainPaint = $derived(paint(fill, 1));
	const crossPaint = $derived(paint(crossFill, crossDim));
	const loopText = $derived(unit.repeat(metrics.reps));
	const crossText = $derived(unit.repeat(metrics.crossReps));

	// repeat the text as often as fits the path; textLength then closes the last gap
	$effect(() => {
		void [d, crossD, unit, fontSize, fontWeight, letterSpacing];
		const crossNode = crossTrack;
		let cancelled = false;
		const measure = () => {
			if (cancelled) return;
			let length: number;
			let unitWidth: number;
			let crossLength: number;
			try {
				length = track.getTotalLength();
				unitWidth = ruler.getComputedTextLength();
				crossLength = crossNode?.isConnected ? crossNode.getTotalLength() : 0;
			} catch {
				return;
			}
			if (!length) return;
			const reps = (total: number) => (unitWidth > 0 ? Math.max(1, Math.round(total / unitWidth)) : 1);
			const next = { length, reps: reps(length), crossLength, crossReps: reps(crossLength) };
			const prev = untrack(() => metrics);
			if ((Object.keys(next) as (keyof typeof next)[]).some((key) => prev[key] !== next[key])) metrics = next;
		};
		measure();
		document.fonts?.ready.then(measure);
		return () => (cancelled = true);
	});

	$effect(() => {
		const { length, crossLength } = metrics;
		const crossPaths = cross && crossHead && crossTail && crossLength > 0 ? [crossHead, crossTail] : null;
		const options = {
			speed,
			direction,
			pauseOnHover,
			draggable,
			scrollBoost,
			circular: !path && shape === 'circle',
			angle: (mainAngle * Math.PI) / 180,
			radius: circleRadius(curviness, ribbonWidth)
		};
		if (!length) return;
		return untrack(() => run(length, crossLength, crossPaths, options));
	});

	function run(
		length: number,
		crossLength: number,
		crossPaths: SVGTextPathElement[] | null,
		o: {
			speed: number;
			direction: TextLoopDirection;
			pauseOnHover: boolean;
			draggable: boolean;
			scrollBoost: number;
			circular: boolean;
			angle: number;
			radius: number;
		}
	) {
		// two copies, one a full length behind, so the seam is never empty
		let travel = progress * length;
		const place = () => {
			const offset = wrap(travel, length);
			progress = offset / length;
			head.setAttribute('startOffset', String(offset));
			tail.setAttribute('startOffset', String(offset - length));
			if (crossPaths) {
				const back = wrap(-travel, crossLength);
				crossPaths[0].setAttribute('startOffset', String(back));
				crossPaths[1].setAttribute('startOffset', String(back - crossLength));
			}
		};
		place();

		// with reduced motion the text holds still but can still be dragged
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const sign = o.direction === 'reverse' ? -1 : 1;
		const base = still ? 0 : Math.max(0, o.speed) * sign;
		const hover = { scale: 1 };
		const boosting = o.scrollBoost > 0 && !still;
		let fling = 0;
		let boost = 0;
		let scrollSpeed = 0;
		let scrollAt = 0;
		let scrollPos = 0;
		let scrollSource: EventTarget | null = null;
		let dragging = false;
		let pointerId: number | null = null;
		let last = { x: 0, y: 0, t: 0 };
		let velocity = 0;
		let center = { x: 0, y: 0 };
		let running = false;

		const tick = (_: number, deltaMs: number) => {
			if (dragging) return;
			const dt = Math.min(0.05, deltaMs / 1000);
			fling *= Math.exp(-dt / 0.55);
			if (boosting) {
				if (performance.now() - scrollAt > 90) scrollSpeed *= Math.exp(-dt / 0.12);
				const target = clamp(scrollSpeed * o.scrollBoost * 0.35 * sign, -maxBoost, maxBoost);
				boost += (target - boost) * (1 - Math.exp(-dt / 0.18));
			}
			const v = base * hover.scale + fling + boost;
			if (Math.abs(v) < 0.01) return;
			travel += v * dt;
			place();
		};
		const start = () => {
			if (running || still) return;
			running = true;
			gsap.ticker.add(tick);
		};
		const stop = () => {
			if (!running) return;
			running = false;
			gsap.ticker.remove(tick);
		};

		const glide = (hovered: boolean) =>
			gsap.to(hover, {
				scale: hovered ? 0 : 1,
				duration: hovered ? 0.6 : 0.9,
				ease: hovered ? 'power2.out' : 'power2.inOut',
				overwrite: true
			});
		const enter = (event: PointerEvent) => {
			if (event.pointerType !== 'touch') glide(true);
		};
		const leave = () => glide(false);

		const down = (event: PointerEvent) => {
			if (event.pointerType === 'mouse' && event.button !== 0) return;
			dragging = true;
			pointerId = event.pointerId;
			root.setPointerCapture(event.pointerId);
			last = { x: event.clientX, y: event.clientY, t: performance.now() };
			velocity = base * hover.scale + fling + boost;
			const rect = svg.getBoundingClientRect();
			center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
			root.style.cursor = 'grabbing';
		};
		const move = (event: PointerEvent) => {
			if (!dragging || event.pointerId !== pointerId) return;
			const now = performance.now();
			let delta: number;
			if (o.circular) {
				// on a circle the drag turns the ring around its centre
				let turn =
					Math.atan2(event.clientY - center.y, event.clientX - center.x) -
					Math.atan2(last.y - center.y, last.x - center.x);
				if (turn > Math.PI) turn -= Math.PI * 2;
				if (turn < -Math.PI) turn += Math.PI * 2;
				delta = turn * o.radius;
			} else {
				// project the drag onto the tilted loop, in view box units
				const scale = viewW / (svg.getBoundingClientRect().width || viewW);
				delta = ((event.clientX - last.x) * Math.cos(o.angle) + (event.clientY - last.y) * Math.sin(o.angle)) * scale;
			}
			travel += delta;
			place();
			const dt = Math.max(1, now - last.t) / 1000;
			velocity = velocity * 0.6 + (delta / dt) * 0.4;
			last = { x: event.clientX, y: event.clientY, t: now };
		};
		const up = (event: PointerEvent) => {
			if (!dragging || event.pointerId !== pointerId) return;
			dragging = false;
			pointerId = null;
			root.style.cursor = '';
			if (still) return;
			const release = performance.now() - last.t > 90 ? 0 : clamp(velocity, -maxFling, maxFling);
			fling = release - (base * hover.scale + boost);
		};

		const scrolled = (event: Event) => {
			const source = event.target;
			const page = source === document || source === document.documentElement || source === document.body;
			if (!page && !(source instanceof Node && source.contains(root))) return;
			const pos = page ? scrollY : (source as Element).scrollTop;
			const now = performance.now();
			if (source !== scrollSource || now - scrollAt > 200) {
				scrollSource = source;
				scrollPos = pos;
				scrollAt = now;
				return;
			}
			const instant = (pos - scrollPos) / (Math.max(8, now - scrollAt) / 1000);
			scrollSpeed = scrollSpeed * 0.5 + instant * 0.5;
			scrollPos = pos;
			scrollAt = now;
		};

		if (o.pauseOnHover) {
			root.addEventListener('pointerenter', enter);
			root.addEventListener('pointerleave', leave);
		}
		if (o.draggable) {
			root.addEventListener('pointerdown', down);
			root.addEventListener('pointermove', move);
			root.addEventListener('pointerup', up);
			root.addEventListener('pointercancel', up);
		}
		if (boosting) addEventListener('scroll', scrolled, { capture: true, passive: true });
		const observer = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()));
		observer.observe(root);

		return () => {
			observer.disconnect();
			stop();
			gsap.killTweensOf(hover);
			root.style.cursor = '';
			root.removeEventListener('pointerenter', enter);
			root.removeEventListener('pointerleave', leave);
			root.removeEventListener('pointerdown', down);
			root.removeEventListener('pointermove', move);
			root.removeEventListener('pointerup', up);
			root.removeEventListener('pointercancel', up);
			removeEventListener('scroll', scrolled, { capture: true });
		};
	}
</script>

<div bind:this={root} class={['text-loop', draggable && 'draggable', className]} {style}>
	<svg
		bind:this={svg}
		viewBox="0 0 {viewW} {viewH}"
		preserveAspectRatio="xMidYMid meet"
		role="img"
		aria-label={text}
	>
		<defs>
			{#if fade.length}
				<linearGradient id="{id}-fade" x1="0" y1="0" x2="1" y2="0">
					{#each fade as stop, i (i)}
						<stop offset={stop.offset} stop-color="#ffffff" stop-opacity={stop.opacity} />
					{/each}
				</linearGradient>
				<mask id="{id}-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={viewW} height={viewH}>
					<rect width={viewW} height={viewH} fill="url(#{id}-fade)" />
				</mask>
			{/if}
			{#if cross && ribbon}
				<!-- the shadow of the top ribbon, cut to where it lies over the crossing one -->
				<filter id="{id}-shadow" filterUnits="userSpaceOnUse" x={-viewW} y={-viewH} width={viewW * 3} height={viewH * 3}>
					<feGaussianBlur stdDeviation={Math.max(4, ribbonWidth * 0.11)} />
				</filter>
				<mask id="{id}-under" maskUnits="userSpaceOnUse" x={-viewW} y={-viewH} width={viewW * 3} height={viewH * 3}>
					<g transform={crossTurn}>
						<path
							d={crossD}
							fill="none"
							stroke="#ffffff"
							stroke-width={ribbonWidth}
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</g>
				</mask>
			{/if}
		</defs>

		<!-- measures one repeat; hidden, not removed, so it still has a length -->
		<text bind:this={ruler} class="ruler" style={font} aria-hidden="true">{unit}</text>

		<g mask={fade.length ? `url(#${id}-mask)` : undefined}>
			{#if cross}
				<g transform={crossTurn}>
					<path
						bind:this={crossTrack}
						id="{id}-cross"
						d={crossD}
						fill="none"
						stroke={ribbon ? crossTape : 'none'}
						stroke-width={ribbon ? ribbonWidth : 0}
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
					<text class="letters" style={font} {...crossPaint} dominant-baseline="central" aria-hidden="true" textLength={metrics.crossLength || undefined} lengthAdjust="spacing"
						><textPath bind:this={crossHead} href="#{id}-cross" startOffset="0">{crossText}</textPath></text
					>
					<text class="letters" style={font} {...crossPaint} dominant-baseline="central" aria-hidden="true" textLength={metrics.crossLength || undefined} lengthAdjust="spacing"
						><textPath bind:this={crossTail} href="#{id}-cross" startOffset="0">{crossText}</textPath></text
					>
				</g>
			{/if}

			{#if cross && ribbon}
				<g mask="url(#{id}-under)">
					<g filter="url(#{id}-shadow)" transform="translate(0 {Math.max(4, ribbonWidth * 0.08)})">
						<g transform={mainTurn}>
							<path
								{d}
								fill="none"
								stroke="#000000"
								stroke-opacity={0.42}
								stroke-width={ribbonWidth}
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</g>
					</g>
				</g>
			{/if}

			<g transform={mainTurn}>
				<path
					bind:this={track}
					{id}
					{d}
					fill="none"
					stroke={ribbon ? ribbonColor : 'none'}
					stroke-width={ribbon ? ribbonWidth : 0}
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
				<text class="letters" style={font} {...mainPaint} dominant-baseline="central" aria-hidden="true" textLength={metrics.length || undefined} lengthAdjust="spacing"
					><textPath bind:this={head} href="#{id}" startOffset="0">{loopText}</textPath></text
				>
				<text class="letters" style={font} {...mainPaint} dominant-baseline="central" aria-hidden="true" textLength={metrics.length || undefined} lengthAdjust="spacing"
					><textPath bind:this={tail} href="#{id}" startOffset="0">{loopText}</textPath></text
				>
			</g>
		</g>
	</svg>
</div>

<style>
	.text-loop {
		position: relative;
		width: 100%;
		overflow: hidden;
	}
	.draggable {
		cursor: grab;
		touch-action: pan-y;
	}
	svg {
		display: block;
		width: 100%;
		height: auto;
	}
	.ruler {
		visibility: hidden;
		pointer-events: none;
	}
	.letters {
		user-select: none;
	}
</style>
