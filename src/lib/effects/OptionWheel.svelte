<script module lang="ts">
	export type OptionWheelSide = 'left' | 'right';

	const sampleItems = [
		'Kependudukan',
		'Perizinan',
		'Pajak daerah',
		'Kesehatan',
		'Pendidikan',
		'Sosial',
		'Lingkungan',
		'Transportasi',
		'Pertanian',
		'Pariwisata',
		'Perdagangan',
		'Keamanan'
	];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const mod = (value: number, size: number) => ((value % size) + size) % size;
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		items?: string[];
		/** Index that is selected on mount. */
		defaultSelected?: number;
		onChange?: (index: number, item: string) => void;
		/** Colour of the options at rest. */
		textColor?: string;
		/** Colour an option blends toward as it reaches the middle. */
		activeColor?: string;
		/** Edge of the box the wheel curves around. */
		side?: OptionWheelSide;
		/** In rem. */
		fontSize?: number;
		/** Row height as a multiple of the font size. */
		spacing?: number;
		/** How far options bend away from the edge; 0 keeps them in a straight column. */
		curve?: number;
		/** Angle between neighbouring options, in degrees; 0 gives a flat list. */
		tilt?: number;
		/** Blur added per step away from the middle, in px. */
		blur?: number;
		/** Opacity lost per step away from the middle. */
		fade?: number;
		minOpacity?: number;
		/** Time constant of the glide, in ms. */
		smoothing?: number;
		/** Distance from the chosen edge, in px. */
		inset?: number;
		/** Wrap around instead of stopping at the ends. */
		loop?: boolean;
		draggable?: boolean;
		/** Short sound played on every step; none when empty. */
		soundUrl?: string;
		soundVolume?: number;
		class?: string;
	}

	let {
		items = sampleItems,
		defaultSelected = 3,
		onChange,
		textColor = '#737373',
		activeColor = '#19b378',
		side = 'left',
		fontSize = 3,
		spacing = 1.4,
		curve = 1,
		tilt = 6,
		blur = 2,
		fade = 0.25,
		minOpacity = 0.05,
		smoothing = 200,
		inset = 80,
		loop = false,
		draggable = true,
		soundUrl = '',
		soundVolume = 0.5,
		class: className
	}: Props = $props();

	const start = untrack(() => defaultSelected);

	let root: HTMLDivElement;
	const nodes = $state<(HTMLDivElement | null)[]>([]);
	let selected = $state(start);
	let dragging = $state(false);

	// position is what is drawn, target is where it is heading, both in option indexes
	let position = start;
	let target = start;
	let frame = 0;
	let clock = 0;
	let settleTimer = 0;
	let grab: { y: number; from: number; id: number } | null = null;
	let moved = false;
	let audio: HTMLAudioElement | null = null;
	let lastTick = 0;

	const rowHeight = () =>
		Math.max(fontSize * spacing * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16), 1);

	function paint() {
		const count = items.length;
		const row = rowHeight();
		const mirror = side === 'right' ? -1 : 1;
		const step = (tilt * Math.PI) / 180;
		const radius = step > 0.0005 ? row / step : 0;
		for (let i = 0; i < count; i++) {
			const node = nodes[i];
			if (!node) continue;
			let offset = i - position;
			if (loop && count > 1) {
				offset = mod(offset, count);
				if (offset > count / 2) offset -= count;
			}
			const away = Math.abs(offset);
			let x = 0;
			let y = offset * row;
			let angle = 0;
			if (radius > 0) {
				const arc = clamp(offset * step, -Math.PI / 2, Math.PI / 2);
				y = radius * Math.sin(arc);
				x = -mirror * radius * (1 - Math.cos(arc)) * curve;
				angle = (mirror * arc * 180) / Math.PI;
			}
			node.style.transform = `translate(${x.toFixed(2)}px, calc(${y.toFixed(2)}px - 50%)) rotate(${angle.toFixed(3)}deg)`;
			node.style.opacity = String(Math.max(minOpacity, 1 - away * fade));
			node.style.filter = blur > 0 ? `blur(${(away * blur).toFixed(2)}px)` : 'none';
			node.style.setProperty('--near', Math.max(0, 1 - Math.min(away, 1)).toFixed(4));
		}
	}

	function tick(now: number) {
		const dt = Math.min((now - clock) / 1000, 0.05);
		clock = now;
		position += (target - position) * (1 - Math.exp(-dt / (Math.max(smoothing, 1) / 1000)));
		const settled = Math.abs(target - position) < 0.001;
		if (settled) position = target;
		paint();
		frame = settled ? 0 : requestAnimationFrame(tick);
	}

	function glide() {
		cancelAnimationFrame(frame);
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
			position = target;
			frame = 0;
			paint();
			return;
		}
		clock = performance.now();
		frame = requestAnimationFrame(tick);
	}

	function tickSound() {
		const now = performance.now();
		if (!soundUrl || now - lastTick < 70) return;
		lastTick = now;
		if (!audio || !audio.src.endsWith(soundUrl)) audio = new Audio(soundUrl);
		audio.volume = clamp(soundVolume, 0, 1);
		audio.currentTime = 0;
		audio.play()?.catch(() => {});
	}

	/** Head for a (possibly fractional) index; `snap` rounds it to a whole option. */
	function goTo(value: number, snap: boolean) {
		const count = items.length;
		let next = loop ? value : clamp(value, 0, Math.max(count - 1, 0));
		if (snap) next = Math.round(next);
		target = next;
		const index = mod(Math.round(next), count);
		if (index !== selected) {
			selected = index;
			onChange?.(index, items[index]);
			tickSound();
		}
		glide();
	}

	function choose(index: number) {
		if (moved) return;
		const count = items.length;
		let offset = index - mod(target, count);
		if (loop && count > 1) {
			if (offset > count / 2) offset -= count;
			else if (offset < -count / 2) offset += count;
		}
		goTo(target + offset, true);
	}

	function pointerDown(event: PointerEvent) {
		if (!draggable) return;
		grab = { y: event.clientY, from: target, id: event.pointerId };
		moved = false;
		dragging = true;
	}

	function pointerMove(event: PointerEvent) {
		if (!grab) return;
		const delta = event.clientY - grab.y;
		if (!moved && Math.abs(delta) > 4) {
			moved = true;
			root.setPointerCapture(grab.id);
		}
		if (moved) goTo(grab.from - delta / rowHeight(), false);
	}

	function pointerEnd() {
		if (!grab) return;
		grab = null;
		dragging = false;
		if (moved) goTo(target, true);
	}

	function keyDown(event: KeyboardEvent) {
		const step = ['ArrowUp', 'ArrowLeft'].includes(event.key)
			? -1
			: ['ArrowDown', 'ArrowRight'].includes(event.key)
				? 1
				: 0;
		if (!step) return;
		event.preventDefault();
		goTo(Math.round(target) + step, true);
	}

	// wheel needs a non-passive listener to stop the page from scrolling along
	$effect(() => {
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const delta = event.deltaMode === 1 ? event.deltaY * 24 : event.deltaY;
			goTo(target + clamp(delta / rowHeight(), -1, 1), false);
			clearTimeout(settleTimer);
			settleTimer = window.setTimeout(() => goTo(target, true), 140);
		};
		root.addEventListener('wheel', onWheel, { passive: false });
		return () => {
			root.removeEventListener('wheel', onWheel);
			clearTimeout(settleTimer);
		};
	});

	// lay the options out again whenever the look changes
	$effect(() => {
		void [items, fontSize, spacing, curve, tilt, blur, fade, minOpacity, side, loop, smoothing];
		untrack(() => goTo(target, false));
	});

	$effect(() => () => {
		cancelAnimationFrame(frame);
		audio?.pause();
	});
