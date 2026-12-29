<script module lang="ts">
	import type { Snippet } from 'svelte';

	/** Shapes of an inline SVG icon on a 24x24 grid: tag name and attributes, drawn with currentColor. */
	export type BranchedMenuIconShapes = readonly (readonly [string, Record<string, string | number>])[];

	export interface BranchedMenuChild {
		value: string;
		label: string;
		icon?: Snippet | string | number | null | BranchedMenuIconShapes;
	}
	export interface BranchedMenuItem {
		label: string;
		/** Only for an item without children; the label stands in when left out. */
		value?: string;
		children?: BranchedMenuChild[];
	}

	const outline = (...shapes: string[]): BranchedMenuIconShapes =>
		shapes.map((d) => ['path', { d }] as const);

	const DEFAULT_ITEMS: BranchedMenuItem[] = [
		{
			label: 'Mulai',
			children: [
				{ value: 'install', label: 'Instalasi', icon: outline('M12 4v11m0 0-4-4m4 4 4-4', 'M5 20h14') },
				{ value: 'quick', label: 'Mulai cepat', icon: outline('M13 3 5 13h6l-1 8 8-10h-6l1-8z') },
				{
					value: 'config',
					label: 'Konfigurasi',
					icon: [
						...outline('M4 7h9M17 7h3M4 17h3M11 17h9'),
						['circle', { cx: 15, cy: 7, r: 2 }],
						['circle', { cx: 9, cy: 17, r: 2 }]
					]
				},
				{
					value: 'theming',
					label: 'Tema',
					icon: [['circle', { cx: 12, cy: 12, r: 8 }], ...outline('M12 4a8 8 0 0 1 0 16z')]
				}
			]
		},
		{
			label: 'Komponen',
			children: [
				{ value: 'buttons', label: 'Tombol', icon: outline('M5 4l6 16 2.5-6.5L20 11 5 4z') },
				{ value: 'typography', label: 'Tipografi', icon: outline('M4 7V5h16v2', 'M12 5v14', 'M9 19h6') },
				{ value: 'overlays', label: 'Lapisan', icon: outline('M12 3 3 8l9 5 9-5-9-5z', 'M3 13l9 5 9-5') },
				{
					value: 'toasts',
					label: 'Notifikasi',
					icon: outline('M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15L6 16z', 'M10 21h4')
				}
			]
		}
	];

	// px above the first row and below the last one inside an open section
	const PAD = 6;
	// height of the marker bar in px
	const MARK = 16;

	const toSet = (open: number | number[]) =>
		new Set(Array.isArray(open) ? open : open >= 0 ? [open] : []);
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		items?: BranchedMenuItem[];
		/** Index, or indexes, of the sections that start open; -1 for none. */
		defaultOpen?: number | number[];
		/** Value of the item that starts active; the first child of an open section when left out. */
		defaultActive?: string;
		onSelect?: (value: string, item: BranchedMenuChild | BranchedMenuItem) => void;
		onToggle?: (index: number, open: boolean) => void;
		/** Text colour; muted text is mixed from it. */
		color?: string;
		/** The active branch and the marker. */
		accentColor?: string;
		lineColor?: string;
		/** Widest it grows, in px. */
		width?: number;
		rowHeight?: number;
		/** Left padding of a child row, in px; the branch ends just short of it. */
		indent?: number;
		/** Where the vertical line runs, in px from the left. */
		trunk?: number;
		/** Corner radius of a branch, in px. */
		radius?: number;
		lineWidth?: number;
		fontSize?: number;
		/** Time to draw the active branch, in ms. */
		drawDuration?: number;
		/** Time to fold a section open or shut, in ms. */
		foldDuration?: number;
		class?: string;
	}

	let {
		items = DEFAULT_ITEMS,
		defaultOpen = 0,
		defaultActive = '',
		onSelect,
		onToggle,
		color = 'var(--nu-ink, #0a0a0a)',
		accentColor = 'var(--nu-brand-600, #149e69)',
		lineColor = 'color-mix(in srgb, var(--nu-ink, #0a0a0a) 16%, transparent)',
		width = 240,
		rowHeight = 36,
		indent = 40,
		trunk = 14,
		radius = 4,
		lineWidth = 1.5,
		fontSize = 14,
		drawDuration = 400,
		foldDuration = 300,
		class: className
	}: Props = $props();

	let open = $state.raw(untrack(() => toSet(defaultOpen)));
	let active = $state(
		untrack(() => {
			if (defaultActive) return defaultActive;
			const first = items.find((item, i) => item.children && toSet(defaultOpen).has(i));
			return first?.children?.[0]?.value ?? '';
		})
	);
	let nav = $state<HTMLElement>();
	let heads = $state<HTMLButtonElement[]>([]);
	let markerTop = $state(-1);
	// the marker glides when the selection moves, and sticks to its row while the menu folds
	let glide = $state(true);

	const activeSection = $derived(
		items.findIndex((item) => item.children?.some((child) => child.value === active))
	);
	const markerOn = $derived(activeSection >= 0 && open.has(activeSection) && !!heads[activeSection]);

	// one rounded elbow per child, from the trunk to just before the row's text
	const curve = $derived(Math.min(radius, rowHeight / 2 - 2));
	const endX = $derived(indent - 8);
	const rowY = (k: number) => PAD + k * rowHeight + rowHeight / 2;
	const elbow = (k: number) =>
		`A ${curve} ${curve} 0 0 0 ${trunk + curve} ${rowY(k)} H ${endX}`;
	const branch = (k: number) => `M ${trunk} ${rowY(k) - curve} ${elbow(k)}`;
	const reach = (k: number) => `M ${trunk} 0 V ${rowY(k) - curve} ${elbow(k)}`;
	const length = (k: number) => rowY(k) - curve + (Math.PI * curve) / 2 + (endX - trunk - curve);

	function place() {
		const head = heads[activeSection];
		if (head) markerTop = head.offsetTop + (head.offsetHeight - MARK) / 2;
	}

	$effect(() => {
		void [activeSection, markerOn, items, fontSize, rowHeight];
		glide = true;
		place();
		if (!nav) return;
		let first = true;
		const observer = new ResizeObserver(() => {
			// observe() reports once at the start; only later changes are the menu folding
			if (first) return void (first = false);
			glide = false;
			place();
		});
		observer.observe(nav);
		return () => observer.disconnect();
	});

	function select(value: string, item: BranchedMenuChild | BranchedMenuItem) {
		active = value;
		onSelect?.(value, item);
	}

	function toggle(index: number) {
		const next = new Set(open);
		const opening = !next.delete(index);
		if (opening) next.add(index);
		open = next;
		onToggle?.(index, opening);
	}
