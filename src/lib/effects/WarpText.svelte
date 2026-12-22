<script module lang="ts">
	export type WarpTextLens = 'bulge' | 'pinch' | 'swirl';

	const lensModes: Record<WarpTextLens, number> = { bulge: 0, pinch: 1, swirl: 2 };
	const INTRO_MS = 1600;
	// seconds a click shockwave lives
	const RIPPLE_LIFE = 1.6;
	const MAX_CLICKS = 4;

	const vertex = /* glsl */ `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uText;
uniform vec2 uResolution;
uniform vec2 uPointer;
uniform float uPointerActive;
uniform float uTime;
uniform float uWarpStrength;
uniform float uWarpScale;
uniform float uSpeed;
uniform float uPointerInfluence;
uniform float uPointerStrength;
uniform float uRefraction;
uniform float uChromatic;
uniform float uRipple;
uniform float uMotion;
uniform float uLens;
uniform float uIntro;
uniform float uReveal;
uniform float uBackdrop;
uniform vec4 uClicks[4];
in vec2 vUv;
out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amplitude * noise(p);
    p *= 2.02;
    amplitude *= 0.5;
  }
  return value;
}

vec4 sampleText(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
  return texture(uText, uv);
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float time = uTime * uSpeed;
  float scale = max(uWarpScale, 0.001);

  // slow glassy drift everywhere, plus a strong one while the intro settles
  vec2 drift = vec2(time * 0.055, -time * 0.045);
  float n1 = fbm(uv * scale * 3.1 + drift);
  float n2 = fbm((uv + 19.17) * scale * 3.4 - drift.yx);
  vec2 ambient = (vec2(n1, n2) - 0.5) * (uWarpStrength * 0.045 * uMotion + uIntro * 0.18);

  // the pointer lens
  vec2 delta = uv - uPointer;
  vec2 aspectDelta = vec2(delta.x * aspect, delta.y);
  float dist = length(aspectDelta);
  float radius = max(uPointerInfluence, 0.001);
  float t = clamp(dist / radius, 0.0, 1.0);
  float lens = smoothstep(radius, 0.0, dist) * uPointerActive;
  float bulge = t * (1.0 - t) * (1.0 - t) * 6.75 * uPointerActive;
  vec2 dir = dist > 0.0001 ? vec2(aspectDelta.x / aspect, aspectDelta.y) / dist : vec2(0.0);

  float wave = sin(dist * 28.0 - time * 4.2) * 0.5 + 0.5;
  vec2 warp = dir * (wave - 0.5) * uRipple * bulge * uPointerStrength * 0.016;

  if (uLens > 1.5) {
    float twist = (1.0 - t) * (1.0 - t) * uPointerActive * uPointerStrength * 2.4;
    float s = sin(twist);
    float c = cos(twist);
    vec2 turned = vec2(aspectDelta.x * c - aspectDelta.y * s, aspectDelta.x * s + aspectDelta.y * c);
    warp += vec2(turned.x / aspect, turned.y) - delta;
  } else {
    float side = uLens > 0.5 ? -1.0 : 1.0;
    warp -= dir * side * bulge * uPointerStrength * 0.045;
  }

  // click shockwaves: rings that push the text outward as they pass
  vec2 shock = vec2(0.0);
  float shockLight = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 click = uClicks[i];
    if (click.w <= 0.0) continue;
    vec2 clickDelta = uv - click.xy;
    vec2 clickAspect = vec2(clickDelta.x * aspect, clickDelta.y);
    float clickDist = length(clickAspect);
    float age = click.z;
    float offset = (clickDist - age * 0.9) / (0.06 + age * 0.06);
    float fade = 1.0 - smoothstep(0.0, 1.6, age);
    float energy = exp(-offset * offset) * fade * smoothstep(0.0, 0.08, age) * click.w;
    vec2 clickDir = clickDist > 0.0001 ? vec2(clickAspect.x / aspect, clickAspect.y) / clickDist : vec2(0.0);
    shock -= clickDir * offset * energy * 0.09;
    shockLight += energy;
  }

  // seven taps spread across the spectrum for refraction and colour fringing
  vec2 bend = warp + shock;
  vec2 rest = uv + ambient;
  vec2 splitDir = ambient + bend;
  float splitLen = length(splitDir);
  splitDir = splitLen > 0.00001 ? splitDir / splitLen : vec2(0.7071, 0.7071);
  vec2 split = splitDir * uRefraction * 0.16 * (0.35 + lens * 1.65 + uIntro * 3.0);
  float dispersion = uChromatic * 0.5;

  vec3 ink = vec3(0.0);
  vec3 cover = vec3(0.0);
  vec3 weight = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float k = 1.0 - float(i) / 3.0;
    vec4 tap = sampleText(rest + bend * (1.0 + dispersion * k) + split * k);
    vec3 band = vec3(max(k, 0.0), 1.0 - abs(k), max(-k, 0.0));
    ink += tap.rgb * band;
    cover += tap.a * band;
    weight += band;
  }
  ink /= weight;
  cover /= weight;
  float a = max(max(cover.r, cover.g), cover.b);
  // dark ink fringes toward white instead of vanishing into the page
  vec3 color = ink + (a - cover) * uBackdrop;
  color = min(color + (lens + shockLight * 0.5) * cover.g * 0.055, vec3(a));
  fragColor = vec4(color, a) * uReveal;
}`;

	const cssLength = (value: string | number) => (typeof value === 'number' ? `${value}px` : value);
	const smooth = (value: number) => value * value * (3 - 2 * value);

	/** Relative luminance of any CSS colour, 0 to 1. */
	function luminance(color: string) {
		const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		if (!context) return 1;
		context.fillStyle = color;
		context.fillRect(0, 0, 1, 1);
		const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
		return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
	}

	// canvas letterSpacing support is patchy, so characters are placed one by one
	function lineWidth(context: CanvasRenderingContext2D, line: string, spacing: number) {
		const chars = Array.from(line);
		const width = chars.reduce((sum, char) => sum + context.measureText(char).width, 0);
		return width + Math.max(0, chars.length - 1) * spacing;
	}

	function drawLine(
		context: CanvasRenderingContext2D,
		line: string,
		centerX: number,
		y: number,
		spacing: number
	) {
		let x = centerX - lineWidth(context, line, spacing) / 2;
		for (const char of line) {
			context.fillText(char, x, y);
			x += context.measureText(char).width + spacing;
		}
	}
