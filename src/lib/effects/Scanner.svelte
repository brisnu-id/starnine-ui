<script module lang="ts">
	export type ScannerDirection = 'vertical' | 'horizontal' | 'diagonal';

	const PINGS = 6;
	const INTRO_SECONDS = 2;
	const directions: Record<ScannerDirection, number> = { vertical: 0, horizontal: 1, diagonal: 2 };

	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 uResolution;
uniform float uWave;
uniform float uSweep;
uniform float uSweepWidth;
uniform float uTrail;
uniform float uScale;
uniform float uFrequency;
uniform float uRipple;
uniform float uDensity;
uniform float uLineWidth;
uniform float uGlow;
uniform float uDirection;
uniform float uSpread;
uniform float uBrightness;
uniform float uVignette;
uniform float uOpacity;
uniform float uScanline;
uniform float uRatio;
uniform float uGrain;
uniform float uTime;
uniform vec2 uMouse;
uniform float uPresence;
uniform float uMouseRadius;
uniform float uMouseStrength;
uniform float uAttract;
uniform vec3 uPings[${PINGS}];
uniform float uIntro;
uniform float uLightMode;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;

out vec4 fragColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float signal(vec2 p, float t) {
  float w = sin(p.x * 1.3 + t * 0.7);
  w += sin(p.y * 1.7 - t * 0.52) * 0.8;
  w += sin((p.x + p.y) * 0.9 + t * 0.91) * 0.6;
  w += sin((p.x - p.y) * 1.53 - t * 0.63) * 0.42;
  return w * 0.35;
}

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

vec2 axes(vec2 p) {
  if (uDirection < 0.5) return vec2(p.y, p.x);
  if (uDirection < 1.5) return vec2(p.x, -p.y);
  return vec2((p.x + p.y) * 0.70710678, (p.x - p.y) * 0.70710678);
}

// anti-aliased line coverage that turns into an average once lines crowd below a pixel
float coverage(float lc, float width) {
  float fw = max(fwidth(lc), 1e-5);
  float dist = abs(fract(lc + 0.5) - 0.5) / fw;
  float crowd = smoothstep(0.2, 0.55, fw);
  float cover = clamp(width * 0.5 + 0.5 - dist, 0.0, 1.0) * min(width, 1.0);
  return mix(cover, min(width * fw, 1.0), crowd);
}

