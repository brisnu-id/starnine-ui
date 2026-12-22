<script module lang="ts">
	export type StaggeredMenuItem = { label: string; ariaLabel: string; link: string };
	export type StaggeredMenuSocialItem = { label: string; link: string };

	const menuLabel = 'Menu';
	const closeLabel = 'Tutup';
	const fallbackColors = ['#0a5539', '#0f8a5b'];
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { untrack } from 'svelte';

	interface Props {
		/** Side the panel slides in from. */
		position?: 'left' | 'right';
		/** Colours of the layers that slide in behind the panel; the middle one is dropped when there are three or more. */
		colors?: string[];
		items?: StaggeredMenuItem[];
		socialItems?: StaggeredMenuSocialItem[];
		displaySocials?: boolean;
		displayItemNumbering?: boolean;
		class?: string;
		logoUrl?: string;
		/** Colour of the toggle while the menu is closed. Use a hex value or a named colour. */
		menuButtonColor?: string;
		/** Colour of the toggle while the menu is open. */
		openMenuButtonColor?: string;
		/** Colour of hovered items, numbers and the socials title. */
		accentColor?: string;
		/** Cover the viewport instead of the parent. */
		isFixed?: boolean;
		/** Switch the toggle to openMenuButtonColor while open. */
		changeMenuColorOnOpen?: boolean;
		closeOnClickAway?: boolean;
		onMenuOpen?: () => void;
		onMenuClose?: () => void;
	}

	let {
		position = 'right',
		colors = ['#a3eccb', '#19b378'],
		items = [],
		socialItems = [],
		displaySocials = true,
		displayItemNumbering = true,
		class: className,
		logoUrl = '',
		menuButtonColor = '#0a0a0a',
		openMenuButtonColor = '#0a0a0a',
		changeMenuColorOnOpen = true,
		accentColor = '#149e69',
		isFixed = false,
		closeOnClickAway = true,
		onMenuOpen,
		onMenuClose
	}: Props = $props();

	const panelId = $props.id();

	let open = $state(false);
	// the toggle label is a column of words that scrolls, so it needs a few repeats
	let words = $state([menuLabel, closeLabel]);

	let root: HTMLDivElement;
	let panel: HTMLElement;
	let toggle: HTMLButtonElement;
	let ticker: HTMLSpanElement;
	let layerBox: HTMLDivElement;

	let context: gsap.Context | undefined;
	let slide: gsap.core.Animation | undefined;
	let spin: gsap.core.Tween | undefined;
	// true while the panel is fully closed and its content is hidden
	let parked = true;

	const layers = $derived.by(() => {
		const list = colors.length ? colors.slice(0, 4) : [...fallbackColors];
		if (list.length >= 3) list.splice(Math.floor(list.length / 2), 1);
		return list;
	});

	const away = () => (position === 'left' ? -100 : 100);
	const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
	const inPanel = (selector: string) => [...panel.querySelectorAll<HTMLElement>(selector)];
	const behind = () => [...layerBox.children] as HTMLElement[];
	const slider = () => [...behind(), panel];

	function hideContent() {
		gsap.set(inPanel('.item-label'), { yPercent: 140, rotate: 10 });
		gsap.set(inPanel('.list[data-numbering] .item'), { '--sm-num-opacity': 0 });
		gsap.set(inPanel('.socials-title'), { opacity: 0 });
		gsap.set(inPanel('.socials-link'), { y: 25, opacity: 0 });
	}

	function park() {
		gsap.set(slider(), { xPercent: away() });
		hideContent();
		parked = true;
	}

	function slideIn() {
		slide?.kill();
		if (parked) hideContent();
		parked = false;

		const labels = inPanel('.item-label');
		const numbers = inPanel('.list[data-numbering] .item');
		const title = inPanel('.socials-title');
		const links = inPanel('.socials-link');
		const layerEls = behind();

		const timeline = gsap.timeline({ paused: true });
		layerEls.forEach((layer, i) =>
			timeline.to(layer, { xPercent: 0, duration: 0.5, ease: 'power4.out' }, i * 0.07)
		);
		const panelAt = layerEls.length ? (layerEls.length - 1) * 0.07 + 0.08 : 0;
		timeline.to(panel, { xPercent: 0, duration: 0.65, ease: 'power4.out' }, panelAt);

		const labelsAt = panelAt + 0.65 * 0.15;
		if (labels.length)
			timeline.to(labels, { yPercent: 0, rotate: 0, duration: 1, ease: 'power4.out', stagger: 0.1 }, labelsAt);
		if (numbers.length)
			timeline.to(
				numbers,
				{ '--sm-num-opacity': 1, duration: 0.6, ease: 'power2.out', stagger: 0.08 },
				labelsAt + 0.1
			);

		const socialsAt = panelAt + 0.65 * 0.4;
		if (title.length) timeline.to(title, { opacity: 1, duration: 0.5, ease: 'power2.out' }, socialsAt);
		if (links.length)
			timeline.to(
				links,
				{
					y: 0,
					opacity: 1,
					duration: 0.55,
					ease: 'power3.out',
					stagger: 0.08,
					// hand the opacity back to the CSS hover dimming
					onComplete: () => gsap.set(links, { clearProps: 'opacity' })
				},
				socialsAt + 0.04
			);

		slide = timeline;
		if (reduced()) timeline.progress(1);
		else timeline.play(0);
	}

	function slideOut() {
		slide?.kill();
		const finish = () => {
			hideContent();
			parked = true;
		};
		if (reduced()) {
			gsap.set(slider(), { xPercent: away() });
			finish();
			return;
		}
		slide = gsap.to(slider(), {
			xPercent: away(),
			duration: 0.32,
			ease: 'power3.in',
			overwrite: 'auto',
			onComplete: finish
		});
	}

	function scrollLabel(opening: boolean) {
		spin?.kill();
		const from = opening ? menuLabel : closeLabel;
		const to = opening ? closeLabel : menuLabel;
		if (reduced()) {
			words = [to];
			gsap.set(ticker, { yPercent: 0 });
			return;
		}
		// flip between the two words a few times, then land on the new label
		const column = [from];
		for (let i = 0; i < 3; i++) column.push(column[i] === menuLabel ? closeLabel : menuLabel);
		if (column.at(-1) !== to) column.push(to);
		column.push(to);
		words = column;
		gsap.set(ticker, { yPercent: 0 });
		spin = gsap.to(ticker, {
			yPercent: -((column.length - 1) / column.length) * 100,
			duration: 0.5 + column.length * 0.07,
			ease: 'power4.out'
		});
	}

	function setOpen(next: boolean) {
		if (next === open) return;
		open = next;
		if (next) onMenuOpen?.();
		else onMenuClose?.();
		context?.add(() => {
			if (next) slideIn();
			else slideOut();
			scrollLabel(next);
		});
	}

	$effect(() => {
		context = gsap.context(() => {}, root);
		return () => {
			context?.revert();
			context = undefined;
		};
	});

	// keep the closed panel on the right side when the position or the layer count changes
	$effect(() => {
		void [position, layers.length];
		untrack(() => {
			if (!open) park();
		});
	});

	$effect(() => {
		if (!open || !closeOnClickAway) return;
		const onPointerDown = (event: PointerEvent) => {
			const target = event.target as Node;
			if (!panel.contains(target) && !toggle.contains(target)) setOpen(false);
		};
		document.addEventListener('pointerdown', onPointerDown);
		return () => document.removeEventListener('pointerdown', onPointerDown);
	});
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && setOpen(false)} />

