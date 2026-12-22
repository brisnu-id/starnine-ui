<script module lang="ts">
	export type PixelCardVariant = 'default' | 'blue' | 'yellow' | 'pink';
	export type PixelCardShape = 'square' | 'circle' | 'diamond';
	export type PixelCardTrigger = 'hover' | 'click' | 'always';

	type Tone = 'dark' | 'light';

	interface Preset {
		gap: number;
		speed: number;
		colors: Record<Tone, string[]>;
		glow: Record<Tone, string>;
		noFocus: boolean;
	}

	const presets: Record<PixelCardVariant, Preset> = {
		default: {
			gap: 5,
			speed: 35,
			colors: { dark: ['#e9fbf3', '#a3eccb', '#19b378'], light: ['#0a5539', '#0f8a5b', '#3dca8f'] },
			glow: { dark: '#19b378', light: '#149e69' },
			noFocus: false
		},
		blue: {
			gap: 10,
			speed: 25,
			colors: { dark: ['#e0f2fe', '#7dd3fc', '#0ea5e9'], light: ['#0c4a6e', '#0369a1', '#0284c7'] },
			glow: { dark: '#0ea5e9', light: '#0284c7' },
			noFocus: false
		},
		yellow: {
			gap: 3,
			speed: 20,
			colors: { dark: ['#fef08a', '#fde047', '#eab308'], light: ['#713f12', '#a16207', '#ca8a04'] },
			glow: { dark: '#eab308', light: '#ca8a04' },
			noFocus: false
		},
		pink: {
			gap: 6,
			speed: 80,
			colors: { dark: ['#fecdd3', '#fda4af', '#e11d48'], light: ['#831843', '#be123c', '#e11d48'] },
			glow: { dark: '#e11d48', light: '#be123c' },
			noFocus: true
		}
	};

	const shapes: PixelCardShape[] = ['square', 'circle', 'diamond'];
	const triggers: PixelCardTrigger[] = ['hover', 'click', 'always'];
	// seconds a pixel takes to appear and to vanish
	const appearTime = 0.26;
	const exitTime = 0.22;

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

	const smoothstep = (from: number, to: number, value: number) => {
		const t = clamp((value - from) / (to - from), 0, 1);
		return t * t * (3 - 2 * t);
	};

	// overshoots a little before settling
	const easeOutBack = (t: number) => {
		const u = t - 1;
		return 1 + 2.9 * u * u * u + 1.9 * u * u;
	};

	const toList = (value: string | string[]) =>
		(Array.isArray(value) ? value : value.split(',')).map((color) => color.trim()).filter(Boolean);

	// any CSS colour to 0..255 channels, by painting one pixel
	let probe: CanvasRenderingContext2D | null | undefined;
	function toRgb(color: string) {
		probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		if (!probe) return [255, 255, 255];
		probe.clearRect(0, 0, 1, 1);
		probe.fillStyle = '#fff';
		probe.fillStyle = color;
		probe.fillRect(0, 0, 1, 1);
		return [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)];
	}
</script>

