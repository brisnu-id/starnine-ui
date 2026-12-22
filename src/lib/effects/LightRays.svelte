<script module lang="ts">
	export type RaysOrigin =
		| 'top-center'
		| 'top-left'
		| 'top-right'
		| 'right'
		| 'left'
		| 'bottom-center'
		| 'bottom-right'
		| 'bottom-left';

	type Origin = { anchor: [number, number]; dir: [number, number] };
	type Rgb = [number, number, number];
	type Pulse = { age: number };

	const MAX_PULSES = 4;
	const PIXEL_BUDGET = 2.4e6;

	// the source sits just outside the box so the beam enters it already spread out
	const origins: Record<RaysOrigin, Origin> = {
		'top-left': { anchor: [0, -0.2], dir: [0, 1] },
		'top-center': { anchor: [0.5, -0.2], dir: [0, 1] },
		'top-right': { anchor: [1, -0.2], dir: [0, 1] },
		left: { anchor: [-0.2, 0.5], dir: [1, 0] },
		right: { anchor: [1.2, 0.5], dir: [-1, 0] },
		'bottom-left': { anchor: [0, 1.2], dir: [0, -1] },
		'bottom-center': { anchor: [0.5, 1.2], dir: [0, -1] },
		'bottom-right': { anchor: [1, 1.2], dir: [0, -1] }
	};

	const vertexShader = /* glsl */ `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() { gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0); }`;

	const fragmentShader = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uScale;
uniform float uTime;
uniform vec2 uSource;
uniform vec2 uAim;
uniform float uReach;
uniform vec3 uColor;
uniform float uSpread;
uniform float uLength;
uniform float uFade;
uniform float uSaturation;
uniform float uPulsating;
uniform float uNoise;
uniform float uDistortion;
uniform float uDensity;
uniform float uSharpness;
uniform float uGlow;
uniform float uHaze;
uniform float uAtmosphere;
uniform float uIntensity;
uniform vec4 uShadow;
uniform vec4 uPulses[${MAX_PULSES}];
uniform vec2 uIntro;
uniform float uLight;
uniform float uOpacity;
out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x), w.y);
}

// sharpens a shaft towards a hard edge, anti-aliased by its own screen-space width
float shape(float strength, float width) {
  float edge = max(mix(0.5, 0.08, uSharpness), width);
  return mix(strength, smoothstep(0.62 - edge, 0.62 + edge, strength), uSharpness);
}

