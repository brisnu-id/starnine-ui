<script module lang="ts">
	export type BlindsShineDirection = 'left' | 'right';
	export type BlindsClickEffect = 'ripple' | 'none';
	export type BlindsIdle = 'drift' | 'center' | 'stay';

	const MAX_COLORS = 8;
	const MAX_WAVES = 4;
	const INTRO_SECONDS = 1.8;
	const RIPPLE_SECONDS = 1.6;

	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uMouse;
uniform float uAngle;
uniform float uNoise;
uniform float uBlindCount;
uniform float uSpotlightRadius;
uniform float uSpotlightSoftness;
uniform float uSpotlightOpacity;
uniform float uMirror;
uniform float uDistort;
uniform float uShineFlip;
uniform vec3 uColors[${MAX_COLORS}];
uniform int uColorCount;
uniform float uLightMode;
uniform float uShine;
uniform float uRelief;
uniform float uGlow;
uniform float uSway;
uniform float uSwayTime;
uniform float uHover;
uniform vec4 uWaves[${MAX_WAVES}];
uniform float uIntro;
uniform float uGrainTime;
uniform vec3 uLightColor;
uniform float uPerspective;
uniform float uGradientShift;

out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec2 rotate2D(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c) * p;
}

// screen uv to the space the blinds are laid out in
vec2 blindSpace(vec2 uv0) {
  float aspect = uResolution.x / uResolution.y;
  vec2 p = uv0 * 2.0 - 1.0;
  p.x *= aspect;
  vec2 pr = rotate2D(p, uAngle);
  pr.x /= aspect;
  vec2 uv = pr * 0.5 + 0.5;
  if (abs(uPerspective) > 0.001) {
    float k = uPerspective * 2.2;
    uv.x = (exp(k * uv.x) - 1.0) / (exp(k) - 1.0);
  }
  if (uDistort > 0.0) {
    float w = 0.01 * uDistort;
    uv.x += sin(uv.y * 6.0) * w;
    uv.y += cos(uv.x * 6.0) * w;
  }
  return uv;
}

