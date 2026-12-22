<script module lang="ts">
	export type SpecularButtonSize = 'sm' | 'md' | 'lg';

	/** Extra px around the button that the canvas covers, so the glow can spill out. */
	const MARGIN = 24;
	const TURN = Math.PI * 2;

	// `#version` has to be the very first thing in a GLSL ES 3.00 source
	const vertex = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

	// The rim is a rounded box seen in pixels around its centre. `loopPosition` unrolls the outline to 0..1,
	// so a light lobe can travel along it; the lobe and its mirror brighten a thin band at the edge.
	const fragment = `#version 300 es
precision highp float;
uniform vec2 uCenter;
uniform vec2 uHalf;
uniform float uRadius;
uniform float uPx;
uniform float uSpot;
uniform vec2 uEntry;
uniform vec3 uLine;
uniform vec3 uBase;
uniform float uIntensity;
uniform vec2 uWindow;
uniform float uThickness;
uniform float uGlow;
out vec4 outColor;

float roundedBox(vec2 p, vec2 b, float r) {
	vec2 q = abs(p) - b + r;
	return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float loopPosition(vec2 p, vec2 b, float r) {
	vec2 inner = b - r;
	float arc = 1.5707963 * r;
	float quarter = inner.x + inner.y + arc;
	vec2 a = abs(p);
	vec2 q = a - inner;
	float s = q.x > 0.0 && q.y > 0.0
		? inner.y + atan(q.y, q.x) * r
		: (q.x > q.y ? min(a.y, inner.y) : inner.y + arc + inner.x - min(a.x, inner.x));
	if (p.x < 0.0) s = p.y >= 0.0 ? 2.0 * quarter - s : 2.0 * quarter + s;
	else if (p.y < 0.0) s = 4.0 * quarter - s;
	return s / max(4.0 * quarter, 0.0001);
}

float lobe(float position, float center) {
	float gap = abs(fract(position - center + 0.5) - 0.5);
	return 1.0 - smoothstep(uWindow.x, uWindow.x + uWindow.y, gap);
}

void main() {
	vec2 p = gl_FragCoord.xy - uCenter;
	float d = roundedBox(p, uHalf, uRadius);
	float position = loopPosition(p, uHalf, uRadius);
	float key = lobe(position, uSpot);
	float back = lobe(position, uSpot + 0.5);
	float streak = key + back * 0.45;
	float width = max(uThickness * uPx * mix(1.0, max(key, back), 0.6), 0.35);
	float band = smoothstep(-width - 0.6, -width + 0.6, d) * (1.0 - smoothstep(-0.6, 0.6, d));
	float hair = smoothstep(-uPx - 0.6, -uPx + 0.6, d) * (1.0 - smoothstep(-0.6, 0.6, d));
	float inside = 1.0 - smoothstep(-0.6, 0.6, d);
	vec2 pool = (p - uEntry) / (uHalf.y * vec2(1.6, 1.1));
	float glow = streak * 0.2 * exp(-abs(d + width * 0.5) / (5.0 * uPx)) + inside * 0.08 * exp(-dot(pool, pool));
	float light = clamp((band * streak + glow * uGlow) * uIntensity, 0.0, 1.0);
	vec4 base = vec4(uBase, 1.0) * hair * 0.6;
	outColor = vec4(uLine, 1.0) * light + base * (1.0 - light);
}`;

	const uniformNames = [
		'uCenter',
		'uHalf',
		'uRadius',
		'uPx',
		'uSpot',
		'uEntry',
		'uLine',
		'uBase',
		'uIntensity',
		'uWindow',
		'uThickness',
		'uGlow'
	];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const wrap = (value: number) => value - Math.floor(value);

	/** Where on the outline (0..1, counter-clockwise from the right edge) the point nearest to (x, y) lies. */
	function loopPosition(x: number, y: number, halfX: number, halfY: number, radius: number) {
		const innerX = halfX - radius;
		const innerY = halfY - radius;
		const arc = (Math.PI / 2) * radius;
		const quarter = innerX + innerY + arc;
		const qx = Math.abs(x) - innerX;
		const qy = Math.abs(y) - innerY;
		let s: number;
		if (qx > 0 && qy > 0) s = innerY + Math.atan2(qy, qx) * radius;
		else if (qx > qy) s = Math.min(Math.abs(y), innerY);
		else s = innerY + arc + innerX - Math.min(Math.abs(x), innerX);
		if (x < 0) s = y >= 0 ? 2 * quarter - s : 2 * quarter + s;
		else if (y < 0) s = 4 * quarter - s;
		return wrap(s / Math.max(4 * quarter, 0.0001));
	}

	/** Inverse of `loopPosition`: the point on the outline at a given position. */
	function rimPoint(position: number, halfX: number, halfY: number, radius: number): [number, number] {
		const innerX = halfX - radius;
		const innerY = halfY - radius;
		const arc = (Math.PI / 2) * radius;
		const quarter = innerX + innerY + arc;
		let s = wrap(position) * 4 * quarter;
		let signX = 1;
		let signY = 1;
		if (s > 3 * quarter) {
			s = 4 * quarter - s;
			signY = -1;
		} else if (s > 2 * quarter) {
			s -= 2 * quarter;
			signX = signY = -1;
		} else if (s > quarter) {
			s = 2 * quarter - s;
			signX = -1;
		}
		if (s <= innerY) return [halfX * signX, s * signY];
		if (s <= innerY + arc) {
			const angle = (s - innerY) / Math.max(radius, 0.0001);
			return [(innerX + Math.cos(angle) * radius) * signX, (innerY + Math.sin(angle) * radius) * signY];
		}
		return [(innerX - (s - innerY - arc)) * signX, halfY * signY];
	}

	function compile(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	function link(gl: WebGL2RenderingContext) {
		const vert = compile(gl, gl.VERTEX_SHADER, vertex);
		const frag = compile(gl, gl.FRAGMENT_SHADER, fragment);
		const program = gl.createProgram();
		if (!vert || !frag || !program) return null;
		gl.attachShader(program, vert);
		gl.attachShader(program, frag);
		gl.bindAttribLocation(program, 0, 'position');
		gl.linkProgram(program);
		gl.deleteShader(vert);
		gl.deleteShader(frag);
		if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
		gl.deleteProgram(program);
		return null;
	}

	const kebab = (key: string) =>
		key.startsWith('--') ? key : key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Props extends Omit<
		HTMLButtonAttributes,
		'children' | 'type' | 'style' | 'class' | 'disabled'
	> {
		children?: Snippet;
		size?: SpecularButtonSize;
		/** Corner radius, in px. */
		radius?: number;
		/** Fill of the glass, any CSS colour. */
		tint?: string;
		/** 0 to 1. */
		tintOpacity?: number;
		/** Blur of what is behind the button, in px. */
		blur?: number;
		/** Any CSS colour. */
		textColor?: string;
		/** Colour of the light on the edge, as a hex or rgb() colour. */
		lineColor?: string;
		/** Colour of the faint edge at rest, as a hex or rgb() colour. */
		baseColor?: string;
		/** Brightness of the light when it is fully on. */
		intensity?: number;
		/** Share of the full light that stays on while the pointer is away, 0 to 1. */
		idleIntensity?: number;
		/** Angular size of the bright core, in degrees of the outline. */
		shineSize?: number;
		/** Angular length of the fade around the core, in degrees. */
		shineFade?: number;
		/** Width of the lit edge, in px. */
		thickness?: number;
		/** Strength of the soft glow around the lit spot. */
		glow?: number;
		/** Radians per second when `autoAnimate` circles the light. */
		speed?: number;
		/** Aim the light at the pointer. */
		followMouse?: boolean;
		/** How close the pointer must be before the light wakes, in px. */
		proximity?: number;
		/** Keep the light circling instead of waiting for the pointer. */
		autoAnimate?: boolean;
		disabled?: boolean;
		onClick?: (event: MouseEvent) => void;
		class?: string;
		/** Same as `class`, kept for compatibility. */
		className?: string;
		type?: 'button' | 'submit' | 'reset';
		style?: string | Record<string, string | number | undefined | null>;
	}

	let {
		children,
		size = 'lg',
		radius = 18,
		tint = '#ffffff',
		tintOpacity = 0.04,
		blur = 0,
		textColor = '#ffffff',
		lineColor = '#a3eccb',
		baseColor = '#0f8a5b',
		intensity = 1,
		idleIntensity = 0.35,
		shineSize = 10,
		shineFade = 34,
		thickness = 1.2,
		glow = 1,
		speed = 0.35,
		followMouse = true,
		proximity = 250,
		autoAnimate = false,
		disabled = false,
		onClick,
		class: klass,
		className,
		type = 'button',
		style,
		...rest
	}: Props = $props();

	let button: HTMLButtonElement;
	let canvas: HTMLCanvasElement;
	let wake = () => {};

	/** Everything the render loop reads each frame, so prop changes take effect without remounting. */
	const look = $derived({
		radius: Math.max(0, radius),
		lineColor,
		baseColor,
		intensity: Math.max(0, intensity),
		idleIntensity: clamp(idleIntensity, 0, 1),
		shineSize: Math.max(0, shineSize),
		shineFade: Math.max(0, shineFade),
		thickness: Math.max(0, thickness),
		glow: Math.max(0, glow),
		speed,
		followMouse,
		proximity: Math.max(1, proximity),
		autoAnimate,
		disabled
	});

	const inlineStyle = $derived(
		typeof style === 'object' && style
			? Object.entries(style)
					.filter(([, value]) => value !== undefined && value !== null && value !== '')
					.map(([key, value]) => `${kebab(key)}: ${value}`)
					.join('; ')
			: style
	);

	$effect(() => {
		void [look, size, blur, tint, tintOpacity, textColor];
		wake();
	});

	$effect(() => {
		return untrack(() => {
			const gl = canvas.getContext('webgl2', {
				alpha: true,
				premultipliedAlpha: true,
				antialias: false,
				depth: false,
				stencil: false
			});
			const program = gl && link(gl);
			if (!gl || !program) return; // no WebGL2: the button stays plain glass

			const uniform = Object.fromEntries(
				uniformNames.map((name) => [name, gl.getUniformLocation(program, name)])
			);
			const buffer = gl.createBuffer();
			const vao = gl.createVertexArray();
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
			gl.bindVertexArray(null);

			// any CSS colour goes through a 1px canvas to become rgb
			const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
			const colours = new Map<string, number[]>();
			const rgb = (value: string) => {
				let known = colours.get(value);
				if (known) return known;
				known = [1, 1, 1];
				if (probe) {
					probe.fillStyle = '#000000';
					probe.fillStyle = value;
					probe.clearRect(0, 0, 1, 1);
					probe.fillRect(0, 0, 1, 1);
					known = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((byte) => byte / 255);
				}
				colours.set(value, known);
				return known;
			};

			const calm = matchMedia('(prefers-reduced-motion: reduce)');
			const box = { width: 1, height: 1, ratio: 1 };
			const pointer = { x: 0, y: 0, known: false };
			const light = { spot: 0, level: 0, press: 0, started: false };
			let frame = 0;
			let clock = 0;
			let visible = true;

			const cornerRadius = () => Math.min(look.radius, box.width / 2, box.height / 2);

			/** Resting place of the light: the top-left corner arc. */
			const restSpot = () => {
				const r = cornerRadius();
				const inset = r * (1 - Math.SQRT1_2);
				return loopPosition(inset - box.width / 2, box.height / 2 - inset, box.width / 2, box.height / 2, r);
			};

			/** Where the pointer asks the light to go, and how close it is, or null when it is not following. */
			const aim = () => {
				if (!look.followMouse || look.disabled || !pointer.known) return null;
				const rect = button.getBoundingClientRect();
				const scale = rect.width / box.width || 1;
				const halfX = box.width / 2;
				const halfY = box.height / 2;
				const x = (pointer.x - rect.left - rect.width / 2) / scale;
				const y = (rect.top + rect.height / 2 - pointer.y) / scale;
				const outside = Math.hypot(Math.max(Math.abs(x) - halfX, 0), Math.max(Math.abs(y) - halfY, 0));
				const t = clamp(1 - outside / look.proximity, 0, 1);
				const near = t * t * (3 - 2 * t);
				const nearest = loopPosition(x, y, halfX, halfY, cornerRadius());
				if (outside > 0) return { spot: nearest, near };
				// over the button: ease from the nearest edge point toward the resting corner with depth
				const depth = clamp(Math.min(halfX - Math.abs(x), halfY - Math.abs(y)) / (halfY * 0.8), 0, 1);
				const sway = restSpot() - (x / halfX) * 0.06 - (y / halfY) * 0.02;
				const offset = sway - nearest - Math.round(sway - nearest);
				return { spot: wrap(nearest + offset * depth * depth * (3 - 2 * depth)), near };
			};

			const draw = () => {
				const { width, height } = box;
				const scaleX = canvas.width / (width + MARGIN * 2);
				const scaleY = canvas.height / (height + MARGIN * 2);
				const r = cornerRadius();
				const [rimX, rimY] = rimPoint(light.spot, width / 2, height / 2, r);
				const reach = Math.hypot(rimX, rimY);
				const pull = 1 - Math.min(0.35 * (height / 2), reach) / Math.max(reach, 0.0001);
				gl.viewport(0, 0, canvas.width, canvas.height);
				gl.clearColor(0, 0, 0, 0);
				gl.clear(gl.COLOR_BUFFER_BIT);
				gl.useProgram(program);
				gl.uniform2f(uniform.uCenter, (MARGIN + width / 2) * scaleX, (MARGIN + height / 2) * scaleY);
				gl.uniform2f(uniform.uHalf, (width / 2) * scaleX, (height / 2) * scaleY);
				gl.uniform1f(uniform.uRadius, r * scaleX);
				gl.uniform1f(uniform.uPx, box.ratio);
				gl.uniform1f(uniform.uSpot, light.spot);
				gl.uniform2f(uniform.uEntry, rimX * pull * scaleX, rimY * pull * scaleY);
				gl.uniform3fv(uniform.uLine, rgb(look.lineColor));
				gl.uniform3fv(uniform.uBase, rgb(look.baseColor));
				gl.uniform1f(uniform.uIntensity, look.intensity * (light.level + light.press * 0.8));
				gl.uniform2f(uniform.uWindow, look.shineSize / 360 + light.press * 0.06, look.shineFade / 360 + 0.0001);
				gl.uniform1f(uniform.uThickness, look.thickness);
				gl.uniform1f(uniform.uGlow, look.glow);
				gl.bindVertexArray(vao);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				gl.bindVertexArray(null);
			};

			const step = (now: number) => {
				frame = 0;
				if (!visible) return;
				const dt = clock ? Math.min(0.05, (now - clock) / 1000) : 1 / 60;
				clock = now;
				// with reduced motion the light jumps instead of gliding, and never circles by itself
				const still = calm.matches;
				const ease = (rate: number) => (still ? 1 : 1 - Math.exp(-dt * rate));
				const target = aim();
				const circling = look.autoAnimate && !still;
				const steering = !!target && target.near > 0;
				if (!light.started) {
					light.spot = restSpot();
					light.level = look.autoAnimate ? 1 : look.idleIntensity;
					light.started = true;
				}
				let gap = 0;
				if (circling && !steering) {
					light.spot = wrap(light.spot + (look.speed / TURN) * dt);
				} else {
					gap = (steering ? target.spot : restSpot()) - light.spot;
					gap -= Math.round(gap);
					light.spot = wrap(light.spot + gap * ease(8));
				}
				const level = look.autoAnimate ? 1 : look.idleIntensity + (1 - look.idleIntensity) * (target?.near ?? 0);
				light.level += (level - light.level) * ease(7);
				light.press = still ? 0 : light.press * Math.exp(-dt * 5);
				draw();
				const moving = Math.abs(gap) > 0.0002 || Math.abs(level - light.level) > 0.001 || light.press > 0.002;
				if (moving || (circling && !steering)) frame = requestAnimationFrame(step);
				else clock = 0;
			};

			wake = () => {
				if (!frame && visible) frame = requestAnimationFrame(step);
			};

			const measure = (entry?: ResizeObserverEntry) => {
				const border = entry?.borderBoxSize?.[0];
				box.width = Math.max(1, border ? border.inlineSize : button.offsetWidth);
				box.height = Math.max(1, border ? border.blockSize : button.offsetHeight);
				box.ratio = Math.min(window.devicePixelRatio || 1, 3);
				canvas.width = Math.max(1, Math.round((box.width + MARGIN * 2) * box.ratio));
				canvas.height = Math.max(1, Math.round((box.height + MARGIN * 2) * box.ratio));
				if (light.started) draw();
				wake();
			};

			const track = (event: PointerEvent) => {
				pointer.x = event.clientX;
				pointer.y = event.clientY;
				pointer.known = true;
				wake();
			};
			const press = (event: PointerEvent) => {
				if (!look.disabled) light.press = 1;
				track(event);
			};
			const release = (event: PointerEvent) => {
				// a finger leaves nothing to follow; a mouse keeps hovering
				if (event.pointerType === 'mouse') return;
				pointer.known = false;
				wake();
			};
			const leave = () => {
				pointer.known = false;
				wake();
			};

			const resizeObserver = new ResizeObserver((entries) => measure(entries[entries.length - 1]));
			resizeObserver.observe(button);
			const intersection = new IntersectionObserver((entries) => {
				visible = entries.some((entry) => entry.isIntersecting);
				if (visible) {
					clock = 0;
					wake();
				}
			});
			intersection.observe(button);
			window.addEventListener('pointermove', track, { passive: true });
			window.addEventListener('pointerup', release, { passive: true });
			window.addEventListener('pointercancel', release, { passive: true });
			document.documentElement.addEventListener('pointerleave', leave);
			button.addEventListener('pointerdown', press);
			measure();

			return () => {
				cancelAnimationFrame(frame);
				wake = () => {};
				resizeObserver.disconnect();
				intersection.disconnect();
				window.removeEventListener('pointermove', track);
				window.removeEventListener('pointerup', release);
				window.removeEventListener('pointercancel', release);
				document.documentElement.removeEventListener('pointerleave', leave);
				button.removeEventListener('pointerdown', press);
				gl.deleteBuffer(buffer);
				gl.deleteVertexArray(vao);
				gl.deleteProgram(program);
				gl.getExtension('WEBGL_lose_context')?.loseContext();
			};
		});
	});
</script>

<button
	bind:this={button}
	{type}
	{disabled}
	onclick={onClick}
	class={['specular-button', size, klass, className]}
	style:--sb-radius="{radius}px"
	style:--sb-tint={tint}
	style:--sb-tint-opacity={tintOpacity}
	style:--sb-blur="{blur}px"
	style:--sb-text={textColor}
	style={inlineStyle}
	{...rest}
>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	<span class="label">
		{#if children}{@render children()}{:else}Mulai sekarang{/if}
	</span>
</button>

<style>
	.specular-button {
		position: relative;
		isolation: isolate;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.5em;
		margin: 0;
		border: 0;
		border-radius: var(--sb-radius);
		background: color-mix(in srgb, var(--sb-tint) calc(var(--sb-tint-opacity) * 100%), transparent);
		box-shadow: 0 10px 24px -14px rgb(0 0 0 / 0.45);
		backdrop-filter: blur(var(--sb-blur));
		-webkit-backdrop-filter: blur(var(--sb-blur));
		color: var(--sb-text);
		font-family: inherit;
		font-weight: 500;
		line-height: 1;
		letter-spacing: 0.01em;
		cursor: pointer;
		outline: none;
		-webkit-tap-highlight-color: transparent;
		transition: transform 250ms cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.sm {
		padding: 0.625rem 1.25rem;
		font-size: 0.875rem;
	}
	.md {
		padding: 0.875rem 1.75rem;
		font-size: 1rem;
	}
	.lg {
		padding: 18px 38px;
		font-size: 1.125rem;
	}
	.specular-button:active:not(:disabled) {
		transform: scale(0.97);
	}
	.specular-button:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--sb-text) 55%, transparent);
		outline-offset: 3px;
	}
	.specular-button:disabled {
		cursor: default;
		opacity: 0.5;
	}
	canvas {
		position: absolute;
		inset: -24px;
		z-index: 1;
		display: block;
		width: calc(100% + 48px);
		height: calc(100% + 48px);
		pointer-events: none;
	}
	.label {
		position: relative;
		z-index: 2;
		display: inline-flex;
		align-items: center;
		gap: inherit;
	}
	@media (prefers-reduced-motion: reduce) {
		.specular-button {
			transition: none;
		}
	}
</style>
