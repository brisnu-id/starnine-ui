<script module lang="ts">
	export type StrokeTextTrigger = 'mount' | 'hover' | 'scroll' | 'loop';
	export type StrokeTextFillMode = 'wipe' | 'fade' | 'none';
	export type StrokeTextWipeFrom = 'left' | 'right' | 'top' | 'bottom';
	export type StrokeTextStyle = 'solid' | 'dashed' | 'dotted';

	interface Box {
		x: number;
		y: number;
		width: number;
		height: number;
	}

	const shadowOpacity = 0.5;

	/** The wipe rectangle shut against its starting edge, and fully open. */
	function wipeFrames(box: Box, from: StrokeTextWipeFrom) {
		const end = { ...box };
		const start =
			from === 'right'
				? { ...end, x: box.x + box.width, width: 0 }
				: from === 'top'
					? { ...end, height: 0 }
					: from === 'bottom'
						? { ...end, y: box.y + box.height, height: 0 }
						: { ...end, width: 0 };
		return { start, end };
	}

	/** Dash array for the outline, or null for a solid line. */
	function dashPattern(style: StrokeTextStyle, dashLength: number, strokeWidth: number) {
		const width = Math.max(Number(strokeWidth) || 0, 0.1);
		const length = Math.max(Number(dashLength) || 0, 1);
		if (style === 'dotted') {
			const gap = Math.max(length, width * 1.8);
			return { array: `0 ${gap}`, period: gap };
		}
		if (style === 'dashed') {
			const on = Math.max(length - width, 0.5);
			const off = length * 0.6 + width;
			return { array: `${on} ${off}`, period: on + off };
		}
		return null;
	}
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import { untrack } from 'svelte';

	interface Props {
		text?: string;
		strokeColor?: string;
		fillColor?: string;
		strokeWidth?: number;
		/** Time to draw the outline, in seconds. */
		drawDuration?: number;
		/** Wait between the outline and the fill, in seconds. */
		fillDelay?: number;
		/** Seconds between letters. */
		stagger?: number;
		/** A GSAP ease name. */
		ease?: string;
		trigger?: StrokeTextTrigger;
		fillMode?: StrokeTextFillMode;
		wipeFrom?: StrokeTextWipeFrom;
		/** In px. */
		fontSize?: number;
		fontWeight?: number | string;
		fontFamily?: string;
		/** In px. */
		letterSpacing?: number;
		/** Draw the letters from the last one. */
		reverse?: boolean;
		strokeStyle?: StrokeTextStyle;
		/** Dash or dot spacing for dashed and dotted strokes. */
		dashLength?: number;
		/** Keep dashes crawling along the outline. */
		marching?: boolean;
		/** Redraw the outline on hover once the text is drawn. */
		hoverRedraw?: boolean;
		/** Lift the filled text with a soft drop shadow. */
		shadow?: boolean;
		/** Defaults to strokeColor. */
		shadowColor?: string;
		class?: string;
		style?: string;
	}

	let {
		text = 'Tarik Perhatian',
		strokeColor = '#19b378',
		fillColor = 'currentColor',
		strokeWidth = 1.4,
		drawDuration = 1.6,
		fillDelay = 0.2,
		stagger = 0.05,
		ease = 'power2.out',
		trigger = 'mount',
		fillMode = 'wipe',
		wipeFrom = 'left',
		fontSize = 128,
		fontWeight = 800,
		fontFamily = 'inherit',
		letterSpacing = -4,
		reverse = false,
		strokeStyle = 'solid',
		dashLength = 10,
		marching = false,
		hoverRedraw = false,
		shadow = false,
		shadowColor,
		class: className,
		style
	}: Props = $props();

	let root: HTMLSpanElement;
	let outline = $state<SVGTextElement>();
	let wipeRect = $state<SVGRectElement>();
	let drop = $state<SVGFEDropShadowElement>();
	let box = $state<Box | null>(null);

	const uid = $props.id();
	const id = `stroke-text-${uid}`;
	const characters = $derived(Array.from(String(text ?? '')));
	// long enough to hide any single glyph outline
	const dash = $derived(Math.max(fontSize * 7, 200));
	const pattern = $derived(dashPattern(strokeStyle, dashLength, strokeWidth));
	const lift = $derived(fontSize * 0.06);
	const castShadow = $derived(shadow && fillMode !== 'none');
	const font = $derived(
		`font-family:${fontFamily};font-size:${fontSize}px;font-weight:${fontWeight};letter-spacing:${letterSpacing}px`
	);
	const viewBox = $derived(
		box ? `${box.x} ${box.y} ${box.width} ${box.height}` : `0 ${-fontSize} 600 ${fontSize * 1.3}`
	);
	const wipeStart = $derived(box && wipeFrames(box, wipeFrom).start);
	// filters and masks need room around the text for the eroded and shadowed copies
	const region = $derived(
		box
			? {
					x: box.x - fontSize,
					y: box.y - fontSize,
					width: box.width + fontSize * 2,
					height: box.height + fontSize * 2
				}
			: {}
	);

	$effect(() => {
		void [characters, fontFamily, fontSize, fontWeight, letterSpacing, strokeWidth];
		const node = outline;
		if (!node) return;
		return untrack(() => {
			let cancelled = false;
			const measure = () => {
				if (cancelled) return;
				let bbox: DOMRect;
				try {
					bbox = node.getBBox();
				} catch {
					return;
				}
				if (!bbox.width) return;
				const pad = Math.max(Number(strokeWidth) || 1, fontSize * 0.1);
				const next = {
					x: bbox.x - pad,
					y: bbox.y - pad,
					width: bbox.width + pad * 2,
					height: bbox.height + pad * 2
				};
				const same =
					box && (['x', 'y', 'width', 'height'] as const).every((k) => Math.abs(box![k] - next[k]) < 0.5);
				if (!same) box = next;
			};
			measure();
			document.fonts?.ready.then(measure);
			const observer = new ResizeObserver(measure);
			observer.observe(root);
			return () => {
				cancelled = true;
				observer.disconnect();
			};
		});
	});

	$effect(() => {
		void [box, dash, drawDuration, fillDelay, stagger, ease, trigger, fillMode, wipeFrom, reverse];
		void [pattern, marching, hoverRedraw, castShadow, lift, fontSize, wipeRect, drop, outline];
		return untrack(play);
	});

	function play() {
		if (!box) return;
		gsap.registerPlugin(ScrollTrigger);
		const strokes = [...root.querySelectorAll<SVGTSpanElement>('[data-stroke-char]')];
		const fills = [...root.querySelectorAll<SVGTSpanElement>('[data-fill-char]')];
		if (!strokes.length) return;

		const filled = fillMode !== 'none';
		const wipe = filled && fillMode === 'wipe' ? wipeRect : undefined;
		const fillDuration = Math.max(0.4, drawDuration * 0.5);
		const each = reverse ? { each: stagger, from: 'end' as const } : stagger;
		const frames = wipeFrames(box, wipeFrom);
		const lifted = { dx: lift, dy: lift, 'flood-opacity': shadowOpacity };
		const grounded = { dx: 0, dy: 0, 'flood-opacity': 0 };
		const targets = [...strokes, ...fills, wipeRect, drop].filter(Boolean) as Element[];

		const toStart = () => {
			gsap.killTweensOf(targets);
			gsap.set(strokes, { strokeDasharray: dash, strokeDashoffset: dash, strokeOpacity: 1 });
			gsap.set(fills, { opacity: fillMode === 'wipe' ? 1 : 0 });
			if (wipeRect) gsap.set(wipeRect, { attr: frames.start });
			if (drop) gsap.set(drop, { attr: grounded });
		};
		const toEnd = () => {
			gsap.killTweensOf(targets);
			gsap.set(strokes, { strokeDasharray: dash, strokeDashoffset: 0, strokeOpacity: 1 });
			gsap.set(fills, { opacity: filled ? 1 : 0 });
			if (wipeRect) gsap.set(wipeRect, { attr: filled ? frames.end : frames.start });
			if (drop) gsap.set(drop, { attr: filled ? lifted : grounded });
		};

		if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
			toEnd();
			return () => gsap.killTweensOf(targets);
		}

		const build = () => {
			toStart();
			const loop = trigger === 'loop';
			const timeline = gsap.timeline({
				paused: true,
				repeat: loop ? -1 : 0,
				repeatDelay: loop ? 0.9 : 0,
				yoyo: loop,
				defaults: { overwrite: 'auto' }
			});
			const fillAt = drawDuration + fillDelay;
			timeline.to(strokes, { strokeDashoffset: 0, duration: drawDuration, ease, stagger: each }, 0);
			if (wipe) {
				timeline.to(wipe, { attr: frames.end, duration: fillDuration, ease: 'power2.inOut' }, fillAt);
			} else if (filled) {
				timeline.to(fills, { opacity: 1, duration: fillDuration, ease: 'power2.out', stagger: each }, fillAt);
			}
			if (drop && filled) {
				timeline.to(
					drop,
					{ attr: lifted, duration: fillDuration * 1.4, ease: 'power3.out' },
					fillAt + fillDuration * 0.3
				);
			}
			return timeline;
		};

		let timeline: gsap.core.Timeline | undefined;
		let redraw: gsap.core.Timeline | undefined;
		let scroll: ScrollTrigger | undefined;
		let onEnter: (() => void) | undefined;

		if (trigger === 'hover') {
			toEnd();
			onEnter = () => {
				timeline?.kill();
				timeline = build();
				timeline.play(0);
			};
		} else {
			timeline = build();
			if (trigger === 'scroll') {
				scroll = ScrollTrigger.create({
					trigger: root,
					start: 'top 82%',
					once: true,
					onEnter: () => timeline?.play(0)
				});
			} else {
				timeline.play(0);
			}
			if (hoverRedraw && trigger !== 'loop') {
				onEnter = () => {
					if (!timeline || timeline.progress() < 1 || redraw?.isActive()) return;
					redraw?.kill();
					redraw = gsap
						.timeline()
						.to(strokes, { strokeOpacity: 0, duration: 0.2, ease: 'power1.out' })
						.set(strokes, { strokeDashoffset: dash, strokeOpacity: 1 })
						.to(strokes, { strokeDashoffset: 0, duration: drawDuration * 0.8, ease, stagger: each });
				};
			}
		}
		if (onEnter) root.addEventListener('pointerenter', onEnter);

		const march =
			pattern && marching && outline
				? gsap.fromTo(
						outline,
						{ strokeDashoffset: 0 },
						{
							strokeDashoffset: -pattern.period,
							duration: pattern.period / (fontSize * 0.22),
							ease: 'none',
							repeat: -1
						}
					)
				: undefined;

		return () => {
			if (onEnter) root.removeEventListener('pointerenter', onEnter);
			scroll?.kill();
			timeline?.kill();
			redraw?.kill();
			march?.kill();
			gsap.killTweensOf(targets);
		};
	}
