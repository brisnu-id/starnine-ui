<script module lang="ts">
	export type WavesLineStyle = 'solid' | 'dashed';

	type Linked = { program: WebGLProgram; at: Record<string, WebGLUniformLocation | null> };
	type Ripple = { x: number; y: number; age: number; range: number };
	// a ripple front with the push it applies this frame
	type Front = { x: number; y: number; front: number; power: number };

	const STYLES: Record<WavesLineStyle, number> = { solid: 0, dashed: 1 };
	// size of one cell of the displacement field, in px
	const CELL = 12;
	// distance between vertices along a line, in px
	const STEP = 4;
	const INTRO_SECONDS = 2.2;
	const RIPPLE_SPEED = 640;
	const RIPPLE_WIDTH = 64;
	const RIPPLE_IMPULSE = (RIPPLE_WIDTH * Math.sqrt(Math.PI / 2)) / RIPPLE_SPEED;
	const MAX_VERTICES = 1600000;

	const vertex = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uView;
uniform float uRatio;
uniform vec2 uAxis;
uniform float uSpacing;
uniform float uStep;
uniform vec2 uStart;
uniform float uAmplitude;
uniform vec2 uFrequency;
uniform vec2 uDrift;
uniform float uTwist;
uniform uint uSeed;
uniform sampler2D uField;
uniform ivec2 uFieldSize;
uniform float uCell;
uniform float uLimit;
uniform float uReach;
uniform float uReveal;
uniform float uBand;
out float vAcross;
out float vAlong;
out float vEnergy;
out float vShow;
out float vPhase;

const vec2 GRADIENTS[12] = vec2[12](
  vec2(1.0, 1.0), vec2(-1.0, 1.0), vec2(1.0, -1.0), vec2(-1.0, -1.0),
  vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(1.0, 0.0), vec2(-1.0, 0.0),
  vec2(0.0, 1.0), vec2(0.0, -1.0), vec2(0.0, 1.0), vec2(0.0, -1.0)
);

vec2 gradient(vec2 cell) {
  uvec2 q = uvec2(ivec2(cell) + 65536) + uvec2(uSeed * 7919u, uSeed * 104729u);
  q = 1103515245u * ((q >> 1u) ^ q.yx);
  uint n = 1103515245u * (q.x ^ (q.y >> 3u));
  return GRADIENTS[(n >> 16u) % 12u];
}

