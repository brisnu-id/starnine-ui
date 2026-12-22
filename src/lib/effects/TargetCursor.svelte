<script module lang="ts">
	export type TargetCursorContainer = { current: HTMLElement | null } | HTMLElement | null;

	type Spring = { x: number; v: number };

	const angles = [0, 90, 180, 270];
	const QUARTER = Math.PI / 2;
	const HIDDEN = 'target-cursor-hidden';

	/** Moves a damped spring towards its goal in two semi-implicit Euler substeps. */
	function settle(spring: Spring, goal: number, stiffness: number, damping: number, dt: number) {
		const h = dt / 2;
		for (let i = 0; i < 2; i++) {
			spring.v += (stiffness * (goal - spring.x) - damping * spring.v) * h;
			spring.x += spring.v * h;
		}
	}

	const unwrap = (value?: TargetCursorContainer) =>
		(value && 'current' in value ? value.current : value) ?? null;
	const unit = (value: number) => Math.min(1, Math.max(0, value));

	// a fixed overlay inside a transformed ancestor would scroll with it, so it lives on <body>
	function portal(node: HTMLElement) {
		document.body.append(node);
		return { destroy: () => node.remove() };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** CSS selector for the elements the brackets lock onto. */
		targetSelector?: string;
		cursorColor?: string;
		/** Colour the cursor blends to while locked onto a target. */
		cursorColorOnTarget?: string;
		/** Seconds per turn while roaming; 0 stops the spin. */
		spinDuration?: number;
		/** Time the brackets take to snap onto a target, in seconds. */
		hoverDuration?: number;
		/** Let the locked brackets lean slightly toward the pointer. */
		parallaxOn?: boolean;
		/** Hide the system cursor while this one is shown. */
		hideDefaultCursor?: boolean;
		/** Reticle size while roaming, in px. */
		size?: number;
		/** Length of each bracket arm, in px. */
		cornerSize?: number;
		/** Bracket stroke, in px. */
		thickness?: number;
		/** Gap between a locked target and the brackets, in px. */
		padding?: number;
		/** Round the brackets to follow the target's corner radius. */
		matchRadius?: boolean;
		/** Centre dot size in px; 0 hides it. */
		dotSize?: number;
		/** Difference keeps the cursor visible on any background. */
		blendMode?: CSSStyleDeclaration['mixBlendMode'];
		/** Show a locked target's data-cursor-label above the brackets. */
		showLabel?: boolean;
		/** Squeeze the brackets and dot while the button is held. */
		clickEffect?: boolean;
		/** Limit the cursor to this element; the whole page when left out. */
		container?: TargetCursorContainer;
		class?: string;
	}

	let {
		targetSelector = '.cursor-target',
		cursorColor = '#ffffff',
		cursorColorOnTarget,
		spinDuration = 2,
		hoverDuration = 0.2,
		parallaxOn = true,
		hideDefaultCursor = true,
		size = 36,
		cornerSize = 12,
		thickness = 3,
		padding = 6,
		matchRadius = true,
		dotSize = 4,
		blendMode = 'difference',
		showLabel = true,
		clickEffect = true,
		container,
		class: className
	}: Props = $props();

	const look = $derived({
		hover: Math.max(0.05, hoverDuration),
		size: Math.max(4, size),
		arm: Math.max(2, cornerSize),
		stroke: Math.max(0.5, thickness),
		dot: Math.max(0, dotSize)
	});

	// only mice get the reticle; touch keeps the native behaviour
	let fine = $state(false);
	let root = $state<HTMLDivElement>();
	const arms: HTMLSpanElement[] = $state([]);
	let dot = $state<HTMLSpanElement>();
	let label = $state<HTMLSpanElement>();
	let refresh: (() => void) | undefined;

	$effect(() => {
		const media = matchMedia('(hover: hover) and (pointer: fine)');
		const update = () => (fine = media.matches);
		update();
		media.addEventListener('change', update);
		return () => media.removeEventListener('change', update);
	});

	$effect(() => {
		const el = root;
		if (el) return untrack(() => run(el));
	});

	// redraw once when a prop changes while the loop sleeps
	$effect(() => {
		void [look, cursorColor, cursorColorOnTarget, hideDefaultCursor, unwrap(container)];
		untrack(() => refresh?.());
	});

	function run(el: HTMLDivElement) {
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const pointer = { x: 0, y: 0, inside: false, seen: false, pressed: false };
		const [cx, cy, halfW, halfH, radius, turn, lock, press, presence] = Array.from(
			{ length: 9 },
			(): Spring => ({ x: 0, v: 0 })
		);
		let target: Element | null = null;
		let targetRadius = 0;
		let quarter = 0;
		let spin = 0;
		let raf = 0;
		let last = 0;
		let shownText = '';
		let shownColor = '';
		let hiddenOn: Element | null = null;

		const syncCursor = () => {
			const owner =
				hideDefaultCursor && pointer.inside ? (unwrap(container) ?? document.documentElement) : null;
			if (owner === hiddenOn) return;
			hiddenOn?.classList.remove(HIDDEN);
			owner?.classList.add(HIDDEN);
			hiddenOn = owner;
		};

		const find = (x: number, y: number, node?: EventTarget | null) => {
			const start = node instanceof Element ? node : document.elementFromPoint(x, y);
			const found = start?.closest(targetSelector) ?? null;
			const scope = unwrap(container);
			return found && scope && !scope.contains(found) ? null : found;
		};

		const lockOn = (next: Element | null) => {
			if (next === target) return;
			target = next;
			if (!target) return;
			// keep the current quarter turn so the brackets settle on the nearest side
			quarter = Math.round(turn.x / QUARTER);
			targetRadius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0;
			spin = 0;
		};

		const frame = (now: number) => {
			raf = 0;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			const { hover, arm } = look;

			if (target && !target.isConnected) lockOn(null);
			const rect = target?.getBoundingClientRect();
			const locked = !!rect && pointer.inside;
			const snap = 4.6 / hover;
			const stiff = snap * snap;
			const damp = 2 * 0.62 * snap;

			settle(presence, pointer.inside ? 1 : 0, 260, 32, dt);
			settle(lock, locked ? 1 : 0, stiff, 2 * snap, dt);
			settle(press, pointer.pressed && clickEffect ? 1 : 0, 900, 40, dt);

			let [goalX, goalY] = [pointer.x, pointer.y];
			let [goalW, goalH] = [look.size / 2, look.size / 2];
			let goalR = Math.min(2, arm / 4);
			if (locked && rect) {
				const centreX = rect.left + rect.width / 2;
				const centreY = rect.top + rect.height / 2;
				const lean = parallaxOn ? 0.08 : 0;
				goalX = centreX + (pointer.x - centreX) * lean;
				goalY = centreY + (pointer.y - centreY) * lean;
				const w = rect.width / 2 + padding;
				const h = rect.height / 2 + padding;
				// on an odd quarter turn the local axes are swapped
				[goalW, goalH] = Math.abs(quarter) % 2 ? [h, w] : [w, h];
				goalR = matchRadius ? Math.min(targetRadius + Math.max(0, padding), arm) : 0;
			}

			if (!pointer.inside && presence.x < 0.01) pointer.seen = false;
			if (!pointer.seen) {
				[cx.x, cy.x, halfW.x, halfH.x] = [goalX, goalY, goalW, goalH];
				pointer.seen = pointer.inside;
			}

			const follow = locked ? stiff : 2200;
			const followDamp = locked ? damp : 2 * Math.sqrt(2200);
			settle(cx, goalX, follow, followDamp, dt);
			settle(cy, goalY, follow, followDamp, dt);
			settle(halfW, goalW, stiff, damp, dt);
			settle(halfH, goalH, stiff, damp, dt);
			settle(radius, goalR, stiff, 2 * snap, dt);

			if (locked) settle(turn, quarter * QUARTER, stiff, damp, dt);
			else {
				const speed = spinDuration > 0 && !still ? (Math.PI * 2) / spinDuration : 0;
				spin += (speed - spin) * (1 - Math.exp(-dt * 3));
				turn.v = spin;
				turn.x += spin * dt;
			}

			const squeeze = 1 - press.x * 0.14;
			const [cos, sin] = [Math.cos(turn.x), Math.sin(turn.x)];
			const w = Math.max(0, halfW.x) * squeeze;
			const h = Math.max(0, halfH.x) * squeeze;
			const degrees = (turn.x * 180) / Math.PI;
			let [left, top] = [Infinity, Infinity];
			[
				[-w, -h],
				[w, -h],
				[w, h],
				[-w, h]
			].forEach(([lx, ly], i) => {
				const x = cx.x + lx * cos - ly * sin;
				const y = cy.x + lx * sin + ly * cos;
				left = Math.min(left, x);
				top = Math.min(top, y);
				arms[i].style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${(angles[i] + degrees).toFixed(2)}deg)`;
			});
			el.style.setProperty('--tc-radius', `${Math.max(0, Math.min(radius.x, arm)).toFixed(2)}px`);

			if (dot) {
				const scale = 1 - press.x * 0.35;
				dot.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`;
			}

			if (label) {
				const text = showLabel && target ? (target.getAttribute('data-cursor-label') ?? '') : '';
				if (text && text !== shownText) label.textContent = shownText = text;
				const shown = text ? unit(lock.x) : 0;
				label.style.transform = `translate3d(${left.toFixed(2)}px, ${(top - 8).toFixed(2)}px, 0) translateY(-100%) translateY(${((1 - shown) * 4).toFixed(2)}px)`;
				label.style.opacity = shown.toFixed(3);
			}

			const mix = cursorColorOnTarget ? Math.round(unit(lock.x) * 100) : 0;
			const color = mix
				? `color-mix(in oklab, ${cursorColorOnTarget} ${mix}%, ${cursorColor})`
				: cursorColor;
			if (color !== shownColor) el.style.setProperty('--tc-color', (shownColor = color));
			el.style.opacity = unit(presence.x).toFixed(3);

			const resting =
				!pointer.inside &&
				presence.x < 0.002 &&
				Math.abs(presence.v) < 0.002 &&
				Math.abs(lock.x) < 0.002 &&
				Math.abs(press.x) < 0.002;
			const spinning = pointer.inside && !locked && spin > 0.0001;
			const moving =
				Math.abs(cx.v) + Math.abs(cy.v) + Math.abs(halfW.v) + Math.abs(halfH.v) + Math.abs(turn.v) >
					0.01 ||
				Math.abs(goalX - cx.x) + Math.abs(goalY - cy.x) > 0.05 ||
				Math.abs(lock.v) + Math.abs(press.v) + Math.abs(presence.v) > 0.001;
			if (!resting && (spinning || moving || locked)) raf = requestAnimationFrame(frame);
			else last = 0;
		};

		const wake = () => {
			raf ||= requestAnimationFrame(frame);
		};
		refresh = () => {
			syncCursor();
			wake();
		};

		const inScope = (x: number, y: number, node: EventTarget | null) => {
			const scope = unwrap(container);
			if (!scope || (node instanceof Node && scope.contains(node))) return true;
			const box = scope.getBoundingClientRect();
			return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
		};

		const onMove = (event: PointerEvent) => {
			if (event.pointerType && event.pointerType !== 'mouse') return;
			[pointer.x, pointer.y] = [event.clientX, event.clientY];
			const inside = inScope(pointer.x, pointer.y, event.target);
			if (inside !== pointer.inside) {
				pointer.inside = inside;
				syncCursor();
			}
			lockOn(inside ? find(pointer.x, pointer.y, event.target) : null);
			wake();
		};
		const onDown = (event: PointerEvent) => {
			if (event.pointerType && event.pointerType !== 'mouse') return;
			pointer.pressed = true;
			wake();
		};
		const onUp = () => {
			pointer.pressed = false;
			wake();
		};
		const onLeave = () => {
			pointer.inside = pointer.pressed = false;
			lockOn(null);
			syncCursor();
			wake();
		};
		const onScroll = () => {
			if (!pointer.inside) return;
			lockOn(find(pointer.x, pointer.y));
			wake();
		};

		el.style.opacity = '0';
		const passive = { passive: true };
		addEventListener('pointermove', onMove, passive);
		addEventListener('pointerdown', onDown, passive);
		addEventListener('pointerup', onUp, passive);
		addEventListener('scroll', onScroll, { passive: true, capture: true });
		addEventListener('blur', onLeave);
		document.documentElement.addEventListener('pointerleave', onLeave);

		return () => {
			cancelAnimationFrame(raf);
			refresh = undefined;
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerup', onUp);
			removeEventListener('scroll', onScroll, { capture: true });
			removeEventListener('blur', onLeave);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			hiddenOn?.classList.remove(HIDDEN);
		};
	}