</script>

<div
	bind:this={root}
	role="listbox"
	tabindex="0"
	aria-label="Roda pilihan"
	class={['option-wheel', dragging && 'dragging', className]}
	data-side={side}
	style:--ow-text={textColor}
	style:--ow-active={activeColor}
	style:--ow-size="{fontSize}rem"
	style:--ow-inset="{inset}px"
	onpointerdown={pointerDown}
	onpointermove={pointerMove}
	onpointerup={pointerEnd}
	onpointercancel={pointerEnd}
	onkeydown={keyDown}
	onclick={(event) => {
		const option = (event.target as Element).closest<HTMLElement>('[data-index]');
		if (option) choose(Number(option.dataset.index));
	}}
>
	{#each items as label, index (`${label}-${index}`)}
		<div
			bind:this={nodes[index]}
			class="option"
			role="option"
			tabindex="-1"
			data-index={index}
			aria-selected={selected === index}
		>
			{label}
		</div>
	{/each}
</div>

<style>
	.option-wheel {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		cursor: grab;
		user-select: none;
		touch-action: none;
		outline: none;
	}
	.option-wheel.dragging {
		cursor: grabbing;
	}
	.option-wheel:focus-visible {
		outline: 2px solid var(--nu-brand-500, #19b378);
		outline-offset: -2px;
	}
	/* hidden until the first layout pass sets the real opacity inline */
	.option {
		position: absolute;
		top: 50%;
		left: var(--ow-inset);
		opacity: 0;
		transform-origin: left;
		white-space: nowrap;
		cursor: pointer;
		font-size: var(--ow-size);
		font-weight: 200;
		line-height: 1;
		color: color-mix(in srgb, var(--ow-active) calc(var(--near, 0) * 100%), var(--ow-text));
		will-change: transform, opacity, filter;
	}
	[data-side='right'] .option {
		left: auto;
		right: var(--ow-inset);
		transform-origin: right;
	}
	.option[aria-selected='true'] {
		font-weight: 500;
	}
</style>
