<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type AnimatedListContent = string | number | Snippet;

	export interface AnimatedListEntry {
		id?: string | number;
		/** A snippet, or the path data of a 24x24 stroke icon. */
		icon?: Snippet | string;
		image?: string;
		title: AnimatedListContent;
		description?: AnimatedListContent;
		meta?: AnimatedListContent;
	}

	export type AnimatedListItem = string | AnimatedListEntry;
	export type AnimatedListAnimation = 'pop' | 'slide' | 'fade';

	/** Where a row waits when it is out of view: above or below the visible part. */
	type Pose = 'in' | 'above' | 'below';

	interface Engine {
		place: (snap: boolean) => void;
		syncRing: () => void;
		updateFades: () => void;
		sync: () => void;
		reveal: () => void;
	}

	const icons = {
		folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
		image: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5h.01',
		video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
		note: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3',
		code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
		table: 'M3 5h18v14H3zM3 10h18M3 15h18M9 5v14',
		music: 'M9 18V6l11-2v12M12 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM23 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
		pdf: 'M6 3h9l4 4v14H6zM14 3v5h5M9 14h6M9 17h4',
		slides: 'M3 4h18v12H3zM12 16v4M8 20h8M10 8l4 2-4 2z',
		zip: 'M5 3h14v18H5zM12 3v8M10 7h2M12 9h2M10 11h2M11 15h2v3h-2z',
		file: 'M6 3h9l4 4v14H6zM14 3v5h5'
	};

	const defaultItems: AnimatedListEntry[] = [
		{ icon: icons.folder, title: 'Arsip surat masuk', description: '24 berkas', meta: '2m' },
		{ icon: icons.image, title: 'Foto lokasi.png', description: '2,4 MB', meta: '18m' },
		{ icon: icons.video, title: 'Rekaman rapat.mp4', description: '148 MB', meta: '1j' },
		{ icon: icons.note, title: 'Catatan kebijakan', description: '1.240 kata', meta: '3j' },
		{ icon: icons.code, title: 'integrasi-data.ts', description: '12 KB', meta: '5j' },
		{ icon: icons.table, title: 'Rekap anggaran', description: '4 lembar', meta: '8j' },
		{ icon: icons.music, title: 'Pidato pembukaan.wav', description: '9,1 MB', meta: '1h' },
		{ icon: icons.pdf, title: 'Laporan tahunan.pdf', description: '6,8 MB', meta: '2h' },
		{ icon: icons.slides, title: 'Paparan kinerja', description: '22 slide', meta: '3h' },
		{ icon: icons.zip, title: 'Aset ikon.zip', description: '1,2 MB', meta: '4h' },
		{ icon: icons.file, title: 'Catatan rilis', description: 'Versi 2.4', meta: '1mgg' },
		{ icon: icons.folder, title: 'Arsip lama', description: '118 berkas', meta: '2mgg' }
	];

	const hiddenPose: Record<AnimatedListAnimation, Record<'above' | 'below', string>> = {
		pop: { above: 'translate3d(0, -12px, 0) scale(0.8)', below: 'translate3d(0, 12px, 0) scale(0.8)' },
		slide: { above: 'translate3d(0, -28px, 0) scale(0.98)', below: 'translate3d(0, 28px, 0) scale(0.98)' },
		fade: { above: 'translate3d(0, -4px, 0)', below: 'translate3d(0, 4px, 0)' }
	};

	// a spring with a little overshoot, sampled as a CSS easing
	const springEase =
		'linear(0, 0.0603, 0.2033, 0.3821, 0.5633, 0.7258, 0.8584, 0.9574, 1.0242, 1.0634, 1.0809, 1.0828, 1.0747, 1.0613, 1.046, 1.0313, 1.0186, 1.0085, 1.0012, 0.9965, 0.994, 0.9931, 0.9933, 0.9941, 0.9953, 0.9966, 0.9978, 0.9988, 1)';

	const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

	// a mask that fades the top and bottom edges by --al-fade-top and --al-fade-bottom
	const fadeMask = (() => {
		const steps = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1];
		const top = steps.map(
			(t) => `rgb(0 0 0 / ${smootherstep(t).toFixed(3)}) calc(var(--al-fade-top) * ${t})`
		);
		const bottom = [...steps]
			.reverse()
			.map((t) => `rgb(0 0 0 / ${smootherstep(t).toFixed(3)}) calc(100% - var(--al-fade-bottom) * ${t})`);
		return `linear-gradient(to bottom, ${[...top, ...bottom].join(', ')})`;
	})();

	const size = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);
	const toEntry = (item: AnimatedListItem): AnimatedListEntry =>
		typeof item === 'object' && item !== null ? item : { title: item };
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		items?: AnimatedListItem[];
		/** Called when a row is clicked, or when Enter is pressed on the selected row. */
		onItemSelect?: (item: AnimatedListItem, index: number) => void;
		/** Draws your own content inside each row instead of the built-in layout. */
		renderItem?: Snippet<[AnimatedListItem, number, boolean]>;
		/** The row that starts selected, -1 for none. */
		initialSelectedIndex?: number;
		selectOnHover?: boolean;
		/** Arrow keys, Home and End move the selection while the list is hovered or focused. */
		enableArrowNavigation?: boolean;
		/** Wrap keyboard navigation around the ends. */
		loop?: boolean;
		/** How rows come in as they scroll into view. */
		animation?: AnimatedListAnimation | 'none';
		/** Animate each row only the first time it shows. */
		animateOnce?: boolean;
		/** Delay between rows when the list first appears, in seconds. */
		stagger?: number;
		/** Fade rows out at the edges while there is more to scroll. */
		showGradients?: boolean;
		/** Height of the edge fades, in px. */
		fadeSize?: number;
		displayScrollbar?: boolean;
		/** The frosted panel around the list. */
		frame?: boolean;
		theme?: 'dark' | 'light';
		/** Colour of the selection outline; a soft tint of the text colour when left out. */
		accentColor?: string;
		/** Corner radius of the rows, in px. */
		radius?: number;
		/** Space between rows, in px. */
		gap?: number;
		/** Largest width of the list; a number is px. */
		width?: number | string;
		/** Height at which the list starts to scroll; a number is px. */
		maxHeight?: number | string;
		class?: string;
		itemClassName?: string;
		style?: string;
	}

	let {
		items = defaultItems,
		onItemSelect,
		renderItem,
		initialSelectedIndex = -1,
		selectOnHover = true,
		enableArrowNavigation = true,
		loop = false,
		animation = 'pop',
		animateOnce = false,
		stagger = 0.05,
		showGradients = true,
		fadeSize = 56,
		displayScrollbar = true,
		frame = true,
		theme = 'dark',
		accentColor,
		radius = 14,
		gap = 8,
		width = 420,
		maxHeight = 440,
		class: className,
		itemClassName,
		style
	}: Props = $props();

	const listId = $props.id();

	let root: HTMLDivElement;
	let viewport: HTMLDivElement;
	let track: HTMLDivElement;
	let marker: HTMLSpanElement;
	let ring: HTMLSpanElement;

	let selected = $state(untrack(() => initialSelectedIndex));
	const entries = $derived(items.map(toEntry));

	let engine: Engine | undefined;
	let engaged = false; // the pointer is over the list
	let navigating = false; // the keyboard moved the selection and the pointer has not moved since
	let scrollToSelection = false;
	let pointer = [0, 0];

	// builds the row animation, the gliding selection and the edge fades once the DOM exists
	function mount() {
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const ease = CSS.supports?.('transition-timing-function', 'linear(0, 1)')
			? springEase
			: 'cubic-bezier(0.34, 1.4, 0.64, 1)';
		const transition = `transform 620ms ${ease}, opacity 300ms cubic-bezier(0.22, 1, 0.36, 1), filter 200ms ease`;

		const glide = { y: 0, h: 0, vy: 0, vh: 0, ty: 0, th: 0, ready: false };
		const fades = { top: '', bottom: '' };
		let boxes: ([number, number] | null)[] = [];
		let mode: AnimatedListAnimation | 'none' | null = null;
		let entered = false;
		let frameId = 0;
		let last = 0;

		const rows = () => [...track.querySelectorAll<HTMLElement>(':scope > [role="option"]')];
		const poseOf = (element: HTMLElement) => (element.dataset.state as Pose | undefined) || 'in';

		const nextMode = () => {
			if (animation === 'none' || !(animation in hiddenPose)) return 'none';
			return reduced ? 'fade' : animation;
		};

		const pose = (element: HTMLElement, state: Pose) => {
			element.dataset.state = state;
			const transform = mode && mode !== 'none' && state !== 'in' ? hiddenPose[mode][state] : '';
			element.style.transform = transform;
			element.style.opacity = transform ? '0' : '';
		};

		const syncRing = () => {
			const row = rows()[selected];
			if (!row || poseOf(row) === ring.dataset.state) return;
			ring.style.transitionDelay = row.style.transitionDelay;
			pose(ring, poseOf(row));
		};

		const draw = () => {
			marker.style.transform = `translate3d(0, ${glide.y.toFixed(2)}px, 0)`;
			marker.style.height = `${glide.h.toFixed(2)}px`;
		};

		// a damped spring pulls the marker to the selected row
		const step = (now: number) => {
			frameId = 0;
			const elapsed = Math.min(0.05, (now - last) / 1000 || 0);
			last = now;
			const omega = 30;
			const zeta = 0.78;
			const steps = Math.max(1, Math.ceil(elapsed / (1 / 240)));
			const dt = elapsed / steps;
			for (let i = 0; i < steps; i++) {
				glide.vy += (omega * omega * (glide.ty - glide.y) - 2 * zeta * omega * glide.vy) * dt;
				glide.vh += (omega * omega * (glide.th - glide.h) - 2 * zeta * omega * glide.vh) * dt;
				glide.y += glide.vy * dt;
				glide.h += glide.vh * dt;
			}
			const moving =
				Math.abs(glide.ty - glide.y) > 0.05 ||
				Math.abs(glide.th - glide.h) > 0.05 ||
				Math.abs(glide.vy) + Math.abs(glide.vh) > 0.5;
			if (!moving) {
				glide.y = glide.ty;
				glide.h = glide.th;
				glide.vy = glide.vh = 0;
			}
			draw();
			if (moving) frameId = requestAnimationFrame(step);
		};

		const place = (snap: boolean) => {
			const row = rows()[selected];
			if (!row) {
				marker.style.opacity = '0';
				glide.ready = false;
				return;
			}
			marker.style.opacity = '1';
			glide.ty = row.offsetTop;
			glide.th = row.offsetHeight;
			if (snap || reduced || !glide.ready) {
				glide.y = glide.ty;
				glide.h = glide.th;
				glide.vy = glide.vh = 0;
				glide.ready = true;
				draw();
			} else if (!frameId) {
				last = performance.now();
				frameId = requestAnimationFrame(step);
			}
		};

		const updateFades = () => {
			const span = Math.max(1, fadeSize);
			const { scrollTop, scrollHeight, clientHeight } = viewport;
			const top = showGradients ? Math.min(span, Math.max(0, scrollTop)) : 0;
			const bottom = showGradients
				? Math.min(span, Math.max(0, scrollHeight - clientHeight - scrollTop))
				: 0;
			const [nextTop, nextBottom] = [`${top.toFixed(1)}px`, `${bottom.toFixed(1)}px`];
			if (nextTop !== fades.top) viewport.style.setProperty('--al-fade-top', (fades.top = nextTop));
			if (nextBottom !== fades.bottom)
				viewport.style.setProperty('--al-fade-bottom', (fades.bottom = nextBottom));
		};

		// row positions inside the scrolled content: [top, height]
		const measure = () => {
			const offset = track.offsetTop;
			boxes = rows().map((row) => [offset + row.offsetTop, row.offsetHeight]);
		};

		// rows that are less than half visible wait above or below; the rest animate in
		const reveal = (entrance = false) => {
			if (!entered) return;
			const top = viewport.scrollTop;
			const view = viewport.clientHeight;
			let order = 0;
			rows().forEach((row, index) => {
				const box = boxes[index];
				if (!box) return;
				const start = box[0] - top;
				const overlap = Math.min(view, start + box[1]) - Math.max(0, start);
				const waiting =
					mode !== 'none' &&
					overlap < Math.min(box[1], view) * 0.5 &&
					!(animateOnce && row.dataset.seen);
				const state: Pose = waiting ? (start + box[1] / 2 < view / 2 ? 'above' : 'below') : 'in';
				if (state === row.dataset.state) return;
				const delay = entrance && !waiting ? (order++ * Math.max(0, stagger)).toFixed(3) : 0;
				row.style.transitionDelay = delay ? `${delay}s, ${delay}s, 0s` : '';
				if (!waiting) row.dataset.seen = 'true';
				pose(row, state);
			});
			syncRing();
		};

		const sync = () => {
			const present = rows();
			const next = nextMode();
			const changed = next !== mode;
			const restyle = changed ? present : present.filter((row) => !row.dataset.state);
			mode = next;
			if (mode === 'none') entered = true;
			if (restyle.length) {
				const touched = changed ? [...restyle, ring] : restyle;
				for (const element of touched) element.style.transition = 'none';
				for (const row of restyle)
					pose(row, mode === 'none' ? 'in' : (row.dataset.state as Pose | undefined) || 'below');
				const picked = rows()[selected];
				if (changed) pose(ring, picked ? poseOf(picked) : 'in');
				void root.offsetHeight; // flush so the new poses do not animate
				for (const element of touched) element.style.transition = transition;
			}
			measure();
			reveal(restyle.length > 0);
		};

		sync();

		// start the entrance once the list is on screen
		const gate =
			typeof IntersectionObserver === 'undefined'
				? null
				: new IntersectionObserver(
						(seen, observer) => {
							if (!seen.some((entry) => entry.isIntersecting)) return;
							observer.disconnect();
							if (entered) return;
							entered = true;
							measure();
							reveal(true);
						},
						{ rootMargin: '0px 0px -10% 0px' }
					);
		if (!entered) {
			if (gate) gate.observe(root);
			else {
				entered = true;
				reveal(true);
			}
		}

		const resizes = new ResizeObserver(() => {
			place(true);
			updateFades();
			measure();
			reveal();
		});
		resizes.observe(viewport);
		resizes.observe(track);

		updateFades();
		place(true);
		syncRing();
		engine = { place, syncRing, updateFades, sync, reveal: () => reveal() };

		return () => {
			cancelAnimationFrame(frameId);
			gate?.disconnect();
			resizes.disconnect();
			engine = undefined;
		};
	}

	// declared before the mount effect, so the first run is left to mount() itself
	$effect(() => {
		void [items, animation];
		untrack(() => engine?.sync());
	});

	$effect(() => untrack(mount));

	$effect(() => {
		void [showGradients, fadeSize, maxHeight, gap];
		untrack(() => engine?.updateFades());
	});

	$effect(() => {
		const index = selected;
		untrack(() => {
			if (!engine) return;
			engine.place(false);
			engine.syncRing();
			if (!scrollToSelection) return;
			scrollToSelection = false;
			const row = track.children[index] as HTMLElement | undefined;
			if (!row) return;
			// keep the row clear of the edge fades while it scrolls into view
			const top = track.offsetTop + row.offsetTop;
			const bottom = top + row.offsetHeight;
			const room = Math.max(0, (viewport.clientHeight - row.offsetHeight) / 2);
			const margin = Math.min(showGradients ? Math.max(12, fadeSize) : 12, room);
			if (top < viewport.scrollTop + margin)
				viewport.scrollTo({ top: Math.max(0, top - margin), behavior: 'smooth' });
			else if (bottom > viewport.scrollTop + viewport.clientHeight - margin)
				viewport.scrollTo({ top: bottom - viewport.clientHeight + margin, behavior: 'smooth' });
		});
	});

	function onKeydown(event: KeyboardEvent) {
		if (!enableArrowNavigation || event.defaultPrevented) return;
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const active = document.activeElement;
		const focused = active === viewport;
		const idle = !active || active === document.body || active === document.documentElement;
		if (!focused && !(engaged && idle)) return;
		const count = items.length;
		if (!count) return;

		let next: number | null = null;
		if (event.key === 'ArrowDown') next = selected < 0 ? 0 : selected + 1;
		else if (event.key === 'ArrowUp') next = selected < 0 ? count - 1 : selected - 1;
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = count - 1;
		else if ((event.key === 'Enter' || (focused && event.key === ' ')) && selected >= 0 && selected < count) {
			event.preventDefault();
			onItemSelect?.(items[selected], selected);
			return;
		}
		if (next === null) return;
		event.preventDefault();
		scrollToSelection = true;
		navigating = true;
		selected = loop ? (next + count) % count : Math.min(count - 1, Math.max(0, next));
	}

	// after a key press, hovering only takes the selection back once the pointer really moves
	function onPointerMove(event: PointerEvent) {
		const moved = event.clientX !== pointer[0] || event.clientY !== pointer[1];
		pointer = [event.clientX, event.clientY];
		if (!navigating || !moved) return;
		navigating = false;
		const row = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-index]') : null;
		if (row && selectOnHover) selected = Number(row.dataset.index);
	}

	function hover(index: number) {
		if (!navigating) selected = index;
	}

	function choose(index: number) {
		selected = index;
		onItemSelect?.(items[index], index);
	}
