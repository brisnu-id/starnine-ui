<script module lang="ts">
	export type ScrambledTextEffect = 'scramble' | 'lift' | 'blur' | 'magnify';

	interface Point {
		x: number;
		y: number;
		/** How strongly the effect holds this character, 0 to 1. */
		energy: number;
		dx: number;
		dy: number;
		shown: boolean;
	}

	/** A ring that spreads from a click, scrambling every character it passes. */
	interface Wave {
		x: number;
		y: number;
		age: number;
		radius: number;
		fade: number;
		reach: number;
		life: number;
		hit: Uint8Array;
	}

	// effects that move the characters, on top of scrambling them on click
	const physical = new Set<ScrambledTextEffect>(['lift', 'blur', 'magnify']);

	const falloff = (distance: number, radius: number) => {
		if (distance >= radius) return 0;
		const f = 1 - (distance / radius) ** 2;
		return f * f;
	};
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';
	import { SplitText } from 'gsap/SplitText';
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		/** Reach of the pointer, in px. */
		radius?: number;
		/** Longest scramble of one character, in seconds. */
		duration?: number;
		/** How often the characters change while scrambling, 0 to 1. */
		speed?: number;
		/** Characters to scramble through. */
		scrambleChars?: string;
		/** Colour of characters while scrambled; unchanged when empty. */
		scrambleColor?: string;
		/** Scramble near the pointer, or lift, blur or magnify the characters instead. */
		effect?: ScrambledTextEffect;
		/** Strength of lift, blur and magnify. */
		strength?: number;
		/** How long characters take to settle after the pointer moves on, in seconds. */
		trail?: number;
		/** A click sends a scrambling wave through the text. */
		clickBurst?: boolean;
		/** Decode the text when it scrolls into view. */
		intro?: boolean;
		fontFamily?: string;
		color?: string;
		class?: string;
		style?: string;
		children?: Snippet;
	}

	let {
		radius = 100,
		duration = 1.2,
		speed = 0.5,
		scrambleChars = '.:',
		scrambleColor = '',
		effect: mode = 'scramble',
		strength = 1,
		trail = 0.6,
		clickBurst = true,
		intro = true,
		fontFamily = '',
		color = '',
		class: className,
		style,
		children
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let target = $state<HTMLParagraphElement>();
	let reader = $state<HTMLSpanElement>();
	// the text of children, so the split is redone when it changes
	let textKey = $state<string | null>(null);
	let fontsReady = $state(false);
	let resetChars = () => {};

	$effect(() => {
		let live = true;
		const done = () => live && (fontsReady = true);
		if (!document.fonts || document.fonts.status === 'loaded') done();
		else document.fonts.ready.then(done, done);
		return () => (live = false);
	});

	$effect(() => {
		const node = reader;
		if (!node) return;
		const watcher = new MutationObserver(() => {
			const next = node.textContent ?? '';
			if (next !== untrack(() => textKey)) textKey = next;
		});
		watcher.observe(node, { childList: true, characterData: true, subtree: true });
		return () => watcher.disconnect();
	});

	$effect(() => {
		const box = root;
		const paragraph = target;
		const decode = intro;
		void textKey;
		if (!box || !paragraph || !fontsReady) return;
		return untrack(() => setup(box, paragraph, decode));
	});

	$effect(() => {
		void mode;
		untrack(() => resetChars());
	});

	function setup(box: HTMLDivElement, paragraph: HTMLParagraphElement, decode: boolean) {
		gsap.registerPlugin(SplitText, ScrambleTextPlugin);
		const split = SplitText.create(paragraph, { type: 'chars', smartWrap: true, aria: 'none' });
		const chars = split.chars as HTMLElement[];
		const originals = chars.map((char) => char.textContent ?? '');
		// an invisible copy keeps each character's width while the visible one scrambles
		const glyphs = chars.map((char, i) => {
			const sizer = document.createElement('span');
			const glyph = document.createElement('span');
			sizer.textContent = originals[i];
			sizer.style.visibility = 'hidden';
			glyph.textContent = originals[i];
			glyph.style.cssText =
				'position:absolute;top:0;left:50%;transform:translateX(-50%);white-space:pre';
			char.replaceChildren(sizer, glyph);
			return glyph;
		});
		const points: Point[] = chars.map(() => ({ x: 0, y: 0, energy: 0, dx: 0, dy: 0, shown: false }));
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const pointer = { x: 0, y: 0, sx: 0, sy: 0, inside: false };
		const waves: Wave[] = [];
		let measured = false;
		let fontPx = 16;
		let raf = 0;
		let last = 0;
		let moveFrame = 0;
		let opening: gsap.core.Timeline | undefined;
		let observer: IntersectionObserver | undefined;

		const scramble = (index: number, length: number, revealDelay = 0): gsap.TweenVars => {
			const glyph = glyphs[index];
			const tint = scrambleColor;
			return {
				overwrite: true,
				duration: length,
				ease: 'none',
				scrambleText: { text: originals[index], chars: scrambleChars, speed, revealDelay },
				onUpdate: () => {
					glyph.style.color = tint && glyph.textContent !== originals[index] ? tint : '';
				}
			};
		};

		if (decode && !reduce) {
			const timeline = gsap.timeline({ paused: true });
			glyphs.forEach((glyph, index) => {
				// left to right, with some randomness
				const reveal = 0.15 + duration * (0.75 * (index / glyphs.length) + 0.25 * Math.random());
				timeline.to(glyph, scramble(index, reveal + 0.1, reveal), 0);
			});
			timeline.time(0.001);
			observer = new IntersectionObserver(
				([entry]) => {
					if (!entry.isIntersecting) return;
					observer?.disconnect();
					timeline.play();
				},
				{ rootMargin: '0px 0px -10% 0px' }
			);
			observer.observe(box);
			opening = timeline;
		}

		const offsetOf = (el: HTMLElement): [number, number] => {
			let x = 0;
			let y = 0;
			for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null) {
				x += node.offsetLeft;
				y += node.offsetTop;
			}
			return [x, y];
		};

		const measure = () => {
			fontPx = parseFloat(getComputedStyle(paragraph).fontSize) || 16;
			const [rootX, rootY] = offsetOf(box);
			chars.forEach((char, i) => {
				const [x, y] = offsetOf(char);
				points[i].x = x - rootX + char.offsetWidth / 2;
				points[i].y = y - rootY + char.offsetHeight / 2;
			});
			measured = true;
		};

		// pointer position in the box's own px, even when it is scaled
		const toLocal = (event: PointerEvent): [number, number] => {
			const rect = box.getBoundingClientRect();
			const scaleX = (box.offsetWidth && rect.width / box.offsetWidth) || 1;
			const scaleY = (box.offsetHeight && rect.height / box.offsetHeight) || 1;
			return [(event.clientX - rect.left) / scaleX, (event.clientY - rect.top) / scaleY];
		};

		const clear = (i: number) => {
			const style = chars[i].style;
			style.transform = style.filter = style.opacity = style.zIndex = '';
			points[i].shown = false;
		};

		const paint = (i: number, effect: ScrambledTextEffect, amount: number) => {
			const p = points[i];
			const e = p.energy;
			if (e < 0.001) {
				if (p.shown) clear(i);
				return;
			}
			const style = chars[i].style;
			p.shown = true;
			if (effect === 'lift') {
				style.transform = `translate3d(0, ${(-e * fontPx * 0.75 * amount).toFixed(2)}px, 0)`;
			} else if (effect === 'blur') {
				style.filter = `blur(${(e * fontPx * 0.24 * amount).toFixed(2)}px)`;
				style.opacity = (1 - e * Math.min(0.7, 0.45 * amount)).toFixed(3);
				style.transform = `scale(${(1 + e * 0.15 * amount).toFixed(4)})`;
			} else {
				style.transform = `translate3d(${p.dx.toFixed(2)}px, ${p.dy.toFixed(2)}px, 0) scale(${(1 + e * 0.85 * amount).toFixed(4)})`;
				style.zIndex = `${Math.round(e * 10)}`;
			}
		};

		const tick = (now: number) => {
			raf = 0;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			if (!measured) measure();
			const effect = physical.has(mode) && !reduce ? mode : undefined;
			const amount = Math.max(0, strength);
			const reach = Math.max(1, radius);
			const width = Math.max(fontPx * 1.3, 16);
			const swell = effect === 'magnify' ? 0.55 : 1;
			const follow = 1 - Math.exp(-dt / 0.06);
			const attack = 1 - Math.exp(-dt / 0.08);
			const release = 1 - Math.exp(-dt / Math.max(0.04, trail / 3));
			pointer.sx += (pointer.x - pointer.sx) * follow;
			pointer.sy += (pointer.y - pointer.sy) * follow;

			for (const wave of waves) {
				wave.age += dt;
				const t = Math.min(1, wave.age / wave.life);
				wave.radius = wave.reach * (1 - (1 - t) * (1 - t));
				wave.fade = t < 0.75 ? 1 : 1 - ((t - 0.75) / 0.25) ** 2;
			}

			let busy =
				waves.length > 0 ||
				Math.abs(pointer.x - pointer.sx) + Math.abs(pointer.y - pointer.sy) > 0.2;
			for (let i = 0; i < chars.length; i += 1) {
				const p = points[i];
				let goal = 0;
				let tx = 0;
				let ty = 0;
				if (effect && pointer.inside) {
					const ax = p.x - pointer.sx;
					const ay = p.y - pointer.sy;
					goal = falloff(Math.hypot(ax, ay), reach);
					tx = ax * 0.5 * amount * goal;
					ty = ay * 0.5 * amount * goal;
				}
				for (const wave of waves) {
					const ax = p.x - wave.x;
					const ay = p.y - wave.y;
					const d = Math.hypot(ax, ay);
					const near = 1 - (0.6 * d) / wave.reach;
					if (!wave.hit[i] && d <= wave.radius) {
						wave.hit[i] = 1;
						gsap.to(glyphs[i], scramble(i, Math.max(0.2, duration * (0.2 + 0.5 * near))));
					}
					if (!effect) continue;
					// a gaussian band riding on the ring
					const band = swell * near * wave.fade * Math.exp(-(((d - wave.radius) / width) ** 2));
					if (band > goal) {
						const push = (fontPx * 0.6 * amount * band) / (d || 1);
						goal = band;
						tx = ax * push;
						ty = ay * push;
					}
				}
				const k = goal > p.energy ? attack : release;
				p.energy += (goal - p.energy) * k;
				if (Math.abs(goal - p.energy) > 0.0005) busy = true;
				if (effect === 'magnify') {
					p.dx += (tx - p.dx) * k;
					p.dy += (ty - p.dy) * k;
				}
				if (effect) paint(i, effect, amount);
				else if (p.shown) clear(i);
			}

			for (let j = waves.length - 1; j >= 0; j -= 1)
				if (waves[j].age >= waves[j].life) waves.splice(j, 1);

			if (busy) raf = requestAnimationFrame(tick);
			else last = 0;
		};

		const wake = () => {
			if (!raf) raf = requestAnimationFrame(tick);
		};

		const scrambleNearPointer = () => {
			moveFrame = 0;
			if (!measured) measure();
			glyphs.forEach((glyph, index) => {
				const p = points[index];
				const distance = Math.hypot(pointer.x - p.x, pointer.y - p.y);
				if (distance < radius) gsap.to(glyph, scramble(index, duration * (1 - distance / radius)));
			});
		};

		const onEnter = () => (measured = false);

		const onMove = (event: PointerEvent) => {
			const [x, y] = toLocal(event);
			pointer.x = x;
			pointer.y = y;
			if (!pointer.inside) {
				pointer.sx = x;
				pointer.sy = y;
				pointer.inside = true;
			}
			if (reduce) return;
			if (physical.has(mode)) wake();
			else if (!moveFrame) moveFrame = requestAnimationFrame(scrambleNearPointer);
		};

		const onLeave = () => {
			pointer.inside = false;
			wake();
		};

		const onDown = (event: PointerEvent) => {
			if (!clickBurst || reduce || (event.pointerType === 'mouse' && event.button !== 0)) return;
			if (!measured) measure();
			const [x, y] = toLocal(event);
			// far enough to pass every character
			let reach = 0;
			for (const p of points) reach = Math.max(reach, Math.hypot(p.x - x, p.y - y));
			reach += fontPx;
			if (waves.length > 3) waves.shift();
			waves.push({
				x,
				y,
				age: 0,
				radius: 0,
				fade: 1,
				reach,
				life: 0.45 + reach / 1100,
				hit: new Uint8Array(chars.length)
			});
			wake();
		};

		resetChars = () => {
			for (const p of points) p.energy = p.dx = p.dy = 0;
			chars.forEach((_, i) => clear(i));
		};

		const resize = new ResizeObserver(() => (measured = false));
		resize.observe(box);
		box.addEventListener('pointerenter', onEnter);
		box.addEventListener('pointermove', onMove);
		box.addEventListener('pointerleave', onLeave);
		box.addEventListener('pointerdown', onDown);

		return () => {
			box.removeEventListener('pointerenter', onEnter);
			box.removeEventListener('pointermove', onMove);
			box.removeEventListener('pointerleave', onLeave);
			box.removeEventListener('pointerdown', onDown);
			resize.disconnect();
			cancelAnimationFrame(raf);
			cancelAnimationFrame(moveFrame);
			observer?.disconnect();
			opening?.kill();
			gsap.killTweensOf(glyphs);
			resetChars = () => {};
			split.revert();
		};
	}
</script>

<div
	bind:this={root}
	class={['scrambled-text', className]}
	{style}
	style:color={color || undefined}
	style:font-family={fontFamily || undefined}
>
	<span bind:this={reader} class="sr-only">{@render children?.()}</span>
	{#key textKey}
		<p bind:this={target} aria-hidden="true">{@render children?.()}</p>
	{/key}
</div>

<style>
	.scrambled-text {
		max-width: 800px;
		font-family: var(--nu-font-mono, ui-monospace, monospace);
		font-size: clamp(14px, 4vw, 32px);
	}
	p {
		margin: 0;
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
