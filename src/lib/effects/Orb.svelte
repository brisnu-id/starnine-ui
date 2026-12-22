<script module lang="ts">
	const INTRO_SECONDS = 1.1;
	// distance from the eye to the ring plane when it is tilted
	const FOCAL = 3.2;

	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform float uRotation;
uniform vec2 uReach;
uniform float uNear;
uniform float uAwake;
uniform vec3 uBackground;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform float uScale;
uniform float uWobble;
uniform float uGlow;
uniform float uBleed;
uniform float uHighlight;
uniform float uSwirl;
uniform float uOrbit;
uniform vec2 uEcho;
uniform float uReveal;
uniform float uOpacity;
uniform float uTrail;
uniform vec2 uTilt;
out vec4 outColor;

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.11369, 0.13787));
  p3 += dot(p3, p3.yxz + 19.19);
  return -1.0 + 2.0 * fract(vec3(p3.x + p3.y, p3.x + p3.z, p3.y + p3.z) * p3.zyx);
}

float snoise3(vec3 p) {
  const float K1 = 0.333333333;
  const float K2 = 0.166666667;
  vec3 i = floor(p + (p.x + p.y + p.z) * K1);
  vec3 d0 = p - (i - (i.x + i.y + i.z) * K2);
  vec3 e = step(vec3(0.0), d0 - d0.yzx);
  vec3 i1 = e * (1.0 - e.zxy);
  vec3 i2 = 1.0 - e.zxy * (1.0 - e);
  vec3 d1 = d0 - (i1 - K2);
  vec3 d2 = d0 - (i2 - K1);
  vec3 d3 = d0 - 0.5;
  vec4 h = max(0.6 - vec4(dot(d0, d0), dot(d1, d1), dot(d2, d2), dot(d3, d3)), 0.0);
  vec4 n = h * h * h * h * vec4(dot(d0, hash33(i)), dot(d1, hash33(i + i1)), dot(d2, hash33(i + i2)), dot(d3, hash33(i + 1.0)));
  return dot(vec4(31.316), n);
}

float light1(float intensity, float attenuation, float dist) {
  return intensity / (1.0 + dist * attenuation);
}

float light2(float intensity, float attenuation, float dist) {
  return intensity / (1.0 + dist * dist * attenuation);
}

