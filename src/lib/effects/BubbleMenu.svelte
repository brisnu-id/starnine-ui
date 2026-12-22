<script module lang="ts">
	export type BubbleMenuItem = {
		label: string;
		href: string;
		ariaLabel?: string;
		/** Tilt of the pill in degrees, used when the menu is 600px wide or more. */
		rotation?: number;
		hoverStyles?: { bgColor?: string; textColor?: string };
	};

	export const DEFAULT_BUBBLE_ITEMS: BubbleMenuItem[] = [
		{
			label: 'beranda',
			href: '#',
			ariaLabel: 'Beranda',
			rotation: -8,
			hoverStyles: { bgColor: '#3dca8f', textColor: '#0a0a0a' }
		},
		{
			label: 'tentang',
			href: '#',
			ariaLabel: 'Tentang',
			rotation: 8,
			hoverStyles: { bgColor: '#a3eccb', textColor: '#0a0a0a' }
		},
		{
			label: 'layanan',
			href: '#',
			ariaLabel: 'Layanan',
			rotation: 8,
			hoverStyles: { bgColor: '#19b378', textColor: '#0a0a0a' }
		},
		{
			label: 'berita',
			href: '#',
			ariaLabel: 'Berita',
			rotation: 8,
			hoverStyles: { bgColor: '#6fddad', textColor: '#0a0a0a' }
		},
		{
			label: 'kontak',
			href: '#',
			ariaLabel: 'Kontak',
			rotation: -8,
			hoverStyles: { bgColor: '#7c4dfc', textColor: '#ffffff' }
		}
	];
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		/** An image URL, or a snippet for anything else. */
		logo: string | Snippet;
		onMenuClick?: (open: boolean) => void;
		class?: string;
		style?: string;
		menuAriaLabel?: string;
		/** Any CSS colour: the bubbles and the pills. */
		menuBg?: string;
		/** Any CSS colour: the menu icon and the pill text. */
		menuContentColor?: string;
		/** Pin to the viewport instead of the nearest positioned parent. */
		useFixedPosition?: boolean;
		items?: BubbleMenuItem[];
		/** A GSAP ease name for the bubbles popping in. */
		animationEase?: string;
		/** In seconds. */
		animationDuration?: number;
		/** Base wait between one bubble and the next, in seconds. */
		staggerDelay?: number;
	}

	let {
		logo,
		onMenuClick,
		class: className,
		style,
		menuAriaLabel = 'Buka atau tutup menu',
		menuBg = 'var(--nu-canvas, #ffffff)',
		menuContentColor = 'var(--nu-ink, #0a0a0a)',
		useFixedPosition = false,
		items,
		animationEase = 'back.out(1.5)',
		animationDuration = 0.5,
		staggerDelay = 0.12
	}: Props = $props();

	let open = $state(false);
	// the overlay outlives `open` until the closing animation ends
	let mounted = $state(false);
	let wide = $state(false);
	let overlay = $state<HTMLDivElement>();
	let list = $state<HTMLUListElement>();

	const menuItems = $derived(items?.length ? items : DEFAULT_BUBBLE_ITEMS);

	function toggle() {
		open = !open;
		if (open) mounted = true;
		onMenuClick?.(open);
	}

	const tilt = (index: number) => (wide ? (menuItems[index]?.rotation ?? 0) : 0);

	// the layout follows the width the menu is given, not the window
	$effect(() => {
		if (!overlay) return;
		const observer = new ResizeObserver(([entry]) => (wide = entry.contentRect.width >= 600));
		observer.observe(overlay);
		return () => observer.disconnect();
	});

	$effect(() => {
		const target = list;
		if (!target) return;
		const showing = open;
		return untrack(() => {
			const pills = [...target.querySelectorAll<HTMLElement>('.pill')];
			const labels = pills.map((pill) => pill.firstElementChild as HTMLElement);
			const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

			const context = gsap.context(() => {
				if (showing) {
					gsap.set(pills, { scale: reduce ? 1 : 0, rotation: (i: number) => tilt(i), transformOrigin: '50% 50%' });
					gsap.set(labels, { y: reduce ? 0 : 24, autoAlpha: reduce ? 1 : 0 });
					if (reduce) return;
					pills.forEach((pill, i) => {
						const timeline = gsap.timeline({ delay: i * staggerDelay + gsap.utils.random(-0.05, 0.05) });
						timeline.to(pill, { scale: 1, duration: animationDuration, ease: animationEase });
						timeline.to(
							labels[i],
							{ y: 0, autoAlpha: 1, duration: animationDuration, ease: 'power3.out' },
							`-=${animationDuration * 0.9}`
						);
					});
					return;
				}
				if (reduce) {
					mounted = false;
					return;
				}
				gsap.to(labels, { y: 24, autoAlpha: 0, duration: 0.2, ease: 'power3.in' });
				gsap.to(pills, { scale: 0, duration: 0.2, ease: 'power3.in', onComplete: () => (mounted = false) });
			}, target);
			return () => context.kill();
		});
	});

	// keep the tilt in step when the menu crosses the breakpoint while open
	$effect(() => {
		void wide;
		if (!list || !open) return;
		const pills = list.querySelectorAll<HTMLElement>('.pill');
		untrack(() => gsap.set(pills, { rotation: (i: number) => tilt(i) }));
	});
</script>