<div
	bind:this={root}
	class={['staggered-menu', className]}
	data-position={position}
	data-open={open || undefined}
	data-fixed={isFixed || undefined}
	style:--sm-accent={accentColor}
	style:--sm-button={menuButtonColor}
	style:--sm-button-open={changeMenuColorOnOpen ? openMenuButtonColor : menuButtonColor}
>
	<div bind:this={layerBox} class="layers" aria-hidden="true">
		{#each layers as color, i (i)}
			<div class="layer" style:background={color}></div>
		{/each}
	</div>

	<header class="header" aria-label="Navigasi utama">
		<div class="logo">
			{#if logoUrl}
				<img src={logoUrl} alt="Logo" width="110" height="24" draggable="false" />
			{/if}
		</div>
		<button
			bind:this={toggle}
			type="button"
			class="toggle"
			aria-label={open ? 'Tutup menu' : 'Buka menu'}
			aria-expanded={open}
			aria-controls={panelId}
			onclick={() => setOpen(!open)}
		>
			<span class="words" aria-hidden="true">
				<span bind:this={ticker} class="column">
					{#each words as word, i (i)}
						<span class="word">{word}</span>
					{/each}
				</span>
			</span>
			<span class="plus" aria-hidden="true">
				<span class="bar"></span>
				<span class="bar vertical"></span>
			</span>
		</button>
	</header>

	<aside bind:this={panel} id={panelId} class="panel" inert={!open}>
		<div class="inner">
			<ul class="list" role="list" data-numbering={displayItemNumbering || undefined}>
				{#each items as item, i (item.label + i)}
					<li class="item-wrap">
						<a class="item" href={item.link} aria-label={item.ariaLabel}>
							<span class="item-label">{item.label}</span>
						</a>
					</li>
				{:else}
					<li class="item-wrap" aria-hidden="true">
						<span class="item"><span class="item-label">Tidak ada item</span></span>
					</li>
				{/each}
			</ul>
			{#if displaySocials && socialItems.length}
				<div class="socials" aria-label="Tautan sosial">
					<h3 class="socials-title">Sosial</h3>
					<ul class="socials-list" role="list">
						{#each socialItems as social, i (social.label + i)}
							<li>
								<a class="socials-link" href={social.link} target="_blank" rel="noopener noreferrer">
									{social.label}
								</a>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		</div>
	</aside>
</div>

<style>
	.staggered-menu {
		position: relative;
		z-index: 40;
		width: 100%;
		height: 100%;
		overflow: hidden;
		pointer-events: none;
	}
	.staggered-menu[data-fixed] {
		position: fixed;
		top: 0;
		left: 0;
		width: 100vw;
		height: 100vh;
	}

	.header {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		padding: 2em;
		pointer-events: none;
	}
	.header > * {
		pointer-events: auto;
	}
	.logo {
		display: flex;
		align-items: center;
		user-select: none;
	}
	.logo img {
		display: block;
		width: auto;
		height: 32px;
		object-fit: contain;
	}

	.toggle {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0;
		border: none;
		background: transparent;
		color: var(--sm-button);
		font: inherit;
		font-weight: 500;
		line-height: 1;
		cursor: pointer;
		transition: color 0.3s cubic-bezier(0.215, 0.61, 0.355, 1) 0.18s;
	}
	.staggered-menu[data-open] .toggle {
		color: var(--sm-button-open);
	}
	.toggle:focus-visible {
		border-radius: 4px;
		outline: 2px solid currentColor;
		outline-offset: 4px;
	}
	.words {
		position: relative;
		display: inline-block;
		height: 1em;
		overflow: hidden;
		white-space: nowrap;
	}
	.column {
		display: flex;
		flex-direction: column;
		line-height: 1;
	}
	.word {
		display: block;
		height: 1em;
		line-height: 1;
	}

	.plus {
		position: relative;
		flex: 0 0 14px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 14px;
		height: 14px;
	}
	.bar {
		position: absolute;
		top: 50%;
		left: 50%;
		width: 100%;
		height: 2px;
		border-radius: 2px;
		background: currentColor;
		transform: translate(-50%, -50%) rotate(0deg);
		transition: transform 0.35s cubic-bezier(0.645, 0.045, 0.355, 1);
	}
	.bar.vertical {
		transform: translate(-50%, -50%) rotate(90deg);
	}
	.staggered-menu[data-open] .bar {
		transform: translate(-50%, -50%) rotate(45deg);
		transition-duration: 0.5s;
		transition-timing-function: cubic-bezier(0.165, 0.84, 0.44, 1);
	}
	.staggered-menu[data-open] .bar.vertical {
		transform: translate(-50%, -50%) rotate(-45deg);
	}

	.layers {
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		z-index: 5;
		width: clamp(260px, 38vw, 420px);
		pointer-events: none;
	}
	.layer {
		position: absolute;
		top: 0;
		right: 0;
		width: 100%;
		height: 100%;
	}
	.panel {
		position: absolute;
		top: 0;
		right: 0;
		z-index: 10;
		display: flex;
		flex-direction: column;
		width: clamp(260px, 38vw, 420px);
		height: 100%;
		padding: 6em 2em 2em;
		overflow-y: auto;
		background: var(--nu-canvas, #fff);
		pointer-events: auto;
	}
	[data-position='left'] :is(.layers, .panel) {
		right: auto;
		left: 0;
	}

	.inner {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 1.25rem;
	}
	.list,
	.socials-list {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.item-wrap {
		position: relative;
		overflow: hidden;
		line-height: 1;
	}
	.item {
		position: relative;
		display: inline-block;
		padding-right: 1.4em;
		color: var(--nu-ink, #0a0a0a);
		font-family: var(--nu-font-heading, system-ui, sans-serif);
		font-size: 4rem;
		font-weight: 600;
		line-height: 1;
		letter-spacing: -2px;
		text-decoration: none;
		text-transform: uppercase;
		cursor: pointer;
		transition:
			background 0.25s,
			color 0.25s;
	}
	.item:hover {
		color: var(--sm-accent);
	}
	.item-label {
		display: inline-block;
		transform-origin: 50% 100%;
		will-change: transform;
	}
	.list[data-numbering] {
		counter-reset: item;
	}
	.list[data-numbering] .item::after {
		content: counter(item, decimal-leading-zero);
		counter-increment: item;
		position: absolute;
		top: 0.1em;
		right: 3.2em;
		color: var(--sm-accent);
		font-size: 18px;
		font-weight: 400;
		letter-spacing: 0;
		opacity: var(--sm-num-opacity, 0);
		pointer-events: none;
		user-select: none;
	}

	.socials {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		margin-top: auto;
		padding-top: 2rem;
	}
	.socials-title {
		margin: 0;
		color: var(--sm-accent);
		font-size: 1rem;
		font-weight: 500;
	}
	.socials-list {
		display: flex;
		flex-flow: row wrap;
		align-items: center;
		gap: 1rem;
	}
	.socials-link {
		position: relative;
		display: inline-block;
		padding: 2px 0;
		color: var(--nu-ink, #0a0a0a);
		font-size: 1.2rem;
		font-weight: 500;
		text-decoration: none;
		transition:
			color 0.3s ease,
			opacity 0.3s ease;
	}
	.socials-link:hover {
		color: var(--sm-accent);
	}
	.socials-link:focus-visible {
		outline: 2px solid var(--sm-accent);
		outline-offset: 3px;
	}
	/* dim the others while one is hovered or focused */
	.socials-list:hover .socials-link:not(:hover),
	.socials-list:focus-within .socials-link:not(:focus-visible) {
		opacity: 0.35;
	}

	@media (max-width: 1024px) {
		.panel,
		.layers {
			left: 0;
			right: 0;
			width: 100%;
		}
		.staggered-menu[data-open] .logo img {
			filter: invert(100%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.toggle,
		.bar {
			transition: none;
		}
	}
</style>
