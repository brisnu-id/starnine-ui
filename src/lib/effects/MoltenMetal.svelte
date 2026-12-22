<script module lang="ts">
	export type MoltenMetalColorMode = 'molten' | 'ember' | 'frost';

	const MAX_COLORS = 6;
	const TRAIL = 16;
	const MAX_FLARES = 8;
	const SAMPLE_SECONDS = 0.06;
	const TRAIL_SECONDS = 0.9;
	const FLARE_SECONDS = 1.8;
	const INTRO_SECONDS = 2.4;
	// where the palette midpoint sits on the brightness ramp
	const BALANCE: Record<MoltenMetalColorMode, number> = { molten: 0.5, ember: 0.3, frost: 0.7 };

	type Rgb = [number, number, number];
	type TrailPoint = { at: number[]; time: number; arrive: number; weight: number; live: boolean };

	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uTime;
uniform float uClock;
uniform float uScale;
uniform float uDetail;
uniform float uGlow;
uniform float uThickness;
uniform float uSwirl;
uniform float uFold;
uniform float uBlackPoint;
uniform float uBrightness;
uniform float uBalance;
uniform float uGrain;
uniform float uOpacity;
uniform vec2 uOffset;
uniform vec2 uRotation;
uniform vec2 uDrift;
uniform vec3 uColors[${MAX_COLORS}];
uniform int uColorCount;
uniform vec3 uBackground;
uniform float uOpaque;
uniform float uLight;
uniform vec3 uReveal;
uniform vec4 uTrail[${TRAIL}];
uniform float uTrailWeight[${TRAIL}];
uniform int uTrailCount;
uniform vec4 uFlares[${MAX_FLARES}];
uniform int uFlareCount;
uniform vec4 uHeat;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 palette(float g) {
  if (uColorCount <= 1) return uColors[0];
  float t = g < uBalance ? 0.5 * g / uBalance : 0.5 + 0.5 * (g - uBalance) / (1.0 - uBalance);
  float scaled = t * float(uColorCount - 1);
  int index = int(min(floor(scaled), float(uColorCount - 2)));
  return mix(uColors[index], uColors[index + 1], smoothstep(0.0, 1.0, scaled - float(index)));
}

float warmth(float age, float weight, vec2 offset) {
  float life = clamp(age / ${TRAIL_SECONDS.toFixed(2)}, 0.0, 1.0);
  vec2 spread = offset / (uHeat.z * (1.0 + 0.8 * life));
  return weight * (1.0 - life) * (1.0 - life) * exp(-dot(spread, spread));
}

// heat left behind by the pointer, along the segments between trail samples
float trailHeat(vec2 q) {
  float heat = 0.0;
  for (int k = 0; k < ${TRAIL}; k++) {
    if (k >= uTrailCount) break;
    vec4 a = uTrail[k];
    float weight = uTrailWeight[k];
    heat = max(heat, warmth(a.z, weight, q - a.xy));
    int next = min(k + 1, ${TRAIL - 1});
    if (next == k || next >= uTrailCount) continue;
    vec4 b = uTrail[next];
    float older = uTrailWeight[next];
    vec2 ab = b.xy - a.xy;
    float span = dot(ab, ab);
    float t = span > 1e-10 ? clamp(dot(q - a.xy, ab) / span, 0.0, 1.0) : 0.0;
    float even = smoothstep(0.0, uHeat.z, sqrt(span));
    float age = mix(min(a.w, b.z), mix(a.w, b.z, t), even);
    float strength = mix(max(weight, older), mix(weight, older, t), even);
    heat = max(heat, warmth(age, strength, q - a.xy - ab * t));
  }
  return heat;
}

float flareHeat(vec2 q) {
  float heat = 0.0;
  for (int k = 0; k < ${MAX_FLARES}; k++) {
    if (k >= uFlareCount) break;
    vec4 f = uFlares[k];
    float life = clamp(f.z / ${FLARE_SECONDS.toFixed(2)}, 0.0, 1.0);
    float rise = 1.0 - exp(-f.z / 0.07);
    float fall = exp(-3.0 * life) * (1.0 - life) * (1.0 - life);
    vec2 offset = (q - f.xy) / (uHeat.z * (0.9 + 1.6 * sqrt(life)));
    heat += rise * fall * exp(-dot(offset, offset));
  }
  return heat;
}