float ease(float t) {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

float perlin(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  float n00 = dot(gradient(i), f);
  float n10 = dot(gradient(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float n01 = dot(gradient(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float n11 = dot(gradient(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  vec2 u = vec2(ease(f.x), ease(f.y));
  return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y);
}

vec2 node(ivec2 cell) {
  return texelFetch(uField, clamp(cell, ivec2(0), uFieldSize - 1), 0).xy;
}

void weights(float f, out vec4 w, out vec4 d) {
  float g = 1.0 - f;
  float f2 = f * f;
  float f3 = f2 * f;
  w = vec4(g * g * g, 3.0 * f3 - 6.0 * f2 + 4.0, -3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0, f3) / 6.0;
  d = vec4(-g * g, 3.0 * f2 - 4.0 * f, -3.0 * f2 + 2.0 * f + 1.0, f2) * 0.5;
}

vec2 field(vec2 point, out mat2 slope) {
  vec2 t = point / uCell;
  vec2 base = floor(t);
  vec2 f = t - base;
  vec4 wx;
  vec4 dx;
  vec4 wy;
  vec4 dy;
  weights(f.x, wx, dx);
  weights(f.y, wy, dy);
  ivec2 origin = ivec2(base) - 1;
  vec2 value = vec2(0.0);
  vec2 alongX = vec2(0.0);
  vec2 alongY = vec2(0.0);
  for (int j = 0; j < 4; j++) {
    vec2 row = vec2(0.0);
    vec2 rowSlope = vec2(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 tap = node(origin + ivec2(i, j));
      row += tap * wx[i];
      rowSlope += tap * dx[i];
    }
    value += row * wy[j];
    alongX += rowSlope * wy[j];
    alongY += row * dy[j];
  }
  float size = length(value);
  float scale = size > 0.0001 ? uLimit * tanh(size / uLimit) / size : 1.0;
  slope = mat2(alongX, alongY) * (scale / uCell);
  return value * scale;
}

vec2 wave(vec2 rest) {
  float turn = perlin(rest * uFrequency + uDrift) * 12.0 * uTwist;
  vec2 local = rest + vec2(cos(turn), sin(turn) * 0.5) * uAmplitude;
  return uView * 0.5 + vec2(local.x * uAxis.x - local.y * uAxis.y, local.x * uAxis.y + local.y * uAxis.x);
}

void main() {
  int index = gl_VertexID >> 1;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float u = uStart.x + float(gl_InstanceID) * uSpacing;
  float v = uStart.y + float(index) * uStep;
  vec2 flowing = wave(vec2(u, v));
  vec2 bend = wave(vec2(u, v + uStep)) - wave(vec2(u, v - uStep));
  mat2 slope;
  vec2 shift = field(flowing, slope);
  vec2 point = flowing + shift;
  float energy = length(shift);
  vec2 tangent = bend + slope * bend;
  float span = max(length(tangent), 0.0001);
  vec2 normal = vec2(-tangent.y, tangent.x) / span;
  vec2 corner = point + normal * side * uReach / uRatio;
  vAcross = side * uReach;
  vAlong = v;
  vEnergy = energy;
  vShow = clamp((uReveal - abs(u)) / uBand, 0.0, 1.0);
  uint line = uint(gl_InstanceID) * 747796405u + uSeed * 2891336453u + 1u;
  line = ((line >> ((line >> 28u) + 4u)) ^ line) * 277803737u;
  vPhase = float((line >> 22u) ^ line) / 4294967295.0;
  vec2 clip = corner / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

	const fragment = `#version 300 es
precision highp float;
uniform vec2 uView;
uniform float uRatio;
uniform float uHalf;
uniform float uThin;
uniform int uStyle;
uniform float uPeriod;
uniform float uFlow;
uniform vec3 uColor;
uniform vec3 uAccent;
uniform float uBase;
uniform float uHeat;
uniform float uFade;
uniform float uOpacity;
in float vAcross;
in float vAlong;
in float vEnergy;
in float vShow;
in float vPhase;
out vec4 outColor;

float smootherstep(float edge, float x) {
  float t = clamp(x / max(edge, 0.0001), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  float coverage = clamp(uHalf + 0.5 - abs(vAcross), 0.0, 1.0) * uThin;
  if (uStyle == 1) {
    float phase = (vAlong + uFlow) / uPeriod + vPhase;
    float blur = max(fwidth(phase), 0.0001);
    coverage *= clamp((0.25 - abs(fract(phase) - 0.5)) / blur + 0.5, 0.0, 1.0);
  }
  float heat = smoothstep(0.0, uHeat, vEnergy);
  vec2 uv = gl_FragCoord.xy / (uView * uRatio);
  float edge = uFade * 0.5;
  float mask = smootherstep(edge, uv.x) * smootherstep(edge, 1.0 - uv.x) * smootherstep(edge, uv.y) * smootherstep(edge, 1.0 - uv.y);
  float alpha = coverage * mix(uBase, 1.0, heat) * mask * vShow * uOpacity;
  outColor = vec4(mix(uColor, uAccent, heat) * alpha, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	const smootherstep = (value: number) => {
		const t = clamp(value, 0, 1);
		return t * t * t * (t * (t * 6 - 15) + 10);
	};

	function shader(gl: WebGL2RenderingContext, type: number, source: string) {
		const handle = gl.createShader(type);
		if (!handle) return null;
		gl.shaderSource(handle, source);
		gl.compileShader(handle);
		if (gl.getShaderParameter(handle, gl.COMPILE_STATUS)) return handle;
		gl.deleteShader(handle);
		return null;
	}

	function link(gl: WebGL2RenderingContext): Linked | null {
		const vs = shader(gl, gl.VERTEX_SHADER, vertex);
		const fs = shader(gl, gl.FRAGMENT_SHADER, fragment);
		const program = gl.createProgram();
		if (vs && fs && program) {
			gl.attachShader(program, vs);
			gl.attachShader(program, fs);
			gl.linkProgram(program);
		}
		if (vs) gl.deleteShader(vs);
		if (fs) gl.deleteShader(fs);
		if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
			if (program) gl.deleteProgram(program);
			return null;
		}
		const at: Linked['at'] = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) at[info.name] = gl.getUniformLocation(program, info.name);
		}
		return { program, at };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'style'> {
		lineColor?: string;
		/** Colour the lines take near the cursor; defaults to `lineColor`. */
		accentColor?: string;
		backgroundColor?: string;
		lineStyle?: WavesLineStyle;
		/** Distance between lines, in px. */
		spacing?: number;
		/** In px. */
		lineWidth?: number;
		/** In degrees. */
		rotation?: number;
		/** How far the lines sway, in px. */
		amplitude?: number;
		/** Size of the waves; larger is smoother. */
		scale?: number;
		twist?: number;
		speed?: number;
		/** Integer seed for a different pattern. */
		variation?: number;
		mouseInteraction?: boolean;
		/** Reach of the cursor, in px. */
		mouseRadius?: number;
		mouseStrength?: number;
		/** How far lines overshoot when they spring back, 0 to 1. */
		bounce?: number;
		/** Time the lines take to settle, in seconds. */
		returnDuration?: number;
		clickRipple?: boolean;
		/** Sweep the lines in when the effect first appears. */
		intro?: boolean;
		/** Soft fade at the edges, 0 to 1. */
		fade?: number;
		opacity?: number;
		/** Draw darker lines for light backgrounds. */
		lightMode?: boolean;
		paused?: boolean;
		/** Maximum device pixel ratio, capped at 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		lineColor = '#3dca8f',
		accentColor,
		backgroundColor = 'transparent',
		lineStyle = 'solid',
		spacing = 10,
		lineWidth = 1,
		rotation = 0,
		amplitude = 32,
		scale = 1,
		twist = 1,
		speed = 1,
		variation = 0,
		mouseInteraction = true,
		mouseRadius = 175,
		mouseStrength = 1,
		bounce = 0.5,
		returnDuration = 1.4,
		clickRipple = true,
		intro = true,
		fade = 0,
		opacity = 1,
		lightMode = false,
		paused = false,
		dpr,
		class: className,
		style,
		...rest
	}: Props = $props();

	let canvas: HTMLCanvasElement;
	let poke: (() => void) | undefined;

	const options = $derived({
		lineColor: String(lineColor),
		accentColor: accentColor ? String(accentColor) : '',
		lineStyle: STYLES[lineStyle] ?? 0,
		spacing: Math.max(2, spacing),
		lineWidth: Math.max(0.25, lineWidth),
		rotation,
		amplitude: Math.max(0, amplitude),
		scale: Math.max(0.05, scale),
		twist: Math.max(0, twist),
		speed,
		variation: Math.max(0, Math.round(variation)),
		mouseInteraction,
		mouseRadius: Math.max(20, mouseRadius),
		mouseStrength: Math.max(0, mouseStrength),
		bounce: clamp(bounce, 0, 1),
		returnDuration: Math.max(0.2, returnDuration),
		clickRipple,
		intro,
		fade: clamp(fade, 0, 1),
		opacity: clamp(opacity, 0, 1),
		lightMode,
		paused,
		dpr
	});

	// WebGL is set up once; later prop changes only repaint through `poke`
	$effect(() => untrack(setup));
	$effect(() => {
		void options;
		poke?.();
	});

	function setup() {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		if (!gl) return; // no WebGL: leave the box empty
		const pass = link(gl);
		if (!pass) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		const u = pass.at;

		const vao = gl.createVertexArray();
		// the displacement field lives in a float texture the vertex shader reads with texelFetch
		const fieldTexture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const swatches: Record<string, number[]> = {};
		/** Any CSS colour as 0..1 RGB, through a 1px canvas. */
		const rgb = (value: string) => {
			const known = swatches[value];
			if (known) return known;
			let result = [1, 1, 1];
			if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#ffffff';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
				result = [r / 255, g / 255, b / 255];
			}
			swatches[value] = result;
			return result;
		};
		/** Same hue, darkened to read on a light background. */
		const ink = (color: number[]) => {
			const linear = color.map((channel) => Math.pow(channel, 2.2));
			const tone = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
			const depth = Math.min(1, 0.045 / Math.max(tone, 0.0001));
			return linear.map((channel) => Math.pow(channel * depth, 1 / 2.2));
		};

		const view = { width: 1, height: 1, ratio: 1 };
		// the displacement field: a spring per cell, only the dirty rows and columns are simulated
		const field = {
			cols: 0,
			rows: 0,
			offset: new Float32Array(0),
			velocity: new Float32Array(0),
			top: 0,
			bottom: -1,
			left: 0,
			right: -1
		};
		const pointer = { x: 0, y: 0, smoothX: 0, smoothY: 0, vx: 0, vy: 0, inside: false };
		const ripples: Ripple[] = [];
		const clock = { flow: 0, intro: options.intro && !still.matches ? 0 : 1 };
		let frame = 0;
		let previous = 0;
		let visible = true;

		// how far the cursor can displace a line, in px
		const reachOf = () => Math.max(12, options.mouseRadius * 0.5);

		function allocate() {
			field.cols = Math.ceil(view.width / CELL) + 2;
			field.rows = Math.ceil(view.height / CELL) + 2;
			field.offset = new Float32Array(field.cols * field.rows * 2);
			field.velocity = new Float32Array(field.cols * field.rows * 2);
			field.top = 0;
			field.bottom = -1;
			field.left = 0;
			field.right = -1;
			gl!.bindTexture(gl!.TEXTURE_2D, fieldTexture);
			gl!.texImage2D(
				gl!.TEXTURE_2D,
				0,
				gl!.RG32F,
				field.cols,
				field.rows,
				0,
				gl!.RG,
				gl!.FLOAT,
				field.offset
			);
		}

		/** Grow the dirty rectangle to cover a region, in px. */
		function mark(x0: number, y0: number, x1: number, y1: number) {
			const c0 = clamp(Math.floor(x0 / CELL), 0, field.cols - 1);
			const c1 = clamp(Math.ceil(x1 / CELL), 0, field.cols - 1);
			const r0 = clamp(Math.floor(y0 / CELL), 0, field.rows - 1);
			const r1 = clamp(Math.ceil(y1 / CELL), 0, field.rows - 1);
			const empty = field.bottom < field.top;
			field.top = empty ? r0 : Math.min(field.top, r0);
			field.bottom = empty ? r1 : Math.max(field.bottom, r1);
			field.left = empty ? c0 : Math.min(field.left, c0);
			field.right = empty ? c1 : Math.max(field.right, c1);
		}

		/** Advance the springs and upload the dirty rows; false once everything is at rest. */
		function simulate(dt: number) {
			const o = options;
			const follow = 1 - Math.exp(-dt / 0.045);
			const nextX = pointer.smoothX + (pointer.x - pointer.smoothX) * follow;
			const nextY = pointer.smoothY + (pointer.y - pointer.smoothY) * follow;
			const blend = 1 - Math.exp(-dt / 0.06);
			pointer.vx += ((nextX - pointer.smoothX) / dt - pointer.vx) * blend;
			pointer.vy += ((nextY - pointer.smoothY) / dt - pointer.vy) * blend;
			pointer.smoothX = nextX;
			pointer.smoothY = nextY;

			const zeta = 1 - 0.85 * o.bounce;
			const omega = 4 / (zeta * o.returnDuration);
			const radius = o.mouseRadius;
			const pace = Math.hypot(pointer.vx, pointer.vy);
			const drive =
				o.mouseInteraction && pointer.inside && !still.matches
					? 26000 * Math.tanh(pace / 1400) * o.mouseStrength
					: 0;
			if (drive > 1)
				mark(
					pointer.smoothX - radius,
					pointer.smoothY - radius,
					pointer.smoothX + radius,
					pointer.smoothY + radius
				);

			const fronts: Front[] = [];
			for (let i = ripples.length - 1; i >= 0; i--) {
				const ripple = ripples[i];
				ripple.age += dt;
				const front = ripple.age * RIPPLE_SPEED;
				const life = 1 - front / ripple.range;
				if (life <= 0) {
					ripples.splice(i, 1);
					continue;
				}
				const reach = front + RIPPLE_WIDTH * 3;
				mark(ripple.x - reach, ripple.y - reach, ripple.x + reach, ripple.y + reach);
				fronts.push({
					x: ripple.x,
					y: ripple.y,
					front,
					power: (150 * omega * life * Math.sqrt(life)) / RIPPLE_IMPULSE
				});
			}

			if (field.bottom < field.top) return false;

			const stiffness = omega * omega;
			const damping = 2 * zeta * omega;
			const substeps = Math.min(16, Math.max(1, Math.ceil(dt / Math.min(1 / 120, 0.6 / omega))));
			const h = dt / substeps;
			const dirX = pace > 0.001 ? pointer.vx / pace : 0;
			const dirY = pace > 0.001 ? pointer.vy / pace : 0;
			const { cols, offset, velocity, left, right } = field;
			let peak = 0;

			for (let row = field.top; row <= field.bottom; row++) {
				const y = row * CELL;
				for (let col = left; col <= right; col++) {
					const x = col * CELL;
					const index = (row * cols + col) * 2;
					let ax = 0;
					let ay = 0;
					if (drive > 1) {
						const distance = Math.hypot(x - pointer.smoothX, y - pointer.smoothY);
						if (distance < radius) {
							const weight = smootherstep(1 - distance / radius) * drive;
							ax += dirX * weight;
							ay += dirY * weight;
						}
					}
					for (const ripple of fronts) {
						const ex = x - ripple.x;
						const ey = y - ripple.y;
						const distance = Math.hypot(ex, ey);
						const along = (distance - ripple.front) / RIPPLE_WIDTH;
						if (distance > 0.001 && Math.abs(along) < 3) {
							const push =
								ripple.power * Math.exp(-along * along * 2) * smootherstep(distance / 56);
							ax += (ex / distance) * push;
							ay += (ey / distance) * push;
						}
					}
					let px = offset[index];
					let py = offset[index + 1];
					let vx = velocity[index];
					let vy = velocity[index + 1];
					for (let k = 0; k < substeps; k++) {
						vx += (ax - stiffness * px - damping * vx) * h;
						vy += (ay - stiffness * py - damping * vy) * h;
						px += vx * h;
						py += vy * h;
					}
					offset[index] = px;
					offset[index + 1] = py;
					velocity[index] = vx;
					velocity[index + 1] = vy;
					peak = Math.max(peak, Math.abs(px) + Math.abs(py) + (Math.abs(vx) + Math.abs(vy)) * 0.05);
				}
			}

			const top = field.top;
			const height = field.bottom - field.top + 1;
			if (peak < 0.02 && drive <= 1 && !fronts.length) {
				// at rest: zero the dirty block and stop simulating it
				for (let row = field.top; row <= field.bottom; row++) {
					offset.fill(0, (row * cols + left) * 2, (row * cols + right + 1) * 2);
					velocity.fill(0, (row * cols + left) * 2, (row * cols + right + 1) * 2);
				}
				field.top = 0;
				field.bottom = -1;
			}
			gl!.bindTexture(gl!.TEXTURE_2D, fieldTexture);
			gl!.texSubImage2D(
				gl!.TEXTURE_2D,
				0,
				0,
				top,
				cols,
				height,
				gl!.RG,
				gl!.FLOAT,
				offset.subarray(top * cols * 2, (top + height) * cols * 2)
			);
			return field.bottom >= field.top;
		}

		function draw() {
			const o = options;
			const angle = (o.rotation * Math.PI) / 180;
			const cos = Math.cos(angle);
			const sin = Math.sin(angle);
			const limit = reachOf();
			// lines are drawn in a rotated frame, so cover the box's extent along both of its axes
			const margin = o.amplitude * 1.1 + limit + o.spacing * 2 + 8;
			const reachU = (view.width * Math.abs(cos) + view.height * Math.abs(sin)) / 2 + margin;
			const reachV = (view.width * Math.abs(sin) + view.height * Math.abs(cos)) / 2 + margin;
			const half = Math.ceil(reachU / o.spacing);
			const lines = half * 2 + 1;
			let step = STEP;
			let samples = Math.ceil((reachV * 2) / step) + 1;
			if (lines * samples * 2 > MAX_VERTICES) {
				samples = Math.max(16, Math.floor(MAX_VERTICES / (lines * 2)));
				step = (reachV * 2) / (samples - 1);
			}
			const width = o.lineWidth * view.ratio;
			const halfWidth = Math.max(0.5, width / 2);
			const growing = o.intro && !still.matches;
			const reveal = growing
				? (1 - Math.pow(1 - clamp(clock.intro / 0.7, 0, 1), 3)) * reachU * 1.3
				: 1e6;
			const swell = growing ? smootherstep((clock.intro - 0.1) / 0.9) : 1;
			const base = rgb(o.lineColor);
			const tone = o.lightMode ? ink(base) : base;
			const accent = o.accentColor ? rgb(o.accentColor) : tone;
			const flowTime = clock.flow + o.variation * 37.1;

			gl!.viewport(0, 0, canvas.width, canvas.height);
			gl!.clearColor(0, 0, 0, 0);
			gl!.clear(gl!.COLOR_BUFFER_BIT);
			gl!.enable(gl!.BLEND);
			gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
			gl!.useProgram(pass!.program);
			gl!.bindVertexArray(vao);
			gl!.activeTexture(gl!.TEXTURE0);
			gl!.bindTexture(gl!.TEXTURE_2D, fieldTexture);
			gl!.uniform1i(u.uField, 0);
			gl!.uniform2f(u.uView, view.width, view.height);
			gl!.uniform1f(u.uRatio, view.ratio);
			gl!.uniform2f(u.uAxis, cos, sin);
			gl!.uniform1f(u.uSpacing, o.spacing);
			gl!.uniform1f(u.uStep, step);
			gl!.uniform2f(u.uStart, -half * o.spacing, -reachV);
			gl!.uniform1f(u.uAmplitude, o.amplitude * swell);
			gl!.uniform2f(u.uFrequency, 0.002 / o.scale, 0.0015 / o.scale);
			gl!.uniform2f(u.uDrift, flowTime * 0.025, flowTime * 0.0075);
			gl!.uniform1f(u.uTwist, o.twist);
			gl!.uniform1ui(u.uSeed, o.variation);
			gl!.uniform2i(u.uFieldSize, field.cols, field.rows);
			gl!.uniform1f(u.uCell, CELL);
			gl!.uniform1f(u.uLimit, limit);
			gl!.uniform1f(u.uReach, halfWidth + 1);
			gl!.uniform1f(u.uReveal, reveal);
			gl!.uniform1f(u.uBand, Math.max(1, reachU * 0.3));
			gl!.uniform1f(u.uHalf, halfWidth);
			gl!.uniform1f(u.uThin, Math.min(1, width));
			gl!.uniform1i(u.uStyle, o.lineStyle);
			gl!.uniform1f(u.uPeriod, o.spacing * 2.6);
			gl!.uniform1f(u.uFlow, (clock.flow * 16) % (o.spacing * 2.6));
			gl!.uniform3fv(u.uColor, tone);
			gl!.uniform3fv(u.uAccent, accent);
			gl!.uniform1f(u.uBase, 0.62);
			gl!.uniform1f(u.uHeat, limit * 0.55);
			gl!.uniform1f(u.uFade, o.fade);
			gl!.uniform1f(u.uOpacity, o.opacity);
			gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, samples * 2, lines);
		}

		function tick(now: number) {
			frame = 0;
			if (!visible || document.hidden) return;
			const o = options;
			const dt = previous ? clamp((now - previous) / 1000, 0.0005, 0.05) : 1 / 60;
			previous = now;
			if (o.paused) {
				clock.intro = 1;
				draw();
				previous = 0;
				return;
			}
			if (!still.matches) clock.flow += dt * o.speed;
			if (!o.intro || still.matches) clock.intro = 1;
			else if (clock.intro < 1) clock.intro = Math.min(1, clock.intro + dt / INTRO_SECONDS);
			const awake = simulate(dt);
			draw();
			const engaged =
				pointer.inside && o.mouseInteraction && Math.hypot(pointer.vx, pointer.vy) > 1;
			if (!still.matches || awake || engaged || ripples.length || clock.intro < 1)
				frame = requestAnimationFrame(tick);
			else previous = 0;
		}

		function wake() {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		}

		const resize = () => {
			const width = Math.max(1, canvas.clientWidth);
			const height = Math.max(1, canvas.clientHeight);
			const ratio = Math.min(options.dpr || devicePixelRatio || 1, 2);
			view.width = width;
			view.height = height;
			canvas.width = Math.max(1, Math.round(width * ratio));
			canvas.height = Math.max(1, Math.round(height * ratio));
			view.ratio = canvas.width / width;
			allocate();
			draw();
			wake();
		};

		/** Track the pointer; `snap` also moves the smoothed position so it does not glide in from afar. */
		const place = (event: PointerEvent, snap: boolean) => {
			const rect = canvas.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			const inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
			if (snap || (inside && !pointer.inside)) {
				pointer.smoothX = x;
				pointer.smoothY = y;
				pointer.vx = 0;
				pointer.vy = 0;
			}
			pointer.inside = inside;
			pointer.x = x;
			pointer.y = y;
			return { x, y, rect, inside };
		};

		const onMove = (event: PointerEvent) => {
			place(event, false);
			if (!options.paused) wake();
		};
		const onDown = (event: PointerEvent) => {
			const { x, y, rect, inside } = place(event, event.pointerType !== 'mouse');
			if (inside && options.clickRipple && !options.paused && !still.matches) {
				ripples.push({
					x,
					y,
					age: 0,
					range: Math.max(360, Math.hypot(rect.width, rect.height) * 0.55)
				});
				if (ripples.length > 6) ripples.shift();
			}
			wake();
		};
		// touch has no hover: forget the contact once the finger lifts
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		const onVisibility = () => {
			previous = 0;
			wake();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(canvas);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				previous = 0;
				wake();
			}
		});
		intersection.observe(canvas);
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerdown', onDown, { passive: true });
		window.addEventListener('pointerup', onUp, { passive: true });
		window.addEventListener('pointercancel', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		let lastDpr = options.dpr;
		poke = () => {
			if (options.dpr !== lastDpr) {
				lastDpr = options.dpr;
				resize();
				return;
			}
			if (!frame) draw();
			wake();
		};

		return () => {
			cancelAnimationFrame(frame);
			poke = undefined;
			resizeObserver.disconnect();
			intersection.disconnect();
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onDown);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteProgram(pass.program);
			gl.deleteVertexArray(vao);
			gl.deleteTexture(fieldTexture);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	}
</script>

<div class={['waves', className]} style:background-color={backgroundColor} {style} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.waves {
		position: absolute;
		inset: 0;
		overflow: hidden;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
