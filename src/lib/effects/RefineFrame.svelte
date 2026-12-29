<script module lang="ts">
	export type RefineFrameStatus = 'queued' | 'generating' | 'refining' | 'complete' | 'error';

	type Look = { blur: number; saturation: number; scale: number; opacity: number };
	type Mosaic = {
		key: string;
		width: number;
		height: number;
		/** The image at 9 degrees of detail, blockiest first, all drawn at canvas size. */
		levels: HTMLCanvasElement[];
		glint: CanvasGradient | null;
	};

	const looks: Record<RefineFrameStatus, Look> = {
		queued: { blur: 4, saturation: 0.6, scale: 1.04, opacity: 0.55 },
		generating: { blur: 1.5, saturation: 0.8, scale: 1.02, opacity: 0.85 },
		refining: { blur: 0.5, saturation: 0.95, scale: 1.005, opacity: 1 },
		complete: { blur: 0, saturation: 1, scale: 1, opacity: 1 },
		error: { blur: 2, saturation: 0.5, scale: 1, opacity: 0.28 }
	};
	/** How far along the mosaic (0 blocky, 1 sharp) each stage settles; an error freezes it. */
	const progressOf: Partial<Record<RefineFrameStatus, number>> = {
		queued: 0,
		generating: 0.5,
		refining: 0.875,
		complete: 1
	};
	const defaultLabels: Record<RefineFrameStatus, string> = {
		queued: 'Mengantre',
		generating: 'Membuat',
		refining: 'Menyempurnakan',
		complete: 'Siap',
		error: 'Gagal'
	};
	const working = new Set<RefineFrameStatus>(['queued', 'generating', 'refining']);

	/** Block sizes in px of the mosaic levels; 1 is the sharp image. */
	const blockSizes = [48, 32, 20, 12, 8, 5, 3, 2, 1];
	/** Height in px of the soft edge where one level melts into the next. */
	const edgeHeight = 28;
	const edgeStrips = 14;

	const icons = {
		tick: ['M5 14L8.5 17.5L19 6.5'],
		refresh: [
			'M20.0092 2V5.13219C20.0092 5.42605 19.6418 5.55908 19.4537 5.33333C17.6226 3.2875 14.9617 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22C17.5228 22 22 17.5228 22 12'
		],
		spinner: [
			'M12 3V6',
			'M12 18V21',
			'M21 12L18 12',
			'M6 12L3 12',
			'M18.3635 5.63672L16.2422 7.75804',
			'M7.75804 16.2422L5.63672 18.3635',
			'M18.3635 18.3635L16.2422 16.2422',
			'M7.75804 7.75804L5.63672 5.63672'
		],
		alert: [
			'M13.9248 21H10.0752C5.44476 21 3.12955 21 2.27636 19.4939C1.42317 17.9879 2.60736 15.9914 4.97574 11.9985L6.90057 8.75333C9.17559 4.91778 10.3131 3 12 3C13.6869 3 14.8244 4.91777 17.0994 8.75332L19.0243 11.9985C21.3926 15.9914 22.5768 17.9879 21.7236 19.4939C20.8704 21 18.5552 21 13.9248 21Z',
			'M12 9V13',
			'M12.125 16.75H12'
		]
	};

	/** Pre-renders the image at every level of detail, cover-fitted to the canvas. */
	function buildMosaic(canvas: HTMLCanvasElement, image: HTMLImageElement, dpr: number, previous: Mosaic): Mosaic {
		const box = canvas.getBoundingClientRect();
		const width = Math.max(1, Math.round(box.width * dpr));
		const height = Math.max(1, Math.round(box.height * dpr));
		const key = `${image.currentSrc}|${width}x${height}`;
		if (previous.key === key) return previous;

		canvas.width = width;
		canvas.height = height;
		const cover = Math.max(width / image.naturalWidth, height / image.naturalHeight);
		const sw = width / cover;
		const sh = height / cover;
		const sx = (image.naturalWidth - sw) / 2;
		const sy = (image.naturalHeight - sh) / 2;

		// a bright band that rides along the front of the sharpening
		const glint = canvas.getContext('2d')?.createLinearGradient(0, 0, width, 0) ?? null;
		for (const [at, alpha] of [[0, 0], [0.08, 0.1], [0.2, 0.7], [0.32, 1], [0.68, 1], [0.8, 0.7], [0.92, 0.1], [1, 0]])
			glint?.addColorStop(at, `rgba(255, 255, 255, ${alpha})`);

		const levels = blockSizes.map((block) => {
			const size = block === 1 ? 1 : Math.max(2, Math.round(block * dpr));
			const level = document.createElement('canvas');
			level.width = width;
			level.height = height;
			const context = level.getContext('2d');
			if (!context) return level;
			if (size === 1) {
				context.imageSmoothingQuality = 'high';
				context.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
				return level;
			}
			// shrink smoothly, then blow up without smoothing to get hard blocks
			const small = document.createElement('canvas');
			small.width = Math.max(1, Math.round(width / size));
			small.height = Math.max(1, Math.round(height / size));
			const smallContext = small.getContext('2d');
			if (smallContext) {
				smallContext.imageSmoothingQuality = 'high';
				smallContext.drawImage(image, sx, sy, sw, sh, 0, 0, small.width, small.height);
			}
			context.imageSmoothingEnabled = false;
			context.drawImage(small, 0, 0, width, height);
			return level;
		});
		return { key, width, height, levels, glint };
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		/** Each change tweens the media to that stage. */
		status?: RefineFrameStatus;
		/** The media: an img, video or canvas. It fills the frame; sharpening needs an img. */
		children?: Snippet | string | number | null;
		/** CSS aspect-ratio of the frame; reserved before the media is ready. */
		aspectRatio?: string;
		/** In px; never wider than the parent. */
		width?: number;
		radius?: number;
		/** Paper behind the media, and the surface of the status chip. */
		background?: string;
		/** Colour of the chip text and the sweep. */
		color?: string;
		/** Time one step of the sharpening takes, in ms. */
		stageDuration?: number;
		/** Light band travelling over the frame while it works. */
		sweep?: boolean;
		showStatus?: boolean;
		/** Hide the chip this many ms after completion; 0 keeps it. */
		hideAfter?: number;
		/** Overrides for the chip text, per status. */
		labels?: Partial<Record<RefineFrameStatus, string>>;
		retryLabel?: string;
		/** Shows a retry button on error. */
		onRetry?: () => void;
		class?: string;
	}

	let {
		status = 'generating',
		children,
		aspectRatio = '4 / 3',
		width = 320,
		radius = 4,
		background = '#f4f4f4',
		color = '#0a0a0a',
		stageDuration = 400,
		sweep = true,
		showStatus = true,
		hideAfter = 1200,
		labels = defaultLabels,
		retryLabel = 'Coba lagi',
		onRetry,
		class: className
	}: Props = $props();

	let print: HTMLDivElement;
	let canvas: HTMLCanvasElement;

	let reduce = $state(false);
	/** The canvas has taken over from the image. */
	let covered = $state(false);
	/** The sharpening finished, so the real image is shown again. */
	let resolved = $state(false);
	let chip = $state(untrack(() => showStatus));

	const look = $derived(looks[status] ?? looks.generating);
	const active = $derived(working.has(status));
	const text = $derived({ ...defaultLabels, ...labels }[status] ?? status);

	let mosaic: Mosaic = { key: '', width: 0, height: 0, levels: [], glint: null };
	let progress = 0;
	let frame = 0;
	let last = 0;
	let finished = false;

	function paint(now: number) {
		const image = print.querySelector('img');
		if (!image?.naturalWidth) {
			frame = 0;
			return;
		}
		const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
		last = now;
		const dpr = Math.min(2, devicePixelRatio || 1);
		mosaic = buildMosaic(canvas, image, dpr, mosaic);

		const top = mosaic.levels.length - 1;
		const target = progressOf[status] ?? progress;
		const step = (reduce ? 1e9 : 1 / (top * (stageDuration / 1000))) * dt;
		// going back (a retry) snaps to the start instead of un-sharpening slowly
		progress = target < progress || target - progress <= step ? target : progress + step;

		const context = canvas.getContext('2d');
		if (context) {
			const position = progress * top;
			const level = Math.min(top, Math.floor(position + 1e-6));
			const fraction = position - level;
			context.globalAlpha = 1;
			context.drawImage(mosaic.levels[level], 0, 0);
			if (level < top && fraction > 0) {
				// the next level wipes in from the top behind a feathered edge
				const edge = edgeHeight * dpr;
				const front = fraction * (mosaic.height + edge) - edge / 2;
				const solid = Math.max(0, Math.floor(front - edge / 2));
				const next = mosaic.levels[level + 1];
				if (solid > 0) context.drawImage(next, 0, 0, mosaic.width, solid, 0, 0, mosaic.width, solid);
				const strip = edge / edgeStrips;
				for (let k = 0; k < edgeStrips; k++) {
					const y = front - edge / 2 + k * strip;
					if (y + strip <= 0 || y >= mosaic.height) continue;
					const t = 1 - (k + 0.5) / edgeStrips;
					context.globalAlpha = t * t * (3 - 2 * t);
					const from = Math.max(0, y);
					const height = Math.min(mosaic.height, y + strip) - from;
					if (height > 0) context.drawImage(next, 0, from, mosaic.width, height, 0, from, mosaic.width, height);
				}
				context.globalAlpha = 1;
				if (sweep && !reduce && mosaic.glint && front > 0 && front < mosaic.height) {
					context.fillStyle = mosaic.glint;
					context.globalAlpha = 0.12;
					context.fillRect(0, front - 2 * dpr, mosaic.width, 4 * dpr);
					context.globalAlpha = 0.3;
					context.fillRect(0, front - dpr, mosaic.width, 2 * dpr);
					context.globalAlpha = 1;
				}
			}
		}

		const done = progress >= 1;
		if (done !== finished) resolved = finished = done;
		const keep = (!reduce && working.has(status)) || Math.abs(target - progress) > 0.0005;
		frame = keep ? requestAnimationFrame(paint) : 0;
		if (!keep) last = 0;
	}

	function wake() {
		if (!frame) frame = requestAnimationFrame(paint);
	}

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	$effect(() => {
		void [status, showStatus, hideAfter];
		chip = showStatus;
		if (showStatus && status === 'complete' && hideAfter > 0) {
			const timer = setTimeout(() => (chip = false), hideAfter);
			return () => clearTimeout(timer);
		}
	});

	// start sharpening once the image is decoded, and again whenever a new one loads
	$effect(() => {
		void children;
		const image = print.querySelector('img');
		if (!image) {
			covered = false;
			return;
		}
		const start = () => {
			covered = true;
			wake();
		};
		if (image.complete && image.naturalWidth) start();
		// load does not bubble, so listen while it travels down
		print.addEventListener('load', start, true);
		return () => print.removeEventListener('load', start, true);
	});

	$effect(() => {
		void [status, width, aspectRatio, reduce];
		untrack(wake);
	});

	$effect(() => () => cancelAnimationFrame(frame));
