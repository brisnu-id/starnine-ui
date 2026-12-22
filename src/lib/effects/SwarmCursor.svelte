<script module lang="ts">
	export type SwarmShape = 'dot' | 'streak' | 'square';
	export type SwarmIdle = 'roam' | 'gather' | 'hide';
	export type SwarmClickEffect = 'burst' | 'pulse' | 'none';

	const MAX_PARTICLES = 2000;
	/** Length of the opening gather, in seconds. */
	const INTRO = 1.4;
	const shapes: Record<string, number> = { dot: 0, square: 1, streak: 2 };
	/** Target size of a flow cell, in px, and the most cells the flow grid may have. */
	const CELL = 16;
	const MAX_COLS = 72;
	const MAX_ROWS = 48;
	const PRESSURE_STEPS = 12;

	// one instanced quad per particle, turned along its velocity
	const vertex = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aAgent;
layout(location = 2) in vec4 aLook;
layout(location = 3) in vec2 aExtra;
uniform vec2 uView;
out vec2 vLocal;
out vec2 vHalf;
out float vAlpha;
out float vTint;
out float vSoft;
out float vShape;

void main() {
  vec2 dir = aAgent.zw;
  vec2 side = vec2(-dir.y, dir.x);
  vec2 extent = aLook.xy * 0.5;
  vec2 local = aCorner * (extent + 1.0 + aExtra.x * 1.5);
  vec2 center = aAgent.xy - dir * (extent.x - extent.y);
  vec2 pos = center + dir * local.x + side * local.y;
  vLocal = local;
  vHalf = extent;
  vAlpha = aLook.z;
  vTint = aLook.w;
  vSoft = aExtra.x;
  vShape = aExtra.y;
  vec2 clip = pos / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec3 uColor;
uniform vec3 uAccent;
uniform float uRatio;
in vec2 vLocal;
in vec2 vHalf;
in float vAlpha;
in float vTint;
in float vSoft;
in float vShape;
out vec4 outColor;

void main() {
  float d;
  if (vShape > 0.5 && vShape < 1.5) {
    float corner = vHalf.y * 0.3;
    vec2 q = abs(vLocal) - vHalf + corner;
    d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
  } else {
    vec2 q = vLocal;
    q.x = max(abs(q.x) - (vHalf.x - vHalf.y), 0.0);
    d = length(q) - vHalf.y;
  }
  float edge = 0.6 / uRatio + vSoft;
  float cover = 1.0 - smoothstep(-edge, edge, d);
  // stretched particles fade toward the tail
  float stretch = clamp(1.0 - vHalf.y / max(vHalf.x, 0.001), 0.0, 1.0);
  float head = clamp((vLocal.x + vHalf.x) / max(2.0 * vHalf.x, 0.001), 0.0, 1.0);
  cover *= mix(1.0, 0.12 + 0.88 * head * head, stretch);
  float alpha = cover * vAlpha;
  outColor = vec4(mix(uColor, uAccent, vTint) * alpha, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function build(gl: WebGL2RenderingContext) {
		const program = gl.createProgram();
		const shaders = (
			[
				[gl.VERTEX_SHADER, vertex],
				[gl.FRAGMENT_SHADER, fragment]
			] as const
		).map(([type, source]) => {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			return shader;
		});
		gl.linkProgram(program);
		shaders.forEach((shader) => gl.deleteShader(shader));
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)?.name;
			if (name) uniforms[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}

	/** xorshift32, so the swarm starts the same way every time. */
	function seeded(seed: number) {
		let state = seed >>> 0 || 1;
		return () => {
			state ^= state << 13;
			state ^= state >>> 17;
			state ^= state << 5;
			return (state >>> 0) / 4294967296;
		};
	}

	/** Signed distance to a rounded box centred on the origin, and its outward normal, written to out. */
	function boxField(x: number, y: number, hx: number, hy: number, r: number, out: number[]) {
		const sx = x < 0 ? -1 : 1;
		const sy = y < 0 ? -1 : 1;
		const qx = Math.abs(x) - (hx - r);
		const qy = Math.abs(y) - (hy - r);
		if (qx > 0 && qy > 0) {
			const length = Math.hypot(qx, qy) || 1;
			out[0] = length - r;
			out[1] = (qx / length) * sx;
			out[2] = (qy / length) * sy;
		} else if (qx > qy) {
			out[0] = qx - r;
			out[1] = sx;
			out[2] = 0;
		} else {
			out[0] = qy - r;
			out[1] = 0;
			out[2] = sy;
		}
		return out;
	}
</script>

<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'color' | 'children'> {
		/** Number of particles, up to 2000. */
		count?: number;
		/** Particle size, in px. */
		size?: number;
		shape?: SwarmShape;
		/** Any CSS colour. */
		color?: string;
		/** Colour of fast particles and click flashes. */
		accentColor?: string;
		/** Radius of the swarm, in px. */
		spread?: number;
		/** Speed of the flow, 0 to 4. */
		speed?: number;
		/** How much the flow curls into eddies, 0 to 1. */
		swirl?: number;
		/** How far heavier particles lag behind, 0 to 1. */
		tail?: number;
		/** Motion streak length, 0 to 3. */
		trail?: number;
		/** Churn inside the swarm, 0 to 2. */
		wander?: number;
		/** Parallax, size and focus spread between near and far particles, 0 to 1. */
		depth?: number;
		/** Selector for elements the swarm pours around while hovered. */
		targets?: string;
		/** What the swarm does while the pointer is away. */
		idle?: SwarmIdle;
		clickEffect?: SwarmClickEffect;
		/** Replace the pointer with a dot inside the box. */
		hideCursor?: boolean;
		/** Gather in from the edges on load. */
		intro?: boolean;
		enabled?: boolean;
		/** Pick colours and softness for a light background. */
		lightMode?: boolean;
		/** Pixel ratio; the screen's, up to 2, when left out. */
		dpr?: number;
		children?: Snippet;
	}

	let {
		count = 800,
		size = 2.6,
		shape = 'dot',
		color,
		accentColor,
		spread = 90,
		speed = 1,
		swirl = 0.6,
		tail = 0.5,
		trail = 0.6,
		wander = 0.5,
		depth = 0.7,
		targets = 'a, button, [data-swarm-target]',
		idle = 'roam',
		clickEffect = 'burst',
		hideCursor = false,
		intro = true,
		enabled = true,
		lightMode = false,
		dpr,
		children,
		class: className,
		...rest
	}: Props = $props();

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let cursorHidden = $state(false);
	let wake: (() => void) | undefined;

	// clamped once here, read by the simulation
	const look = $derived.by(() => {
		const tone = color || (lightMode ? '#149e69' : '#3dca8f');
		return {
			count: Math.round(clamp(count, 1, MAX_PARTICLES)),
			size: clamp(size, 0.5, 16),
			shape: shapes[shape] ?? 0,
			color: tone,
			accent: accentColor || tone,
			spread: clamp(spread, 20, 400),
			speed: clamp(speed, 0, 4),
			swirl: clamp(swirl, 0, 1),
			tail: clamp(tail, 0, 1),
			trail: clamp(trail, 0, 3),
			wander: clamp(wander, 0, 2),
			depth: clamp(depth, 0, 1),
			targets,
			idle,
			clickEffect,
			hideCursor,
			intro,
			enabled,
			lightMode,
			dpr
		};
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
		const shader = gl && build(gl);
		if (!gl || !shader) return; // no WebGL2: leave the box empty
		const u = shader.uniforms;

		// slot for every particle plus the stand-in cursor dot
		const slots = MAX_PARTICLES + 1;
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const corners = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, corners);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		const agentData = new Float32Array(slots * 4);
		const lookData = new Float32Array(slots * 4);
		const extraData = new Float32Array(slots * 2);
		const perInstance = (location: number, width: number, data: Float32Array) => {
			const buffer = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
			gl.enableVertexAttribArray(location);
			gl.vertexAttribPointer(location, width, gl.FLOAT, false, 0, 0);
			gl.vertexAttribDivisor(location, 1);
			return buffer;
		};
		const agentBuffer = perInstance(1, 4, agentData);
		const lookBuffer = perInstance(2, 4, lookData);
		const extraBuffer = perInstance(3, 2, extraData);
		gl.bindVertexArray(null);

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const colours = new Map<string, number[]>();
		const rgb = (value: string) => {
			let result = colours.get(value);
			if (result) return result;
			result = [1, 1, 1];
			if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#000000';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				result = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((channel) => channel / 255);
			}
			colours.set(value, result);
			return result;
		};

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { width: 1, height: 1, ratio: 1 };
		// particles: position, velocity (z is depth), and fixed traits
		const px = new Float32Array(MAX_PARTICLES);
		const py = new Float32Array(MAX_PARTICLES);
		const pz = new Float32Array(MAX_PARTICLES);
		const vx = new Float32Array(MAX_PARTICLES);
		const vy = new Float32Array(MAX_PARTICLES);
		const vz = new Float32Array(MAX_PARTICLES);
		const home = new Float32Array(MAX_PARTICLES);
		const heft = new Float32Array(MAX_PARTICLES);
		const bob = new Float32Array(MAX_PARTICLES);
		const bobRate = new Float32Array(MAX_PARTICLES);
		const grain = new Float32Array(MAX_PARTICLES);
		const glint = new Float32Array(MAX_PARTICLES);
		const order = new Int32Array(MAX_PARTICLES);
		const field = [0, 0, 0];
		// the flow grid the particles ride on
		let cols = 1;
		let rows = 1;
		let cell = CELL;
		let flowX = new Float32Array(1);
		let flowY = new Float32Array(1);
		let lastX = new Float32Array(1);
		let lastY = new Float32Array(1);
		let pressure = new Float32Array(1);
		let divergence = new Float32Array(1);
		let curl = new Float32Array(1);
		const pointer = { x: 0, y: 0, inside: false };
		const anchor = { x: 0, y: 0, lastX: 0, lastY: 0, moveX: 0, moveY: 0 };
		// the hovered target the swarm circles, as a rounded box
		const ring = { active: false, x: 0, y: 0, hx: 0, hy: 0, corner: 0, spin: 1 };
		let burstAge = 10;
		const ping = { age: 10, x: 0, y: 0 };
		let hovered: Element | null = null;
		let time = 0;
		let presence = 1;
		let opening = look.intro && !still ? 0 : 1;
		let frame = 0;
		let last = 0;
		let visible = true;
		let placed = false;
		let sorted = 0;

		const allocate = () => {
			const nextCols = clamp(Math.round(view.width / CELL), 8, MAX_COLS);
			const nextRows = clamp(Math.round(view.height / CELL), 8, MAX_ROWS);
			cell = Math.max(view.width / nextCols, view.height / nextRows);
			if (nextCols === cols && nextRows === rows) return;
			cols = nextCols;
			rows = nextRows;
			const total = cols * rows;
			[flowX, flowY, lastX, lastY, pressure, divergence, curl] = Array.from({ length: 7 }, () => new Float32Array(total));
		};

		const sample = (values: Float32Array, x: number, y: number) => {
			const gx = clamp(x / cell - 0.5, 0, cols - 1.001);
			const gy = clamp(y / cell - 0.5, 0, rows - 1.001);
			const i = gx | 0;
			const j = gy | 0;
			const fx = gx - i;
			const fy = gy - j;
			const k = i + j * cols;
			return (
				(values[k] * (1 - fx) + values[k + 1] * fx) * (1 - fy) + (values[k + cols] * (1 - fx) + values[k + cols + 1] * fx) * fy
			);
		};

		/** Copy the border from the cells inside; axis 1 or 2 mirrors that velocity component so walls do not leak. */
		const walls = (values: Float32Array, axis: number) => {
			for (let j = 1; j < rows - 1; j++) {
				const left = j * cols;
				const right = left + cols - 1;
				values[left] = axis === 1 ? -values[left + 1] : values[left + 1];
				values[right] = axis === 1 ? -values[right - 1] : values[right - 1];
			}
			for (let i = 1; i < cols - 1; i++) {
				const bottom = i + (rows - 1) * cols;
				values[i] = axis === 2 ? -values[i + cols] : values[i + cols];
				values[bottom] = axis === 2 ? -values[bottom - cols] : values[bottom - cols];
			}
			values[0] = 0.5 * (values[1] + values[cols]);
			values[cols - 1] = 0.5 * (values[cols - 2] + values[2 * cols - 1]);
			values[(rows - 1) * cols] = 0.5 * (values[(rows - 2) * cols] + values[(rows - 1) * cols + 1]);
			values[rows * cols - 1] = 0.5 * (values[rows * cols - 2] + values[(rows - 1) * cols - 1]);
		};

		/** Push the flow around the anchor: drag along, a whirl, curl noise, and a current around a hovered target. */
		const stir = (dt: number, ease: number) => {
			const radius = look.spread;
			const reach = radius * 2.2;
			const i0 = Math.max(1, Math.floor((anchor.x - reach) / cell));
			const i1 = Math.min(cols - 2, Math.ceil((anchor.x + reach) / cell));
			const j0 = Math.max(1, Math.floor((anchor.y - reach) / cell));
			const j1 = Math.min(rows - 2, Math.ceil((anchor.y + reach) / cell));
			const inv = 1 / (radius * radius * 0.55);
			const pace = 0.4 + 0.6 * look.speed;
			const grab = (1 - Math.exp(-dt * 20)) * clamp(Math.hypot(anchor.moveX, anchor.moveY) / 240, 0, 1) * presence;
			const whirl = ring.active ? 0 : radius * (0.5 + 4 * (1 - ease)) * (0.35 + 0.65 * look.speed);
			const churn = look.wander * radius * 14 * pace;
			const fk = 1.4 / radius;
			const ft = time * 0.75 * pace;
			for (let j = j0; j <= j1; j++)
				for (let i = i0; i <= i1; i++) {
					const k = i + j * cols;
					const x = (i + 0.5) * cell;
					const y = (j + 0.5) * cell;
					const rx = x - anchor.x;
					const ry = y - anchor.y;
					const d2 = rx * rx + ry * ry;
					const w = Math.exp(-d2 * inv);
					if (w < 0.003) continue;
					const d = Math.sqrt(d2) + 0.001;
					flowX[k] += (anchor.moveX - flowX[k]) * w * grab;
					flowY[k] += (anchor.moveY - flowY[k]) * w * grab;
					const out = Math.min(1, d / (radius * 0.45));
					flowX[k] += (-ry / d) * whirl * out * w * dt;
					flowY[k] += (rx / d) * whirl * out * w * dt;
					const a1 = x * fk + ft;
					const b1 = y * fk * 1.1 - ft * 0.8;
					const a2 = y * fk * 1.7 + ft * 1.2 + 1.3;
					const b2 = x * fk * 1.3 - 0.7;
					flowX[k] += (-Math.sin(a1) * Math.sin(b1) * 1.1 + 1.02 * Math.cos(a2) * Math.cos(b2)) * churn * w * dt;
					flowY[k] += -(Math.cos(a1) * Math.cos(b1) - 0.78 * Math.sin(a2) * Math.sin(b2)) * churn * w * dt;
				}
			if (!ring.active) return;
			const band = Math.max(4, radius * 0.16);
			const margin = band + 24;
			const circulate = 230 * pace * ring.spin;
			const i2 = Math.max(1, Math.floor((ring.x - ring.hx - margin) / cell));
			const i3 = Math.min(cols - 2, Math.ceil((ring.x + ring.hx + margin) / cell));
			const j2 = Math.max(1, Math.floor((ring.y - ring.hy - margin) / cell));
			const j3 = Math.min(rows - 2, Math.ceil((ring.y + ring.hy + margin) / cell));
			const rate = 1 - Math.exp(-dt * 6);
			for (let j = j2; j <= j3; j++)
				for (let i = i2; i <= i3; i++) {
					const k = i + j * cols;
					boxField((i + 0.5) * cell - ring.x, (j + 0.5) * cell - ring.y, ring.hx, ring.hy, ring.corner, field);
					const off = field[0] - (5 + band * 0.5);
					const w = Math.exp(-(off * off) / (margin * margin * 0.35));
					if (w < 0.01) continue;
					flowX[k] += (-field[2] * circulate - flowX[k]) * w * rate;
					flowY[k] += (field[1] * circulate - flowY[k]) * w * rate;
				}
		};

		/** One stable-fluids step: vorticity confinement, advection, then a pressure solve to keep it divergence free. */
		const flow = (dt: number) => {
			const half = 0.5 / cell;
			for (let j = 1; j < rows - 1; j++)
				for (let i = 1; i < cols - 1; i++) {
					const k = i + j * cols;
					curl[k] = (flowY[k + 1] - flowY[k - 1] - flowX[k + cols] + flowX[k - cols]) * half;
				}
			const confine = look.swirl * cell * 9;
			for (let j = 2; j < rows - 2; j++)
				for (let i = 2; i < cols - 2; i++) {
					const k = i + j * cols;
					const gx = Math.abs(curl[k + 1]) - Math.abs(curl[k - 1]);
					const gy = Math.abs(curl[k + cols]) - Math.abs(curl[k - cols]);
					const length = Math.hypot(gx, gy) + 1e-5;
					flowX[k] += (gy / length) * curl[k] * confine * dt;
					flowY[k] -= (gx / length) * curl[k] * confine * dt;
				}
			lastX.set(flowX);
			lastY.set(flowY);
			const back = dt / cell;
			const fade = Math.exp(-dt / (0.35 + 1.5 * look.swirl));
			for (let j = 1; j < rows - 1; j++)
				for (let i = 1; i < cols - 1; i++) {
					const k = i + j * cols;
					const x = clamp(i - back * lastX[k], 0.5, cols - 1.5);
					const y = clamp(j - back * lastY[k], 0.5, rows - 1.5);
					const i0 = x | 0;
					const j0 = y | 0;
					const fx = x - i0;
					const fy = y - j0;
					const a = i0 + j0 * cols;
					flowX[k] = ((lastX[a] * (1 - fx) + lastX[a + 1] * fx) * (1 - fy) + (lastX[a + cols] * (1 - fx) + lastX[a + cols + 1] * fx) * fy) * fade;
					flowY[k] = ((lastY[a] * (1 - fx) + lastY[a + 1] * fx) * (1 - fy) + (lastY[a + cols] * (1 - fx) + lastY[a + cols + 1] * fx) * fy) * fade;
				}
			walls(flowX, 1);
			walls(flowY, 2);
			for (let j = 1; j < rows - 1; j++)
				for (let i = 1; i < cols - 1; i++) {
					const k = i + j * cols;
					divergence[k] = (flowX[k + 1] - flowX[k - 1] + flowY[k + cols] - flowY[k - cols]) * half;
				}
			pressure.fill(0);
			walls(divergence, 0);
			const h2 = cell * cell;
			for (let step = 0; step < PRESSURE_STEPS; step++) {
				for (let j = 1; j < rows - 1; j++)
					for (let i = 1; i < cols - 1; i++) {
						const k = i + j * cols;
						pressure[k] = (pressure[k - 1] + pressure[k + 1] + pressure[k - cols] + pressure[k + cols] - h2 * divergence[k]) * 0.25;
					}
				walls(pressure, 0);
			}
			for (let j = 1; j < rows - 1; j++)
				for (let i = 1; i < cols - 1; i++) {
					const k = i + j * cols;
					flowX[k] -= (pressure[k + 1] - pressure[k - 1]) * half;
					flowY[k] -= (pressure[k + cols] - pressure[k - cols]) * half;
				}
			walls(flowX, 1);
			walls(flowY, 2);
		};

		// a bucket grid of linked lists so each particle only checks its neighbours for crowding
		const next = new Int32Array(MAX_PARTICLES);
		let heads = new Int32Array(1);
		let bucketRows = 1;
		const bucket = (n: number, size: number) => {
			const bucketCols = Math.max(1, Math.ceil(view.width / size) + 2);
			bucketRows = Math.max(1, Math.ceil(view.height / size) + 2);
			if (heads.length < bucketCols * bucketRows) heads = new Int32Array(bucketCols * bucketRows);
			heads.fill(-1, 0, bucketCols * bucketRows);
			for (let i = 0; i < n; i++) {
				const key = clamp(Math.floor(py[i] / size) + 1, 0, bucketRows - 1) * bucketCols + clamp(Math.floor(px[i] / size) + 1, 0, bucketCols - 1);
				next[i] = heads[key];
				heads[key] = i;
			}
			return bucketCols;
		};

		const move = (dt: number, ease: number) => {
			const n = look.count;
			const radius = look.spread;
			const loose = 1 - 0.6 * look.tail;
			const gather = 12 * loose * (0.2 + 0.8 * ease);
			const pull = 30 * loose * (0.2 + 0.8 * ease);
			const band = Math.max(4, radius * 0.16);
			const { width, height } = view;
			const gap = radius * Math.sqrt(Math.PI / Math.max(n, 1)) * 1.6;
			const bucketCols = bucket(n, gap);
			for (let i = 0; i < n; i++) {
				const x = px[i];
				const y = py[i];
				// ride the flow, heavier particles a little more loosely
				const grip = 10 * (1 - 0.6 * look.tail * heft[i]);
				let ax = (sample(flowX, x, y) - vx[i]) * grip;
				let ay = (sample(flowY, x, y) - vy[i]) * grip;
				const cx = clamp(Math.floor(x / gap) + 1, 0, bucketCols - 1);
				const cy = clamp(Math.floor(y / gap) + 1, 0, bucketRows - 1);
				for (let row = Math.max(0, cy - 1); row <= Math.min(bucketRows - 1, cy + 1); row++)
					for (let col = Math.max(0, cx - 1); col <= Math.min(bucketCols - 1, cx + 1); col++)
						for (let j = heads[row * bucketCols + col]; j !== -1; j = next[j]) {
							if (j === i) continue;
							const dx = x - px[j];
							const dy = y - py[j];
							const d2 = dx * dx + dy * dy;
							if (d2 >= gap * gap || d2 < 1e-6) continue;
							const d = Math.sqrt(d2);
							const push = (1 - d / gap) ** 2 * 4000;
							ax += (dx / d) * push;
							ay += (dy / d) * push;
						}
				if (ring.active) {
					// settle in a band around the hovered target
					boxField(x - ring.x, y - ring.y, ring.hx, ring.hy, ring.corner, field);
					const e = field[0] - (5 + band * home[i] * home[i]);
					const hold = e > 0 ? 70 : 140;
					ax -= field[1] * e * hold;
					ay -= field[2] * e * hold;
				} else {
					const dx = anchor.x - x;
					const dy = anchor.y - y;
					const d = Math.hypot(dx, dy) + 0.001;
					const force = d * gather + Math.max(0, d - radius) * pull;
					ax += (dx / d) * force;
					ay += (dy / d) * force;
				}
				if (opening >= 1) {
					if (x < 8) ax += (8 - x) * 30;
					else if (x > width - 8) ax -= (x - width + 8) * 30;
					if (y < 8) ay += (8 - y) * 30;
					else if (y > height - 8) ay -= (y - height + 8) * 30;
				}
				const lift = Math.sin(time * bobRate[i] + bob[i]) * radius * (ring.active ? 0.15 : 0.55);
				vx[i] += ax * dt;
				vy[i] += ay * dt;
				vz[i] += ((lift - pz[i]) * 36 - vz[i] * 9) * dt;
				px[i] += vx[i] * dt;
				py[i] += vy[i] * dt;
				pz[i] += vz[i] * dt;
			}
		};

		const traits = () => {
			const random = seeded(7);
			for (let i = 0; i < MAX_PARTICLES; i++) {
				home[i] = 0.08 + 0.92 * Math.sqrt(random());
				heft[i] = random() * random();
				bob[i] = random() * Math.PI * 2;
				bobRate[i] = 0.5 + random() * 1.1;
				grain[i] = 0.55 + random() * 0.9;
				glint[i] = random() * 100;
			}
		};

		/** Put the swarm around the anchor, or scatter it across the box for the intro. */
		const scatter = (gathered: boolean) => {
			const random = seeded(11);
			const far = Math.hypot(view.width, view.height) * 0.5;
			for (let i = 0; i < MAX_PARTICLES; i++) {
				const angle = random() * Math.PI * 2;
				const r = gathered ? home[i] * look.spread : (0.35 + 0.65 * Math.sqrt(random())) * far;
				px[i] = anchor.x + Math.cos(angle) * r;
				py[i] = anchor.y + Math.sin(angle) * r;
				pz[i] = Math.sin(bob[i]) * look.spread * 0.55;
				vx[i] = vy[i] = vz[i] = 0;
			}
		};

		const findTarget = () => {
			if (!look.targets || !pointer.inside) return null;
			const rect = root.getBoundingClientRect();
			const element = document.elementFromPoint(rect.left + pointer.x, rect.top + pointer.y);
			if (!element || !root.contains(element)) return null;
			let match: Element | null = null;
			try {
				match = element.closest(look.targets);
			} catch {
				match = null; // an invalid selector matches nothing
			}
			return match && root.contains(match) ? match : null;
		};

		const follow = (dt: number) => {
			const { width, height } = view;
			if (hovered?.isConnected) {
				const box = hovered.getBoundingClientRect();
				const bounds = root.getBoundingClientRect();
				const corner = parseFloat(getComputedStyle(hovered).borderTopLeftRadius) || 0;
				ring.x = box.left - bounds.left + box.width / 2;
				ring.y = box.top - bounds.top + box.height / 2;
				ring.hx = box.width / 2;
				ring.hy = box.height / 2;
				ring.corner = Math.min(corner, ring.hx, ring.hy);
				if (!ring.active) {
					// keep circling the way the swarm already turns
					let turning = 0;
					for (let i = 0; i < look.count; i++) turning += (px[i] - ring.x) * vy[i] - (py[i] - ring.y) * vx[i];
					ring.spin = turning < 0 ? -1 : 1;
				}
				ring.active = true;
			} else ring.active = false;

			let goal = 1;
			if (pointer.inside) [anchor.x, anchor.y] = [pointer.x, pointer.y];
			else if (look.idle === 'gather') [anchor.x, anchor.y] = [width * 0.5, height * 0.5];
			else if (look.idle === 'hide') goal = 0;
			else {
				anchor.x = width * (0.5 + 0.3 * Math.sin(time * 0.21) + 0.06 * Math.sin(time * 0.53 + 1.7));
				anchor.y = height * (0.5 + 0.24 * Math.sin(time * 0.29 + 0.8) + 0.05 * Math.sin(time * 0.71));
			}
			if (dt > 0) {
				const blend = 1 - Math.exp(-dt * 30);
				anchor.moveX += (clamp((anchor.x - anchor.lastX) / dt, -4000, 4000) - anchor.moveX) * blend;
				anchor.moveY += (clamp((anchor.y - anchor.lastY) / dt, -4000, 4000) - anchor.moveY) * blend;
			}
			anchor.lastX = anchor.x;
			anchor.lastY = anchor.y;
			presence += (goal - presence) * (1 - Math.exp(-dt / 0.25));
		};

		const draw = () => {
			const n = look.count;
			const fade = opening * opening * (3 - 2 * opening) * presence;
			const zr = Math.max(look.spread * 0.55, 10);
			if (sorted !== n) {
				for (let a = 0; a < n; a++) order[a] = a;
				sorted = n;
			}
			// far to near; insertion sort is cheap because the order barely changes between frames
			for (let a = 1; a < n; a++) {
				const value = order[a];
				let b = a - 1;
				while (b >= 0 && pz[order[b]] > pz[value]) order[b + 1] = order[b--];
				order[b + 1] = value;
			}
			const flash = burstAge < 1.2 ? Math.exp(-burstAge / 0.3) : 0;
			const front = ping.age * 520;
			let written = 0;
			const write = (x: number, y: number, dx: number, dy: number, length: number, width: number, alpha: number, tint: number, soft: number, kind: number) => {
				const o = written * 4;
				agentData[o] = x;
				agentData[o + 1] = y;
				agentData[o + 2] = dx;
				agentData[o + 3] = dy;
				lookData[o] = length;
				lookData[o + 1] = width;
				lookData[o + 2] = alpha;
				lookData[o + 3] = tint;
				extraData[written * 2] = soft;
				extraData[written * 2 + 1] = kind;
				written++;
			};
			for (let a = 0; a < n; a++) {
				const i = order[a];
				const near = clamp(pz[i] / zr, -1, 1);
				const body = look.size * grain[i] * (1 + look.depth * 0.6 * near);
				const soft = look.depth * look.size * (look.lightMode ? 0.35 : 1.4) * Math.pow(Math.abs(near), 1.6);
				const flat = Math.hypot(vx[i], vy[i]);
				let wave = 0;
				if (ping.age < 1.6) {
					const offset = (Math.hypot(px[i] - ping.x, py[i] - ping.y) - front) / 40;
					wave = Math.exp(-offset * offset) * (1 - ping.age / 1.6);
				}
				const width = body * (1 + wave * 0.8);
				const length =
					look.shape === 2
						? width * 2.6 + Math.min(flat * look.trail * 0.03, body * 18)
						: width + Math.min(flat * look.trail * 0.02, body * 14);
				const twinkle = 0.86 + 0.14 * Math.sin(time * 3.1 + glint[i]);
				const dim = 1 - look.depth * 0.45 * Math.max(0, -near);
				const alpha = clamp(0.95 * dim * (body / (body + soft)) * twinkle * (1 + wave * 0.4), 0, 1) * fade;
				const tint = Math.max(clamp((flat - 380) / 900, 0, 1), flash, wave);
				write(px[i], py[i], flat > 0.001 ? vx[i] / flat : 1, flat > 0.001 ? vy[i] / flat : 0, length, width, alpha, tint, soft, look.shape);
			}
			if (look.hideCursor && pointer.inside) write(pointer.x, pointer.y, 1, 0, 6, 6, 1, 0, 0, 0);

			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			if (!look.enabled || !written) return;
			gl.useProgram(shader.program);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, agentBuffer);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, agentData, 0, written * 4);
			gl.bindBuffer(gl.ARRAY_BUFFER, lookBuffer);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, lookData, 0, written * 4);
			gl.bindBuffer(gl.ARRAY_BUFFER, extraBuffer);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, extraData, 0, written * 2);
			gl.uniform2f(u.uView, view.width, view.height);
			gl.uniform3fv(u.uColor, rgb(look.color));
			gl.uniform3fv(u.uAccent, rgb(look.accent));
			gl.uniform1f(u.uRatio, view.ratio);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, written);
			gl.bindVertexArray(null);
		};

		const resize = () => {
			view.width = Math.max(1, root.clientWidth);
			view.height = Math.max(1, root.clientHeight);
			view.ratio = Math.min(look.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * view.ratio));
			canvas.height = Math.max(1, Math.round(view.height * view.ratio));
			allocate();
			if (!placed) {
				placed = true;
				traits();
				follow(0);
				// with reduced motion the swarm holds still in the middle
				if (still) [anchor.x, anchor.y] = [view.width / 2, view.height / 2];
				anchor.lastX = anchor.x;
				anchor.lastY = anchor.y;
				scatter(opening >= 1);
			}
			draw();
			wake?.();
		};

		const tick = (now: number) => {
			frame = 0;
			if (!visible || document.hidden) return;
			const elapsed = last ? (now - last) / 1000 : 1 / 60;
			const dt = clamp(elapsed, 0.001, 1 / 30);
			last = now;
			if (!look.enabled || still) {
				cursorHidden = false;
				draw();
				return;
			}
			time += dt;
			burstAge += dt;
			ping.age += dt;
			// the intro runs on real time, so slow devices do not wait on a dim swarm
			if (opening < 1) opening = Math.min(1, opening + Math.min(elapsed, 0.1) / INTRO);
			const ease = opening * opening * (3 - 2 * opening);
			hovered = findTarget();
			follow(dt);
			cursorHidden = look.hideCursor && pointer.inside;
			stir(dt, ease);
			flow(dt);
			move(dt / 2, ease);
			move(dt / 2, ease);
			draw();
			frame = requestAnimationFrame(tick);
		};

		wake = () => {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const locate = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};

		const onMove = (event: PointerEvent) => Object.assign(pointer, locate(event));
		const onDown = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (!inside || !look.enabled || still || look.clickEffect === 'none') return;
			const pulse = look.clickEffect === 'pulse';
			if (pulse) Object.assign(ping, { x, y, age: 0 });
			else burstAge = 0;
			const reach = look.spread * 2.2;
			const kick = pulse ? 160 : 780;
			for (let i = 0; i < look.count; i++) {
				const dx = px[i] - x;
				const dy = py[i] - y;
				const d = Math.hypot(dx, dy) || 1;
				if (d > reach) continue;
				const k = (1 - d / reach) * kick * (0.6 + 0.4 * grain[i]);
				vx[i] += (dx / d) * k;
				vy[i] += (dy / d) * k;
			}
			if (pulse) return;
			// a burst also spins the flow, alternating direction
			const twist = 520 * (time % 2 < 1 ? 1 : -1);
			const inv = 1 / (look.spread * look.spread);
			for (let j = 1; j < rows - 1; j++)
				for (let i = 1; i < cols - 1; i++) {
					const k = i + j * cols;
					const rx = (i + 0.5) * cell - x;
					const ry = (j + 0.5) * cell - y;
					const d2 = rx * rx + ry * ry;
					const w = (Math.sqrt(d2) / look.spread) * Math.exp(-d2 * inv);
					if (w < 0.003) continue;
					const d = Math.sqrt(d2) + 0.001;
					flowX[k] += (-ry / d) * twist * w;
					flowY[k] += (rx / d) * twist * w;
				}
		};
		// a lifted finger leaves the box
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};
		const onLeave = () => (pointer.inside = false);
		const onVisibility = () => {
			last = 0;
			wake?.();
		};

		const resizer = new ResizeObserver(resize);
		resizer.observe(root);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			last = 0;
			wake?.();
		});
		watcher.observe(root);
		const html = document.documentElement;
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('pointercancel', onUp, { passive: true });
		html.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		return () => {
			cancelAnimationFrame(frame);
			wake = undefined;
			cursorHidden = false;
			resizer.disconnect();
			watcher.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			html.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			[corners, agentBuffer, lookBuffer, extraBuffer].forEach((buffer) => gl.deleteBuffer(buffer));
			gl.deleteVertexArray(vao);
			gl.deleteProgram(shader.program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// resume with the new options
	$effect(() => {
		void look;
		untrack(() => wake?.());
	});
</script>

<div bind:this={root} class={['swarm-cursor', className, { 'cursor-hidden': cursorHidden }]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	{#if children}
		<div class="content">{@render children()}</div>
	{/if}
</div>

<style>
	.swarm-cursor {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.content {
		position: relative;
		width: 100%;
		height: 100%;
	}
	.cursor-hidden,
	.cursor-hidden :global(*) {
		cursor: none !important;
	}
</style>
