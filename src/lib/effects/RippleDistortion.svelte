<script module lang="ts">
	export type RippleTrigger = 'hover' | 'click' | 'both';
	export type RippleQuality = 'low' | 'medium' | 'high';

	type Wave = { x: number; y: number; scale: number; target: number; size: number; opacity: number };

	const POOL = 100;
	const fieldScale: Record<RippleQuality, number> = { low: 0.4, medium: 0.7, high: 1 };
	const START = 1.5;
	// a wave is gone once it has faded to 1/500
	const LIFE = Math.log(500);

	const rgb = (hex: string) => {
		let clean = hex.replace('#', '');
		if (clean.length === 3) clean = [...clean].map((c) => c + c).join('');
		const n = parseInt(clean, 16);
		return Number.isNaN(n) ? [1, 1, 1] : [n >> 16, (n >> 8) & 255, n & 255].map((c) => c / 255);
	};

	const waveVertex = /* glsl */ `
attribute vec2 position;
attribute vec2 uv;
attribute vec2 iOffset;
attribute vec2 iScale;
attribute float iOpacity;
varying vec2 vUv;
varying float vOpacity;
void main() {
  vUv = uv;
  vOpacity = iOpacity;
  gl_Position = vec4(iOffset + position * iScale, 0.0, 1.0);
}`;

	// one soft, ringed brush stamp, added into the displacement field
	const waveFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying float vOpacity;
uniform float uRings;
const float PI = 3.141592653589793;
const float EDGE = 0.006737947; // exp(-5), so the brush reaches zero at the rim
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  float brush = (exp(-r * 5.0) - EDGE) / (1.0 - EDGE);
  brush *= 0.55 + 0.45 * cos(sqrt(r) * PI * 2.0 * uRings);
  gl_FragColor = vec4(vec3(brush * vOpacity * vOpacity), 1.0);
}`;

	const screenVertex = /* glsl */ `
attribute vec2 position;
attribute vec2 uv;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

	const compositeFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uImage;
uniform sampler2D uField;
uniform vec2 uResolution;
uniform vec2 uImageSize;
uniform vec2 uTexel;
uniform vec3 uTint;
uniform vec3 uHighlight;
uniform float uStrength;
uniform float uSwirl;
uniform float uDispersion;
uniform float uGlint;
uniform float uTintAmount;
uniform float uGrayscale;
const float TAU = 6.283185307179586;

vec2 cover(vec2 uv) {
  vec2 size = max(uImageSize, vec2(1.0));
  vec2 ratio = uResolution / size;
  vec2 scaled = size * max(ratio.x, ratio.y);
  return (uv * uResolution - (uResolution - scaled) * 0.5) / scaled;
}

float field(vec2 offset) {
  return texture2D(uField, vUv + offset).r;
}

