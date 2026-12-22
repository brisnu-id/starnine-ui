<script module lang="ts">
	export type GradientWavesQuality = 'low' | 'medium' | 'high';

	type Rgb = [number, number, number];
	type Swell = { x: number; y: number; at: number };
	type View = { zoom: number; tilt: number; height: number };

	const MAX_SWELLS = 4;
	const SWELL_SECONDS = 3.2;
	const SWELL_GAIN = 2.8;
	const SWELL_WIDTH = 8;
	const INTRO_SECONDS = 2.6;
	const CAMERA_HEIGHT = 30;
	// ray-marching steps per pixel
	const steps: Record<GradientWavesQuality, number> = { low: 56, medium: 84, high: 120 };

	const vertexShader = /* glsl */ `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() { gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0); }`;

	const fragmentShader = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform float uClock;
uniform float uAmplitude;
uniform float uWaveScale;
uniform float uWaveRatio;
uniform float uSwell;
uniform float uTurbulence;
uniform float uHeight;
uniform float uTilt;
uniform float uZoom;
uniform vec2 uLook;
uniform float uFogDepth;
uniform float uBrightness;
uniform float uOpacity;
uniform float uGrain;
uniform vec3 uHorizon;
uniform vec3 uWave;
uniform vec3 uCrest;
uniform vec3 uBackground;
uniform float uOpaque;
uniform float uLight;
uniform vec3 uSun;
uniform float uRelief;
uniform float uSheen;
uniform float uSteps;
uniform float uStride;
uniform vec3 uIntro;
uniform vec3 uSwells[${MAX_SWELLS}];
uniform float uSwellWidth;
out vec4 outColor;

const float FAR = 4000.0;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// returns height and its slope along x and y
vec3 surface(vec2 xy) {
  vec2 freq = vec2(uWaveScale / 7.0, (uWaveScale * uWaveRatio) / 3.0);
  vec4 tc = vec4(uTime / 0.130, uTime / 0.810, uTime / 0.200, uTime / 0.710);
  float a = xy.x + tc.x;
  float swellPhase = (xy.y + a) / 20.0 + tc.y;
  float bend = uSwell * cos(swellPhase) / 20.0;
  float mx = a + uSwell * sin(swellPhase);
  float crossPhase = xy.x / 23.0 + tc.w;
  float my = xy.y - tc.z + uTurbulence * cos(crossPhase);
  float twist = -uTurbulence * sin(crossPhase) / 23.0;
  float cx = cos(mx * freq.x);
  float cy = cos(my * freq.y);
  float rise = 1.0;
  if (uIntro.z > 0.0) rise = mix(1.0, smoothstep(uIntro.y * 0.45, uIntro.y * 1.6, xy.x), uIntro.z);
  float amp = uAmplitude * rise;
  float h = (sin(mx * freq.x) + sin(my * freq.y)) * amp + uHeight;
  float dx = amp * (freq.x * cx * (1.0 + bend) + freq.y * cy * twist);
  float dy = amp * (freq.x * cx * bend + freq.y * cy);
  for (int k = 0; k < ${MAX_SWELLS}; k++) {
    vec3 sw = uSwells[k];
    if (sw.z <= 0.0) continue;
    float u = (xy.x - sw.x) / uSwellWidth;
    float v = (xy.y - sw.y) / (uSwellWidth * 3.5);
    float bump = sw.z * exp(-u * u - v * v);
    h += bump;
    dx += bump * (-2.0 * u / uSwellWidth);
    dy += bump * (-2.0 * v / (uSwellWidth * 3.5));
  }
  return vec3(h, dx, dy);
}

float march(vec3 origin, vec3 dir) {
  float dist = 0.0;
  for (int i = 0; i < 128; i++) {
    if (float(i) >= uSteps) break;
    float gap = origin.z + dist * dir.z - surface(origin.xy + dist * dir.xy).x;
    if (abs(gap) < 0.002 * dist + 0.01) break;
    dist += uStride * gap;
    if (!(abs(dist) < FAR)) return FAR;
  }
  return dist;
}

