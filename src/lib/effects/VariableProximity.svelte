<script module lang="ts">
	export type Falloff = 'linear' | 'exponential' | 'gaussian';

	// Roboto Flex, latin subset with the wght and wdth axes, served with the effects
	const fontUrl = '/effects/fonts/roboto-flex/latin-variable.woff2';
	let fontLoad: Promise<unknown> | undefined;
	function loadFont() {
		if (!fontLoad) {
			const face = new FontFace('Roboto Flex', `url(${fontUrl}) format('woff2')`, {
				weight: '100 1000',
				stretch: '25% 151%'
			});
			document.fonts.add(face);
			fontLoad = face.load().catch(() => {});
		}
		return fontLoad;
	}

	const gaussianEdge = Math.exp(-2);
	// idle wave: seconds per sweep and the strongest weight it reaches, 0 to 1
	const wavePeriod = 3.2;
	const wavePeak = 0.7;

	/** "'wght' 400, 'opsz' 9" to a map of axis to value. */
	const parseSettings = (settings: string) =>
		new Map(
			settings
				.split(',')
				.map((part) => part.trim())
				.filter(Boolean)
				.map((part) => {
					const [name, value] = part.split(/\s+/);
					return [name.replace(/['"]/g, ''), parseFloat(value)] as const;
				})
		);

	function strengthAt(distance: number, radius: number, falloff: Falloff) {
		if (distance >= radius) return 0;
		const near = 1 - distance / radius;
		if (falloff === 'exponential') return near * near;
		if (falloff === 'gaussian')
			return (Math.exp(-2 * (distance / radius) ** 2) - gaussianEdge) / (1 - gaussianEdge);
		return near;
	}
</script>

<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLSpanElement>, 'style' | 'class'> {
		label?: string;
		/** Font variation settings far from the pointer, e.g. "'wght' 400". */
		fromFontVariationSettings?: string;
		/** Font variation settings right under the pointer. */
		toFontVariationSettings?: string;
		/** Only react while the pointer is within radius of this element. */
		containerRef?: HTMLElement | null;
		/** Reach of the pointer, in px. */
		radius?: number;
		falloff?: Falloff;
		/** Seconds-ish lag as letters follow the pointer; 0 is instant. */
		smoothing?: number;
		fromColor?: string;
		toColor?: string;
		/** Scale of a letter right under the pointer. */
		scale?: number;
		/** Rise of a letter right under the pointer, in em. */
		lift?: number;
		/** A slow wave runs through the letters while the pointer is away. */
		idleWave?: boolean;
		/** A number is px. */
		fontSize?: number | string;
		class?: string;
		style?: string;
	}

	let {
		label = '',
		fromFontVariationSettings = "'wght' 400, 'opsz' 9",
		toFontVariationSettings = "'wght' 1000, 'opsz' 40",
		containerRef = null,
		radius = 50,
		falloff = 'linear',
		smoothing = 0.2,
		fromColor,
		toColor,
		scale = 1,
		lift = 0,
		idleWave = false,
		fontSize,
		class: className,
		style,
		...rest
	}: Props = $props();

	let root = $state<HTMLSpanElement>();
	/** Indexes of the words that start a new line, measured at the resting weight. */
	let lineStarts = $state<string | null>(null);
	const letters: (HTMLSpanElement | null)[] = [];
	const pointer = { x: 0, y: 0, active: false };
	const levels: number[] = [];
	const targets: number[] = [];

	const axes = $derived.by(() => {
		const to = parseSettings(toFontVariationSettings);
		return [...parseSettings(fromFontVariationSettings)].map(([axis, from]) => ({
			axis,
			from,
			to: to.get(axis) ?? from
		}));
	});

	const words = $derived.by(() => {
		let index = 0;
		return label.split(' ').map((word) => word.split('').map((char) => ({ char, index: index++ })));
	});

	const breaks = $derived(new Set(lineStarts ? lineStarts.split(',').map(Number) : []));

	// Lines are fixed with <br> at the resting weight, so heavier letters cannot reflow the text.
	$effect(() => {
		const node = root;
		const resting = fromFontVariationSettings;
		void label;
		void fontSize;
		if (!node) return;
		let frame = 0;
		let live = true;
		let lastWidth = -1;

		const measure = () => {
			frame = 0;
			if (!live) return;
			const wordEls = [...node.querySelectorAll<HTMLElement>('.word')];
			const brs = [...node.querySelectorAll<HTMLElement>('br')];
			const shown = letters.filter((letter): letter is HTMLSpanElement => !!letter);
			const saved = shown.map((letter) => letter.style.fontVariationSettings);
			const wrap = node.style.whiteSpace;
			node.style.whiteSpace = 'normal';
			brs.forEach((br) => (br.style.display = 'none'));
			shown.forEach((letter) => (letter.style.fontVariationSettings = resting));
			const starts: number[] = [];
			let lastTop: number | null = null;
			wordEls.forEach((word, i) => {
				const top = word.getBoundingClientRect().top;
				if (lastTop !== null && top > lastTop + 2) starts.push(i);
				lastTop = top;
			});
			shown.forEach((letter, i) => (letter.style.fontVariationSettings = saved[i]));
			brs.forEach((br) => (br.style.display = ''));
			node.style.whiteSpace = wrap;
			lineStarts = starts.join(',');
		};

		const queue = (entries?: ResizeObserverEntry[]) => {
			const width = entries?.[0]?.contentRect.width;
			if (width !== undefined) {
				if (Math.abs(width - lastWidth) < 1) return;
				lastWidth = width;
			}
			frame ||= requestAnimationFrame(measure);
		};

		measure();
		const observer = new ResizeObserver(queue);
		if (node.parentElement) observer.observe(node.parentElement);
		loadFont().then(() => queue());

		return () => {
			live = false;
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	});

	$effect(() => {
		const list = axes;
		const resting = fromFontVariationSettings;
		const area = containerRef;
		const reach = radius;
		const curve = falloff;
		const ease = smoothing;
		const restTint = fromColor;
		const nearTint = toColor;
		const growth = (Number(scale) || 1) - 1;
		const rise = Number(lift) || 0;
		const wave = idleWave;
		void [fontSize, label, lineStarts];

		const written: string[] = [];
		const painted: string[] = [];
		const moved: string[] = [];
		const anchors: { x: number; y: number }[] = [];
		const tinted = Boolean(restTint || nearTint);
		const transformed = growth !== 0 || rise !== 0;
		const waving = wave && !matchMedia('(prefers-reduced-motion: reduce)').matches;
		let frame = 0;
		let lastTime = 0;
		let dirty = true;
		let layoutDirty = true;
		let nearAny = false;
		let lastNear = -Infinity;
		/** 0 to 1: how much the idle wave shows. */
		let waveMix = 0;
		let span = 1;
		let visible = true;

		for (const letter of letters) {
			if (!letter) continue;
			if (!tinted) letter.style.color = '';
			if (!transformed) letter.style.transform = '';
		}

		const settingsAt = (level: number) =>
			list.map(({ axis, from, to }) => `'${axis}' ${from + (to - from) * level}`).join(', ');

		// letter centres relative to the text, for the wave
		const measureAnchors = () => {
			let left = Infinity;
			let top = Infinity;
			let right = -Infinity;
			letters.forEach((letter, i) => {
				if (!letter) return;
				const rect = letter.getBoundingClientRect();
				anchors[i] = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
				left = Math.min(left, rect.left);
				top = Math.min(top, rect.top);
				right = Math.max(right, rect.right);
			});
			for (const anchor of anchors) {
				anchor.x -= left;
				anchor.y -= top;
			}
			span = Math.max(220, (right - left) * 0.85);
		};

		const measure = () => {
			targets.length = letters.length;
			targets.fill(0);
			nearAny = false;
			if (!pointer.active) return;
			const bounds = area?.getBoundingClientRect();
			if (bounds) {
				const dx = Math.max(bounds.left - pointer.x, 0, pointer.x - bounds.right);
				const dy = Math.max(bounds.top - pointer.y, 0, pointer.y - bounds.bottom);
				if (dx * dx + dy * dy >= reach * reach) return;
			}
			letters.forEach((letter, i) => {
				if (!letter) return;
				const rect = letter.getBoundingClientRect();
				const distance = Math.hypot(
					pointer.x - (rect.left + rect.width / 2),
					pointer.y - (rect.top + rect.height / 2)
				);
				targets[i] = strengthAt(distance, reach, curve);
				if (targets[i] > 0) nearAny = true;
			});
		};

		const waveAt = (i: number, time: number) => {
			const anchor = anchors[i];
			if (!anchor) return 0;
			const phase = ((anchor.x + anchor.y * 0.6) / span - time / wavePeriod) * Math.PI * 2;
			return wavePeak * ((1 + Math.cos(phase)) / 2) ** 2.2;
		};

		const tick = (now: number) => {
			frame = 0;
			const delta = lastTime ? Math.min(now - lastTime, 64) : 16;
			lastTime = now;
			if (dirty) {
				measure();
				dirty = false;
			}
			if (waving && layoutDirty) {
				measureAnchors();
				layoutDirty = false;
			}

			// the wave fades in half a second after the pointer leaves
			if (nearAny) lastNear = now;
			const goal = waving && visible && !nearAny && now - lastNear > 500 ? 1 : 0;
			waveMix += (goal - waveMix) * (1 - Math.exp(-delta / 600));
			if (Math.abs(goal - waveMix) < 0.002) waveMix = goal;

			const step = ease > 0 ? 1 - Math.exp(-delta / (ease * 400)) : 1;
			const time = now / 1000;
			let settling = false;

			letters.forEach((letter, i) => {
				if (!letter) return;
				let target = targets[i] ?? 0;
				if (waveMix > 0) target = Math.max(target, waveMix * waveAt(i, time));
				let next = (levels[i] ?? 0) + (target - (levels[i] ?? 0)) * step;
				if (Math.abs(target - next) < 0.002) next = target;
				else settling = true;
				levels[i] = next;

				const settings = next === 0 ? resting : settingsAt(next);
				if (written[i] !== settings) letter.style.fontVariationSettings = written[i] = settings;

				if (tinted) {
					const paint =
						next === 0
							? restTint || ''
							: `color-mix(in oklab, ${restTint || 'currentColor'} ${((1 - next) * 100).toFixed(1)}%, ${nearTint || 'currentColor'})`;
					if (painted[i] !== paint) letter.style.color = painted[i] = paint;
				}
				if (transformed) {
					const shift =
						next === 0 ? '' : `translateY(${(-rise * next).toFixed(3)}em) scale(${(1 + growth * next).toFixed(3)})`;
					if (moved[i] !== shift) letter.style.transform = moved[i] = shift;
				}
			});

			if (settling || waveMix > 0 || (waving && visible && !nearAny)) frame = requestAnimationFrame(tick);
			else lastTime = 0;
		};

		const schedule = () => {
			dirty = true;
			frame ||= requestAnimationFrame(tick);
		};
		const relayout = () => {
			layoutDirty = true;
			schedule();
		};
		const follow = (x: number, y: number) => {
			Object.assign(pointer, { x, y, active: true });
			schedule();
		};
		const onMouseMove = (event: MouseEvent) => follow(event.clientX, event.clientY);
		const onTouchMove = (event: TouchEvent) => {
			const touch = event.touches[0];
			if (touch) follow(touch.clientX, touch.clientY);
		};
		const onLeave = () => {
			pointer.active = false;
			schedule();
		};

		const doc = document.documentElement;
		addEventListener('mousemove', onMouseMove, { passive: true });
		addEventListener('touchmove', onTouchMove, { passive: true });
		addEventListener('touchend', onLeave);
		addEventListener('touchcancel', onLeave);
		addEventListener('scroll', schedule, { capture: true, passive: true });
		addEventListener('resize', relayout);
		doc.addEventListener('mouseleave', onLeave);

		let observer: IntersectionObserver | undefined;
		if (waving && root) {
			observer = new IntersectionObserver((entries) => {
				visible = entries.some((entry) => entry.isIntersecting);
				schedule();
			});
			observer.observe(root);
			loadFont().then(relayout);
		}
		schedule();

		return () => {
			cancelAnimationFrame(frame);
			observer?.disconnect();
			removeEventListener('mousemove', onMouseMove);
			removeEventListener('touchmove', onTouchMove);
			removeEventListener('touchend', onLeave);
			removeEventListener('touchcancel', onLeave);
			removeEventListener('scroll', schedule, { capture: true });
			removeEventListener('resize', relayout);
			doc.removeEventListener('mouseleave', onLeave);
		};
	});
</script>

<span
	bind:this={root}
	class={['variable-proximity', className]}
	style:font-size={typeof fontSize === 'number' ? `${fontSize}px` : fontSize}
	style:white-space={lineStarts !== null ? 'nowrap' : undefined}
	{style}
	{...rest}
	>{#each words as word, w (w)}{#if breaks.has(w)}<br />{/if}<span class="word"
			>{#each word as item (item.index)}<span
					bind:this={letters[item.index]}
					class="letter"
					style:font-variation-settings={fromFontVariationSettings}
					style:color={fromColor || undefined}
					aria-hidden="true">{item.char}</span
				>{/each}{#if w < words.length - 1}<span class="space">&nbsp;</span>{/if}</span
		>{/each}<span class="sr-only">{label}</span></span
>

<style>
	.variable-proximity {
		display: inline;
		font-family: 'Roboto Flex', sans-serif;
	}
	.word,
	.space {
		display: inline-block;
	}
	.word {
		white-space: nowrap;
	}
	.letter {
		display: inline-block;
		transform-origin: 50% 80%;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
