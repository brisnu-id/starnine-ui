<script module lang="ts">
	const MAX_THREADS = 24;
	const MAX_COLORS = 6;
	const MAX_SURGES = 3;
	const SURGE_SECONDS = 1.6;
	const SURGE_STAGGER = 0.05;
	const STROKE_SECONDS = 1.25;
	const TAU = Math.PI * 2;

	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uPhase;
uniform float uClock;
uniform int uCount;
uniform float uFrequency;
uniform float uSpread;
uniform float uTaper;
uniform float uPosition;
uniform float uPinch;
uniform float uNodes;
uniform vec2 uAngle;
uniform float uGlow;
uniform float uFalloff;
uniform float uThickness;
uniform float uBrightness;
uniform float uOpacity;
uniform float uMirror;
uniform float uShimmer;
uniform float uDepth;
uniform float uPulses;
uniform float uFade;
uniform float uGrain;
uniform vec3 uColors[${MAX_COLORS}];
uniform int uColorCount;
uniform vec3 uCore;
uniform vec3 uBackground;
uniform float uOpaque;
uniform float uLight;
uniform vec4 uIntro;
uniform float uFocus[${MAX_THREADS}];
uniform vec2 uFocusState;
uniform vec4 uSurges[${MAX_SURGES}];
out vec4 outColor;

const float PI = 3.14159265;
const float TAU = 6.28318530;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float easeInOut(float t) {
  return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5;
}

vec3 palette(float t) {
  if (uColorCount <= 1) return uColors[0];
  float scaled = clamp(t, 0.0, 1.0) * float(uColorCount - 1);
  int index = int(min(floor(scaled), float(uColorCount - 2)));
  return mix(uColors[index], uColors[index + 1], scaled - float(index));
}

// how far the threads fan out at x, and its slope
vec2 envelope(float x) {
  float dx = x - uPinch;
  if (uNodes <= 1.0) return vec2(uSpread * abs(dx), uSpread * sign(dx));
  float k = PI * uNodes;
  float c = cos(k * (dx + 0.5));
  return vec2(uSpread * 0.5 * abs(c), -uSpread * 0.5 * k * sin(k * (dx + 0.5)) * sign(c));
}

vec2 space(vec2 p, float aspect) {
  vec2 q = (p - 0.5) * vec2(aspect, 1.0);
  q = vec2(q.x * uAngle.x + q.y * uAngle.y, -q.x * uAngle.y + q.y * uAngle.x);
  return vec2(q.x / aspect + 0.5, q.y + 0.5);
}

float hubAt(float x) {
  if (uNodes <= 1.0) return uPinch;
  float spacing = 1.0 / uNodes;
  return uPinch - 0.5 + (floor((x - uPinch + 0.5) / spacing) + 0.5) * spacing;
}

// height, slope and wave angle of thread i at x
vec3 thread(float x, float i, float n) {
  float lane = uNodes <= 1.0 ? x - uPinch : (x - uPinch + 0.5) * uNodes - 0.5;
  float side = uMirror > 0.5 ? (mod(floor(lane), 2.0) < 0.5 ? -1.0 : 1.0) : 1.0;
  vec2 env = envelope(x);
  float amp = 1.0 + i * uTaper;
  float shimmer = uShimmer > 0.5 ? sin(uClock * 1.7 + i * 1.3) * 0.35 : 0.0;
  float angle = x * uFrequency + (uPhase + i * TAU / max(n, 1.0)) * side + shimmer;
  float wave = sin(angle);
  float slope = -(env.y * amp * wave + env.x * amp * cos(angle) * uFrequency);
  return vec3(uPosition - env.x * amp * wave, slope, angle);
}