void main() {
  float time = uTime;
  vec2 uv = (gl_FragCoord.xy - 0.5 * uSize) / uSize.y;
  vec2 q = uv - uOffset;
  vec2 view = vec2(q.x * uRotation.x - q.y * uRotation.y, q.x * uRotation.y + q.y * uRotation.x);
  vec2 p = uScale * view - 0.5 + uDrift;

  float heat = 0.0;
  float flare = 0.0;
  if (uHeat.w > 0.5) {
    heat = trailHeat(uv) * uHeat.x;
    flare = flareHeat(uv) * uHeat.y;
  }
  float power = uThickness * (1.0 + (heat + flare) * 0.45);

  vec2 i = p;
  float c = 0.0;
  float blurred = 0.0;
  float r = length(p + vec2(sin(time), sin(time * 0.3 + 5.0)) * 0.5);
  float rot = length(p) + time + p.x * uSwirl;
  float cosRot = cos(rot);
  mat2 warp = mat2(cos(rot - sin(time / 5.0)), sin(rot), -sin(cosRot - time), cosRot) * uFold;
  float layers = ceil(uDetail);

  for (float n = 0.0; n < 8.0; n++) {
    if (n >= layers) break;
    p *= warp;
    float t = r - time / (n + 3.0);
    i -= p + vec2(cos(t - i.x - r) + sin(t + i.y), sin(t - i.y) + cos(t + i.x) + r);
    float l = length(vec2(sin(i.x + t), cos(i.y + t)));
    // widen by the pixel footprint so the thinnest filaments do not alias
    float footprint = 0.5 * length(vec2(dFdx(l), dFdy(l)));
    l = sqrt(l * l + footprint * footprint);
    float weight = clamp(uDetail - n, 0.0, 1.0);
    c += weight * uGlow / (power == 1.0 ? l : pow(max(l, 1e-6), power));
    if (uReveal.y > 0.5) blurred += weight * uGlow / sqrt(l * l + 0.0025);
  }

  c = c / 6.0 * (1.0 + heat * 0.25 + flare * 0.6);

  // the intro grows the filaments out of their brightest cores
  float reveal = 1.0;
  float front = 0.0;
  if (uReveal.y > 0.5) {
    float level = log(max(blurred / 6.0, 1e-5)) - uReveal.x;
    reveal = smoothstep(-1.0, 1.0, level) * smoothstep(0.0, 0.08, uReveal.z);
    front = 0.2 * exp(-level * level * 1.5) * smoothstep(-2.6, -0.6, uReveal.x);
  }

  float g = clamp(max(c - uBlackPoint, 0.0) * uBrightness + front, 0.0, 1.0);
  vec3 col = palette(g);
  float noise = hash(gl_FragCoord.xy + fract(uClock) * 97.0) - 0.5;
  float a;
  if (uLight < 0.5) {
    a = g + noise * uGrain;
  } else {
    float lift = max(g - 0.03, 0.0) / 0.97;
    a = (1.0 - exp(-6.0 * lift)) / (1.0 - exp(-6.0)) + noise * uGrain * g;
  }
  a = clamp(a + noise / 255.0, 0.0, 1.0) * reveal * uOpacity;

  outColor = uOpaque > 0.5 ? vec4(mix(uBackground, col, a), 1.0) : vec4(col * a, a);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Ramp from the dim edges of the filaments to their bright body, up to 5 colours. */
		colors?: string[];
		/** Colour of the hottest cores. */
		coreColor?: string;
		/** Paints the box behind the metal; 'transparent' leaves the page showing through. */
		backgroundColor?: string;
		/** Denser, ink-like alpha for light pages. */
		lightMode?: boolean;
		speed?: number;
		/** Zoom of the pattern; higher shows more, finer filaments. */
		scale?: number;
		/** Layers of filaments, 1 to 8. */
		detail?: number;
		glow?: number;
		/** Filament thickness; higher is thinner and sharper. */
		thickness?: number;
		swirl?: number;
		turbulence?: number;
		/** How much of the faint glow between filaments shows, 0 to 1. */
		haze?: number;
		brightness?: number;
		/** Where the palette midpoint falls: ember favours the dim colour, frost the bright one. */
		colorMode?: MoltenMetalColorMode;
		/** In degrees. */
		rotation?: number;
		/** Shift of the pattern, as a share of the width. */
		offsetX?: number;
		/** Shift of the pattern, as a share of the height. */
		offsetY?: number;
		/** How far the pattern leans toward the pointer. */
		drift?: number;
		grain?: number;
		opacity?: number;
		/** Grow the filaments in from their cores on mount. */
		intro?: boolean;
		mouseInteraction?: boolean;
		/** Heat of the pointer trail, 0 to 1. */
		mouseStrength?: number;
		/** Flare up where the box is clicked. */
		flareOnClick?: boolean;
		paused?: boolean;
		/** Highest device pixel ratio to render at. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		colors = ['#19b378', '#6fddad'],
		coreColor = '#ffffff',
		backgroundColor = 'transparent',
		lightMode = false,
		speed = 0.35,
		scale = 4,
		detail = 3,
		glow = 1.6,
		thickness = 1,
		swirl = 1,
		turbulence = 0.2,
		haze = 0.75,
		brightness = 1.3,
		colorMode = 'molten',
		rotation = 0,
		offsetX = 0,
		offsetY = 0,
		drift = 0.3,
		grain = 0.05,
		opacity = 1,
		intro = true,
		mouseInteraction = true,
		mouseStrength = 0.5,
		flareOnClick = true,
		paused = false,
		dpr = 2,
		class: className,
		style
	}: Props = $props();

	let host: HTMLDivElement;

	// a new object whenever a prop that changes the picture changes
	const look = $derived({
		colors,
		coreColor,
		backgroundColor,
		lightMode,
		scale,
		detail,
		glow,
		thickness,
		swirl,
		turbulence,
		haze,
		brightness,
		colorMode,
		rotation,
		offsetX,
		offsetY,
		grain,
		opacity,
		dpr
	});

	$effect(() => untrack(mount));

	function mount() {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', {
			antialias: false,
			depth: false,
			stencil: false,
			premultipliedAlpha: true,
			powerPreference: 'high-performance'
		});
		const program = gl && link(gl);
		if (!gl || !program) return; // no WebGL2: leave the box empty
		canvas.setAttribute('aria-hidden', 'true');
		host.append(canvas);
		gl.useProgram(program);
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);

		const uniform: Record<string, WebGLUniformLocation | null> = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const name = gl.getActiveUniform(program, i)!.name.replace(/\[0\]$/, '');
			uniform[name] = gl.getUniformLocation(program, name);
		}

		const probe = document.createElement('canvas').getContext('2d');
		const toRgb = (value: string): Rgb | null => {
			if (value === 'transparent' || !probe) return null;
			probe.fillStyle = '#000000';
			probe.fillStyle = value;
			const text = String(probe.fillStyle);
			if (text.startsWith('#')) {
				const hex = parseInt(text.slice(1), 16);
				return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
			}
			const [, r, g, b, a] = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(text) ?? [];
			if (r === undefined || Number(a) === 0) return null;
			return [Number(r) / 255, Number(g) / 255, Number(b) / 255];
		};

		const colorData = new Float32Array(MAX_COLORS * 3);
		const trailData = new Float32Array(TRAIL * 4);
		const weightData = new Float32Array(TRAIL);
		const flareData = new Float32Array(MAX_FLARES * 4);
		let paletteKey = '';
		let paletteSize = 0;
		let paper: Rgb | null = null;
		let trail: TrailPoint[] = [];
		let flares: { at: number[]; time: number }[] = [];
		const pointer = [0.5, 0.5];
		const lean = [0, 0];
		let inside = false;
		let presence = 0;
		let time = 0.4;
		let clock = 0;
		let introAt = -1;
		let last = 0;
		let raf = 0;
		let visible = false;
		let quiet = 0;
		let seen: typeof look | undefined;
		const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

		const readColors = () => {
			const key = [...colors.slice(0, MAX_COLORS - 1), coreColor, backgroundColor].join('|');
			if (key === paletteKey) return;
			paletteKey = key;
			const ramp = [...colors.slice(0, MAX_COLORS - 1), coreColor].map((c) => toRgb(c) ?? [1, 1, 1]);
			colorData.fill(0);
			ramp.forEach((rgb, index) => colorData.set(rgb, index * 3));
			paletteSize = ramp.length;
			paper = toRgb(backgroundColor);
		};

		const resize = () => {
			const ratio = Math.min(devicePixelRatio || 1, Math.max(0.5, dpr));
			const width = Math.max(1, Math.round(host.clientWidth * ratio));
			const height = Math.max(1, Math.round(host.clientHeight * ratio));
			if (width === canvas.width && height === canvas.height) return;
			[canvas.width, canvas.height] = [width, height];
			quiet = 0;
		};

		// pointer coordinates (0 to 1, y down) in the shader's height-normalised space
		const toView = ([x, y]: number[]) => [(x - 0.5) * (canvas.width / canvas.height), 0.5 - y];

		const introProgress = (still: boolean) =>
			!intro || still || introAt < 0 ? 1 : clamp((clock - introAt) / INTRO_SECONDS, 0, 1);

		const render = (still: boolean) => {
			readColors();
			const progress = introProgress(still);
			const angle = (rotation * Math.PI) / 180;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.uniform2f(uniform.uSize, canvas.width, canvas.height);
			gl.uniform1f(uniform.uTime, time);
			gl.uniform1f(uniform.uClock, clock);
			gl.uniform1f(uniform.uScale, Math.max(0.1, scale));
			gl.uniform1f(uniform.uDetail, clamp(detail, 1, 8));
			gl.uniform1f(uniform.uGlow, Math.max(0, glow) * 0.1);
			gl.uniform1f(uniform.uThickness, clamp(thickness, 0.2, 3));
			gl.uniform1f(uniform.uSwirl, swirl);
			gl.uniform1f(uniform.uFold, -turbulence);
			gl.uniform1f(uniform.uBlackPoint, 0.2 * (1 - clamp(haze, 0, 1)));
			gl.uniform1f(uniform.uBrightness, Math.max(0, brightness));
			gl.uniform1f(uniform.uBalance, BALANCE[colorMode] ?? 0.5);
			gl.uniform1f(uniform.uGrain, Math.max(0, grain));
			gl.uniform1f(uniform.uOpacity, clamp(opacity, 0, 1));
			gl.uniform2f(uniform.uOffset, offsetX * (canvas.width / canvas.height), -offsetY);
			gl.uniform2f(uniform.uRotation, Math.cos(angle), Math.sin(angle));
			gl.uniform2fv(uniform.uDrift, lean);
			gl.uniform3fv(uniform.uColors, colorData);
			gl.uniform1i(uniform.uColorCount, paletteSize);
			gl.uniform3fv(uniform.uBackground, paper ?? [0, 0, 0]);
			gl.uniform1f(uniform.uOpaque, paper ? 1 : 0);
			gl.uniform1f(uniform.uLight, lightMode ? 1 : 0);
			gl.uniform3f(
				uniform.uReveal,
				Math.log(1.6) + Math.log(0.01 / 1.6) * progress,
				progress < 1 ? 1 : 0,
				progress
			);
			trailData.fill(0);
			weightData.fill(0);
			trail.forEach((point, index) => {
				trailData.set([...toView(point.at), clock - point.time, clock - point.arrive], index * 4);
				weightData[index] = point.weight;
			});
			gl.uniform4fv(uniform.uTrail, trailData);
			gl.uniform1fv(uniform.uTrailWeight, weightData);
			gl.uniform1i(uniform.uTrailCount, trail.length);
			flareData.fill(0);
			flares.forEach((flare, index) => {
				flareData.set([...toView(flare.at), clock - flare.time, 1], index * 4);
			});
			gl.uniform4fv(uniform.uFlares, flareData);
			gl.uniform1i(uniform.uFlareCount, flares.length);
			const heating = trail.length > 0 || flares.length > 0;
			gl.uniform4f(uniform.uHeat, clamp(mouseStrength, 0, 1) * 2, 3.2, 0.2, heating ? 1 : 0);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		// the live head follows the pointer; older samples stay behind and cool off
		const updateTrail = (dt: number) => {
			const wanted = mouseInteraction && inside && mouseStrength > 0;
			presence += ((wanted ? 1 : 0) - presence) * (1 - Math.exp(-dt / 0.25));
			trail = trail.filter((point) => point.live || clock - point.time < TRAIL_SECONDS);
			const head = trail[0];
			if (!wanted) {
				if (head?.live) head.live = false;
				return trail.length > 0;
			}
			if (!head?.live) {
				trail.unshift({ at: [...pointer], time: clock, arrive: clock, weight: presence, live: true });
			} else {
				if (head.at[0] !== pointer[0] || head.at[1] !== pointer[1]) {
					const previous = trail[1];
					const gap = previous
						? Math.hypot(previous.at[0] - head.at[0], previous.at[1] - head.at[1])
						: Infinity;
					const settled = clock - head.arrive > SAMPLE_SECONDS;
					if (gap > 0.004 && (!previous || settled || clock - previous.time >= SAMPLE_SECONDS))
						trail.splice(1, 0, { ...head, at: [...head.at], time: clock, live: false });
					head.at = [...pointer];
					head.arrive = clock;
				}
				head.time = clock;
				head.weight = presence;
			}
			trail.length = Math.min(trail.length, TRAIL);
			return trail.length > 0;
		};

		const tick = (now: number) => {
			raf = requestAnimationFrame(tick);
			if (!visible || document.hidden) {
				last = now;
				return;
			}
			const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
			last = now;
			const still = reduced();
			clock += dt;
			if (introAt < 0) introAt = clock;
			if (!paused && !still) time += dt * speed;

			const leaning = mouseInteraction && inside && !still;
			const reach = Math.max(0, drift) * 2;
			const goalX = leaning ? (pointer[0] - 0.5) * reach : 0;
			const goalY = leaning ? (0.5 - pointer[1]) * reach : 0;
			const ease = 1 - Math.exp(-dt / 0.33);
			lean[0] += (goalX - lean[0]) * ease;
			lean[1] += (goalY - lean[1]) * ease;
			const drifting = Math.abs(goalX - lean[0]) + Math.abs(goalY - lean[1]) > 0.0005;

			const heating = updateTrail(dt);
			flares = flares.filter((flare) => clock - flare.time < FLARE_SECONDS);

			// a held frame stops drawing once nothing moves and no prop changed
			const busy = heating || drifting || flares.length > 0 || introProgress(still) < 1;
			quiet = look !== seen || busy || !(paused || still) ? 0 : quiet + 1;
			seen = look;
			if (quiet > 3) return;
			resize();
			render(still);
		};

		const locate = (event: PointerEvent) => {
			const rect = host.getBoundingClientRect();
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

		// listen on the window so content layered over the background does not block the pointer
		const onMove = (event: PointerEvent) => {
			const spot = locate(event);
			inside = spot.inside;
			if (inside) [pointer[0], pointer[1]] = [spot.x, spot.y];
		};
		const onLeave = () => (inside = false);
		const onDown = (event: PointerEvent) => {
			if (!flareOnClick || event.button !== 0 || reduced()) return;
			// clicks on controls layered over the metal are not flares
			if (
				event.target instanceof Element &&
				event.target.closest('a, button, input, textarea, select, label, [role="button"]')
			)
				return;
			const spot = locate(event);
			if (!spot.inside) return;
			flares.push({ at: [spot.x, spot.y], time: clock });
			if (flares.length > MAX_FLARES) flares.shift();
		};

		const sight = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
		});
		sight.observe(host);
		const sizes = new ResizeObserver(() => (quiet = 0));
		sizes.observe(host);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown);
		document.documentElement.addEventListener('pointerleave', onLeave);
		raf = requestAnimationFrame(tick);

		return () => {
			cancelAnimationFrame(raf);
			sight.disconnect();
			sizes.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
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
		if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
		gl.deleteProgram(program);
		return null;
	}
</script>

<div bind:this={host} class={['molten-metal', className]} {style}></div>

<style>
	.molten-metal {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.molten-metal :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
