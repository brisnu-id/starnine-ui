<script module lang="ts">
	export type EchoTextDirection = 'right' | 'left' | 'up' | 'down' | 'diagonal';
	export type EchoTextMode = 'entrance' | 'pointer' | 'both';
	export type EchoTextTrail = 'pointer' | 'auto' | 'scroll';
	export type EchoTextEase = 'linear' | 'ease-out' | 'ease-in-out' | 'snappy';
	export type EchoTextStyle = 'solid' | 'outline';

	interface Burst {
		start: number;
		x: number;
		y: number;
		nodes: HTMLElement[];
	}

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

	const vectors: Record<EchoTextDirection, { x: number; y: number }> = {
		right: { x: 1, y: 0 },
		left: { x: -1, y: 0 },
		up: { x: 0, y: -1 },
		down: { x: 0, y: 1 },
		diagonal: { x: 0.72, y: 0.72 }
	};

	const easings: Record<EchoTextEase, (t: number) => number> = {
		linear: (t) => t,
		'ease-out': (t) => 1 - (1 - t) ** 3,
		'ease-in-out': (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
		snappy: (t) => 1 - (1 - t) ** 5
	};

	// auto trail: one figure-eight per period, starting after the pointer has been still this long
	const driftPeriod = 7200;
	const driftIdle = 2600;
	const burstLife = 1100;
	const burstGap = 80;

	const scrollOf = (target: Document | Element): [number, number] =>
		target instanceof Element ? [target.scrollLeft, target.scrollTop] : [scrollX, scrollY];
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		text?: string;
		/** Number of ghost copies, up to 24. */
		echoes?: number;
		/** How far each copy falls behind, 0.02 to 0.5. */
		lag?: number;
		/** Spread of the trail, in px. */
		offset?: number;
		/** Where the copies start during the entrance. */
		direction?: EchoTextDirection;
		/** Opacity kept from one copy to the next, 0.1 to 0.95. */
		fade?: number;
		/** Blur of the last copy, in px. */
		blur?: number;
		/** Colour mixed into the copies; false keeps the text colour. */
		tint?: string | false;
		/** First and last copy colours; overrides tint. */
		echoColors?: [string, string];
		echoStyle?: EchoTextStyle;
		/** Scale of the last copy. */
		echoScale?: number;
		/** Play an entrance, follow the pointer, or both. */
		mode?: EchoTextMode;
		/** What moves the trail after the entrance: the pointer, a slow drift, or scrolling. */
		trail?: EchoTextTrail;
		/** Send a ring of copies out from a click. */
		clickBurst?: boolean;
		/** Pointer distance that pulls the trail its full offset, in px. */
		cursorRadius?: number;
		/** Entrance length, in ms. */
		duration?: number;
		ease?: EchoTextEase;
		/** A number is px. */
		fontSize?: string | number;
		fontWeight?: string | number;
		color?: string;
		class?: string;
		style?: string;
	}

	let {
		text = 'Gema Gerak',
		echoes = 12,
		lag = 0.24,
		offset = 36,
		direction = 'right',
		fade = 0.72,
		blur = 3,
		tint = 'var(--nu-brand-400, #3dca8f)',
		echoColors,
		echoStyle = 'solid',
		echoScale = 1,
		mode = 'both',
		trail = 'pointer',
		clickBurst = true,
		cursorRadius = 320,
		duration = 900,
		ease = 'ease-out',
		fontSize = 'clamp(3rem, 9vw, 7rem)',
		fontWeight = 800,
		color = 'currentColor',
		class: className,
		style
	}: Props = $props();

	let root = $state<HTMLSpanElement>();
	let burstLayer = $state<HTMLSpanElement>();
	let reduced = $state(false);
	/** Index 0 is the text itself; 1 and up are the copies, nearest first. */
	const layers: (HTMLSpanElement | null)[] = [];

	const count = $derived(reduced ? 0 : clamp(Math.round(echoes), 0, 24));
	// farthest copy first, so nearer copies stack on top
	const order = $derived(Array.from({ length: count }, (_, i) => count - i));

	function echoColor(index: number) {
		if (echoColors?.length) {
			const depth = count > 1 ? (index - 1) / (count - 1) : 0;
			return `color-mix(in srgb, ${echoColors[echoColors.length - 1]} ${Math.round(depth * 100)}%, ${echoColors[0]})`;
		}
		return tint ? `color-mix(in srgb, ${tint} ${Math.min(72, 18 + index * 5)}%, currentColor)` : undefined;
	}

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		const sync = () => (reduced = media.matches);
		sync();
		media.addEventListener('change', sync);
		return () => media.removeEventListener('change', sync);
	});

	$effect(() => {
		const node = root;
		const settings = {
			count,
			vector: vectors[direction] ?? vectors.right,
			offset: clamp(Number(offset) || 0, 0, 120),
			reach: clamp(Number(cursorRadius) || 320, 40, 1200),
			lag: clamp(Number(lag) || 0.16, 0.02, 0.5),
			fade: clamp(Number(fade) || 0.64, 0.1, 0.95),
			blur: clamp(Number(blur) || 0, 0, 16),
			scale: clamp(Number(echoScale) || 1, 0.25, 2.5),
			duration: Math.max(0, Number(duration) || 0),
			ease: easings[ease] ?? easings['ease-out'],
			mode,
			trail,
			clickBurst
		};
		if (!node || reduced) return;
		return untrack(() => start(node, settings));
	});

	function start(
		node: HTMLSpanElement,
		o: {
			count: number;
			vector: { x: number; y: number };
			offset: number;
			reach: number;
			lag: number;
			fade: number;
			blur: number;
			scale: number;
			duration: number;
			ease: (t: number) => number;
			mode: EchoTextMode;
			trail: EchoTextTrail;
			clickBurst: boolean;
		}
	) {
		const { count, vector, offset, lag } = o;
		const entrance = o.mode === 'entrance' || o.mode === 'both';
		const live = o.mode === 'pointer' || o.mode === 'both';
		const drifting = live && o.trail === 'auto';
		const scrolling = live && o.trail === 'scroll';
		const following = live && !scrolling && matchMedia('(hover: hover) and (pointer: fine)').matches;
		const driftSpacing = 0.12 + lag * 1.1;
		const burstReach = clamp(offset / 36, 0.35, 2.5);
		const shiftLimit = offset * 4;

		// entrance start: each copy further out along the direction
		const startAt = (index: number) => (entrance ? offset * (index + 0.35) : 0);
		const positions = Array.from({ length: count + 1 }, (_, i) => ({
			x: vector.x * startAt(i),
			y: vector.y * startAt(i)
		}));
		// scroll trail: extra lean of each copy against the scroll velocity
		const bends = Array.from({ length: count + 1 }, () => ({ x: 0, y: 0 }));
		const target = { x: 0, y: 0, lastX: 0, lastY: 0 };
		const push = { x: 0, y: 0, vx: 0, vy: 0 };
		let bursts: Burst[] = [];
		let activity = entrance ? 1 : 0;
		const started = performance.now();
		let lastTime = 0;
		let drift = 0;
		let phase = 0;
		let near = false;
		let lastPointer = -Infinity;
		let visible = true;
		let frame = 0;

		for (let i = 1; i <= count; i++) {
			const layer = layers[i];
			if (layer) layer.style.filter = o.blur > 0 ? `blur(${((o.blur * i) / count).toFixed(2)}px)` : 'none';
		}

		function drawBursts(now: number) {
			bursts = bursts.filter((burst) => {
				let alive = false;
				burst.nodes.forEach((copy, i) => {
					const t = (now - burst.start - i * burstGap) / burstLife;
					if (t < 1) alive = true;
					const progress = clamp(t, 0, 1);
					const spread = 1 - (1 - progress) ** 3;
					const peak = 0.75 * o.fade ** (i * 0.5);
					const opacity = t <= 0 ? 0 : Math.min(1, progress * 8) * (1 - progress) ** 1.5 * peak;
					copy.style.transform = `translate3d(${burst.x.toFixed(2)}px, ${burst.y.toFixed(2)}px, 0) scale(${(1 + spread * 0.34 * burstReach).toFixed(4)})`;
					copy.style.opacity = opacity.toFixed(3);
					copy.style.filter = o.blur > 0 ? `blur(${(o.blur * 0.3 * spread).toFixed(2)}px)` : 'none';
				});
				if (!alive) burst.nodes.forEach((copy) => copy.remove());
				return alive;
			});
		}

		function draw(now: number) {
			frame = 0;
			const dt = lastTime ? clamp(now - lastTime, 0, 64) : 16.67;
			const step = dt / 16.67;
			lastTime = now;

			const progress = entrance && o.duration > 0 ? clamp((now - started) / o.duration, 0, 1) : 1;
			const rest = entrance ? 1 - o.ease(progress) : 0;
			const targetSpeed = Math.hypot(target.x - target.lastX, target.y - target.lastY);
			target.lastX = target.x;
			target.lastY = target.y;

			if (drifting) {
				const away = !following || !near || now - lastPointer > driftIdle;
				drift += ((away ? 1 : 0) - drift) * (1 - 0.965 ** step);
				phase += (dt / driftPeriod) * Math.PI * 2;
			}
			if (scrolling) {
				const blend = 1 - 0.7 ** step;
				push.vx += (push.x / Math.max(step, 0.25) - push.vx) * blend;
				push.vy += (push.y / Math.max(step, 0.25) - push.vy) * blend;
				push.x = push.y = 0;
			}

			const speed = Math.hypot(push.vx, push.vy);
			const shiftX = clamp(-push.vx * 3.2, -shiftLimit, shiftLimit);
			const shiftY = clamp(-push.vy * 3.2, -shiftLimit, shiftLimit);
			const followX = target.x * (1 - drift);
			const followY = target.y * (1 - drift);
			let separation = 0;
			let gap = 0;

			for (let i = 0; i <= count; i++) {
				const layer = layers[i];
				const at = positions[i];
				const bend = bends[i];
				if (!layer) continue;

				const depth = count ? i / count : 0;
				const away = rest * offset * (i + 0.35);
				let wantX = followX + vector.x * away;
				let wantY = followY + vector.y * away;
				if (drift > 0.0005) {
					const angle = phase - i * driftSpacing;
					const swing = offset * drift * (0.25 + 0.75 * depth);
					wantX += Math.sin(angle) * swing;
					wantY += Math.sin(angle) * Math.cos(angle) * swing * 1.3;
				}

				// farther copies ease more slowly, which is what draws the trail out
				const lerp = 1 - (1 - clamp(0.34 / (1 + i * lag * 4.2), 0.018, 0.36)) ** step;
				const bendLerp = 1 - (1 - 0.3 / (1 + depth * (1 + lag * 8))) ** step;
				at.x += (wantX - at.x) * lerp;
				at.y += (wantY - at.y) * lerp;
				bend.x += (shiftX * depth - bend.x) * bendLerp;
				bend.y += (shiftY * depth - bend.y) * bendLerp;
				gap = Math.max(
					gap,
					Math.abs(wantX - at.x),
					Math.abs(wantY - at.y),
					Math.abs(shiftX * depth - bend.x),
					Math.abs(shiftY * depth - bend.y)
				);

				const x = at.x + bend.x;
				const y = at.y + bend.y;
				const scale = 1 + (o.scale - 1) * depth;
				layer.style.transform = `translate3d(${x.toFixed(3)}px, ${y.toFixed(3)}px, 0) scale(${scale.toFixed(4)})`;
				if (i > 0) separation = Math.max(separation, Math.hypot(x - positions[0].x, y - positions[0].y));
			}

			// the copies show while the trail is spread or moving and fade out as it settles
			const goal = Math.max(
				rest,
				offset > 0 ? clamp(separation / (offset * 2.25), 0, 1) : 0,
				offset > 0 ? clamp(targetSpeed / (offset * 0.35), 0, 1) : 0,
				drift * 0.9,
				clamp(speed / 5, 0, 1)
			);
			activity += (goal - activity) * (1 - 0.82 ** step);

			drawBursts(now);

			const running =
				progress < 1 ||
				activity > 0.002 ||
				gap > 0.05 ||
				speed > 0.02 ||
				bursts.length > 0 ||
				(drifting && visible);
			if (!running) activity = 0;
			for (let i = 1; i <= count; i++) {
				const layer = layers[i];
				if (layer) layer.style.opacity = String(o.fade ** i * activity);
			}
			if (running) frame = requestAnimationFrame(draw);
		}

		const wake = () => {
			if (frame) return;
			lastTime = 0;
			frame = requestAnimationFrame(draw);
		};

		const onPointerMove = (event: PointerEvent) => {
			const rect = node.getBoundingClientRect();
			if (!rect.width || !rect.height) return;
			const dx = event.clientX - (rect.left + rect.width / 2);
			const dy = event.clientY - (rect.top + rect.height / 2);
			const distance = Math.hypot(dx, dy);
			const pull = distance > 0 ? clamp(distance / o.reach, 0, 1) / distance : 0;
			target.x = dx * pull * offset;
			target.y = dy * pull * offset * 0.72;
			near = distance <= o.reach;
			lastPointer = performance.now();
			wake();
		};
		// the pointer left the window
		const onPointerOut = (event: PointerEvent) => {
			if (event.relatedTarget) return;
			target.x = target.y = 0;
			near = false;
			wake();
		};

		const scrolled = new WeakMap<Document | Element, [number, number]>();
		const onScroll = (event: Event) => {
			const source = event.target;
			if (!(source instanceof Document) && !(source instanceof Element && source.contains(node))) return;
			const [x, y] = scrollOf(source);
			const last = scrolled.get(source);
			scrolled.set(source, [x, y]);
			if (!last) return;
			push.x -= x - last[0];
			push.y -= y - last[1];
			wake();
		};

		const onClick = (event: MouseEvent) => {
			const rect = node.getBoundingClientRect();
			if (!burstLayer || !count || !rect.width || !rect.height) return;
			const originX = clamp((event.clientX - rect.left) / rect.width, 0, 1) * 100;
			const originY = clamp((event.clientY - rect.top) / rect.height, 0, 1) * 100;
			const amount = clamp(Math.round(count / 3) + 2, 3, 6);
			const nodes: HTMLElement[] = [];
			for (let i = 0; i < amount; i++) {
				const source = layers[1 + Math.round((i / Math.max(1, amount - 1)) * (count - 1))];
				if (!source) continue;
				const copy = source.cloneNode(true) as HTMLSpanElement;
				copy.style.transformOrigin = `${originX.toFixed(1)}% ${originY.toFixed(1)}%`;
				copy.style.opacity = '0';
				burstLayer.append(copy);
				nodes.push(copy);
			}
			bursts.push({ start: performance.now(), x: positions[0]?.x || 0, y: positions[0]?.y || 0, nodes });
			while (bursts.length > 4) bursts.shift()?.nodes.forEach((copy) => copy.remove());
			wake();
		};

		if (following) {
			addEventListener('pointermove', onPointerMove, { passive: true });
			document.addEventListener('pointerout', onPointerOut);
		}
		if (scrolling) {
			scrolled.set(document, scrollOf(document));
			for (let parent = node.parentElement; parent; parent = parent.parentElement)
				scrolled.set(parent, scrollOf(parent));
			document.addEventListener('scroll', onScroll, { capture: true, passive: true });
		}
		if (o.clickBurst) node.addEventListener('click', onClick);

		let observer: IntersectionObserver | undefined;
		if (drifting) {
			observer = new IntersectionObserver((entries) => {
				visible = entries[entries.length - 1].isIntersecting;
				if (visible) wake();
			});
			observer.observe(node);
		}

		draw(started);

		return () => {
			cancelAnimationFrame(frame);
			removeEventListener('pointermove', onPointerMove);
			document.removeEventListener('pointerout', onPointerOut);
			document.removeEventListener('scroll', onScroll, { capture: true });
			node.removeEventListener('click', onClick);
			observer?.disconnect();
			bursts.forEach((burst) => burst.nodes.forEach((copy) => copy.remove()));
		};
	}
