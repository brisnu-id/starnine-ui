<script module lang="ts">
	// each dot is an instanced quad, stretched along its velocity and snapped toward the grid axes
	const vertex = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aMotion;
layout(location = 2) in vec2 aState;
uniform vec2 uResolution;
uniform float uSize;
uniform float uSwell;
uniform float uStretch;
uniform float uGlow;
out vec2 vLocal;
out vec2 vPoint;
out float vLength;
out float vRadius;
out float vEnergy;

void main() {
  float energy = aState.x;
  float radius = 0.5 * uSize * aState.y * (1.0 + uSwell * energy);
  float speed = length(aMotion.zw);
  float angle = speed > 0.001 ? atan(aMotion.w, aMotion.z) : 0.0;
  float axis = floor(angle / 1.5707963 + 0.5) * 1.5707963;
  angle = axis + (angle - axis) * smoothstep(8.0, 70.0, speed);
  vec2 dir = vec2(cos(angle), sin(angle));
  float halfLength = min(uSize * 2.0, speed * uStretch * 0.02);
  float pad = radius * (1.0 + uGlow * energy * 2.5) + 2.0;
  vec2 local = aCorner * vec2(halfLength + pad, pad);
  vec2 point = aMotion.xy + dir * local.x + vec2(-dir.y, dir.x) * local.y;
  vLocal = local;
  vPoint = point;
  vLength = halfLength;
  vRadius = radius;
  vEnergy = energy;
  vec2 clip = point / uResolution * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vLocal;
in vec2 vPoint;
in float vLength;
in float vRadius;
in float vEnergy;
uniform vec2 uResolution;
uniform vec3 uBase;
uniform vec3 uActive;
uniform float uGlow;
uniform float uOpacity;
uniform float uFade;
uniform bool uSquare;
out vec4 outColor;

float ease(float t) {
  t = clamp(t, 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  float d;
  if (uSquare) {
    float corner = vRadius * 0.3;
    vec2 q = abs(vLocal) - vec2(vLength + vRadius, vRadius) + corner;
    d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
  } else {
    d = length(vec2(max(abs(vLocal.x) - vLength, 0.0), vLocal.y)) - vRadius;
  }
  float body = clamp(0.5 - d / max(fwidth(d), 0.0001), 0.0, 1.0);
  float halo = uGlow * vEnergy * 0.5 * exp(-max(d, 0.0) / max(vRadius * 1.3, 0.6));
  float alpha = body + (1.0 - body) * halo;
  vec3 color = mix(uBase, uActive, clamp(vEnergy * 1.2, 0.0, 1.0));
  if (uFade > 0.0) {
    vec2 edge = min(vPoint, uResolution - vPoint) / (uFade * 0.4 * min(uResolution.x, uResolution.y));
    alpha *= ease(edge.x) * ease(edge.y);
  }
  alpha *= uOpacity;
  outColor = vec4(color * alpha, alpha);
}`;

	/** Speed of a click shockwave, in px per second. */
	const SHOCK_SPEED = 650;
	const INTRO_SECONDS = 1.6;

	const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
	const ease = (t: number) => {
		const x = clamp(t);
		return x * x * x * (x * (x * 6 - 15) + 10);
	};
	const overshoot = (t: number) => 1 + (t - 1) ** 2 * (2.9 * (t - 1) + 1.9);

	const toRgb = (color: string) => {
		const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
		if (!match) return [1, 1, 1];
		const hex = match[1].length === 3 ? match[1].replace(/./g, (digit) => digit + digit) : match[1];
		return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
	};
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Diameter of a dot, in px. */
		dotSize?: number;
		/** Space between dots, in px. */
		gap?: number;
		/** Colour of a dot at rest, as a hex. */
		baseColor?: string;
		/** Colour of a moving dot, as a hex. */
		activeColor?: string;
		/** Reach of the pointer, in px. */
		proximity?: number;
		/** How hard the pointer flicks the dots. */
		strength?: number;
		/** Overshoot on the way back, 0 to 1. */
		bounce?: number;
		/** How much neighbouring dots drag each other along. */
		tension?: number;
		/** Time to settle back, in seconds. */
		returnDuration?: number;
		/** How far a click shockwave travels, in px. */
		shockRadius?: number;
		shockStrength?: number;
		/** How much a moving dot grows. */
		swell?: number;
		/** How much a moving dot smears along its path. */
		stretch?: number;
		glow?: number;
		shape?: 'circle' | 'square';
		/** Soft fade toward the edges, 0 to 1. */
		fade?: number;
		opacity?: number;
		/** Pop the dots in from the centre on mount. */
		intro?: boolean;
		mouseInteraction?: boolean;
		clickShock?: boolean;
		paused?: boolean;
		/** Pixel ratio cap; the screen's, up to 2, when left out. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		dotSize = 5,
		gap = 18,
		baseColor = '#0a5539',
		activeColor = '#6fddad',
		proximity = 140,
		strength = 1,
		bounce = 0.6,
		tension = 0.4,
		returnDuration = 0.8,
		shockRadius = 320,
		shockStrength = 5,
		swell = 0.8,
		stretch = 0.5,
		glow = 0.5,
		shape = 'circle',
		fade = 0,
		opacity = 1,
		intro = true,
		mouseInteraction = true,
		clickShock = true,
		paused = false,
		dpr,
		class: className,
		style
	}: Props = $props();

	let canvas: HTMLCanvasElement;
	let engine: { rebuild(): void; refresh(): void } | undefined;

	$effect(() => {
		const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
		if (!gl) return; // no WebGL2: leave the box empty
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
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return gl.deleteProgram(program);
		const locations = new Map<string, WebGLUniformLocation | null>();
		const uniform = (name: string) => {
			if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
			return locations.get(name)!;
		};

		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const corners = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, corners);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		// per dot: x, y, velocity x, velocity y, energy, intro scale
		const instanceBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0);
		gl.vertexAttribDivisor(1, 1);
		gl.enableVertexAttribArray(2);
		gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16);
		gl.vertexAttribDivisor(2, 1);
		gl.bindVertexArray(null);

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { width: 0, height: 0 };
		const grid = { count: 0, cols: 1, rows: 1, cell: 1, centerX: 0, centerY: 0, reach: 1 };
		let rest = new Float32Array(0);
		let offset = new Float32Array(0);
		let velocity = new Float32Array(0);
		let force = new Float32Array(0);
		let next = new Float32Array(0);
		let wave = new Float32Array(0);
		let energy = new Float32Array(0);
		let instances = new Float32Array(0);
		const pointer = { x: 0, y: 0, vx: 0, vy: 0, time: 0, inside: false, presence: 0 };
		const shocks: { x: number; y: number; start: number }[] = [];
		// null once the intro is over; -1 until the first frame stamps its start
		let introStart: number | null = untrack(() => intro) && !still ? -1 : null;
		let visible = true;
		let frame = 0;
		let last = 0;

		const rebuild = () => {
			const cell = Math.max(2, dotSize + gap);
			const cols = Math.max(1, Math.floor((view.width + gap) / cell));
			const rows = Math.max(1, Math.floor((view.height + gap) / cell));
			const startX = (view.width - (cols * cell - gap)) / 2 + dotSize / 2;
			const startY = (view.height - (rows * cell - gap)) / 2 + dotSize / 2;
			const count = cols * rows;
			rest = new Float32Array(count * 2);
			offset = new Float32Array(count * 2);
			velocity = new Float32Array(count * 2);
			force = new Float32Array(count * 2);
			next = new Float32Array(count * 2);
			wave = new Float32Array(count * 4);
			energy = new Float32Array(count);
			instances = new Float32Array(count * 6);
			for (let i = 0; i < count; i++) {
				rest[i * 2] = startX + (i % cols) * cell;
				rest[i * 2 + 1] = startY + Math.floor(i / cols) * cell;
			}
			Object.assign(grid, {
				count,
				cols,
				rows,
				cell,
				centerX: view.width / 2,
				centerY: view.height / 2,
				reach: Math.hypot(view.width, view.height) / 2
			});
			gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, instances.byteLength, gl.DYNAMIC_DRAW);
		};

		/** Springs every dot home, couples it to its neighbours and adds pointer and shock forces. */
		const step = (dt: number, now: number) => {
			const motion = still ? 0 : 1;
			const zeta = 1 - 0.85 * clamp(bounce);
			const omega = 4 / (zeta * Math.max(0.2, returnDuration));
			const stiffness = omega * omega;
			const damping = 2 * zeta * omega;
			const radius = Math.max(1, proximity);
			const speed = Math.hypot(pointer.vx, pointer.vy);
			const drive =
				mouseInteraction && pointer.inside ? 6500 * Math.tanh(speed / 900) * strength * motion : 0;
			const dirX = speed > 0.001 ? pointer.vx / speed : 0;
			const dirY = speed > 0.001 ? pointer.vy / speed : 0;
			const width = grid.cell * 1.4;
			const active = shocks.map((shock) => {
				const front = ((now - shock.start) / 1000) * SHOCK_SPEED;
				const power = ease(1 - front / Math.max(1, shockRadius));
				return { ...shock, front, amplitude: power * shockStrength * grid.cell * 0.24 * motion };
			});
			const coupling = (Math.max(0, tension) * 900) ** 2 / (grid.cell * grid.cell);
			const viscosity = Math.sqrt(coupling) * 0.06;
			// substeps keep the stiff springs stable at any frame rate
			const limit = Math.sqrt(stiffness + 8 * coupling) + damping + 8 * viscosity;
			const steps = Math.min(24, Math.max(1, Math.ceil(dt / Math.min(1 / 120, 1.2 / limit))));
			const h = dt / steps;

			for (let i = 0; i < grid.count; i++) {
				const rx = rest[i * 2];
				const ry = rest[i * 2 + 1];
				let ax = 0;
				let ay = 0;
				if (drive > 0) {
					const ex = rx + offset[i * 2] - pointer.x;
					const ey = ry + offset[i * 2 + 1] - pointer.y;
					const distance = Math.hypot(ex, ey);
					if (distance < radius) {
						const weight = ease(1 - distance / radius) * drive;
						const nx = distance > 0.001 ? ex / distance : 0;
						const ny = distance > 0.001 ? ey / distance : 0;
						ax += weight * (dirX + nx * 0.6);
						ay += weight * (dirY + ny * 0.6);
					}
				}
				let wx = 0;
				let wy = 0;
				let wvx = 0;
				let wvy = 0;
				for (const shock of active) {
					if (shock.amplitude <= 0) continue;
					const ex = rx - shock.x;
					const ey = ry - shock.y;
					const distance = Math.hypot(ex, ey);
					const u = (distance - shock.front) / width;
					if (Math.abs(u) >= 3 || distance <= 0.001) continue;
					const nx = ex / distance;
					const ny = ey / distance;
					const profile = Math.exp(-u * u);
					const push = shock.amplitude * profile;
					const rate = ((shock.amplitude * 2 * u * profile) / width) * SHOCK_SPEED;
					wx += nx * push;
					wy += ny * push;
					wvx += nx * rate;
					wvy += ny * rate;
					ax += nx * push * stiffness * 0.35;
					ay += ny * push * stiffness * 0.35;
				}
				force[i * 2] = ax;
				force[i * 2 + 1] = ay;
				wave[i * 4] = wx;
				wave[i * 4 + 1] = wy;
				wave[i * 4 + 2] = wvx;
				wave[i * 4 + 3] = wvy;
			}

			const { cols, rows } = grid;
			const stride = cols * 2;
			for (let n = 0; n < steps; n++) {
				for (let row = 0; row < rows; row++) {
					for (let col = 0; col < cols; col++) {
						const index = (row * cols + col) * 2;
						for (let at = index; at < index + 2; at++) {
							let a = force[at] - stiffness * offset[at] - damping * velocity[at];
							if (coupling > 0) {
								// pull toward the four neighbours' offsets and velocities
								let spread = -4 * offset[at];
								let drag = -4 * velocity[at];
								if (col > 0) {
									spread += offset[at - 2];
									drag += velocity[at - 2];
								}
								if (col < cols - 1) {
									spread += offset[at + 2];
									drag += velocity[at + 2];
								}
								if (row > 0) {
									spread += offset[at - stride];
									drag += velocity[at - stride];
								}
								if (row < rows - 1) {
									spread += offset[at + stride];
									drag += velocity[at + stride];
								}
								a += coupling * spread + viscosity * drag;
							}
							next[at] = velocity[at] + a * h;
						}
					}
				}
				for (let i = 0; i < offset.length; i++) {
					velocity[i] = next[i];
					offset[i] += velocity[i] * h;
				}
			}

			for (let i = 0; i < grid.count; i++) {
				const vx = velocity[i * 2] + wave[i * 4 + 2];
				const vy = velocity[i * 2 + 1] + wave[i * 4 + 3];
				const ox = offset[i * 2] + wave[i * 4];
				const oy = offset[i * 2 + 1] + wave[i * 4 + 1];
				energy[i] = Math.min(1, (Math.hypot(vx, vy) / 380) * 0.85 + (Math.hypot(ox, oy) / (grid.cell * 2.2)) * 0.35);
			}
			for (let i = shocks.length - 1; i >= 0; i--) {
				if (active[i].front > shockRadius + width * 3) shocks.splice(i, 1);
			}
			const decay = 1 - Math.exp(-dt / 0.08);
			pointer.vx -= pointer.vx * decay;
			pointer.vy -= pointer.vy * decay;
			const present = mouseInteraction && pointer.inside ? 1 : 0;
			pointer.presence += (present - pointer.presence) * (1 - Math.exp(-dt / 0.2));
		};

		const render = (now: number) => {
			const radius = Math.max(1, proximity);
			const introAge = introStart === null ? Infinity : introStart < 0 ? 0 : (now - introStart) / 1000;
			const introFront = introAge * grid.reach * 1.25;
			for (let i = 0; i < grid.count; i++) {
				const x = rest[i * 2] + offset[i * 2] + wave[i * 4];
				const y = rest[i * 2 + 1] + offset[i * 2 + 1] + wave[i * 4 + 1];
				let glowing = energy[i];
				if (pointer.presence > 0.001) {
					const distance = Math.hypot(x - pointer.x, y - pointer.y);
					if (distance < radius)
						glowing = Math.max(glowing, ease(1 - distance / radius) * 0.4 * pointer.presence);
				}
				let scale = 1;
				if (introStart !== null) {
					// a ring grows from the centre; dots pop in as it passes
					const distance = Math.hypot(rest[i * 2] - grid.centerX, rest[i * 2 + 1] - grid.centerY);
					const appear = clamp((introFront - distance) / (grid.cell * 4));
					scale = appear >= 1 ? 1 : Math.max(0, overshoot(appear));
					glowing = Math.max(glowing, Math.sin(appear * Math.PI) * 0.6);
				}
				instances[i * 6] = x;
				instances[i * 6 + 1] = y;
				instances[i * 6 + 2] = velocity[i * 2] + wave[i * 4 + 2];
				instances[i * 6 + 3] = velocity[i * 2 + 1] + wave[i * 4 + 3];
				instances[i * 6 + 4] = glowing;
				instances[i * 6 + 5] = scale;
			}
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.useProgram(program);
			gl.uniform2f(uniform('uResolution'), view.width, view.height);
			gl.uniform1f(uniform('uSize'), Math.max(0.5, dotSize));
			gl.uniform1f(uniform('uSwell'), still ? 0 : Math.max(0, swell));
			gl.uniform1f(uniform('uStretch'), still ? 0 : Math.max(0, stretch));
			gl.uniform1f(uniform('uGlow'), Math.max(0, glow));
			gl.uniform3fv(uniform('uBase'), toRgb(baseColor));
			gl.uniform3fv(uniform('uActive'), toRgb(activeColor));
			gl.uniform1f(uniform('uOpacity'), clamp(opacity));
			gl.uniform1f(uniform('uFade'), clamp(fade));
			gl.uniform1i(uniform('uSquare'), shape === 'square' ? 1 : 0);
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, grid.count);
			gl.bindVertexArray(null);
		};

		const settled = (now: number) => {
			if (shocks.length) return false;
			if (introStart !== null) {
				if (introStart < 0 || (now - introStart) / 1000 < INTRO_SECONDS) return false;
				introStart = null;
			}
			if (Math.abs(pointer.vx) + Math.abs(pointer.vy) > 1) return false;
			const present = mouseInteraction && pointer.inside ? 1 : 0;
			if (Math.abs(present - pointer.presence) > 0.002) return false;
			for (let i = 0; i < offset.length; i++) {
				if (Math.abs(offset[i]) > 0.02 || Math.abs(velocity[i]) > 0.5) return false;
			}
			return true;
		};

		const tick = (now: number) => {
			frame = 0;
			if (paused || !visible) return;
			if (introStart !== null && introStart < 0) introStart = now;
			const dt = Math.min(0.05, (now - last) / 1000 || 0);
			last = now;
			step(dt, now);
			render(now);
			if (!settled(now)) frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (frame || paused || !visible) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};

		const resize = () => {
			const rect = canvas.getBoundingClientRect();
			const ratio = Math.min(dpr ?? devicePixelRatio ?? 1, 2);
			view.width = Math.max(1, Math.round(rect.width));
			view.height = Math.max(1, Math.round(rect.height));
			canvas.width = Math.round(view.width * ratio);
			canvas.height = Math.round(view.height * ratio);
			rebuild();
			render(performance.now());
			wake();
		};

		const locate = (event: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= view.width && y <= view.height };
		};

		// listen on the window so content laid over the grid does not block the pointer
		const onMove = (event: PointerEvent) => {
			if (!mouseInteraction) return;
			const { x, y, inside } = locate(event);
			const time = event.timeStamp || performance.now();
			if (inside && pointer.inside && pointer.time) {
				const elapsed = Math.max(4, time - pointer.time) / 1000;
				pointer.vx += ((x - pointer.x) / elapsed - pointer.vx) * 0.6;
				pointer.vy += ((y - pointer.y) / elapsed - pointer.vy) * 0.6;
			} else {
				pointer.vx = 0;
				pointer.vy = 0;
			}
			Object.assign(pointer, { x, y, time });
			if (inside || pointer.inside) {
				pointer.inside = inside;
				wake();
			}
		};
		const onLeave = () => {
			pointer.inside = false;
			pointer.time = 0;
			wake();
		};
		const onOut = (event: PointerEvent) => {
			if (!event.relatedTarget) onLeave();
		};
		const onDown = (event: PointerEvent) => {
			if (!clickShock || still) return;
			const { x, y, inside } = locate(event);
			if (!inside) return;
			shocks.push({ x, y, start: performance.now() });
			if (shocks.length > 6) shocks.shift();
			wake();
		};
		const onVisibility = () => {
			if (!document.hidden) return wake();
			cancelAnimationFrame(frame);
			frame = 0;
		};

		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerout', onOut);
		addEventListener('blur', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		const sizes = new ResizeObserver(resize);
		sizes.observe(canvas);
		const seen = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			if (visible) wake();
		});
		seen.observe(canvas);
		untrack(resize);

		engine = {
			rebuild() {
				rebuild();
				render(performance.now());
				wake();
			},
			refresh() {
				render(performance.now());
				wake();
			}
		};

		return () => {
			cancelAnimationFrame(frame);
			engine = undefined;
			sizes.disconnect();
			seen.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerout', onOut);
			removeEventListener('blur', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteBuffer(corners);
			gl.deleteBuffer(instanceBuffer);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	$effect(() => {
		void [dotSize, gap];
		untrack(() => engine?.rebuild());
	});

	$effect(() => {
		void [baseColor, activeColor, swell, stretch, glow, shape, fade, opacity, paused];
		void [proximity, mouseInteraction];
		untrack(() => engine?.refresh());
	});
</script>

<div class={['dot-grid', className]} {style}>
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	.dot-grid {
		position: relative;
		width: 100%;
		height: 100%;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
</style>
