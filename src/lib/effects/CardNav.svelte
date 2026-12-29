<script module lang="ts">
	export interface CardNavLink {
		label: string;
		href?: string;
		ariaLabel?: string;
	}

	export interface CardNavItem {
		label: string;
		description?: string;
		/** Any CSS colour; tints the card. */
		bgColor?: string;
		/** Text colour on a tinted card. */
		textColor?: string;
		links?: CardNavLink[];
	}

	export interface CardNavCta {
		label: string;
		href?: string;
		onClick?: (event: MouseEvent) => void;
	}

	const defaultItems: CardNavItem[] = [
		{
			label: 'Tentang',
			description: 'Orang dan cerita di balik layanan ini.',
			links: [
				{ label: 'Profil', href: '#' },
				{ label: 'Karier', href: '#' }
			]
		},
		{
			label: 'Layanan',
			description: 'Pilihan layanan yang paling sering dipakai.',
			links: [
				{ label: 'Unggulan', href: '#' },
				{ label: 'Studi kasus', href: '#' }
			]
		},
		{
			label: 'Kontak',
			description: 'Sapa kami, setiap pesan kami baca.',
			links: [
				{ label: 'Email', href: '#' },
				{ label: 'X', href: '#' },
				{ label: 'LinkedIn', href: '#' }
			]
		}
	];

	// below this width the bar folds: menu on the right, logo on the left, cards stacked
	const narrowWidth = 560;
	const easeOut = (t: number) => 1 - (1 - t) ** 3;
	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Readable text colour for a hex background; null when it is not hex. */
	function contrastInk(color?: string) {
		const hex = (color ?? '').trim().replace('#', '');
		if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
		const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
		const channel = (at: number) => {
			const value = parseInt(full.slice(at, at + 2), 16) / 255;
			return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
		};
		const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
		return luminance > 0.36 ? '#0a0a0a' : '#ffffff';
	}
</script>

