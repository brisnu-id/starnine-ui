<script module lang="ts">
	export type DecayCardScope = 'window' | 'card';

	type Style = string | Record<string, string | number | null | undefined>;

	// the canvas is this much bigger than the card so the tears can spill over its edge
	const bleed = 1.24;
	const unitless = /^(opacity|zIndex|fontWeight|lineHeight|flex|flexGrow|flexShrink|order|scale|aspectRatio)$/;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	// push a value past `bound` only a fifth as far
	const soften = (value: number, bound: number) => {
		if (value > bound) return bound + (value - bound) * 0.2;
		if (value < -bound) return -bound + (value + bound) * 0.2;
		return value;
	};

	const css = (style: Style | undefined) =>
		typeof style === 'string'
			? style
			: Object.entries(style ?? {})
					.filter(([, value]) => value !== undefined && value !== null && value !== '')
					.map(([key, value]) => {
						const name = key.startsWith('--') ? key : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
						return `${name}:${typeof value === 'number' && !unitless.test(key) ? `${value}px` : value}`;
					})
					.join(';');

	const vertex = /* glsl */ `#version 300 es
in vec2 position;
out vec2 vUv;
void main() {
  vUv = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
  gl_Position = vec4(position, 0.0, 1.0);
}`;

	// the card lives in a 600 x 750 view; noise bends where each pixel is read from
	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform vec2 uSize;
uniform vec2 uImageSize;
uniform float uUnit;
uniform float uScale;
uniform float uIdle;
uniform float uFrequency;
uniform int uOctaves;
uniform float uSeed;
uniform float uRadius;
uniform float uTime;
uniform float uFlow;
uniform float uChroma;
uniform float uGray;
uniform float uReady;
in vec2 vUv;
out vec4 fragColor;

vec4 permute(vec4 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}

vec4 taylorInvSqrt(vec4 r) {
  return 1.79284291400159 - 0.85373472095314 * r;
}

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n = 1.0 / 7.0;
  vec3 ns = n * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float turbulence(vec2 p, float z) {
  float sum = 0.0;
  float amp = 1.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uOctaves) break;
    sum += abs(snoise(vec3(p, z))) * amp;
    p = p * 2.0 + 19.19;
    amp *= 0.5;
  }
  return clamp(sum * 0.45 + 0.231, 0.0, 1.0);
}

