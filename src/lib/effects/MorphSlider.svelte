<script module lang="ts">
	export type MorphTransition = 'melt' | 'ripple' | 'shear' | 'swirl';

	export interface MorphItem {
		image: string;
		caption?: string;
	}

	const transitions: Record<MorphTransition, number> = { melt: 0, ripple: 1, shear: 2, swirl: 3 };

	const defaultItems: MorphItem[] = [
		{ image: '/effects/demo/day-landscape.webp', caption: 'Padang pagi' },
		{ image: '/effects/demo/night-landscape.webp', caption: 'Bulan terbit' },
		{ image: '/effects/demo/day-sky.webp', caption: 'Langit cerah' },
		{ image: '/effects/demo/night-sky.webp', caption: 'Bintang malam' }
	];

	const vertex = /* glsl */ `
attribute vec2 position;
attribute vec2 uv;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `
precision highp float;

uniform sampler2D tCurrent;
uniform sampler2D tNext;
uniform vec2 uResolution;
uniform vec2 uCurrentSize;
uniform vec2 uNextSize;
uniform float uProgress;
uniform float uDir;
uniform int uMode;
uniform float uIntensity;
uniform float uScale;
uniform float uAberration;
uniform float uDrift;
uniform float uTime;
uniform float uReduce;
uniform vec2 uPointer;
uniform vec3 uOverlay;

varying vec2 vUv;

const float PI = 3.14159265359;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p *= 2.0;
    a *= 0.5;
  }
  return v;
}

