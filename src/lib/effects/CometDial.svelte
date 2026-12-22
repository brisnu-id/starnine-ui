<script module lang="ts">
	// the dial is drawn in a 200 x 200 box
	const radius = 80;
	// presses closer to the centre than this are ignored
	const deadZone = 44;
	// pieces the comet tail is drawn in
	const segments = 12;
	// range fractions per second at which the comet reaches full size, and where a flick bounces fully
	const fullSpeed = 4;
	const flickSpeed = 2;
	// time constants, in seconds: the value following the pointer, and the smoothed speed
	const followTau = 0.06;
	const speedTau = 0.05;
	// share of the speed kept per ms of coasting after a flick
	const decel = 0.99;
	// px a press must travel to count as a drag
	const dragSlop = 10;
	// a pointer that has stopped for this long (ms) releases without momentum
	const staleMs = 80;

	export interface CometDialChangeDetail {
		velocity: number;
		bounce: number;
	}

	type Sample = [time: number, value: number];

	const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
	const decimalsOf = (step: number) => {
		const text = String(step);
		const dot = text.indexOf('.');
		return dot === -1 ? 0 : text.length - dot - 1;
	};
	const pointAt = (degrees: number): [number, number] => {
		const angle = (degrees * Math.PI) / 180;
		return [100 + Math.cos(angle) * radius, 100 + Math.sin(angle) * radius];
	};
	const arcPath = (from: number, to: number) => {
		const [x0, y0] = pointAt(from);
		const [x1, y1] = pointAt(to);
		return `M ${x0.toFixed(3)} ${y0.toFixed(3)} A ${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(3)} ${y1.toFixed(3)}`;
	};
	/** Value units per second, from the first and last pointer samples. */
	const velocityOf = (samples: Sample[]) => {
		if (samples.length < 2) return 0;
		const [first, last] = [samples[0], samples[samples.length - 1]];
		return ((last[1] - first[1]) / Math.max(1, last[0] - first[0])) * 1000;
	};
</script>