float roundedBox(vec2 p, vec2 extent, float r) {
  vec2 q = abs(p) - extent + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 sampleImage(vec2 view) {
  vec2 uv = view / vec2(600.0, 750.0);
  float card = 600.0 / 750.0;
  float image = uImageSize.x / max(1.0, uImageSize.y);
  vec2 scale = card > image ? vec2(1.0, image / card) : vec2(card / image, 1.0);
  return texture(uImage, (uv - 0.5) * scale + 0.5).rgb;
}

void main() {
  vec2 view = vec2(300.0, 375.0) + (vUv * uSize - uSize * 0.5) / uUnit;
  float inside = min(min(view.x, 600.0 - view.x), min(view.y, 750.0 - view.y));
  float rim = 1.0 - smoothstep(0.0, 160.0, inside);
  float drift = snoise(vec3(view * 0.004 + uSeed * 0.37, uTime * 0.12)) * 0.5 + 0.5;
  float idle = uIdle * mix(smoothstep(0.55, 0.95, drift) * 0.5, 0.25 + 0.75 * smoothstep(0.3, 0.8, drift), rim);
  float scale = uScale * mix(0.2, 1.0, rim) + idle * 120.0;
  vec2 offset = vec2(0.0);
  if (scale > 0.01) {
    vec2 p = view * uFrequency + vec2(uSeed * 17.31, uSeed * 9.17);
    float z = uTime * (uFlow * 0.35 + uIdle * 0.5) + uSeed * 3.1;
    float red = turbulence(p, z);
    float blue = turbulence(p + vec2(31.7, 47.3), z + 5.3);
    offset = scale * (vec2(red, blue) - 0.5);
  }
  vec2 source = view + offset;
  float edge = roundedBox(source - vec2(300.0, 375.0), vec2(300.0, 375.0), uRadius);
  float alpha = (1.0 - smoothstep(-0.75 / uUnit, 0.75 / uUnit, edge)) * uReady;
  vec3 color = sampleImage(source);
  if (uChroma > 0.0) {
    vec2 split = offset * uChroma * 0.08 + vec2(uChroma * min(scale, 200.0) * 0.012, 0.0);
    color.r = sampleImage(source + split).r;
    color.b = sampleImage(source - split).b;
  }
  color = mix(color, vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), uGray);
  fragColor = vec4(color * alpha, alpha);
}`;

	function link(gl: WebGL2RenderingContext) {
		const compile = (type: number, source: string) => {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			return shader;
		};
		const program = gl.createProgram();
		const shaders = [compile(gl.VERTEX_SHADER, vertex), compile(gl.FRAGMENT_SHADER, fragment)];
		for (const shader of shaders) gl.attachShader(program, shader);
		gl.bindAttribLocation(program, 0, 'position');
		gl.linkProgram(program);
		for (const shader of shaders) gl.deleteShader(shader);
		if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
		gl.deleteProgram(program);
		return null;
	}
</script>

<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';

	interface Props {
		/** Fills the card like `object-fit: cover`. */
		image?: string;
		/** In px. */
		width?: number;
		height?: number;
		/** How far the image tears apart at full decay, 0 to 2. The edges tear most, so the middle stays readable. */
		intensity?: number;
		/** How little pointer movement it takes to reach full decay, 0 to 1. */
		sensitivity?: number;
		/** Decay that stays while the pointer rests on the card, 0 to 1. */
		hoverDecay?: number;
		/** Seconds the image takes to pull itself together once the pointer slows down. */
		recovery?: number;
		/** Keeps the edges slowly fraying while nobody interacts, 0 to 1. */
		idle?: number;
		/** Size of the tears, from broad melting shapes at 0 to fine shards at 1. */
		grain?: number;
		/** Layers of noise in the tears, 1 to 8; more makes rougher edges. */
		detail?: number;
		/** Picks a different tear pattern. */
		pattern?: number;
		/** Lets the tears churn while the card decays; 0 keeps them still. */
		flow?: number;
		/** Splits the colour channels apart inside the tears. */
		chroma?: number;
		/** How far, in px, the card drifts toward the pointer. */
		travel?: number;
		/** How far, in degrees, the card turns as the pointer moves sideways. */
		tilt?: number;
		/** React to the pointer anywhere on the page, or only while over the card. */
		scope?: DecayCardScope;
		/** Corner radius of the image, in px. */
		radius?: number;
		grayscale?: boolean;
		/** Shown over the bottom of the image. */
		children?: Snippet;
		class?: string;
		style?: Style;
	}

	let {
		image = '/effects/demo/day-portrait.webp',
		width = 300,
		height = 400,
		intensity = 0.5,
		sensitivity = 0.5,
		hoverDecay = 0.05,
		recovery = 0.6,
		idle = 0.35,
		grain = 0.25,
		detail = 5,
		pattern = 4,
		flow = 0,
		chroma = 0,
		travel = 50,
		tilt = 10,
		scope = 'window',
		radius = 0,
		grayscale = false,
		children,
		class: className,
		style
	}: Props = $props();

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// the plain image stands in when WebGL or the texture is not available
	let fallback = $state(false);

	const look = $derived({
		intensity: clamp(intensity, 0, 2),
		sensitivity: clamp(sensitivity, 0, 1),
		hoverDecay: clamp(hoverDecay, 0, 1),
		recovery: Math.max(0.05, recovery),
		frequency: 0.003 + clamp(grain, 0, 1) * 0.047,
		octaves: clamp(Math.round(detail), 1, 8),
		seed: Math.round(pattern),
		idle: clamp(idle, 0, 1),
		flow: clamp(flow, 0, 2),
		chroma: clamp(chroma, 0, 2),
		travel: Math.max(0, travel),
		tilt: clamp(tilt, 0, 45),
		scope: scope === 'card' ? 'card' : 'window',
		radius: Math.max(0, radius),
		grayscale
	});
	// a later `width` or `height` in `style` wins over the props
	const rootStyle = $derived(`width:${width}px;height:${height}px;${css(style)}`);

	let loadImage: (src: string) => void = () => {};
	let wake = () => {};

	onMount(() => {
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
		const program = gl && link(gl);
		const texture = gl?.createTexture() ?? null;
		const buffer = gl?.createBuffer() ?? null;
		const uniform: Record<string, WebGLUniformLocation | null> = {};

		if (gl && program) {
			// one oversized triangle covers the canvas
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
			for (const [, name] of fragment.matchAll(/uniform \w+ (\w+);/g))
				uniform[name] = gl.getUniformLocation(program, name);
		} else {
			fallback = true;
		}

		// where the card is, how torn it is, and where the pointer was last frame
		const pose = { x: 0, y: 0, turn: 0, decay: 0, time: 0 };
		const cursor = {
			x: innerWidth / 2,
			y: innerHeight / 2,
			lastX: innerWidth / 2,
			lastY: innerHeight / 2,
			seen: false,
			over: false
		};
		const photo = { width: 1, height: 1, ready: false };
		let visible = true;
		let alive = true;
		let frame = 0;
		let last = performance.now();
		let calm = 0;
		let skip = 0;
		let loading: HTMLImageElement | null = null;

		function draw() {
			if (!gl || !program) return;
			const o = look;
			const { width: w, height: h } = canvas;
			if (!w || !h) return;
			const unit = Math.max(w / 720, h / 900) / bleed;
			gl.viewport(0, 0, w, h);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(program);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.uniform1i(uniform.uImage, 0);
			gl.uniform2f(uniform.uSize, w, h);
			gl.uniform2f(uniform.uImageSize, photo.width, photo.height);
			gl.uniform1f(uniform.uUnit, unit);
			gl.uniform1f(uniform.uScale, pose.decay * o.intensity * 440);
			gl.uniform1f(uniform.uIdle, still ? 0 : o.idle);
			gl.uniform1f(uniform.uFrequency, o.frequency);
			gl.uniform1i(uniform.uOctaves, o.octaves);
			gl.uniform1f(uniform.uSeed, o.seed);
			gl.uniform1f(uniform.uRadius, Math.min(300, (o.radius * (w / Math.max(1, canvas.clientWidth))) / unit));
			gl.uniform1f(uniform.uTime, pose.time);
			gl.uniform1f(uniform.uFlow, still ? 0 : o.flow);
			gl.uniform1f(uniform.uChroma, o.chroma);
			gl.uniform1f(uniform.uGray, o.grayscale ? 1 : 0);
			gl.uniform1f(uniform.uReady, photo.ready ? 1 : 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}

		function tick(now: number) {
			frame = 0;
			if (!alive) return;
			const o = look;
			const dt = clamp((now - last) / 1000, 0.001, 0.05);
			last = now;
			pose.time += dt;

			const speed = Math.hypot(cursor.x - cursor.lastX, cursor.y - cursor.lastY) / dt;
			cursor.lastX = cursor.x;
			cursor.lastY = cursor.y;

			// the pointer as -1..1 across the card, or across the window
			let nx = 0;
			let ny = 0;
			if (o.scope === 'card') {
				if (cursor.over) {
					const box = root.getBoundingClientRect();
					nx = clamp(((cursor.x - box.left) / Math.max(1, box.width)) * 2 - 1, -1, 1);
					ny = clamp(((cursor.y - box.top) / Math.max(1, box.height)) * 2 - 1, -1, 1);
				}
			} else if (cursor.seen) {
				nx = clamp((cursor.x / Math.max(1, innerWidth)) * 2 - 1, -1, 1);
				ny = clamp((cursor.y / Math.max(1, innerHeight)) * 2 - 1, -1, 1);
			}
			const follow = 1 - Math.exp(-dt / 0.16);
			const goalX = still ? 0 : soften(nx * 120, o.travel);
			const goalY = still ? 0 : soften(ny * 120, o.travel);
			const goalTurn = still ? 0 : nx * o.tilt;
			pose.x += (goalX - pose.x) * follow;
			pose.y += (goalY - pose.y) * follow;
			pose.turn += (goalTurn - pose.turn) * follow;

			// fast pointer movement tears the card; it knits back at the recovery rate
			let wanted = 0;
			if (!still) {
				if (o.scope === 'window' || cursor.over)
					wanted = clamp(speed / (2400 - 2100 * o.sensitivity), 0, 1) ** 2;
				if (cursor.over) wanted = Math.max(wanted, o.hoverDecay);
			}
			pose.decay += (wanted - pose.decay) * (1 - Math.exp(-dt / (wanted > pose.decay ? 0.08 : o.recovery)));

			root.style.transform = `translate3d(${pose.x.toFixed(2)}px, ${pose.y.toFixed(2)}px, 0) rotate(${pose.turn.toFixed(3)}deg)`;

			const settling =
				Math.abs(goalX - pose.x) + Math.abs(goalY - pose.y) + Math.abs(goalTurn - pose.turn) > 0.05 ||
				Math.abs(wanted - pose.decay) > 0.002 ||
				(pose.decay > 0.002 && o.flow > 0 && !still) ||
				speed > 1;
			const fraying = o.idle > 0 && !still;
			// the idle fray is slow: half the frames are enough
			skip = (skip + 1) % 2;
			if (settling || !fraying || skip === 0) draw();
			calm = settling ? 0 : calm + dt;
			if (visible && (calm < 0.25 || fraying)) frame = requestAnimationFrame(tick);
		}

		wake = () => {
			if (frame || !alive || !visible) return;
			calm = 0;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};

		function resize() {
			const dpr = Math.min(devicePixelRatio || 1, 2);
			const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
			const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
			if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
			draw();
		}

		loadImage = (src) => {
			photo.ready = false;
			draw();
			if (!src) return;
			const img = (loading = new Image());
			img.crossOrigin = 'anonymous';
			img.decoding = 'async';
			img.onload = () => {
				if (!alive || img !== loading) return;
				if (!gl || !program) return;
				try {
					gl.bindTexture(gl.TEXTURE_2D, texture);
					gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
					gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
					gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
					gl.generateMipmap(gl.TEXTURE_2D);
					photo.width = img.naturalWidth || 1;
					photo.height = img.naturalHeight || 1;
					photo.ready = true;
					fallback = false;
					draw();
				} catch {
					fallback = true;
				}
			};
			img.onerror = () => {
				if (alive && img === loading) fallback = true;
			};
			img.src = src;
		};

		const onMove = (event: PointerEvent) => {
			cursor.x = event.clientX;
			cursor.y = event.clientY;
			if (!cursor.seen) {
				cursor.seen = true;
				cursor.lastX = event.clientX;
				cursor.lastY = event.clientY;
			}
			wake();
		};
		const onEnter = () => {
			cursor.over = true;
			wake();
		};
		const onLeave = () => {
			cursor.over = false;
			wake();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(canvas);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) wake();
		});
		intersection.observe(root);
		addEventListener('pointermove', onMove, { passive: true });
		root.addEventListener('pointerenter', onEnter);
		root.addEventListener('pointerleave', onLeave);
		resize();

		return () => {
			alive = false;
			cancelAnimationFrame(frame);
			wake = () => {};
			loadImage = () => {};
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onMove);
			root.removeEventListener('pointerenter', onEnter);
			root.removeEventListener('pointerleave', onLeave);
			if (gl) {
				gl.deleteTexture(texture);
				gl.deleteBuffer(buffer);
				gl.deleteProgram(program);
				gl.getExtension('WEBGL_lose_context')?.loseContext();
			}
		};
	});

	$effect(() => {
		const src = image;
		untrack(() => loadImage(src));
	});

	// a changed option redraws even when the card is at rest
	$effect(() => {
		void [look, rootStyle];
		untrack(wake);
	});
</script>

<div bind:this={root} class={['decay-card', className]} style={rootStyle}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	{#if fallback && image}
		<img
			class="fallback"
			src={image}
			alt=""
			style:border-radius="{radius}px"
			style:filter={grayscale ? 'grayscale(1)' : undefined}
		/>
	{/if}
	{#if children}
		<div class="content">{@render children()}</div>
	{/if}
</div>

<style>
	.decay-card {
		position: relative;
		flex: none;
		will-change: transform;
	}
	canvas {
		position: absolute;
		top: -12%;
		left: -12%;
		display: block;
		width: 124%;
		height: 124%;
		pointer-events: none;
	}
	.fallback {
		position: absolute;
		top: 8.33%;
		left: 8.33%;
		width: 83.33%;
		height: 83.33%;
		object-fit: cover;
	}
	.content {
		position: absolute;
		right: 8.33%;
		bottom: 8.33%;
		left: 8.33%;
		padding: 20px;
		color: #fff;
		pointer-events: none;
	}
</style>
