<script module lang="ts">
	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smoothstep = (from: number, to: number, value: number) => {
		const t = clamp((value - from) / (to - from || 1e-6), 0, 1);
		return t * t * (3 - 2 * t);
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'children'> {
		/** Image or video URL shown in the frame. */
		src?: string;
		mediaType?: 'image' | 'video';
		/** Frame shown while the video loads. */
		poster?: string;
		alt?: string;
		/** Headline over the frame that lifts away as the media opens. */
		title?: string;
		/** Small cue under the resting frame, gone as soon as scrolling starts. */
		scrollHint?: string;
		/** Width of the resting frame, in % of the stage. */
		startWidth?: number;
		/** Height of the resting frame, in % of the stage. */
		startHeight?: number;
		/** Corner radius at rest, in px. */
		startRadius?: number;
		/** Corner radius once full, in px. */
		endRadius?: number;
		/** Zoom of the media at rest; it eases back to 1 as the frame opens. */
		mediaZoom?: number;
		/** Scroll length of the expansion, in stage heights. */
		scrollDistance?: number;
		/** Extra scroll the frame stays full before it moves on, in stage heights. */
		holdDistance?: number;
		/** Follow time in seconds; 0 locks the frame to the scrollbar. */
		smoothing?: number;
		/** Strength of the scrim that fades in behind the overlay, 0 to 1. */
		overlayScrim?: number;
		/** Follow the page scroll instead of scrolling inside the component. */
		useWindowScroll?: boolean;
		enabled?: boolean;
		/** Fades in over the media once it fills the stage. */
		children?: Snippet;
	}

	let {
		src = '',
		mediaType = 'image',
		poster = '',
		alt = '',
		title = '',
		scrollHint = '',
		startWidth = 42,
		startHeight = 58,
		startRadius = 24,
		endRadius = 0,
		mediaZoom = 1.35,
		scrollDistance = 1.2,
		holdDistance = 0.35,
		smoothing = 0.1,
		overlayScrim = 0.45,
		useWindowScroll = false,
		enabled = true,
		children,
		class: className,
		...rest
	}: Props = $props();

	let root: HTMLDivElement;
	let track: HTMLDivElement;
	let progress = $state(0);
	let stageHeight = $state(0);
	let titleSize = $state(64);

	const open = $derived(smoothstep(0, 1, progress));
	const titleOut = $derived(smoothstep(0.4, 0.88, progress));
	const hintOut = $derived(smoothstep(0, 0.12, progress));
	const overlayIn = $derived(smoothstep(0.68, 1, progress));
	const clip = $derived.by(() => {
		const inset = (start: number) => Math.max(0, (100 - start) * (1 - open)) / 2;
		const radius = startRadius + (endRadius - startRadius) * open;
		return `inset(${inset(startHeight)}% ${inset(startWidth)}% round ${radius}px)`;
	});
	const trackHeight = $derived(
		stageHeight * (1 + Math.max(0, scrollDistance) + Math.max(0, holdDistance))
	);

	$effect(() => {
		const windowScroll = useWindowScroll;
		const span = Math.max(0.01, scrollDistance);
		const active = enabled;
		const lag = smoothing;
		void holdDistance;
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const scroller = windowScroll ? window : root;
		let height = 0;
		let current = 0;
		let target = 0;
		let frame = 0;

		const read = () => {
			if (!active) return 1;
			if (!height) return 0;
			const scrolled = windowScroll ? -track.getBoundingClientRect().top : root.scrollTop;
			return clamp(scrolled / (height * span), 0, 1);
		};
		const measure = () => {
			const next = windowScroll ? innerHeight : root.clientHeight;
			if (next <= 0) return;
			height = stageHeight = next;
			titleSize = clamp((root.clientWidth || next) * 0.075, 20, 84);
		};
		const tick = () => {
			current += (target - current) * (1 - Math.exp(-1 / (60 * lag)));
			if (Math.abs(target - current) < 0.0004) current = target;
			progress = current;
			frame = current === target ? 0 : requestAnimationFrame(tick);
		};
		const onScroll = () => {
			target = read();
			if (lag <= 0 || still) progress = current = target;
			else if (!frame) frame = requestAnimationFrame(tick);
		};
		const snap = () => {
			measure();
			progress = current = target = read();
		};

		snap();
		scroller.addEventListener('scroll', onScroll, { passive: true });
		addEventListener('resize', snap);
		const observer = new ResizeObserver(snap);
		observer.observe(root);
		return () => {
			cancelAnimationFrame(frame);
			scroller.removeEventListener('scroll', onScroll);
			removeEventListener('resize', snap);
			observer.disconnect();
		};
	});
</script>

<div
	bind:this={root}
	class={['scroll-expand', { contained: !useWindowScroll }, className]}
	{...rest}
>
	<div bind:this={track} class="track" style:height={trackHeight ? `${trackHeight}px` : undefined}>
		<div
			class="stage"
			style:height={stageHeight ? `${stageHeight}px` : undefined}
			style:--se-title-size="{titleSize}px"
		>
			<div class="frame" style:clip-path={clip}>
				{#if mediaType === 'video'}
					<video
						class="media"
						style:transform="scale({mediaZoom + (1 - mediaZoom) * open})"
						{src}
						{poster}
						autoplay
						muted
						loop
						playsinline
					></video>
				{:else}
					<img
						class="media"
						style:transform="scale({mediaZoom + (1 - mediaZoom) * open})"
						{src}
						{alt}
						draggable="false"
					/>
				{/if}
				<div class="scrim" style:opacity={overlayScrim * open}></div>
				{#if children}
					<div
						class="overlay"
						style:opacity={overlayIn}
						style:transform="translate3d(0, {18 * (1 - overlayIn)}px, 0)"
					>
						{@render children()}
					</div>
				{/if}
			</div>
			{#if title}
				<div
					class="title"
					style:opacity={1 - titleOut}
					style:transform="translate3d(0, {-28 * titleOut}px, 0) scale({1 + 0.06 * titleOut})"
				>
					{title}
				</div>
			{/if}
			{#if scrollHint}
				<div
					class="hint"
					style:opacity={1 - hintOut}
					style:transform="translate3d(0, {8 * hintOut}px, 0)"
				>
					{scrollHint}
				</div>
			{/if}
		</div>
	</div>
</div>

<style>
	.scroll-expand {
		position: relative;
		width: 100%;
		height: 100%;
	}
	.contained {
		overflow-x: hidden;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: none;
	}
	.contained::-webkit-scrollbar {
		display: none;
	}
	.track {
		position: relative;
		width: 100%;
	}
	.stage {
		position: sticky;
		top: 0;
		width: 100%;
		overflow: hidden;
	}
	.frame {
		position: absolute;
		inset: 0;
		will-change: clip-path;
	}
	.media {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		transform-origin: center;
		user-select: none;
		will-change: transform;
	}
	.scrim {
		position: absolute;
		inset: 0;
		background: linear-gradient(
			to top,
			rgb(0 0 0 / 0.75),
			rgb(0 0 0 / 0.1) 45%,
			rgb(0 0 0 / 0.35)
		);
		pointer-events: none;
	}
	.overlay {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 6%;
		text-align: center;
		will-change: opacity, transform;
	}
	.title {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		margin: 0;
		padding-inline: 6%;
		color: #fff;
		font-family: var(--nu-font-heading, inherit);
		font-size: var(--se-title-size);
		font-weight: 700;
		line-height: 1;
		letter-spacing: -0.03em;
		text-align: center;
		text-shadow: 0 2px 24px rgb(0 0 0 / 0.45);
		pointer-events: none;
		will-change: opacity, transform;
	}
	.hint {
		position: absolute;
		inset-inline: 0;
		bottom: 20px;
		color: rgb(255 255 255 / 0.55);
		font-size: 0.8125rem;
		letter-spacing: 0.02em;
		text-align: center;
		pointer-events: none;
		will-change: opacity, transform;
	}
</style>
