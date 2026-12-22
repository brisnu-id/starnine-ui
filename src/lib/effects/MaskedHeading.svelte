<script module lang="ts">
	export type MaskedHeadingReveal = 'rise' | 'scale' | 'blur' | 'wipe' | 'fade' | 'none';
	export type MaskedHeadingTrigger = 'view' | 'mount' | 'hover';

	interface GlyphBox {
		x: number;
		/** Baseline. */
		y: number;
		w: number;
		cx: number;
		cy: number;
		/** Centre of the glyph's line, which the blur reveal spreads letters away from. */
		lc: number;
	}

	interface GlyphPose {
		/** Spread away from the line centre, as a share of the distance to it. */
		x: number;
		y: number;
		s: number;
	}

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

	// soft pool of light: a radial mask with a smootherstep falloff
	const spotMask = `radial-gradient(circle var(--mh-spot-r) at var(--mh-spot-x, 50%) var(--mh-spot-y, 50%), ${Array.from(
		{ length: 9 },
		(_, i) =>
			`rgb(0 0 0 / ${smootherstep(clamp((i / 8 - 0.1) / 0.9, 0, 1)).toFixed(3)}) ${(i * 12.5).toFixed(1)}%`
	).join(', ')})`;
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLElement> {
		text?: string;
		/** Element to render, e.g. 'h1' or 'h2'. */
		tag?: string;
		mediaType?: 'image' | 'video';
		/** Image or video shown through the letters. */
		src?: string;
		/** Frame shown while a video loads. */
		poster?: string;
		/** How much larger than the heading the media is drawn, so it has room to move. */
		fillScale?: number;
		/** How far the media pans against the pointer, in px. */
		parallax?: number;
		/** How far the media wanders on its own, in px. */
		drift?: number;
		/** Extra zoom while hovered, e.g. 0.06. */
		hoverZoom?: number;
		brightness?: number;
		saturation?: number;
		grayscale?: boolean;
		/** Colour blended over the media. */
		tint?: string;
		/** Dim the media except for a light that follows the pointer. */
		spotlight?: boolean;
		/** In px. */
		spotlightRadius?: number;
		/** Stroke every letter, visible before the media arrives. */
		outline?: boolean;
		/** Leave empty to follow the text colour. */
		outlineColor?: string;
		/** In px. */
		outlineWidth?: number;
		reveal?: MaskedHeadingReveal;
		/** In seconds. */
		duration?: number;
		/** Delay between words, in seconds; the scale reveal steps letters at about a third of it. */
		stagger?: number;
		trigger?: MaskedHeadingTrigger;
		align?: 'left' | 'center' | 'right';
		weight?: number;
		/** Letter spacing, in em. */
		tracking?: number;
		lineHeight?: number;
		/** Font size as a share of the heading's width. */
		textScale?: number;
	}

	let {
		text = 'Dirancang sampai ke detail',
		tag = 'h2',
		mediaType = 'image',
		src = '',
		poster = '',
		fillScale = 1.25,
		parallax = 26,
		drift = 18,
		hoverZoom = 0,
		brightness = 1,
		saturation = 1,
		grayscale = false,
		tint = '',
		spotlight = false,
		spotlightRadius = 160,
		outline = false,
		outlineColor = '',
		outlineWidth = 1,
		reveal = 'rise',
		duration = 1.1,
		stagger = 0.09,
		trigger = 'view',
		align = 'center',
		weight = 700,
		tracking = -0.03,
		lineHeight = 1.06,
		textScale = 0.115,
		class: className,
		style,
		...rest
	}: Props = $props();

	let root = $state<HTMLElement>();
	let measure = $state<HTMLSpanElement>();
	let layer = $state<HTMLSpanElement>();
	let clip = $state<HTMLSpanElement>();
	let media = $state<HTMLSpanElement>();
	let fontSize = $state('');
	const wordEls: (HTMLSpanElement | null)[] = [];
	const baseEls: (HTMLElement | null)[] = [];
	const glyphEls: (SVGTextElement | null)[] = [];
	const lineEls: (SVGTextElement | null)[] = [];

	let boxes: GlyphBox[] = [];
	let poses: GlyphPose[] = [];
	// pan target (tx, ty) and eased pan (x, y), hover zoom, pointer (px, py), eased spotlight (sx, sy)
	const pan = { x: 0, y: 0, tx: 0, ty: 0, zoom: 0, px: 0, py: 0, sx: 0, sy: 0, lit: false };
	const written = { transform: '', filter: '', spot: '' };
	let wake = () => {};

	const uid = $props.id();
	const clipId = `mh-${uid.replace(/[^\w-]/g, '')}`;
	const words = $derived(String(text).split(/\s+/).filter(Boolean));
	const glyphs = $derived(words.flatMap((word, w) => Array.from(word, (char) => ({ char, w }))));
	const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	function place() {
		if (!root || !media) return;
		const scale = fillScale * (1 + Math.max(0, pan.zoom));
		const maxX = Math.max(0, ((scale - 1) / 2) * root.clientWidth);
		const maxY = Math.max(0, ((scale - 1) / 2) * root.clientHeight);
		const x = clamp(pan.x, -maxX, maxX).toFixed(2);
		const y = clamp(pan.y, -maxY, maxY).toFixed(2);
		const transform = `translate3d(${x}px, ${y}px, 0) scale(${scale.toFixed(4)})`;
		const filter = `brightness(${brightness}) saturate(${saturation})${grayscale ? ' grayscale(1)' : ''}`;
		if (written.transform !== transform) media.style.transform = written.transform = transform;
		if (written.filter !== filter) media.style.filter = written.filter = filter;

		const spot = `${pan.sx.toFixed(1)}px ${pan.sy.toFixed(1)}px`;
		if (clip && spotlight && written.spot !== spot) {
			written.spot = spot;
			clip.style.setProperty('--mh-spot-x', `${pan.sx.toFixed(1)}px`);
			clip.style.setProperty('--mh-spot-y', `${pan.sy.toFixed(1)}px`);
		}
	}

	function drawGlyphs() {
		glyphEls.forEach((glyph, i) => {
			if (!glyph) return;
			const box = boxes[i];
			const pose = poses[i];
			if (!box || !pose || (pose.x === 0 && pose.y === 0 && pose.s === 1)) {
				glyph.removeAttribute('transform');
				return;
			}
			// scale about the glyph's centre, spread along its line
			const s = Math.max(pose.s, 0.0001);
			const tx = box.cx * (1 - s) + pose.x * (box.cx - box.lc);
			const ty = box.cy * (1 - s) + pose.y;
			glyph.setAttribute('transform', `translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})`);
		});
	}

	/** Sizes the heading and copies each letter's position from the HTML text onto the SVG clip. */
	function sync() {
		if (!root || !measure) return;
		fontSize = `${clamp(root.clientWidth * textScale, 20, 200).toFixed(1)}px`;
		root.style.fontSize = fontSize;

		const font = getComputedStyle(measure);
		const fontPx = parseFloat(font.fontSize) || 48;
		// undo any CSS scale on an ancestor
		const ratio = root.offsetWidth ? root.getBoundingClientRect().width / root.offsetWidth || 1 : 1;
		const range = document.createRange();
		const next: GlyphBox[] = [];
		let index = 0;

		wordEls.forEach((word, w) => {
			const base = baseEls[w];
			const node = word?.firstChild;
			if (!word || !base || !(node instanceof Text)) {
				index += Array.from(word?.textContent ?? '').length;
				return;
			}
			const left = word.getBoundingClientRect().left;
			let offset = 0;
			for (const char of node.data) {
				range.setStart(node, offset);
				range.setEnd(node, (offset += char.length));
				const rect = range.getBoundingClientRect();
				const x = word.offsetLeft + (rect.left - left) / ratio;
				const width = rect.width / ratio;
				const y = base.offsetTop;
				next[index++] = { x, y, w: width, cx: x + width / 2, cy: y - fontPx * 0.36, lc: 0 };
			}
		});

		const lines = new Map<number, { left: number; right: number }>();
		for (const box of next) {
			if (!box) continue;
			const line = lines.get(box.y) ?? { left: Infinity, right: -Infinity };
			line.left = Math.min(line.left, box.x);
			line.right = Math.max(line.right, box.x + box.w);
			lines.set(box.y, line);
		}
		for (const box of next) {
			const line = box && lines.get(box.y);
			if (line) box.lc = (line.left + line.right) / 2;
		}
		boxes = next;

		next.forEach((box, i) => {
			for (const node of [glyphEls[i], lineEls[i]]) {
				if (!node || !box) continue;
				node.setAttribute('x', box.x.toFixed(2));
				node.setAttribute('y', String(box.y));
				Object.assign(node.style, {
					fontFamily: font.fontFamily,
					fontSize: font.fontSize,
					fontWeight: font.fontWeight,
					fontStyle: font.fontStyle,
					letterSpacing: font.letterSpacing
				});
			}
		});
		drawGlyphs();
		place();
	}

	$effect(() => {
		void [words, tag, align, weight, tracking, lineHeight, textScale, outline, root, measure];
		untrack(sync);
	});

	function entrance(
		el: HTMLElement,
		veil: HTMLSpanElement,
		wordOf: number[],
		mode: MaskedHeadingReveal,
		when: MaskedHeadingTrigger,
		length: number,
		gap: number
	) {
		const local: GlyphPose[] = wordOf.map(() => ({ x: 0, y: 0, s: 1 }));
		poses = local;
		if (!local.length) return;

		const em = () => parseFloat(getComputedStyle(el).fontSize) || 48;
		const showVeil = () => {
			gsap.set(veil, { opacity: 1, scale: 1 });
			veil.style.clipPath = '';
			veil.style.filter = '';
		};
		const settle = () => {
			for (const pose of local) Object.assign(pose, { x: 0, y: 0, s: 1 });
			drawGlyphs();
			showVeil();
		};
		// the first frame of each reveal, held until the heading scrolls into view
		const hide = () => {
			const size = em();
			if (mode === 'rise') for (const pose of local) pose.y = size * 1.15;
			else if (mode === 'scale') for (const pose of local) Object.assign(pose, { y: size * 0.1, s: 0 });
			else if (mode === 'blur') {
				for (const pose of local) pose.x = 0.22;
				gsap.set(veil, { opacity: 0 });
				veil.style.filter = `blur(${(size * 0.3).toFixed(2)}px)`;
			} else if (mode === 'wipe') veil.style.clipPath = 'inset(0% 100% 0% 0%)';
			else if (mode === 'fade') gsap.set(veil, { opacity: 0, scale: 1.08 });
			drawGlyphs();
		};

		if (mode === 'none' || reduceMotion()) {
			settle();
			return;
		}

		let tween: gsap.core.Animation | undefined;
		const play = () => {
			tween?.kill();
			const size = em();
			const glyphTween = { overwrite: 'auto' as const, onUpdate: drawGlyphs };
			if (mode === 'rise') {
				showVeil();
				tween = gsap.fromTo(
					local,
					{ x: 0, y: size * 1.15, s: 1 },
					{ ...glyphTween, y: 0, duration: length, ease: 'power4.out', stagger: (i: number) => wordOf[i] * gap }
				);
			} else if (mode === 'scale') {
				showVeil();
				tween = gsap.fromTo(
					local,
					{ x: 0, y: size * 0.1, s: 0 },
					{ ...glyphTween, y: 0, s: 1, duration: length, ease: 'expo.out', stagger: (i: number) => i * gap * 0.35 }
				);
			} else if (mode === 'blur') {
				const focus = { blur: size * 0.3, opacity: 0 };
				gsap.set(veil, { scale: 1, opacity: 0 });
				veil.style.clipPath = '';
				veil.style.filter = `blur(${focus.blur.toFixed(2)}px)`;
				tween = gsap
					.timeline({ onUpdate: drawGlyphs })
					.fromTo(local, { x: 0.22, y: 0, s: 1 }, { x: 0, duration: length * 1.2, ease: 'expo.out' }, 0)
					.to(
						focus,
						{
							blur: 0,
							opacity: 1,
							duration: length * 1.2,
							ease: 'power2.out',
							onUpdate: () => {
								veil.style.filter = focus.blur > 0.05 ? `blur(${focus.blur.toFixed(2)}px)` : '';
								veil.style.opacity = focus.opacity.toFixed(3);
							}
						},
						0
					);
			} else if (mode === 'wipe') {
				settle();
				const edge = { right: 100 };
				veil.style.clipPath = 'inset(0% 100% 0% 0%)';
				tween = gsap.to(edge, {
					right: 0,
					duration: length,
					ease: 'power3.inOut',
					overwrite: 'auto',
					onUpdate: () => (veil.style.clipPath = `inset(0% ${edge.right}% 0% 0%)`)
				});
			} else {
				settle();
				tween = gsap.fromTo(
					veil,
					{ opacity: 0, scale: 1.08 },
					{ opacity: 1, scale: 1, duration: length, ease: 'power3.out', overwrite: 'auto' }
				);
			}
			drawGlyphs();
		};

		if (when === 'hover') {
			settle();
			el.addEventListener('pointerenter', play);
			return () => {
				el.removeEventListener('pointerenter', play);
				tween?.kill();
			};
		}
		if (when === 'view') {
			settle();
			hide();
			const observer = new IntersectionObserver(
				(entries) => {
					if (!entries.some((entry) => entry.isIntersecting)) return;
					play();
					observer.disconnect();
				},
				{ threshold: 0.25 }
			);
			observer.observe(el);
			return () => {
				observer.disconnect();
				tween?.kill();
			};
		}
		play();
		return () => tween?.kill();
	}

	$effect(() => {
		const args = [glyphs.map((glyph) => glyph.w), reveal, trigger, duration, stagger] as const;
		const el = root;
		const veil = layer;
		if (!el || !veil) return;
		return untrack(() => entrance(el, veil, ...args));
	});

	// the media drifts, follows the pointer and carries the spotlight; it sleeps when idle or off screen
	$effect(() => {
		const el = root;
		if (!el) return;
		return untrack(() => {
			const motion = matchMedia('(prefers-reduced-motion: reduce)');
			let alive = true;
			let resized = false;
			let frame = 0;
			let last = 0;
			let clock = 0;
			let visible = true;
			let hovering = false;

			const step = (now: number) => {
				frame = 0;
				if (resized) {
					resized = false;
					sync();
				}
				const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
				last = now;
				const still = motion.matches;

				if (still) Object.assign(pan, { x: 0, y: 0, zoom: 0 });
				else {
					clock += dt;
					const ease = 1 - Math.exp(-dt / 0.18);
					pan.x += (pan.tx + Math.sin(clock * 0.21) * drift - pan.x) * ease;
					pan.y += (pan.ty + Math.cos(clock * 0.17) * drift * 0.6 - pan.y) * ease;
					pan.zoom += ((hovering ? hoverZoom : 0) - pan.zoom) * (1 - Math.exp(-dt / 0.35));
				}

				if (spotlight) {
					let gx = el.clientWidth / 2;
					let gy = el.clientHeight / 2;
					if (hovering) [gx, gy] = [pan.px, pan.py];
					else if (!still) {
						// no pointer: the light wanders across the letters
						gx = el.clientWidth * (0.5 + 0.36 * Math.sin(clock * 0.37));
						gy = el.clientHeight * (0.5 + 0.22 * Math.sin(clock * 0.61 + 0.9));
					}
					const follow = 1 - Math.exp(-dt / (hovering ? 0.12 : 0.6));
					const jump = !pan.lit || still;
					pan.sx += (gx - pan.sx) * (jump ? 1 : follow);
					pan.sy += (gy - pan.sy) * (jump ? 1 : follow);
					pan.lit = true;
				} else pan.lit = false;

				place();
				if (visible && !still && alive) frame = requestAnimationFrame(step);
			};

			const start = () => {
				if (frame || !alive) return;
				last = 0;
				frame = requestAnimationFrame(step);
			};
			wake = start;

			const onMove = (event: PointerEvent) => {
				const rect = el.getBoundingClientRect();
				const nx = (event.clientX - rect.left) / (rect.width || 1);
				const ny = (event.clientY - rect.top) / (rect.height || 1);
				pan.tx = clamp(nx * 2 - 1, -1, 1) * -Math.max(0, parallax);
				pan.ty = clamp(ny * 2 - 1, -1, 1) * -Math.max(0, parallax);
				pan.px = nx * el.clientWidth;
				pan.py = ny * el.clientHeight;
				if (spotlight) start();
			};
			const onEnter = (event: PointerEvent) => {
				hovering = event.pointerType !== 'touch';
				onMove(event);
				start();
			};
			const onLeave = () => {
				hovering = false;
				pan.tx = pan.ty = 0;
				start();
			};

			const resize = new ResizeObserver(() => {
				resized = true;
				start();
			});
			resize.observe(el);
			const view = new IntersectionObserver(([entry]) => {
				visible = entry.isIntersecting;
				if (visible) start();
			});
			view.observe(el);
			document.fonts?.ready.then(() => alive && sync()).catch(() => {});
			el.addEventListener('pointermove', onMove);
			el.addEventListener('pointerenter', onEnter);
			el.addEventListener('pointerleave', onLeave);
			start();

			return () => {
				alive = false;
				cancelAnimationFrame(frame);
				wake = () => {};
				resize.disconnect();
				view.disconnect();
				el.removeEventListener('pointermove', onMove);
				el.removeEventListener('pointerenter', onEnter);
				el.removeEventListener('pointerleave', onLeave);
			};
		});
	});

	// a sleeping loop picks up prop changes on its next frame
	$effect(() => {
		void [fillScale, parallax, drift, hoverZoom, brightness, saturation, grayscale, spotlight, spotlightRadius];
		untrack(() => wake());
	});

	$effect(() => {
		void [mediaType, src];
		const video = media?.querySelector('video');
		if (video && reduceMotion()) video.pause();
	});