vec3 gradientColor(float t) {
  float tt = clamp(t, 0.0, 1.0);
  int count = max(uColorCount, 2);
  float scaled = tt * float(count - 1);
  int seg = min(int(floor(scaled)), count - 2);
  float f = scaled - float(seg);
  if (tt >= 1.0) return uColors[count - 1];
  return mix(uColors[seg], uColors[seg + 1], f);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 uv0 = frag / uResolution;
  vec2 uvMod = blindSpace(uv0);

  float count = max(uBlindCount, 1.0);
  float stripePhase = uvMod.x * count;
  float pixel = max(fwidth(stripePhase), 1e-5);

  float t = uvMod.x;
  if (uGradientShift != 0.0) t = 1.0 - abs(1.0 - fract((t + uGradientShift) * 0.5) * 2.0);
  if (uMirror > 0.5) t = 1.0 - abs(1.0 - 2.0 * fract(t));
  vec3 base = gradientColor(t);

  vec2 offset = uMouse / uResolution;
  float d = length(uv0 - offset);
  float r = max(uSpotlightRadius, 1e-4);
  float spot = (1.0 - 2.0 * pow(d / r, uSpotlightSoftness)) * uSpotlightOpacity;

  float slat = floor(stripePhase);
  float s = stripePhase - slat;
  float stripeAA = clamp(count * 1.25 / min(uResolution.x, uResolution.y), 0.001, 0.12);
  float edgeBlend = 1.0 - smoothstep(0.0, stripeAA, min(s, 1.0 - s));
  float across = mix(s, 0.5, edgeBlend);
  float ramp = uShineFlip > 0.5 ? 1.0 - across : across;

  float unit = min(uResolution.x, uResolution.y);
  float reach = max(uSpotlightRadius, 0.05) * unit;
  vec2 toLight = uMouse - frag;
  float nearLight = exp(-dot(toLight, toLight) / (reach * reach));

  float tilt = 0.0;
  float pulse = 0.0;
  if (uSway > 0.0) {
    tilt += uSway * 0.5 * sin(uSwayTime * 0.9 + slat * 0.55) * (0.6 + 0.4 * sin(uSwayTime * 0.37 + slat * 0.21));
  }
  tilt += uHover * nearLight * 0.7;
  for (int i = 0; i < ${MAX_WAVES}; i++) {
    vec4 wave = uWaves[i];
    if (wave.w <= 0.0) continue;
    float age = uTime - wave.z;
    if (age < 0.0 || age > ${RIPPLE_SECONDS.toFixed(2)}) continue;
    float life = age / ${RIPPLE_SECONDS.toFixed(2)};
    vec2 origin = blindSpace(wave.xy / uResolution);
    float slats = abs(slat + 0.5 - origin.x * count);
    float front = age * max(count, 4.0) * 0.95;
    float k = (slats - front) / (0.8 + life * 1.2);
    float along = (uvMod.y - origin.y) / max(0.42 + life * 0.5, 0.01);
    float fade = (1.0 - life) * (1.0 - life);
    float ring = exp(-k * k) * exp(-along * along) * fade * smoothstep(0.0, 0.2, age);
    tilt += ring * 0.9;
    pulse += ring;
  }
  if (uIntro < 1.0) {
    float settle = smoothstep(0.0, 1.0, clamp(uIntro * 1.5 - uv0.x * 0.5, 0.0, 1.0));
    tilt -= (1.0 - settle) * 1.2;
  }

  float edge = ramp;
  float calm = 1.0 - 0.6 * clamp(spot, 0.0, 1.0);
  ramp = pow(clamp(ramp, 0.0, 1.0), exp(tilt * 0.9));
  ramp *= 1.0 - 0.3 * min(pulse, 1.0) * calm;
  float crease = uRelief * 0.38 * smoothstep(0.62, 1.0, ramp);
  float sheen = uShine * exp(-pow((edge - 0.035) / 0.07, 2.0)) * (0.3 + 0.7 * nearLight) * (1.0 - edgeBlend);

  vec3 lit = spot > 0.0 ? uLightColor * spot : vec3(spot);
  lit += uLightColor * min(pulse, 1.0) * 0.35 * calm;
  vec3 revealSignal = lit + base - vec3(ramp + crease);

  vec3 col;
  if (uLightMode > 0.5) {
    vec3 luma = vec3(0.2126, 0.7152, 0.0722);
    float peak = max(base.r, max(base.g, base.b));
    float low = min(base.r, min(base.g, base.b));
    float chroma = (peak - low) / max(peak, 0.0001);
    vec3 hue = base / max(peak, 0.0001);
    hue = clamp(mix(vec3(dot(hue, luma)), hue, 1.3), 0.0, 1.0);
    hue *= mix(1.0, 0.82, smoothstep(0.55, 0.9, dot(hue, luma)));
    vec3 tint = mix(base, hue, smoothstep(0.06, 0.28, chroma));
    vec3 revealed = clamp(revealSignal, 0.0, 1.0);
    float coverage = max(revealed.r, max(revealed.g, revealed.b));
    float stroke = 1.0 - smoothstep(pixel, pixel * 2.2, edge);
    col = mix(vec3(1.0), tint, 0.72 * smoothstep(0.0, 1.0, coverage));
    col = mix(col, tint * 0.85, stroke * clamp(coverage * 1.5, 0.0, 1.0) * 0.7);
    col = mix(col, vec3(1.0), clamp(sheen, 0.0, 1.0) * 0.5);
    float grain = max(0.5 * (hash(frag + uGrainTime) + hash(frag.yx + uGrainTime * 1.7)) - 0.5, 0.0);
    col = clamp(col - vec3(grain * uNoise * 0.12 * coverage), 0.0, 1.0);
  } else {
    vec3 haze = base * uGlow * 0.4 * smoothstep(0.0, 1.0, spot) * (0.4 + 0.6 * ramp);
    col = revealSignal + haze + mix(base, uLightColor, 0.45) * sheen * 0.7;
    vec3 over = max(col - 0.8, 0.0);
    col = min(col, vec3(0.8)) + 0.2 * (1.0 - exp(-over / 0.2));
    float luma = dot(clamp(col, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
    float grain = 0.5 * (hash(frag + uGrainTime) + hash(frag.yx + uGrainTime * 1.7)) - 0.5;
    col += grain * uNoise * (0.45 + 0.55 * smoothstep(0.0, 0.5, luma));
  }

  float presence = smoothstep(0.0, 0.65, uIntro);
  col = uLightMode > 0.5 ? mix(vec3(1.0), col, presence) : col * presence;
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	const hexToRgb = (hex: string) => {
		const digits = hex.replace('#', '').padEnd(6, '0');
		return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16) / 255 || 0);
	};

	/** Up to eight stops padded to a fixed-size array for the shader. */
	function paletteOf(colors: string[]) {
		const stops = colors.slice(0, MAX_COLORS);
		if (stops.length === 1) stops.push(stops[0]);
		const flat = new Float32Array(MAX_COLORS * 3);
		for (let i = 0; i < MAX_COLORS; i++) flat.set(hexToRgb(stops[Math.min(i, stops.length - 1)]), i * 3);
		return { flat, count: stops.length };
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
			if (!info) continue;
			const name = info.name.replace(/\[0\]$/, '');
			uniforms[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'style'> {
		/** Hex colours of the gradient across the blinds, up to 8; one colour fills every blind. */
		gradientColors?: string[];
		/** Rotation of the blinds in degrees; 0 stands them upright. */
		angle?: number;
		/** Film grain, 0 to 2. */
		noise?: number;
		/** Number of blinds; a ceiling when blindMinWidth is set. */
		blindCount?: number;
		/** Narrowest a blind may get, in px; small boxes get fewer blinds. */
		blindMinWidth?: number;
		/** Seconds the light takes to catch up with the cursor. */
		mouseDampening?: number;
		mirrorGradient?: boolean;
		/** Size of the light around the cursor, relative to the box. */
		spotlightRadius?: number;
		/** Higher keeps the light bright for longer, then drops it off. */
		spotlightSoftness?: number;
		spotlightOpacity?: number;
		distortAmount?: number;
		/** Which edge of each blind catches the light. */
		shineDirection?: BlindsShineDirection;
		/** Hex colour of the light. */
		lightColor?: string;
		/** -1 to 1; squeezes the blinds toward one side. */
		perspective?: number;
		/** How fast the gradient slides across the blinds. */
		gradientSpeed?: number;
		/** Highlight along the lit edge, 0 to 2. */
		shine?: number;
		/** Shadow where a blind tucks under the next, 0 to 1. */
		relief?: number;
		/** Haze of coloured light around the cursor, 0 to 2. */
		glow?: number;
		/** How much the blinds drift and turn on their own, 0 to 1. */
		sway?: number;
		speed?: number;
		/** How much blinds near the cursor turn toward the light, 0 to 1.5. */
		hoverTilt?: number;
		/** Clicking sends a wave of light through the blinds. */
		clickEffect?: BlindsClickEffect;
		/** Where the light goes when the cursor is away. */
		idle?: BlindsIdle;
		/** Settle into place on mount. */
		intro?: boolean;
		/** CSS mix-blend-mode of the box, ignored in light mode. */
		mixBlendMode?: string;
		/** Paint on white instead of dark. */
		lightMode?: boolean;
		paused?: boolean;
		/** Maximum device pixel ratio, capped at 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		gradientColors = ['#a3eccb', '#19b378'],
		angle = 0,
		noise = 0.3,
		blindCount = 16,
		blindMinWidth = 60,
		mouseDampening = 0.15,
		mirrorGradient = false,
		spotlightRadius = 0.5,
		spotlightSoftness = 1,
		spotlightOpacity = 1,
		distortAmount = 0,
		shineDirection = 'left',
		lightColor = '#ffffff',
		perspective = 0,
		gradientSpeed = 0,
		shine = 0.4,
		relief = 0.5,
		glow = 0.4,
		sway = 0.35,
		speed = 1,
		hoverTilt = 0.6,
		clickEffect = 'ripple',
		idle = 'drift',
		intro = true,
		mixBlendMode = 'lighten',
		lightMode = false,
		paused = false,
		dpr,
		class: className,
		style,
		...rest
	}: Props = $props();

	let box: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set by onMount; restarts the frame loop after a prop change
	let wake: (() => void) | undefined;

	const live = $derived({
		colors: gradientColors?.length ? gradientColors : ['#a3eccb', '#19b378'],
		angle,
		noise: clamp(noise, 0, 2),
		blindCount: Math.max(1, blindCount || 1),
		blindMinWidth,
		mouseDampening: Math.max(0, mouseDampening),
		mirrorGradient,
		spotlightRadius,
		spotlightSoftness,
		spotlightOpacity,
		distortAmount,
		shineFlip: shineDirection === 'right',
		lightColor: lightColor || '#ffffff',
		perspective: clamp(perspective, -1, 1),
		gradientSpeed,
		shine: clamp(shine, 0, 2),
		relief: clamp(relief, 0, 1),
		glow: clamp(glow, 0, 2),
		sway: clamp(sway, 0, 1),
		speed: clamp(speed, 0, 4),
		hoverTilt: clamp(hoverTilt, 0, 1.5),
		ripple: clickEffect === 'ripple',
		idle,
		lightMode,
		paused,
		dpr
	});

	const boxStyle = $derived(
		[!lightMode && mixBlendMode && `mix-blend-mode: ${mixBlendMode}`, style].filter(Boolean).join('; ') ||
			undefined
	);

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: false,
			antialias: false,
			depth: false,
			stencil: false,
			premultipliedAlpha: false
		});
		const built = gl && createProgram(gl);
		if (!gl || !built) return; // no WebGL2: leave the box empty
		const { program, uniforms } = built;

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const view = { width: 1, height: 1, ratio: 1 };
		const pointer = { x: 0, y: 0, inside: false };
		// the light is a spring that chases (tx, ty)
		const light = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, ready: false };
		const waves = new Float32Array(MAX_WAVES * 4); // x, y, start time, active
		let nextWave = 0;
		let hover = 0;
		let clock = 0;
		let swayClock = 0;
		let shift = 0;
		let grainClock = 0;
		let introProgress = intro && !still.matches ? 0 : 1;
		let paletteKey = '';
		let palette = paletteOf(live.colors);
		let raf = 0;
		let last = 0;
		let inView = true;

		const bladeCount = () => {
			const s = live;
			if (!s.blindMinWidth || s.blindMinWidth <= 0) return s.blindCount;
			return Math.max(1, Math.min(s.blindCount, Math.floor(view.width / s.blindMinWidth)));
		};

		const draw = () => {
			const s = live;
			const key = s.colors.join();
			if (key !== paletteKey) {
				paletteKey = key;
				palette = paletteOf(s.colors);
			}
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(program);
			gl.uniform2f(uniforms.uResolution, canvas.width, canvas.height);
			gl.uniform1f(uniforms.uTime, clock);
			gl.uniform2f(uniforms.uMouse, light.x * view.ratio, (view.height - light.y) * view.ratio);
			gl.uniform1f(uniforms.uAngle, (s.angle * Math.PI) / 180);
			gl.uniform1f(uniforms.uNoise, s.noise);
			gl.uniform1f(uniforms.uBlindCount, bladeCount());
			gl.uniform1f(uniforms.uSpotlightRadius, s.spotlightRadius);
			gl.uniform1f(uniforms.uSpotlightSoftness, s.spotlightSoftness);
			gl.uniform1f(uniforms.uSpotlightOpacity, s.spotlightOpacity);
			gl.uniform1f(uniforms.uMirror, s.mirrorGradient ? 1 : 0);
			gl.uniform1f(uniforms.uDistort, s.distortAmount);
			gl.uniform1f(uniforms.uShineFlip, s.shineFlip ? 1 : 0);
			gl.uniform3fv(uniforms.uColors, palette.flat);
			gl.uniform1i(uniforms.uColorCount, palette.count);
			gl.uniform1f(uniforms.uLightMode, s.lightMode ? 1 : 0);
			gl.uniform1f(uniforms.uShine, s.shine);
			gl.uniform1f(uniforms.uRelief, s.relief);
			gl.uniform1f(uniforms.uGlow, s.glow);
			gl.uniform1f(uniforms.uSway, still.matches ? 0 : s.sway);
			gl.uniform1f(uniforms.uSwayTime, swayClock);
			gl.uniform1f(uniforms.uHover, hover * s.hoverTilt);
			gl.uniform4fv(uniforms.uWaves, waves);
			gl.uniform1f(uniforms.uIntro, introProgress);
			gl.uniform1f(uniforms.uGrainTime, grainClock);
			gl.uniform3fv(uniforms.uLightColor, hexToRgb(s.lightColor));
			gl.uniform1f(uniforms.uPerspective, s.perspective);
			gl.uniform1f(uniforms.uGradientShift, shift);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const aim = () => {
			if (pointer.inside) {
				light.tx = pointer.x;
				light.ty = pointer.y;
			} else if (live.idle === 'center') {
				light.tx = view.width / 2;
				light.ty = view.height / 2;
			} else if (live.idle === 'drift' && !still.matches) {
				light.tx = view.width * (0.5 + 0.22 * Math.sin(swayClock * 0.23) + 0.05 * Math.sin(swayClock * 0.61 + 1.3));
				light.ty = view.height * (0.5 + 0.16 * Math.sin(swayClock * 0.31 + 0.7) + 0.04 * Math.sin(swayClock * 0.83));
			}
		};

		const chase = (dt: number) => {
			const tau = live.mouseDampening;
			if (tau <= 0) {
				Object.assign(light, { x: light.tx, y: light.ty, vx: 0, vy: 0 });
				return;
			}
			const omega = 2.4 / tau;
			const steps = Math.max(1, Math.ceil(dt / 0.008));
			const h = dt / steps;
			for (let i = 0; i < steps; i++) {
				light.vx += (omega * omega * (light.tx - light.x) - 2 * omega * light.vx) * h;
				light.vy += (omega * omega * (light.ty - light.y) - 2 * omega * light.vy) * h;
				light.x += light.vx * h;
				light.y += light.vy * h;
			}
		};

		const tick = (now: number) => {
			raf = 0;
			if (!inView || document.hidden) return;
			const s = live;
			const dt = last ? clamp((now - last) / 1000, 0.001, 1 / 20) : 1 / 60;
			last = now;
			if (s.paused) return;
			const calm = still.matches;
			clock += dt;
			if (!calm) {
				swayClock += dt * s.speed;
				shift = (shift + dt * s.gradientSpeed * 0.06) % 2;
			}
			grainClock = Math.floor(clock * 24) * 17.13;
			if (introProgress < 1) introProgress = Math.min(1, introProgress + dt / INTRO_SECONDS);
			hover += ((pointer.inside ? 1 : 0) - hover) * (1 - Math.exp(-dt / 0.35));
			aim();
			chase(dt);
			for (let i = 0; i < MAX_WAVES; i++)
				if (waves[i * 4 + 3] > 0 && clock - waves[i * 4 + 2] > RIPPLE_SECONDS) waves[i * 4 + 3] = 0;
			draw();

			const settling =
				Math.abs(light.tx - light.x) > 0.05 ||
				Math.abs(light.ty - light.y) > 0.05 ||
				Math.abs(light.vx) + Math.abs(light.vy) > 0.05 ||
				Math.abs((pointer.inside ? 1 : 0) - hover) > 0.002;
			const animated =
				!calm &&
				(s.noise > 0 ||
					s.gradientSpeed !== 0 ||
					(s.sway > 0 && s.speed > 0) ||
					(s.idle === 'drift' && !pointer.inside));
			const rippling = waves.some((value, i) => i % 4 === 3 && value > 0);
			if (settling || introProgress < 1 || rippling || animated) raf = requestAnimationFrame(tick);
		};

		wake = () => {
			if (raf || !inView || document.hidden) return;
			last = 0;
			raf = requestAnimationFrame(tick);
		};

		const resize = () => {
			view.width = Math.max(1, box.clientWidth);
			view.height = Math.max(1, box.clientHeight);
			view.ratio = Math.min(live.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * view.ratio));
			canvas.height = Math.max(1, Math.round(view.height * view.ratio));
			if (!light.ready) {
				light.ready = true;
				light.x = light.tx = view.width / 2;
				light.y = light.ty = view.height / 2;
			}
			draw();
			wake?.();
		};

		const locate = (event: PointerEvent) => {
			const rect = box.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};
		const onMove = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			Object.assign(pointer, { x, y, inside });
			if (inside) wake?.();
		};
		const onDown = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (!inside || still.matches || !live.ripple) return;
			waves.set([x * view.ratio, (view.height - y) * view.ratio, clock, 1], nextWave * 4);
			nextWave = (nextWave + 1) % MAX_WAVES;
			wake?.();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake?.();
		};
		const onVisibility = () => {
			last = 0;
			wake?.();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(box);
		const intersection = new IntersectionObserver((entries) => {
			inView = entries.some((entry) => entry.isIntersecting);
			if (inView) wake?.();
		});
		intersection.observe(box);
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerdown', onDown, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		return () => {
			cancelAnimationFrame(raf);
			wake = undefined;
			resizeObserver.disconnect();
			intersection.disconnect();
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onDown);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	$effect(() => {
		void live;
		wake?.();
	});
</script>

<div bind:this={box} class={['gradient-blinds', className]} style={boxStyle} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.gradient-blinds {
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