vec4 orb(vec2 uv) {
  float rawLen = length(uv);
  vec2 dir = rawLen > 0.0001 ? uv / rawLen : vec2(1.0, 0.0);
  // pull the side of the ring that faces the cursor outward
  float reachAmount = length(uReach);
  vec2 reachDir = reachAmount > 0.00001 ? uReach / reachAmount : vec2(1.0, 0.0);
  float facing = exp((dot(dir, reachDir) - 1.0) * 3.2);
  float len = max(rawLen - reachAmount * facing * smoothstep(0.25, 0.65, rawLen), 0.0);
  uv = dir * len;
  float ang = atan(dir.y, dir.x);
  float invLen = len > 0.0 ? 1.0 / len : 0.0;
  float near = facing * uNear;
  float bgLuminance = dot(uBackground, vec3(0.299, 0.587, 0.114));

  float n0 = snoise3(vec3(uv * 0.65, uTime * 0.5)) * 0.5 + 0.5;
  float r0 = mix(0.8 - 0.04 * uWobble, 0.8 + 0.04 * uWobble, n0);
  float d0 = distance(uv, (r0 * invLen) * uv);
  float v0 = light1(1.0, 10.0 / uGlow, d0) * smoothstep(r0 * 1.05, r0, len);
  float reach = max(uBleed, 0.04);
  float innerFade = smoothstep(r0 * (1.0 - 0.2 * reach), r0 * (1.0 - 0.05 * reach), len);
  v0 *= mix(innerFade, 1.0, bgLuminance * 0.7 * min(uBleed, 1.0));
  float body = smoothstep(0.8 - 0.2 * reach, 0.8, len);
  float cl = cos(ang + uSwirl) * 0.5 + 0.5;

  // the light that orbits the ring, with a tail behind it
  vec2 head = vec2(cos(uOrbit), sin(uOrbit));
  float d = distance(uv, head * r0);
  float lag = atan(head.x * dir.y - head.y * dir.x, dot(dir, head));
  float trail = uTrail > 0.0 ? smoothstep(0.0, 0.35, lag) * exp(-max(lag, 0.0) * 2.6 / uTrail) : 0.0;
  float v1 = (light2(1.5, 5.0, d) + trail * 0.6) * uHighlight * light1(1.0, 50.0, d0);
  float v2 = smoothstep(1.0, mix(0.6, 1.0, n0 * 0.5), len);
  float heat = pow(clamp(v0 * v2 * body / 0.82, 0.0, 1.0), 3.0);
  float bloom = light2(1.0, 160.0 / uGlow, max(len - r0, 0.0)) * smoothstep(0.4, 0.0, len - r0) * step(r0, len);

  vec3 colBase = mix(uColor1, uColor2, cl);
  float fadeAmount = mix(1.0, 0.1, bgLuminance);

  float echoD = abs(len - r0 - uEcho.x);
  float echo = light1(1.0, 60.0, echoD) * smoothstep(0.12, 0.0, echoD) * uEcho.y;

  vec3 darkCol = mix(uColor3, colBase, v0);
  darkCol = (darkCol + v1) * v2 * body * (1.0 + uAwake + near * 0.35) + mix(colBase, vec3(1.0), 0.25) * heat * (0.28 + near * 0.3);
  darkCol = clamp(darkCol + colBase * (bloom * 0.1 + echo), 0.0, 1.0);

  vec3 lightCol = (colBase + v1) * mix(1.0, v2 * body, fadeAmount);
  lightCol = mix(uBackground, lightCol, clamp(v0 + echo, 0.0, 1.0));
  lightCol = mix(lightCol, colBase, clamp(v0, 0.0, 1.0) * clamp(near * 0.4 + uAwake, 0.0, 0.6));
  lightCol = clamp(mix(lightCol, vec3(1.0), clamp(v1 * 0.35, 0.0, 0.6)), 0.0, 1.0);

  vec3 finalCol = mix(darkCol, lightCol, bgLuminance);
  float alpha = max(max(finalCol.r, finalCol.g), finalCol.b);
  return vec4(finalCol / (alpha + 1e-5), alpha);
}