</script>

{#snippet drawIcon(graphic: BranchedMenuChild['icon'])}
	{#if Array.isArray(graphic)}
		<svg
			width="16"
			height="16"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			{#each graphic as [tag, attributes], i (i)}
				<svelte:element this={tag} {...attributes} />
			{/each}
		</svg>
	{:else if typeof graphic === 'function'}
		{@render graphic()}
	{:else}
		{graphic}
	{/if}
{/snippet}

<nav
	bind:this={nav}
	class={['branched-menu', className]}
	style:--bm-w="{width}px"
	style:--bm-ink={color}
	style:--bm-accent={accentColor}
	style:--bm-line={lineColor}
	style:--bm-font="{fontSize}px"
	style:--bm-row="{rowHeight}px"
	style:--bm-indent="{indent}px"
	style:--bm-line-w={lineWidth}
	style:--bm-draw="{drawDuration}ms"
	style:--bm-fold="{foldDuration}ms"
	style:--bm-muted="color-mix(in srgb, {color} 55%, transparent)"
>
	<span class="marker" data-on={markerOn} data-glide={glide} style:top="{markerTop}px" aria-hidden="true"
	></span>
	{#each items as item, i (i)}
		{@const kids = item.children}
		{@const isOpen = kids ? open.has(i) : false}
		{@const leafValue = item.value ?? item.label}
		{@const leafActive = !kids && leafValue === active}
		{@const bodyHeight = kids ? PAD * 2 + kids.length * rowHeight : 0}
		<div class="section" data-open={isOpen || undefined}>
			<button
				bind:this={heads[i]}
				type="button"
				class="head"
				aria-expanded={kids ? isOpen : undefined}
				aria-current={leafActive ? 'true' : undefined}
				data-active={leafActive || undefined}
				onclick={() => (kids ? toggle(i) : select(leafValue, item))}
			>
				{item.label}
			</button>
			{#if kids}
				<div class="fold">
					<div class="clip">
						<div class="body" style:height="{bodyHeight}px">
							<svg class="branches" width={indent} height={bodyHeight} aria-hidden="true">
								<path class="line" d="M {trunk} 0 V {rowY(kids.length - 1) - curve}"></path>
								{#each kids as _, k (k)}
									<path class="line" d={branch(k)}></path>
								{/each}
								{#each kids as kid, k (kid.value)}
									<path
										class="line lit"
										d={reach(k)}
										style:stroke-dasharray={length(k)}
										style:stroke-dashoffset={kid.value === active ? 0 : length(k)}
									></path>
								{/each}
							</svg>
							{#each kids as kid (kid.value)}
								<button
									type="button"
									class="leaf"
									aria-current={kid.value === active ? 'true' : undefined}
									data-active={kid.value === active || undefined}
									tabindex={isOpen ? 0 : -1}
									onclick={() => select(kid.value, kid)}
								>
									{#if kid.icon}
										<span class="icon" aria-hidden="true">{@render drawIcon(kid.icon)}</span>
									{/if}
									<span class="label">{kid.label}</span>
								</button>
							{/each}
						</div>
					</div>
				</div>
			{/if}
		</div>
	{/each}
</nav>

<style>
	.branched-menu {
		position: relative;
		display: flex;
		flex-direction: column;
		width: fit-content;
		max-width: min(var(--bm-w), 100%);
		padding-left: 14px;
		color: var(--bm-ink);
		font-family: var(--nu-font-sans, inherit);
		font-size: var(--bm-font);
		line-height: 1.2;
	}
	/* the spine, fading out toward the bottom */
	.branched-menu::before {
		content: '';
		position: absolute;
		top: 8px;
		bottom: 0;
		left: 0;
		width: 2px;
		border-radius: 1px;
		background: linear-gradient(to bottom, var(--bm-line) 0%, var(--bm-line) 55%, transparent 100%);
	}
	.marker {
		position: absolute;
		left: 0;
		z-index: 1;
		width: 2px;
		height: 16px;
		border-radius: 1px;
		background: var(--bm-accent);
		opacity: 0;
		transition:
			top 220ms cubic-bezier(0.23, 1, 0.32, 1),
			opacity 150ms ease;
	}
	.marker[data-on='true'] {
		opacity: 1;
	}
	.marker[data-glide='false'] {
		transition: none;
	}
	.section {
		display: flex;
		flex-direction: column;
	}
	.head,
	.leaf {
		margin: 0;
		border: 0;
		background: transparent;
		font-family: inherit;
		text-align: left;
		cursor: pointer;
		outline: none;
		-webkit-tap-highlight-color: transparent;
		transition: color 200ms ease;
	}
	.head {
		display: block;
		padding: 9px 0;
		color: var(--bm-muted);
		font-size: calc(var(--bm-font) + 1px);
		font-weight: 500;
	}
	.section[data-open] .head,
	.head[data-active],
	.head:hover {
		color: var(--bm-ink);
	}
	.fold {
		display: grid;
		grid-template-rows: 0fr;
		transition: grid-template-rows var(--bm-fold) cubic-bezier(0.23, 1, 0.32, 1);
	}
	.section[data-open] .fold {
		grid-template-rows: 1fr;
	}
	.clip {
		min-height: 0;
		overflow: hidden;
	}
	.body {
		position: relative;
		box-sizing: border-box;
		padding: 6px 0;
	}
	.branches {
		position: absolute;
		top: 0;
		left: 0;
		overflow: visible;
		pointer-events: none;
		opacity: 0;
		transition: opacity 200ms ease;
	}
	.section[data-open] .branches {
		opacity: 1;
		transition: opacity 250ms ease 100ms;
	}
	.line {
		fill: none;
		stroke: var(--bm-line);
		stroke-width: var(--bm-line-w);
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.line.lit {
		stroke: var(--bm-accent);
		transition: stroke-dashoffset var(--bm-draw) cubic-bezier(0.23, 1, 0.32, 1);
	}
	.leaf {
		display: flex;
		align-items: center;
		gap: 8px;
		box-sizing: border-box;
		width: 100%;
		height: var(--bm-row);
		padding: 0 0 0 var(--bm-indent);
		color: var(--bm-muted);
	}
	.leaf:hover {
		color: var(--bm-ink);
	}
	.leaf[data-active] {
		color: var(--bm-accent);
		font-weight: 500;
	}
	.head:focus-visible,
	.leaf:focus-visible {
		border-radius: var(--nu-radius-control, 4px);
		outline: 2px solid var(--bm-accent);
		outline-offset: 1px;
	}
	.icon {
		display: inline-flex;
		flex: none;
	}
	.label {
		white-space: nowrap;
	}
	@media (prefers-reduced-motion: reduce) {
		.marker {
			transition: opacity 150ms ease;
		}
		.fold,
		.line.lit {
			transition: none;
		}
	}
</style>
