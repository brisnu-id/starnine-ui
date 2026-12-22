<script module lang="ts">
	export type IdleMode = 'none' | 'wave' | 'pulse';

	interface Point {
		x: number;
		y: number;
	}

	interface Ripple extends Point {
		start: number;
	}

	const rippleLife = 1.3;
	const maxRipples = 6;
	const wavePeriod = 3.2;
	const pulsePeriod = 2.8;
	const pulseDepth = 0.42;

	const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
	const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
	const isFontFile = (url: string) => /\.(woff2?|ttf|otf)([?#]|$)/i.test(url);

	// one FontFace per family and file, shared by every instance
	const faces = new Map<string, Promise<unknown>>();
	function loadFont(family: string, url: string) {
		const key = `${family}|${url}`;
		if (!faces.has(key)) {
			const face = new FontFace(family, `url(${url})`, { weight: '100 1000', stretch: '25% 151%' });
			document.fonts.add(face);
			faces.set(key, face.load().catch(() => {}));
		}
		return faces.get(key)!;
	}

	/** Pressure a letter gets while nobody is pointing, at `position` 0 to 1 across the line. */
	function idlePressure(mode: IdleMode, position: number, clock: number, spread: number) {
		if (mode === 'wave') {
			const crest = 0.5 + 0.5 * Math.cos(Math.PI * 2 * (position / spread - clock / wavePeriod));
			return crest * crest;
		}
		if (mode === 'pulse') {
			// the middle breathes first, the ends follow
			const lag = Math.abs(position - 0.5) * 0.4;
			const breath = 0.5 - 0.5 * Math.cos(Math.PI * 2 * (clock / pulsePeriod - lag));
			return pulseDepth * breath * breath * (3 - 2 * breath);
		}
		return 0;
	}

	/** Pressure from expanding click rings that pass over a letter. */
	function ripplePressure(ripples: Ripple[], point: Point, now: number, span: number) {
		const band = Math.max(span * 0.14, 32);
		let total = 0;
		for (const ripple of ripples) {
			const age = (now - ripple.start) / 1000;
			if (age <= 0 || age >= rippleLife) continue;
			const offset = (distance(ripple, point) - age * span * 1.25) / band;
			if (offset <= -1 || offset >= 1) continue;
			const fade = 1 - age / rippleLife;
			const swell = (1 - offset * offset) ** 2 * fade * fade * Math.min(1, age / 0.06);
			total = 1 - (1 - total) * (1 - swell);
		}
		return total;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		text?: string;
		/** Needs a variable font with wght and wdth axes. */
		fontFamily?: string;
		/** A font file (woff2, woff, ttf, otf) registered as fontFamily, or a stylesheet that loads it. */
		fontUrl?: string;
		/** Let pressure widen letters. */
		width?: boolean;
		/** Let pressure thicken letters. */
		weight?: boolean;
		/** Let pressure slant letters (needs an ital axis). */
		italic?: boolean;
		/** Let pressure raise opacity. */
		alpha?: boolean;
		/** Spread the letters across the full width. */
		flex?: boolean;
		/** Draw an outline behind each letter. */
		stroke?: boolean;
		/** Stretch the text vertically to fill the height. */
		scale?: boolean;
		/** Reach of the pointer as a share of the text width. */
		radius?: number;
		/** How loosely the pressure follows the pointer, 0 to 1. */
		smoothing?: number;
		/** Motion while the pointer is away. */
		idle?: IdleMode;
		idleSpeed?: number;
		/** A press sends a wave of pressure through the letters. */
		clickRipple?: boolean;
		textColor?: string;
		/** Colour letters shift towards under pressure; empty keeps textColor. */
		pressureColor?: string;
		strokeColor?: string;
		/** In px. */
		strokeWidth?: number;
		class?: string;
		/** In px. */
		minFontSize?: number;
	}

	let {
		text = 'Tekanan',
		fontFamily = 'Roboto Flex',
		fontUrl = '/effects/fonts/roboto-flex/latin-variable.woff2',
		width = true,
		weight = true,
		italic = true,
		alpha = false,
		flex = true,
		stroke = false,
		scale = false,
		radius = 0.5,
		smoothing = 0.5,
		idle = 'none',
		idleSpeed = 1,
		clickRipple = true,
		textColor = 'currentColor',
		pressureColor = '',
		strokeColor = 'var(--nu-brand-500, #19b378)',
		strokeWidth = 3,
		class: className,
		minFontSize = 24
	}: Props = $props();

	let container = $state<HTMLDivElement>();
	let title = $state<HTMLHeadingElement>();
	let fontSize = $state(untrack(() => minFontSize));
	let scaleY = $state(1);
	const spans: (HTMLSpanElement | null)[] = [];
	const ripples: Ripple[] = [];
	// eased pointer chasing the real one
	const mouse: Point = { x: 0, y: 0 };
	const cursor = { x: 0, y: 0, seen: false };
	let wakeLoop: (() => void) | null = null;
	let visible = true;

	const chars = $derived(Array.from(text));
	const wake = () => wakeLoop?.();

	$effect(() => {
		if (isFontFile(fontUrl)) loadFont(fontFamily, fontUrl).then(wake);
	});

	// a sleeping loop picks up prop changes on its next frame
	$effect(() => {
		void [width, weight, italic, alpha, radius, smoothing, idle, idleSpeed, clickRipple, textColor, pressureColor];
		void [fontSize, scaleY, text, flex, fontFamily];
		untrack(wake);
	});

	$effect(() => {
		const node = container;
		if (!node) return;

		const track = (x: number, y: number) => {
			Object.assign(cursor, { x, y, seen: true });
			wake();
		};
		const onMouseMove = (event: MouseEvent) => track(event.clientX, event.clientY);
		const onTouch = (event: TouchEvent) => {
			const touch = event.touches[0];
			if (touch) track(touch.clientX, touch.clientY);
		};
		const onLeave = () => {
			cursor.seen = false;
			wake();
		};
		const onPress = (event: PointerEvent) => {
			if (!clickRipple || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
			ripples.push({ x: event.clientX, y: event.clientY, start: performance.now() });
			if (ripples.length > maxRipples) ripples.shift();
			wake();
		};

		addEventListener('mousemove', onMouseMove);
		addEventListener('touchstart', onTouch, { passive: true });
		addEventListener('touchmove', onTouch, { passive: true });
		addEventListener('touchend', onLeave);
		addEventListener('touchcancel', onLeave);
		addEventListener('scroll', wake, { passive: true, capture: true });
		document.documentElement.addEventListener('mouseleave', onLeave);
		document.fonts?.addEventListener('loadingdone', wake);
		node.addEventListener('pointerdown', onPress);

		// start from the middle, so the text is evenly pressed before the pointer arrives
		const box = node.getBoundingClientRect();
		mouse.x = cursor.x = box.left + box.width / 2;
		mouse.y = cursor.y = box.top + box.height / 2;

		const observer = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			if (visible) wake();
		});
		observer.observe(node);

		return () => {
			removeEventListener('mousemove', onMouseMove);
			removeEventListener('touchstart', onTouch);
			removeEventListener('touchmove', onTouch);
			removeEventListener('touchend', onLeave);
			removeEventListener('touchcancel', onLeave);
			removeEventListener('scroll', wake, { capture: true });
			document.documentElement.removeEventListener('mouseleave', onLeave);
			document.fonts?.removeEventListener('loadingdone', wake);
			node.removeEventListener('pointerdown', onPress);
			observer.disconnect();
		};
	});

	// fit the font size to the width, and optionally stretch to the height
	$effect(() => {
		const node = container;
		if (!node) return;
		const count = chars.length;
		const min = minFontSize;
		const fill = scale;
		const resize = () => {
			const box = node.getBoundingClientRect();
			fontSize = Math.max(count ? box.width / (count / 2) : min, min);
			scaleY = fill && box.height > 0 ? box.height / fontSize : 1;
		};
		resize();
		const observer = new ResizeObserver(resize);
		observer.observe(node);
		return () => observer.disconnect();
	});

	$effect(() => {
		const heading = title;
		const node = container;
		if (!heading || !node) return;

		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const applied: { span: HTMLSpanElement; key: string }[] = [];
		let frame = 0;
		let last = 0;
		let quiet = 0;
		let clock = 0;
		/** 0 to 1: how much the pointer, rather than the idle motion, drives the letters. */
		let engage = untrack(() => (idle === 'wave' || idle === 'pulse' ? 0 : 1));

		const tick = (now: number) => {
			frame = 0;
			const elapsed = last ? Math.min(now - last, 64) : 1000 / 60;
			last = now;

			const mode: IdleMode = idle !== 'none' && !motion.matches ? idle : 'none';
			const lag = 1000 * smoothing * smoothing;
			const follow = lag > 1 ? 1 - Math.exp(-elapsed / lag) : 1;
			mouse.x += (cursor.x - mouse.x) * follow;
			mouse.y += (cursor.y - mouse.y) * follow;

			let present = 1;
			if (mode !== 'none') {
				const box = node.getBoundingClientRect();
				const inside =
					cursor.x >= box.left && cursor.x <= box.right && cursor.y >= box.top && cursor.y <= box.bottom;
				present = cursor.seen && inside ? 1 : 0;
			}
			engage += (present - engage) * (1 - Math.exp(-elapsed / 320));
			if (Math.abs(present - engage) < 0.002) engage = present;
			const idling = mode !== 'none' && engage < 1;
			if (idling) clock += (elapsed / 1000) * idleSpeed;

			while (ripples.length && now - ripples[0].start > rippleLife * 1000) ripples.shift();

			const line = heading.getBoundingClientRect();
			const reach = Math.max(line.width * radius, 1);
			const spread = Math.max(radius * 2, 0.2);
			// read every position before writing any style
			const centers = spans.map((span) => {
				if (!span) return null;
				const rect = span.getBoundingClientRect();
				return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
			});

			let changed = false;
			spans.forEach((span, i) => {
				const center = centers[i];
				if (!span || !center) return;

				let pressure = clamp01(1 - distance(mouse, center) / reach);
				if (idling) {
					const resting = idlePressure(mode, (center.x - line.left) / Math.max(line.width, 1), clock, spread);
					pressure = resting + (pressure - resting) * engage;
				}
				if (ripples.length)
					pressure = 1 - (1 - pressure) * (1 - ripplePressure(ripples, center, now, line.width));

				const wdth = width ? Math.floor(5 + 200 * pressure) : 100;
				const wght = weight ? Math.floor(100 + 900 * pressure) : 400;
				const ital = italic ? pressure.toFixed(2) : '0';
				const opacity = alpha ? pressure.toFixed(2) : '';
				const tint = Math.round((1 - (1 - pressure) ** 2) * 100);
				const color = pressureColor ? `color-mix(in oklab, ${pressureColor} ${tint}%, ${textColor})` : '';
				const settings = `'wght' ${wght}, 'wdth' ${wdth}, 'ital' ${ital}`;
				const key = `${settings}|${opacity}|${color}`;
				if (applied[i]?.span === span && applied[i].key === key) return;
				span.style.fontVariationSettings = settings;
				span.style.opacity = opacity;
				span.style.color = color;
				applied[i] = { span, key };
				changed = true;
			});

			const moving = Math.abs(cursor.x - mouse.x) > 0.1 || Math.abs(cursor.y - mouse.y) > 0.1;
			const animating = moving || idling || engage !== present || ripples.length > 0;
			quiet = animating ? 0 : quiet + 1;
			// keep going for up to a second while letters still change, e.g. while a font loads
			if (animating || (changed && quiet < 60)) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		wakeLoop = () => {
			if (!frame && visible) frame = requestAnimationFrame(tick);
		};
		wake();

		return () => {
			cancelAnimationFrame(frame);
			wakeLoop = null;
		};
	});
</script>

<svelte:head>
	{#if !isFontFile(fontUrl)}
		<link rel="stylesheet" href={fontUrl} />
	{/if}
</svelte:head>

<div bind:this={container} class={['text-pressure', className]}>
	<h1
		bind:this={title}
		aria-label={text}
		class={['title', flex && 'flex', stroke && 'stroke']}
		style:font-family={fontFamily}
		style:font-size="{fontSize}px"
		style:transform="scale(1, {scaleY})"
		style:color={textColor}
		style:--tp-stroke-width="{strokeWidth}px"
		style:--tp-stroke-color={strokeColor}
	>
		{#each chars as char, i (i)}<span bind:this={spans[i]} class="char" data-char={char} aria-hidden="true"
				>{char}</span
			>{/each}
	</h1>
</div>

<style>
	.text-pressure {
		position: relative;
		width: 100%;
		height: 100%;
		background: transparent;
	}
	.title {
		margin: 0;
		width: 100%;
		text-transform: uppercase;
		text-align: center;
		white-space: nowrap;
		user-select: none;
		line-height: 1;
		font-weight: 100;
		transform-origin: center top;
	}
	.flex {
		display: flex;
		justify-content: space-between;
	}
	.char {
		display: inline-block;
	}
	.stroke .char {
		position: relative;
	}
	/* an outlined copy of the letter, behind it */
	.stroke .char::after {
		content: attr(data-char);
		position: absolute;
		left: 0;
		top: 0;
		z-index: -1;
		color: transparent;
		-webkit-text-stroke-width: var(--tp-stroke-width);
		-webkit-text-stroke-color: var(--tp-stroke-color);
	}
</style>