// project a screen point onto the tilted ring plane
vec2 toPlane(vec2 p, out float hit) {
  float cx = cos(uTilt.x);
  float sx = sin(uTilt.x);
  float cy = cos(uTilt.y);
  float sy = sin(uTilt.y);
  vec3 normal = vec3(sy * cx, -sx, cy * cx);
  vec3 origin = vec3(0.0, 0.0, ${FOCAL.toFixed(1)});
  vec3 ray = vec3(p, -${FOCAL.toFixed(1)});
  float denom = dot(normal, ray);
  float t = -dot(normal, origin) / (abs(denom) > 0.00001 ? denom : -0.00001);
  hit = t > 0.0 ? 1.0 : 0.0;
  vec3 q = origin + ray * t;
  return vec2(dot(q, vec3(cy, 0.0, -sy)), dot(q, vec3(sy * sx, cx, cy * sx)));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - uResolution * 0.5) / min(uResolution.x, uResolution.y) * 2.0 * uScale;
  float hit = 1.0;
  if (abs(uTilt.x) + abs(uTilt.y) > 0.0001) uv = toPlane(uv, hit);
  float s = sin(uRotation);
  float c = cos(uRotation);
  vec4 col = orb(vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y));
  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  float alpha = clamp(col.a * hit * uReveal * uOpacity + dither, 0.0, 1.0);
  outColor = vec4(col.rgb * alpha * alpha, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smoothstep = (t: number) => t * t * (3 - 2 * t);

	/** Turns rgb around the YIQ hue circle. */
	function shiftHue([r, g, b]: number[], degrees: number) {
		if (!degrees) return [r, g, b];
		const angle = (degrees * Math.PI) / 180;
		const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
		const y = 0.299 * r + 0.587 * g + 0.114 * b;
		const i = 0.596 * r - 0.274 * g - 0.322 * b;
		const q = 0.211 * r - 0.523 * g + 0.312 * b;
		const [ni, nq] = [i * cos - q * sin, i * sin + q * cos];
		return [y + 0.956 * ni + 0.621 * nq, y - 0.272 * ni - 0.647 * nq, y - 1.106 * ni + 1.703 * nq];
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
			uniforms[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';

	interface Props {
		/** Two colours that swirl around the ring, then the deep colour of the glow inside it. Any CSS colour. */
		colors?: string[];
		/** Shifts the hue of every colour, in degrees. */
		hue?: number;
		/** What the orb sits on; a light colour switches it to a soft, filled style. */
		backgroundColor?: string;
		/** Size relative to the container, 0.1 to 3. */
		size?: number;
		/** How soft and wide the glow around the ring is. */
		glow?: number;
		/** How far the glow bleeds inward; 0 keeps a tight ring. */
		bleed?: number;
		/** How much the ring breathes and warps at rest. */
		wobble?: number;
		/** Brightness of the light that orbits the ring. */
		highlight?: number;
		/** Length of the tail behind the orbiting light; 0 removes it. */
		trail?: number;
		/** Tilts the ring back in perspective, in degrees; positive pushes the top away. */
		tiltX?: number;
		/** Turns the ring sideways in perspective, in degrees. */
		tiltY?: number;
		speed?: number;
		/** How far the ring reaches toward the cursor and how brightly it lights up there. */
		hoverIntensity?: number;
		rotateOnHover?: boolean;
		/** Keep the hover effect on without hovering. */
		forceHoverState?: boolean;
		/** The orbiting light swings toward the cursor while hovered. */
		followCursor?: boolean;
		/** A click on the orb makes it pulse and swirl. */
		clickPulse?: boolean;
		/** Power on with a spring and a swirl. */
		intro?: boolean;
		/** 0 to 1. */
		opacity?: number;
		paused?: boolean;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		colors = ['#3dca8f', '#976bfc', '#0a5539'],
		hue = 0,
		backgroundColor = '#000000',
		size = 1,
		glow = 1,
		bleed = 1,
		wobble = 1,
		highlight = 1,
		trail = 1,
		tiltX = 0,
		tiltY = 0,
		speed = 1,
		hoverIntensity = 1,
		rotateOnHover = true,
		forceHoverState = false,
		followCursor = true,
		clickPulse = true,
		intro = true,
		opacity = 1,
		paused = false,
		dpr,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set once WebGL is up: re-size, redraw and restart the loop after a prop change
	let refresh = () => {};

	const settings = $derived({
		colors: [colors[0] ?? '#3dca8f', colors[1] ?? colors[0] ?? '#976bfc', colors[2] ?? '#0a5539'],
		hue,
		backgroundColor,
		size: clamp(size, 0.1, 3),
		glow: clamp(glow, 0.1, 5),
		bleed: clamp(bleed, 0, 4),
		wobble: Math.max(0, wobble),
		highlight: Math.max(0, highlight),
		trail: Math.max(0, trail),
		tiltX: clamp(tiltX, -70, 70),
		tiltY: clamp(tiltY, -70, 70),
		speed,
		hoverIntensity: Math.max(0, hoverIntensity),
		rotateOnHover,
		forceHoverState,
		followCursor,
		clickPulse,
		intro,
		opacity: clamp(opacity, 0, 1),
		paused,
		dpr
	});

	$effect(() => {
		void settings;
		refresh();
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		const shader = gl && link(gl);
		if (!gl || !shader) return; // no WebGL2: leave the box empty
		const { program, uniforms: u } = shader;
		const vao = gl.createVertexArray();
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

		// any CSS colour, read back through a 1px 2D canvas
		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const parsed = new Map<string, number[]>();
		const rgb = (value: string) => {
			let channels = parsed.get(value);
			if (channels) return channels;
			channels = [0, 0, 0];
			if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#000000';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
				if (a) channels = [r / 255, g / 255, b / 255];
			}
			parsed.set(value, channels);
			return channels;
		};

		const view = { width: 1, height: 1 };
		const pointer = { x: 0, y: 0, inside: false };
		const playIntro = settings.intro && !still;
		const state = {
			time: 0,
			swirl: 0,
			orbit: 0,
			echo: 1,
			rotation: 0,
			hover: 0,
			near: 0,
			reach: [0, 0],
			reachSpeed: [0, 0],
			pulse: 0,
			pulseSpeed: 0,
			kick: playIntro ? 2.5 : 0,
			reveal: playIntro ? 0 : 1
		};
		let frame = 0;
		let last = 0;
		let onScreen = true;

		/** A container point in the orb's own space, where the ring sits at radius 0.8. */
		const toOrb = (x: number, y: number) => {
			const s = settings;
			const zoom = 1 / (s.size * (1 + state.pulse));
			const side = Math.min(view.width, view.height);
			let ux = ((x - view.width / 2) / side) * 2 * zoom;
			let uy = ((view.height / 2 - y) / side) * 2 * zoom;
			if (s.tiltX || s.tiltY) {
				const ax = (-s.tiltX * Math.PI) / 180;
				const ay = (s.tiltY * Math.PI) / 180;
				const [cx, sx, cy, sy] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay)];
				const normal = [sy * cx, -sx, cy * cx];
				const denom = normal[0] * ux + normal[1] * uy - normal[2] * FOCAL;
				const t = -(normal[2] * FOCAL) / (Math.abs(denom) > 0.00001 ? denom : -0.00001);
				if (t <= 0) return [99, 99];
				const [qx, qy, qz] = [ux * t, uy * t, FOCAL - FOCAL * t];
				ux = qx * cy - qz * sy;
				uy = qx * sy * sx + qy * cx + qz * cy * sx;
			}
			const [sin, cos] = [Math.sin(state.rotation), Math.cos(state.rotation)];
			return [cos * ux - sin * uy, sin * ux + cos * uy];
		};

		const render = () => {
			const s = settings;
			const [c1, c2, c3] = s.colors.map((value) => shiftHue(rgb(value), s.hue));
			// overshooting spring for the intro, then a smoothstep fade
			const back = state.reveal - 1;
			const grow = 1 + 2.2 * back ** 3 + 1.2 * back ** 2;
			const shown = smoothstep(Math.min(1, state.reveal / 0.55));
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(program);
			gl.bindVertexArray(vao);
			gl.uniform2f(u.uResolution, canvas.width, canvas.height);
			gl.uniform1f(u.uTime, state.time);
			gl.uniform2fv(u.uReach, state.reach);
			gl.uniform1f(u.uNear, state.near);
			gl.uniform1f(u.uAwake, state.hover * s.hoverIntensity * 0.18);
			gl.uniform1f(u.uRotation, state.rotation);
			gl.uniform3fv(u.uBackground, rgb(s.backgroundColor));
			gl.uniform3fv(u.uColor1, c1);
			gl.uniform3fv(u.uColor2, c2);
			gl.uniform3fv(u.uColor3, c3);
			gl.uniform1f(u.uScale, 1 / (s.size * (1 + state.pulse) * (0.62 + 0.38 * grow)));
			gl.uniform1f(u.uWobble, s.wobble);
			gl.uniform1f(u.uGlow, s.glow);
			gl.uniform1f(u.uBleed, s.bleed);
			gl.uniform1f(u.uHighlight, s.highlight);
			gl.uniform2f(u.uEcho, state.echo * 0.55, state.echo < 1 ? (1 - state.echo) ** 2 : 0);
			gl.uniform1f(u.uSwirl, state.swirl);
			gl.uniform1f(u.uOrbit, state.orbit);
			gl.uniform1f(u.uReveal, shown);
			gl.uniform1f(u.uOpacity, s.opacity);
			gl.uniform1f(u.uTrail, s.trail);
			gl.uniform2f(u.uTilt, (-s.tiltX * Math.PI) / 180, (s.tiltY * Math.PI) / 180);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!onScreen || document.hidden) return;
			const s = settings;
			const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
			last = now;
			if (s.paused) {
				state.reveal = 1;
				render();
				last = 0;
				return;
			}
			// with reduced motion the orb holds still and ignores the cursor
			const motion = still ? 0 : 1;
			const [px, py] = toOrb(pointer.x, pointer.y);
			const distance = Math.hypot(px, py);
			const region = pointer.inside && motion ? clamp((1.45 - distance) / 0.4, 0, 1) : 0;
			const zone = smoothstep(region);
			const aimed = zone * clamp((distance - 0.15) / 0.45, 0, 1);
			state.hover += ((s.forceHoverState ? 1 : zone) - state.hover) * (1 - Math.exp(-dt / 0.16));

			// the reach is a damped spring toward the cursor
			const reach = 0.075 * s.hoverIntensity * aimed;
			const goal = distance > 0.0001 ? [(px / distance) * reach, (py / distance) * reach] : [0, 0];
			for (const axis of [0, 1]) {
				state.reachSpeed[axis] += (70 * (goal[axis] - state.reach[axis]) - 7 * state.reachSpeed[axis]) * dt;
				state.reach[axis] += state.reachSpeed[axis] * dt;
			}
			state.near += (aimed * s.hoverIntensity - state.near) * (1 - Math.exp(-dt / 0.12));

			const step = dt * s.speed * motion;
			state.time += step;
			state.swirl += step * 2 * (1 + state.kick);
			state.echo = Math.min(1, state.echo + dt / 1.2);
			if (s.rotateOnHover) state.rotation += dt * 0.3 * state.hover * motion;

			if (s.followCursor && zone > 0.5 && motion) {
				const aim = Math.atan2(py, px);
				state.orbit += Math.atan2(Math.sin(aim - state.orbit), Math.cos(aim - state.orbit)) * (1 - Math.exp(-dt * 6));
			} else {
				state.orbit -= step;
			}
			state.orbit = Math.atan2(Math.sin(state.orbit), Math.cos(state.orbit));

			state.pulseSpeed += (-170 * state.pulse - 11 * state.pulseSpeed) * dt;
			state.pulse += state.pulseSpeed * dt;
			state.kick *= Math.exp(-dt * 2.5);
			state.reveal = !s.intro || still ? 1 : Math.min(1, state.reveal + dt / INTRO_SECONDS);

			render();
			frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const resize = () => {
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			const ratio = Math.min(settings.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * ratio));
			canvas.height = Math.max(1, Math.round(view.height * ratio));
			render();
			wake();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.inside =
				pointer.x >= 0 && pointer.y >= 0 && pointer.x <= rect.width && pointer.y <= rect.height;
		};

		// listen on the window so content laid over the orb still steers it
		const onMove = (event: PointerEvent) => {
			locate(event);
			if (!settings.paused) wake();
		};
		const onDown = (event: PointerEvent) => {
			const s = settings;
			locate(event);
			if (!pointer.inside || !s.clickPulse || s.paused || still) return;
			if (Math.hypot(...toOrb(pointer.x, pointer.y)) > 1) return;
			state.pulseSpeed += 0.9;
			state.kick = 2.2;
			state.echo = 0;
			wake();
		};
		// a touch does not hover once it lifts
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};
		const onLeave = () => (pointer.inside = false);
		const onVisibility = () => {
			last = 0;
			wake();
		};

		const sizes = new ResizeObserver(resize);
		sizes.observe(container);
		const visibility = new IntersectionObserver((entries) => {
			onScreen = entries.some((entry) => entry.isIntersecting);
			if (onScreen) onVisibility();
		});
		visibility.observe(container);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('pointercancel', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();
		refresh = resize;

		return () => {
			refresh = () => {};
			cancelAnimationFrame(frame);
			sizes.disconnect();
			visibility.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div bind:this={container} class={['orb', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.orb {
		position: relative;
		z-index: 0;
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
