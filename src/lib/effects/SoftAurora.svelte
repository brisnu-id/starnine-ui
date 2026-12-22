<script module lang="ts">
	interface Scene {
		program: WebGLProgram;
		uniforms: Record<string, WebGLUniformLocation | null>;
	}

	interface Pulse {
		x: number;
		y: number;
		/** Seconds since the click. */
		age: number;
	}

	const MAX_PULSES = 4;
	/** Seconds a click pulse takes to die out. */
	const PULSE_LIFE = 2.6;

	const vertex = /* glsl */ `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uFlow;
uniform float uHue;
uniform float uScale;
uniform float uBrightness;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform float uNoiseFreq;
uniform float uNoiseAmp;
uniform float uBandHeight;
uniform float uBandSpread;
uniform float uOctaveDecay;
uniform float uLayerOffset;
uniform vec2 uShift;
uniform vec4 uCursor;
uniform vec4 uPulses[${MAX_PULSES}];
uniform float uSpectrum;
uniform float uTilt;
uniform vec3 uIntro;
uniform float uLightMode;
uniform float uOpacity;
out vec4 fragColor;

#define TAU 6.28318

vec3 gradientHash(vec3 p) {
  p = vec3(
    dot(p, vec3(127.1, 311.7, 234.6)),
    dot(p, vec3(269.5, 183.3, 198.3)),
    dot(p, vec3(169.5, 283.3, 156.9))
  );
  vec3 h = fract(sin(p) * 43758.5453123);
  float phi = acos(2.0 * h.x - 1.0);
  float theta = TAU * h.y;
  return vec3(cos(theta) * sin(phi), sin(theta) * cos(phi), cos(phi));
}

float quinticSmooth(float t) {
  float t2 = t * t;
  float t3 = t * t2;
  return 6.0 * t3 * t2 - 15.0 * t2 * t2 + 10.0 * t3;
}

vec3 cosineGradient(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
  return a + b * cos(TAU * (c * t + d));
}

float perlin3D(float amplitude, float frequency, float px, float py, float pz) {
  float x = px * frequency;
  float y = py * frequency;

  float fx = floor(x);
  float fy = floor(y);
  float fz = floor(pz);
  float cx = ceil(x);
  float cy = ceil(y);
  float cz = ceil(pz);

  vec3 g000 = gradientHash(vec3(fx, fy, fz));
  vec3 g100 = gradientHash(vec3(cx, fy, fz));
  vec3 g010 = gradientHash(vec3(fx, cy, fz));
  vec3 g110 = gradientHash(vec3(cx, cy, fz));
  vec3 g001 = gradientHash(vec3(fx, fy, cz));
  vec3 g101 = gradientHash(vec3(cx, fy, cz));
  vec3 g011 = gradientHash(vec3(fx, cy, cz));
  vec3 g111 = gradientHash(vec3(cx, cy, cz));

  float d000 = dot(g000, vec3(x - fx, y - fy, pz - fz));
  float d100 = dot(g100, vec3(x - cx, y - fy, pz - fz));
  float d010 = dot(g010, vec3(x - fx, y - cy, pz - fz));
  float d110 = dot(g110, vec3(x - cx, y - cy, pz - fz));
  float d001 = dot(g001, vec3(x - fx, y - fy, pz - cz));
  float d101 = dot(g101, vec3(x - cx, y - fy, pz - cz));
  float d011 = dot(g011, vec3(x - fx, y - cy, pz - cz));
  float d111 = dot(g111, vec3(x - cx, y - cy, pz - cz));

  float sx = quinticSmooth(x - fx);
  float sy = quinticSmooth(y - fy);
  float sz = quinticSmooth(pz - fz);

  float lx00 = mix(d000, d100, sx);
  float lx10 = mix(d010, d110, sx);
  float lx01 = mix(d001, d101, sx);
  float lx11 = mix(d011, d111, sx);

  float ly0 = mix(lx00, lx10, sy);
  float ly1 = mix(lx01, lx11, sy);

  return amplitude * mix(ly0, ly1, sz);
}

float auroraGlow(float t, vec2 uv, float bend) {
  float noiseVal = 0.0;
  float freq = uNoiseFreq;
  float amp = uNoiseAmp;
  vec2 samplePos = uv * uScale;

  for (float i = 0.0; i < 3.0; i += 1.0) {
    noiseVal += perlin3D(amp, freq, samplePos.x, samplePos.y, t);
    amp *= uOctaveDecay;
    freq *= 2.0;
  }

  float yBand = uv.y * 10.0 - (uBandHeight + bend) * 10.0;
  return 0.3 * max(exp(uBandSpread * (1.0 - 1.1 * uIntro.y * abs(noiseVal * uIntro.z + yBand))), 0.0);
}

vec2 turn(vec2 p, vec2 center) {
  float c = cos(uTilt);
  float s = sin(uTilt);
  vec2 d = p - center;
  return center + vec2(c * d.x - s * d.y, s * d.x + c * d.y);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  vec2 center = vec2(0.5 * uResolution.x / uResolution.y, 0.5);
  vec2 screen = turn(gl_FragCoord.xy / uResolution.y, center);
  vec2 cursor = turn(uCursor.xy, center);
  vec2 field = screen + uShift;
  float t = 0.4 * uFlow;

  float reach = exp(-pow((screen.x - cursor.x) / 0.32, 2.0)) * uCursor.z;
  float gap = cursor.y + uShift.y - uBandHeight;
  float near = exp(-gap * gap / 0.16);
  float bend = reach * gap * near * 0.55;

  float pulse = 0.0;
  for (int i = 0; i < ${MAX_PULSES}; i++) {
    vec4 wave = uPulses[i];
    if (wave.z <= 0.0) continue;
    float x = (abs(screen.x - turn(wave.xy, center).x) - wave.w * 0.55) / (0.1 + wave.w * 0.06);
    pulse += wave.z * exp(-x * x);
  }
  float boost = (1.0 + reach * near * 0.25 + pulse * 0.65) * uIntro.x;

  float glow1 = auroraGlow(t, field, bend) * boost;
  float glow2 = auroraGlow(t + uLayerOffset, field, bend) * boost;
  vec3 gradient1 = mix(vec3(1.0), cosineGradient(uv.x + uHue * 0.2, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.3, 0.20, 0.20)), uSpectrum);
  vec3 gradient2 = mix(vec3(1.0), cosineGradient(uv.x + uHue * 0.1, vec3(0.5), vec3(0.5), vec3(2.0, 1.0, 0.0), vec3(0.5, 0.20, 0.25)), uSpectrum);

  vec3 col = 0.99 * glow1 * gradient1 * uColor1;
  col += 0.99 * glow2 * gradient2 * uColor2;
  col *= uBrightness;

  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  if (uLightMode > 0.5) {
    float energy = max(col.r, max(col.g, col.b));
    vec3 hue = clamp(col / max(energy, 1e-4), 0.0, 1.0);
    vec3 average = (glow1 * uColor1 + glow2 * uColor2) / max(glow1 + glow2, 1e-4);
    float top = max(average.r, max(average.g, average.b));
    float spread = top - min(average.r, min(average.g, average.b));
    float core = smoothstep(0.55, 1.6, energy);
    float depth = 1.25 + 0.45 * core;
    vec3 tint = mix(average * 0.82, pow(average / max(top, 1e-4), vec3(depth + 0.6)), smoothstep(0.04, 0.2, spread));
    float vivid = smoothstep(0.12, 0.55, 1.0 - min(hue.r, min(hue.g, hue.b))) * smoothstep(0.04, 0.2, spread);
    vec3 ink = mix(tint, pow(hue, vec3(depth)), vivid) * mix(0.93, 0.8, core);
    float density = 0.88 * (1.0 - exp(-1.9 * pow(energy, 1.7)));
    density = clamp(density * uOpacity + grain, 0.0, 1.0);
    fragColor = vec4(ink * density, density);
  } else {
    float alpha = clamp(length(col), 0.0, 1.0);
    vec3 color = clamp(col, 0.0, 1.0);
    fragColor = vec4(clamp(color * alpha + grain, 0.0, alpha) * uOpacity, alpha * uOpacity);
  }
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smootherstep = (t: number) => {
		const x = clamp(t, 0, 1);
		return x * x * x * (x * (x * 6 - 15) + 10);
	};

	/** Hex (3 or 6 digits) or rgb()/rgba() to 0..1 channels, or the fallback when unreadable. */
	function parseColor(value: string, fallback: [number, number, number]): [number, number, number] {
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
		return fallback;
	}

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
			// arrays are reported as "name[0]"
			if (info)
				uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';

	const fallbackA: [number, number, number] = [0.639, 0.925, 0.796];
	const fallbackB: [number, number, number] = [0.098, 0.702, 0.471];

	interface Props {
		/** How fast the aurora drifts. */
		speed?: number;
		/** Size of the noise field. */
		scale?: number;
		brightness?: number;
		/** First layer colour, as a hex string. */
		color1?: string;
		/** Second layer colour, as a hex string. */
		color2?: string;
		noiseFrequency?: number;
		noiseAmplitude?: number;
		/** Height of the band, 0 (bottom) to 1 (top). */
		bandHeight?: number;
		/** How wide the band is; higher is thinner. */
		bandSpread?: number;
		/** How quickly finer noise octaves fade out. */
		octaveDecay?: number;
		/** Time offset between the two layers. */
		layerOffset?: number;
		/** How fast the spectrum shifts along the band. */
		colorSpeed?: number;
		/** 0 keeps the two colours flat, 1 runs the full spectrum through them. */
		spectrum?: number;
		/** Rotates the aurora, in degrees. */
		tilt?: number;
		/** The band bends toward the pointer. */
		enableMouseInteraction?: boolean;
		mouseInfluence?: number;
		/** A click sends a wave of light across the band. */
		clickPulse?: boolean;
		/** Fade the band in on first load. */
		intro?: boolean;
		/** Draw as ink on a light background. */
		lightMode?: boolean;
		opacity?: number;
		class?: string;
		style?: string;
	}

	let {
		speed = 0.6,
		scale = 1.5,
		brightness = 1,
		color1 = '#a3eccb',
		color2 = '#19b378',
		noiseFrequency = 2.5,
		noiseAmplitude = 1,
		bandHeight = 0.5,
		bandSpread = 1,
		octaveDecay = 0.1,
		layerOffset = 0,
		colorSpeed = 1,
		spectrum = 1,
		tilt = 0,
		enableMouseInteraction = true,
		mouseInfluence = 0.25,
		clickPulse = true,
		intro = true,
		lightMode = false,
		opacity = 1,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	/** Set while a GL scene is alive: applies new props and restarts the idle loop. */
	let refresh: (() => void) | undefined;

	/** Props in the units the shader wants. */
	const params = $derived({
		speed: Math.max(0, speed),
		scale: Math.max(0.01, scale),
		brightness: Math.max(0, brightness),
		colorA: parseColor(color1, fallbackA),
		colorB: parseColor(color2, fallbackB),
		noiseFrequency: Math.max(0.01, noiseFrequency),
		noiseAmplitude: Math.max(0, noiseAmplitude),
		bandSpread: Math.max(0, bandSpread),
		octaveDecay: Math.max(0, octaveDecay),
		spectrum: clamp(spectrum, 0, 1),
		tilt: (clamp(tilt, -90, 90) * Math.PI) / 180,
		influence: Math.max(0, mouseInfluence),
		opacity: clamp(opacity, 0, 1)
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

		// reduced motion holds a single frame, with no pointer, pulses or fade-in
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const vao = gl.createVertexArray();
		const view = { width: 1, height: 1 };
		const pointer = { x: 0.5, y: 0.5, inside: false };
		const mouse = { x: 0.5, y: 0.5, presence: 0 };
		const pulses: Pulse[] = [];
		const pulseData = new Float32Array(MAX_PULSES * 4);
		let flow = reduced ? 2.5 : 0;
		let hue = 0;
		let opening = intro && !reduced && !restored ? 0 : 1;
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
			// the field is smooth, so it is drawn at a fraction of the size; busier noise gets more pixels
			const ratio = clamp(0.35 + 0.04 * params.noiseFrequency * params.scale, 0.5, 1);
			const pixelWidth = Math.max(1, Math.round(width * ratio));
			const pixelHeight = Math.max(1, Math.round(height * ratio));
			if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
				canvas.width = pixelWidth;
				canvas.height = pixelHeight;
			}
			Object.assign(view, { width, height });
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
			if (!reduced) {
				flow += dt * p.speed;
				hue += dt * p.speed * colorSpeed;
			}
			if (opening < 1) opening = Math.min(1, opening + dt / 2);

			// the cursor glides toward the pointer, and back to the middle when it leaves
			const tracking = enableMouseInteraction && pointer.inside && !reduced;
			const goalX = tracking ? pointer.x : 0.5;
			const goalY = tracking ? pointer.y : 0.5;
			const follow = 1 - Math.exp(-dt / 0.325);
			mouse.x += (goalX - mouse.x) * follow;
			mouse.y += (goalY - mouse.y) * follow;
			mouse.presence +=
				((tracking ? 1 : 0) - mouse.presence) * (1 - Math.exp(-dt / (tracking ? 0.45 : 0.8)));

			for (let i = pulses.length - 1; i >= 0; i--) {
				pulses[i].age += dt;
				if (pulses[i].age >= PULSE_LIFE) pulses.splice(i, 1);
			}
			pulseData.fill(0);
			pulses.forEach(({ x, y, age }, i) => {
				const strength =
					smootherstep(age / 0.18) * (1 - smootherstep((age - 0.18) / (PULSE_LIFE - 0.18)));
				pulseData.set([x, y, strength, age], i * 4);
			});

			const eased = 1 - (1 - opening) ** 3;
			const shift = enableMouseInteraction ? p.influence : 0;
			const u = scene.uniforms;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(scene.program);
			gl.bindVertexArray(vao);
			gl.uniform2f(u.uResolution, canvas.width, canvas.height);
			gl.uniform1f(u.uFlow, flow);
			gl.uniform1f(u.uHue, hue);
			gl.uniform1f(u.uScale, p.scale);
			gl.uniform1f(u.uBrightness, p.brightness);
			gl.uniform3f(u.uColor1, ...p.colorA);
			gl.uniform3f(u.uColor2, ...p.colorB);
			gl.uniform1f(u.uNoiseFreq, p.noiseFrequency);
			gl.uniform1f(u.uNoiseAmp, p.noiseAmplitude);
			gl.uniform1f(u.uBandHeight, bandHeight);
			gl.uniform1f(u.uBandSpread, p.bandSpread);
			gl.uniform1f(u.uOctaveDecay, p.octaveDecay);
			gl.uniform1f(u.uLayerOffset, layerOffset);
			gl.uniform2f(u.uShift, (mouse.x - 0.5) * shift, (mouse.y - 0.5) * shift);
			gl.uniform4f(
				u.uCursor,
				mouse.x * (view.width / view.height),
				mouse.y,
				Math.min(1, p.influence * 4) * mouse.presence,
				0
			);
			gl.uniform4fv(u.uPulses, pulseData);
			gl.uniform1f(u.uSpectrum, p.spectrum);
			gl.uniform1f(u.uTilt, p.tilt);
			gl.uniform3f(
				u.uIntro,
				smootherstep(opening / 0.7),
				1 + 3 * (1 - eased) ** 2,
				0.25 + 0.75 * eased
			);
			gl.uniform1f(u.uLightMode, lightMode ? 1 : 0);
			gl.uniform1f(u.uOpacity, p.opacity);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			const settling =
				Math.abs(mouse.x - goalX) > 1e-4 ||
				Math.abs(mouse.y - goalY) > 1e-4 ||
				Math.abs((tracking ? 1 : 0) - mouse.presence) > 1e-3 ||
				pulses.length > 0;
			const busy = (p.speed > 0 && !reduced) || opening < 1 || settling;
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

		/** Pointer position as 0..1 of the box, y up, and whether it is inside. */
		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			return {
				x: (event.clientX - rect.left) / Math.max(1, rect.width),
				y: 1 - (event.clientY - rect.top) / Math.max(1, rect.height),
				inside:
					event.clientX >= rect.left &&
					event.clientX <= rect.right &&
					event.clientY >= rect.top &&
					event.clientY <= rect.bottom
			};
		};
		const onMove = (event: PointerEvent) => {
			Object.assign(pointer, locate(event));
			wake();
		};
		const onDown = (event: PointerEvent) => {
			const spot = locate(event);
			if (!spot.inside || !clickPulse || reduced) return;
			pulses.push({ x: spot.x * (view.width / view.height), y: spot.y, age: 0 });
			if (pulses.length > MAX_PULSES) pulses.shift();
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		// a finger lifting leaves no pointer behind; a mouse keeps hovering
		const onUp = (event: PointerEvent) => event.pointerType !== 'mouse' && onLeave();
		// window-level so the aurora keeps reacting when content sits on top of the canvas
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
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
			removeEventListener('pointerdown', onDown);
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
		void [
			params,
			bandHeight,
			layerOffset,
			colorSpeed,
			enableMouseInteraction,
			clickPulse,
			intro,
			lightMode
		];
		refresh?.();
	});
</script>

<div bind:this={container} class={['soft-aurora', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.soft-aurora {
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
