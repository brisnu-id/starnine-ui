<script module lang="ts">
	export type GradualBlurPosition = 'top' | 'bottom' | 'left' | 'right';
	export type GradualBlurCurve = 'linear' | 'bezier' | 'ease-in' | 'ease-out' | 'ease-in-out';
	export type GradualBlurContainer = Element | string | { current: Element | null } | null;

	const curves: Record<GradualBlurCurve, (t: number) => number> = {
		linear: (t) => t,
		bezier: (t) => t * t * (3 - 2 * t),
		'ease-in': (t) => t * t,
		'ease-out': (t) => 1 - (1 - t) ** 2,
		'ease-in-out': (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
	};
	const towards: Record<GradualBlurPosition, string> = {
		top: 'to top',
		bottom: 'to bottom',
		left: 'to left',
		right: 'to right'
	};

	const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);
	const withUnit = (value: string | number, unit: string) =>
		typeof value === 'number' ? `${value}${unit}` : value;

	/** The element whose scroll drives autoHide: the given container, the page, or a scrolling sibling or parent. */
	function findScroller(
		container: GradualBlurContainer | undefined,
		node: HTMLElement,
		page: boolean,
		vertical: boolean
	): Element | Window | null {
		if (container) {
			if (typeof container === 'string') return document.querySelector(container);
			return container instanceof Element ? container : container.current;
		}
		if (page) return window;
		const parent = node.parentElement;
		if (!parent) return null;
		const scrolls = (element: Element) => {
			const style = getComputedStyle(element);
			return /(auto|scroll|overlay)/.test(vertical ? style.overflowY : style.overflowX);
		};
		const sibling = [...parent.children].find((child) => child !== node && scrolls(child));
		return sibling ?? (scrolls(parent) ? parent : null);
	}
</script>

<script lang="ts">
	interface Props {
		/** The edge that blurs. */
		position?: GradualBlurPosition;
		/** Blur the edge of the positioned parent, or of the viewport. */
		target?: 'parent' | 'page';
		/** Depth of the blur for top and bottom; a number is px. */
		height?: string | number;
		/** Depth for left and right; for top and bottom it narrows the strip and centres it. */
		width?: string | number;
		/** Blur at the very edge, in steps of 12px. */
		strength?: number;
		/** Stacked blur layers, 1 to 16; more is smoother. */
		layers?: number;
		curve?: GradualBlurCurve;
		/** Let the blur grow exponentially toward the edge. */
		exponential?: boolean;
		opacity?: number;
		/** Saturation at the edge; 1 leaves colours alone. */
		saturation?: number;
		/** A CSS colour that fades in toward the edge. */
		tint?: string;
		/** Fade the blur out as the scroll reaches that end. */
		autoHide?: boolean;
		/** The scrolling element for autoHide, or a selector or ref to it; found automatically when left out. */
		container?: GradualBlurContainer;
		/** Blur multiplier while the pointer is over the edge; 1 switches it off. */
		hoverIntensity?: number;
		/** Fade time; a number is seconds. */
		duration?: number | string;
		/** A CSS easing for the fade. */
		easing?: string;
		zIndex?: number;
		/** Same as class. */
		className?: string;
		class?: string;
		style?: string;
	}

	let {
		position = 'bottom',
		target = 'parent',
		height = '6rem',
		width,
		strength = 2,
		layers = 8,
		curve = 'linear',
		exponential = true,
		opacity = 1,
		saturation = 1,
		tint = 'transparent',
		autoHide = false,
		container,
		hoverIntensity = 1,
		duration = 0.3,
		easing = 'ease-out',
		zIndex = 1000,
		className,
		class: classes,
		style
	}: Props = $props();

	let node: HTMLDivElement;
	// unset custom properties fall back to 1 in the CSS
	let reveal = $state<string>();
	let hover = $state<string>();

	const edge = $derived<GradualBlurPosition>(position in towards ? position : 'bottom');
	const vertical = $derived(edge === 'top' || edge === 'bottom');
	const page = $derived(target === 'page');
	const span = $derived(vertical && width != null ? withUnit(width, 'px') : undefined);

	const blurs = $derived.by(() => {
		const count = Math.min(Math.max(Math.round(layers) || 1, 1), 16);
		const shape = curves[curve] ?? curves.linear;
		const peak = Math.max(strength, 0) * 12;
		const level = (u: number) => {
			const t = shape(clamp01(u));
			return peak * (exponential ? (2 ** (4 * t) - 1) / 15 : t);
		};
		// each layer adds only what the previous ones lack, since stacked blurs add up in quadrature
		const boost = Math.max(saturation, 0) ** (1 / count) - 1;
		return Array.from({ length: count }, (_, i) => {
			const [from, to] = [level(i / count), level((i + 1) / count)];
			const radius = Math.sqrt(Math.max(to * to - from * from, 0)).toFixed(3);
			let filter = `blur(calc(${radius}px * var(--gb-reveal, 1) * var(--gb-hover, 1)))`;
			if (boost) filter += ` saturate(calc(1 + ${boost.toFixed(4)} * var(--gb-reveal, 1)))`;
			const mask = `linear-gradient(${towards[edge]}, transparent ${((i / count) * 100).toFixed(2)}%, #000 ${(((i + 1) / count) * 100).toFixed(2)}%)`;
			return { filter, mask };
		});
	});

	const wash = $derived.by(() => {
		if (!tint || tint === 'transparent') return undefined;
		const shape = curves[curve] ?? curves.linear;
		const stops = Array.from({ length: 9 }, (_, k) => {
			const t = shape(k / 8);
			const alpha = t * t * t * (t * (t * 6 - 15) + 10);
			return `rgb(0 0 0 / ${alpha.toFixed(3)}) ${((k / 8) * 100).toFixed(1)}%`;
		});
		return `linear-gradient(${towards[edge]}, ${stops.join(', ')})`;
	});

	$effect(() => {
		if (!autoHide) {
			reveal = undefined;
			return;
		}
		const scroller = findScroller(container, node, page, vertical);
		if (!scroller) return;
		const element = scroller instanceof Element ? scroller : null;
		const fromStart = edge === 'top' || edge === 'left';
		const axis = vertical;

		const update = () => {
			const root = document.documentElement;
			const offset = element
				? axis
					? element.scrollTop
					: element.scrollLeft
				: axis
					? scrollY
					: scrollX;
			const limit = element
				? axis
					? element.scrollHeight - element.clientHeight
					: element.scrollWidth - element.clientWidth
				: axis
					? root.scrollHeight - innerHeight
					: root.scrollWidth - innerWidth;
			const box = node.getBoundingClientRect();
			const room = fromStart ? offset : limit - offset;
			reveal = clamp01(room / Math.max(axis ? box.height : box.width, 1)).toFixed(3);
		};

		update();
		const source = element ?? window;
		source.addEventListener('scroll', update, { passive: true });
		window.addEventListener('resize', update);
		const observer = element ? new ResizeObserver(update) : null;
		if (element && observer) {
			observer.observe(element);
			if (element.firstElementChild) observer.observe(element.firstElementChild);
		}
		return () => {
			source.removeEventListener('scroll', update);
			window.removeEventListener('resize', update);
			observer?.disconnect();
		};
	});

	// the blur ignores the pointer, so hovering is tested against its box from window events
	$effect(() => {
		const intensity = hoverIntensity;
		if (intensity === 1) return;
		let frame = 0;
		let inside = false;
		let point: { x: number; y: number } | null = null;

		const test = () => {
			frame = 0;
			if (!point) return;
			const box = node.getBoundingClientRect();
			const over =
				point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
			if (over === inside) return;
			inside = over;
			hover = inside ? String(Math.max(intensity, 0)) : '1';
		};
		const onMove = (event: PointerEvent) => {
			point = { x: event.clientX, y: event.clientY };
			frame ||= requestAnimationFrame(test);
		};
		const onLeave = () => {
			point = null;
			inside = false;
			hover = '1';
		};

		window.addEventListener('pointermove', onMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener('pointermove', onMove);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			hover = undefined;
		};
	});
