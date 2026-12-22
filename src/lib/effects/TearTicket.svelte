<script module lang="ts">
	export type TearTicketOrientation = 'horizontal' | 'vertical';

	// plain type aliases: the docs list every `interface` of a file as its props
	type Point = { x: number; y: number };
	/** A strip of paper left between two perforation holes. */
	type Bridge = Point & {
		from: number;
		to: number;
		mid: number;
		/** Jittered points along the torn edge, as [along, across]. */
		jitter: number[][];
	};
	type Geometry = {
		vertical: boolean;
		/** Length of the perforation line. */
		cross: number;
		body: string;
		stub: string;
		bridges: Bridge[];
		/** The two ends of the perforation, where the stub can hinge. */
		ends: (Point & { across: number })[];
		bodyOutline: string;
		stubOutline: string;
	};
	type Phase = 'idle' | 'held' | 'free' | 'drop' | 'return';

	const tiltSpring = { stiffness: 220, damping: 24, mass: 0.6 };
	const gravity = 2400;
	/** Gap around the artwork, in px, and the share of the body height it covers. */
	const artInset = 8;
	const artSpan = 0.78;
	/** Seconds a snapped fibre takes to recoil. */
	const recoilTime = 0.17;

	const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
	const radians = (degrees: number) => (degrees * Math.PI) / 180;
	const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
	/** Frame-rate independent smoothing factor for a time constant. */
	const smooth = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
	const fixed = (value: number) => value.toFixed(2);

	function seeded(seed: number) {
		let state = seed | 0;
		return () => {
			state = (state + 0x6d2b79f5) | 0;
			let t = Math.imul(state ^ (state >>> 15), 1 | state);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	type Shape = {
		width: number;
		height: number;
		stub: number;
		radius: number;
		holes: number;
		holeSize: number;
		notch: number;
		roughness: number;
		vertical: boolean;
	};

	/** Outlines (as SVG paths) of the body and the stub, split along a perforation of round holes. */
	function buildGeometry(shape: Shape): Geometry {
		const { vertical, radius, holeSize, notch, roughness } = shape;
		const length = vertical ? shape.height : shape.width;
		const cross = vertical ? shape.width : shape.height;
		const line = length - shape.stub;
		const count = Math.max(1, Math.round(shape.holes));
		const bridgeLength = Math.max(2, (cross - 2 * notch - count * holeSize) / (count + 1));
		const random = seeded(count * 7919 + Math.round(cross));

		// (along, across) to a point, and to an SVG coordinate pair
		const at = (u: number, v: number): Point => (vertical ? { x: v, y: u } : { x: u, y: v });
		const pair = (u: number, v: number) => (vertical ? `${fixed(v)},${fixed(u)}` : `${fixed(u)},${fixed(v)}`);
		const arc = (r: number, sweep: number, u: number, v: number) =>
			`A${fixed(r)},${fixed(r)} 0 0 ${vertical ? 1 - sweep : sweep} ${pair(u, v)}`;

		const bridges: Bridge[] = [];
		for (let i = 0; i <= count; i++) {
			const from = notch + i * (bridgeLength + holeSize);
			const to = from + bridgeLength;
			const steps = Math.max(2, Math.round(bridgeLength / 2.2));
			const jitter: number[][] = [];
			for (let k = 1; k < steps; k++)
				jitter.push([line + (random() - 0.5) * 2 * roughness, from + (bridgeLength * k) / steps]);
			bridges.push({ from, to, mid: (from + to) / 2, jitter, ...at(line, (from + to) / 2) });
		}

		const holeRadius = holeSize / 2;
		const outerBody = `${arc(notch, 0, line - notch, cross)}L${pair(radius, cross)}${arc(radius, 1, 0, cross - radius)}L${pair(0, radius)}${arc(radius, 1, radius, 0)}`;
		const outerStub = `L${pair(length - radius, 0)}${arc(radius, 1, length, radius)}L${pair(length, cross - radius)}${arc(radius, 1, length - radius, cross)}L${pair(line + notch, cross)}${arc(notch, 0, line, cross - notch)}`;

		let body = `M${pair(radius, 0)}L${pair(line - notch, 0)}${arc(notch, 0, line, notch)}`;
		bridges.forEach((bridge, i) => {
			for (const [u, v] of bridge.jitter) body += `L${pair(u, v)}`;
			body += `L${pair(line, bridge.to)}`;
			if (i < count) body += arc(holeRadius, 0, line, bridge.to + holeSize);
		});
		body += `${outerBody}Z`;

		let stub = `M${pair(line + notch, 0)}${outerStub}`;
		for (let i = count; i >= 0; i--) {
			const bridge = bridges[i];
			for (let k = bridge.jitter.length - 1; k >= 0; k--) stub += `L${pair(bridge.jitter[k][0], bridge.jitter[k][1])}`;
			stub += `L${pair(line, bridge.from)}`;
			if (i > 0) stub += arc(holeRadius, 0, line, bridge.from - holeSize);
		}
		stub += `${arc(notch, 0, line + notch, 0)}Z`;

		return {
			vertical,
			cross,
			body,
			stub,
			bridges,
			ends: [
				{ ...at(line, notch), across: notch },
				{ ...at(line, cross - notch), across: cross - notch }
			],
			bodyOutline: `M${pair(line, cross - notch)}${outerBody}L${pair(line - notch, 0)}${arc(notch, 0, line, notch)}`,
			stubOutline: `M${pair(line, notch)}${arc(notch, 0, line + notch, 0)}${outerStub}`
		};
	}
</script>

<script lang="ts">
	import { attachSpring, motionValue } from 'motion';
	import { untrack, type Snippet } from 'svelte';

	type Content = Snippet | string | number | null;

	interface Props {
		/** Body of the ticket. */
		children?: Snippet | string | number | null;
		/** Content of the tear-off stub. */
		stub?: Snippet | string | number | null;
		/** Artwork shown across the top of the body. */
		image?: string;
		imageAlt?: string;
		/** Fade the artwork into the background colour. */
		scrim?: boolean;
		/** Corner radius of the artwork, in px. */
		imageRadius?: number;
		orientation?: TearTicketOrientation;
		/** Controlled torn state; when given, the ticket only tears off through it. */
		torn?: boolean;
		defaultTorn?: boolean;
		onTear?: () => void;
		/** Size of the whole ticket, in px. */
		width?: number;
		height?: number;
		/** Length of the stub along the tear direction, in px. */
		stubSize?: number;
		/** Corner radius, in px. */
		radius?: number;
		/** Number of perforation holes. */
		holes?: number;
		holeSize?: number;
		/** Radius of the half circles cut at both ends of the perforation, in px. */
		notch?: number;
		/** How jagged the torn edge is, in px. */
		roughness?: number;
		/** Angle in degrees at which the last fibres give way. */
		tearAngle?: number;
		/** How far a fibre stretches before it snaps, in px. */
		stretch?: number;
		/** How strongly the intact paper holds the stub back, 0 to 0.95. */
		resistance?: number;
		/** Resting rotation of the ticket, in degrees. */
		rotate?: number;
		/** Tilt towards the pointer. */
		tilt?: boolean;
		/** Largest tilt, in degrees. */
		tiltMax?: number;
		/** Distance beyond the ticket at which the tilt reaches its maximum, in px. */
		tiltReach?: number;
		/** How far the artwork and text shift against the tilt, in px. */
		parallax?: number;
		perspective?: number;
		background?: string;
		color?: string;
		border?: boolean;
		/** Any CSS colour; a faint tint of the text colour when left empty. */
		borderColor?: string;
		borderWidth?: number;
		/** Background of the stub; follows the body when left empty. */
		stubBackground?: string;
		/** Slide the body to the middle once the stub is gone. */
		recenter?: boolean;
		disabled?: boolean;
		/** Accessible name of the stub button. */
		ariaLabel?: string;
		class?: string;
	}

	let {
		children = null,
		stub = null,
		image = '',
		imageAlt = '',
		scrim = true,
		imageRadius = 8,
		orientation = 'horizontal',
		torn,
		defaultTorn = false,
		onTear,
		width = 460,
		height = 250,
		stubSize = 150,
		radius = 16,
		holes = 12,
		holeSize = 6,
		notch = 3,
		roughness = 0,
		tearAngle = 30,
		stretch = 30,
		resistance = 0.45,
		rotate = 4,
		tilt = true,
		tiltMax = 9,
		tiltReach = 260,
		parallax = 6,
		perspective = 1000,
		background = '#0a5539',
		color = '#e9fbf3',
		border = true,
		borderColor = '',
		borderWidth = 1,
		stubBackground = '',
		recenter = true,
		disabled = false,
		ariaLabel = 'Sobek potongan tiket',
		class: className
	}: Props = $props();

	let root: HTMLDivElement;
	let stage: HTMLDivElement;
	let body: HTMLDivElement;
	let stubEl: HTMLDivElement;
	/** Holds two paths per bridge: the strand still on the body, then the one on the stub. */
	let fibreLayer: SVGSVGElement;

	let reduce = $state(false);
	let grabbing = $state(false);
	let fit = $state(1);
	let tornInside = $state(untrack(() => defaultTorn));

	const vertical = $derived(orientation === 'vertical');
	const used = $derived(torn ?? tornInside);
	// the first frame of an already torn ticket must not animate
	let instant = $state(untrack(() => torn ?? defaultTorn));
	const depth = $derived(tiltMax > 0 ? parallax / tiltMax : 0);
	const geo = $derived(
		buildGeometry({ width, height, stub: stubSize, radius, holes, holeSize, notch, roughness, vertical })
	);

	const sim = {
		frame: 0,
		last: 0,
		phase: 'idle' as Phase,
		pointerId: null as number | null,
		/** +1 or -1: which way the stub swings around its hinge. */
		sign: 1,
		hinge: { x: 0, y: 0 } as Point,
		/** Position of the hinge along the perforation line. */
		hingeAcross: 0,
		grab: { x: 0, y: 0 } as Point,
		start: { x: 0, y: 0 } as Point,
		point: { x: 0, y: 0 } as Point,
		grabAngle: 0,
		angle: 0,
		angleVel: 0,
		offset: { x: 0, y: 0 } as Point,
		vel: { x: 0, y: 0 } as Point,
		spin: 0,
		pointerVel: { x: 0, y: 0 } as Point,
		pointerTime: 0,
		fade: 1,
		age: 0,
		/** Spring-driven kick of the body when a fibre snaps. */
		recoil: 0,
		recoilVel: 0,
		snapped: [] as boolean[],
		snapAt: [] as number[],
		span: [] as number[]
	};

	const tiltX = motionValue(0);
	const tiltY = motionValue(0);

	$effect(() => {
		const stops = [attachSpring(tiltX, 0, tiltSpring), attachSpring(tiltY, 0, tiltSpring)];
		const apply = () => {
			root.style.setProperty('--tt-rx', String(tiltX.get()));
			root.style.setProperty('--tt-ry', String(tiltY.get()));
		};
		const listeners = [tiltX.on('change', apply), tiltY.on('change', apply)];
		return () => {
			listeners.forEach((stop) => stop());
			stops.forEach((stop) => stop());
			tiltX.destroy();
			tiltY.destroy();
		};
	});

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	// scale the whole ticket down when its container is narrower than `width`
	$effect(() => {
		const measure = () => (fit = Math.min(1, root.clientWidth / width) || 1);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(root);
		return () => observer.disconnect();
	});

	$effect(() => {
		if (!tilt || reduce || disabled) {
			tiltX.set(0);
			tiltY.set(0);
			return;
		}
		const onMove = (event: PointerEvent) => {
			if (event.pointerType === 'touch' || sim.pointerId !== null) return;
			const box = root.getBoundingClientRect();
			const nx = clamp((event.clientX - (box.left + box.width / 2)) / (box.width / 2 + tiltReach), -1, 1);
			const ny = clamp((event.clientY - (box.top + box.height / 2)) / (box.height / 2 + tiltReach), -1, 1);
			tiltY.set(nx * tiltMax);
			tiltX.set(-ny * tiltMax);
		};
		window.addEventListener('pointermove', onMove);
		return () => window.removeEventListener('pointermove', onMove);
	});

	/** Draws the stub, the body recoil and the stretched fibres; true while fibres are still recoiling. */
	function paint(now: number) {
		const { angle, sign, offset, hinge } = sim;
		const along = geo.vertical;
		stubEl.style.transform = `translate(${offset.x.toFixed(2)}px, ${offset.y.toFixed(2)}px) rotate(${((angle * sign * 180) / Math.PI).toFixed(3)}deg)`;
		stubEl.style.opacity = sim.fade.toFixed(3);
		body.style.transform = `translate${along ? 'Y' : 'X'}(${sim.recoil.toFixed(2)}px)`;

		const cos = Math.cos(angle * sign);
		const sin = Math.sin(angle * sign);
		// fibres are drawn as two strands, nudged apart across the tear
		const strandX = along ? 1.6 : 0;
		const strandY = along ? 0 : 1.6;
		const live = sim.phase !== 'idle' && !reduce;
		let busy = false;

		geo.bridges.forEach((bridge, i) => {
			const near = fibreLayer.children[i * 2] as SVGPathElement | undefined;
			const far = fibreLayer.children[i * 2 + 1] as SVGPathElement | undefined;
			if (!near || !far) return;
			const hide = () => {
				near.style.opacity = '0';
				far.style.opacity = '0';
			};
			// where the stub side of this bridge has moved to, against where the body side stays
			const dx = bridge.x - hinge.x;
			const dy = bridge.y - hinge.y;
			const tx = hinge.x + dx * cos - dy * sin + offset.x;
			const ty = hinge.y + dx * sin + dy * cos + offset.y;
			const ox = bridge.x + (along ? 0 : sim.recoil);
			const oy = bridge.y + (along ? sim.recoil : 0);
			const gx = tx - ox;
			const gy = ty - oy;
			const gap = Math.hypot(gx, gy);

			if (!sim.snapped[i]) {
				if (!live || gap < 0.35) return hide();
				const sag = gap * 0.18;
				const cx = (along ? sag : 0) + gx / 2;
				const cy = (along ? 0 : sag) + gy / 2;
				const thickness = (1.7 - 1.15 * clamp(gap / stretch, 0, 1)).toFixed(2);
				near.setAttribute(
					'd',
					`M${fixed(ox - strandX)},${fixed(oy - strandY)}Q${fixed(ox - strandX + cx)},${fixed(oy - strandY + cy)} ${fixed(tx - strandX)},${fixed(ty - strandY)}`
				);
				far.setAttribute(
					'd',
					`M${fixed(ox + strandX)},${fixed(oy + strandY)}Q${fixed(ox + strandX + gx - cx)},${fixed(oy + strandY + gy - cy)} ${fixed(tx + strandX)},${fixed(ty + strandY)}`
				);
				near.style.strokeWidth = far.style.strokeWidth = thickness;
				near.style.opacity = far.style.opacity = '1';
				sim.span[i] = gap;
				return;
			}

			// a snapped fibre whips back towards both sides
			const t = (now - sim.snapAt[i]) / 1000 / recoilTime;
			if (!live || t >= 1 || !sim.snapAt[i]) return hide();
			busy = true;
			const left = (1 - t) * (1 - t);
			const reach = (sim.span[i] || stretch) * 0.5 * left;
			const ux = gap > 0.01 ? gx / gap : 1;
			const uy = gap > 0.01 ? gy / gap : 0;
			near.setAttribute('d', `M${fixed(ox)},${fixed(oy)}L${fixed(ox + ux * reach)},${fixed(oy + uy * reach)}`);
			far.setAttribute('d', `M${fixed(tx)},${fixed(ty)}L${fixed(tx - ux * reach)},${fixed(ty - uy * reach)}`);
			near.style.strokeWidth = far.style.strokeWidth = '0.9';
			near.style.opacity = far.style.opacity = left.toFixed(2);
		});
		return busy;
	}

	function finish() {
		stubEl.style.visibility = 'hidden';
		if (torn === undefined) tornInside = true;
		onTear?.();
	}

	function stepHeld(dt: number, now: number) {
		const limit = radians(tearAngle);
		const intact = geo.bridges.filter((_, i) => !sim.snapped[i]).length;
		const hold = geo.bridges.length ? intact / geo.bridges.length : 0;
		const follow = 0.92 * (1 - clamp(resistance, 0, 0.95) * hold);
		const pull = Math.atan2(sim.point.y - sim.hinge.y, sim.point.x - sim.hinge.x);
		const want = clamp(wrapAngle(pull - sim.grabAngle) * sim.sign * follow, 0, limit + 0.1);
		sim.angle += (want - sim.angle) * smooth(dt, 0.035);

		// the stub also leans away from and along the tear, a few px
		const { x: px, y: py } = sim.point;
		const away = clamp(((geo.vertical ? py - sim.start.y : px - sim.start.x) || 0) * 0.05, -2, 4);
		const side = clamp(((geo.vertical ? px - sim.start.x : py - sim.start.y) || 0) * 0.05, -3, 3);
		sim.offset.x += ((geo.vertical ? side : away) - sim.offset.x) * smooth(dt, 0.05);
		sim.offset.y += ((geo.vertical ? away : side) - sim.offset.y) * smooth(dt, 0.05);

		const slack = Math.hypot(sim.offset.x, sim.offset.y);
		let intactLeft = 0;
		geo.bridges.forEach((bridge, i) => {
			if (sim.snapped[i]) return;
			const lever = Math.abs(bridge.mid - sim.hingeAcross);
			if (2 * lever * Math.sin(sim.angle / 2) + slack > stretch || sim.angle >= limit) {
				sim.snapped[i] = true;
				sim.snapAt[i] = now;
				sim.recoilVel -= 560 / geo.bridges.length;
			} else intactLeft++;
		});
		if (intactLeft === 0) {
			sim.phase = 'free';
			sim.recoilVel -= 150;
		}
	}

	function stepFree(dt: number) {
		const limit = radians(tearAngle);
		const cos = Math.cos(sim.angle * sim.sign);
		const sin = Math.sin(sim.angle * sim.sign);
		const gx = sim.grab.x - sim.hinge.x;
		const gy = sim.grab.y - sim.hinge.y;
		// keep the grabbed spot of the stub under the pointer
		const wantX = sim.point.x - sim.hinge.x - (gx * cos - gy * sin);
		const wantY = sim.point.y - sim.hinge.y - (gx * sin + gy * cos);
		sim.offset.x += (wantX - sim.offset.x) * smooth(dt, 0.045);
		sim.offset.y += (wantY - sim.offset.y) * smooth(dt, 0.045);
		const hang = limit * 0.55 + clamp(sim.pointerVel.x * 0.0009 * sim.sign, -0.3, 0.3);
		sim.angle += (hang - sim.angle) * smooth(dt, 0.12);
	}

	function stepDrop(dt: number) {
		sim.age += dt;
		sim.vel.y += gravity * dt;
		sim.offset.x += sim.vel.x * dt;
		sim.offset.y += sim.vel.y * dt;
		sim.angle += sim.spin * dt;
		if (sim.age > 0.16) sim.fade = clamp(1 - (sim.age - 0.16) / 0.42, 0, 1);
		if (sim.fade <= 0) {
			sim.phase = 'idle';
			finish();
		}
	}

	function stepReturn(dt: number) {
		sim.angleVel += (-300 * sim.angle - 24 * sim.angleVel) * dt;
		sim.angle += sim.angleVel * dt;
		sim.offset.x -= sim.offset.x * smooth(dt, 0.07);
		sim.offset.y -= sim.offset.y * smooth(dt, 0.07);
		if (Math.abs(sim.angle) < 0.0008 && Math.abs(sim.angleVel) < 0.01 && Math.hypot(sim.offset.x, sim.offset.y) < 0.05) {
			Object.assign(sim, { angle: 0, angleVel: 0, phase: 'idle' as Phase });
			sim.offset = { x: 0, y: 0 };
		}
	}

	function step(now: number) {
		const dt = clamp((now - sim.last) / 1000, 0.001, 0.034);
		sim.last = now;
		if (sim.phase === 'held') stepHeld(dt, now);
		else if (sim.phase === 'free') stepFree(dt);
		else if (sim.phase === 'drop') stepDrop(dt);
		else if (sim.phase === 'return') stepReturn(dt);

		sim.recoilVel += (-520 * sim.recoil - 30 * sim.recoilVel) * dt;
		sim.recoil += sim.recoilVel * dt;
		const busy = paint(now);
		const moving = Math.abs(sim.recoil) > 0.02 || Math.abs(sim.recoilVel) > 0.5;
		if (sim.phase !== 'idle' || moving || busy) {
			sim.frame = requestAnimationFrame(step);
			return;
		}
		sim.recoil = sim.recoilVel = 0;
		paint(now);
		sim.frame = 0;
	}

	function run() {
		if (sim.frame) return;
		sim.last = performance.now();
		sim.frame = requestAnimationFrame(step);
	}

	function reset() {
		cancelAnimationFrame(sim.frame);
		Object.assign(sim, {
			frame: 0,
			phase: 'idle' as Phase,
			pointerId: null,
			angle: 0,
			angleVel: 0,
			fade: 1,
			age: 0,
			recoil: 0,
			recoilVel: 0,
			snapped: [],
			snapAt: [],
			span: []
		});
		sim.offset = { x: 0, y: 0 };
		stubEl.style.visibility = '';
		paint(performance.now());
	}

	// follow the torn state, also when it is controlled from outside
	$effect(() => {
		const done = used;
		untrack(() => {
			if (!done) {
				instant = false;
				reset();
			} else if (sim.phase === 'idle') stubEl.style.visibility = 'hidden';
		});
	});

	$effect(() => {
		void geo;
		untrack(reset);
		return () => cancelAnimationFrame(sim.frame);
	});

	/** Pointer position in the ticket's own, unscaled coordinates. */
	function local(event: PointerEvent): Point {
		const box = stage.getBoundingClientRect();
		const scale = box.width / width || 1;
		return { x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale };
	}

	function tearNow() {
		cancelAnimationFrame(sim.frame);
		sim.frame = 0;
		sim.phase = 'idle';
		instant = true;
		finish();
	}

	function grab(event: PointerEvent & { currentTarget: HTMLDivElement }) {
		if (disabled || used || event.button !== 0 || sim.pointerId !== null || sim.phase === 'drop') return;
		try {
			event.currentTarget.setPointerCapture(event.pointerId);
		} catch {
			// capture is optional; the stub still follows while the pointer stays over it
		}
		const point = local(event);
		sim.pointerId = event.pointerId;
		sim.start = point;
		sim.point = point;
		sim.pointerTime = performance.now();
		sim.pointerVel = { x: 0, y: 0 };

		if (sim.angle < 0.01) {
			// hinge on the end of the perforation farthest from where the stub was grabbed
			const far = (geo.vertical ? point.x : point.y) < geo.cross / 2;
			const end = geo.ends[far ? 1 : 0];
			sim.sign = (far ? 1 : -1) * (geo.vertical ? -1 : 1);
			sim.hinge = { x: end.x, y: end.y };
			sim.hingeAcross = end.across;
			stubEl.style.transformOrigin = `${end.x}px ${end.y}px`;
		}
		const cos = Math.cos(-sim.angle * sim.sign);
		const sin = Math.sin(-sim.angle * sim.sign);
		const ux = point.x - sim.offset.x - sim.hinge.x;
		const uy = point.y - sim.offset.y - sim.hinge.y;
		sim.grab = { x: sim.hinge.x + ux * cos - uy * sin, y: sim.hinge.y + ux * sin + uy * cos };
		sim.grabAngle = Math.atan2(sim.grab.y - sim.hinge.y, sim.grab.x - sim.hinge.x) - (sim.angle * sim.sign) / 0.92;
		sim.phase = 'held';
		sim.angleVel = 0;
		tiltX.set(0);
		tiltY.set(0);
		grabbing = true;
		run();
	}

	function drag(event: PointerEvent) {
		if (sim.pointerId !== event.pointerId) return;
		const point = local(event);
		const now = performance.now();
		const dt = Math.max(0.004, (now - sim.pointerTime) / 1000);
		sim.pointerVel.x += ((point.x - sim.point.x) / dt - sim.pointerVel.x) * 0.35;
		sim.pointerVel.y += ((point.y - sim.point.y) / dt - sim.pointerVel.y) * 0.35;
		sim.pointerTime = now;
		sim.point = point;
		// without motion, a short drag is enough to tear the stub off at once
		if (reduce && Math.hypot(point.x - sim.start.x, point.y - sim.start.y) > 28) {
			sim.pointerId = null;
			grabbing = false;
			tearNow();
		}
	}

	function release(event: PointerEvent & { currentTarget: HTMLDivElement }) {
		if (sim.pointerId !== event.pointerId) return;
		sim.pointerId = null;
		try {
			if (event.currentTarget.hasPointerCapture(event.pointerId))
				event.currentTarget.releasePointerCapture(event.pointerId);
		} catch {
			// already released
		}
		grabbing = false;
		if (sim.phase === 'free') {
			// let go while moving and the stub is thrown; let go standing still and it just drops
			const still = performance.now() - sim.pointerTime > 80;
			sim.vel = { x: still ? 0 : clamp(sim.pointerVel.x, -1600, 1600), y: still ? 0 : clamp(sim.pointerVel.y, -1600, 1200) };
			sim.spin = clamp(sim.vel.x * 0.004, -6, 6) + 1.2 * sim.sign;
			sim.age = 0;
			sim.phase = 'drop';
		} else if (sim.phase === 'held') sim.phase = 'return';
		run();
	}

	function onkeydown(event: KeyboardEvent) {
		if (disabled || used || (event.key !== 'Enter' && event.key !== ' ')) return;
		event.preventDefault();
		if (!event.repeat) tearNow();
	}
</script>

{#snippet fill(content: Content)}
	{#if typeof content === 'function'}{@render content()}{:else}{content ?? ''}{/if}
{/snippet}

<div
	bind:this={root}
	class={['tear-ticket', className]}
	data-used={used || undefined}
	data-orientation={orientation}
	data-shift={used && recenter ? (vertical ? 'y' : 'x') : undefined}
	data-instant={instant || undefined}
	data-grabbing={grabbing || undefined}
	data-disabled={disabled || undefined}
	style:--tt-w="{width}px"
	style:--tt-h="{height}px"
	style:--tt-stub="{stubSize}px"
	style:--tt-bg={background}
	style:--tt-stub-bg={stubBackground || background}
	style:--tt-ink={color}
	style:--tt-edge={borderColor || `color-mix(in srgb, ${color} 16%, transparent)`}
	style:--tt-edge-w={borderWidth}
	style:--tt-parallax="{parallax}px"
	style:--tt-depth={depth}
	style:--tt-perspective="{perspective}px"
	style:--tt-rotate="{rotate}deg"
	style:--tt-body-w="{vertical ? width : width - stubSize}px"
	style:--tt-body-h="{vertical ? height - stubSize : height}px"
	style:--tt-inset="{artInset}px"
	style:--tt-span={artSpan}
	style:--tt-art-radius="{imageRadius}px"
	style:--tt-fit={fit}
	style:height="{height * fit}px"
>
	<div bind:this={stage} class="stage">
		<div class="plane">
			<div bind:this={body} class="body">
				{#if border}
					<svg class="edge" viewBox="0 0 {width} {height}" aria-hidden="true">
						<path d={geo.bodyOutline}></path>
					</svg>
				{/if}
				<div class="face" style:clip-path="path('{geo.body}')">
					{#if image}
						<div class="art">
							<img src={image} alt={imageAlt} draggable="false" />
							{#if scrim}<div class="scrim"></div>{/if}
						</div>
					{/if}
					<div class="ink">{@render fill(children)}</div>
				</div>
			</div>
			<svg bind:this={fibreLayer} class="fibres" aria-hidden="true">
				{#each geo.bridges as _, i (i)}
					<path></path>
					<path></path>
				{/each}
			</svg>
			<div
				bind:this={stubEl}
				class="stub"
				role="button"
				tabindex={disabled || used ? -1 : 0}
				aria-label={ariaLabel}
				aria-hidden={used || undefined}
				aria-disabled={disabled || undefined}
				onpointerdown={grab}
				onpointermove={drag}
				onpointerup={release}
				onpointercancel={release}
				onlostpointercapture={release}
				{onkeydown}
				ondragstart={(event) => event.preventDefault()}
			>
				{#if border}
					<svg class="edge" viewBox="0 0 {width} {height}" aria-hidden="true">
						<path d={geo.stubOutline}></path>
					</svg>
				{/if}
				<div class="stub-face" style:clip-path="path('{geo.stub}')">
					<div class="stub-content">{@render fill(stub)}</div>
				</div>
			</div>
		</div>
	</div>
	<span class="sr-only" role="status">{used ? 'Sudah disobek' : ''}</span>
</div>

<style>
	.tear-ticket {
		position: relative;
		width: var(--tt-w);
		max-width: 100%;
		color: var(--tt-ink);
		user-select: none;
		-webkit-tap-highlight-color: transparent;
		-webkit-touch-callout: none;
	}
	.tear-ticket[data-disabled] {
		opacity: 0.6;
	}
	.stage {
		position: absolute;
		top: 0;
		left: 0;
		width: var(--tt-w);
		height: var(--tt-h);
		transform: scale(var(--tt-fit));
		transform-origin: top left;
		transition: transform 650ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	[data-shift='x'] .stage {
		transform: translateX(calc(var(--tt-stub) * var(--tt-fit) / 2)) scale(var(--tt-fit));
	}
	[data-shift='y'] .stage {
		transform: translateY(calc(var(--tt-stub) * var(--tt-fit) / 2)) scale(var(--tt-fit));
	}
	[data-instant] .stage {
		transition-duration: 0ms;
	}
	.plane {
		position: absolute;
		inset: 0;
		transform: perspective(var(--tt-perspective)) rotate(var(--tt-rotate))
			rotateX(calc(var(--tt-rx, 0) * 1deg)) rotateY(calc(var(--tt-ry, 0) * 1deg));
	}
	.body {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.edge,
	.fibres {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
	}
	.edge path {
		fill: none;
		stroke: var(--tt-edge);
		stroke-width: var(--tt-edge-w);
	}
	.fibres path {
		fill: none;
		opacity: 0;
		stroke: var(--tt-bg);
		stroke-linecap: round;
	}
	.face {
		position: absolute;
		inset: 0;
		background: var(--tt-bg);
		pointer-events: auto;
	}
	.art {
		position: absolute;
		top: var(--tt-inset);
		left: var(--tt-inset);
		width: calc(var(--tt-body-w) - var(--tt-inset) * 2);
		height: calc(var(--tt-body-h) * var(--tt-span) - var(--tt-inset) * 2);
		overflow: hidden;
		border-radius: var(--tt-art-radius);
	}
	.art img {
		position: absolute;
		top: calc(var(--tt-parallax) * -1);
		left: calc(var(--tt-parallax) * -1);
		width: calc(100% + var(--tt-parallax) * 2);
		height: calc(100% + var(--tt-parallax) * 2);
		max-width: none;
		object-fit: cover;
		-webkit-user-drag: none;
		transform: translate(
			calc(var(--tt-ry, 0) * var(--tt-depth) * -1px),
			calc(var(--tt-rx, 0) * var(--tt-depth) * 1px)
		);
		transition: filter 700ms ease;
	}
	[data-used] .art img {
		filter: grayscale(1) brightness(0.75);
	}
	[data-instant] .art img {
		transition-duration: 0ms;
	}
	.scrim {
		position: absolute;
		inset: 0;
		background: linear-gradient(
			to top,
			var(--tt-bg) 0%,
			color-mix(in srgb, var(--tt-bg) 72%, transparent) 30%,
			color-mix(in srgb, var(--tt-bg) 18%, transparent) 58%,
			transparent 80%
		);
	}
	.ink {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 0;
		width: calc(var(--tt-w) - var(--tt-stub));
		transform: translate(
			calc(var(--tt-ry, 0) * var(--tt-depth) * 0.22px),
			calc(var(--tt-rx, 0) * var(--tt-depth) * -0.22px)
		);
		transition: opacity 500ms ease;
	}
	[data-orientation='vertical'] .ink {
		bottom: auto;
		width: 100%;
		height: calc(var(--tt-h) - var(--tt-stub));
	}
	[data-used] .ink {
		opacity: 0.55;
	}
	[data-instant] .ink {
		transition-duration: 0ms;
	}
	.stub {
		position: absolute;
		inset: 0;
		outline: none;
		pointer-events: none;
		will-change: transform;
	}
	.stub:focus-visible {
		filter: drop-shadow(0 0 1px var(--nu-brand-300, #6fddad)) drop-shadow(0 0 2px var(--nu-brand-300, #6fddad));
	}
	.stub-face {
		position: absolute;
		inset: 0;
		background: var(--tt-stub-bg);
		cursor: grab;
		pointer-events: auto;
		touch-action: none;
	}
	[data-grabbing] .stub-face {
		cursor: grabbing;
	}
	[data-disabled] .stub-face {
		cursor: default;
	}
	.stub-content {
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		width: var(--tt-stub);
	}
	[data-orientation='vertical'] .stub-content {
		top: auto;
		left: 0;
		width: auto;
		height: var(--tt-stub);
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@media (prefers-reduced-motion: reduce) {
		.stage {
			transition: none;
		}
	}
</style>