<script lang="ts">
	import { untrack, type Component, type Snippet } from 'svelte';

	interface Props {
		/** An image URL, or a snippet for inline markup. */
		logo?: string | Snippet;
		logoAlt?: string;
		logoHref?: string;
		items?: CardNavItem[];
		cta?: CardNavCta;
		theme?: 'dark' | 'light';
		surface?: 'glass' | 'solid';
		openOn?: 'click' | 'hover';
		cardEffect?: 'rise' | 'unfold' | 'fade';
		/** Delay between cards, as a share of the open motion, 0 to 0.3. */
		stagger?: number;
		/** Overshoot of the open motion, 0 to 1. */
		bounce?: number;
		/** Speed of the open motion, 0.2 to 3. */
		speed?: number;
		/** Minimum height of a card, in px. */
		cardHeight?: number;
		/** Widest the bar grows, in px. */
		maxWidth?: number;
		/** Any CSS colour for the call-to-action button. */
		accentColor?: string;
		/** Show the word next to the menu icon. */
		menuLabel?: boolean;
		/** Grow the bar in when it appears. */
		intro?: boolean;
		defaultOpen?: boolean;
		/** Controlled state; pair it with onOpenChange. */
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		/** Tag name or component used for every link, e.g. your router's link. */
		linkComponent?: string | Component<any>;
		onLinkClick?: (link: CardNavLink, item: CardNavItem, event: MouseEvent) => void;
		ariaLabel?: string;
		class?: string;
		style?: string;
	}

	let {
		logo,
		logoAlt = 'Logo',
		logoHref = '#',
		items = defaultItems,
		cta,
		theme = 'dark',
		surface = 'glass',
		openOn = 'click',
		cardEffect = 'rise',
		stagger = 0.12,
		bounce = 0.2,
		speed = 1,
		cardHeight = 176,
		maxWidth = 800,
		accentColor,
		menuLabel = true,
		intro = true,
		defaultOpen = false,
		open: openProp,
		onOpenChange,
		linkComponent = 'a',
		onLinkClick,
		ariaLabel = 'Navigasi utama',
		class: className,
		style
	}: Props = $props();

	const contentId = $props.id();

	let root = $state<HTMLDivElement>();
	let panel = $state<HTMLElement>();
	let content = $state<HTMLDivElement>();
	let menu = $state<HTMLButtonElement>();
	let bar = $state<HTMLDivElement>();
	let openState = $state(untrack(() => defaultOpen));
	let narrow = $state(false);

	const open = $derived(openProp === undefined ? openState : openProp);
	// the content stays visible while it folds shut, so it can animate out
	let shown = $state(untrack(() => open));

	// spring state: p goes 0 (shut) to 1 (open)
	const spring = { p: untrack(() => (open ? 1 : 0)), v: 0 };
	let contentHeight = 0;
	let frame = 0;
	let last = 0;
	let leaveTimer = 0;
	let still: MediaQueryList | undefined;

	function setOpen(next: boolean) {
		if (next === open) return;
		if (openProp === undefined) openState = next;
		onOpenChange?.(next);
	}

	function render() {
		if (!panel || !content) return;
		const barHeight = parseFloat(getComputedStyle(panel).getPropertyValue('--cn-bar')) || 60;
		panel.style.height = `${barHeight + Math.max(0, spring.p) * contentHeight}px`;

		const parts = [...content.querySelectorAll<HTMLElement>(':scope > .cards > .card, :scope > .cta-slot')];
		const gap = clamp(stagger, 0, 0.3);
		const lag = parts.length > 1 ? Math.min(gap, 0.7 / (parts.length - 1)) : 0;
		const span = 1 - lag * (parts.length - 1);
		parts.forEach((part, index) => {
			const local = clamp((spring.p - index * lag) / Math.max(span, 0.05), 0, 1);
			const e = easeOut(local);
			const { style } = part;
			style.filter = '';
			if (cardEffect === 'unfold') {
				style.transform = `translateY(${(1 - e) * -10}px) rotateX(${(1 - e) * -72}deg)`;
				style.opacity = `${clamp(local * 1.8, 0, 1)}`;
			} else if (cardEffect === 'fade') {
				style.transform = `translateY(${(1 - e) * 6}px)`;
				style.opacity = `${e}`;
				if (e < 0.999) style.filter = `blur(${(1 - e) * 6}px)`;
			} else {
				style.transform = `translateY(${(1 - e) * 26}px) scale(${0.97 + 0.03 * e})`;
				style.opacity = `${e}`;
			}
		});
	}

	function tick(now: number) {
		frame = 0;
		const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
		last = now;
		const target = open ? 1 : 0;
		if (still?.matches) {
			spring.p = target;
			spring.v = 0;
		} else {
			const k = 160 * clamp(speed, 0.2, 3) ** 2;
			// critically damped when closing, underdamped (bouncy) when opening
			const zeta = open ? 1 - 0.68 * clamp(bounce, 0, 1) : 1;
			const steps = Math.ceil(dt / (1 / 240));
			const h = dt / steps;
			for (let i = 0; i < steps; i++) {
				spring.v += (-k * (spring.p - target) - 2 * zeta * Math.sqrt(k) * spring.v) * h;
				spring.p += spring.v * h;
			}
		}
		const settled = Math.abs(spring.p - target) < 0.0005 && Math.abs(spring.v) < 0.002;
		if (settled) {
			spring.p = target;
			spring.v = 0;
		}
		render();
		if (settled && !target) shown = false;
		if (!settled) frame = requestAnimationFrame(tick);
	}

	function wake() {
		if (frame) return;
		last = 0;
		frame = requestAnimationFrame(tick);
	}

	// measure, then draw the current frame
	function refresh() {
		if (content) contentHeight = content.offsetHeight;
		render();
	}

	$effect(() => {
		const el = content;
		if (!el) return;
		still = matchMedia('(prefers-reduced-motion: reduce)');
		const observer = new ResizeObserver(() => untrack(refresh));
		observer.observe(el);
		untrack(refresh);
		return () => {
			cancelAnimationFrame(frame);
			frame = 0;
			observer.disconnect();
		};
	});

	$effect(() => {
		const value = open;
		untrack(() => {
			if (value) shown = true;
			refresh();
			wake();
		});
	});

	// repaint the cards when what they show or how they move changes
	$effect(() => {
		void [items, cta, narrow, cardEffect, stagger, cardHeight, maxWidth, theme, surface];
		untrack(refresh);
	});

	$effect(() => {
		const el = root;
		if (!el) return;
		const measure = () => (narrow = el.offsetWidth < narrowWidth);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		return () => observer.disconnect();
	});

	// one-time entrance: the bar grows out of a pill
	$effect(() => {
		const el = panel;
		const row = bar;
		if (!el || !row || !untrack(() => intro) || matchMedia('(prefers-reduced-motion: reduce)').matches)
			return;
		const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
		const { width, height } = el.getBoundingClientRect();
		const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 4;
		const animations = [
			el.animate(
				[
					{ clipPath: `inset(0px ${Math.max(0, (width - height) / 2)}px round ${height / 2}px)`, opacity: 0 },
					{ clipPath: `inset(0px 0px round ${radius}px)`, opacity: 1 }
				],
				{ duration: 820, easing: ease, fill: 'backwards' }
			),
			...[...row.children].map((child, index) =>
				child.animate(
					[
						{ opacity: 0, transform: 'translateY(8px)' },
						{ opacity: 1, transform: 'translateY(0)' }
					],
					{ duration: 560, delay: 220 + index * 70, easing: ease, fill: 'backwards' }
				)
			)
		];
		return () => animations.forEach((animation) => animation.cancel());
	});

	// close on an outside press or Escape
	$effect(() => {
		if (!open) return;
		const onPointerDown = (event: PointerEvent) => {
			if (event.target instanceof Node && root?.contains(event.target)) return;
			setOpen(false);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			setOpen(false);
			menu?.focus();
		};
		document.addEventListener('pointerdown', onPointerDown);
		document.addEventListener('keydown', onKeyDown);
		return () => {
			document.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('keydown', onKeyDown);
		};
	});

	$effect(() => () => window.clearTimeout(leaveTimer));

	function onPointerEnter(event: PointerEvent) {
		if (openOn !== 'hover' || event.pointerType === 'touch') return;
		window.clearTimeout(leaveTimer);
		setOpen(true);
	}

	function onPointerLeave(event: PointerEvent) {
		if (openOn !== 'hover' || event.pointerType === 'touch') return;
		window.clearTimeout(leaveTimer);
		leaveTimer = window.setTimeout(() => setOpen(false), 160);
	}
