<script module lang="ts">
	export type CursorGridFalloff = 'linear' | 'smooth' | 'sharp';
	export type CursorGridHighlight = 'area' | 'cell';
	export type CursorGridStyle = 'lines' | 'dashed' | 'dots' | 'crosses';

	type Pulse = { x: number; y: number; born: number; strength: number };

	/** Length of the opening ripple, in seconds. */
	const INTRO = 1.4;
	const styles: Record<string, number> = { lines: 0, dashed: 1, dots: 2, crosses: 3 };
	const curves: Record<string, (t: number) => number> = {
		linear: (t) => t,
		smooth: (t) => t * t * (3 - 2 * t),
		sharp: (t) => t * t * t
	};

	// one triangle that covers the screen, built from the vertex id
	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uResolution;
uniform vec2 uOffset;
uniform float uCellSize;
uniform sampler2D uState;
uniform ivec2 uCells;
uniform vec3 uColor;
uniform vec3 uGridColor;
uniform float uLineWidth;
uniform float uMaxOpacity;
uniform float uFillOpacity;
uniform float uGridOpacity;
uniform float uCellRadius;
uniform float uCellGap;
uniform int uGridStyle;
uniform vec2 uPointer;
uniform float uRadius;
uniform float uSpotlight;
uniform float uPresence;
uniform float uEdgeFade;
uniform float uReveal;
out vec4 outColor;

float level(vec2 cell) {
  if (cell.x < 0.0 || cell.y < 0.0 || cell.x >= float(uCells.x) || cell.y >= float(uCells.y)) return 0.0;
  float v = texelFetch(uState, ivec2(cell), 0).r;
  return v * v * (3.0 - 2.0 * v);
}

// coverage of a line of the given width at distance d, thinner than a pixel fades instead
float line(float d, float width) {
  float w = max(width, 1.0);
  return clamp(w * 0.5 + 0.5 - d, 0.0, 1.0) * (width / w);
}

float roundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec2 smoother(vec2 t) {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 pos = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
  vec2 g = (pos - uOffset) / uCellSize;
  vec2 cell = floor(g);
  vec2 f = g - cell;
  vec2 edge = min(f, 1.0 - f) * uCellSize;

  float vx = line(edge.x, uLineWidth);
  float vy = line(edge.y, uLineWidth);
  if (uGridStyle == 1) {
    float dash = uCellSize / 6.0;
    vx *= step(0.5, fract((pos.y - uOffset.y) / dash + 0.25));
    vy *= step(0.5, fract((pos.x - uOffset.x) / dash + 0.25));
  } else if (uGridStyle == 2) {
    vx = clamp(max(uLineWidth * 1.25, 1.2) + 0.5 - length(edge), 0.0, 1.0);
    vy = 0.0;
  } else if (uGridStyle == 3) {
    float arm = uCellSize * 0.1 + uLineWidth;
    vx *= step(edge.y, arm);
    vy *= step(edge.x, arm);
  }
  float mark = max(vx, vy);

  vec2 toPointer = pos - uPointer;
  float spot = exp(-dot(toPointer, toPointer) / max(uRadius * uRadius, 1.0) * 1.6) * uSpotlight * uPresence;

  vec2 center = uResolution * 0.5;
  float front = uReveal * (length(center) + uCellSize * 2.0);
  float shown = uReveal >= 1.0 ? 1.0 : smoothstep(front, front - uCellSize * 2.0, length(pos - center));

  float fade = 1.0;
  if (uEdgeFade > 0.0) {
    vec2 norm = pos / uResolution;
    vec2 a = smoother(clamp(norm / uEdgeFade, 0.0, 1.0));
    vec2 b = smoother(clamp((1.0 - norm) / uEdgeFade, 0.0, 1.0));
    fade = a.x * a.y * b.x * b.y;
  }

  float own = level(cell);
  float gridAlpha = mark * min(uGridOpacity + spot * 0.45, 1.0) * fade * shown;
  float litAlpha = 0.0;
  float fillAlpha = 0.0;

  if (uCellGap <= 0.0 && uCellRadius <= 0.0) {
    // shared edges take the brighter of the two cells, corners the brightest of four
    vec2 side = step(0.5, f) * 2.0 - 1.0;
    float ex = max(own, level(cell + vec2(side.x, 0.0)));
    float ey = max(own, level(cell + vec2(0.0, side.y)));
    float joint = max(max(ex, ey), level(cell + side));
    float lit = uGridStyle == 2
      ? vx * joint
      : max(vx * (edge.y < uLineWidth ? joint : ex), vy * (edge.x < uLineWidth ? joint : ey));
    litAlpha = lit * uMaxOpacity;
    fillAlpha = own * uFillOpacity;
  } else if (own > 0.0) {
    vec2 local = (f - 0.5) * uCellSize;
    float halfSize = uCellSize * 0.5 - max(uCellGap, 0.0);
    float sd = roundBox(local, vec2(halfSize), min(uCellRadius, halfSize));
    float inside = clamp(0.5 - sd, 0.0, 1.0);
    float border = line(abs(sd + uLineWidth * 0.5), uLineWidth) * inside;
    litAlpha = border * own * uMaxOpacity;
    fillAlpha = inside * own * uFillOpacity;
  }

  float cellAlpha = clamp(max(litAlpha, fillAlpha) * fade, 0.0, 1.0);
  float alpha = cellAlpha + gridAlpha * (1.0 - cellAlpha);
  outColor = vec4(uColor * cellAlpha + uGridColor * gridAlpha * (1.0 - cellAlpha), alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function rgb(hex: string) {
		let digits = hex.replace('#', '').trim();
		if (digits.length === 3 || digits.length === 4) digits = [...digits.slice(0, 3)].map((c) => c + c).join('');
		const value = parseInt(digits.slice(0, 6), 16);
		if (Number.isNaN(value)) return [1, 1, 1];
		return [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => channel / 255);
	}

	function build(gl: WebGL2RenderingContext) {
		const program = gl.createProgram();
		const shaders = [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment]
		].map(([type, source]) => {
			const shader = gl.createShader(type as number)!;
			gl.shaderSource(shader, source as string);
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
</script>

<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'color' | 'children'> {
		/** In px. */
		cellSize?: number;
		/** Colour of lit cells and pulses, as hex. */
		color?: string;
		/** Colour of the grid lines, as hex. */
		gridColor?: string;
		/** Reach of the highlight around the pointer, in px. */
		radius?: number;
		falloff?: CursorGridFalloff;
		/** Light every cell within the radius, or only the one under the pointer. */
		highlight?: CursorGridHighlight;
		/** How long a cell stays lit after the pointer leaves it, in ms. */
		holdTime?: number;
		/** In ms. */
		fadeDuration?: number;
		/** In px. */
		lineWidth?: number;
		/** Opacity of lit lines, 0 to 1. */
		maxOpacity?: number;
		/** Opacity of the fill inside lit cells, 0 to 1. */
		fillOpacity?: number;
		/** Opacity of the resting grid, 0 to 1. */
		gridOpacity?: number;
		gridStyle?: CursorGridStyle;
		/** Corner radius of lit tiles, in px. */
		cellRadius?: number;
		/** Inset of lit tiles, in px; with a radius or gap cells light as separate tiles. */
		cellGap?: number;
		/** Brightens the grid lines around the pointer, 0 to 1. */
		spotlight?: number;
		/** Send a ripple across the grid on click. */
		clickPulse?: boolean;
		/** Ripple speed, in px per second. */
		pulseSpeed?: number;
		/** Cells that light up on their own, 0 to 1. */
		ambient?: number;
		/** Share of each side that fades out, 0 to 0.5. */
		edgeFade?: number;
		/** Open with a ripple from the centre. */
		intro?: boolean;
		/** Pick colours for a light background. */
		lightMode?: boolean;
		/** Pixel ratio; the screen's, up to 2, when left out. */
		dpr?: number;
		children?: Snippet;
	}

	let {
		cellSize = 60,
		color,
		gridColor,
		radius = 140,
		falloff = 'smooth',
		highlight = 'area',
		holdTime = 400,
		fadeDuration = 800,
		lineWidth = 1,
		maxOpacity = 1,
		fillOpacity = 0.06,
		gridOpacity = 0.08,
		gridStyle = 'lines',
		cellRadius = 0,
		cellGap = 0,
		spotlight = 0.6,
		clickPulse = true,
		pulseSpeed = 600,
		ambient = 0,
		edgeFade = 0.2,
		intro = true,
		lightMode = false,
		dpr,
		children,
		class: className,
		...rest
	}: Props = $props();

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let refresh: (() => void) | undefined;

	// clamped once here, read by the render loop
	const look = $derived({
		cellSize: Math.max(8, cellSize),
		color: rgb(color || (lightMode ? '#149e69' : '#3dca8f')),
		gridColor: rgb(gridColor || (lightMode ? '#0a0a0a' : '#ffffff')),
		radius: Math.max(1, radius),
		curve: curves[falloff] ?? curves.linear,
		highlight,
		hold: Math.max(0, holdTime) / 1000,
		fade: Math.max(16, fadeDuration) / 1000,
		lineWidth: Math.max(0.25, lineWidth),
		maxOpacity: clamp(maxOpacity, 0, 1),
		fillOpacity: clamp(fillOpacity, 0, 1),
		gridOpacity: clamp(gridOpacity, 0, 1),
		gridStyle: styles[gridStyle] ?? 0,
		cellRadius: Math.max(0, cellRadius),
		cellGap: Math.max(0, cellGap),
		spotlight: clamp(spotlight, 0, 1),
		clickPulse,
		pulseSpeed: Math.max(1, pulseSpeed),
		ambient: clamp(ambient, 0, 1),
		edgeFade: clamp(edgeFade, 0, 0.5),
		intro,
		dpr
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
		const shader = gl && build(gl);
		if (!gl || !shader) return; // no WebGL2: leave the box empty
		const u = shader.uniforms;
		const vao = gl.createVertexArray();
		const texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { width: 1, height: 1, ratio: 1, cell: 0 };
		const grid = { cols: 0, rows: 0, x: 0, y: 0 };
		const pointer = { x: 0, y: 0, inside: false };
		const smooth = { x: 0, y: 0 };
		const pulses: Pulse[] = [];
		// per cell: shown level, ripple level, level it heads for, and when it was last lit
		let level = new Float32Array(0);
		let wave = new Float32Array(0);
		let goal = new Float32Array(0);
		let touched = new Float32Array(0);
		let bytes = new Uint8Array(0);
		let presence = 0;
		let clock = 0;
		let opening = look.intro && !still ? 0 : 1;
		let frame = 0;
		let last = 0;
		let visible = true;
		let dirty = true;

		const rebuild = () => {
			view.width = Math.max(1, root.clientWidth);
			view.height = Math.max(1, root.clientHeight);
			view.ratio = Math.min(look.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * view.ratio));
			canvas.height = Math.max(1, Math.round(view.height * view.ratio));
			const size = look.cellSize;
			const cols = Math.ceil(view.width / size) + 1;
			const rows = Math.ceil(view.height / size) + 1;
			const changed = cols !== grid.cols || rows !== grid.rows || size !== view.cell;
			Object.assign(grid, { cols, rows, x: (view.width - cols * size) / 2, y: (view.height - rows * size) / 2 });
			view.cell = size;
			if (changed) {
				level = new Float32Array(cols * rows);
				wave = new Float32Array(cols * rows);
				goal = new Float32Array(cols * rows);
				touched = new Float32Array(cols * rows).fill(-1e9);
				bytes = new Uint8Array(cols * rows);
				gl.bindTexture(gl.TEXTURE_2D, texture);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, cols, rows, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
			}
			dirty = true;
		};

		const light = (index: number, value: number) => {
			if (value > goal[index]) goal[index] = value;
			touched[index] = clock;
		};

		/** Calls back with the index and centre of every cell whose centre lies within reach of (x, y). */
		const around = (x: number, y: number, reach: number, visit: (index: number, cx: number, cy: number) => void) => {
			const size = view.cell;
			const col0 = Math.max(0, Math.floor((x - reach - grid.x) / size));
			const col1 = Math.min(grid.cols - 1, Math.floor((x + reach - grid.x) / size));
			const row0 = Math.max(0, Math.floor((y - reach - grid.y) / size));
			const row1 = Math.min(grid.rows - 1, Math.floor((y + reach - grid.y) / size));
			for (let row = row0; row <= row1; row++)
				for (let col = col0; col <= col1; col++)
					visit(row * grid.cols + col, grid.x + (col + 0.5) * size, grid.y + (row + 0.5) * size);
		};

		const energize = (x: number, y: number) => {
			if (look.highlight === 'cell') {
				const col = Math.floor((x - grid.x) / view.cell);
				const row = Math.floor((y - grid.y) / view.cell);
				if (col >= 0 && row >= 0 && col < grid.cols && row < grid.rows) light(row * grid.cols + col, 1);
				return;
			}
			const { radius, curve } = look;
			around(x, y, radius, (index, cx, cy) => {
				const value = curve(1 - Math.hypot(cx - x, cy - y) / radius);
				if (value > 0) light(index, value);
			});
		};

		const ripple = () => {
			const ahead = view.cell * 0.6;
			const behind = view.cell * 1.4;
			const far = Math.hypot(view.width, view.height);
			wave.fill(0);
			for (let k = pulses.length - 1; k >= 0; k--) {
				const pulse = pulses[k];
				const ring = (clock - pulse.born) * look.pulseSpeed;
				if (ring - behind * 2 > far) {
					pulses.splice(k, 1);
					continue;
				}
				if (ring < 0) continue;
				const envelope = pulse.strength * Math.pow(Math.max(0, 1 - ring / (far + behind)), 0.6);
				around(pulse.x, pulse.y, ring + ahead * 2, (index, cx, cy) => {
					const offset = Math.hypot(cx - pulse.x, cy - pulse.y) - ring;
					if (offset > ahead * 2 || offset < -behind * 2) return;
					const t = offset > 0 ? offset / ahead : offset / behind;
					wave[index] = Math.max(wave[index], envelope * Math.exp(-t * t));
				});
			}
			dirty = true;
		};

		const draw = () => {
			const { ratio } = view;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(shader.program);
			gl.bindVertexArray(vao);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			if (dirty) {
				for (let i = 0; i < level.length; i++) bytes[i] = Math.round(clamp(Math.max(level[i], wave[i]), 0, 1) * 255);
				gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.cols, grid.rows, gl.RED, gl.UNSIGNED_BYTE, bytes);
				dirty = false;
			}
			const lineWidth = look.lineWidth * ratio;
			// odd device widths sit on half pixels so they stay crisp
			const snap = Math.round(lineWidth) % 2 === 1 ? 0.5 : 0;
			gl.uniform1i(u.uState, 0);
			gl.uniform2f(u.uResolution, canvas.width, canvas.height);
			gl.uniform2f(u.uOffset, Math.round(grid.x * ratio) + snap, Math.round(grid.y * ratio) + snap);
			gl.uniform1f(u.uCellSize, view.cell * ratio);
			gl.uniform2i(u.uCells, grid.cols, grid.rows);
			gl.uniform3fv(u.uColor, look.color);
			gl.uniform3fv(u.uGridColor, look.gridColor);
			gl.uniform1f(u.uLineWidth, lineWidth);
			gl.uniform1f(u.uMaxOpacity, look.maxOpacity);
			gl.uniform1f(u.uFillOpacity, look.fillOpacity);
			gl.uniform1f(u.uGridOpacity, look.gridOpacity);
			gl.uniform1f(u.uCellRadius, look.cellRadius * ratio);
			gl.uniform1f(u.uCellGap, look.cellGap * ratio);
			gl.uniform1i(u.uGridStyle, look.gridStyle);
			gl.uniform2f(u.uPointer, smooth.x * ratio, smooth.y * ratio);
			gl.uniform1f(u.uRadius, look.radius * ratio);
			gl.uniform1f(u.uSpotlight, look.spotlight);
			gl.uniform1f(u.uPresence, presence);
			gl.uniform1f(u.uEdgeFade, look.edgeFade);
			gl.uniform1f(u.uReveal, opening >= 1 ? 1 : 1 - Math.pow(1 - opening, 2.2));
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.bindVertexArray(null);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!visible || document.hidden) return;
			const dt = last ? clamp((now - last) / 1000, 0, 1 / 20) : 1 / 60;
			last = now;
			clock += dt;
			if (opening < 1) opening = Math.min(1, opening + dt / INTRO);

			const follow = 1 - Math.exp(-dt / 0.07);
			smooth.x += (pointer.x - smooth.x) * follow;
			smooth.y += (pointer.y - smooth.y) * follow;
			const present = pointer.inside ? 1 : 0;
			presence += (present - presence) * (1 - Math.exp(-dt / 0.25));

			const ambient = look.ambient > 0 && !still;
			if (ambient && level.length) {
				const chance = look.ambient * dt * level.length * 0.04;
				let spawns = Math.floor(chance) + (Math.random() < chance % 1 ? 1 : 0);
				while (spawns-- > 0) light(Math.floor(Math.random() * level.length), 0.25 + Math.random() * 0.45);
			}
			if (pulses.length) ripple();
			else if (wave.some((value) => value > 0)) {
				wave.fill(0);
				dirty = true;
			}

			const decay = dt / look.fade;
			const attack = 1 - Math.exp(-dt / 0.045);
			let busy = ambient || pulses.length > 0 || opening < 1 || Math.abs(presence - present) > 0.002;
			for (let i = 0; i < level.length; i++) {
				if (goal[i] <= 0 && level[i] <= 0) continue;
				if (clock - touched[i] > look.hold) goal[i] = Math.max(0, goal[i] - decay);
				const before = level[i];
				const next = goal[i] > before ? before + (goal[i] - before) * attack : goal[i];
				level[i] = next < 0.002 ? 0 : next;
				if (level[i] !== before) dirty = true;
				if (level[i] > 0 || goal[i] > 0) busy = true;
			}
			if (presence > 0.002 && Math.abs(smooth.x - pointer.x) + Math.abs(smooth.y - pointer.y) > 0.05) busy = true;

			draw();
			if (busy) frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (frame || !visible || document.hidden) return;
			last = 0;
			frame = requestAnimationFrame(tick);
		};

		const locate = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};

		const onMove = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			const was = pointer.inside;
			pointer.inside = inside;
			if (inside) {
				Object.assign(pointer, { x, y });
				if (!was) Object.assign(smooth, { x, y });
				energize(x, y);
			}
			if (inside || was) wake();
		};
		const onDown = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (!inside || !look.clickPulse || still) return;
			pulses.push({ x, y, born: clock, strength: 1 });
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};

		const resizer = new ResizeObserver(() => {
			rebuild();
			draw();
			wake();
		});
		resizer.observe(root);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			wake();
		});
		watcher.observe(root);
		const html = document.documentElement;
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		html.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', wake);

		rebuild();
		if (opening < 1) pulses.push({ x: view.width / 2, y: view.height / 2, born: 0.15, strength: 0.6 });
		draw();
		wake();
		refresh = () => {
			if (look.cellSize !== view.cell) rebuild();
			dirty = true;
			draw();
			wake();
		};

		return () => {
			cancelAnimationFrame(frame);
			refresh = undefined;
			resizer.disconnect();
			watcher.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			html.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', wake);
			gl.deleteTexture(texture);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(shader.program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// redraw with the new options
	$effect(() => {
		void look;
		untrack(() => refresh?.());
	});
</script>

<div bind:this={root} class={['cursor-grid', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	{#if children}
		<div class="content">{@render children()}</div>
	{/if}
</div>

<style>
	.cursor-grid {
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
</style>
