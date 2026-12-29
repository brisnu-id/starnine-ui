<script module lang="ts">
	import type { Component, Snippet } from 'svelte';

	export interface PillNavItem {
		label: string;
		href?: string;
		icon?: Snippet;
		/** Replaces the label for screen readers. */
		ariaLabel?: string;
	}

	type Rect = { left: number; width: number };
	type Spring = { x: number; v: number };

	const defaultItems: PillNavItem[] = [
		{ label: 'Beranda', href: '#' },
		{ label: 'Layanan', href: '#layanan' },
		{ label: 'Tentang', href: '#tentang' },
		{ label: 'Kontak', href: '#kontak' }
	];

	const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Dark or white text for a hex background, by relative luminance. */
	function contrastInk(color?: string) {
		const hex = (color ?? '').trim().replace('#', '');
		if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
		const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
		const channel = (at: number) => {
			const value = parseInt(full.slice(at, at + 2), 16) / 255;
			return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
		};
		return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4) > 0.36
			? '#0a0a0a'
			: '#ffffff';
	}

	const readPx = (element: Element, name: string) =>
		parseFloat(getComputedStyle(element).getPropertyValue(name)) || 0;

	/** One damped-spring step toward `target`; `stiffness` and `drag` are the spring and velocity terms. */
	function pull(spring: Spring, target: number, stiffness: number, drag: number, dt: number) {
		spring.v += (-stiffness * (spring.x - target) - drag * spring.v) * dt;
		spring.x += spring.v * dt;
	}

	const prefersStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
</script>

