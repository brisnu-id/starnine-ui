<script module lang="ts">
	export type CurvedLoopShape = 'arc' | 'wave' | 'circle' | 'line';

	const viewWidth = 1440;
	const viewHeight = 120;
	const maxFling = 4000;
	const waveLength = 960;
	// radius of the circle shape, in font sizes
	const ringRadius = 2.2;
	const tau = Math.PI * 2;

	/** Keeps the offset within one copy of the text, below zero so the path start stays covered. */
	const wrap = (value: number, length: number) =>
		length > 0 ? (((value % length) + length) % length) - length : value;
	const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

	/** A smootherstep fade at both ends, over the share of the width the text takes. */
	function fadeMask(amount: number, span: number) {
		const size = Math.min(Math.max(amount, 0), 1) * 50 * span;
		if (size <= 0) return undefined;
		const start = 50 - span * 50;
		const left: string[] = [];
		const right: string[] = [];
		for (let i = 0; i <= 10; i++) {
			const t = i / 10;
			const alpha = (t * t * t * (t * (t * 6 - 15) + 10)).toFixed(3);
			left.push(`rgba(0, 0, 0, ${alpha}) ${(start + t * size).toFixed(2)}%`);
			right.unshift(`rgba(0, 0, 0, ${alpha}) ${(100 - start - t * size).toFixed(2)}%`);
		}
		return `linear-gradient(to right, ${[...left, ...right].join(', ')})`;
	}

	/** A cosine wave drawn as cubic segments, peaking in the middle of the view. */
	function wavePath(amplitude: number, baseline: number) {
		const from = -100;
		const to = viewWidth + 100;
		const k = tau / waveLength;
		const y = (x: number) => baseline + amplitude * Math.cos(k * (x - viewWidth / 2));
		const slope = (x: number) => -amplitude * k * Math.sin(k * (x - viewWidth / 2));
		const count = Math.ceil((to - from) / (waveLength / 8));
		const step = (to - from) / count;
		const f = (n: number) => n.toFixed(2);
		let d = `M${f(from)},${f(y(from))}`;
		for (let i = 0; i < count; i++) {
			const x0 = from + i * step;
			const x1 = x0 + step;
			d += ` C${f(x0 + step / 3)},${f(y(x0) + (slope(x0) * step) / 3)} ${f(x1 - step / 3)},${f(y(x1) - (slope(x1) * step) / 3)} ${f(x1)},${f(y(x1))}`;
		}
		return d;
	}

	function geometryOf(shape: CurvedLoopShape, curve: number, fontSize: number, spacing: number) {
		if (shape === 'circle') {
			// fit a whole number of copies around the ring so the seam does not show
			const repeats = spacing > 0 ? Math.max(1, Math.round((tau * fontSize * ringRadius) / spacing)) : 1;
			const radius = spacing > 0 ? (repeats * spacing) / tau : fontSize * ringRadius;
			const half = radius + fontSize;
			return {
				d: `M${-radius},0 A${radius},${radius} 0 1,1 ${radius},0 A${radius},${radius} 0 1,1 ${-radius},0`,
				viewBox: `${-half} ${-half} ${half * 2} ${half * 2}`,
				radius,
				repeats,
				span: Math.min(1, (fontSize * (ringRadius + 1) * 2) / viewWidth)
			};
		}
		const flat = { viewBox: `0 0 ${viewWidth} ${viewHeight}`, radius: 0, repeats: 0, span: 1 };
		const baseline = viewHeight / 2 + fontSize * 0.36;
		if (shape === 'line') return { ...flat, d: `M-100,${baseline} L${viewWidth + 100},${baseline}` };
		if (shape === 'wave') return { ...flat, d: wavePath(curve * 0.25, baseline) };
		return { ...flat, d: `M-100,40 Q500,${40 + curve} 1540,40` };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		marqueeText?: string;
		/** Distance per frame at 60 fps, in viewBox units. */
		speed?: number;
		/** Added to the text elements, e.g. to set a font. */
		class?: string;
		/** Depth of the arc, or four times the height of the wave, in viewBox units. */
		curveAmount?: number;
		direction?: 'left' | 'right';
		/** Drag the text along and fling it. */
		interactive?: boolean;
		pauseOnHover?: boolean;
		color?: string;
		/** Fade at both ends, 0 to 1. */
		edgeFade?: number;
		shape?: CurvedLoopShape;
		/** In viewBox units; the view is 1440 wide. */
		fontSize?: number;
		fontWeight?: number | string;
		/** In viewBox units. */
		letterSpacing?: number;
		/** Draw the letters as outlines. */
		outline?: boolean;
		/** Mark placed between repeats. */
		separator?: string;
		separatorColor?: string;
		/** Extra speed while the page scrolls, per px scrolled per second. */
		scrollBoost?: number;
	}

	let {
		marqueeText = '',
		speed = 2,
		class: className,
		curveAmount = 400,
		direction = 'left',
		interactive = true,
		pauseOnHover = false,
		color = 'currentColor',
		edgeFade = 0,
		shape = 'arc',
		fontSize = 96,
		fontWeight = 700,
		letterSpacing = 0,
		outline = false,
		separator = '',
		separatorColor,
		scrollBoost = 0
	}: Props = $props();

	const uid = $props.id();
	const pathId = `curve-${uid.replace(/[^\w-]/g, '')}`;
	const maskId = `${pathId}-outline`;

	let jacket = $state<HTMLDivElement>();
	let svg = $state<SVGSVGElement>();
	let ruler = $state<SVGTextElement>();
	let path = $state<SVGPathElement>();
	// width of one copy of the text, in viewBox units
	let spacing = $state(0);
	let pathLength = $state(0);
	let dragging = $state(false);

	const body = $derived(marqueeText.replace(/\s+$/, ''));
	const mark = $derived(String(separator ?? '').trim());
	const text = $derived(mark ? `${body}\u00A0${mark}\u00A0` : `${body}\u00A0`);
	const ring = $derived(shape === 'circle');
	const geometry = $derived(geometryOf(shape, curveAmount, fontSize, spacing));
	const ready = $derived(spacing > 0);
	const copies = $derived(
		!ready ? 1 : ring ? geometry.repeats + 1 : Math.ceil((pathLength || 1800) / spacing) + 2
	);
	const mask = $derived(fadeMask(edgeFade, geometry.span));
	const accent = $derived(Boolean(mark && separatorColor));
	const plain = $derived(text.repeat(copies));
	const indices = $derived(Array.from({ length: copies }, (_, i) => i));

	const textPaths = new Set<SVGTextPathElement>();
	let offset = 0;
	let velocity = 0;
	let heading = untrack(() => direction);
	let hovering = false;
	const scroll = { distance: 0, level: 0 };
	const drag = {
		active: false,
		x: 0,
		time: 0,
		scale: 1,
		velocity: 0,
		ring: false,
		radius: 0,
		angle: 0,
		cx: 0,
		cy: 0
	};

	const place = () => {
		for (const node of textPaths) node.setAttribute('startOffset', `${offset}px`);
	};
	// every textPath, the outline mask's too, moves with the same offset
	const track = (node: SVGTextPathElement) => {
		textPaths.add(node);
		place();
		return () => textPaths.delete(node);
	};

	$effect(() => {
		heading = direction;
	});

	$effect(() => {
		void [text, className, fontSize, fontWeight, letterSpacing];
		const node = ruler;
		const target = svg;
		if (!node || !target) return;
		return untrack(() => {
			const measure = () => (spacing = node.getComputedTextLength());
			measure();
			let live = true;
			const fonts = document.fonts;
			fonts?.ready.then(() => live && measure());
			fonts?.addEventListener('loadingdone', measure);
			const observer = new ResizeObserver(measure);
			observer.observe(target);
			return () => {
				live = false;
				fonts?.removeEventListener('loadingdone', measure);
				observer.disconnect();
			};
		});
	});

	$effect(() => {
		void geometry.d;
		if (path) pathLength = path.getTotalLength();
	});

	$effect(() => {
		if (ready) offset = wrap(offset, spacing);
	});

	$effect(() => {
		if (!scrollBoost) return;
		const positions = new Map<Window | Element, number>([[window, scrollY]]);
		const onScroll = (event: Event) => {
			const target = event.target instanceof Element ? event.target : window;
			// only scrolling that moves this element counts
			if (target instanceof Element && !target.contains(jacket ?? null)) return;
			const position = target instanceof Element ? target.scrollTop : scrollY;
			const previous = positions.get(target);
			positions.set(target, position);
			if (previous !== undefined) scroll.distance += Math.abs(position - previous);
		};
		addEventListener('scroll', onScroll, { passive: true, capture: true });
		return () => removeEventListener('scroll', onScroll, { capture: true });
	});

	$effect(() => {
		if (!ready) return;
		return untrack(() => {
			const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
			let frame = 0;
			let last = 0;
			let visible = true;

			const tick = (now: number) => {
				frame = 0;
				if (!visible) return;
				const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
				last = now;
				const rate = dt > 0 ? scroll.distance / dt : 0;
				scroll.distance = 0;
				// rise fast, fall slowly
				scroll.level += (rate - scroll.level) * (1 - Math.exp(-dt * (rate > scroll.level ? 10 : 2.4)));
				if (!drag.active) {
					const sign = heading === 'right' ? 1 : -1;
					const halted = still || (pauseOnHover && hovering);
					const target = halted ? 0 : sign * speed * 60;
					const extra = halted ? 0 : sign * scroll.level * scrollBoost * 0.3;
					velocity += (target - velocity) * (1 - Math.exp(-dt * 3));
					const step = (velocity + extra) * dt;
					if (Math.abs(step) > 0.0001) {
						offset = wrap(offset + step, spacing);
						place();
					}
				}
				frame = requestAnimationFrame(tick);
			};

			const observer = new IntersectionObserver(([entry]) => {
				visible = entry.isIntersecting;
				if (visible && !frame) {
					last = 0;
					scroll.level = 0;
					frame = requestAnimationFrame(tick);
				}
			});
			if (jacket) observer.observe(jacket);
			frame = requestAnimationFrame(tick);

			return () => {
				cancelAnimationFrame(frame);
				observer.disconnect();
			};
		});
	});

	function onpointerdown(event: PointerEvent & { currentTarget: HTMLDivElement }) {
		if (!interactive || !ready) return;
		const rect = svg?.getBoundingClientRect();
		const cx = rect ? rect.left + rect.width / 2 : event.clientX;
		const cy = rect ? rect.top + rect.height / 2 : event.clientY;
		Object.assign(drag, {
			active: true,
			x: event.clientX,
			time: performance.now(),
			scale: viewWidth / (rect?.width || viewWidth),
			velocity: 0,
			ring,
			radius: geometry.radius,
			angle: Math.atan2(event.clientY - cy, event.clientX - cx),
			cx,
			cy
		});
		velocity = 0;
		dragging = true;
		event.currentTarget.setPointerCapture(event.pointerId);
	}

	function onpointermove(event: PointerEvent) {
		if (!drag.active) return;
		const now = performance.now();
		let delta = (event.clientX - drag.x) * drag.scale;
		if (drag.ring) {
			// on the circle, turn with the pointer around the centre
			const angle = Math.atan2(event.clientY - drag.cy, event.clientX - drag.cx);
			delta = wrapAngle(angle - drag.angle) * drag.radius;
			drag.angle = angle;
		}
		const dt = Math.max(now - drag.time, 1) / 1000;
		drag.x = event.clientX;
		drag.time = now;
		drag.velocity = drag.velocity * 0.5 + (delta / dt) * 0.5;
		offset = wrap(offset + delta, spacing);
		place();
	}

	function release() {
		if (!drag.active) return;
		drag.active = false;
		dragging = false;
		// a pointer held still before letting go does not fling
		const fling =
			performance.now() - drag.time > 100 ? 0 : Math.max(-maxFling, Math.min(maxFling, drag.velocity));
		velocity = fling;
		if (Math.abs(fling) > 60) heading = fling > 0 ? 'right' : 'left';
	}