void main() {
  vec2 p = gl_FragCoord.xy / uResolution;
  float aspect = uResolution.x / uResolution.y;
  vec2 s = space(p, aspect);
  float x = s.x;
  float y = s.y;
  float n = float(uCount);
  float pixel = 1.0 / uResolution.y;
  float hub = hubAt(x);
  float presence = uFocusState.x;
  float settle = uFocusState.y;

  vec3 color = vec3(0.0);
  float energy = 0.0;
  float ink = 0.0;
  vec3 inkColor = vec3(0.0);

  for (int idx = 0; idx < ${MAX_THREADS}; idx++) {
    if (idx >= uCount) break;
    float i = float(idx);
    float ci = n > 1.0 ? i / (n - 1.0) : 0.0;

    // intro: each thread is drawn in from the left behind a bright bead
    float head = 2.0;
    float bead = 0.0;
    float born = 1.0;
    if (uIntro.w > 0.5) {
      float progress = clamp((uIntro.x - i * uIntro.y) / uIntro.z, 0.0, 1.0);
      head = mix(-0.06, 1.06, easeInOut(progress));
      bead = sin(PI * progress);
      born = progress > 0.0 ? smoothstep(-0.05, 0.03, head) : 0.0;
    }
    if (born <= 0.0) continue;

    bool tip = x > head;
    vec3 lead = bead > 0.0 || tip ? thread(head, i, n) : vec3(0.0);
    vec3 t = tip ? lead : thread(x, i, n);

    float focus = uFocus[idx];
    float spot = tip ? head : x;
    float twist = uDepth * smoothstep(0.0, 0.07, abs(spot - hubAt(spot)));
    float depth = 0.5 + 0.5 * cos(t.z);
    float front = mix(1.0, 0.3 + 0.7 * depth, twist);
    float width = uThickness * mix(1.0, 0.55 + 0.7 * depth, twist) * (1.0 + 0.3 * focus * presence);

    float d;
    if (tip) {
      float back = head - 0.02;
      vec2 a = vec2(back * aspect, thread(back, i, n).x);
      vec2 b = vec2(head * aspect, lead.x);
      vec2 pa = vec2(x * aspect, y) - a;
      vec2 ba = b - a;
      d = length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0));
    } else {
      float bend = t.y * smoothstep(0.0, 0.04, abs(x - hub));
      d = abs(y - t.x) / sqrt(1.0 + bend * bend / (aspect * aspect));
    }
    float g = uGlow / pow(max(d / width, pixel * 0.35), uFalloff) * front * born;
    float onLine = exp(-d / (width * 0.012));

    if (bead > 0.0) {
      vec2 near = vec2((x - head) * aspect, y - lead.x);
      g *= 1.0 + bead * 1.6 * exp(-dot(near, near) / 0.0025);
    }

    float light = 0.0;
    for (int k = 0; k < ${MAX_SURGES}; k++) {
      vec4 surge = uSurges[k];
      if (surge.w <= 0.0) continue;
      float progress = clamp((surge.y - i * ${SURGE_STAGGER.toFixed(3)}) / ${SURGE_SECONDS.toFixed(2)}, 0.0, 1.0);
      if (progress <= 0.0 || progress >= 1.0) continue;
      float front = mix(surge.x, surge.z > 0.0 ? 1.12 : -0.12, easeInOut(progress));
      float along = (x - front) * surge.z * aspect;
      float trail = along < 0.0 ? exp(along / 0.24) : exp(-along * along / 0.0009);
      light += trail * sin(PI * progress);
    }
    g *= 1.0 + light * (0.12 + 2.8 * onLine);

    if (uPulses > 0.0) {
      float pulse = pow(0.5 + 0.5 * sin(abs(x - hub) * 16.0 + uClock * 2.2 + i * 1.9), 24.0);
      g *= 1.0 + uPulses * 5.0 * pulse * onLine;
    }

    float sheen = pow(0.5 + 0.5 * sin(abs(x - hub) * 11.0 + uClock * 1.4), 10.0);
    float lift = focus * presence;
    g *= (1.0 - settle * (1.0 - focus)) * (1.0 + lift * (0.9 + 1.4 * sheen * onLine));

    vec3 tint = mix(palette(ci), uCore, 0.3 * lift);
    color += g * tint;
    energy += g;
    float stroke = smoothstep(0.45, 1.3, g);
    inkColor += tint * stroke;
    ink += stroke;
  }

  float fade = 1.0;
  if (uFade > 0.0) {
    float f = clamp(min(x, 1.0 - x) / max(uFade * 0.5, 0.001), 0.0, 1.0);
    fade = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  }
  color = mix(color, uCore * energy, smoothstep(0.5, 2.2, energy) * 0.5);
  color *= uBrightness * fade;
  float alpha = clamp(energy * fade, 0.0, 1.0) * uOpacity;
  float grain = (hash(gl_FragCoord.xy + fract(uClock) * 97.0) - 0.5) * uGrain;

  if (uLight < 0.5) {
    vec3 rgb = max(color * alpha * (1.0 + grain * 2.0), 0.0);
    outColor = uOpaque > 0.5 ? vec4(min(uBackground * (1.0 - alpha) + rgb, 1.0), 1.0) : vec4(rgb, alpha);
    return;
  }
  ink *= fade;
  vec3 hue = ink > 0.0001 ? inkColor / ink : palette(0.5);
  float body = clamp(ink, 0.0, 1.0);
  float haze = clamp(1.0 - exp(-energy * fade * 0.3), 0.0, 1.0) * 0.12;
  float focal = smoothstep(2.0, 9.0, energy * fade) * 0.25;
  float cover = clamp((body * 0.9 + (haze + focal) * (1.0 - body)) * (1.0 + grain * 2.0), 0.0, 0.95) * uOpacity;
  outColor = uOpaque > 0.5 ? vec4(mix(uBackground, hue, cover), 1.0) : vec4(hue * cover, cover);
}`;

	interface Shape {
		count: number;
		nodes: number;
		pinch: number;
		mirror: boolean;
		spread: number;
		shimmer: boolean;
		frequency: number;
		taper: number;
		position: number;
		angle: number;
	}

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const mod = (value: number, base: number) => ((value % base) + base) % base;
	// seconds between one thread starting its intro stroke and the next
	const staggerFor = (count: number) => Math.min(0.12, 0.9 / Math.max(count - 1, 1));
	const introLength = (count: number) => (count - 1) * staggerFor(count) + STROKE_SECONDS;

	/** A 0..1 container point (y down) in the rotated 0..1 space the threads are drawn in (y up). */
	function toThreadSpace(x: number, y: number, aspect: number, angle: number) {
		const qx = (x - 0.5) * aspect;
		const qy = 0.5 - y;
		const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
		return [(qx * cos + qy * sin) / aspect + 0.5, -qx * sin + qy * cos + 0.5];
	}

	/** Height of one thread at x, the same curve as the shader. */
	function threadY(s: Shape, x: number, index: number, phase: number, clock: number) {
		const lane = s.nodes <= 1 ? x - s.pinch : (x - s.pinch + 0.5) * s.nodes - 0.5;
		const side = s.mirror ? (mod(Math.floor(lane), 2) < 0.5 ? -1 : 1) : 1;
		const dx = x - s.pinch;
		const envelope =
			s.nodes <= 1
				? s.spread * Math.abs(dx)
				: s.spread * 0.5 * Math.abs(Math.cos(Math.PI * s.nodes * (dx + 0.5)));
		const shimmer = s.shimmer ? Math.sin(clock * 1.7 + index * 1.3) * 0.35 : 0;
		const angle = x * s.frequency + (phase + (index * TAU) / Math.max(s.count, 1)) * side + shimmer;
		return s.position - envelope * (1 + index * s.taper) * Math.sin(angle);
	}

	function link(gl: WebGL2RenderingContext) {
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
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)!.name;
			uniforms[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Gradient from the first thread to the last, up to six CSS colours. */
		colors?: string[];
		/** Hot colour where the threads overlap and converge. */
		coreColor?: string;
		/** Fills the canvas behind the threads; 'transparent' lets the page show through. */
		backgroundColor?: string;
		/** Crisp ink strokes for light backgrounds instead of glowing light. */
		lightMode?: boolean;
		/** Up to 24. */
		threadCount?: number;
		speed?: number;
		/** How many waves fit across the width. */
		frequency?: number;
		/** How far the threads fan away from the pinch. */
		spread?: number;
		/** How much wider each next thread swings, nesting them. */
		taper?: number;
		/** Height of the weave, 0 (bottom) to 1 (top). */
		position?: number;
		/** Where the threads converge across the width, 0 to 1. */
		pinch?: number;
		/** Number of pinch points, 1 to 6. */
		nodes?: number;
		/** Rotation of the whole weave, in degrees. */
		angle?: number;
		/** Strength of the light around each thread. */
		glow?: number;
		/** How quickly the glow fades; higher is tighter. */
		falloff?: number;
		thickness?: number;
		brightness?: number;
		/** 0 to 1. */
		opacity?: number;
		/** Twists the threads in 3D, 0 to 1, so strands behind the bundle turn thinner and dimmer. */
		depth?: number;
		/** Strength of light pulses travelling along the threads toward the pinch. */
		pulses?: number;
		/** Weave each side of the pinch as a mirror. */
		mirror?: boolean;
		/** A gentle, uneven sway on each thread. */
		shimmer?: boolean;
		/** Fades the threads out toward both ends, 0 to 1. */
		fade?: number;
		/** Film grain in the light; 0 turns it off. */
		grain?: number;
		/** Draw the threads in one after another the first time they come into view. */
		intro?: boolean;
		/** The strand nearest the cursor lights up while the others recede. */
		mouseInteraction?: boolean;
		/** How strongly the focused strand stands out, 0 to 1. */
		mouseStrength?: number;
		/** A click sends light along every thread through the pinch. */
		pulseOnClick?: boolean;
		paused?: boolean;
		/** Highest device pixel ratio of the canvas. */
		dpr?: number;
	}

	let {
		colors = ['#19b378', '#6fddad'],
		coreColor = '#ffffff',
		backgroundColor = 'transparent',
		lightMode = false,
		threadCount = 6,
		speed = 0.2,
		frequency = 5,
		spread = 0.18,
		taper = 1,
		position = 0.5,
		pinch = 0.5,
		nodes = 1,
		angle = 0,
		glow = 0.02,
		falloff = 0.6,
		thickness = 1.1,
		brightness = 0.6,
		opacity = 1,
		depth = 0,
		pulses = 0,
		mirror = true,
		shimmer = false,
		fade = 0,
		grain = 0.05,
		intro = true,
		mouseInteraction = true,
		mouseStrength = 0.5,
		pulseOnClick = true,
		paused = false,
		dpr = 2,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;

	const settings = $derived({
		colors: colors.length ? colors.slice(0, MAX_COLORS) : ['#ffffff'],
		coreColor,
		backgroundColor,
		lightMode,
		count: clamp(Math.round(threadCount), 1, MAX_THREADS),
		speed,
		frequency,
		spread,
		taper,
		position,
		pinch,
		nodes: clamp(Math.round(nodes), 1, 6),
		angle: (angle * Math.PI) / 180,
		glow: Math.max(0, glow),
		falloff: Math.max(0.05, falloff),
		thickness: Math.max(0.05, thickness),
		brightness: Math.max(0, brightness),
		opacity: clamp(opacity, 0, 1),
		depth: clamp(depth, 0, 1),
		pulses: Math.max(0, pulses),
		mirror,
		shimmer,
		fade: clamp(fade, 0, 1),
		grain: Math.max(0, grain),
		intro,
		mouseInteraction,
		mouseStrength: clamp(mouseStrength, 0, 1),
		pulseOnClick,
		paused,
		dpr: Math.max(0.5, dpr)
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			powerPreference: 'high-performance'
		});
		const shader = gl && link(gl);
		if (!gl || !shader) return; // no WebGL2: leave the box empty
		const { program, uniforms: u } = shader;
		const vao = gl.createVertexArray();
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');

		// any CSS colour through a 2D context; null when fully transparent
		const probe = document.createElement('canvas').getContext('2d');
		const parsed = new Map<string, number[] | null>();
		const rgb = (value: string) => {
			if (parsed.has(value)) return parsed.get(value)!;
			let channels: number[] | null = [1, 1, 1];
			if (value === 'transparent') channels = null;
			else if (probe) {
				probe.fillStyle = '#000000';
				probe.fillStyle = value;
				const text = String(probe.fillStyle);
				const parts = text.startsWith('#')
					? [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16))
					: (text.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255]);
				channels = parts[3] === 0 ? null : parts.slice(0, 3).map((c) => c / 255);
			}
			parsed.set(value, channels);
			return channels;
		};

		const colorData = new Float32Array(MAX_COLORS * 3);
		const surgeData = new Float32Array(MAX_SURGES * 4);
		const focus = new Float32Array(MAX_THREADS);
		const pointer = { x: 0.5, y: 0.5, inside: false };
		let surges: { x: number; direction: number; at: number }[] = [];
		let width = 1;
		let height = 1;
		let phase = 0;
		let clock = 0;
		let last = 0;
		let frame = 0;
		let onScreen = false;
		let introAt = -1;
		let presence = 0;
		let settle = 0;
		let target = -1;
		// frames rendered with nothing changing; the loop stops drawing after a few
		let quiet = 0;
		let seen: typeof settings | null = null;

		const resize = () => {
			const ratio = Math.min(devicePixelRatio || 1, settings.dpr);
			const w = Math.max(1, Math.round(container.clientWidth * ratio));
			const h = Math.max(1, Math.round(container.clientHeight * ratio));
			if (w === width && h === height) return;
			quiet = 0;
			canvas.width = width = w;
			canvas.height = height = h;
		};

		/** Eases the focus toward the thread under the cursor; true while anything still moves. */
		const updateFocus = (s: typeof settings, dt: number, still: boolean) => {
			const wanted = s.mouseInteraction && pointer.inside;
			let best = -1;
			if (wanted) {
				const [cx, cy] = toThreadSpace(pointer.x, pointer.y, width / Math.max(height, 1), s.angle);
				let nearest = Infinity;
				for (let index = 0; index < s.count; index++) {
					const distance = Math.abs(threadY(s, cx, index, phase, still ? 0 : clock) - cy);
					// the focused thread holds on a little longer so focus does not flicker between two
					const reach = index === target ? 0.11 : 0.085;
					if (distance < reach && distance < nearest) [best, nearest] = [index, distance];
				}
			}
			target = best;
			const ease = 1 - Math.exp(-dt / 0.22);
			let strongest = 0;
			for (let index = 0; index < MAX_THREADS; index++) {
				focus[index] += ((index === target ? 1 : 0) - focus[index]) * ease;
				strongest = Math.max(strongest, focus[index]);
			}
			presence += ((wanted ? 1 : 0) - presence) * (1 - Math.exp(-dt / 0.3));
			settle += (s.mouseStrength * 0.65 * strongest * presence - settle) * (1 - Math.exp(-dt / 0.3));
			return strongest > 0.002 || presence > 0.002 || settle > 0.002;
		};

		const render = (s: typeof settings, still: boolean) => {
			const introClock = introAt < 0 ? 0 : clock - introAt;
			const introRunning = s.intro && !still && introClock < introLength(s.count);
			const paper = rgb(s.backgroundColor);
			const core = rgb(s.coreColor) ?? [1, 1, 1];
			gl.viewport(0, 0, width, height);
			gl.useProgram(program);
			gl.uniform2f(u.uResolution, width, height);
			gl.uniform1f(u.uPhase, phase);
			gl.uniform1f(u.uClock, still ? 0 : clock);
			gl.uniform1i(u.uCount, s.count);
			gl.uniform1f(u.uFrequency, s.frequency);
			gl.uniform1f(u.uSpread, s.spread);
			gl.uniform1f(u.uTaper, s.taper);
			gl.uniform1f(u.uPosition, s.position);
			gl.uniform1f(u.uPinch, s.pinch);
			gl.uniform1f(u.uNodes, s.nodes);
			gl.uniform2f(u.uAngle, Math.cos(s.angle), Math.sin(s.angle));
			// keep the total light about the same as threads are added
			gl.uniform1f(u.uGlow, s.glow * Math.sqrt(6 / Math.max(s.count, 6)));
			gl.uniform1f(u.uFalloff, s.falloff);
			gl.uniform1f(u.uThickness, s.thickness);
			gl.uniform1f(u.uBrightness, s.brightness);
			gl.uniform1f(u.uOpacity, s.opacity);
			gl.uniform1f(u.uMirror, s.mirror ? 1 : 0);
			gl.uniform1f(u.uShimmer, s.shimmer && !still ? 1 : 0);
			gl.uniform1f(u.uDepth, s.depth);
			gl.uniform1f(u.uPulses, s.pulses);
			gl.uniform1f(u.uFade, s.fade);
			gl.uniform1f(u.uGrain, s.grain);
			colorData.fill(0);
			s.colors.forEach((value, index) => colorData.set(rgb(value) ?? [1, 1, 1], index * 3));
			gl.uniform3fv(u.uColors, colorData);
			gl.uniform1i(u.uColorCount, s.colors.length);
			gl.uniform3fv(u.uCore, core);
			gl.uniform3fv(u.uBackground, paper ?? [0, 0, 0]);
			gl.uniform1f(u.uOpaque, paper ? 1 : 0);
			gl.uniform1f(u.uLight, s.lightMode ? 1 : 0);
			gl.uniform4f(u.uIntro, introClock, staggerFor(s.count), STROKE_SECONDS, introRunning ? 1 : 0);
			gl.uniform1fv(u.uFocus, focus);
			gl.uniform2f(u.uFocusState, presence * (0.4 + 0.6 * s.mouseStrength), settle);
			surgeData.fill(0);
			surges.forEach((surge, index) =>
				surgeData.set([surge.x, clock - surge.at, surge.direction, 1], index * 4)
			);
			gl.uniform4fv(u.uSurges, surgeData);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.bindVertexArray(vao);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			frame = requestAnimationFrame(tick);
			if (!onScreen || document.hidden) {
				last = now;
				return;
			}
			const s = settings;
			const dt = last ? Math.min((now - last) / 1000, 0.1) : 1 / 60;
			last = now;
			// with reduced motion the weave holds still; focus and clicks still respond
			const still = reduced.matches;
			clock += dt;
			if (introAt < 0) introAt = clock;
			if (!s.paused && !still) phase += dt * s.speed;
			const focusing = updateFocus(s, dt, still);
			surges = surges.filter((surge) => clock - surge.at < SURGE_SECONDS + (s.count - 1) * SURGE_STAGGER);

			const transient =
				surges.length > 0 || (s.intro && !still && clock - introAt < introLength(s.count)) || focusing;
			quiet = seen !== s || transient || !(s.paused || still) ? 0 : quiet + 1;
			seen = s;
			if (quiet > 3) return;
			resize();
			render(s, still);
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			return {
				x: (event.clientX - rect.left) / Math.max(rect.width, 1),
				y: (event.clientY - rect.top) / Math.max(rect.height, 1),
				inside:
					event.clientX >= rect.left &&
					event.clientX <= rect.right &&
					event.clientY >= rect.top &&
					event.clientY <= rect.bottom
			};
		};

		// listen on the window so content laid over the threads still steers them
		const onMove = (event: PointerEvent) => {
			const point = locate(event);
			pointer.inside = point.inside;
			if (point.inside) Object.assign(pointer, point);
		};
		const onLeave = () => (pointer.inside = false);
		const onDown = (event: PointerEvent) => {
			const s = settings;
			if (!s.pulseOnClick || event.button !== 0 || reduced.matches) return;
			// clicks on controls laid over the threads stay theirs
			if (
				event.target instanceof Element &&
				event.target.closest('a, button, input, textarea, select, label, [role="button"]')
			)
				return;
			const point = locate(event);
			if (!point.inside) return;
			const [x] = toThreadSpace(point.x, point.y, width / Math.max(height, 1), s.angle);
			// light travels toward the pinch from whichever side was clicked
			surges.push({ x, direction: x <= s.pinch ? 1 : -1, at: clock });
			if (surges.length > MAX_SURGES) surges.shift();
		};

		const visibility = new IntersectionObserver((entries) => {
			onScreen = entries.some((entry) => entry.isIntersecting);
		});
		visibility.observe(container);
		const sizes = new ResizeObserver(() => (quiet = 0));
		sizes.observe(container);
		resize();
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown);
		document.documentElement.addEventListener('pointerleave', onLeave);
		frame = requestAnimationFrame(tick);

		return () => {
			cancelAnimationFrame(frame);
			visibility.disconnect();
			sizes.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div bind:this={container} class={['web-threads', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.web-threads {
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
