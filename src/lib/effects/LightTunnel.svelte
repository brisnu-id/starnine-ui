<script module lang="ts">
	export type FlowDirection = 'inward' | 'outward';

	type Rgb = [number, number, number];

	const INTRO_SECONDS = 1.8;

	const VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	// the whole tunnel is one fragment shader: depth is -log(radius), cables are angular cells around it
	const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uScreen;
uniform vec2 uOrigin;
uniform float uUnit;
uniform float uDpr;
uniform float uClock;
uniform float uSpin;
uniform vec2 uLean;
uniform float uCurve;
uniform float uCables;
uniform float uRock;
uniform float uSnake;
uniform float uLine;
uniform float uPulseThick;
uniform float uLeadLen;
uniform float uTrailLen;
uniform float uDensity;
uniform float uPeriod;
uniform float uPulseRate;
uniform float uDir;
uniform float uRim;
uniform float uBloom;
uniform float uExposure;
uniform float uShadeSpread;
uniform float uHaze;
uniform float uNearFade;
uniform float uFarFade;
uniform vec3 uCableTint;
uniform vec3 uPulseTint;
uniform vec3 uHazeTint;
uniform vec3 uRing;
uniform float uOpen;
uniform float uFilm;
uniform float uSeed;
uniform float uPale;
uniform float uAlpha;
out vec4 outColor;

const float TAU = 6.2831853;

vec3 inkFor(vec3 color, float depthOfInk) {
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float peak = max(color.r, max(color.g, color.b));
  float chroma = (peak - min(color.r, min(color.g, color.b))) / max(peak, 0.001);
  return color * min(1.0, mix(depthOfInk, depthOfInk * 1.7, chroma) / max(luma, 0.001));
}

float hash1(float n) {
  return fract(sin(n * 127.1 + uSeed * 311.7) * 43758.5453);
}

