<script module lang="ts">
	type Ribbon = {
		x: number;
		y: number;
		vx: number;
		vy: number;
		/** Head first, x and y interleaved. */
		points: Float32Array;
		pull: number;
		drag: number;
		width: number;
		lift: number;
		nudge: number;
		phase: number;
	};

	const POINTS = 50;
	// spline samples between two points
	const DETAIL = 4;
	const SAMPLES = (POINTS - 1) * DETAIL + 1;
	// floats per vertex: x, y, side, half width, reach, position along the ribbon
	const STRIDE = 6;
	const STEP = 1 / 120;
	const SHAPES = { lens: 0, comet: 1, even: 2 };
	const DEFAULT_COLORS = ['#0c6e49', '#19b378', '#6fddad'];

	const vertexShader = /* glsl */ `#version 300 es
in vec2 aPosition;
in vec4 aShape;
uniform vec2 uResolution;
out vec4 vShape;
void main() {
  vShape = aShape;
  vec2 clip = aPosition / uResolution * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

	const fragmentShader = /* glsl */ `#version 300 es
precision highp float;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uFade;
uniform float uSoftness;
in vec4 vShape;
out vec4 outColor;
void main() {
  float halfWidth = vShape.y;
  float dist = abs(vShape.x) * vShape.z;
  float edge = max(halfWidth, 0.5);
  float alpha = 1.0 - smoothstep(edge - uSoftness * edge - 0.6, edge + 0.6, dist);
  alpha *= clamp(halfWidth / 0.5, 0.0, 1.0);
  alpha *= mix(1.0, 1.0 - smoothstep(0.0, 1.0, vShape.w), uFade);
  alpha *= uOpacity;
  if (alpha <= 0.002) discard;
  outColor = vec4(uColor * alpha, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
	const smoothstep = (edge0: number, edge1: number, value: number) => {
		const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
		return t * t * (3 - 2 * t);
	};
	const hash = (value: number) => {
		const s = Math.sin(value * 127.1 + 311.7) * 43758.5453;
		return s - Math.floor(s);
	};

	/** Width along a ribbon, u from 0 at the head to 1 at the tail. */
	const profile = (shape: number, u: number) => {
		if (shape === SHAPES.comet) return (1 - u) ** 1.2 * Math.sqrt(smoothstep(0, 0.1, u));
		if (shape === SHAPES.even) return Math.sqrt(smoothstep(0, 0.06, u) * smoothstep(0, 0.06, 1 - u));
		const d = (u - 0.5) * 2;
		return 1 - 0.9 * d * d;
	};

	/** Catmull-Rom through b and c, with a and d as neighbours. */
	const spline = (a: number, b: number, c: number, d: number, t: number) =>
		0.5 *
		(2 * b +
			(c - a) * t +
			(2 * a - 5 * b + 4 * c - d) * t * t +
			(3 * b - a - 3 * c + d) * t * t * t);

	function createRibbon(index: number, x: number, y: number): Ribbon {
		const points = new Float32Array(POINTS * 2);
		for (let i = 0; i < POINTS; i++) points.set([x, y], i * 2);
		return {
			x,
			y,
			vx: 0,
			vy: 0,
			points,
			pull: 0.35 + 1.3 * hash(index + 3),
			drag: 0.9 + 0.2 * hash(index + 5),
			width: 0.95 + 0.1 * hash(index + 7),
			lift: hash(index + 13) - 0.5,
			nudge: hash(index + 17) - 0.5,
			phase: hash(index + 19) * Math.PI * 2
		};
	}

	function link(gl: WebGL2RenderingContext) {
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, vertexShader],
			[gl.FRAGMENT_SHADER, fragmentShader]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'style'> {
		/** One ribbon per colour, drawn back to front; up to 12. */
		colors?: string[];
		/** Width at the widest point, in px. */
		thickness?: number;
		/** How far the ribbons trail; higher is longer and lazier. */
		length?: number;
		/** Space between the ribbons, in px. */
		spread?: number;
		/** How tightly the ribbons chase the pointer, 0 to 1. */
		stiffness?: number;
		/** How far they overshoot and swing back, 0 to 1. */
		bounce?: number;
		/** Lens swells in the middle, comet is widest at the pointer, even stays level. */
		shape?: 'lens' | 'comet' | 'even';
		/** A wave rolling along each ribbon, 0 to 1. */
		wave?: number;
		/** Blurs the edges into soft light trails, 0 to 1. */
		softness?: number;
		/** Fade each ribbon out towards its tail. */
		fade?: boolean;
		opacity?: number;
		/** Any CSS colour; transparent by default. */
		backgroundColor?: string;
		/** Device pixel ratio to render at; defaults to the screen's, at most 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		colors = DEFAULT_COLORS,
		thickness = 30,
		length = 1.4,
		spread = 18,
		stiffness = 0.5,
		bounce = 0.5,
		shape = 'lens',
		wave = 0,
		softness = 0,
		fade = false,
		opacity = 1,
		backgroundColor = 'transparent',
		dpr,
		class: className,
		style,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let redraw: (() => void) | undefined;

	const palette = $derived((colors?.length ? colors : DEFAULT_COLORS).slice(0, 12));

	onMount(() => {
		const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
		const program = gl && link(gl);
		if (!gl || !program) return; // no WebGL2: leave the box empty

		// resolve CSS colours to 0 to 1 channels through a 1x1 canvas, once per colour
		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
		const resolved = new Map<string, number[]>();
		const rgba = (value: string) => {
			if (!resolved.has(value)) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#000';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				resolved.set(value, [...probe.getImageData(0, 0, 1, 1).data].map((channel) => channel / 255));
			}
			return resolved.get(value)!;
		};

		gl.useProgram(program);
		const uniform = (name: string) => gl.getUniformLocation(program, name);
		const uniforms = {
			resolution: uniform('uResolution'),
			color: uniform('uColor'),
			opacity: uniform('uOpacity'),
			fade: uniform('uFade'),
			softness: uniform('uSoftness')
		};
		const vao = gl.createVertexArray();
		const buffer = gl.createBuffer();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		const position = gl.getAttribLocation(program, 'aPosition');
		const shapeAttribute = gl.getAttribLocation(program, 'aShape');
		gl.enableVertexAttribArray(position);
		gl.vertexAttribPointer(position, 2, gl.FLOAT, false, STRIDE * 4, 0);
		gl.enableVertexAttribArray(shapeAttribute);
		gl.vertexAttribPointer(shapeAttribute, 4, gl.FLOAT, false, STRIDE * 4, 8);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const pointX = new Float32Array(POINTS);
		const pointY = new Float32Array(POINTS);
		const spacing = new Float32Array(POINTS);
		const sampleX = new Float32Array(SAMPLES);
		const sampleY = new Float32Array(SAMPLES);
		const sampleSpacing = new Float32Array(SAMPLES);
		let vertices = new Float32Array(0);
		const ribbons: Ribbon[] = [];
		const pointer = { x: 0, y: 0, placed: false };
		let size = { width: 1, height: 1 };
		let raf = 0;
		let last = 0;
		let time = 0;
		let backlog = 0;
		let visible = true;

		const resize = () => {
			const ratio = dpr ?? Math.min(devicePixelRatio || 1, 2);
			size = { width: Math.max(1, container.clientWidth), height: Math.max(1, container.clientHeight) };
			// until the pointer arrives the ribbons rest in the middle
			if (!pointer.placed) Object.assign(pointer, { x: size.width / 2, y: size.height / 2 });
			const width = Math.max(1, Math.round(size.width * ratio));
			const height = Math.max(1, Math.round(size.height * ratio));
			if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
		};

		const syncRibbons = () => {
			while (ribbons.length < palette.length) {
				const anchor = ribbons.at(-1) ?? pointer;
				ribbons.push(createRibbon(ribbons.length, anchor.x, anchor.y));
			}
			ribbons.length = palette.length;
		};

		const simulate = (dt: number) => {
			const spring = 0.03 * 4 ** (2 * clamp(stiffness, 0, 1) - 1);
			const zeta = clamp(0.3 ** (2 * clamp(bounce, 0, 1)), 0.05, 1);
			const follow = 1 - 0.183 ** ((1 / clamp(length, 0.1, 5)) * dt * 60);
			const gutter = Math.max(0, spread);
			const center = (ribbons.length - 1) / 2;
			ribbons.forEach((ribbon, i) => {
				const omega = 60 * Math.sqrt(spring * ribbon.pull);
				const damping = 2 * zeta * 60 * Math.sqrt(spring) * ribbon.drag;
				const tx = pointer.x + (i - center + ribbon.nudge * 0.2) * gutter;
				const ty = pointer.y + ribbon.lift * gutter;
				ribbon.vx += (omega * omega * (tx - ribbon.x) - damping * ribbon.vx) * dt;
				ribbon.vy += (omega * omega * (ty - ribbon.y) - damping * ribbon.vy) * dt;
				ribbon.x += ribbon.vx * dt;
				ribbon.y += ribbon.vy * dt;
				// every point eases towards the one ahead of it
				const { points } = ribbon;
				points[0] = ribbon.x;
				points[1] = ribbon.y;
				for (let p = 2; p < POINTS * 2; p += 2) {
					points[p] += (points[p - 2] - points[p]) * follow;
					points[p + 1] += (points[p - 1] - points[p + 1]) * follow;
				}
			});
		};

		/** Writes one ribbon as a triangle strip at offset; returns its vertex count. */
		const build = (ribbon: Ribbon, out: Float32Array, offset: number) => {
			const half = Math.max(1, thickness) * 0.5;
			const shapeIndex = SHAPES[shape] ?? 0;
			let total = 0;
			for (let j = 0; j < POINTS; j++) {
				pointX[j] = ribbon.points[j * 2];
				pointY[j] = ribbon.points[j * 2 + 1];
				if (j > 0) total += Math.hypot(pointX[j] - pointX[j - 1], pointY[j] - pointY[j - 1]);
			}
			if (total < 0.5) return 0;
			for (let j = 0; j < POINTS; j++) {
				const prev = Math.max(j - 1, 0);
				const next = Math.min(j + 1, POINTS - 1);
				spacing[j] = Math.hypot(pointX[next] - pointX[prev], pointY[next] - pointY[prev]);
			}
			const swell = still.matches ? 0 : clamp(wave, 0, 1);
			if (swell > 0) {
				const amplitude = swell * Math.min(half * 1.6, total * 0.07);
				let nx = 0;
				let ny = 0;
				for (let j = 0; j < POINTS; j++) {
					const dx = pointX[Math.min(j + 1, POINTS - 1)] - pointX[Math.max(j - 1, 0)];
					const dy = pointY[Math.min(j + 1, POINTS - 1)] - pointY[Math.max(j - 1, 0)];
					const len = Math.hypot(dx, dy);
					if (len > 1e-3) [nx, ny] = [-dy / len, dx / len];
					const u = j / (POINTS - 1);
					const swing =
						Math.sin(u * Math.PI * 3 - time * 3.2 + ribbon.phase) * Math.sin(Math.PI * u) * amplitude;
					pointX[j] += nx * swing;
					pointY[j] += ny * swing;
				}
			}

			let k = 0;
			for (let j = 0; j < POINTS - 1; j++) {
				const [a, b, c, d] = [Math.max(j - 1, 0), j, j + 1, Math.min(j + 2, POINTS - 1)];
				for (let step = 0; step < DETAIL; step++, k++) {
					const t = step / DETAIL;
					sampleX[k] = spline(pointX[a], pointX[b], pointX[c], pointX[d], t);
					sampleY[k] = spline(pointY[a], pointY[b], pointY[c], pointY[d], t);
					sampleSpacing[k] = spacing[j] + (spacing[j + 1] - spacing[j]) * t;
				}
			}
			sampleX[k] = pointX[POINTS - 1];
			sampleY[k] = pointY[POINTS - 1];
			sampleSpacing[k] = spacing[POINTS - 1];

			// a short, bunched up ribbon grows in instead of popping
			const width = half * ribbon.width * smoothstep(0, half * 3, total);
			let normalX = 0;
			let normalY = 1;
			let cursor = offset;
			for (let i = SAMPLES - 1; i >= 0; i--) {
				const dx = sampleX[Math.min(i + 1, SAMPLES - 1)] - sampleX[Math.max(i - 1, 0)];
				const dy = sampleY[Math.min(i + 1, SAMPLES - 1)] - sampleY[Math.max(i - 1, 0)];
				const len = Math.hypot(dx, dy);
				if (len > 1e-4) [normalX, normalY] = [-dy / len, dx / len];
				const u = i / (SAMPLES - 1);
				const local = width * profile(shapeIndex, u) * smoothstep(0, 1.5, sampleSpacing[i]);
				// widen the strip a little so the anti-aliased edge has room
				const reach = local + 1.5;
				for (const side of [-1, 1]) {
					out.set(
						[sampleX[i] + normalX * reach * side, sampleY[i] + normalY * reach * side, side, local, reach, u],
						cursor
					);
					cursor += STRIDE;
				}
			}
			return SAMPLES * 2;
		};

		const draw = () => {
			resize();
			syncRibbons();
			gl.viewport(0, 0, canvas.width, canvas.height);
			const [r, g, b, a] = rgba(backgroundColor);
			gl.clearColor(r * a, g * a, b * a, a);
			gl.clear(gl.COLOR_BUFFER_BIT);
			const perRibbon = SAMPLES * 2 * STRIDE;
			const needed = ribbons.length * perRibbon;
			if (vertices.length < needed) vertices = new Float32Array(needed);
			const counts = ribbons.map((ribbon, i) => build(ribbon, vertices, i * perRibbon));
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, needed), gl.DYNAMIC_DRAW);
			gl.uniform2f(uniforms.resolution, size.width, size.height);
			gl.uniform1f(uniforms.opacity, clamp(opacity, 0, 1));
			gl.uniform1f(uniforms.fade, fade ? 1 : 0);
			gl.uniform1f(uniforms.softness, clamp(softness, 0, 1));
			counts.forEach((count, i) => {
				if (!count) return;
				gl.uniform3fv(uniforms.color, rgba(palette[i]).slice(0, 3));
				gl.drawArrays(gl.TRIANGLE_STRIP, (i * perRibbon) / STRIDE, count);
			});
		};

		const frame = (now: number) => {
			raf = 0;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			time += dt;
			syncRibbons();
			// a fixed physics step keeps the springs the same at any frame rate
			for (backlog += dt; backlog >= STEP; backlog -= STEP) simulate(STEP);
			draw();
			if (visible) raf = requestAnimationFrame(frame);
			else last = 0;
		};
		const wake = () => {
			if (!raf && visible) raf = requestAnimationFrame(frame);
		};

		const onMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
			Object.assign(pointer, { x, y, placed: true });
			wake();
		};

		const resizer = new ResizeObserver(draw);
		resizer.observe(container);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			wake();
		});
		watcher.observe(container);
		const onLost = (event: Event) => {
			event.preventDefault();
			cancelAnimationFrame(raf);
			visible = false;
		};
		canvas.addEventListener('webglcontextlost', onLost);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onMove, { passive: true });
		redraw = () => {
			if (!raf) draw();
			wake();
		};
		wake();

		return () => {
			cancelAnimationFrame(raf);
			resizer.disconnect();
			watcher.disconnect();
			canvas.removeEventListener('webglcontextlost', onLost);
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onMove);
			redraw = undefined;
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// show a change right away, even while the loop is paused off screen
	$effect(() => {
		void [palette, thickness, shape, wave, softness, fade, opacity, backgroundColor, dpr];
		redraw?.();
	});
</script>

<div bind:this={container} class={['ribbons', className]} {style} {...rest}>
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	.ribbons {
		position: relative;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