</script>

{#snippet outlineText()}
	<text
		bind:this={outline}
		class="letters"
		x="0"
		y="0"
		fill="none"
		stroke={strokeColor}
		stroke-width={strokeWidth}
		stroke-linejoin="round"
		stroke-linecap="round"
		stroke-dasharray={pattern?.array}
		mask={pattern ? `url(#${id}-reveal)` : undefined}
		style={font}
		>{#each characters as char, i (i)}<tspan data-stroke-char={pattern ? undefined : true}>{char}</tspan
			>{/each}</text
	>
{/snippet}

<span
	bind:this={root}
	class={['stroke-text', trigger === 'hover' && 'replay', className]}
	{style}
	role="img"
	aria-label={String(text ?? '')}
>
	<svg
		{viewBox}
		preserveAspectRatio="xMidYMid meet"
		aria-hidden="true"
		style:max-width="{box ? box.width : 600}px"
		style:visibility={box ? undefined : 'hidden'}
	>
		<defs>
			{#if fillMode === 'wipe' && wipeStart}
				<clipPath id="{id}-wipe" clipPathUnits="userSpaceOnUse">
					<rect bind:this={wipeRect} {...wipeStart} />
				</clipPath>
			{/if}

			{#if pattern}
				<!-- a dashed outline cannot be drawn on directly, so a solid stroke is drawn in a mask -->
				<filter id="{id}-erode" filterUnits="userSpaceOnUse" {...region}>
					<feMorphology operator="erode" radius={(Number(strokeWidth) || 1) / 2 + 0.75} />
				</filter>
				<mask id="{id}-reveal" maskUnits="userSpaceOnUse" {...region}>
					<text
						x="0"
						y="0"
						fill="none"
						stroke="#fff"
						stroke-width={(Number(strokeWidth) || 1) + 2}
						stroke-linejoin="round"
						stroke-linecap="round"
						style={font}
						>{#each characters as char, i (i)}<tspan data-stroke-char>{char}</tspan>{/each}</text
					>
					<text x="0" y="0" fill="#000" stroke="none" filter="url(#{id}-erode)" style={font}
						>{#each characters as char, i (i)}<tspan>{char}</tspan>{/each}</text
					>
				</mask>
			{/if}

			{#if castShadow}
				<filter
					id="{id}-shadow"
					filterUnits="userSpaceOnUse"
					color-interpolation-filters="sRGB"
					{...region}
				>
					<feDropShadow
						bind:this={drop}
						dx={lift}
						dy={lift}
						stdDeviation={fontSize * 0.016}
						flood-color={shadowColor || strokeColor}
						flood-opacity={shadowOpacity}
					/>
				</filter>
			{/if}
		</defs>

		{#if !pattern}
			{@render outlineText()}
		{/if}

		<g filter={castShadow ? `url(#${id}-shadow)` : undefined}>
			<text
				class="letters"
				x="0"
				y="0"
				fill={fillColor}
				stroke="none"
				style={font}
				clip-path={fillMode === 'wipe' && wipeStart ? `url(#${id}-wipe)` : undefined}
				>{#each characters as char, i (i)}<tspan data-fill-char>{char}</tspan>{/each}</text
			>
		</g>

		<!-- dashed outlines sit on top of the fill so the gaps stay visible -->
		{#if pattern}
			{@render outlineText()}
		{/if}
	</svg>
</span>

<style>
	.stroke-text {
		display: block;
		width: 100%;
		line-height: 0;
	}
	.replay {
		cursor: pointer;
	}
	svg {
		display: block;
		width: 100%;
		height: auto;
		margin-inline: auto;
		overflow: visible;
	}
	.letters {
		user-select: none;
	}
</style>