<script lang="ts">
	import { animate, motionValue } from 'motion';
	import { untrack } from 'svelte';

	interface Props {
		/** Controlled value; leave it out and the dial keeps its own. */
		value?: number;
		defaultValue?: number;
		min?: number;
		max?: number;
		/** Values snap to multiples of this. */
		step?: number;
		/** Shown after the number. */
		unit?: string;
		/** Spoken name of the dial. */
		label?: string;
		/** Colour of the arc, head and comet. */
		accent?: string;
		/** Colour of the track and the number. */
		ink?: string;
		/** Width and height in px. */
		size?: number;
		/** Angle the dial covers, in degrees. */
		sweep?: number;
		/** Arc thickness, in viewBox units out of 200. */
		thickness?: number;
		/** Stiffness of the settle spring, 0 to 100. */
		speed?: number;
		/** Overshoot after a tap, 0 to 0.9. */
		tapBounce?: number;
		/** Overshoot after a fast flick, 0 to 0.9. */
		flickBounce?: number;
		/** How far a flick coasts; 0 turns coasting off. */
		momentum?: number;
		/** Longest comet tail, in degrees. */
		cometReach?: number;
		/** Extra width of the comet at its head, in viewBox units. */
		cometWidth?: number;
		disabled?: boolean;
		onChange?: (value: number) => void;
		/** Fires when a press, flick or key press settles on a value. */
		onChangeEnd?: (value: number, detail: CometDialChangeDetail) => void;
		class?: string;
	}

	let {
		value,
		defaultValue = 62,
		min = 0,
		max = 100,
		step = 1,
		unit = '%',
		label = 'Tingkat',
		accent = 'var(--nu-brand-500, #19b378)',
		ink = 'var(--nu-ink, #0a0a0a)',
		size = 250,
		sweep = 320,
		thickness = 5,
		speed = 25,
		tapBounce = 0.2,
		flickBounce = 0.1,
		momentum = 1,
		cometReach = 180,
		cometWidth = 12,
		disabled = false,
		onChange,
		onChangeEnd,
		class: className
	}: Props = $props();

	let svg: SVGSVGElement;
	let lit: SVGPathElement;
	let head: SVGCircleElement;
	const tail: SVGPathElement[] = [];

	let reduce = $state(false);
	let dragging = $state(false);
	// the value the dial has settled on; `reading` is the animated one that is drawn
	let current = $state(untrack(() => clamp(value ?? defaultValue, min, max)));
	let readout = $state(untrack(() => current.toFixed(decimalsOf(step))));
	const reading = motionValue(untrack(() => current));

	const range = $derived(Math.max(1e-9, max - min));
	const gap = $derived(360 - sweep);
	const start = $derived(90 + gap / 2);
	const end = $derived(start + sweep);
	const stiffness = $derived(200 + (clamp(speed, 0, 100) / 100) * 700);

	let grip: {
		pointerId: number;
		/** Value under the pointer once the press has become a drag. */
		at: number | null;
		samples: Sample[];
		/** Which end of the arc the pointer last was nearer to, for when it crosses the gap. */
		side: 'low' | 'high' | null;
		moved: boolean;
		x: number;
		y: number;
	} | null = null;

	let frame = 0;
	let last = 0;
	let previous: number | null = null;
	// smoothed speed, in range fractions per second
	let flow = 0;

	// where the first frame puts the arc and head, so a server render is not empty
	const initial = untrack(() => {
		const angle = start + clamp((current - min) / range, 0, 1) * sweep;
		const [x, y] = pointAt(angle);
		return { arc: angle - start > 0.05 ? arcPath(start, angle) : '', x, y };
	});

	const snap = (raw: number) =>
		step > 0 ? clamp(Math.round((raw - min) / step) * step + min, min, max) : clamp(raw, min, max);

	function commit(raw: number, finished: boolean, detail?: CometDialChangeDetail) {
		const next = snap(raw);
		if (next !== current) {
			current = next;
			onChange?.(next);
		}
		if (finished) onChangeEnd?.(next, detail ?? { velocity: 0, bounce: tapBounce });
	}

	function wake() {
		if (frame) return;
		last = performance.now();
		previous = null;
		frame = requestAnimationFrame(tick);
	}

	function tick(now: number) {
		frame = draw(now) ? requestAnimationFrame(tick) : 0;
	}

	/** Spring the drawn value to `to`, carrying over `velocity`. */
	function launch(to: number, bounce: number, velocity = reading.getVelocity()) {
		reading.stop();
		if (reduce) {
			reading.jump(to);
		} else {
			animate(reading, to, {
				type: 'spring',
				stiffness,
				damping: 2 * Math.sqrt(stiffness) * (1 - clamp(bounce, 0, 0.9)),
				mass: 1,
				velocity
			});
		}
		wake();
	}

	/** Draw one frame; true while anything is still moving. */
	function draw(now: number) {
		const dt = clamp((now - last) / 1000, 0, 0.05);
		last = now;
		if (grip?.at != null) {
			if (reduce) reading.jump(grip.at);
			else reading.set(reading.get() + (grip.at - reading.get()) * (1 - Math.exp(-dt / followTau)));
		}
		const shown = reading.get();
		const raw = previous === null || dt === 0 || reduce ? 0 : (shown - previous) / dt / range;
		previous = shown;
		flow += (raw - flow) * (1 - Math.exp(-dt / speedTau));

		const strength = clamp(Math.abs(flow) / fullSpeed, 0, 1);
		const forward = flow >= 0;
		const angle = start + clamp((shown - min) / range, 0, 1) * sweep;
		lit.setAttribute('d', angle - start > 0.05 ? arcPath(start, angle) : '');
		const [cx, cy] = pointAt(angle);
		head.setAttribute('cx', cx.toFixed(3));
		head.setAttribute('cy', cy.toFixed(3));

		// the tail trails behind the head, fading and thinning with every piece
		const piece = (cometReach * strength) / segments;
		tail.forEach((path, j) => {
			const from = clamp(forward ? angle - (j + 1) * piece : angle + j * piece, start, end);
			const to = clamp(forward ? angle - j * piece : angle + (j + 1) * piece, start, end);
			if (piece < 0.01 || to - from < 0.01) {
				if (path.style.opacity !== '0') path.style.opacity = '0';
				return;
			}
			const fade = 1 - j / segments;
			path.setAttribute('d', arcPath(from, to));
			path.setAttribute('stroke-width', (thickness + cometWidth * fade * strength).toFixed(2));
			path.style.opacity = (fade * strength).toFixed(3);
		});

		const text = clamp(shown, min, max).toFixed(decimalsOf(step));
		if (text !== readout) readout = text;

		const moving = !!grip || reading.isAnimating() || Math.abs(flow) > 0.002;
		if (!moving) {
			for (const path of tail) path.style.opacity = '0';
		}
		return moving;
	}

	// pointer position in the 200 x 200 box, centred on the dial
	function localPoint(clientX: number, clientY: number): [number, number] {
		const box = svg.getBoundingClientRect();
		return [((clientX - box.left) / box.width) * 200 - 100, ((clientY - box.top) / box.height) * 200 - 100];
	}

	function valueAt(clientX: number, clientY: number) {
		const [x, y] = localPoint(clientX, clientY);
		let relative = ((Math.atan2(y, x) * 180) / Math.PI - start + 720) % 360;
		if (relative > sweep) {
			// in the gap: stay on the end the pointer came from, or go to the nearer one
			relative = grip?.side
				? grip.side === 'high'
					? sweep
					: 0
				: relative < sweep + gap / 2
					? sweep
					: 0;
		} else if (grip) {
			grip.side = relative > sweep / 2 ? 'high' : 'low';
		}
		return min + (relative / sweep) * range;
	}

	function press(event: PointerEvent) {
		if (disabled || grip || event.button > 0) return;
		const [x, y] = localPoint(event.clientX, event.clientY);
		if (Math.hypot(x, y) < deadZone) return;
		event.preventDefault();
		try {
			svg.setPointerCapture(event.pointerId);
		} catch {
			// synthetic events have no active pointer to capture
		}
		svg.focus({ preventScroll: true });
		grip = {
			pointerId: event.pointerId,
			at: null,
			samples: [],
			side: null,
			moved: false,
			x: event.clientX,
			y: event.clientY
		};
		const at = valueAt(event.clientX, event.clientY);
		grip.samples.push([performance.now(), at]);
		dragging = true;
		commit(at, false);
		launch(snap(at), tapBounce);
	}

	function drag(event: PointerEvent) {
		if (!grip || grip.pointerId !== event.pointerId) return;
		if (!grip.moved) {
			if (Math.hypot(event.clientX - grip.x, event.clientY - grip.y) < dragSlop) return;
			grip.moved = true;
			reading.stop();
		}
		grip.at = valueAt(event.clientX, event.clientY);
		grip.samples.push([performance.now(), grip.at]);
		if (grip.samples.length > 4) grip.samples.shift();
		commit(grip.at, false);
		wake();
	}

	function release(event: PointerEvent) {
		if (!grip || grip.pointerId !== event.pointerId) return;
		const { moved, at, samples } = grip;
		grip = null;
		dragging = false;
		if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
		if (!moved) return commit(current, true);

		const stale = performance.now() - samples[samples.length - 1][0] > staleMs;
		const velocity = event.type === 'pointercancel' || stale ? 0 : velocityOf(samples);
		const bounce =
			tapBounce + (flickBounce - tapBounce) * clamp(Math.abs(velocity) / range / flickSpeed, 0, 1);
		const to = snap((at ?? current) + (velocity / 1000) * (decel / (1 - decel)) * momentum);
		commit(to, true, { velocity, bounce });
		launch(to, bounce, velocity);
	}

	function keydown(event: KeyboardEvent) {
		if (disabled) return;
		const jump = event.shiftKey ? 10 : 1;
		let to: number;
		switch (event.key) {
			case 'ArrowRight':
			case 'ArrowUp':
				to = current + step * jump;
				break;
			case 'ArrowLeft':
			case 'ArrowDown':
				to = current - step * jump;
				break;
			case 'PageUp':
				to = current + step * 10;
				break;
			case 'PageDown':
				to = current - step * 10;
				break;
			case 'Home':
				to = min;
				break;
			case 'End':
				to = max;
				break;
			default:
				return;
		}
		event.preventDefault();
		to = snap(to);
		reading.stop();
		reading.jump(to);
		commit(to, true);
		wake();
	}

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	// redraw when the geometry changes
	$effect(() => {
		void [min, max, step, sweep, thickness, cometReach, cometWidth];
		untrack(() => {
			readout = '';
			draw(performance.now());
		});
	});

	// follow a controlled value
	$effect(() => {
		const wanted = value;
		untrack(() => {
			if (wanted === undefined || grip) return;
			const next = snap(wanted);
			if (next === current) return;
			current = next;
			launch(next, tapBounce);
		});
	});

	$effect(() => () => {
		cancelAnimationFrame(frame);
		reading.destroy();
	});