</script>

<div
	bind:this={node}
	class={['gradual-blur', className, classes]}
	class:page
	class:rounded={!page && !span}
	class:span={!!span}
	data-edge={edge}
	style:--gb-depth={withUnit(vertical ? height : (width ?? height), 'px')}
	style:--gb-span={span}
	style:--gb-z={zIndex}
	style:--gb-fade="{withUnit(duration, 's')} {easing}"
	style:--gb-reveal={reveal}
	style:--gb-hover={hover}
	{style}
	aria-hidden="true"
>
	{#each blurs as layer, index (index)}
		<div
			class="layer"
			style:backdrop-filter={layer.filter}
			style:-webkit-backdrop-filter={layer.filter}
			style:mask-image={layer.mask}
			style:-webkit-mask-image={layer.mask}
			style:opacity
		></div>
	{/each}
	{#if wash}
		<div
			class="wash"
			style:background={tint}
			style:mask-image={wash}
			style:-webkit-mask-image={wash}
		></div>
	{/if}
</div>

<style>
	.gradual-blur {
		position: absolute;
		z-index: var(--gb-z);
		pointer-events: none;
	}
	.page {
		position: fixed;
	}
	[data-edge='top'],
	[data-edge='bottom'] {
		left: 0;
		right: 0;
		height: var(--gb-depth);
	}
	[data-edge='left'],
	[data-edge='right'] {
		top: 0;
		bottom: 0;
		width: var(--gb-depth);
	}
	[data-edge='top'] {
		top: 0;
	}
	[data-edge='bottom'] {
		bottom: 0;
	}
	[data-edge='left'] {
		left: 0;
	}
	[data-edge='right'] {
		right: 0;
	}
	.span {
		width: var(--gb-span);
		margin-inline: auto;
	}
	.rounded:is([data-edge='top'], [data-edge='left']) {
		border-top-left-radius: inherit;
	}
	.rounded:is([data-edge='top'], [data-edge='right']) {
		border-top-right-radius: inherit;
	}
	.rounded:is([data-edge='bottom'], [data-edge='left']) {
		border-bottom-left-radius: inherit;
	}
	.rounded:is([data-edge='bottom'], [data-edge='right']) {
		border-bottom-right-radius: inherit;
	}
	.layer,
	.wash {
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}
	.layer {
		transition:
			backdrop-filter var(--gb-fade),
			-webkit-backdrop-filter var(--gb-fade);
	}
	.wash {
		opacity: calc(var(--gb-reveal, 1) * min(var(--gb-hover, 1), 1));
		transition: opacity var(--gb-fade);
	}
	@media (prefers-reduced-motion: reduce) {
		.layer,
		.wash {
			transition: none;
		}
	}
</style>
