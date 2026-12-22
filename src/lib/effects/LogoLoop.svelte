<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type LogoItem =
		| {
				node: Snippet;
				href?: string;
				title?: string;
				ariaLabel?: string;
				hoverColor?: string;
		  }
		| {
				src: string;
				alt?: string;
				href?: string;
				title?: string;
				srcSet?: string;
				sizes?: string;
				width?: number;
				height?: number;
				hoverColor?: string;
		  };

	interface Options {
		speed: number;
		/** 1 when the logos travel left or up. */
		sign: number;
		/** Speed while hovered; undefined keeps full speed. */
		hoverSpeed: number | undefined;
		vertical: boolean;
		layout: string;
		bend: number;
		focus: number;
		magnify: number;
		tiltX: number;
		tiltY: number;
		step: boolean;
		draggable: boolean;
		scrollBoost: number;
		intro: boolean;
		scaleOnHover: boolean;
		labels: string;
		links: boolean;
	}

	/** How many copies of the list to render, and which one is the real (focusable, announced) one. */
	interface Tiling {
		copies: number;
		primary: number;
	}

	interface Slot {
		el: HTMLElement;
		copy: number;
		content: HTMLElement | null;
		tip: HTMLElement | null;
		/** Middle, size and cross size along the track, measured at rest. */
		center: number;
		size: number;
		cross: number;
		/** Last values written, so unchanged styles are not touched. */
		written: Record<'transform' | 'opacity' | 'visibility' | 'zIndex' | 'scale' | 'lift', string>;
	}

	/** Everything the current layout needs to place a logo; u is the distance along the track from its middle. */
	interface Path {
		mode: string;
		shift: number;
		uMin: number;
		uMax: number;
		lead: number;
		focus: number;
		focusSigma: number;
		magnify: number;
		magnifySigma: number;
		amplitude: number;
		waveNumber: number;
		radius: number;
		sign: number;
		limit: number;
		circumference: number;
		tilt: number;
		depth: number;
		frontScale: number;
		tilted: boolean;
		tiltX: number;
		tiltY: number;
		matrix: number[];
		perspective: number;
	}

	interface Drag {
		id: number;
		x: number;
		y: number;
		active: boolean;
		samples: [number, number][];
		scale: number;
		anchor: number;
		offset: number;
	}

	interface Tween {
		from: number;
		delta: number;
		t: number;
		duration: number;
	}

	const smoothTau = 0.25;
	const glideTau = 0.8;
	const dragThreshold = 6;
	const maxFling = 4000;
	const introTime = 0.7;
	const introStagger = 0.45;
	const halfSqrtPi = Math.sqrt(Math.PI) / 2;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
	const easeOut = (t: number) => 1 - (1 - t) ** 3;
	const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

	/** Abramowitz-Stegun erf; integrates the gaussian lens so logos make room instead of overlapping. */
	function erf(x: number) {
		const a = Math.abs(x);
		const t = 1 / (1 + 0.3275911 * a);
		const y =
			1 -
			((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
				t *
				Math.exp(-a * a);
		return x < 0 ? -y : y;
	}

	/** A transparent-to-black mask with smooth ends, so the fade works on any background. */
	function fadeMask(size: number, vertical: boolean) {
		const span = clamp(size, 0, 0.5) * 100;
		if (span <= 0) return undefined;
		const stop = (i: number, at: number) => `rgba(0,0,0,${smootherstep(i / 12).toFixed(4)}) ${at.toFixed(3)}%`;
		const stops: string[] = [];
		for (let i = 0; i <= 12; i++) stops.push(stop(i, (span * i) / 12));
		for (let i = 12; i >= 0; i--) stops.push(stop(i, 100 - (span * i) / 12));
		return `linear-gradient(${vertical ? 'to bottom' : 'to right'}, ${stops.join(', ')})`;
	}

	/** rotateX(degX) rotateY(degY) as a row-major 3x3 matrix. */
	function rotation(degX: number, degY: number): number[] {
		const a = (degX * Math.PI) / 180;
		const b = (degY * Math.PI) / 180;
		const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
		return [cb, 0, sb, sa * sb, ca, -sa * cb, -ca * sb, sa, ca * cb];
	}

	/** Screen point back onto the tilted track plane; null when it misses. */
	function unproject(m: number[], depth: number, sx: number, sy: number): [number, number] | null {
		const den = m[8] * depth - m[2] * sx - m[5] * sy;
		if (den <= 1e-6) return null;
		const t = (m[8] * depth) / den;
		if (t <= 0) return null;
		const [qx, qy, qz] = [t * sx, t * sy, depth * (1 - t)];
		return [m[0] * qx + m[3] * qy + m[6] * qz, m[1] * qx + m[4] * qy + m[7] * qz];
	}

	function project(m: number[], depth: number, px: number, py: number): [number, number] {
		const k = depth / (depth - (m[6] * px + m[7] * py));
		return [(m[0] * px + m[1] * py) * k, (m[3] * px + m[4] * py) * k];
	}

	/** The marquee engine: it measures the copies, moves the track and, for curved or lensed layouts, every logo. */
	function createLoop(
		root: HTMLDivElement,
		track: HTMLDivElement,
		read: () => Options,
		onTiling: (tiling: Tiling) => void
	) {
		const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
		const run = {
			offset: 0,
			velocity: 0,
			period: 0,
			length: 0,
			box: [0, 0],
			slots: [] as Slot[],
			snaps: [] as number[],
			pitch: 0,
			crossMax: 0,
			sizeMax: 0,
			tipMax: 0,
			path: null as Path | null,
			tiling: { copies: 3, primary: 1 } as Tiling,
			hovered: false,
			focused: false,
			pointer: null as [number, number] | null,
			pointerInside: false,
			lens: 0,
			lensAt: 0,
			lensReady: false,
			drag: null as Drag | null,
			glide: false,
			suppressUntil: 0,
			pressedAt: -1e9,
			move: null as Tween | null,
			hold: 0,
			seek: null as Tween | null,
			scrollVelocity: 0,
			scrollY,
			scrollT: 0,
			visible: false,
			introStart: -1,
			introDone: !read().intro,
			itemMode: false,
			active: null as Slot | null,
			frame: 0,
			last: 0,
			reduced: motionQuery.matches,
			destroyed: false
		};

		const collect = () => {
			run.slots = [...track.children].flatMap((list, copy) =>
				[...list.children].map((el) => ({
					el: el as HTMLElement,
					copy,
					content: (el.children[0] as HTMLElement) ?? null,
					tip: (el.children[1] as HTMLElement) ?? null,
					center: 0,
					size: 0,
					cross: 0,
					written: { transform: '', opacity: '', visibility: '', zIndex: '', scale: '', lift: '' }
				}))
			);
			run.active = null;
		};

		const resetSlots = () => {
			for (const slot of run.slots) {
				Object.assign(slot.el.style, { transform: '', opacity: '', visibility: '', zIndex: '' });
				if (slot.content) slot.content.style.transform = '';
				if (slot.tip) slot.tip.style.transform = '';
				for (const key in slot.written) slot.written[key as keyof Slot['written']] = '';
			}
		};

		/** Works out the path for the layout, the padding it needs, and how many copies cover it. */
		const shape = () => {
			const o = read();
			const L = run.length;
			const P = run.period;
			const hc = run.crossMax;
			const w = run.sizeMax;
			const bend = clamp(o.bend, -1, 1);
			const path: Path = {
				mode: o.layout,
				shift: 0,
				uMin: -L / 2 - w,
				uMax: L / 2 + w,
				lead: 0,
				focus: clamp(o.focus, 0, 1) * 0.9,
				focusSigma: Math.max(40, L * 0.18),
				magnify: clamp(o.magnify, 0, 1),
				magnifySigma: Math.max(hc * 1.4, run.pitch * 1.1),
				amplitude: 0,
				waveNumber: 0,
				radius: 0,
				sign: 1,
				limit: 0,
				circumference: 0,
				tilt: 0,
				depth: 0,
				frontScale: 1,
				tilted: false,
				tiltX: 0,
				tiltY: 0,
				matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1],
				perspective: 0
			};
			let pad = o.scaleOnHover ? hc * 0.1 : 0;
			const lens = (1 + path.focus) * (1 + path.magnify) - 1;
			if (path.mode === 'wave') {
				path.amplitude = bend * (hc * 0.6 + L * 0.035);
				path.waveNumber = (2 * Math.PI) / Math.max(1, L / 1.25);
				pad += Math.abs(path.amplitude) + (lens * hc) / 2 + hc * 0.08;
			} else if (path.mode === 'arc' && Math.abs(bend) > 0.005) {
				const edge = Math.abs(bend) * (Math.PI / 4);
				const R = L / 2 / Math.sin(edge);
				const sag = R * (1 - Math.cos(edge));
				const reach = R * Math.min(Math.PI / 2, Math.asin(Math.min(1, (L / 2 + w) / R))) + w;
				Object.assign(path, {
					radius: R,
					sign: Math.sign(bend),
					shift: sag / 2,
					limit: Math.PI * 0.6,
					uMin: -reach,
					uMax: reach
				});
				pad += sag / 2 + (w / 2) * Math.sin(edge) + (lens * hc) / 2;
			} else if (path.mode === 'orbit') {
				const R = Math.max(40, L * 0.43 - w * 0.2);
				// a whole number of periods round the ring, so it closes without a seam
				const turns = Math.max(1, Math.round((2 * Math.PI * R) / P));
				const tilt = Math.sign(bend) * Math.atan2(Math.abs(bend) * Math.max(hc * 2, R * 0.36), R);
				const depth = R * 5;
				const front = depth / (depth - R * Math.cos(tilt));
				const back = depth / (depth + R * Math.cos(tilt));
				const yFront = R * Math.sin(tilt) * front;
				const yBack = -R * Math.sin(tilt) * back;
				const grow = (1 + lens) * (o.scaleOnHover ? 1.2 : 1);
				const lo = Math.min(yFront - (hc * front * grow) / 2, yBack - (hc * back) / 2);
				const hi = Math.max(yFront + (hc * front * grow) / 2, yBack + (hc * back) / 2);
				Object.assign(path, {
					radius: R,
					circumference: turns * P,
					tilt,
					depth,
					frontScale: front,
					shift: (lo + hi) / 2,
					uMin: (-turns * P) / 2,
					uMax: (turns * P) / 2
				});
				pad = Math.max(0, (hi - lo) / 2 - hc / 2);
			} else {
				pad += (lens * hc) / 2;
			}
			if (o.labels === 'hover') pad += o.vertical ? run.tipMax : hc * 0.2 + Math.max(11, hc * 0.26) * 1.3;

			const tiltX = clamp(o.tiltX, -60, 60);
			const tiltY = clamp(o.tiltY, -60, 60);
			if (Math.abs(tiltX) > 0.01 || Math.abs(tiltY) > 0.01) {
				Object.assign(path, {
					tilted: true,
					tiltX,
					tiltY,
					matrix: rotation(tiltX, tiltY),
					perspective: Math.max(L, 480) * 1.3
				});
				const edge = L / 2 + w;
				// how far along the flat track the tilted ends reach on screen
				const along = (s: number) => {
					const p = o.vertical
						? unproject(path.matrix, path.perspective, 0, s)
						: unproject(path.matrix, path.perspective, s, 0);
					if (!p) return Math.sign(s) * L * 4;
					return clamp(o.vertical ? p[1] : p[0], -L * 4, L * 4);
				};
				const a = along(-edge);
				const b = along(edge);
				path.uMin = Math.min(path.uMin, a, b) - w;
				path.uMax = Math.max(path.uMax, a, b) + w;
				const band = hc / 2 + pad;
				let reach = band;
				for (const u of [a, b, 0]) {
					for (const v of [-band, band]) {
						const q = o.vertical
							? project(path.matrix, path.perspective, v, u)
							: project(path.matrix, path.perspective, u, v);
						reach = Math.max(reach, Math.abs(o.vertical ? q[0] : q[1]));
					}
				}
				pad = reach - hc / 2;
			}

			// links need spare copies so a tabbed-to logo can be scrolled into view
			const extra = o.links ? 2 : 0;
			path.lead = (Math.max(0, Math.ceil((-path.uMin - L / 2) / P)) + extra) * P;
			const copies = Math.max(2, Math.ceil((path.uMax + L / 2 + path.lead) / P) + 2 + (extra ? 1 : 0));
			const primary = Math.min(copies - 1, Math.floor((path.lead + L / 2) / P));
			run.path = path;
			root.style.setProperty('--ll-pad', `${Math.ceil(pad)}px`);
			root.style.perspective = path.tilted ? `${path.perspective}px` : '';
			track.style.transformOrigin = path.tilted ? (o.vertical ? `50% ${L / 2}px` : `${L / 2}px 50%`) : '';
			if (copies !== run.tiling.copies || primary !== run.tiling.primary) {
				run.tiling = { copies, primary };
				onTiling(run.tiling);
			}
		};

		const measure = () => {
			const o = read();
			const lists = track.children;
			if (!lists.length || !run.slots.length) {
				run.period = 0;
				return;
			}
			// a vertical loop fills its parent's height
			if (o.vertical) {
				const parentHeight = root.parentElement?.clientHeight ?? 0;
				if (parentHeight > 0 && root.style.height !== `${Math.ceil(parentHeight)}px`)
					root.style.height = `${Math.ceil(parentHeight)}px`;
			} else if (root.style.height) {
				root.style.height = '';
			}
			track.style.transform = 'none';
			resetSlots();
			// undo any CSS scale on an ancestor
			const k = root.offsetWidth ? root.getBoundingClientRect().width / root.offsetWidth || 1 : 1;
			const trackBox = track.getBoundingClientRect();
			const origin = o.vertical ? trackBox.top : trackBox.left;
			let crossMax = 0;
			let sizeMax = 0;
			let tipMax = 0;
			for (const slot of run.slots) {
				const r = slot.el.getBoundingClientRect();
				slot.center = ((o.vertical ? r.top + r.height / 2 : r.left + r.width / 2) - origin) / k;
				slot.size = (o.vertical ? r.height : r.width) / k;
				slot.cross = (o.vertical ? r.width : r.height) / k;
				crossMax = Math.max(crossMax, slot.cross);
				sizeMax = Math.max(sizeMax, slot.size);
				if (slot.tip && slot.copy === 0) tipMax = Math.max(tipMax, slot.tip.offsetWidth);
			}
			const a = lists[0].getBoundingClientRect();
			const b = lists[1]?.getBoundingClientRect();
			run.period = (b ? (o.vertical ? b.top - a.top : b.left - a.left) : o.vertical ? a.height : a.width) / k;
			const style = getComputedStyle(root);
			run.box = [root.offsetWidth, root.offsetHeight];
			run.length = o.vertical
				? root.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
				: root.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
			run.crossMax = crossMax;
			run.sizeMax = sizeMax;
			run.tipMax = tipMax + crossMax * 0.25;
			const first = run.slots.filter((slot) => slot.copy === 0);
			run.pitch = first.length ? run.period / first.length : run.period;
			run.snaps = first.map((slot) => slot.center);
			run.itemMode = false;
			if (run.period > 0) shape();
		};

		/** The pointer as a distance along the path (or an angle on the orbit). */
		const pointerAlong = () => {
			const path = run.path;
			if (!run.pointer || !path) return null;
			let sx = run.pointer[0] - run.box[0] / 2;
			let sy = run.pointer[1] - run.box[1] / 2;
			if (path.tilted) {
				const p = unproject(path.matrix, path.perspective, sx, sy);
				if (!p) return null;
				[sx, sy] = p;
			}
			const s = read().vertical ? sy : sx;
			if (path.mode === 'arc' && path.radius) return path.radius * Math.asin(clamp(s / path.radius, -1, 1));
			if (path.mode === 'orbit') return Math.asin(clamp(s / (path.radius * path.frontScale), -1, 1));
			return s;
		};

		/** Offset that centres the next logo in the given direction. */
		const snapAfter = (from: number, direction: number) => {
			const P = run.period;
			const base = run.length / 2 + (run.path?.lead ?? 0);
			let best: number | null = null;
			for (const center of run.snaps) {
				const s = center - base;
				const candidate =
					direction > 0 ? s + P * Math.ceil((from + 0.5 - s) / P) : s + P * Math.floor((from - 0.5 - s) / P);
				if (best === null || (direction > 0 ? candidate < best : candidate > best)) best = candidate;
			}
			return best ?? from;
		};

		const snapNearest = (value: number) => {
			const P = run.period;
			const base = run.length / 2 + (run.path?.lead ?? 0);
			let best = value;
			let distance = Infinity;
			for (const center of run.snaps) {
				const s = center - base;
				const candidate = s + P * Math.round((value - s) / P);
				if (Math.abs(candidate - value) < distance) [distance, best] = [Math.abs(candidate - value), candidate];
			}
			return best;
		};

		const moveTo = (target: number, duration: number) => {
			run.move = { from: run.offset, delta: target - run.offset, t: 0, duration };
		};

		const stepTiming = (speed: number) => {
			const cycle = run.pitch / Math.max(1, Math.abs(speed));
			const move = clamp(cycle * 0.55, 0.35, 0.9);
			return { move, hold: Math.max(0.35, cycle - move) };
		};

		const put = (
			slot: Slot,
			key: keyof Slot['written'],
			target: HTMLElement,
			property: 'transform' | 'opacity' | 'visibility' | 'zIndex',
			value: string
		) => {
			if (slot.written[key] === value) return;
			slot.written[key] = value;
			target.style[property] = value;
		};

		const render = (now: number) => {
			const o = read();
			const path = run.path!;
			const L = run.length;
			const half = L / 2;
			const T = -run.offset - path.lead;
			const shift = o.vertical
				? `translate3d(0px, ${T.toFixed(2)}px, 0px)`
				: `translate3d(${T.toFixed(2)}px, 0px, 0px)`;
			track.style.transform = path.tilted ? `rotateX(${path.tiltX}deg) rotateY(${path.tiltY}deg) ${shift}` : shift;
			const introRunning = run.introStart >= 0;
			const elapsed = introRunning ? (now - run.introStart) / 1000 : 0;
			const focus = path.mode === 'orbit' ? clamp(o.focus, 0, 1) * 0.9 : path.focus;
			const magnify = path.magnify * run.lens;
			const cursorActive = magnify > 0 && run.lens > 0.5 && path.mode !== 'orbit';
			const wantsActive = o.focus > 0 || o.step || cursorActive;
			// a plain line only moves the track; anything else places each logo
			const perItem = path.mode !== 'line' || focus > 0 || magnify > 0.0005 || introRunning;
			if (!perItem && run.itemMode) resetSlots();
			run.itemMode = perItem;
			if (!perItem && !wantsActive) {
				if (run.active) {
					run.active.el.removeAttribute('data-active');
					run.active = null;
				}
				return;
			}
			let best: Slot | null = null;
			let bestDistance = Infinity;
			for (const slot of run.slots) {
				const u = T + slot.center - half;
				let x = u;
				let y = 0;
				let turn = 0;
				let scale = 1;
				let opacity = 1;
				let z = '';
				let hidden = false;
				let distance = Math.abs(u);
				if (path.mode === 'orbit') {
					if (u < -path.circumference / 2 || u >= path.circumference / 2) {
						hidden = true;
					} else {
						const theta = (2 * Math.PI * u) / path.circumference;
						const Z = path.radius * Math.cos(theta);
						const p = path.depth / (path.depth - Z * Math.cos(path.tilt));
						x = path.radius * Math.sin(theta) * p;
						y = Z * Math.sin(path.tilt) * p - path.shift;
						scale = p;
						if (focus > 0) scale *= 1 + focus * Math.exp(-((theta / 0.55) ** 2));
						if (magnify > 0) {
							const span = (path.magnifySigma * 2 * Math.PI) / path.circumference;
							scale *= 1 + magnify * Math.max(0, Math.cos(theta)) * Math.exp(-(((theta - run.lensAt) / span) ** 2));
						}
						const facing = (Math.cos(theta) + 1) / 2;
						opacity = 0.25 + 0.75 * facing * facing;
						z = String(Math.round(facing * 1000));
						distance = Math.cos(theta) > 0 ? Math.abs(theta) * path.radius : Infinity;
					}
				} else {
					let w = u;
					if (focus > 0) {
						const kf = w / path.focusSigma;
						scale *= 1 + focus * Math.exp(-kf * kf);
						opacity *= 1 - 0.45 * focus * (1 - Math.exp(-((u / (path.focusSigma * 1.8)) ** 2)));
						w += focus * path.focusSigma * halfSqrtPi * erf(kf);
					}
					const near = Math.abs(w - run.lensAt);
					if (magnify > 0) {
						const km = (w - run.lensAt) / path.magnifySigma;
						scale *= 1 + magnify * Math.exp(-km * km);
						w += magnify * path.magnifySigma * halfSqrtPi * erf(km);
					}
					x = w;
					if (path.mode === 'wave') {
						y = path.amplitude * Math.sin(path.waveNumber * w);
						turn = (Math.atan(path.amplitude * path.waveNumber * Math.cos(path.waveNumber * w)) * 90) / Math.PI;
					} else if (path.mode === 'arc' && path.radius) {
						const phi = w / path.radius;
						if (Math.abs(phi) > path.limit) hidden = true;
						x = path.radius * Math.sin(phi);
						y = path.sign * (path.radius * (1 - Math.cos(phi)) - path.shift);
						turn = (path.sign * phi * 180) / Math.PI;
					}
					distance = cursorActive ? near : Math.abs(x);
				}
				if (introRunning && !hidden) {
					// rise in from left to right
					const at = clamp((x + half) / Math.max(1, L), 0, 1);
					const e = easeOut(clamp((elapsed - at * introStagger) / introTime, 0, 1));
					opacity *= e;
					y += (1 - e) * 14;
				}
				if (wantsActive && !hidden && distance < bestDistance) {
					bestDistance = distance;
					best = slot;
				}
				if (!perItem) continue;
				const along = x - u;
				const place = o.vertical
					? `translate3d(${y.toFixed(2)}px, ${along.toFixed(2)}px, 0px)`
					: `translate3d(${along.toFixed(2)}px, ${y.toFixed(2)}px, 0px)`;
				const rotate = turn ? ` rotate(${(o.vertical ? -turn : turn).toFixed(2)}deg)` : '';
				put(slot, 'transform', slot.el, 'transform', hidden ? '' : place + rotate);
				put(slot, 'opacity', slot.el, 'opacity', hidden ? '0' : opacity > 0.999 ? '' : opacity.toFixed(3));
				put(slot, 'visibility', slot.el, 'visibility', hidden ? 'hidden' : '');
				put(slot, 'zIndex', slot.el, 'zIndex', z);
				if (slot.content)
					put(slot, 'scale', slot.content, 'transform', Math.abs(scale - 1) < 0.0005 ? '' : `scale(${scale.toFixed(4)})`);
				if (slot.tip) {
					// keep the caption clear of a grown logo
					const lift = ((scale - 1) * slot.cross) / 2;
					const value =
						Math.abs(lift) < 0.05 ? '' : `${o.vertical ? 'translateX' : 'translateY'}(${lift.toFixed(2)}px)`;
					put(slot, 'lift', slot.tip, 'transform', value);
				}
			}
			const active = best && bestDistance < Math.max(best.size, run.pitch) / 2 + 1 ? best : null;
			if (active !== run.active) {
				run.active?.el.removeAttribute('data-active');
				active?.el.setAttribute('data-active', '');
				run.active = active;
			}
		};

		const tick = (now: number) => {
			run.frame = 0;
			if (run.destroyed || !run.path || run.period <= 0) return;
			const o = read();
			const dt = run.last ? clamp((now - run.last) / 1000, 0, 0.1) : 0;
			run.last = now;
			const P = run.period;
			let busy = false;

			if (run.introStart === -1 && !run.introDone && run.visible) {
				if (o.intro && !run.reduced) run.introStart = now;
				else run.introDone = true;
				root.removeAttribute('data-intro');
			}
			if (run.introStart >= 0) {
				if ((now - run.introStart) / 1000 >= introTime + introStagger) {
					run.introStart = -2;
					run.introDone = true;
				} else {
					busy = true;
				}
			}

			const travel = Math.sign(o.speed) || 1;
			// keyboard focus always pauses; hover slows to hoverSpeed
			const paused = run.focused || (run.hovered && o.hoverSpeed !== undefined);
			const pausedSpeed = run.focused ? 0 : (o.hoverSpeed ?? 0);
			let target = run.reduced ? 0 : paused ? pausedSpeed * travel * o.sign : o.speed * o.sign;
			if (o.scrollBoost > 0 && !run.reduced) {
				run.scrollVelocity *= Math.exp(-dt / 0.18);
				if (Math.abs(run.scrollVelocity) > 1) busy = true;
				target += clamp(run.scrollVelocity * o.scrollBoost, -3000, 3000) * travel * o.sign;
			}

			if (run.drag?.active) {
				busy = true;
			} else if (run.seek) {
				run.seek.t = Math.min(1, run.seek.t + dt / run.seek.duration);
				run.offset = run.seek.from + run.seek.delta * easeInOut(run.seek.t);
				run.velocity = 0;
				if (run.seek.t >= 1) run.seek = null;
				busy = true;
			} else if (run.move) {
				run.move.t = Math.min(1, run.move.t + dt / run.move.duration);
				run.offset = run.move.from + run.move.delta * easeInOut(run.move.t);
				run.velocity = 0;
				busy = true;
				if (run.move.t >= 1) {
					run.move = null;
					run.hold = stepTiming(paused ? pausedSpeed : o.speed).hold;
				}
			} else if (o.step && !run.reduced) {
				const speed = paused ? pausedSpeed : o.speed;
				run.velocity = 0;
				if (speed) {
					busy = true;
					run.hold -= dt;
					if (run.hold <= 0) moveTo(snapAfter(run.offset, Math.sign(speed) * o.sign), stepTiming(speed).move);
				}
			} else {
				const tau = run.glide ? glideTau : smoothTau;
				run.velocity += (target - run.velocity) * (1 - Math.exp(-dt / tau));
				if (run.glide && Math.abs(run.velocity - target) < 2) run.glide = false;
				if (Math.abs(run.velocity - target) < 0.01) run.velocity = target;
				run.offset += run.velocity * dt;
				if (run.velocity !== 0 || target !== 0) busy = true;
			}
			if (!run.focused && !run.seek && !run.drag?.active) {
				const wrapped = ((run.offset % P) + P) % P;
				if (run.move) run.move.from += wrapped - run.offset;
				run.offset = wrapped;
			}

			const wantLens = o.magnify > 0 && run.pointerInside && !run.reduced ? 1 : 0;
			if (run.lens !== wantLens) {
				run.lens += (wantLens - run.lens) * (1 - Math.exp(-dt / (wantLens ? 0.12 : 0.25)));
				if (Math.abs(wantLens - run.lens) < 0.002) run.lens = wantLens;
				busy = true;
			}
			const at = run.lens > 0 ? pointerAlong() : null;
			if (at !== null) {
				if (!run.lensReady) {
					run.lensAt = at;
					run.lensReady = true;
				}
				const next = run.lensAt + (at - run.lensAt) * (1 - Math.exp(-dt / 0.06));
				const settling = Math.abs(next - at) > 0.05;
				if (settling) busy = true;
				run.lensAt = settling ? next : at;
			} else if (run.lens === 0) {
				run.lensReady = false;
			}
			render(now);
			if (busy && run.visible && !run.destroyed) run.frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (run.frame || run.destroyed || !run.visible) return;
			run.last = 0;
			run.frame = requestAnimationFrame(tick);
		};

		const local = (event: PointerEvent): [number, number] => {
			const r = root.getBoundingClientRect();
			const k = root.offsetWidth ? r.width / root.offsetWidth || 1 : 1;
			return [(event.clientX - r.left) / k, (event.clientY - r.top) / k];
		};

		// px of track per px of pointer travel, so a drag stays under the finger on curves and lenses
		const dragScale = () => {
			const path = run.path;
			if (!path) return 1;
			if (path.mode === 'orbit') return path.circumference / (2 * Math.PI * path.radius * path.frontScale);
			const at = pointerAlong();
			if (at === null || path.focus <= 0) return 1;
			const kf = at / path.focusSigma;
			return 1 / (1 + path.focus * Math.exp(-kf * kf));
		};

		const onEnter = (event: PointerEvent) => {
			run.hovered = true;
			if (event.pointerType !== 'touch') {
				run.pointerInside = true;
				run.pointer = local(event);
			}
			wake();
		};
		const onLeave = () => {
			run.hovered = false;
			run.pointerInside = false;
			wake();
		};
		const onDown = (event: PointerEvent) => {
			run.pressedAt = performance.now();
			if (!read().draggable || (event.pointerType === 'mouse' && event.button !== 0)) return;
			const [x, y] = local(event);
			if (event.pointerType !== 'touch') run.pointer = [x, y];
			run.drag = { id: event.pointerId, x, y, active: false, samples: [], scale: dragScale(), anchor: 0, offset: 0 };
		};
		const onMove = (event: PointerEvent) => {
			const o = read();
			if (event.pointerType !== 'touch') {
				run.pointer = local(event);
				run.pointerInside = true;
			}
			const drag = run.drag;
			if (drag && event.pointerId === drag.id) {
				const [x, y] = local(event);
				const along = o.vertical ? y - drag.y : x - drag.x;
				const across = o.vertical ? x - drag.x : y - drag.y;
				if (!drag.active) {
					if (Math.abs(along) < dragThreshold) return wake();
					// mostly across the track: let the page scroll instead
					if (Math.abs(across) > Math.abs(along)) {
						run.drag = null;
						return wake();
					}
					Object.assign(drag, { active: true, anchor: along, offset: run.offset });
					Object.assign(run, { move: null, seek: null, glide: false, velocity: 0 });
					try {
						root.setPointerCapture(event.pointerId);
					} catch {
						// the pointer may already be gone
					}
					root.setAttribute('data-dragging', '');
				}
				const next = drag.offset - (along - drag.anchor) * drag.scale;
				const P = run.period || 1;
				run.offset = ((next % P) + P) % P;
				drag.offset += run.offset - next;
				const now = performance.now();
				drag.samples.push([now, along]);
				while (drag.samples.length > 2 && now - drag.samples[0][0] > 100) drag.samples.shift();
			}
			wake();
		};
		const endDrag = (event: PointerEvent, cancelled: boolean) => {
			const drag = run.drag;
			if (!drag || event.pointerId !== drag.id) return;
			run.drag = null;
			if (!drag.active) return;
			root.removeAttribute('data-dragging');
			try {
				root.releasePointerCapture(event.pointerId);
			} catch {
				// already released
			}
			const now = performance.now();
			// swallow the click that ends a drag, so links do not open
			run.suppressUntil = now + 400;
			let fling = 0;
			const samples = drag.samples;
			if (!cancelled && samples.length > 1) {
				const [t0, a0] = samples[0];
				const [t1, a1] = samples[samples.length - 1];
				if (t1 > t0 && now - t1 < 80)
					fling = clamp((-(a1 - a0) / (t1 - t0)) * 1000 * drag.scale, -maxFling, maxFling);
			}
			if (read().step && !run.reduced) {
				const target = snapNearest(run.offset + fling * 0.35);
				moveTo(target, clamp(0.3 + Math.abs(target - run.offset) / 1800, 0.3, 0.8));
				run.velocity = 0;
			} else {
				run.velocity = fling;
				run.glide = Math.abs(fling) > 30;
			}
			wake();
		};
		const onUp = (event: PointerEvent) => endDrag(event, false);
		const onCancel = (event: PointerEvent) => endDrag(event, true);
		const onClick = (event: MouseEvent) => {
			if (performance.now() >= run.suppressUntil) return;
			event.preventDefault();
			event.stopPropagation();
			run.suppressUntil = 0;
		};
		const onDragStart = (event: DragEvent) => {
			if (read().draggable) event.preventDefault();
		};
		// tabbing to a logo pauses the loop and brings that logo into view
		const onFocusIn = (event: FocusEvent) => {
			if (performance.now() - run.pressedAt < 800) return;
			run.focused = true;
			const slot = run.slots.find((item) => item.el.contains(event.target as Node | null));
			if (slot && run.path) {
				const u = -run.offset - run.path.lead + slot.center - run.length / 2;
				const comfortable = run.path.mode === 'orbit' ? 1 : Math.max(0, run.length / 2 - slot.size);
				if (Math.abs(u) > comfortable) {
					run.move = null;
					run.seek = { from: run.offset, delta: u, t: 0, duration: clamp(0.35 + Math.abs(u) / 2000, 0.35, 0.8) };
				}
			}
			wake();
		};
		const onFocusOut = (event: FocusEvent) => {
			if (root.contains(event.relatedTarget as Node | null)) return;
			run.focused = false;
			wake();
		};
		// focusing an off-screen link scrolls the clipped root; undo it, the engine moves the track instead
		const onRootScroll = () => {
			if (root.scrollLeft || root.scrollTop) root.scrollLeft = root.scrollTop = 0;
		};
		const onScroll = () => {
			const now = performance.now();
			const y = scrollY;
			if (run.scrollT && now > run.scrollT) {
				const v = ((y - run.scrollY) / (now - run.scrollT)) * 1000;
				run.scrollVelocity += (clamp(v, -6000, 6000) - run.scrollVelocity) * 0.5;
			}
			run.scrollY = y;
			run.scrollT = now;
			if (read().scrollBoost > 0) wake();
		};
		const onMotion = () => {
			run.reduced = motionQuery.matches;
			wake();
		};
		const onVisibility = () => {
			if (!document.hidden) wake();
		};

		const removers: (() => void)[] = [];
		const listen = <E extends Event>(
			target: EventTarget,
			type: string,
			handler: (event: E) => void,
			options?: AddEventListenerOptions | boolean
		) => {
			target.addEventListener(type, handler as EventListener, options);
			removers.push(() => target.removeEventListener(type, handler as EventListener, options));
		};
		listen(root, 'pointerenter', onEnter);
		listen(root, 'pointerleave', onLeave);
		listen(root, 'pointerdown', onDown);
		listen(root, 'pointermove', onMove);
		listen(root, 'pointerup', onUp);
		listen(root, 'pointercancel', onCancel);
		listen(root, 'lostpointercapture', onCancel);
		listen(root, 'click', onClick, true);
		listen(root, 'dragstart', onDragStart);
		listen(root, 'focusin', onFocusIn);
		listen(root, 'focusout', onFocusOut);
		listen(root, 'scroll', onRootScroll);
		listen(window, 'scroll', onScroll, { passive: true });
		listen(document, 'visibilitychange', onVisibility);
		listen(motionQuery, 'change', onMotion);

		const observed = new Set<Element>();
		const resizer = new ResizeObserver(() => {
			measure();
			if (run.path && run.period > 0) render(performance.now());
			wake();
		});
		const watcher = new IntersectionObserver(
			(entries) => {
				run.visible = entries[entries.length - 1].isIntersecting;
				if (run.visible) wake();
			},
			{ threshold: 0.1 }
		);
		watcher.observe(root);

		return {
			/** Measures again after the logos, copies or layout changed. */
			refresh() {
				collect();
				measure();
				for (const el of [root, track.children[0]]) {
					if (el && !observed.has(el)) {
						resizer.observe(el);
						observed.add(el);
					}
				}
				run.last = 0;
				cancelAnimationFrame(run.frame);
				run.frame = 0;
				if (run.path && run.period > 0) tick(performance.now());
			},
			wake,
			destroy() {
				run.destroyed = true;
				cancelAnimationFrame(run.frame);
				removers.forEach((remove) => remove());
				resizer.disconnect();
				watcher.disconnect();
			}
		};
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		logos: LogoItem[];
		/** In px per second; negative reverses. */
		speed?: number;
		direction?: 'left' | 'right' | 'up' | 'down';
		/** A number is px. */
		width?: number | string;
		/** Height of each logo, in px. */
		logoHeight?: number;
		/** Space between logos, in px. */
		gap?: number;
		/** Set to false to keep full speed on hover; ignored when hoverSpeed is set. */
		pauseOnHover?: boolean;
		/** Speed while hovered or while a logo has focus; 0 pauses. Pauses by default. */
		hoverSpeed?: number;
		/** Soft transparent fade at both ends. */
		fadeOut?: boolean;
		/** Size of each fade as a share of the length, 0 to 0.5. */
		fadeOutWidth?: number;
		scaleOnHover?: boolean;
		/** The path the logos travel: a line, a wave, an arc, or a ring turning in 3D. */
		layout?: 'line' | 'wave' | 'arc' | 'orbit';
		/** Height of the wave, curve of the arc or tilt of the orbit, -1 to 1. */
		bend?: number;
		/** A lens in the middle that grows the passing logo, 0 to 1. */
		focus?: number;
		/** Dock-style growth under the cursor, 0 to 1. */
		magnify?: number;
		/** 3D tilt back or forward, in degrees. */
		tiltX?: number;
		/** 3D turn to the side, in degrees. */
		tiltY?: number;
		/** Move one logo at a time and pause on each. */
		step?: boolean;
		/** Grey out and dim logos until hovered or centred, 0 to 1. */
		muted?: number;
		/** Show each title beside, below, or as a caption on hover. */
		labels?: 'none' | 'inline' | 'below' | 'hover';
		/** Drag or swipe the loop and fling it. */
		draggable?: boolean;
		/** Speed up with page scroll and reverse when scrolling up, 0 to 1. */
		scrollBoost?: number;
		/** Fade and rise the logos in the first time the loop is seen. */
		intro?: boolean;
		/** Draws each logo instead of the default. */
		renderItem?: Snippet<[LogoItem, string]>;
		ariaLabel?: string;
		class?: string;
		style?: string;
	}

	let {
		logos,
		speed = 120,
		direction = 'left',
		width = '100%',
		logoHeight = 28,
		gap = 32,
		pauseOnHover,
		hoverSpeed,
		fadeOut = true,
		fadeOutWidth = 0.12,
		scaleOnHover = false,
		layout = 'line',
		bend = 0.5,
		focus = 0,
		magnify = 0,
		tiltX = 0,
		tiltY = 0,
		step = false,
		muted = 0,
		labels = 'none',
		draggable = true,
		scrollBoost = 0,
		intro = true,
		renderItem,
		ariaLabel = 'Logo mitra',
		class: className,
		style
	}: Props = $props();

	let root: HTMLDivElement;
	let track: HTMLDivElement;
	let tiling = $state<Tiling>({ copies: 3, primary: 1 });
	let loop: ReturnType<typeof createLoop> | undefined;
	// only the first render hides the logos for the intro; the engine clears it
	const introPending = untrack(() => intro);

	const vertical = $derived(direction === 'up' || direction === 'down');
	const options: Options = $derived({
		speed,
		sign: (vertical ? direction === 'up' : direction !== 'right') ? 1 : -1,
		hoverSpeed: hoverSpeed ?? (pauseOnHover === false ? undefined : 0),
		vertical,
		layout,
		bend,
		focus,
		magnify,
		tiltX,
		tiltY,
		step,
		draggable,
		scrollBoost,
		intro,
		scaleOnHover,
		labels,
		links: logos.some((item) => item.href)
	});
	const amount = $derived(clamp(muted, 0, 1));
	const mask = $derived(fadeOut ? fadeMask(fadeOutWidth, vertical) : undefined);
	const rootWidth = $derived.by(() => {
		const length = typeof width === 'number' ? `${width}px` : width;
		// a vertical loop sizes to its logos unless given a width
		return vertical ? (length === '100%' ? undefined : length) : (length ?? '100%');
	});

	const nameOf = (item: LogoItem) => ('node' in item ? (item.ariaLabel ?? item.title) : (item.alt ?? item.title));

	$effect(() => {
		const instance = untrack(() => createLoop(root, track, () => options, (next) => (tiling = next)));
		loop = instance;
		return () => {
			instance.destroy();
			loop = undefined;
		};
	});

	$effect(() => {
		void [tiling.copies, tiling.primary, logos, vertical, logoHeight, gap, labels, layout, bend, focus, magnify, tiltX, tiltY, scaleOnHover];
		untrack(() => loop?.refresh());
	});

	$effect(() => {
		void options;
		untrack(() => loop?.wake());
	});
</script>

{#snippet logo(item: LogoItem, key: string)}
	{#if renderItem}
		{@render renderItem(item, key)}
	{:else if 'node' in item}
		<span class="node zoom" aria-hidden={!!item.href && !item.ariaLabel}>
			{@render item.node()}
		</span>
	{:else}
		<img
			class="image zoom"
			src={item.src}
			srcset={item.srcSet}
			sizes={item.sizes}
			width={item.width}
			height={item.height}
			alt={item.alt ?? ''}
			title={item.title}
			loading="lazy"
			decoding="async"
			draggable="false"
		/>
	{/if}
	{#if (labels === 'inline' || labels === 'below') && item.title}
		<span class="label" aria-hidden={!('node' in item) && !!item.alt}>{item.title}</span>
	{/if}
{/snippet}

<div
	bind:this={root}
	class={['logo-loop', className]}
	class:vertical
	class:grow={scaleOnHover}
	{style}
	style:width={rootWidth}
	style:--ll-gap="{gap}px"
	style:--ll-height="{logoHeight}px"
	style:--ll-gray={amount > 0 ? Math.min(1, amount * 2).toFixed(3) : undefined}
	style:--ll-dim={amount > 0 ? (1 - amount * 0.6).toFixed(3) : undefined}
	style:-webkit-mask-image={mask}
	style:mask-image={mask}
	role="region"
	aria-label={ariaLabel}
	data-intro={introPending ? '' : undefined}
	data-draggable={draggable ? '' : undefined}
	data-muted={amount > 0 ? '' : undefined}
	data-labels={labels !== 'none' ? labels : undefined}
>
	<div bind:this={track} class="track">
		{#each { length: tiling.copies }, copy (copy)}
			{@const primary = copy === tiling.primary}
			<!-- role="list" keeps list semantics that Safari drops with list-style: none -->
			<ul class="copy" role="list" aria-hidden={primary ? undefined : true}>
				{#each logos as item, index (`${copy}-${index}`)}
					<li class="item" data-color={item.hoverColor ? '' : undefined} style:--ll-item-color={item.hoverColor}>
						{#if item.href}
							<a
								class="logo"
								href={item.href}
								aria-label={nameOf(item) || 'tautan logo'}
								target="_blank"
								rel="noreferrer noopener"
								draggable="false"
								tabindex={primary ? undefined : -1}
							>
								{@render logo(item, `${copy}-${index}`)}
							</a>
						{:else}
							<div class="logo">{@render logo(item, `${copy}-${index}`)}</div>
						{/if}
						{#if labels === 'hover' && item.title}
							<span class="tip" aria-hidden="true">{item.title}</span>
						{/if}
					</li>
				{/each}
			</ul>
		{/each}
	</div>
</div>

<style>
	.logo-loop {
		position: relative;
		overflow: hidden;
		padding-block: var(--ll-pad);
		-webkit-tap-highlight-color: transparent;
	}
	.vertical {
		display: inline-block;
		height: 100%;
		padding-block: 0;
		padding-inline: var(--ll-pad);
	}
	[data-draggable] {
		cursor: grab;
		touch-action: pan-y pinch-zoom;
	}
	.vertical[data-draggable] {
		touch-action: pan-x pinch-zoom;
	}
	.logo-loop[data-dragging],
	.logo-loop[data-dragging] :global(*) {
		cursor: grabbing;
	}

	.track {
		position: relative;
		z-index: 0;
		display: flex;
		width: max-content;
		user-select: none;
		-webkit-user-select: none;
		will-change: transform;
	}
	.vertical .track {
		flex-direction: column;
		width: 100%;
		height: max-content;
	}
	.copy {
		display: flex;
		align-items: center;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.vertical .copy {
		flex-direction: column;
	}

	.item {
		position: relative;
		flex: none;
		margin-right: var(--ll-gap);
		font-size: var(--ll-height);
		line-height: 1;
	}
	.vertical .item {
		margin-right: 0;
		margin-bottom: var(--ll-gap);
	}
	[data-intro] .item {
		opacity: 0;
	}

	.logo {
		display: inline-flex;
		align-items: center;
		gap: calc(var(--ll-height) * 0.3);
		border-radius: 4px;
		color: inherit;
		text-decoration: none;
		transition:
			opacity 350ms ease,
			filter 350ms ease,
			color 350ms ease;
	}
	.logo:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 2px;
	}
	[data-labels='below'] .logo {
		flex-direction: column;
		gap: calc(var(--ll-height) * 0.22);
	}
	[data-muted] .logo {
		filter: grayscale(var(--ll-gray));
		opacity: var(--ll-dim);
	}
	[data-muted] .item:is(:hover, :focus-within, [data-active]) .logo {
		filter: none;
		opacity: 1;
	}
	.item[data-color]:is(:hover, :focus-within, [data-active]) .logo {
		color: var(--ll-item-color);
	}
	.logo-loop:not([data-muted]) .item:not([data-color]) a.logo:hover {
		opacity: 0.8;
	}

	.zoom {
		transition: transform 300ms cubic-bezier(0.4, 0, 0.2, 1);
	}
	.grow .item:hover .zoom {
		transform: scale(1.2);
	}
	.node {
		display: inline-flex;
		align-items: center;
	}
	.image {
		display: block;
		width: auto;
		height: var(--ll-height);
		object-fit: contain;
		pointer-events: none;
		-webkit-user-drag: none;
		image-rendering: -webkit-optimize-contrast;
	}

	.label {
		font-size: max(12px, calc(var(--ll-height) * 0.5));
		font-weight: 600;
		line-height: 1.2;
		letter-spacing: -0.01em;
		white-space: nowrap;
	}
	[data-labels='below'] .label {
		font-size: max(11px, calc(var(--ll-height) * 0.26));
		font-weight: 500;
		letter-spacing: normal;
		opacity: 0.72;
	}

	.tip {
		position: absolute;
		top: 100%;
		left: 50%;
		margin-top: calc(var(--ll-height) * 0.2);
		font-size: max(11px, calc(var(--ll-height) * 0.26));
		font-weight: 500;
		line-height: 1.2;
		white-space: nowrap;
		opacity: 0;
		pointer-events: none;
		translate: -50% 4px;
		transition:
			opacity 250ms ease,
			translate 250ms ease;
	}
	.item:is(:hover, :focus-within, [data-active]) .tip {
		opacity: 0.8;
		translate: -50% 0;
	}
	.vertical .tip {
		top: 50%;
		left: 100%;
		margin-top: 0;
		margin-left: calc(var(--ll-height) * 0.25);
		translate: 4px -50%;
	}
	.vertical .item:is(:hover, :focus-within, [data-active]) .tip {
		translate: 0 -50%;
	}

	@media (prefers-reduced-motion: reduce) {
		.logo,
		.zoom,
		.tip {
			transition: none;
		}
	}
</style>
