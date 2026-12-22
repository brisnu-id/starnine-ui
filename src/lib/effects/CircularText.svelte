<script module lang="ts">
	export type CircularTextHover = 'slowDown' | 'speedUp' | 'pause' | 'goBonkers';

	/** Spin speed while hovered, as a multiple of the cruise speed. */
	const hoverSpeed: Record<CircularTextHover, number> = {
		slowDown: 0.5,
		speedUp: 4,
		pause: 0,
		goBonkers: 20
	};
	/** Cap on the speed a drag release can hand over, in deg/s. */
	const maxFling = 1440;
	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
</script>

<script lang="ts">
	import { cancelFrame, frame, motionValue, springValue, styleEffect, type FrameData } from 'motion';
	import { untrack, type Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';

	interface Props {
		text: string;
		/** Seconds for one full turn; 0 keeps the ring still until it is dragged. */
		spinDuration?: number;
		onHover?: CircularTextHover;
		direction?: 'clockwise' | 'counterclockwise';
		/** Diameter of the ring, in px. */
		size?: number;
		/** In px. */
		fontSize?: number;
		fontWeight?: number;
		/** Extra space between letters, in em; only used when fill is off. */
		letterSpacing?: number;
		/** Colour of the letters and the centre; follows the surrounding text when left out. */
		color?: string;
		/** Where the first letter sits, in degrees clockwise from the top. */
		startAngle?: number;
		/** Spread the letters evenly around the ring; off keeps their natural spacing. */
		fill?: boolean;
		/** How many times the text goes around the ring. */
		repeat?: number;
		/** Draw a thin circle just inside the letters. */
		ring?: boolean;
		/** Colour of that circle; matches the letters when left out. */
		ringColor?: string;
		/** Lean the ring back in perspective, in degrees. */
		tilt?: number;
		/** How far the ring tilts toward the pointer, in degrees; 0 switches it off. */
		hoverTilt?: number;
		/** Let people grab the ring and fling it. */
		draggable?: boolean;
		/** Shown in the middle of the ring. */
		children?: Snippet;
		class?: string;
	}

	let {
		text,
		spinDuration = 20,
		onHover = 'speedUp',
		direction = 'clockwise',
		size = 200,
		fontSize = 24,
		fontWeight = 900,
		letterSpacing = 0,
		color = '',
		startAngle = 0,
		fill = true,
		repeat = 1,
		ring = false,
		ringColor = '',
		tilt = 0,
		hoverTilt = 0,
		draggable = false,
		children,
		class: className
	}: Props = $props();

	let root: HTMLDivElement;
	let tiltLayer: HTMLDivElement;
	let spinner: HTMLDivElement;

	const reduced = new MediaQuery('prefers-reduced-motion: reduce');
	// letters only animate into place after the first frame, so they do not swing in from 0deg
	let settled = $state(false);
	let dragging = $state(false);
	/** Measured width of each glyph, in px; only needed when fill is off. */
	let widths = $state.raw<number[]>([]);

	const rotation = motionValue(0);
	const speed = springValue(1, { stiffness: 60, damping: 18 });
	const scale = springValue(1, { stiffness: 300, damping: 20 });
	const tiltX = springValue(0, { stiffness: 150, damping: 18 });
	const tiltY = springValue(0, { stiffness: 150, damping: 18 });

	const glyphs = $derived(Array.from(text));
	const copies = $derived(Math.max(1, Math.round(repeat) || 1));
	const letters = $derived(Array.from({ length: copies }, () => glyphs).flat());
	const cruise = $derived(
		spinDuration > 0 && !reduced.current ? (360 / spinDuration) * (direction === 'counterclockwise' ? -1 : 1) : 0
	);

	/** Angle of every letter, in degrees. */
	const angles = $derived.by(() => {
		if (!glyphs.length) return [];
		if (fill) return letters.map((_, i) => startAngle + (360 / letters.length) * i);

		// each glyph takes the arc its width covers; shrink all of them if the text overshoots the circle
		const degreesPerPx = 180 / (Math.PI * Math.max(size / 2 - fontSize * 0.6, 1));
		const known = widths.length === glyphs.length;
		const arcs = glyphs.map((glyph, i) => {
			const width = known ? widths[i] : fontSize * (glyph === ' ' ? 0.3 : 0.6);
			return Math.max(0, width + letterSpacing * fontSize) * degreesPerPx;
		});
		const span = arcs.reduce((sum, arc) => sum + arc, 0);
		const fit = span > 0 ? Math.min(1, 360 / (span * copies)) : 1;
		return Array.from({ length: copies }, (_, copy) => {
			let cursor = startAngle + (360 / copies) * copy - (arcs[0] * fit) / 2;
			return arcs.map((arc) => {
				const middle = cursor + (arc * fit) / 2;
				cursor += arc * fit;
				return middle;
			});
		}).flat();
	});

	$effect(() => {
		const frameId = requestAnimationFrame(() => (settled = true));
		return () => {
			cancelAnimationFrame(frameId);
			[rotation, speed, scale, tiltX, tiltY].forEach((value) => value.destroy());
		};
	});

	$effect(() => styleEffect(tiltLayer, { rotateX: tiltX, rotateY: tiltY, scale }));
	$effect(() => styleEffect(spinner, { rotate: rotation }));

	$effect(() => {
		// glyph widths depend on these
		void [fontSize, fontWeight, className];
		if (fill) return;
		let alive = true;
		const measure = () => {
			if (!alive) return;
			// the first copy of the text is enough; every letter wraps its glyph in one span
			const next = [...spinner.children]
				.slice(0, glyphs.length)
				.map((letter) => (letter.firstElementChild as HTMLElement).offsetWidth);
			const prev = untrack(() => widths);
			if (next.length !== prev.length || next.some((width, i) => width !== prev[i])) widths = next;
		};
		measure();
		document.fonts?.ready.then(measure);
		return () => (alive = false);
	});

	let fling = 0;
	$effect(() => {
		if (reduced.current) return;
		const spin = ({ delta }: FrameData) => {
			if (dragging) return;
			const dt = Math.min(delta, 100) / 1000;
			fling *= Math.exp(-dt / 0.7);
			if (Math.abs(fling) < 1) fling = 0;
			const velocity = cruise * speed.get() + fling;
			if (velocity) rotation.set((rotation.get() + velocity * dt) % 360);
		};

		// only spin while on screen
		let running = false;
		const observer = new IntersectionObserver((entries) => {
			const visible = entries[entries.length - 1].isIntersecting;
			if (visible === running) return;
			running = visible;
			if (visible) frame.update(spin, true);
			else cancelFrame(spin);
		});
		observer.observe(root);
		return () => {
			observer.disconnect();
			cancelFrame(spin);
		};
	});

	$effect(() => {
		if (hoverTilt && !reduced.current) return;
		tiltX.set(0);
		tiltY.set(0);
	});

	let hovering = false;
	let lastAngle: number | null = null;
	let travel = 0;
	/** Recent [time, travel] pairs, to read the release velocity from. */
	let samples: [number, number][] = [];

	function pointerAngle(event: PointerEvent) {
		const rect = root.getBoundingClientRect();
		const dx = event.clientX - (rect.left + rect.width / 2);
		const dy = event.clientY - (rect.top + rect.height / 2);
		// too close to the centre the angle jitters
		if (Math.hypot(dx, dy) < rect.width * 0.06) return null;
		return (Math.atan2(dy, dx) * 180) / Math.PI;
	}

	function updateScale() {
		const bonkers = hovering && onHover === 'goBonkers' && !reduced.current;
		scale.set((bonkers ? 0.8 : 1) * (dragging ? 0.96 : 1));
	}

	function onenter() {
		hovering = true;
		if (onHover && !reduced.current) speed.set(hoverSpeed[onHover] ?? 1);
		updateScale();
	}

	function onleave() {
		hovering = false;
		speed.set(1);
		tiltX.set(0);
		tiltY.set(0);
		updateScale();
	}

	function onmove(event: PointerEvent) {
		if (dragging) {
			const angle = pointerAngle(event);
			if (angle !== null) {
				if (lastAngle !== null) {
					let delta = angle - lastAngle;
					if (delta > 180) delta -= 360;
					if (delta < -180) delta += 360;
					travel += delta;
					rotation.set((rotation.get() + delta) % 360);
					samples.push([event.timeStamp, travel]);
					while (samples.length > 2 && event.timeStamp - samples[0][0] > 100) samples.shift();
				}
				lastAngle = angle;
			}
		}

		if (!hoverTilt || reduced.current || event.pointerType === 'touch') return;
		const rect = root.getBoundingClientRect();
		const x = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
		const y = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
		tiltX.set(-y * hoverTilt);
		tiltY.set(x * hoverTilt);
	}

	function ondown(event: PointerEvent) {
		if (!draggable || (event.pointerType === 'mouse' && event.button !== 0)) return;
		dragging = true;
		fling = 0;
		travel = 0;
		lastAngle = pointerAngle(event);
		samples = [[event.timeStamp, 0]];
		root.setPointerCapture?.(event.pointerId);
		updateScale();
	}

	function onup(event: PointerEvent) {
		if (!dragging) return;
		dragging = false;
		updateScale();
		// hand the release velocity to the spin loop, which eases it back to cruise speed
		const [startTime, startTravel] = samples[0];
		const elapsed = event.timeStamp - startTime;
		const stale = event.timeStamp - samples[samples.length - 1][0] >= 80;
		const velocity = elapsed > 0 && !stale ? ((travel - startTravel) / elapsed) * 1000 : 0;
		fling = reduced.current ? 0 : clamp(velocity, -maxFling, maxFling) - cruise * speed.get();
	}
</script>

<div
	bind:this={root}
	class={['circular-text', className]}
	data-draggable={draggable || undefined}
	data-dragging={dragging || undefined}
	data-settled={settled || undefined}
	style:width="{size}px"
	style:height="{size}px"
	style:font-size="{fontSize}px"
	style:font-weight={fontWeight}
	style:color={color || undefined}
	style:perspective="{size * 2.5}px"
	onpointerenter={onenter}
	onpointerleave={onleave}
	onpointermove={onmove}
	onpointerdown={ondown}
	onpointerup={onup}
	onpointercancel={onup}
	role="presentation"
>
	<div bind:this={tiltLayer} class="layer tilt">
		<div class="layer lean" style:transform={tilt ? `rotateX(${tilt}deg)` : undefined}>
			<span
				class="ring"
				style:border-width="{Math.max(1, fontSize / 16)}px"
				style:border-color={ringColor || undefined}
				style:opacity={ring ? 1 : 0}
			></span>
			<div bind:this={spinner} class="layer" role="img" aria-label={text}>
				{#each letters as letter, i (i)}
					<span class="letter" style:transform="rotate({angles[i] ?? 0}deg)">
						<span>{letter}</span>
					</span>
				{/each}
			</div>
		</div>
		{#if children}
			<div class="layer center">{@render children()}</div>
		{/if}
	</div>
</div>

<style>
	.circular-text {
		position: relative;
		margin-inline: auto;
		border-radius: 9999px;
		text-align: center;
		cursor: pointer;
	}
	.circular-text[data-draggable] {
		cursor: grab;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}
	.circular-text[data-dragging] {
		cursor: grabbing;
	}
	.layer {
		position: absolute;
		inset: 0;
	}
	.tilt {
		transform-style: preserve-3d;
	}
	.lean {
		transition: transform 700ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.ring {
		position: absolute;
		inset: 1.3em;
		border-radius: 9999px;
		border-style: solid;
		border-color: currentColor;
		pointer-events: none;
		transition: opacity 400ms;
	}
	.letter {
		position: absolute;
		inset: 0;
		display: inline-block;
		white-space: pre;
	}
	[data-settled] .letter {
		transition: transform 500ms cubic-bezier(0, 0, 0, 1);
	}
	.center {
		display: flex;
		align-items: center;
		justify-content: center;
	}
	@media (prefers-reduced-motion: reduce) {
		.lean,
		.ring,
		[data-settled] .letter {
			transition: none;
		}
	}
</style>
