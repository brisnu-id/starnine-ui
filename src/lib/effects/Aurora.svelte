<script module lang="ts">
	const MAX_STOPS = 5;
	const MAX_LAYERS = 3;
	const INTRO_SECONDS = 2.4;

	const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uStops[${MAX_STOPS}];
uniform int uStopCount;
uniform float uAmplitude;
uniform float uBlend;
uniform float uHeight;
uniform float uScale;
uniform float uGlow;
uniform float uBrightness;
uniform int uLayers;
uniform float uFlip;
uniform vec3 uPointer;
uniform float uReveal;
uniform float uOpacity;
uniform float uLightMode;
out vec4 outColor;

vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float smootherstep(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

vec3 oklabToLinear(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  return vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 ramp(float t) {
  float x = clamp(t, 0.0, 1.0) * float(uStopCount - 1);
  int i = int(min(floor(x), float(uStopCount - 2)));
  float f = x - float(i);
  f = f * f * (3.0 - 2.0 * f);
  vec3 lch = mix(uStops[i], uStops[i + 1], f);
  lch.x = mix(lch.x, min(lch.x, 0.7), uLightMode);
  return toSrgb(oklabToLinear(vec3(lch.x, lch.y * cos(lch.z), lch.y * sin(lch.z))));
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  float y = 1.0 - frag.y / uResolution.y;
  y = mix(y, 1.0 - y, uFlip);
  float u = frag.x / uResolution.x;
  float X = (frag.x - uResolution.x * 0.5) / uResolution.y;
  float t = uTime;
  float reach = uPointer.z * exp(-pow((X - uPointer.x) / 0.38, 2.0));

  vec3 glow = vec3(0.0);
  float cover = 0.0;
  for (int k = 0; k < ${MAX_LAYERS}; k++) {
    if (k >= uLayers) break;
    float layer = float(k);
    float seed = layer * 13.7;
    float pace = t * (1.0 - layer * 0.18);
    float warp = snoise(vec2(X * 0.45 * uScale + pace * 0.02 + seed, pace * 0.05 + seed));
    float wave = snoise(vec2(X * 0.75 * uScale + warp * 0.35 - pace * 0.03 + seed, pace * 0.07 - seed)) * 0.72
      + snoise(vec2(X * 1.6 * uScale + warp * 0.5 + pace * 0.04 - seed, pace * 0.1 + seed * 0.5)) * 0.28;
    float hem = uHeight + layer * 0.07 + wave * 0.15 * uAmplitude;
    hem += reach * 0.08 * (layer < 0.5 ? 1.0 : 0.4);
    hem = mix(-0.25, hem, uReveal);

    float soft = (0.04 + uBlend * 0.16) * (1.0 + layer * 0.9);
    float rise = hem - y;
    float low = -soft - uGlow * 0.14;
    float high = 0.26 + soft * 0.6;
    float body = pow(smootherstep(low, high, rise), 1.5 + uGlow * 0.6);
    float lobes = 0.86 + 0.14 * snoise(vec2(X * 0.9 * uScale - pace * 0.025 + seed, y * 0.3 + pace * 0.04));
    float alpha = body * lobes * (layer < 0.5 ? 1.0 : 0.32 / layer);
    alpha = clamp(alpha * (1.0 + reach * 0.25 * smootherstep(0.9, 0.0, abs(y - hem))), 0.0, 1.0);

    vec3 tint = ramp(u + 0.05 * sin(pace * 0.08 + layer * 2.3) + layer * 0.1 + max(rise, 0.0) * 0.05);
    glow = 1.0 - (1.0 - glow) * (1.0 - tint * alpha);
    cover = 1.0 - (1.0 - cover) * (1.0 - alpha);
  }

  float fade = smootherstep(0.0, 0.7, uReveal) * uOpacity;
  float strength = clamp(uBrightness, 0.0, 2.0);
  glow *= fade * min(strength, 1.0);
  cover *= fade * min(strength, 1.0);
  glow = 1.0 - pow(1.0 - glow, vec3(max(strength, 1.0)));
  float dither = (hash(frag) - 0.5) / 255.0;

  if (uLightMode > 0.5) {
    vec3 tint = cover > 0.0001 ? glow / cover : vec3(0.0);
    cover *= smootherstep(0.0, 0.25, cover);
    float alpha = cover * 0.7;
    outColor = vec4(tint * alpha + dither, clamp(alpha + dither, 0.0, 1.0));
    return;
  }
  outColor = vec4(glow + dither, clamp(cover + dither, 0.0, 1.0));
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Linear-light conversion from sRGB, then OKLab, returned as [lightness, chroma, hue]. */
	function toOklch([r, g, b]: number[]) {
		const [lr, lg, lb] = [r, g, b].map((c) =>
			c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
		);
		const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
		const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
		const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
		const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
		const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
		return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, bb), Math.atan2(bb, a)];
	}

	/** Greys have no hue: borrow the previous one, and keep each hue on the short way round. */
	function unwrapHues(stops: number[][]) {
		let previous = stops.find((stop) => stop[1] > 0.02)?.[2] ?? 0;
		return stops.map(([lightness, chroma, hue]) => {
			let next = chroma > 0.02 ? hue : previous;
			while (next - previous > Math.PI) next -= Math.PI * 2;
			while (next - previous < -Math.PI) next += Math.PI * 2;
			previous = next;
			return [lightness, chroma, next];
		});
	}

	function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	function createProgram(gl: WebGL2RenderingContext) {
		const vs = compileShader(gl, gl.VERTEX_SHADER, vertex);
		const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragment);
		const program = gl.createProgram();
		if (!vs || !fs || !program) return null;
		gl.attachShader(program, vs);
		gl.attachShader(program, fs);
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		gl.deleteShader(vs);
		gl.deleteShader(fs);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';

	interface Props {
		/** Two to five CSS colours that blend across the aurora from left to right. */
		colorStops?: string[];
		/** How tall the waves along the edge are. */
		amplitude?: number;
		/** How softly the edge fades out, 0 to 1. */
		blend?: number;
		speed?: number;
		/** Drives the animation from your own clock, for example scroll progress, instead of real time. */
		time?: number;
		/** How far the aurora reaches into the box, 0 to 1. */
		height?: number;
		/** Size of the waves; lower is broader and calmer. */
		scale?: number;
		/** How far the light spills past the edge. */
		glow?: number;
		brightness?: number;
		/** Number of curtains, 1 to 3; extra ones glow fainter behind. */
		layers?: number;
		/** Hang from the top or rise from the bottom. */
		direction?: 'top' | 'bottom';
		/** The light reaches toward the cursor. */
		mouseInteraction?: boolean;
		/** Unfurl on mount. */
		intro?: boolean;
		opacity?: number;
		/** Soft pastel light for white backgrounds. */
		lightMode?: boolean;
		paused?: boolean;
		/** Maximum device pixel ratio, capped at 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		colorStops = ['#19b378', '#a3eccb', '#19b378'],
		amplitude = 1,
		blend = 0.5,
		speed = 1,
		time,
		height = 0.45,
		scale = 1,
		glow = 0.6,
		brightness = 1,
		layers = 1,
		direction = 'top',
		mouseInteraction = true,
		intro = true,
		opacity = 1,
		lightMode = false,
		paused = false,
		dpr,
		class: className,
		style
	}: Props = $props();

	let box: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set by onMount; lets a prop change repaint a paused or still frame
	let refresh: (() => void) | undefined;

	const live = $derived.by(() => {
		const stops = (Array.isArray(colorStops) ? colorStops : []).filter(Boolean).slice(0, MAX_STOPS);
		return {
			stops: stops.length > 1 ? stops : [stops[0] ?? '#19b378', stops[0] ?? '#a3eccb'],
			amplitude: Math.max(0, amplitude),
			blend: clamp(blend, 0, 1),
			speed,
			time,
			height: clamp(height, 0, 1),
			scale: Math.max(0.1, scale),
			glow: Math.max(0, glow),
			brightness: Math.max(0, brightness),
			layers: clamp(Math.round(layers), 1, MAX_LAYERS),
			flip: direction === 'bottom' ? 1 : 0,
			mouseInteraction,
			intro,
			opacity: clamp(opacity, 0, 1),
			lightMode,
			paused,
			dpr
		};
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		const built = gl && createProgram(gl);
		if (!gl || !built) return; // no WebGL2: leave the box empty
		const { program, uniforms } = built;

		const buffer = gl.createBuffer();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		// a 2D canvas turns any CSS colour into rgb
		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const rgbCache = new Map<string, number[]>();
		const toRgb = (color: string) => {
			let rgb = rgbCache.get(color);
			if (!rgb) {
				rgb = [1, 1, 1];
				if (probe) {
					probe.clearRect(0, 0, 1, 1);
					probe.fillStyle = '#ffffff';
					probe.fillStyle = color;
					probe.fillRect(0, 0, 1, 1);
					rgb = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((c) => c / 255);
				}
				rgbCache.set(color, rgb);
			}
			return rgb;
		};
		const palette = new Float32Array(MAX_STOPS * 3);
		let paletteKey = '';

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const view = { width: 1, height: 1 };
		const pointer = { x: 0, y: 0, inside: false };
		const state = { clock: 0, px: 0, py: 0.5, reach: 0, reveal: live.intro && !still.matches ? 0 : 1 };
		let raf = 0;
		let last = 0;
		let inView = true;

		const draw = () => {
			const s = live;
			const key = s.stops.join();
			if (key !== paletteKey) {
				paletteKey = key;
				unwrapHues(s.stops.map((stop) => toOklch(toRgb(stop)))).forEach((stop, i) =>
					palette.set(stop, i * 3)
				);
			}
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(program);
			gl.bindVertexArray(vao);
			gl.uniform2f(uniforms.uResolution, canvas.width, canvas.height);
			gl.uniform1f(uniforms.uTime, s.time !== undefined ? s.time * s.speed * 0.1 : state.clock);
			gl.uniform3fv(uniforms.uStops, palette);
			gl.uniform1i(uniforms.uStopCount, s.stops.length);
			gl.uniform1f(uniforms.uAmplitude, s.amplitude);
			gl.uniform1f(uniforms.uBlend, s.blend);
			gl.uniform1f(uniforms.uHeight, s.height);
			gl.uniform1f(uniforms.uScale, s.scale);
			gl.uniform1f(uniforms.uGlow, s.glow);
			gl.uniform1f(uniforms.uBrightness, s.brightness);
			gl.uniform1i(uniforms.uLayers, s.layers);
			gl.uniform1f(uniforms.uFlip, s.flip);
			gl.uniform3f(uniforms.uPointer, state.px, state.py, state.reach);
			gl.uniform1f(uniforms.uReveal, 1 - Math.pow(1 - state.reveal, 3));
			gl.uniform1f(uniforms.uOpacity, s.opacity);
			gl.uniform1f(uniforms.uLightMode, s.lightMode ? 1 : 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			raf = 0;
			if (!inView || document.hidden) return;
			const s = live;
			const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
			last = now;
			if (s.paused || still.matches) {
				// hold one finished frame
				state.reveal = 1;
				draw();
				last = 0;
				return;
			}
			state.clock += dt * s.speed;
			const engaged = s.mouseInteraction && pointer.inside;
			const follow = 1 - Math.exp(-dt / 0.6);
			if (engaged) {
				state.px += ((pointer.x - view.width / 2) / view.height - state.px) * follow;
				state.py += (relativeY(pointer.y) - state.py) * follow;
			}
			state.reach += ((engaged ? 1 : 0) - state.reach) * (1 - Math.exp(-dt / (engaged ? 0.9 : 1.4)));
			state.reveal = s.intro ? Math.min(1, state.reveal + dt / INTRO_SECONDS) : 1;
			draw();
			raf = requestAnimationFrame(tick);
		};

		const relativeY = (y: number) => {
			const fraction = y / Math.max(1, view.height);
			return live.flip ? 1 - fraction : fraction;
		};

		const wake = () => {
			if (!raf && inView && !document.hidden) raf = requestAnimationFrame(tick);
		};

		let sizedFor: number | undefined = live.dpr;
		const resize = () => {
			const ratio = Math.min(live.dpr || devicePixelRatio || 1, 2);
			view.width = Math.max(1, box.clientWidth);
			view.height = Math.max(1, box.clientHeight);
			canvas.width = Math.max(1, Math.round(view.width * ratio));
			canvas.height = Math.max(1, Math.round(view.height * ratio));
			sizedFor = live.dpr;
			draw();
			wake();
		};

		const onPointer = (event: PointerEvent) => {
			const rect = box.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			const wasInside = pointer.inside;
			pointer.inside =
				pointer.x >= 0 && pointer.y >= 0 && pointer.x <= rect.width && pointer.y <= rect.height;
			if (pointer.inside && !wasInside) {
				// start under the cursor instead of sliding in from the last spot
				state.px = (pointer.x - rect.width / 2) / Math.max(1, rect.height);
				state.py = relativeY(pointer.y);
			}
			if (!live.paused) wake();
		};
		const onPointerEnd = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};
		const onPointerLeave = () => (pointer.inside = false);
		const onVisibility = () => {
			last = 0;
			wake();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(box);
		const intersection = new IntersectionObserver((entries) => {
			inView = entries.some((entry) => entry.isIntersecting);
			if (inView) {
				last = 0;
				wake();
			}
		});
		intersection.observe(box);
		window.addEventListener('pointermove', onPointer, { passive: true });
		window.addEventListener('pointerdown', onPointer, { passive: true });
		window.addEventListener('pointerup', onPointerEnd, { passive: true });
		window.addEventListener('pointercancel', onPointerEnd, { passive: true });
		document.documentElement.addEventListener('pointerleave', onPointerLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		refresh = () => {
			if (live.dpr !== sizedFor) return resize();
			if (!raf) draw();
			wake();
		};

		return () => {
			cancelAnimationFrame(raf);
			refresh = undefined;
			resizeObserver.disconnect();
			intersection.disconnect();
			window.removeEventListener('pointermove', onPointer);
			window.removeEventListener('pointerdown', onPointer);
			window.removeEventListener('pointerup', onPointerEnd);
			window.removeEventListener('pointercancel', onPointerEnd);
			document.documentElement.removeEventListener('pointerleave', onPointerLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteProgram(program);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	$effect(() => {
		void live;
		refresh?.();
	});
</script>

<div bind:this={box} class={['aurora', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.aurora {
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
