<script module lang="ts">
	const MAX_COLORS = 8;

	const vertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 1.0);
}`;

	// one band per colour; with no colours the bands go into the red, green and blue channels
	const fragment = /* glsl */ `
#define MAX_COLORS ${MAX_COLORS}
uniform vec2 uCanvas;
uniform float uTime;
uniform vec2 uRot;
uniform int uColorCount;
uniform vec3 uColors[MAX_COLORS];
uniform bool uTransparent;
uniform float uScale;
uniform float uFrequency;
uniform float uWarpStrength;
uniform vec2 uPointer;
uniform float uMouseInfluence;
uniform float uParallax;
uniform float uNoise;
uniform int uIterations;
uniform float uIntensity;
uniform float uBandWidth;
varying vec2 vUv;

float band(vec2 s, vec2 shift, float t, float index) {
  vec2 r = sin(1.5 * (s.yx * uFrequency) + 2.0 * cos(s * uFrequency));
  float plain = length(r + sin(5.0 * r.y * uFrequency - 3.0 * t + index) / 4.0);
  float below = clamp(uWarpStrength, 0.0, 1.0);
  float gain = 1.0 + max(uWarpStrength - 1.0, 0.0);
  vec2 warped = s + (r - s) * below * gain;
  float spare = 1.0 - below * gain;
  if (spare != 0.0) warped -= shift * spare;
  float bent = length(warped + sin(5.0 * warped.y * uFrequency - 3.0 * t + index) / 4.0);
  float m = mix(plain, bent, pow(below, 0.3));
  return 1.0 - exp(-uBandWidth / exp(uBandWidth * m));
}

