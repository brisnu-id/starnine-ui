<script module lang="ts">
	export type LineSidebarFalloff = 'linear' | 'smooth' | 'sharp';

	// maps closeness (0 far, 1 on top of the item) to how strongly the item reacts
	const curves: Record<LineSidebarFalloff, (closeness: number) => number> = {
		linear: (p) => p,
		smooth: (p) => p * p * (3 - 2 * p),
		sharp: (p) => p * p * p
	};

	const defaultItems = [
		'Beranda',
		'Layanan',
		'Perizinan',
		'Laporan',
		'Pengaduan',
		'Dokumen',
		'Panduan',
		'Bantuan'
	];
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		items?: string[];
		/** Colour items and markers move toward as the pointer gets close. Any CSS colour. */
		accentColor?: string;
		/** Resting colour of the labels. */
		textColor?: string;
		/** Resting colour of the marker lines. */
		markerColor?: string;
		/** Number each item, zero-padded. */
		showIndex?: boolean;
		/** Draw the marker line in front of each item and a short tick between items. */
		showMarker?: boolean;
		/** Vertical distance in px within which the pointer influences an item. */
		proximityRadius?: number;
		/** How far a label slides right at full proximity, in px. */
		maxShift?: number;
		/** How distance turns into reaction. */
		falloff?: LineSidebarFalloff;
		/** Length of the marker line in px. */
		markerLength?: number;
		/** Space between the markers and the labels, in px. */
		markerGap?: number;
		/** Length of the tick between items, as a share of markerLength. */
		tickScale?: number;
		/** Let the ticks grow with proximity too. */
		scaleTick?: boolean;
		/** In px. */
		itemGap?: number;
		/** In rem. */
		fontSize?: number;
		/** Time constant of the follow-through, in ms; 0 reacts instantly. */
		smoothing?: number;
		/** Index of the item that starts active. */
		defaultActive?: number | null;
		onItemClick?: (index: number, label: string) => void;
		class?: string;
	}

	let {
		items = defaultItems,
		accentColor = 'var(--nu-brand-500, #19b378)',
		textColor = 'var(--nu-muted, #737373)',
		markerColor = '#c9c9c9',
		showIndex = true,
		showMarker = true,
		proximityRadius = 100,
		maxShift = 30,
		falloff = 'smooth',
		markerLength = 60,
		markerGap = 0,
		tickScale = 0.5,
		scaleTick = true,
		itemGap = 20,
		fontSize = 1.1,
		smoothing = 100,
		defaultActive = null,
		onItemClick,
		class: className
	}: Props = $props();

	let list: HTMLUListElement;
	const rows = $state<HTMLLIElement[]>([]);
	let reduced = false;
	let active = $state(untrack(() => defaultActive));

	// per row: where the effect is heading, and where it is now (both 0 to 1)
	let targets: number[] = [];
	const current: number[] = [];
	let frame = 0;
	let last = 0;

	function step(now: number) {
		const dt = Math.min((now - last) / 1000, 0.05);
		last = now;
		const follow = reduced || smoothing <= 0 ? 1 : 1 - Math.exp(-dt / (Math.max(smoothing, 1) / 1000));
		let moving = false;
		rows.forEach((row, index) => {
			if (!row) return;
			const goal = Math.max(targets[index] ?? 0, active === index ? 1 : 0);
			const from = current[index] ?? 0;
			const next = from + (goal - from) * follow;
			const settled = Math.abs(goal - next) < 0.0015;
			current[index] = settled ? goal : next;
			row.style.setProperty('--effect', current[index].toFixed(4));
			if (!settled) moving = true;
		});
		frame = moving ? requestAnimationFrame(step) : 0;
	}

	function run() {
		cancelAnimationFrame(frame);
		last = performance.now();
		frame = requestAnimationFrame(step);
	}

	function onpointermove(event: PointerEvent) {
		const y = event.clientY - list.getBoundingClientRect().top;
		const curve = curves[falloff] ?? curves.linear;
		targets = rows.map((row) =>
			row ? curve(Math.max(0, 1 - Math.abs(y - (row.offsetTop + row.offsetHeight / 2)) / proximityRadius)) : 0
		);
		run();
	}

	function release() {
		targets = [];
		run();
	}

	function select(index: number) {
		active = index;
		onItemClick?.(index, items[index]);
		run();
	}

	$effect(() => {
		reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		run();
		return () => cancelAnimationFrame(frame);
	});
