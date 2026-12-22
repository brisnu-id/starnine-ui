<script module lang="ts">
	type Colour = string | [number, number, number];

	// each thread is an instanced strip; its index sets its offset, width, split point and fade
	const lineVertex = /* glsl */ `#version 300 es
precision highp float;
in vec2 aPoint;
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uFrame;
uniform float uAmplitude;
uniform float uDistance;
uniform vec2 uMouse;
uniform float uCount;
uniform float uThickness;
uniform float uSoftness;
uniform float uWaves;
uniform float uSplit;
uniform float uFray;
uniform float uSeed;
uniform vec2 uTurn;
uniform vec4 uPart;
uniform float uTaper;
out float vEdge;
out float vBand;
out float vDraw;
out float vAlpha;
out float vIndex;

float perlin(vec2 P) {
  vec2 Pi = floor(P);
  vec4 Pf = P.xyxy - vec4(Pi, Pi + 1.0);
  vec4 Pt = vec4(Pi.xy, Pi.xy + 1.0);
  Pt = Pt - floor(Pt * (1.0 / 71.0)) * 71.0;
  Pt += vec2(26.0, 161.0).xyxy;
  Pt *= Pt;
  Pt = Pt.xzxz * Pt.yyww;
  vec4 gx = fract(Pt * (1.0 / 951.135664)) - 0.49999;
  vec4 gy = fract(Pt * (1.0 / 642.949883)) - 0.49999;
  vec4 grad = inversesqrt(gx * gx + gy * gy) * (gx * Pf.xzxz + gy * Pf.yyww) * 1.4142135623730950;
  vec2 blend = Pf.xy * Pf.xy * Pf.xy * (Pf.xy * (Pf.xy * 6.0 - 15.0) + 10.0);
  vec4 blend2 = vec4(blend, vec2(1.0 - blend));
  return dot(grad, blend2.zxzx * blend2.wwyy);
}

void main() {
  float perc = float(gl_InstanceID) / uCount;
  float x = aPoint.x;
  float pixel = 1.0 / max(uResolution.x, uResolution.y);
  float splitAt = uSplit + perc * uFray;
  float amplitude = smoothstep(splitAt, max(0.7, splitAt + 0.2), x) * 0.5 * uAmplitude * (1.0 + (uMouse.y - 0.5) * 0.2);
  float t = uTime / 10.0 + (uMouse.x - 0.5);
  float blur = smoothstep(splitAt, splitAt + 0.05, x) * perc;
  float wobble = mix(
    perlin(vec2(t * 2.5 + uSeed, (x * uWaves + perc) * 2.5)),
    perlin(vec2(t * 3.5 + uSeed, (x * uWaves + t) * 3.5)) / 1.5,
    x * 0.3
  );
  float y = 0.5 + (perc - 0.5) * uDistance + wobble / 2.0 * amplitude;
  vec2 local = vec2((x - 0.5) * uFrame.x, (y - 0.5) * uFrame.y);
  if (uPart.z > 0.0) {
    vec2 delta = local - uPart.xy;
    local.y += delta.y * exp(-dot(delta, delta) / (uPart.w * uPart.w)) * uPart.z;
  }
  float width = 7.0 * uThickness * pixel * (1.0 - perc);
  float band = (width / 2.0 + 10.0 * uSoftness * pixel * blur) * uFrame.y;
  float draw = max(band, 1.0);
  local.y += aPoint.y * draw;
  vec2 turned = vec2(local.x * uTurn.x - local.y * uTurn.y, local.x * uTurn.y + local.y * uTurn.x);
  gl_Position = vec4(turned / (uResolution * 0.5), 0.0, 1.0);
  vEdge = aPoint.y * draw;
  vBand = band;
  vDraw = draw;
  vAlpha = 1.0 - smoothstep(0.0, 1.0, pow(perc, 0.3)) * uTaper;
  vIndex = perc;
}`;

	const lineFragment = /* glsl */ `#version 300 es
precision highp float;
in float vEdge;
in float vBand;
in float vDraw;
in float vAlpha;
in float vIndex;
uniform vec3 uColor;
uniform vec3 uAccent;
out vec4 outColor;
void main() {
  float coverage = (1.0 - smoothstep(0.0, vDraw, abs(vEdge))) * (vBand / vDraw) * vAlpha;
  outColor = vec4(mix(uColor, uAccent, vIndex) * coverage, coverage);
}`;

	const screenVertex = /* glsl */ `#version 300 es
in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	// lifts faint overlaps by a brightness curve and fades the edges
	const screenFragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uLines;
uniform vec2 uResolution;
uniform float uFade;
uniform float uOpacity;
uniform float uCurve;
out vec4 outColor;

float ease(float edge, float x) {
  float t = clamp(x / edge, 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  vec4 lines = texture(uLines, vUv);
  vec3 color = lines.a > 0.0001 ? lines.rgb / lines.a : vec3(0.0);
  float mask = uOpacity;
  if (uFade > 0.0) {
    vec2 px = vUv * uResolution;
    float edge = uFade * min(uResolution.x, uResolution.y) * 0.5;
    mask *= ease(edge, px.x) * ease(edge, uResolution.x - px.x) * ease(edge, px.y) * ease(edge, uResolution.y - px.y);
  }
  outColor = vec4(color * pow(lines.a, uCurve), lines.a) * mask;
}`;

	/** Longest side of the drawing buffer, in device pixels. */
	const MAX_SIZE = 1920;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function link(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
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
		if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
		gl.deleteProgram(program);
		return null;
	}

	function uniformsOf(gl: WebGL2RenderingContext, program: WebGLProgram) {
		const found: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)!.name;
			found[name] = gl.getUniformLocation(program, name);
		}
		return found;
	}

	/** Any CSS colour, or 0 to 1 channels, as 0 to 1 channels. */
	function toRgb(value: Colour, probe: CanvasRenderingContext2D | null): number[] {
		if (Array.isArray(value)) return [0, 1, 2].map((i) => clamp(Number(value[i] ?? 1), 0, 1));
		if (!probe) return [1, 1, 1];
		probe.clearRect(0, 0, 1, 1);
		probe.fillStyle = '#ffffff';
		probe.fillStyle = value;
		probe.fillRect(0, 0, 1, 1);
		return [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((channel) => channel / 255);
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'color'> {
		/** Any CSS colour, or red, green and blue from 0 to 1. */
		color?: Colour;
		/** Colour of the last thread, blended across the others; the main colour when left out. */
		accentColor?: Colour;
		/** Height of the waves. */
		amplitude?: number;
		/** How far the threads spread apart, as a share of the height. */
		distance?: number;
		/** Let the pointer nudge the waves. */
		enableMouseInteraction?: boolean;
		/** 1 to 400. */
		lineCount?: number;
		thickness?: number;
		/** Blur of the frayed ends. */
		softness?: number;
		speed?: number;
		/** Wave crests across the width. */
		waves?: number;
		/** Where the bundle starts to split, 0 to 1 across the width. */
		split?: number;
		/** How much later each next thread splits, 0 to 1. */
		fray?: number;
		/** In degrees. */
		angle?: number;
		/** Picks another wave pattern. */
		seed?: number;
		/** How far the threads part around the pointer, 0 to 1. */
		parting?: number;
		/** How much the later threads fade, 0 to 1. */
		taper?: number;
		/** 0.25 to 2. */
		brightness?: number;
		/** Soft fade toward the edges, 0 to 1. */
		fade?: number;
		opacity?: number;
		paused?: boolean;
	}

	let {
		color = '#6fddad',
		accentColor,
		amplitude = 1.7,
		distance = 0.4,
		enableMouseInteraction = false,
		lineCount = 90,
		thickness = 0.6,
		softness = 1.3,
		speed = 0.6,
		waves = 1.05,
		split = 0.04,
		fray = 0.5,
		angle = 25,
		seed = 0,
		parting = 0,
		taper = 0.85,
		brightness = 1.4,
		fade = 0,
		opacity = 1,
		paused = false,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let wake: (() => void) | undefined;

	$effect(() => {
		const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
		if (!gl) return; // no WebGL2: leave the box empty
		const lineProgram = link(gl, lineVertex, lineFragment);
		const screenProgram = link(gl, screenVertex, screenFragment);
		if (!lineProgram || !screenProgram) return;
		const lineUniforms = uniformsOf(gl, lineProgram);
		const screenUniforms = uniformsOf(gl, screenProgram);

		const strip = gl.createBuffer();
		const lineVao = gl.createVertexArray();
		gl.bindVertexArray(lineVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, strip);
		gl.enableVertexAttribArray(gl.getAttribLocation(lineProgram, 'aPoint'));
		gl.vertexAttribPointer(gl.getAttribLocation(lineProgram, 'aPoint'), 2, gl.FLOAT, false, 0, 0);

		const triangle = gl.createBuffer();
		const screenVao = gl.createVertexArray();
		gl.bindVertexArray(screenVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(gl.getAttribLocation(screenProgram, 'aPosition'));
		gl.vertexAttribPointer(gl.getAttribLocation(screenProgram, 'aPosition'), 2, gl.FLOAT, false, 0, 0);
		gl.bindVertexArray(null);

		// threads are drawn into a texture first so overlaps can be re-curved as a whole
		const texture = gl.createTexture();
		const framebuffer = gl.createFramebuffer();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

		const probe = document
			.createElement('canvas')
			.getContext('2d', { willReadFrequently: true });
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const state = {
			time: 0,
			width: 1,
			segments: 0,
			colorKey: '',
			color: [1, 1, 1],
			accent: [1, 1, 1],
			mouse: [0.5, 0.5],
			targetMouse: [0.5, 0.5],
			pointer: [0, 0],
			targetPointer: [0, 0],
			presence: 0,
			inside: false,
			visible: true
		};
		let frame = 0;
		let last = 0;

		const buildStrip = (segments: number) => {
			if (segments === state.segments) return;
			state.segments = segments;
			const points = new Float32Array((segments + 1) * 4);
			for (let i = 0; i <= segments; i++) points.set([i / segments, -1, i / segments, 1], i * 4);
			gl.bindBuffer(gl.ARRAY_BUFFER, strip);
			gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
		};

		const render = () => {
			const key = JSON.stringify([color, accentColor]);
			if (key !== state.colorKey) {
				state.colorKey = key;
				state.color = toRgb(color, probe);
				state.accent = accentColor == null ? state.color : toRgb(accentColor, probe);
			}
			const { width: w, height: h } = canvas;
			const radians = (angle * Math.PI) / 180;
			const cos = Math.cos(radians);
			const sin = Math.sin(radians);
			const ratio = w / state.width;
			const [px, py] = [state.pointer[0] * ratio, state.pointer[1] * ratio];
			const mouse = enableMouseInteraction ? state.mouse : [0.5, 0.5];
			const count = clamp(Math.round(lineCount), 1, 400);

			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.viewport(0, 0, w, h);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.useProgram(lineProgram);
			const u = lineUniforms;
			gl.uniform1f(u.uTime, state.time);
			gl.uniform2f(u.uResolution, w, h);
			// the strip spans the box's extent along and across the turned axis
			gl.uniform2f(u.uFrame, Math.abs(w * cos) + Math.abs(h * sin), Math.abs(w * sin) + Math.abs(h * cos));
			gl.uniform1f(u.uAmplitude, amplitude);
			gl.uniform1f(u.uDistance, distance);
			gl.uniform2f(u.uMouse, mouse[0], mouse[1]);
			gl.uniform1f(u.uCount, count);
			gl.uniform1f(u.uThickness, Math.max(0, thickness));
			gl.uniform1f(u.uSoftness, Math.max(0, softness));
			gl.uniform1f(u.uWaves, Math.max(0, waves));
			gl.uniform1f(u.uSplit, clamp(split, 0, 1));
			gl.uniform1f(u.uFray, clamp(fray, 0, 1));
			gl.uniform1f(u.uSeed, seed * 13.37);
			gl.uniform2f(u.uTurn, cos, sin);
			gl.uniform4f(
				u.uPart,
				px * cos + py * sin,
				-px * sin + py * cos,
				clamp(parting, 0, 1) * state.presence * 2,
				Math.min(w, h) * 0.16
			);
			gl.uniform1f(u.uTaper, clamp(taper, 0, 1));
			gl.uniform3fv(u.uColor, state.color);
			gl.uniform3fv(u.uAccent, state.accent);
			gl.bindVertexArray(lineVao);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (state.segments + 1) * 2, count);

			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.disable(gl.BLEND);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(screenProgram);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.uniform1i(screenUniforms.uLines, 0);
			gl.uniform2f(screenUniforms.uResolution, w, h);
			gl.uniform1f(screenUniforms.uFade, clamp(fade, 0, 1));
			gl.uniform1f(screenUniforms.uOpacity, clamp(opacity, 0, 1));
			gl.uniform1f(screenUniforms.uCurve, 2 / clamp(brightness, 0.25, 2));
			gl.bindVertexArray(screenVao);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.bindVertexArray(null);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!state.visible || document.hidden) return;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			const moving = !paused && !still;
			if (moving) state.time += dt * speed;
			const follow = 1 - Math.exp(-dt * 3);
			const glide = 1 - Math.exp(-dt * 10);
			for (const i of [0, 1]) {
				state.mouse[i] += (state.targetMouse[i] - state.mouse[i]) * follow;
				state.pointer[i] += (state.targetPointer[i] - state.pointer[i]) * glide;
			}
			const present = state.inside && parting > 0 ? 1 : 0;
			state.presence += (present - state.presence) * (1 - Math.exp(-dt * 4));
			render();
			const settling =
				Math.abs(state.targetMouse[0] - state.mouse[0]) > 0.0005 ||
				Math.abs(state.targetMouse[1] - state.mouse[1]) > 0.0005 ||
				Math.abs(state.targetPointer[0] - state.pointer[0]) > 0.05 ||
				Math.abs(state.targetPointer[1] - state.pointer[1]) > 0.05 ||
				Math.abs(present - state.presence) > 0.002;
			if (moving || settling) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		wake = () => {
			if (!frame && state.visible && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const resize = () => {
			const width = Math.max(1, container.clientWidth);
			const height = Math.max(1, container.clientHeight);
			const base = Math.min(devicePixelRatio || 1, 2);
			const ratio = Math.min(base, MAX_SIZE / Math.max(width, height));
			canvas.width = Math.max(1, Math.round(width * ratio));
			canvas.height = Math.max(1, Math.round(height * ratio));
			state.width = width;
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			buildStrip(clamp(Math.round(width / 3), 96, 640));
			render();
		};

		// listen on the window so content laid over the threads does not block the pointer
		const onMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			const inside = x >= 0 && x <= rect.width && y >= 0 && y <= rect.height;
			if (inside) {
				state.targetMouse = [x / Math.max(1, rect.width), 1 - y / Math.max(1, rect.height)];
				state.targetPointer = [x - rect.width / 2, rect.height / 2 - y];
				if (!state.inside && state.presence < 0.01) state.pointer = [...state.targetPointer];
			} else if (state.inside) {
				state.targetMouse = [0.5, 0.5];
			}
			state.inside = inside;
			wake?.();
		};
		const onLeave = () => {
			state.inside = false;
			state.targetMouse = [0.5, 0.5];
			wake?.();
		};
		const onVisibility = () => {
			last = 0;
			wake?.();
		};

		const sizes = new ResizeObserver(resize);
		sizes.observe(container);
		const seen = new IntersectionObserver((entries) => {
			state.visible = entries.some((entry) => entry.isIntersecting);
			if (state.visible) onVisibility();
		});
		seen.observe(container);
		addEventListener('pointermove', onMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		untrack(resize);

		return () => {
			cancelAnimationFrame(frame);
			wake = undefined;
			sizes.disconnect();
			seen.disconnect();
			removeEventListener('pointermove', onMove);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteFramebuffer(framebuffer);
			gl.deleteTexture(texture);
			gl.deleteBuffer(strip);
			gl.deleteBuffer(triangle);
			gl.deleteVertexArray(lineVao);
			gl.deleteVertexArray(screenVao);
			gl.deleteProgram(lineProgram);
			gl.deleteProgram(screenProgram);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// the loop sleeps once the threads settle; any prop change draws again
	$effect(() => {
		void [color, accentColor, amplitude, distance, enableMouseInteraction, lineCount, thickness];
		void [softness, speed, waves, split, fray, angle, seed, parting, taper, brightness, fade];
		void [opacity, paused];
		untrack(() => wake?.());
	});
</script>

<div bind:this={container} class={['threads', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.threads {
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
	}
</style>