mat2 rot(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

// scale the uv so the image covers the canvas without stretching
vec2 coverUV(vec2 uv, vec2 res, vec2 img) {
  float rA = res.x / max(res.y, 1.0);
  float iA = img.x / max(img.y, 1.0);
  vec2 s = vec2(1.0);
  float ratio = rA / max(iA, 0.0001);
  if (ratio > 1.0) {
    s.y = 1.0 / ratio;
  } else {
    s.x = ratio;
  }
  return (uv - 0.5) * s + 0.5;
}

void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  float env = sin(p * PI);

  vec2 uv = vUv;

  uv += vec2(sin(uTime * 0.25 + uv.y * 4.0), cos(uTime * 0.22 + uv.x * 4.0)) * uDrift * 0.008;
  uv = (uv - 0.5) * (1.0 - uDrift * 0.02 * sin(uTime * 0.4)) + 0.5;

  vec2 uvC = uv;
  vec2 uvN = uv;
  float m = smoothstep(0.0, 1.0, p);

  if (uReduce < 0.5) {
    if (uMode == 3) {
      vec2 c = uv - 0.5;
      float r = length(c);
      float ang = env * uIntensity * 3.5 * (1.0 - r);
      uvC = rot(ang) * c + 0.5;
      uvN = rot(-ang) * c + 0.5;
      m = smoothstep(0.0, 1.0, p);
    } else if (uMode == 1) {
      float d = distance(uv, uPointer);
      float ring = p * 1.6;
      float wave = sin((d - ring) * 30.0) * env;
      vec2 dir = normalize(uv - uPointer + 1e-4);
      vec2 disp = dir * wave * uIntensity * 0.25;
      uvC = uv + disp;
      uvN = uv + disp * 0.6;
      m = 1.0 - smoothstep(ring - 0.03, ring + 0.03, d);
    } else if (uMode == 2) {
      float slices = 14.0;
      float row = floor(uv.y * slices);
      float rnd = hash11(row);
      vec2 disp = vec2((rnd - 0.5) * env * uIntensity * 0.6, 0.0);
      uvC = uv + disp;
      uvN = uv + disp;
      float localX = uDir > 0.0 ? uv.x : 1.0 - uv.x;
      float th = p * 1.5 - 0.25 + (rnd - 0.5) * 0.25;
      m = 1.0 - smoothstep(th - 0.06, th + 0.06, localX);
    } else {
      float nn = fbm(uv * uScale + uTime * 0.03);
      float warp = fbm(uv * uScale * 1.7 - uTime * 0.02);
      vec2 g = vec2(nn, warp) - 0.5;
      uvC = uv + g * uIntensity * 0.5 * p;
      uvN = uv - g * uIntensity * 0.5 * (1.0 - p);
      m = smoothstep(nn - 0.15, nn + 0.15, p);
    }
  }

  vec2 sC = coverUV(uvC, uResolution, uCurrentSize);
  vec2 sN = coverUV(uvN, uResolution, uNextSize);

  float ca = uReduce < 0.5 ? uAberration * env * 0.03 : 0.0;

  vec3 colC = vec3(
    texture2D(tCurrent, sC + vec2(ca, 0.0)).r,
    texture2D(tCurrent, sC).g,
    texture2D(tCurrent, sC - vec2(ca, 0.0)).b
  );
  vec3 colN = vec3(
    texture2D(tNext, sN + vec2(ca, 0.0)).r,
    texture2D(tNext, sN).g,
    texture2D(tNext, sN - vec2(ca, 0.0)).b
  );

  vec3 col = mix(colC, colN, m);

  float vig = smoothstep(1.25, 0.25, length(uv - 0.5));
  col = mix(col, uOverlay, (1.0 - vig) * 0.28);

  gl_FragColor = vec4(col, 1.0);
}`;

	function rgb(hex: string): [number, number, number] {
		let digits = hex.replace('#', '');
		if (digits.length === 3) digits = [...digits].map((char) => char + char).join('');
		const value = parseInt(digits, 16) || 0;
		return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
	}
</script>

<script lang="ts">
	import { gsap } from 'gsap';
	import { Mesh, Program, Renderer, Texture, Triangle } from 'ogl';
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
		items?: MorphItem[];
		/** The slide shown first. */
		startIndex?: number;
		transition?: MorphTransition;
		/** Length of one transition, in seconds. */
		duration?: number;
		/** A GSAP ease name that drives the transition. */
		ease?: string;
		/** How far the images warp during the transition. */
		intensity?: number;
		/** Frequency of the noise field; it shapes melt the most. */
		scale?: number;
		/** RGB split that peaks halfway through a transition. */
		aberration?: number;
		/** Idle breathing of the current image, 0 to hold it still. */
		drift?: number;
		autoplay?: boolean;
		/** Seconds a slide stays before autoplay moves on. */
		autoplayDelay?: number;
		/** Wrap around at both ends. */
		loop?: boolean;
		/** Corner radius, in px. */
		radius?: number;
		/** Tint of the soft vignette at the edges, as a hex colour. */
		overlayColor?: string;
		showCaptions?: boolean;
		showControls?: boolean;
		showIndicators?: boolean;
	}

	let {
		items = defaultItems,
		startIndex = 0,
		transition = 'melt',
		duration = 1.1,
		ease = 'power2.inOut',
		intensity = 0.55,
		scale = 2.4,
		aberration = 0.35,
		drift = 0.4,
		autoplay = false,
		autoplayDelay = 4,
		loop = true,
		radius = 4,
		overlayColor = '#0a0a0a',
		showCaptions = true,
		showControls = true,
		showIndicators = true,
		class: className,
		...rest
	}: Props = $props();

	interface Engine {
		/** Move one step, or straight to slide `to`. */
		go: (direction: number, to?: number) => void;
		point: (x: number, y: number) => void;
		beginDrag: () => boolean;
		drag: (fraction: number) => void;
		endDrag: () => void;
	}

	let stage: HTMLDivElement;
	let engine: Engine | undefined;
	let index = $state(untrack(() => startIndex));
	let hovering = $state(false);
	let grab: { x: number; width: number } | null = null;

	const hasCaptions = $derived(items.some((item) => item.caption));

	// the GL scene is rebuilt only when the slides change; the look options are read every frame
	function build(list: MorphItem[], first: number) {
		const count = list.length;
		if (!count) return;

		let renderer: Renderer;
		try {
			renderer = new Renderer({ alpha: false, antialias: true, dpr: Math.min(devicePixelRatio || 1, 2) });
		} catch {
			return; // no WebGL: leave the box empty
		}
		const gl = renderer.gl;
		gl.clearColor(0.05, 0.05, 0.06, 1);
		const canvas = gl.canvas as HTMLCanvasElement;
		stage.append(canvas);

		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const wrap = (i: number) => ((i % count) + count) % count;

		// until an image has loaded, a dark pixel block stands in for it
		const placeholder = new Texture(gl, {
			image: new Uint8Array(Array.from({ length: 16 }, () => [20, 20, 20, 255]).flat()),
			width: 4,
			height: 4,
			generateMipmaps: false
		});
		const textures = list.map(() => placeholder);
		const sizes = list.map(() => [1, 1]);

		let current = Math.min(count - 1, Math.max(0, first));
		let upcoming = current;
		let animating = false;
		let dragDir = 0;
		let isDragging = false;
		let tween: gsap.core.Tween | undefined;
		let frame = 0;
		let alive = true;

		const program = new Program(gl, {
			vertex,
			fragment,
			uniforms: {
				tCurrent: { value: textures[current] },
				tNext: { value: textures[current] },
				uResolution: { value: [1, 1] },
				uCurrentSize: { value: sizes[current] },
				uNextSize: { value: sizes[current] },
				uProgress: { value: 0 },
				uDir: { value: 1 },
				uMode: { value: 0 },
				uIntensity: { value: 0 },
				uScale: { value: 0 },
				uAberration: { value: 0 },
				uDrift: { value: 0 },
				uTime: { value: 0 },
				// reduced motion keeps a plain cross-fade
				uReduce: { value: reduced ? 1 : 0 },
				uPointer: { value: [0.5, 0.5] },
				uOverlay: { value: [0, 0, 0] }
			}
		});
		const uniforms = program.uniforms;
		const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });

		const syncLook = () => {
			uniforms.uMode.value = transitions[transition] ?? 0;
			uniforms.uIntensity.value = intensity;
			uniforms.uScale.value = scale;
			uniforms.uAberration.value = aberration;
			uniforms.uDrift.value = reduced ? 0 : drift;
			uniforms.uOverlay.value = rgb(overlayColor);
		};

		const resize = () => {
			renderer.setSize(Math.max(stage.clientWidth, 1), Math.max(stage.clientHeight, 1));
			uniforms.uResolution.value = [canvas.width, canvas.height];
			renderer.render({ scene: mesh });
		};
		const observer = new ResizeObserver(resize);
		observer.observe(stage);
		resize();

		list.forEach(({ image: src }, i) => {
			const image = new Image();
			image.crossOrigin = 'anonymous';
			image.onload = () => {
				if (!alive) return;
				textures[i] = new Texture(gl, { image, generateMipmaps: false });
				sizes[i] = [image.naturalWidth || 1, image.naturalHeight || 1];
				if (i === current) {
					uniforms.tCurrent.value = textures[i];
					uniforms.uCurrentSize.value = sizes[i];
				}
				if (animating && i === upcoming) {
					uniforms.tNext.value = textures[i];
					uniforms.uNextSize.value = sizes[i];
				}
			};
			image.src = src;
		});

		const tick = (now: number) => {
			uniforms.uTime.value = now * 0.001;
			if (!isDragging && !animating) syncLook();
			renderer.render({ scene: mesh });
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);

		const onContextLost = (event: Event) => {
			event.preventDefault();
			cancelAnimationFrame(frame);
		};
		canvas.addEventListener('webglcontextlost', onContextLost);

		const show = (i: number) => {
			if (i !== index) index = i;
		};

		// point the two texture slots at the slide we leave and the slide we go to
		const stageSlides = (direction: number, to: number) => {
			upcoming = to;
			uniforms.tCurrent.value = textures[current];
			uniforms.uCurrentSize.value = sizes[current];
			uniforms.tNext.value = textures[to];
			uniforms.uNextSize.value = sizes[to];
			uniforms.uDir.value = direction;
		};

		const land = (to: number) => {
			current = to;
			uniforms.tCurrent.value = textures[to];
			uniforms.uCurrentSize.value = sizes[to];
			uniforms.uProgress.value = 0;
			animating = false;
			tween = undefined;
			show(to);
		};

		const outOfRange = (direction: number) => !loop && (current + direction < 0 || current + direction > count - 1);

		engine = {
			go(direction, to) {
				if (animating || isDragging || count < 2) return;
				if (to === undefined) {
					if (outOfRange(direction)) return;
					to = wrap(current + direction);
				}
				syncLook();
				stageSlides(direction, to);
				animating = true;
				show(to);
				const target = to;
				tween = gsap.fromTo(
					uniforms.uProgress,
					{ value: 0 },
					{
						value: 1,
						duration: reduced ? Math.min(duration, 0.4) : duration,
						ease,
						onComplete: () => land(target)
					}
				);
			},
			point(x, y) {
				uniforms.uPointer.value = [x, y];
			},
			beginDrag() {
				if (animating || count < 2) return false;
				isDragging = true;
				dragDir = 0;
				syncLook();
				return true;
			},
			// fraction is the pointer travel in widths: left (negative) goes forward
			drag(fraction) {
				if (!isDragging) return;
				const direction = fraction < 0 ? 1 : -1;
				if (outOfRange(direction)) {
					uniforms.uProgress.value = 0;
					return;
				}
				if (direction !== dragDir) {
					dragDir = direction;
					stageSlides(direction, wrap(current + direction));
				}
				const progress = Math.min(Math.abs(fraction), 1);
				uniforms.uProgress.value = progress;
				show(progress > 0.5 ? wrap(current + direction) : current);
			},
			endDrag() {
				if (!isDragging) return;
				isDragging = false;
				if (dragDir === 0) return;
				const to = wrap(current + dragDir);
				const forward = (uniforms.uProgress.value as number) > 0.4;
				animating = true;
				show(forward ? to : current);
				tween = gsap.to(uniforms.uProgress, {
					value: forward ? 1 : 0,
					duration: reduced ? 0.3 : 0.5,
					ease: 'power2.out',
					onComplete: () => {
						if (forward) land(to);
						else {
							animating = false;
							tween = undefined;
						}
					}
				});
			}
		};

		show(current);

		return () => {
			alive = false;
			engine = undefined;
			cancelAnimationFrame(frame);
			tween?.kill();
			observer.disconnect();
			canvas.removeEventListener('webglcontextlost', onContextLost);
			for (const texture of new Set([placeholder, ...textures])) gl.deleteTexture(texture.texture);
			gl.deleteProgram(program.program);
			canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	}

	$effect(() => {
		const [list, first] = [items, startIndex];
		return untrack(() => build(list, first));
	});

	$effect(() => {
		if (!autoplay || hovering || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		void index; // every slide change restarts the wait
		const timer = setTimeout(() => engine?.go(1), Math.max(autoplayDelay, 1) * 1000);
		return () => clearTimeout(timer);
	});

	function pointerDown(event: PointerEvent) {
		const rect = stage.getBoundingClientRect();
		engine?.point((event.clientX - rect.left) / rect.width, 1 - (event.clientY - rect.top) / rect.height);
		if (!engine?.beginDrag()) return;
		grab = { x: event.clientX, width: rect.width || 1 };
		try {
			stage.setPointerCapture(event.pointerId);
		} catch {
			// the pointer is already gone
		}
	}

	function pointerMove(event: PointerEvent) {
		if (grab) engine?.drag((event.clientX - grab.x) / grab.width);
	}

	function pointerUp() {
		if (!grab) return;
		grab = null;
		engine?.endDrag();
	}

	function keyDown(event: KeyboardEvent) {
		if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
		event.preventDefault();
		engine?.go(event.key === 'ArrowRight' ? 1 : -1);
	}

	function goTo(i: number) {
		if (i !== index) engine?.go(i > index ? 1 : -1, i);
	}
</script>

<div
	class={['morph-slider', className]}
	role="presentation"
	style:border-radius="{radius}px"
	style:--ms-swap="{(duration * 0.66).toFixed(3)}s"
	style:--ms-dot="{(duration * 0.45).toFixed(3)}s"
	onmouseenter={() => (hovering = true)}
	onmouseleave={() => (hovering = false)}
	{...rest}
>
	<!-- the focusable stage adds arrow keys and dragging on top of the previous and next buttons -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<div
		bind:this={stage}
		class="stage"
		role="group"
		aria-roledescription="carousel"
		aria-label="Penggeser gambar"
		tabindex="0"
		onkeydown={keyDown}
		onpointerdown={pointerDown}
		onpointermove={pointerMove}
		onpointerup={pointerUp}
		onpointercancel={pointerUp}
	></div>

	{#if showCaptions && hasCaptions}
		<div class="captions" aria-live="polite">
			{#each items as item, i (i)}
				{#if item.caption}
					<span class="caption" data-active={i === index || undefined} aria-hidden={i === index ? undefined : true}>
						{item.caption}
					</span>
				{/if}
			{/each}
		</div>
	{/if}

	{#if showControls}
		<div class="controls">
			<button type="button" class="arrow" aria-label="Slide sebelumnya" onclick={() => engine?.go(-1)}>
				<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
			</button>
			<button type="button" class="arrow" aria-label="Slide berikutnya" onclick={() => engine?.go(1)}>
				<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
			</button>
		</div>
	{/if}

	{#if showIndicators}
		<div class="dots" role="tablist" aria-label="Slide">
			{#each items as _, i (i)}
				<button
					type="button"
					class="dot"
					role="tab"
					aria-selected={i === index}
					aria-label="Ke slide {i + 1}"
					onclick={() => goTo(i)}
				></button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.morph-slider {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background: var(--nu-ink, #0a0a0a);
		touch-action: pan-y;
		user-select: none;
	}
	.stage {
		position: absolute;
		inset: 0;
		outline: none;
		cursor: grab;
	}
	.stage:active {
		cursor: grabbing;
	}
	.stage:focus-visible {
		box-shadow: inset 0 0 0 2px rgb(255 255 255 / 0.7);
	}
	.stage :global(canvas) {
		display: block;
	}

	.captions {
		position: absolute;
		bottom: 22px;
		left: 22px;
		z-index: 2;
		display: grid;
		max-width: 70%;
		pointer-events: none;
	}
	.caption {
		display: inline-block;
		grid-area: 1 / 1;
		justify-self: start;
		padding: 8px 14px;
		border-radius: var(--nu-radius-control, 4px);
		background: rgb(10 10 12 / 0.42);
		backdrop-filter: blur(8px);
		color: #fff;
		font-size: 15px;
		font-weight: 600;
		letter-spacing: 0.01em;
		opacity: 0;
		transform: translateY(12px);
		filter: blur(6px);
		transition:
			opacity var(--ms-swap) cubic-bezier(0.16, 1, 0.3, 1),
			transform var(--ms-swap) cubic-bezier(0.16, 1, 0.3, 1),
			filter var(--ms-swap) cubic-bezier(0.16, 1, 0.3, 1);
		pointer-events: none;
	}
	.caption[data-active] {
		opacity: 1;
		transform: none;
		filter: none;
	}

	.controls {
		position: absolute;
		top: 50%;
		right: 0;
		left: 0;
		z-index: 3;
		display: flex;
		justify-content: space-between;
		padding: 0 16px;
		transform: translateY(-50%);
		pointer-events: none;
	}
	.arrow {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 40px;
		height: 40px;
		padding: 0;
		border: 1px solid rgb(255 255 255 / 0.2);
		border-radius: 50%;
		background: rgb(12 12 14 / 0.4);
		backdrop-filter: blur(12px);
		color: #fff;
		cursor: pointer;
		pointer-events: auto;
		transition: transform 0.2s ease;
	}
	.arrow:hover {
		background: rgb(24 24 28 / 0.6);
		transform: scale(1.05);
	}
	.arrow:active {
		transform: scale(0.95);
	}
	.arrow svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.arrow:focus-visible,
	.dot:focus-visible {
		outline: 2px solid rgb(255 255 255 / 0.8);
		outline-offset: 2px;
	}

	.dots {
		position: absolute;
		right: 0;
		bottom: 18px;
		left: 0;
		z-index: 3;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
	}
	.dot {
		width: 8px;
		height: 8px;
		padding: 0;
		border: 0;
		border-radius: 9999px;
		background: rgb(255 255 255 / 0.35);
		cursor: pointer;
		transition:
			width var(--ms-dot) cubic-bezier(0.16, 1, 0.3, 1),
			background-color var(--ms-dot) ease;
	}
	.dot[aria-selected='true'] {
		width: 22px;
		background: rgb(255 255 255 / 0.95);
	}

	@media (prefers-reduced-motion: reduce) {
		.caption {
			transform: none;
			filter: none;
		}
		.arrow,
		.dot {
			transition: none;
		}
	}
</style>