</script>

<nav
	class={['line-sidebar', className]}
	data-marker={showMarker || undefined}
	data-scale-tick={scaleTick || undefined}
	style:--ls-accent={accentColor}
	style:--ls-text={textColor}
	style:--ls-marker={markerColor}
	style:--ls-length="{markerLength}px"
	style:--ls-gap="{markerGap}px"
	style:--ls-tick={tickScale}
	style:--ls-shift="{maxShift}px"
	style:--ls-item-gap="{itemGap}px"
	style:--ls-font="{fontSize}rem"
>
	<ul bind:this={list} {onpointermove} onpointerleave={release}>
		{#each items as label, index (index)}
			<li bind:this={rows[index]}>
				<button
					type="button"
					aria-current={active === index ? 'true' : undefined}
					onclick={() => select(index)}
					onfocus={() => ((targets[index] = 1), run())}
					onblur={() => ((targets[index] = 0), run())}
				>
					{#if showMarker}
						<span class="marker" aria-hidden="true"></span>
					{/if}
					<span class="label">
						{#if showIndex}
							<span class="index">{String(index + 1).padStart(2, '0')}</span>
						{/if}
						<span>{label}</span>
					</span>
				</button>
			</li>
		{/each}
	</ul>
</nav>

<style>
	.line-sidebar {
		position: relative;
		display: flex;
		justify-content: flex-start;
		font-family: var(--nu-font-sans, inherit);
	}
	.line-sidebar[data-marker] {
		padding-left: calc(var(--ls-length) + var(--ls-gap));
	}
	ul {
		display: flex;
		flex-direction: column;
		gap: var(--ls-item-gap);
		margin: 0;
		padding: 16px 0;
		list-style: none;
	}
	li {
		position: relative;
	}
	/* the short tick halfway down the gap below each item (not after the last) */
	[data-marker] li:not(:last-child)::after {
		content: '';
		position: absolute;
		top: calc(100% + var(--ls-item-gap) / 2);
		left: calc(-1 * var(--ls-length) - var(--ls-gap));
		width: calc(var(--ls-length) * var(--ls-tick));
		height: 1px;
		background: var(--ls-marker);
		opacity: 0.5;
		transform: translateY(-50%);
		transform-origin: left;
	}
	[data-scale-tick] li:not(:last-child)::after {
		transform: translateY(-50%) scaleX(calc(0.7 + var(--effect, 0) * 0.6));
	}
	button {
		display: block;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	/* widens the hit area beyond the text */
	button::before {
		content: '';
		position: absolute;
		inset: -6px -48px;
	}
	button:focus-visible {
		outline: none;
	}
	button:focus-visible .label {
		outline: 2px solid var(--ls-accent);
		outline-offset: 4px;
		border-radius: 4px;
	}
	.marker {
		position: absolute;
		top: 50%;
		left: calc(-1 * var(--ls-length) - var(--ls-gap));
		width: var(--ls-length);
		height: 1px;
		background: color-mix(in srgb, var(--ls-accent) calc(var(--effect, 0) * 100%), var(--ls-marker));
		transform: translateY(-50%) scaleX(calc(0.7 + var(--effect, 0) * 0.5));
		transform-origin: left;
	}
	.label {
		position: relative;
		display: inline-flex;
		align-items: baseline;
		font-size: var(--ls-font);
		line-height: 1.2;
		color: color-mix(in srgb, var(--ls-accent) calc(var(--effect, 0) * 100%), var(--ls-text));
		transform: translateX(calc(var(--effect, 0) * var(--ls-shift)));
	}
	.index {
		margin-right: 0.6rem;
		font-family: var(--nu-font-mono, ui-monospace, monospace);
		font-size: 0.85em;
		opacity: calc(0.55 + var(--effect, 0) * 0.45);
	}
</style>
