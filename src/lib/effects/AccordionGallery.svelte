<script module lang="ts">
	export interface AccordionGalleryItem {
		image: string;
		label?: string;
		/** Makes the panel a link; the first click only opens it, the next follows it. */
		link?: string;
		alt?: string;
	}

	const defaultItems: AccordionGalleryItem[] = [
		{ image: '/effects/demo/day-sky.webp', label: 'Senja' },
		{ image: '/effects/demo/night-sky.webp', label: 'Malam' },
		{ image: '/effects/demo/day-landscape.webp', label: 'Ladang' },
		{ image: '/effects/demo/night-landscape.webp', label: 'Purnama' },
		{ image: '/effects/demo/day-portrait.webp', label: 'Dermaga' }
	];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	// how far the captions slide in from, and how dark a closed panel gets
	const LABEL_OFFSET = -14;
	const CLOSED_DIM = 0.35;
	const steps: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { untrack } from 'svelte';

	interface Props {
		items?: AccordionGalleryItem[];
		/** Panel that is open on load. */
		defaultIndex?: number;
		/** Caption bar and focus ring. */
		accentColor?: string;
		/** Tints the foot of every panel and dims the closed ones. */
		overlayColor?: string;
		textColor?: string;
		/** Height of the row in px; of the column when vertical it is 1.6 times this. */
		height?: number;
		/** Space between panels, in px. */
		gap?: number;
		/** Corner radius of the panels, in px. */
		radius?: number;
		/** Share of the row the open panel takes, 0.2 to 0.9. */
		expandRatio?: number;
		orientation?: 'horizontal' | 'vertical';
		/** Seconds. */
		duration?: number;
		/** A GSAP ease name. */
		ease?: string;
		/** How far the photos drift against the panels as they resize, 0 to switch it off. */
		parallax?: number;
		/** Degrees the closed panels turn away from the open one. */
		tilt?: number;
		/** Seconds between the caption bar and text appearing. */
		stagger?: number;
		/** What opens a panel for a mouse; focus and touch always do. */
		trigger?: 'hover' | 'click';
		showLabels?: boolean;
		/** Closed panels lose their colour. */
		grayscale?: boolean;
		class?: string;
	}

	let {
		items = defaultItems,
		defaultIndex = 2,
		accentColor = 'var(--nu-brand-400, #3dca8f)',
		overlayColor = '#0a0a0a',
		textColor = '#ffffff',
		height = 460,
		gap = 10,
		radius = 16,
		expandRatio = 0.52,
		orientation = 'horizontal',
		duration = 0.6,
		ease = 'power3.out',
		parallax = 0.5,
		tilt = 8,
		stagger = 0.06,
		trigger = 'hover',
		showLabels = true,
		grayscale = true,
		class: className
	}: Props = $props();

	const panels = $state<HTMLElement[]>([]);
	const photos = $state<HTMLElement[]>([]);
	const bars = $state<HTMLElement[]>([]);
	const captions = $state<HTMLElement[]>([]);

	let active = $state(untrack(() => clamp(defaultIndex, 0, items.length - 1)));
	let box = $state({ width: 0, height: 0 });
	let root: HTMLDivElement;

	const vertical = $derived(orientation === 'vertical');
	// length of the main axis in px, 0 until measured
	const extent = $derived(vertical ? box.height : box.width);
	const share = $derived(clamp(expandRatio, 0.2, 0.9));
	// the photo is wider than the open panel so it has room to drift
	const photoSize = $derived(
		Math.max(140, Math.max(extent - gap * (items.length - 1), 120) * share * 1.22)
	);

	$effect(() => {
		const observer = new ResizeObserver(([entry]) => {
			box = { width: entry.contentRect.width, height: entry.contentRect.height };
		});
		observer.observe(root);
		return () => observer.disconnect();
	});

	let laidOut = false;
	$effect(() => {
		const count = items.length;
		if (!extent || !count) return;
		// the open panel's flex-grow that makes it take `share` of the row
		const grow = count > 1 ? (share * (count - 1)) / (1 - share) : 1;
		const animated = laidOut && !matchMedia('(prefers-reduced-motion: reduce)').matches;
		const time = animated ? duration : 0;
		const timeline = gsap.timeline({ defaults: { duration: time, ease } });

		for (let i = 0; i < count; i++) {
			const isOpen = i === active;
			const lean = isOpen ? 0 : i < active ? tilt : -tilt;
			const drift = clamp(active - i, -1.5, 1.5) * parallax * photoSize * 0.06;
			timeline.to(
				panels[i],
				{
					flexGrow: isOpen ? grow : 1,
					...(vertical ? { rotateX: -lean } : { rotateY: lean }),
					'--ag-dim': isOpen ? 0 : CLOSED_DIM
				},
				0
			);
			timeline.to(
				photos[i],
				{
					x: vertical || isOpen ? 0 : drift,
					y: vertical && !isOpen ? drift : 0,
					'--ag-gray': grayscale && !isOpen ? 1 : 0
				},
				0
			);
			if (showLabels && bars[i] && captions[i]) {
				if (isOpen) {
					timeline.to(
						[bars[i], captions[i]],
						{ opacity: 1, x: 0, stagger: animated ? stagger : 0 },
						0
					);
				} else {
					timeline.to(
						[bars[i], captions[i]],
						{ opacity: 0, x: LABEL_OFFSET, duration: time * 0.6 },
						0
					);
				}
			}
		}
		laidOut = true;
		return () => {
			timeline.kill();
		};
	});

	function select(index: number, event: MouseEvent) {
		// a link only follows once its panel is open
		if (index !== active) {
			event.preventDefault();
			active = index;
		}
	}

	function navigate(index: number, event: KeyboardEvent) {
		const step = steps[event.key];
		if (step) {
			event.preventDefault();
			panels[(index + step + items.length) % items.length]?.focus();
		} else if (event.key === ' ' || (event.key === 'Enter' && !items[index].link)) {
			event.preventDefault();
			active = index;
		}
	}