</script>

<div
	class={['comet-dial', className]}
	data-dragging={dragging || undefined}
	data-disabled={disabled || undefined}
	style:--cd-accent={accent}
	style:--cd-ink={ink}
	style:--cd-size="{size}px"
	style:--cd-figure="{Math.round(size * 0.16)}px"
>
	<svg
		bind:this={svg}
		viewBox="0 0 200 200"
		role="slider"
		tabindex={disabled ? -1 : 0}
		aria-label={label}
		aria-valuemin={min}
		aria-valuemax={max}
		aria-valuenow={current}
		aria-valuetext="{current}{unit}"
		aria-disabled={disabled || undefined}
		onpointerdown={press}
		onpointermove={drag}
		onpointerup={release}
		onpointercancel={release}
		onkeydown={keydown}
	>
		<path class="track" d={arcPath(start, end)} stroke-width={thickness}></path>
		<path bind:this={lit} class="lit" d={initial.arc} stroke-width={thickness}></path>
		<g class="tail">
			{#each { length: segments } as _, j (j)}
				<path bind:this={tail[j]} style="opacity: 0"></path>
			{/each}
		</g>
		<circle bind:this={head} class="head" cx={initial.x} cy={initial.y} r={thickness * 1.8}></circle>
	</svg>
	<div class="readout" aria-hidden="true">
		<span class="figure">
			<span>{readout}</span>
			{#if unit}<span class="unit">{unit}</span>{/if}
		</span>
	</div>
</div>

<style>
	.comet-dial {
		position: relative;
		width: var(--cd-size);
		height: var(--cd-size);
		color: var(--cd-ink);
		font-family: var(--nu-font-sans, inherit);
		user-select: none;
		-webkit-touch-callout: none;
		-webkit-tap-highlight-color: transparent;
	}
	.comet-dial[data-disabled] {
		opacity: 0.55;
	}
	svg {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 50%;
		outline: none;
		cursor: grab;
		touch-action: none;
	}
	svg:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--cd-accent) 60%, transparent);
		outline-offset: 4px;
	}
	[data-dragging] svg {
		cursor: grabbing;
	}
	[data-disabled] svg {
		pointer-events: none;
		cursor: default;
	}
	path {
		fill: none;
		stroke-linecap: round;
	}
	.track {
		stroke: var(--cd-ink);
		opacity: 0.24;
	}
	.lit {
		stroke: var(--cd-accent);
		opacity: 0.7;
	}
	.tail path {
		stroke: var(--cd-accent);
	}
	.head {
		fill: var(--cd-accent);
	}
	.readout {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		pointer-events: none;
	}
	.figure {
		display: inline-flex;
		align-items: baseline;
		gap: 0.06em;
		font-size: var(--cd-figure);
		font-weight: 500;
		letter-spacing: -0.04em;
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}
	.unit {
		font-size: 0.5em;
		opacity: 0.5;
	}
</style>
