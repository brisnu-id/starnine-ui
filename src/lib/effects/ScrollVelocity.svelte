<script module lang="ts">
	type VelocityMapping = {
		input: [number, number];
		output: [number, number];
	};

	interface Row {
		/** Unwrapped travel, in px. */
		x: number;
		skew: number;
		scale: number;
		/** 1 or -1: the last scroll direction flips the row. */
		heading: number;
		/** Share of the base speed, eased to 0 while held or hovered. */
		pace: number;
		/** Leftover speed from a throw, in px/s. */
		fling: number;
		/** Width of one copy, in px: the loop length. */
		width: number;
		drag: { active: boolean; pointerId: number; lastX: number; lastTime: number; velocity: number; travel: number };
	}

	const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
	const fadeSteps = Array.from({ length: 9 }, (_, i) => i / 8);
	const fadeMask = `linear-gradient(to right, ${[
		...fadeSteps.map((t) => `rgb(0 0 0 / ${smootherstep(t).toFixed(3)}) ${(t * 12).toFixed(1)}%`),
		...fadeSteps.map((t) => `rgb(0 0 0 / ${smootherstep(1 - t).toFixed(3)}) ${(88 + t * 12).toFixed(1)}%`)
	].join(', ')})`;

	const wrap = (min: number, max: number, value: number) =>
		((((value - min) % (max - min)) + (max - min)) % (max - min)) + min;
</script>