</script>

<script lang="ts">
	import { Mesh, Program, Renderer, Texture, Triangle } from 'ogl';

	interface Props {
		/** Use \n for line breaks. */
		text?: string;
		/** Any CSS colour; follows the surrounding text by default. */
		color?: string;
		/** Ambient glass distortion at rest. */
		warpStrength?: number;
		/** Size of the drifting distortion cells; higher is smaller. */
		warpScale?: number;
		/** Speed of the ambient drift. */
		speed?: number;
		/** Radius of the pointer lens, as a share of the height. */
		pointerInfluence?: number;
		/** How hard the lens bends the text. */
		pointerStrength?: number;
		/** RGB split at the glass edge. */
		refraction?: number;
		/** Colour fringing inside the lens and ripples, 0 to 1. */
		chromatic?: number;
		/** A soft ripple inside the lens. */
		ripple?: boolean;
		/** Clicking sends a shockwave through the text. */
		clickRipple?: boolean;
		/** How strongly the lens keeps wandering while the pointer is away, 0 to 1. */
		idleDrift?: number;
		/** Magnify, pull in or twist around the pointer. */
		lens?: WarpTextLens;
		/** Settle in from a strong warp on mount. */
		intro?: boolean;
		/** Numbers are px; the text shrinks to fit. */
		fontSize?: string | number;
		fontWeight?: string | number;
		fontFamily?: string;
		/** Numbers are px. */
		letterSpacing?: string | number;
		lineHeight?: string | number;
		class?: string;
		style?: string;
	}

	let {
		text = 'Tekuk momen ini',
		color = 'currentColor',
		warpStrength = 0.08,
		warpScale = 1.7,
		speed = 0.55,
		pointerInfluence = 0.42,
		pointerStrength = 0.38,
		refraction = 0.018,
		chromatic = 0,
		ripple = true,
		clickRipple = true,
		idleDrift = 0.2,
		lens = 'bulge',
		intro = true,
		fontSize = 'clamp(3rem, 10vw, 9rem)',
		fontWeight = 800,
		fontFamily = 'inherit',
		letterSpacing = '-0.06em',
		lineHeight = 0.9,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let failed = $state(false);
	let rasterize: (() => void) | undefined;

	/** Draw the text into a canvas the size of the box, fitted inside it. */
	function drawText(width: number, height: number, dpr: number) {
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.floor(width * dpr));
		canvas.height = Math.max(1, Math.floor(height * dpr));
		const context = canvas.getContext('2d');
		if (!context) return { canvas, ink: color };

		// let the browser resolve em, clamp(), inherit and currentColor for us
		const probe = document.createElement('span');
		probe.textContent = text;
		Object.assign(probe.style, {
			position: 'absolute',
			visibility: 'hidden',
			pointerEvents: 'none',
			whiteSpace: 'pre',
			inset: '0 auto auto 0',
			color,
			fontFamily,
			fontSize: cssLength(fontSize),
			fontWeight: String(fontWeight),
			letterSpacing: cssLength(letterSpacing),
			lineHeight: String(lineHeight)
		});
		container.appendChild(probe);
		const computed = getComputedStyle(probe);
		let size = parseFloat(computed.fontSize) || 96;
		const ink = computed.color || color;
		const family = computed.fontFamily || 'sans-serif';
		const weight = computed.fontWeight || String(fontWeight);
		let spacing = computed.letterSpacing === 'normal' ? 0 : parseFloat(computed.letterSpacing) || 0;
		let leading = parseFloat(computed.lineHeight);
		if (!Number.isFinite(leading))
			leading = size * (typeof lineHeight === 'number' ? lineHeight : 0.92);
		probe.remove();

		context.setTransform(dpr, 0, 0, dpr, 0, 0);
		context.textAlign = 'left';
		context.textBaseline = 'middle';
		context.fillStyle = ink;
		context.font = `${weight} ${size}px ${family}`;

		const lines = String(text || '').split('\n');
		const widest = Math.max(...lines.map((line) => lineWidth(context, line, spacing)), 1);
		const fit = Math.min(
			1,
			(width * 0.86) / widest,
			(height * 0.78) / Math.max(leading * lines.length, 1)
		);
		if (fit < 1) {
			size *= fit;
			spacing *= fit;
			leading *= fit;
			context.font = `${weight} ${size}px ${family}`;
		}
		const top = height / 2 - (leading * (lines.length - 1)) / 2;
		lines.forEach((line, i) => drawLine(context, line, width / 2, top + i * leading, spacing));
		return { canvas, ink };
	}

	$effect(() => {
		let renderer: Renderer;
		try {
			renderer = new Renderer({
				webgl: 2,
				alpha: true,
				premultipliedAlpha: true,
				antialias: true,
				dpr: Math.min(devicePixelRatio || 1, 2)
			});
		} catch {
			failed = true; // no WebGL 2: show the plain text instead
			return;
		}
		const gl = renderer.gl;
		gl.clearColor(0, 0, 0, 0);
		const canvas = gl.canvas;
		canvas.setAttribute('aria-hidden', 'true');
		container.appendChild(canvas);

		const reduce = matchMedia('(prefers-reduced-motion: reduce)');
		const clicks = Array.from({ length: MAX_CLICKS }, () => [0.5, 0.5, 0, 0]);
		const pointer = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, active: 0, engaged: false };
		const texture = new Texture(gl, {
			generateMipmaps: false,
			premultiplyAlpha: true,
			minFilter: gl.LINEAR,
			magFilter: gl.LINEAR,
			wrapS: gl.CLAMP_TO_EDGE,
			wrapT: gl.CLAMP_TO_EDGE
		});
		const geometry = new Triangle(gl);
		const program = new Program(gl, {
			vertex,
			fragment,
			transparent: true,
			depthTest: false,
			depthWrite: false,
			uniforms: {
				uText: { value: texture },
				uResolution: { value: [1, 1] },
				uPointer: { value: [0.5, 0.5] },
				uPointerActive: { value: 0 },
				uTime: { value: 0 },
				uWarpStrength: { value: 0 },
				uWarpScale: { value: 1 },
				uSpeed: { value: 0 },
				uPointerInfluence: { value: 0 },
				uPointerStrength: { value: 0 },
				uRefraction: { value: 0 },
				uChromatic: { value: 0 },
				uRipple: { value: 0 },
				uMotion: { value: 1 },
				uLens: { value: 0 },
				uIntro: { value: 0 },
				uReveal: { value: 0 },
				uBackdrop: { value: 0 },
				uClicks: { value: clicks }
			}
		});
		const mesh = new Mesh(gl, { geometry, program });

		let frame = 0;
		let visible = true;
		let lost = false;
		let textReady = false;
		let introProgress = intro && !reduce.matches ? 0 : 1;
		let lastFrame = 0;
		let frames = 0;
		let lastInk = '';
		let version = 0;
		let slot = 0;
		const startTime = performance.now();
		const render = () => !lost && renderer.render({ scene: mesh });

		rasterize = async () => {
			const current = ++version;
			await document.fonts?.ready.catch(() => undefined);
			if (lost || current !== version) return;
			const { width, height } = container.getBoundingClientRect();
			if (width <= 0 || height <= 0) return;
			lastInk = getComputedStyle(container).color;
			const raster = drawText(width, height, Math.min(devicePixelRatio || 1, 2));
			texture.image = raster.canvas;
			texture.needsUpdate = true;
			program.uniforms.uBackdrop.value = luminance(raster.ink) < 0.5 ? 1 : 0;
			textReady = true;
			render();
		};

		const resize = () => {
			const { width, height } = container.getBoundingClientRect();
			if (lost || width <= 0 || height <= 0) return;
			renderer.dpr = Math.min(devicePixelRatio || 1, 2);
			renderer.setSize(width, height);
			program.uniforms.uResolution.value = [gl.drawingBufferWidth, gl.drawingBufferHeight];
			render();
			rasterize?.();
		};

		const loop = (now: number) => {
			frame = 0;
			if (lost) return;
			const still = reduce.matches;
			const u = program.uniforms;
			const elapsed = (now - startTime) / 1000;
			const delta = lastFrame ? Math.min(now - lastFrame, 50) : 16;
			lastFrame = now;
			if (still) introProgress = 1;
			else if (textReady && introProgress < 1)
				introProgress = Math.min(1, introProgress + delta / INTRO_MS);
			const settle = 1 - introProgress;

			// re-raster when the inherited colour changes, e.g. a theme switch
			if (textReady && ++frames % 15 === 0 && getComputedStyle(container).color !== lastInk)
				rasterize?.();

			// with the pointer away, the lens wanders on its own at idleDrift strength
			const drift = Math.min(Math.max(idleDrift, 0), 1);
			const idleX = 0.5 + Math.sin(elapsed * 0.33) * (0.08 + drift * 0.2);
			const idleY = 0.5 + Math.cos(elapsed * 0.27) * (0.06 + drift * 0.2);
			const follow = 1 - Math.exp(-delta / (pointer.engaged ? 130 : 470));
			pointer.x += ((pointer.engaged ? pointer.tx : idleX) - pointer.x) * follow;
			pointer.y += ((pointer.engaged ? pointer.ty : idleY) - pointer.y) * follow;
			pointer.active +=
				((pointer.engaged ? 1 : drift) - pointer.active) * (1 - Math.exp(-delta / 270));

			for (const click of clicks) {
				if (click[3] <= 0) continue;
				click[2] += delta / 1000;
				if (click[2] > RIPPLE_LIFE) click[3] = 0;
			}

			u.uPointer.value = [pointer.x, pointer.y];
			// reduced motion: no drift or ripple over time, and a gentler lens
			u.uPointerActive.value = still ? pointer.active * 0.35 : pointer.active;
			u.uTime.value = still ? 0 : elapsed;
			u.uMotion.value = still ? 0 : 1;
			u.uIntro.value = settle ** 3;
			u.uReveal.value = textReady ? smooth(Math.min(1, introProgress / 0.45)) : 0;
			u.uWarpStrength.value = warpStrength;
			u.uWarpScale.value = warpScale;
			u.uSpeed.value = speed;
			u.uPointerInfluence.value = pointerInfluence;
			u.uPointerStrength.value = pointerStrength;
			u.uRefraction.value = refraction;
			u.uChromatic.value = chromatic;
			u.uRipple.value = ripple ? 1 : 0;
			u.uLens.value = lensModes[lens] ?? 0;
			render();
			if (visible && !document.hidden) frame = requestAnimationFrame(loop);
		};
		const wake = () => {
			if (!frame && visible && !document.hidden && !lost) frame = requestAnimationFrame(loop);
		};

		const toUv = (event: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			if (rect.width <= 0 || rect.height <= 0) return null;
			return [
				(event.clientX - rect.left) / rect.width,
				1 - (event.clientY - rect.top) / rect.height
			];
		};
		const onMove = (event: PointerEvent) => {
			if (event.pointerType === 'touch') return;
			const uv = toUv(event);
			if (!uv) return;
			[pointer.tx, pointer.ty] = uv;
			pointer.engaged = true;
		};
		const onLeave = () => (pointer.engaged = false);
		const onDown = (event: PointerEvent) => {
			const uv = toUv(event);
			if (!clickRipple || !uv) return;
			clicks[slot] = [uv[0], uv[1], 0, reduce.matches ? 0.35 : 1];
			slot = (slot + 1) % MAX_CLICKS;
		};
		const onLost = (event: Event) => {
			event.preventDefault();
			lost = true;
			cancelAnimationFrame(frame);
			failed = true;
		};

		const sizing = new ResizeObserver(resize);
		sizing.observe(container);
		const visibility = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			if (visible) wake();
		});
		visibility.observe(container);
		canvas.addEventListener('pointermove', onMove);
		canvas.addEventListener('pointerleave', onLeave);
		canvas.addEventListener('pointerdown', onDown);
		canvas.addEventListener('webglcontextlost', onLost);
		document.addEventListener('visibilitychange', wake);

		resize();
		wake();

		return () => {
			lost = true;
			rasterize = undefined;
			cancelAnimationFrame(frame);
			sizing.disconnect();
			visibility.disconnect();
			canvas.removeEventListener('pointermove', onMove);
			canvas.removeEventListener('pointerleave', onLeave);
			canvas.removeEventListener('pointerdown', onDown);
			canvas.removeEventListener('webglcontextlost', onLost);
			document.removeEventListener('visibilitychange', wake);
			if (texture.texture) gl.deleteTexture(texture.texture);
			geometry.remove();
			program.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			canvas.remove();
		};
	});

	// redraw the texture when anything about the type changes
	$effect(() => {
		void [text, color, fontSize, fontWeight, fontFamily, letterSpacing, lineHeight];
		rasterize?.();
	});
</script>

<div bind:this={container} class={['warp-text', className]} {style} role="img" aria-label={text}>
	{#if failed}
		<span
			class="fallback"
			aria-hidden="true"
			style:color
			style:font-family={fontFamily}
			style:font-weight={fontWeight}
			style:font-size={cssLength(fontSize)}
			style:letter-spacing={cssLength(letterSpacing)}
			style:line-height={lineHeight}
		>
			{text}
		</span>
	{/if}
</div>

<style>
	.warp-text {
		position: relative;
		display: block;
		width: 100%;
		min-height: 220px;
		overflow: hidden;
		isolation: isolate;
		border-radius: inherit;
	}
	.warp-text :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
	.fallback {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 7%;
		text-align: center;
		white-space: pre-line;
	}
</style>
