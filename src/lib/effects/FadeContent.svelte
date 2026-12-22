<script module lang="ts">
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';

	export type FadeContentEffect = 'fade' | 'focus' | 'develop' | 'dissolve' | 'mist' | 'pixel';
	export type FadeContentStaggerFrom = 'start' | 'end' | 'center' | 'edges' | 'random';

	type Stage = { from: gsap.TweenVars; to: gsap.TweenVars; share: number };
	type Mask = ReturnType<typeof noiseMask>;

	const SVG = 'http://www.w3.org/2000/svg';
	const grainy = new Set<FadeContentEffect>(['dissolve', 'mist', 'pixel']);
	// noise levels the alpha curve is sampled at, packed toward the middle where the edge travels
	const levels = Array.from({ length: 33 }, (_, i) => 1 / (1 + Math.exp(-10.8 * (i / 32 - 0.5))));
	let maskCount = 0;

	/** Values over 10 are taken as milliseconds. */
	const seconds = (value: number) => (value > 10 ? value / 1000 : value);
	const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);
	const smoothstep = (from: number, to: number, value: number) => {
		const t = clamp01((value - from) / (to - from));
		return t * t * (3 - 2 * t);
	};

	function grain(kind: FadeContentEffect, size: number) {
		if (kind === 'mist')
			return { frequency: Math.min(Math.max(4 / size, 0.004), 0.02), octaves: 3, edge: 0.35, blur: 10, block: 0 };
		if (kind === 'pixel') {
			const block = 2 * Math.round(Math.min(Math.max(size / 32, 6), 24) / 2);
			return { frequency: 0.5 / block, octaves: 1, edge: 0.06, blur: 0, block };
		}
		return { frequency: 0.6, octaves: 1, edge: 0.15, blur: 0, block: 0 };
	}

	/** An SVG filter that lets the element through where noise is under a moving threshold. */
	function noiseMask(target: HTMLElement, kind: FadeContentEffect, floor: number, extraBlur: number) {
		const box = target.getBoundingClientRect();
		const { frequency, octaves, edge, blur, block } = grain(kind, Math.sqrt(Math.max(box.width * box.height, 1)));
		const add = (name: string, attributes: Record<string, string | number>, parent: Element) => {
			const child = document.createElementNS(SVG, name);
			for (const [key, value] of Object.entries(attributes)) child.setAttribute(key, String(value));
			return parent.appendChild(child);
		};

		const svg = add('svg', { width: 0, height: 0, 'aria-hidden': 'true' }, document.body) as SVGSVGElement;
		svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
		const id = `fade-content-mask-${++maskCount}`;
		const filter = add('filter', { id, x: '-10%', y: '-10%', width: '120%', height: '120%', 'color-interpolation-filters': 'sRGB' }, svg);
		add('feTurbulence', { type: 'fractalNoise', baseFrequency: frequency, numOctaves: octaves, seed: Math.floor(Math.random() * 1000), result: 'noise' }, filter);
		let noise = 'noise';
		if (block > 0) {
			// sample the noise once per block, then grow each sample into a square
			const dot = block / 2 - 1;
			add('feColorMatrix', { in: 'noise', type: 'matrix', values: '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 1', result: 'gray' }, filter);
			add('feFlood', { x: dot, y: dot, width: 2, height: 2, 'flood-color': '#000', result: 'dot' }, filter);
			add('feComposite', { in: 'dot', in2: 'dot', width: block, height: block, result: 'cell' }, filter);
			add('feTile', { in: 'cell', result: 'grid' }, filter);
			add('feComposite', { in: 'gray', in2: 'grid', operator: 'in', result: 'samples' }, filter);
			add('feMorphology', { in: 'samples', operator: 'dilate', radius: dot, result: 'blocks' }, filter);
			noise = 'blocks';
		}
		add('feColorMatrix', { in: noise, type: 'matrix', values: '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.43 0 0 0 -0.21' }, filter);
		const curve = add('feFuncA', { type: 'table' }, add('feComponentTransfer', { result: 'mask' }, filter));
		add('feComposite', { in: 'SourceGraphic', in2: 'mask', operator: 'in' }, filter);

		const blurFrom = blur + extraBlur;
		const state = { progress: 0 };
		let drawn = -1;

		const render = () => {
			const { progress } = state;
			if (progress === drawn) return;
			drawn = progress;
			if (progress >= 1) {
				target.style.filter = '';
				target.style.visibility = 'inherit';
				return;
			}
			const front = progress * (1 + 2 * edge) - edge;
			const table = levels.map((level) => (floor + (1 - floor) * (1 - smoothstep(front - edge, front + edge, level))).toFixed(3));
			curve.setAttribute('tableValues', table.join(' '));
			target.style.filter = blurFrom > 0 ? `url(#${id}) blur(${(blurFrom * (1 - progress)).toFixed(2)}px)` : `url(#${id})`;
			target.style.visibility = progress <= 0 && floor <= 0 ? 'hidden' : 'inherit';
		};
		render();

		return {
			state,
			render,
			remove: () => {
				svg.remove();
				target.style.filter = '';
			}
		};
	}

	function stagesFor(kind: FadeContentEffect, blur: number, opacity: number): Stage[] {
		const soften = (px: number) => `blur(${px}px)`;
		const fade = (share: number): Stage => ({ from: { autoAlpha: opacity }, to: { autoAlpha: 1 }, share });
		if (kind === 'focus')
			return [fade(0.6), { from: { filter: soften(12 + blur), scale: 0.97 }, to: { filter: soften(0), scale: 1 }, share: 1 }];
		if (kind === 'develop')
			return [
				fade(0.5),
				{
					from: { filter: `grayscale(1) contrast(0.55) brightness(1.3) ${soften(blur)}` },
					to: { filter: `grayscale(0) contrast(1) brightness(1) ${soften(0)}` },
					share: 1
				}
			];
		if (blur > 0)
			return [{ from: { autoAlpha: opacity, filter: soften(blur) }, to: { autoAlpha: 1, filter: soften(0) }, share: 1 }];
		return [fade(1)];
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
		children?: Snippet;
		/** The scrolling element, or a selector for it; the page when left out. */
		container?: Element | string | null;
		/** Plain fade, out of focus, from washed-out grey, or through grain, mist or pixel blocks. */
		effect?: FadeContentEffect;
		/** Blur to start from: true for 10px, or a number of px. */
		blur?: boolean | number;
		/** In seconds; values over 10 are read as ms. */
		duration?: number;
		/** A GSAP ease name. */
		ease?: string;
		/** In seconds; values over 10 are read as ms. */
		delay?: number;
		/** Share of the viewport the top must pass before it starts, 0 to 1. */
		threshold?: number;
		initialOpacity?: number;
		/** Fade the direct children one after another, this many seconds apart. */
		stagger?: number;
		staggerFrom?: FadeContentStaggerFrom;
		/** Start when scrolled into view, or right away. */
		trigger?: 'scroll' | 'mount';
		/** Play once, or fade out again when scrolled back above. */
		once?: boolean;
		/** Also fade out when scrolled past the top. */
		exit?: boolean;
		/** Tie progress to the scroll position; a number smooths it over that many seconds. */
		scrub?: boolean | number;
		/** Fade out again this many seconds after coming in; 0 keeps it. */
		disappearAfter?: number;
		disappearDuration?: number;
		disappearEase?: string;
		onStart?: () => void;
		onComplete?: () => void;
		onDisappearanceComplete?: () => void;
	}

	let {
		children,
		container = null,
		effect: kind = 'fade',
		blur = false,
		duration = 1,
		ease = 'power2.out',
		delay = 0,
		threshold = 0.1,
		initialOpacity = 0,
		stagger = 0,
		staggerFrom = 'start',
		trigger = 'scroll',
		once = true,
		exit = false,
		scrub = false,
		disappearAfter = 0,
		disappearDuration = 0.5,
		disappearEase = 'power2.in',
		onStart,
		onComplete,
		onDisappearanceComplete,
		class: className,
		...rest
	}: Props = $props();

	let node: HTMLDivElement;

	type Options = Required<
		Omit<Props, 'children' | 'onStart' | 'onComplete' | 'onDisappearanceComplete' | keyof HTMLAttributes<HTMLDivElement>>
	>;

	$effect(() => {
		// read every option here so a change replays the fade
		const options: Options = {
			container,
			effect: kind,
			blur,
			duration,
			ease,
			delay,
			threshold,
			initialOpacity,
			stagger,
			staggerFrom,
			trigger,
			once,
			exit,
			scrub,
			disappearAfter,
			disappearDuration,
			disappearEase
		};
		return untrack(() => play(options));
	});

	function play(o: Options) {
		gsap.registerPlugin(ScrollTrigger);
		const scroller = (typeof o.container === 'string' ? document.querySelector(o.container) : o.container) ?? undefined;
		let masks: Mask[] = [];
		let follow: gsap.core.Tween | undefined;

		const context = gsap.context(() => {
			gsap.set(node, { visibility: 'visible' });
			if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
				onComplete?.();
				return;
			}

			const targets = o.stagger > 0 && node.children.length ? ([...node.children] as HTMLElement[]) : [node];
			const length = Math.max(seconds(o.duration) || 0, 0.01);
			const blurPx = o.blur === true ? 10 : Math.max(Number(o.blur) || 0, 0);
			const floor = clamp01(Number(o.initialOpacity) || 0);
			const staggered: gsap.TweenVars = o.stagger > 0 ? { stagger: { each: seconds(o.stagger), from: o.staggerFrom } } : {};
			const noisy = grainy.has(o.effect);
			const stages = noisy ? [] : stagesFor(o.effect, blurPx, floor);
			if (noisy) masks = targets.map((target) => noiseMask(target, o.effect, floor, blurPx));
			const progress = masks.map((mask) => mask.state);
			const redraw = () => masks.forEach((mask) => mask.render());

			const reveal = (timeline: gsap.core.Timeline, at: number) => {
				if (noisy) {
					timeline.fromTo(progress, { progress: 0 }, { progress: 1, duration: length, ease: o.ease, ...staggered, onUpdate: redraw }, at);
					return;
				}
				for (const stage of stages)
					timeline.fromTo(targets, stage.from, { ...stage.to, duration: length * stage.share, ease: o.ease, ...staggered }, at);
			};
			const conceal = (timeline: gsap.core.Timeline, vars: gsap.TweenVars) => {
				if (noisy) timeline.to(progress, { progress: 0, ...vars, onUpdate: redraw }, 0);
				else for (const stage of stages) timeline.to(targets, { ...stage.from, ...vars }, 0);
			};
			// hand the element back without leftover filters or masks
			const release = () => {
				if (!noisy) return void gsap.set(targets, { clearProps: 'filter,transform' });
				masks.forEach((mask) => mask.remove());
				masks = [];
			};

			const scrubbing = Boolean(o.scrub) && o.trigger !== 'mount';
			const replaying = !o.once || o.exit;
			const disappearing = o.disappearAfter > 0 && !replaying && !scrubbing;

			const timeline = gsap.timeline({
				paused: true,
				onStart: () => onStart?.(),
				onComplete: () => {
					onComplete?.();
					if (scrubbing) return;
					if (disappearing) {
						const out = gsap.timeline({
							delay: seconds(o.disappearAfter),
							onComplete: () => onDisappearanceComplete?.()
						});
						conceal(out, { duration: Math.max(seconds(o.disappearDuration) || 0, 0.01), ease: o.disappearEase, ...staggered });
						return;
					}
					if (!replaying || !noisy) release();
				}
			});
			reveal(timeline, scrubbing ? 0 : Math.max(seconds(o.delay) || 0, 0));

			if (o.trigger === 'mount') {
				timeline.play();
				return;
			}

			const measure = () => {
				const view = scroller ? scroller.getBoundingClientRect() : { top: 0, height: innerHeight };
				const scrolled = scroller ? scroller.scrollTop : scrollY;
				const box = node.getBoundingClientRect();
				return {
					height: view.height,
					scrolled,
					limit: scroller ? scroller.scrollHeight - scroller.clientHeight : document.documentElement.scrollHeight - innerHeight,
					top: box.top - view.top + scrolled,
					bottom: box.bottom - view.top + scrolled
				};
			};

			if (scrubbing) {
				const smoothing = o.scrub === true ? 0 : Math.max(Number(o.scrub) || 0, 0);
				const update = () => {
					const { height, scrolled, limit, top, bottom } = measure();
					const zone = height * Math.min(Math.max((1 - 2 * o.threshold) * 0.4, 0.05), 0.4);
					// never start past the end of the scroll, so content at the bottom still finishes
					const shown = Math.min(top - height * (1 - o.threshold) + zone, limit);
					let visible = clamp01((scrolled - shown) / zone + 1);
					if (o.exit) {
						const outStart = Math.max(bottom - height * o.threshold - zone, 0);
						const outEnd = Math.max(bottom - height * o.threshold, outStart + zone / 2);
						visible = Math.min(visible, 1 - clamp01((scrolled - outStart) / (outEnd - outStart)));
					}
					visible = Math.round(visible * 1000) / 1000;
					if (smoothing > 0) follow = gsap.to(timeline, { progress: visible, duration: smoothing, ease: 'power3.out', overwrite: true });
					else timeline.progress(visible);
				};
				ScrollTrigger.create({ trigger: node, scroller, start: 'top bottom', end: 'bottom top', onUpdate: update, onRefresh: update });
				update();
				return;
			}

			ScrollTrigger.create({
				trigger: node,
				scroller,
				start: () => {
					const { height, limit, top } = measure();
					const start = top - height * (1 - o.threshold);
					return start > limit ? limit - 1 : start;
				},
				end: o.exit ? `bottom ${o.threshold * 100}%` : undefined,
				once: !replaying,
				onEnter: () => timeline.play(),
				onLeave: o.exit ? () => timeline.reverse() : undefined,
				onEnterBack: o.exit ? () => timeline.play() : undefined,
				onLeaveBack: o.once ? undefined : () => timeline.reverse()
			});
		}, node);

		return () => {
			follow?.kill();
			context.revert();
			masks.forEach((mask) => mask.remove());
		};
	}
</script>

<!-- hidden until the first frame is set, so the content does not flash in place -->
<div bind:this={node} class={['fade-content', className]} {...rest}>
	{@render children?.()}
</div>

<style>
	.fade-content {
		visibility: hidden;
	}
</style>