void main() {
  float c;
  float s;
  float vfov = (3.14159 / 2.3) / max(uZoom, 0.05);
  vec3 cam = vec3(0.0, 0.0, ${CAMERA_HEIGHT.toFixed(1)});
  vec2 uv = gl_FragCoord.xy / uResolution - 0.5;
  uv.x *= uResolution.x / uResolution.y;
  uv.y *= -1.0;

  vec3 dir = vec3(0.0, 0.0, -1.0);
  float ulen = length(uv);
  float xrot = vfov * ulen;
  c = cos(xrot);
  s = sin(xrot);
  dir = mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c) * dir;
  vec2 nuv = ulen > 1e-5 ? uv / ulen : vec2(1.0, 0.0);
  dir = mat3(nuv.x, -nuv.y, 0.0, nuv.y, nuv.x, 0.0, 0.0, 0.0, 1.0) * dir;
  c = cos(uTilt + uLook.y);
  s = sin(uTilt + uLook.y);
  dir = mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c) * dir;
  c = cos(uLook.x);
  s = sin(uLook.x);
  dir = mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0) * dir;

  float dist = march(cam, dir);
  vec3 pos = cam + dist * dir;
  vec3 field = surface(pos.xy);
  vec3 view = -dir;

  float crest = clamp((field.x - uHeight) / max(2.0 * uAmplitude, 0.001) * 0.5 + 0.5, 0.0, 1.0);
  vec3 body = mix(uWave, uCrest, smoothstep(0.45, 1.0, crest) * 0.5);
  vec3 normal = normalize(vec3(-field.yz * (1.0 + 1.5 * uRelief), 1.0));
  float diffuse = clamp(dot(normal, uSun) * 0.5 + 0.5, 0.0, 1.0);
  float lightness = mix(1.0, diffuse * diffuse * (3.0 - 2.0 * diffuse), uRelief);
  float sheen = pow(clamp(dot(normal, normalize(uSun + view)), 0.0, 1.0), 14.0) * uSheen * (0.4 + 0.6 * uRelief);
  float rim = pow(1.0 - clamp(dot(normal, view), 0.0, 1.0), 3.0);

  vec3 col;
  float alpha;
  float haze = 1.0 - exp(-dist / (uFogDepth * 5.0));
  float fade = 1.0 - smoothstep(0.35, 1.0, haze);
  if (uLight < 0.5) {
    vec3 lit = mix(uHorizon * 0.18, body, lightness) + uCrest * sheen;
    lit = mix(lit, uHorizon, rim * 0.15 * uRelief);
    col = mix(lit, uHorizon, smoothstep(0.0, 1.0, haze)) * 0.85 * uBrightness;
    alpha = fade;
  } else {
    vec3 hue = mix(uHorizon, body, 0.35 + 0.65 * lightness);
    float density = mix(0.16, 0.9, 1.0 - lightness);
    density *= 1.0 - clamp(sheen, 0.0, 1.0) * 0.85;
    density *= 1.0 - 0.5 * smoothstep(0.0, 1.0, haze);
    col = hue;
    alpha = fade * clamp(density * uBrightness, 0.0, 1.0);
  }

  float reveal = uIntro.x;
  col = clamp(col, 0.0, 1.0);
  float grain = (hash(gl_FragCoord.xy + fract(uClock) * 64.0) - 0.5) * uGrain;
  alpha = clamp(alpha * (1.0 + grain), 0.0, 1.0) * reveal * uOpacity;
  if (uOpaque > 0.5) {
    outColor = vec4(mix(uBackground, col, alpha), 1.0);
  } else {
    outColor = vec4(col * alpha, alpha);
  }
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

	let probe: CanvasRenderingContext2D | null = null;

	/** Any CSS colour, read through a 2d canvas; `null` for transparent. */
	function parseColor(value: string, fallback: Rgb | null): Rgb | null {
		if (value === 'transparent') return null;
		if (typeof document === 'undefined') return fallback; // the derived colours may be evaluated on the server
		probe ??= document.createElement('canvas').getContext('2d');
		if (!probe) return fallback;
		probe.fillStyle = '#000000';
		probe.fillStyle = value;
		const text = String(probe.fillStyle);
		if (text.startsWith('#')) {
			const hex = parseInt(text.slice(1), 16);
			return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
		}
		const match = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(text);
		if (!match) return fallback;
		if (match[4] !== undefined && Number(match[4]) === 0) return null;
		return [Number(match[1]) / 255, Number(match[2]) / 255, Number(match[3]) / 255];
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

	function createProgram(gl: WebGL2RenderingContext) {
		const vertex = shaderOf(gl, gl.VERTEX_SHADER, vertexShader);
		const fragment = shaderOf(gl, gl.FRAGMENT_SHADER, fragmentShader);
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
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info)
				uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}

	/** Direction of the camera ray through `point` (0 to 1 in the box), the way the shader builds it. */
	function rayAt(point: [number, number], aspect: number, view: View, look: number[]) {
		const uvx = (point[0] - 0.5) * aspect;
		const uvy = point[1] - 0.5;
		const vfov = Math.PI / 2.3 / Math.max(view.zoom, 0.05);
		const length = Math.hypot(uvx, uvy);
		const turn = vfov * length;
		let dir = [0, -Math.sin(turn), -Math.cos(turn)];
		const nx = length > 1e-5 ? uvx / length : 1;
		const ny = length > 1e-5 ? uvy / length : 0;
		dir = [nx * dir[0] + ny * dir[1], -ny * dir[0] + nx * dir[1], dir[2]];
		const pitch = view.tilt + look[1];
		const cp = Math.cos(pitch);
		const sp = Math.sin(pitch);
		dir = [cp * dir[0] - sp * dir[2], dir[1], sp * dir[0] + cp * dir[2]];
		const cy = Math.cos(look[0]);
		const sy = Math.sin(look[0]);
		return [cy * dir[0] - sy * dir[1], sy * dir[0] + cy * dir[1], dir[2]];
	}

	/** Where that ray meets the mean water level, or `null` above the horizon. */
	function groundAt(point: [number, number], aspect: number, view: View, look: number[]) {
		const dir = rayAt(point, aspect, view, look);
		if (dir[2] > -0.02) return null;
		const travel = (CAMERA_HEIGHT - view.height) / -dir[2];
		return [dir[0] * travel, dir[1] * travel] as [number, number];
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Fog colour at the horizon; any CSS colour. */
		horizonColor?: string;
		/** Body colour of the waves. */
		waveColor?: string;
		/** Colour of the crests and highlights. */
		crestColor?: string;
		/** Paint behind the waves; `transparent` lets the page show through. */
		backgroundColor?: string;
		/** Print the waves as soft coloured ink so they read on a light page. */
		lightMode?: boolean;
		speed?: number;
		amplitude?: number;
		waveScale?: number;
		waveRatio?: number;
		/** How strongly the long swell bends the waves. */
		swell?: number;
		/** How strongly the cross waves ripple the surface. */
		turbulence?: number;
		/** Camera pitch, in degrees; higher looks closer to the horizon. */
		tilt?: number;
		zoom?: number;
		/** Mean water level seen from the camera. */
		height?: number;
		fogDepth?: number;
		/** How much the waves are shaded by their slope, 0 to 1. */
		relief?: number;
		/** Direction of the light, in degrees. */
		lightAngle?: number;
		sheen?: number;
		brightness?: number;
		opacity?: number;
		/** Film grain, 0 to 1. */
		grain?: number;
		/** Ray-marching steps per pixel. */
		quality?: GradientWavesQuality;
		/** Fade the waves in from the left on mount. */
		intro?: boolean;
		/** The light and the view follow the pointer. */
		mouseInteraction?: boolean;
		/** How far the view leans towards the pointer. */
		parallaxStrength?: number;
		/** How far the light swings with the pointer, 0 to 1. */
		mouseStrength?: number;
		/** A click raises a swell under the pointer. */
		swellOnClick?: boolean;
		/** Hold the waves still. */
		paused?: boolean;
		/** Highest pixel ratio the canvas renders at. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		horizonColor = '#19b378',
		waveColor = '#a3eccb',
		crestColor = '#e9fbf3',
		backgroundColor = 'transparent',
		lightMode = false,
		speed = 0.4,
		amplitude = 2.5,
		waveScale = 0.6,
		waveRatio = 0.9,
		swell = 35,
		turbulence = 20,
		tilt = 64,
		zoom = 1,
		height = 5.5,
		fogDepth = 15,
		relief = 1,
		lightAngle = 120,
		sheen = 0,
		brightness = 1,
		opacity = 1,
		grain = 0.2,
		quality = 'medium',
		intro = true,
		mouseInteraction = true,
		parallaxStrength = 0.5,
		mouseStrength = 0.6,
		swellOnClick = true,
		paused = false,
		dpr = 2,
		class: className,
		style,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// bumped when the browser hands the GL context back after losing it
	let restores = $state(0);
	let refresh: (() => void) | undefined;

	const look = $derived({
		horizon: parseColor(horizonColor, [0.1, 0.7, 0.47]) ?? [0.1, 0.7, 0.47],
		wave: parseColor(waveColor, [0.64, 0.93, 0.8]) ?? [0.64, 0.93, 0.8],
		crest: parseColor(crestColor, [1, 1, 1]) ?? [1, 1, 1],
		paper: parseColor(backgroundColor, null),
		lightMode,
		speed,
		amplitude: Math.max(0, amplitude),
		waveScale: Math.max(0.01, waveScale),
		waveRatio: Math.max(0.01, waveRatio),
		swell,
		turbulence,
		tilt: (clamp(tilt, 10, 85) * Math.PI) / 180,
		zoom: Math.max(0.05, zoom),
		height,
		fogDepth: Math.max(0.5, fogDepth),
		relief: clamp(relief, 0, 1),
		lightAngle: (lightAngle * Math.PI) / 180,
		sheen: Math.max(0, sheen),
		brightness: Math.max(0, brightness),
		opacity: clamp(opacity, 0, 1),
		grain: Math.max(0, grain),
		steps: steps[quality] ?? steps.medium,
		mouseInteraction,
		parallaxStrength: Math.max(0, parallaxStrength),
		mouseStrength: clamp(mouseStrength, 0, 1),
		swellOnClick,
		paused,
		dpr: Math.max(0.5, dpr)
	});

	$effect(() => {
		void restores;
		return untrack(start);
	});

	// every prop is read live; a change just schedules another frame
	$effect(() => {
		void look;
		refresh?.();
	});

	function start() {
		const surface = canvas; // bind:this clears `canvas` when the component goes
		const gl = surface.getContext('webgl2', {
			alpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			premultipliedAlpha: true,
			powerPreference: 'high-performance'
		});
		const shader = gl && createProgram(gl);
		if (!gl || !shader) return; // no WebGL2: leave the box empty
		const { program, uniforms: u } = shader;
		gl.useProgram(program);

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const vao = gl.createVertexArray();
		const swellData = new Float32Array(MAX_SWELLS * 3);
		const box = { width: 1, height: 1, cssWidth: 0, cssHeight: 0 };
		const pointer = { x: 0.5, y: 0.5, inside: false };
		const sway = [0, 0]; // eased view offset
		const steer = [0, 0]; // eased light offset
		let swells: Swell[] = [];
		let time = 0;
		let clock = 0;
		let last = 0;
		let frame = 0;
		let introAt = -1;
		let inView = false;
		let lost = false;

		const one = (name: string, value: number) => gl.uniform1f(u[name], value);

		const fit = () => {
			const ratio = Math.min(devicePixelRatio || 1, look.dpr);
			const width = Math.max(1, Math.round(box.cssWidth * ratio));
			const height = Math.max(1, Math.round(box.cssHeight * ratio));
			if (width === box.width && height === box.height) return;
			box.width = surface.width = width;
			box.height = surface.height = height;
		};

		const introProgress = () =>
			intro && !still && introAt >= 0 ? clamp((clock - introAt) / INTRO_SECONDS, 0, 1) : 1;

		const render = () => {
			const s = look;
			gl.viewport(0, 0, box.width, box.height);
			gl.uniform2f(u.uResolution, box.width, box.height);
			one('uTime', time);
			one('uClock', clock);
			one('uAmplitude', s.amplitude);
			one('uWaveScale', s.waveScale);
			one('uWaveRatio', s.waveRatio);
			one('uSwell', s.swell);
			one('uTurbulence', s.turbulence);
			one('uHeight', s.height);
			one('uTilt', s.tilt);
			one('uZoom', s.zoom);
			gl.uniform2f(u.uLook, sway[0], sway[1]);
			one('uFogDepth', s.fogDepth);
			one('uBrightness', s.brightness);
			one('uOpacity', s.opacity);
			one('uGrain', s.grain);
			gl.uniform3fv(u.uHorizon, s.horizon);
			gl.uniform3fv(u.uWave, s.wave);
			gl.uniform3fv(u.uCrest, s.crest);
			gl.uniform3fv(u.uBackground, s.paper ?? [0, 0, 0]);
			one('uOpaque', s.paper ? 1 : 0);
			one('uLight', s.lightMode ? 1 : 0);
			// the light swings with the pointer
			const heading = s.lightAngle + steer[0] * s.mouseStrength * 2;
			const altitude = 0.52 - steer[1] * s.mouseStrength * 0.7;
			gl.uniform3f(
				u.uSun,
				Math.cos(altitude) * Math.cos(heading),
				Math.cos(altitude) * Math.sin(heading),
				Math.sin(altitude)
			);
			one('uRelief', s.relief);
			one('uSheen', s.sheen);
			one('uSteps', s.steps);

			const slope =
				s.amplitude *
				((s.waveScale / 7) * (1 + Math.abs(s.swell) / 20) +
					((s.waveScale * s.waveRatio) / 3) * (1 + Math.abs(s.turbulence) / 23));
			const progress = introProgress();
			const shown = Math.min(1, progress / 0.22);
			const crestLine = 160 * Math.pow(3 / 160, easeInOut(Math.max(0, (progress - 0.1) / 0.9)));
			const settle = clamp((progress - 0.75) / 0.25, 0, 1);
			gl.uniform3f(
				u.uIntro,
				shown * shown * (3 - 2 * shown),
				crestLine,
				1 - settle * settle * (3 - 2 * settle)
			);

			swellData.fill(0);
			let swellPeak = 0;
			swells.forEach((item, i) => {
				const age = clock - item.at;
				const envelope = (1 - Math.exp(-age / 0.25)) * Math.pow(1 - age / SWELL_SECONDS, 1.6);
				const lift = s.amplitude * SWELL_GAIN * envelope;
				swellData.set([item.x - age * 12, item.y, lift], i * 3);
				swellPeak = Math.max(swellPeak, lift);
			});
			gl.uniform3fv(u.uSwells, swellData);
			one('uSwellWidth', SWELL_WIDTH);
			// a steeper surface needs shorter ray-marching strides
			one('uStride', 0.9 / Math.max(1, (slope + (swellPeak * 0.86) / SWELL_WIDTH) / 1.5));
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.bindVertexArray(vao);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const draw = (now: number) => {
			frame = 0;
			if (!inView || document.hidden || lost) return;
			const s = look;
			const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
			last = now;
			clock += dt;
			if (introAt < 0) introAt = clock;
			if (!s.paused && !still) time += dt * s.speed;

			const steering = s.mouseInteraction && pointer.inside && !still;
			const target = steering ? pointer : { x: 0.5, y: 0.5 };
			const swayEase = 1 - Math.exp(-dt / 0.45);
			const goalX = (target.x - 0.5) * s.parallaxStrength * 0.35;
			const goalY = (target.y - 0.5) * s.parallaxStrength * 0.18;
			sway[0] += (goalX - sway[0]) * swayEase;
			sway[1] += (goalY - sway[1]) * swayEase;
			const steerEase = 1 - Math.exp(-dt / 0.6);
			const steerX = steering ? pointer.x - 0.5 : 0;
			const steerY = steering ? 0.5 - pointer.y : 0;
			steer[0] += (steerX - steer[0]) * steerEase;
			steer[1] += (steerY - steer[1]) * steerEase;
			swells = swells.filter((item) => clock - item.at < SWELL_SECONDS);

			fit();
			render();

			const settling =
				Math.abs(goalX - sway[0]) + Math.abs(goalY - sway[1]) > 0.0002 ||
				Math.abs(steerX - steer[0]) + Math.abs(steerY - steer[1]) > 0.0005 ||
				swells.length > 0 ||
				introProgress() < 1;
			if ((!s.paused && !still) || settling) frame = requestAnimationFrame(draw);
			else last = 0;
		};

		// frames only run while something moves, the box is on screen and the tab is shown
		const schedule = () => {
			if (frame || lost || !inView || document.hidden) return;
			last = 0;
			frame = requestAnimationFrame(draw);
		};
		refresh = schedule;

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
		const onMove = (event: PointerEvent) => {
			const spot = locate(event);
			const was = pointer.inside;
			pointer.inside = spot.inside;
			if (spot.inside) Object.assign(pointer, { x: spot.x, y: spot.y });
			if ((spot.inside || was) && look.mouseInteraction) schedule();
		};
		const onLeave = () => {
			pointer.inside = false;
			schedule();
		};
		const onDown = (event: PointerEvent) => {
			if (!look.swellOnClick || event.button !== 0 || still) return;
			const control = 'a, button, input, textarea, select, label, [role="button"]';
			if (event.target instanceof Element && event.target.closest(control)) return;
			const spot = locate(event);
			if (!spot.inside) return;
			const view = { zoom: look.zoom, tilt: look.tilt, height: look.height };
			const ground = groundAt([spot.x, spot.y], box.width / Math.max(box.height, 1), view, sway);
			if (!ground) return;
			swells.push({ x: ground[0], y: ground[1], at: clock });
			if (swells.length > MAX_SWELLS) swells.shift();
			schedule();
		};
		// the light follows the pointer over the whole page, not only over the box
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerdown', onDown);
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

		const viewer = new IntersectionObserver((entries) => {
			inView = entries.some((entry) => entry.isIntersecting);
			schedule();
		});
		viewer.observe(container);
		const resizer = new ResizeObserver(() => {
			box.cssWidth = container.clientWidth;
			box.cssHeight = container.clientHeight;
			schedule();
		});
		resizer.observe(container);
		document.addEventListener('visibilitychange', schedule);

		return () => {
			cancelAnimationFrame(frame);
			refresh = undefined;
			document.removeEventListener('visibilitychange', schedule);
			viewer.disconnect();
			resizer.disconnect();
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onDown);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			surface.removeEventListener('webglcontextlost', onLost);
			surface.removeEventListener('webglcontextrestored', onRestored);
			if (!gl.isContextLost()) {
				gl.deleteProgram(program);
				gl.deleteVertexArray(vao);
			}
			// a restored context reuses this canvas; only a removed canvas gives it up
			setTimeout(() => surface.isConnected || gl.getExtension('WEBGL_lose_context')?.loseContext());
		};
	}
</script>

<div bind:this={container} class={['gradient-waves', className]} {style} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.gradient-waves {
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
