<script module lang="ts">
	export type GridDistortionMode = 'drag' | 'push' | 'swirl';

	type Ripple = { x: number; y: number; start: number };

	const MODES: GridDistortionMode[] = ['drag', 'push', 'swirl'];
	// pointer travel in px to cell offset
	const GAIN = 18;
	const RIPPLE_LIFE = 1.6;

	const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform sampler2D uField;
uniform vec2 uGrid;
uniform vec2 uCover;
uniform float uSoftness;
uniform float uChroma;
uniform float uReveal;
in vec2 vUv;
out vec4 outColor;

vec2 fieldAt(ivec2 cell) {
  return texelFetch(uField, clamp(cell, ivec2(0), ivec2(uGrid) - 1), 0).rg;
}

vec3 sampleImage(vec2 uv) {
  return texture(uImage, (uv - 0.5) * uCover + 0.5).rgb;
}

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 g = uv * uGrid;
  vec2 blocky = fieldAt(ivec2(floor(g)));
  vec2 p = g - 0.5;
  ivec2 base = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 soft = mix(
    mix(fieldAt(base), fieldAt(base + ivec2(1, 0)), f.x),
    mix(fieldAt(base + ivec2(0, 1)), fieldAt(base + ivec2(1, 1)), f.x),
    f.y
  );
  vec2 shift = mix(blocky, soft, uSoftness);
  float spread = uChroma * 0.35;
  vec3 color = vec3(
    sampleImage(uv - shift * (1.0 + spread)).r,
    sampleImage(uv - shift).g,
    sampleImage(uv - shift * (1.0 - spread)).b
  );
  outColor = vec4(color * uReveal, uReveal);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	// integer hash mapped to [-1, 1)
	const hash = (x: number, y: number, z: number) => {
		let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x2c1b3c6d);
		h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
		h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
		return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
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

	function link(gl: WebGL2RenderingContext) {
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
		if (program && gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
		if (program) gl.deleteProgram(program);
		return null;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'style'> {
		/** Image to distort; it covers the box. */
		imageSrc: string;
		/** Number of columns; the rows follow the aspect ratio. */
		grid?: number;
		/** Reach of the cursor as a share of the width, 0.01 to 1. */
		radius?: number;
		strength?: number;
		/** Share of the offset kept each frame at 60fps, 0 to 0.995. Higher settles slower. */
		relaxation?: number;
		mode?: GridDistortionMode;
		/** 0 keeps hard blocks, 1 blends neighbouring cells. */
		softness?: number;
		/** Colour fringing on the shifted blocks, 0 to 2. */
		chroma?: number;
		/** How strongly an invisible cursor roams while the real one rests, 0 to 1. */
		idle?: number;
		clickRipple?: boolean;
		/** Start scrambled and settle into the image. */
		intro?: boolean;
		class?: string;
		style?: string;
	}

	let {
		imageSrc,
		grid = 15,
		radius = 0.18,
		strength = 0.15,
		relaxation = 0.96,
		mode = 'drag',
		softness = 0,
		chroma = 0,
		idle = 0.3,
		clickRipple = true,
		intro = true,
		class: className,
		style,
		...rest
	}: Props = $props();

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let control: { load: (src: string) => void; wake: () => void } | undefined;

	const options = $derived({
		grid: clamp(Math.round(grid), 2, 120),
		radius: clamp(radius, 0.01, 1),
		strength: Math.max(0, strength),
		relaxation: clamp(relaxation, 0, 0.995),
		mode: MODES.includes(mode) ? mode : ('drag' as GridDistortionMode),
		softness: clamp(softness, 0, 1),
		chroma: clamp(chroma, 0, 2),
		idle: clamp(idle, 0, 1),
		clickRipple,
		intro
	});

	// WebGL is set up once; later prop changes only wake the loop (see the effects below)
	$effect(() => untrack(setup));

	$effect(() => control?.load(imageSrc));
	$effect(() => {
		void options;
		control?.wake();
	});

	function setup() {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false
		});
		if (!gl) return; // no WebGL: leave the box empty
		const program = link(gl);
		if (!program) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		gl.useProgram(program);

		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		const position = gl.getAttribLocation(program, 'aPosition');
		gl.enableVertexAttribArray(position);
		gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

		const at = Object.fromEntries(
			['uImage', 'uField', 'uGrid', 'uCover', 'uSoftness', 'uChroma', 'uReveal'].map((name) => [
				name,
				gl.getUniformLocation(program, name)
			])
		);
		gl.uniform1i(at.uImage, 0);
		gl.uniform1i(at.uField, 1);

		const photo = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, photo);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

		const offsetsTexture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, offsetsTexture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const pointer = { x: 0, y: 0, lastX: 0, lastY: 0, inside: false };
		const scene = {
			width: 1,
			height: 1,
			cols: 0,
			rows: 0,
			// per-cell displacement as a share of the box, kept between frames
			offsets: new Float32Array(0),
			// offsets plus the ripples; this is what the GPU reads
			shown: new Float32Array(0),
			ripples: [] as Ripple[],
			time: 0,
			reveal: 0,
			loaded: false,
			imageAspect: 1,
			request: 0,
			lastMove: -10,
			ghost: 1
		};
		let frame = 0;
		let previous = 0;
		let visible = true;
		let alive = true;

		function layout() {
			const cols = options.grid;
			const rows = Math.max(1, Math.round((cols * scene.height) / scene.width));
			if (cols === scene.cols && rows === scene.rows) return;
			scene.cols = cols;
			scene.rows = rows;
			scene.offsets = new Float32Array(cols * rows * 2);
			scene.shown = new Float32Array(cols * rows * 2);
			gl!.activeTexture(gl!.TEXTURE1);
			gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RG32F, cols, rows, 0, gl!.RG, gl!.FLOAT, scene.shown);
		}

		function scramble() {
			const { offsets, cols, rows, width, height } = scene;
			const reach = Math.min(width, height) * 0.12;
			for (let row = 0; row < rows; row++)
				for (let col = 0; col < cols; col++) {
					const i = (row * cols + col) * 2;
					offsets[i] = (hash(col + 1, row + 1, 11) * reach) / width;
					offsets[i + 1] = (hash(col + 1, row + 1, 23) * reach) / height;
				}
		}

		/** Push the cells around (x, y) by the movement (dx, dy). */
		function brush(x: number, y: number, dx: number, dy: number, weight: number) {
			const { offsets, cols, rows, width, height } = scene;
			const reach = Math.max(1, options.radius * width);
			const cellWidth = width / cols;
			const cellHeight = height / rows;
			const travel = Math.hypot(dx, dy);
			const limit = (0.25 + options.strength) * 0.4 * width;
			const firstCol = Math.max(0, Math.floor((x - reach) / cellWidth));
			const lastCol = Math.min(cols - 1, Math.floor((x + reach) / cellWidth));
			const firstRow = Math.max(0, Math.floor((y - reach) / cellHeight));
			const lastRow = Math.min(rows - 1, Math.floor((y + reach) / cellHeight));
			for (let row = firstRow; row <= lastRow; row++)
				for (let col = firstCol; col <= lastCol; col++) {
					const ox = (col + 0.5) * cellWidth - x;
					const oy = (row + 0.5) * cellHeight - y;
					const distance = Math.hypot(ox, oy);
					if (distance >= reach) continue;
					const falloff = 1 - (distance / reach) ** 2;
					const gain = options.strength * GAIN * weight * falloff * falloff;
					let vx = dx;
					let vy = dy;
					if (options.mode !== 'drag') {
						const nx = distance > 0 ? ox / distance : 0;
						const ny = distance > 0 ? oy / distance : 0;
						vx = options.mode === 'push' ? nx * travel : -ny * travel;
						vy = options.mode === 'push' ? ny * travel : nx * travel;
					}
					const i = (row * cols + col) * 2;
					const px = offsets[i] * width + vx * gain;
					const py = offsets[i + 1] * height + vy * gain;
					const length = Math.hypot(px, py);
					// soft limit so repeated strokes cannot tear a cell away
					const squash = length > 0 ? (limit * Math.tanh(length / limit)) / length : 0;
					offsets[i] = (px * squash) / width;
					offsets[i + 1] = (py * squash) / height;
				}
		}

		// slow lissajous path for the invisible cursor
		const roam = (t: number) => [
			scene.width * (0.5 + 0.34 * Math.sin(t * 0.43) + 0.08 * Math.sin(t * 1.21 + 1.7)),
			scene.height * (0.5 + 0.3 * Math.sin(t * 0.61 + 0.9) + 0.08 * Math.cos(t * 1.03 + 0.4))
		];

		/** Relax the offsets, apply the pointer; returns the largest offset left. */
		function step(dt: number) {
			const { offsets } = scene;
			const decay = Math.pow(options.relaxation, dt * 60);
			let peak = 0;
			for (let i = 0; i < offsets.length; i++) {
				offsets[i] *= decay;
				if (Math.abs(offsets[i]) < 1e-5) offsets[i] = 0;
				else peak = Math.max(peak, Math.abs(offsets[i]));
			}
			if (options.strength <= 0) return peak;

			const dx = pointer.x - pointer.lastX;
			const dy = pointer.y - pointer.lastY;
			pointer.lastX = pointer.x;
			pointer.lastY = pointer.y;
			if (pointer.inside && (dx || dy)) {
				scene.lastMove = scene.time;
				brush(pointer.x, pointer.y, dx, dy, 1);
				peak = Math.max(peak, 1e-3);
			}

			const roaming = still.matches ? 0 : options.idle;
			const resting = scene.time - scene.lastMove > 2.5;
			scene.ghost = clamp(scene.ghost + (resting ? dt : -dt * 3), 0, 1);
			if (roaming > 0 && scene.ghost > 0) {
				const [x, y] = roam(scene.time);
				const [lastX, lastY] = roam(scene.time - dt);
				brush(x, y, x - lastX, y - lastY, roaming * 0.6 * scene.ghost * scene.ghost);
			}
			return peak;
		}

		function addRipples() {
			const { offsets, shown, cols, rows, width, height, time } = scene;
			shown.set(offsets);
			if (!scene.ripples.length) return;
			const cellWidth = width / cols;
			const cellHeight = height / rows;
			const span = Math.hypot(width, height);
			const band = Math.max(cellWidth, cellHeight) * 1.2 + span * 0.03;
			const amount = width * (0.03 + options.strength * 0.3);
			scene.ripples = scene.ripples.filter((ripple) => time - ripple.start < RIPPLE_LIFE);
			for (const ripple of scene.ripples) {
				const age = (time - ripple.start) / RIPPLE_LIFE;
				const front = age * span * 0.75;
				const fade = (1 - age) ** 2;
				for (let row = 0; row < rows; row++)
					for (let col = 0; col < cols; col++) {
						const ox = (col + 0.5) * cellWidth - ripple.x;
						const oy = (row + 0.5) * cellHeight - ripple.y;
						const distance = Math.hypot(ox, oy);
						const wave = Math.exp(-(((distance - front) / band) ** 2)) * fade;
						if (wave < 0.002 || distance === 0) continue;
						const i = (row * cols + col) * 2;
						shown[i] += (ox / distance) * ((wave * amount) / width);
						shown[i + 1] += (oy / distance) * ((wave * amount) / height);
					}
			}
		}

		function draw() {
			const aspect = scene.width / scene.height;
			// scale that makes the image cover the box
			const cover =
				aspect > scene.imageAspect
					? [1, scene.imageAspect / aspect]
					: [aspect / scene.imageAspect, 1];
			gl!.viewport(0, 0, canvas.width, canvas.height);
			gl!.activeTexture(gl!.TEXTURE1);
			gl!.texSubImage2D(
				gl!.TEXTURE_2D,
				0,
				0,
				0,
				scene.cols,
				scene.rows,
				gl!.RG,
				gl!.FLOAT,
				scene.shown
			);
			gl!.uniform2f(at.uGrid, scene.cols, scene.rows);
			gl!.uniform2f(at.uCover, cover[0], cover[1]);
			gl!.uniform1f(at.uSoftness, options.softness);
			gl!.uniform1f(at.uChroma, options.chroma);
			gl!.uniform1f(at.uReveal, scene.reveal);
			gl!.clearColor(0, 0, 0, 0);
			gl!.clear(gl!.COLOR_BUFFER_BIT);
			gl!.drawArrays(gl!.TRIANGLES, 0, 3);
		}

		function tick(now: number) {
			frame = 0;
			if (!alive || !visible) return;
			const dt = previous ? Math.min(0.05, (now - previous) / 1000) : 1 / 60;
			previous = now;
			scene.time += dt;
			layout();
			if (scene.loaded) scene.reveal = still.matches ? 1 : Math.min(1, scene.reveal + dt / 0.6);
			const peak = step(dt);
			addRipples();
			draw();
			const busy =
				peak > 0 ||
				scene.ripples.length > 0 ||
				(options.idle > 0 && !still.matches) ||
				scene.reveal < 1;
			if (busy) frame = requestAnimationFrame(tick);
			else previous = 0;
		}

		function wake() {
			if (frame || !alive || !visible) return;
			frame = requestAnimationFrame(tick);
		}

		function load(src: string) {
			const request = ++scene.request;
			if (!src) return;
			const image = new Image();
			image.crossOrigin = 'anonymous';
			image.decoding = 'async';
			image.onload = () => {
				if (!alive || request !== scene.request) return;
				gl!.activeTexture(gl!.TEXTURE0);
				gl!.bindTexture(gl!.TEXTURE_2D, photo);
				gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, image);
				gl!.generateMipmap(gl!.TEXTURE_2D);
				gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
				scene.imageAspect = image.naturalWidth / Math.max(1, image.naturalHeight);
				layout();
				if (options.intro && !still.matches) scramble();
				scene.loaded = true;
				wake();
			};
			image.src = src;
		}

		const locate = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};

		const onMove = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (inside && !pointer.inside) {
				pointer.lastX = x;
				pointer.lastY = y;
			}
			Object.assign(pointer, { x, y, inside });
			if (inside) wake();
		};

		const onDown = (event: PointerEvent) => {
			if (!options.clickRipple || still.matches) return;
			const { x, y, inside } = locate(event);
			if (!inside) return;
			scene.ripples.push({ x, y, start: scene.time });
			if (scene.ripples.length > 4) scene.ripples.shift();
			wake();
		};

		const resize = () => {
			const ratio = Math.min(devicePixelRatio || 1, 2);
			scene.width = Math.max(1, root.clientWidth);
			scene.height = Math.max(1, root.clientHeight);
			canvas.width = Math.round(scene.width * ratio);
			canvas.height = Math.round(scene.height * ratio);
			layout();
			addRipples();
			draw();
			wake();
		};

		control = { load, wake };

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(root);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				previous = 0;
				wake();
			}
		});
		intersection.observe(root);
		// listen on the window so overlaid content does not block the effect
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerdown', onDown, { passive: true });
		resize();

		return () => {
			alive = false;
			cancelAnimationFrame(frame);
			control = undefined;
			resizeObserver.disconnect();
			intersection.disconnect();
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onDown);
			gl.deleteTexture(photo);
			gl.deleteTexture(offsetsTexture);
			gl.deleteBuffer(buffer);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	}
</script>

<div bind:this={root} class={['grid-distortion', className]} {style} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.grid-distortion {
		position: relative;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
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
