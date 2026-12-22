<script module lang="ts">
	export type MagnetAxis = 'both' | 'x' | 'y';

	export interface MagnetSpring {
		stiffness?: number;
		damping?: number;
		mass?: number;
	}

	type Pose = { x: number; y: number; tiltX: number; tiltY: number; scale: number };
	type Point = { x: number; y: number };
	type Member = {
		node: HTMLElement;
		reach: () => { padding: number; disabled: boolean; exclusive: boolean };
		wake: () => void;
		readonly active: boolean;
	};

	const resting: Pose = { x: 0, y: 0, tiltX: 0, tiltY: 0, scale: 1 };
	const axes = Object.keys(resting) as (keyof Pose)[];

	const clamp = (value: number) => Math.min(1, Math.max(-1, value));
	const smoothstep = (from: number, to: number, value: number) => {
		const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
		return t * t * (3 - 2 * t);
	};

	/** Offset from the centre, and how far the point lies outside the box. */
	function measure(rect: DOMRect, point: Point) {
		const dx = point.x - (rect.left + rect.width / 2);
		const dy = point.y - (rect.top + rect.height / 2);
		const outside = Math.hypot(
			Math.max(0, Math.abs(dx) - rect.width / 2),
			Math.max(0, Math.abs(dy) - rect.height / 2)
		);
		return { dx, dy, outside };
	}

	// one window listener drives every magnet on the page
	const members = new Set<Member>();
	let pointer: Point | null = null;
	let owner: Member | null = null;
	let unlisten: (() => void) | null = null;

	// the nearest exclusive magnet in range owns the pointer; shared ones all follow it
	function arbitrate() {
		let winner: Member | null = null;
		let nearest = Infinity;
		let closest = Infinity;
		for (const member of members) {
			const { padding, disabled, exclusive } = member.reach();
			let near = pointer && !disabled ? measure(member.node.getBoundingClientRect(), pointer) : null;
			if (near && near.outside > padding) near = null;
			if (!exclusive) {
				if (near || member.active) member.wake();
				continue;
			}
			if (!near) continue;
			const centre = Math.hypot(near.dx, near.dy);
			if (near.outside < nearest || (near.outside === nearest && centre < closest)) {
				winner = member;
				nearest = near.outside;
				closest = centre;
			}
		}
		const previous = owner;
		owner = winner;
		if (previous && previous !== winner) previous.wake();
		winner?.wake();
	}

	function listen() {
		const move = (event: PointerEvent) => {
			if (event.pointerType === 'touch') return;
			pointer = { x: event.clientX, y: event.clientY };
			arbitrate();
		};
		const leave = () => {
			pointer = null;
			arbitrate();
		};
		const root = document.documentElement;
		window.addEventListener('pointermove', move, { passive: true });
		window.addEventListener('scroll', arbitrate, { passive: true, capture: true });
		window.addEventListener('blur', leave);
		root.addEventListener('pointerleave', leave);
		return () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('scroll', arbitrate, { capture: true });
			window.removeEventListener('blur', leave);
			root.removeEventListener('pointerleave', leave);
		};
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
		children: Snippet;
		/** Distance around the element where the pointer starts to pull it, in px. */
		padding?: number;
		disabled?: boolean;
		/** The pointer offset is divided by this: 1 follows the pointer, higher moves less. */
		magnetStrength?: number;
		/** Furthest the element may move from rest, in px. */
		maxOffset?: number;
		/** Only the nearest exclusive magnet in range moves; turn off to let a group lean together. */
		exclusive?: boolean;
		axis?: MagnetAxis;
		/** Largest 3D tilt toward the pointer, in degrees. */
		tilt?: number;
		/** Scale while pulled. */
		scale?: number;
		spring?: MagnetSpring;
		/** Called when the pointer enters or leaves the pull; the wrapper also gets data-magnet-active. */
		onActiveChange?: (active: boolean) => void;
		/** Class for the outer element, which stays in place. */
		wrapperClassName?: string;
		/** Class for the inner element, which moves. */
		innerClassName?: string;
	}

	let {
		children,
		padding = 100,
		disabled = false,
		magnetStrength = 2,
		maxOffset,
		exclusive = true,
		axis = 'both',
		tilt = 0,
		scale = 1,
		spring,
		onActiveChange,
		wrapperClassName,
		innerClassName,
		class: className,
		...rest
	}: Props = $props();

	let wrapper: HTMLDivElement;
	let inner: HTMLDivElement;
	let engaged = $state(false);
	let nudge: (() => void) | undefined;

	$effect(() => {
		// with reduced motion the element simply stays put
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		const pose: Pose = { ...resting };
		const velocity: Pose = { x: 0, y: 0, tiltX: 0, tiltY: 0, scale: 0 };
		let frame = 0;
		let last = 0;

		const target = (): Pose | null => {
			if (disabled || !pointer || (exclusive && owner !== member)) return null;
			const reach = Math.max(0, padding);
			const rect = wrapper.getBoundingClientRect();
			const { dx, dy, outside } = measure(rect, pointer);
			if (outside > reach) return null;
			const pull = reach > 0 ? 1 - smoothstep(reach * 0.5, reach, outside) : 1;
			const strength = Math.max(0.1, magnetStrength);
			let x = axis === 'y' ? 0 : (dx / strength) * pull;
			let y = axis === 'x' ? 0 : (dy / strength) * pull;
			const length = Math.hypot(x, y);
			if (maxOffset != null && length > maxOffset) [x, y] = [(x * maxOffset) / length, (y * maxOffset) / length];
			const nx = clamp(dx / Math.max(rect.width / 2, 1));
			const ny = clamp(dy / Math.max(rect.height / 2, 1));
			return { x, y, tiltX: -ny * tilt * pull, tiltY: nx * tilt * pull, scale: 1 + (scale - 1) * pull };
		};

		const settle = (goal: Pose, dt: number) => {
			const stiffness = Math.max(1, spring?.stiffness ?? 170);
			const damping = Math.max(0, spring?.damping ?? 16);
			const mass = Math.max(0.01, spring?.mass ?? 1);
			let still = true;
			for (const key of axes) {
				velocity[key] += ((stiffness * (goal[key] - pose[key]) - damping * velocity[key]) / mass) * dt;
				pose[key] += velocity[key] * dt;
				const epsilon = key === 'scale' ? 0.001 : 0.05;
				if (Math.abs(goal[key] - pose[key]) > epsilon || Math.abs(velocity[key]) > epsilon) still = false;
			}
			return still;
		};

		const paint = () => {
			const { x, y, tiltX, tiltY, scale } = pose;
			let transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
			if (Math.abs(tiltX) > 0.01 || Math.abs(tiltY) > 0.01)
				transform += ` perspective(800px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;
			if (Math.abs(scale - 1) > 0.0005) transform += ` scale(${scale.toFixed(4)})`;
			inner.style.transform = transform;
		};

		const tick = (now: number) => {
			frame = 0;
			const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
			last = now;
			const goal = target();
			if (!!goal !== engaged) {
				engaged = !!goal;
				onActiveChange?.(engaged);
			}
			// substep at 120 Hz so stiff springs stay stable on slow frames
			const steps = Math.ceil(dt * 120);
			let still = true;
			for (let i = 0; i < steps; i++) still = settle(goal ?? resting, dt / steps);
			if (still) {
				Object.assign(pose, goal ?? resting);
				for (const key of axes) velocity[key] = 0;
			}
			paint();
			if (still) last = 0;
			else frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (!frame) frame = requestAnimationFrame(tick);
		};

		const member: Member = {
			node: wrapper,
			reach: () => ({ padding: Math.max(0, padding), disabled, exclusive }),
			wake,
			get active() {
				return engaged;
			}
		};
		members.add(member);
		unlisten ??= listen();
		nudge = () => {
			arbitrate();
			wake();
		};

		return () => {
			cancelAnimationFrame(frame);
			nudge = undefined;
			members.delete(member);
			if (owner === member) owner = null;
			if (!members.size) {
				unlisten?.();
				unlisten = null;
			}
		};
	});

	// settle into the new pull when an option changes
	$effect(() => {
		void [padding, disabled, magnetStrength, maxOffset, exclusive, axis, tilt, scale];
		void [spring?.stiffness, spring?.damping, spring?.mass];
		untrack(() => nudge?.());
	});
</script>

<div
	bind:this={wrapper}
	class={['magnet', wrapperClassName, className]}
	data-magnet-active={engaged ? '' : undefined}
	{...rest}
>
	<div bind:this={inner} class={['magnet-inner', innerClassName]}>
		{@render children()}
	</div>
</div>

<style>
	.magnet {
		position: relative;
		display: inline-block;
	}
	.magnet-inner {
		will-change: transform;
	}
</style>
