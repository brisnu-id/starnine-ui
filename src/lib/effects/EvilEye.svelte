<script lang="ts">
	import { Mesh, Program, Renderer, Texture, Triangle } from 'ogl';

	interface Props {
		/** Colour of the iris and its flames, as a 6-digit hex. */
		eyeColor?: string;
		/** Overall brightness. */
		intensity?: number;
		pupilSize?: number;
		irisWidth?: number;
		glowIntensity?: number;
		/** Size of the eye; lower is bigger. */
		scale?: number;
		noiseScale?: number;
		/** How far the pupil follows the pointer, 0 to switch it off. */
		pupilFollow?: number;
		flameSpeed?: number;
		/** Added under the eye, as a 6-digit hex; black leaves the canvas transparent. */
		backgroundColor?: string;
		class?: string;
	}

	let {
		eyeColor = '#19b378',
		intensity = 1.5,
		pupilSize = 0.6,
		irisWidth = 0.25,
		glowIntensity = 0.35,
		scale = 0.8,
		noiseScale = 1,
		pupilFollow = 1,
		flameSpeed = 1,
		backgroundColor = '#000000',
		class: className
	}: Props = $props();

	let container: HTMLDivElement;

	const rgb = (hex: string) =>
		[0, 2, 4].map((i) => parseInt(hex.replace('#', '').slice(i, i + 2), 16) / 255);

	/** Tileable value noise, eight octaves, as grey RGBA bytes. */
	function noiseTexture(size: number) {
		const data = new Uint8Array(size * size * 4);
		const hash = (x: number, y: number, seed: number) => {
			let n = x * 374761393 + y * 668265263 + seed * 1274126177;
			n = Math.imul(n ^ (n >>> 13), 1274126177);
			return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
		};
		const wrap = (value: number, period: number) => ((value % period) + period) % period;
		const sample = (px: number, py: number, frequency: number, seed: number) => {
			const fx = (px / size) * frequency;
			const fy = (py / size) * frequency;
			const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
			const [tx, ty] = [fx - ix, fy - iy];
			const corner = (dx: number, dy: number) =>
				hash(wrap(ix + dx, frequency), wrap(iy + dy, frequency), seed);
			return (
				corner(0, 0) * (1 - tx) * (1 - ty) +
				corner(1, 0) * tx * (1 - ty) +
				corner(0, 1) * (1 - tx) * ty +
				corner(1, 1) * tx * ty
			);
		};
		for (let y = 0; y < size; y++)
			for (let x = 0; x < size; x++) {
				let value = 0;
				let total = 0;
				for (let octave = 0, amplitude = 0.4; octave < 8; octave++, amplitude *= 0.65) {
					value += amplitude * sample(x, y, 32 << octave, octave * 31);
					total += amplitude;
				}
				const byte = Math.round(Math.min(1, Math.max(0, (value / total - 0.5) * 2.2 + 0.5)) * 255);
				data.fill(byte, (y * size + x) * 4, (y * size + x) * 4 + 3);
				data[(y * size + x) * 4 + 3] = 255;
			}
		return data;
	}

	const vertex = /* glsl */ `
attribute vec2 uv;
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

	const fragment = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uResolution;
uniform sampler2D uNoise;
uniform float uPupilSize;
uniform float uIrisWidth;
uniform float uGlow;
uniform float uIntensity;
uniform float uScale;
uniform float uNoiseScale;
uniform vec2 uPointer;
uniform float uFollow;
uniform float uSpeed;
uniform vec3 uEye;
uniform vec3 uBackground;

float ring(float mask, float edge, float width, float offset, float span, float noise) {
  float value = clamp(-(mask - edge) / width, 0.0, 1.0);
  value = (value * mask - offset) / span + noise - 0.5;
  return clamp(value * 1.3, 0.0, 1.0);
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - uResolution.xy) / uResolution.y / uScale;
  float t = uTime * uSpeed;
  vec2 polar = vec2(length(uv) * 2.0, atan(uv.x, uv.y) / 3.14 * 0.3);
  float a = texture2D(uNoise, polar * vec2(0.2, 7.0) * uNoiseScale + vec2(-t * 0.1, 0.0)).r;
  float b = texture2D(uNoise, polar * vec2(0.3, 4.0) * uNoiseScale + vec2(-t * 0.2, 0.0)).r;
  float c = texture2D(uNoise, polar * vec2(0.1, 5.0) * uNoiseScale + vec2(-t * 0.1, 0.0)).r;

  float mask = 1.0 - length(uv);
  float iris = ring(mask, 0.7, uIrisWidth, 0.2, 0.28, a) + ring(mask, 0.5, 0.2, 0.1, 0.38, c);
  float core = (mask - 0.2) * b * 2.0;

  vec2 pupilUv = uv - uPointer * uFollow * 0.12;
  float pupil = clamp((1.0 - length(pupilUv * vec2(9.0, 2.3))) * uPupilSize, 0.0, 1.0) / 0.35;

  float halo = clamp(1.0 - length(uv * vec2(0.5, 1.5)) + 0.5, 0.0, 1.0) + c - 0.5;
  float haze = pow(halo + mask, 0.5) * 0.15;
  halo = clamp((pow(halo, 2.0) + mask) * uGlow, 0.0, 1.0) * pow(1.0 - mask, 2.0) * 2.5;

  vec3 color = uEye * uIntensity * clamp(max(iris + core, halo + haze) - pupil, 0.0, 3.0) + uBackground;
  gl_FragColor = vec4(color, max(max(color.r, color.g), color.b));
}`;

	$effect(() => {
		let renderer: Renderer;
		try {
			renderer = new Renderer({ alpha: true, premultipliedAlpha: false, dpr: devicePixelRatio });
		} catch {
			return; // no WebGL: leave the box empty
		}
		const gl = renderer.gl;
		gl.clearColor(0, 0, 0, 0);

		const noise = new Texture(gl, {
			image: noiseTexture(256),
			width: 256,
			height: 256,
			generateMipmaps: false,
			flipY: false,
			wrapS: gl.REPEAT,
			wrapT: gl.REPEAT
		});
		const program = new Program(gl, {
			vertex,
			fragment,
			uniforms: {
				uTime: { value: 0 },
				uResolution: { value: [1, 1, 1] },
				uNoise: { value: noise },
				uPupilSize: { value: 0 },
				uIrisWidth: { value: 0 },
				uGlow: { value: 0 },
				uIntensity: { value: 0 },
				uScale: { value: 1 },
				uNoiseScale: { value: 1 },
				uPointer: { value: [0, 0] },
				uFollow: { value: 0 },
				uSpeed: { value: 0 },
				uEye: { value: [0, 0, 0] },
				uBackground: { value: [0, 0, 0] }
			}
		});
		const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });
		container.append(gl.canvas);

		const resize = () => {
			renderer.setSize(container.offsetWidth, container.offsetHeight);
			const { width, height } = gl.canvas;
			program.uniforms.uResolution.value = [width, height, width / height];
		};
		const observer = new ResizeObserver(resize);
		observer.observe(container);

		const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
		const onMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			pointer.tx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
			pointer.ty = 1 - ((event.clientY - rect.top) / rect.height) * 2;
		};
		const onLeave = () => Object.assign(pointer, { tx: 0, ty: 0 });
		container.addEventListener('pointermove', onMove);
		container.addEventListener('pointerleave', onLeave);

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		let frame = 0;
		let clock = 0;
		let last = performance.now();
		const draw = (now: number) => {
			// with reduced motion the flames hold still; the pupil still follows
			if (!still.matches) clock += (now - last) / 1000;
			last = now;
			pointer.x += (pointer.tx - pointer.x) * 0.05;
			pointer.y += (pointer.ty - pointer.y) * 0.05;
			const uniforms = program.uniforms;
			uniforms.uTime.value = clock;
			uniforms.uPointer.value = [pointer.x, pointer.y];
			uniforms.uPupilSize.value = pupilSize;
			uniforms.uIrisWidth.value = irisWidth;
			uniforms.uGlow.value = glowIntensity;
			uniforms.uIntensity.value = intensity;
			uniforms.uScale.value = scale;
			uniforms.uNoiseScale.value = noiseScale;
			uniforms.uFollow.value = pupilFollow;
			uniforms.uSpeed.value = flameSpeed;
			uniforms.uEye.value = rgb(eyeColor);
			uniforms.uBackground.value = rgb(backgroundColor);
			renderer.render({ scene: mesh });
			frame = requestAnimationFrame(draw);
		};
		frame = requestAnimationFrame(draw);

		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			container.removeEventListener('pointermove', onMove);
			container.removeEventListener('pointerleave', onLeave);
			gl.canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div bind:this={container} class={['evil-eye', className]}></div>

<style>
	.evil-eye {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.evil-eye :global(canvas) {
		display: block;
	}
</style>
