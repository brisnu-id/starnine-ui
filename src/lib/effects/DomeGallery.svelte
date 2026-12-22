<script module lang="ts">
	export type DomeGalleryImage = string | { src: string; alt?: string };

	type Tile = { src: string; alt: string; x: number; y: number; sizeX: number; sizeY: number };
	type Box = { left: number; top: number; width: number; height: number };
	type Opened = {
		/** The dome item and its image, hidden while the enlarged copy is out. */
		item: HTMLElement;
		image: HTMLElement;
		src: string;
		alt: string;
		/** Where the image sat when clicked, and where the viewer frame is; both relative to the gallery. */
		from: Box;
		frame: Box;
		at: number;
	};

	export const DEFAULT_IMAGES: DomeGalleryImage[] = [
		{ src: '/effects/demo/day-sky.webp', alt: 'Langit senja' },
		{ src: '/effects/demo/night-sky.webp', alt: 'Langit malam berawan' },
		{ src: '/effects/demo/day-landscape.webp', alt: 'Ladang bunga kuning' },
		{ src: '/effects/demo/night-landscape.webp', alt: 'Ladang di bawah bulan' },
		{ src: '/effects/demo/day-portrait.webp', alt: 'Dermaga di atas laut' },
		{ src: '/effects/demo/night-portrait.webp', alt: 'Pemandangan malam hari' }
	];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const wrapFull = (degrees: number) => ((degrees % 360) + 360) % 360;
	const wrapHalf = (degrees: number) => wrapFull(degrees + 180) - 180;
	const px = (value: number) => `${value}px`;

	/** Five rows in every column, columns offset like bricks, images dealt round-robin without neighbours repeating. */
	function layoutTiles(pool: DomeGalleryImage[], columns: number): Tile[] {
		const evenRows = [-4, -2, 0, 2, 4];
		const oddRows = [-3, -1, 1, 3, 5];
		const spots = Array.from({ length: columns }, (_, column) => -37 + column * 2).flatMap(
			(x, column) =>
				(column % 2 === 0 ? evenRows : oddRows).map((y) => ({ x, y, sizeX: 2, sizeY: 2 }))
		);
		const sources = pool.map((image) =>
			typeof image === 'string'
				? { src: image, alt: '' }
				: { src: image.src || '', alt: image.alt || '' }
		);
		if (!sources.length) return spots.map((spot) => ({ ...spot, src: '', alt: '' }));
		const dealt = spots.map((_, index) => sources[index % sources.length]);
		for (let i = 1; i < dealt.length; i++) {
			if (dealt[i].src !== dealt[i - 1].src) continue;
			const swap = dealt.findIndex((candidate, j) => j > i && candidate.src !== dealt[i].src);
			if (swap > 0) [dealt[i], dealt[swap]] = [dealt[swap], dealt[i]];
		}
		return spots.map((spot, index) => ({ ...spot, ...dealt[index] }));
	}

	/** The dome rotation that puts a tile where it is, in degrees. */
	function restingAngle(tile: Tile, segments: number) {
		const unit = 360 / segments / 2;
		return { y: unit * (tile.x + (tile.sizeX - 1) / 2), x: unit * (tile.y - (tile.sizeY - 1) / 2) };
	}

	const toBox = (rect: DOMRect, origin: DOMRect): Box => ({
		left: rect.left - origin.left,
		top: rect.top - origin.top,
		width: rect.width,
		height: rect.height
	});
</script>

