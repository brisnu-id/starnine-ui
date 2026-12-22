<script module lang="ts">
	import type { Snippet } from 'svelte';

	export interface ShredderItem {
		id: string | number;
	}

	type Key = string | number;

	/** Root-local geometry, re-read every frame because the page can scroll or scale under us. */
	interface Metrics {
		left: number;
		top: number;
		/** Page scale of the root, for when it sits inside a CSS transform. */
		scale: number;
		width: number;
		/** Top of the slit: a row that reaches it gets bitten. */
		lip: number;
		/** Bottom of the slit, where strips come out. */
		exit: number;
	}

	interface Texture {
		canvas: HTMLCanvasElement;
		scale: number;
	}

	/** A row held by the pointer, carried by the keyboard, or springing back into its slot. */
	interface Held {
		key: Key;
		item: ShredderItem;
		el: HTMLDivElement;
		slot: HTMLLIElement;
		width: number;
		height: number;
		x: number;
		y: number;
		toX: number;
		toY: number;
		vx: number;
		vy: number;
		tilt: number;
		lift: number;
		/** Where inside the row the pointer took hold. */
		offsetX: number;
		offsetY: number;
		pointerX: number;
		pointerY: number;
		startX: number;
		startY: number;
		moved: boolean;
		/** Index among the live rows when it was picked up. */
		from: number;
		/** Index among the other live rows it would drop at; -1 while it is not over the list. */
		at: number;
		phase: 'drag' | 'carry' | 'return';
		pointerId: number | null;
		snapshot: Promise<Texture>;
		/** Plain colour to cut up if the snapshot fails. */
		fill: string;
	}

	/** A row being pulled through the slit. */
	interface Feed {
		key: Key;
		item: ShredderItem;
		el: HTMLDivElement;
		slot: HTMLLIElement;
		width: number;
		height: number;
		x: number;
		y: number;
		toX: number;
		tilt: number;
		lift: number;
		speed: number;
		age: number;
		texture: HTMLCanvasElement | null;
		textureScale: number;
		consumed: boolean;
		/** Strips that are still attached to it. */
		attached: number;
	}

	interface Strip {
		feed: Feed;
		/** Offset and size of the column it was cut from. */
		offset: number;
		width: number;
		height: number;
		phase: 'attached' | 'free';
		curl: number;
		ripple: number;
		ripplePitch: number;
		ripplePhase: number;
		seedA: number;
		seedB: number;
		fall: number;
		splay: number;
		/** Share of its width that is still drawn. */
		core: number;
		rest: number;
		alpha: number;
		angle: number;
		x: number;
		y: number;
		vx: number;
		vy: number;
		/** How much of it hangs below the slit while attached. */
		hang: number;
		/** x, y and angle for every slice along its length. */
		points: number[];
	}

	/** A row sliding to its new place after the list reflowed. */
	interface Shift {
		y: number;
		v: number;
		target: number;
		delay: number;
		/** The row itself, faded in once the shift starts. */
		item: HTMLDivElement | null;
	}

	interface World {
		frame: number;
		last: number;
		clock: number;
		held: Held | null;
		feeds: Feed[];
		strips: Strip[];
		shifts: Map<HTMLLIElement, Shift>;
		/** Layout top of every slot as of the last reflow. */
		tops: Map<HTMLLIElement, number>;
		timers: Set<ReturnType<typeof setTimeout>>;
		dpr: number;
		canvasWidth: number;
		canvasHeight: number;
	}

	// follow rates (1/s) of the row under the pointer, and of a row settling or being carried
	const followRate = 30;
	const settleRate = 16;
	// a row is yanked in at this multiple of the feed speed, easing back over this many seconds
	const tugBoost = 2.4;
	const tugDecay = 0.14;
	// the slit is this much wider than the rows, per side, in px
	const slitFlare = 6;
	// the canvas reaches this far past the rows on each side, for strips that splay
	const canvasBleed = 40;
	// px of strip drawn per slice
	const slice = 2;
	const stackStiffness = 320;
	const stackDamping = 22;
	// delay per row between neighbours starting to slide, in s
	const cascade = 0.035;
	// px a new row rises while fading in
	const enterRise = 22;
	// px of slack before the drop position changes again
	const hysteresis = 8;
	const deg = Math.PI / 180;

	const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
	const approach = (from: number, to: number, dt: number, tau: number) =>
		from + (to - from) * (1 - Math.exp(-dt / tau));
	const smoothstep = (t: number) => {
		const u = clamp(t, 0, 1);
		return u * u * (3 - 2 * u);
	};
	const between = (low: number, high: number) => low + Math.random() * (high - low);
	const coin = () => (Math.random() < 0.5 ? -1 : 1);
	const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	/** Critically damped spring step; returns the new position and velocity. */
	const spring = (
		position: number,
		velocity: number,
		target: number,
		dt: number,
		omega: number
	): [number, number] => {
		const offset = position - target;
		const term = velocity + omega * offset;
		const decay = Math.exp(-omega * dt);
		return [target + (offset + term * dt) * decay, (velocity - omega * term * dt) * decay];
	};

	// images are inlined once, so a snapshot never waits on the network twice
	const inlined = new Map<string, Promise<string>>();

	function toDataUrl(src: string): Promise<string> {
		if (!src || src.startsWith('data:')) return Promise.resolve(src);
		const cached = inlined.get(src);
		if (cached) return cached;
		const job = fetch(src, { mode: 'cors' })
			.then((response) => response.blob())
			.then(
				(blob) =>
					new Promise<string>((resolve, reject) => {
						const reader = new FileReader();
						reader.onload = () => resolve(reader.result as string);
						reader.onerror = reject;
						reader.readAsDataURL(blob);
					})
			);
		inlined.set(src, job);
		job.catch(() => inlined.delete(src));
		return job;
	}

	/** Paint a DOM node into a canvas through an SVG foreignObject, with its computed styles inlined. */
	function snapshotOf(node: HTMLElement, width: number, height: number): Promise<Texture> {
		const clone = node.cloneNode(true) as HTMLElement;
		const originals = [node, ...node.querySelectorAll<HTMLElement>('*')];
		const copies = [clone, ...clone.querySelectorAll<HTMLElement>('*')];
		const images: [HTMLImageElement, string][] = [];
		originals.forEach((from, i) => {
			const computed = getComputedStyle(from);
			const to = copies[i];
			for (const property of computed) to.style.setProperty(property, computed.getPropertyValue(property));
			if (to instanceof HTMLImageElement && from instanceof HTMLImageElement) {
				images.push([to, from.currentSrc || from.src]);
			}
		});
		Object.assign(clone.style, {
			position: 'relative',
			inset: 'auto',
			margin: '0',
			transform: 'none',
			filter: 'none',
			transition: 'none',
			width: `${width}px`,
			height: `${height}px`
		});
		clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
		const scale = Math.min(3, devicePixelRatio || 1);

		const inlineImages = images.map(async ([image, src]) => {
			image.removeAttribute('srcset');
			image.removeAttribute('loading');
			try {
				image.setAttribute('src', await toDataUrl(src));
			} catch {
				image.removeAttribute('src');
				image.style.background = 'rgba(127, 127, 127, 0.25)';
			}
		});

		return Promise.all(inlineImages).then(
			() =>
				new Promise<Texture>((resolve, reject) => {
					const markup = new XMLSerializer().serializeToString(clone);
					const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="${width}" height="${height}">${markup}</foreignObject></svg>`;
					const image = new Image();
					image.onload = () => {
						const canvas = document.createElement('canvas');
						canvas.width = Math.ceil(width * scale);
						canvas.height = Math.ceil(height * scale);
						canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
						resolve({ canvas, scale });
					};
					image.onerror = () => reject(new Error('snapshot'));
					image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
				})
		);
	}

	function flatTexture(width: number, height: number, fill: string): Texture {
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const context = canvas.getContext('2d');
		if (context) {
			context.fillStyle = fill;
			context.fillRect(0, 0, width, height);
		}
		return { canvas, scale: 1 };
	}

	/** Lay the strip's centre line out as slices; `tear` (0 to 1) adds flutter as it falls away. */
	function layOut(strip: Strip, length: number, clock: number, tear: number) {
		const points = strip.points;
		points.length = 0;
		let x = strip.x;
		let y = strip.y;
		const count = Math.ceil(length / slice);
		const swing = (3 + 9 * strip.seedA) * tear;
		const pace = clock * (1.6 + strip.seedA * 2.2) + strip.seedA * 6.2832;
		for (let j = 0; j <= count; j += 1) {
			const along = Math.min(j * slice, length);
			const angle =
				strip.angle + strip.curl * along + strip.ripple * Math.sin(along * strip.ripplePitch + strip.ripplePhase);
			const flutter = swing * Math.sin(along * 0.045 + pace);
			points.push(x + flutter * Math.cos(angle), y - flutter * Math.sin(angle), angle);
			const step = Math.min(slice, length - along);
			x += Math.sin(angle) * step;
			y += Math.cos(angle) * step;
		}
	}

	/** Mean y of the slices, which says how far the strip has fallen. */
	const meanY = (points: number[]) => {
		let sum = 0;
		for (let j = 1; j < points.length; j += 3) sum += points[j];
		return (sum * 3) / points.length;
	};

	/** Draw the strip slice by slice, each rotated to follow the centre line. */
	function drawStrip(context: CanvasRenderingContext2D, strip: Strip, length: number, dpr: number) {
		const { texture, textureScale } = strip.feed;
		if (!texture) return;
		const points = strip.points;
		const core = strip.width * strip.core;
		const half = core / 2;
		const sourceX = (strip.offset + (strip.width - core) / 2) * textureScale;
		const top = strip.height - length;
		context.globalAlpha = strip.alpha;
		for (let j = 0; j + 3 < points.length; j += 3) {
			const along = (j / 3) * slice;
			const step = Math.min(slice, length - along);
			if (step <= 0) break;
			const cos = Math.cos(points[j + 2]);
			const sin = Math.sin(points[j + 2]);
			context.setTransform(
				dpr * cos,
				-dpr * sin,
				dpr * sin,
				dpr * cos,
				dpr * (points[j] + canvasBleed),
				dpr * points[j + 1]
			);
			context.drawImage(
				texture,
				sourceX,
				(top + along) * textureScale,
				core * textureScale,
				step * textureScale,
				-half,
				0,
				core,
				step + 0.4
			);
		}
		context.globalAlpha = 1;
	}
</script>

<script lang="ts" generics="T extends ShredderItem">
	import { flushSync, untrack } from 'svelte';

	interface Props {
		/** Rows from top to bottom; every item needs a unique id. */
		items?: T[];
		/** Renders one row. A snapshot of it is what gets cut up, so plain markup, images and inline SVG work. */
		renderItem: Snippet<[item: T, index: number]>;
		/** Fires once a row has gone through the slit; remove it from your list here. */
		onShred?: (item: T) => void;
		/** Fires with the new order after a row is dropped somewhere else in the list. */
		onReorder?: (items: T[]) => void;
		/** Width of the machine in px. */
		width?: number;
		/** Total height in px, rows and fall zone together. */
		height?: number;
		/** Horizontal space between the rows and the edges, in px. */
		inset?: number;
		/** Space between rows, in px. */
		gap?: number;
		/** Thickness of the slit, in px. */
		slitHeight?: number;
		/** Height of the zone under the slit where strips fall, in px. */
		fallHeight?: number;
		/** Speed a row is pulled through at, in px/s. */
		feedSpeed?: number;
		/** How far a row must reach into the slit before it is pulled in, in px. */
		bite?: number;
		/** A dragged row is pulled in once it reaches the slit. */
		autoFeed?: boolean;
		/** Width of each strip, in px. */
		stripWidth?: number;
		/** How much the strips curl; 0 keeps them straight. */
		curl?: number;
		/** Shred the bottom row on a loop, as a demo. */
		autoAnimate?: boolean;
		/** Bring every row back once all are gone. */
		loop?: boolean;
		/** Bring a row back shortly after it is shredded. */
		loopAfterDelete?: boolean;
		/** Largest lean of a dragged row, in degrees. */
		dragTilt?: number;
		/** Scale of a lifted row. */
		lift?: number;
		/** Any CSS colour. */
		slitColor?: string;
		/** Text colour of the machine. */
		color?: string;
		disabled?: boolean;
		class?: string;
	}

	let {
		items = [],
		renderItem,
		onShred,
		onReorder,
		width = 340,
		height = 460,
		inset = 14,
		gap = 10,
		slitHeight = 4,
		fallHeight = 140,
		feedSpeed = 180,
		bite = 18,
		autoFeed = true,
		stripWidth = 10,
		curl = 1,
		autoAnimate = false,
		loop = false,
		loopAfterDelete = false,
		dragTilt = 6,
		lift = 1.02,
		slitColor = '#0a0a0a',
		color = 'var(--nu-ink, #0a0a0a)',
		disabled = false,
		class: className
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let slit = $state<HTMLDivElement>();
	let canvas = $state<HTMLCanvasElement>();
	const slots = new Map<Key, HTMLLIElement>();
	const rows = new Map<Key, HTMLDivElement>();

	// the order the user has dragged the rows into, on top of what `items` says
	let order = $state<Key[]>(untrack(() => items.map((item) => item.id)));
	const sorted = $derived.by(() => {
		const rank = new Map<Key, number>(order.map((id, i) => [id, i]));
		const weight = (item: T) => rank.get(item.id) ?? order.length + items.indexOf(item);
		return [...items].sort((a, b) => weight(a) - weight(b));
	});

	const world: World = {
		frame: 0,
		last: 0,
		clock: 0,
		held: null,
		feeds: [],
		strips: [],
		shifts: new Map(),
		tops: new Map(),
		timers: new Set(),
		dpr: 1,
		canvasWidth: 0,
		canvasHeight: 0
	};

	function measure(): Metrics {
		const box = root!.getBoundingClientRect();
		const lip = height - fallHeight - slitHeight;
		return {
			left: box.left,
			top: box.top,
			scale: box.width / root!.offsetWidth || 1,
			width: root!.offsetWidth,
			lip,
			exit: lip + slitHeight
		};
	}

	/** Position of an element in root coordinates. */
	function positionOf(el: Element, m: Metrics) {
		const box = el.getBoundingClientRect();
		return { x: (box.left - m.left) / m.scale, y: (box.top - m.top) / m.scale };
	}

	function pointerIn(event: { clientX: number; clientY: number }, m: Metrics) {
		return { x: (event.clientX - m.left) / m.scale, y: (event.clientY - m.top) / m.scale };
	}

	function wake() {
		if (world.frame) return;
		world.last = performance.now();
		world.frame = requestAnimationFrame(step);
	}

	function after(ms: number, fn: () => void) {
		const id = setTimeout(() => {
			world.timers.delete(id);
			fn();
		}, ms);
		world.timers.add(id);
	}

	const isLive = (key: Key) => {
		const slot = slots.get(key);
		return !!slot && slot.dataset.gone === undefined;
	};
	const liveKeys = () => sorted.map((item) => item.id).filter(isLive);
	const goneKeys = () => sorted.map((item) => item.id).filter((key) => slots.has(key) && !isLive(key));

	function shiftOf(slot: HTMLLIElement) {
		let shift = world.shifts.get(slot);
		if (!shift) {
			shift = { y: 0, v: 0, target: 0, delay: 0, item: null };
			world.shifts.set(slot, shift);
		}
		return shift;
	}

	/**
	 * Called after every change to the layout: remembers where each slot sits and lets the ones that
	 * moved (or are new) slide from where they were. `origin` is the slot that caused the change.
	 */
	function reflowAnimations(origin: HTMLLIElement | null, entering: Set<HTMLLIElement> | null) {
		if (!root) return;
		const m = measure();
		const tops = new Map<HTMLLIElement, number>();
		const still = reduced();
		const active = world.held?.slot ?? null;
		const slotList = sorted.map((item) => slots.get(item.id));
		const from = origin ? slotList.indexOf(origin) : -1;
		let born = 0;
		sorted.forEach((item, index) => {
			const slot = slotList[index];
			if (!slot) return;
			const top = positionOf(slot, m).y - (world.shifts.get(slot)?.y ?? 0);
			const previous = world.tops.get(slot);
			tops.set(slot, top);
			if (slot === active || still) return;

			const fresh = entering?.has(slot) || (previous === undefined && world.tops.size > 0);
			if (fresh) {
				const shift = shiftOf(slot);
				const el = rows.get(item.id) ?? null;
				shift.y = -enterRise;
				shift.v = 0;
				shift.target = 0;
				shift.delay = born * 0.05;
				shift.item = el;
				born += 1;
				if (el) el.style.opacity = '0';
				slot.style.transform = `translateY(${shift.y}px)`;
				return;
			}
			if (previous === undefined) return;
			const delta = previous - top;
			if (Math.abs(delta) < 0.5) return;
			const shift = shiftOf(slot);
			shift.y += delta;
			if (from >= 0) shift.delay = Math.max(0, from - 1 - index) * cascade;
			slot.style.transform = `translateY(${shift.y}px)`;
		});
		world.tops = tops;
		wake();
	}

	function relayout(change: () => void, origin?: HTMLLIElement | null, entering?: Set<HTMLLIElement>) {
		change();
		reflowAnimations(origin ?? null, entering ?? null);
	}

	/** The id order with `key` moved to `index` among the live rows. */
	function arrange(key: Key, index: number) {
		const ids = sorted.map((item) => item.id).filter((id) => id !== key);
		const live = ids.filter(isLive);
		let anchor = 0;
		if (index < live.length) anchor = ids.indexOf(live[index]);
		else if (live.length) anchor = ids.indexOf(live[live.length - 1]) + 1;
		ids.splice(anchor, 0, key);
		return ids;
	}

	/** Apply a new order at once, so the DOM can be measured straight after. */
	function reorder(ids: Key[]) {
		if (ids.every((id, i) => id === sorted[i]?.id)) return false;
		flushSync(() => {
			order = ids;
		});
		return true;
	}

	function revive(keys: Key[], index?: number) {
		if (world.held) {
			after(300, () => revive(keys, index));
			return;
		}
		const entering = new Set<HTMLLIElement>();
		relayout(
			() => {
				if (index !== undefined && keys.length === 1) reorder(arrange(keys[0], index));
				for (const key of keys) {
					const slot = slots.get(key);
					const el = rows.get(key);
					if (!slot || slot.dataset.gone === undefined) continue;
					delete slot.dataset.gone;
					slot.style.height = '';
					slot.style.marginBottom = '';
					if (el) {
						el.style.visibility = '';
						el.style.transform = '';
						delete el.dataset.state;
					}
					entering.add(slot);
				}
			},
			null,
			entering
		);
	}

	function consume(feed: Feed) {
		feed.consumed = true;
		feed.el.style.visibility = 'hidden';
		delete feed.slot.dataset.active;
		world.shifts.forEach((shift) => (shift.target = 0));
		relayout(() => {
			feed.slot.dataset.gone = '';
			feed.slot.style.height = '0px';
			feed.slot.style.marginBottom = '0px';
		}, feed.slot);
		onShred?.(feed.item as T);
		if (loopAfterDelete) {
			after(700, () => revive([feed.key], Math.floor(Math.random() * (liveKeys().length + 1))));
		} else if (loop && liveKeys().length === 0) {
			after(900, () => revive(goneKeys()));
		}
	}

	/** Reduced motion: no strips, the row is simply gone. */
	function removeNow(key: Key, item: ShredderItem, el: HTMLDivElement, slot: HTMLLIElement) {
		consume({
			key,
			item,
			el,
			slot,
			width: 0,
			height: 0,
			x: 0,
			y: 0,
			toX: 0,
			tilt: 0,
			lift: 1,
			speed: 0,
			age: 0,
			texture: null,
			textureScale: 1,
			consumed: false,
			attached: 0
		});
		wake();
	}

	/** The row reached the slit: turn it into a feed and cut it into strips. */
	function bitten(held: Held, m: Metrics) {
		world.held = null;
		world.shifts.forEach((shift) => (shift.target = 0));
		if (reduced()) {
			removeNow(held.key, held.item, held.el, held.slot);
			return;
		}
		const over = held.y + held.height - m.lip;
		const y = over > bite * 1.5 ? m.lip + bite * 1.5 - held.height : held.y;
		const low = inset - slitFlare;
		const high = m.width - inset + slitFlare - held.width;
		const count = Math.max(1, Math.round(held.width / Math.max(4, stripWidth)));
		const columnWidth = Math.floor(held.width / count);
		const feed: Feed = {
			key: held.key,
			item: held.item,
			el: held.el,
			slot: held.slot,
			width: held.width,
			height: held.height,
			x: held.x,
			y,
			toX: clamp(held.x, Math.min(low, high), Math.max(low, high)),
			tilt: held.tilt,
			lift: held.lift,
			speed: feedSpeed * tugBoost,
			age: 0,
			texture: null,
			textureScale: 1,
			consumed: false,
			attached: count
		};
		// the strips wait for the snapshot, or for a flat colour if it is late or fails
		let ready = false;
		const useTexture = ({ canvas: texture, scale }: Texture) => {
			if (ready) return;
			ready = true;
			feed.texture = texture;
			feed.textureScale = scale;
			wake();
		};
		const fallback = () => useTexture(flatTexture(held.width, held.height, held.fill));
		held.snapshot.then(useTexture, fallback);
		after(400, fallback);
		held.el.dataset.state = 'feed';
		world.feeds.push(feed);
		for (let i = 0; i < count; i += 1) {
			world.strips.push({
				feed,
				offset: i * columnWidth,
				width: i === count - 1 ? held.width - columnWidth * (count - 1) : columnWidth,
				height: held.height,
				phase: 'attached',
				curl: coin() * between(0.35, 0.9) * deg * curl,
				ripple: between(1.5, 4) * deg * curl,
				ripplePitch: (Math.PI * 2) / between(34, 60),
				ripplePhase: between(0, Math.PI * 2),
				seedA: Math.random(),
				seedB: Math.random(),
				fall: 0,
				splay: 0,
				core: 1,
				rest: 0,
				alpha: 1,
				angle: 0,
				x: 0,
				y: 0,
				vx: 0,
				vy: 0,
				hang: 0,
				points: []
			});
		}
	}

	function placeHeld(held: Held, slotAt: { x: number; y: number }) {
		held.el.style.transform = `translate(${held.x - slotAt.x}px, ${held.y - slotAt.y}px) rotate(${held.tilt}deg) scale(${held.lift})`;
	}

	/** Work out where a dragged row would drop and make room for it. */
	function aim(held: Held, m: Metrics) {
		const others: { slot: HTMLLIElement; middle: number }[] = [];
		for (const item of sorted) {
			if (item.id === held.key) continue;
			const slot = slots.get(item.id);
			if (!slot || slot.dataset.gone !== undefined) continue;
			const top = world.tops.get(slot);
			if (top === undefined) continue;
			others.push({ slot, middle: top + slot.offsetHeight / 2 });
		}
		let index = -1;
		if (held.moved && held.y + held.height < m.lip - 8) {
			const centre = held.y + held.height / 2;
			let above = others.filter((other) => other.middle < centre).length;
			if (held.at >= 0 && above !== held.at) {
				// stay put until the row is clearly past the neighbour, so it does not flicker
				const edge = others[above > held.at ? above - 1 : above];
				if (edge && Math.abs(edge.middle - centre) < hysteresis) above = held.at;
			}
			index = above;
		}
		if (index === held.at) return;
		held.at = index;
		others.forEach((other, k) => {
			shiftOf(other.slot).target = index >= 0 && k < index ? -(held.height + gap) : 0;
		});
	}

	function drop(held: Held) {
		const live = liveKeys().filter((key) => key !== held.key);
		const index = clamp(held.at >= 0 ? held.at : held.from, 0, live.length);
		world.shifts.forEach((shift) => (shift.target = 0));
		let changed = false;
		relayout(() => {
			changed = reorder(arrange(held.key, index));
			held.slot.style.height = `${held.height}px`;
			held.slot.style.marginBottom = '';
		});
		held.phase = 'return';
		if (changed) onReorder?.(sorted);
	}

	function stepHeld(held: Held, dt: number, m: Metrics) {
		if (!held.el.isConnected) {
			world.held = null;
			return;
		}
		const slotAt = positionOf(held.slot, m);
		const ceiling = m.lip + bite - held.height;
		if (held.phase === 'drag') {
			held.toX = held.pointerX - held.offsetX;
			held.toY = Math.min(held.pointerY - held.offsetY, ceiling);
			if (!held.moved && Math.hypot(held.pointerX - held.startX, held.pointerY - held.startY) > 6) {
				held.moved = true;
			}
			aim(held, m);
		} else if (held.phase === 'carry') {
			held.toX = (m.width - held.width) / 2;
			held.toY = ceiling;
		} else {
			held.toX = slotAt.x;
			held.toY = slotAt.y;
		}
		const omega = held.phase === 'drag' ? followRate : settleRate;
		[held.x, held.vx] = spring(held.x, held.vx, held.toX, dt, omega);
		[held.y, held.vy] = spring(held.y, held.vy, held.toY, dt, omega);
		const lean = held.phase === 'drag' ? clamp(held.vx * 0.012, -dragTilt, dragTilt) : 0;
		held.tilt = approach(held.tilt, lean, dt, 0.09);
		held.lift = approach(held.lift, held.phase === 'return' ? 1 : lift, dt, 0.12);

		const over = held.y + held.height - m.lip;
		const bites = held.phase === 'carry' || (held.phase === 'drag' && autoFeed);
		if (bites && over >= bite - 0.5) {
			bitten(held, m);
			return;
		}
		placeHeld(held, slotAt);
		const settled =
			Math.abs(held.x - held.toX) < 0.2 &&
			Math.abs(held.y - held.toY) < 0.2 &&
			Math.abs(held.vy) < 2 &&
			Math.abs(held.vx) < 2;
		if (held.phase === 'return' && settled && Math.abs(held.lift - 1) < 0.002 && Math.abs(held.tilt) < 0.05) {
			held.el.style.transform = '';
			delete held.el.dataset.state;
			delete held.slot.dataset.active;
			held.slot.style.height = '';
			world.held = null;
		}
	}

	/** Pull the feeding rows through the slit; true while one is still being pulled in. */
	function stepFeeds(dt: number, m: Metrics) {
		let pulling = false;
		for (let i = world.feeds.length - 1; i >= 0; i -= 1) {
			const feed = world.feeds[i];
			if (feed.consumed) {
				feed.y += feed.speed * dt;
				if (feed.attached === 0) world.feeds.splice(i, 1);
				continue;
			}
			if (!feed.el.isConnected) {
				world.feeds.splice(i, 1);
				continue;
			}
			pulling = true;
			const slotAt = positionOf(feed.slot, m);
			if (feed.texture) {
				feed.age += dt;
				feed.speed = feedSpeed * (1 + (tugBoost - 1) * Math.exp(-feed.age / tugDecay));
				feed.y += feed.speed * dt;
			}
			feed.x = approach(feed.x, feed.toX, dt, 0.1);
			feed.tilt = approach(feed.tilt, 0, dt, 0.08);
			feed.lift = approach(feed.lift, 1, dt, 0.1);
			if (feed.y >= m.lip) {
				consume(feed);
			} else {
				const jitter = Math.sin(world.clock * 150) * 0.5;
				feed.el.style.transform = `translate(${feed.x - slotAt.x + jitter}px, ${feed.y - slotAt.y}px) rotate(${feed.tilt}deg) scale(${feed.lift})`;
			}
		}
		return pulling;
	}

	/** Spring the slots that are sliding to their new places; true while any is still moving. */
	function stepShifts(dt: number) {
		let moving = false;
		world.shifts.forEach((shift, slot) => {
			if (!slot.isConnected) {
				world.shifts.delete(slot);
				return;
			}
			if (shift.delay > 0) {
				shift.delay -= dt;
				moving = true;
				return;
			}
			if (shift.item) {
				const row = shift.item;
				row.style.transition = 'opacity 280ms ease';
				row.style.opacity = '';
				after(320, () => (row.style.transition = ''));
				shift.item = null;
			}
			// sub-steps keep the stiff spring stable on long frames
			const steps = Math.ceil(dt * 240);
			const h = dt / steps;
			for (let k = 0; k < steps; k += 1) {
				shift.v += (-stackStiffness * (shift.y - shift.target) - stackDamping * shift.v) * h;
				shift.y += shift.v * h;
			}
			if (Math.abs(shift.y - shift.target) < 0.15 && Math.abs(shift.v) < 4) {
				shift.y = shift.target;
				shift.v = 0;
				if (shift.target === 0) {
					slot.style.transform = '';
					world.shifts.delete(slot);
				} else {
					slot.style.transform = `translateY(${shift.y}px)`;
				}
			} else {
				slot.style.transform = `translateY(${shift.y}px)`;
				moving = true;
			}
		});
		return moving;
	}

	/** Move, shape and draw every strip; true while any is still on screen. */
	function stepStrips(dt: number, m: Metrics) {
		const context = canvas!.getContext('2d');
		if (context && world.strips.length) {
			context.setTransform(1, 0, 0, 1, 0, 0);
			context.clearRect(0, 0, canvas!.width, canvas!.height);
		}
		let moving = false;
		for (let i = world.strips.length - 1; i >= 0; i -= 1) {
			const strip = world.strips[i];
			const feed = strip.feed;
			let length = strip.height;
			if (strip.phase === 'attached') {
				const top = feed.y - m.exit;
				strip.hang = top + strip.height;
				if (strip.hang <= 0) {
					moving = true;
					continue;
				}
				strip.x = feed.x + strip.offset + strip.width / 2;
				strip.angle = Math.sin(world.clock * 6 + strip.ripplePhase) * 0.03 * smoothstep(strip.hang / 40);
				if (top >= 0) {
					// the strip has cleared the slit: let it go
					strip.phase = 'free';
					strip.y = top;
					strip.vy = feed.speed;
					strip.vx = between(-20, 20);
					strip.fall = 150 + strip.seedA * 230;
					strip.splay = (strip.seedA - 0.5) * 320;
					strip.rest = coin() * between(0.15, 0.6);
					feed.attached -= 1;
				} else {
					strip.y = 0;
					length = strip.hang;
				}
			}
			if (strip.phase === 'free') {
				const tear = Math.pow(clamp(meanY(strip.points) / fallHeight, 0, 1), 1.2);
				const breath = 0.85 + 0.15 * Math.sin(world.clock * (1 + strip.seedB * 2) + strip.seedA * 6.2832);
				strip.vy = approach(strip.vy, strip.fall * breath, dt, 0.25);
				strip.vx = approach(strip.vx, strip.splay * tear + (strip.x - m.width / 2) * 0.25, dt, 0.4);
				strip.x += strip.vx * dt;
				strip.y += strip.vy * dt;
				strip.angle = approach(strip.angle, strip.rest, dt, 0.5);
				strip.core = 1 - smoothstep(tear / 0.85) * (0.8 - strip.seedA * 0.16);
				layOut(strip, strip.height, world.clock, tear);
				strip.alpha = 1 - smoothstep((tear - 0.6) / 0.4);
				if (strip.alpha <= 0.01 || strip.points[1] > fallHeight) {
					world.strips.splice(i, 1);
					continue;
				}
			} else {
				strip.core = 1;
				layOut(strip, length, world.clock, 0);
				strip.alpha = 1;
			}
			if (context) drawStrip(context, strip, length, world.dpr);
			moving = true;
		}
		return moving;
	}

	function tick(now: number) {
		if (!root || !canvas) {
			world.frame = 0;
			return;
		}
		const dt = clamp((now - world.last) / 1000, 0, 0.05);
		world.last = now;
		world.clock += dt;
		const m = measure();
		if (world.held) stepHeld(world.held, dt, m);
		const pulling = stepFeeds(dt, m);
		let moving = stepShifts(dt);
		moving = stepStrips(dt, m) || moving;
		if (slit) {
			slit.style.transform = pulling
				? `translate(${Math.sin(world.clock * 140) * 0.5}px, ${Math.cos(world.clock * 97) * 0.35}px)`
				: '';
		}
		world.frame = world.held || world.feeds.length || moving ? requestAnimationFrame(step) : 0;
	}

	function step(now: number) {
		try {
			tick(now);
		} catch (error) {
			// a failed frame must not leave the loop marked as running
			world.frame = 0;
			throw error;
		}
	}

	/** Pick a row up: with the pointer (`drag`) or from the keyboard (`carry`). */
	function pickUp(item: T, phase: Held['phase'], event: PointerEvent | null) {
		const key = item.id;
		const el = rows.get(key);
		const slot = slots.get(key);
		if (disabled || world.held || !el || !slot || slot.dataset.gone !== undefined) return;
		if (world.feeds.some((feed) => feed.key === key)) return;
		const m = measure();
		const slotAt = positionOf(slot, m);
		const width = slot.offsetWidth;
		const rowHeight = slot.offsetHeight;
		const pointer = event ? pointerIn(event, m) : slotAt;
		const face = (el.firstElementChild as HTMLElement | null) ?? el;
		const fill = getComputedStyle(face).backgroundColor;
		let snapshot: Promise<Texture>;
		try {
			snapshot = snapshotOf(el, width, rowHeight);
		} catch {
			snapshot = Promise.reject(new Error('snapshot'));
		}
		snapshot.catch(() => {});
		const held: Held = {
			key,
			item,
			el,
			slot,
			width,
			height: rowHeight,
			x: slotAt.x,
			y: slotAt.y,
			toX: slotAt.x,
			toY: slotAt.y,
			vx: 0,
			vy: 0,
			tilt: 0,
			lift: 1,
			offsetX: pointer.x - slotAt.x,
			offsetY: pointer.y - slotAt.y,
			pointerX: pointer.x,
			pointerY: pointer.y,
			startX: pointer.x,
			startY: pointer.y,
			moved: false,
			from: liveKeys().indexOf(key),
			at: -1,
			phase,
			pointerId: event ? event.pointerId : null,
			snapshot,
			fill: fill === 'rgba(0, 0, 0, 0)' || fill === 'transparent' ? 'rgba(127, 127, 127, 0.35)' : fill
		};
		world.held = held;
		world.shifts.delete(slot);
		slot.style.transform = '';
		// the row leaves the flow; its neighbours close the gap
		relayout(() => {
			slot.dataset.active = '';
			el.dataset.state = 'drag';
			slot.style.height = '0px';
			slot.style.marginBottom = '0px';
		}, slot);
		placeHeld(held, positionOf(slot, m));
		wake();
	}

	function press(event: PointerEvent, item: T) {
		if (event.button !== 0) return;
		try {
			(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		} catch {
			// synthetic events have no active pointer to capture
		}
		pickUp(item, 'drag', event);
	}

	function move(event: PointerEvent) {
		const held = world.held;
		if (!held || held.pointerId !== event.pointerId) return;
		const point = pointerIn(event, measure());
		held.pointerX = point.x;
		held.pointerY = point.y;
	}

	function release(event: PointerEvent) {
		const held = world.held;
		if (!held || held.pointerId !== event.pointerId) return;
		held.pointerId = null;
		const target = event.currentTarget as HTMLElement;
		if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
		const m = measure();
		if (held.y + held.height > m.lip + 0.5) bitten(held, m);
		else drop(held);
		wake();
	}

	function keydown(event: KeyboardEvent, item: T) {
		if (event.key !== 'Delete' && event.key !== 'Backspace') return;
		event.preventDefault();
		if (event.repeat) return;
		if (!reduced()) return pickUp(item, 'carry', null);
		const el = rows.get(item.id);
		const slot = slots.get(item.id);
		if (disabled || !el || !slot || slot.dataset.gone !== undefined) return;
		if (world.feeds.some((feed) => feed.key === item.id)) return;
		removeNow(item.id, item, el, slot);
	}

	// each slot and row registers itself by id, and leaves again when it is removed
	const trackSlot = (key: Key) => (node: HTMLLIElement) => {
		slots.set(key, node);
		return () => {
			if (slots.get(key) === node) slots.delete(key);
		};
	};
	const trackRow = (key: Key) => (node: HTMLDivElement) => {
		rows.set(key, node);
		return () => {
			if (rows.get(key) === node) rows.delete(key);
		};
	};

	// the layout changed: let the slots slide to their new places
	$effect(() => {
		void [sorted, width, height, inset, gap, slitHeight, fallHeight];
		untrack(() => reflowAnimations(null, null));
	});

	// keep the canvas as wide as the rows and as tall as the fall zone, at the screen's pixel density
	$effect(() => {
		void fallHeight;
		const surface = canvas;
		const frame = root;
		if (!surface || !frame) return;
		const fit = () => {
			const dpr = Math.min(3, devicePixelRatio || 1);
			const cssWidth = frame.offsetWidth + canvasBleed * 2;
			if (cssWidth === world.canvasWidth && fallHeight === world.canvasHeight && dpr === world.dpr) return;
			if (world.canvasWidth) world.tops = new Map();
			world.canvasWidth = cssWidth;
			world.canvasHeight = fallHeight;
			world.dpr = dpr;
			surface.width = Math.ceil(cssWidth * dpr);
			surface.height = Math.ceil(fallHeight * dpr);
		};
		const observer = new ResizeObserver(fit);
		observer.observe(frame);
		fit();
		return () => observer.disconnect();
	});

	// inline the row images early, so a snapshot taken on pickup is instant
	$effect(() => {
		void items;
		const timer = setTimeout(() => {
			rows.forEach((el) => {
				el.querySelectorAll('img').forEach((image) => {
					toDataUrl(image.currentSrc || image.src).catch(() => {});
				});
			});
		}, 300);
		return () => clearTimeout(timer);
	});

	// demo mode: keep feeding the bottom row, then bring them all back
	$effect(() => {
		if (!autoAnimate) return;
		let alive = true;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const wait = (ms: number) =>
			new Promise((resolve) => {
				timer = setTimeout(resolve, ms);
			});
		const idle = () =>
			!world.held && world.feeds.length === 0 && world.strips.length === 0 && world.shifts.size === 0;
		(async () => {
			await wait(900);
			while (alive) {
				while (alive && !idle()) await wait(120);
				if (!alive) break;
				const item = [...sorted].reverse().find((candidate) => isLive(candidate.id));
				if (!item) {
					await wait(1100);
					if (!alive) break;
					revive(goneKeys());
					await wait(1200);
					continue;
				}
				if (!disabled) pickUp(item, 'carry', null);
				await wait(700);
			}
		})();
		return () => {
			alive = false;
			clearTimeout(timer);
		};
	});

	$effect(() => () => {
		cancelAnimationFrame(world.frame);
		world.frame = 0;
		world.timers.forEach((id) => clearTimeout(id));
		world.timers.clear();
	});
</script>

<div
	bind:this={root}
	class={['shredder', className]}
	data-disabled={disabled || undefined}
	style:--sh-width="{width}px"
	style:--sh-height="{height}px"
	style:--sh-inset="{inset}px"
	style:--sh-gap="{gap}px"
	style:--sh-slit-height="{slitHeight}px"
	style:--sh-fall="{fallHeight}px"
	style:--sh-slit-inset="{Math.max(0, inset - slitFlare)}px"
	style:--sh-bleed="{canvasBleed}px"
	style:--sh-slit={slitColor}
	style:--sh-ink={color}
>
	<ul class="rows">
		{#each sorted as item, index (item.id)}
			<li class="slot" {@attach trackSlot(item.id)}>
				<div
					class="row"
					role="button"
					tabindex={disabled ? -1 : 0}
					aria-disabled={disabled || undefined}
					aria-keyshortcuts="Delete"
					{@attach trackRow(item.id)}
					onpointerdown={(event) => press(event, item)}
					onpointermove={move}
					onpointerup={release}
					onpointercancel={release}
					onlostpointercapture={release}
					onkeydown={(event) => keydown(event, item)}
					ondragstart={(event) => event.preventDefault()}
				>
					{@render renderItem(item, index)}
				</div>
			</li>
		{/each}
	</ul>
	<div bind:this={slit} class="slit" aria-hidden="true"></div>
	<div class="fall" aria-hidden="true">
		<canvas bind:this={canvas}></canvas>
	</div>
</div>

<style>
	.shredder {
		position: relative;
		width: min(var(--sh-width), 100%);
		height: var(--sh-height);
		color: var(--sh-ink);
		font-family: var(--nu-font-sans, inherit);
		-webkit-tap-highlight-color: transparent;
		-webkit-touch-callout: none;
	}
	.shredder[data-disabled] {
		opacity: 0.6;
	}
	.rows {
		position: absolute;
		right: 0;
		bottom: calc(var(--sh-fall) + var(--sh-slit-height));
		left: 0;
		z-index: 1;
		margin: 0;
		padding: 0 var(--sh-inset);
		list-style: none;
		/* rows may rise above the box, but never show below the slit */
		clip-path: inset(-9999px -9999px 0 -9999px);
	}
	.slot {
		position: relative;
		margin-bottom: var(--sh-gap);
	}
	/* the sim sets these attributes by hand on the slot and the row */
	.slot:global([data-active]) {
		z-index: 2;
	}
	.slot:global([data-gone]) {
		pointer-events: none;
	}
	.row {
		position: relative;
		transform-origin: center;
		outline: none;
		cursor: grab;
		user-select: none;
		-webkit-user-select: none;
		touch-action: none;
	}
	.row:focus-visible {
		outline: 2px solid var(--nu-brand-500, #19b378);
		outline-offset: 2px;
	}
	.shredder[data-disabled] .row {
		cursor: default;
	}
	.slot:global([data-active]) > .row {
		position: absolute;
		top: 0;
		right: 0;
		left: 0;
		filter: drop-shadow(0 0 0 rgba(0, 0, 0, 0));
		transition: filter 240ms ease;
		will-change: transform, filter;
	}
	.slot > .row:global([data-state='drag']) {
		cursor: grabbing;
		filter: drop-shadow(0 14px 22px rgba(0, 0, 0, 0.22)) !important;
	}
	.slot > .row:global([data-state='feed']) {
		cursor: default;
		pointer-events: none;
	}
	.slit {
		position: absolute;
		right: var(--sh-slit-inset);
		bottom: var(--sh-fall);
		left: var(--sh-slit-inset);
		z-index: 3;
		height: var(--sh-slit-height);
		border-radius: 999px;
		background: var(--sh-slit);
		will-change: transform;
	}
	.fall {
		position: absolute;
		right: 0;
		bottom: 0;
		left: 0;
		z-index: 2;
		height: var(--sh-fall);
		pointer-events: none;
	}
	canvas {
		position: absolute;
		top: 0;
		left: calc(-1 * var(--sh-bleed));
		display: block;
		width: calc(100% + var(--sh-bleed) * 2);
		height: 100%;
	}
	@media (prefers-reduced-motion: reduce) {
		.slot:global([data-active]) > .row {
			transition: none;
		}
	}
</style>
