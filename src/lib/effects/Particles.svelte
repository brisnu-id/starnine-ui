<script module lang="ts">
	export type ParticlesShape = 'circle' | 'square' | 'ring' | 'sparkle';
	export type ParticlesHoverEffect = 'parallax' | 'repel' | 'attract';
	export type ParticlesDrift = 'none' | 'up' | 'down' | 'forward';

	type Linked = { program: WebGLProgram; at: Record<string, WebGLUniformLocation | null> };
	type Burst = { x: number; y: number; age: number };

	const SHAPES: Record<ParticlesShape, number> = { circle: 0, square: 1, ring: 2, sparkle: 3 };
	const EFFECTS: Record<ParticlesHoverEffect, number> = { parallax: 0, repel: 1, attract: 2 };
	const DRIFTS: Record<ParticlesDrift, number> = { none: 0, up: 1, down: 2, forward: 3 };
	const MAX_COUNT = 20000;
	// only this many particles take part in the constellation lines
	const MAX_LINKED = 900;
	const MAX_LINES = 9000;
	const MAX_BURSTS = 4;
	const DEPTH = 10;
	const FOCAL = 1 / Math.tan((7.5 * Math.PI) / 180);
	const NEAR = 0.1;
	const FAR = 100;
	const INTRO_SECONDS = 1.8;
	const BURST_SECONDS = 1.5;
	const BURST_SPEED = 520;
	const BURST_WIDTH = 46;

	const particleVertex = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 aPosition;
layout(location = 2) in vec4 aRandom;
layout(location = 3) in vec3 aColor;
uniform mat3 uRotation;
uniform vec3 uOffset;
uniform float uSpread;
uniform float uTime;
uniform float uCamera;
uniform float uAspect;
uniform vec2 uView;
uniform float uRatio;
uniform float uSize;
uniform float uRandomness;
uniform float uBlur;
uniform float uFocus;
uniform float uGlow;
uniform float uTwinkle;
uniform int uShape;
uniform int uDrift;
uniform float uTravel;
uniform vec4 uPointer;
uniform int uEffect;
uniform float uStrength;
uniform vec4 uBursts[${MAX_BURSTS}];
uniform int uBurstCount;
uniform float uReveal;
out vec2 vLocal;
out float vRadius;
out float vBlur;
out float vAlpha;
out float vHalo;
out float vSeed;
out vec3 vColor;

vec3 bob(vec4 r, float t) {
  return vec3(
    sin(t * r.z + 6.28 * r.w) * mix(0.1, 1.5, r.x),
    sin(t * r.y + 6.28 * r.x) * mix(0.1, 1.5, r.w),
    sin(t * r.w + 6.28 * r.y) * mix(0.1, 1.5, r.z)
  );
}