<script lang="ts">
	import { attachSpring, cancelFrame, frame, motionValue, scroll, transform } from 'motion';
	import { untrack } from 'svelte';

	interface Props {
		/** The scrolling element that drives the speed-up; the page when null. */
		scrollContainerRef?: HTMLElement | null;
		/** One marquee row per text. */
		texts?: string[];
		/** Base speed, in px/s; every other row runs the other way. */
		velocity?: number;
		/** Class for each copy of the text. */
		className?: string;
		/** Spring that smooths the scroll speed. */
		damping?: number;
		stiffness?: number;
		/** Copies of the text per row; enough to fill the width. */
		numCopies?: number;
		/** Maps scroll speed (px/s) to the extra speed factor. */
		velocityMapping?: VelocityMapping;
		parallaxClassName?: string;
		scrollerClassName?: string;
		parallaxStyle?: string;
		scrollerStyle?: string;
		/** Shown between copies. */
		separator?: string;
		pauseOnHover?: boolean;
		/** Fade the rows out at the left and right. */
		fadeEdges?: boolean;
		/** Slant at full speed, in degrees. */
		skewWithVelocity?: number;
		/** Extra vertical stretch at full speed, e.g. 0.2. */
		scaleWithVelocity?: number;
		/** Draw every other row as an outline. */
		outlineAlternate?: boolean;
		/** Space between copies, in px. */
		gap?: number;
		/** A number is in px. */
		fontSize?: number | string;
		fontWeight?: number | string;
		color?: string;
		/** Drag and throw the rows. */
		draggable?: boolean;
		class?: string;
	}

	let {
		scrollContainerRef = null,
		texts = [],
		velocity = 100,
		className,
		damping = 50,
		stiffness = 400,
		numCopies = 6,
		velocityMapping = { input: [0, 1000], output: [0, 5] },
		parallaxClassName = 'parallax',
		scrollerClassName = 'scroller',
		parallaxStyle,
		scrollerStyle,
		separator = '',
		pauseOnHover = false,
		fadeEdges = false,
		skewWithVelocity = 0,
		scaleWithVelocity = 0,
		outlineAlternate = false,
		gap = 0,
		fontSize,
		fontWeight,
		color,
		draggable = false,
		class: rootClass
	}: Props = $props();

	let tracks = $state<HTMLDivElement[]>([]);
	let hovered = false;
	const rows: Row[] = [];
	const row = (i: number) =>
		(rows[i] ??= {
			x: 0,
			skew: 0,
			scale: 1,
			heading: 1,
			pace: 1,
			fling: 0,
			width: 0,
			drag: { active: false, pointerId: -1, lastX: 0, lastTime: 0, velocity: 0, travel: 0 }
		});

	const speedUp = $derived(
		transform(velocityMapping?.input || [0, 1000], velocityMapping?.output || [0, 5], { clamp: false })
	);
	const copies = $derived(Array.from({ length: numCopies }, (_, i) => i));

	function paint(i: number) {
		const r = rows[i];
		const track = tracks[i];
		if (!r || !track) return;
		const x = r.width ? wrap(-r.width, 0, r.x) : 0;
		const parts: string[] = [];
		if (x !== 0) parts.push(`translateX(${x}px)`);
		if (r.scale !== 1) parts.push(`scaleY(${r.scale})`);
		if (r.skew !== 0) parts.push(`skewX(${r.skew}deg)`);
		const next = parts.join(' ') || 'none';
		if (track.style.transform !== next) track.style.transform = next;
	}

	function step(i: number, delta: number, scrollSpeed: number) {
		const r = row(i);
		const base = i % 2 ? -velocity : velocity;
		const seconds = Math.min(delta, 64) / 1000;
		const held = r.drag.active || (pauseOnHover && hovered);
		r.pace += ((held ? 0 : 1) - r.pace) * (1 - Math.exp(-delta / 150));

		const factor = speedUp(scrollSpeed);
		if (factor < 0) r.heading = -1;
		else if (factor > 0) r.heading = 1;
		let move = r.heading * base * (delta / 1000);
		move += r.heading * move * factor;
		let travel = move * r.pace;

		if (!r.drag.active && r.fling !== 0) {
			travel += r.fling * seconds;
			r.fling *= Math.exp(-delta / 420);
			if (Math.abs(r.fling) < 4) r.fling = 0;
		}
		r.x += travel;

		if (!skewWithVelocity && !scaleWithVelocity && r.skew === 0 && r.scale === 1) return;
		// slant and stretch follow whichever is faster: the scroll or a throw
		const thrown = r.drag.active ? r.drag.velocity : r.fling;
		const scrollSurge = Math.tanh(Math.abs(scrollSpeed) / 1600) * r.pace;
		const throwSurge = Math.tanh(Math.abs(thrown) / 2000);
		const surge = Math.max(scrollSurge, throwSurge);
		const lean =
			throwSurge > scrollSurge ? Math.sign(thrown) : Math.sign(travel) || r.heading * Math.sign(base);
		const ease = 1 - Math.exp(-delta / 110);
		const skew = r.skew + (-lean * skewWithVelocity * surge - r.skew) * ease;
		const scale = r.scale + (1 + scaleWithVelocity * surge - r.scale) * ease;
		r.skew = Math.abs(skew) < 0.01 && !skewWithVelocity ? 0 : skew;
		r.scale = Math.abs(scale - 1) < 0.0005 && !scaleWithVelocity ? 1 : scale;
	}

	// one copy's width is the loop length of its row
	$effect(() => {
		void [numCopies, separator, gap];
		const firsts = tracks.slice(0, texts.length).map((track) => track?.firstElementChild ?? null);
		const observer = new ResizeObserver((entries) => {
			for (const entry of entries) {
				const i = firsts.indexOf(entry.target);
				if (i < 0) continue;
				row(i).width = entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
				paint(i);
			}
		});
		firsts.forEach((first) => first && observer.observe(first));
		return () => observer.disconnect();
	});

	$effect(() => {
		const container = scrollContainerRef ?? undefined;
		const spring = { damping, stiffness };
		return untrack(() => {
			const scrollY = motionValue(0);
			const scrollVelocity = motionValue(0);
			const smooth = motionValue(0);
			// keep sampling until the velocity settles, so it decays to 0 after scrolling stops
			const sample = () => {
				const latest = scrollY.getVelocity();
				scrollVelocity.set(latest);
				if (latest) frame.update(sample);
			};
			const stopSampling = scrollY.on('change', () => frame.update(sample, false, true));
			const stopScroll = scroll((_: number, { y }: { y: { current: number } }) => scrollY.set(y.current), {
				container
			});
			const stopSpring = attachSpring(smooth, scrollVelocity, spring);

			const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
			const tick = ({ delta }: { delta: number }) => {
				const count = texts.length;
				if (!still) for (let i = 0; i < count; i++) step(i, delta, smooth.get());
				for (let i = 0; i < count; i++) paint(i);
			};
			frame.update(tick, true);

			return () => {
				cancelFrame(tick);
				cancelFrame(sample);
				stopSampling();
				stopScroll();
				stopSpring();
				[scrollY, scrollVelocity, smooth].forEach((value) => value.destroy());
			};
		});
	});

	function grab(event: PointerEvent, i: number) {
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		const r = row(i);
		const target = event.currentTarget as HTMLElement;
		Object.assign(r.drag, {
			active: true,
			pointerId: event.pointerId,
			lastX: event.clientX,
			lastTime: event.timeStamp,
			velocity: 0,
			travel: 0
		});
		r.fling = 0;
		target.setPointerCapture(event.pointerId);
		target.style.cursor = 'grabbing';
	}

	function pull(event: PointerEvent, i: number) {
		const r = row(i);
		const drag = r.drag;
		if (!drag.active || event.pointerId !== drag.pointerId) return;
		const dx = event.clientX - drag.lastX;
		const dt = Math.max(event.timeStamp - drag.lastTime, 1);
		drag.lastX = event.clientX;
		drag.lastTime = event.timeStamp;
		drag.travel += Math.abs(dx);
		r.x += dx;
		drag.velocity += ((dx / dt) * 1000 - drag.velocity) * (1 - Math.exp(-dt / 50));
	}

	function release(event: PointerEvent, i: number) {
		const r = row(i);
		const drag = r.drag;
		if (!drag.active || event.pointerId !== drag.pointerId) return;
		const target = event.currentTarget as HTMLElement;
		drag.active = false;
		// a pointer that stopped before letting go throws nothing
		const resting = event.timeStamp - drag.lastTime > 90;
		r.fling = resting ? 0 : Math.max(-5000, Math.min(5000, drag.velocity));
		drag.velocity = 0;
		if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
		target.style.cursor = '';
	}

	// a drag should not also click a link inside the row
	function swallowClick(event: MouseEvent, i: number) {
		if (row(i).drag.travel <= 6) return;
		event.preventDefault();
		event.stopPropagation();
	}
