<script module lang="ts">
	export type FuzzyTextDirection = 'horizontal' | 'vertical' | 'both';
	export type FuzzyTextTrigger = 'hover' | 'always' | 'click';

	type Rgb = [number, number, number];

	// the intro starts at this multiple of the full fuzz and decays to the resting level
	const INTRO_PEAK = 2;
	// a click burst rises for this long, then decays, both in ms
	const BURST_ATTACK = 70;
	const BURST_DECAY = 240;
	// blank space left of the text inside the source bitmap, in px
	const INSET = 5;

	const followsText = (value: string) => !value || /^(currentcolor|inherit)$/i.test(value);

	let colorProbe: CanvasRenderingContext2D | null = null;

	/** Resolves any CSS colour to RGB by painting one pixel. */
	function toRgb(value: string): Rgb {
		if (!colorProbe) {
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 1;
			colorProbe = canvas.getContext('2d', { willReadFrequently: true });
		}
		if (!colorProbe) return [255, 255, 255];
		colorProbe.clearRect(0, 0, 1, 1);
		colorProbe.fillStyle = '#000';
		colorProbe.fillStyle = value;
		colorProbe.fillRect(0, 0, 1, 1);
		const [r, g, b] = colorProbe.getImageData(0, 0, 1, 1).data;
		return [r, g, b];
	}

	/** One colour plane of the split: light text adds channels, dark text multiplies them. */
	const plane = (rgb: Rgb, channel: number, additive: boolean) =>
		`rgb(${rgb.map((value, i) => (i === channel ? value : additive ? 0 : 255)).join(',')})`;
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		text?: string;
		/** A number in px or any CSS size; relative sizes are redrawn on resize. */
		fontSize?: number | string;
		fontWeight?: string | number;
		/** 'inherit' uses the font of the surrounding text. */
		fontFamily?: string;
		/** Any CSS colour; follows the surrounding text by default. */
		color?: string;
		/** With trigger 'hover', raise the fuzz to hoverIntensity under the pointer. */
		enableHover?: boolean;
		/** Fuzz at rest, 0 to 1. */
		baseIntensity?: number;
		/** Fuzz under the pointer, 0 to 1; the constant level for 'always', the burst strength for 'click'. */
		hoverIntensity?: number;
		/** Furthest a strip can shift, in px. */
		fuzzRange?: number;
		/** Frame rate cap. */
		fps?: number;
		direction?: FuzzyTextDirection;
		/** Frames taken to ease between intensities; 0 switches instantly. */
		transitionDuration?: number;
		/** A short full-strength burst on click, for triggers other than 'click'. */
		clickEffect?: boolean;
		/** Burst to full strength on a timer. */
		glitchMode?: boolean;
		/** Time between glitch bursts, in ms. */
		glitchInterval?: number;
		/** Length of each glitch burst, in ms. */
		glitchDuration?: number;
		/** Two or more colours for a left to right fill instead of one colour. */
		gradient?: string[] | null;
		/** Extra space between letters, in px. */
		letterSpacing?: number;
		/** Thickness of each shifted strip, in px; larger values tear the text into bands. */
		sliceSize?: number;
		trigger?: FuzzyTextTrigger;
		/** Resolve from coarse static the first time the text is seen. */
		intro?: boolean;
		/** In ms. */
		introDuration?: number;
		/** Tear the text into offset colour copies, 0 to 1. */
		colorSplit?: number;
		class?: string;
	}

	let {
		text = '',
		fontSize = 'clamp(2rem, 8vw, 8rem)',
		fontWeight = 900,
		fontFamily = 'inherit',
		color = 'currentColor',
		enableHover = true,
		baseIntensity = 0.18,
		hoverIntensity = 0.5,
		fuzzRange = 30,
		fps = 60,
		direction = 'horizontal',
		transitionDuration = 0,
		clickEffect = false,
		glitchMode = false,
		glitchInterval = 2000,
		glitchDuration = 200,
		gradient = null,
		letterSpacing = 0,
		sliceSize = 1,
		trigger = 'hover',
		intro = false,
		introDuration = 1400,
		colorSplit = 0,
		class: className
	}: Props = $props();

	let canvas: HTMLCanvasElement;
	let glitching = false;
	// the intro plays once per mount, not once per rebuild
	let introStart = 0;
	let introDone = false;

	// a string so an inline array literal does not rebuild the canvas on every parent render
	const gradientKey = $derived(
		Array.isArray(gradient) && gradient.length >= 2 ? gradient.join('|') : ''
	);

	$effect(() => {
		if (!glitchMode || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const interval = glitchInterval;
		const duration = glitchDuration;
		let timer: ReturnType<typeof setTimeout>;
		const wait = () => {
			timer = setTimeout(() => {
				glitching = true;
				timer = setTimeout(() => {
					glitching = false;
					wait();
				}, duration);
			}, interval);
		};
		wait();
		return () => {
			clearTimeout(timer);
			glitching = false;
		};
	});

	// everything that needs a new bitmap; the other props are read live inside the loop
	$effect(() => {
		const plan = {
			text,
			fontSize,
			fontWeight,
			fontFamily,
			color,
			stops: gradientKey ? gradientKey.split('|') : null,
			letterSpacing,
			fuzzRange,
			direction,
			split: colorSplit > 0
		};
		return untrack(() => run(plan));
	});

	function run(plan: {
		text: string;
		fontSize: number | string;
		fontWeight: string | number;
		fontFamily: string;
		color: string;
		stops: string[] | null;
		letterSpacing: number;
		fuzzRange: number;
		direction: FuzzyTextDirection;
		split: boolean;
	}) {
		const ctx = canvas.getContext('2d');
		const source = document.createElement('canvas');
		const sourceCtx = source.getContext('2d');
		const scratch = document.createElement('canvas');
		const scratchCtx = scratch.getContext('2d');
		const planes = plan.split
			? [0, 1, 2].map(() => {
					const layer = document.createElement('canvas');
					return { layer, pen: layer.getContext('2d')! };
				})
			: [];
		if (!ctx || !sourceCtx || !scratchCtx || planes.some(({ pen }) => !pen)) return;

		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const followsInk = followsText(plan.color) && !plan.stops;
		const splitPad = plan.split ? Math.ceil(plan.fuzzRange * 0.5) + 4 : 0;
		const vertical = plan.direction === 'vertical';
		const padX = plan.fuzzRange + 20 + (vertical ? 0 : splitPad);
		const padY =
			plan.direction === 'horizontal' ? 0 : plan.fuzzRange + 10 + (vertical ? splitPad : 0);

		let cancelled = false;
		let built = false;
		let inView = true;
		let frameId = 0;
		let resizeId = 0;
		let lastDraw = 0;
		let lastInkCheck = 0;
		let clickTimer: ReturnType<typeof setTimeout> | undefined;
		let hovering = false;
		let pressed = false;
		let burstAt = 0;
		let eased = calm ? 0 : baseIntensity;
		let intensity = eased;
		let coarse = 1;
		let drawn = -1;
		let ink = '';
		let blend: GlobalCompositeOperation = 'lighter';
		let dpr = 1;
		let fontPx = 16;
		let rowShift = new Int32Array(1);
		let colShift = new Int32Array(1);
		let box = { left: 0, ascent: 0, width: 0, height: 0, cssWidth: 0, cssHeight: 0 };

		const family = () =>
			plan.fontFamily === 'inherit'
				? getComputedStyle(canvas).fontFamily || 'sans-serif'
				: plan.fontFamily;
		const fontSpec = () => `${plan.fontWeight} ${fontPx}px ${family()}`;
		const currentInk = () => (followsInk ? getComputedStyle(canvas).color || '#000' : plan.color);
		const pixelRatio = () => Math.min(devicePixelRatio || 1, 2);
		const introPending = () => !introDone && intro && !calm;

		function measureFontSize() {
			if (typeof plan.fontSize === 'number') return plan.fontSize;
			const probe = document.createElement('span');
			probe.style.fontSize = plan.fontSize;
			(canvas.parentElement ?? document.body).append(probe);
			const size = parseFloat(getComputedStyle(probe).fontSize);
			probe.remove();
			return Number.isFinite(size) && size > 0 ? size : 16;
		}

		function paintText(
			target: HTMLCanvasElement,
			pen: CanvasRenderingContext2D,
			tone: (colour: string) => string
		) {
			target.width = source.width;
			target.height = source.height;
			pen.setTransform(1, 0, 0, 1, 0, 0);
			pen.clearRect(0, 0, target.width, target.height);
			pen.setTransform(dpr, 0, 0, dpr, 0, 0);
			pen.font = fontSpec();
			pen.textBaseline = 'alphabetic';
			if (plan.stops) {
				const fill = pen.createLinearGradient(0, 0, box.width + INSET * 2, 0);
				plan.stops.forEach((stop, i) => fill.addColorStop(i / (plan.stops!.length - 1), tone(stop)));
				pen.fillStyle = fill;
			} else {
				pen.fillStyle = tone(ink);
			}
			if (plan.letterSpacing === 0) {
				pen.fillText(plan.text, INSET + box.left, box.ascent);
				return;
			}
			let x = INSET;
			for (const char of plan.text) {
				pen.fillText(char, x, box.ascent);
				x += pen.measureText(char).width + plan.letterSpacing;
			}
		}

		function paintSource() {
			paintText(source, sourceCtx!, (colour) => colour);
			if (!plan.split) return;
			const tones = (plan.stops ?? [ink]).map(toRgb);
			const luma =
				tones.reduce((sum, [r, g, b]) => sum + (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, 0) /
				tones.length;
			const light = luma >= 0.5;
			blend = light ? 'lighter' : 'multiply';
			planes.forEach(({ layer, pen }, channel) =>
				paintText(layer, pen, (colour) => plane(toRgb(colour), channel, light))
			);
		}

		/** Copies `image` onto the canvas strip by strip, each strip shifted by its random row or column offset. */
		function shiftStrips(
			image: HTMLCanvasElement,
			shift: number,
			jitter: number,
			step: number,
			amp: number
		) {
			const { width: sw, height: sh } = image;
			const ox = Math.round(padX * dpr);
			const oy = Math.round(padY * dpr);
			const sx = vertical ? 0 : shift;
			const sy = vertical ? shift : 0;
			const wobble = () => (jitter ? Math.round((Math.random() - 0.5) * jitter) : 0);
			if (amp < 0.5) {
				ctx!.drawImage(image, ox + sx, oy + sy);
				return;
			}
			if (vertical) {
				for (let x = 0, i = 0; x < sw; x += step, i++) {
					const w = Math.min(step, sw - x);
					ctx!.drawImage(image, x, 0, w, sh, ox + x, oy + colShift[i] + wobble() + sy, w, sh);
				}
				return;
			}
			const both = plan.direction === 'both';
			const target = both ? scratchCtx! : ctx!;
			if (both) scratchCtx!.clearRect(0, 0, scratch.width, scratch.height);
			for (let y = 0, i = 0; y < sh; y += step, i++) {
				const h = Math.min(step, sh - y);
				target.drawImage(image, 0, y, sw, h, ox + rowShift[i] + wobble() + sx, both ? y : oy + y, sw, h);
			}
			if (!both) return;
			// second pass: shift the row-torn text by columns
			const reach = Math.ceil(amp / 2 + Math.abs(sx) + jitter / 2) + 1;
			const from = Math.max(0, Math.floor((ox - reach) / step) * step);
			const to = Math.min(scratch.width, ox + sw + reach);
			for (let x = from; x < to; x += step) {
				const w = Math.min(step, to - x);
				ctx!.drawImage(scratch, x, 0, w, sh, x, oy + colShift[x / step], w, sh);
			}
		}

		function render() {
			const step = Math.max(1, Math.round(Math.max(1, sliceSize) * coarse * dpr));
			const amp = intensity * plan.fuzzRange * dpr;
			ctx!.setTransform(1, 0, 0, 1, 0, 0);
			ctx!.globalCompositeOperation = 'source-over';
			ctx!.clearRect(0, 0, canvas.width, canvas.height);
			drawn = intensity;
			if (amp >= 0.5) {
				const random = () => Math.round((Math.random() - 0.5) * amp);
				if (vertical) {
					for (let i = 0; i * step < source.width; i++) colShift[i] = random();
				} else {
					for (let i = 0; i * step < source.height; i++) rowShift[i] = random();
					if (plan.direction === 'both') {
						for (let i = 0; i * step < canvas.width; i++) colShift[i] = Math.round(random() * 0.5);
					}
				}
			}
			const offset = plan.split
				? Math.round(colorSplit * (2 + intensity * plan.fuzzRange * 0.18) * dpr)
				: 0;
			if (offset < 1) {
				shiftStrips(source, 0, 0, step, amp);
				return;
			}
			const jitter = colorSplit * amp * 0.2;
			ctx!.globalCompositeOperation = blend;
			shiftStrips(planes[0].layer, -offset, jitter, step, amp);
			shiftStrips(planes[1].layer, 0, 0, step, amp);
			shiftStrips(planes[2].layer, offset, jitter, step, amp);
			ctx!.globalCompositeOperation = 'source-over';
		}

		function rebuild() {
			dpr = pixelRatio();
			fontPx = measureFontSize();
			sourceCtx!.setTransform(1, 0, 0, 1, 0, 0);
			sourceCtx!.font = fontSpec();
			const metrics = sourceCtx!.measureText(plan.text);
			const left = metrics.actualBoundingBoxLeft ?? 0;
			let width = left + (metrics.actualBoundingBoxRight ?? metrics.width);
			if (plan.letterSpacing !== 0) {
				width = -plan.letterSpacing;
				for (const char of plan.text) {
					width += sourceCtx!.measureText(char).width + plan.letterSpacing;
				}
			}
			const ascent = metrics.actualBoundingBoxAscent ?? fontPx;
			const descent = metrics.actualBoundingBoxDescent ?? fontPx * 0.2;
			const textWidth = Math.max(1, Math.ceil(width));
			const textHeight = Math.max(1, Math.ceil(ascent + descent));
			box = {
				left,
				ascent,
				width: textWidth,
				height: textHeight,
				cssWidth: textWidth + INSET * 2 + padX * 2,
				cssHeight: textHeight + padY * 2
			};
			source.width = Math.ceil((textWidth + INSET * 2) * dpr);
			source.height = Math.ceil(textHeight * dpr);
			canvas.width = Math.ceil(box.cssWidth * dpr);
			canvas.height = Math.ceil(box.cssHeight * dpr);
			scratch.width = canvas.width;
			scratch.height = source.height;
			rowShift = new Int32Array(source.height + 1);
			colShift = new Int32Array(canvas.width + 1);
			canvas.style.width = `${box.cssWidth}px`;
			canvas.style.height = `${box.cssHeight}px`;
			if (introPending() && !introStart) canvas.style.opacity = '0';
			ink = currentInk();
			paintSource();
			built = true;
			render();
		}

		function loop(now: number) {
			frameId = 0;
			if (cancelled || !inView) return;
			frameId = requestAnimationFrame(loop);
			const interval = 1000 / Math.max(1, fps);
			if (now - lastDraw < interval - 1) return;
			lastDraw = Math.max(lastDraw + interval, now - interval);

			// text that follows its surroundings picks up theme changes
			if (followsInk && now - lastInkCheck > 250) {
				lastInkCheck = now;
				const next = currentInk();
				if (next !== ink) {
					ink = next;
					paintSource();
					drawn = -1;
				}
			}

			const rest = calm ? 0 : baseIntensity;
			const target =
				trigger === 'always'
					? calm
						? rest
						: hoverIntensity
					: trigger !== 'click' && hovering && enableHover
						? hoverIntensity
						: rest;
			const goal = pressed || glitching ? 1 : target;
			if (transitionDuration > 0) {
				eased += (goal - eased) * (1 - Math.pow(0.05, 1 / transitionDuration));
				if (Math.abs(goal - eased) < 0.002) eased = goal;
			} else {
				eased = goal;
			}

			let level = eased;
			let energy = 0;
			if (burstAt) {
				const age = now - burstAt;
				const envelope =
					age < BURST_ATTACK
						? 1 - Math.pow(1 - age / BURST_ATTACK, 2)
						: Math.exp(-(age - BURST_ATTACK) / BURST_DECAY);
				if (age >= BURST_ATTACK && envelope < 0.004) {
					burstAt = 0;
				} else {
					const peak = Math.min(2, 0.6 + hoverIntensity * 1.4);
					level += (Math.max(peak, level) - level) * envelope;
					energy = envelope;
				}
			}

			if (!introDone) {
				if (!intro || calm) {
					introDone = true;
					canvas.style.opacity = '';
				} else {
					if (!introStart) introStart = now;
					const progress = Math.min(1, (now - introStart) / Math.max(1, introDuration));
					const envelope = Math.pow(1 - progress, 2.5);
					level += (INTRO_PEAK - level) * envelope;
					energy = Math.max(energy, envelope);
					canvas.style.opacity = progress < 0.3 ? (1 - Math.pow(1 - progress / 0.3, 2)).toFixed(3) : '';
					if (progress >= 1) introDone = true;
				}
			}

			intensity = level;
			coarse = 1 + 3 * energy * energy;
			if (intensity === 0 && drawn === 0) return;
			render();
		}

		const observer = new IntersectionObserver(([entry]) => {
			inView = entry.isIntersecting;
			if (inView && built && !frameId && !cancelled) frameId = requestAnimationFrame(loop);
		});
		observer.observe(canvas);

		function overText(event: PointerEvent) {
			const rect = canvas.getBoundingClientRect();
			if (!built || !rect.width || !rect.height) return false;
			const x = ((event.clientX - rect.left) * box.cssWidth) / rect.width;
			const y = ((event.clientY - rect.top) * box.cssHeight) / rect.height;
			const left = padX + INSET;
			return x >= left && x <= left + box.width && y >= padY && y <= padY + box.height;
		}

		const onMove = (event: PointerEvent) => (hovering = overText(event));
		const onUp = (event: PointerEvent) => {
			// touch has no hover to leave, so let go on lift
			if (event.pointerType !== 'mouse') hovering = false;
		};
		const onLeave = () => (hovering = false);
		const onClick = () => {
			if (calm) return;
			if (trigger === 'click') {
				burstAt = performance.now();
				return;
			}
			if (!clickEffect) return;
			pressed = true;
			clearTimeout(clickTimer);
			clickTimer = setTimeout(() => (pressed = false), 150);
		};
		const onResize = () => {
			cancelAnimationFrame(resizeId);
			resizeId = requestAnimationFrame(() => {
				if (built && (measureFontSize() !== fontPx || pixelRatio() !== dpr)) rebuild();
			});
		};

		canvas.addEventListener('pointermove', onMove);
		canvas.addEventListener('pointerdown', onMove);
		canvas.addEventListener('pointerup', onUp);
		canvas.addEventListener('pointerleave', onLeave);
		canvas.addEventListener('pointercancel', onLeave);
		canvas.addEventListener('click', onClick);
		window.addEventListener('resize', onResize);

		// wait for the font so the bitmap is measured with the real glyphs
		(async () => {
			fontPx = measureFontSize();
			try {
				await document.fonts?.load(fontSpec());
			} catch {
				await document.fonts?.ready;
			}
			if (cancelled) return;
			rebuild();
			if (inView && !frameId) frameId = requestAnimationFrame(loop);
		})();

		return () => {
			cancelled = true;
			cancelAnimationFrame(frameId);
			cancelAnimationFrame(resizeId);
			clearTimeout(clickTimer);
			observer.disconnect();
			canvas.removeEventListener('pointermove', onMove);
			canvas.removeEventListener('pointerdown', onMove);
			canvas.removeEventListener('pointerup', onUp);
			canvas.removeEventListener('pointerleave', onLeave);
			canvas.removeEventListener('pointercancel', onLeave);
			canvas.removeEventListener('click', onClick);
			window.removeEventListener('resize', onResize);
		};
	}
</script>

<!-- the text is the canvas fallback content, which assistive tech reads -->
<canvas bind:this={canvas} class={['fuzzy-text', trigger === 'click' && 'clickable', className]}
	>{text}</canvas
>

<style>
	.fuzzy-text {
		display: block;
	}
	.clickable {
		cursor: pointer;
	}
</style>
