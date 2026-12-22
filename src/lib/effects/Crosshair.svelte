<script module lang="ts">
	export type CrosshairLineStyle = 'solid' | 'dashed' | 'dotted';
	export type CrosshairTargetEffect = 'lock' | 'glitch' | 'none';

	type Ink = { r: number; g: number; b: number; a: number };
	type Box = { x: number; y: number; w: number; h: number };

	const FONT = "500 10px 'Geist Mono Variable', 'Geist Mono', ui-monospace, Menlo, monospace";
	const HIDDEN = 'crosshair-hidden';
	const PULSE_SECONDS = 0.55;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	// frame-rate independent easing towards a goal with time constant tau, in seconds
	const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);

	/** Resolves any CSS colour through the canvas, which normalises it to hex or rgba(). */
	function parseInk(ctx: CanvasRenderingContext2D, color: string): Ink {
		ctx.fillStyle = '#000';
		ctx.fillStyle = color;
		const value = String(ctx.fillStyle);
		if (value.startsWith('#')) {
			const hex = parseInt(value.slice(1, 7), 16);
			return { r: (hex >> 16) & 255, g: (hex >> 8) & 255, b: hex & 255, a: 1 };
		}
		const [r = 255, g = 255, b = 255, a = 1] = value.match(/[\d.]+/g)?.map(Number) ?? [];
		return { r, g, b, a };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Colour of the lines, labels and brackets. */
		color?: string;
		/** Keep the crosshair inside this positioned element; the whole viewport when null. */
		containerRef?: HTMLElement | null;
		/** Line width, in px. */
		thickness?: number;
		/** Opacity of everything drawn, 0 to 1. */
		opacity?: number;
		lineStyle?: CrosshairLineStyle;
		/** Empty space left around the pointer, in px. */
		gap?: number;
		/** How much the lines fade toward the edges, 0 to 1. */
		fade?: number;
		/** How far the lines trail the pointer, 0 to 1; 0 sticks to it. */
		smoothing?: number;
		/** Show the pointer position at the edges and the size of a locked target. */
		showCoordinates?: boolean;
		/** Lock frames a target with brackets; glitch shakes the lines. */
		targetEffect?: CrosshairTargetEffect;
		/** CSS selector for the elements the crosshair reacts to. */
		targetSelector?: string;
		/** Send a ring out on every click or tap. */
		clickPulse?: boolean;
		/** Hide the system cursor and mark the pointer with a dot instead. */
		hideCursor?: boolean;
		/** Difference keeps the lines visible on any background. */
		blendMode?: 'normal' | 'difference';
		class?: string;
		style?: string;
	}

	let {
		color = '#19b378',
		containerRef = null,
		thickness = 1,
		opacity = 0.85,
		lineStyle = 'solid',
		gap = 0,
		fade = 0,
		smoothing = 0.35,
		showCoordinates = true,
		targetEffect = 'lock',
		targetSelector = 'a, button, [data-crosshair-target]',
		clickPulse = true,
		hideCursor = false,
		blendMode = 'normal',
		class: className,
		style
	}: Props = $props();

	const look = $derived({
		color,
		thickness: clamp(thickness, 0.5, 8),
		opacity: clamp(opacity, 0, 1),
		lineStyle,
		gap: Math.max(0, gap),
		fade: clamp(fade, 0, 1),
		smoothing: clamp(smoothing, 0, 1),
		showCoordinates,
		targetEffect,
		hideCursor
	});

	let canvas: HTMLCanvasElement;
	let refresh: (() => void) | undefined;

	$effect(() => {
		const host = containerRef;
		return untrack(() => run(host));
	});

	// redraw once when a prop changes while the loop sleeps
	$effect(() => {
		void look;
		untrack(() => refresh?.());
	});

	function run(host: HTMLElement | null) {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		const scope: EventTarget = host ?? window;
		const cursorOwner = host ?? document.documentElement;
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { w: 0, h: 0, dpr: 1 };
		const pointer = { x: 0, y: 0, tx: 0, ty: 0, clientX: 0, clientY: 0 };
		const lock = { x: 0, y: 0, w: 0, h: 0, alpha: 0 };
		let pulses: { x: number; y: number; age: number }[] = [];
		let target: Element | null = null;
		let inside = false;
		let seen = false;
		let presence = 0;
		let glitch = 0;
		let inkFor = look.color;
		let ink = parseInk(ctx, inkFor);
		let resized = true;
		let raf = 0;
		let last = 0;

		const rgba = (alpha: number) =>
			`rgba(${ink.r}, ${ink.g}, ${ink.b}, ${clamp(alpha * ink.a, 0, 1)})`;
		// snap to device pixels so odd-width lines stay sharp
		const crisp = (value: number, width: number) =>
			(Math.round(value * view.dpr) + (Math.round(width * view.dpr) % 2 ? 0.5 : 0)) / view.dpr;

		const fit = () => {
			const rect = canvas.getBoundingClientRect();
			view.dpr = Math.min(devicePixelRatio || 1, 2);
			[view.w, view.h] = [rect.width, rect.height];
			canvas.width = Math.max(1, Math.round(rect.width * view.dpr));
			canvas.height = Math.max(1, Math.round(rect.height * view.dpr));
		};

		const tag = (text: string, x: number, y: number, anchor: 'top' | 'left') => {
			ctx.font = FONT;
			const width = ctx.measureText(text).width + 10;
			const height = 16;
			const left = clamp(anchor === 'top' ? x - width / 2 : x, 4, view.w - width - 4);
			const top = clamp(anchor === 'left' ? y - height / 2 : y, 4, view.h - height - 4);
			const light = ink.r * 0.2126 + ink.g * 0.7152 + ink.b * 0.0722 > 150;
			ctx.fillStyle = rgba(1);
			ctx.beginPath();
			ctx.roundRect(left, top, width, height, 3);
			ctx.fill();
			ctx.fillStyle = light ? '#0a0a0a' : '#ffffff';
			ctx.textBaseline = 'middle';
			ctx.textAlign = 'center';
			ctx.fillText(text, left + width / 2, top + height / 2 + 0.5);
		};

		const line = (from: number, to: number, at: number, horizontal: boolean) => {
			const length = to - from;
			if (length <= 0) return;
			if (look.fade > 0) {
				const gradient = horizontal
					? ctx.createLinearGradient(0, 0, view.w, 0)
					: ctx.createLinearGradient(0, 0, 0, view.h);
				const peak = clamp(horizontal ? pointer.x / view.w : pointer.y / view.h, 0.001, 0.999);
				gradient.addColorStop(0, rgba(1 - look.fade));
				gradient.addColorStop(peak, rgba(1));
				gradient.addColorStop(1, rgba(1 - look.fade));
				ctx.strokeStyle = gradient;
			} else ctx.strokeStyle = rgba(1);
			const point = (along: number, across: number) =>
				horizontal ? ctx.lineTo(along, at + across) : ctx.lineTo(at + across, along);
			const start = (along: number, across: number) =>
				horizontal ? ctx.moveTo(along, at + across) : ctx.moveTo(at + across, along);
			ctx.beginPath();
			if (glitch > 0.01) {
				// a bad signal: short pieces jittered across the line
				const pieces = Math.max(4, Math.round(length / 28));
				for (let i = 0; i < pieces; i++) {
					const jitter = (Math.random() - 0.5) * 14 * glitch;
					start(from + (length * i) / pieces, jitter);
					point(from + (length * (i + 1)) / pieces, jitter);
				}
			} else {
				start(from, 0);
				point(to, 0);
			}
			ctx.stroke();
		};

		const brackets = ({ x, y, w, h }: Box) => {
			const arm = Math.min(14, w / 3, h / 3);
			ctx.strokeStyle = rgba(1);
			ctx.lineWidth = Math.max(1.5, look.thickness);
			ctx.setLineDash([]);
			ctx.lineCap = 'square';
			ctx.beginPath();
			for (const [cx, cy, dx, dy] of [
				[x, y, 1, 1],
				[x + w, y, -1, 1],
				[x + w, y + h, -1, -1],
				[x, y + h, 1, -1]
			]) {
				ctx.moveTo(cx, cy + arm * dy);
				ctx.lineTo(cx, cy);
				ctx.lineTo(cx + arm * dx, cy);
			}
			ctx.stroke();
		};

		const draw = () => {
			const { thickness: width, opacity: alpha, gap: space } = look;
			ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
			ctx.clearRect(0, 0, view.w, view.h);
			if (presence > 0.001) {
				ctx.globalAlpha = presence * alpha * (1 - 0.6 * lock.alpha);
				ctx.lineWidth = width;
				ctx.lineCap = look.lineStyle === 'dotted' ? 'round' : 'butt';
				ctx.setLineDash(
					look.lineStyle === 'dashed'
						? [width * 6, width * 5]
						: look.lineStyle === 'dotted'
							? [0, width * 4]
							: []
				);
				const x = crisp(pointer.x, width);
				const y = crisp(pointer.y, width);
				line(0, x - space, y, true);
				line(x + space, view.w, y, true);
				line(0, y - space, x, false);
				line(y + space, view.h, x, false);
				if (look.hideCursor) {
					ctx.fillStyle = rgba(1);
					ctx.beginPath();
					ctx.arc(pointer.x, pointer.y, Math.max(1.5, width * 1.5), 0, Math.PI * 2);
					ctx.fill();
				}
				if (look.showCoordinates && lock.alpha < 0.999) {
					ctx.globalAlpha = presence * alpha * (1 - lock.alpha);
					tag(String(Math.round(pointer.x)), pointer.x, 8, 'top');
					tag(String(Math.round(pointer.y)), 8, pointer.y, 'left');
				}
			}
			if (lock.alpha > 0.001) {
				ctx.globalAlpha = lock.alpha * alpha;
				brackets(lock);
				if (look.showCoordinates && target) {
					const { width: w, height: h } = target.getBoundingClientRect();
					tag(`${Math.round(w)} × ${Math.round(h)}`, lock.x + lock.w / 2, lock.y + lock.h + 8, 'top');
				}
			}
			for (const pulse of pulses) {
				const t = pulse.age / PULSE_SECONDS;
				ctx.globalAlpha = (1 - t) ** 2 * alpha;
				ctx.strokeStyle = rgba(1);
				ctx.lineWidth = Math.max(1, width);
				ctx.setLineDash([]);
				ctx.beginPath();
				ctx.arc(pulse.x, pulse.y, 3 + 30 * (1 - (1 - t) ** 3), 0, Math.PI * 2);
				ctx.stroke();
			}
			ctx.globalAlpha = 1;
		};

		/** Converts the last client position into canvas space. */
		const locate = () => {
			const rect = canvas.getBoundingClientRect();
			pointer.tx = pointer.clientX - rect.left;
			pointer.ty = pointer.clientY - rect.top;
			return rect;
		};

		const tick = (now: number) => {
			raf = 0;
			if (resized) {
				resized = false;
				fit();
			}
			const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
			last = now;
			if (look.color !== inkFor) ink = parseInk(ctx, (inkFor = look.color));
			const rect = locate();

			const follow = still || look.smoothing === 0 ? 1 : ease(dt, 0.008 + look.smoothing * 0.16);
			pointer.x += (pointer.tx - pointer.x) * follow;
			pointer.y += (pointer.ty - pointer.y) * follow;
			const wanted = inside ? 1 : 0;
			presence += (wanted - presence) * (still ? 1 : ease(dt, wanted ? 0.12 : 0.25));
			if (Math.abs(wanted - presence) < 0.002) presence = wanted;

			const locked = look.targetEffect === 'lock' && inside ? target : null;
			let goal: Box = { x: pointer.x - 10, y: pointer.y - 10, w: 20, h: 20 };
			if (locked) {
				const box = locked.getBoundingClientRect();
				goal = { x: box.left - rect.left - 6, y: box.top - rect.top - 6, w: box.width + 12, h: box.height + 12 };
			}
			const snap = still ? 1 : ease(dt, 0.085);
			lock.x += (goal.x - lock.x) * snap;
			lock.y += (goal.y - lock.y) * snap;
			lock.w += (goal.w - lock.w) * snap;
			lock.h += (goal.h - lock.h) * snap;
			const shown = locked ? 1 : 0;
			lock.alpha += (shown - lock.alpha) * (still ? 1 : ease(dt, shown ? 0.08 : 0.14));
			if (Math.abs(shown - lock.alpha) < 0.002) lock.alpha = shown;
			glitch = still ? 0 : Math.max(0, glitch - dt / 0.5);
			pulses = pulses.filter((pulse) => (pulse.age += dt) < PULSE_SECONDS);
			draw();

			const settling =
				Math.abs(pointer.tx - pointer.x) > 0.05 ||
				Math.abs(pointer.ty - pointer.y) > 0.05 ||
				presence !== wanted ||
				lock.alpha !== shown ||
				(locked &&
					Math.abs(goal.w - lock.w) + Math.abs(goal.x - lock.x) + Math.abs(goal.y - lock.y) > 0.1) ||
				glitch > 0 ||
				pulses.length > 0;
			if (settling) raf = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (raf) return;
			last = performance.now();
			raf = requestAnimationFrame(tick);
		};
		refresh = () => {
			cursorOwner.classList.toggle(HIDDEN, inside && look.hideCursor);
			wake();
		};

		const pick = (node: EventTarget | null) => {
			if (look.targetEffect === 'none' || !(node instanceof Element)) return null;
			let found: Element | null = null;
			try {
				found = node.closest(targetSelector);
			} catch {
				// an invalid selector simply matches nothing
			}
			return found && host && !host.contains(found) ? null : found;
		};
		const retarget = (node: EventTarget | null) => {
			const next = pick(node);
			if (next === target) return;
			target = next;
			if (next && look.targetEffect === 'glitch') glitch = 1;
		};

		const enter = () => {
			if (!seen) {
				seen = true;
				locate();
				[pointer.x, pointer.y] = [pointer.tx, pointer.ty];
				Object.assign(lock, { x: pointer.x - 10, y: pointer.y - 10, w: 20, h: 20 });
			}
			inside = true;
			cursorOwner.classList.toggle(HIDDEN, look.hideCursor);
		};
		const leave = () => {
			inside = false;
			target = null;
			cursorOwner.classList.remove(HIDDEN);
			wake();
		};

		const onMove = (event: PointerEvent) => {
			pointer.clientX = event.clientX;
			pointer.clientY = event.clientY;
			if (event.pointerType === 'touch' && event.buttons === 0) return;
			enter();
			retarget(event.target);
			wake();
		};
		const onDown = (event: PointerEvent) => {
			onMove(event);
			if (!clickPulse || still) return;
			locate();
			pulses.push({ x: pointer.tx, y: pointer.ty, age: 0 });
			wake();
		};
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') leave();
		};
		const onWindowOut = (event: PointerEvent) => {
			if (!event.relatedTarget) leave();
		};
		const onScroll = () => {
			if (!inside) return;
			retarget(document.elementFromPoint(pointer.clientX, pointer.clientY));
			wake();
		};

		const observer = new ResizeObserver(() => {
			resized = true;
			wake();
		});
		observer.observe(canvas);
		scope.addEventListener('pointermove', onMove as EventListener);
		scope.addEventListener('pointerdown', onDown as EventListener);
		addEventListener('pointerup', onUp);
		addEventListener('pointercancel', onUp);
		addEventListener('scroll', onScroll, { capture: true, passive: true });
		if (host) host.addEventListener('pointerleave', leave);
		else document.addEventListener('pointerout', onWindowOut);

		return () => {
			cancelAnimationFrame(raf);
			refresh = undefined;
			observer.disconnect();
			scope.removeEventListener('pointermove', onMove as EventListener);
			scope.removeEventListener('pointerdown', onDown as EventListener);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			removeEventListener('scroll', onScroll, { capture: true });
			if (host) host.removeEventListener('pointerleave', leave);
			else document.removeEventListener('pointerout', onWindowOut);
			cursorOwner.classList.remove(HIDDEN);
		};
	}
</script>

<canvas
	bind:this={canvas}
	class={['crosshair', { contained: containerRef }, className]}
	style:mix-blend-mode={blendMode}
	{style}
	aria-hidden="true"
></canvas>

<style>
	.crosshair {
		position: fixed;
		inset: 0;
		z-index: 10000;
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.contained {
		position: absolute;
	}
	:global(.crosshair-hidden),
	:global(.crosshair-hidden *) {
		cursor: none !important;
	}
</style>