<nav
	class={['bubble-menu', useFixedPosition ? 'fixed' : 'absolute', className]}
	aria-label="Navigasi utama"
	style:--bm-bg={menuBg}
	style:--bm-ink={menuContentColor}
	{style}
>
	<div class="bubble logo">
		{#if typeof logo === 'string'}
			<img class="logo-image" src={logo} alt="Logo" />
		{:else}
			{@render logo()}
		{/if}
	</div>

	<button
		type="button"
		class={['bubble', 'toggle', { open }]}
		onclick={toggle}
		aria-label={menuAriaLabel}
		aria-pressed={open}
	>
		<span class="line"></span>
		<span class="line"></span>
	</button>
</nav>

{#if mounted}
	<div
		bind:this={overlay}
		class={['overlay', useFixedPosition ? 'fixed' : 'absolute']}
		aria-hidden={!open}
		style:--bm-bg={menuBg}
		style:--bm-ink={menuContentColor}
	>
		<div class="stage">
			<ul bind:this={list} class="pills" aria-label="Tautan menu">
				{#each menuItems as item, index (index)}
					<li class="cell">
						<a
							class="pill"
							href={item.href}
							aria-label={item.ariaLabel || item.label}
							style:--hover-bg={item.hoverStyles?.bgColor ?? 'var(--nu-stone, #f4f4f4)'}
							style:--hover-ink={item.hoverStyles?.textColor ?? menuContentColor}
						>
							<span class="label">{item.label}</span>
						</a>
					</li>
				{/each}
			</ul>
		</div>
	</div>
{/if}

<style>
	.bubble-menu {
		inset: 2em 0 auto;
		z-index: 1001;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding: 0 2em;
		pointer-events: none;
		font-family: var(--nu-font-sans, system-ui, sans-serif);
	}
	.fixed {
		position: fixed;
	}
	.absolute {
		position: absolute;
	}

	.bubble {
		--size: 48px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--size);
		height: var(--size);
		border-radius: 50%;
		background: var(--bm-bg);
		color: var(--bm-ink);
		box-shadow: 0 4px 16px rgb(0 0 0 / 0.12);
		pointer-events: auto;
	}
	.logo {
		width: auto;
		padding: 0 16px;
		border-radius: calc(var(--size) / 2);
	}
	.logo-image {
		display: block;
		max-width: 120px;
		max-height: 60%;
		object-fit: contain;
	}
	.toggle {
		flex-direction: column;
		padding: 0;
		border: 0;
		cursor: pointer;
	}
	.toggle:focus-visible {
		outline: 2px solid var(--nu-brand-500, #19b378);
		outline-offset: 3px;
	}
	.line {
		display: block;
		width: 26px;
		height: 2px;
		border-radius: 2px;
		background: var(--bm-ink);
		transition: transform 0.3s ease;
	}
	.line + .line {
		margin-top: 6px;
	}
	.open .line:first-child {
		transform: translateY(4px) rotate(45deg);
	}
	.open .line:last-child {
		transform: translateY(-4px) rotate(-45deg);
	}

	.overlay {
		inset: 0;
		z-index: 1000;
		container-type: inline-size;
		pointer-events: none;
		font-family: var(--nu-font-sans, system-ui, sans-serif);
	}
	.stage {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 100%;
	}
	.pills {
		display: flex;
		flex-wrap: wrap;
		row-gap: 4px;
		width: 100%;
		max-width: 1600px;
		margin: 0 auto;
		padding: 0 24px;
		list-style: none;
		pointer-events: auto;
	}
	.cell {
		display: flex;
		flex: 0 0 calc(100% / 3);
		box-sizing: border-box;
		transition: transform 0.2s ease;
	}
	/* centre a short last row */
	.cell:nth-child(4):nth-last-child(2) {
		margin-left: calc(100% / 6);
	}
	.cell:nth-child(4):last-child {
		margin-left: calc(100% / 3);
	}
	/* the pill carries GSAP's transform, so hover and press scale its cell instead */
	.cell:has(.pill:hover) {
		transform: scale(1.06);
	}
	.cell:has(.pill:active) {
		transform: scale(0.94);
	}

	.pill {
		display: flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 100%;
		min-height: 160px;
		overflow: hidden;
		border-radius: 999px;
		background: var(--bm-bg);
		color: var(--bm-ink);
		font-size: clamp(1.5rem, 4cqw, 4rem);
		line-height: 1.2;
		white-space: nowrap;
		text-decoration: none;
		box-shadow: 0 4px 14px rgb(0 0 0 / 0.1);
		transition:
			background 0.3s ease,
			color 0.3s ease;
		will-change: transform;
	}
	.pill:hover {
		background: var(--hover-bg);
		color: var(--hover-ink);
	}
	.pill:focus-visible {
		outline: 3px solid var(--nu-brand-500, #19b378);
		outline-offset: 3px;
	}
	.label {
		display: inline-block;
		will-change: transform, opacity;
	}

	@media (min-width: 768px) {
		.bubble {
			--size: 56px;
		}
	}
	@container (max-width: 599px) {
		.stage {
			align-items: flex-start;
			padding-top: 120px;
		}
		.pills {
			row-gap: 16px;
		}
		.cell,
		.cell:nth-child(4):nth-last-child(2),
		.cell:nth-child(4):last-child {
			flex-basis: 100%;
			margin-left: 0;
		}
		.pill {
			min-height: 80px;
			font-size: clamp(1.2rem, 6cqw, 4rem);
		}
	}
</style>