void main() {
  vec3 pos = aPosition * uSpread;
  pos.z *= ${DEPTH.toFixed(1)};
  vec3 wobble = bob(aRandom, uTime);
  vec3 world = uRotation * pos + uOffset + wobble;
  float edge = 1.0;
  if (uDrift == 1 || uDrift == 2) {
    float span = uSpread * 2.0 + 3.0;
    float k = mod(aRandom.w * span + uOffset.y + wobble.y + (uDrift == 1 ? uTravel : -uTravel), span);
    world.y = k - span * 0.5;
    edge = smoothstep(0.0, span * 0.12, k) * smoothstep(span, span * 0.88, k);
  } else if (uDrift == 3) {
    float span = uSpread * ${DEPTH.toFixed(1)} * 2.0 + 3.0;
    float k = mod(aRandom.y * span + uOffset.z + wobble.z + uTravel, span);
    world.z = k - span * 0.5;
    edge = smoothstep(0.0, span * 0.1, k);
  }
  vec3 view = world - vec3(0.0, 0.0, uCamera);
  float dist = length(view);
  float ahead = -view.z;
  if (ahead < ${NEAR.toFixed(2)} || ahead > ${FAR.toFixed(1)}) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  edge *= smoothstep(1.0, 4.0, ahead);
  vec2 ndc = vec2(view.x * ${FOCAL.toFixed(6)} / uAspect, view.y * ${FOCAL.toFixed(6)}) / ahead;
  vec2 screen = (ndc * 0.5 + 0.5) * uView;

  vec2 shift = vec2(0.0);
  float flash = 0.0;
  if (uEffect != 0 && uPointer.z > 0.001) {
    vec2 delta = screen - uPointer.xy;
    float reach = length(delta);
    float falloff = exp(-dot(delta, delta) / (uPointer.w * uPointer.w));
    vec2 away = reach > 0.001 ? delta / reach : vec2(0.0);
    shift += (uEffect == 1 ? away * uPointer.w * 0.5 : -delta * 0.6) * falloff * uStrength * uPointer.z;
  }
  for (int i = 0; i < ${MAX_BURSTS}; i++) {
    if (i >= uBurstCount) break;
    vec4 burst = uBursts[i];
    vec2 delta = screen - burst.xy;
    float reach = length(delta);
    float wave = exp(-pow((reach - burst.z * ${BURST_SPEED.toFixed(1)}) / ${BURST_WIDTH.toFixed(1)}, 2.0));
    vec2 away = reach > 0.001 ? delta / reach : vec2(0.0);
    float fade = (1.0 - burst.z) * (1.0 - burst.z) * burst.w;
    shift += away * wave * fade * 56.0 * smoothstep(0.0, 30.0, reach);
    flash += wave * fade;
  }
  screen += shift;

  float diameter = (uRandomness <= 0.0 ? uSize : uSize * (1.0 + uRandomness * (aRandom.x - 0.5)) / dist) * (1.0 + min(flash, 1.0) * 0.6);
  float device = diameter * uRatio;
  float radius = max(diameter, 1.0 / uRatio) * 0.5;
  float coverage = min(1.0, device * device);
  float blur = uBlur * max(uFocus - dist, 0.0) / max(dist, 1.0);
  float halo = uGlow > 0.0 ? radius * 2.5 + 2.0 : 0.0;
  float extent = radius * (uShape == 3 ? 1.6 : 1.0) + blur + halo + 1.5;

  float twinkle = 1.0 - uTwinkle * 0.6 * (0.5 + 0.5 * sin(uTime * (6.0 + aRandom.y * 14.0) + aRandom.w * 40.0));
  float far = smoothstep(${FAR.toFixed(1)}, ${(FAR * 0.9).toFixed(1)}, ahead);
  float focus = radius / (radius + blur);
  float reveal = clamp(uReveal * 1.6 - aRandom.z * 0.6, 0.0, 1.0);

  vLocal = aCorner * extent;
  vRadius = radius;
  vBlur = blur;
  vHalo = halo;
  vSeed = aRandom.y;
  vAlpha = min(1.0, coverage * twinkle * (1.0 + flash * 1.4)) * far * edge * max(focus, 0.35) * reveal * reveal;
  vColor = aColor;
  gl_Position = vec4((screen + aCorner * extent) / uView * 2.0 - 1.0, 0.0, 1.0);
}`;

	const particleFragment = `#version 300 es
precision highp float;
precision highp int;
uniform int uShape;
uniform float uGlow;
uniform float uRatio;
uniform float uTime;
uniform float uSoft;
uniform float uShimmer;
uniform float uOpacity;
in vec2 vLocal;
in float vRadius;
in float vBlur;
in float vAlpha;
in float vHalo;
in float vSeed;
in vec3 vColor;
out vec4 outColor;

float ray(vec2 q, float aa) {
  float width = 0.14 * max(0.0, 1.0 - q.x);
  return (1.0 - smoothstep(width - aa, width + aa, q.y)) * step(q.x, 1.0);
}