vec2 bendFor(float depth) {
  float reach = 1.0 - exp(-max(depth, 0.0) * 0.55);
  vec2 wobble = vec2(sin(uSpin * 0.37 + depth * 0.31), cos(uSpin * 0.29 + depth * 0.23)) * uCurve;
  return (wobble + uLean) * reach;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uScreen - uOrigin) / uUnit;
  float depth = -log(max(length(p), 1e-5));
  vec2 q = p;
  for (int i = 0; i < 4; i++) {
    q = p - bendFor(depth);
    depth = -log(max(length(q), 1e-5));
  }
  float r = length(q);
  float pixelR = r * uUnit;
  float angle = atan(q.y, q.x) / TAU;
  float s = angle - uRock - uSnake * sin(depth * 1.2 + uSpin * 0.5);
  float slot = floor(s * uCables);
  float spacing = TAU * pixelR / uCables;
  float closeness = smoothstep(0.55, 1.25, r);
  float width = uLine * (1.0 + closeness * 1.2);
  float feather = uDpr * (0.55 + closeness * 0.9);
  float haloNear = uDpr * uRim * (1.0 + closeness);
  float haloFar = haloNear * 4.5;

  float wires = 0.0;
  float body = 0.0;
  vec3 glow = vec3(0.0);
  float coreSum = 0.0;
  for (int k = -3; k <= 3; k++) {
    float i = slot + float(k);
    float id = mod(i, uCables);
    float h1 = hash1(id);
    float h2 = hash1(id + 17.0);
    float h3 = hash1(id + 41.0);
    float h4 = hash1(id + 73.0);
    float center = (i + 0.5 + (h1 - 0.5) * 0.55) / uCables;
    center += 0.12 * sin(depth * (0.8 + h2 * 0.9) + uSpin * (0.4 + h3 * 0.5) + h4 * TAU) / uCables;
    float d = abs(s - center) * TAU * pixelR;
    float shade = 1.0 + uShadeSpread * (h3 - 0.5) * 0.9;
    float reach = smoothstep(spacing * 2.4, spacing * 1.4, d);

    wires += smoothstep(width + feather, width - feather, d) * shade;
    body += exp(-d / max(spacing * 0.22, 0.001)) * shade * reach;

    float x = depth * uPeriod + uClock * uPulseRate * (0.55 + h2 * 0.6) * uDir + h4 * 7.0;
    float lead = (fract(x) - 0.5) / uPeriod * uDir;
    float lit = step(hash1(id * 3.7 + floor(x) * 13.1), uDensity);
    float limit = 0.5 / uPeriod;
    float head = exp(-pow(max(-lead, 0.0) / uLeadLen, 2.0)) * smoothstep(-limit, -limit * 0.8, lead);
    float tail = exp(-max(lead, 0.0) / uTrailLen) * smoothstep(limit, limit * 0.55, lead);
    float pulse = (lead < 0.0 ? head : tail) * lit;
    float ring = uRing.y * exp(-pow((depth - uRing.x) / uRing.z, 2.0));
    pulse = max(pulse, ring);
    float hot = pulse * (lead < 0.0 ? 1.0 : exp(-max(lead, 0.0) / (uTrailLen * 0.35)));

    float core = uPulseThick * width + 0.35 * uDpr;
    float stroke = smoothstep(core + feather, core - feather, d);
    float bloom = (exp(-d / haloNear) * 0.7 + exp(-d / haloFar) * 0.18) * uBloom * reach;
    vec3 tint = mix(uPulseTint, vec3(1.0), hot * 0.55 * (1.0 - uPale));
    glow += tint * pulse * (stroke * 1.5 + bloom) * shade;
    coreSum += pulse * stroke * shade;
  }

  float distant = smoothstep(4.0, 1.2, spacing);
  float blur = min(2.0 * uLine / max(spacing, 0.001), 1.0);
  wires = mix(wires, blur, distant);
  glow = mix(glow, uPulseTint * blur * 0.6 * uDensity, distant);
  coreSum = mix(coreSum, blur * 0.6 * uDensity, distant);
  body = mix(body, 1.0, distant) * uHaze;

  float rr = r * 0.25;
  float fade = smoothstep(0.0, uNearFade, rr) * smoothstep(uFarFade, uFarFade * 0.55, rr);
  fade *= smoothstep(uOpen - 0.6, uOpen, depth);

  float grain = 1.0;
  if (uFilm > 0.0) {
    grain += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uClock * 7.0) * 43758.5453) - 0.5) * uFilm * 4.0;
  }

  if (uPale > 0.5) {
    float hairline = clamp(wires * 0.26 + body * 0.2, 0.0, 1.0);
    float stroke = clamp(coreSum * 1.6, 0.0, 1.0);
    float haze = clamp(length(glow) * 0.12, 0.0, 0.25);
    float ink = clamp(hairline + stroke + haze, 0.0, 1.0) * fade * uAlpha * grain;
    vec3 tone = mix(inkFor(uCableTint, 0.3), inkFor(uPulseTint, 0.16), clamp(stroke + haze * 2.0, 0.0, 1.0));
    tone = mix(tone, inkFor(uHazeTint, 0.3), clamp(body * uHaze, 0.0, 1.0) * 0.5);
    outColor = vec4(tone * ink, ink);
    return;
  }

  vec3 light = (uCableTint * wires * 0.12 + uHazeTint * body * 0.35 + glow) * uExposure * fade * grain;
  vec3 mapped = (1.0 - exp(-light * 1.4)) * uAlpha;
  outColor = vec4(mapped, max(mapped.r, max(mapped.g, mapped.b)));
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function buildShader(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	function buildProgram(gl: WebGL2RenderingContext) {
		const vertex = buildShader(gl, gl.VERTEX_SHADER, VERTEX);
		const fragment = buildShader(gl, gl.FRAGMENT_SHADER, FRAGMENT);
		const program = gl.createProgram();
		if (!vertex || !fragment || !program) return null;
		gl.attachShader(program, vertex);
		gl.attachShader(program, fragment);
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		gl.deleteShader(vertex);
		gl.deleteShader(fragment);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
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
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'style'> {
		/** Colour of the cables; any CSS colour. */
		cableColor?: string;
		/** Colour of the light pulses that race along the cables. */
		pulseColor?: string;
		/** Colour of the haze between the cables, shown at `tunnelOpacity`. */
		tunnelColor?: string;
		tunnelOpacity?: number;
		/** How fast the whole tunnel turns and drifts. */
		speed?: number;
		/** Pulses travel into the depth or come out towards you. */
		flowDirection?: FlowDirection;
		pulseSpeed?: number;
		/** Length of a pulse trail. */
		pulseLength?: number;
		/** Softness of the head and tail of a pulse, 0 to 1. */
		pulseBlend?: number;
		pulseWidth?: number;
		/** Share of cables that carry a pulse, 0 to 1. */
		pulseDensity?: number;
		cableCount?: number;
		thickness?: number;
		/** Width of the glow around a pulse. */
		rimWidth?: number;
		/** How much the cables snake along their length. */
		waviness?: number;
		/** How far the whole bundle rocks from side to side. */
		sway?: number;
		/** How much the tunnel curves into the distance. */
		bend?: number;
		/** Size of the tunnel mouth, relative to the box. */
		size?: number;
		/** Move the centre, as a share of the shorter side. */
		centerX?: number;
		centerY?: number;
		glow?: number;
		/** Fade of the opening, towards the viewer. */
		fadeNear?: number;
		/** Fade of the far end. */
		fadeFar?: number;
		brightness?: number;
		/** Give each cable a slightly different brightness. */
		colorVariance?: boolean;
		grain?: boolean;
		grainIntensity?: number;
		opacity?: number;
		/** Steer the tunnel towards the cursor. */
		mouseInteraction?: boolean;
		mouseStrength?: number;
		/** Send a ring of light down the tunnel on click. */
		clickSurge?: boolean;
		/** Draw the tunnel in from the centre when first shown. */
		intro?: boolean;
		/** Changes the seed of the cable layout. */
		variation?: number;
		/** Draw ink on a light page instead of light on a dark one. */
		lightMode?: boolean;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		cableColor = '#d0f6e4',
		pulseColor = '#3dca8f',
		tunnelColor = '#19b378',
		tunnelOpacity = 0,
		speed = 0.1,
		flowDirection = 'inward',
		pulseSpeed = 2,
		pulseLength = 0.28,
		pulseBlend = 0.6,
		pulseWidth = 1,
		pulseDensity = 0.5,
		cableCount = 56,
		thickness = 0.35,
		rimWidth = 0.15,
		waviness = 0.3,
		sway = 0.5,
		bend = 0.4,
		size = 1,
		centerX = 0,
		centerY = 0,
		glow = 1,
		fadeNear = 0.5,
		fadeFar = 2,
		brightness = 1,
		colorVariance = true,
		grain = false,
		grainIntensity = 0.05,
		opacity = 1,
		mouseInteraction = true,
		mouseStrength = 0.1,
		clickSurge = true,
		intro = true,
		variation = 0,
		lightMode = false,
		dpr,
		class: className,
		style,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set while mounted, so a prop change can redraw and restart the loop
	let refresh: (() => void) | undefined;

	// props with their limits applied, read live by the render loop
	const config = $derived({
		tunnelOpacity: clamp(tunnelOpacity, 0, 1),
		speed: Math.max(0, speed),
		flow: flowDirection === 'outward' ? 1 : -1,
		pulseSpeed: Math.max(0, pulseSpeed),
		pulseLength: clamp(pulseLength, 0.02, 1),
		pulseBlend: clamp(pulseBlend, 0, 1),
		pulseWidth: clamp(pulseWidth, 0.1, 3),
		pulseDensity: clamp(pulseDensity, 0, 1),
		cableCount: clamp(Math.round(cableCount), 4, 200),
		thickness: clamp(thickness, 0.05, 2),
		rimWidth: clamp(rimWidth, 0, 1),
		waviness: Math.max(0, waviness),
		sway: Math.max(0, sway),
		bend: Math.max(0, bend),
		size: Math.max(0.05, size),
		glow: Math.max(0, glow),
		fadeNear: Math.max(0.001, fadeNear),
		fadeFar: Math.max(0.01, fadeFar),
		brightness: Math.max(0, brightness),
		grainIntensity: Math.max(0, grainIntensity),
		opacity: clamp(opacity, 0, 1),
		mouseStrength: Math.max(0, mouseStrength)
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		if (!gl) return; // no WebGL: leave the box empty
		const shader = buildProgram(gl);
		if (!shader) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		const u = shader.uniforms;

		const buffer = gl.createBuffer();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		// one oversized triangle covers the screen
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		// any CSS colour, resolved through a 1px 2D canvas
		const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const colorCache = new Map<string, Rgb>();
		const toRgb = (value: string): Rgb => {
			let rgb = colorCache.get(value);
			if (!rgb) {
				rgb = [1, 1, 1];
				if (swatch && value) {
					swatch.clearRect(0, 0, 1, 1);
					swatch.fillStyle = '#000000';
					swatch.fillStyle = value;
					swatch.fillRect(0, 0, 1, 1);
					const [r, g, b] = swatch.getImageData(0, 0, 1, 1).data;
					rgb = [r / 255, g / 255, b / 255];
				}
				colorCache.set(value, rgb);
			}
			return rgb;
		};

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const pointer = { x: 0, y: 0, inside: false };
		const steer = { x: 0, y: 0 };
		// seconds since the last click; a ring of light is alive for the first 2.4
		let surgeAge = 10;
		let time = 0;
		let drift = 0;
		let reveal = intro && !still.matches ? 0 : 1;
		let raf = 0;
		let last = 0;
		let visible = true;

		const render = () => {
			const s = config;
			const { width, height } = canvas;
			const ratio = width / Math.max(1, container.clientWidth);
			const minSide = Math.min(width, height);
			const travel = surgeAge * 2.6;
			const surgeDepth = s.flow > 0 ? 3.4 - travel : -0.6 + travel;
			const surgeLevel =
				surgeAge < 2.4 ? Math.min(1, surgeAge / 0.12) * Math.exp(-surgeAge * 1.1) : 0;
			const eased = reveal * reveal * (3 - 2 * reveal);
			const pulseLength = s.pulseLength * 1.2;
			gl.viewport(0, 0, width, height);
			gl.useProgram(shader.program);
			gl.bindVertexArray(vao);
			gl.uniform2f(u.uScreen, width, height);
			gl.uniform2f(u.uOrigin, centerX * minSide, centerY * minSide);
			gl.uniform1f(u.uUnit, minSide * 0.5 * s.size);
			gl.uniform1f(u.uDpr, ratio);
			gl.uniform1f(u.uClock, time);
			gl.uniform1f(u.uSpin, drift);
			gl.uniform2f(u.uLean, steer.x, steer.y);
			gl.uniform1f(u.uCurve, s.bend * 0.45);
			gl.uniform1f(u.uCables, s.cableCount);
			gl.uniform1f(u.uRock, (Math.sin(drift * 0.9) * s.sway * 0.5) / (Math.PI * 2));
			gl.uniform1f(u.uSnake, s.waviness * 0.15);
			gl.uniform1f(u.uLine, (0.25 + s.thickness * 1.5) * ratio);
			gl.uniform1f(u.uPulseThick, 0.6 + s.pulseWidth * 0.9);
			gl.uniform1f(u.uLeadLen, pulseLength * (0.08 + s.pulseBlend * 0.22));
			gl.uniform1f(u.uTrailLen, pulseLength * (0.5 + s.pulseBlend * 0.7));
			gl.uniform1f(u.uDensity, s.pulseDensity);
			gl.uniform1f(u.uPeriod, 0.4);
			gl.uniform1f(u.uPulseRate, s.pulseSpeed * 4);
			gl.uniform1f(u.uDir, s.flow);
			gl.uniform1f(u.uRim, 1.2 + s.rimWidth * 8);
			gl.uniform1f(u.uBloom, s.glow);
			gl.uniform1f(u.uExposure, s.brightness);
			gl.uniform1f(u.uShadeSpread, colorVariance ? 1 : 0);
			gl.uniform1f(u.uHaze, s.tunnelOpacity);
			gl.uniform1f(u.uNearFade, s.fadeNear);
			gl.uniform1f(u.uFarFade, s.fadeFar);
			gl.uniform3fv(u.uCableTint, toRgb(cableColor));
			gl.uniform3fv(u.uPulseTint, toRgb(pulseColor));
			gl.uniform3fv(u.uHazeTint, toRgb(tunnelColor));
			gl.uniform3f(u.uRing, surgeDepth, surgeLevel, 0.22);
			gl.uniform1f(u.uOpen, 1.7 - eased * 3.6);
			gl.uniform1f(u.uFilm, grain ? s.grainIntensity : 0);
			gl.uniform1f(u.uSeed, variation);
			gl.uniform1f(u.uPale, lightMode ? 1 : 0);
			gl.uniform1f(u.uAlpha, s.opacity);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const frame = (now: number) => {
			raf = 0;
			if (!visible || document.hidden) return;
			const s = config;
			const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
			last = now;
			const reduced = still.matches;
			if (!reduced) {
				time += dt * s.speed;
				drift += dt * (s.speed + 0.2);
			}
			surgeAge += dt;
			reveal = intro && !reduced ? Math.min(1, reveal + dt / INTRO_SECONDS) : 1;

			// the tunnel leans towards the cursor
			const engaged = mouseInteraction && pointer.inside && !reduced;
			const reach = s.mouseStrength * 2.5;
			const goalX = engaged ? pointer.x * reach : 0;
			const goalY = engaged ? pointer.y * reach : 0;
			const follow = 1 - Math.exp(-dt / 0.6);
			steer.x += (goalX - steer.x) * follow;
			steer.y += (goalY - steer.y) * follow;

			render();
			const settled = Math.abs(goalX - steer.x) < 0.0005 && Math.abs(goalY - steer.y) < 0.0005;
			if (!reduced || !settled || reveal < 1 || surgeAge < 2.4) raf = requestAnimationFrame(frame);
			else last = 0;
		};

		const wake = () => {
			if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
		};

		const resize = () => {
			const width = Math.max(1, container.clientWidth);
			const height = Math.max(1, container.clientHeight);
			const ratio = Math.min(dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(width * ratio));
			canvas.height = Math.max(1, Math.round(height * ratio));
			render();
			wake();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
			const scale = Math.max(1, Math.min(rect.width, rect.height) * 0.5);
			pointer.x = (x - rect.width / 2) / scale;
			pointer.y = (rect.height / 2 - y) / scale;
		};

		const onPointerMove = (event: PointerEvent) => {
			locate(event);
			wake();
		};

		const onPointerDown = (event: PointerEvent) => {
			locate(event);
			if (!pointer.inside || !clickSurge || still.matches) return;
			surgeAge = 0;
			wake();
		};

		// touch has no hover: let go of the steering when the finger lifts
		const onPointerUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};

		const onPointerLeave = () => {
			pointer.inside = false;
		};

		const onVisibility = () => {
			last = 0;
			wake();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				last = 0;
				wake();
			}
		});
		intersection.observe(container);
		addEventListener('pointermove', onPointerMove, { passive: true });
		addEventListener('pointerdown', onPointerDown, { passive: true });
		addEventListener('pointerup', onPointerUp, { passive: true });
		addEventListener('pointercancel', onPointerUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onPointerLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		let lastDpr = dpr;
		refresh = () => {
			if (dpr !== lastDpr) {
				lastDpr = dpr;
				resize();
				return;
			}
			if (!raf) render();
			wake();
		};

		return () => {
			refresh = undefined;
			cancelAnimationFrame(raf);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onPointerMove);
			removeEventListener('pointerdown', onPointerDown);
			removeEventListener('pointerup', onPointerUp);
			removeEventListener('pointercancel', onPointerUp);
			document.documentElement.removeEventListener('pointerleave', onPointerLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteProgram(shader.program);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// any prop change redraws and restarts the loop, which sleeps under reduced motion
	$effect(() => {
		void [
			config,
			cableColor,
			pulseColor,
			tunnelColor,
			centerX,
			centerY,
			colorVariance,
			grain,
			variation,
			lightMode,
			mouseInteraction,
			clickSurge,
			dpr
		];
		refresh?.();
	});
</script>

<div bind:this={container} class={['light-tunnel', className]} {style} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.light-tunnel {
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
