<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type DockSide = 'bottom' | 'top' | 'left' | 'right';

	export type DockContent = string | number | Snippet;

	export interface DockMenuItem {
		label?: DockContent;
		onClick?: () => void;
		icon?: DockContent;
		/** Shows a check mark; leave it out for a plain row. */
		checked?: boolean;
		disabled?: boolean;
		shortcut?: DockContent;
		/** Rows of a submenu that opens beside this one. */
		items?: DockMenuItem[];
		separator?: boolean;
	}

	export interface DockItemData {
		icon?: DockContent;
		label?: string;
		onClick?: () => void;
		class?: string;
		/** An open app: draws a dot next to it. */
		active?: boolean;
		/** A number or text in a badge, or `true` for a plain dot. */
		badge?: number | string | boolean | null;
		/** Context menu, opened by right click, long press or the menu key. */
		menu?: DockMenuItem[];
		/** A divider between groups; the other fields are ignored. */
		separator?: boolean;
	}

	export interface DockSpring {
		mass?: number;
		stiffness?: number;
		damping?: number;
	}

	type Point = {
		x: number;
		y: number;
	}
	/** Where a submenu hangs off its parent row. */
	type Edge = {
		left: number;
		right: number;
		top: number;
	}
	type Frame = {
		left: number;
		top: number;
		width: number;
		height: number;
	}

	type MenuState = {
		id: number;
		index: number;
		point: Point;
		keyboard: boolean;
		closing: boolean;
		restore: boolean;
		/** Rows to keep showing while the menu fades out. */
		rows?: DockMenuItem[];
	}

	/** One open menu; a submenu is another level on top. */
	type MenuLevel = {
		id: number;
		active: number;
		sub: { index: number; keyboard: boolean; edge: Edge } | null;
		/** Row flashes off for a moment after being picked. */
		blink: boolean;
		chosen: boolean;
	}

	type MenuEntry = {
		level: MenuLevel;
		depth: number;
		rows: DockMenuItem[];
		label?: string;
		/** Dock side for the root menu (its arrow points back to the dock); null for submenus. */
		side: DockSide | null;
		point?: Point;
		edge?: Edge;
		nested: boolean;
		focusFirst: boolean;
	}

	/** Browser-only bookkeeping of a mounted menu level. */
	type MenuRuntime = {
		frame: Frame | null;
		timer: number;
		alive: boolean;
		reduce: boolean;
		outer: HTMLDivElement | null;
		list: HTMLDivElement | null;
	}

	/** Spring state of one dock icon, in px. */
	type Bubble = {
		size: number;
		velocity: number;
		/** Height of the launch hop. */
		lift: number;
		rise: number;
		launch: number;
		gravity: number;
		hopping: boolean;
		/** What was last written to the DOM, to skip identical frames. */
		drawn: string;
		node: HTMLButtonElement | null;
	}

	type Actions = {
		hop: (index: number) => void;
		focus: (index: number) => void;
		hold: (index: number | null) => void;
	}

	type Press = {
		id: number;
		x: number;
		y: number;
		timer: number;
		cleanup: () => void;
	}

	const sides: DockSide[] = ['bottom', 'top', 'left', 'right'];
	/** Space kept free at both ends of the dock, in px. */
	const EDGE = 12;
	/** Hop height as a share of the icon, and its duration in seconds. */
	const HOP = 0.4;
	const HOP_TIME = 0.38;
	const HOLD_TIME = 450;
	/** Size of the menu's arrow. */
	const TAIL = 9;
	const TAIL_HALF = 9;
	const MENU_RADIUS = 10;
	const MENU_GAP = 8;
	const MARGIN = 8;
	const POP = 'cubic-bezier(0.2, 1.25, 0.4, 1)';

	const themes = {
		dark: {
			'--dock-panel': 'rgb(24 24 24 / 0.66)',
			'--dock-panel-edge': 'rgb(255 255 255 / 0.08)',
			'--dock-panel-highlight': 'rgb(255 255 255 / 0.07)',
			'--dock-panel-shadow': '0 22px 44px -20px rgb(0 0 0 / 0.8), 0 6px 16px -8px rgb(0 0 0 / 0.5)',
			'--dock-tile': 'linear-gradient(180deg, #383838 0%, #202020 100%)',
			'--dock-tile-edge': 'rgb(255 255 255 / 0.07)',
			'--dock-tile-highlight': 'rgb(255 255 255 / 0.12)',
			'--dock-tile-shadow': '0 4px 10px -4px rgb(0 0 0 / 0.7)',
			'--dock-ink': '#f4f4f4',
			'--dock-label': '#262626',
			'--dock-label-ink': '#f4f4f4',
			'--dock-dot': 'rgb(255 255 255 / 0.72)',
			'--dock-separator': 'rgb(255 255 255 / 0.12)',
			'--dock-press': 'brightness(0.75)',
			'--dock-menu': 'rgb(28 28 28 / 0.8)',
			'--dock-menu-edge': 'rgb(255 255 255 / 0.13)',
			'--dock-menu-ink': '#f4f4f4',
			'--dock-menu-muted': 'rgb(244 244 244 / 0.42)',
			'--dock-menu-separator': 'rgb(255 255 255 / 0.1)',
			'--dock-menu-shadow': '0 18px 40px -12px rgb(0 0 0 / 0.65), 0 3px 10px rgb(0 0 0 / 0.3)'
		},
		light: {
			'--dock-panel': 'rgb(244 244 244 / 0.8)',
			'--dock-panel-edge': 'rgb(10 10 10 / 0.07)',
			'--dock-panel-highlight': 'rgb(255 255 255 / 0.95)',
			'--dock-panel-shadow': '0 22px 44px -22px rgb(10 10 10 / 0.3), 0 6px 16px -10px rgb(10 10 10 / 0.16)',
			'--dock-tile': 'linear-gradient(180deg, #ffffff 0%, #f6f6f6 100%)',
			'--dock-tile-edge': 'rgb(10 10 10 / 0.08)',
			'--dock-tile-highlight': '#ffffff',
			'--dock-tile-shadow': '0 4px 10px -5px rgb(10 10 10 / 0.25)',
			'--dock-ink': '#262626',
			'--dock-label': '#ffffff',
			'--dock-label-ink': '#0a0a0a',
			'--dock-dot': 'rgb(10 10 10 / 0.55)',
			'--dock-separator': 'rgb(10 10 10 / 0.12)',
			'--dock-press': 'brightness(0.9)',
			'--dock-menu': 'rgb(250 250 250 / 0.86)',
			'--dock-menu-edge': 'rgb(10 10 10 / 0.1)',
			'--dock-menu-ink': '#0a0a0a',
			'--dock-menu-muted': 'rgb(10 10 10 / 0.4)',
			'--dock-menu-separator': 'rgb(10 10 10 / 0.1)',
			'--dock-menu-shadow': '0 18px 40px -14px rgb(10 10 10 / 0.3), 0 3px 10px rgb(10 10 10 / 0.1)'
		}
	};

	const hasBadge = (badge: unknown) => badge !== undefined && badge !== null && badge !== false;
	const usable = (row?: DockMenuItem | null): row is DockMenuItem => !!row && !row.separator && !row.disabled;
	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

	/** Outline of a menu with rounded corners and an arrow on one side at `at` (px along that side). */
	function menuPath(width: number, height: number, side: DockSide | null, at: number) {
		const r = MENU_RADIUS;
		const p = (x: number, y: number) => `${(x + TAIL).toFixed(2)} ${(y + TAIL).toFixed(2)}`;
		// the arrow starts at (x, y), runs along (dx, dy) and points out along (nx, ny)
		const arrow = (x: number, y: number, dx: number, dy: number, nx: number, ny: number) => {
			const q = (u: number, v: number) => p(x + dx * u + nx * v, y + dy * u + ny * v);
			return `L ${q(-TAIL_HALF, 0)} L ${q(-TAIL_HALF * 0.18, TAIL * 0.82)} Q ${q(0, TAIL)} ${q(TAIL_HALF * 0.18, TAIL * 0.82)} L ${q(TAIL_HALF, 0)}`;
		};
		return [
			`M ${p(r, 0)}`,
			side === 'top' ? arrow(at, 0, 1, 0, 0, -1) : '',
			`L ${p(width - r, 0)} A ${r} ${r} 0 0 1 ${p(width, r)}`,
			side === 'right' ? arrow(width, at, 0, 1, 1, 0) : '',
			`L ${p(width, height - r)} A ${r} ${r} 0 0 1 ${p(width - r, height)}`,
			side === 'bottom' ? arrow(at, height, -1, 0, 0, 1) : '',
			`L ${p(r, height)} A ${r} ${r} 0 0 1 ${p(0, height - r)}`,
			side === 'left' ? arrow(0, at, 0, -1, -1, 0) : '',
			`L ${p(0, r)} A ${r} ${r} 0 0 1 ${p(r, 0)} Z`
		].join(' ');
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		items?: DockItemData[];
		/** Edge of the nearest positioned parent that the dock sits on. */
		position?: DockSide;
		theme?: 'dark' | 'light';
		/** Size of an icon at rest, in px. */
		baseItemSize?: number;
		/** Size of the icon under the pointer, in px; the same as `baseItemSize` turns magnifying off. */
		magnification?: number;
		/** How far from the pointer icons still grow, in px. */
		distance?: number;
		/** Thickness of the bar, in px. */
		panelHeight?: number;
		/** Space between icons, in px. */
		gap?: number;
		/** From square at 0 to circles at 1. */
		roundness?: number;
		/** Spring that icons grow and shrink with. */
		spring?: DockSpring;
		/** Icons hop when clicked. */
		bounce?: boolean;
		/** Slide off the edge until the pointer comes near it. */
		autoHide?: boolean;
		/** Draw a rounded tile behind each icon. */
		tiles?: boolean;
		showLabels?: boolean;
		/** Dot next to items marked active. */
		showIndicators?: boolean;
		showBadges?: boolean;
		/** Any CSS colour. */
		badgeColor?: string;
		/** Highlighted menu row and keyboard focus ring; any CSS colour. */
		accentColor?: string;
		class?: string;
		style?: string;
	}

	let {
		items = [],
		position = 'bottom',
		theme = 'dark',
		baseItemSize = 50,
		magnification = 70,
		distance = 200,
		panelHeight = 68,
		gap = 10,
		roundness = 0.5,
		spring = { mass: 0.1, stiffness: 150, damping: 12 },
		bounce = true,
		autoHide = false,
		tiles = true,
		showLabels = true,
		showIndicators = true,
		showBadges = true,
		badgeColor = '#7c4dfc',
		accentColor = '#19b378',
		class: className,
		style
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	const nodes = $state<(HTMLButtonElement | null)[]>([]);
	const runtimes = new Map<number, MenuRuntime>();
	let wake: (() => void) | null = null;
	let actions: Actions | null = null;
	let menuSerial = 0;
	let levelSerial = 0;
	let press: Press | null = null;
	/** Set while a long press has just opened a menu, so the release can pick a row. */
	let holding = false;
	/** Index whose next click belongs to closing a menu, not to launching the item. */
	let swallow = -1;
	/** Shrink factor that makes the dock fit its parent. */
	let fit = $state(1);
	let hidden = $state(untrack(() => autoHide));
	let menu = $state.raw<MenuState | null>(null);
	let levels = $state<MenuLevel[]>([]);

	const side = $derived<DockSide>(sides.includes(position) ? position : 'bottom');
	const vertical = $derived(side === 'left' || side === 'right');
	const rawBase = $derived(Math.max(16, baseItemSize));
	const rawPeak = $derived(Math.max(rawBase, magnification));
	const rawThickness = $derived(Math.max(rawBase, panelHeight));
	const rawGap = $derived(Math.max(0, gap));
	/** Length of the dock at rest, at the requested sizes. */
	const length = $derived(
		items.reduce((sum, item) => sum + (item?.separator ? 1 : rawBase), 0) +
			rawGap * Math.max(0, items.length - 1) +
			rawThickness -
			rawBase
	);
	const base = $derived(rawBase * fit);
	const peak = $derived(rawPeak * fit);
	const thickness = $derived(rawThickness * fit);
	const tokens = $derived<Record<string, string>>({
		...(themes[theme] ?? themes.dark),
		'--dock-accent': accentColor,
		'--dock-badge': badgeColor
	});

	/** What the animation loop reads each frame. */
	const rig = $derived({
		items,
		side,
		vertical,
		length: length + rawPeak - rawBase,
		base,
		peak,
		thickness,
		gap: rawGap * fit,
		distance: Math.max(1, distance) * fit,
		mass: Math.max(0.01, spring?.mass ?? 0.1),
		stiffness: Math.max(1, spring?.stiffness ?? 150),
		damping: Math.max(0, spring?.damping ?? 12),
		bounce,
		autoHide
	});

	const rootStyle = $derived(
		[
			...Object.entries(tokens).map(([key, value]) => `${key}: ${value}`),
			`--dock-base: ${base}px`,
			`--dock-thickness: ${thickness}px`,
			`--dock-gap: ${rawGap * fit}px`,
			`--dock-pad: ${(thickness - base) / 2}px`,
			`--dock-reach: ${peak - base}px`,
			`--dock-round: ${clamp(roundness, 0, 1)}`
		].join('; ') + (style ? `; ${style}` : '')
	);

	const openIndex = $derived(menu && !menu.closing ? menu.index : -1);

	/** The open menu and its submenus, outermost first. */
	const stack = $derived.by(() => {
		const current = menu;
		if (!current || !levels.length) return [] as MenuEntry[];
		const out: MenuEntry[] = [];
		let rows = current.rows ?? items[current.index]?.menu ?? [];
		let label: string | undefined = items[current.index]?.label;
		let edge: Edge | undefined;
		let focusFirst = current.keyboard;
		for (let depth = 0; depth < levels.length; depth++) {
			const level = levels[depth];
			out.push({
				level,
				depth,
				rows,
				label,
				side: depth === 0 ? side : null,
				point: depth === 0 ? current.point : undefined,
				edge,
				nested: depth > 0,
				focusFirst
			});
			const sub = level.sub;
			if (!sub) break;
			const parentRow = rows[sub.index];
			rows = parentRow?.items ?? [];
			label = typeof parentRow?.label === 'string' ? parentRow.label : undefined;
			edge = sub.edge;
			focusFirst = sub.keyboard;
		}
		return out;
	});

	$effect(() => {
		void [rig, menu];
		untrack(() => wake?.());
	});

	// shrink the whole dock evenly when its parent is too small for it
	$effect(() => {
		void [length, vertical, rawPeak, rawBase];
		const dock = root;
		if (!dock) return;
		return untrack(() => {
			const host = dock.offsetParent ?? document.documentElement;
			const measure = () => {
				const room = (rig.vertical ? host.clientHeight : host.clientWidth) - EDGE * 2;
				const next = rig.length > 0 ? Math.min(1, Math.max(0.4, room / rig.length)) : 1;
				fit = Math.round(next * 1000) / 1000;
			};
			measure();
			const observer = new ResizeObserver(measure);
			observer.observe(host);
			return () => observer.disconnect();
		});
	});

	// the animation loop: magnification springs, launch hops and auto-hide
	$effect(() => {
		const dock = root;
		if (!dock) return;
		return untrack(() => {
			const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
			const bubbles = new Map<number, Bubble>();
			const pointer = { x: 0, y: 0, inside: false };
			let focused = -1;
			let held: number | null = null;
			let lastFocus: number | null = null;
			let lastRest: number[] = [];
			let lastBase = rig.base;
			let hiding = rig.autoHide;
			let hideTimer = 0;
			let frame = 0;
			let clock = 0;
			let alive = true;

			const bubbleAt = (index: number) => {
				let bubble = bubbles.get(index);
				if (!bubble) {
					bubble = { size: rig.base, velocity: 0, lift: 0, rise: 0, launch: 0, gravity: 0, hopping: false, drawn: '', node: null };
					bubbles.set(index, bubble);
				}
				return bubble;
			};

			const tick = (now: number) => {
				frame = 0;
				if (!alive) return;
				const r = rig;
				const dt = Math.min(1 / 30, Math.max(0.001, (now - clock) / 1000));
				clock = now;
				if (r.base !== lastBase) {
					// the dock was refit: rescale the live sizes so nothing jumps
					const ratio = r.base / lastBase;
					bubbles.forEach((bubble) => {
						bubble.size *= ratio;
						bubble.velocity *= ratio;
					});
					lastBase = r.base;
				}
				const rect = dock.getBoundingClientRect();
				const center = r.vertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
				// resting centre of each item along the dock, relative to its middle
				const spans = r.items.map((item) => (item?.separator ? 1 : r.base));
				let cursor = -(spans.reduce((sum, span) => sum + span, 0) + r.gap * Math.max(0, spans.length - 1)) / 2;
				const rest = spans.map((span) => {
					const middle = cursor + span / 2;
					cursor += span + r.gap;
					return middle;
				});
				let focus: number | null = null;
				if (held !== null) focus = held;
				else if (pointer.inside) focus = (r.vertical ? pointer.y : pointer.x) - center;
				else if (rest[focused] !== undefined) focus = rest[focused];
				lastFocus = focus;
				lastRest = rest;
				const steps = Math.max(1, Math.ceil(dt * 240));
				const h = dt / steps;
				const k = r.stiffness / r.mass;
				const c = r.damping / r.mass;
				let moving = false;

				r.items.forEach((item, index) => {
					const node = nodes[index];
					if (!node || item?.separator) return;
					const bubble = bubbleAt(index);
					const reach = focus === null ? 1 : Math.abs(focus - rest[index]) / r.distance;
					const goal = r.base + (r.peak - r.base) * (reach < 1 ? Math.cos((reach * Math.PI) / 2) ** 2 : 0);
					if (reduce) {
						bubble.size = goal;
						bubble.velocity = 0;
					} else {
						for (let i = 0; i < steps; i++) {
							// implicit Euler keeps the spring stable at large time steps
							bubble.velocity = (bubble.velocity + h * k * (goal - bubble.size)) / (1 + h * c + h * h * k);
							bubble.size += bubble.velocity * h;
							if (!bubble.hopping) continue;
							bubble.rise -= bubble.gravity * h;
							bubble.lift += bubble.rise * h;
							if (bubble.lift > 0) continue;
							bubble.lift = 0;
							bubble.rise *= -0.36;
							if (bubble.rise < bubble.launch * 0.2) {
								bubble.rise = 0;
								bubble.hopping = false;
								node.removeAttribute('data-hop');
							}
						}
					}
					if (Math.abs(bubble.velocity) < 0.01 && Math.abs(goal - bubble.size) < 0.01) {
						bubble.size = goal;
						bubble.velocity = 0;
					} else moving = true;
					if (bubble.hopping) moving = true;
					const size = Math.max(1, bubble.size);
					const drawn = `${size.toFixed(2)} ${bubble.lift.toFixed(2)} ${r.side}`;
					if (drawn === bubble.drawn && node === bubble.node) return;
					bubble.drawn = drawn;
					bubble.node = node;
					const lift = r.side === 'bottom' || r.side === 'right' ? -bubble.lift : bubble.lift;
					const tile = node.firstElementChild as HTMLElement | null;
					node.style.width = node.style.height = `${size}px`;
					if (tile) {
						tile.style.transform = `translate(${r.vertical ? `${lift}px, 0` : `0, ${lift}px`}) scale(${size / r.base})`;
					}
				});

				if (moving) frame = requestAnimationFrame(tick);
			};

			const start = () => {
				if (frame || !alive) return;
				clock = performance.now();
				frame = requestAnimationFrame(tick);
			};

			const show = () => {
				clearTimeout(hideTimer);
				hideTimer = 0;
				hidden = false;
			};

			const hide = () => {
				clearTimeout(hideTimer);
				hideTimer = 0;
				const blocked = pointer.inside || held !== null || dock.contains(document.activeElement);
				if (hidden || !rig.autoHide || blocked) return;
				hidden = true;
			};

			const hideLater = () => {
				if (hidden || hideTimer || !rig.autoHide) return;
				hideTimer = window.setTimeout(hide, 600);
			};

			wake = () => {
				if (rig.autoHide !== hiding) {
					hiding = rig.autoHide;
					if (hiding) hide();
					else show();
				}
				start();
			};

			actions = {
				hop(index) {
					const node = nodes[index];
					if (reduce || !rig.bounce || !node) return;
					const bubble = bubbleAt(index);
					if (bubble.hopping) return;
					const height = bubble.size * HOP;
					bubble.gravity = (8 * height) / (HOP_TIME * HOP_TIME);
					bubble.launch = (bubble.gravity * HOP_TIME) / 2;
					bubble.rise = bubble.launch;
					bubble.hopping = true;
					node.setAttribute('data-hop', '');
					start();
				},
				focus(index) {
					focused = index;
					start();
				},
				hold(index) {
					if (index === null) {
						held = null;
						start();
						hideLater();
						return;
					}
					held = lastFocus ?? lastRest[index] ?? 0;
					show();
					start();
				}
			};

			const onMove = (event: PointerEvent) => {
				pointer.x = event.clientX;
				pointer.y = event.clientY;
				pointer.inside = true;
				show();
				start();
			};
			const onLeave = () => {
				pointer.inside = false;
				start();
				hideLater();
			};
			const onFocusOut = (event: FocusEvent) => {
				if (!dock.contains(event.relatedTarget as Node | null)) hideLater();
			};
			// auto-hide wakes up when the pointer nears the dock's edge of its parent
			const onWindowMove = (event: PointerEvent) => {
				const r = rig;
				if (!r.autoHide || pointer.inside) return;
				const host = dock.offsetParent;
				const rect = host
					? host.getBoundingClientRect()
					: { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
				const zone = EDGE + r.thickness * 0.6;
				const { clientX: x, clientY: y } = event;
				const within = x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
				const near = {
					bottom: y >= rect.bottom - zone,
					top: y <= rect.top + zone,
					left: x <= rect.left + zone,
					right: x >= rect.right - zone
				}[r.side];
				if (within && near) show();
				else hideLater();
			};

			dock.addEventListener('pointermove', onMove);
			dock.addEventListener('pointerdown', onMove);
			dock.addEventListener('pointerleave', onLeave);
			dock.addEventListener('pointercancel', onLeave);
			dock.addEventListener('focusin', show);
			dock.addEventListener('focusout', onFocusOut);
			window.addEventListener('pointermove', onWindowMove);
			window.addEventListener('pointerdown', onWindowMove);
			start();

			return () => {
				alive = false;
				cancelAnimationFrame(frame);
				clearTimeout(hideTimer);
				dock.removeEventListener('pointermove', onMove);
				dock.removeEventListener('pointerdown', onMove);
				dock.removeEventListener('pointerleave', onLeave);
				dock.removeEventListener('pointercancel', onLeave);
				dock.removeEventListener('focusin', show);
				dock.removeEventListener('focusout', onFocusOut);
				window.removeEventListener('pointermove', onWindowMove);
				window.removeEventListener('pointerdown', onWindowMove);
				wake = null;
				actions = null;
				if (press) {
					clearTimeout(press.timer);
					press.cleanup();
				}
			};
		});
	});

	function closeMenu(restore: boolean) {
		const current = menu;
		if (!current || current.closing) return;
		menu = { ...current, closing: true, restore, rows: items[current.index]?.menu ?? [] };
	}

	function finishMenu() {
		const current = menu;
		menu = null;
		levels = [];
		actions?.hold(null);
		if (current?.restore) nodes[current.index]?.focus({ preventScroll: true });
	}

	// a click or scroll outside the menu dismisses it
	$effect(() => {
		const current = menu;
		if (!current || current.closing) return;
		const owner = nodes[current.index];
		const inside = (target: EventTarget | null) =>
			target instanceof Element && !!target.closest('[data-dock-menu]');
		const onDown = (event: PointerEvent) => {
			if (inside(event.target) || (event.target instanceof Node && owner?.contains(event.target))) return;
			closeMenu(false);
		};
		const onScroll = (event: Event) => {
			if (!inside(event.target)) closeMenu(false);
		};
		const onAway = () => closeMenu(false);
		document.addEventListener('pointerdown', onDown, true);
		window.addEventListener('scroll', onScroll, true);
		window.addEventListener('resize', onAway);
		window.addEventListener('blur', onAway);
		return () => {
			document.removeEventListener('pointerdown', onDown, true);
			window.removeEventListener('scroll', onScroll, true);
			window.removeEventListener('resize', onAway);
			window.removeEventListener('blur', onAway);
		};
	});

	// fade the menu out, then drop it
	$effect(() => {
		if (!menu?.closing) return;
		return untrack(() => {
			const first = stack[0] ? runtimes.get(stack[0].level.id) : undefined;
			const duration = first?.reduce ? 100 : 150;
			for (const entry of stack) {
				const runtime = runtimes.get(entry.level.id);
				const outer = runtime?.outer;
				if (!runtime || !outer) continue;
				if (!runtime.reduce) {
					outer.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.96)' }], {
						duration,
						easing: 'ease-in',
						fill: 'forwards'
					});
				}
				for (const layer of Array.from(outer.children).slice(0, 4)) {
					layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-in', fill: 'forwards' });
				}
			}
			const timer = window.setTimeout(() => {
				if (first?.alive) finishMenu();
			}, duration);
			return () => clearTimeout(timer);
		});
	});

	const newLevel = (): MenuLevel => ({ id: ++levelSerial, active: -1, sub: null, blink: false, chosen: false });

	function openMenu(index: number, mode: 'pointer' | 'keyboard' | 'press') {
		const node = nodes[index];
		if (!node || !items[index]?.menu?.length) return false;
		if (menu && menu.index === index && !menu.closing) return true;
		actions?.hold(index);
		const rect = node.getBoundingClientRect();
		const point = {
			bottom: { x: rect.left + rect.width / 2, y: rect.top - MENU_GAP },
			top: { x: rect.left + rect.width / 2, y: rect.bottom + MENU_GAP },
			left: { x: rect.right + MENU_GAP, y: rect.top + rect.height / 2 },
			right: { x: rect.left - MENU_GAP, y: rect.top + rect.height / 2 }
		}[side];
		levels = [newLevel()];
		menu = { id: ++menuSerial, index, point, keyboard: mode === 'keyboard', closing: false, restore: false };
		return true;
	}

	function endPress() {
		if (!press) return;
		clearTimeout(press.timer);
		press.cleanup();
		press = null;
	}

	/** Holding an item opens its menu; releasing over a row picks it, like on macOS. */
	function startPress(event: PointerEvent, index: number) {
		endPress();
		const target = event.currentTarget as HTMLButtonElement;
		const next: Press = { id: event.pointerId, x: event.clientX, y: event.clientY, timer: 0, cleanup: () => {} };
		if (target.hasPointerCapture?.(event.pointerId)) target.releasePointerCapture(event.pointerId);
		const onMove = (moved: PointerEvent) => {
			if (moved.pointerId === next.id && Math.hypot(moved.clientX - next.x, moved.clientY - next.y) > 8) endPress();
		};
		const onUp = (released: PointerEvent) => {
			if (released.pointerId === next.id) endPress();
		};
		next.cleanup = () => {
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onUp);
		};
		next.timer = window.setTimeout(() => {
			next.cleanup();
			press = null;
			if (!openMenu(index, 'press')) return;
			swallow = index;
			holding = true;
			window.addEventListener('pointerup', () => (holding = false), { once: true });
		}, HOLD_TIME);
		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
		window.addEventListener('pointercancel', onUp);
		press = next;
	}

	function itemPointerDown(event: PointerEvent, item: DockItemData, index: number) {
		swallow = -1;
		if (menu && !menu.closing) {
			if (event.button === 2 || event.ctrlKey) return;
			swallow = index;
			closeMenu(false);
			return;
		}
		if (item.menu?.length && event.button === 0 && !event.ctrlKey) startPress(event, index);
	}

	function itemContextMenu(event: MouseEvent, item: DockItemData, index: number) {
		if (!item.menu?.length) return;
		event.preventDefault();
		endPress();
		openMenu(index, 'pointer');
	}

	function itemClick(item: DockItemData, index: number) {
		if (swallow === index) {
			swallow = -1;
			return;
		}
		actions?.hop(index);
		item.onClick?.();
	}

	function itemKeyDown(event: KeyboardEvent, index: number) {
		const toward = { bottom: 'ArrowUp', top: 'ArrowDown', left: 'ArrowRight', right: 'ArrowLeft' }[side];
		if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10') || event.key === toward) {
			if (openMenu(index, 'keyboard')) event.preventDefault();
			return;
		}
		const order = items.flatMap((item, i) => (item?.separator ? [] : [i]));
		const at = order.indexOf(index);
		const [previous, following] = vertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
		let next: number | undefined;
		if (event.key === previous) next = order[(at - 1 + order.length) % order.length];
		else if (event.key === following) next = order[(at + 1) % order.length];
		else if (event.key === 'Home') next = order[0];
		else if (event.key === 'End') next = order[order.length - 1];
		if (next === undefined) return;
		event.preventDefault();
		nodes[next]?.focus();
	}

	function select(row: DockMenuItem, keyboard: boolean) {
		closeMenu(keyboard || Boolean(menu?.keyboard));
		row.onClick?.();
	}

	const runtimeOf = (level: MenuLevel) => runtimes.get(level.id);

	const rowNode = (level: MenuLevel, index: number) =>
		runtimeOf(level)?.list?.querySelector<HTMLButtonElement>(`[data-dock-row="${index}"]`) ?? null;

	// menus live on the body, away from the dock's custom properties
	const applyTokens = (node: HTMLElement) => {
		for (const [key, value] of Object.entries(tokens)) node.style.setProperty(key, value);
	};

	/** Moves a menu level onto the body, places it next to its anchor and plays the pop-in. */
	function mountMenu(node: HTMLDivElement, entry: MenuEntry) {
		document.body.appendChild(node);
		const level = entry.level;
		const runtime: MenuRuntime = { frame: null, timer: 0, alive: true, reduce: false, outer: node, list: null };
		runtimes.set(level.id, runtime);
		const [shadow, glass, shapeSvg, list] = Array.from(node.children) as (HTMLElement | undefined)[];
		const shape = shapeSvg?.firstElementChild as SVGPathElement | null | undefined;
		const destroy = () => {
			runtime.alive = false;
			clearTimeout(runtime.timer);
			if (runtimes.get(level.id) === runtime) runtimes.delete(level.id);
			node.remove();
		};
		if (!shadow || !glass || !shapeSvg || !shape || !list) return { destroy };
		runtime.list = list as HTMLDivElement;
		const layers = [shadow, glass, shapeSvg, list];
		const { x, y } = entry.point ?? { x: 0, y: 0 };
		const anchor = entry.edge ?? { left: 0, right: 0, top: 0 };
		const menuSide = entry.side;
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		runtime.reduce = reduce;
		const width = list.offsetWidth;
		const height = list.offsetHeight;
		const vw = document.documentElement.clientWidth;
		const vh = document.documentElement.clientHeight;
		let left: number;
		let top: number;
		let at = 0;
		let origin: string;
		if (menuSide === 'bottom' || menuSide === 'top') {
			left = clamp(x - width / 2, MARGIN, vw - MARGIN - width);
			top = menuSide === 'bottom' ? y - TAIL - height : y + TAIL;
			at = clamp(x - left, MENU_RADIUS + TAIL_HALF, width - MENU_RADIUS - TAIL_HALF);
			origin = `${at}px ${menuSide === 'bottom' ? height + TAIL : -TAIL}px`;
		} else if (menuSide === 'left' || menuSide === 'right') {
			top = clamp(y - height / 2, MARGIN, vh - MARGIN - height);
			left = menuSide === 'right' ? x - TAIL - width : x + TAIL;
			at = clamp(y - top, MENU_RADIUS + TAIL_HALF, height - MENU_RADIUS - TAIL_HALF);
			origin = `${menuSide === 'right' ? width + TAIL : -TAIL}px ${at}px`;
		} else {
			// a submenu opens to the right of its row, or to the left when there is no room
			const flip = anchor.right - 4 + width > vw - MARGIN && anchor.left + 4 - width >= MARGIN;
			left = flip ? anchor.left + 4 - width : anchor.right - 4;
			top = clamp(anchor.top - 5, MARGIN, vh - MARGIN - height);
			origin = flip ? 'right top' : 'left top';
		}
		const path = menuPath(width, height, menuSide, at);
		runtime.frame = { left, top, width, height };
		node.style.left = `${left}px`;
		node.style.top = `${top}px`;
		node.style.transformOrigin = origin;
		node.style.visibility = 'visible';
		glass.style.clipPath = `path('${path}')`;
		shape.setAttribute('d', path);
		const fadeIn = entry.nested ? 120 : 160;
		if (reduce) {
			for (const layer of layers) layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
		} else {
			node.animate([{ transform: `scale(${entry.nested ? 0.94 : 0.82})` }, { transform: 'scale(1)' }], {
				duration: entry.nested ? 220 : 340,
				easing: POP
			});
			for (const layer of layers) layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fadeIn, easing: 'ease-out' });
		}
		const first = entry.rows.findIndex(usable);
		if (entry.focusFirst && first >= 0) {
			level.active = first;
			rowNode(level, first)?.focus({ preventScroll: true });
		} else {
			list.focus({ preventScroll: true });
		}
		return { destroy };
	}

	/** Slides the highlight bar to the active row; re-runs when the row or blink state changes. */
	const highlightRow = (level: MenuLevel) => (bar: HTMLSpanElement) => {
		const active = level.active;
		const blink = level.blink;
		untrack(() => {
			const row = bar.parentElement?.querySelector<HTMLButtonElement>(`[data-dock-row="${active}"]`) ?? null;
			if (!row || blink) {
				if (blink) bar.style.transition = 'none';
				bar.style.opacity = '0';
				return;
			}
			// the first appearance, and reduced motion, jump instead of sliding
			const jump = bar.style.opacity !== '1' || Boolean(runtimeOf(level)?.reduce);
			if (jump) bar.style.transition = 'none';
			bar.style.transform = `translateY(${row.offsetTop}px)`;
			bar.style.height = `${row.offsetHeight}px`;
			bar.style.opacity = '1';
			if (jump) {
				void bar.offsetHeight;
				bar.style.transition = '';
			}
		});
	};

	function activate(level: MenuLevel, index: number) {
		level.active = index;
		rowNode(level, index)?.focus({ preventScroll: true });
	}

	function openSub(depth: number, index: number, keyboard: boolean) {
		const level = levels[depth];
		const runtime = level ? runtimeOf(level) : undefined;
		if (!level || !runtime) return;
		clearTimeout(runtime.timer);
		const frame = runtime.frame;
		const row = rowNode(level, index);
		if (!frame || !row) return;
		const same = level.sub?.index === index && levels.length > depth + 1;
		level.sub = {
			index,
			keyboard,
			edge: { left: frame.left, right: frame.left + frame.width, top: frame.top + row.offsetTop }
		};
		if (!same) levels.splice(depth + 1, levels.length, newLevel());
	}

	function closeSub(depth: number) {
		const level = levels[depth];
		if (!level) return;
		const runtime = runtimeOf(level);
		if (runtime) clearTimeout(runtime.timer);
		level.sub = null;
		levels.splice(depth + 1);
	}

	/** Picks a row: it blinks once, as on macOS, then the menu closes and the action runs. */
	function choose(entry: MenuEntry, index: number, keyboard: boolean) {
		const { level } = entry;
		const runtime = runtimeOf(level);
		if (level.chosen) return;
		const row = entry.rows[index];
		level.chosen = true;
		level.active = index;
		if (runtime) clearTimeout(runtime.timer);
		if (runtime?.reduce) {
			select(row, keyboard);
			return;
		}
		level.blink = true;
		window.setTimeout(() => {
			if (runtime?.alive) level.blink = false;
		}, 70);
		window.setTimeout(() => {
			if (runtime?.alive) select(row, keyboard);
		}, 150);
	}

	/** Pointer over a row: highlight it, and open or close a submenu after a short delay. */
	function enterRow(entry: MenuEntry, index: number) {
		const { level } = entry;
		const runtime = runtimeOf(level);
		if (level.chosen || level.active === index || !usable(entry.rows[index])) return;
		activate(level, index);
		if (!runtime) return;
		clearTimeout(runtime.timer);
		if (entry.rows[index].items?.length) {
			if (level.sub?.index !== index) runtime.timer = window.setTimeout(() => openSub(entry.depth, index, false), 120);
		} else if (level.sub) {
			runtime.timer = window.setTimeout(() => closeSub(entry.depth), 220);
		}
	}

	function goBack(entry: MenuEntry) {
		const parent = levels[entry.depth - 1];
		const index = parent?.sub?.index;
		if (!parent || index === undefined) return;
		closeSub(entry.depth - 1);
		activate(parent, index);
	}

	function menuEnter(entry: MenuEntry) {
		if (!entry.nested) return;
		const parent = levels[entry.depth - 1];
		if (!parent?.sub) return;
		const runtime = runtimeOf(parent);
		if (runtime) clearTimeout(runtime.timer);
		parent.active = parent.sub.index;
	}

	function menuLeave(entry: MenuEntry) {
		const { level } = entry;
		if (level.sub || level.chosen) return;
		level.active = -1;
		runtimeOf(level)?.list?.focus({ preventScroll: true });
	}

	function menuKeyDown(entry: MenuEntry, event: KeyboardEvent) {
		const { level, rows } = entry;
		if (level.chosen) return;
		const { key } = event;
		const order = rows.flatMap((row, i) => (usable(row) ? [i] : []));
		let handled = true;
		if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
			if (order.length) {
				const at = order.indexOf(level.active);
				let next = order[0];
				if (key === 'End') next = order[order.length - 1];
				else if (key === 'ArrowDown') next = order[(at + 1) % order.length];
				else if (key === 'ArrowUp') next = order[at <= 0 ? order.length - 1 : at - 1];
				if (level.sub) closeSub(entry.depth);
				activate(level, next);
			}
		} else if (key === 'ArrowRight' && rows[level.active]?.items?.length) {
			openSub(entry.depth, level.active, true);
		} else if ((key === 'ArrowLeft' || key === 'Escape') && entry.nested) {
			goBack(entry);
		} else if (key === 'Escape' || key === 'Tab') {
			closeMenu(true);
		} else {
			handled = false;
		}
		if (handled) {
			event.preventDefault();
			event.stopPropagation();
		}
	}

	function rowPointerUp(entry: MenuEntry, row: DockMenuItem, index: number) {
		if (!holding || !usable(row) || row.items?.length) return;
		holding = false;
		choose(entry, index, false);
	}

	function rowClick(event: MouseEvent, entry: MenuEntry, row: DockMenuItem, index: number) {
		if (entry.level.chosen || !usable(row)) return;
		// detail 0 is a keyboard activation
		if (row.items?.length) openSub(entry.depth, index, event.detail === 0);
		else choose(entry, index, event.detail === 0);
	}
