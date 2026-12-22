<script module lang="ts">
	export type AnimatedContentWipe = 'none' | 'up' | 'down' | 'left' | 'right' | 'center';
	export type AnimatedContentStaggerFrom = 'start' | 'end' | 'center' | 'edges' | 'random';

	// a soft edge that travels with --ac-wipe from 0 (hidden) to 1 (shown)
	const edge = '#000 calc(var(--ac-wipe) * 140% - 40%), transparent calc(var(--ac-wipe) * 140%)';
	const wipes: Record<string, string> = {
		up: `linear-gradient(to top, ${edge})`,
		down: `linear-gradient(to bottom, ${edge})`,
		left: `linear-gradient(to left, ${edge})`,
		right: `linear-gradient(to right, ${edge})`,
		center: `radial-gradient(farthest-corner at 50% 50%, ${edge})`
	};
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import { untrack, type Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
		children?: Snippet;
		/** The scrolling element, or a selector for it; the page when left out. */
		container?: Element | string | null;
		/** How far the content travels in, in px. */
		distance?: number;
		direction?: 'vertical' | 'horizontal';
		/** Come in from above or from the left instead. */
		reverse?: boolean;
		/** In seconds. */
		duration?: number;
		/** A GSAP ease name. */
		ease?: string;
		initialOpacity?: number;
		animateOpacity?: boolean;
		/** Scale to start from. */
		scale?: number;
		/** Blur to start from, in px. */
		blur?: number;
		/** Rotation to start from, in degrees. */
		rotate?: number;
		/** 3D tilt to start from, in degrees. */
		tilt?: number;
		/** Reveal behind a soft mask moving in this direction. */
		wipe?: AnimatedContentWipe;
		/** Share of the viewport the top must pass before it starts, 0 to 1. */
		threshold?: number;
		/** In seconds. */
		delay?: number;
		/** Animate the direct children one after another, this many seconds apart. */
		stagger?: number;
		staggerFrom?: AnimatedContentStaggerFrom;
		/** Start when scrolled into view, or right away. */
		trigger?: 'scroll' | 'mount';
		/** Play once, or reverse when scrolled back above. */
		once?: boolean;
		/** Tie progress to the scroll position; a number smooths it over that many seconds. */
		scrub?: boolean | number;
		/** Animate out again this many seconds after coming in; 0 keeps it. */
		disappearAfter?: number;
		disappearDuration?: number;
		disappearEase?: string;
		onStart?: () => void;
		onComplete?: () => void;
		onDisappearanceComplete?: () => void;
	}

	let {
		children,
		container,
		distance = 100,
		direction = 'vertical',
		reverse = false,
		duration = 0.8,
		ease = 'power3.out',
		initialOpacity = 0,
		animateOpacity = true,
		scale = 1,
		blur = 0,
		rotate = 0,
		tilt = 0,
		wipe = 'none',
		threshold = 0.1,
		delay = 0,
		stagger = 0,
		staggerFrom = 'start',
		trigger = 'scroll',
		once = true,
		scrub = false,
		disappearAfter = 0,
		disappearDuration = 0.5,
		disappearEase = 'power3.in',
		onStart,
		onComplete,
		onDisappearanceComplete,
		class: className,
		...rest
	}: Props = $props();

	let node: HTMLDivElement;

	$effect(() => {
		// read every option here so a change replays the animation
		const options = {
			container,
			distance,
			direction,
			reverse,
			duration,
			ease,
			initialOpacity,
			animateOpacity,
			scale,
			blur,
			rotate,
			tilt,
			wipe,
			threshold,
			delay,
			stagger,
			staggerFrom,
			trigger,
			once,
			scrub,
			disappearAfter,
			disappearDuration,
			disappearEase
		};
		return untrack(() => play(options));
	});

	function play(o: Omit<Props, 'children' | 'onStart' | 'onComplete' | 'onDisappearanceComplete'>) {
		gsap.registerPlugin(ScrollTrigger);
		const scroller =
			(typeof o.container === 'string' ? document.querySelector(o.container) : o.container) ??
			undefined;

		const context = gsap.context(() => {
			gsap.set(node, { visibility: 'visible' });
			if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
				onComplete?.();
				return;
			}

			const targets = o.stagger! > 0 && node.children.length ? [...node.children] : [node];
			const horizontal = o.direction === 'horizontal';
			const axis = horizontal ? 'x' : 'y';
			const sign = o.reverse ? -1 : 1;
			const mask = wipes[o.wipe!];
			const hidden = o.animateOpacity ? o.initialOpacity! : 1;

			const from: gsap.TweenVars = { [axis]: o.distance! * sign, scale: o.scale, opacity: hidden };
			const to: gsap.TweenVars = {
				[axis]: 0,
				scale: 1,
				opacity: 1,
				duration: o.duration,
				ease: o.ease
			};
			if (o.blur! > 0) [from.filter, to.filter] = [`blur(${o.blur}px)`, 'blur(0px)'];
			if (o.rotate) [from.rotation, to.rotation] = [o.rotate * sign, 0];
			if (o.tilt) {
				const tilt = horizontal ? 'rotationY' : 'rotationX';
				[from[tilt], to[tilt]] = [o.tilt * sign * (horizontal ? -1 : 1), 0];
				from.transformPerspective = to.transformPerspective = 900;
			}
			if (mask) {
				gsap.set(targets, { maskImage: mask, webkitMaskImage: mask });
				[from['--ac-wipe'], to['--ac-wipe']] = [0, 1];
			}
			if (o.stagger! > 0) to.stagger = { each: o.stagger, from: o.staggerFrom };

			const disappear = () => {
				if (o.disappearAfter! <= 0) return;
				gsap.to(targets, {
					[axis]: -o.distance! * sign,
					scale: 0.8,
					opacity: o.animateOpacity ? o.initialOpacity : 0,
					...(o.blur! > 0 && { filter: `blur(${o.blur}px)` }),
					...(o.stagger! > 0 && { stagger: { each: o.stagger, from: o.staggerFrom } }),
					delay: o.disappearAfter,
					duration: o.disappearDuration,
					ease: o.disappearEase,
					onComplete: () => onDisappearanceComplete?.()
				});
			};

			const timeline = gsap.timeline({
				paused: true,
				onStart: () => onStart?.(),
				onComplete: () => {
					onComplete?.();
					if (o.scrub) return;
					// hand the element back without leftover transforms, filters or masks
					const props = mask ? 'filter,transform,maskImage,webkitMaskImage' : 'filter,transform';
					gsap.set(targets, { clearProps: props });
					if (o.once) disappear();
				}
			});
			timeline.fromTo(targets, from, to, o.scrub ? 0 : Math.max(o.delay!, 0));

			if (o.trigger === 'mount') {
				timeline.play();
				return;
			}
			const top = (1 - o.threshold!) * 100;
			if (o.scrub) {
				ScrollTrigger.create({
					trigger: node,
					scroller,
					start: `top ${top}%`,
					end: `top ${Math.max(top - 45, 5)}%`,
					scrub: o.scrub === true ? true : Math.max(Number(o.scrub), 0.01),
					animation: timeline
				});
				return;
			}
			ScrollTrigger.create({
				trigger: node,
				scroller,
				start: `top ${top}%`,
				once: o.once,
				onEnter: () => timeline.play(),
				onLeaveBack: o.once
					? undefined
					: () => {
							if (mask) gsap.set(targets, { maskImage: mask, webkitMaskImage: mask });
							timeline.reverse();
						}
			});
		}, node);

		return () => context.revert();
	}
</script>

<!-- hidden until the first frame is set, so the content does not flash in place -->
<div bind:this={node} class={['animated-content', className]} {...rest}>
	{@render children?.()}
</div>

<style>
	.animated-content {
		visibility: hidden;
	}
</style>