<script lang="ts">
	import { onMount, type Snippet } from 'svelte';

	interface Props {
		/** Preset of colours, spacing and speed. */
		variant?: PixelCardVariant;
		/** Pixel colours, as a list or a comma separated string; the variant's when left out. */
		colors?: string | string[];
		/** Distance between pixels, in px. */
		gap?: number;
		/** Twinkle speed, 0 to 100. */
		speed?: number;
		/** Largest pixel size, in px. */
		pixelSize?: number;
		shape?: PixelCardShape;
		/** Where the fill starts: the middle, or where the pointer entered. */
		origin?: 'center' | 'pointer';
		/** Time the fill takes to cross the card, in ms. */
		revealDuration?: number;
		/** How much pixels near the pointer swell, 0 to 1. */
		spotlight?: number;
		/** Strength of the glow behind the pixels, 0 to 1. */
		glow?: number;
		glowColor?: string;
		/** Overall opacity of the pixels, 0 to 1. */
		opacity?: number;
		/** Fade the pixels out toward the edges, 0 to 1. */
		fade?: number;
		trigger?: PixelCardTrigger;
		/** A ring spreads from each press. */
		clickPulse?: boolean;
		/** Play the fill once when the card first scrolls into view. */
		intro?: boolean;
		/** Wait before the intro, in ms. */
		introDelay?: number;
		/** Keep keyboard focus from triggering the fill. */
		noFocus?: boolean;
		theme?: 'dark' | 'light';
		/** Corner radius, in px. */
		radius?: number;
		class?: string;
		style?: string;
		children?: Snippet;
	}

	let {
		variant = 'default',
		colors,
		gap,
		speed,
		pixelSize = 2,
		shape = 'square',
		origin = 'center',
		revealDuration = 600,
		spotlight = 0.5,
		glow = 0.5,
		glowColor,
		opacity = 1,
		fade = 0,
		trigger = 'hover',
		clickPulse = true,
		intro = true,
		introDelay = 0,
		noFocus,
		theme = 'dark',
		radius = 24,
		class: className,
		style,
		children
	}: Props = $props();

	let card: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let lit = $state(false);

	const tone: Tone = $derived(theme === 'light' ? 'light' : 'dark');
	const preset = $derived(presets[variant] ?? presets.default);
	const focusOff = $derived(noFocus ?? preset.noFocus);

	const look = $derived.by(() => {
		const list = colors ? toList(colors) : [];
		return {
			colors: list.length ? list : preset.colors[tone],
			gap: Math.max(2, Number(gap ?? preset.gap) || preset.gap),
			speed: clamp(Number(speed ?? preset.speed) || 0, 0, 100),
			pixelSize: Math.max(0.5, pixelSize),
			shape: Math.max(0, shapes.indexOf(shape)),
			origin,
			revealDuration: Math.max(50, revealDuration),
			spotlight: clamp(spotlight, 0, 1),
			glow: clamp(glow, 0, 1),
			glowColor: toRgb(glowColor || preset.glow[tone]),
			opacity: clamp(opacity, 0, 1),
			fade: clamp(fade, 0, 1),
			trigger: triggers.includes(trigger) ? trigger : 'hover',
			clickPulse,
			intro,
			introDelay: Math.max(0, introDelay)
		};
	});

	let wake = () => {};
	let syncTrigger = () => {};

	onMount(() => {
		const paper = canvas.getContext('2d');
		if (!paper) return; // no 2D canvas: the card stays plain
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

		// one entry per pixel, in parallel arrays
		let field = {
			key: '',
			count: 0,
			x: new Float32Array(0),
			y: new Float32Array(0),
			tint: new Uint8Array(0),
			size: new Float32Array(0),
			phase: new Float32Array(0),
			rate: new Float32Array(0),
			jitter: new Float32Array(0),
			presence: new Float32Array(0),
			delay: new Float32Array(0),
			fade: new Float32Array(0),
			fadeKey: ''
		};
		const box = { width: 0, height: 0, ratio: 1, reach: 1 };
		const spot = { x: 0, y: 0, vx: 0, vy: 0, power: 0 };
		const pointer = { x: 0, y: 0, inside: false };
		const origin = { x: 0, y: 0 };
		let pulses: { x: number; y: number; radius: number; power: number }[] = [];
		let mode = '';
		let on = false;
		let changedAt = 0;
		let releaseAt = -1;
		let introAt = -1;
		let time = 0;
		let step = 1 / 60;
		let last = 0;
		let frame = 0;
		let visible = true;
		let alive = true;

		/** Rebuild the pixel grid when the size, spacing, size or palette changed. */
		function build() {
			const o = look;
			const rect = card.getBoundingClientRect();
			const width = Math.max(1, Math.round(rect.width));
			const height = Math.max(1, Math.round(rect.height));
			const ratio = Math.min(devicePixelRatio || 1, 2);
			const key = [width, height, ratio, o.gap, o.pixelSize, o.colors.join(',')].join('|');
			if (key === field.key) return;
			Object.assign(box, { width, height, ratio });
			canvas.width = Math.round(width * ratio);
			canvas.height = Math.round(height * ratio);

			const columns = Math.floor((width - 1) / o.gap) + 1;
			const rows = Math.floor((height - 1) / o.gap) + 1;
			const left = (width - (columns - 1) * o.gap) / 2;
			const top = (height - (rows - 1) * o.gap) / 2;
			const count = columns * rows;
			const before = field.presence;
			field = {
				key,
				count,
				x: new Float32Array(count),
				y: new Float32Array(count),
				tint: new Uint8Array(count),
				size: new Float32Array(count),
				phase: new Float32Array(count),
				rate: new Float32Array(count),
				jitter: new Float32Array(count),
				presence: new Float32Array(count),
				delay: new Float32Array(count),
				fade: new Float32Array(0),
				fadeKey: ''
			};
			for (let column = 0, i = 0; column < columns; column++) {
				for (let row = 0; row < rows; row++, i++) {
					field.x[i] = left + column * o.gap;
					field.y[i] = top + row * o.gap;
					field.tint[i] = Math.floor(Math.random() * o.colors.length);
					field.size[i] = o.pixelSize * (0.25 + Math.random() * 0.75);
					field.phase[i] = Math.random() * Math.PI * 2;
					field.rate[i] = 0.55 + Math.random() * 0.9;
					field.jitter[i] = Math.random();
					if (before.length) field.presence[i] = before[Math.min(i, before.length - 1)];
				}
			}
			schedule();
		}

		/** Give every pixel a delay so the fill travels out from (or in toward) the origin. */
		function schedule() {
			const span = look.revealDuration / 1000;
			let far = 1;
			for (let i = 0; i < field.count; i++)
				far = Math.max(far, Math.hypot(field.x[i] - origin.x, field.y[i] - origin.y));
			box.reach = far;
			for (let i = 0; i < field.count; i++) {
				const near = Math.hypot(field.x[i] - origin.x, field.y[i] - origin.y) / far;
				field.delay[i] = on
					? near * span * 0.82 + field.jitter[i] * span * 0.18
					: (1 - near) * span * 0.45 + field.jitter[i] * span * 0.1;
			}
		}

		function setLit(value: boolean, x?: number, y?: number) {
			if (on === value) return;
			on = value;
			changedAt = time;
			if (value) {
				const atPointer = look.origin === 'pointer' && x !== undefined && y !== undefined;
				origin.x = atPointer ? x : box.width / 2;
				origin.y = atPointer ? y : box.height / 2;
			}
			schedule();
			lit = value;
			wake();
		}

		function draw() {
			const o = look;
			const { width, height, ratio } = box;
			paper.setTransform(ratio, 0, 0, ratio, 0, 0);
			paper.clearRect(0, 0, width, height);

			// 1 in the middle, easing to 1 - fade at the edges
			const fadeKey = `${field.count}|${width}|${height}|${o.fade}`;
			if (field.fadeKey !== fadeKey) {
				field.fadeKey = fadeKey;
				field.fade = new Float32Array(field.count);
				const inner = Math.min(width, height) * 0.05;
				const outer = Math.min(width, height) * 0.42;
				for (let i = 0; i < field.count; i++) {
					const edge = Math.min(field.x[i], width - field.x[i], field.y[i], height - field.y[i]);
					const t = clamp((edge - inner) / (outer - inner), 0, 1);
					field.fade[i] = 1 - o.fade * t * t * t * (t * (t * 6 - 15) + 10);
				}
			}

			let total = 0;
			const elapsed = time - changedAt;
			for (let i = 0; i < field.count; i++) {
				const now = field.presence[i];
				const due = elapsed >= field.delay[i] || still;
				const goal = on ? (due ? 1 : 0) : due ? 0 : now;
				if (still) field.presence[i] = goal;
				else if (goal > now) field.presence[i] = Math.min(1, now + step / appearTime);
				else if (goal < now) field.presence[i] = Math.max(0, now - step / exitTime);
				total += field.presence[i];
			}
			const average = field.count ? total / field.count : 0;

			if (o.glow > 0 && average > 0.001) {
				const [r, g, b] = o.glowColor;
				const cx = spot.power > 0.01 ? spot.x : origin.x;
				const cy = spot.power > 0.01 ? spot.y : origin.y;
				const bloom = paper.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) * 0.85);
				const strength = o.glow * o.opacity * 0.32 * Math.min(1, average * 1.4);
				bloom.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${strength})`);
				bloom.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${strength * 0.35})`);
				bloom.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
				paper.fillStyle = bloom;
				paper.fillRect(0, 0, width, height);
			}

			const spotRadius = Math.min(width, height) * 0.38 + 30;
			const spotStrength = o.spotlight * spot.power;
			const twinkle = !still && o.speed > 0;
			const pace = (o.speed / 35) * 1.35;

			for (let color = 0; color < o.colors.length; color++) {
				paper.fillStyle = o.colors[color];
				for (let i = 0; i < field.count; i++) {
					if (field.tint[i] !== color) continue;
					const presence = field.presence[i];
					if (presence <= 0.002) continue;
					const x = field.x[i];
					const y = field.y[i];
					let size = field.size[i];
					let alpha = 0.5 + presence * 0.38;
					if (twinkle) {
						const wave = Math.sin(field.phase[i] + time * pace * field.rate[i]);
						size *= 0.62 + 0.38 * wave;
						alpha += 0.12 * wave + (field.jitter[i] > 0.92 ? 0.35 * Math.max(0, wave) : 0);
					}
					size *= easeOutBack(presence);
					// a pixel flares while it is on its way in
					const flare = presence < 1 && on ? Math.sin(presence * Math.PI) : 0;
					size *= 1 + flare * 0.9;
					alpha += flare * 0.6;
					if (spotStrength > 0.001) {
						const near = smoothstep(spotRadius, 0, Math.hypot(x - spot.x, y - spot.y));
						size *= 1 + spotStrength * near * near * 2.4;
						alpha += spotStrength * near * 0.45;
					}
					alpha = Math.min(1, alpha) * field.fade[i] * o.opacity;
					if (alpha <= 0.004) continue;
					for (const pulse of pulses) {
						const band = (Math.hypot(x - pulse.x, y - pulse.y) - pulse.radius) / 26;
						const wave = Math.exp(-band * band) * pulse.power;
						size *= 1 + wave * 1.4;
						alpha = Math.min(1, alpha + wave * 0.5);
					}
					if (size <= 0.05) continue;
					paper.globalAlpha = alpha;
					if (o.shape === 1) {
						paper.beginPath();
						paper.arc(x, y, size * 0.5, 0, Math.PI * 2);
						paper.fill();
					} else if (o.shape === 2) {
						const half = size * 0.62;
						paper.beginPath();
						paper.moveTo(x, y - half);
						paper.lineTo(x + half, y);
						paper.lineTo(x, y + half);
						paper.lineTo(x - half, y);
						paper.closePath();
						paper.fill();
					} else {
						paper.fillRect(x - size * 0.5, y - size * 0.5, size, size);
					}
				}
			}
			paper.globalAlpha = 1;
			return total;
		}

		function tick(now: number) {
			frame = 0;
			if (!alive) return;
			const o = look;
			step = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			time += step;
			build();

			if (introAt >= 0 && time >= introAt) {
				introAt = -1;
				if (!on) {
					setLit(true);
					if (mode !== 'always') releaseAt = time + o.revealDuration / 1000 + 0.7;
				}
			}
			if (releaseAt >= 0 && time >= releaseAt && !pointer.inside && mode !== 'always') {
				releaseAt = -1;
				setLit(false);
			}

			// the spotlight follows the pointer on a damped spring
			const want = pointer.inside && !still ? 1 : 0;
			spot.power += (want - spot.power) * (1 - Math.exp(-(want ? 6 : 3) * step));
			const damping = 2 * Math.sqrt(120) * 0.9;
			spot.vx += (120 * (pointer.x - spot.x) - damping * spot.vx) * step;
			spot.vy += (120 * (pointer.y - spot.y) - damping * spot.vy) * step;
			spot.x += spot.vx * step;
			spot.y += spot.vy * step;

			const ringSpeed = box.reach / Math.max(0.35, (o.revealDuration / 1000) * 0.9);
			pulses = pulses.filter((pulse) => {
				pulse.radius += ringSpeed * step;
				pulse.power = Math.max(0, 1 - pulse.radius / (box.reach + 40));
				return pulse.power > 0;
			});

			const total = draw();
			const busy =
				on ||
				introAt >= 0 ||
				total > 0 ||
				pulses.length > 0 ||
				spot.power > 0.002 ||
				Math.abs(spot.vx) + Math.abs(spot.vy) > 0.5;
			if (busy && visible) frame = requestAnimationFrame(tick);
			else last = 0;
		}

		wake = () => {
			if (!frame && alive && visible) frame = requestAnimationFrame(tick);
		};

		const local = (event: PointerEvent): [number, number] => {
			const rect = card.getBoundingClientRect();
			return [event.clientX - rect.left, event.clientY - rect.top];
		};

		const onEnter = (event: PointerEvent) => {
			const [x, y] = local(event);
			pointer.inside = event.pointerType !== 'touch';
			Object.assign(pointer, { x, y });
			if (spot.power < 0.01) Object.assign(spot, { x, y, vx: 0, vy: 0 });
			if (mode === 'hover') {
				releaseAt = introAt = -1;
				setLit(true, x, y);
			}
			wake();
		};
		const onMove = (event: PointerEvent) => {
			[pointer.x, pointer.y] = local(event);
			wake();
		};
		const onLeave = (event: PointerEvent) => {
			pointer.inside = false;
			if (mode === 'hover') {
				// a finger leaves without a "leave": let go a moment later
				if (event.pointerType === 'touch') releaseAt = time + 1.2;
				else setLit(false);
			}
			wake();
		};
		const onDown = (event: PointerEvent) => {
			const [x, y] = local(event);
			if (mode === 'click') {
				introAt = releaseAt = -1;
				setLit(!on, x, y);
			} else if (!on) {
				setLit(true, x, y);
			}
			if (look.clickPulse && !still && on) pulses.push({ x, y, radius: 0, power: 1 });
			wake();
		};
		const onOutside = (event: PointerEvent) => {
			if (mode === 'click' && on && !card.contains(event.target as Node)) setLit(false);
		};
		const onKey = (event: KeyboardEvent) => {
			if (mode !== 'click' || event.target !== card) return;
			if (event.key !== 'Enter' && event.key !== ' ') return;
			event.preventDefault();
			setLit(!on);
		};
		// focus moving between the card's own children is not a focus change
		const focusMoved = (event: FocusEvent) => card.contains(event.relatedTarget as Node | null);
		const onFocusIn = (event: FocusEvent) => {
			if (!focusOff && !focusMoved(event) && mode === 'hover') setLit(true);
		};
		const onFocusOut = (event: FocusEvent) => {
			if (!focusOff && !focusMoved(event) && mode === 'hover' && !pointer.inside) setLit(false);
		};

		syncTrigger = () => {
			const next = look.trigger;
			if (mode === next) return;
			const previous = mode;
			mode = next;
			if (!previous) return;
			if (next === 'always') {
				releaseAt = -1;
				setLit(true);
			} else if (previous === 'always' && !pointer.inside) {
				setLit(false);
			}
		};

		card.addEventListener('pointerenter', onEnter);
		card.addEventListener('pointermove', onMove);
		card.addEventListener('pointerleave', onLeave);
		card.addEventListener('pointerdown', onDown);
		card.addEventListener('keydown', onKey);
		card.addEventListener('focusin', onFocusIn);
		card.addEventListener('focusout', onFocusOut);
		document.addEventListener('pointerdown', onOutside);

		const resizeObserver = new ResizeObserver(() => {
			build();
			wake();
		});
		resizeObserver.observe(card);

		let introStarted = false;
		const visibility = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible && !introStarted && (look.trigger === 'always' || (look.intro && !still))) {
				introStarted = true;
				build();
				introAt = time + look.introDelay / 1000;
			}
			if (visible) wake();
		});
		visibility.observe(card);

		mode = look.trigger;
		build();
		pointer.x = spot.x = origin.x = box.width / 2;
		pointer.y = spot.y = origin.y = box.height / 2;

		return () => {
			alive = false;
			wake = syncTrigger = () => {};
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			visibility.disconnect();
			card.removeEventListener('pointerenter', onEnter);
			card.removeEventListener('pointermove', onMove);
			card.removeEventListener('pointerleave', onLeave);
			card.removeEventListener('pointerdown', onDown);
			card.removeEventListener('keydown', onKey);
			card.removeEventListener('focusin', onFocusIn);
			card.removeEventListener('focusout', onFocusOut);
			document.removeEventListener('pointerdown', onOutside);
		};
	});

	// changed options apply at once, even when no pixel is moving
	$effect(() => {
		void look;
		syncTrigger();
		wake();
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	bind:this={card}
	class={['pixel-card', className]}
	data-theme={tone}
	data-active={lit || undefined}
	style:--pixel-card-radius="{radius}px"
	{style}
	tabindex={focusOff ? -1 : 0}
>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	{@render children?.()}
	<span class="rim" data-rim aria-hidden="true"></span>
</div>

<style>
	.pixel-card {
		--pc-ring: 0 0 0 3px rgb(25 179 120 / 0.45);
		position: relative;
		isolation: isolate;
		display: grid;
		place-items: center;
		width: 300px;
		height: 400px;
		overflow: hidden;
		border-radius: var(--pixel-card-radius, 24px);
		outline: none;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
	}
	.pixel-card[data-theme='dark'] {
		--pc-shadow:
			0 24px 48px -24px rgb(0 0 0 / 0.85),
			0 8px 18px -10px rgb(0 0 0 / 0.6);
		background: linear-gradient(180deg, #171717 0%, #0a0a0a 100%);
		box-shadow: var(--pc-shadow);
	}
	.pixel-card[data-theme='light'] {
		--pc-shadow:
			0 24px 48px -26px rgb(10 10 10 / 0.32),
			0 8px 18px -12px rgb(10 10 10 / 0.18);
		background: linear-gradient(180deg, var(--nu-canvas, #ffffff) 0%, var(--nu-stone, #f4f4f4) 100%);
		box-shadow: var(--pc-shadow);
	}
	.pixel-card:focus-visible {
		box-shadow:
			var(--pc-shadow),
			var(--pc-ring);
	}
	/* the card's own content sits above the pixels */
	.pixel-card > :global(:not(canvas):not([data-rim])) {
		position: relative;
		z-index: 1;
	}
	canvas {
		position: absolute;
		inset: 0;
		z-index: 0;
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.rim {
		position: absolute;
		inset: 0;
		z-index: 2;
		border-radius: inherit;
		pointer-events: none;
		transition: box-shadow 260ms;
	}
	[data-theme='dark'] .rim {
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.08),
			inset 0 1px 0 rgb(255 255 255 / 0.06);
	}
	[data-theme='dark'][data-active] .rim {
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.16),
			inset 0 1px 0 rgb(255 255 255 / 0.06);
	}
	[data-theme='light'] .rim {
		box-shadow:
			inset 0 0 0 1px var(--nu-line, rgb(10 10 10 / 0.08)),
			inset 0 1px 0 #ffffff;
	}
	[data-theme='light'][data-active] .rim {
		box-shadow:
			inset 0 0 0 1px rgb(10 10 10 / 0.16),
			inset 0 1px 0 #ffffff;
	}
</style>
