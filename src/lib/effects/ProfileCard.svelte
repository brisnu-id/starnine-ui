<script module lang="ts">
	export type ProfileCardPalette = 'dark' | 'light';

	type OrientationPermission = {
		requestPermission?: () => Promise<PermissionState>;
	};

	// fine film grain for the foil glow, drawn by an SVG turbulence filter
	const grain = `url("data:image/svg+xml,${encodeURIComponent(
		"<svg xmlns='http://www.w3.org/2000/svg' width='500' height='500'><filter id='g' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0.55 0 0 0 -0.24 0.55 0 0 0 -0.24 0.55 0 0 0 -0.24 0 0 0 0 1'/></filter><rect width='100%' height='100%' filter='url(#g)'/></svg>"
	)}")`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Whether a hex colour is dark; null when it is not a hex colour. */
	function isDark(color: string): boolean | null {
		const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
		if (!match) return null;
		const hex = match[1].length === 3 ? match[1].replace(/./g, (digit) => digit + digit) : match[1];
		const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
		return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Portrait on the card; a cut-out shows the backdrop around it. */
		avatarUrl?: string;
		/** Tileable pattern; the holographic foil only shows through it. */
		iconUrl?: string;
		/** Small round image next to the handle. */
		miniAvatarUrl?: string;
		name?: string;
		title?: string;
		/** Without the @. */
		handle?: string;
		status?: string;
		/** Colour of the status dot. */
		statusColor?: string;
		contactText?: string;
		/** The footer with handle, status and contact button. */
		showUserInfo?: boolean;
		onContactClick?: () => void;
		theme?: ProfileCardPalette;
		/** Colour behind the portrait; the theme tile when left out. */
		backdropColor?: string;
		/** Corner radius of the photo, in px. */
		radius?: number;
		/** Strength of the holographic foil, 0 to 1. */
		holo?: number;
		/** Strength of the light that follows the pointer, 0 to 1. */
		glare?: number;
		enableTilt?: boolean;
		/** Maximum tilt, in degrees. */
		tiltStrength?: number;
		/** How far the portrait shifts against the card, in px. */
		parallax?: number;
		/** Tilt with the device orientation; the first tap asks for permission on iOS. */
		enableMobileTilt?: boolean;
		mobileTiltSensitivity?: number;
		/** Settle from a tilted pose when it appears. */
		intro?: boolean;
		class?: string;
	}

	let {
		avatarUrl = '',
		iconUrl,
		miniAvatarUrl,
		name = 'Budi Santoso',
		title = 'Insinyur Perangkat Lunak',
		handle = 'budisantoso',
		status = 'Daring',
		statusColor = '#19b378',
		contactText = 'Hubungi',
		showUserInfo = true,
		onContactClick,
		theme = 'dark',
		backdropColor,
		radius = 16,
		holo = 0.8,
		glare = 0.5,
		enableTilt = true,
		tiltStrength = 12,
		parallax = 8,
		enableMobileTilt = false,
		mobileTiltSensitivity = 5,
		intro = true,
		class: className
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let reduced = $state(false);

	const palette = $derived<ProfileCardPalette>(theme === 'light' ? 'light' : 'dark');
	// the foil blends differently on a light surface
	const foil = $derived<ProfileCardPalette>(
		backdropColor ? ((isDark(backdropColor) ?? palette === 'dark') ? 'dark' : 'light') : palette
	);
	const backdrop = $derived(
		backdropColor
			? `linear-gradient(180deg, color-mix(in srgb, ${backdropColor}, #ffffff 12%) 0%, color-mix(in srgb, ${backdropColor}, #000000 18%) 100%)`
			: undefined
	);
	const tilt = $derived(enableTilt && !reduced ? tiltStrength : 0);
	const shift = $derived(reduced ? 0 : parallax);

	// pointer position, -1 to 1 on both axes, chased by springs
	const x = { p: 0, v: 0, target: 0 };
	const y = { p: 0, v: 0, target: 0 };
	// how lit the card is, 0 to 1
	const light = { p: 0, target: 0 };
	const size = { width: 0, height: 0 };
	let frame = 0;
	let last = 0;
	let slowUntil = 0;
	let touchId: number | null = null;

	function write() {
		if (!root) return;
		const reach = Math.min(1, Math.hypot(x.p, y.p));
		const set = (name: string, value: string) => root!.style.setProperty(`--pc-${name}`, value);
		set('light-x', `${((x.p + 1) * 0.5 * size.width).toFixed(1)}px`);
		set('light-y', `${((y.p + 1) * 0.5 * size.height).toFixed(1)}px`);
		set('pointer-x', `${((x.p + 1) * 50).toFixed(2)}%`);
		set('pointer-y', `${((y.p + 1) * 50).toFixed(2)}%`);
		set('band-x', `${(50 + x.p * 15).toFixed(2)}%`);
		set('band-y', `${(50 + y.p * 15).toFixed(2)}%`);
		set('rotate-x', `${(y.p * tilt).toFixed(3)}deg`);
		set('rotate-y', `${(-x.p * tilt).toFixed(3)}deg`);
		set('shift-x', `${(x.p * shift).toFixed(2)}px`);
		set('shift-y', `${(y.p * shift).toFixed(2)}px`);
		set('reach', reach.toFixed(4));
		set('tilt', (reach * light.p).toFixed(4));
		set('active', light.p.toFixed(4));
	}

	function step(now: number) {
		const dt = Math.min(0.05, (now - last) / 1000 || 0);
		last = now;
		// the intro settles slowly, then the springs tighten
		const slow = now < slowUntil;
		const stiffness = slow ? 24 : 120;
		const damping = slow ? 9 : 16;
		const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
		const h = dt / steps;
		for (let i = 0; i < steps; i++)
			for (const axis of [x, y]) {
				axis.v += (stiffness * (axis.target - axis.p) - damping * axis.v) * h;
				axis.p += axis.v * h;
			}
		const tau = light.target > light.p ? 0.18 : slow ? 0.9 : 0.45;
		light.p += (light.target - light.p) * (1 - Math.exp(-dt / tau));
		write();

		const moving =
			Math.abs(x.target - x.p) > 0.0005 ||
			Math.abs(y.target - y.p) > 0.0005 ||
			Math.abs(x.v) > 0.0005 ||
			Math.abs(y.v) > 0.0005 ||
			Math.abs(light.target - light.p) > 0.002;
		if (moving) {
			frame = requestAnimationFrame(step);
			return;
		}
		// at rest: snap and stop the loop until the next input
		x.p = x.target;
		y.p = y.target;
		light.p = light.target;
		write();
		frame = 0;
	}

	function wake() {
		if (frame) return;
		last = performance.now();
		frame = requestAnimationFrame(step);
	}

	function aim(nx: number, ny: number, on = true) {
		x.target = clamp(nx, -1, 1);
		y.target = clamp(ny, -1, 1);
		light.target = on ? 1 : 0;
		slowUntil = 0;
		wake();
	}

	function aimAt(event: PointerEvent) {
		const rect = root?.getBoundingClientRect();
		if (!rect?.width || !rect.height) return;
		aim(((event.clientX - rect.left) / rect.width) * 2 - 1, ((event.clientY - rect.top) / rect.height) * 2 - 1);
	}

	const release = () => aim(0, 0, false);

	// a mouse is tracked while it hovers; touch and pen only while pressed
	function onPointerEnter(event: PointerEvent) {
		if (event.pointerType === 'mouse') aimAt(event);
	}
	function onPointerMove(event: PointerEvent) {
		if (event.pointerType === 'mouse' || event.pointerId === touchId) aimAt(event);
	}
	function onPointerLeave(event: PointerEvent) {
		if (event.pointerType === 'mouse') release();
	}
	function onPointerDown(event: PointerEvent) {
		if (event.pointerType === 'mouse') return;
		touchId = event.pointerId;
		aimAt(event);
	}
	function onPointerUp(event: PointerEvent) {
		if (event.pointerId !== touchId) return;
		touchId = null;
		release();
	}

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduced = media.matches;
		const change = () => (reduced = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	$effect(() => {
		const el = root;
		if (!el) return;
		const measure = () => {
			size.width = el.offsetWidth;
			size.height = el.offsetHeight;
			write();
		};
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		measure();

		untrack(() => {
			if (!intro || reduced) return;
			x.p = 0.62;
			y.p = -0.55;
			light.p = 1;
			slowUntil = performance.now() + 1400;
			wake();
		});

		return () => {
			cancelAnimationFrame(frame);
			frame = 0;
			observer.disconnect();
		};
	});

	// repaint when the motion settings change
	$effect(() => {
		void [tilt, shift];
		untrack(write);
	});

	$effect(() => {
		const el = root;
		if (!el || !enableMobileTilt) return;

		let listening = false;
		const onOrientation = (event: DeviceOrientationEvent) => {
			if (event.beta == null || event.gamma == null) return;
			aim(
				(event.gamma * mobileTiltSensitivity) / 150,
				((event.beta - 20) * mobileTiltSensitivity) / 150
			);
		};
		const listen = () => {
			if (listening) return;
			listening = true;
			window.addEventListener('deviceorientation', onOrientation);
		};
		const onClick = () => {
			const motion = window.DeviceOrientationEvent as unknown as OrientationPermission | undefined;
			if (typeof motion?.requestPermission !== 'function') return listen();
			motion
				.requestPermission()
				.then((state) => state === 'granted' && listen())
				.catch(() => {});
		};

		el.addEventListener('click', onClick);
		return () => {
			el.removeEventListener('click', onClick);
			window.removeEventListener('deviceorientation', onOrientation);
		};
	});
</script>

<div
	bind:this={root}
	class={['profile-card', className]}
	data-theme={palette}
	data-foil={foil}
	data-patterned={iconUrl || undefined}
	style:--pc-radius="{Math.max(0, radius)}px"
	style:--pc-backdrop={backdrop}
	style:--pc-holo={clamp(holo, 0, 1)}
	style:--pc-glare={clamp(glare, 0, 1)}
	style:--pc-parallax="{Math.max(0, parallax)}px"
	style:--pc-status={statusColor}
	style:--pc-grain={grain}
	style:--pc-pattern={iconUrl ? `url(${JSON.stringify(iconUrl)})` : undefined}
	role="presentation"
	onpointerenter={onPointerEnter}
	onpointermove={onPointerMove}
	onpointerleave={onPointerLeave}
	onpointerdown={onPointerDown}
	onpointerup={onPointerUp}
	onpointercancel={onPointerUp}
>
	<div class="body">
		<div class="tile">
			<span class="layer sheen"></span>
			<span class="layer holo">
				<span class="glow"></span>
				<span class="shift"></span>
			</span>
			{#if avatarUrl}
				<img class="photo" src={avatarUrl} alt={name || ''} loading="lazy" draggable="false" />
			{/if}
			{#if name || title}
				<span class="layer scrim"></span>
				<div class="info">
					{#if name}<h3>{name}</h3>{/if}
					{#if title}<p>{title}</p>{/if}
				</div>
			{/if}
			<span class="layer tile-rim"></span>
		</div>

		{#if showUserInfo}
			<div class="footer">
				{#if miniAvatarUrl}
					<span class="avatar">
						<img src={miniAvatarUrl} alt="" loading="lazy" draggable="false" />
					</span>
				{/if}
				<div class="meta">
					{#if handle}<span class="handle">@{handle}</span>{/if}
					{#if status}<span class="status">{status}</span>{/if}
				</div>
				{#if contactText}
					<button
						type="button"
						class="contact"
						onclick={() => onContactClick?.()}
						aria-label={name ? `${contactText} ${name}` : contactText}
					>
						<svg
							viewBox="0 0 24 24"
							width="16"
							height="16"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<rect x="2" y="4" width="20" height="16" rx="2" />
							<path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
						</svg>
						{contactText}
					</button>
				{/if}
			</div>
		{/if}

		<span class="layer glare"></span>
		<span class="layer shade"></span>
		<span class="layer rim"></span>
	</div>
</div>

<style>
	.profile-card {
		/* written on every frame by the script; these are the resting values */
		--pc-light-x: 50%;
		--pc-light-y: 50%;
		--pc-pointer-x: 50%;
		--pc-pointer-y: 50%;
		--pc-band-x: 50%;
		--pc-band-y: 50%;
		--pc-reach: 0;
		--pc-rotate-x: 0deg;
		--pc-rotate-y: 0deg;
		--pc-shift-x: 0px;
		--pc-shift-y: 0px;
		--pc-tilt: 0;
		--pc-active: 0;

		--pc-holo-gain: 0.75;
		--pc-holo-detail: 0;
		--pc-pattern: linear-gradient(#000, #000);
		--pc-pattern-size: 100% 100%;

		/* the foil spectrum: greens with one touch of violet */
		--pc-spectrum: repeating-linear-gradient(
			0deg,
			hsl(152, 100%, 73%) 5%,
			hsl(172, 100%, 69%) 10%,
			hsl(138, 100%, 69%) 15%,
			hsl(176, 100%, 76%) 20%,
			hsl(260, 100%, 76%) 25%,
			hsl(158, 100%, 76%) 30%,
			hsl(152, 100%, 73%) 35%
		);
		--pc-bars: repeating-linear-gradient(
			-45deg,
			#0a0a0a 0%,
			hsl(160, 10%, 60%) 3.8%,
			hsl(160, 29%, 66%) 4.5%,
			hsl(160, 10%, 60%) 5.2%,
			#0a0a0a 10%,
			#0a0a0a 12%
		);
		--pc-falloff: radial-gradient(
			farthest-corner circle at var(--pc-pointer-x) var(--pc-pointer-y),
			hsla(0, 0%, 0%, 0.1) 12%,
			hsla(0, 0%, 0%, 0.15) 20%,
			hsla(0, 0%, 0%, 0.25) 120%
		);
		--pc-pattern-position: calc(50% - var(--pc-shift-x) * 1.5) calc(65% - var(--pc-shift-y) * 1.5);

		position: relative;
		width: 340px;
		max-width: 100%;
		perspective: 1000px;
		touch-action: pan-y;
		-webkit-tap-highlight-color: transparent;
	}
	.profile-card[data-patterned] {
		--pc-holo-gain: 1.25;
		--pc-pattern-size: 180% auto;
	}
	.profile-card[data-patterned][data-foil='dark'] {
		--pc-holo-detail: 1;
	}

	.profile-card[data-theme='dark'] {
		--pc-frame: rgb(10 10 10 / 0.72);
		--pc-frame-edge: rgb(255 255 255 / 0.08);
		--pc-frame-highlight: rgb(255 255 255 / 0.07);
		--pc-frame-shadow:
			0 22px 44px -20px rgb(0 0 0 / 0.8), 0 6px 16px -8px rgb(0 0 0 / 0.5);
		--pc-tile: linear-gradient(180deg, #2a2a2a 0%, #141414 100%);
		--pc-tile-edge: rgb(255 255 255 / 0.07);
		--pc-tile-highlight: rgb(255 255 255 / 0.12);
		--pc-tile-shadow: 0 4px 10px -4px rgb(0 0 0 / 0.7);
		--pc-ink: #f5f5f5;
		--pc-muted: rgb(245 245 245 / 0.6);
		--pc-hover: brightness(1.12);
		--pc-press: brightness(0.8);
		--pc-shade: rgb(0 0 0 / 0.4);
	}
	.profile-card[data-theme='light'] {
		--pc-frame: rgb(244 244 244 / 0.8);
		--pc-frame-edge: rgb(10 10 10 / 0.07);
		--pc-frame-highlight: rgb(255 255 255 / 0.95);
		--pc-frame-shadow:
			0 22px 44px -22px rgb(10 10 10 / 0.3), 0 6px 16px -10px rgb(10 10 10 / 0.16);
		--pc-tile: linear-gradient(180deg, #ffffff 0%, #f4f4f4 100%);
		--pc-tile-edge: rgb(10 10 10 / 0.08);
		--pc-tile-highlight: rgb(255 255 255 / 1);
		--pc-tile-shadow: 0 4px 10px -5px rgb(10 10 10 / 0.25);
		--pc-ink: #0a0a0a;
		--pc-muted: rgb(10 10 10 / 0.6);
		--pc-hover: brightness(0.97);
		--pc-press: brightness(0.92);
		--pc-shade: rgb(10 10 10 / 0.14);
	}
	.profile-card[data-foil='dark'] {
		--pc-blend: color-dodge;
		--pc-holo-filter: hue-rotate(0deg);
		--pc-sheen: rgb(255 255 255 / 0.16);
	}
	.profile-card[data-foil='light'] {
		--pc-blend: multiply;
		--pc-holo-filter: invert(1) hue-rotate(180deg);
		--pc-sheen: rgb(255 255 255 / 0);
	}

	.body {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 10px;
		border-radius: calc(var(--pc-radius) + 10px);
		background: var(--pc-frame);
		box-shadow: var(--pc-frame-shadow);
		backdrop-filter: blur(20px) saturate(1.6);
		transform: rotateX(var(--pc-rotate-x)) rotateY(var(--pc-rotate-y));
		will-change: transform;
	}
	.tile {
		position: relative;
		isolation: isolate;
		aspect-ratio: 4 / 5;
		overflow: hidden;
		border-radius: var(--pc-radius);
		background: var(--pc-backdrop, var(--pc-tile));
		box-shadow: var(--pc-tile-shadow);
	}

	.layer {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		pointer-events: none;
	}
	.sheen {
		background: radial-gradient(
			farthest-corner circle at calc(var(--pc-light-x) - 10px) calc(var(--pc-light-y) - 10px),
			var(--pc-sheen) 0%,
			transparent 55%
		);
		opacity: calc(var(--pc-holo) * var(--pc-active));
	}

	/* the foil: spectrum over bars, shown only through the pattern mask */
	.holo {
		background-image: var(--pc-spectrum), var(--pc-bars), var(--pc-falloff);
		background-position:
			0 var(--pc-band-y),
			var(--pc-band-x) var(--pc-band-y),
			center;
		background-size:
			500% 500%,
			300% 300%,
			200% 200%;
		background-blend-mode: color, hard-light;
		mix-blend-mode: var(--pc-blend);
		filter: brightness(calc(0.66 + 0.19 * var(--pc-active)))
			contrast(calc(1.33 + 0.17 * var(--pc-active))) saturate(calc(0.33 + 0.17 * var(--pc-active)))
			var(--pc-holo-filter);
		opacity: calc(var(--pc-holo) * var(--pc-holo-gain) * (0.5 + 0.5 * var(--pc-active)));
		mask-image: var(--pc-pattern);
		mask-size: var(--pc-pattern-size);
		mask-position: var(--pc-pattern-position);
		mask-repeat: repeat;
		-webkit-mask-image: var(--pc-pattern);
		-webkit-mask-size: var(--pc-pattern-size);
		-webkit-mask-position: var(--pc-pattern-position);
		-webkit-mask-repeat: repeat;
	}
	.holo > span {
		position: absolute;
		inset: 0;
	}
	.glow {
		background-image:
			linear-gradient(
				45deg,
				hsl(176, 100%, 76%),
				hsl(152, 100%, 73%),
				hsl(260, 100%, 76%),
				hsl(138, 100%, 69%),
				hsl(165, 100%, 70%),
				hsl(150, 100%, 69%)
			),
			radial-gradient(
				circle at var(--pc-pointer-x) var(--pc-pointer-y),
				hsl(0, 0%, 70%) 0%,
				hsla(0, 0%, 30%, 0.2) 90%
			),
			var(--pc-grain);
		background-size:
			250% 250%,
			100% 100%,
			220px 220px;
		background-position:
			var(--pc-pointer-x) var(--pc-pointer-y),
			center,
			0 0;
		background-blend-mode: color-dodge;
		mix-blend-mode: luminosity;
		filter: brightness(calc(2 - var(--pc-reach))) contrast(calc(var(--pc-reach) + 2))
			saturate(calc(0.5 + var(--pc-reach)));
		opacity: calc(var(--pc-active) * var(--pc-holo-detail));
	}
	.shift {
		background-image: var(--pc-spectrum), var(--pc-bars), var(--pc-falloff);
		background-position:
			0 var(--pc-band-y),
			calc(var(--pc-band-x) * 0.4) calc(var(--pc-band-y) * 0.5),
			center;
		background-size:
			200% 300%,
			700% 700%,
			100% 100%;
		background-blend-mode: color, hard-light;
		mix-blend-mode: difference;
		filter: brightness(0.8) contrast(1.5);
		opacity: calc(var(--pc-active) * var(--pc-holo-detail));
	}

	.photo {
		position: absolute;
		inset: calc(var(--pc-parallax) * -1);
		width: calc(100% + var(--pc-parallax) * 2);
		height: calc(100% + var(--pc-parallax) * 2);
		object-fit: cover;
		object-position: bottom;
		transform: translate3d(var(--pc-shift-x), var(--pc-shift-y), 0);
		pointer-events: none;
		user-select: none;
	}
	.scrim {
		background: linear-gradient(
			to top,
			rgb(0 0 0 / 0.6) 0%,
			rgb(0 0 0 / 0.57) 6%,
			rgb(0 0 0 / 0.5) 12%,
			rgb(0 0 0 / 0.4) 19%,
			rgb(0 0 0 / 0.28) 26%,
			rgb(0 0 0 / 0.16) 33%,
			rgb(0 0 0 / 0.07) 40%,
			rgb(0 0 0 / 0.02) 46%,
			rgb(0 0 0 / 0) 52%
		);
	}
	.info {
		position: absolute;
		right: 20px;
		bottom: 18px;
		left: 20px;
		color: #fff;
	}
	h3 {
		margin: 0;
		font-family: var(--nu-font-heading, inherit);
		font-size: 20px;
		font-weight: 600;
		line-height: 1.25;
		letter-spacing: -0.01em;
	}
	.info p {
		margin: 4px 0 0;
		font-size: 14px;
		line-height: 1.45;
		color: rgb(255 255 255 / 0.78);
	}
	.tile-rim {
		box-shadow:
			inset 0 0 0 1px var(--pc-tile-edge),
			inset 0 1px 0 var(--pc-tile-highlight);
	}

	.footer {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
		padding: 6px 20px 8px;
	}
	.avatar {
		position: relative;
		flex: none;
		width: 36px;
		height: 36px;
		overflow: hidden;
		border-radius: 50%;
		background: var(--pc-tile);
	}
	.avatar::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow: inset 0 0 0 1px var(--pc-tile-edge);
	}
	.avatar img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: top;
	}
	.meta {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
	}
	.handle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 14px;
		font-weight: 600;
		line-height: 1.25;
		color: var(--pc-ink);
	}
	.status {
		display: flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
		font-size: 12.5px;
		line-height: 1.25;
		color: var(--pc-muted);
	}
	.status::before {
		content: '';
		flex: none;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--pc-status);
	}
	.contact {
		display: flex;
		flex: none;
		align-items: center;
		gap: 6px;
		height: 36px;
		padding: 0 14px;
		border: none;
		border-radius: calc(var(--pc-radius) * 0.75);
		background: var(--pc-tile);
		box-shadow:
			inset 0 0 0 1px var(--pc-tile-edge),
			inset 0 1px 0 var(--pc-tile-highlight),
			var(--pc-tile-shadow);
		font: inherit;
		font-size: 13px;
		font-weight: 600;
		color: var(--pc-ink);
		cursor: pointer;
		transition:
			filter 200ms,
			transform 200ms;
	}
	.contact:hover {
		filter: var(--pc-hover);
	}
	.contact:active {
		filter: var(--pc-press);
		transform: scale(0.96);
		transition-duration: 0s;
	}
	.contact:focus-visible {
		outline: 2px solid var(--pc-ink);
		outline-offset: 2px;
	}

	.glare {
		background: radial-gradient(
			farthest-corner circle at var(--pc-light-x) var(--pc-light-y),
			rgb(255 255 255 / 0.8) 0%,
			rgb(255 255 255 / 0.36) 20%,
			rgb(255 255 255 / 0) 60%
		);
		mix-blend-mode: overlay;
		opacity: calc(var(--pc-glare) * var(--pc-active));
	}
	.shade {
		background: radial-gradient(
			farthest-corner circle at var(--pc-light-x) var(--pc-light-y),
			transparent 30%,
			var(--pc-shade) 100%
		);
		opacity: calc(var(--pc-glare) * var(--pc-tilt));
	}
	.rim {
		box-shadow:
			inset 0 0 0 1px var(--pc-frame-edge),
			inset 0 1px 0 var(--pc-frame-highlight);
	}
</style>
