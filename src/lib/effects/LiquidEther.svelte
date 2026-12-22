<script module lang="ts">
	type Rgb = [number, number, number];
	type Point = [number, number];
	type Uniforms = Record<string, WebGLUniformLocation | null>;
	type Program = { program: WebGLProgram; uniforms: Uniforms };
	type Target = { texture: WebGLTexture | null; framebuffer: WebGLFramebuffer | null };
	// a brush stroke from (ax, ay) to (bx, by) that pushes the fluid with velocity (vx, vy)
	type Splat = {
		ax: number;
		ay: number;
		bx: number;
		by: number;
		vx: number;
		vy: number;
		radius: number;
	};

	const shaderNames = [
		'splat',
		'smooth',
		'divergence',
		'pressure',
		'project',
		'advect',
		'display'
	] as const;
	const targetNames = [
		'velocity',
		'velocityNext',
		'divergence',
		'pressure',
		'pressureNext'
	] as const;

	const PIXEL_BUDGET = 2.4e6;
	const MAX_CELLS = 140000;
	const PRESSURE_STEPS = 32;
	const PALETTE_SIZE = 256;

	const vertexShader = /* glsl */ `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vUv = corners[gl_VertexID] * 0.5 + 0.5;
  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);
}`;

	const header = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
uniform vec2 uTexel;
`;

	// adds velocity along a stroke, with a gaussian falloff
	const splat = /* glsl */ `${header}
uniform sampler2D uVelocity;
uniform vec2 uSize;
uniform vec4 uSegment;
uniform vec2 uForce;
uniform float uRadius;

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  return length(p - a - ab * t);
}

void main() {
  float d = segment(vUv * uSize, uSegment.xy, uSegment.zw) / uRadius;
  vec2 velocity = texture(uVelocity, vUv).xy + uForce * exp(-d * d * 6.0);
  fragColor = vec4(velocity, 0.0, 1.0);
}`;

	// viscosity: blends each cell with its neighbours
	const smooth = /* glsl */ `${header}
uniform sampler2D uVelocity;
uniform float uAmount;

void main() {
  vec2 center = texture(uVelocity, vUv).xy;
  vec2 around =
    texture(uVelocity, vUv - vec2(uTexel.x, 0.0)).xy +
    texture(uVelocity, vUv + vec2(uTexel.x, 0.0)).xy +
    texture(uVelocity, vUv - vec2(0.0, uTexel.y)).xy +
    texture(uVelocity, vUv + vec2(0.0, uTexel.y)).xy;
  fragColor = vec4(mix(center, around * 0.25, uAmount), 0.0, 1.0);
}`;

	const divergence = /* glsl */ `${header}
uniform sampler2D uVelocity;
uniform float uWalls;

void main() {
  vec2 center = texture(uVelocity, vUv).xy;
  float left = texture(uVelocity, vUv - vec2(uTexel.x, 0.0)).x;
  float right = texture(uVelocity, vUv + vec2(uTexel.x, 0.0)).x;
  float down = texture(uVelocity, vUv - vec2(0.0, uTexel.y)).y;
  float up = texture(uVelocity, vUv + vec2(0.0, uTexel.y)).y;
  float edge = uWalls > 0.5 ? -1.0 : 0.0;
  if (vUv.x - uTexel.x < 0.0) left = edge * center.x;
  if (vUv.x + uTexel.x > 1.0) right = edge * center.x;
  if (vUv.y - uTexel.y < 0.0) down = edge * center.y;
  if (vUv.y + uTexel.y > 1.0) up = edge * center.y;
  fragColor = vec4(0.5 * (right - left + up - down), 0.0, 0.0, 1.0);
}`;

	const edge = /* glsl */ `
uniform float uWalls;