</script>

{#snippet content(value: AnimatedListContent)}
	{#if typeof value === 'function'}
		{@render value()}
	{:else}
		{value}
	{/if}
{/snippet}

<svelte:window onkeydown={onKeydown} />

<div
	bind:this={root}
	class={['animated-list', frame && 'framed', className]}
	data-theme={theme === 'light' ? 'light' : 'dark'}
	data-animated={animation !== 'none' || undefined}
	{style}
	style:--al-radius="{Math.max(0, radius)}px"
	style:--al-gap="{Math.max(0, gap)}px"
	style:--al-width={size(width)}
	style:--al-accent={accentColor || 'var(--al-ink)'}
	style:--al-ring={accentColor}
	style:--al-ring-fill={accentColor && `color-mix(in srgb, ${accentColor} 8%, transparent)`}
>
	<div
		bind:this={viewport}
		class="viewport"
		data-bare={!displayScrollbar || undefined}
		role="listbox"
		tabindex="0"
		aria-label="Daftar"
		aria-activedescendant={selected >= 0 && selected < items.length ? `${listId}-${selected}` : undefined}
		style:max-height={size(maxHeight)}
		style:mask-image={showGradients ? fadeMask : undefined}
		style:-webkit-mask-image={showGradients ? fadeMask : undefined}
		onpointerenter={() => (engaged = true)}
		onpointerleave={() => (engaged = false)}
		onpointermove={onPointerMove}
		onscroll={() => {
			engine?.updateFades();
			engine?.reveal();
		}}
	>
		<div bind:this={track} class="track">
			{#each entries as entry, index (entry.id ?? index)}
				{@const picked = index === selected}
				<!-- options are driven from the listbox (aria-activedescendant), so they take no focus of their own -->
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
				<div
					id="{listId}-{index}"
					class={['row', itemClassName]}
					role="option"
					aria-selected={picked}
					data-index={index}
					data-selected={picked || undefined}
					onpointerenter={selectOnHover ? () => hover(index) : undefined}
					onclick={() => choose(index)}
				>
					{#if renderItem}
						{@render renderItem(items[index], index, picked)}
					{:else}
						{#if entry.image || entry.icon}
							<span class="lead">
								{#if entry.image}
									<img src={entry.image} alt="" draggable="false" />
								{:else if typeof entry.icon === 'function'}
									{@render entry.icon()}
								{:else if entry.icon}
									<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
										<path d={entry.icon} />
									</svg>
								{/if}
							</span>
						{/if}
						<span class="text">
							<span class="title">{@render content(entry.title)}</span>
							{#if entry.description}
								<span class="description">{@render content(entry.description)}</span>
							{/if}
						</span>
						{#if entry.meta}
							<span class="meta">{@render content(entry.meta)}</span>
						{/if}
					{/if}
					<span class="row-rim" aria-hidden="true"></span>
				</div>
			{/each}
			<span bind:this={marker} class="marker" aria-hidden="true">
				<span bind:this={ring} class="ring"></span>
			</span>
		</div>
	</div>
	{#if frame}
		<span class="frame-rim" aria-hidden="true"></span>
	{/if}
</div>

<style>
	.animated-list {
		--al-frame: rgb(23 23 23 / 0.66);
		--al-frame-edge: rgb(255 255 255 / 0.08);
		--al-frame-highlight: rgb(255 255 255 / 0.07);
		--al-frame-shadow:
			0 22px 44px -20px rgb(0 0 0 / 0.8), 0 6px 16px -8px rgb(0 0 0 / 0.5);
		--al-tile: linear-gradient(180deg, #2b2b2b 0%, #1c1c1c 100%);
		--al-tile-edge: rgb(255 255 255 / 0.07);
		--al-tile-highlight: rgb(255 255 255 / 0.12);
		--al-tile-shadow: 0 4px 10px -4px rgb(0 0 0 / 0.7);
		--al-well: rgb(255 255 255 / 0.08);
		--al-ink: #f5f5f5;
		--al-muted: rgb(245 245 245 / 0.55);
		--al-thumb: rgb(255 255 255 / 0.16);
		--al-ring: rgb(245 245 245 / 0.3);
		--al-ring-fill: rgb(245 245 245 / 0.05);
		--al-hover: brightness(1.12);
		--al-press: brightness(0.85);
		--al-active: brightness(1.16);

		position: relative;
		box-sizing: border-box;
		width: min(100%, var(--al-width));
		min-width: 0;
		max-width: 100%;
		border-radius: calc(var(--al-radius) + 12px);
		color: var(--al-ink);
		-webkit-tap-highlight-color: transparent;
	}
	.animated-list[data-theme='light'] {
		--al-frame: rgb(244 244 244 / 0.8);
		--al-frame-edge: rgb(10 10 10 / 0.07);
		--al-frame-highlight: rgb(255 255 255 / 0.95);
		--al-frame-shadow:
			0 22px 44px -22px rgb(10 10 10 / 0.3), 0 6px 16px -10px rgb(10 10 10 / 0.16);
		--al-tile: linear-gradient(180deg, #fff 0%, #f8f8f8 100%);
		--al-tile-edge: rgb(10 10 10 / 0.08);
		--al-tile-highlight: #fff;
		--al-tile-shadow: 0 4px 10px -5px rgb(10 10 10 / 0.25);
		--al-well: rgb(10 10 10 / 0.05);
		--al-ink: #0a0a0a;
		--al-muted: rgb(10 10 10 / 0.55);
		--al-thumb: rgb(10 10 10 / 0.16);
		--al-ring: rgb(10 10 10 / 0.28);
		--al-ring-fill: transparent;
		--al-hover: brightness(0.97);
		--al-press: brightness(0.92);
		--al-active: none;
	}
	.animated-list:has(> .viewport:focus-visible) {
		outline: 2px solid var(--al-accent);
		outline-offset: 3px;
	}
	.framed {
		padding: 6px;
		background: var(--al-frame);
		box-shadow: var(--al-frame-shadow);
		backdrop-filter: blur(20px) saturate(1.6);
	}
	.frame-rim {
		position: absolute;
		inset: 0;
		z-index: 3;
		border-radius: inherit;
		box-shadow:
			inset 0 0 0 1px var(--al-frame-edge),
			inset 0 1px 0 var(--al-frame-highlight);
		pointer-events: none;
	}

	.viewport {
		--al-fade-top: 0px;
		--al-fade-bottom: 0px;

		position: relative;
		box-sizing: border-box;
		padding: 6px;
		overflow-x: hidden;
		overflow-y: auto;
		overscroll-behavior: contain;
		border-radius: calc(var(--al-radius) + 6px);
		outline: none;
		scrollbar-width: thin;
		scrollbar-color: var(--al-thumb) transparent;
	}
	.viewport::-webkit-scrollbar {
		width: 6px;
	}
	.viewport::-webkit-scrollbar-track {
		background: transparent;
	}
	.viewport::-webkit-scrollbar-thumb {
		border-radius: 3px;
		background: var(--al-thumb);
	}
	.viewport[data-bare] {
		scrollbar-width: none;
	}
	.viewport[data-bare]::-webkit-scrollbar {
		display: none;
	}

	.track {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--al-gap);
	}
	.row {
		position: relative;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
		padding: 10px 14px 10px 10px;
		border-radius: var(--al-radius);
		background: var(--al-tile);
		box-shadow: var(--al-tile-shadow);
		color: var(--al-ink);
		cursor: pointer;
		user-select: none;
	}
	/* rows stay hidden until their entrance pose has been set */
	[data-animated] .row:not([data-state]) {
		opacity: 0;
	}
	.row:hover {
		filter: var(--al-hover);
	}
	.row:active {
		filter: var(--al-press);
	}
	.row[data-selected]:not(:active) {
		filter: var(--al-active);
	}
	.row-rim {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow:
			inset 0 0 0 1px var(--al-tile-edge),
			inset 0 1px 0 var(--al-tile-highlight);
		pointer-events: none;
	}

	.lead {
		display: grid;
		flex: none;
		place-items: center;
		width: 36px;
		height: 36px;
		overflow: hidden;
		border-radius: max(8px, calc(var(--al-radius) - 4px));
		background: var(--al-well);
		color: var(--al-ink);
	}
	.lead img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.lead svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.text {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.title,
	.description {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.title {
		font-size: 14.5px;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: -0.01em;
	}
	.description {
		color: var(--al-muted);
		font-size: 13px;
		line-height: 1.35;
	}
	.meta {
		flex: none;
		color: var(--al-muted);
		font-size: 12.5px;
		font-variant-numeric: tabular-nums;
	}

	.marker {
		position: absolute;
		top: 0;
		right: 0;
		left: 0;
		z-index: 2;
		height: 0;
		opacity: 0;
		transition: opacity 0.2s ease;
		pointer-events: none;
	}
	.ring {
		position: absolute;
		inset: 0;
		border-radius: var(--al-radius);
		background: var(--al-ring-fill);
		box-shadow: inset 0 0 0 1px var(--al-ring);
	}
</style>