</script>

{#if fine}
	<div
		bind:this={root}
		use:portal
		class={['target-cursor', className]}
		style:mix-blend-mode={blendMode}
		style:--tc-arm="{look.arm}px"
		style:--tc-stroke="{look.stroke}px"
		style:--tc-dot="{look.dot}px"
		aria-hidden="true"
	>
		{#each angles as angle, i (angle)}
			<span bind:this={arms[i]} class="arm"></span>
		{/each}
		<span bind:this={dot} class="dot"></span>
		<span bind:this={label} class="label"></span>
	</div>
{/if}

<style>
	.target-cursor {
		position: fixed;
		inset: 0;
		z-index: 2147483647;
		pointer-events: none;
	}
	.arm,
	.dot,
	.label {
		position: absolute;
		top: 0;
		left: 0;
	}
	.arm {
		box-sizing: border-box;
		width: var(--tc-arm);
		height: var(--tc-arm);
		border-style: solid;
		border-color: var(--tc-color, #ffffff);
		border-width: var(--tc-stroke) 0 0 var(--tc-stroke);
		border-top-left-radius: var(--tc-radius, 0);
		transform-origin: top left;
		will-change: transform;
	}
	.dot {
		width: var(--tc-dot);
		height: var(--tc-dot);
		border-radius: 50%;
		background: var(--tc-color, #ffffff);
		will-change: transform;
	}
	.label {
		color: var(--tc-color, #ffffff);
		font-size: 12px;
		font-weight: 500;
		line-height: 1;
		white-space: nowrap;
		opacity: 0;
		will-change: transform, opacity;
	}
	:global(.target-cursor-hidden),
	:global(.target-cursor-hidden *) {
		cursor: none !important;
	}
</style>
