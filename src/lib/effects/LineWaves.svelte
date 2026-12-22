<script module lang="ts">
	const PIXEL_BUDGET = 2.4e6;
	const MAX_RIPPLES = 4;

	const VERTEX = `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() { gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0); }`;

	const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uPixel;
uniform float uTime;
uniform float uLines;
uniform float uWidth;
uniform float uGlow;
uniform float uBrightness;
uniform float uHighlight;
uniform float uHighlightWidth;
uniform float uWarp;
uniform float uScale;
uniform float uRotation;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform float uCycle;
uniform float uEdge;
uniform vec4 uMouse;
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform float uReveal;
uniform float uLight;
uniform float uOpacity;
out vec4 fragColor;

vec2 rotate(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x), w.y);
}

float ramp(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

// vertical offset that bends the straight lines into waves
float bend(vec2 p, float t) {
  vec2 q = p * 2.0 / uScale;
  float w = 0.6 * sin(q.x * 0.55 + t * 0.4 + 0.6 * sin(q.y * 0.9 - t * 0.28));
  w += 0.21 * sin(q.x * 1.3 - t * 0.33 + q.y * 0.8 + 1.3);
  w += 0.12 * sin(q.y * 2.3 + q.x * 0.9 - t * 0.37 + 0.4);
  return w * uWarp * uScale * 0.46;
}

// the drifting band of light
float river(vec2 p, float y, float t) {
  float drift = 0.7 * (0.18 * sin(p.x * 1.6 - t * 0.33 + 0.7) + 0.1 * sin(p.x * 3.1 + t * 0.21));
  float center = 0.5 * (0.2 * sin(t * 0.17) + 0.08 * sin(t * 0.29 + 1.3));
  float width = 0.13 * uHighlightWidth;
  float near = (y - center - drift) / width;
  float far = (y + 0.22 * sin(t * 0.13 + 2.0) - drift * 0.6 + 0.3) / (width * 0.55);
  return max(exp(-near * near), exp(-far * far) * 0.7);
}

vec3 palette(float x) {
  x = fract(x) * 3.0;
  if (x < 1.0) return mix(uColor1, uColor2, smoothstep(0.0, 1.0, x));
  if (x < 2.0) return mix(uColor2, uColor3, smoothstep(1.0, 2.0, x));
  return mix(uColor3, uColor1, smoothstep(2.0, 3.0, x));
}

void main() {
  float aspect = uResolution.x / uResolution.y;
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 p = rotate((gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y, uRotation);
  float t = uTime;

  vec2 mouse = rotate(uMouse.xy, uRotation);
  vec2 toMouse = p - mouse;
  float lens = exp(-dot(toMouse, toMouse) / (uMouse.w * uMouse.w));
  p.y -= (p.y - mouse.y) * lens * uMouse.z;

  float ring = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 ripple = uRipples[i];
    if (ripple.w <= 0.0) continue;
    float x = (length(p - rotate(ripple.xy, uRotation)) - ripple.z * 0.6) / 0.08;
    float fade = exp(-ripple.z * 1.3) * smoothstep(0.0, 0.12, ripple.z);
    float bump = exp(-x * x);
    p.y -= x * bump * 0.07 * fade;
    ring += bump * fade;
  }

  float y = p.y + bend(p, t);
  float phi = y * uLines;
  float fw = max(fwidth(phi), 1e-5);
  float crowd = smoothstep(0.18, 0.5, fw);

  float fold = smoothstep(1.3, 2.2, fw * uResolution.y / uLines);
  float shimmer = mix(1.0, smoothstep(0.15, 0.85, noise(vec2(y * 1.6 + t * 0.07, p.x * 0.55 - t * 0.22))), 0.5);
  float lit = max(river(p, y, t), fold * 0.9) * shimmer;
  float light = mix(1.0, 0.07 + 0.93 * lit, uHighlight);
  light += (1.0 - light) * min(lens * step(0.0001, uMouse.z) * 0.9 + ring * 0.6, 1.0);

  float dist = abs(fract(phi + 0.5) - 0.5) / fw;
  float width = uWidth * uPixel * (1.0 + mix(1.5, 0.6, uLight) * lit * uHighlight);
  float cover = clamp(min(dist + width * 0.5, 0.5) - max(dist - width * 0.5, -0.5), 0.0, 1.0);
  cover = mix(cover, min(width * fw, 1.0), crowd);
  float halo = exp(-dist / (2.2 * uPixel)) * (1.0 - crowd) * uGlow;
  float thread = mix(1.0, 0.55 + 0.45 * hash(vec2(floor(phi + 0.5), 7.3)), 0.45 * (1.0 - crowd));

  float span = 0.5 * sqrt(aspect * aspect + 1.0);
  float sweep = -span + (2.0 * span + 0.6) * uReveal;
  float reveal = 1.0 - smoothstep(sweep - 0.6, sweep, p.x);

  float edge = 1.0;
  if (uEdge > 0.0) {
    float ex = min(uv.x, 1.0 - uv.x) * aspect;
    float ey = min(uv.y, 1.0 - uv.y);
    edge = ramp(0.0, uEdge * 0.5, ex) * ramp(0.0, uEdge * 0.5, ey);
  }

  vec3 tint = palette(y * 0.3 + p.x * 0.2 + uCycle);
  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;

  if (uLight > 0.5) {
    // the same hue as a deeper ink, so the lines read on a light page
    float low = min(tint.r, min(tint.g, tint.b));
    float chroma = max(tint.r, max(tint.g, tint.b)) - low;
    vec3 hue = (tint - low) / max(chroma, 1e-3);
    vec3 ink = mix(vec3(0.08), hue * 0.56 + 0.06, smoothstep(0.04, 0.2, chroma));
    float alpha = (cover + halo * 0.35) * thread * light * uBrightness * reveal * edge * 0.78 * uOpacity;
    alpha = clamp(alpha + grain, 0.0, 1.0);
    fragColor = vec4(ink * alpha, alpha);
    return;
  }

  float strength = (cover + halo) * thread * light * uBrightness * reveal * edge;
  vec3 color = clamp(tint * strength * uOpacity, 0.0, 1.0);
  float alpha = max(color.r, max(color.g, color.b));
  fragColor = vec4(min(clamp(color + grain, 0.0, 1.0), vec3(alpha)), alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Hex (#rgb, #rrggbb) or rgb()/rgba() to 0-1 channels; anything else is white. */
	function parseColor(value: string) {
		const text = String(value ?? '').trim();
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)?.[1];
		if (hex) {
			const full = hex.length === 3 ? hex.replace(/./g, (digit) => digit + digit) : hex;
			return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
		}
		const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
		if (rgb) return rgb.slice(1, 4).map((channel) => clamp(parseFloat(channel) / 255, 0, 1));
		return [1, 1, 1];
	}

	function link(gl: WebGL2RenderingContext) {
		const program = gl.createProgram();
		if (!program) return null;
		for (const [type, source] of [
			[gl.VERTEX_SHADER, VERTEX],
			[gl.FRAGMENT_SHADER, FRAGMENT]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)!.name;
			uniforms[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** The lines blend through these three colours, as hex or rgb(). */
		color1?: string;
		color2?: string;
		color3?: string;
		/** How fast the colours drift across the lines; 0 keeps them in place. */
		colorCycleSpeed?: number;
		/** How fast the waves flow; 0 freezes them. */
		speed?: number;
		/** Lines across the height of the box. */
		lineCount?: number;
		/** In px. */
		lineWidth?: number;
		/** Soft glow around each line. */
		glow?: number;
		brightness?: number;
		/** Strength of the drifting band of light, 0 to 1; 0 lights every line evenly. */
		highlight?: number;
		/** Width of the band of light. */
		highlightWidth?: number;
		/** How strongly the lines bend. */
		warpIntensity?: number;
		/** Size of the waves; higher is broader. */
		warpScale?: number;
		/** Angle of the lines, in degrees. */
		rotation?: number;
		/** Fade the lines out towards the edges, 0 to 1. */
		edgeFade?: number;
		/** The lines part and light up around the cursor. */
		enableMouseInteraction?: boolean;
		mouseInfluence?: number;
		/** A click sends a wave rolling out through the lines. */
		clickRipple?: boolean;
		/** Draw the lines in across the box on mount. */
		intro?: boolean;
		/** Ink lines for light backgrounds. */
		lightMode?: boolean;
		/** 0 to 1. */
		opacity?: number;
		maxDevicePixelRatio?: number;
	}

	let {
		color1 = '#19b378',
		color2 = '#6fddad',
		color3 = '#d0f6e4',
		colorCycleSpeed = 1,
		speed = 0.3,
		lineCount = 72,
		lineWidth = 1.3,
		glow = 0.6,
		brightness = 1,
		highlight = 1,
		highlightWidth = 1,
		warpIntensity = 1,
		warpScale = 1,
		rotation = -33,
		edgeFade = 0,
		enableMouseInteraction = true,
		mouseInfluence = 2,
		clickRipple = true,
		intro = true,
		lightMode = false,
		opacity = 1,
		maxDevicePixelRatio = 2,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let refresh = () => {};

	const config = $derived({
		colors: [color1, color2, color3].map(parseColor),
		cycleSpeed: colorCycleSpeed,
		speed: Math.max(0, speed),
		lines: clamp(lineCount, 2, 400),
		width: clamp(lineWidth, 0.25, 12),
		glow: Math.max(0, glow),
		brightness: Math.max(0, brightness),
		highlight: clamp(highlight, 0, 1),
		highlightWidth: clamp(highlightWidth, 0.2, 5),
		warp: clamp(warpIntensity, 0, 3),
		scale: clamp(warpScale, 0.2, 4),
		rotation: (rotation * Math.PI) / 180,
		edge: clamp(edgeFade, 0, 1),
		mouse: enableMouseInteraction,
		influence: clamp(mouseInfluence, 0, 3),
		clickRipple,
		intro,
		light: lightMode,
		opacity: clamp(opacity, 0, 1),
		maxRatio: clamp(maxDevicePixelRatio, 0.5, 3)
	});

	function start() {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false });
		const shader = gl && link(gl);
		if (!gl || !shader) return; // no WebGL2: leave the box empty
		canvas.setAttribute('aria-hidden', 'true');
		container.append(canvas);

		const u = shader.uniforms;
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const size = { width: 1, height: 1, ratio: 1 };
		const pointer = { x: 0, y: 0, inside: false };
		const lens = { x: 0, y: 0, presence: 0, ready: false };
		const ripples: { x: number; y: number; age: number }[] = [];
		const rippleData = new Float32Array(MAX_RIPPLES * 4);
		let time = Math.random() * 60;
		let cycle = 0;
		let reveal = config.intro && !reduce ? 0 : 1;
		let frame = 0;
		let last = 0;
		let visible = true;
		let resizePending = true;

		const applyResize = () => {
			const rect = container.getBoundingClientRect();
			const width = Math.max(1, rect.width);
			const height = Math.max(1, rect.height);
			const ratio = Math.min(
				devicePixelRatio || 1,
				config.maxRatio,
				Math.sqrt(PIXEL_BUDGET / (width * height))
			);
			canvas.width = Math.max(1, Math.round(width * ratio));
			canvas.height = Math.max(1, Math.round(height * ratio));
			Object.assign(size, { width, height, ratio: canvas.width / width });
		};

		// container px to the shader's space: centred, one unit per box height, y up
		const toField = (x: number, y: number) => [
			(x - size.width / 2) / size.height,
			(size.height / 2 - y) / size.height
		];

		const tick = (now: number) => {
			frame = 0;
			if (resizePending) {
				resizePending = false;
				applyResize();
			}
			const c = config;
			const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
			last = Math.max(last, now);
			time += dt * c.speed * 2.5 * (reduce ? 0.25 : 1);
			cycle += dt * c.speed * c.cycleSpeed * 0.05;
			if (reveal < 1) reveal = Math.min(1, reveal + dt / 1.8);

			const tracking = c.mouse && pointer.inside && !reduce;
			if (tracking) {
				const [x, y] = toField(pointer.x, pointer.y);
				if (!lens.ready) Object.assign(lens, { x, y, ready: true });
				const follow = 1 - Math.exp(-dt * 10);
				lens.x += (x - lens.x) * follow;
				lens.y += (y - lens.y) * follow;
			}
			const presence = tracking ? 1 : 0;
			lens.presence += (presence - lens.presence) * (1 - Math.exp(-dt * 5));
			if (lens.presence < 0.002 && !tracking) lens.ready = false;

			for (let i = ripples.length - 1; i >= 0; i--)
				if ((ripples[i].age += dt) > 2.6) ripples.splice(i, 1);
			rippleData.fill(0);
			ripples.forEach((ripple, i) => rippleData.set([ripple.x, ripple.y, ripple.age, 1], i * 4));

			const eased = 1 - Math.pow(1 - reveal, 3);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(shader.program);
			gl.uniform2f(u.uResolution, canvas.width, canvas.height);
			gl.uniform1f(u.uPixel, size.ratio);
			gl.uniform1f(u.uTime, time);
			gl.uniform1f(u.uLines, c.lines);
			gl.uniform1f(u.uWidth, c.width);
			gl.uniform1f(u.uGlow, c.glow);
			gl.uniform1f(u.uBrightness, c.brightness);
			gl.uniform1f(u.uHighlight, c.highlight);
			gl.uniform1f(u.uHighlightWidth, c.highlightWidth);
			gl.uniform1f(u.uWarp, c.warp * (0.25 + 0.75 * eased));
			gl.uniform1f(u.uScale, c.scale);
			gl.uniform1f(u.uRotation, c.rotation);
			gl.uniform3fv(u.uColor1, c.colors[0]);
			gl.uniform3fv(u.uColor2, c.colors[1]);
			gl.uniform3fv(u.uColor3, c.colors[2]);
			gl.uniform1f(u.uCycle, cycle);
			gl.uniform1f(u.uEdge, c.edge);
			gl.uniform4f(u.uMouse, lens.x, lens.y, lens.presence * c.influence * 0.16, 0.2);
			gl.uniform4fv(u.uRipples, rippleData);
			gl.uniform1f(u.uReveal, eased);
			gl.uniform1f(u.uLight, c.light ? 1 : 0);
			gl.uniform1f(u.uOpacity, c.opacity);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			const settling = Math.abs(presence - lens.presence) > 0.002;
			const busy =
				(c.speed > 0 && !reduce) || reveal < 1 || settling || ripples.length > 0 || tracking;
			if (busy && visible && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (frame || !visible || document.hidden) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};
		const resize = () => {
			resizePending = true;
			wake();
		};
		refresh = resize;

		// listen on the window so content laid over the background does not block the cursor
		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};
		const onMove = (event: PointerEvent) => {
			Object.assign(pointer, locate(event));
			wake();
		};
		const onDown = (event: PointerEvent) => {
			const spot = locate(event);
			if (!spot.inside || !config.clickRipple || reduce) return;
			const [x, y] = toField(spot.x, spot.y);
			ripples.push({ x, y, age: 0 });
			if (ripples.length > MAX_RIPPLES) ripples.shift();
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') onLeave();
		};
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('pointercancel', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', wake);

		const resizer = new ResizeObserver(resize);
		resizer.observe(container);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			wake();
		});
		watcher.observe(container);
		wake();

		return () => {
			cancelAnimationFrame(frame);
			refresh = () => {};
			resizer.disconnect();
			watcher.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', wake);
			gl.deleteProgram(shader.program);
			canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	}

	$effect(() => untrack(start));

	$effect(() => {
		void config;
		refresh();
	});
</script>

<div bind:this={container} class={['line-waves', className]} {...rest}></div>

<style>
	.line-waves {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.line-waves :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