</script>

<span
	bind:this={root}
	class={['echo-text', className]}
	style:font-size={typeof fontSize === 'number' ? `${fontSize}px` : fontSize}
	style:font-weight={fontWeight}
	style:color
	style:cursor={clickBurst && count > 0 ? 'pointer' : undefined}
	{style}
>
	{#each order as index (index)}
		<span
			bind:this={layers[index]}
			class={['echo', echoStyle === 'outline' && 'outline']}
			aria-hidden="true"
			style:color={echoColor(index)}>{text}</span
		>
	{/each}
	<span bind:this={burstLayer} class="bursts" aria-hidden="true"></span>
	<span bind:this={layers[0]} class="front">{text}</span>
</span>

<style>
	.echo-text {
		position: relative;
		display: inline-block;
		white-space: nowrap;
		user-select: none;
		line-height: 0.9;
		letter-spacing: -0.04em;
		contain: layout style;
		font-kerning: normal;
		text-rendering: geometricPrecision;
	}
	.echo {
		position: absolute;
		inset: 0;
		display: block;
		pointer-events: none;
		transform-origin: center;
		backface-visibility: hidden;
		will-change: transform, opacity;
	}
	.outline {
		-webkit-text-fill-color: transparent;
		-webkit-text-stroke: max(1px, 0.014em) currentColor;
	}
	.bursts {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.front {
		position: relative;
		z-index: 2;
		display: block;
		pointer-events: none;
		text-shadow: 0 0.035em 0 rgb(255 255 255 / 0.04);
		will-change: transform;
	}
	@media (prefers-reduced-motion: reduce) {
		.echo {
			display: none;
		}
		.front {
			transform: none !important;
		}
	}
</style>