<script lang="ts">
	import { tick } from 'svelte';

	interface Props {
		images?: DomeGalleryImage[];
		/** Dome radius as a share of the basis size. */
		fit?: number;
		/** What `fit` is measured against; auto picks the width for wide boxes and the shorter side otherwise. */
		fitBasis?: 'auto' | 'min' | 'max' | 'width' | 'height';
		/** Smallest and largest dome radius, in px. */
		minRadius?: number;
		maxRadius?: number;
		/** Padding around the enlarged image, as a share of the shorter side. */
		padFactor?: number;
		/** Colour the edges of the dome fade into; match the page behind it. */
		overlayBlurColor?: string;
		/** Furthest the dome can tilt up or down, in degrees. */
		maxVerticalRotationDeg?: number;
		/** Pixels of drag per degree of rotation. */
		dragSensitivity?: number;
		/** Duration of the enlarge and close animation. */
		enlargeTransitionMs?: number;
		/** Tiles around the dome. */
		segments?: number;
		/** How long a flick keeps spinning, 0 to 1. */
		dragDampening?: number;
		/** Size of the enlarged image; any CSS length. */
		openedImageWidth?: string;
		openedImageHeight?: string;
		/** Corner radius of the tiles. */
		imageBorderRadius?: string;
		openedImageBorderRadius?: string;
		grayscale?: boolean;
		class?: string;
	}

	let {
		images = DEFAULT_IMAGES,
		fit = 0.5,
		fitBasis = 'auto',
		minRadius = 600,
		maxRadius = Infinity,
		padFactor = 0.25,
		overlayBlurColor = '#0a0a0a',
		maxVerticalRotationDeg = 5,
		dragSensitivity = 20,
		enlargeTransitionMs = 300,
		segments = 35,
		dragDampening = 2,
		openedImageWidth = '400px',
		openedImageHeight = '400px',
		imageBorderRadius = '30px',
		openedImageBorderRadius = '30px',
		grayscale = true,
		class: className
	}: Props = $props();

	let root: HTMLDivElement;
	let main: HTMLDivElement;
	let sphere: HTMLDivElement;
	let frame: HTMLDivElement;
	let enlarged = $state<HTMLDivElement>();
	let box = $state({ width: 0, height: 0 });
	let opened = $state.raw<Opened>();
	let enlarging = $state(false);

	const tiles = $derived(layoutTiles(images, segments));
	const dome = $derived.by(() => {
		const [width, height] = [Math.max(1, box.width), Math.max(1, box.height)];
		const shorter = Math.min(width, height);
		const basis = {
			min: shorter,
			max: Math.max(width, height),
			width,
			height,
			auto: width / height >= 1.3 ? width : shorter
		}[fitBasis];
		const radius = clamp(Math.min(basis * fit, height * 1.35), minRadius, maxRadius);
		return { radius: Math.round(radius), pad: Math.max(8, Math.round(shorter * padFactor)) };
	});

	// ---- dragging, with momentum ----

	const rotation = { x: 0, y: 0 };
	let origin = { x: 0, y: 0, rotationX: 0, rotationY: 0 };
	let last = { x: 0, y: 0, time: 0 };
	let velocity = { x: 0, y: 0 };
	let dragging = false;
	let moved = false;
	let touch = false;
	let coast = 0;
	// what the dome is doing with an image: nothing, growing, shown, or shrinking back
	let phase: 'idle' | 'opening' | 'open' | 'closing' = 'idle';

	function turn(x: number, y: number) {
		[rotation.x, rotation.y] = [x, y];
		sphere.style.transform = `translateZ(calc(var(--radius) * -1)) rotateX(${x}deg) rotateY(${y}deg)`;
	}

	function stopCoasting() {
		cancelAnimationFrame(coast);
		coast = 0;
	}

	function coastFrom(vx: number, vy: number) {
		const limit = 1.4;
		let [dx, dy] = [clamp(vx, -limit, limit) * 80, clamp(vy, -limit, limit) * 80];
		const damping = clamp(dragDampening, 0, 1);
		const friction = 0.94 + 0.055 * damping;
		const cutoff = 0.015 - 0.01 * damping;
		const maxFrames = Math.round(90 + 270 * damping);
		let frames = 0;
		const step = () => {
			dx *= friction;
			dy *= friction;
			if ((Math.abs(dx) < cutoff && Math.abs(dy) < cutoff) || ++frames > maxFrames) {
				coast = 0;
				return;
			}
			turn(
				clamp(rotation.x - dy / 200, -maxVerticalRotationDeg, maxVerticalRotationDeg),
				wrapHalf(rotation.y + dx / 200)
			);
			coast = requestAnimationFrame(step);
		};
		stopCoasting();
		coast = requestAnimationFrame(step);
	}

	function onpointerdown(event: PointerEvent) {
		if (opened) return;
		stopCoasting();
		touch = event.pointerType === 'touch';
		main.setPointerCapture?.(event.pointerId);
		[dragging, moved] = [true, false];
		origin = { x: event.clientX, y: event.clientY, rotationX: rotation.x, rotationY: rotation.y };
		last = { x: event.clientX, y: event.clientY, time: performance.now() };
		velocity = { x: 0, y: 0 };
	}

	function onpointermove(event: PointerEvent) {
		if (!dragging) return;
		const [dx, dy] = [event.clientX - origin.x, event.clientY - origin.y];
		if (!moved && dx * dx + dy * dy > 16) moved = true;
		turn(
			clamp(
				origin.rotationX - dy / dragSensitivity,
				-maxVerticalRotationDeg,
				maxVerticalRotationDeg
			),
			origin.rotationY + dx / dragSensitivity
		);
		const now = performance.now();
		const elapsed = Math.max(1, now - last.time);
		velocity = { x: (event.clientX - last.x) / elapsed, y: (event.clientY - last.y) / elapsed };
		last = { x: event.clientX, y: event.clientY, time: now };
	}

	function onpointerup(event: PointerEvent) {
		if (!dragging) return;
		dragging = false;
		const tap =
			!moved && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) <= (touch ? 10 : 6);
		// the pointer is captured, so the event target is the gallery itself: ask what is under it
		const image = document
			.elementFromPoint(event.clientX, event.clientY)
			?.closest<HTMLElement>('[data-tile]');
		if (tap && image && !opened) open(image);
		else if (Math.abs(velocity.x) > 0.005 || Math.abs(velocity.y) > 0.005) {
			if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
				coastFrom(velocity.x, velocity.y);
		}
		moved = false;
	}

	// ---- enlarging an image ----

	async function open(image: HTMLElement) {
		const item = image.parentElement;
		const tile = tiles[Number(image.dataset.tile)];
		if (phase !== 'idle' || !item || !tile) return;

		// how far to turn this item so it faces the viewer, whichever way the dome is rotated
		const resting = restingAngle(tile, segments);
		let turnY = -(wrapFull(resting.y) + wrapFull(rotation.y)) % 360;
		if (turnY < -180) turnY += 360;
		const turnX = -resting.x - rotation.x;

		// the image's rectangle as seen now: an unrotated stand-in, since the real one is skewed by the dome
		const stand = document.createElement('div');
		stand.style.cssText = `position:absolute;inset:10px;opacity:0;pointer-events:none;transform:rotateX(${-resting.x}deg) rotateY(${-resting.y}deg)`;
		item.append(stand);
		const seen = stand.getBoundingClientRect();
		stand.remove();
		const space = main.getBoundingClientRect();
		const target = frame.getBoundingClientRect();
		if (seen.width <= 0) return;

		phase = 'opening';
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const ms = still ? 0 : enlargeTransitionMs;
		item.style.setProperty('--turn-y', `${turnY}deg`);
		item.style.setProperty('--turn-x', `${turnX}deg`);
		image.style.visibility = 'hidden';
		opened = {
			item,
			image,
			src: tile.src,
			alt: tile.alt,
			from: toBox(seen, space),
			frame: toBox(target, space),
			at: performance.now()
		};
		await tick();
		const copy = enlarged;
		if (!copy || !opened) return;
		enlarging = true;

		// grow from the clicked image to the frame
		const { from, frame: to } = opened;
		const grow = copy.animate(
			[
				{
					transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width || 1}, ${from.height / to.height || 1})`,
					opacity: 0
				},
				{ transform: 'none', opacity: 1 }
			],
			{ duration: ms, easing: 'ease', fill: 'both' }
		);
		try {
			await grow.finished;
		} catch {
			return;
		}
		if (phase !== 'opening') return;
		phase = 'open';

		// then settle at the requested size, centred on the frame
		if (!openedImageWidth && !openedImageHeight) return;
		const [width, height] = [openedImageWidth || px(to.width), openedImageHeight || px(to.height)];
		[copy.style.width, copy.style.height] = [width, height];
		const size = copy.getBoundingClientRect();
		[copy.style.width, copy.style.height] = [px(to.width), px(to.height)];
		copy.animate(
			[
				{ left: px(to.left), top: px(to.top), width: px(to.width), height: px(to.height) },
				{
					left: px(to.left + (to.width - size.width) / 2),
					top: px(to.top + (to.height - size.height) / 2),
					width,
					height
				}
			],
			{ duration: ms, easing: 'ease', fill: 'forwards' }
		);
	}

	async function close() {
		const current = opened;
		const copy = enlarged;
		if (!current || !copy || (phase !== 'opening' && phase !== 'open')) return;
		if (performance.now() - current.at < 250) return;
		phase = 'closing';
		const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : enlargeTransitionMs;

		// fly from wherever it is now back to the image it came from
		const space = main.getBoundingClientRect();
		const now = toBox(copy.getBoundingClientRect(), space);
		copy.getAnimations().forEach((animation) => animation.cancel());
		Object.assign(copy.style, {
			left: px(now.left),
			top: px(now.top),
			width: px(now.width),
			height: px(now.height)
		});
		const { from } = current;
		const back = copy.animate(
			[
				{ opacity: 1 },
				{
					left: px(from.left),
					top: px(from.top),
					width: px(from.width),
					height: px(from.height),
					opacity: 0
				}
			],
			{ duration: ms, easing: 'ease-out', fill: 'forwards' }
		);
		try {
			await back.finished;
		} catch {
			return;
		}

		// put the dome item back without animating it, then fade its image in
		const { item, image } = current;
		item.style.transition = 'none';
		item.style.removeProperty('--turn-y');
		item.style.removeProperty('--turn-x');
		void item.offsetWidth;
		item.style.transition = '';
		image.style.visibility = '';
		image.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: 'ease-out' });
		opened = undefined;
		enlarging = false;
		phase = 'idle';
	}

	function onkeydown(event: KeyboardEvent, image: HTMLElement) {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		open(image);
	}

	$effect(() => {
		const observer = new ResizeObserver(([entry]) => {
			box = { width: entry.contentRect.width, height: entry.contentRect.height };
		});
		observer.observe(root);
		const onWindowKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
		addEventListener('keydown', onWindowKey);
		return () => {
			observer.disconnect();
			removeEventListener('keydown', onWindowKey);
			stopCoasting();
		};
	});
</script>

<div
	bind:this={root}
	class={['dome-gallery', className]}
	data-enlarging={enlarging || undefined}
	style:--segments={segments}
	style:--radius={px(dome.radius)}
	style:--viewer-pad={px(dome.pad)}
	style:--overlay={overlayBlurColor}
	style:--tile-radius={imageBorderRadius}
	style:--image-filter={grayscale ? 'grayscale(1)' : 'none'}
>
	<div
		bind:this={main}
		class="main"
		{onpointerdown}
		{onpointermove}
		{onpointerup}
		onpointercancel={onpointerup}
		role="presentation"
	>
		<div class="stage">
			<div bind:this={sphere} class="sphere">
				{#each tiles as tile, index (`${tile.x},${tile.y},${index}`)}
					<div
						class="item"
						style:--offset-x={tile.x}
						style:--offset-y={tile.y}
						style:--size-x={tile.sizeX}
						style:--size-y={tile.sizeY}
					>
						<div
							class="tile"
							data-tile={index}
							role="button"
							tabindex="0"
							aria-label={tile.alt || 'Buka gambar'}
							onkeydown={(event) => onkeydown(event, event.currentTarget)}
							onclick={(event) => event.detail === 0 && open(event.currentTarget)}
						>
							<img src={tile.src} alt={tile.alt} draggable="false" />
						</div>
					</div>
				{/each}
			</div>
		</div>
		<div class="vignette"></div>
		<div class="ring"></div>
		<div class="fade top"></div>
		<div class="fade bottom"></div>
		<div class="viewer">
			<button
				type="button"
				class="scrim"
				aria-label="Tutup gambar"
				tabindex={enlarging ? 0 : -1}
				onclick={close}
			></button>
			<div bind:this={frame} class="frame"></div>
			{#if opened}
				<div
					bind:this={enlarged}
					class="enlarged"
					style:left={px(opened.frame.left)}
					style:top={px(opened.frame.top)}
					style:width={px(opened.frame.width)}
					style:height={px(opened.frame.height)}
					style:border-radius={openedImageBorderRadius}
				>
					<img src={opened.src} alt={opened.alt} />
				</div>
			{/if}
		</div>
	</div>
</div>

<style>
	.dome-gallery {
		--radius: 520px;
		--viewer-pad: 72px;
		--circ: calc(var(--radius) * 3.14);
		--step: calc((360deg / var(--segments)) / 2);
		--item-width: calc(var(--circ) / var(--segments));
		--item-height: calc(var(--circ) / var(--segments));

		position: relative;
		width: 100%;
		height: 100%;
	}
	.main {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		overflow: hidden;
		-webkit-user-select: none;
		user-select: none;
		touch-action: none;
	}
	.stage {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		margin: auto;
		perspective: calc(var(--radius) * 2);
		perspective-origin: 50% 50%;
	}
	.sphere {
		position: absolute;
		transform: translateZ(calc(var(--radius) * -1));
		transform-style: preserve-3d;
		will-change: transform;
	}
	.item {
		position: absolute;
		inset: -999px;
		width: calc(var(--item-width) * var(--size-x));
		height: calc(var(--item-height) * var(--size-y));
		margin: auto;
		backface-visibility: hidden;
		transform-origin: 50% 50%;
		transform-style: preserve-3d;
		transition: transform 300ms;
		/* --turn-* is added while an image is enlarged, to bring its item to the front */
		transform: rotateY(
				calc(var(--step) * (var(--offset-x) + (var(--size-x) - 1) / 2) + var(--turn-y, 0deg))
			)
			rotateX(calc(var(--step) * (var(--offset-y) - (var(--size-y) - 1) / 2) + var(--turn-x, 0deg)))
			translateZ(var(--radius));
	}
	.tile {
		position: absolute;
		inset: 10px;
		display: block;
		overflow: hidden;
		border-radius: var(--tile-radius, 12px);
		background: #e5e5e5;
		backface-visibility: hidden;
		cursor: pointer;
		pointer-events: auto;
		transform: translateZ(0);
		transform-style: preserve-3d;
		transition: transform 300ms;
	}
	.tile:focus-visible {
		outline: 3px solid var(--nu-brand-400, #3dca8f);
		outline-offset: -3px;
	}
	.tile img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		backface-visibility: hidden;
		filter: var(--image-filter, none);
		pointer-events: none;
	}

	.vignette,
	.ring {
		position: absolute;
		inset: 0;
		z-index: 3;
		margin: auto;
		pointer-events: none;
	}
	.vignette {
		background-image: radial-gradient(transparent 65%, var(--overlay) 100%);
	}
	.ring {
		-webkit-mask-image: radial-gradient(transparent 70%, var(--overlay) 90%);
		mask-image: radial-gradient(transparent 70%, var(--overlay) 90%);
		-webkit-backdrop-filter: blur(3px);
		backdrop-filter: blur(3px);
	}
	.fade {
		position: absolute;
		inset-inline: 0;
		z-index: 5;
		height: 120px;
		background: linear-gradient(to bottom, transparent, var(--overlay));
		pointer-events: none;
	}
	.fade.top {
		top: 0;
		rotate: 180deg;
	}
	.fade.bottom {
		bottom: 0;
	}

	.viewer {
		position: absolute;
		inset: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: var(--viewer-pad);
		pointer-events: none;
	}
	.scrim {
		position: absolute;
		inset: 0;
		z-index: 10;
		padding: 0;
		border: 0;
		background: rgb(0 0 0 / 0.4);
		-webkit-backdrop-filter: blur(3px);
		backdrop-filter: blur(3px);
		opacity: 0;
		pointer-events: none;
		transition: opacity 500ms;
	}
	[data-enlarging] .scrim {
		opacity: 1;
		pointer-events: all;
		cursor: zoom-out;
	}
	/* where the enlarged image grows to; the image itself is positioned to match */
	.frame {
		display: flex;
		height: 100%;
		aspect-ratio: 1;
	}
	.enlarged {
		position: absolute;
		z-index: 30;
		overflow: hidden;
		box-shadow: 0 10px 30px rgb(0 0 0 / 0.35);
		transform-origin: top left;
		will-change: transform, opacity;
	}
	.enlarged img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		filter: var(--image-filter, none);
	}
	@media (max-aspect-ratio: 1/1) {
		.frame {
			width: 100%;
			height: auto;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.item,
		.tile,
		.scrim {
			transition: none;
		}
	}
</style>