</script>

{#snippet repeat(markAttributes: Record<string, string | undefined>)}{#each indices as i (i)}{`${body}\u00A0`}<tspan
			{...markAttributes}>{mark}</tspan
		>{'\u00A0'}{/each}{/snippet}

<div
	bind:this={jacket}
	class="curved-loop"
	role="presentation"
	style:visibility={ready ? 'visible' : 'hidden'}
	style:cursor={interactive ? (dragging ? 'grabbing' : 'grab') : 'auto'}
	style:touch-action={interactive ? 'pan-y' : 'auto'}
	style:mask-image={mask}
	style:-webkit-mask-image={mask}
	{onpointerdown}
	{onpointermove}
	onpointerup={release}
	onpointercancel={release}
	onlostpointercapture={release}
	onpointerenter={() => (hovering = true)}
	onpointerleave={() => {
		hovering = false;
		release();
	}}
>
	<svg
		bind:this={svg}
		viewBox={geometry.viewBox}
		style:font-size="{fontSize}px"
		style:font-weight={fontWeight}
		style:letter-spacing="{letterSpacing}px"
		style:width={ring ? `${(geometry.span * 100).toFixed(3)}%` : undefined}
		style:aspect-ratio={ring ? 1 : undefined}
		role="img"
		aria-label={marqueeText}
	>
		<text bind:this={ruler} xml:space="preserve" class={className} style="visibility: hidden; pointer-events: none"
			>{text}</text
		>
		<defs>
			<path bind:this={path} id={pathId} d={geometry.d} fill="none" />
			{#if ready && outline}
				<!-- hides the inner half of the stroke so the outline stays crisp -->
				<mask
					id={maskId}
					maskUnits="userSpaceOnUse"
					x={-viewWidth}
					y={-viewWidth}
					width={viewWidth * 3}
					height={viewWidth * 3}
				>
					<rect
						x={-viewWidth}
						y={-viewWidth}
						width={viewWidth * 3}
						height={viewWidth * 3}
						fill="#fff"
					/>
					<text xml:space="preserve" class={className} fill="#000"
						><textPath {@attach track} href="#{pathId}" xml:space="preserve">{plain}</textPath></text
					>
				</mask>
			{/if}
		</defs>
		{#if ready}
			{#if outline}
				<text
					xml:space="preserve"
					class={className}
					fill="none"
					stroke={color}
					stroke-width={fontSize * 0.05}
					stroke-linejoin="round"
					mask="url(#{maskId})"
					><textPath {@attach track} href="#{pathId}" xml:space="preserve"
						>{#if accent}{@render repeat({ stroke: 'none' })}{:else}{plain}{/if}</textPath
					></text
				>
				{#if accent}
					<text xml:space="preserve" class={className} fill="none" aria-hidden="true"
						><textPath {@attach track} href="#{pathId}" xml:space="preserve"
							>{@render repeat({ fill: separatorColor })}</textPath
						></text
					>
				{/if}
			{:else}
				<text xml:space="preserve" class={className} fill={color}
					><textPath {@attach track} href="#{pathId}" xml:space="preserve"
						>{#if accent}{@render repeat({ fill: separatorColor })}{:else}{plain}{/if}</textPath
					></text
				>
			{/if}
		{/if}
	</svg>
</div>

<style>
	.curved-loop {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: 100%;
	}
	svg {
		display: block;
		width: 100%;
		aspect-ratio: 100 / 12;
		overflow: visible;
		fill: currentColor;
		line-height: 1;
		text-transform: uppercase;
		user-select: none;
	}
</style>
