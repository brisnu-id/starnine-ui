<script module lang="ts">
	export type NoiseBlendMode =
		| 'normal'
		| 'overlay'
		| 'soft-light'
		| 'multiply'
		| 'screen'
		| 'difference';

	type Scratch = {
		x: number;
		age: number;
		life: number;
		weight: number;
		light: boolean;
		phase: number;
	};

	const TILE = 256;
	const TAU = Math.PI * 2;
	const blends: NoiseBlendMode[] = [
		'normal',
		'overlay',
		'soft-light',
		'multiply',
		'screen',
		'difference'
	];
	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** mulberry32, so the grain tile is the same on every load */
	function seeded(seed: number) {
		let state = seed >>> 0 || 1;
		return () => {
			state = (state + 0x6d2b79f5) | 0;
			let t = Math.imul(state ^ (state >>> 15), 1 | state);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	function grainTile(contrast: number, colored: boolean) {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = TILE;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;
		const image = ctx.createImageData(TILE, TILE);
		const random = seeded(1013904223);
		const range = 0.5 + contrast * 1.1;
		// two uniforms summed: a soft bell around mid grey
		const sample = () => clamp(0.5 + (random() + random() - 1) * range, 0, 1) * 255;
		for (let i = 0; i < image.data.length; i += 4) {
			const grey = sample();
			image.data[i] = grey;
			image.data[i + 1] = colored ? sample() : grey;
			image.data[i + 2] = colored ? sample() : grey;
			image.data[i + 3] = 255;
		}
		ctx.putImageData(image, 0, 0);
		return canvas;
	}

	function speck(
		ctx: CanvasRenderingContext2D,
		x: number,
		y: number,
		radius: number,
		tone: string,
		alpha: number
	) {
		const lobes = 1 + Math.floor(Math.random() * 3);
		for (let i = 0; i < lobes; i++) {
			const cx = x + (Math.random() - 0.5) * radius * 1.4;
			const cy = y + (Math.random() - 0.5) * radius * 1.4;
			const r = radius * (0.55 + Math.random() * 0.5);
			const fill = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
			fill.addColorStop(0, `rgba(${tone}, ${alpha})`);
			fill.addColorStop(0.55, `rgba(${tone}, ${alpha * 0.85})`);
			fill.addColorStop(1, `rgba(${tone}, 0)`);
			ctx.fillStyle = fill;
			ctx.beginPath();
			ctx.arc(cx, cy, r, 0, TAU);
			ctx.fill();
		}
	}

	function hair(ctx: CanvasRenderingContext2D, width: number, height: number) {
		const x = Math.random() * width;
		const y = Math.random() * height;
		const length = 14 + Math.random() * 46;
		const angle = Math.random() * TAU;
		const bend = (Math.random() - 0.5) * length * 0.9;
		const ex = x + Math.cos(angle) * length;
		const ey = y + Math.sin(angle) * length;
		ctx.strokeStyle = `rgba(16, 12, 9, ${0.4 + Math.random() * 0.35})`;
		ctx.lineWidth = 0.6 + Math.random() * 0.7;
		ctx.lineCap = 'round';
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.quadraticCurveTo(
			(x + ex) / 2 - Math.sin(angle) * bend,
			(y + ey) / 2 + Math.cos(angle) * bend,
			ex,
			ey
		);
		ctx.stroke();
	}
</script>

<script lang="ts">
	interface Props {
		/** Strength of the grain, 0 to 1. */
		opacity?: number;
		/** Size of one grain in CSS px; 0.5 is a device pixel on retina screens. */
		size?: number;
		/** How often the grain changes per second; 0 holds it still. */
		fps?: number;
		blendMode?: NoiseBlendMode;
		/** From soft grain at 0 to harsh grain at 1. */
		contrast?: number;
		colored?: boolean;
		/** Specks and hairs flickering over the frame, 0 to 1. */
		dust?: number;
		/** How often thin vertical scratches run down the frame, 0 to 1. */
		scratches?: number;
		/** Rolling horizontal lines, 0 to 1. */
		scanlines?: number;
		/** Random jumps in grain strength each frame, 0 to 1. */
		flicker?: number;
		/** Cover the viewport instead of the nearest positioned parent. */
		fixed?: boolean;
		zIndex?: number;
		class?: string;
		style?: string;
	}

	let {
		opacity = 0.2,
		size = 1,
		fps = 24,
		blendMode = 'overlay',
		contrast = 0.6,
		colored = false,
		dust = 0,
		scratches = 0,
		scanlines = 0,
		flicker = 0,
		fixed = false,
		zIndex,
		class: className,
		style
	}: Props = $props();

	let root: HTMLDivElement;
	let grain: HTMLDivElement;
	let specks: HTMLCanvasElement;
	let lines = $state<HTMLDivElement>();
	let tile = $state<string>();

	const strength = $derived(clamp(opacity, 0, 1));
	const span = $derived(TILE * Math.max(0.5, size));
	const blend = $derived(blends.includes(blendMode) ? blendMode : 'normal');

	$effect(() => {
		const canvas = grainTile(clamp(contrast, 0, 1), colored);
		let alive = true;
		canvas?.toBlob((blob) => {
			if (!alive || !blob) return;
			const previous = tile;
			tile = URL.createObjectURL(blob);
			if (previous) URL.revokeObjectURL(previous);
		});
		return () => (alive = false);
	});

	$effect(() => () => {
		if (tile) URL.revokeObjectURL(tile);
	});

	$effect(() => {
		const rate = clamp(fps, 0, 60);
		const jitter = clamp(flicker, 0, 1);
		const dustAmount = clamp(dust, 0, 1);
		const scratchRate = clamp(scratches, 0, 1);
		const grainSpan = span;
		const base = strength;
		const rolling = lines;
		const ctx = specks.getContext('2d');
		if (!ctx) return;

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches || rate === 0;
		const live: Scratch[] = [];
		let width = 1;
		let height = 1;
		let frame = 0;
		let last = 0;
		let roll = 0;
		let visible = true;

		const paint = (step: number) => {
			const dpr = Math.min(devicePixelRatio || 1, 2);
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.clearRect(0, 0, specks.width, specks.height);
			if (dustAmount <= 0 && scratchRate <= 0 && !live.length) return;
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

			if (dustAmount > 0) {
				const area = (width * height) / 400000;
				const count = Math.round(dustAmount * 42 * area * (0.6 + Math.random() * 0.8));
				for (let i = 0; i < count; i++) {
					const light = Math.random() < 0.3;
					speck(
						ctx,
						Math.random() * width,
						Math.random() * height,
						0.6 + Math.random() ** 2.5 * 3.4,
						light ? '255, 250, 240' : '18, 14, 10',
						0.6 + Math.random() * 0.35
					);
				}
				if (Math.random() < dustAmount * 0.7) {
					const hairs = 1 + Math.floor(Math.random() * dustAmount * 2.4);
					for (let i = 0; i < hairs; i++) hair(ctx, width, height);
				}
			}

			if (step) {
				if (live.length < 3 && Math.random() < scratchRate * 0.06)
					live.push({
						x: Math.random() * width,
						age: 0,
						life: 0.6 + Math.random() * 2.6,
						weight: 0.6 + Math.random() * 0.8,
						light: Math.random() < 0.7,
						phase: Math.random() * TAU
					});
				for (let i = live.length - 1; i >= 0; i--) {
					live[i].age += step;
					live[i].x += (Math.random() - 0.5) * 1.2;
					if (live[i].age >= live[i].life) live.splice(i, 1);
				}
			}
			for (const scratch of live) {
				const fade = Math.min(1, scratch.age / 0.15, (scratch.life - scratch.age) / 0.3);
				const alpha = (0.25 + Math.random() * 0.35) * fade;
				ctx.strokeStyle = scratch.light
					? `rgba(255, 252, 245, ${alpha})`
					: `rgba(14, 11, 8, ${alpha})`;
				ctx.lineWidth = scratch.weight;
				ctx.beginPath();
				for (let y = 0; y <= height; y += 24)
					ctx.lineTo(scratch.x + Math.sin(y * 0.012 + scratch.phase) * 1.4, y);
				ctx.stroke();
			}
		};

		const resize = () => {
			const dpr = Math.min(devicePixelRatio || 1, 2);
			width = Math.max(1, root.clientWidth);
			height = Math.max(1, root.clientHeight);
			specks.width = Math.round(width * dpr);
			specks.height = Math.round(height * dpr);
			paint(0);
		};

		const tick = (now: number) => {
			frame = 0;
			if (now - last >= 1000 / rate) {
				const step = last ? Math.min(0.2, (now - last) / 1000) : 1 / rate;
				last = now;
				grain.style.backgroundPosition = `${(Math.random() * grainSpan).toFixed(1)}px ${(Math.random() * grainSpan).toFixed(1)}px`;
				if (jitter) grain.style.opacity = String(base * (1 - jitter * Math.random() * 0.7));
				roll = (roll + 1) % 3;
				rolling?.style.setProperty('background-position', `0 ${roll}px`);
				paint(step);
			}
			if (visible) frame = requestAnimationFrame(tick);
		};

		const resizer = new ResizeObserver(resize);
		resizer.observe(root);
		// stop drawing while scrolled out of view
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible && !still && !frame) frame = requestAnimationFrame(tick);
		});
		watcher.observe(root);

		return () => {
			cancelAnimationFrame(frame);
			resizer.disconnect();
			watcher.disconnect();
			grain.style.opacity = String(base);
		};
	});
</script>

<div
	bind:this={root}
	class={['noise', fixed && 'fixed', className]}
	style:z-index={zIndex}
	{style}
	aria-hidden="true"
>
	<div
		bind:this={grain}
		class="grain"
		style:opacity={strength}
		style:mix-blend-mode={blend}
		style:background-image={tile && `url("${tile}")`}
		style:background-size="{span}px {span}px"
	></div>
	<canvas bind:this={specks}></canvas>
	{#if scanlines > 0}
		<div
			bind:this={lines}
			class="lines"
			style:opacity={clamp(scanlines, 0, 1)}
			style:mix-blend-mode={blend}
		></div>
	{/if}
</div>

<style>
	.noise {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.noise.fixed {
		position: fixed;
	}
	.grain,
	.lines,
	canvas {
		position: absolute;
		inset: 0;
	}
	.grain {
		background-repeat: repeat;
		image-rendering: pixelated;
	}
	canvas {
		width: 100%;
		height: 100%;
	}
	.lines {
		background: repeating-linear-gradient(
			to bottom,
			rgb(0 0 0 / 0.55) 0,
			rgb(0 0 0 / 0.55) 1px,
			transparent 1px,
			transparent 3px
		);
	}
</style>