float pressureAt(sampler2D field, vec2 uv) {
  vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  return texture(field, uv).x * mix(inside.x * inside.y, 1.0, uWalls);
}
`;

	// one Jacobi step of the pressure solve
	const pressure = /* glsl */ `${header}
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
${edge}
void main() {
  vec2 reach = uTexel * 2.0;
  float sum =
    pressureAt(uPressure, vUv - vec2(reach.x, 0.0)) +
    pressureAt(uPressure, vUv + vec2(reach.x, 0.0)) +
    pressureAt(uPressure, vUv - vec2(0.0, reach.y)) +
    pressureAt(uPressure, vUv + vec2(0.0, reach.y));
  fragColor = vec4(sum * 0.25 - texture(uDivergence, vUv).x, 0.0, 0.0, 1.0);
}`;

	// subtracts the pressure gradient so the flow stays incompressible
	const project = /* glsl */ `${header}
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
${edge}
void main() {
  float left = pressureAt(uPressure, vUv - vec2(uTexel.x, 0.0));
  float right = pressureAt(uPressure, vUv + vec2(uTexel.x, 0.0));
  float down = pressureAt(uPressure, vUv - vec2(0.0, uTexel.y));
  float up = pressureAt(uPressure, vUv + vec2(0.0, uTexel.y));
  vec2 velocity = texture(uVelocity, vUv).xy - 0.5 * vec2(right - left, up - down);
  fragColor = vec4(velocity, 0.0, 1.0);
}`;

	// semi-Lagrangian advection with a back-and-forth error correction, clamped to stay stable
	const advect = /* glsl */ `${header}
uniform sampler2D uVelocity;
uniform vec2 uStep;
uniform float uKeep;
uniform float uWalls;

vec2 at(vec2 uv) {
  vec2 outside = max(-uv, uv - 1.0) / uTexel;
  float open = clamp(1.0 - max(outside.x, outside.y) / 1.5, 0.0, 1.0);
  return texture(uVelocity, uv).xy * mix(open, 1.0, uWalls);
}

void main() {
  vec2 start = vUv - at(vUv) * uStep;
  vec2 back = start + at(start) * uStep;
  vec2 corrected = vUv - (back - vUv) * 0.5;
  vec2 origin = corrected - at(corrected) * uStep;
  vec2 a = at(origin + vec2(-0.5, -0.5) * uTexel);
  vec2 b = at(origin + vec2(0.5, -0.5) * uTexel);
  vec2 c = at(origin + vec2(-0.5, 0.5) * uTexel);
  vec2 d = at(origin + vec2(0.5, 0.5) * uTexel);
  vec2 velocity = clamp(at(origin), min(min(a, b), min(c, d)), max(max(a, b), max(c, d)));
  fragColor = vec4(velocity * uKeep, 0.0, 1.0);
}`;

	// colours the flow by its speed, sampling the velocity with a smooth bicubic filter
	const display = /* glsl */ `${header}
uniform sampler2D uVelocity;
uniform sampler2D uPalette;
uniform vec2 uSimSize;
uniform float uSpeedScale;
uniform float uLight;
uniform vec4 uBackground;

