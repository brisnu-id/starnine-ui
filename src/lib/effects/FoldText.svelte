<script module lang="ts">
	export type SplitBy = 'char' | 'word' | 'line';
	export type Hinge = 'top' | 'bottom' | 'left' | 'right';
	export type Trigger = 'mount' | 'hover' | 'scroll' | 'loop';
	export type StaggerFrom = 'start' | 'center' | 'end' | 'edges' | 'random';
	export type FoldStyle = 'paper' | 'blinds' | 'flip';
	type Axis = 'rotateX' | 'rotateY';

	interface Piece {
		element: HTMLElement;
		/** The piece itself, or its two slats in the blinds style. */
		parts: HTMLElement[];
		/** Unfold progress, 0 to 1. */
		t: number;
		/** Fold-back progress in the loop, 0 to 1. */
		f: number;
		/** Current refold under the pointer, 0 to 1. */
		r: number;
		/** Refold the pointer asks for. */
		aim: number;
	}

	type Chunk = { type: 'piece'; key: string; content: string; line: boolean };
	type Item =
		| Chunk
		| { type: 'br'; key: string }
		| { type: 'space'; key: string; text: string }
		| { type: 'word'; key: string; pieces: Chunk[] };

	// angle is the direction of the crease shading, from the hinge outwards
	const hinges: Record<Hinge, { origin: string; axis: Axis; sign: number; angle: string }> = {
		top: { origin: '50% 0%', axis: 'rotateX', sign: -1, angle: '180deg' },
		bottom: { origin: '50% 100%', axis: 'rotateX', sign: 1, angle: '0deg' },
		left: { origin: '0% 50%', axis: 'rotateY', sign: 1, angle: '90deg' },
		right: { origin: '100% 50%', axis: 'rotateY', sign: -1, angle: '270deg' }
	};

	// blinds: each piece folds as two half slats
	const slats: Record<Axis, { origins: string[]; clips: string[] }> = {
		rotateX: {
			origins: ['50% 25%', '50% 75%'],
			clips: ['inset(-40% -20% 50% -20%)', 'inset(50% -20% -40% -20%)']
		},
		rotateY: {
			origins: ['25% 50%', '75% 50%'],
			clips: ['inset(-40% 50% -40% -20%)', 'inset(-40% -20% -40% 50%)']
		}
	};

	const styles: FoldStyle[] = ['paper', 'blinds', 'flip'];
	// share of a piece's time the second slat waits
	const slatDelay = 0.24;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function split(text: string, by: SplitBy): Item[] {
		const chunk = (content: string, key: string, line = false): Chunk => ({
			type: 'piece',
			key,
			content,
			line
		});
		if (by === 'line') return text.split('\n').map((line, i) => chunk(line || ' ', `line-${i}`, true));

		return text.split(/(\s+)/).flatMap((part, i): Item[] => {
			if (!part) return [];
			if (/^\s+$/.test(part)) {
				return part.split('\n').flatMap((spaces, line): Item[] => [
					...(line > 0 ? [{ type: 'br' as const, key: `br-${i}-${line}` }] : []),
					...(spaces ? [{ type: 'space' as const, key: `space-${i}-${line}`, text: spaces }] : [])
				]);
			}
			if (by === 'word') return [chunk(part, `word-${i}`)];
			return [
				{
					type: 'word',
					key: `word-${i}`,
					pieces: Array.from(part).map((char, c) => chunk(char, `char-${i}-${c}`))
				}
			];
		});
	}
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import { untrack } from 'svelte';

	interface Props {
		text?: string;
		splitBy?: SplitBy;
		/** Edge each piece folds around. */
		hinge?: Hinge;
		foldStyle?: FoldStyle;
		/** Unfold time of one piece, in seconds. */
		duration?: number;
		/** Seconds between pieces. */
		stagger?: number;
		staggerFrom?: StaggerFrom;
		/** Starting fold, in degrees, 0 to 180. */
		foldAngle?: number;
		/** A GSAP ease name. */
		ease?: string;
		/** In px. */
		perspective?: number;
		/** Darkness of the crease while folded, 0 to 1. */
		creaseShading?: number;
		trigger?: Trigger;
		/** Pause before folding back up in the loop, in seconds. */
		loopDelay?: number;
		/** Fold pieces near the pointer back a little. */
		hoverRefold?: boolean;
		/** Reach of the refold around the pointer, in px. */
		refoldRadius?: number;
		/** Deepest refold, in degrees. */
		refoldAngle?: number;
		/** A number is in px. */
		fontSize?: string | number;
		fontWeight?: string | number;
		color?: string;
		class?: string;
		style?: string;
	}

	let {
		text = 'Desain terbuka',
		splitBy = 'char',
		hinge = 'top',
		foldStyle = 'paper',
		duration = 0.65,
		stagger = 0.045,
		staggerFrom = 'start',
		foldAngle = 92,
		ease = 'power3.out',
		perspective = 700,
		creaseShading = 0.55,
		trigger = 'mount',
		loopDelay = 1.4,
		hoverRefold = false,
		refoldRadius = 140,
		refoldAngle = 45,
		fontSize = 80,
		fontWeight = 800,
		color = 'currentColor',
		class: className,
		style
	}: Props = $props();

	let root: HTMLSpanElement;

	const config = $derived(hinges[hinge] ?? hinges.top);
	const look = $derived<FoldStyle>(styles.includes(foldStyle) ? foldStyle : 'paper');
	const items = $derived(split(text, splitBy));
	// hidden until the first frame, except on hover, where the text starts open
	const hidden = $derived(trigger !== 'hover' ? 'opacity: 0' : undefined);

	$effect(() => {
		void items;
		const options = {
			look,
			folded: trigger !== 'hover',
			trigger,
			radius: Math.max(1, refoldRadius),
			hold: Math.max(0, loopDelay),
			duration,
			ease,
			config,
			angle: clamp(foldAngle, 0, 180),
			crease: clamp(creaseShading, 0, 1),
			stagger: Math.max(0, stagger),
			from: staggerFrom,
			refold: hoverRefold ? clamp(refoldAngle, 0, 180) : 0
		};
		return untrack(() => play(options));
	});

	function play(o: {
		look: FoldStyle;
		folded: boolean;
		trigger: Trigger;
		radius: number;
		hold: number;
		duration: number;
		ease: string;
		config: (typeof hinges)[Hinge];
		angle: number;
		crease: number;
		stagger: number;
		from: StaggerFrom;
		refold: number;
	}) {
		const elements = [...root.querySelectorAll<HTMLElement>('[data-fold-piece]')];
		if (!elements.length) return;
		gsap.registerPlugin(ScrollTrigger);

		// reduced motion keeps a short fade in place of the fold
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const { axis, sign, origin } = o.config;
		const slat = slats[axis];
		const unfoldEase = gsap.parseEase(reduce ? 'power1.out' : o.ease) || gsap.parseEase('power3.out');
		const foldEase = gsap.parseEase(reduce ? 'power1.in' : 'power2.in');
		const angle = reduce ? 0 : o.look === 'flip' ? 180 : o.angle;
		const crease = reduce ? 0 : o.crease;
		const refold = reduce ? 0 : o.refold;
		const lift = o.look === 'flip' && !reduce ? 0.45 : 0;
		const unfoldDuration = reduce ? Math.min(o.duration, 0.22) : o.duration;
		const staggerVars: gsap.StaggerVars = { each: reduce ? Math.min(o.stagger, 0.02) : o.stagger, from: o.from };

		const pieces = elements.map((element): Piece => {
			const blinds = o.look === 'blinds';
			const parts = blinds ? ([...element.children] as HTMLElement[]) : [element];
			if (blinds) {
				element.style.opacity = '1';
				parts.forEach((part, i) => {
					part.style.transformOrigin = slat.origins[i];
					if (i > 0) part.style.clipPath = slat.clips[i];
				});
			} else {
				element.style.transformOrigin = o.look === 'flip' ? '50% 50%' : origin;
				element.style.backfaceVisibility = o.look === 'flip' ? 'visible' : '';
			}
			return { element, parts, t: o.folded ? 0 : 1, f: 0, r: 0, aim: 0 };
		});

		const shade = (progress: number, tilt: number) => String(crease * clamp(1 - progress + tilt / 90, 0, 1));

		const render = () => {
			for (const piece of pieces) {
				const tilt = piece.r * refold;
				if (o.look === 'blinds') {
					let resting = tilt < 0.05;
					piece.parts.forEach((part, i) => {
						const delay = i * slatDelay;
						const open = unfoldEase(clamp((piece.t - delay) / (1 - slatDelay), 0, 1));
						const close = foldEase(clamp((piece.f - delay) / (1 - slatDelay), 0, 1));
						const progress = open * (1 - close);
						if (Math.abs(1 - progress) > 0.002) resting = false;
						part.style.transform = `${axis}(${sign * ((1 - progress) * angle + tilt)}deg)`;
						part.style.opacity = String(clamp(progress, 0, 1));
						part.style.setProperty('--fold-crease', shade(progress, tilt));
					});
					// at rest the first slat shows the whole piece and the second hides
					piece.parts[0].style.clipPath = resting ? 'none' : slat.clips[0];
					piece.parts[1].style.visibility = resting ? 'hidden' : 'visible';
					continue;
				}
				const progress = unfoldEase(piece.t) * (1 - foldEase(piece.f));
				const rise = lift * Math.sin(Math.PI * clamp(progress, 0, 1));
				const turn = `${axis}(${sign * ((1 - progress) * angle + tilt)}deg)`;
				piece.element.style.transform = rise > 0.001 ? `translateZ(${rise}em) ${turn}` : turn;
				piece.element.style.opacity = String(clamp(progress, 0, 1));
				piece.element.style.setProperty('--fold-crease', shade(progress, tilt));
			}
		};

		let timeline: gsap.core.Timeline | undefined;
		let scroll: ScrollTrigger | undefined;

		const unfold = (loop: boolean) => {
			timeline?.kill();
			timeline = gsap.timeline({ onUpdate: render, ...(loop && { repeat: -1, repeatDelay: 0.35 }) });
			timeline.fromTo(pieces, { t: 0, f: 0 }, { t: 1, duration: unfoldDuration, ease: 'none', stagger: staggerVars });
			if (loop) {
				timeline.to(
					pieces,
					{ f: 1, duration: unfoldDuration * 0.75, ease: 'none', stagger: staggerVars },
					`+=${o.hold}`
				);
			}
			render();
		};
		const enter = () => unfold(false);

		if (o.trigger === 'hover') {
			render();
			root.addEventListener('mouseenter', enter);
		} else if (o.trigger === 'scroll') {
			render();
			scroll = ScrollTrigger.create({ trigger: root, start: 'top 82%', once: true, onEnter: enter });
		} else {
			unfold(o.trigger === 'loop');
		}

		// refold: pieces near the pointer ease back towards folded
		let pointer: { x: number; y: number } | null = null;
		let centers: { x: number; y: number }[] | null = null;
		let measured: { width: number; height: number } | null = null;
		let relaxing = false;

		const measure = (box: DOMRect) => {
			centers = pieces.map((piece) => {
				const rect = (piece.element.parentElement ?? piece.element).getBoundingClientRect();
				return { x: rect.left - box.left + rect.width / 2, y: rect.top - box.top + rect.height / 2 };
			});
			measured = { width: box.width, height: box.height };
		};

		const relax = (_time: number, deltaTime: number) => {
			const step = Math.min(deltaTime, 64) / 1000;
			let moving = false;
			for (const piece of pieces) {
				// fold away quickly, settle back slowly
				const rate = piece.aim > piece.r ? 14 : 6;
				piece.r += (piece.aim - piece.r) * (1 - Math.exp(-rate * step));
				if (Math.abs(piece.aim - piece.r) > 0.001) moving = true;
				else piece.r = piece.aim;
			}
			render();
			if (!moving) {
				gsap.ticker.remove(relax);
				relaxing = false;
			}
		};

		const aim = () => {
			const box = root.getBoundingClientRect();
			const near =
				pointer &&
				pointer.x > box.left - o.radius &&
				pointer.x < box.right + o.radius &&
				pointer.y > box.top - o.radius &&
				pointer.y < box.bottom + o.radius;
			const resized =
				!measured || Math.abs(box.width - measured.width) + Math.abs(box.height - measured.height) > 1;
			if (near && (!centers || resized)) measure(box);
			let changed = false;
			pieces.forEach((piece, i) => {
				let value = 0;
				if (near && pointer && centers) {
					const distance =
						Math.hypot(box.left + centers[i].x - pointer.x, box.top + centers[i].y - pointer.y) / o.radius;
					if (distance < 1) value = 1 - distance * distance * (3 - 2 * distance);
				}
				if (value !== piece.aim) changed = true;
				piece.aim = value;
			});
			if (changed && !relaxing) {
				relaxing = true;
				gsap.ticker.add(relax);
			}
		};

		const move = (event: PointerEvent) => {
			pointer = { x: event.clientX, y: event.clientY };
			aim();
		};
		const leave = () => {
			pointer = null;
			aim();
		};
		const rescroll = () => {
			if (pointer) aim();
		};

		if (refold) {
			addEventListener('pointermove', move, { passive: true });
			addEventListener('scroll', rescroll, { passive: true, capture: true });
			document.documentElement.addEventListener('pointerleave', leave);
		}

		return () => {
			root.removeEventListener('mouseenter', enter);
			removeEventListener('pointermove', move);
			removeEventListener('scroll', rescroll, { capture: true });
			document.documentElement.removeEventListener('pointerleave', leave);
			gsap.ticker.remove(relax);
			scroll?.kill();
			timeline?.kill();
			gsap.killTweensOf(pieces);
		};
	}
