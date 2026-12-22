<script module lang="ts">
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import { SplitText } from 'gsap/SplitText';

	export type ShuffleDirection = 'left' | 'right' | 'up' | 'down';
	export type ShuffleMode = 'evenodd' | 'sequence' | 'center' | 'random';
	export type ShuffleEffect = 'slide' | 'flip' | 'blur';

	/** One character: its clipping box, the moving strip inside, and the animation bookkeeping. */
	type Cell = {
		wrap: HTMLSpanElement;
		inner: HTMLSpanElement;
		glyph: HTMLElement;
		text: string;
		w: number;
		h: number;
		/** Length of one step along the shuffle axis. */
		size: number;
		/** Scrambled copies inside the slide strip. */
		fillers: HTMLElement[];
		/** Glyphs the flip and blur effects step through. */
		sequence: string[];
		shown: number;
		from: number;
		to: number;
		speed: number;
		lastValue: number;
		lastTime: number;
		blurLevel: number;
		busy: boolean;
		near: boolean;
		/** Pointer travel while near, so a resting pointer does not keep shuffling. */
		travel: number;
	};

	const SVG_NS = 'http://www.w3.org/2000/svg';
	// directional blur is quantised into this many prebuilt SVG filters
	const BLUR_STEPS = 12;

	/** A ScrollTrigger start like IntersectionObserver's threshold and rootMargin. */
	function startFor(threshold: number, rootMargin: string) {
		const match = /^(-?\d+(?:\.\d+)?)(px|em|rem|%)?$/.exec(rootMargin || '');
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
		style?: string;
		shuffleDirection?: ShuffleDirection;
		/** Per character, in seconds. */
		duration?: number;
		/** Largest random start delay in 'random' mode, in seconds. */
		maxDelay?: number;
		/** A GSAP ease name or function. */
		ease?: string | ((t: number) => number);
		/** Share of the element that must be in view, 0 to 1. */
		threshold?: number;
		/** Shifts the start point, like IntersectionObserver's rootMargin. */
		rootMargin?: string;
		tag?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'p' | 'span';
		textAlign?: string;
		onShuffleComplete?: () => void;
		/** Scrambled glyphs shown before each character settles. */
		shuffleTimes?: number;
		/** Order in which the characters start. */
		animationMode?: ShuffleMode;
		loop?: boolean;
		/** Between loops, in seconds. */
		loopDelay?: number;
		/** Between characters, in seconds. */
		stagger?: number;
		/** Characters to scramble through; empty repeats the real one. */
		scrambleCharset?: string;
		colorFrom?: string;
		colorTo?: string;
		triggerOnce?: boolean;
		respectReducedMotion?: boolean;
		/** Replay on hover once played. */
		triggerOnHover?: boolean;
		effect?: ShuffleEffect;
		/** Shuffle only the characters within this many px of the pointer; 0 replays the whole text. */
		hoverRadius?: number;
		/** Directional blur on the slide effect. */
		motionBlur?: boolean;
		color?: string;
		/** Colour of the scrambled glyphs. */
		accentColor?: string;
	}

	let {
		text,
		class: className,
		style,
		shuffleDirection = 'right',
		duration = 0.35,
		maxDelay = 0,
		ease = 'power3.out',
		threshold = 0.1,
		rootMargin = '-100px',
		tag = 'p',
		textAlign = 'center',
		onShuffleComplete,
		shuffleTimes = 1,
		animationMode = 'evenodd',
		loop = false,
		loopDelay = 0,
		stagger = 0.03,
		scrambleCharset = '',
		colorFrom,
		colorTo,
		triggerOnce = true,
		respectReducedMotion = true,
		triggerOnHover = true,
		effect: effectName = 'slide',
		hoverRadius = 0,
		motionBlur = false,
		color,
		accentColor
	}: Props = $props();

	let node = $state<HTMLElement>();
	let ready = $state(false);

	type Options = {
		mode: ShuffleEffect;
		direction: ShuffleDirection;
		duration: number;
		maxDelay: number;
		ease: string | ((t: number) => number);
		start: string;
		rolls: number;
		order: ShuffleMode;
		loop: boolean;
		loopDelay: number;
		stagger: number;
		charset: string;
		colorFrom?: string;
		colorTo?: string;
		once: boolean;
		hover: boolean;
		radius: number;
		motionBlur: boolean;
		accent?: string;
	};

	$effect(() => {
		const element = node;
		const options: Options = {
			mode: effectName === 'flip' || effectName === 'blur' ? effectName : 'slide',
			direction: shuffleDirection,
			duration,
			maxDelay,
			ease,
			start: startFor(threshold, rootMargin),
			rolls: Math.max(1, Math.floor(shuffleTimes)),
			order: animationMode,
			loop,
			loopDelay,
			stagger,
			charset: scrambleCharset,
			colorFrom,
			colorTo,
			once: triggerOnce,
			hover: triggerOnHover,
			radius: hoverRadius,
			motionBlur,
			accent: accentColor
		};
		const content = text ?? '';
		const respect = respectReducedMotion;
		if (!element) return;

		// the text is owned here, not by the template, because SplitText rewrites it
		element.textContent = content;
		if (!content) return;

		let context: gsap.Context | undefined;
		let cancelled = false;
		const begin = () => {
			if (cancelled) return;
			if (respect && matchMedia('(prefers-reduced-motion: reduce)').matches) {
				ready = true;
				untrack(() => onShuffleComplete?.());
				return;
			}
			gsap.registerPlugin(ScrollTrigger, SplitText);
			context = untrack(() => gsap.context(() => setup(element, options), element));
		};
		// measure only once the real font is in
		if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(begin);
		else begin();
		return () => {
			cancelled = true;
			context?.revert();
		};
	});

	function setup(element: HTMLElement, o: Options) {
		const vertical = o.direction === 'up' || o.direction === 'down';
		const axis = vertical ? 'y' : 'x';
		const forward = o.direction === 'right' || o.direction === 'down';
		const blurred = o.mode === 'blur' || (o.mode === 'slide' && o.motionBlur);
		const local = o.hover && o.radius > 0;
		const uid = Math.random().toString(36).slice(2, 9);
		const running = new Set<gsap.core.Timeline>();
		const pointer = { x: 0, y: 0, lastX: 0, lastY: 0, seen: false };
		let split: SplitText | null = null;
		let timeline: gsap.core.Timeline | null = null;
		let playing = false;
		let cells: Cell[] = [];
		let baseColor = '';
		let filters: SVGSVGElement | null = null;
		let blurMax = 0;
		let moveFrame = 0;
		let unhover: (() => void) | null = null;

		const pick = (fallback: string) =>
			o.charset ? o.charset.charAt(Math.floor(Math.random() * o.charset.length)) : fallback;

		const buildFilters = (unit: number) => {
			if (filters || !blurred) return;
			blurMax = Math.max(2, unit * (o.mode === 'blur' ? 0.26 : 0.24));
			filters = document.createElementNS(SVG_NS, 'svg');
			filters.setAttribute('aria-hidden', 'true');
			filters.setAttribute('width', '0');
			filters.setAttribute('height', '0');
			Object.assign(filters.style, { position: 'absolute', width: '0', height: '0', overflow: 'hidden' });
			for (let k = 1; k <= BLUR_STEPS; k++) {
				const filter = document.createElementNS(SVG_NS, 'filter');
				filter.setAttribute('id', `shuffle-${uid}-${k}`);
				filter.setAttribute('x', vertical ? '-10%' : '-100%');
				filter.setAttribute('y', vertical ? '-100%' : '-10%');
				filter.setAttribute('width', vertical ? '120%' : '300%');
				filter.setAttribute('height', vertical ? '300%' : '120%');
				filter.setAttribute('color-interpolation-filters', 'sRGB');
				const blur = document.createElementNS(SVG_NS, 'feGaussianBlur');
				const amount = (blurMax * Math.pow(k / BLUR_STEPS, 1.5)).toFixed(2);
				blur.setAttribute('stdDeviation', vertical ? `0 ${amount}` : `${amount} 0`);
				filter.appendChild(blur);
				filters.appendChild(filter);
			}
			document.body.appendChild(filters);
		};

		const setBlur = (cell: Cell, amount: number) => {
			if (!filters) return;
			const level = Math.round(BLUR_STEPS * Math.pow(Math.min(1, Math.max(0, amount) / blurMax), 1 / 1.5));
			if (level === cell.blurLevel) return;
			cell.blurLevel = level;
			const target = o.mode === 'slide' ? cell.inner : cell.glyph;
			target.style.filter = level ? `url(#shuffle-${uid}-${level})` : '';
		};

		// smoothed speed along the axis, for the motion blur
		const trackSpeed = (cell: Cell, value: number) => {
			const now = gsap.ticker.time;
			const dt = now - cell.lastTime;
			if (dt > 0) cell.speed = cell.speed * 0.35 + (Math.abs(value - cell.lastValue) / dt) * 0.65;
			cell.lastValue = value;
			cell.lastTime = now;
			return cell.speed;
		};

		const teardown = () => {
			timeline?.kill();
			timeline = null;
			running.forEach((each) => each.kill());
			running.clear();
			for (const cell of cells) cell.wrap.parentNode?.replaceChild(cell.glyph, cell.wrap);
			cells = [];
			try {
				split?.revert();
			} catch {
				// already reverted with the context
			}
			split = null;
			playing = false;
		};

		// for vertical slides the cell must fit the font's full height, or tall glyphs get clipped
		const verticalCell = (glyph: HTMLElement, lineBox: number, metrics: CanvasRenderingContext2D | null) => {
			const computed = getComputedStyle(glyph);
			const sample = `${glyph.textContent || 'M'}${o.charset}`;
			let fontHeight = 0;
			if (metrics) {
				metrics.font = [
					computed.fontStyle,
					computed.fontVariant,
					computed.fontWeight,
					computed.fontSize,
					computed.fontFamily
				].join(' ');
				const measured = metrics.measureText(sample);
				const height = measured.fontBoundingBoxAscent + measured.fontBoundingBoxDescent;
				if (Number.isFinite(height)) fontHeight = height;
			}
			if (!fontHeight) {
				const probe = glyph.cloneNode(true) as HTMLElement;
				probe.textContent = sample;
				Object.assign(probe.style, {
					position: 'absolute',
					visibility: 'hidden',
					pointerEvents: 'none',
					width: 'auto',
					height: 'auto',
					whiteSpace: 'nowrap',
					lineHeight: 'normal',
					fontFamily: computed.fontFamily,
					fontSize: computed.fontSize,
					fontStyle: computed.fontStyle,
					fontVariant: computed.fontVariant,
					fontWeight: computed.fontWeight,
					fontStretch: computed.fontStretch
				});
				document.body.appendChild(probe);
				fontHeight = probe.getBoundingClientRect().height;
				probe.remove();
			}
			const overflow = Math.max(0, Math.ceil(fontHeight - lineBox));
			const padTop = Math.floor(overflow / 2);
			return { height: lineBox + overflow, padTop, padBottom: overflow - padTop };
		};

		const build = () => {
			teardown();
			split = new SplitText(element, {
				type: 'chars',
				charsClass: 'shuffle-char',
				wordsClass: 'shuffle-word',
				linesClass: 'shuffle-line',
				smartWrap: true,
				reduceWhiteSpace: false
			});
			const strip = o.mode === 'slide';
			const tall = strip && vertical;
			const metrics = tall ? document.createElement('canvas').getContext('2d') : null;
			baseColor = getComputedStyle(element).color;

			for (const glyph of split.chars as HTMLElement[]) {
				const parent = glyph.parentElement;
				const { width: w, height: h } = glyph.getBoundingClientRect();
				if (!parent || !w) continue;
				const box = tall ? verticalCell(glyph, h, metrics) : { height: h, padTop: 0, padBottom: 0 };

				const wrap = document.createElement('span');
				Object.assign(wrap.style, {
					display: 'inline-block',
					overflow: strip ? 'hidden' : 'visible',
					width: `${w}px`,
					height: tall ? `${box.height}px` : 'auto',
					marginTop: tall ? `${-box.padTop}px` : '0',
					marginBottom: tall ? `${-box.padBottom}px` : '0',
					verticalAlign: 'bottom',
					perspective: o.mode === 'flip' ? `${Math.round(h * 3.2)}px` : ''
				});
				const inner = document.createElement('span');
				Object.assign(inner.style, {
					display: 'inline-block',
					whiteSpace: vertical ? 'normal' : 'nowrap',
					willChange: strip ? 'transform' : 'transform, opacity'
				});
				parent.insertBefore(wrap, glyph);
				wrap.appendChild(inner);
				Object.assign(glyph.style, {
					display: tall ? 'flex' : 'inline-block',
					alignItems: tall ? 'center' : '',
					justifyContent: tall ? 'center' : '',
					height: tall ? `${box.height}px` : '',
					lineHeight: tall ? `${h}px` : '',
					width: `${w}px`,
					textAlign: 'center'
				});
				inner.appendChild(glyph);
				if (o.colorFrom) wrap.style.color = o.colorFrom;

				cells.push({
					wrap,
					inner,
					glyph,
					text: glyph.textContent || '',
					w,
					h,
					size: vertical ? box.height : w,
					fillers: [],
					sequence: [],
					shown: -1,
					from: 0,
					to: 0,
					speed: 0,
					lastValue: 0,
					lastTime: 0,
					blurLevel: 0,
					busy: false,
					near: false,
					travel: 0
				});
			}
			if (cells.length) buildFilters(vertical ? cells[0].size : cells[0].h);
		};

		// slide: a strip of copies that scrolls past the clipping box
		const fillStrip = (cell: Cell, count: number) => {
			const head = cell.glyph.cloneNode(true) as HTMLElement;
			cell.fillers = Array.from({ length: count }, () => {
				const copy = cell.glyph.cloneNode(true) as HTMLElement;
				copy.textContent = pick(cell.text);
				if (o.accent) copy.style.color = o.accent;
				return copy;
			});
			cell.inner.replaceChildren(
				...(forward ? [cell.glyph, ...cell.fillers, head] : [head, ...cell.fillers, cell.glyph])
			);
			const span = (count + 1) * cell.size;
			cell.from = forward ? -span : 0;
			cell.to = forward ? 0 : -span;
			gsap.set(cell.inner, { x: 0, y: 0, [axis]: cell.from, force3D: true });
		};

		const fillSequence = (cell: Cell, count: number) => {
			cell.sequence = [cell.text, ...Array.from({ length: count }, () => pick(cell.text)), cell.text];
			cell.shown = -1;
		};

		const reroll = (cell: Cell) => {
			if (o.mode === 'slide') for (const copy of cell.fillers) copy.textContent = pick(cell.text);
			else for (let k = 1; k < cell.sequence.length - 1; k++) cell.sequence[k] = pick(cell.text);
		};

		const showGlyph = (cell: Cell, index: number) => {
			if (cell.shown === index) return;
			cell.shown = index;
			cell.glyph.textContent = cell.sequence[index];
			const scrambled = index > 0 && index < cell.sequence.length - 1;
			cell.glyph.style.color = o.accent && scrambled ? o.accent : '';
		};

		const renderFlip = (cell: Cell, t: number) => {
			const last = cell.sequence.length - 1;
			const nearest = Math.round(t);
			showGlyph(cell, Math.max(0, Math.min(last, nearest)));
			const angle = (t - nearest) * 180;
			const facing = Math.abs(Math.cos((angle * Math.PI) / 180));
			const turn = vertical === forward ? -angle : angle;
			gsap.set(cell.inner, {
				[vertical ? 'rotationX' : 'rotationY']: turn,
				z: Math.sin(Math.PI * Math.min(1, Math.max(0, t / last))) * cell.h * 0.22,
				opacity: 0.22 + 0.78 * Math.pow(facing, 1.5)
			});
		};

		const renderBlur = (cell: Cell, t: number) => {
			const last = cell.sequence.length - 1;
			const nearest = Math.round(t);
			const phase = Math.max(-0.5, Math.min(0.5, t - nearest));
			showGlyph(cell, Math.max(0, Math.min(last, nearest)));
			const speed = trackSpeed(cell, t);
			gsap.set(cell.inner, {
				[axis]: (forward ? 1 : -1) * phase * cell.size * 0.42,
				opacity: 0.5 + 0.5 * Math.pow(Math.cos(phase * Math.PI), 0.7)
			});
			setBlur(cell, speed * cell.size * 0.012);
		};

		const animateCell = (cell: Cell, count: number, length: number) => {
			const tl = gsap.timeline();
			const reset = (start: number) => () => {
				cell.speed = 0;
				cell.lastValue = start;
				cell.lastTime = gsap.ticker.time;
			};
			if (o.mode === 'slide') {
				fillStrip(cell, count);
				tl.fromTo(
					cell.inner,
					{ [axis]: cell.from },
					{
						[axis]: cell.to,
						duration: length,
						ease: o.ease,
						force3D: true,
						immediateRender: false,
						onStart: reset(cell.from),
						onUpdate: blurred
							? () => setBlur(cell, trackSpeed(cell, Number(gsap.getProperty(cell.inner, axis))) * 0.0065)
							: undefined,
						onComplete: () => setBlur(cell, 0)
					},
					0
				);
			} else {
				fillSequence(cell, count);
				const proxy = { t: 0 };
				const render = o.mode === 'flip' ? renderFlip : renderBlur;
				tl.fromTo(
					proxy,
					{ t: 0 },
					{
						t: count + 1,
						duration: length,
						ease: o.ease,
						immediateRender: false,
						onStart: reset(0),
						onUpdate: () => render(cell, proxy.t),
						onComplete: () => setBlur(cell, 0)
					},
					0
				);
			}
			if (o.colorFrom || o.colorTo) {
				tl.fromTo(
					cell.wrap,
					{ color: o.colorFrom || baseColor },
					{ color: o.colorTo || baseColor, duration: length, ease: o.ease, immediateRender: false },
					0
				);
			}
			return tl;
		};

		// back to a single plain glyph
		const settle = (cell: Cell) => {
			if (o.mode === 'slide') {
				cell.inner.replaceChildren(cell.glyph);
				cell.fillers = [];
			} else {
				cell.glyph.textContent = cell.text;
				cell.glyph.style.color = '';
				cell.shown = -1;
			}
			gsap.set(cell.inner, { clearProps: 'transform,opacity' });
			setBlur(cell, 0);
			cell.wrap.style.color = o.colorTo || '';
		};

		const startOffsets = () => {
			if (o.order === 'evenodd') {
				// odd characters first, then the even ones start before the odd ones finish
				const odd = Math.floor(cells.length / 2);
				const evenStart = odd ? (o.duration + Math.max(0, odd - 1) * o.stagger) * 0.7 : 0;
				return cells.map((_, i) =>
					i % 2 === 1 ? Math.floor(i / 2) * o.stagger : evenStart + (i / 2) * o.stagger
				);
			}
			if (o.order === 'center') {
				const spread = gsap.utils.distribute({ each: o.stagger, from: 'center' });
				return cells.map((cell, i) => spread(i, cell, cells));
			}
			if (o.order === 'sequence') return cells.map((_, i) => i * o.stagger);
			return cells.map(() => Math.random() * o.maxDelay);
		};

		const play = () => {
			if (!cells.length) return;
			playing = true;
			const offsets = startOffsets();
			const tl = gsap.timeline({
				repeat: o.loop ? -1 : 0,
				repeatDelay: o.loop ? o.loopDelay : 0,
				onRepeat: () => {
					cells.forEach(reroll);
					onShuffleComplete?.();
				},
				onComplete: () => {
					playing = false;
					if (o.loop) return;
					cells.forEach(settle);
					onShuffleComplete?.();
					armHover();
				}
			});
			cells.forEach((cell, i) => tl.add(animateCell(cell, o.rolls, o.duration), offsets[i]));
			timeline = tl;
		};

		// hoverRadius: shuffle one character, harder the closer the pointer
		const shuffleNear = (cell: Cell, strength: number) => {
			cell.busy = true;
			const tl = animateCell(
				cell,
				Math.max(1, Math.round(o.rolls * (0.35 + 0.65 * strength))),
				o.duration * (0.5 + 0.5 * strength)
			);
			tl.delay((1 - strength) * 0.08);
			tl.eventCallback('onComplete', () => {
				running.delete(tl);
				cell.busy = false;
				settle(cell);
			});
			running.add(tl);
		};

		const scan = () => {
			moveFrame = 0;
			if (playing || !cells.length) return;
			const moved = pointer.seen ? Math.hypot(pointer.x - pointer.lastX, pointer.y - pointer.lastY) : 0;
			pointer.lastX = pointer.x;
			pointer.lastY = pointer.y;
			pointer.seen = true;
			const box = element.getBoundingClientRect();
			const outside =
				pointer.x < box.left - o.radius ||
				pointer.x > box.right + o.radius ||
				pointer.y < box.top - o.radius ||
				pointer.y > box.bottom + o.radius;

			for (const cell of cells) {
				let distance = Infinity;
				if (!outside) {
					const rect = cell.wrap.getBoundingClientRect();
					distance = Math.hypot(pointer.x - (rect.left + rect.width / 2), pointer.y - (rect.top + rect.height / 2));
				}
				if (distance >= o.radius) {
					cell.near = false;
					cell.travel = 0;
					continue;
				}
				const reach = 1 - distance / o.radius;
				const strength = reach * reach * (3 - 2 * reach);
				const entered = !cell.near;
				cell.near = true;
				cell.travel += moved * (0.35 + strength);
				if (cell.busy || (!entered && cell.travel < cell.w * 1.4)) continue;
				cell.travel = 0;
				shuffleNear(cell, strength);
			}
		};

		const onPointerMove = (event: PointerEvent) => {
			pointer.x = event.clientX;
			pointer.y = event.clientY;
			if (!moveFrame) moveFrame = requestAnimationFrame(scan);
		};

		const removeHover = () => {
			unhover?.();
			unhover = null;
		};

		function armHover() {
			if (!o.hover) return;
			removeHover();
			if (local) {
				window.addEventListener('pointermove', onPointerMove, { passive: true });
				unhover = () => {
					window.removeEventListener('pointermove', onPointerMove);
					cancelAnimationFrame(moveFrame);
					moveFrame = 0;
				};
				return;
			}
			const onEnter = () => {
				if (playing) return;
				build();
				play();
			};
			element.addEventListener('mouseenter', onEnter);
			unhover = () => element.removeEventListener('mouseenter', onEnter);
		}

		const trigger = ScrollTrigger.create({
			trigger: element,
			start: o.start,
			once: o.once,
			onEnter: () => {
				build();
				play();
				armHover();
				ready = true;
			}
		});

		return () => {
			trigger.kill();
			removeHover();
			teardown();
			filters?.remove();
			filters = null;
			ready = false;
		};
	}
</script>

<svelte:element
	this={tag || 'p'}
	bind:this={node}
	class={['shuffle', className]}
	style:text-align={textAlign}
	style:color
	style:visibility={ready ? undefined : 'hidden'}
	{style}
></svelte:element>

<style>
	/* :where keeps these defaults below any class the consumer passes */
	:where(.shuffle) {
		display: inline-block;
		font-family: 'Press Start 2P', var(--nu-font-mono, ui-monospace, monospace);
		font-size: 4rem;
		line-height: 1;
		text-transform: uppercase;
		white-space: normal;
		overflow-wrap: break-word;
		will-change: transform;
	}
</style>