void main() {
  vec2 coord = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) / uScale;
  vec2 delta = coord - uSource;
  float distance = length(delta);
  vec2 dir = delta / max(distance, 1e-4);
  float cosAngle = dot(dir, uAim);
  float angle = cosAngle + uDistortion * sin(uTime * 2.0 + distance * 0.02) * 0.2;
  float slope = fwidth(angle);
  float depth = distance / uReach;

  float source = exp(-depth * depth * 9.0) * 0.9 + exp(-depth * 3.2) * 0.25;
  float glowLight = uGlow * source * smoothstep(-0.2, 0.6, cosAngle);
  float spread = pow(max(angle, 0.0), 1.0 / uSpread);
  float lengthFalloff = clamp(1.0 - distance / (uReach * uLength), 0.0, 1.0);
  float fadeFalloff = clamp(1.0 - distance / (uReach * uFade), 0.5, 1.0);
  float envelope = spread * lengthFalloff * fadeFalloff;
  float reveal = uIntensity * uIntro.y * (1.0 - smoothstep(uIntro.x - 0.35, uIntro.x, depth));
  if ((envelope * 1.6 + glowLight) * reveal < 0.0015) {
    fragColor = vec4(0.0);
    return;
  }

  float phaseA = angle * 36.2214 * uDensity + uTime * 1.5;
  float phaseB = -angle * 21.11349 * uDensity + uTime * 1.5;
  float phaseC = angle * 22.3991 * uDensity + uTime * 1.1;
  float phaseD = -angle * 18.0234 * uDensity + uTime * 1.1;
  float strengthA = clamp(0.75 + 0.15 * sin(phaseA) + 0.2 * cos(phaseB), 0.0, 1.0);
  float strengthB = clamp(0.75 + 0.15 * sin(phaseC) + 0.2 * cos(phaseD), 0.0, 1.0);
  float widthA = abs(0.15 * 36.2214 * cos(phaseA) + 0.2 * 21.11349 * sin(phaseB)) * uDensity * slope;
  float widthB = abs(0.15 * 22.3991 * cos(phaseC) + 0.2 * 18.0234 * sin(phaseD)) * uDensity * slope;
  float pulseA = uPulsating > 0.5 ? 0.8 + 0.2 * sin(uTime * 4.5) : 1.0;
  float pulseB = uPulsating > 0.5 ? 0.8 + 0.2 * sin(uTime * 3.3) : 1.0;
  float rayLight = envelope * (0.5 * shape(strengthA, widthA) * pulseA + 0.4 * shape(strengthB, widthB) * pulseB);

  if (uHaze > 0.0) {
    float around = atan(uAim.x * dir.y - uAim.y * dir.x, cosAngle);
    vec2 drift = vec2(around * 2.2 + uTime * 0.035, depth * 2.6 - uTime * 0.11);
    float fog = 0.65 * valueNoise(drift * vec2(3.0, 1.0)) + 0.35 * valueNoise(drift * vec2(7.0, 2.3) + 4.1);
    rayLight *= mix(1.0, 0.25 + 1.2 * fog, uHaze);
  }

  // the pointer blocks the light and throws a shadow down the shafts behind it
  if (uShadow.z > 0.0) {
    vec2 toCursor = uShadow.xy - uSource;
    float cursorDistance = length(toCursor);
    float along = dot(delta, toCursor) / max(cursorDistance * cursorDistance, 1e-4);
    float side = abs(delta.x * toCursor.y - delta.y * toCursor.x) / max(cursorDistance, 1e-4);
    float trail = max(along - 1.0, 0.0);
    float width = uShadow.w * along + 0.22 * trail * cursorDistance;
    float behind = smoothstep(0.97, 1.25, along) * exp(-trail * 1.1);
    float shade = (1.0 - smoothstep(width * 0.3, width * 1.6, side)) * behind;
    rayLight *= 1.0 - uShadow.z * 0.62 * shade;
  }

  // click waves travelling along the beam
  float boost = 0.0;
  for (int i = 0; i < ${MAX_PULSES}; i++) {
    vec4 wave = uPulses[i];
    if (wave.z <= 0.0) continue;
    float x = (depth - wave.x) / wave.y;
    boost += wave.z * exp(-x * x);
  }
  float light = (rayLight * (1.0 + boost) + glowLight) * reveal;

  if (uNoise > 0.0) {
    float n = fract(sin(dot(coord * 0.02 + uTime * 0.1, vec2(12.9898, 78.233))) * 43758.5453123);
    light *= 1.0 - uNoise + uNoise * n;
  }

  float near = clamp(1.2 - distance / (uResolution.y / uScale), 0.0, 1.0);
  vec3 tint = mix(vec3(0.9), vec3(0.1, 0.3, 0.5) + near * vec3(0.8, 0.6, 0.5), uAtmosphere);
  float gray = dot(tint, vec3(0.299, 0.587, 0.114));
  vec3 hue = max(mix(vec3(gray), tint, uSaturation), 0.0) * uColor;

  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  if (uLight > 0.5) {
    vec3 color = hue * light;
    float energy = max(color.r, max(color.g, color.b));
    vec3 tone = clamp(1.0 - (1.0 - hue / max(max(hue.r, max(hue.g, hue.b)), 1e-4)) * 1.8, 0.0, 1.0);
    float warm = clamp((min(tone.r, tone.g) - tone.b) * 2.0, 0.0, 1.0);
    vec3 ink = tone * (mix(0.66, 0.94, warm) - 0.1 * smoothstep(0.4, 1.2, energy));
    float density = clamp(0.82 * (1.0 - exp(-1.5 * energy * energy)) * uOpacity + grain, 0.0, 1.0);
    fragColor = vec4(ink * density, density);
    return;
  }
  float level = light < 0.75 ? light : 0.75 + 0.25 * (1.0 - exp(-(light - 0.75) / 0.25));
  float top = max(hue.r, max(hue.g, hue.b));
  hue = mix(hue, vec3(top), smoothstep(0.8, 1.0, level) * 0.45);
  vec3 shown = clamp(hue * level, 0.0, 1.0) * level;
  fragColor = vec4(clamp(shown + grain, 0.0, level) * uOpacity, level * uOpacity);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smoother = (value: number) => {
		const t = clamp(value, 0, 1);
		return t * t * t * (t * (t * 6 - 15) + 10);
	};

	function parseColor(value: string): Rgb | null {
		const text = value.trim();
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
		if (hex) {
			const full = hex[1].length === 3 ? hex[1].replace(/./g, (digit) => digit + digit) : hex[1];
			return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as Rgb;
		}
		const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
		return rgb
			? ([rgb[1], rgb[2], rgb[3]].map((c) => clamp(parseFloat(c) / 255, 0, 1)) as Rgb)
			: null;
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
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		raysOrigin?: RaysOrigin;
		/** Colour of the light, as hex or rgb(). */
		raysColor?: string;
		/** Animation speed; 0 freezes the rays. */
		raysSpeed?: number;
		/** How wide the beam opens; lower is a tighter spotlight. */
		lightSpread?: number;
		/** How far the rays reach, in box widths. */
		rayLength?: number;
		/** How many separate shafts the beam splits into. */
		rayDensity?: number;
		/** Turns the beam, in degrees. */
		tilt?: number;
		/** How crisp the shaft edges are, 0 to 1. */
		raySharpness?: number;
		/** Brightness of the glow around the source. */
		glow?: number;
		/** Drifting haze that breaks up the shafts, 0 to 1. */
		haze?: number;
		/** How much the light cools towards blue away from the source, 0 to 1. */
		atmosphere?: number;
		intensity?: number;
		/** The rays slowly breathe brighter and dimmer. */
		pulsating?: boolean;
		/** How far the rays travel before they dim, in box widths. */
		fadeDistance?: number;
		saturation?: number;
		/** The beam turns towards the pointer. */
		followMouse?: boolean;
		/** How far the beam turns towards the pointer, 0 to 1. */
		mouseInfluence?: number;
		/** The pointer blocks the light and casts a shadow down the rays. */
		cursorShadow?: boolean;
		/** A click sends a wave of light down the rays. */
		clickPulse?: boolean;
		/** Film grain over the rays, 0 to 1. */
		noiseAmount?: number;
		/** Makes the rays waver as if seen through heat. */
		distortion?: number;
		/** Let the rays grow out of the source when mounted. */
		intro?: boolean;
		/** Print the light as soft coloured ink so it reads on a light page. */
		lightMode?: boolean;
		opacity?: number;
		/** Highest pixel ratio the canvas renders at. */
		maxDevicePixelRatio?: number;
		class?: string;
		style?: string;
	}

	let {
		raysOrigin = 'top-center',
		raysColor = '#a3eccb',
		raysSpeed = 1,
		lightSpread = 0.5,
		rayLength = 3,
		rayDensity = 1,
		tilt = 0,
		raySharpness = 0.35,
		glow = 0.6,
		haze = 0.25,
		atmosphere = 1,
		intensity = 1,
		pulsating = false,
		fadeDistance = 1,
		saturation = 1,
		followMouse = true,
		mouseInfluence = 0.1,
		cursorShadow = true,
		clickPulse = true,
		noiseAmount = 0,
		distortion = 0,
		intro = true,
		lightMode = false,
		opacity = 1,
		maxDevicePixelRatio = 2,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// bumped when the browser hands the GL context back after losing it
	let restores = $state(0);
	let refresh: (() => void) | undefined;

	const look = $derived({
		origin: origins[raysOrigin] ?? origins['top-center'],
		color: parseColor(raysColor) ?? ([1, 1, 1] as Rgb),
		speed: Math.max(0, raysSpeed),
		spread: Math.max(0.001, lightSpread),
		length: Math.max(0.01, rayLength),
		density: clamp(rayDensity, 0.1, 6),
		tilt: (clamp(tilt, -90, 90) * Math.PI) / 180,
		sharpness: clamp(raySharpness, 0, 1),
		glow: Math.max(0, glow),
		haze: clamp(haze, 0, 1),
		atmosphere: clamp(atmosphere, 0, 1),
		intensity: Math.max(0, intensity),
		pulsating,
		fade: Math.max(0.01, fadeDistance),
		saturation: Math.max(0, saturation),
		follow: followMouse,
		influence: clamp(mouseInfluence, 0, 1),
		cursorShadow,
		clickPulse,
		noise: clamp(noiseAmount, 0, 1),
		distortion,
		light: lightMode,
		opacity: clamp(opacity, 0, 1),
		maxRatio: clamp(maxDevicePixelRatio, 0.5, 3)
	});

	$effect(() => {
		const generation = restores;
		return untrack(() => start(generation));
	});

	// every prop but the intro is read live; a change just schedules another frame
	$effect(() => {
		void look;
		refresh?.();
	});

	function start(generation: number) {
		const surface = canvas; // bind:this clears `canvas` when the component goes
		const gl = surface.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			powerPreference: 'high-performance'
		});
		const shader = gl && createProgram(gl);
		if (!gl || !shader) return; // no WebGL2: leave the box empty
		const { program, uniforms: u } = shader;

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const vao = gl.createVertexArray();
		const size = { width: 1, height: 1, ratio: 1 };
		const pointer = { x: 0.5, y: 0.5, inside: false, seen: false };
		const aim = { x: 0.5, y: 0.5 };
		const shade = { x: 0.5, y: 0.5, presence: 0 };
		const pulses: Pulse[] = [];
		const pulseData = new Float32Array(MAX_PULSES * 4);
		let time = 0;
		let opening = intro && !still && generation === 0 ? 0 : 1;
		let frame = 0;
		let last = 0;
		let resizePending = true;
		let inView = true;
		let pageShown = document.visibilityState !== 'hidden';
		let lost = false;

		const fit = () => {
			const rect = container.getBoundingClientRect();
			const width = Math.max(1, rect.width);
			const height = Math.max(1, rect.height);
			// fine shafts need more pixels; large boxes are capped by a pixel budget
			const detail = look.density * (0.35 + 0.65 * look.sharpness);
			const sampling = Math.max(clamp(0.35 + 0.3 * detail, 0.5, 2), look.noise > 0 ? 1 : 0);
			const ratio = Math.min(
				devicePixelRatio || 1,
				look.maxRatio,
				sampling,
				Math.sqrt(PIXEL_BUDGET / (width * height))
			);
			const pixelsX = Math.max(1, Math.round(width * ratio));
			const pixelsY = Math.max(1, Math.round(height * ratio));
			if (surface.width !== pixelsX || surface.height !== pixelsY) {
				surface.width = pixelsX;
				surface.height = pixelsY;
			}
			Object.assign(size, { width, height, ratio: pixelsX / width });
		};

		const draw = (now: number) => {
			frame = 0;
			if (lost) return;
			if (resizePending) {
				resizePending = false;
				fit();
			}
			const s = look;
			const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
			last = Math.max(last, now);
			// reduced motion holds the rays on one still frame
			if (!still) time += dt * s.speed;
			if (opening < 1) opening = Math.min(1, opening + dt / 1.8);

			const aimX = s.follow && pointer.seen ? pointer.x : 0.5;
			const aimY = s.follow && pointer.seen ? pointer.y : 0.5;
			const steer = 1 - Math.exp(-dt / 0.2);
			aim.x += (aimX - aim.x) * steer;
			aim.y += (aimY - aim.y) * steer;
			const glide = 1 - Math.exp(-dt / 0.08);
			shade.x += (pointer.x - shade.x) * glide;
			shade.y += (pointer.y - shade.y) * glide;
			const shading = pointer.inside && s.cursorShadow && !still;
			shade.presence +=
				((shading ? 1 : 0) - shade.presence) * (1 - Math.exp(-dt / (shading ? 0.25 : 0.5)));

			for (let i = pulses.length - 1; i >= 0; i--) {
				pulses[i].age += dt;
				if (pulses[i].age >= 2) pulses.splice(i, 1);
			}
			pulseData.fill(0);
			pulses.forEach(({ age }, i) => {
				pulseData[i * 4] = 0.05 + age * 1.05;
				pulseData[i * 4 + 1] = 0.14 + age * 0.14;
				pulseData[i * 4 + 2] = 0.9 * smoother(age / 0.15) * (1 - smoother(age / 2));
			});

			const { width, height } = size;
			const sourceX = s.origin.anchor[0] * width;
			const sourceY = s.origin.anchor[1] * height;
			const cos = Math.cos(s.tilt);
			const sin = Math.sin(s.tilt);
			let dirX = s.origin.dir[0] * cos - s.origin.dir[1] * sin;
			let dirY = s.origin.dir[0] * sin + s.origin.dir[1] * cos;
			if (s.follow && s.influence > 0) {
				const toX = aim.x * width - sourceX;
				const toY = aim.y * height - sourceY;
				const length = Math.hypot(toX, toY) || 1;
				const blendX = dirX + (toX / length - dirX) * s.influence;
				const blendY = dirY + (toY / length - dirY) * s.influence;
				const blend = Math.hypot(blendX, blendY) || 1;
				dirX = blendX / blend;
				dirY = blendY / blend;
			}
			const grown = 1 - Math.pow(1 - opening, 3);

			gl.viewport(0, 0, surface.width, surface.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(program);
			gl.bindVertexArray(vao);
			gl.uniform2f(u.uResolution, surface.width, surface.height);
			gl.uniform1f(u.uScale, size.ratio);
			gl.uniform1f(u.uTime, time);
			gl.uniform2f(u.uSource, sourceX, sourceY);
			gl.uniform2f(u.uAim, dirX, dirY);
			gl.uniform1f(u.uReach, Math.max(width, height));
			gl.uniform3f(u.uColor, ...s.color);
			gl.uniform1f(u.uSpread, s.spread);
			gl.uniform1f(u.uLength, s.length);
			gl.uniform1f(u.uFade, s.fade);
			gl.uniform1f(u.uSaturation, s.saturation);
			gl.uniform1f(u.uPulsating, s.pulsating ? 1 : 0);
			gl.uniform1f(u.uNoise, s.noise);
			gl.uniform1f(u.uDistortion, s.distortion);
			gl.uniform1f(u.uDensity, s.density);
			gl.uniform1f(u.uSharpness, s.sharpness);
			gl.uniform1f(u.uGlow, s.glow);
			gl.uniform1f(u.uHaze, s.haze);
			gl.uniform1f(u.uAtmosphere, s.atmosphere);
			gl.uniform1f(u.uIntensity, s.intensity);
			gl.uniform4f(u.uShadow, shade.x * width, shade.y * height, shade.presence, 16);
			gl.uniform4fv(u.uPulses, pulseData);
			gl.uniform2f(u.uIntro, grown * 2.6, smoother(opening / 0.5));
			gl.uniform1f(u.uLight, s.light ? 1 : 0);
			gl.uniform1f(u.uOpacity, s.opacity);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			const settling =
				Math.abs(aim.x - aimX) > 1e-4 ||
				Math.abs(aim.y - aimY) > 1e-4 ||
				Math.abs((shading ? 1 : 0) - shade.presence) > 1e-3 ||
				(shade.presence > 1e-3 &&
					Math.abs(shade.x - pointer.x) + Math.abs(shade.y - pointer.y) > 1e-4) ||
				pulses.length > 0;
			if ((s.speed > 0 && !still) || opening < 1 || settling) schedule(true);
		};

		// frames only run while something moves, the box is on screen and the tab is shown
		function schedule(continuing = false) {
			if (frame || lost || !inView || !pageShown) return;
			if (!continuing) last = performance.now();
			frame = requestAnimationFrame(draw);
		}
		refresh = () => {
			resizePending = true;
			schedule();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			return {
				x: (event.clientX - rect.left) / Math.max(1, rect.width),
				y: (event.clientY - rect.top) / Math.max(1, rect.height),
				inside:
					event.clientX >= rect.left &&
					event.clientX <= rect.right &&
					event.clientY >= rect.top &&
					event.clientY <= rect.bottom
			};
		};
		const onMove = (event: PointerEvent) => {
			const spot = locate(event);
			if (!pointer.inside && spot.inside) {
				shade.x = spot.x;
				shade.y = spot.y;
			}
			Object.assign(pointer, { x: spot.x, y: spot.y, inside: spot.inside, seen: true });
			schedule();
		};
		const onDown = (event: PointerEvent) => {
			if (!locate(event).inside || !look.clickPulse || still) return;
			pulses.push({ age: 0 });
			if (pulses.length > MAX_PULSES) pulses.shift();
			schedule();
		};
		const onLeave = () => {
			pointer.inside = false;
			schedule();
		};
		const onUp = (event: PointerEvent) => event.pointerType !== 'mouse' && onLeave();
		// the beam follows the pointer over the whole page, not only over the box
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerdown', onDown, { passive: true });
		window.addEventListener('pointerup', onUp, { passive: true });
		window.addEventListener('pointercancel', onUp, { passive: true });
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

		const resizer = new ResizeObserver(() => refresh?.());
		resizer.observe(container);
		const viewer = new IntersectionObserver((entries) => {
			inView = entries.some((entry) => entry.isIntersecting);
			schedule();
		});
		viewer.observe(container);
		const onVisibility = () => {
			pageShown = document.visibilityState !== 'hidden';
			schedule();
		};
		document.addEventListener('visibilitychange', onVisibility);

		refresh();

		return () => {
			cancelAnimationFrame(frame);
			refresh = undefined;
			resizer.disconnect();
			viewer.disconnect();
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onDown);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			surface.removeEventListener('webglcontextlost', onLost);
			surface.removeEventListener('webglcontextrestored', onRestored);
			if (!gl.isContextLost()) {
				gl.deleteVertexArray(vao);
				gl.deleteProgram(program);
			}
			// a restored context reuses this canvas; only a removed canvas gives it up
			setTimeout(() => surface.isConnected || gl.getExtension('WEBGL_lose_context')?.loseContext());
		};
	}
</script>

<div bind:this={container} class={['light-rays', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.light-rays {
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