</script>

<svelte:element
	this={tag}
	bind:this={root}
	class={['masked-heading', className]}
	style:text-align={align}
	style:font-weight={weight}
	style:letter-spacing="{tracking}em"
	style:line-height={lineHeight}
	style:font-size={fontSize || undefined}
	{style}
	{...rest}
>
	<!-- the real text, invisible: it sets the layout and is what assistive tech reads -->
	<span bind:this={measure} class="measure">
		{#each words as word, i (`${word}-${i}`)}
			<span bind:this={wordEls[i]} class="word">{word}<i bind:this={baseEls[i]} class="baseline"></i></span>
		{/each}
	</span>

	<svg class="defs" aria-hidden="true" focusable="false">
		<defs>
			<clipPath id={clipId} clipPathUnits="userSpaceOnUse">
				{#each glyphs as glyph, i (i)}
					<text bind:this={glyphEls[i]}>{glyph.char}</text>
				{/each}
			</clipPath>
		</defs>
	</svg>

	<span bind:this={layer} class="fill">
		<span
			bind:this={clip}
			class="fill"
			style:clip-path="url(#{clipId})"
			style:--mh-spot-r="{Math.max(1, spotlightRadius)}px"
		>
			<span bind:this={media} class="fill media">
				{#if mediaType === 'video'}
					<video src={src || undefined} poster={poster || undefined} autoplay muted loop playsinline
					></video>
				{:else}
					<img src={src || undefined} alt="" draggable="false" />
				{/if}
			</span>
			{#if tint}
				<span class="fill tint" style:background={tint}></span>
			{/if}
			{#if spotlight}
				<span class="fill spot desaturate" style:mask-image={spotMask}></span>
				<span class="fill spot dim" style:mask-image={spotMask}></span>
			{/if}
		</span>
	</span>

	{#if outline}
		<svg
			class="outline"
			aria-hidden="true"
			focusable="false"
			style:stroke={outlineColor || 'currentColor'}
			style:stroke-width={Math.max(0, outlineWidth)}
		>
			{#each glyphs as glyph, i (i)}
				<text bind:this={lineEls[i]}>{glyph.char}</text>
			{/each}
		</svg>
	{/if}
</svelte:element>

<style>
	.masked-heading {
		position: relative;
		width: 100%;
		margin: 0;
		padding: 0;
		-webkit-font-smoothing: antialiased;
		-moz-osx-font-smoothing: grayscale;
		text-wrap: balance;
	}
	.measure {
		color: transparent;
	}
	.word {
		display: inline-block;
		white-space: pre;
	}
	.word:not(:last-child)::after {
		content: ' ';
	}
	.baseline {
		display: inline-block;
		width: 0;
		height: 0;
	}
	.defs {
		position: absolute;
		width: 0;
		height: 0;
		overflow: hidden;
	}
	.fill {
		position: absolute;
		inset: 0;
		display: block;
		pointer-events: none;
	}
	.media {
		background: color-mix(in srgb, currentColor 10%, transparent);
		will-change: transform, filter;
	}
	.media video,
	.media img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		user-select: none;
	}
	.tint {
		mix-blend-mode: color;
	}
	.desaturate {
		background: #808080;
		mix-blend-mode: saturation;
	}
	.dim {
		background: #000;
		opacity: 0.55;
	}
	.outline {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
		fill: none;
		stroke-linejoin: round;
	}
</style>
