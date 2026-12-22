<script module lang="ts">
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import { SplitText as Splitter } from 'gsap/SplitText';

	export type SplitTextEffect = 'rise' | 'fade' | 'blur' | 'flip' | 'pop' | 'skew' | 'wave';

	type Ease = string | ((t: number) => number);
	type Look = { from: gsap.TweenVars; to: gsap.TweenVars; ease: Ease };

	const DEFAULT_FROM = { opacity: 0, y: 40 };
	const DEFAULT_TO = { opacity: 1, y: 0 };
	// lift and wave springs on hover
	const STIFFNESS = 180;
	const DAMPING = 19;
	const KICK = 0.024;

	// overshoots and settles back like a small wave
	const waveEase = (t: number) => 1 - Math.cos(t * Math.PI * 1.5) * Math.pow(1 - t, 1.2);

	/** Preset from/to vars, scaled to the font size in px. */
	function look(effect: SplitTextEffect, em: number): Look {
		switch (effect) {
			case 'fade':
				return { from: { opacity: 0 }, to: { opacity: 1 }, ease: 'power2.inOut' };
			case 'blur':
				return {
					from: { opacity: 0, filter: `blur(${Math.round(em * 1.4) / 10}px)` },
					to: { opacity: 1, filter: 'blur(0px)' },
					ease: 'power2.out'
				};
			case 'flip': {
				const pivot = { transformPerspective: em * 6, transformOrigin: '50% 100%' };
				return {
					from: { ...pivot, opacity: 0, rotationX: -90 },
					to: { ...pivot, opacity: 1, rotationX: 0 },
					ease: 'power3.out'
				};
			}
			case 'pop':
				return { from: { opacity: 0, scale: 0 }, to: { opacity: 1, scale: 1 }, ease: 'back.out(1.6)' };
			case 'skew':
				return {
					from: { transformOrigin: '50% 100%', opacity: 0, x: -em * 0.4, skewX: -24 },
					to: { transformOrigin: '50% 100%', opacity: 1, x: 0, skewX: 0 },
					ease: 'expo.out'
				};
			case 'wave':
				return { from: { opacity: 0, y: em * 0.45 }, to: { opacity: 1, y: 0 }, ease: waveEase };
			default:
				return { from: { ...DEFAULT_FROM }, to: { ...DEFAULT_TO }, ease: 'power3.out' };
		}
	}

	/** A ScrollTrigger start like IntersectionObserver's threshold and rootMargin. */
	function startFor(threshold: number, rootMargin: string) {
		const match = /^(-?\d+(?:\.\d+)?)(px|em|rem|%)?$/.exec(rootMargin);
		const value = match ? parseFloat(match[1]) : 0;
		const unit = match?.[2] ?? 'px';
		const shift = value === 0 ? '' : `${value < 0 ? '-=' : '+='}${Math.abs(value)}${unit}`;
		return `top ${(1 - threshold) * 100}%${shift}`;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		text: string;
		class?: string;
		/** Gap between pieces, in ms. */
		delay?: number;
		/** Per piece, in seconds. */
		duration?: number;
		/** A GSAP ease name or function; defaults to the effect's own. */
		ease?: Ease;
		splitType?: 'chars' | 'words' | 'lines' | 'words, chars';
		/** Custom start vars; overrides effect. */
		from?: gsap.TweenVars;
		/** Custom end vars; overrides effect. */
		to?: gsap.TweenVars;
		/** Share of the element that must be in view, 0 to 1. */
		threshold?: number;
		/** Shifts the start point, like IntersectionObserver's rootMargin. */
		rootMargin?: string;
		tag?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'p' | 'span';
		textAlign?: string;
		staggerFrom?: 'start' | 'center' | 'end' | 'edges' | 'random';
		/** Clip each piece so it slides out of its own box. */
		mask?: boolean;
		effect?: SplitTextEffect;
		/** When the entrance plays; hover and click also replay it later. */
		trigger?: 'view' | 'load' | 'hover' | 'click';
		/** Replay every loopDelay seconds. */
		loop?: boolean;
		loopDelay?: number;
		/** Pieces lift toward the pointer, or ripple once on enter. */
		hoverEffect?: 'none' | 'lift' | 'wave';
		color?: string;
		/** Pieces arrive in this colour and settle to the text colour. */
		accentColor?: string;
		onLetterAnimationComplete?: () => void;
	}

	let {
		text,
		class: className,
		delay = 50,
		duration = 1.25,
		ease,
		splitType = 'chars',
		from,
		to,
		threshold = 0.1,
		rootMargin = '-100px',
		textAlign = 'center',
		tag = 'p',
		staggerFrom = 'start',
		mask = false,
		effect: effectName = 'rise',
		trigger = 'view',
		loop = false,
		loopDelay = 1.5,
		hoverEffect = 'none',
		color,
		accentColor,
		onLetterAnimationComplete
	}: Props = $props();

	let node = $state<HTMLElement>();
	let ready = $state(false);
	// the intro plays once per text, even when other props change
	let completedText: string | null = null;

	// clip the rising pieces unless they need room to move
	const clip = $derived(
		hoverEffect === 'none' && (from !== undefined || to !== undefined || effectName === 'rise' || effectName === 'fade')
	);
	const fromKey = $derived(JSON.stringify(from));
	const toKey = $derived(JSON.stringify(to));

	type Options = {
		text: string;
		delay: number;
		duration: number;
		ease: Ease | undefined;
		splitType: NonNullable<Props['splitType']>;
		from: gsap.TweenVars | undefined;
		to: gsap.TweenVars | undefined;
		start: string;
		staggerFrom: NonNullable<Props['staggerFrom']>;
		mask: boolean;
		effect: SplitTextEffect;
		trigger: NonNullable<Props['trigger']>;
		loop: boolean;
		loopDelay: number;
	};

	$effect(() => {
		const element = node;
		void [fromKey, toKey];
		const options: Options = {
			text,
			delay,
			duration,
			ease,
			splitType,
			from: untrack(() => from),
			to: untrack(() => to),
			start: startFor(threshold, rootMargin),
			staggerFrom,
			mask,
			effect: effectName,
			trigger,
			loop,
			loopDelay
		};
		if (!element || !text) return;

		let context: gsap.Context | undefined;
		let cancelled = false;
		const begin = () => {
			if (cancelled) return;
			gsap.registerPlugin(ScrollTrigger, Splitter);
			context = untrack(() => gsap.context(() => setup(element, options), element));
		};
		// split only once the real font is in, or the measured lines are wrong
		if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(begin);
		else begin();
		return () => {
			cancelled = true;
			context?.revert();
		};
	});

	function setup(element: HTMLElement, o: Options) {
		element.normalize();
		const finish = () => {
			if (completedText === o.text) return;
			completedText = o.text;
			onLetterAnimationComplete?.();
		};

		if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
			ready = true;
			finish();
			return;
		}

		const unit = o.splitType.includes('chars') ? 'chars' : o.splitType.includes('words') ? 'words' : 'lines';
		const em = parseFloat(getComputedStyle(element).fontSize) || 16;
		const custom = o.from !== undefined || o.to !== undefined;
		const preset = look(o.effect, em);
		const fromVars: gsap.TweenVars = custom ? { ...(o.from ?? DEFAULT_FROM) } : preset.from;
		const toVars: gsap.TweenVars = custom ? { ...(o.to ?? DEFAULT_TO) } : preset.to;
		const easing = o.ease ?? (custom ? 'power3.out' : preset.ease);
		// after the entrance, hand the pieces back without leftover transforms
		const settle = custom ? 'willChange' : 'transform,filter,willChange';
		const exit = Math.max(0.35, o.duration * 0.55);

		let pieces: Element[] = [];
		let movers: HTMLElement[] = [];
		let order = gsap.utils.distribute({ each: o.delay / 1000, from: o.staggerFrom });
		let revealed = completedText === o.text;
		let intro: gsap.core.Timeline | null = null;
		let busy: gsap.core.Timeline | null = null;
		let queued: gsap.core.Tween | null = null;
		let frame = 0;
		let last = 0;
		let centers: { x: number; y: number }[] | null = null;
		const lift = em * 0.2;
		const springs: { y: number; v: number }[] = [];
		const kicks: { index: number; velocity: number; at: number }[] = [];
		const pointer = { x: 0, y: 0, inside: false };

		const reveal = (initial: boolean, vars?: gsap.TimelineVars) => {
			const accent = accentColor;
			const timeline = gsap.timeline(vars);
			timeline.fromTo(
				pieces,
				{ ...fromVars, willChange: 'transform, opacity' },
				{ ...toVars, duration: o.duration, ease: easing, stagger: order, immediateRender: initial },
				0
			);
			if (accent) {
				timeline.fromTo(
					pieces,
					{ color: accent },
					{
						color: getComputedStyle(element).color,
						duration: o.duration * 0.7,
						ease: 'power1.inOut',
						stagger: order,
						immediateRender: initial
					},
					o.duration * 0.3
				);
			}
			timeline.set(pieces, { clearProps: accent ? `${settle},color` : settle });
			return timeline;
		};

		const conceal = () => {
			const timeline = gsap.timeline();
			timeline.fromTo(
				pieces,
				{ ...toVars, willChange: 'transform, opacity' },
				{ ...fromVars, duration: exit, ease: 'power2.in', stagger: order, immediateRender: false },
				0
			);
			if (accentColor)
				timeline.to(pieces, { color: accentColor, duration: exit, ease: 'power1.in', stagger: order }, 0);
			return timeline;
		};

		// play out and back in, for loop, hover and click
		const cycle = () => {
			if (busy || !revealed || !pieces.length) return;
			queued?.kill();
			queued = null;
			busy = gsap
				.timeline({
					onComplete: () => {
						busy = null;
						queue();
					}
				})
				.add(conceal(), 0)
				.add(reveal(false), exit);
		};

		const queue = () => {
			queued?.kill();
			queued = o.loop ? gsap.delayedCall(o.loopDelay, cycle) : null;
		};

		const measure = () => {
			const box = element.getBoundingClientRect();
			centers = movers.map((item, i) => {
				const rect = item.getBoundingClientRect();
				return {
					x: rect.left + rect.width / 2 - box.left,
					y: rect.top + rect.height / 2 - box.top - (springs[i]?.y ?? 0)
				};
			});
		};

		const step = (now: number) => {
			frame = 0;
			const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
			last = now;
			const spots = hoverEffect === 'lift' && pointer.inside && revealed ? centers : null;
			const radius = em * 1.15;
			let moving = false;
			for (let k = kicks.length - 1; k >= 0; k--) {
				if (now < kicks[k].at) continue;
				const spring = springs[kicks[k].index];
				if (spring) spring.v -= kicks[k].velocity;
				kicks.splice(k, 1);
			}
			movers.forEach((item, i) => {
				const spring = (springs[i] ??= { y: 0, v: 0 });
				const spot = spots?.[i];
				let target = 0;
				if (spot) {
					const dx = (spot.x - pointer.x) / radius;
					const dy = (spot.y - pointer.y) / (radius * 1.4);
					target = -lift * Math.exp(-(dx * dx + dy * dy) * 0.5);
				}
				spring.v += (STIFFNESS * (target - spring.y) - DAMPING * spring.v) * dt;
				spring.y += spring.v * dt;
				if (Math.abs(target - spring.y) < 0.02 && Math.abs(spring.v) < 0.05) {
					spring.y = target;
					spring.v = 0;
				} else {
					moving = true;
				}
				// the translate property leaves GSAP's transform free
				item.style.translate = Math.abs(spring.y) > 0.01 ? `0 ${spring.y.toFixed(2)}px` : '';
			});
			if (moving || kicks.length) frame = requestAnimationFrame(step);
		};

		const wake = () => {
			if (frame) return;
			last = performance.now();
			frame = requestAnimationFrame(step);
		};

		const locate = (event: PointerEvent) => {
			const box = element.getBoundingClientRect();
			pointer.x = event.clientX - box.left;
			pointer.y = event.clientY - box.top;
		};

		const onEnter = (event: PointerEvent) => {
			locate(event);
			pointer.inside = true;
			if (!revealed) return;
			if (o.trigger === 'hover') cycle();
			if (hoverEffect === 'none') return;
			measure();
			if (hoverEffect === 'wave') {
				// a kick that travels outward from the pointer
				const now = performance.now();
				const speed = em * 9;
				const velocity = (em * 0.16) / KICK;
				centers?.forEach((center, index) => {
					kicks.push({ index, velocity, at: now + (Math.abs(center.x - pointer.x) / speed) * 1000 });
				});
			}
			wake();
		};
		const onMove = (event: PointerEvent) => {
			locate(event);
			pointer.inside = true;
			if (!revealed || hoverEffect !== 'lift') return;
			if (!centers) measure();
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		const onClick = () => {
			if (o.trigger === 'click') cycle();
		};

		const split = new Splitter(element, {
			type: o.splitType,
			smartWrap: true,
			autoSplit: o.splitType === 'lines',
			mask: o.mask ? unit : undefined,
			linesClass: 'split-line',
			wordsClass: 'split-word',
			charsClass: 'split-char',
			reduceWhiteSpace: false,
			onSplit: (self: Splitter) => {
				pieces = [self[unit], self.chars, self.words, self.lines].find((list) => list.length) ?? [];
				movers = (o.mask && self.masks?.length === pieces.length ? self.masks : pieces) as HTMLElement[];
				order = gsap.utils.distribute({ each: o.delay / 1000, from: o.staggerFrom });
				centers = null;
				springs.length = 0;
				kicks.length = 0;
				if (busy && busy !== intro) {
					busy.kill();
					busy = null;
				}
				if (revealed) return undefined;
				intro = reveal(true, {
					scrollTrigger:
						o.trigger === 'load' ? undefined : { trigger: element, start: o.start, once: true, fastScrollEnd: true },
					onComplete: () => {
						revealed = true;
						intro = busy = null;
						finish();
						queue();
					}
				});
				busy = intro;
				// returned so autoSplit can carry its progress over to the new pieces
				return intro;
			}
		});
		ready = true;
		if (revealed) queue();

		element.addEventListener('pointerenter', onEnter);
		element.addEventListener('pointermove', onMove);
		element.addEventListener('pointerleave', onLeave);
		element.addEventListener('click', onClick);

		return () => {
			cancelAnimationFrame(frame);
			queued?.kill();
			busy?.kill();
			element.removeEventListener('pointerenter', onEnter);
			element.removeEventListener('pointermove', onMove);
			element.removeEventListener('pointerleave', onLeave);
			element.removeEventListener('click', onClick);
			for (const item of movers) item.style.translate = '';
			// a re-split can create its trigger outside the context
			for (const trigger of ScrollTrigger.getAll()) if (trigger.trigger === element) trigger.kill();
			split.revert();
		};
	}
</script>

{#key text}
	<svelte:element
		this={tag || 'p'}
		bind:this={node}
		class={['split-text', clip && 'clip', trigger === 'click' && 'clickable', className]}
		style:text-align={textAlign}
		style:color
		style:visibility={ready ? undefined : 'hidden'}
	>
		{text}
	</svelte:element>
{/key}

<style>
	.split-text {
		display: inline-block;
		overflow: visible;
		white-space: normal;
		overflow-wrap: break-word;
	}
	.clip {
		overflow: hidden;
	}
	.clickable {
		cursor: pointer;
	}
</style>
