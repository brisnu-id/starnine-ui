<script module lang="ts">
	export type TextCursorMode = 'stamp' | 'chain' | 'ribbon';

	/** A point on the pointer's path; s is the distance travelled to reach it. */
	interface PathPoint {
		x: number;
		y: number;
		s: number;
	}

	interface Stamp {
		element: HTMLSpanElement;
		x: number;
		y: number;
		s: number;
		angle: number;
		born: number;
		/** When it started to leave; 0 while alive. */
		died: number;
		seed: number;
	}

	const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
	const smootherstep = (t: number) => {
		const x = clamp01(t);
		return x * x * x * (x * (x * 6 - 15) + 10);
	};
	// overshoots slightly before settling, for the pop-in
	const backOut = (t: number) => {
		const x = clamp01(t) - 1;
		return 1 + x * x * (2.6 * x + 1.6);
	};
	// keeps emoji and accented letters in one piece
	const graphemes = (value: string) =>
		typeof Intl.Segmenter === 'function'
			? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value), (part) => part.segment)
			: Array.from(value);
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Text or emoji to draw. */
		text?: string;
		/** Stamp copies along the path, drag a chain of copies, or lay the letters out as a ribbon. */
		mode?: TextCursorMode;
		/** Distance between copies along the path, in px; extra gap between letters in ribbon mode. */
		spacing?: number;
		/** Copies kept at once (stamp and chain). */
		maxPoints?: number;
		/** Rotate copies to the direction of travel. */
		followMouseDirection?: boolean;
		/** Let copies sway gently. */
		randomFloat?: boolean;
		/** How long a stamp takes to leave, in seconds. */
		exitDuration?: number;
		/** Once the pointer stops, how fast the trail is taken back: ms per copy. */
		removalInterval?: number;
		/** How much smaller the last copy is, 0 to 1. */
		shrink?: number;
		/** How much fainter the last copy is, 0 to 1. */
		fade?: number;
		/** How loosely the head follows the pointer; 0 sticks to it. */
		smoothing?: number;
		/** New copies grow in with a small overshoot. */
		popIn?: boolean;
		/** Flip stamps that would be upside down. */
		keepUpright?: boolean;
		/** Hide the system cursor over the area. */
		hideCursor?: boolean;
		color?: string;
		/** In px. */
		fontSize?: number;
		fontWeight?: number | string;
		fontFamily?: string;
		class?: string;
		style?: string;
	}

	let {
		text = 'Halo',
		mode = 'stamp',
		spacing = 88,
		maxPoints = 7,
		followMouseDirection = true,
		randomFloat = true,
		exitDuration = 0.5,
		removalInterval = 30,
		shrink = 0.5,
		fade = 0.6,
		smoothing = 0.3,
		popIn = true,
		keepUpright = true,
		hideCursor = false,
		color = 'currentColor',
		fontSize = 28,
		fontWeight = 600,
		fontFamily = 'inherit',
		class: className,
		style
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let layer = $state<HTMLDivElement>();

	// what the copies are built from; a change rebuilds them
	const shape = $derived(
		mode === 'ribbon' ? `${spacing}|${fontSize}|${fontWeight}|${fontFamily}` : mode === 'chain' ? maxPoints : 0
	);

	$effect(() => {
		const [area, stage, kind, content] = [root, layer, mode, text];
		void shape;
		if (!area || !stage) return;
		return untrack(() => start(area, stage, kind, content));
	});

	function start(area: HTMLDivElement, stage: HTMLDivElement, kind: TextCursorMode, content: string) {
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const ribbon = kind === 'ribbon';
		const chain = kind === 'chain';
		const spare: HTMLSpanElement[] = [];
		const stamps: Stamp[] = [];
		const path: PathPoint[] = [];
		// eased head of the trail (x, y) chasing the pointer (tx, ty)
		const head = { x: 0, y: 0, tx: 0, ty: 0, s: 0, live: false, inside: false };
		let advances: number[] = [];
		let ribbonLength = 0;
		let ribbonSpan = 0;
		/** Path distance behind which the trail has been taken back. */
		let cut = 0;
		let nextStamp = 0;
		let lastMove = 0;
		let frame = 0;
		let last = 0;
		let clock = 0;
		let disposed = false;

		const take = (value: string) => {
			const element = spare.pop() ?? document.createElement('span');
			element.textContent = value;
			element.style.opacity = '0';
			stage.append(element);
			return element;
		};
		const release = (element: HTMLSpanElement) => {
			element.remove();
			spare.push(element);
		};

		// chain and ribbon keep a fixed set of copies; stamps come and go
		const links = ribbon
			? graphemes(content).map(take)
			: chain
				? Array.from({ length: Math.max(1, maxPoints) }, () => take(content))
				: [];

		const measure = () => {
			if (!ribbon) return;
			advances = links.map((element) => element.offsetWidth + Math.max(0, spacing));
			ribbonLength = advances.reduce((sum, width) => sum + width, 0);
		};

		const reach = () =>
			ribbon
				? ribbonSpan + (advances.length ? ribbonLength / advances.length : 0)
				: Math.max(1, maxPoints) * Math.max(4, spacing);

		/** Index of the last path point at or before distance s. */
		const seek = (s: number) => {
			let low = 0;
			let high = path.length - 1;
			while (high - low > 1) {
				const mid = (low + high) >> 1;
				if (path[mid].s <= s) low = mid;
				else high = mid;
			}
			return low;
		};

		const pointAt = (s: number) => {
			if (!path.length || s >= head.s) return { x: head.x, y: head.y };
			if (s <= path[0].s) return { x: path[0].x, y: path[0].y };
			const i = seek(s);
			const [a, b] = [path[i], path[Math.min(i + 1, path.length - 1)]];
			const t = b.s > a.s ? clamp01((s - a.s) / (b.s - a.s)) : 0;
			return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
		};

		/** Direction of travel at distance s, in radians. */
		const heading = (s: number) => {
			const span = Math.max(6, spacing * 0.5);
			const ahead = pointAt(Math.min(head.s, s + span));
			const behind = pointAt(s - span);
			const dx = ahead.x - behind.x;
			const dy = ahead.y - behind.y;
			return dx * dx + dy * dy > 0.01 ? Math.atan2(dy, dx) : 0;
		};

		const record = () => {
			const tail = path.at(-1);
			if (!tail) {
				path.push({ x: head.x, y: head.y, s: head.s });
				return;
			}
			const step = Math.hypot(head.x - tail.x, head.y - tail.y);
			if (step < 0.5) return;
			head.s += step;
			path.push({ x: head.x, y: head.y, s: head.s });
			// forget the path well behind the trail
			const keep = head.s - reach() - Math.max(40, spacing * 2);
			let drop = 0;
			while (drop < path.length - 2 && path[drop + 1].s < keep) drop++;
			if (drop) path.splice(0, drop);
		};

		const place = (element: HTMLSpanElement, x: number, y: number, angle: number, scale: number, opacity: number) => {
			element.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%) rotate(${angle.toFixed(2)}deg) scale(${Math.max(0, scale).toFixed(3)})`;
			element.style.opacity = Math.max(0, opacity).toFixed(3);
		};

		function drawStamps(now: number, step: number, float: boolean, enter: boolean) {
			while (head.live && nextStamp <= head.s) {
				if (nextStamp >= cut) {
					const spot = pointAt(nextStamp);
					let angle = followMouseDirection ? (heading(nextStamp) * 180) / Math.PI : 0;
					if (keepUpright && Math.abs(angle) > 90) angle -= Math.sign(angle) * 180;
					stamps.push({
						element: take(content),
						...spot,
						s: nextStamp,
						angle,
						born: now,
						died: 0,
						seed: Math.random() * Math.PI * 2
					});
				}
				nextStamp += step;
			}
			const count = Math.max(1, maxPoints);
			let alive = 0;
			for (let i = stamps.length - 1; i >= 0; i--) {
				const stamp = stamps[i];
				if (!stamp.died && (stamp.s < cut || alive >= count)) stamp.died = now;
				if (!stamp.died) alive++;
			}
			let rank = 0;
			for (let i = stamps.length - 1; i >= 0; i--) {
				const stamp = stamps[i];
				const age = (now - stamp.born) / 1000;
				const depth = Math.min(1, rank / Math.max(1, count - 1));
				if (!stamp.died) rank++;
				let scale = (1 - shrink * depth) * (enter ? backOut(age / 0.42) : 1);
				let opacity = (1 - fade * depth) * (enter ? smootherstep(age / 0.12) : 1);
				if (stamp.died) {
					const gone = (now - stamp.died) / 1000 / Math.max(0.05, exitDuration);
					if (gone >= 1) {
						release(stamp.element);
						stamps.splice(i, 1);
						continue;
					}
					scale *= 1 - 0.55 * smootherstep(gone);
					opacity *= 1 - smootherstep(gone);
				}
				let { x, y, angle } = stamp;
				if (float) {
					const settle = smootherstep(age / 0.6);
					const sway = settle * fontSize * 0.14;
					x += Math.sin(clock * 1.3 + stamp.seed) * sway;
					y += Math.cos(clock * 1.1 + stamp.seed * 1.7) * sway;
					angle += Math.sin(clock * 0.9 + stamp.seed * 2.3) * 6 * settle;
				}
				place(stamp.element, x, y, angle, scale, opacity);
			}
		}

		function drawLinks(step: number, float: boolean, enter: boolean) {
			let distance = 0;
			links.forEach((_, order) => {
				// a ribbon is laid out from its last letter back, so the text reads forwards
				const index = ribbon ? links.length - 1 - order : order;
				const element = links[index];
				const depth = ribbon ? distance / Math.max(1, ribbonLength) : order / Math.max(1, links.length - 1);
				const width = ribbon ? (advances[index] || 0) * (1 - shrink * depth) : step;
				const offset = ribbon ? distance + width / 2 : order * step;
				distance += width;
				const along = head.s - offset;
				const shown = head.live ? smootherstep((along - cut) / Math.max(4, ribbon ? width : step)) : 0;
				if (shown <= 0.001) {
					element.style.opacity = '0';
					return;
				}
				const target = head.s - offset;
				const spot = path.length < 2 || target >= head.s ? { x: head.x, y: head.y } : pointAt(target);
				const angle = heading(path.length < 2 || target >= head.s ? head.s : target);
				let { x, y } = spot;
				if (float) {
					// a travelling wave across the line
					const wave = Math.sin(along / Math.max(30, fontSize * 2.2) - clock * 3.2) * fontSize * 0.12;
					x += -Math.sin(angle) * wave;
					y += Math.cos(angle) * wave;
				}
				const degrees = followMouseDirection ? (angle * 180) / Math.PI : 0;
				const scale = (1 - shrink * depth) * (enter ? backOut(shown) : shown);
				place(element, x, y, degrees, scale, (1 - fade * depth) * Math.min(1, shown * 1.6));
			});
		}

		const draw = (now: number) => {
			frame = 0;
			const dt = Math.min(0.05, (now - last) / 1000 || 0);
			last = now;
			clock += dt;
			const step = Math.max(4, spacing);
			const tau = Math.max(0, smoothing) * 0.12;
			if (head.live) {
				const k = tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
				head.x += (head.tx - head.x) * k;
				head.y += (head.ty - head.y) * k;
				record();
			}
			const idle = !head.inside || now - lastMove > 100;
			if (ribbon) {
				let span = 0;
				for (let order = 0; order < links.length; order++)
					span += (advances[links.length - 1 - order] || 0) * (1 - shrink * (span / Math.max(1, ribbonLength)));
				ribbonSpan = span;
			}
			cut = Math.max(cut, head.s - reach());
			// a still pointer takes the trail back, one copy per removalInterval
			if (idle && head.live) {
				const unit = ribbon && advances.length ? ribbonLength / advances.length : step;
				cut += (unit / Math.max(0.005, removalInterval / 1000)) * dt;
			}
			if (cut >= head.s && !head.inside) head.live = false;
			cut = Math.min(cut, head.s);

			const float = randomFloat && !reduced;
			const enter = popIn && !reduced;
			let busy = head.live && (!idle || cut < head.s);
			if (ribbon || chain) {
				drawLinks(step, float, enter);
				if (head.live) busy = true;
			} else {
				drawStamps(now, step, float, enter);
				if (stamps.length) busy = true;
			}

			if (!head.live && !stamps.length) {
				path.length = 0;
				head.s = cut = nextStamp = 0;
			}
			if (busy) frame = requestAnimationFrame(draw);
		};

		const wake = () => {
			if (frame) return;
			last = performance.now();
			frame = requestAnimationFrame(draw);
		};

		const onMove = (event: PointerEvent) => {
			const rect = area.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			if (!head.live) {
				head.s = cut = nextStamp = 0;
				path.length = 0;
			} else if (!head.inside) {
				// coming back in: jump there and continue the path from here
				path.push({ x, y, s: head.s });
				cut = nextStamp = head.s;
			}
			if (!head.live || !head.inside) Object.assign(head, { x, y, live: true });
			Object.assign(head, { tx: x, ty: y, inside: true });
			lastMove = performance.now();
			wake();
		};
		const onLeave = () => {
			head.inside = false;
			wake();
		};

		measure();
		document.fonts?.ready.then(() => {
			if (disposed) return;
			measure();
			wake();
		});
		area.addEventListener('pointermove', onMove);
		area.addEventListener('pointerdown', onMove);
		area.addEventListener('pointerleave', onLeave);

		return () => {
			disposed = true;
			cancelAnimationFrame(frame);
			area.removeEventListener('pointermove', onMove);
			area.removeEventListener('pointerdown', onMove);
			area.removeEventListener('pointerleave', onLeave);
			stage.replaceChildren();
		};
	}
</script>

<div bind:this={root} class={['text-cursor', className]} style:cursor={hideCursor ? 'none' : undefined} {style}>
	<div
		bind:this={layer}
		class="layer"
		aria-hidden="true"
		style:color
		style:font-size="{fontSize}px"
		style:font-weight={fontWeight}
		style:font-family={fontFamily}
	></div>
</div>

<style>
	.text-cursor {
		position: relative;
		width: 100%;
		height: 100%;
	}
	.layer {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
		user-select: none;
		line-height: 1;
	}
	/* the copies are created by script */
	.layer :global(span) {
		position: absolute;
		left: 0;
		top: 0;
		white-space: pre;
		will-change: transform, opacity;
	}
</style>