</script>

<section
	class={['scroll-velocity', rootClass]}
	role="presentation"
	style:-webkit-mask-image={fadeEdges ? fadeMask : undefined}
	style:mask-image={fadeEdges ? fadeMask : undefined}
	onpointerenter={() => (hovered = true)}
	onpointerleave={() => (hovered = false)}
>
	{#each texts as text, i (i)}
		<div
			class={['row', draggable && 'draggable', parallaxClassName]}
			role="presentation"
			style={parallaxStyle}
			onpointerdown={draggable ? (event) => grab(event, i) : undefined}
			onpointermove={draggable ? (event) => pull(event, i) : undefined}
			onpointerup={draggable ? (event) => release(event, i) : undefined}
			onpointercancel={draggable ? (event) => release(event, i) : undefined}
			onclickcapture={draggable ? (event) => swallowClick(event, i) : undefined}
		>
			<div
				bind:this={tracks[i]}
				class={['track', outlineAlternate && i % 2 && 'hollow', fontSize !== undefined && 'sized', scrollerClassName]}
				style={scrollerStyle}
				style:font-size={typeof fontSize === 'number' ? `${fontSize}px` : fontSize}
				style:font-weight={fontWeight}
				style:color
			>
				{#each copies as copy (copy)}
					<span
						class={['copy', className]}
						aria-hidden={copy > 0 || undefined}
						style:padding-right={!separator && gap > 0 ? `${gap}px` : undefined}
						>{text}&nbsp;{#if separator}<span style:margin={gap > 0 ? `0 ${gap / 2}px` : undefined}
								>{separator}</span
							>&nbsp;{/if}</span
					>
				{/each}
			</div>
		</div>
	{/each}
</section>

<style>
	.scroll-velocity {
		width: 100%;
	}
	.row {
		position: relative;
		overflow: hidden;
	}
	.draggable {
		cursor: grab;
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
	}
	.track {
		display: flex;
		font-family: var(--nu-font-sans, ui-sans-serif, system-ui, sans-serif);
		font-size: 2.25rem;
		font-weight: 700;
		line-height: 2.5rem;
		letter-spacing: -0.02em;
		text-align: center;
		white-space: nowrap;
		filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.1)) drop-shadow(0 1px 1px rgb(0 0 0 / 0.06));
	}
	@media (min-width: 768px) {
		.track {
			font-size: 5rem;
			line-height: 5rem;
		}
	}
	.track.sized {
		line-height: 1;
	}
	.hollow {
		-webkit-text-fill-color: transparent;
		-webkit-text-stroke: max(1px, 0.028em) currentColor;
	}
	.copy {
		flex-shrink: 0;
	}
</style>
