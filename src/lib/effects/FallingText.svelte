<script module lang="ts">
	export type FallingTextTrigger = 'auto' | 'hover' | 'click' | 'scroll';
	export type FallingTextVariant = 'text' | 'tiles';
	export type FallingTextSplit = 'words' | 'letters';
	export type FallingTextOrder = 'random' | 'sequence' | 'center' | 'together';
	export type FallingTextTheme = 'dark' | 'light';
	export type FallingTextStyle = Record<string, string | number | null | undefined>;

	const STEP = 1000 / 120; // physics step, in ms
	const WALL = 400; // thickness of the walls that keep the pile in the box
	const SPRING =
		'linear(0, 0.0603, 0.2033, 0.3821, 0.5633, 0.7258, 0.8584, 0.9574, 1.0242, 1.0634, 1.0809, 1.0828, 1.0747, 1.0613, 1.046, 1.0313, 1.0186, 1.0085, 1.0012, 0.9965, 0.994, 0.9931, 0.9933, 0.9941, 0.9953, 0.9966, 0.9978, 0.9988, 1)';
	const UNITLESS =
		/^(opacity|zIndex|fontWeight|lineHeight|flex|flexGrow|flexShrink|order|scale|aspectRatio)$/;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const pose = (x: number, y: number, angle: number) =>
		`translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${angle.toFixed(4)}rad)`;

	function inline(style: string | FallingTextStyle | undefined) {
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

	/** Near-black or white, whichever reads better on a 3 or 6 digit hex colour. */
	function inkFor(color: string) {
		let hex = String(color).trim().replace('#', '');
		if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
		if (!/^[0-9a-f]{6}$/i.test(hex)) return '#ffffff';
		const [r, g, b] = [0, 2, 4].map((i) => {
			const c = parseInt(hex.slice(i, i + 2), 16) / 255;
			return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#0a0a0a' : '#ffffff';
	}

	// the soft overshoot needs linear(); older browsers get a bezier that overshoots too
	const springEase = () =>
		typeof CSS !== 'undefined' && CSS.supports?.('transition-timing-function', 'linear(0, 1)')
			? SPRING
			: 'cubic-bezier(0.34, 1.4, 0.64, 1)';
</script>

<script lang="ts">
	import Matter from 'matter-js';
	import { untrack } from 'svelte';

	interface Props {
		text?: string;
		/** Words, or the start of words, to emphasise. */
		highlightWords?: string[];
		/** Extra class for the emphasised words. */
		highlightClass?: string;
		/** What lets the text fall: right after fonts load, pointer entering, a click, or scrolling into view. */
		trigger?: FallingTextTrigger;
		/** 'tiles' puts each piece on a small card. */
		variant?: FallingTextVariant;
		split?: FallingTextSplit;
		/** Negative values make the pieces rise. */
		gravity?: number;
		/** 0 to 1. */
		bounciness?: number;
		/** How hard pieces are thrown sideways and up when let go, 0 to 1. */
		scatter?: number;
		/** Seconds between one piece and the next being let go. */
		stagger?: number;
		order?: FallingTextOrder;
		/** Grab and throw pieces with the pointer. */
		draggable?: boolean;
		/** How tightly a grabbed piece follows the pointer, 0.01 to 1. */
		mouseConstraintStiffness?: number;
		/** How hard a moving pointer nudges pieces, 0 to switch it off. */
		cursorPush?: number;
		/** Seconds the pile must lie still, with the pointer away, before it flies back; 0 keeps it. */
		restoreDelay?: number;
		/** Any CSS size. */
		fontSize?: string;
		/** Hex colour of emphasised words and tiles. */
		accentColor?: string;
		/** The look of tiles. */
		theme?: FallingTextTheme;
		backgroundColor?: string;
		/** Outline every piece. */
		wireframes?: boolean;
		class?: string;
		style?: string | FallingTextStyle;
	}

	interface Piece {
		el: HTMLElement;
		body: Matter.Body;
		w: number;
		h: number;
		/** Resting place in the box. */
		homeX: number;
		homeY: number;
		/** Pose at the last physics step, to blend towards the next one. */
		prev: { x: number; y: number; angle: number };
		/** Pose last written to the element. */
		shown: { x: number; y: number; angle: number };
		/** Seconds after the start at which it is let go. */
		at: number;
		released: boolean;
		/** Set when a falling piece hit it from above, so it lets go on its own. */
		knocked: boolean;
		pushedAt: number;
	}

	let {
		text = '',
		highlightWords = [],
		highlightClass = 'highlighted',
		trigger = 'auto',
		variant = 'text',
		split = 'words',
		gravity = 1,
		bounciness = 0.2,
		scatter = 0.5,
		stagger = 0.03,
		order = 'random',
		draggable = true,
		mouseConstraintStiffness = 0.2,
		cursorPush = 0.5,
		restoreDelay = 0,
		fontSize = '1rem',
		accentColor = '#19b378',
		theme = 'dark',
		backgroundColor = 'transparent',
		wireframes = false,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let block: HTMLDivElement;
	let phase = $state<'idle' | 'falling' | 'restoring'>('idle');
	let dragging = $state(false);

	// a string, so a new array with the same words does not restart the simulation
	const marks = $derived(highlightWords.join('\u0000'));
	const groups = $derived(
		String(text)
			.split(/\s+/)
			.filter(Boolean)
			.map((word) => ({
				word,
				highlighted:
					marks !== '' && marks.split('\u0000').some((mark) => mark && word.startsWith(mark))
			}))
	);

	function simulate() {
		if (!container || !block) return;
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		let engine: Matter.Engine | null = null;
		let pieces: Piece[] = [];
		let walls: Matter.Body[] = [];
		let grab: { constraint: Matter.Constraint; id: number } | null = null;
		let frameId = 0;
		let lastTime = 0;
		let clock = 0; // seconds since the fall began
		let carry = 0; // ms of physics time not yet stepped
		let quietSince: number | null = null;
		let inside = false;
		let visible = true;
		let armed = true; // the scroll trigger fires again once the text has left the view
		let appliedBounce: number | null = null;
		const pointer = { x: 0, y: 0, vx: 0, vy: 0, time: 0 };

		const gravityY = () => clamp(gravity, -3, 4) * 1.4;
		const local = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			return {
				x: event.clientX - rect.left - container.clientLeft,
				y: event.clientY - rect.top - container.clientTop
			};
		};

		function placeWalls() {
			if (!engine) return;
			const w = container.clientWidth;
			const h = container.clientHeight;
			const [floor, left, right, ceiling] = walls;
			Matter.Body.setPosition(floor, { x: w / 2, y: h + WALL / 2 });
			Matter.Body.setPosition(left, { x: -WALL / 2, y: h / 2 });
			Matter.Body.setPosition(right, { x: w + WALL / 2, y: h / 2 });
			Matter.Body.setPosition(ceiling, { x: w / 2, y: -WALL / 2 });
			for (const piece of pieces) Matter.Sleeping.set(piece.body, false);
		}

		function draw(blend: number) {
			for (const piece of pieces) {
				const { body, prev, shown } = piece;
				const x = prev.x + (body.position.x - prev.x) * blend;
				const y = prev.y + (body.position.y - prev.y) * blend;
				const angle = prev.angle + (body.angle - prev.angle) * blend;
				if (
					Math.abs(x - shown.x) < 0.01 &&
					Math.abs(y - shown.y) < 0.01 &&
					Math.abs(angle - shown.angle) < 0.0001
				)
					continue;
				Object.assign(shown, { x, y, angle });
				piece.el.style.transform = pose(x - piece.w / 2, y - piece.h / 2, angle);
			}
		}

		function release(piece: Piece) {
			piece.released = true;
			Matter.Body.setStatic(piece.body, false);
			Matter.Sleeping.set(piece.body, false);
			const kick = clamp(scatter, 0, 1) * (piece.knocked ? 0.4 : 1);
			Matter.Body.setVelocity(piece.body, {
				x: (Math.random() - 0.5) * 6 * kick,
				y: -Math.random() * 2.5 * kick
			});
			Matter.Body.setAngularVelocity(piece.body, (Math.random() - 0.5) * 0.12 * kick);
		}

		function frame(now: number) {
			frameId = 0;
			if (!engine || !visible) return;
			const dt = Math.min(0.05, lastTime ? (now - lastTime) / 1000 : 1 / 60);
			lastTime = now;
			clock += dt;
			engine.gravity.y = gravityY();
			const bounce = clamp(bounciness, 0, 1);
			if (bounce !== appliedBounce) {
				appliedBounce = bounce;
				for (const piece of pieces) piece.body.restitution = bounce;
			}
			for (const piece of pieces)
				if (!piece.released && (clock >= piece.at || piece.knocked)) release(piece);

			// fixed steps keep the pile stable; the remainder is blended in draw()
			carry += dt * 1000;
			while (carry >= STEP) {
				for (const { body, prev } of pieces)
					Object.assign(prev, { x: body.position.x, y: body.position.y, angle: body.angle });
				Matter.Engine.update(engine, STEP);
				carry -= STEP;
			}
			draw(carry / STEP);

			const settled = pieces.every(
				(piece) => piece.released && (piece.body.isSleeping || piece.body.speed < 0.05)
			);
			if (restoreDelay > 0 && settled && !inside && !grab) {
				quietSince ??= now;
				if (now - quietSince > restoreDelay * 1000) return restore();
			} else quietSince = null;
			frameId = requestAnimationFrame(frame);
		}

		function wake() {
			if (frameId || !engine || !visible) return;
			lastTime = 0;
			frameId = requestAnimationFrame(frame);
		}

		function fall() {
			if (phase !== 'idle' || still) return;
			const nodes = [...block.querySelectorAll<HTMLElement>('[data-piece]')];
			if (!nodes.length) return;

			const box = container.getBoundingClientRect();
			const rects = nodes.map((node) => {
				const rect = node.getBoundingClientRect();
				return {
					x: rect.left - box.left - container.clientLeft,
					y: rect.top - box.top - container.clientTop,
					w: rect.width,
					h: rect.height
				};
			});
			// the pieces leave the flow, so keep the space they took
			block.style.minHeight = `${block.offsetHeight}px`;

			const world = Matter.Engine.create({
				enableSleeping: true,
				positionIterations: 10,
				velocityIterations: 8
			});
			world.gravity.y = gravityY();
			const bar = (w: number, h: number, friction: number) =>
				Matter.Bodies.rectangle(0, 0, w, h, { isStatic: true, friction });
			walls = [
				bar(10000, WALL, 0.8),
				bar(WALL, 10000, 0.3),
				bar(WALL, 10000, 0.3),
				bar(10000, WALL, 0.3)
			];

			const middle = rects.reduce((sum, rect) => sum + rect.x + rect.w / 2, 0) / rects.length;
			const span = Math.max(1, ...rects.map((rect) => Math.abs(rect.x + rect.w / 2 - middle)));
			const shuffled = rects.map((_, index) => index).sort(() => Math.random() - 0.5);

			pieces = nodes.map((el, index) => {
				const { x, y, w, h } = rects[index];
				const radius = Math.max(
					0,
					Math.min(variant === 'tiles' ? h * 0.28 : 4, w / 2 - 1, h / 2 - 1)
				);
				const body = Matter.Bodies.rectangle(
					x + w / 2,
					y + h / 2,
					Math.max(2, w - 1),
					Math.max(2, h - 1),
					{
						chamfer: radius > 0.5 ? { radius } : undefined,
						restitution: clamp(bounciness, 0, 1),
						friction: 0.4,
						frictionStatic: 0.8,
						frictionAir: 0.012,
						density: 0.0015,
						slop: 0.02
					}
				);
				Matter.Body.setStatic(body, true);
				const rank =
					order === 'random'
						? shuffled[index]
						: order === 'center'
							? (Math.abs(x + w / 2 - middle) / span) * (rects.length - 1)
							: index;
				el.style.width = `${w}px`;
				el.style.height = `${h}px`;
				el.style.transform = pose(x, y, 0);
				const at = body.position;
				return {
					el,
					body,
					w,
					h,
					homeX: x,
					homeY: y,
					prev: { x: at.x, y: at.y, angle: 0 },
					shown: { x: at.x, y: at.y, angle: 0 },
					at: order === 'together' ? 0 : rank * Math.max(0, stagger),
					released: false,
					knocked: false,
					pushedAt: 0
				};
			});
			Matter.Composite.add(world.world, [...walls, ...pieces.map((piece) => piece.body)]);

			// a piece that is hit from above while still held lets go too
			const byBody = new Map(pieces.map((piece) => [piece.body, piece]));
			Matter.Events.on(world, 'collisionStart', (event) => {
				const down = Math.sign(world.gravity.y) || 1;
				for (const pair of event.pairs) {
					const a = byBody.get(pair.bodyA);
					const b = byBody.get(pair.bodyB);
					if (!a || !b || a.released === b.released) continue;
					const [moving, held] = a.released ? [a, b] : [b, a];
					if ((held.body.position.y - moving.body.position.y) * down > held.h * 0.25)
						held.knocked = true;
				}
			});

			engine = world;
			placeWalls();
			phase = 'falling';
			clock = carry = 0;
			quietSince = null;
			appliedBounce = clamp(bounciness, 0, 1);
			wake();
		}

		function restore() {
			if (phase !== 'falling') return;
			phase = 'restoring';
			if (grab && engine) Matter.Composite.remove(engine.world, grab.constraint);
			grab = null;
			dragging = false;
			cancelAnimationFrame(frameId);
			frameId = 0;
			const easing = springEase();
			const topFirst = [...pieces].sort((a, b) => a.body.position.y - b.body.position.y);
			const flights = topFirst.map((piece, index) => {
				const { body } = piece;
				const from = pose(
					body.position.x - piece.w / 2,
					body.position.y - piece.h / 2,
					Math.atan2(Math.sin(body.angle), Math.cos(body.angle))
				);
				const to = pose(piece.homeX, piece.homeY, 0);
				piece.el.style.transform = to;
				return piece.el.animate([{ transform: from }, { transform: to }], {
					duration: 760,
					delay: Math.min(index * 14, 360),
					easing,
					fill: 'backwards'
				});
			});
			Promise.all(flights.map((flight) => flight.finished.catch(() => null))).then(() => {
				if (phase === 'restoring') reset();
			});
		}

		function reset(rearm = true) {
			cancelAnimationFrame(frameId);
			frameId = 0;
			if (engine) {
				Matter.Composite.clear(engine.world, false);
				Matter.Engine.clear(engine);
			}
			engine = null;
			for (const { el } of pieces) {
				el.getAnimations().forEach((animation) => animation.cancel());
				el.style.width = el.style.height = el.style.transform = '';
			}
			pieces = [];
			walls = [];
			grab = null;
			block.style.minHeight = '';
			phase = 'idle';
			dragging = false;
			if (rearm) armed = true;
		}

		function drop(event: PointerEvent) {
			if (!grab || event.pointerId !== grab.id) return;
			if (engine) Matter.Composite.remove(engine.world, grab.constraint);
			grab = null;
			dragging = false;
		}

		function pickUp(event: PointerEvent) {
			if (
				!engine ||
				phase !== 'falling' ||
				!draggable ||
				(event.pointerType === 'mouse' && event.button !== 0)
			)
				return;
			const point = local(event);
			const hit = Matter.Query.point(
				pieces.filter((piece) => piece.released).map((piece) => piece.body),
				point
			)[0];
			if (!hit) return;
			event.preventDefault();
			container.setPointerCapture?.(event.pointerId);
			Matter.Sleeping.set(hit, false);
			const constraint = Matter.Constraint.create({
				pointA: point,
				bodyB: hit,
				pointB: { x: point.x - hit.position.x, y: point.y - hit.position.y },
				stiffness: clamp(mouseConstraintStiffness, 0.01, 1),
				damping: 0.08,
				length: 0
			});
			Matter.Composite.add(engine.world, constraint);
			grab = { constraint, id: event.pointerId };
			dragging = true;
			wake();
		}

		function move(event: PointerEvent) {
			const point = local(event);
			const now = performance.now();
			const dt = Math.max(1, now - pointer.time);
			if (pointer.time && dt < 120) {
				const blend = Math.min(1, dt / 40);
				pointer.vx += ((point.x - pointer.x) / dt - pointer.vx) * blend;
				pointer.vy += ((point.y - pointer.y) / dt - pointer.vy) * blend;
			} else {
				pointer.vx = pointer.vy = 0;
			}
			Object.assign(pointer, point, { time: now });
			inside = true;
			if (phase === 'idle' && trigger === 'hover') fall();
			if (phase !== 'falling') return;
			if (grab && event.pointerId === grab.id) {
				grab.constraint.pointA = point;
				return;
			}

			// a moving pointer flicks the pieces it passes over
			const push = clamp(cursorPush, 0, 2);
			const speed = Math.hypot(pointer.vx, pointer.vy);
			if (!push || speed < 0.35) return;
			let touched = false;
			for (const piece of pieces) {
				if (!piece.released) continue;
				const { body } = piece;
				const reach = Math.max(piece.w, piece.h) / 2 + 18;
				const distance = Math.hypot(body.position.x - point.x, body.position.y - point.y);
				if (distance > reach || now - piece.pushedAt < 60) continue;
				piece.pushedAt = now;
				const kick = Math.min(20, speed * push * (1 - (distance / reach) ** 2) * 16);
				Matter.Sleeping.set(body, false);
				Matter.Body.setVelocity(body, {
					x: body.velocity.x + (pointer.vx / speed) * kick,
					y: body.velocity.y + (pointer.vy / speed) * kick - kick * 0.7
				});
				Matter.Body.setAngularVelocity(
					body,
					body.angularVelocity + (Math.random() - 0.5) * 0.06 * push
				);
				touched = true;
			}
			if (touched) wake();
		}

		const visibility =
			typeof IntersectionObserver === 'undefined'
				? null
				: new IntersectionObserver(
						(entries) => {
							const entry = entries[entries.length - 1];
							visible = entry.isIntersecting;
							if (visible) wake();
							if (trigger !== 'scroll') return;
							if (entry.intersectionRatio >= 0.3) {
								if (armed) {
									armed = false;
									fall();
								}
							} else if (phase === 'idle') armed = true;
						},
						{ threshold: [0, 0.3] }
					);
		visibility?.observe(container);

		const resizeObserver = new ResizeObserver(() => {
			if (phase !== 'falling') return;
			placeWalls();
			wake();
		});
		resizeObserver.observe(container);

		const events = new AbortController();
		const { signal } = events;
		container.addEventListener(
			'pointerenter',
			() => {
				inside = true;
				if (trigger === 'hover') fall();
			},
			{ signal }
		);
		container.addEventListener('pointerleave', () => (inside = false), { signal });
		container.addEventListener('click', () => trigger === 'click' && fall(), { signal });
		container.addEventListener('pointerdown', pickUp, { signal });
		container.addEventListener('pointermove', move, { signal });
		container.addEventListener('pointerup', drop, { signal });
		container.addEventListener('pointercancel', drop, { signal });

		let cancelled = false;
		if (trigger === 'auto')
			(document.fonts?.ready ?? Promise.resolve()).then(() => {
				if (!cancelled) requestAnimationFrame(() => !cancelled && fall());
			});

		return () => {
			cancelled = true;
			visibility?.disconnect();
			resizeObserver.disconnect();
			events.abort();
			reset(false);
		};
	}

	$effect(() => {
		void [groups, split, variant, fontSize, trigger];
		return untrack(simulate);
	});
</script>

{#snippet piece(word: string, highlighted: boolean)}
	<span
		class={[
			'piece',
			variant === 'tiles' ? 'tile' : 'plain',
			wireframes && 'wire',
			highlighted && highlightClass
		]}
		data-piece
		data-highlight={highlighted || undefined}
	>
		{word}
	</span>
{/snippet}

<div
	bind:this={container}
	class={['falling-text', className]}
	data-trigger={trigger}
	data-theme={theme}
	data-phase={phase === 'idle' ? undefined : phase}
	data-draggable={draggable || undefined}
	data-dragging={dragging || undefined}
	style={inline(style)}
	style:background={backgroundColor}
	style:font-size={fontSize}
	style:--ft-accent={accentColor}
	style:--ft-accent-ink={inkFor(accentColor)}
>
	<div bind:this={block} class="text">
		{#each groups as group, index (index)}
			{#if index > 0}{' '}{/if}
			{#if split === 'letters'}
				<span class="word">
					{#each [...group.word] as letter, position (position)}
						{@render piece(letter, group.highlighted)}
					{/each}
				</span>
			{:else}
				{@render piece(group.word, group.highlighted)}
			{/if}
		{/each}
	</div>
</div>

<style>
	.falling-text {
		--ft-tile: linear-gradient(180deg, #2a2a2a 0%, var(--nu-ink, #0a0a0a) 100%);
		--ft-tile-edge: rgb(255 255 255 / 0.08);
		--ft-tile-highlight: rgb(255 255 255 / 0.12);
		--ft-tile-shadow: 0 4px 10px -4px rgb(0 0 0 / 0.7);
		--ft-tile-ink: var(--nu-stone, #f4f4f4);
		position: relative;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		overflow: hidden;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
	}
	.falling-text[data-theme='light'] {
		--ft-tile: linear-gradient(180deg, var(--nu-canvas, #ffffff) 0%, var(--nu-stone, #f4f4f4) 100%);
		--ft-tile-edge: rgb(10 10 10 / 0.08);
		--ft-tile-highlight: #ffffff;
		--ft-tile-shadow: 0 4px 10px -5px rgb(10 10 10 / 0.25);
		--ft-tile-ink: var(--nu-ink, #0a0a0a);
	}
	.falling-text[data-trigger='click']:not([data-phase]) {
		cursor: pointer;
	}
	.falling-text[data-dragging] {
		cursor: grabbing;
	}
	.text {
		box-sizing: border-box;
		max-width: 100%;
		padding: 1em;
		text-align: center;
		line-height: 1.4;
		text-wrap: balance;
	}
	.word {
		white-space: nowrap;
	}
	.piece {
		display: inline-block;
		white-space: pre;
	}
	.piece[data-highlight] {
		font-weight: 600;
	}
	.plain[data-highlight] {
		color: var(--ft-accent);
	}
	.tile {
		margin: 0.14em 0.06em;
		padding: 0.24em 0.56em;
		border-radius: min(4px, 0.42em);
		line-height: 1.2;
		color: var(--ft-tile-ink);
		background: var(--ft-tile);
		box-shadow:
			inset 0 0 0 1px var(--ft-tile-edge),
			inset 0 1px 0 var(--ft-tile-highlight),
			var(--ft-tile-shadow);
	}
	.tile[data-highlight] {
		color: var(--ft-accent-ink);
		background: var(--ft-accent);
		box-shadow:
			inset 0 1px 0 rgb(255 255 255 / 0.24),
			var(--ft-tile-shadow);
	}
	.wire {
		outline: 1px solid currentColor;
		outline-offset: -1px;
	}
	/* while the pile is live, each piece is placed by its transform */
	.falling-text[data-phase] .piece {
		position: absolute;
		top: 0;
		left: 0;
		margin: 0;
		will-change: transform;
	}
	.falling-text[data-draggable][data-phase='falling'] .piece {
		touch-action: none;
	}
	.falling-text[data-draggable][data-phase='falling']:not([data-dragging]) .piece {
		cursor: grab;
	}
	.falling-text[data-dragging] .piece {
		cursor: grabbing;
	}
</style>