</script>

<div
	bind:this={root}
	class={['accordion-gallery', className]}
	data-vertical={vertical || undefined}
	role="group"
	aria-label="Galeri gambar"
	style:height="{vertical ? Math.round(height * 1.6) : height}px"
	style:gap="{gap}px"
	style:--ag-photo={extent ? `${photoSize}px` : '100%'}
	style:--ag-radius="{radius}px"
	style:--ag-accent={accentColor}
	style:--ag-overlay={overlayColor}
	style:--ag-text={textColor}
>
	{#each items as item, i (i)}
		<svelte:element
			this={item.link ? 'a' : 'div'}
			bind:this={panels[i]}
			class="panel"
			href={item.link}
			role={item.link ? undefined : 'button'}
			tabindex="0"
			aria-current={i === active ? 'true' : undefined}
			aria-label={item.label}
			onclick={(event: MouseEvent) => select(i, event)}
			onpointerenter={(event: PointerEvent) => {
				if (trigger === 'hover' && event.pointerType === 'mouse') active = i;
			}}
			onfocus={(event: FocusEvent) => {
				// keyboard focus only, a mouse press must not skip the "open first" step
				if ((event.currentTarget as HTMLElement).matches(':focus-visible')) active = i;
			}}
			onkeydown={(event: KeyboardEvent) => navigate(i, event)}
		>
			<span class="frame">
				<span bind:this={photos[i]} class="photo">
					<img src={item.image} alt={item.alt ?? item.label ?? ''} draggable="false" />
				</span>
				<span class="shade" aria-hidden="true"></span>
			</span>
			{#if showLabels}
				<span class="caption" aria-hidden="true">
					<span bind:this={bars[i]} class="bar"></span>
					<span bind:this={captions[i]} class="text">{item.label}</span>
				</span>
			{/if}
		</svelte:element>
	{/each}
</div>

<style>
	.accordion-gallery {
		display: flex;
		flex-direction: row;
		width: 100%;
		max-width: 100%;
		perspective: 1400px;
		font-family: var(--nu-font-sans, inherit);
	}
	.accordion-gallery[data-vertical] {
		flex-direction: column;
	}
	.panel {
		position: relative;
		display: block;
		flex: 1 1 0;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border-radius: var(--ag-radius);
		background: #0a0a0a;
		box-shadow: 0 10px 30px -18px rgb(0 0 0 / 0.8);
		cursor: pointer;
		outline: none;
		text-decoration: none;
		transform-origin: center;
		transform-style: preserve-3d;
		will-change: flex-grow, transform;
	}
	.panel:focus-visible {
		box-shadow:
			0 0 0 2px var(--ag-accent),
			0 10px 30px -18px rgb(0 0 0 / 0.8);
	}
	.frame {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		overflow: hidden;
		border-radius: inherit;
	}
	/* wider (or taller) than the panel and centred, so the parallax drift never shows an edge */
	.photo {
		flex: none;
		width: var(--ag-photo);
		height: 100%;
		filter: grayscale(var(--ag-gray, 1));
		will-change: transform, filter;
	}
	[data-vertical] .photo {
		width: 100%;
		height: var(--ag-photo);
	}
	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		user-select: none;
		-webkit-user-drag: none;
	}
	.shade {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background:
			linear-gradient(180deg, transparent 45%, color-mix(in srgb, var(--ag-overlay) 78%, transparent)),
			color-mix(in srgb, var(--ag-overlay) calc(var(--ag-dim, 0.35) * 100%), transparent);
	}
	.caption {
		position: absolute;
		z-index: 2;
		inset: auto 20px 20px;
		display: flex;
		align-items: center;
		gap: 12px;
		pointer-events: none;
	}
	.bar {
		flex: none;
		width: 3px;
		height: 26px;
		border-radius: 3px;
		background: var(--ag-accent);
		box-shadow: 0 0 12px color-mix(in srgb, var(--ag-accent) 60%, transparent);
		opacity: 0;
	}
	.text {
		overflow: hidden;
		color: var(--ag-text);
		font-size: clamp(1rem, 1.4vw, 1.4rem);
		font-weight: 600;
		letter-spacing: 0.01em;
		text-overflow: ellipsis;
		text-shadow: 0 2px 14px rgb(0 0 0 / 0.55);
		white-space: nowrap;
		opacity: 0;
	}
	/* too narrow for a row: stack the panels and drop the 3D */
	@media (max-width: 520px) {
		.accordion-gallery {
			flex-direction: column;
			perspective: none;
		}
		.panel {
			min-height: 84px;
			transform: none !important;
		}
		.photo {
			width: 100%;
			height: 100%;
			transform: none !important;
		}
	}
</style>