void main() {
  float t = uTime;
  vec2 p = vUv * 2.0 - 1.0 + uPointer * uParallax * 0.1;
  vec2 rp = vec2(p.x * uRot.x - p.y * uRot.y, p.x * uRot.y + p.y * uRot.x);
  vec2 q = vec2(rp.x * uCanvas.x / uCanvas.y, rp.y) / max(uScale, 0.0001);
  q /= 0.5 + 0.2 * dot(q, q);
  q += 0.2 * cos(t) - 7.56;
  vec2 shift = vec2(0.2 * cos(t) - 7.56);
  q += (uPointer - rp) * uMouseInfluence * 0.2;

  for (int j = 0; j < 5; j++) {
    if (j >= uIterations - 1) break;
    q += (sin(1.5 * (q.yx * uFrequency) + 2.0 * cos(q * uFrequency)) - q) * 0.15;
    shift *= 0.85;
  }

  vec3 col = vec3(0.0);
  float a = 1.0;
  vec2 s = q;
  if (uColorCount > 0) {
    float cover = 0.0;
    for (int i = 0; i < MAX_COLORS; i++) {
      if (i >= uColorCount) break;
      s -= 0.01;
      float w = band(s, shift, t, float(i));
      col += uColors[i] * w;
      cover = max(cover, w);
    }
    col = clamp(col, 0.0, 1.0);
    if (uTransparent) a = cover;
  } else {
    for (int k = 0; k < 3; k++) {
      s -= 0.01;
      col[k] = band(s, shift, t, float(k));
    }
    if (uTransparent) a = max(max(col.r, col.g), col.b);
  }

  col *= uIntensity;
  if (uNoise > 0.0001) {
    float n = fract(sin(dot(gl_FragCoord.xy + vec2(uTime), vec2(12.9898, 78.233))) * 43758.5453123);
    col = clamp(col + (n - 0.5) * uNoise, 0.0, 1.0);
  }
  gl_FragColor = vec4(uTransparent ? col * a : col, a);
}`;

	const toVector = (hex: string): [number, number, number] => {
		const digits = hex.replace('#', '').trim();
		const full = digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits;
		return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as [number, number, number];
	};
</script>

<script lang="ts">
	import * as THREE from 'three';

	interface Props {
		/** Angle of the bands, in degrees. */
		rotation?: number;
		/** How fast the bands flow. */
		speed?: number;
		/** Up to 8 hex colours, one per band; empty splits the bands into red, green and blue. */
		colors?: string[];
		/** Let the page show through where no band is drawn. */
		transparent?: boolean;
		/** Extra turn per second, in degrees. */
		autoRotate?: number;
		/** Zoom of the pattern; higher is bigger. */
		scale?: number;
		frequency?: number;
		warpStrength?: number;
		/** How far the bands lean toward the pointer. */
		mouseInfluence?: number;
		/** How far the pattern shifts with the pointer. */
		parallax?: number;
		/** Film grain, 0 to switch it off. */
		noise?: number;
		/** Extra folds of the pattern, 1 to 6. */
		iterations?: number;
		intensity?: number;
		/** Sharpness of each band; higher is thinner. */
		bandWidth?: number;
		class?: string;
		style?: string;
	}

	let {
		rotation = 90,
		speed = 0.2,
		colors = ['#0f8a5b', '#19b378', '#6fddad', '#976bfc'],
		transparent = true,
		autoRotate = 0,
		scale = 1,
		frequency = 1,
		warpStrength = 1,
		mouseInfluence = 1,
		parallax = 0.5,
		noise = 0.15,
		iterations = 1,
		intensity = 1.5,
		bandWidth = 6,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;

	const palette = $derived(colors.filter(Boolean).slice(0, MAX_COLORS).map(toVector));

	$effect(() => {
		let renderer: THREE.WebGLRenderer;
		try {
			renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
		} catch {
			return; // no WebGL: leave the box empty
		}
		renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
		container.append(renderer.domElement);

		const uniforms = {
			uCanvas: { value: new THREE.Vector2(1, 1) },
			uTime: { value: 0 },
			uRot: { value: new THREE.Vector2(1, 0) },
			uColorCount: { value: 0 },
			uColors: { value: Array.from({ length: MAX_COLORS }, () => new THREE.Vector3()) },
			uTransparent: { value: true },
			uScale: { value: 1 },
			uFrequency: { value: 1 },
			uWarpStrength: { value: 1 },
			uPointer: { value: new THREE.Vector2() },
			uMouseInfluence: { value: 1 },
			uParallax: { value: 0.5 },
			uNoise: { value: 0 },
			uIterations: { value: 1 },
			uIntensity: { value: 1 },
			uBandWidth: { value: 6 }
		};
		const geometry = new THREE.PlaneGeometry(2, 2);
		const material = new THREE.ShaderMaterial({
			vertexShader: vertex,
			fragmentShader: fragment,
			uniforms,
			premultipliedAlpha: true,
			transparent: true
		});
		const scene = new THREE.Scene().add(new THREE.Mesh(geometry, material));
		const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

		const resize = () => {
			const width = container.clientWidth || 1;
			const height = container.clientHeight || 1;
			renderer.setSize(width, height, false);
			uniforms.uCanvas.value.set(width, height);
		};
		const sizes = new ResizeObserver(resize);
		sizes.observe(container);
		resize();

		let visible = true;
		const seen = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
		});
		seen.observe(container);

		const target = new THREE.Vector2();
		const onMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			target.set(
				((event.clientX - rect.left) / (rect.width || 1)) * 2 - 1,
				1 - ((event.clientY - rect.top) / (rect.height || 1)) * 2
			);
		};
		container.addEventListener('pointermove', onMove);

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		let frame = 0;
		let clock = 0;
		let last = performance.now();
		const draw = (now: number) => {
			frame = requestAnimationFrame(draw);
			// clamped so a hidden tab or an offscreen spell does not jump the flow
			const dt = Math.min((now - last) / 1000, 0.05);
			last = now;
			if (!visible) return;
			// with reduced motion the bands hold still; the pointer still bends them
			if (!still.matches) clock += dt;
			uniforms.uPointer.value.lerp(target, Math.min(1, dt * 8));

			const degrees = (rotation % 360) + (still.matches ? 0 : autoRotate * clock);
			const radians = (degrees * Math.PI) / 180;
			uniforms.uRot.value.set(Math.cos(radians), Math.sin(radians));
			uniforms.uTime.value = clock * speed;
			uniforms.uScale.value = scale;
			uniforms.uFrequency.value = frequency;
			uniforms.uWarpStrength.value = warpStrength;
			uniforms.uMouseInfluence.value = mouseInfluence;
			uniforms.uParallax.value = parallax;
			uniforms.uNoise.value = noise;
			uniforms.uIterations.value = iterations;
			uniforms.uIntensity.value = intensity;
			uniforms.uBandWidth.value = bandWidth;
			uniforms.uTransparent.value = transparent;
			uniforms.uColorCount.value = palette.length;
			uniforms.uColors.value.forEach((slot, i) => slot.fromArray(palette[i] ?? [0, 0, 0]));
			renderer.setClearColor(0x000000, transparent ? 0 : 1);
			renderer.render(scene, camera);
		};
		frame = requestAnimationFrame(draw);

		return () => {
			cancelAnimationFrame(frame);
			sizes.disconnect();
			seen.disconnect();
			container.removeEventListener('pointermove', onMove);
			geometry.dispose();
			material.dispose();
			renderer.dispose();
			renderer.forceContextLoss();
			renderer.domElement.remove();
		};
	});
</script>

<div bind:this={container} class={['color-bends', className]} {style}></div>

<style>
	.color-bends {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.color-bends :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