</script>

{#snippet anchor(target: CardNavLink | CardNavCta, attrs: Record<string, unknown>, label: Snippet)}
	{#if !target.href}
		<button type="button" {...attrs}>{@render label()}</button>
	{:else if typeof linkComponent === 'string'}
		<svelte:element this={linkComponent} {...{ href: target.href, ...attrs }}>
			{@render label()}
		</svelte:element>
	{:else}
		{@const Link = linkComponent}
		<Link href={target.href} {...attrs}>{@render label()}</Link>
	{/if}
{/snippet}

{#snippet ctaLabel()}{cta?.label}{/snippet}

{#snippet ctaButton(target: CardNavCta, wide: boolean)}
	{@render anchor(
		target,
		{
			class: wide ? 'cn-cta cn-cta-wide' : 'cn-cta',
			tabindex: wide && !open ? -1 : undefined,
			onclick: (event: MouseEvent) => {
				target.onClick?.(event);
				if (wide) setOpen(false);
			}
		},
		ctaLabel
	)}
{/snippet}

{#snippet arrow(name: string)}
	<svg
		class={name}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
	>
		<path d="M7 17 17 7M7 7h10v10" />
	</svg>
{/snippet}

{#snippet logoContent()}
	{#if typeof logo === 'string'}
		<img src={logo} alt="" draggable="false" />
	{:else if logo}
		{@render logo()}
	{/if}
{/snippet}

<div
	bind:this={root}
	class={['card-nav', className]}
	data-theme={theme}
	data-surface={surface}
	data-open={open || undefined}
	data-shown={shown || open || undefined}
	data-narrow={narrow || undefined}
	style:--cn-max="{maxWidth}px"
	style:--cn-card="{cardHeight}px"
	style:--cn-cta={accentColor}
	style:--cn-cta-ink={accentColor ? (contrastInk(accentColor) ?? '#ffffff') : undefined}
	style:--cn-cta-shadow={accentColor
		? 'inset 0 1px 0 rgb(255 255 255 / 0.22), 0 6px 16px -6px rgb(0 0 0 / 0.45)'
		: undefined}
	style:--cn-cta-hover={accentColor ? 'brightness(1.08)' : undefined}
	{style}
	role="presentation"
	onpointerenter={onPointerEnter}
	onpointerleave={onPointerLeave}
>
	<nav bind:this={panel} class="panel" aria-label={ariaLabel}>
		<div bind:this={bar} class="bar">
			<button
				bind:this={menu}
				type="button"
				class="menu"
				data-icon-only={menuLabel ? undefined : ''}
				aria-expanded={open}
				aria-controls={contentId}
				aria-label={menuLabel ? undefined : open ? 'Tutup menu' : 'Buka menu'}
				onclick={() => setOpen(!open)}
			>
				<span class="burger" aria-hidden="true">
					<span class="line line-top"></span>
					<span class="line line-bottom"></span>
				</span>
				{#if menuLabel}
					<span class="words">
						<span class="word word-open" aria-hidden={open}>Menu</span>
						<span class="word word-close" aria-hidden={!open}>Tutup</span>
					</span>
				{/if}
			</button>

			{#if logo}
				{#if typeof linkComponent === 'string'}
					<svelte:element
						this={linkComponent}
						{...{ href: logoHref, class: 'cn-logo', 'aria-label': logoAlt }}
					>
						{@render logoContent()}
					</svelte:element>
				{:else}
					{@const Link = linkComponent}
					<Link href={logoHref} class="cn-logo" aria-label={logoAlt}>{@render logoContent()}</Link>
				{/if}
			{/if}

			{#if cta && !narrow}
				{@render ctaButton(cta, false)}
			{/if}
		</div>

		<div bind:this={content} id={contentId} class="content" aria-hidden={!open}>
			<div class="cards">
				{#each items as item, index (`${item.label}-${index}`)}
					<div
						class="card"
						data-tinted={item.bgColor ? '' : undefined}
						style:background={item.bgColor}
						style:color={item.bgColor ? item.textColor : undefined}
					>
						<div class="head">
							<span class="label">{item.label}</span>
							{#if item.description}
								<p class="description">{item.description}</p>
							{/if}
						</div>
						<ul class="links">
							{#each item.links ?? [] as link, linkIndex (`${link.label}-${linkIndex}`)}
								{#snippet linkContent()}
									<span class="arrow" aria-hidden="true">
										{@render arrow('cn-arrow-out')}
										{@render arrow('cn-arrow-in')}
									</span>
									{link.label}
								{/snippet}
								<li>
									{@render anchor(
										link,
										{
											class: 'cn-link',
											'aria-label': link.ariaLabel,
											tabindex: open ? undefined : -1,
											onclick: (event: MouseEvent) => {
												onLinkClick?.(link, item, event);
												setOpen(false);
											}
										},
										linkContent
									)}
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</div>
			{#if cta && narrow}
				<div class="cta-slot">
					{@render ctaButton(cta, true)}
				</div>
			{/if}
		</div>
		<span class="rim"></span>
	</nav>
</div>


<style>
	.card-nav {
		--cn-bar: 60px;
		--cn-inset: 8px;
		--cn-gap: 8px;
		--cn-radius: var(--nu-radius-card, 4px);
		--cn-logo: 24px;
		--cn-blur: blur(20px) saturate(1.6);
		--cn-ease: cubic-bezier(0.22, 1, 0.36, 1);

		position: relative;
		width: 100%;
		max-width: var(--cn-max);
		height: var(--cn-bar);
		margin-inline: auto;
		font-family: var(--nu-font-sans, inherit);
		font-size: 14px;
		line-height: 1.4;
		-webkit-tap-highlight-color: transparent;
	}

	.card-nav[data-theme='dark'] {
		--cn-panel: rgb(20 20 20 / 0.72);
		--cn-solid: #141414;
		--cn-edge: rgb(255 255 255 / 0.08);
		--cn-highlight: rgb(255 255 255 / 0.07);
		--cn-shadow:
			0 24px 48px -20px rgb(0 0 0 / 0.8), 0 6px 16px -8px rgb(0 0 0 / 0.5);
		--cn-text: #f5f5f5;
		--cn-muted: rgb(245 245 245 / 0.56);
		--cn-hover: rgb(255 255 255 / 0.06);
		--cn-ring: rgb(245 245 245 / 0.55);
		--cn-tile: linear-gradient(180deg, #2a2a2a 0%, #1c1c1c 100%);
		--cn-tile-rim:
			inset 0 0 0 1px rgb(255 255 255 / 0.06), inset 0 1px 0 rgb(255 255 255 / 0.1),
			0 4px 10px -4px rgb(0 0 0 / 0.6);
		--cn-cta: linear-gradient(180deg, #3dca8f 0%, #19b378 100%);
		--cn-cta-ink: #0a0a0a;
		--cn-cta-shadow:
			inset 0 1px 0 rgb(255 255 255 / 0.35), 0 6px 16px -6px rgb(25 179 120 / 0.5);
		--cn-cta-hover: brightness(0.94);
	}
	.card-nav[data-theme='light'] {
		--cn-panel: rgb(244 244 244 / 0.84);
		--cn-solid: #f4f4f4;
		--cn-edge: rgb(10 10 10 / 0.07);
		--cn-highlight: rgb(255 255 255 / 0.95);
		--cn-shadow:
			0 24px 48px -24px rgb(10 10 10 / 0.3), 0 6px 16px -10px rgb(10 10 10 / 0.16);
		--cn-text: #0a0a0a;
		--cn-muted: rgb(10 10 10 / 0.56);
		--cn-hover: rgb(10 10 10 / 0.05);
		--cn-ring: rgb(10 10 10 / 0.45);
		--cn-tile: linear-gradient(180deg, #ffffff 0%, #fafafa 100%);
		--cn-tile-rim:
			inset 0 0 0 1px rgb(10 10 10 / 0.07), inset 0 1px 0 #fff, 0 4px 10px -5px rgb(10 10 10 / 0.22);
		--cn-cta: linear-gradient(180deg, #3dca8f 0%, #19b378 100%);
		--cn-cta-ink: #0a0a0a;
		--cn-cta-shadow:
			inset 0 1px 0 rgb(255 255 255 / 0.35), 0 6px 14px -6px rgb(25 179 120 / 0.45);
		--cn-cta-hover: brightness(0.94);
	}
	.card-nav[data-surface='solid'] {
		--cn-panel: var(--cn-solid);
		--cn-blur: none;
	}

	.panel {
		position: absolute;
		inset: 0 0 auto;
		z-index: 10;
		height: var(--cn-bar);
		overflow: hidden;
		border-radius: var(--cn-radius);
		background: var(--cn-panel);
		box-shadow: var(--cn-shadow);
		-webkit-backdrop-filter: var(--cn-blur);
		backdrop-filter: var(--cn-blur);
	}
	.rim {
		position: absolute;
		inset: 0;
		z-index: 3;
		border-radius: inherit;
		box-shadow:
			inset 0 0 0 1px var(--cn-edge),
			inset 0 1px 0 var(--cn-highlight);
		pointer-events: none;
	}

	.bar {
		position: relative;
		z-index: 2;
		box-sizing: border-box;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		height: var(--cn-bar);
		padding-inline: var(--cn-inset);
	}
	[data-narrow] .bar {
		grid-template-columns: auto 1fr auto;
	}

	.menu {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		justify-self: start;
		height: calc(var(--cn-bar) - var(--cn-inset) * 2);
		padding: 0 14px 0 16px;
		border: 0;
		border-radius: calc(var(--cn-radius) - var(--cn-inset));
		background: none;
		font: inherit;
		font-weight: 500;
		color: var(--cn-text);
		outline: none;
		cursor: pointer;
		transition: background-color 200ms ease;
	}
	.menu:hover {
		background: var(--cn-hover);
	}
	.menu[data-icon-only] {
		justify-content: center;
		width: calc(var(--cn-bar) - var(--cn-inset) * 2);
		padding: 0;
	}
	[data-narrow] .menu {
		grid-column: 3;
		grid-row: 1;
		justify-self: end;
	}

	.burger {
		position: relative;
		width: 18px;
		height: 12px;
	}
	.line {
		position: absolute;
		left: 0;
		width: 100%;
		height: 1.5px;
		border-radius: 2px;
		background: currentColor;
		transition:
			top 500ms var(--cn-ease),
			rotate 500ms var(--cn-ease);
	}
	.line-top {
		top: 2.25px;
	}
	.line-bottom {
		top: 8.25px;
	}
	[data-open] .line {
		top: 5.25px;
	}
	[data-open] .line-top {
		rotate: 45deg;
	}
	[data-open] .line-bottom {
		rotate: -45deg;
	}

	/* the label slides: "Menu" leaves upward as "Tutup" arrives from below */
	.words {
		position: relative;
		display: inline-grid;
		overflow: hidden;
	}
	.word {
		grid-area: 1 / 1;
		transition: transform 500ms var(--cn-ease);
	}
	.word-close {
		transform: translateY(110%);
	}
	[data-open] .word-open {
		transform: translateY(-110%);
	}
	[data-open] .word-close {
		transform: translateY(0);
	}

	/* links, the cta and the logo may be rendered by a custom component, so they are styled globally */
	.card-nav :global(.cn-logo) {
		display: inline-flex;
		align-items: center;
		justify-self: center;
		height: var(--cn-logo);
		color: var(--cn-text);
		text-decoration: none;
		outline: none;
	}
	.card-nav :global(.cn-logo img),
	.card-nav :global(.cn-logo svg) {
		display: block;
		width: auto;
		height: 100%;
	}
	[data-narrow] :global(.cn-logo) {
		grid-column: 1;
		grid-row: 1;
		justify-self: start;
		padding-left: 14px;
	}

	.card-nav :global(.cn-cta) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		justify-self: end;
		height: calc(var(--cn-bar) - var(--cn-inset) * 2);
		padding: 0 16px;
		border: 0;
		border-radius: calc(var(--cn-radius) - var(--cn-inset));
		background: var(--cn-cta);
		box-shadow: var(--cn-cta-shadow);
		font: inherit;
		font-weight: 600;
		white-space: nowrap;
		color: var(--cn-cta-ink);
		text-decoration: none;
		outline: none;
		cursor: pointer;
		transition: filter 200ms ease;
	}
	.card-nav :global(.cn-cta:hover) {
		filter: var(--cn-cta-hover);
	}
	.card-nav :global(.cn-cta-wide) {
		display: flex;
		width: 100%;
		height: 44px;
	}

	.card-nav :global(.cn-link) {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 3px 0;
		border: 0;
		border-radius: var(--nu-radius-control, 4px);
		background: none;
		font: inherit;
		font-size: 14px;
		font-weight: 500;
		color: inherit;
		text-decoration: none;
		opacity: 0.82;
		outline: none;
		cursor: pointer;
		transition: opacity 200ms ease;
	}
	.card-nav :global(.cn-link:hover) {
		opacity: 1;
	}

	.menu:focus-visible,
	.card-nav :global(.cn-logo:focus-visible),
	.card-nav :global(.cn-cta:focus-visible),
	.card-nav :global(.cn-link:focus-visible) {
		outline: 2px solid var(--cn-ring);
		outline-offset: 2px;
	}

	.content {
		visibility: hidden;
		position: absolute;
		inset: var(--cn-bar) 0 auto;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: var(--cn-gap);
		padding: 0 var(--cn-inset) var(--cn-inset);
		perspective: 900px;
	}
	[data-shown] .content {
		visibility: visible;
	}
	.cards {
		display: flex;
		gap: var(--cn-gap);
	}
	[data-narrow] .cards {
		flex-direction: column;
	}

	.card {
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex: 1 1 0;
		flex-direction: column;
		gap: 18px;
		min-width: 0;
		min-height: var(--cn-card);
		padding: 16px 16px 14px;
		border-radius: calc(var(--cn-radius) - var(--cn-inset));
		background: var(--cn-tile);
		box-shadow: var(--cn-tile-rim);
		color: var(--cn-text);
		transform-origin: top;
		will-change: transform, opacity;
	}
	.card[data-tinted] {
		box-shadow:
			inset 0 1px 0 rgb(255 255 255 / 0.16),
			0 4px 10px -4px rgb(0 0 0 / 0.45);
	}
	[data-narrow] .card {
		flex: none;
		gap: 10px;
		min-height: 0;
		padding: 14px 14px 12px;
	}
	.head {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.label {
		font-family: var(--nu-font-heading, inherit);
		font-size: 17px;
		font-weight: 600;
		letter-spacing: -0.015em;
	}
	.description {
		margin: 0;
		font-size: 13px;
		line-height: 1.45;
		color: var(--cn-muted);
	}
	.card[data-tinted] .description {
		color: inherit;
		opacity: 0.7;
	}
	.links {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: auto 0 0;
		padding: 0;
		list-style: none;
	}
	[data-narrow] .links {
		flex-flow: row wrap;
		gap: 2px 16px;
	}

	.arrow {
		position: relative;
		display: inline-block;
		flex: none;
		width: 14px;
		height: 14px;
		overflow: hidden;
	}
	.arrow svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		transition: transform 450ms var(--cn-ease);
	}
	.card-nav :global(.cn-arrow-in) {
		transform: translate(-110%, 110%);
	}
	.card-nav :global(.cn-link:is(:hover, :focus-visible) .cn-arrow-out) {
		transform: translate(110%, -110%);
	}
	.card-nav :global(.cn-link:is(:hover, :focus-visible) .cn-arrow-in) {
		transform: translate(0, 0);
	}

	@media (prefers-reduced-motion: reduce) {
		.line,
		.word,
		.arrow svg {
			transition: none;
		}
	}
</style>