</script>

{#snippet symbol(name: keyof typeof icons, size: number, stroke: number)}
	<svg
		viewBox="0 0 24 24"
		width={size}
		height={size}
		fill="none"
		stroke="currentColor"
		stroke-width={stroke}
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		{#each icons[name] as d (d)}<path {d} />{/each}
	</svg>
{/snippet}

<div
	class={['refine-frame', className]}
	role="img"
	aria-label={text}
	aria-busy={active || undefined}
	data-status={status}
	data-sweep={(sweep && active) || undefined}
	data-covered={covered || undefined}
	data-resolved={(covered && resolved) || undefined}
	style:--rf-w="{width}px"
	style:--rf-aspect={aspectRatio}
	style:--rf-radius="{radius}px"
	style:--rf-bg={background}
	style:--rf-ink={color}
	style:--rf-stage="{stageDuration}ms"
	style:--rf-blur="{covered ? 0 : look.blur}px"
	style:--rf-sat={look.saturation}
	style:--rf-scale={covered ? 1 : look.scale}
	style:--rf-opacity={look.opacity}
>
	<div class="stage" aria-hidden="true">
		<div bind:this={print} class="print">
			{#if typeof children === 'function'}{@render children()}{:else}{children ?? ''}{/if}
		</div>
		<canvas bind:this={canvas} class="mosaic"></canvas>
	</div>
	<div class="sweep" aria-hidden="true"></div>
	{#if chip}
		<div class="chip" aria-hidden="true">
			<span class="chip-icon" data-kind={active ? 'spin' : status}>
				{#if status === 'complete'}
					{@render symbol('tick', 13, 2.5)}
				{:else if status === 'error'}
					{@render symbol('alert', 13, 2.2)}
				{:else}
					{@render symbol('spinner', 13, 2.2)}
				{/if}
			</span>
			<span class="chip-label">{text}</span>
		</div>
	{/if}
	{#if status === 'error' && onRetry}
		<button type="button" class="retry" onclick={onRetry}>
			{@render symbol('refresh', 14, 2.2)}
			<span>{retryLabel}</span>
		</button>
	{/if}
	<span class="sr-only" role="status">{text}</span>
</div>

<style>
	.refine-frame {
		position: relative;
		isolation: isolate;
		width: var(--rf-w);
		max-width: 100%;
		aspect-ratio: var(--rf-aspect);
		overflow: hidden;
		border-radius: var(--rf-radius);
		background: var(--rf-bg);
		color: var(--rf-ink);
		font-family: inherit;
		font-size: 12px;
		font-weight: 500;
		line-height: 1;
	}
	.stage {
		position: absolute;
		inset: 0;
		opacity: var(--rf-opacity);
		filter: blur(var(--rf-blur)) saturate(var(--rf-sat));
		transform: scale(var(--rf-scale));
		transition:
			opacity var(--rf-stage) cubic-bezier(0.23, 1, 0.32, 1),
			filter var(--rf-stage) cubic-bezier(0.23, 1, 0.32, 1),
			transform var(--rf-stage) cubic-bezier(0.23, 1, 0.32, 1);
	}
	[data-status='queued'] .stage {
		animation: wait 2.4s ease-in-out infinite;
	}
	.print {
		width: 100%;
		height: 100%;
		transition: opacity var(--rf-stage) ease;
	}
	.print > :global(*) {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	[data-covered] .print {
		opacity: 0;
	}
	[data-resolved] .print {
		opacity: 1 !important;
	}
	.mosaic {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--rf-stage) ease;
	}
	[data-covered] .mosaic {
		opacity: 1;
	}
	[data-resolved] .mosaic {
		opacity: 0 !important;
	}
	.sweep {
		position: absolute;
		inset: 0;
		background: linear-gradient(
			115deg,
			transparent 38%,
			color-mix(in srgb, var(--rf-ink) 14%, transparent) 50%,
			transparent 62%
		);
		background-size: 260% 100%;
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--rf-stage) ease;
	}
	[data-sweep] .sweep {
		opacity: 1;
		animation: sweep 2.2s linear infinite;
	}
	[data-covered] .sweep {
		opacity: 0 !important;
		animation: none !important;
	}

	.chip {
		position: absolute;
		bottom: 10px;
		left: 10px;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 26px;
		padding: 0 10px 0 8px;
		border-radius: var(--nu-radius-control, 4px);
		background: color-mix(in srgb, var(--rf-bg) 72%, transparent);
		backdrop-filter: blur(8px);
		pointer-events: none;
		animation: chip-in 200ms cubic-bezier(0.23, 1, 0.32, 1) both;
	}
	.chip-icon {
		display: inline-flex;
		color: color-mix(in srgb, var(--rf-ink) 80%, transparent);
	}
	.chip-icon[data-kind='spin'] {
		animation: spin 1.1s linear infinite;
	}
	.chip-icon[data-kind='error'] {
		color: var(--nu-danger-text, #b91c1c);
	}
	.chip-label {
		animation: label 200ms ease both;
	}

	.retry {
		position: absolute;
		top: 50%;
		left: 50%;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 32px;
		padding: 0 14px 0 12px;
		border: 0;
		border-radius: var(--nu-radius-control, 4px);
		background: color-mix(in srgb, var(--rf-ink) 14%, var(--rf-bg));
		color: var(--rf-ink);
		font-family: inherit;
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
		outline: none;
		translate: -50% -50%;
		-webkit-tap-highlight-color: transparent;
		animation: retry-in 200ms cubic-bezier(0.23, 1, 0.32, 1) both;
		transition:
			scale 160ms cubic-bezier(0.23, 1, 0.32, 1),
			background-color 150ms ease;
	}
	.retry:active {
		scale: 0.96;
	}
	.retry:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--rf-ink) 45%, transparent);
		outline-offset: 2px;
	}
	@media (hover: hover) and (pointer: fine) {
		.retry:hover {
			background: color-mix(in srgb, var(--rf-ink) 20%, var(--rf-bg));
		}
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	@keyframes sweep {
		from {
			background-position: 130% 0;
		}
		to {
			background-position: -130% 0;
		}
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@keyframes label {
		from {
			opacity: 0;
			filter: blur(2px);
		}
	}
	@keyframes wait {
		0%,
		100% {
			opacity: 0.45;
		}
		50% {
			opacity: 0.65;
		}
	}
	@keyframes chip-in {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
	}
	@keyframes retry-in {
		from {
			opacity: 0;
			scale: 0.96;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.stage {
			transition: opacity var(--rf-stage) ease;
		}
		[data-status='queued'] .stage {
			animation: none;
		}
		[data-sweep] .sweep {
			opacity: 0;
			animation: none;
		}
		.chip {
			animation: none;
		}
		.chip-icon[data-kind='spin'] {
			animation: none;
		}
		.retry {
			animation: none;
		}
		.retry:active {
			scale: 1;
		}
	}
</style>