vec2 velocityAt(vec2 uv) {
  vec2 st = uv * uSimSize - 0.5;
  vec2 i = floor(st);
  vec2 f = st - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (-f3 + 3.0 * f2 - 3.0 * f + 1.0) / 6.0;
  vec2 w1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0;
  vec2 w2 = (-3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 h0 = (i - 0.5 + w1 / g0) / uSimSize;
  vec2 h1 = (i + 1.5 + w3 / g1) / uSimSize;
  vec2 a = texture(uVelocity, vec2(h0.x, h0.y)).xy;
  vec2 b = texture(uVelocity, vec2(h1.x, h0.y)).xy;
  vec2 c = texture(uVelocity, vec2(h0.x, h1.y)).xy;
  vec2 d = texture(uVelocity, vec2(h1.x, h1.y)).xy;
  return g0.y * (g0.x * a + g1.x * b) + g1.y * (g0.x * c + g1.x * d);
}

void main() {
  float speed = length(velocityAt(vUv)) * uSpeedScale;
  float level = speed < 0.75 ? speed : 0.75 + 0.25 * tanh((speed - 0.75) * 4.0);
  vec3 ink = texture(uPalette, vec2(level, 0.5)).rgb;
  float alpha = level;
  if (uLight > 0.5) {
    float hollow = smoothstep(0.7, 1.6, speed);
    alpha = smoothstep(0.08, 0.5, level) * mix(0.85, 0.1, hollow);
  } else {
    float hot = 1.0 - exp(-max(speed - 0.75, 0.0) * 1.2);
    ink = mix(ink, min(ink * 1.8 + 0.06, vec3(1.0)), hot);
  }
  vec3 color = ink * alpha + uBackground.rgb * uBackground.a * (1.0 - alpha);
  float coverage = alpha + uBackground.a * (1.0 - alpha);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  color += (grain - 0.5) / 255.0 * step(0.002, coverage);
  fragColor = vec4(clamp(color, vec3(0.0), vec3(coverage)), coverage);
}`;

	const fragments = { splat, smooth, divergence, pressure, project, advect, display };

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	/** Share of the velocity that survives a step: it halves every `0.35 + persistence² * 12` seconds. */
	const keepFor = (persistence: number, dt: number) =>
		Math.pow(0.5, dt / (0.35 + persistence * persistence * 12));
	const toLinear = (channel: number) =>
		channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);

	function parseColor(value: string): Rgb | null {
		const text = value.trim();
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
		if (hex) {
			const full = hex[1].length === 3 ? hex[1].replace(/./g, (digit) => digit + digit) : hex[1];
			return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as Rgb;
		}
		const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
		return rgb
			? ([rgb[1], rgb[2], rgb[3]].map((c) => clamp(parseFloat(c) / 255, 0, 1)) as Rgb)
			: null;
	}

	/** A 256-step gradient through the colours, in linear light, as RGBA bytes. */
	function paletteBytes(colors: string[]) {
		const stops = colors.map(parseColor).filter((color) => color !== null);
		const linear = (stops.length ? stops : [[1, 1, 1] as Rgb]).map((color) => color.map(toLinear));
		const data = new Uint8Array(PALETTE_SIZE * 4);
		for (let i = 0; i < PALETTE_SIZE; i++) {
			const t = clamp((i / (PALETTE_SIZE - 1)) * linear.length - 0.5, 0, linear.length - 1);
			const from = Math.min(Math.floor(t), Math.max(linear.length - 2, 0));
			const to = Math.min(from + 1, linear.length - 1);
			const k = t - from;
			const eased = k * k * (3 - 2 * k);
			for (let channel = 0; channel < 3; channel++) {
				const value = linear[from][channel] + (linear[to][channel] - linear[from][channel]) * eased;
				data[i * 4 + channel] = Math.round(clamp(value, 0, 1) * 255);
			}
			data[i * 4 + 3] = 255;
		}
		return data;
	}

	function shaderOf(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		console.error(gl.getShaderInfoLog(shader));
		gl.deleteShader(shader);
		return null;
	}

	function createProgram(gl: WebGL2RenderingContext, fragmentSource: string): Program | null {
		const vertex = shaderOf(gl, gl.VERTEX_SHADER, vertexShader);
		const fragment = shaderOf(gl, gl.FRAGMENT_SHADER, fragmentSource);
		const program = vertex && fragment ? gl.createProgram() : null;
		if (program) {
			gl.attachShader(program, vertex!);
			gl.attachShader(program, fragment!);
			gl.linkProgram(program);
		}
		if (vertex) gl.deleteShader(vertex);
		if (fragment) gl.deleteShader(fragment);
		if (!program) return null;
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			console.error(gl.getProgramInfoLog(program));
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Uniforms = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Palette the flow speed is mapped onto, slowest first; hex or rgb(). */
		colors?: string[];
		intensity?: number;
		/** How hard the pointer pushes the liquid. */
		mouseForce?: number;
		/** Radius of the pointer's brush, in px. */
		cursorSize?: number;
		/** How long the flow lingers after it is stirred, 0 to 1. */
		persistence?: number;
		/** How thick the liquid is, 0 to 1. */
		viscosity?: number;
		/** Share of the box's pixels the flow is simulated at, 0.05 to 1. */
		resolution?: number;
		/** Make the liquid bounce off the edges instead of flowing out. */
		bounceEdges?: boolean;
		/** A click sends a gust through the liquid. */
		clickBurst?: boolean;
		/** Stir the liquid on its own while the pointer is away. */
		autoDemo?: boolean;
		autoSpeed?: number;
		autoIntensity?: number;
		/** How long the pointer must rest before the auto demo resumes, in ms. */
		autoResumeDelay?: number;
		/** Sweep the liquid once when mounted. */
		intro?: boolean;
		/** Print the flow as soft coloured ink so it reads on a light page. */
		lightMode?: boolean;
		/** Paint behind the liquid; `transparent` lets the page show through. */
		backgroundColor?: string;
		/** Highest pixel ratio the canvas renders at. */
		maxDevicePixelRatio?: number;
		class?: string;
		style?: string;
	}

	let {
		colors = ['#19b378', '#6fddad', '#d0f6e4'],
		intensity = 1,
		mouseForce = 20,
		cursorSize = 100,
		persistence = 0.75,
		viscosity = 0,
		resolution = 0.5,
		bounceEdges = false,
		clickBurst = true,
		autoDemo = true,
		autoSpeed = 0.5,
		autoIntensity = 2.2,
		autoResumeDelay = 1000,
		intro = true,
		lightMode = false,
		backgroundColor = 'transparent',
		maxDevicePixelRatio = 2,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// bumped when the browser hands the GL context back after losing it
	let restores = $state(0);
	let refresh: (() => void) | undefined;

	const look = $derived.by(() => {
		const palette = Array.isArray(colors) ? colors : [colors];
		const paper = backgroundColor === 'transparent' ? null : parseColor(backgroundColor);
		return {
			palette,
			paletteKey: palette.join(','),
			intensity: Math.max(0, intensity),
			force: Math.max(0, mouseForce),
			radius: clamp(cursorSize, 4, 600),
			persistence: clamp(persistence, 0, 1),
			viscosity: clamp(viscosity, 0, 1),
			resolution: clamp(resolution, 0.05, 1),
			walls: bounceEdges,
			clickBurst,
			autoDemo,
			autoSpeed: Math.max(0, autoSpeed),
			autoIntensity: Math.max(0, autoIntensity),
			autoResumeDelay: Math.max(0, autoResumeDelay),
			light: lightMode,
			paper: paper ? [...paper, 1] : [0, 0, 0, 0],
			maxRatio: clamp(maxDevicePixelRatio, 0.5, 3)
		};
	});

	$effect(() => {
		const generation = restores;
		return untrack(() => start(generation));
	});

	// every prop but the intro is read live; a change just schedules another frame
	$effect(() => {
		void look;
		untrack(() => refresh?.());
	});

	function start(generation: number) {
		const surface = canvas; // bind:this clears `canvas` when the component goes
		const gl = surface.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			powerPreference: 'high-performance'
		});
		// the flow lives in half-float textures
		if (
			!gl ||
			!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
		)
			return;
		const programs = {} as Record<(typeof shaderNames)[number], Program>;
		for (const name of shaderNames) {
			const linked = createProgram(gl, fragments[name]);
			if (!linked) {
				Object.values(programs).forEach((entry) => gl.deleteProgram(entry.program));
				return;
			}
			programs[name] = linked;
		}

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const vao = gl.createVertexArray();
		const box = { width: 1, height: 1 };
		const grid = { width: 0, height: 0 };
		const targets = {} as Record<(typeof targetNames)[number], Target>;
		const pointer = {
			x: 0,
			y: 0,
			fromX: 0,
			fromY: 0,
			dx: 0,
			dy: 0,
			inside: false,
			ready: false,
			moved: false,
			last: 0
		};
		const wanderer = { phase: Math.random() * 100, x: 0, y: 0, ready: false, ramp: 0 };
		const opening = { active: intro && !still && generation === 0, time: 0 };
		const splats: Splat[] = [];
		const bursts: Splat[] = [];
		// how much flow is left to show: frames stop once it has died down
		let energy = 1;
		let lastInput = -Infinity;
		let frame = 0;
		let last = 0;
		let inView = true;
		let pageShown = document.visibilityState !== 'hidden';
		let lost = false;
		let shownPalette = '';

		const paletteTexture = gl.createTexture();
		const filter = (texture: WebGLTexture | null) => {
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		};
		filter(paletteTexture);

		const makeTarget = (width: number, height: number, channels: 1 | 2): Target => {
			const texture = gl.createTexture();
			filter(texture);
			gl.texImage2D(
				gl.TEXTURE_2D,
				0,
				channels === 2 ? gl.RG16F : gl.R16F,
				width,
				height,
				0,
				channels === 2 ? gl.RG : gl.RED,
				gl.HALF_FLOAT,
				null
			);
			const framebuffer = gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			return { texture, framebuffer };
		};

		const dropTargets = () => {
			for (const name of targetNames) {
				if (!targets[name]) continue;
				gl.deleteTexture(targets[name].texture);
				gl.deleteFramebuffer(targets[name].framebuffer);
				delete (targets as Partial<typeof targets>)[name];
			}
		};

		const fit = () => {
			const s = look;
			const rect = container.getBoundingClientRect();
			const width = Math.max(1, rect.width);
			const height = Math.max(1, rect.height);
			const ratio = Math.min(
				devicePixelRatio || 1,
				s.maxRatio,
				Math.sqrt(PIXEL_BUDGET / (width * height))
			);
			const pixelsX = Math.max(1, Math.round(width * ratio));
			const pixelsY = Math.max(1, Math.round(height * ratio));
			if (surface.width !== pixelsX || surface.height !== pixelsY) {
				surface.width = pixelsX;
				surface.height = pixelsY;
			}
			Object.assign(box, { width, height });
			// the simulation grid is coarser than the screen and capped in cells
			const base = s.resolution * 0.5;
			const scale = base * Math.min(1, Math.sqrt(MAX_CELLS / (width * height * base * base)));
			const cellsX = clamp(Math.round(width * scale), 16, 1024);
			const cellsY = clamp(Math.round(height * scale), 16, 1024);
			if (cellsX === grid.width && cellsY === grid.height) return;
			dropTargets();
			Object.assign(grid, { width: cellsX, height: cellsY });
			targets.velocity = makeTarget(cellsX, cellsY, 2);
			targets.velocityNext = makeTarget(cellsX, cellsY, 2);
			targets.divergence = makeTarget(cellsX, cellsY, 1);
			targets.pressure = makeTarget(cellsX, cellsY, 1);
			targets.pressureNext = makeTarget(cellsX, cellsY, 1);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		};

		const swap = (a: keyof typeof targets, b: keyof typeof targets) =>
			([targets[a], targets[b]] = [targets[b], targets[a]]);

		const bindTexture = (
			unit: number,
			texture: WebGLTexture | null,
			location: WebGLUniformLocation | null
		) => {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.uniform1i(location, unit);
		};

		const run = (entry: Program, output: Target | null, bind: (uniforms: Uniforms) => void) => {
			gl.useProgram(entry.program);
			gl.uniform2f(entry.uniforms.uTexel, 1 / grid.width, 1 / grid.height);
			bind(entry.uniforms);
			gl.bindFramebuffer(gl.FRAMEBUFFER, output ? output.framebuffer : null);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const simulate = (dt: number) => {
			const s = look;
			const walls = s.walls ? 1 : 0;
			gl.viewport(0, 0, grid.width, grid.height);
			for (const brush of splats) {
				run(programs.splat, targets.velocityNext, (u) => {
					bindTexture(0, targets.velocity.texture, u.uVelocity);
					gl.uniform2f(u.uSize, box.width, box.height);
					gl.uniform4f(u.uSegment, brush.ax, brush.ay, brush.bx, brush.by);
					gl.uniform2f(u.uForce, brush.vx, brush.vy);
					gl.uniform1f(u.uRadius, brush.radius);
				});
				swap('velocity', 'velocityNext');
			}
			splats.length = 0;
			const passes = Math.ceil(s.viscosity * 4);
			for (let pass = 0; pass < passes; pass++) {
				run(programs.smooth, targets.velocityNext, (u) => {
					bindTexture(0, targets.velocity.texture, u.uVelocity);
					gl.uniform1f(u.uAmount, Math.min(1, s.viscosity * 4 - pass) * 0.9);
				});
				swap('velocity', 'velocityNext');
			}
			run(programs.divergence, targets.divergence, (u) => {
				bindTexture(0, targets.velocity.texture, u.uVelocity);
				gl.uniform1f(u.uWalls, walls);
			});
			for (let i = 0; i < PRESSURE_STEPS; i++) {
				run(programs.pressure, targets.pressureNext, (u) => {
					bindTexture(0, targets.pressure.texture, u.uPressure);
					bindTexture(1, targets.divergence.texture, u.uDivergence);
					gl.uniform1f(u.uWalls, walls);
				});
				swap('pressure', 'pressureNext');
			}
			run(programs.project, targets.velocityNext, (u) => {
				bindTexture(0, targets.pressure.texture, u.uPressure);
				bindTexture(1, targets.velocity.texture, u.uVelocity);
				gl.uniform1f(u.uWalls, walls);
			});
			swap('velocity', 'velocityNext');
			run(programs.advect, targets.velocityNext, (u) => {
				bindTexture(0, targets.velocity.texture, u.uVelocity);
				gl.uniform2f(u.uStep, dt / box.width, dt / box.height);
				gl.uniform1f(u.uKeep, keepFor(s.persistence, dt));
				gl.uniform1f(u.uWalls, walls);
			});
			swap('velocity', 'velocityNext');
		};

		const render = () => {
			const s = look;
			if (s.paletteKey !== shownPalette) {
				shownPalette = s.paletteKey;
				gl.bindTexture(gl.TEXTURE_2D, paletteTexture);
				gl.texImage2D(
					gl.TEXTURE_2D,
					0,
					gl.RGBA8,
					PALETTE_SIZE,
					1,
					0,
					gl.RGBA,
					gl.UNSIGNED_BYTE,
					paletteBytes(s.palette)
				);
			}
			gl.viewport(0, 0, surface.width, surface.height);
			run(programs.display, null, (u) => {
				bindTexture(0, targets.velocity.texture, u.uVelocity);
				bindTexture(1, paletteTexture, u.uPalette);
				gl.uniform2f(u.uSimSize, grid.width, grid.height);
				gl.uniform1f(
					u.uSpeedScale,
					(1.25 * s.intensity) / (0.84 * Math.max(box.width, box.height))
				);
				gl.uniform1f(u.uLight, s.light ? 1 : 0);
				gl.uniform4f(u.uBackground, s.paper[0], s.paper[1], s.paper[2], s.paper[3]);
			});
		};

		// wandering path of the auto demo, as a point in the box
		const wander = (t: number): Point => {
			const x = 0.62 * Math.sin(t * 0.83 + 1.3) + 0.38 * Math.sin(t * 1.71 + 0.4);
			const y = 0.6 * Math.sin(t * 1.07 + 2.1) + 0.4 * Math.cos(t * 0.61 + 0.7);
			return [(0.5 + 0.41 * x) * box.width, (0.5 + 0.41 * y) * box.height];
		};

		// the opening gesture: one wide swirl around the middle
		const sweep = (t: number): Point => {
			const k = clamp(t / 1.4, 0, 1);
			const eased = 1 - Math.pow(1 - k, 3);
			const angle = -0.6 + eased * 3.6;
			const reach = 0.08 + 0.3 * eased;
			return [
				(0.5 + Math.cos(angle) * reach * 1.1) * box.width,
				(0.5 + Math.sin(angle) * reach * (box.width / box.height) * 0.75) * box.height
			];
		};

		const stroke = (from: Point, to: Point, dt: number, scale: number, radius: number) =>
			splats.push({
				ax: from[0],
				ay: from[1],
				bx: to[0],
				by: to[1],
				vx: clamp(((to[0] - from[0]) / dt) * scale, -6000, 6000),
				vy: clamp(((to[1] - from[1]) / dt) * scale, -6000, 6000),
				radius
			});

		const draw = (now: number) => {
			frame = 0;
			if (lost) return;
			const s = look;
			const dt = clamp((now - last) / 1000 || 0, 0, 1 / 30);
			last = Math.max(last, now);
			const pace = Math.min(1, dt * 60);
			const idle = now - lastInput > s.autoResumeDelay && !pointer.inside;

			if (opening.active && dt > 0) {
				const from = sweep(opening.time);
				opening.time += dt;
				const swell = Math.sin(Math.min(1, opening.time / 1.4) * Math.PI);
				stroke(from, sweep(opening.time), dt, 0.2 * swell, s.radius);
				energy = 1;
				if (opening.time > 1.4) opening.active = false;
			} else if (s.autoDemo && !still && idle && dt > 0) {
				wanderer.ramp = Math.min(1, wanderer.ramp + dt / 0.8);
				wanderer.phase += dt * s.autoSpeed * 1.6;
				const spot = wander(wanderer.phase);
				if (wanderer.ready) {
					const gust = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.sin(wanderer.phase * 2.6), 2);
					const scale =
						(s.force / 20) * 0.45 * s.autoIntensity * wanderer.ramp * wanderer.ramp * gust * pace;
					stroke([wanderer.x, wanderer.y], spot, dt, scale, s.radius);
				}
				[wanderer.x, wanderer.y] = spot;
				wanderer.ready = true;
				energy = 1;
			} else {
				wanderer.ramp = 0;
			}

			if (pointer.moved && dt > 0) {
				pointer.moved = false;
				const span = Math.max(now - pointer.last, 8) / 1000;
				stroke(
					[pointer.fromX, pointer.fromY],
					[pointer.x, pointer.y],
					span,
					(s.force / 20) * 0.15 * pace,
					s.radius
				);
				pointer.fromX = pointer.x;
				pointer.fromY = pointer.y;
				pointer.last = now;
				energy = 1;
			}

			const burst = bursts.shift();
			if (burst) splats.push(burst);

			gl.bindVertexArray(vao);
			gl.disable(gl.BLEND);
			if (dt > 0) simulate(dt);
			render();

			energy *= keepFor(s.persistence, dt);
			const busy =
				opening.active ||
				(s.autoDemo && !still) ||
				energy > 0.002 ||
				bursts.length > 0 ||
				pointer.moved;
			if (busy && inView && pageShown) frame = requestAnimationFrame(draw);
		};

		// frames only run while there is flow, the box is on screen and the tab is shown
		const schedule = () => {
			if (frame || lost || !inView || !pageShown) return;
			last = performance.now();
			frame = requestAnimationFrame(draw);
		};
		refresh = () => {
			fit();
			render();
			schedule();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			return {
				x: event.clientX - rect.left,
				y: rect.bottom - event.clientY, // GL's y runs upwards
				inside:
					event.clientX >= rect.left &&
					event.clientX <= rect.right &&
					event.clientY >= rect.top &&
					event.clientY <= rect.bottom
			};
		};
		const onMove = (event: PointerEvent) => {
			const spot = locate(event);
			pointer.inside = spot.inside;
			if (!spot.inside) {
				pointer.ready = false;
				return;
			}
			lastInput = performance.now();
			opening.active = false;
			if (!pointer.ready) {
				Object.assign(pointer, {
					fromX: spot.x,
					fromY: spot.y,
					x: spot.x,
					y: spot.y,
					last: lastInput,
					ready: true
				});
			}
			const travelX = spot.x - pointer.x;
			const travelY = spot.y - pointer.y;
			if (Math.hypot(travelX, travelY) > 0.5) {
				pointer.dx = pointer.dx * 0.7 + travelX * 0.3;
				pointer.dy = pointer.dy * 0.7 + travelY * 0.3;
			}
			pointer.x = spot.x;
			pointer.y = spot.y;
			pointer.moved = true;
			schedule();
		};
		const onDown = (event: PointerEvent) => {
			const s = look;
			const spot = locate(event);
			if (!spot.inside) return;
			lastInput = performance.now();
			if (!s.clickBurst || still) return;
			// the gust goes the way the pointer was last heading
			const heading =
				Math.hypot(pointer.dx, pointer.dy) > 1
					? Math.atan2(pointer.dy, pointer.dx)
					: Math.random() * Math.PI * 2;
			const dirX = Math.cos(heading);
			const dirY = Math.sin(heading);
			const reach = s.radius * 0.5;
			const push = 1400 * (s.force / 20);
			bursts.push({
				ax: spot.x - dirX * reach,
				ay: spot.y - dirY * reach,
				bx: spot.x + dirX * reach,
				by: spot.y + dirY * reach,
				vx: dirX * push,
				vy: dirY * push,
				radius: s.radius * 0.9
			});
			if (bursts.length > 4) bursts.shift();
			energy = 1;
			schedule();
		};
		const onLeave = () => {
			pointer.inside = false;
			pointer.ready = false;
		};
		const onUp = (event: PointerEvent) => event.pointerType !== 'mouse' && onLeave();
		// the liquid follows the pointer over the whole page, not only over the box
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerdown', onDown, { passive: true });
		window.addEventListener('pointerup', onUp, { passive: true });
		window.addEventListener('pointercancel', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);

		const onLost = (event: Event) => {
			event.preventDefault();
			lost = true;
			cancelAnimationFrame(frame);
			frame = 0;
		};
		const onRestored = () => restores++;
		surface.addEventListener('webglcontextlost', onLost);
		surface.addEventListener('webglcontextrestored', onRestored);

		const resizer = new ResizeObserver(() => refresh?.());
		resizer.observe(container);
		const viewer = new IntersectionObserver((entries) => {
			inView = entries.some((entry) => entry.isIntersecting);
			schedule();
		});
		viewer.observe(container);
		const onVisibility = () => {
			pageShown = document.visibilityState !== 'hidden';
			schedule();
		};
		document.addEventListener('visibilitychange', onVisibility);

		refresh();

		return () => {
			cancelAnimationFrame(frame);
			refresh = undefined;
			resizer.disconnect();
			viewer.disconnect();
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onDown);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			surface.removeEventListener('webglcontextlost', onLost);
			surface.removeEventListener('webglcontextrestored', onRestored);
			if (!gl.isContextLost()) {
				dropTargets();
				gl.deleteTexture(paletteTexture);
				gl.deleteVertexArray(vao);
				Object.values(programs).forEach((entry) => gl.deleteProgram(entry.program));
			}
			// a restored context reuses this canvas; only a removed canvas gives it up
			setTimeout(() => surface.isConnected || gl.getExtension('WEBGL_lose_context')?.loseContext());
		};
	}
</script>

<div bind:this={container} class={['liquid-ether', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.liquid-ether {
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
	}
</style>