<script lang="ts">
	import { tick, untrack } from 'svelte';

	interface Props {
		/** Image URL or a snippet for the round logo button; none leaves it out. */
		logo?: string | Snippet;
		logoAlt?: string;
		logoHref?: string;
		items?: PillNavItem[];
		/** Makes the active item follow this href instead of the last click. */
		activeHref?: string;
		defaultActiveIndex?: number;
		onItemClick?: (item: PillNavItem, index: number, event: MouseEvent) => void;
		/** Element or component used for links, e.g. a router link. */
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		linkComponent?: string | Component<any>;
		theme?: 'dark' | 'light';
		/** Logo and links as separate pills, or one bar. */
		layout?: 'split' | 'joined';
		size?: 'sm' | 'md' | 'lg';
		surface?: 'glass' | 'solid' | 'none';
		/** Links drawn as raised tiles, or as plain text. */
		itemStyle?: 'pill' | 'plain';
		/** Fill rises through the link under the pointer, or one pill glides between links. */
		hoverEffect?: 'fill' | 'glide' | 'none';
		/** How the active link is marked. */
		indicator?: 'dot' | 'pill' | 'none';
		/** Colour of the pill and dot; text on it is picked for contrast unless highlightTextColor is set. */
		highlightColor?: string;
		highlightTextColor?: string;
		barColor?: string;
		textColor?: string;
		/** Overshoot of the glide and dot springs, 0 to 1. */
		bounce?: number;
		/** How far the glide's leading edge runs ahead of its trailing edge, 0 to 1. */
		stretch?: number;
		/** Play the entrance animation. */
		intro?: boolean;
		/** Fold into a menu button when the links do not fit, always, or never. */
		collapse?: 'auto' | 'always' | 'never';
		onMenuToggle?: (open: boolean) => void;
		ariaLabel?: string;
		class?: string;
		style?: string;
	}

	let {
		logo,
		logoAlt = 'Logo',
		logoHref = '#',
		items = defaultItems,
		activeHref,
		defaultActiveIndex = 0,
		onItemClick,
		linkComponent = 'a',
		theme = 'dark',
		layout = 'split',
		size = 'md',
		surface = 'glass',
		itemStyle = 'pill',
		hoverEffect = 'fill',
		indicator = 'dot',
		highlightColor,
		highlightTextColor,
		barColor,
		textColor,
		bounce = 0.3,
		stretch = 0.5,
		intro = true,
		collapse = 'auto',
		onMenuToggle,
		ariaLabel = 'Navigasi utama',
		class: className,
		style
	}: Props = $props();

	const panelId = $props.id();

	let nav = $state<HTMLElement>();
	let bar = $state<HTMLDivElement>();
	let track = $state<HTMLDivElement>();
	let glideEl = $state<HTMLSpanElement>();
	let inkEl = $state<HTMLDivElement>();
	let dotEl = $state<HTMLSpanElement>();
	let logoEl = $state<HTMLSpanElement>();
	let markEl = $state<HTMLSpanElement>();
	let toggleEl = $state<HTMLButtonElement>();
	let panel = $state<HTMLDivElement>();
	let measureEl = $state<HTMLDivElement>();
	let measureList = $state<HTMLDivElement>();
	const slots = $state<HTMLLIElement[]>([]);

	// clicking sets it until `defaultActiveIndex` changes; `activeHref` overrides it
	let selected = $derived(defaultActiveIndex);
	let collapsed = $state(untrack(() => collapse === 'always'));
	let open = $state(false);
	// stays true while the closing animation plays
	let panelShown = $state(false);
	// the item the pointer or keyboard is on, -1 for none
	let hover = $state(-1);
	let focused = $state(false);

	const activeIndex = $derived(
		activeHref === undefined ? selected : items.findIndex((item) => item.href === activeHref)
	);
	const joined = $derived(layout === 'joined');
	const fill = $derived(hoverEffect === 'fill');
	const glide = $derived(!fill && (hoverEffect === 'glide' || indicator === 'pill'));

	const highlightInk = $derived(
		highlightColor ? highlightTextColor || contrastInk(highlightColor) : highlightTextColor
	);

	// ---- the glide, ink and dot: three layers moved by springs, outside Svelte's rendering ----

	const left: Spring = { x: 0, v: 0 };
	const right: Spring = { x: 0, v: 0 };
	const dot: Spring = { x: 0, v: 0 };
	const press: Spring = { x: 1, v: 0 };
	let glideAlpha = 0;
	let dotAlpha = 0;
	let pop = 1;
	let pressing = false;
	let sliding = false;
	// the entrance holds the glide back until the links have slid in
	let waiting = false;
	let still = false;
	let rects: Rect[] = [];
	let trackSize = { width: 0, height: 0 };
	let frame = 0;
	let last = 0;

	/** The link the glide pill sits on, -1 for none. */
	function glideTarget() {
		if (fill) return -1;
		if (hoverEffect === 'glide' && hover >= 0) return hover;
		return indicator === 'pill' ? activeIndex : -1;
	}

	function measure() {
		rects = [];
		if (!track) return;
		trackSize = { width: track.offsetWidth, height: track.offsetHeight };
		slots.forEach((slot, index) => {
			if (!slot) return;
			rects[index] = { left: slot.offsetLeft, width: slot.offsetWidth };
			// big enough for the fill circle to cover the whole link from below
			const reach = Math.ceil(2 * Math.hypot(slot.offsetWidth / 2, slot.offsetHeight)) + 2;
			slot.style.setProperty('--pn-fill', `${reach}px`);
		});
	}

	/** Moves toward `to` by a time constant, or jumps there with reduced motion. */
	const approach = (from: number, to: number, dt: number, tau: number) =>
		from + (to - from) * (still ? 1 : 1 - Math.exp(-dt / tau));

	/** Returns whether it still needs frames. */
	function moveGlide(dt: number, target?: Rect) {
		if (!target || waiting) {
			glideAlpha = approach(glideAlpha, 0, dt, 0.07);
			if (glideAlpha > 0.002) return true;
			glideAlpha = 0;
			return false;
		}
		const [to0, to1] = [target.left, target.left + target.width];
		if (glideAlpha < 0.02 && !sliding) {
			// shows up in place with a small pop
			[left.x, right.x, left.v, right.v, pop] = [to0, to1, 0, 0, 0.9];
		}
		if (still) {
			[left.x, right.x, left.v, right.v] = [to0, to1, 0, 0];
		} else {
			// the edge in the direction of travel is stiffer, so the pill stretches as it goes
			const base = 520;
			const direction = Math.sign((to0 + to1) / 2 - (left.x + right.x) / 2);
			const lead = base * (1 + 0.9 * clamp(stretch, 0, 1));
			const trail = base * (1 - 0.5 * clamp(stretch, 0, 1));
			const kLeft = direction < 0 ? lead : direction > 0 ? trail : base;
			const kRight = direction > 0 ? lead : direction < 0 ? trail : base;
			const zeta = 1 - 0.55 * clamp(bounce, 0, 1);
			const steps = Math.ceil(dt * 240);
			for (let i = 0; i < steps; i++) {
				pull(left, to0, kLeft, 2 * zeta * Math.sqrt(kLeft), dt / steps);
				pull(right, to1, kRight, 2 * zeta * Math.sqrt(kRight), dt / steps);
			}
		}
		glideAlpha = approach(glideAlpha, 1, dt, 0.06);
		const busy =
			Math.abs(left.x - to0) > 0.05 ||
			Math.abs(right.x - to1) > 0.05 ||
			Math.abs(left.v) > 0.5 ||
			Math.abs(right.v) > 0.5 ||
			glideAlpha < 0.999;
		if (!busy) sliding = false;
		return busy;
	}

	function moveDot(dt: number) {
		const target = indicator === 'dot' ? rects[activeIndex] : undefined;
		if (!target || waiting) {
			dotAlpha = approach(dotAlpha, 0, dt, 0.1);
			if (dotAlpha > 0.002) return true;
			dotAlpha = 0;
			return false;
		}
		const center = target.left + target.width / 2;
		if (dotAlpha < 0.02 || still) [dot.x, dot.v] = [center, 0];
		if (!still) {
			const k = 360;
			const zeta = 1 - 0.5 * clamp(bounce, 0, 1);
			const steps = Math.ceil(dt * 240);
			for (let i = 0; i < steps; i++) pull(dot, center, k, 2 * zeta * Math.sqrt(k), dt / steps);
		}
		dotAlpha = approach(dotAlpha, 1, dt, 0.1);
		return Math.abs(dot.x - center) > 0.05 || Math.abs(dot.v) > 0.5 || dotAlpha < 0.999;
	}

	function render() {
		const width = Math.max(0, right.x - left.x);
		const scale = press.x * pop;
		const target = rects[glideTarget()];
		const squash = target ? 1 - clamp((width / Math.max(target.width, 1) - 1) * 0.3, 0, 0.14) : 1;
		if (glideEl) {
			glideEl.style.width = `${width}px`;
			glideEl.style.transform = `translate3d(${left.x}px, 0, 0) scale(${scale}, ${scale * squash})`;
			glideEl.style.opacity = `${glideAlpha}`;
		}
		if (inkEl) {
			// the ink layer shows the highlighted label colour, clipped to the glide pill
			const half = (width * scale) / 2;
			const center = (left.x + right.x) / 2;
			const inset = (trackSize.height * (1 - scale * squash)) / 2;
			inkEl.style.clipPath = `inset(${inset}px ${trackSize.width - center - half}px ${inset}px ${center - half}px round ${trackSize.height / 2}px)`;
			inkEl.style.opacity = `${glideAlpha}`;
		}
		if (dotEl) {
			const stretched = 1 + clamp(Math.abs(dot.v) / 700, 0, 2.2);
			dotEl.style.transform = `translate3d(${dot.x}px, 0, 0) scaleX(${stretched})`;
			dotEl.style.opacity = `${dotAlpha}`;
		}
	}

	function step(now: number) {
		frame = 0;
		const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
		last = now;
		let busy = moveGlide(dt, rects[glideTarget()]);
		busy = moveDot(dt) || busy;
		pop = approach(pop, 1, dt, 0.09);
		const rest = pressing ? 0.95 : 1;
		if (still) [press.x, press.v] = [rest, 0];
		else pull(press, rest, 700, 30, dt);
		busy =
			busy ||
			Math.abs(1 - pop) > 0.001 ||
			Math.abs(press.x - rest) > 0.0005 ||
			Math.abs(press.v) > 0.01;
		render();
		if (busy) frame = requestAnimationFrame(step);
	}

	function wake() {
		if (frame) return;
		last = 0;
		frame = requestAnimationFrame(step);
	}

	function refresh() {
		measure();
		wake();
	}

	// ---- pointer and keyboard state ----

	function enter(index: number, event: PointerEvent) {
		if (event.pointerType === 'touch') return;
		[hover, focused] = [index, false];
		wake();
	}

	function leave() {
		if (focused) return;
		hover = -1;
		wake();
	}

	function focusIn(index: number, event: FocusEvent) {
		focused = event.target instanceof Element && event.target.matches(':focus-visible');
		if (focused) hover = index;
		wake();
	}

	function focusOut() {
		if (!focused) return;
		[focused, hover] = [false, -1];
		wake();
	}

	function grab(event: PointerEvent) {
		if (event.button > 0) return;
		pressing = true;
		wake();
	}

	function release() {
		if (!pressing) return;
		pressing = false;
		wake();
	}

	function choose(item: PillNavItem, index: number, event: MouseEvent) {
		onItemClick?.(item, index, event);
		selected = index;
	}

	function chooseRow(item: PillNavItem, index: number, event: MouseEvent) {
		choose(item, index, event);
		open = false;
		onMenuToggle?.(false);
	}

	function toggle() {
		if (!open) panelShown = true;
		open = !open;
		onMenuToggle?.(open);
	}

	function spin(event: PointerEvent) {
		if (!markEl || event.pointerType === 'touch' || markEl.getAnimations().length || prefersStill())
			return;
		markEl.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], {
			duration: 900,
			easing: 'cubic-bezier(0.65, 0, 0.25, 1)'
		});
	}

	// ---- folding into a menu button when the links do not fit ----

	function fit() {
		if (!nav || !measureEl) return;
		if (collapse !== 'auto') {
			collapsed = collapse === 'always';
			return;
		}
		const parent = nav.parentElement;
		if (!parent) return;
		const styles = getComputedStyle(parent);
		const available =
			parent.clientWidth -
			(parseFloat(styles.paddingLeft) || 0) -
			(parseFloat(styles.paddingRight) || 0);
		const list = measureList?.offsetWidth ?? 0;
		const [height, pad, gap, inner] = ['--pn-h', '--pn-pad', '--pn-gap', '--pn-inner'].map((name) =>
			readPx(nav!, name)
		);
		const need = joined
			? pad * 2 + (logo ? inner + 2 : 0) + list
			: (logo ? height + gap : 0) + list + pad * 2;
		collapsed = need > available + 0.5;
	}

	function playIntro() {
		if (!nav || prefersStill()) return;
		const spring = (element: HTMLElement | undefined, delay: number) =>
			element?.animate(
				[
					{ opacity: 0, transform: 'scale(0.6)' },
					{ opacity: 1, transform: 'scale(1)' }
				],
				{ duration: 700, delay, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', fill: 'backwards' }
			);
		spring(logoEl, 0);
		if (collapsed) {
			spring(toggleEl, 120);
			return;
		}
		waiting = true;
		const shape = joined ? nav : bar;
		if (shape) {
			const [width, height] = [shape.offsetWidth, shape.offsetHeight];
			shape.animate(
				[
					{ clipPath: `inset(0px ${Math.max(0, width - height)}px 0px 0px round ${height / 2}px)` },
					{ clipPath: `inset(0px 0px 0px 0px round ${height / 2}px)` }
				],
				{ duration: 760, delay: 90, easing: EASE_OUT, fill: 'backwards' }
			);
		}
		slots.forEach((slot, index) =>
			slot?.animate(
				[
					{ opacity: 0, transform: 'translateX(-10px)' },
					{ opacity: 1, transform: 'translateX(0)' }
				],
				{ duration: 560, delay: 200 + index * 50, easing: EASE_OUT, fill: 'backwards' }
			)
		);
	}

	/** The menu panel grows out of the button and folds back into it. */
	function animatePanel(element: HTMLElement, opening: boolean) {
		const [width, height] = [element.offsetWidth, element.offsetHeight];
		const head = joined ? nav!.offsetHeight : (toggleEl?.offsetHeight ?? 44);
		const folded = joined
			? `inset(0px 0px ${Math.max(0, height - head)}px 0px round ${head / 2}px)`
			: `inset(0px 0px ${Math.max(0, height - head)}px ${Math.max(0, width - head)}px round ${head / 2}px)`;
		const unfolded = 'inset(0px 0px 0px 0px round 24px)';
		const rows = element.querySelectorAll('li');
		const running: Animation[] = [];
		if (opening) {
			if (prefersStill()) return;
			running.push(
				element.animate([{ clipPath: folded }, { clipPath: unfolded }], {
					duration: 560,
					easing: EASE_OUT
				})
			);
			rows.forEach((row, index) =>
				running.push(
					row.animate(
						[
							{ opacity: 0, transform: 'translateY(-8px)' },
							{ opacity: 1, transform: 'translateY(0)' }
						],
						{ duration: 420, delay: 90 + index * 40, easing: EASE_OUT, fill: 'backwards' }
					)
				)
			);
		} else {
			if (prefersStill()) {
				panelShown = false;
				return;
			}
			const fold = element.animate([{ clipPath: unfolded }, { clipPath: folded }], {
				duration: 380,
				easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
				fill: 'forwards'
			});
			fold.onfinish = () => (panelShown = false);
			running.push(fold);
			rows.forEach((row) =>
				running.push(
					row.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' })
				)
			);
		}
		return () =>
			running.forEach((animation) => {
				animation.onfinish = null;
				animation.cancel();
			});
	}

	// ---- lifecycle ----

	$effect(() =>
		untrack(() => {
			still = prefersStill();
			let alive = true;
			let timer: ReturnType<typeof setTimeout>;
			fit();
			const observer = new ResizeObserver(fit);
			if (nav?.parentElement) observer.observe(nav.parentElement);
			if (measureEl) observer.observe(measureEl);
			// wait for the layout that `fit` chose before measuring or animating
			tick().then(() => {
				if (!alive) return;
				if (intro) playIntro();
				measure();
				render();
				if (waiting) {
					[left.x, right.x] = [0, 0];
					timer = setTimeout(() => {
						waiting = false;
						if (glideTarget() >= 0) [glideAlpha, sliding] = [1, true];
						wake();
					}, 420);
				}
				wake();
			});
			document.fonts?.ready.then(() => alive && refresh()).catch(() => {});
			window.addEventListener('pointerup', release);
			window.addEventListener('pointercancel', release);
			return () => {
				alive = false;
				clearTimeout(timer);
				observer.disconnect();
				cancelAnimationFrame(frame);
				frame = 0;
				window.removeEventListener('pointerup', release);
				window.removeEventListener('pointercancel', release);
			};
		})
	);

	$effect(() => {
		if (!track) return;
		const observer = new ResizeObserver(() => {
			measure();
			render();
			wake();
		});
		observer.observe(track);
		return () => observer.disconnect();
	});

	// links, sizes and modes all change where the glide and dot belong
	$effect(() => {
		void [
			collapsed,
			items,
			activeIndex,
			hoverEffect,
			indicator,
			size,
			layout,
			itemStyle,
			surface,
			theme,
			bounce,
			stretch
		];
		untrack(refresh);
	});

	$effect(() => {
		void [collapse, joined, logo, size, collapsed];
		untrack(fit);
	});

	$effect(() => {
		if (!collapsed) open = false;
	});

	$effect(() => {
		const [opening, element] = [open, panel];
		if (!element || !nav) return;
		return untrack(() => animatePanel(element, opening));
	});

	$effect(() => {
		if (!open) return;
		const onPointerDown = (event: PointerEvent) => {
			if (!(event.target instanceof Node && nav?.contains(event.target))) open = false;
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			open = false;
			toggleEl?.focus();
		};
		document.addEventListener('pointerdown', onPointerDown);
		document.addEventListener('keydown', onKeyDown);
		return () => {
			document.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('keydown', onKeyDown);
		};
	});
</script>

{#snippet face(item: PillNavItem)}{#if item.icon}{@render item.icon()}{/if}{item.label}{/snippet}

{#snippet barContent(item: PillNavItem)}
	{#if fill}<span class="fill" aria-hidden="true"></span>{/if}
	<span class="face">{@render face(item)}</span>
	{#if fill}<span class="face alt" aria-hidden="true">{@render face(item)}</span>{/if}
{/snippet}

{#snippet link(item: PillNavItem, attrs: Record<string, unknown>, content: Snippet<[PillNavItem]>)}
	{#if !item.href}
		<button type="button" {...attrs}>{@render content(item)}</button>
	{:else if typeof linkComponent === 'string'}
		<svelte:element this={linkComponent} {...{ href: item.href, ...attrs }}>
			{@render content(item)}
		</svelte:element>
	{:else}
		{@const Link = linkComponent}
		<Link href={item.href} {...attrs}>{@render content(item)}</Link>
	{/if}
{/snippet}

{#snippet logoMark()}
	<span bind:this={markEl} class="mark">
		{#if typeof logo === 'string'}
			<img src={logo} alt="" draggable="false" />
		{:else if logo}
			{@render logo()}
		{/if}
	</span>
{/snippet}

<nav
	bind:this={nav}
	class={['pill-nav', joined && 'surface', className]}
	data-theme={theme}
	data-size={size}
	data-surface={surface}
	data-layout={layout}
	data-items={itemStyle}
	data-collapsed={collapsed || undefined}
	data-open={open || undefined}
	data-panel={panelShown || undefined}
	data-focus={(focused && hover >= 0) || undefined}
	data-dot-lit={(fill && hover >= 0 && hover === activeIndex) || undefined}
	style:--pn-surface={barColor}
	style:--pn-solid={barColor}
	style:--pn-strong={textColor}
	style:--pn-text={textColor && `color-mix(in srgb, ${textColor} 64%, transparent)`}
	style:--pn-pill={highlightColor}
	style:--pn-dot={highlightColor}
	style:--pn-pill-shadow={highlightColor &&
		'inset 0 1px 0 rgb(255 255 255 / 0.22), 0 6px 16px -6px rgb(0 0 0 / 0.45)'}
	style:--pn-pill-ink={highlightInk}
	{style}
	aria-label={ariaLabel}
>
	{#if logo}
		<span bind:this={logoEl} class={['logo', !joined && 'surface']}>
			{#if typeof linkComponent === 'string'}
				<svelte:element
					this={linkComponent}
					{...{
						href: logoHref,
						class: 'pn-logo-link',
						'aria-label': logoAlt,
						onpointerenter: spin
					}}
				>
					{@render logoMark()}
				</svelte:element>
			{:else}
				{@const Link = linkComponent}
				<Link href={logoHref} class="pn-logo-link" aria-label={logoAlt} onpointerenter={spin}>
					{@render logoMark()}
				</Link>
			{/if}
			{#if !joined}<span class="rim"></span>{/if}
		</span>
	{/if}

	{#if !collapsed}
		<div bind:this={bar} class={['bar', !joined && 'surface']}>
			<div bind:this={track} class="track" role="presentation" onpointerleave={leave}>
				<ul class="list">
					{#each items as item, index (`${item.label}-${index}`)}
						<li
							bind:this={slots[index]}
							class="slot"
							data-on={(fill && indicator === 'pill' && index === activeIndex) || undefined}
							data-lit={hover === index || undefined}
							data-hover={(fill && hover === index) || undefined}
							onpointerenter={(event) => enter(index, event)}
							onpointerdown={grab}
							onfocusin={(event) => focusIn(index, event)}
							onfocusout={focusOut}
						>
							{@render link(
								item,
								{
									class: 'pn-item',
									'aria-current': index === activeIndex ? 'page' : undefined,
									'aria-label': item.ariaLabel,
									onclick: (event: MouseEvent) => choose(item, index, event)
								},
								barContent
							)}
						</li>
					{/each}
				</ul>
				{#if glide}
					<span bind:this={glideEl} class="glide" aria-hidden="true"></span>
					<div bind:this={inkEl} class="ink" aria-hidden="true">
						{#each items as item, index (`${item.label}-${index}`)}
							<span class="ink-item">{@render face(item)}</span>
						{/each}
					</div>
				{/if}
				{#if indicator === 'dot'}<span bind:this={dotEl} class="dot" aria-hidden="true"></span>{/if}
			</div>
			{#if !joined}<span class="rim"></span>{/if}
		</div>
	{/if}

	{#if collapsed}
		<button
			bind:this={toggleEl}
			type="button"
			class={['toggle', !joined && 'surface']}
			aria-expanded={open}
			aria-controls={panelId}
			aria-label={open ? 'Tutup menu' : 'Buka menu'}
			onclick={toggle}
		>
			<span class="burger" aria-hidden="true">
				<span class="line top"></span>
				<span class="line bottom"></span>
			</span>
			{#if !joined}<span class="rim"></span>{/if}
		</button>
	{/if}

	{#if collapsed && panelShown}
		<div bind:this={panel} id={panelId} class="panel surface">
			<ul class="menu">
				{#each items as item, index (`${item.label}-${index}`)}
					<li>
						{@render link(
							item,
							{
								class: 'pn-row',
								'aria-current': index === activeIndex ? 'page' : undefined,
								tabindex: open ? undefined : -1,
								onclick: (event: MouseEvent) => chooseRow(item, index, event)
							},
							face
						)}
					</li>
				{/each}
			</ul>
			<span class="rim"></span>
		</div>
	{/if}

	<!-- invisible copy of the links, to know how wide they need to be -->
	<div bind:this={measureEl} class="measure" aria-hidden="true">
		<div bind:this={measureList} class="list">
			{#each items as item, index (`${item.label}-${index}`)}
				<span class="ink-item">{@render face(item)}</span>
			{/each}
		</div>
	</div>

	{#if joined}<span class="rim outer"></span>{/if}
</nav>

<style>
	/* palette: dark by default, light overrides; sizes: md by default */
	.pill-nav {
		--pn-surface: rgb(20 20 20 / 0.72);
		--pn-solid: #141414;
		--pn-edge: rgb(255 255 255 / 0.08);
		--pn-rim: rgb(255 255 255 / 0.07);
		--pn-shadow: 0 22px 44px -20px rgb(0 0 0 / 0.8), 0 6px 16px -8px rgb(0 0 0 / 0.5);
		--pn-text: rgb(255 255 255 / 0.64);
		--pn-strong: #fafafa;
		--pn-pill: linear-gradient(
			180deg,
			var(--nu-brand-300, #6fddad) 0%,
			var(--nu-brand-400, #3dca8f) 100%
		);
		--pn-pill-ink: #0a0a0a;
		--pn-pill-shadow: inset 0 1px 0 rgb(255 255 255 / 0.5), 0 6px 16px -6px rgb(25 179 120 / 0.55);
		--pn-dot: var(--nu-brand-300, #6fddad);
		--pn-ring: rgb(111 221 173 / 0.7);
		--pn-row-hover: rgb(255 255 255 / 0.06);
		--pn-tile: linear-gradient(180deg, #2c2c2c 0%, #1b1b1b 100%);
		--pn-tile-rim:
			inset 0 0 0 1px rgb(255 255 255 / 0.07), inset 0 1px 0 rgb(255 255 255 / 0.12),
			0 4px 10px -4px rgb(0 0 0 / 0.7);
		--pn-blur: blur(20px) saturate(1.6);

		--pn-h: 44px;
		--pn-pad: 4px;
		--pn-inner: 36px;
		--pn-x: 16px;
		--pn-font: 14px;
		--pn-gap: 8px;
		--pn-mark: 22px;
		/* how far the label rolls up when the fill rises */
		--pn-roll: calc(var(--pn-inner) / 2 + 0.7em);

		position: relative;
		display: inline-flex;
		align-items: center;
		gap: var(--pn-gap);
		max-width: 100%;
		font-family: var(--nu-font-sans, inherit);
		font-size: var(--pn-font);
		line-height: 1;
		-webkit-tap-highlight-color: transparent;
	}
	.pill-nav[data-theme='light'] {
		--pn-surface: rgb(244 244 244 / 0.82);
		--pn-solid: #f4f4f4;
		--pn-edge: rgb(10 10 10 / 0.07);
		--pn-rim: rgb(255 255 255 / 0.95);
		--pn-shadow: 0 22px 44px -22px rgb(10 10 10 / 0.3), 0 6px 16px -10px rgb(10 10 10 / 0.16);
		--pn-text: rgb(10 10 10 / 0.6);
		--pn-strong: #0a0a0a;
		--pn-pill: linear-gradient(
			180deg,
			var(--nu-brand-700, #0f8a5b) 0%,
			var(--nu-brand-800, #0c6e49) 100%
		);
		--pn-pill-ink: #ffffff;
		--pn-pill-shadow: inset 0 1px 0 rgb(255 255 255 / 0.2), 0 6px 14px -6px rgb(12 110 73 / 0.5);
		--pn-dot: var(--nu-brand-700, #0f8a5b);
		--pn-ring: rgb(15 138 91 / 0.55);
		--pn-row-hover: rgb(10 10 10 / 0.05);
		--pn-tile: linear-gradient(180deg, #ffffff 0%, #f8f8f8 100%);
		--pn-tile-rim:
			inset 0 0 0 1px rgb(10 10 10 / 0.08), inset 0 1px 0 #fff, 0 4px 10px -5px rgb(10 10 10 / 0.25);
	}
	.pill-nav[data-surface='solid'] {
		--pn-surface: var(--pn-solid);
		--pn-blur: none;
	}
	.pill-nav[data-surface='none'] {
		--pn-surface: transparent;
		--pn-shadow: none;
		--pn-blur: none;
		--pn-edge: transparent;
		--pn-rim: transparent;
	}
	.pill-nav[data-size='sm'] {
		--pn-h: 36px;
		--pn-pad: 3px;
		--pn-inner: 30px;
		--pn-x: 12px;
		--pn-font: 13px;
		--pn-gap: 6px;
		--pn-mark: 18px;
	}
	.pill-nav[data-size='lg'] {
		--pn-h: 52px;
		--pn-pad: 5px;
		--pn-inner: 42px;
		--pn-x: 20px;
		--pn-font: 15px;
		--pn-gap: 10px;
		--pn-mark: 26px;
	}
	.pill-nav[data-items='pill'] {
		--pn-item-gap: 3px;
	}
	.pill-nav[data-collapsed] {
		display: flex;
		justify-content: space-between;
		width: 100%;
	}
	.pill-nav[data-layout='joined'] {
		gap: 2px;
		padding: var(--pn-pad);
		border-radius: 999px;
	}

	.surface {
		background: var(--pn-surface);
		box-shadow: var(--pn-shadow);
		-webkit-backdrop-filter: var(--pn-blur);
		backdrop-filter: var(--pn-blur);
	}
	/* while the menu panel is out it carries the surface instead */
	.pill-nav[data-panel] {
		background: transparent;
		box-shadow: none;
		-webkit-backdrop-filter: none;
		backdrop-filter: none;
	}
	.rim {
		position: absolute;
		inset: 0;
		z-index: 4;
		border-radius: inherit;
		box-shadow:
			inset 0 0 0 1px var(--pn-edge),
			inset 0 1px 0 var(--pn-rim);
		pointer-events: none;
	}
	[data-panel] > .rim.outer {
		opacity: 0;
	}

	.logo {
		position: relative;
		z-index: 2;
		display: inline-grid;
		flex: none;
		place-items: center;
		width: var(--pn-h);
		height: var(--pn-h);
		border-radius: 999px;
	}
	[data-layout='joined'] .logo,
	[data-layout='joined'] .toggle {
		width: var(--pn-inner);
		height: var(--pn-inner);
	}
	.logo :global(.pn-logo-link) {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		border-radius: inherit;
		color: var(--pn-strong);
		text-decoration: none;
		outline: none;
	}
	.logo :global(.pn-logo-link:focus-visible) {
		outline: 2px solid var(--pn-ring);
		outline-offset: 2px;
	}
	.mark {
		display: grid;
		place-items: center;
		width: var(--pn-mark);
		height: var(--pn-mark);
	}
	.mark :global(img),
	.mark :global(svg) {
		display: block;
		width: 100%;
		height: 100%;
	}
	.mark :global(img) {
		object-fit: contain;
	}

	.bar {
		position: relative;
		z-index: 1;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		min-width: 0;
		height: var(--pn-h);
		padding: var(--pn-pad);
		border-radius: 999px;
	}
	[data-layout='joined'] .bar {
		height: var(--pn-inner);
		padding: 0;
	}
	.track {
		position: relative;
		height: 100%;
	}
	.list {
		display: flex;
		align-items: stretch;
		gap: var(--pn-item-gap, 2px);
		height: 100%;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.slot {
		display: flex;
	}

	.slot :global(.pn-item) {
		position: relative;
		isolation: isolate;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 100%;
		padding: 0 var(--pn-x);
		overflow: hidden;
		border: 0;
		border-radius: 999px;
		background: none;
		color: var(--pn-text);
		font: inherit;
		font-weight: 500;
		letter-spacing: -0.005em;
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
		outline: none;
		transition: color 250ms ease;
	}
	.slot[data-lit] :global(.pn-item),
	.slot :global(.pn-item[aria-current='page']) {
		color: var(--pn-strong);
	}
	[data-items='pill'] .slot :global(.pn-item) {
		background: var(--pn-tile);
		box-shadow: var(--pn-tile-rim);
		color: var(--pn-strong);
	}
	.slot :global(.pn-item:focus-visible) {
		outline: 2px solid var(--pn-ring);
		outline-offset: -2px;
	}

	.face {
		display: inline-flex;
		align-items: center;
		gap: 0.45em;
		transition: transform 360ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	/* the same label again, waiting below to roll in over the fill */
	.face.alt {
		position: absolute;
		inset: 0;
		justify-content: center;
		color: var(--pn-pill-ink);
		transform: translateY(var(--pn-roll));
	}
	.face :global(svg),
	.ink-item :global(svg) {
		flex: none;
		width: 1.15em;
		height: 1.15em;
	}
	.slot[data-on] .face,
	.slot[data-hover] .face {
		transform: translateY(calc(var(--pn-roll) * -1));
		transition-duration: 500ms;
	}
	.slot[data-on] .face.alt,
	.slot[data-hover] .face.alt {
		transform: translateY(0);
	}
	.fill {
		position: absolute;
		top: 100%;
		left: 50%;
		z-index: -1;
		width: var(--pn-fill, 200%);
		height: var(--pn-fill, 200%);
		margin: calc(var(--pn-fill, 200%) / -2) 0 0 calc(var(--pn-fill, 200%) / -2);
		border-radius: 999px;
		background: var(--pn-pill);
		pointer-events: none;
		transform: scale(0);
		transition: transform 360ms cubic-bezier(0.4, 0, 0.2, 1);
	}
	.slot[data-on] .fill,
	.slot[data-hover] .fill {
		transform: scale(1);
		transition-duration: 550ms;
		transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
	}

	.glide {
		position: absolute;
		inset-block: 0;
		left: 0;
		width: 0;
		border-radius: 999px;
		background: var(--pn-pill);
		box-shadow: var(--pn-pill-shadow);
		opacity: 0;
		pointer-events: none;
		transform-origin: center;
		will-change: transform, width, opacity;
	}
	[data-focus] .glide {
		box-shadow:
			var(--pn-pill-shadow),
			0 0 0 2px var(--pn-ring);
	}
	.ink {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: stretch;
		gap: var(--pn-item-gap, 2px);
		color: var(--pn-pill-ink);
		clip-path: inset(0 100% 0 0);
		pointer-events: none;
	}
	.ink-item {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.45em;
		height: 100%;
		padding: 0 var(--pn-x);
		font-weight: 500;
		letter-spacing: -0.005em;
		white-space: nowrap;
	}
	.dot {
		position: absolute;
		bottom: calc((var(--pn-inner) - var(--pn-font)) / 4 - 2px);
		left: 0;
		width: 4px;
		height: 4px;
		margin-left: -2px;
		border-radius: 50%;
		background: var(--pn-dot);
		opacity: 0;
		pointer-events: none;
		transition: background-color 300ms ease;
		will-change: transform, opacity;
	}
	[data-dot-lit] .dot {
		background: var(--pn-pill-ink);
	}

	.toggle {
		position: relative;
		z-index: 3;
		display: inline-grid;
		flex: none;
		place-items: center;
		width: var(--pn-h);
		height: var(--pn-h);
		padding: 0;
		border: 0;
		border-radius: 999px;
		color: var(--pn-strong);
		cursor: pointer;
		outline: none;
	}
	[data-layout='joined'] .toggle {
		background: transparent;
	}
	.toggle:focus-visible {
		outline: 2px solid var(--pn-ring);
		outline-offset: 2px;
	}
	.burger {
		position: relative;
		width: 16px;
		height: 10px;
	}
	.line {
		position: absolute;
		left: 0;
		width: 100%;
		height: 1.5px;
		border-radius: 2px;
		background: currentColor;
		transition:
			top 450ms cubic-bezier(0.22, 1, 0.36, 1),
			rotate 450ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.line.top {
		top: 1.5px;
	}
	.line.bottom {
		top: 7px;
	}
	[data-open] .line {
		top: 4.25px;
	}
	[data-open] .line.top {
		rotate: 45deg;
	}
	[data-open] .line.bottom {
		rotate: -45deg;
	}

	.panel {
		position: absolute;
		inset-inline: 0;
		top: 0;
		z-index: 1;
		box-sizing: border-box;
		padding: calc(var(--pn-h) + 10px) 6px 6px;
		border-radius: var(--nu-radius-control, 4px);
	}
	[data-layout='joined'] .panel {
		padding-top: calc(var(--pn-h) + 4px);
	}
	.menu {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.menu :global(.pn-row) {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		height: calc(var(--pn-h) + 2px);
		padding: 0 16px;
		border: 0;
		border-radius: var(--nu-radius-control, 4px);
		background: none;
		color: var(--pn-strong);
		font: inherit;
		font-size: calc(var(--pn-font) + 1px);
		font-weight: 500;
		line-height: 1;
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		outline: none;
		transition: background-color 200ms ease;
	}
	.menu :global(.pn-row svg) {
		flex: none;
		width: 1.15em;
		height: 1.15em;
	}
	.menu :global(.pn-row:hover) {
		background: var(--pn-row-hover);
	}
	.menu :global(.pn-row[aria-current='page']) {
		background: var(--pn-pill);
		box-shadow: var(--pn-pill-shadow);
		color: var(--pn-pill-ink);
	}
	.menu :global(.pn-row:focus-visible) {
		outline: 2px solid var(--pn-ring);
		outline-offset: -2px;
	}
	.measure {
		position: absolute;
		top: 0;
		left: 0;
		display: flex;
		gap: 2px;
		visibility: hidden;
		pointer-events: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.slot :global(.pn-item),
		.face,
		.face.alt,
		.fill,
		.line,
		.menu :global(.pn-row) {
			transition: none;
		}
	}
</style>