</script>

{#snippet content(value: DockContent | undefined)}
	{#if typeof value === 'function'}
		{@render value()}
	{:else if value !== undefined && value !== null}
		{value}
	{/if}
{/snippet}

<div
	bind:this={root}
	class={['dock', className]}
	role="toolbar"
	aria-label="Dock aplikasi"
	aria-orientation={vertical ? 'vertical' : 'horizontal'}
	data-side={side}
	data-hidden={hidden || undefined}
	style={rootStyle}
>
	{#each items as item, index}
		{#if item?.separator}
			<span class="separator" aria-hidden="true"></span>
		{:else}
			<button
				bind:this={nodes[index]}
				type="button"
				class={['item', item.class]}
				aria-label={item.label}
				aria-haspopup={item.menu?.length ? 'menu' : undefined}
				aria-expanded={item.menu?.length ? openIndex === index : undefined}
				data-open={openIndex === index ? '' : undefined}
				onpointerdown={(event) => itemPointerDown(event, item, index)}
				oncontextmenu={(event) => itemContextMenu(event, item, index)}
				onclick={() => itemClick(item, index)}
				onfocus={(event) => {
					if (event.currentTarget.matches(':focus-visible')) actions?.focus(index);
				}}
				onblur={() => actions?.focus(-1)}
				onkeydown={(event) => itemKeyDown(event, index)}
			>
				<span class="tile">
					<span class={['face', tiles ? 'plated' : 'bare']}>{@render content(item.icon)}</span>
					{#if showBadges && hasBadge(item.badge)}
						<span class={['badge', item.badge === true ? 'dot' : 'count']}>{item.badge === true ? '' : item.badge}</span>
					{/if}
				</span>
				{#if showIndicators && item.active}
					<span class="indicator" aria-hidden="true"></span>
				{/if}
				{#if showLabels && item.label && !menu}
					<span class="label" aria-hidden="true">{item.label}</span>
				{/if}
			</button>
		{/if}
	{/each}

	{#each stack as entry (entry.level.id)}
		{@const checks = entry.rows.some((row) => row && !row.separator && row.checked !== undefined)}
		<div class="menu" data-dock-menu="" use:mountMenu={entry} {@attach applyTokens}>
			<span class="menu-shadow"></span>
			<span class="menu-glass"></span>
			<svg class="menu-shape" aria-hidden="true">
				<path class="menu-path" />
			</svg>
			<div
				class="menu-list"
				role="menu"
				aria-label={entry.label}
				tabindex="-1"
				onkeydown={(event) => menuKeyDown(entry, event)}
				onpointerenter={() => menuEnter(entry)}
				onpointerleave={() => menuLeave(entry)}
			>
				<span class="menu-highlight" {@attach highlightRow(entry.level)}></span>
				{#each entry.rows as row, index}
					{#if row}
						{#if row.separator}
							<span class="menu-separator" role="separator"></span>
						{:else}
							{@const lit = index === entry.level.active && !entry.level.blink}
							{@const submenu = Boolean(row.items?.length)}
							<button
								type="button"
								class="row"
								role={row.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
								aria-checked={row.checked !== undefined ? Boolean(row.checked) : undefined}
								aria-disabled={row.disabled ? true : undefined}
								aria-haspopup={submenu ? 'menu' : undefined}
								aria-expanded={submenu ? entry.level.sub?.index === index : undefined}
								tabindex="-1"
								data-dock-row={index}
								data-active={lit ? '' : undefined}
								onpointermove={() => enterRow(entry, index)}
								onpointerup={() => rowPointerUp(entry, row, index)}
								onclick={(event) => rowClick(event, entry, row, index)}
							>
								{#if checks}
									<span class="check">
										{#if row.checked}
											<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
												<path d="M3.5 8.5l3 3 6-7" stroke-linecap="round" stroke-linejoin="round" />
											</svg>
										{/if}
									</span>
								{/if}
								{#if row.icon}
									<span class="row-icon">{@render content(row.icon)}</span>
								{/if}
								<span class="row-label">{@render content(row.label)}</span>
								{#if row.shortcut}
									<span class="row-shortcut">{@render content(row.shortcut)}</span>
								{/if}
								{#if submenu}
									<span class="row-more">
										<svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2">
											<path d="M6 3.5L10.5 8 6 12.5" stroke-linecap="round" stroke-linejoin="round" />
										</svg>
									</span>
								{/if}
							</button>
						{/if}
					{/if}
				{/each}
			</div>
		</div>
	{/each}
</div>

<style>
	.dock {
		position: absolute;
		z-index: 10;
		display: flex;
		box-sizing: border-box;
		gap: var(--dock-gap);
		padding: var(--dock-pad);
		border-radius: min(4px, calc(var(--dock-base) * var(--dock-round) * 0.5 + var(--dock-pad)));
		background: var(--dock-panel);
		box-shadow:
			inset 0 0 0 1px var(--dock-panel-edge),
			inset 0 1px 0 var(--dock-panel-highlight),
			var(--dock-panel-shadow);
		backdrop-filter: blur(20px) saturate(1.6);
		-webkit-backdrop-filter: blur(20px) saturate(1.6);
		touch-action: none;
		transition:
			translate 0.5s cubic-bezier(0.22, 1, 0.36, 1),
			opacity 0.2s ease;
	}
	.dock[data-hidden] {
		pointer-events: none;
		opacity: 0;
		transition:
			translate 0.36s cubic-bezier(0.55, 0, 0.75, 0.15),
			opacity 0.24s ease 0.1s;
	}
	/* a strip that keeps the dock hovered while an icon swells out of it */
	.dock::before {
		content: '';
		position: absolute;
		z-index: -1;
		display: none;
	}
	.dock:hover::before {
		display: block;
	}
	[data-side='bottom'] {
		bottom: 12px;
		left: 50%;
		height: var(--dock-thickness);
		align-items: flex-end;
		transform: translateX(-50%);
	}
	[data-side='bottom'][data-hidden] {
		translate: 0 calc(100% + 12px);
	}
	[data-side='bottom']::before {
		inset-inline: 0;
		bottom: 100%;
		height: calc(var(--dock-reach) + 8px);
	}
	[data-side='top'] {
		top: 12px;
		left: 50%;
		height: var(--dock-thickness);
		align-items: flex-start;
		transform: translateX(-50%);
	}
	[data-side='top'][data-hidden] {
		translate: 0 calc(-100% - 12px);
	}
	[data-side='top']::before {
		inset-inline: 0;
		top: 100%;
		height: calc(var(--dock-reach) + 8px);
	}
	[data-side='left'] {
		left: 12px;
		top: 50%;
		width: var(--dock-thickness);
		flex-direction: column;
		align-items: flex-start;
		transform: translateY(-50%);
	}
	[data-side='left'][data-hidden] {
		translate: calc(-100% - 12px) 0;
	}
	[data-side='left']::before {
		inset-block: 0;
		left: 100%;
		width: calc(var(--dock-reach) + 8px);
	}
	[data-side='right'] {
		right: 12px;
		top: 50%;
		width: var(--dock-thickness);
		flex-direction: column;
		align-items: flex-end;
		transform: translateY(-50%);
	}
	[data-side='right'][data-hidden] {
		translate: calc(100% + 12px) 0;
	}
	[data-side='right']::before {
		inset-block: 0;
		right: 100%;
		width: calc(var(--dock-reach) + 8px);
	}

	.item {
		position: relative;
		flex: none;
		width: var(--dock-base);
		height: var(--dock-base);
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--dock-ink);
		font: inherit;
		cursor: pointer;
		user-select: none;
		outline: none;
		-webkit-tap-highlight-color: transparent;
		-webkit-touch-callout: none;
	}
	.item:hover,
	.item:focus-visible {
		z-index: 1;
	}
	.tile {
		position: absolute;
		top: 0;
		left: 0;
		width: var(--dock-base);
		height: var(--dock-base);
		transform-origin: top left;
		pointer-events: none;
	}
	.face {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: min(4px, calc(var(--dock-base) * var(--dock-round) * 0.5));
		line-height: 1;
		transition: filter 0.2s ease;
	}
	.item:active .face,
	.item[data-open] .face {
		filter: var(--dock-press);
		transition-duration: 0s;
	}
	.item:focus-visible .face {
		outline: 2px solid var(--dock-accent);
		outline-offset: 3px;
	}
	.plated {
		overflow: hidden;
		background: var(--dock-tile);
		box-shadow:
			inset 0 0 0 1px var(--dock-tile-edge),
			inset 0 1px 0 var(--dock-tile-highlight),
			var(--dock-tile-shadow);
		font-size: calc(var(--dock-base) * 0.44);
	}
	.bare {
		font-size: calc(var(--dock-base) * 0.62);
	}

	.badge {
		position: absolute;
		box-sizing: border-box;
		background: var(--dock-badge);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.3);
		color: #ffffff;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		text-align: center;
		pointer-events: none;
	}
	.count {
		top: calc(var(--dock-base) * (0.1465 * var(--dock-round) - 0.19));
		right: calc(var(--dock-base) * (0.1465 * var(--dock-round) - 0.19));
		height: calc(var(--dock-base) * 0.38);
		min-width: calc(var(--dock-base) * 0.38);
		padding-inline: calc(var(--dock-base) * 0.1);
		border-radius: min(4px, calc(var(--dock-base) * 0.19));
		font-size: calc(var(--dock-base) * 0.22);
		line-height: calc(var(--dock-base) * 0.38);
	}
	.dot {
		top: calc(var(--dock-base) * (0.1465 * var(--dock-round) - 0.11));
		right: calc(var(--dock-base) * (0.1465 * var(--dock-round) - 0.11));
		width: calc(var(--dock-base) * 0.22);
		height: calc(var(--dock-base) * 0.22);
		border-radius: 50%;
	}

	.indicator {
		position: absolute;
		width: 4px;
		height: 4px;
		border-radius: 50%;
		background: var(--dock-dot);
		pointer-events: none;
	}
	[data-side='bottom'] .indicator {
		top: calc(100% + max(var(--dock-pad) / 2, 5px) - 2px);
		left: 50%;
		margin-left: -2px;
	}
	[data-side='top'] .indicator {
		bottom: calc(100% + max(var(--dock-pad) / 2, 5px) - 2px);
		left: 50%;
		margin-left: -2px;
	}
	[data-side='left'] .indicator {
		right: calc(100% + max(var(--dock-pad) / 2, 5px) - 2px);
		top: 50%;
		margin-top: -2px;
	}
	[data-side='right'] .indicator {
		left: calc(100% + max(var(--dock-pad) / 2, 5px) - 2px);
		top: 50%;
		margin-top: -2px;
	}

	.separator {
		flex: none;
		align-self: center;
		width: 1px;
		height: calc(var(--dock-base) * 0.72);
		border-radius: 1px;
		background: var(--dock-separator);
	}
	:is([data-side='left'], [data-side='right']) .separator {
		width: calc(var(--dock-base) * 0.72);
		height: 1px;
	}

	.label {
		position: absolute;
		padding: 6px 10px;
		border-radius: var(--nu-radius-control, 4px);
		background: var(--dock-label);
		box-shadow:
			inset 0 0 0 1px var(--dock-panel-edge),
			0 8px 20px -8px rgb(0 0 0 / 0.35);
		color: var(--dock-label-ink);
		font-size: 12px;
		font-weight: 500;
		line-height: 1;
		white-space: nowrap;
		opacity: 0;
		pointer-events: none;
		transition:
			opacity 0.16s ease,
			transform 0.16s ease;
	}
	[data-side='bottom'] .label {
		bottom: calc(100% + 12px);
		left: 50%;
		transform: translate(-50%, 4px);
	}
	[data-side='top'] .label {
		top: calc(100% + 12px);
		left: 50%;
		transform: translate(-50%, -4px);
	}
	[data-side='left'] .label {
		left: calc(100% + 12px);
		top: 50%;
		transform: translate(-4px, -50%);
	}
	[data-side='right'] .label {
		right: calc(100% + 12px);
		top: 50%;
		transform: translate(4px, -50%);
	}
	.item:hover .label,
	.item:focus-visible .label {
		opacity: 1;
	}
	[data-side='bottom'] .item:hover .label,
	[data-side='bottom'] .item:focus-visible .label,
	[data-side='top'] .item:hover .label,
	[data-side='top'] .item:focus-visible .label {
		transform: translate(-50%, 0);
	}
	[data-side='left'] .item:hover .label,
	[data-side='left'] .item:focus-visible .label,
	[data-side='right'] .item:hover .label,
	[data-side='right'] .item:focus-visible .label {
		transform: translate(0, -50%);
	}
	/* the loop sets data-hop while an icon is mid-hop; the tooltip would trail behind it */
	.item:global([data-hop]) .label {
		opacity: 0;
	}

	/* menus are moved onto the body, so none of these may depend on the dock being their ancestor */
	.menu {
		position: fixed;
		top: 0;
		left: 0;
		z-index: 1000;
		visibility: hidden;
		color: var(--dock-menu-ink);
		font-size: 13px;
		line-height: 1;
	}
	.menu-shadow {
		position: absolute;
		inset: 0;
		border-radius: var(--nu-radius-control, 4px);
		box-shadow: var(--dock-menu-shadow);
		pointer-events: none;
	}
	.menu-glass {
		position: absolute;
		inset: -9px;
		backdrop-filter: blur(24px) saturate(1.8);
		-webkit-backdrop-filter: blur(24px) saturate(1.8);
		pointer-events: none;
	}
	.menu-shape {
		position: absolute;
		top: -9px;
		left: -9px;
		width: calc(100% + 18px);
		height: calc(100% + 18px);
		overflow: visible;
		pointer-events: none;
	}
	.menu-path {
		fill: var(--dock-menu);
		stroke: var(--dock-menu-edge);
		stroke-width: 1px;
	}
	.menu-list {
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		min-width: 172px;
		max-width: 280px;
		padding: 5px;
		outline: none;
	}
	.menu-highlight {
		position: absolute;
		top: 0;
		right: 5px;
		left: 5px;
		height: 24px;
		border-radius: var(--nu-radius-control, 4px);
		background: var(--dock-accent);
		opacity: 0;
		pointer-events: none;
		transition:
			transform 0.16s cubic-bezier(0.3, 0.8, 0.3, 1),
			height 0.16s cubic-bezier(0.3, 0.8, 0.3, 1),
			opacity 0.12s ease;
	}
	.row {
		position: relative;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 5px;
		width: 100%;
		height: 24px;
		margin: 0;
		padding: 0 10px 0 7px;
		border: 0;
		border-radius: var(--nu-radius-control, 4px);
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		white-space: nowrap;
		cursor: default;
		outline: none;
		-webkit-tap-highlight-color: transparent;
	}
	.row[aria-disabled='true'] {
		color: var(--dock-menu-muted);
	}
	.row[data-active] {
		color: #ffffff;
	}
	.menu-separator {
		flex: none;
		height: 1px;
		margin: 5px 10px;
		background: var(--dock-menu-separator);
	}
	.check {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 14px;
	}
	.row-icon {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		margin-right: 1px;
		font-size: 15px;
	}
	.row-label {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.row-shortcut {
		flex: none;
		margin-left: 18px;
		color: var(--dock-menu-muted);
	}
	.row[data-active] .row-shortcut {
		color: rgb(255 255 255 / 0.7);
	}
	.row-more {
		display: flex;
		flex: none;
		margin-left: 14px;
		color: var(--dock-menu-muted);
	}
	.row[data-active] .row-more {
		color: inherit;
	}

	@media (prefers-reduced-motion: reduce) {
		.dock,
		.dock[data-hidden],
		.menu-highlight {
			transition: none;
		}
	}
</style>
