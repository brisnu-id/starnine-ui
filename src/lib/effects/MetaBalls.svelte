<script module lang="ts">
	export type MetaBallsVariant = 'solid' | 'outline' | 'contour';
	export type MetaBallsMotion = 'orbit' | 'drift' | 'lava';

	/** Velocity and squash (a, b) with their rates, shared by the balls and the cursor. */
	interface Body {
		vx: number;
		vy: number;
		a: number;
		b: number;
		va: number;
		vb: number;
	}

	/** Intro progress: size from 0 to 1, and seconds since it began (Infinity when skipped). */
	interface Look {
		size: number;
		time: number;
	}

	const MAX_BALLS = 50;
	const SLOTS = MAX_BALLS + 1;
	const VARIANTS: Record<MetaBallsVariant, number> = { solid: 0, outline: 1, contour: 2 };
	// share of a ball's radius that shows as the blob edge
	const VISIBLE = 0.877;

	const fract = (x: number) => x - Math.floor(x);
	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smoothstep = (a: number, b: number, x: number) => {
		const t = clamp((x - a) / (b - a), 0, 1);
		return t * t * (3 - 2 * t);
	};
	const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
	const easeInOut = (t: number) => {
		const x = clamp(t, 0, 1);
		return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
	};

	const hash31 = (p: number) => {
		const r = [p * 0.1031, p * 0.103, p * 0.0973].map(fract);
		const dot = r[0] * (r[1] + 33.33) + r[1] * (r[2] + 33.33) + r[2] * (r[0] + 33.33);
		return r.map((value) => fract(value + dot));
	};
	const hash33 = (v: number[]) => {
		const p = [v[0] * 0.1031, v[1] * 0.103, v[2] * 0.0973].map(fract);
		const dot = p[0] * (p[1] + 33.33) + p[1] * (p[0] + 33.33) + p[2] * (p[2] + 33.33);
		const q = p.map((value) => fract(value + dot));
		return [fract((q[0] + q[1]) * q[2]), fract((q[0] + q[0]) * q[1]), fract((q[1] + q[0]) * q[0])];
	};

	const rgb = (color: string): [number, number, number] => {
		let hex = String(color || '')
			.trim()
			.replace('#', '');
		if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
		if (!/^[0-9a-f]{6}/i.test(hex)) return [1, 1, 1];
		return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
	};

	/** A ball's fixed traits, seeded by its index so every mount looks the same. */
	function createBall(index: number) {
		const h1 = hash31(index + 1);
		const h2 = hash33(h1);
		return {
			start: h1[0] * Math.PI * 2,
			rate: 0.1 * Math.PI + h1[1] * 0.3 * Math.PI,
			reach: 5 + h1[1] * 5,
			toggle: Math.floor(h2[0] * 2),
			radius: 0.5 + h2[2] * 1.5,
			lane: h2[1] * 2 - 1,
			rise: 0.55 + h1[2] * 0.7,
			sway: h2[0] * Math.PI * 2,
			delay: 0.1 + fract(h1[2] * 7.31 + h2[1] * 3.17) * 0.55,
			// position and velocity, the force on it, and its anchor with the anchor's velocity
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
			fx: 0,
			fy: 0,
			ax: 0,
			ay: 0,
			avx: 0,
			avy: 0,
			a: 0,
			b: 0,
			va: 0,
			vb: 0
		};
	}
	type Ball = ReturnType<typeof createBall>;

	const vertex = /* glsl */ `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

	// each ball is an inverse-square field, sheared by its squash matrix; the cursor is the last slot
	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uScale;
uniform vec4 uBalls[${SLOTS}];
uniform vec4 uShapes[${SLOTS}];
uniform int uCount;
uniform float uGamma;
uniform float uThreshold;
uniform vec3 uColor;
uniform vec3 uCursorColor;
uniform int uVariant;
uniform float uLine;
uniform float uSpacing;
uniform float uRings;
uniform float uOpaque;
out vec4 outColor;

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) * uScale;
  float field = 0.0;
  float tint = 0.0;
  float mass = 0.0;
  vec2 grad = vec2(0.0);
  bool classic = abs(uGamma - 1.0) < 0.001;
  for (int i = 0; i < ${SLOTS}; i++) {
    if (i >= uCount) break;
    vec4 ball = uBalls[i];
    vec4 shape = uShapes[i];
    vec2 d = p - ball.xy;
    vec2 q = vec2(shape.x * d.x + shape.y * d.y, shape.y * d.x + shape.z * d.y);
    float qq = max(dot(q, q), ball.z * 1e-4 + 1e-12);
    float v = ball.z / qq;
    float w = classic ? v : pow(v, uGamma);
    field += w;
    float weight = w / (1.0 + w / uThreshold);
    mass += weight;
    tint += weight * ball.w;
    grad -= 2.0 * uGamma * w / qq * vec2(shape.x * q.x + shape.y * q.y, shape.y * q.x + shape.z * q.y);
  }
  // distance to the iso line in pixels, from the field and its slope
  float slope = max(length(grad) * uScale, 1e-8);
  vec3 color = mix(uColor, uCursorColor, mass > 0.0 ? clamp(tint / mass, 0.0, 1.0) : 0.0);
  float alpha;
  if (uVariant == 0) {
    alpha = field > 3.0 * uThreshold ? 1.0 : clamp((field - uThreshold) / slope + 0.5, 0.0, 1.0);
  } else if (uVariant == 1) {
    alpha = field > 3.0 * uThreshold ? 0.0 : clamp(0.5 * uLine + 0.5 - abs((field - uThreshold) / slope), 0.0, 1.0);
  } else {
    float rho = pow(max(field / uThreshold, 1e-6), -0.5 / uGamma);
    float rate = rho * slope / (2.0 * uGamma * max(field, 1e-8));
    float u = (rho - 1.0) / uSpacing;
    float ring = floor(u + 0.5);
    float gap = (u - ring) * uSpacing / max(rate, 1e-8);
    alpha = clamp(0.5 * uLine + 0.5 - abs(gap), 0.0, 1.0);
    alpha *= ring < -0.5 || ring > uRings + 0.5 ? 0.0 : 1.0 - ring / (uRings + 1.0);
    if (ring > 0.5) alpha *= smoothstep(uLine * 6.0, uLine * 12.0, uSpacing / max(rate, 1e-8));
  }
  outColor = vec4(color * alpha, uOpaque > 0.5 ? 1.0 : alpha);
}`;
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'color'> {
		/** Ball colour, as hex. */
		color?: string;
		/** Colour of the cursor ball, as hex; it blends where it merges. */
		cursorBallColor?: string;
		/** Pace of the motion. */
		speed?: number;
		enableMouseInteraction?: boolean;
		/** How quickly the cursor ball catches up with the pointer, 0 to 1. */
		hoverSmoothness?: number;
		/** Height of the scene in world units; higher makes the balls smaller. */
		animationSize?: number;
		/** Up to 50. */
		ballCount?: number;
		/** Spread of the orbits. */
		clumpFactor?: number;
		/** Radius of the cursor ball, in world units. */
		cursorBallSize?: number;
		/** Clear to transparent instead of black. */
		enableTransparency?: boolean;
		variant?: MetaBallsVariant;
		motion?: MetaBallsMotion;
		/** How far apart balls still bridge, 0 to 1. */
		gooeyness?: number;
		/** Pull between neighbouring balls, 0 to 1. */
		stickiness?: number;
		/** Squash along the direction of travel, 0 to 1. */
		stretch?: number;
		/** Jiggle after a squash, 0 to 1. */
		wobble?: number;
		/** Line width of the outline and contour variants, in px. */
		lineWidth?: number;
		/** Rings drawn by the contour variant. */
		rings?: number;
		/** Click to push the balls away from the pointer. */
		clickBurst?: boolean;
		/** Grow the balls in and fan them out on mount. */
		intro?: boolean;
		paused?: boolean;
		/** Pixel ratio, 0.5 to 2; the screen's when left out. */
		dpr?: number;
	}

	let {
		color = '#19b378',
		cursorBallColor = '#19b378',
		speed = 0.3,
		enableMouseInteraction = true,
		hoverSmoothness = 0.1,
		animationSize = 30,
		ballCount = 15,
		clumpFactor = 1,
		cursorBallSize = 3,
		enableTransparency = false,
		variant = 'solid',
		motion = 'orbit',
		gooeyness = 0.5,
		stickiness = 0.5,
		stretch = 0.5,
		wobble = 0.5,
		lineWidth = 1.5,
		rings = 4,
		clickBurst = true,
		intro = true,
		paused = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let redraw = () => {};

	// the loop skips drawing while paused, so a prop change asks for one frame
	$effect(() => {
		void [color, cursorBallColor, ballCount, cursorBallSize, animationSize, enableTransparency];
		void [variant, gooeyness, lineWidth, rings];
		redraw();
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			antialias: false,
			premultipliedAlpha: true
		});
		if (!gl) return;
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.bindAttribLocation(program, 0, 'position');
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		gl.useProgram(program);

		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const at: Record<string, WebGLUniformLocation | null> = {};
		for (const name of ['uResolution', 'uScale', 'uBalls', 'uShapes', 'uCount', 'uGamma', 'uThreshold'])
			at[name] = gl.getUniformLocation(program, name);
		for (const name of ['uColor', 'uCursorColor', 'uVariant', 'uLine', 'uSpacing', 'uRings', 'uOpaque'])
			at[name] = gl.getUniformLocation(program, name);

		const ballData = new Float32Array(SLOTS * 4);
		const shapeData = new Float32Array(SLOTS * 4);
		const balls = Array.from({ length: MAX_BALLS }, (_, index) => createBall(index));
		const idle = createBall(MAX_BALLS + 7);
		const cursor = { x: 0, y: 0, vx: 0, vy: 0, a: 0, b: 0, va: 0, vb: 0 };
		const pulse = { value: 0, velocity: 0 };
		const pointer = { x: 0, y: 0, inside: false };
		const view = { width: 1, height: 1, ratio: 1 };
		// with reduced motion the orbits hold still; the cursor ball still follows the pointer
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		let cursorReady = false;
		let phase = 0;
		let clock = 0;
		let introAt = untrack(() => intro) && !still ? 0 : -1;
		let visible = true;
		let frame = 0;
		let last = 0;
		let dirty = true;
		let resizePending = true;

		const count = () => clamp(Math.round(ballCount), 0, MAX_BALLS);
		const pixelRatio = () => clamp(dpr ?? devicePixelRatio ?? 1, 0.5, 2);

		const applyResize = () => {
			const rect = container.getBoundingClientRect();
			view.width = Math.max(1, rect.width);
			view.height = Math.max(1, rect.height);
			view.ratio = pixelRatio();
			canvas.width = Math.max(1, Math.round(view.width * view.ratio));
			canvas.height = Math.max(1, Math.round(view.height * view.ratio));
			gl.viewport(0, 0, canvas.width, canvas.height);
			dirty = true;
		};

		const toWorld = (clientX: number, clientY: number) => {
			const rect = container.getBoundingClientRect();
			const scale = animationSize / Math.max(1, rect.height);
			return {
				x: (clientX - rect.left - rect.width / 2) * scale,
				y: (rect.top + rect.height / 2 - clientY) * scale,
				inside:
					clientX >= rect.left &&
					clientX <= rect.right &&
					clientY >= rect.top &&
					clientY <= rect.bottom
			};
		};

		const presence = (): Look => {
			if (introAt < 0) return { size: 1, time: Infinity };
			const time = clock - introAt;
			return { size: easeOut(time / 0.5), time };
		};
		// each ball fans out from the centre after its own delay
		const release = (ball: Ball, look: Look) =>
			look.time === Infinity ? 1 : easeInOut((look.time - ball.delay) / 1.15);

		/** Where the motion wants a ball to be, scaled toward the centre by `spread`. */
		const anchor = (ball: Ball, spread: number): [number, number] => {
			const halfWidth = (animationSize * view.width) / view.height / 2;
			const halfHeight = animationSize / 2;
			const clump = Math.min(1.25, clumpFactor);
			if (motion === 'lava') {
				const cycle = Math.sin(phase * ball.rise * 1.6 + ball.start);
				const x =
					ball.lane * halfWidth * 0.8 * clump +
					Math.sin(phase * 0.5 * ball.rise + ball.sway) * halfWidth * 0.06;
				const y = Math.sign(cycle) * Math.pow(Math.abs(cycle), 0.55) * halfHeight * 0.9;
				return [x * spread, y * spread];
			}
			if (motion === 'drift') {
				const x = Math.sin(phase * ball.rise * 0.9 + ball.start) * halfWidth * 0.84 * clump;
				const y = Math.sin(phase * ball.rate * 1.3 + ball.sway) * halfHeight * 0.78 * clump;
				return [x * spread, y * spread];
			}
			const t = phase * ball.rate;
			const angle = ball.start + t;
			return [
				Math.cos(angle) * ball.reach * clumpFactor * spread,
				Math.sin(angle + t * ball.toggle) * ball.reach * clumpFactor * spread
			];
		};

		/** Springs the squash toward a stretch along the velocity. */
		const deform = (body: Body, h: number) => {
			const pace = Math.hypot(body.vx, body.vy);
			const amount = 0.6 * stretch * Math.tanh(pace / 14);
			let ta = 0;
			let tb = 0;
			if (pace > 1e-4) {
				ta = (amount * (body.vx * body.vx - body.vy * body.vy)) / (pace * pace);
				tb = (amount * 2 * body.vx * body.vy) / (pace * pace);
			}
			const omega = 13;
			const zeta = 0.85 - 0.68 * clamp(wobble, 0, 1);
			body.va += (omega * omega * (ta - body.a) - 2 * zeta * omega * body.va) * h;
			body.vb += (omega * omega * (tb - body.b) - 2 * zeta * omega * body.vb) * h;
			body.a += body.va * h;
			body.b += body.vb * h;
		};

		/** Field exponent and iso level for the goo amount, and how far a bridge reaches. */
		const bridge = () => {
			const goo = clamp(gooeyness, 0, 1);
			const gamma = goo < 0.5 ? 1 + (0.5 - goo) * 1.2 : 1 - (goo - 0.5) * 0.5;
			return { gamma, threshold: Math.pow(1.3, gamma), reach: Math.pow(2, 0.5 / gamma) };
		};

		/** Pair force: a hard push inside `core`, a soft pull from there out to `far`. */
		const pairForce = (distance: number, core: number, far: number, push: number, pull: number) => {
			if (distance < core) return -push * (core - distance);
			const t = (distance - core) / (far - core);
			return pull * smoothstep(0, 0.6, t) * (1 - smoothstep(0.82, 1, t));
		};

		const step = (h: number, total: number, look: Look) => {
			const { reach } = bridge();
			const pull = 36 * clamp(stickiness, 0, 1);
			const cursorRadius = cursorBallSize * VISIBLE * look.size * (1 + pulse.value);
			if (!still) phase += h * speed;

			for (let i = 0; i < total; i++) {
				const ball = balls[i];
				const [x, y] = anchor(ball, release(ball, look));
				ball.avx = clamp((x - ball.ax) / h, -40, 40);
				ball.avy = clamp((y - ball.ay) / h, -40, 40);
				ball.ax = x;
				ball.ay = y;
				ball.fx = 20 * (x - ball.x) - 5.4 * (ball.vx - ball.avx);
				ball.fy = 20 * (y - ball.y) - 5.4 * (ball.vy - ball.avy);
			}

			for (let i = 0; i < total; i++) {
				const p = balls[i];
				const rp = p.radius * VISIBLE * look.size;
				const mp = rp * rp + 0.05;
				for (let j = i + 1; j < total; j++) {
					const q = balls[j];
					const rq = q.radius * VISIBLE * look.size;
					const dx = q.x - p.x;
					const dy = q.y - p.y;
					const distance = Math.hypot(dx, dy) || 1e-4;
					const far = (rp + rq) * reach;
					if (distance >= far) continue;
					const core = (rp + rq) * 0.62;
					const force = pairForce(distance, core, far, 60, pull * Math.min(rp, rq));
					const nx = dx / distance;
					const ny = dy / distance;
					const mq = rq * rq + 0.05;
					p.fx += (nx * force) / mp;
					p.fy += (ny * force) / mp;
					q.fx -= (nx * force) / mq;
					q.fy -= (ny * force) / mq;
				}
				const dx = cursor.x - p.x;
				const dy = cursor.y - p.y;
				const distance = Math.hypot(dx, dy) || 1e-4;
				const far = (rp + cursorRadius) * reach;
				if (distance < far) {
					const core = (rp + cursorRadius) * 0.62;
					const force = pairForce(distance, core, far, 140, pull * 0.6 * rp);
					p.fx += ((dx / distance) * force) / mp;
					p.fy += ((dy / distance) * force) / mp;
				}
			}

			for (let i = 0; i < total; i++) {
				const ball = balls[i];
				ball.vx += ball.fx * h;
				ball.vy += ball.fy * h;
				ball.x += ball.vx * h;
				ball.y += ball.vy * h;
				deform(ball, h);
				const sum = ball.x + ball.y + ball.vx + ball.vy + ball.a + ball.b + ball.va + ball.vb;
				if (!Number.isFinite(sum))
					Object.assign(ball, { x: ball.ax, y: ball.ay, vx: 0, vy: 0, a: 0, b: 0, va: 0, vb: 0 });
			}
		};

		const moveCursor = (dt: number, look: Look) => {
			let tx: number;
			let ty: number;
			if (pointer.inside && enableMouseInteraction) [tx, ty] = [pointer.x, pointer.y];
			else {
				// on its own the cursor ball wanders, easing out after the intro
				const out = look.time === Infinity ? 1 : easeInOut((look.time - 0.75) / 1.3);
				if (motion === 'lava' || motion === 'drift') [tx, ty] = anchor(idle, out);
				else {
					const halfWidth = (animationSize * view.width) / view.height / 2;
					const halfHeight = animationSize / 2;
					tx = Math.cos(clock * speed) * halfWidth * 0.3 * out;
					ty = Math.sin(clock * speed) * halfHeight * 0.3 * out;
				}
			}
			if (!cursorReady) {
				cursor.x = tx;
				cursor.y = ty;
				cursorReady = true;
			}
			const follow = 1 - Math.pow(1 - clamp(hoverSmoothness, 0.001, 1), dt * 60);
			const nx = cursor.x + (tx - cursor.x) * follow;
			const ny = cursor.y + (ty - cursor.y) * follow;
			const blend = 1 - Math.exp(-dt / 0.05);
			cursor.vx += ((nx - cursor.x) / Math.max(dt, 1e-4) - cursor.vx) * blend;
			cursor.vy += ((ny - cursor.y) / Math.max(dt, 1e-4) - cursor.vy) * blend;
			cursor.x = nx;
			cursor.y = ny;
		};

		const burst = (x: number, y: number) => {
			const radius = animationSize * 0.45;
			for (let i = 0; i < count(); i++) {
				const ball = balls[i];
				const dx = ball.x - x;
				const dy = ball.y - y;
				const distance = Math.hypot(dx, dy) || 1e-4;
				if (distance > radius) continue;
				const kick = 72 * Math.pow(1 - distance / radius, 1.2);
				// mostly outward with a little swirl
				ball.vx += (dx / distance) * kick - (dy / distance) * kick * 0.3;
				ball.vy += (dy / distance) * kick + (dx / distance) * kick * 0.3;
			}
			pulse.velocity += 9;
		};

		/** Writes the symmetric 2x2 squash matrix exp([a b; b -a]) for the shader. */
		const writeShape = (body: Body, offset: number) => {
			const m = Math.hypot(body.a, body.b);
			const c = Math.cosh(m);
			const k = m > 1e-6 ? Math.sinh(m) / m : 1;
			shapeData.set([c - k * body.a, -k * body.b, c + k * body.a, 0], offset);
		};

		const draw = () => {
			const total = count();
			const look = presence();
			const { gamma, threshold } = bridge();
			for (let i = 0; i < total; i++) {
				const ball = balls[i];
				const radius = ball.radius * look.size;
				ballData.set([ball.x, ball.y, radius * radius, 0], i * 4);
				writeShape(ball, i * 4);
			}
			const cursorRadius = cursorBallSize * look.size * (1 + pulse.value);
			ballData.set([cursor.x, cursor.y, cursorRadius * cursorRadius, 1], total * 4);
			writeShape(cursor, total * 4);

			gl.uniform2f(at.uResolution, canvas.width, canvas.height);
			gl.uniform1f(at.uScale, animationSize / canvas.height);
			gl.uniform4fv(at.uBalls, ballData);
			gl.uniform4fv(at.uShapes, shapeData);
			gl.uniform1i(at.uCount, total + 1);
			gl.uniform1f(at.uGamma, gamma);
			gl.uniform1f(at.uThreshold, threshold);
			gl.uniform3fv(at.uColor, rgb(color));
			gl.uniform3fv(at.uCursorColor, rgb(cursorBallColor));
			gl.uniform1i(at.uVariant, VARIANTS[variant] ?? 0);
			gl.uniform1f(at.uLine, Math.max(0.25, lineWidth) * view.ratio);
			gl.uniform1f(at.uSpacing, 0.28);
			gl.uniform1f(at.uRings, clamp(Math.round(rings), 0, 12));
			gl.uniform1f(at.uOpaque, enableTransparency ? 0 : 1);
			gl.clearColor(0, 0, 0, enableTransparency ? 0 : 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			dirty = false;
		};

		const tick = (now: number) => {
			frame = 0;
			if (resizePending || pixelRatio() !== view.ratio) {
				resizePending = false;
				applyResize();
			}
			if (!visible) return;
			const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
			last = now;
			if (!paused && dt > 1e-4) {
				if (!still) clock += dt;
				const total = count();
				const look = presence();
				moveCursor(dt, look);
				// the forces are stiff: step them at 240 Hz
				const steps = Math.max(1, Math.ceil(dt * 240));
				for (let i = 0; i < steps; i++) step(dt / steps, total, look);
				deform(cursor, dt);
				pulse.velocity += (-170 * pulse.value - 2 * 0.42 * 13 * pulse.velocity) * dt;
				pulse.value = Math.max(-0.4, pulse.value + pulse.velocity * dt);
				dirty = true;
			}
			if (dirty) draw();
			frame = requestAnimationFrame(tick);
		};
		const start = () => {
			if (frame || !visible) return;
			last = 0;
			frame = requestAnimationFrame(tick);
		};

		const onMove = (event: PointerEvent) => {
			Object.assign(pointer, toWorld(event.clientX, event.clientY));
		};
		const onOut = (event: PointerEvent) => {
			if (!event.relatedTarget) pointer.inside = false;
		};
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};
		const onDown = (event: PointerEvent) => {
			if (!clickBurst || !enableMouseInteraction || paused || still || event.button !== 0) return;
			const point = toWorld(event.clientX, event.clientY);
			if (point.inside) burst(point.x, point.y);
		};

		if (still) {
			// no fan-out: put the balls straight where they rest
			applyResize();
			for (const ball of balls) {
				[ball.ax, ball.ay] = anchor(ball, 1);
				ball.x = ball.ax;
				ball.y = ball.ay;
			}
		}

		const resizer = new ResizeObserver(() => {
			resizePending = true;
			start();
		});
		resizer.observe(container);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) start();
		});
		watcher.observe(container);
		const listeners = [
			['pointermove', onMove],
			['pointerdown', onDown],
			['pointerout', onOut],
			['pointerup', onUp],
			['pointercancel', onUp]
		] as const;
		for (const [type, listener] of listeners) addEventListener(type, listener, { passive: true });

		redraw = () => (dirty = true);
		start();

		return () => {
			cancelAnimationFrame(frame);
			resizer.disconnect();
			watcher.disconnect();
			for (const [type, listener] of listeners) removeEventListener(type, listener);
			redraw = () => {};
			gl.deleteBuffer(buffer);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div bind:this={container} class={['meta-balls', className]} {...rest}>
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	.meta-balls {
		position: relative;
		width: 100%;
		height: 100%;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
