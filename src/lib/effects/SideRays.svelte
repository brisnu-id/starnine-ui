<script module lang="ts">
	export type SideRaysOrigin =
		'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'right' | 'left';

	interface Frame {
		flipX: number;
		flipY: number;
		/** 1 when the rays come in from a side instead of a corner. */
		side: number;
	}

	interface Scene {
		program: WebGLProgram;
		uniforms: Record<string, WebGLUniformLocation | null>;
	}

	/** Most pixels the canvas may draw; the device ratio drops to stay under it. */
	const PIXEL_BUDGET = 2.4e6;
	const TAU = Math.PI * 2;

	const frames: Record<SideRaysOrigin, Frame> = {
		'top-right': { flipX: 0, flipY: 0, side: 0 },
		'top-left': { flipX: 1, flipY: 0, side: 0 },
		'bottom-right': { flipX: 0, flipY: 1, side: 0 },
		'bottom-left': { flipX: 1, flipY: 1, side: 0 },
		right: { flipX: 0, flipY: 0, side: 1 },
		left: { flipX: 1, flipY: 0, side: 1 }
	};

	const vertex = /* glsl */ `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uBlend;
uniform float uIntensity;
uniform float uSpread;
uniform float uDensity;
uniform float uSharpness;
uniform float uFalloff;
uniform float uGlow;
uniform float uSaturation;
uniform float uDust;
uniform float uOpacity;
uniform float uReveal;
uniform float uLight;
uniform vec3 uFrame;
uniform float uAim;
uniform vec3 uFocus;
uniform float uSway;
out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

float shafts(float u, float t, float seed, float aa) {
  float sway = (0.4 * sin(t * 0.31 + seed) + 0.24 * sin(t * 0.17 + seed * 2.3)) * uSway;
  float n = 0.7 * noise(vec2(u + sway + seed, t * 0.3)) + 0.3 * noise(vec2(u * 2.4 + sway * 1.5 + seed * 1.7, t * 0.45 + 3.0));
  float width = mix(0.5, 0.1, uSharpness);
  float s = mix(smoothstep(0.5 - width, 0.5 + width, n), 0.5, aa);
  return mix(0.05, 1.0, s);
}

float motes(vec2 p, float cell, float t, float seed) {
  p += vec2(t * 0.021, -t * 0.013) + seed * 7.31;
  vec2 grid = p / cell;
  vec2 id = floor(grid);
  vec2 f = grid - id;
  float h = hash(id + seed);
  if (h > 0.5) return 0.0;
  vec2 center = 0.25 + 0.5 * vec2(hash(id + 1.7 + seed), hash(id + 3.1 + seed));
  center += 0.1 * vec2(sin(t * 0.7 + h * 31.0), cos(t * 0.6 + h * 23.0));
  float size = mix(0.035, 0.09, hash(id + 5.3 + seed));
  float edge = length(fwidth(grid)) * 0.7;
  float twinkle = 0.55 + 0.45 * sin(t * 1.9 + h * 41.0);
  return (1.0 - smoothstep(size - edge, size + edge, length(f - center))) * twinkle;
}

void main() {
  float aspect = uResolution.x / uResolution.y;
  vec2 q = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;
  if (uFrame.x > 0.5) q.x = -q.x;
  if (uFrame.y > 0.5) q.y = -q.y;
  vec2 source = uFrame.z > 0.5 ? vec2(aspect * 0.5 + 0.42, 0.3) : vec2(aspect * 0.5 + 0.1, 0.62);
  float heading = (uFrame.z > 0.5 ? 3.42 : -2.48) + uAim + 0.035 * sin(uTime * 0.21) * uSway;
  vec2 v = q - source;
  float r = length(v);
  float angle = mod(atan(v.y, v.x) - heading + 3.14159265, 6.28318531) - 3.14159265;
  float t = uTime;
  float u = angle * uDensity;
  float aa = smoothstep(0.12, 0.45, fwidth(u));
  float offset = uSpread * 0.22;
  float fanA = exp(-pow((angle + offset) / uSpread, 2.0) * 1.4);
  float fanB = exp(-pow((angle - offset) / (uSpread * 1.15), 2.0) * 1.4);
  float focus = 1.0 + uFocus.z * exp(-pow((angle - uFocus.x) / uFocus.y, 2.0));
  float lightA = fanA * shafts(u, t, 0.0, aa) * focus;
  float lightB = fanB * shafts(u * 0.83, t * 0.6, 17.0, aa) * focus;
  float reach = 1.0 / (1.0 + pow(r / 0.4, uFalloff));
  vec3 glowColor = mix(uColorA, uColorB, uBlend);
  vec3 light = (uColorA * lightA * (1.0 - uBlend) + uColorB * lightB * uBlend) * 2.0 * reach;
  light += glowColor * uGlow * exp(-pow(r / 0.4, 2.0));
  if (uDust > 0.0) {
    float sparkle = motes(q, 0.06, t, 0.0) + 0.7 * motes(q, 0.038, t * 0.8, 9.0);
    light += mix(glowColor, vec3(1.0), 0.6) * sparkle * (lightA + lightB) * reach * uDust * 2.5;
  }
  light *= uIntensity * (1.0 - smoothstep(uReveal * 2.6 - 0.45, uReveal * 2.6, r)) * smoothstep(0.0, 0.35, uReveal);
  float gray = dot(light, vec3(0.2126, 0.7152, 0.0722));
  light = max(mix(vec3(gray), light, uSaturation), 0.0);
  float peak = max(light.r, max(light.g, light.b));
  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  if (uLight > 0.5) {
    vec3 ink = pow(light / max(peak, 1e-4), vec3(2.0)) * 0.75;
    float alpha = clamp(pow(1.0 - exp(-peak * 2.6), 2.5) * 0.9 * uOpacity + grain, 0.0, 1.0);
    fragColor = vec4(pow(ink, vec3(1.0 / 2.2)) * alpha, alpha);
    return;
  }
  float mapped = 1.0 - exp(-peak);
  vec3 tone = light * (mapped / max(peak, 1e-4));
  tone = mix(tone, vec3(mapped), smoothstep(0.7, 1.0, mapped) * 0.55);
  vec3 shown = clamp(tone * uOpacity, 0.0, 1.0);
  float alpha = max(shown.r, max(shown.g, shown.b));
  vec3 color = clamp(shown * alpha + grain, 0.0, 1.0);
  fragColor = vec4(min(color, vec3(alpha)), alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const wrapAngle = (angle: number) => ((((angle + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

	/** Hex (3 or 6 digits) or rgb()/rgba() to 0..1 channels; white when unreadable. */
	function parseColor(value: string): [number, number, number] {
		const text = value.trim();
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
		if (hex) {
			const full = hex[1].length === 3 ? hex[1].replace(/./g, (digit) => digit + digit) : hex[1];
			return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as [
				number,
				number,
				number
			];
		}
		const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
		if (rgb)
			return [1, 2, 3].map((i) => clamp(parseFloat(rgb[i]) / 255, 0, 1)) as [
				number,
				number,
				number
			];
		return [1, 1, 1];
	}

	/** Where the rays start and which way they head, in the shader's height-normalised space. */
	const aimOf = (frame: Frame, aspect: number) =>
		frame.side
			? { source: [aspect * 0.5 + 0.42, 0.3], heading: 3.42 }
			: { source: [aspect * 0.5 + 0.1, 0.62], heading: -2.48 };

	function build(gl: WebGL2RenderingContext): Scene | null {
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
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Scene['uniforms'] = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';

	interface Props {
		/** First ray colour, as a hex string. */
		rayColor1?: string;
		/** Second ray colour, as a hex string. */
		rayColor2?: string;
		/** Weight of the second colour, 0 to 1. */
		blend?: number;
		/** Corner or side the rays come from. */
		origin?: SideRaysOrigin;
		speed?: number;
		intensity?: number;
		/** Width of the fan of rays. */
		spread?: number;
		/** Number of rays across the fan. */
		density?: number;
		/** Edge hardness of each ray, 0 to 1. */
		sharpness?: number;
		/** Rotates the fan, in degrees. */
		tilt?: number;
		/** How quickly the rays fade with distance. */
		falloff?: number;
		/** Soft glow around the source. */
		glow?: number;
		/** 0 is grey, 1 is the colours as given. */
		saturation?: number;
		/** Amount of floating motes, 0 to 1. */
		dust?: number;
		/** Rays lean toward the pointer. */
		followMouse?: boolean;
		/** How far they lean, 0 to 1. */
		mouseInfluence?: number;
		/** Fan out from the source on first load. */
		intro?: boolean;
		/** Draw as ink on a light background. */
		lightMode?: boolean;
		opacity?: number;
		/** Cap on the device pixel ratio. */
		maxDevicePixelRatio?: number;
		class?: string;
		style?: string;
	}

	let {
		rayColor1 = '#6fddad',
		rayColor2 = '#19b378',
		blend = 0.6,
		origin = 'top-right',
		speed = 2.5,
		intensity = 2,
		spread = 2,
		density = 5,
		sharpness = 0.5,
		tilt = 0,
		falloff = 1.6,
		glow = 1,
		saturation = 1,
		dust = 0,
		followMouse = true,
		mouseInfluence = 0.5,
		intro = true,
		lightMode = false,
		opacity = 1,
		maxDevicePixelRatio = 2,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	/** Set while a GL scene is alive: applies new props and restarts the idle loop. */
	let refresh: (() => void) | undefined;

	/** Props in the units the shader wants. */
	const params = $derived({
		colorA: parseColor(rayColor1),
		colorB: parseColor(rayColor2),
		blend: clamp(blend, 0, 1),
		frame: frames[origin] ?? frames['top-right'],
		speed: Math.max(0, speed) * 0.4,
		intensity: Math.max(0, intensity) * 0.75,
		spread: clamp(spread, 0.1, 8) * 0.225,
		density: clamp(density, 1, 40),
		sharpness: clamp(sharpness, 0, 1),
		tilt: (clamp(tilt, -180, 180) * Math.PI) / 180,
		falloff: clamp(falloff, 0.2, 6),
		glow: Math.max(0, glow) * 1.2,
		saturation: Math.max(0, saturation),
		dust: clamp(dust, 0, 1),
		mouseInfluence: clamp(mouseInfluence, 0, 1),
		maxRatio: clamp(maxDevicePixelRatio, 0.5, 3)
	});

	/** Starts drawing; returns the cleanup, or nothing when WebGL 2 is not available. */
	function startScene(restored: boolean, onRestored: () => void) {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			powerPreference: 'high-performance'
		});
		const scene = gl && build(gl);
		if (!gl || !scene) return; // leave the box empty

		// reduced motion holds a single frame and ignores the pointer
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const vao = gl.createVertexArray();
		const view = { width: 1, height: 1 };
		const pointer = { x: 0, y: 0, inside: false };
		const aim = { value: 0, velocity: 0 };
		const focus = { angle: 0, strength: 0 };
		let time = Math.random() * 100;
		let reveal = intro && !reduced && !restored ? 0 : 1;
		let frame = 0;
		let last = 0;
		let onScreen = true;
		let tabShown = document.visibilityState !== 'hidden';
		let lost = false;
		let resizePending = true;

		const fit = () => {
			const rect = container.getBoundingClientRect();
			const width = Math.max(1, rect.width);
			const height = Math.max(1, rect.height);
			const ratio = Math.min(
				devicePixelRatio || 1,
				params.maxRatio,
				Math.sqrt(PIXEL_BUDGET / (width * height))
			);
			const pixelWidth = Math.max(1, Math.round(width * ratio));
			const pixelHeight = Math.max(1, Math.round(height * ratio));
			if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
				canvas.width = pixelWidth;
				canvas.height = pixelHeight;
			}
			Object.assign(view, { width, height });
		};

		/** Angle of the pointer as seen from the ray source, relative to the fan's heading. */
		const pointerAngle = () => {
			const { frame } = params;
			let x = (pointer.x - view.width / 2) / view.height;
			let y = (view.height / 2 - pointer.y) / view.height;
			if (frame.flipX) x = -x;
			if (frame.flipY) y = -y;
			const { source, heading } = aimOf(frame, view.width / view.height);
			return wrapAngle(Math.atan2(y - source[1], x - source[0]) - heading - params.tilt);
		};

		const draw = (now: number) => {
			frame = 0;
			if (resizePending) {
				resizePending = false;
				fit();
			}
			if (lost) return;
			const p = params;
			const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
			last = Math.max(last, now);
			if (!reduced) time += dt * p.speed;
			if (reveal < 1) reveal = Math.min(1, reveal + dt / 1.6);

			// the fan leans toward the pointer on a spring; a soft spot of extra light follows it
			const tracking = followMouse && pointer.inside && !reduced;
			const pointed = tracking ? pointerAngle() : 0;
			const target = tracking ? clamp(pointed, -p.spread, p.spread) * p.mouseInfluence : 0;
			const focusTarget = tracking ? p.mouseInfluence : 0;
			const ease = 1 - Math.exp(-dt * 6);
			if (tracking) {
				focus.angle +=
					(clamp(pointed - aim.value, -p.spread * 1.5, p.spread * 1.5) - focus.angle) * ease;
			}
			focus.strength += (focusTarget - focus.strength) * ease;
			const stiffness = 18;
			aim.velocity +=
				((target - aim.value) * stiffness - aim.velocity * 2 * Math.sqrt(stiffness)) * dt;
			aim.value += aim.velocity * dt;

			const u = scene.uniforms;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(scene.program);
			gl.bindVertexArray(vao);
			gl.uniform2f(u.uResolution, canvas.width, canvas.height);
			gl.uniform1f(u.uTime, time);
			gl.uniform3f(u.uColorA, ...p.colorA);
			gl.uniform3f(u.uColorB, ...p.colorB);
			gl.uniform1f(u.uBlend, p.blend);
			gl.uniform1f(u.uIntensity, p.intensity);
			gl.uniform1f(u.uSpread, p.spread);
			gl.uniform1f(u.uDensity, p.density);
			gl.uniform1f(u.uSharpness, p.sharpness);
			gl.uniform1f(u.uFalloff, p.falloff);
			gl.uniform1f(u.uGlow, p.glow);
			gl.uniform1f(u.uSaturation, p.saturation);
			gl.uniform1f(u.uDust, p.dust);
			gl.uniform1f(u.uOpacity, clamp(opacity, 0, 1));
			gl.uniform1f(u.uReveal, 1 - (1 - reveal) ** 3);
			gl.uniform1f(u.uLight, lightMode ? 1 : 0);
			gl.uniform3f(u.uFrame, p.frame.flipX, p.frame.flipY, p.frame.side);
			gl.uniform1f(u.uAim, p.tilt + aim.value);
			gl.uniform3f(u.uFocus, focus.angle, Math.max(0.06, p.spread * 0.25), focus.strength * 1.4);
			gl.uniform1f(u.uSway, reduced ? 0 : 1);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			const settling =
				Math.abs(target - aim.value) > 1e-4 ||
				Math.abs(aim.velocity) > 1e-4 ||
				Math.abs(focusTarget - focus.strength) > 1e-3;
			const busy = (p.speed > 0 && !reduced) || reveal < 1 || settling;
			if (busy && onScreen && tabShown) frame = requestAnimationFrame(draw);
		};

		const wake = () => {
			if (frame || lost || !onScreen || !tabShown) return;
			last = performance.now();
			frame = requestAnimationFrame(draw);
		};
		const resize = () => {
			resizePending = true;
			wake();
		};
		refresh = resize;

		const onMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.inside =
				event.clientX >= rect.left &&
				event.clientX <= rect.right &&
				event.clientY >= rect.top &&
				event.clientY <= rect.bottom;
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		// a finger lifting leaves no pointer behind; a mouse keeps hovering
		const onUp = (event: PointerEvent) => event.pointerType !== 'mouse' && onLeave();
		// window-level so the rays keep following when content sits on top of the canvas
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('pointercancel', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);

		const onLost = (event: Event) => {
			event.preventDefault();
			lost = true;
			cancelAnimationFrame(frame);
			frame = 0;
		};
		canvas.addEventListener('webglcontextlost', onLost);
		canvas.addEventListener('webglcontextrestored', onRestored);

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver((entries) => {
			onScreen = entries.some((entry) => entry.isIntersecting);
			wake();
		});
		intersection.observe(container);
		const onVisibility = () => {
			tabShown = document.visibilityState !== 'hidden';
			wake();
		};
		document.addEventListener('visibilitychange', onVisibility);

		wake();

		return () => {
			cancelAnimationFrame(frame);
			refresh = undefined;
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			canvas.removeEventListener('webglcontextlost', onLost);
			canvas.removeEventListener('webglcontextrestored', onRestored);
			if (!gl.isContextLost()) {
				gl.deleteVertexArray(vao);
				gl.deleteProgram(scene.program);
			}
		};
	}

	onMount(() => {
		let stop: (() => void) | undefined;
		// a restored context has lost every GL resource, so the scene is built again
		const run = (restored: boolean) => {
			stop?.();
			stop = startScene(restored, () => run(true));
		};
		run(false);
		return () => {
			stop?.();
			canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// the loop idles when nothing moves, so changed props have to ask for a repaint
	$effect(() => {
		void [params, followMouse, intro, lightMode, opacity];
		refresh?.();
	});
</script>

<div bind:this={container} class={['side-rays', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.side-rays {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		pointer-events: none;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
