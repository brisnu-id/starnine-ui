<script module lang="ts">
	type Frame = { el: HTMLElement; picture: HTMLElement };

	const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;
	const length = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);
</script>

<script lang="ts">
	import { gsap } from 'gsap';

	interface Props {
		/** Image URLs, shown one after another. */
		items?: string[];
		/** Width of each image: px as a number, or any CSS length. */
		size?: number | string;
		/** Width divided by height. */
		aspectRatio?: number;
		/** Corner radius: px as a number, or any CSS length. */
		radius?: number | string;
		/** Distance the pointer travels before the next image appears, in px. */
		threshold?: number;
		/** Seconds an image stays before it fades. */
		lifetime?: number;
		/** Scale an image starts from. */
		appearScale?: number;
		/** Zoom of the picture inside its frame as it appears. */
		zoom?: number;
		/** Brightness flash as an image appears, 0 to 1. */
		flash?: number;
		/** Scale an image shrinks to as it leaves. */
		exitScale?: number;
		/** How far images keep flying with the pointer as they fade, 0 to 1. */
		drift?: number;
		/** Random rotation, in degrees. */
		rotation?: number;
		/** Random size variation, 0 to 1. */
		sizeVariance?: number;
		/** Turn each image to the direction of travel. */
		alignToMotion?: boolean;
		/** Keep this many of the newest images in a pile instead of fading each; 0 turns it off. */
		stack?: number;
		/** 3D tilt toward the edge an image appears at, in degrees. */
		tilt?: number;
		class?: string;
	}

	let {
		items = [],
		size = 190,
		aspectRatio = 1.1,
		radius = 15,
		threshold = 80,
		lifetime = 0.4,
		appearScale = 1,
		zoom = 1,
		flash = 0,
		exitScale = 0.2,
		drift = 0,
		rotation = 0,
		sizeVariance = 0,
		alignToMotion = false,
		stack = 0,
		tilt = 0,
		class: className
	}: Props = $props();

	let node: HTMLDivElement;

	$effect(() => {
		void items;
		const frames: Frame[] = [...node.querySelectorAll<HTMLElement>('.trail-image')].map((el) => ({
			el,
			picture: el.firstElementChild as HTMLElement
		}));
		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const pointer = { x: 0, y: 0 };
		// where the previous image appeared, and a point that eases after the pointer
		const last = { x: 0, y: 0 };
		const eased = { x: 0, y: 0 };
		const pile: Frame[] = [];
		let started = false;
		let raf = 0;
		let next = -1;
		let layer = 1;
		let running = 0;
		let heading = 0;

		const resetLayers = () => {
			if (!running && !pile.length) layer = 1;
		};

		const retire = (frame: Frame) =>
			gsap.to(frame.el, {
				duration: 0.4,
				ease: 'power4',
				opacity: 0,
				scale: exitScale,
				onComplete: resetLayers
			});

		const spawn = () => {
			if (!frames.length) return;
			next = (next + 1) % frames.length;
			const frame = frames[next];
			const { offsetWidth: width, offsetHeight: height } = frame.el;
			const dx = pointer.x - last.x;
			const dy = pointer.y - last.y;
			let from = gsap.utils.random(-rotation, rotation);
			let to = from * 0.4;
			if (alignToMotion) {
				from = heading;
				to = (Math.atan2(dy, dx) * 180) / Math.PI;
				// turn the short way round
				to -= Math.round((to - from) / 360) * 360;
				heading = to;
			}
			const scale = 1 + gsap.utils.random(-0.5, 0.6) * sizeVariance;
			const box = node.getBoundingClientRect();
			const tiltX = box.height ? -((pointer.y - box.height / 2) / (box.height / 2)) * tilt : 0;
			const tiltY = box.width ? ((pointer.x - box.width / 2) / (box.width / 2)) * tilt : 0;
			const drifting = drift > 0;
			const slide = drifting ? 0.6 * drift : 0;

			layer++;
			running++;
			gsap.killTweensOf([frame.el, frame.picture]);
			if (pile.includes(frame)) pile.splice(pile.indexOf(frame), 1);

			const timeline = gsap.timeline({
				onComplete: () => {
					running = Math.max(0, running - 1);
					resetLayers();
				}
			});
			timeline.fromTo(
				frame.el,
				{
					opacity: 1,
					scale: appearScale * scale,
					zIndex: layer,
					x: eased.x - width / 2,
					y: eased.y - height / 2,
					rotation: from,
					rotationX: tiltX * 0.5,
					rotationY: tiltY * 0.5
				},
				{
					duration: drifting ? 0.9 : 0.4,
					ease: drifting ? 'power2' : 'power1',
					scale,
					x: pointer.x - width / 2 + dx * slide,
					y: pointer.y - height / 2 + dy * slide,
					rotation: to,
					rotationX: tiltX,
					rotationY: tiltY
				},
				0
			);
			if (zoom !== 1 || flash > 0)
				timeline.fromTo(
					frame.picture,
					{ scale: zoom, filter: `brightness(${1 + flash * 1.5})` },
					{ duration: 0.5, ease: 'power1', scale: 1, filter: 'brightness(1)' },
					0
				);

			if (stack > 0) {
				pile.push(frame);
				const keep = Math.max(1, Math.min(Math.round(stack), frames.length - 1));
				while (pile.length > keep) retire(pile.shift()!);
				return;
			}
			timeline.to(
				frame.el,
				{ duration: 0.4, ease: drifting ? 'expo' : 'power3', opacity: 0, scale: exitScale * scale },
				lifetime
			);
			if (drifting)
				timeline.to(
					frame.el,
					{ duration: 1.5, ease: 'power4', x: `+=${dx * drift * 1.2}`, y: `+=${dy * drift * 1.2}` },
					lifetime
				);
		};

		const loop = () => {
			raf = 0;
			eased.x = lerp(eased.x, pointer.x, 0.1);
			eased.y = lerp(eased.y, pointer.y, 0.1);
			// with reduced motion no images fly out; the area stays still
			if (!still.matches && Math.hypot(pointer.x - last.x, pointer.y - last.y) > threshold) {
				spawn();
				last.x = pointer.x;
				last.y = pointer.y;
			}
			if (Math.abs(eased.x - pointer.x) > 0.5 || Math.abs(eased.y - pointer.y) > 0.5)
				raf = requestAnimationFrame(loop);
		};

		const onMove = (event: MouseEvent | TouchEvent) => {
			const point = 'touches' in event ? event.touches[0] : event;
			if (!point) return;
			const rect = node.getBoundingClientRect();
			pointer.x = point.clientX - rect.left;
			pointer.y = point.clientY - rect.top;
			if (!started) {
				started = true;
				eased.x = last.x = pointer.x;
				eased.y = last.y = pointer.y;
			}
			if (!raf) raf = requestAnimationFrame(loop);
		};

		node.addEventListener('mousemove', onMove);
		node.addEventListener('touchmove', onMove, { passive: true });

		return () => {
			cancelAnimationFrame(raf);
			node.removeEventListener('mousemove', onMove);
			node.removeEventListener('touchmove', onMove);
			gsap.killTweensOf(frames.flatMap(({ el, picture }) => [el, picture]));
		};
	});
</script>

<div
	bind:this={node}
	class={['image-trail', className]}
	style:--trail-size={length(size)}
	style:--trail-aspect={aspectRatio}
	style:--trail-radius={length(radius)}
	style:perspective={tilt ? '1000px' : undefined}
>
	{#each items as url, i (i)}
		<div class="trail-image">
			<div class="trail-picture" style:background-image={`url("${url}")`}></div>
		</div>
	{/each}
</div>

<style>
	.image-trail {
		position: relative;
		z-index: 100;
		width: 100%;
		height: 100%;
		overflow: visible;
		border-radius: var(--nu-radius-control, 8px);
	}
	.trail-image {
		position: absolute;
		top: 0;
		left: 0;
		width: var(--trail-size);
		aspect-ratio: var(--trail-aspect);
		overflow: hidden;
		border-radius: var(--trail-radius);
		opacity: 0;
		pointer-events: none;
		will-change: transform, filter;
	}
	.trail-picture {
		position: absolute;
		inset: -10px;
		background: center / cover no-repeat;
	}
</style>