void main() {
  float zoom = max(uScale, 0.001);
  vec2 uv = (gl_FragCoord.xy * 2.0 - uResolution) / uResolution.y;
  vec2 p = uv / zoom;
  float coord = axes(p).x + signal(p * uFrequency, uWave) * uRipple;

  vec2 mp = uMouse / zoom;
  vec2 md = p - mp;
  float radius = max(uMouseRadius / zoom, 0.01);
  float lens = exp(-dot(md, md) / (radius * radius)) * uPresence;
  float mouseAxis = axes(mp).x + signal(mp * uFrequency, uWave) * uRipple;
  coord -= (coord - mouseAxis) * lens * uMouseStrength * mix(0.55, -0.9, uAttract);

  float pingLight = 0.0;
  for (int i = 0; i < ${PINGS}; i++) {
    vec3 ping = uPings[i];
    if (ping.z < 0.0) continue;
    float d = length(uv - ping.xy);
    float w = 0.12 + ping.z * 0.1;
    float band = exp(-((d - ping.z * 1.1) * (d - ping.z * 1.1)) / (w * w));
    float fade = exp(-ping.z * 0.9) * smoothstep(0.0, 0.12, ping.z);
    coord += band * fade * 0.018 / zoom;
    pingLight += band * fade;
  }

  float u = fract(uSweep - coord / max(uSweepWidth, 0.05));
  float lead = smoothstep(0.84, 1.0, u);
  lead *= lead;
  float sweep = max(exp(-u * mix(11.0, 1.8, clamp(uTrail, 0.0, 1.0))), lead);
  float head = max(exp(-u * 26.0), lead * lead * lead);

  float introFront = mix(-1.6, 1.6, smoother(uIntro)) / zoom;
  float reveal = 1.0 - smoothstep(introFront - 0.05, introFront + 0.3, coord);
  float introHead = exp(-abs(coord - introFront) * 14.0) * (1.0 - uIntro) * step(0.0001, 1.0 - uIntro);
  reveal = mix(reveal, 1.0, step(0.9999, uIntro));

  float lit = clamp(sweep * 0.86 + lens * uMouseStrength * 0.7 + pingLight * 0.9 + introHead, 0.0, 1.6);
  float hot = clamp(head + introHead + pingLight * 0.35, 0.0, 1.0);

  float lc = coord * uDensity;
  float width = uLineWidth * (1.0 + lit * 1.4 + hot * 0.9);
  float thread = 0.62 + 0.38 * hash(vec2(floor(lc + 0.5), 3.7));
  float fw = max(fwidth(lc), 1e-5);
  float split = uSpread * (0.5 + lit * 1.3) * fw;
  vec3 cover = vec3(coverage(lc + split, width), coverage(lc, width), coverage(lc - split, width));

  float dist = abs(fract(lc + 0.5) - 0.5) / fw;
  float halo = exp(-dist / (3.0 + uGlow * 9.0)) * (1.0 - smoothstep(0.2, 0.55, fw)) * uGlow * lit * 1.15;

  float base = 0.11 * reveal;
  float level = (base + lit * (1.0 - base)) * thread * uBrightness;

  vec3 tone = mix(mix(uColor1, uColor2, smoothstep(0.05, 0.75, lit)), uColor3, hot);
  vec3 haloTone = mix(uColor1, uColor2, 0.65);

  float vx = smoother((1.0 - abs(uv.x / (uResolution.x / uResolution.y))) / 0.6);
  float vy = smoother((1.0 - abs(uv.y)) / 0.6);
  float vignette = mix(1.0, vx * vy, uVignette);

  float alphaLine = max(max(cover.r, cover.g), cover.b) * level;
  float grain = (hash(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5) * uGrain;
  float scan = 1.0 - uScanline * 0.55 * (0.5 + 0.5 * cos(gl_FragCoord.y * 6.2831853 / (3.0 * uRatio)));

  if (uLightMode > 0.5) {
    float ink = clamp(alphaLine * vignette * scan, 0.0, 1.0);
    float wash = clamp(halo * 0.28 * vignette, 0.0, 1.0);
    float alpha = clamp(ink + wash * (1.0 - ink) + grain * 0.5 * ink, 0.0, 1.0) * uOpacity;
    vec3 col = (tone * ink + haloTone * wash * (1.0 - ink)) / max(ink + wash * (1.0 - ink), 1e-4);
    fragColor = vec4(col * alpha, alpha);
    return;
  }

  vec3 col = (tone * cover * level + haloTone * halo) * vignette * scan;
  float alpha = clamp(max(alphaLine, halo) * vignette * scan + grain * max(alphaLine, 0.04), 0.0, 1.0);
  col = min(clamp(col + grain * 0.6 * alpha, 0.0, 1.0), vec3(alpha));
  fragColor = vec4(col * uOpacity, alpha * uOpacity);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** A hex colour as 0..1 channels; white when it does not parse. */
	function rgb(hex: string) {
		let digits = hex.replace('#', '').trim();
		if (digits.length < 6) digits = [...digits.slice(0, 3)].map((c) => c + c).join('');
		const value = parseInt(digits.slice(0, 6), 16);
		return Number.isNaN(value) ? [1, 1, 1] : [value >> 16, (value >> 8) & 255, value & 255].map((c) => c / 255);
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
		/** Colour of the resting lines. */
		color1?: string;
		/** Colour the lines take as the scan lights them. */
		color2?: string;
		/** Colour of the hot scan head. */
		color3?: string;
		/** How fast the wave moves through the lines. */
		speed?: number;
		/** How fast the scan travels across. */
		sweepSpeed?: number;
		/** Distance between one scan and the next; larger leaves longer dark gaps. */
		sweepWidth?: number;
		/** Length of the afterglow behind the scan, 0 to 1. */
		trail?: number;
		reverse?: boolean;
		/** Zooms the whole pattern in or out. */
		scale?: number;
		/** How many waves fit across the field. */
		frequency?: number;
		/** How tall the waves are; 0 keeps the lines straight. */
		ripple?: number;
		/** How many lines fill the field. */
		bandDensity?: number;
		/** Width of the resting lines, in px; lit lines get thicker. */
		lineWidth?: number;
		glow?: number;
		/** Direction the scan travels in; the lines run across it. */
		scanDirection?: ScannerDirection;
		/** Colour fringes on the edges of lit lines, 0 to 1. */
		colorSpread?: number;
		brightness?: number;
		/** Fades the lines out toward the edges, 0 to 1. */
		vignette?: number;
		/** Fine horizontal CRT scanlines. */
		scanline?: boolean;
		/** How dark the scanlines are, 0 to 1. */
		scanlineIntensity?: number;
		grain?: boolean;
		grainIntensity?: number;
		/** 0 to 1. */
		opacity?: number;
		/** The lines bend around the cursor and light up near it. */
		mouseInteraction?: boolean;
		/** Size of the area around the cursor, in field units. */
		mouseRadius?: number;
		mouseStrength?: number;
		/** Lines part around the cursor, or pinch in toward it. */
		mouseMode?: 'repel' | 'attract';
		/** A click sends a ring of light out through the lines. */
		clickEffect?: 'ping' | 'none';
		/** Power the lines on with a first scan on mount. */
		intro?: boolean;
		/** Crisp ink for light backgrounds instead of glowing light. */
		lightMode?: boolean;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
	}

	let {
		color1 = '#19b378',
		color2 = '#6fddad',
		color3 = '#ffffff',
		speed = 0.5,
		sweepSpeed = 0.25,
		sweepWidth = 1.6,
		trail = 0.5,
		reverse = false,
		scale = 1.5,
		frequency = 2,
		ripple = 0.22,
		bandDensity = 11,
		lineWidth = 1.2,
		glow = 0.6,
		scanDirection = 'vertical',
		colorSpread = 0.7,
		brightness = 1,
		vignette = 0.3,
		scanline = true,
		scanlineIntensity = 0.5,
		grain = true,
		grainIntensity = 0.04,
		opacity = 1,
		mouseInteraction = true,
		mouseRadius = 0.5,
		mouseStrength = 0.7,
		mouseMode = 'repel',
		clickEffect = 'ping',
		intro = true,
		lightMode = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set once WebGL is up: re-size, redraw and restart the loop after a prop change
	let refresh = () => {};

	const settings = $derived({
		colors: [color1, color2, color3].map(rgb),
		speed,
		sweepSpeed: reverse ? -sweepSpeed : sweepSpeed,
		sweepWidth: Math.max(0.05, sweepWidth),
		trail: clamp(trail, 0, 1),
		scale: Math.max(0.05, scale),
		frequency,
		ripple,
		bandDensity: Math.max(0.5, bandDensity),
		lineWidth: Math.max(0.2, lineWidth),
		glow: Math.max(0, glow),
		direction: directions[scanDirection] ?? 0,
		colorSpread: clamp(colorSpread, 0, 1),
		brightness: Math.max(0, brightness),
		vignette: clamp(vignette, 0, 1),
		scanline: scanline ? clamp(scanlineIntensity, 0, 1) : 0,
		grain: grain ? Math.max(0, grainIntensity) : 0,
		opacity: clamp(opacity, 0, 1),
		mouseInteraction,
		mouseRadius: Math.max(0.05, mouseRadius),
		mouseStrength: Math.max(0, mouseStrength),
		attract: mouseMode === 'attract',
		ping: clickEffect === 'ping',
		intro,
		lightMode,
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

		const view = { width: 1, height: 1, ratio: 1 };
		const pointer = { x: 0, y: 0, inside: false };
		const lens = { x: 0, y: 0, presence: 0, placed: false };
		// x, y and age of each ping; a negative age is a free slot
		const pings = new Float32Array(PINGS * 3).fill(-1);
		let nextPing = 0;
		let wave = 0;
		let sweep = -0.39;
		let clock = 0;
		let powerOn = settings.intro && !still ? 0 : 1;
		let frame = 0;
		let last = 0;
		let quiet = 0;
		let onScreen = true;

		const toUv = (x: number, y: number) => [
			(x * 2 - view.width) / view.height,
			(view.height - y * 2) / view.height
		];

		const draw = () => {
			const s = settings;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(program);
			gl.uniform2f(u.uResolution, canvas.width, canvas.height);
			gl.uniform1f(u.uWave, wave);
			gl.uniform1f(u.uSweep, sweep);
			gl.uniform1f(u.uSweepWidth, s.sweepWidth);
			gl.uniform1f(u.uTrail, s.trail);
			gl.uniform1f(u.uScale, s.scale);
			gl.uniform1f(u.uFrequency, s.frequency);
			gl.uniform1f(u.uRipple, s.ripple);
			gl.uniform1f(u.uDensity, s.bandDensity);
			gl.uniform1f(u.uLineWidth, s.lineWidth * view.ratio);
			gl.uniform1f(u.uGlow, s.glow);
			gl.uniform1f(u.uDirection, s.direction);
			gl.uniform1f(u.uSpread, s.colorSpread);
			gl.uniform1f(u.uBrightness, s.brightness);
			gl.uniform1f(u.uVignette, s.vignette);
			gl.uniform1f(u.uOpacity, s.opacity);
			gl.uniform1f(u.uScanline, s.scanline);
			gl.uniform1f(u.uRatio, view.ratio);
			gl.uniform1f(u.uGrain, s.grain);
			gl.uniform1f(u.uTime, clock);
			gl.uniform2f(u.uMouse, lens.x, lens.y);
			gl.uniform1f(u.uPresence, s.mouseInteraction ? lens.presence : 0);
			gl.uniform1f(u.uMouseRadius, s.mouseRadius);
			gl.uniform1f(u.uMouseStrength, s.mouseStrength);
			gl.uniform1f(u.uAttract, s.attract ? 1 : 0);
			gl.uniform3fv(u.uPings, pings);
			gl.uniform1f(u.uIntro, powerOn);
			gl.uniform1f(u.uLightMode, s.lightMode ? 1 : 0);
			gl.uniform3fv(u.uColor1, s.colors[0]);
			gl.uniform3fv(u.uColor2, s.colors[1]);
			gl.uniform3fv(u.uColor3, s.colors[2]);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.bindVertexArray(vao);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!onScreen || document.hidden) return;
			const s = settings;
			const dt = last ? clamp((now - last) / 1000, 0, 1 / 20) : 1 / 60;
			last = now;
			clock += dt;
			if (!still) {
				wave += dt * s.speed;
				sweep += dt * s.sweepSpeed;
			}
			if (powerOn < 1) powerOn = Math.min(1, powerOn + dt / INTRO_SECONDS);
			const [tx, ty] = toUv(pointer.x, pointer.y);
			const follow = 1 - Math.exp(-dt / 0.09);
			lens.x += (tx - lens.x) * follow;
			lens.y += (ty - lens.y) * follow;
			const wanted = pointer.inside && s.mouseInteraction ? 1 : 0;
			lens.presence += (wanted - lens.presence) * (1 - Math.exp(-dt / 0.3));

			let busy =
				(!still && (s.speed !== 0 || s.sweepSpeed !== 0)) || powerOn < 1 || lens.presence > 0.001;
			for (let i = 2; i < pings.length; i += 3) {
				if (pings[i] < 0) continue;
				pings[i] += dt;
				if (pings[i] > 4) pings[i] = -1;
				else busy = true;
			}
			draw();
			// sleep once nothing has moved for half a second
			quiet = busy ? 0 : quiet + dt;
			if (quiet < 0.5) frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			quiet = 0;
			if (frame || !onScreen || document.hidden) return;
			last = 0;
			frame = requestAnimationFrame(tick);
		};

		const resize = () => {
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			view.ratio = Math.min(settings.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * view.ratio));
			canvas.height = Math.max(1, Math.round(view.height * view.ratio));
			draw();
			wake();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};

		// listen on the window so content laid over the field still steers it
		const onMove = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			const was = pointer.inside;
			pointer.inside = inside;
			if (inside) {
				Object.assign(pointer, { x, y });
				if (!was || !lens.placed) {
					[lens.x, lens.y] = toUv(x, y);
					lens.placed = true;
				}
			}
			if (inside || was) wake();
		};
		const onDown = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (!settings.ping || still || !inside) return;
			pings.set([...toUv(x, y), 0], nextPing * 3);
			nextPing = (nextPing + 1) % PINGS;
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};

		const sizes = new ResizeObserver(resize);
		sizes.observe(container);
		const visibility = new IntersectionObserver((entries) => {
			onScreen = entries.some((entry) => entry.isIntersecting);
			if (onScreen) wake();
		});
		visibility.observe(container);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', wake);
		resize();
		refresh = resize;

		return () => {
			refresh = () => {};
			cancelAnimationFrame(frame);
			sizes.disconnect();
			visibility.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', wake);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div bind:this={container} class={['scanner', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.scanner {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