void main() {
  float amount = field(vec2(0.0));
  vec2 base = cover(vUv);
  float theta = amount * uSwirl * TAU;
  vec2 push = vec2(sin(theta), cos(theta)) * amount * uStrength;

  vec3 color = texture2D(uImage, base + push).rgb;
  if (uDispersion > 0.001) {
    float split = uDispersion * 0.25;
    color.r = texture2D(uImage, base + push * (1.0 + split)).r;
    color.b = texture2D(uImage, base + push * (1.0 - split)).b;
  }
  color = mix(color, vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), uGrayscale);
  color = mix(color, color * uTint * 1.9, clamp(amount * 1.6, 0.0, 1.0) * uTintAmount);

  if (uGlint > 0.001) {
    float dx = field(vec2(uTexel.x, 0.0)) - field(vec2(-uTexel.x, 0.0));
    float dy = field(vec2(0.0, uTexel.y)) - field(vec2(0.0, -uTexel.y));
    vec3 normal = normalize(vec3(-dx * 26.0, -dy * 26.0, 1.0));
    vec3 light = normalize(vec3(-0.35, 0.55, 1.0));
    float spec = pow(max(dot(normal, light), 0.0), 22.0);
    float flatSpec = pow(light.z, 22.0); // what still water reflects, subtracted so only ripples shine
    color += uHighlight * clamp((spec - flatSpec) / (1.0 - flatSpec), 0.0, 1.0) * uGlint;
  }
  gl_FragColor = vec4(color, 1.0);
}`;
</script>

<script lang="ts">
	import { Geometry, Mesh, Program, Renderer, RenderTarget, Texture, Triangle } from 'ogl';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Image the ripples distort, cover-fitted to the box. */
		src?: string;
		/** Diameter of each ripple, in px. */
		brushSize?: number;
		/** How far the image is pushed, as a share of its size. */
		strength?: number;
		/** Turns the push direction sweeps as a ripple builds; 0 pushes flat. */
		swirl?: number;
		/** Concentric swells inside each ripple; 0 is one plain blob. */
		rings?: number;
		/** How many times its own size a ripple grows before it dies. */
		spread?: number;
		/** How long a ripple lives, in seconds. */
		fade?: number;
		/** Pointer travel between ripples, in px. */
		spacing?: number;
		/** Split between the red and blue channels. */
		dispersion?: number;
		/** Sheen on the shoulders of each ripple. */
		glint?: number;
		/** Colour the disturbed water takes on, as hex. */
		tint?: string;
		tintAmount?: number;
		/** Drain the colour from the image so the folds read on tone alone. */
		grayscale?: boolean;
		/** Colour of the sheen, as hex. */
		highlightColor?: string;
		trigger?: RippleTrigger;
		/** How much larger a click ripple starts than a hover one. */
		clickStrength?: number;
		/** Resolution of the displacement field. */
		quality?: RippleQuality;
		enabled?: boolean;
		class?: string;
	}

	let {
		src = '/effects/demo/night-landscape.webp',
		brushSize = 150,
		strength = 0.2,
		swirl = 1,
		rings = 4,
		spread = 5,
		fade = 3,
		spacing = 15,
		dispersion = 0,
		glint = 0,
		tint = '#19b378',
		tintAmount = 0.1,
		grayscale = true,
		highlightColor = '#ffffff',
		trigger = 'hover',
		clickStrength = 2,
		quality = 'low',
		enabled = true,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;

	// rebuilt only when the image or the field resolution changes; the rest is read every frame
	$effect(() => {
		const image = src;
		const scale = fieldScale[quality] ?? 1;

		let renderer: Renderer;
		try {
			renderer = new Renderer({ antialias: false, dpr: Math.min(devicePixelRatio || 1, 2) });
		} catch {
			return; // no WebGL: leave the box empty
		}
		const gl = renderer.gl;
		gl.clearColor(0, 0, 0, 1);
		container.append(gl.canvas);

		const picture = new Texture(gl, {
			generateMipmaps: false,
			minFilter: gl.LINEAR,
			wrapS: gl.CLAMP_TO_EDGE,
			wrapT: gl.CLAMP_TO_EDGE
		});
		let alive = true;
		const loader = new Image();
		loader.crossOrigin = 'anonymous';
		loader.onload = () => {
			if (!alive) return;
			picture.image = loader;
			composite.uniforms.uImageSize.value = [loader.naturalWidth || 1, loader.naturalHeight || 1];
		};
		loader.src = image;

		const offsets = new Float32Array(POOL * 2);
		const scales = new Float32Array(POOL * 2);
		const opacities = new Float32Array(POOL);
		const waves: Wave[] = Array.from({ length: POOL }, () => ({
			x: 0,
			y: 0,
			scale: START,
			target: START,
			size: 1,
			opacity: 0
		}));
		let next = 0;

		const quad = new Geometry(gl, {
			position: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]) },
			uv: { size: 2, data: new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]) },
			iOffset: { instanced: 1, size: 2, data: offsets },
			iScale: { instanced: 1, size: 2, data: scales },
			iOpacity: { instanced: 1, size: 1, data: opacities }
		});
		const stamp = new Program(gl, {
			vertex: waveVertex,
			fragment: waveFragment,
			uniforms: { uRings: { value: 0 } },
			transparent: true,
			depthTest: false,
			depthWrite: false,
			cullFace: false
		});
		stamp.setBlendFunc(gl.ONE, gl.ONE);
		const stamps = new Mesh(gl, { geometry: quad, program: stamp, frustumCulled: false });

		const field = new RenderTarget(gl, {
			width: 2,
			height: 2,
			depth: false,
			minFilter: gl.LINEAR,
			magFilter: gl.LINEAR,
			wrapS: gl.CLAMP_TO_EDGE,
			wrapT: gl.CLAMP_TO_EDGE
		});
		const composite = new Program(gl, {
			vertex: screenVertex,
			fragment: compositeFragment,
			depthTest: false,
			depthWrite: false,
			uniforms: {
				uImage: { value: picture },
				uField: { value: field.texture },
				uResolution: { value: [1, 1] },
				uImageSize: { value: [1, 1] },
				uTexel: { value: [1, 1] },
				uTint: { value: [1, 1, 1] },
				uHighlight: { value: [1, 1, 1] },
				uStrength: { value: 0 },
				uSwirl: { value: 0 },
				uDispersion: { value: 0 },
				uGlint: { value: 0 },
				uTintAmount: { value: 0 },
				uGrayscale: { value: 0 }
			}
		});
		const screen = new Mesh(gl, { geometry: new Triangle(gl), program: composite });

		let width = 1;
		let height = 1;
		let dirty = true;
		const resize = () => {
			width = Math.max(1, container.clientWidth);
			height = Math.max(1, container.clientHeight);
			renderer.setSize(width, height);
			const fieldWidth = Math.max(2, Math.round(width * scale));
			const fieldHeight = Math.max(2, Math.round(height * scale));
			field.setSize(fieldWidth, fieldHeight);
			composite.uniforms.uResolution.value = [width, height];
			composite.uniforms.uTexel.value = [1 / fieldWidth, 1 / fieldHeight];
		};
		const observer = new ResizeObserver(() => (dirty = true));
		observer.observe(container);

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const drop = (x: number, y: number, power: number) => {
			Object.assign(waves[next], {
				x,
				y,
				scale: START * power,
				target: START * Math.max(1, spread) * power,
				size: Math.max(1, brushSize),
				opacity: 1
			});
			next = (next + 1) % POOL;
		};
		// pointer position with y up, or null outside the box
		const local = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			if (!rect.width || !rect.height || x < 0 || y < 0 || x > rect.width || y > rect.height)
				return null;
			return [x, rect.height - y];
		};

		let lastX = 0;
		let lastY = 0;
		const onMove = (event: PointerEvent) => {
			if (!enabled || still.matches || trigger === 'click') return;
			const point = local(event);
			if (!point) return;
			const step = Math.max(1, spacing);
			if (Math.abs(point[0] - lastX) <= step && Math.abs(point[1] - lastY) <= step) return;
			[lastX, lastY] = point;
			drop(lastX, lastY, 1);
		};
		const onDown = (event: PointerEvent) => {
			if (!enabled || still.matches || trigger === 'hover') return;
			const point = local(event);
			if (point) drop(point[0], point[1], Math.max(1, clickStrength));
		};
		// on window so content stacked above the canvas still stirs the water
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });

		let frame = 0;
		let previous = 0;
		const draw = (now: number) => {
			frame = requestAnimationFrame(draw);
			if (dirty) {
				dirty = false;
				resize();
			}
			const delta = previous ? Math.min(0.05, (now - previous) / 1000) : 0;
			previous = now;
			const growth = 1 - Math.exp(-delta * 1.09);
			const decay = Math.exp((-delta * LIFE) / Math.max(0.15, fade));

			waves.forEach((wave, i) => {
				if (wave.opacity > 0) {
					wave.opacity *= decay;
					wave.scale += (wave.target - wave.scale) * growth;
					if (wave.opacity < 0.002) wave.opacity = 0;
				}
				opacities[i] = wave.opacity;
				if (!wave.opacity) return;
				const half = (wave.scale * wave.size) / 2;
				offsets.set([(wave.x / width) * 2 - 1, (wave.y / height) * 2 - 1], i * 2);
				scales.set([(half / width) * 2, (half / height) * 2], i * 2);
			});
			quad.attributes.iOffset.needsUpdate = true;
			quad.attributes.iScale.needsUpdate = true;
			quad.attributes.iOpacity.needsUpdate = true;

			stamp.uniforms.uRings.value = rings;
			const uniforms = composite.uniforms;
			uniforms.uStrength.value = strength;
			uniforms.uSwirl.value = swirl;
			uniforms.uDispersion.value = dispersion;
			uniforms.uGlint.value = glint;
			uniforms.uTintAmount.value = tintAmount;
			uniforms.uGrayscale.value = grayscale ? 1 : 0;
			uniforms.uTint.value = rgb(tint);
			uniforms.uHighlight.value = rgb(highlightColor);

			renderer.render({ scene: stamps, target: field });
			renderer.render({ scene: screen });
		};
		frame = requestAnimationFrame(draw);

		return () => {
			alive = false;
			cancelAnimationFrame(frame);
			observer.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			gl.canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div bind:this={container} class={['ripple-distortion', className]} {...rest}></div>

<style>
	.ripple-distortion {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background: #000;
	}
	.ripple-distortion > :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