</script>

<!-- the markup is kept on touching tags: the root keeps white space as typed -->
{#snippet piece(content: string, line: boolean)}<span class={line ? 'line' : 'segment'}
		>{#if look === 'blinds'}<span class="blinds" data-fold-piece="" style={hidden}
				><span class="slat" data-fold-text={content}>{content}</span><span
					class="slat ghost"
					data-fold-text={content}>{content}</span
				></span
			>{:else}<span class="piece" data-fold-piece="" data-fold-text={content} style={hidden}
				>{content}</span
			>{/if}</span
	>{/snippet}

<span
	bind:this={root}
	class={['fold-text', className]}
	style:color
	style:font-size={typeof fontSize === 'number' ? `${fontSize}px` : fontSize}
	style:font-weight={fontWeight}
	style:--fold-perspective="{Math.max(120, perspective)}px"
	style:--fold-angle={config.angle}
	{style}
	><span class="sr-only">{text}</span><span aria-hidden="true"
		>{#each items as item (item.key)}{#if item.type === 'br'}<br />{:else if item.type === 'space'}{item.text}{:else if item.type === 'word'}<span
					class="word">{#each item.pieces as p (p.key)}{@render piece(p.content, false)}{/each}</span
				>{:else}{@render piece(item.content, item.line)}{/if}{/each}</span
	></span
>

<style>
	.fold-text {
		display: inline-block;
		line-height: 0.95;
		letter-spacing: -0.04em;
		white-space: pre-wrap;
		user-select: text;
	}
	.line {
		display: block;
		perspective: var(--fold-perspective);
	}
	.segment {
		display: inline-block;
		vertical-align: baseline;
		perspective: var(--fold-perspective);
	}
	.word {
		display: inline-block;
		white-space: nowrap;
	}
	.blinds {
		position: relative;
		display: inline-block;
		perspective: var(--fold-perspective);
	}
	.piece,
	.slat {
		position: relative;
		display: inline-block;
		backface-visibility: hidden;
	}
	.ghost {
		position: absolute;
		inset: 0;
		visibility: hidden;
	}
	/* a gradient copy of the letters darkens the crease while folded */
	.piece::after,
	.slat::after {
		content: attr(data-fold-text);
		position: absolute;
		inset: 0;
		color: transparent;
		-webkit-text-fill-color: transparent;
		background: linear-gradient(
			var(--fold-angle),
			rgb(0 0 0 / 0.58) 0%,
			rgb(0 0 0 / 0.22) 42%,
			rgb(255 255 255 / 0.26) 100%
		);
		-webkit-background-clip: text;
		background-clip: text;
		opacity: var(--fold-crease, 0);
		pointer-events: none;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
		user-select: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.piece,
		.slat {
			transform: none !important;
		}
		.piece::after,
		.slat::after {
			opacity: 0 !important;
		}
	}
</style>