void main() {
  float soft = vBlur + 0.7 / uRatio + vRadius * uSoft;
  float d = length(vLocal);
  float shape;
  if (uShape == 1) {
    float box = max(abs(vLocal.x), abs(vLocal.y));
    shape = 1.0 - smoothstep(vRadius * 0.86 - soft, vRadius * 0.86 + soft, box);
  } else if (uShape == 2) {
    float edge = max(vRadius * 0.22, 0.6 / uRatio);
    shape = 1.0 - smoothstep(edge - soft, edge + soft, abs(d - vRadius * 0.8));
  } else if (uShape == 3) {
    float reach = vRadius * 1.6;
    vec2 q = abs(vLocal) / max(reach, 0.0001);
    float aa = soft / max(reach, 0.0001);
    shape = max(max(ray(q, aa), ray(q.yx, aa)), 1.0 - smoothstep(vRadius * 0.32 - soft, vRadius * 0.32 + soft, d));
  } else {
    shape = 1.0 - smoothstep(vRadius - soft, vRadius + soft, d);
  }
  float halo = vHalo > 0.0 ? exp(-d / (vHalo * 0.35)) * uGlow * 0.4 : 0.0;
  float alpha = clamp(shape + halo * (1.0 - shape), 0.0, 1.0) * vAlpha * uOpacity * (1.0 - uSoft);
  if (alpha < 0.002) discard;
  vec2 uv = vLocal / max(vRadius * 2.0, 0.0001) + 0.5;
  vec3 color = clamp(vColor + uShimmer * 0.2 * sin(uv.yxx + uTime + vSeed * 6.28), 0.0, 1.0);
  outColor = vec4(color * alpha, alpha);
}`;

	const lineVertex = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aEnds;
layout(location = 2) in vec4 aTint;
uniform vec2 uView;
uniform float uRatio;
uniform float uWidth;
out float vAcross;
out float vHalf;
out vec4 vTint;

void main() {
  vec2 a = aEnds.xy;
  vec2 b = aEnds.zw;
  vec2 along = b - a;
  float span = max(length(along), 0.0001);
  vec2 normal = vec2(-along.y, along.x) / span;
  float reach = uWidth * 0.5 + 1.0 / uRatio;
  vec2 point = mix(a, b, aCorner.x * 0.5 + 0.5) + normal * aCorner.y * reach;
  vAcross = aCorner.y * reach;
  vHalf = uWidth * 0.5;
  vTint = aTint;
  gl_Position = vec4(point / uView * 2.0 - 1.0, 0.0, 1.0);
}`;

	const lineFragment = `#version 300 es
precision highp float;
uniform float uRatio;
uniform float uOpacity;
in float vAcross;
in float vHalf;
in vec4 vTint;
out vec4 outColor;

void main() {
  float edge = 0.6 / uRatio;
  float cover = 1.0 - smoothstep(vHalf - edge, vHalf + edge, abs(vAcross));
  float alpha = cover * vTint.a * uOpacity;
  outColor = vec4(vTint.rgb * alpha, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smooth = (t: number) => t * t * (3 - 2 * t);
	const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
	const wrap = (value: number, span: number) => ((value % span) + span) % span;

	/** Small deterministic generator, so the same `variation` gives the same cloud. */
	const seeded = (seed: number) => {
		let state = seed >>> 0;
		return () => {
			state = (state + 0x6d2b79f5) >>> 0;
			let t = state;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	};

	function shader(gl: WebGL2RenderingContext, type: number, source: string) {
		const handle = gl.createShader(type);
		if (!handle) return null;
		gl.shaderSource(handle, source);
		gl.compileShader(handle);
		if (gl.getShaderParameter(handle, gl.COMPILE_STATUS)) return handle;
		gl.deleteShader(handle);
		return null;
	}

	function link(
		gl: WebGL2RenderingContext,
		vertexSource: string,
		fragmentSource: string
	): Linked | null {
		const vs = shader(gl, gl.VERTEX_SHADER, vertexSource);
		const fs = shader(gl, gl.FRAGMENT_SHADER, fragmentSource);
		const program = gl.createProgram();
		if (vs && fs && program) {
			gl.attachShader(program, vs);
			gl.attachShader(program, fs);
			gl.linkProgram(program);
		}
		if (vs) gl.deleteShader(vs);
		if (fs) gl.deleteShader(fs);
		if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
			if (program) gl.deleteProgram(program);
			return null;
		}
		const at: Linked['at'] = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i);
			// uniform arrays are reported as "name[0]"
			if (info) at[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
		}
		return { program, at };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		particleCount?: number;
		/** How far the particles spread from the centre. */
		particleSpread?: number;
		/** Speed of the floating motion, twinkle and rotation. */
		speed?: number;
		/** CSS colours the particles are picked from. */
		particleColors?: string[];
		/** Let the cursor move the particles. */
		moveParticlesOnHover?: boolean;
		/** Strength of the hover effect. */
		particleHoverFactor?: number;
		/** Draw softer, slightly see-through particles. */
		alphaParticles?: boolean;
		/** Size in px at the reference distance; nearer particles look larger. */
		particleBaseSize?: number;
		/** How much particle sizes vary; 0 draws every particle at the base size in px. */
		sizeRandomness?: number;
		cameraDistance?: number;
		disableRotation?: boolean;
		/** Maximum device pixel ratio, capped at 2. */
		pixelRatio?: number;
		shape?: ParticlesShape;
		glow?: number;
		/** How much the particles flicker, 0 to 1. */
		twinkle?: number;
		/** Blur of the nearest particles, like a camera lens. */
		depthOfField?: number;
		/** Join nearby particles with thin lines. */
		connections?: boolean;
		/** In px. */
		connectionDistance?: number;
		hoverEffect?: ParticlesHoverEffect;
		/** Reach of repel and attract, in px. */
		hoverRadius?: number;
		/** A click sends a ripple of light through the particles. */
		clickBurst?: boolean;
		/** Let the particles drift: up like embers, down like snow, forward like a starfield. */
		drift?: ParticlesDrift;
		driftSpeed?: number;
		/** Integer seed for a different cloud. */
		variation?: number;
		/** Fly in from the distance when the effect first appears. */
		intro?: boolean;
		opacity?: number;
		/** Draw darker particles for light backgrounds. */
		lightMode?: boolean;
		paused?: boolean;
		class?: string;
		style?: string;
	}

	let {
		particleCount = 200,
		particleSpread = 10,
		speed = 0.1,
		particleColors = ['#6fddad'],
		moveParticlesOnHover = true,
		particleHoverFactor = 1,
		alphaParticles = false,
		particleBaseSize = 100,
		sizeRandomness = 1,
		cameraDistance = 20,
		disableRotation = false,
		pixelRatio,
		shape = 'circle',
		glow = 0.5,
		twinkle = 0.3,
		depthOfField = 0,
		connections = false,
		connectionDistance = 110,
		hoverEffect = 'parallax',
		hoverRadius = 140,
		clickBurst = true,
		drift = 'none',
		driftSpeed = 1,
		variation = 0,
		intro = true,
		opacity = 1,
		lightMode = false,
		paused = false,
		class: className,
		style
	}: Props = $props();

	let canvas: HTMLCanvasElement;
	let poke: (() => void) | undefined;

	const options = $derived.by(() => {
		const palette = (
			Array.isArray(particleColors) ? particleColors : [particleColors as unknown as string]
		)
			.filter(Boolean)
			.map(String);
		return {
			count: clamp(Math.round(particleCount), 1, MAX_COUNT),
			spread: Math.max(0.1, particleSpread),
			speed,
			colors: palette.length ? palette : ['#6fddad'],
			mouse: moveParticlesOnHover,
			hoverFactor: Math.max(0, particleHoverFactor),
			soft: alphaParticles,
			size: Math.max(0, particleBaseSize),
			randomness: Math.max(0, sizeRandomness),
			camera: Math.max(1, cameraDistance),
			rotate: !disableRotation,
			dpr: pixelRatio,
			shape: SHAPES[shape] ?? 0,
			glow: Math.max(0, glow),
			twinkle: clamp(twinkle, 0, 1),
			depthOfField: Math.max(0, depthOfField),
			connections,
			connectionDistance: Math.max(10, connectionDistance),
			hoverEffect: EFFECTS[hoverEffect] ?? 0,
			hoverRadius: Math.max(20, hoverRadius),
			clickBurst,
			drift: DRIFTS[drift] ?? 0,
			driftSpeed,
			variation: Math.max(0, Math.round(variation)),
			intro,
			opacity: clamp(opacity, 0, 1),
			lightMode,
			paused
		};
	});

	// WebGL is set up once; later prop changes only repaint through `poke`
	$effect(() => untrack(setup));
	$effect(() => {
		void options;
		poke?.();
	});

	function setup() {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		if (!gl) return; // no WebGL: leave the box empty
		const dotPass = link(gl, particleVertex, particleFragment);
		const linePass = link(gl, lineVertex, lineFragment);
		if (!dotPass || !linePass) {
			if (dotPass) gl.deleteProgram(dotPass.program);
			if (linePass) gl.deleteProgram(linePass.program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}

		// both passes draw instanced quads from the same four corners
		const corners = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, corners);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

		const positionBuffer = gl.createBuffer();
		const randomBuffer = gl.createBuffer();
		const colorBuffer = gl.createBuffer();
		const dotVao = gl.createVertexArray();
		gl.bindVertexArray(dotVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, corners);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		const perInstance = (buffer: WebGLBuffer | null, location: number, width: number) => {
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.enableVertexAttribArray(location);
			gl.vertexAttribPointer(location, width, gl.FLOAT, false, 0, 0);
			gl.vertexAttribDivisor(location, 1);
		};
		perInstance(positionBuffer, 1, 3);
		perInstance(randomBuffer, 2, 4);
		perInstance(colorBuffer, 3, 3);

		// each line is eight floats: both ends, then a tint with its alpha
		const lineBuffer = gl.createBuffer();
		const lineData = new Float32Array(MAX_LINES * 8);
		const lineVao = gl.createVertexArray();
		gl.bindVertexArray(lineVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, corners);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, lineData.byteLength, gl.DYNAMIC_DRAW);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
		gl.vertexAttribDivisor(1, 1);
		gl.enableVertexAttribArray(2);
		gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
		gl.vertexAttribDivisor(2, 1);
		gl.bindVertexArray(null);

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const swatches: Record<string, number[]> = {};
		/** Any CSS colour as 0..1 RGB, through a 1px canvas. */
		const rgb = (value: string) => {
			const known = swatches[value];
			if (known) return known;
			let result = [1, 1, 1];
			if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#ffffff';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
				result = [r / 255, g / 255, b / 255];
			}
			swatches[value] = result;
			return result;
		};
		/** Same hue, darkened to read on a light background. */
		const ink = (color: number[]) => {
			const linear = color.map((channel) => Math.pow(channel, 2.2));
			const tone = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
			const depth = Math.min(1, 0.06 / Math.max(tone, 0.0001));
			return linear.map((channel) => Math.pow(channel * depth, 1 / 2.2));
		};

		const view = { width: 1, height: 1, ratio: 1 };
		// y runs bottom-up like GL; s* is the smoothed position, n* the -1..1 position in the box
		const pointer = { x: 0, y: 0, sx: 0, sy: 0, nx: 0, ny: 0, inside: false, active: 0 };
		const scene = {
			clock: 0,
			spin: 0,
			travel: 0,
			offsetX: 0,
			offsetY: 0,
			reveal: options.intro && !still.matches ? 0 : 1
		};
		const bursts: Burst[] = [];
		const packedBursts = new Float32Array(MAX_BURSTS * 4);
		const cloud = {
			key: '',
			count: 0,
			positions: new Float32Array(0),
			randoms: new Float32Array(0),
			colors: new Float32Array(0)
		};
		// CPU-side projection of the first MAX_LINKED particles, for the constellation lines
		const flat = {
			x: new Float32Array(0),
			y: new Float32Array(0),
			ahead: new Float32Array(0),
			alpha: new Float32Array(0)
		};
		let frame = 0;
		let previous = 0;
		let visible = true;

		/** Regenerate the cloud when its count, seed or colours change. */
		function seed() {
			const o = options;
			const key = `${o.count}|${o.variation}|${o.colors.join(',')}|${o.lightMode ? 1 : 0}`;
			if (key === cloud.key) return;
			cloud.key = key;
			const next = seeded(o.variation * 7919 + 1);
			const total = o.count;
			const positions = new Float32Array(total * 3);
			const randoms = new Float32Array(total * 4);
			const tints = new Float32Array(total * 3);
			const palette = o.colors.map((value) => (o.lightMode ? ink(rgb(value)) : rgb(value)));
			for (let i = 0; i < total; i++) {
				// uniform point in the unit ball by rejection
				let x: number, y: number, z: number, length: number;
				do {
					x = next() * 2 - 1;
					y = next() * 2 - 1;
					z = next() * 2 - 1;
					length = x * x + y * y + z * z;
				} while (length > 1 || length === 0);
				const r = Math.cbrt(next());
				positions.set([x * r, y * r, z * r], i * 3);
				randoms.set([next(), next(), next(), next()], i * 4);
				tints.set(palette[Math.floor(next() * palette.length)], i * 3);
			}
			cloud.count = total;
			cloud.positions = positions;
			cloud.randoms = randoms;
			cloud.colors = tints;
			const linked = Math.min(total, MAX_LINKED);
			flat.x = new Float32Array(linked);
			flat.y = new Float32Array(linked);
			flat.ahead = new Float32Array(linked);
			flat.alpha = new Float32Array(linked);
			gl!.bindBuffer(gl!.ARRAY_BUFFER, positionBuffer);
			gl!.bufferData(gl!.ARRAY_BUFFER, positions, gl!.STATIC_DRAW);
			gl!.bindBuffer(gl!.ARRAY_BUFFER, randomBuffer);
			gl!.bufferData(gl!.ARRAY_BUFFER, randoms, gl!.STATIC_DRAW);
			gl!.bindBuffer(gl!.ARRAY_BUFFER, colorBuffer);
			gl!.bufferData(gl!.ARRAY_BUFFER, tints, gl!.STATIC_DRAW);
		}

		/** Column-major 3x3 rotation of the whole cloud. */
		function rotation(): number[] {
			const o = options;
			const elapsed = scene.clock * 1000;
			const x = o.rotate ? Math.sin(elapsed * 0.0002) * 0.1 : 0;
			const y = o.rotate ? Math.cos(elapsed * 0.0005) * 0.15 : 0;
			const z = o.rotate ? scene.spin : 0;
			const [sx, cx, sy, cy, sz, cz] = [
				Math.sin(x),
				Math.cos(x),
				Math.sin(y),
				Math.cos(y),
				Math.sin(z),
				Math.cos(z)
			];
			return [
				cy * cz + sy * sx * sz,
				cx * sz,
				-sy * cz + cy * sx * sz,
				-cy * sz + sy * sx * cz,
				cx * cz,
				sy * sz + cy * sx * cz,
				sy * cx,
				-sx,
				cy * cx
			];
		}

		// whole-cloud shift: parallax from the cursor, plus the fly-in from the distance
		const offset = (): [number, number, number] => [
			scene.offsetX,
			scene.offsetY,
			-(1 - easeOut(scene.reveal)) * 70
		];

		/** Mirror of the vertex shader for the first MAX_LINKED particles; returns how many. */
		function project(matrix: number[]) {
			const o = options;
			const total = Math.min(cloud.count, MAX_LINKED);
			const [ox, oy, oz] = offset();
			const aspect = view.width / view.height;
			const time = scene.clock;
			const radius = o.hoverRadius;
			const active = o.hoverEffect !== 0 ? pointer.active : 0;
			const spanY = o.spread * 2 + 3;
			const spanZ = o.spread * DEPTH * 2 + 3;
			for (let i = 0; i < total; i++) {
				const px = cloud.positions[i * 3] * o.spread;
				const py = cloud.positions[i * 3 + 1] * o.spread;
				const pz = cloud.positions[i * 3 + 2] * o.spread * DEPTH;
				const r0 = cloud.randoms[i * 4];
				const r1 = cloud.randoms[i * 4 + 1];
				const r2 = cloud.randoms[i * 4 + 2];
				const r3 = cloud.randoms[i * 4 + 3];
				const bobX = Math.sin(time * r2 + 6.28 * r3) * (0.1 + 1.4 * r0);
				const bobY = Math.sin(time * r1 + 6.28 * r0) * (0.1 + 1.4 * r3);
				const bobZ = Math.sin(time * r3 + 6.28 * r1) * (0.1 + 1.4 * r2);
				const wx = matrix[0] * px + matrix[3] * py + matrix[6] * pz + ox + bobX;
				let wy = matrix[1] * px + matrix[4] * py + matrix[7] * pz + oy + bobY;
				let wz = matrix[2] * px + matrix[5] * py + matrix[8] * pz + oz + bobZ;
				let edge = 1;
				if (o.drift === 1 || o.drift === 2) {
					const k = wrap(
						r3 * spanY + oy + bobY + (o.drift === 1 ? scene.travel : -scene.travel),
						spanY
					);
					wy = k - spanY / 2;
					edge =
						smooth(clamp(k / (spanY * 0.12), 0, 1)) *
						smooth(clamp((spanY - k) / (spanY * 0.12), 0, 1));
				} else if (o.drift === 3) {
					const k = wrap(r1 * spanZ + oz + bobZ + scene.travel, spanZ);
					wz = k - spanZ / 2;
					edge = smooth(clamp(k / (spanZ * 0.1), 0, 1));
				}
				const ahead = o.camera - wz;
				if (ahead < NEAR || ahead > FAR) {
					flat.alpha[i] = 0;
					continue;
				}
				edge *= smooth(clamp((ahead - 1) / 3, 0, 1));
				let sx = ((wx * FOCAL) / aspect / ahead) * 0.5 * view.width + view.width / 2;
				let sy = ((wy * FOCAL) / ahead) * 0.5 * view.height + view.height / 2;
				let dx = 0;
				let dy = 0;
				if (active > 0.001) {
					const ex = sx - pointer.sx;
					const ey = sy - pointer.sy;
					const reach = Math.hypot(ex, ey);
					const falloff =
						Math.exp(-(ex * ex + ey * ey) / (radius * radius)) * o.hoverFactor * active;
					if (o.hoverEffect === 1 && reach > 0.001) {
						dx += (ex / reach) * radius * 0.5 * falloff;
						dy += (ey / reach) * radius * 0.5 * falloff;
					} else if (o.hoverEffect === 2) {
						dx -= ex * 0.6 * falloff;
						dy -= ey * 0.6 * falloff;
					}
				}
				for (const burst of bursts) {
					const progress = burst.age / BURST_SECONDS;
					const ex = sx - burst.x;
					const ey = sy - burst.y;
					const reach = Math.hypot(ex, ey);
					if (reach < 0.001) continue;
					const wave = Math.exp(-Math.pow((reach - progress * BURST_SPEED) / BURST_WIDTH, 2));
					const push =
						wave * (1 - progress) * (1 - progress) * 56 * smooth(clamp(reach / 30, 0, 1));
					dx += (ex / reach) * push;
					dy += (ey / reach) * push;
				}
				sx += dx;
				sy += dy;
				const far = clamp((FAR - ahead) / (FAR - FAR * 0.9), 0, 1);
				const reveal = clamp(scene.reveal * 1.6 - r2 * 0.6, 0, 1);
				flat.x[i] = sx;
				flat.y[i] = sy;
				flat.ahead[i] = ahead;
				flat.alpha[i] = smooth(far) * edge * reveal * reveal;
			}
			return total;
		}

		/** Fill `lineData` with the pairs of nearby particles; returns the number of lines. */
		function connect(matrix: number[]) {
			const total = project(matrix);
			const reach = options.connectionDistance;
			const columns = Math.max(1, Math.ceil(view.width / reach) + 2);
			// spatial hash: only the same and the next buckets can hold a neighbour
			const buckets: Record<number, number[]> = {};
			for (let i = 0; i < total; i++) {
				if (flat.alpha[i] < 0.02) continue;
				const key =
					(Math.floor(flat.y[i] / reach) + 1) * columns + Math.floor(flat.x[i] / reach) + 1;
				const bucket = buckets[key];
				if (bucket) bucket.push(i);
				else buckets[key] = [i];
			}
			let count = 0;
			const limit = reach * reach;
			for (const [name, members] of Object.entries(buckets)) {
				const key = Number(name);
				for (const shift of [0, 1, columns - 1, columns, columns + 1]) {
					const others = shift === 0 ? members : buckets[key + shift];
					if (!others) continue;
					for (let a = 0; a < members.length; a++) {
						const i = members[a];
						for (let b = shift === 0 ? a + 1 : 0; b < others.length; b++) {
							const j = others[b];
							const dx = flat.x[i] - flat.x[j];
							const dy = flat.y[i] - flat.y[j];
							const gap = dx * dx + dy * dy;
							if (gap > limit) continue;
							const layer = clamp(1 - Math.abs(flat.ahead[i] - flat.ahead[j]) / 18, 0, 1);
							if (layer <= 0) continue;
							if (count >= MAX_LINES) return count;
							const fade = 1 - Math.sqrt(gap) / reach;
							const base = count * 8;
							lineData[base] = flat.x[i];
							lineData[base + 1] = flat.y[i];
							lineData[base + 2] = flat.x[j];
							lineData[base + 3] = flat.y[j];
							lineData[base + 4] = (cloud.colors[i * 3] + cloud.colors[j * 3]) / 2;
							lineData[base + 5] = (cloud.colors[i * 3 + 1] + cloud.colors[j * 3 + 1]) / 2;
							lineData[base + 6] = (cloud.colors[i * 3 + 2] + cloud.colors[j * 3 + 2]) / 2;
							lineData[base + 7] =
								fade * fade * layer * 0.7 * Math.min(flat.alpha[i], flat.alpha[j]);
							count++;
						}
					}
				}
			}
			return count;
		}

		function draw() {
			const o = options;
			seed();
			const matrix = rotation();
			const [ox, oy, oz] = offset();
			gl!.viewport(0, 0, canvas.width, canvas.height);
			gl!.clearColor(0, 0, 0, 0);
			gl!.clear(gl!.COLOR_BUFFER_BIT);
			gl!.enable(gl!.BLEND);
			gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);

			if (o.connections) {
				const count = connect(matrix);
				if (count) {
					gl!.useProgram(linePass!.program);
					gl!.bindVertexArray(lineVao);
					gl!.bindBuffer(gl!.ARRAY_BUFFER, lineBuffer);
					gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, lineData.subarray(0, count * 8));
					gl!.uniform2f(linePass!.at.uView, view.width, view.height);
					gl!.uniform1f(linePass!.at.uRatio, view.ratio);
					gl!.uniform1f(linePass!.at.uWidth, 1);
					gl!.uniform1f(linePass!.at.uOpacity, o.opacity);
					gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, 4, count);
				}
			}

			const u = dotPass!.at;
			let burstCount = 0;
			for (let i = bursts.length - 1; i >= 0 && burstCount < MAX_BURSTS; i--) {
				packedBursts.set(
					[bursts[i].x, bursts[i].y, bursts[i].age / BURST_SECONDS, 1],
					burstCount * 4
				);
				burstCount++;
			}
			gl!.useProgram(dotPass!.program);
			gl!.bindVertexArray(dotVao);
			gl!.uniformMatrix3fv(u.uRotation, false, matrix);
			gl!.uniform3f(u.uOffset, ox, oy, oz);
			gl!.uniform1f(u.uSpread, o.spread);
			gl!.uniform1f(u.uTime, scene.clock);
			gl!.uniform1f(u.uCamera, o.camera);
			gl!.uniform1f(u.uAspect, view.width / view.height);
			gl!.uniform2f(u.uView, view.width, view.height);
			gl!.uniform1f(u.uRatio, view.ratio);
			gl!.uniform1f(u.uSize, o.size);
			gl!.uniform1f(u.uRandomness, o.randomness);
			gl!.uniform1f(u.uBlur, o.depthOfField * 14);
			gl!.uniform1f(u.uFocus, o.camera + 14);
			gl!.uniform1f(u.uGlow, o.lightMode ? o.glow * 0.3 : o.glow);
			gl!.uniform1f(u.uTwinkle, o.twinkle);
			gl!.uniform1i(u.uShape, o.shape);
			gl!.uniform1i(u.uDrift, o.drift);
			gl!.uniform1f(u.uTravel, scene.travel);
			gl!.uniform4f(u.uPointer, pointer.sx, pointer.sy, pointer.active, o.hoverRadius);
			gl!.uniform1i(u.uEffect, o.hoverEffect);
			gl!.uniform1f(u.uStrength, o.hoverFactor);
			gl!.uniform4fv(u.uBursts, packedBursts);
			gl!.uniform1i(u.uBurstCount, burstCount);
			gl!.uniform1f(u.uReveal, scene.reveal);
			gl!.uniform1f(u.uSoft, o.soft ? 0.2 : 0);
			gl!.uniform1f(u.uShimmer, o.lightMode ? 0 : 1);
			gl!.uniform1f(u.uOpacity, o.opacity);
			gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, 4, cloud.count);
			gl!.bindVertexArray(null);
		}

		function tick(now: number) {
			frame = 0;
			if (!visible || document.hidden) return;
			const o = options;
			const dt = previous ? clamp((now - previous) / 1000, 0.0005, 0.05) : 1 / 60;
			previous = now;
			if (o.paused) {
				scene.reveal = 1;
				draw();
				previous = 0;
				return;
			}
			const motion = still.matches ? 0 : 1;
			const pace = dt * o.speed * motion;
			scene.clock += pace;
			if (o.rotate) scene.spin += pace * 0.6;
			scene.travel += dt * o.driftSpeed * motion * (o.drift === 3 ? 6 : 0.9);

			const engaged = o.mouse && pointer.inside && !still.matches;
			const follow = 1 - Math.exp(-dt / 0.35);
			const parallax = engaged && o.hoverEffect === 0 ? o.hoverFactor : 0;
			scene.offsetX += (-pointer.nx * parallax - scene.offsetX) * follow;
			scene.offsetY += (-pointer.ny * parallax - scene.offsetY) * follow;
			pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt / 0.06));
			pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt / 0.06));
			pointer.active += ((engaged ? 1 : 0) - pointer.active) * (1 - Math.exp(-dt / 0.2));

			for (let i = bursts.length - 1; i >= 0; i--) {
				bursts[i].age += dt;
				if (bursts[i].age >= BURST_SECONDS) bursts.splice(i, 1);
			}

			if (!o.intro || still.matches) scene.reveal = 1;
			else if (scene.reveal < 1) scene.reveal = Math.min(1, scene.reveal + dt / INTRO_SECONDS);

			draw();
			frame = requestAnimationFrame(tick);
		}

		function wake() {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		}

		const resize = () => {
			const width = Math.max(1, canvas.clientWidth);
			const height = Math.max(1, canvas.clientHeight);
			const ratio = Math.min(options.dpr || devicePixelRatio || 1, 2);
			view.width = width;
			view.height = height;
			canvas.width = Math.max(1, Math.round(width * ratio));
			canvas.height = Math.max(1, Math.round(height * ratio));
			view.ratio = canvas.width / width;
			draw();
			wake();
		};

		const locate = (event: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			const was = pointer.inside;
			pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
			pointer.x = x;
			pointer.y = rect.height - y;
			pointer.nx = (x / Math.max(1, rect.width)) * 2 - 1;
			pointer.ny = -((y / Math.max(1, rect.height)) * 2 - 1);
			// do not glide in from wherever the cursor last was
			if (pointer.inside && !was) {
				pointer.sx = pointer.x;
				pointer.sy = pointer.y;
			}
		};
		const onMove = (event: PointerEvent) => {
			locate(event);
			if (!options.paused) wake();
		};
		const onDown = (event: PointerEvent) => {
			locate(event);
			if (!pointer.inside || !options.clickBurst || options.paused || still.matches) return;
			bursts.push({ x: pointer.x, y: pointer.y, age: 0 });
			if (bursts.length > MAX_BURSTS) bursts.shift();
			wake();
		};
		// touch has no hover: forget the contact once the finger lifts
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};
		const onLeave = () => (pointer.inside = false);
		const onVisibility = () => {
			previous = 0;
			wake();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(canvas);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				previous = 0;
				wake();
			}
		});
		intersection.observe(canvas);
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerdown', onDown, { passive: true });
		window.addEventListener('pointerup', onUp, { passive: true });
		window.addEventListener('pointercancel', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		let lastDpr = options.dpr;
		poke = () => {
			if (options.dpr !== lastDpr) {
				lastDpr = options.dpr;
				resize();
				return;
			}
			if (!frame) draw();
			wake();
		};

		return () => {
			cancelAnimationFrame(frame);
			poke = undefined;
			resizeObserver.disconnect();
			intersection.disconnect();
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onDown);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteProgram(dotPass.program);
			gl.deleteProgram(linePass.program);
			[corners, positionBuffer, randomBuffer, colorBuffer, lineBuffer].forEach((buffer) =>
				gl.deleteBuffer(buffer)
			);
			gl.deleteVertexArray(dotVao);
			gl.deleteVertexArray(lineVao);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	}
</script>

<div class={['particles', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.particles {
		position: relative;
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
