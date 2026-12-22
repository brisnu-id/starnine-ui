<script module lang="ts">
	export type AcidSquaresShape = 'square' | 'round';
	export type AcidSquaresDetail = 'low' | 'medium' | 'high';
	export type AcidSquaresLighting = 'split' | 'backlit' | 'overhead';
	export type AcidSquaresHoverEffect = 'press' | 'lift' | 'none';
	export type AcidSquaresPulseOrigin = 'center' | 'random';

	type Vec3 = [number, number, number];
	/** x, height, z, then the orbit radius along x and z. */
	type Light = [number, number, number, number, number];
	type Ripple = { x: number; z: number; start: number; strength: number };
	type Rgb = [number, number, number];

	const MAX_RIPPLES = 8;
	const MESH: Record<AcidSquaresDetail, number> = { low: 150, medium: 210, high: 280 };
	// the patch of ground that is drawn: x, z, width, depth
	const AREA = [-42, -76, 84, 94];
	const MAX_RENDER_SIZE = 2400;
	const INTRO_SECONDS = 3;
	const REVEAL_SECONDS = 2.6;
	const REVEAL_REACH = 19;
	const ORIGIN = [0, -3];
	const FOV = 0.8;
	const HOVER: Record<AcidSquaresHoverEffect, number> = { press: 1, lift: -1, none: 0 };
	const LIGHTING: Record<AcidSquaresLighting, [Light, Light]> = {
		split: [
			[7, 4.2, -4, 4, 4],
			[-8, 3.6, 3, 4, 4]
		],
		backlit: [
			[6, 1.6, -15, 5, 3],
			[-7, 1.4, -13, 5, 3]
		],
		overhead: [
			[3, 7.5, -4, 3, 3],
			[-3, 7, -1, 3, 3]
		]
	};

	// the height field shared by the vertex and the fragment stage: slow swells, ripples, the intro wave and the cursor dent
	const FIELD = /* glsl */ `
uniform vec4 uRings[${MAX_RIPPLES}];
uniform vec4 uRingWave;
uniform float uSquareness;
uniform float uNow;
uniform vec4 uSwell;
uniform vec4 uDent;
uniform vec4 uWake;

float ringDistance(vec2 delta, out vec2 grad) {
  vec2 a = abs(delta);
  vec2 dir = vec2(delta.x < 0.0 ? -1.0 : 1.0, delta.y < 0.0 ? -1.0 : 1.0);
  float roundDist = length(delta);
  vec2 roundSlope = delta / max(roundDist, 1e-4);
  float m = max(max(a.x, a.y), 1e-4);
  vec2 k = a / m;
  vec2 k3 = k * k * k;
  float sum = dot(k3, k);
  float root = sqrt(sqrt(sum));
  float boxDist = m * root;
  vec2 boxSlope = dir * k3 / (root * root * root);
  float d = mix(roundDist, boxDist, uSquareness);
  vec2 g = mix(roundSlope, boxSlope, uSquareness);
  float soft = sqrt(d * d + 0.36);
  grad = g * d / soft;
  return soft - 0.6;
}

vec3 heightAt(vec2 p) {
  float t = uSwell.w;
  float f = uSwell.y;
  vec2 k1 = vec2(0.19, 0.11) * f;
  vec2 k2 = vec2(-0.09, 0.23) * f;
  vec2 k3 = vec2(0.29, -0.17) * f;
  float a1 = dot(p, k1) + t * 0.55;
  float a2 = dot(p, k2) - t * 0.42 + 1.3;
  float a3 = dot(p, k3) + t * 0.74 + 2.1;
  float h = 0.55 * sin(a1) + 0.4 * sin(a2) + 0.22 * sin(a3);
  vec2 g = 0.55 * cos(a1) * k1 + 0.4 * cos(a2) * k2 + 0.22 * cos(a3) * k3;
  h *= uSwell.x;
  g *= uSwell.x;
  vec2 dg;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 r = uRings[i];
    if (r.w <= 0.0) continue;
    float age = uNow - r.z;
    if (age <= 0.0) continue;
    float d = ringDistance(p - r.xy, dg);
    float radius = age * uRingWave.y;
    float x = (d - radius) / uRingWave.z;
    float life = clamp(1.0 - radius / uRingWave.w, 0.0, 1.0);
    float strength = r.w * uRingWave.x * life * life * smoothstep(0.0, 1.5, radius);
    float bump = exp(-x * x);
    h += bump * strength;
    g += -2.0 * x * bump * strength / uRingWave.z * dg;
  }
  if (uWake.w > 0.0) {
    float d = ringDistance(p - uWake.xy, dg);
    float x = (d - uWake.z) / 2.2;
    float bump = exp(-x * x) * uWake.w;
    h += bump;
    g += -2.0 * x * bump / 2.2 * dg;
  }
  vec2 hd = p - uDent.xy;
  float hr = max(uDent.z, 1e-3);
  float hover = exp(-dot(hd, hd) / (hr * hr)) * uDent.w;
  h -= hover;
  g += 2.0 * hd / (hr * hr) * hover;
  return vec3(h, g);
}
`;

	const VERTEX = /* glsl */ `#version 300 es
precision highp float;
${FIELD}
layout(location = 0) in vec2 aGrid;
uniform mat4 uCamera;
uniform vec4 uPatch;
out vec2 vGround;
out vec3 vWorld;
void main() {
  vec2 ground = uPatch.xy + aGrid * uPatch.zw;
  vec3 f = heightAt(ground);
  vWorld = vec3(ground.x, f.x, ground.y);
  vGround = ground;
  gl_Position = uCamera * vec4(vWorld, 1.0);
}`;

	const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
${FIELD}
uniform vec3 uEyePos;
uniform vec3 uBody;
uniform vec3 uTintA;
uniform vec3 uTintB;
uniform vec3 uLampA;
uniform vec3 uLampB;
uniform float uTileSize;
uniform float uTurn;
uniform float uJoint;
uniform float uCorner;
uniform float uBevel;
uniform float uCushion;
uniform float uShine;
uniform vec2 uFarRange;
uniform float uExposure;
uniform float uFilm;
uniform float uFilmCell;
uniform float uPale;
uniform float uAlpha;
uniform vec4 uSwitchOn;
uniform vec2 uViewport;
uniform float uVignette;
uniform float uTick;
in vec2 vGround;
in vec3 vWorld;
out vec4 outColor;

float quintic(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

float hash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

// diffuse, specular and sheen of one lamp, already dimmed by its distance
vec3 lampTerms(vec3 lamp, vec3 n, vec3 v, float shine) {
  vec3 toLamp = lamp - vWorld;
  float dist = length(toLamp);
  toLamp /= dist;
  float falloff = 1.0 / (1.0 + dist * dist * 0.02);
  float halfDot = max(dot(n, normalize(toLamp + v)), 0.0);
  float spec = pow(halfDot, shine) * (shine + 8.0) / 60.0;
  return vec3(max(dot(n, toLamp), 0.0), spec, pow(halfDot, 8.0)) * falloff;
}

void main() {
  vec3 f = heightAt(vGround);
  vec3 n0 = normalize(vec3(-f.y, 1.0, -f.z));
  vec3 tx = normalize(vec3(1.0, f.y, 0.0));
  vec3 tz = normalize(cross(tx, n0));
  tx = normalize(cross(n0, tz));

  float c = cos(uTurn);
  float s = sin(uTurn);
  mat2 gridTurn = mat2(c, -s, s, c);
  vec2 q = gridTurn * vGround / uTileSize;
  vec2 cell = floor(q);
  vec2 local = q - cell - 0.5;
  float pixelSpan = max(length(fwidth(q)), 1e-5);

  float on = 1.0;
  if (uSwitchOn.w < 1.0) {
    vec2 centre = transpose(gridTurn) * (cell + 0.5) * uTileSize;
    vec2 dg;
    float d = ringDistance(centre - uSwitchOn.xy, dg);
    float delay = hash3(vec3(cell, 7.0)) * 1.1;
    on = max(quintic((uSwitchOn.z - d - delay) / 1.6), uSwitchOn.w);
  }

  float halfSize = (0.5 - uJoint * 0.5) * mix(0.62, 1.0, on);
  float radius = min(uCorner * halfSize, halfSize);
  vec2 inner = abs(local) - (halfSize - radius);
  float d = length(max(inner, 0.0)) + min(max(inner.x, inner.y), 0.0) - radius;
  vec2 outward = inner.x > 0.0 || inner.y > 0.0 ? normalize(max(inner, 0.0) * sign(local)) : (inner.x > inner.y ? vec2(sign(local.x), 0.0) : vec2(0.0, sign(local.y)));

  float bevelSize = max(mix(0.04, 0.42, uBevel) * halfSize, pixelSpan * 1.5);
  float edge = clamp((d + bevelSize) / bevelSize, 0.0, 1.0);
  float dome = uCushion * 0.5 * length(local) / max(halfSize, 1e-3);
  float theta = edge * edge * mix(0.7, 1.35, uBevel) + dome;
  vec2 edgeDir = transpose(gridTurn) * outward;
  vec2 domeDir = transpose(gridTurn) * (local / max(length(local), 1e-4));
  vec3 bend = normalize(tx * mix(domeDir.x, edgeDir.x, edge) + tz * mix(domeDir.y, edgeDir.y, edge));
  float tooSmall = smoothstep(0.08, 0.3, pixelSpan);
  theta *= 1.0 - tooSmall;
  vec3 n = normalize(n0 * cos(theta) + bend * sin(theta));

  float inside = 1.0 - smoothstep(-pixelSpan * 0.75, pixelSpan * 0.75, d);
  float area = (2.0 * halfSize) * (2.0 * halfSize) - (4.0 - 3.14159) * radius * radius;
  inside = mix(inside, area, tooSmall) * on;

  vec3 toEye = uEyePos - vWorld;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
  float shine = mix(10.0, 90.0, uShine);
  vec3 lampA = lampTerms(uLampA, n, v, shine);
  vec3 lampB = lampTerms(uLampB, n, v, shine);
  vec3 r = reflect(-v, n);
  float rim = exp((dot(r, normalize(vec3(0.15, 0.55, -1.0))) - 1.0) * 6.0);
  float occlusion = mix(1.0, 0.35, edge * edge);
  float edgeLight = edge * edge;

  vec3 color;
  float alpha;
  if (uPale > 0.5) {
    float luma = dot(uBody, vec3(0.299, 0.587, 0.114));
    vec3 body = mix(vec3(luma), uBody, 0.5) * 0.96;
    vec3 keyDir = normalize(vec3(-0.35, 0.85, 0.45));
    float shade = clamp(dot(n, keyDir) * 0.6 + 0.5, 0.0, 1.0);
    float wa = clamp(lampA.x * 9.0, 0.0, 1.0);
    float wb = clamp(lampB.x * 9.0, 0.0, 1.0);
    vec3 hue = (uTintA * wa + uTintB * wb) / max(wa + wb, 1e-3);
    vec3 lit = body * mix(vec3(1.0), hue, clamp(wa + wb, 0.0, 1.0) * 0.42) * mix(0.7, 1.05, shade);
    lit += vec3(1.0) * (lampA.y + lampB.y) * 2.4 * uShine;
    lit *= mix(1.0, 0.8, edgeLight * (1.0 - tooSmall));
    color = lit;
    alpha = inside;
  } else {
    float luma = dot(uBody, vec3(0.299, 0.587, 0.114));
    vec3 body = mix(vec3(luma), uBody, 0.35) + vec3(0.02);
    vec3 lit = body * 0.25;
    lit += body * (uTintA * lampA.x + uTintB * lampB.x) * 14.0;
    lit += uTintA * (lampA.y * (0.55 + 1.6 * edgeLight) + lampA.z * 0.3) * 9.0 * uShine;
    lit += uTintB * (lampB.y * (0.55 + 1.6 * edgeLight) + lampB.z * 0.3) * 9.0 * uShine;
    lit += mix(uTintB, vec3(1.0), 0.4) * rim * fresnel * 0.35 * uShine;
    lit *= occlusion;
    color = lit * inside;
    alpha = inside;
  }

  float fade = 1.0 - quintic((dist - uFarRange.x) / max(uFarRange.y - uFarRange.x, 1e-3));
  alpha *= fade * uAlpha;
  color *= uExposure;
  if (uPale < 0.5) color = 1.0 - exp(-color * 1.1);

  vec2 grainCell = floor(gl_FragCoord.xy / uFilmCell);
  float grain = hash3(vec3(grainCell, uTick)) + hash3(vec3(grainCell + 17.0, uTick + 3.0)) - 1.0;
  float lum = dot(color, vec3(0.299, 0.587, 0.114));
  color += grain * uFilm * (uPale > 0.5 ? 0.6 : 0.25 + 0.75 * sqrt(clamp(lum, 0.0, 1.0)));
  color = clamp(color, 0.0, 1.0);

  vec2 uv = gl_FragCoord.xy / uViewport;
  float edgeFade = max(uVignette * 0.5, 1e-4);
  float mask = uVignette > 0.0 ? quintic(uv.x / edgeFade) * quintic((1.0 - uv.x) / edgeFade) * quintic(uv.y / edgeFade) * quintic((1.0 - uv.y) / edgeFade) : 1.0;
  alpha *= mask;
  outColor = vec4(color * alpha, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smoothstep = (a: number, b: number, x: number) => {
		const t = clamp((x - a) / (b - a), 0, 1);
		return t * t * (3 - 2 * t);
	};
	const easeOut = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 3;
	const glide = (x: number) => {
		const t = clamp(x, 0, 1);
		return t * t * t * (t * (t * 6 - 15) + 10);
	};

	function buildShader(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	/** Links the program and looks up every active uniform by name. */
	function buildProgram(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string) {
		const vertex = buildShader(gl, gl.VERTEX_SHADER, vertexSource);
		const fragment = buildShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
		const program = gl.createProgram();
		if (!vertex || !fragment || !program) return null;
		gl.attachShader(program, vertex);
		gl.attachShader(program, fragment);
		gl.linkProgram(program);
		gl.deleteShader(vertex);
		gl.deleteShader(fragment);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}

	/** A camera looking at the origin; matrices are column-major. */
	function aim(eye: Vec3, target: Vec3, aspect: number) {
		const back = eye.map((v, i) => v - target[i]) as Vec3;
		const length = Math.hypot(...back) || 1;
		back.forEach((_, i) => (back[i] /= length));
		const side = Math.hypot(back[0], back[2]) || 1;
		const right: Vec3 = [back[2] / side, 0, -back[0] / side];
		const up: Vec3 = [
			back[1] * right[2],
			back[2] * right[0] - back[0] * right[2],
			-back[1] * right[0]
		];

		const view = [
			right[0],
			up[0],
			back[0],
			0,
			right[1],
			up[1],
			back[1],
			0,
			right[2],
			up[2],
			back[2],
			0,
			-(right[0] * eye[0] + right[1] * eye[1] + right[2] * eye[2]),
			-(up[0] * eye[0] + up[1] * eye[1] + up[2] * eye[2]),
			-(back[0] * eye[0] + back[1] * eye[1] + back[2] * eye[2]),
			1
		];
		const [near, far] = [0.1, 400];
		const f = 1 / Math.tan(FOV / 2);
		const range = 1 / (near - far);
		const projection = [
			f / aspect,
			0,
			0,
			0,
			0,
			f,
			0,
			0,
			0,
			0,
			(far + near) * range,
			-1,
			0,
			0,
			2 * far * near * range,
			0
		];
		const viewProj = new Array<number>(16);
		for (let col = 0; col < 4; col++)
			for (let row = 0; row < 4; row++)
				viewProj[col * 4 + row] =
					projection[row] * view[col * 4] +
					projection[4 + row] * view[col * 4 + 1] +
					projection[8 + row] * view[col * 4 + 2] +
					projection[12 + row] * view[col * 4 + 3];
		return { eye, target, right, up, back, viewProj, aspect };
	}

	type Camera = ReturnType<typeof aim>;
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class'> {
		/** Base colour of the squares; the gaps show the page through. */
		color?: string;
		/** Colour of the first light that drifts across the squares. */
		accentColor?: string;
		/** Colour of the second light. */
		secondaryColor?: string;
		tileSize?: number;
		/** Width of the gaps between the squares. */
		gap?: number;
		/** Corner radius, from sharp squares at 0 to circles at 1. */
		roundness?: number;
		/** How softly each square rounds off into the gaps. */
		softness?: number;
		/** How much each square domes up like a cushion; 0 keeps the tops flat. */
		bulge?: number;
		/** Rotation of the grid, in degrees. */
		rotation?: number;
		/** From soft satin at 0 to glossy at 1. */
		gloss?: number;
		/** Height of the slow swells; 0 lays the surface flat. */
		waves?: number;
		/** Size of the swells; higher is broader. */
		waveScale?: number;
		speed?: number;
		/** Shape of the ripples that travel across the surface. */
		shape?: AcidSquaresShape;
		/** Height of the ripples; 0 turns them off. */
		pulse?: number;
		pulseSpeed?: number;
		/** Time between ripples. */
		pulseSpacing?: number;
		pulseWidth?: number;
		/** Start ripples from the centre or from random spots. */
		pulseOrigin?: AcidSquaresPulseOrigin;
		brightness?: number;
		/** Placement of the two lights. */
		lighting?: AcidSquaresLighting;
		/** View angle, from straight down at 0 to low across the surface at 1. */
		tilt?: number;
		zoom?: number;
		/** How far the surface reaches before it fades away. */
		depth?: number;
		/** Strength of the film grain. */
		grain?: number;
		/** Fades the edges into the page, 0 to 1. */
		fade?: number;
		opacity?: number;
		/** Switch the squares on from the centre outward on first show. */
		intro?: boolean;
		/** Let the cursor dent the surface and the view follow it slightly. */
		mouseInteraction?: boolean;
		hoverEffect?: AcidSquaresHoverEffect;
		/** Depth of the cursor press or lift. */
		mouseStrength?: number;
		/** Size of the area the cursor shapes. */
		mouseRadius?: number;
		/** Send a ripple out from wherever you click. */
		pulseOnClick?: boolean;
		/** Smoothness of the surface; lower it for weaker devices. */
		detail?: AcidSquaresDetail;
		/** Draw pale squares for light backgrounds. */
		lightMode?: boolean;
		paused?: boolean;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
		class?: string;
	}

	let {
		color = '#0a0a0a',
		accentColor = '#19b378',
		secondaryColor = '#976bfc',
		tileSize = 1,
		gap = 0.12,
		roundness = 0.25,
		softness = 0.5,
		bulge = 0.3,
		rotation = 35,
		gloss = 0.6,
		waves = 1,
		waveScale = 1,
		speed = 0.6,
		shape = 'square',
		pulse = 1,
		pulseSpeed = 0.45,
		pulseSpacing = 1,
		pulseWidth = 1,
		pulseOrigin = 'center',
		brightness = 1,
		lighting = 'split',
		tilt = 0.7,
		zoom = 1,
		depth = 10,
		grain = 0.12,
		fade = 0,
		opacity = 1,
		intro = true,
		mouseInteraction = true,
		hoverEffect = 'press',
		mouseStrength = 1,
		mouseRadius = 0.35,
		pulseOnClick = true,
		detail = 'medium',
		lightMode = false,
		paused = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set while mounted, so a prop change can draw a frame and restart the loop
	let refresh: (() => void) | undefined;

	// props with their limits applied, read live by the render loop
	const config = $derived({
		tileSize: clamp(tileSize, 0.2, 5),
		gap: clamp(gap, 0, 0.6),
		roundness: clamp(roundness, 0, 1),
		softness: clamp(softness, 0, 1),
		bulge: clamp(bulge, 0, 1.5),
		rotation: (rotation * Math.PI) / 180,
		gloss: clamp(gloss, 0, 1),
		waves: Math.max(0, waves),
		waveScale: clamp(waveScale, 0.1, 5),
		speed: Math.max(0, speed),
		square: shape === 'round' ? 0 : 1,
		pulse: Math.max(0, pulse),
		pulseSpeed: Math.max(0, pulseSpeed),
		pulseSpacing: clamp(pulseSpacing, 0.2, 6),
		pulseWidth: clamp(pulseWidth, 0.1, 5),
		randomOrigin: pulseOrigin === 'random',
		brightness: Math.max(0, brightness),
		lights: LIGHTING[lighting] ?? LIGHTING.split,
		tilt: clamp(tilt, 0, 1),
		zoom: clamp(zoom, 0.3, 4),
		depth: clamp(depth, 2, 40),
		grain: Math.max(0, grain),
		fade: clamp(fade, 0, 1),
		opacity: clamp(opacity, 0, 1),
		hover: HOVER[hoverEffect] ?? 1,
		mouseStrength: Math.max(0, mouseStrength),
		mouseRadius: clamp(mouseRadius, 0.02, 2),
		mesh: MESH[detail] ?? MESH.medium
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: true,
			depth: true,
			stencil: false
		});
		if (!gl) return; // no WebGL: leave the box empty
		const surface = buildProgram(gl, VERTEX, FRAGMENT);
		if (!surface) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		const u = surface.uniforms;

		const vao = gl.createVertexArray();
		const gridBuffer = gl.createBuffer();
		const indexBuffer = gl.createBuffer();
		let meshSize = 0;
		let indexCount = 0;
		// a (size + 1)^2 lattice over 0..1 that the vertex stage lays out on the ground
		const buildMesh = (size: number) => {
			if (size === meshSize) return;
			meshSize = size;
			const points = new Float32Array((size + 1) ** 2 * 2);
			for (let j = 0, o = 0; j <= size; j++)
				for (let i = 0; i <= size; i++, o += 2) points.set([i / size, j / size], o);
			const indices = new Uint32Array(size * size * 6);
			for (let j = 0, o = 0; j < size; j++)
				for (let i = 0; i < size; i++, o += 6) {
					const a = j * (size + 1) + i;
					const c = a + size + 1;
					indices.set([a, c, a + 1, a + 1, c, c + 1], o);
				}
			indexCount = indices.length;
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, gridBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
			gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
			gl.bindVertexArray(null);
		};
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);

		// any CSS colour, resolved through a 1px 2D canvas
		const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const fallback: Record<string, Rgb> = {
			color: [0.039, 0.039, 0.039],
			accent: [0.098, 0.702, 0.471],
			second: [0.592, 0.42, 0.988]
		};
		const toRgb = (value: string, backup: Rgb): Rgb => {
			if (!swatch || !value) return backup;
			swatch.clearRect(0, 0, 1, 1);
			swatch.fillStyle = '#000000';
			swatch.fillStyle = /^[0-9a-f]{3,8}$/i.test(value) ? `#${value}` : value;
			swatch.fillRect(0, 0, 1, 1);
			const [r, g, b] = swatch.getImageData(0, 0, 1, 1).data;
			return [r / 255, g / 255, b / 255];
		};

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const state = {
			clock: 0,
			swell: 0,
			lights: 0,
			frame: 0,
			nextRipple: 1.2,
			ripples: [] as Ripple[],
			intro: intro && !still.matches ? 0 : INTRO_SECONDS,
			width: 1,
			height: 1,
			colorKey: '',
			color: fallback.color,
			accent: fallback.accent,
			second: fallback.second,
			pointer: { x: 0, y: 0, inside: false },
			hover: { x: 0, z: 0, vx: 0, vz: 0, presence: 0, placed: false },
			look: { x: 0, y: 0, vx: 0, vy: 0 },
			seed: 1,
			camera: null as Camera | null
		};
		let raf = 0;
		let last = 0;
		let visible = true;
		let alive = true;

		const resolveColors = () => {
			const key = `${color}|${accentColor}|${secondaryColor}`;
			if (key === state.colorKey) return;
			state.colorKey = key;
			state.color = toRgb(color, fallback.color);
			state.accent = toRgb(accentColor, fallback.accent);
			state.second = toRgb(secondaryColor, fallback.second);
		};

		// small seeded generator so the random ripples do not depend on Math.random
		const random = () => {
			state.seed = (state.seed * 16807) % 2147483647;
			return (state.seed - 1) / 2147483646;
		};

		const buildCamera = (): Camera => {
			const distance = 8 / config.zoom;
			const yaw = state.look.x * 0.16;
			const pitch = 1.5 - config.tilt * 1.26 + state.look.y * 0.05;
			const target: Vec3 = [ORIGIN[0], 0, ORIGIN[1]];
			const eye: Vec3 = [
				target[0] + Math.sin(yaw) * Math.cos(pitch) * distance,
				target[1] + Math.sin(pitch) * distance,
				target[2] + Math.cos(yaw) * Math.cos(pitch) * distance
			];
			return aim(eye, target, state.width / Math.max(state.height, 1));
		};

		/** Where a point on screen (px, relative to the box) meets the ground plane. */
		const groundPoint = (px: number, py: number) => {
			const camera = state.camera;
			if (!camera) return null;
			const reach = Math.tan(FOV / 2);
			const x = ((px / state.width) * 2 - 1) * reach * camera.aspect;
			const y = (1 - (py / state.height) * 2) * reach;
			const dir = [0, 1, 2].map((i) => x * camera.right[i] + y * camera.up[i] - camera.back[i]);
			if (dir[1] >= -1e-4) return null;
			const t = -camera.eye[1] / dir[1];
			return { x: camera.eye[0] + dir[0] * t, z: camera.eye[2] + dir[2] * t };
		};

		const spawn = (x: number, z: number, strength: number) => {
			state.ripples.push({ x, z, start: state.clock, strength });
			while (state.ripples.length > MAX_RIPPLES) state.ripples.shift();
		};

		const rippleData = new Float32Array(MAX_RIPPLES * 4);

		const render = () => {
			const s = config;
			buildMesh(s.mesh);
			resolveColors();
			const camera = (state.camera = buildCamera());
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clearDepth(1);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			gl.useProgram(surface.program);

			rippleData.fill(0);
			state.ripples.forEach((ripple, i) =>
				rippleData.set([ripple.x, ripple.z, ripple.start, ripple.strength], i * 4)
			);
			const revealing = state.intro < INTRO_SECONDS;
			const revealRadius = glide(state.intro / REVEAL_SECONDS) * REVEAL_REACH;
			const settle = easeOut(state.intro / INTRO_SECONDS);
			const travel = 3 * Math.max(s.pulseSpeed, 0.05) + 1.2;

			gl.uniform4fv(u.uRings, rippleData);
			gl.uniform4f(u.uRingWave, 0.55 * s.pulse, travel, 1.6 * s.pulseWidth, 46);
			gl.uniform1f(u.uSquareness, s.square);
			gl.uniform1f(u.uNow, state.clock);
			gl.uniform4f(
				u.uSwell,
				1.3 * s.waves * (0.25 + 0.75 * settle),
				1.9 / s.waveScale,
				0,
				state.swell
			);
			gl.uniform4f(
				u.uDent,
				state.hover.x,
				state.hover.z,
				(3 * s.mouseRadius) / 0.35,
				0.7 * state.hover.presence * s.mouseStrength * s.hover
			);
			gl.uniform4f(
				u.uWake,
				ORIGIN[0],
				ORIGIN[1],
				revealRadius,
				revealing ? 0.9 * (1 - smoothstep(0.55, 1, state.intro / INTRO_SECONDS)) : 0
			);
			gl.uniformMatrix4fv(u.uCamera, false, camera.viewProj);
			gl.uniform4f(u.uPatch, AREA[0] + ORIGIN[0], AREA[1] + ORIGIN[1], AREA[2], AREA[3]);
			gl.uniform3f(u.uEyePos, ...camera.eye);
			gl.uniform3f(u.uBody, ...state.color);
			gl.uniform3f(u.uTintA, ...state.accent);
			gl.uniform3f(u.uTintB, ...state.second);

			// both lights orbit slowly around their anchor, scaled with the zoom
			const orbit = state.lights;
			const reach = Math.hypot(...camera.eye.map((v, i) => v - camera.target[i])) / 8;
			const lift = 0.35 + 0.65 * settle;
			const [first, second] = s.lights;
			gl.uniform3f(
				u.uLampA,
				camera.target[0] + (first[0] + Math.sin(orbit * 0.7) * first[3]) * reach,
				first[1] * reach * lift + 0.6,
				camera.target[2] + (first[2] + Math.cos(orbit * 0.5) * first[4]) * reach
			);
			gl.uniform3f(
				u.uLampB,
				camera.target[0] + (second[0] + Math.cos(orbit * 0.6) * second[3]) * reach,
				second[1] * reach * lift + 0.6,
				camera.target[2] + (second[2] + Math.sin(orbit * 0.45) * second[4]) * reach
			);

			gl.uniform1f(u.uTileSize, 1.2 * s.tileSize);
			gl.uniform1f(u.uTurn, s.rotation);
			gl.uniform1f(u.uJoint, s.gap);
			gl.uniform1f(u.uCorner, s.roundness);
			gl.uniform1f(u.uBevel, s.softness);
			gl.uniform1f(u.uCushion, s.bulge);
			gl.uniform1f(u.uShine, s.gloss);
			const far = Math.min(s.depth * 3.2 * reach, AREA[3] * 0.62);
			gl.uniform2f(u.uFarRange, far * 0.5, far);
			gl.uniform1f(u.uExposure, s.brightness);
			gl.uniform1f(u.uFilm, s.grain);
			gl.uniform1f(u.uFilmCell, Math.max(1, canvas.height / Math.max(state.height, 1)));
			gl.uniform1f(u.uPale, lightMode ? 1 : 0);
			gl.uniform1f(u.uAlpha, s.opacity);
			gl.uniform4f(u.uSwitchOn, ORIGIN[0], ORIGIN[1], revealRadius, revealing ? 0 : 1);
			gl.uniform2f(u.uViewport, canvas.width, canvas.height);
			gl.uniform1f(u.uVignette, s.fade);
			gl.uniform1f(u.uTick, state.frame % 977);

			gl.bindVertexArray(vao);
			gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);
			gl.bindVertexArray(null);
		};

		const resize = () => {
			const width = Math.max(1, container.clientWidth);
			const height = Math.max(1, container.clientHeight);
			const base = Math.min(dpr || devicePixelRatio || 1, 2);
			const longest = Math.max(width, height) * base;
			const ratio = longest > MAX_RENDER_SIZE ? (base * MAX_RENDER_SIZE) / longest : base;
			const pixelWidth = Math.max(1, Math.round(width * ratio));
			const pixelHeight = Math.max(1, Math.round(height * ratio));
			if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
				canvas.width = pixelWidth;
				canvas.height = pixelHeight;
			}
			state.width = width;
			state.height = height;
			render();
		};

		const frame = (now: number) => {
			raf = 0;
			if (!alive || !visible || document.hidden) return;
			const s = config;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			const reduced = still.matches;
			const moving = !paused && !reduced;
			if (moving) {
				state.frame++;
				state.clock += dt;
				state.intro += dt;
				state.swell += dt * s.speed;
				state.lights += dt * s.speed * 0.6;
				const travel = 3 * Math.max(s.pulseSpeed, 0.05) + 1.2;
				if (s.pulse > 0 && state.clock >= state.nextRipple) {
					if (s.randomOrigin) {
						const spot = groundPoint(
							(0.15 + random() * 0.7) * state.width,
							(0.25 + random() * 0.6) * state.height
						);
						if (spot) spawn(spot.x, spot.z, 1);
					} else {
						spawn(ORIGIN[0], ORIGIN[1], 1);
					}
					const interval = (10 * s.pulseSpacing) / travel;
					state.nextRipple = state.clock + interval * (s.randomOrigin ? 0.6 : 1);
				}
				const lifetime = 46 / travel + 1;
				state.ripples = state.ripples.filter((ripple) => state.clock - ripple.start < lifetime);
			} else if (state.intro < INTRO_SECONDS) {
				state.intro = INTRO_SECONDS;
			}

			// the dent under the cursor follows on a spring; the view leans towards it
			const { pointer, hover, look } = state;
			const active = mouseInteraction && pointer.inside && !reduced;
			const spot = active && s.hover !== 0 ? groundPoint(pointer.x, pointer.y) : null;
			if (spot) {
				if (!hover.placed) {
					Object.assign(hover, { x: spot.x, z: spot.z, vx: 0, vz: 0, placed: true });
				}
				hover.vx += (90 * (spot.x - hover.x) - 19 * hover.vx) * dt;
				hover.vz += (90 * (spot.z - hover.z) - 19 * hover.vz) * dt;
				hover.x += hover.vx * dt;
				hover.z += hover.vz * dt;
			}
			const goal = spot ? 1 : 0;
			const rate = goal > hover.presence ? 0.35 : 0.6;
			hover.presence += (goal - hover.presence) * (1 - Math.exp(-dt / rate));
			if (!spot && hover.presence < 0.001) hover.placed = false;
			const lookX = active ? (pointer.x / state.width - 0.5) * 0.5 : 0;
			const lookY = active ? (0.5 - pointer.y / state.height) * 0.5 : 0;
			look.vx += (30 * (lookX - look.x) - 11 * look.vx) * dt;
			look.vy += (30 * (lookY - look.y) - 11 * look.vy) * dt;
			look.x += look.vx * dt;
			look.y += look.vy * dt;

			render();
			const settling =
				Math.abs(goal - hover.presence) > 0.002 ||
				Math.hypot(hover.vx, hover.vz) > 0.01 ||
				Math.abs(lookX - look.x) > 0.0002 ||
				Math.abs(lookY - look.y) > 0.0002;
			if (moving || settling) raf = requestAnimationFrame(frame);
			else last = 0;
		};

		// the loop sleeps when nothing moves; anything that changes the picture wakes it
		const wake = () => {
			if (!raf && alive && visible && !document.hidden) raf = requestAnimationFrame(frame);
		};

		const track = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};

		const onPointerMove = (event: PointerEvent) => {
			Object.assign(state.pointer, track(event));
			wake();
		};

		const onPointerDown = (event: PointerEvent) => {
			if (!mouseInteraction || !pulseOnClick || event.button !== 0 || still.matches) return;
			if (
				event.target instanceof Element &&
				event.target.closest('a, button, input, textarea, select, label, [role="button"]')
			)
				return;
			const point = track(event);
			if (!point.inside) return;
			const spot = groundPoint(point.x, point.y);
			if (spot) spawn(spot.x, spot.z, 1.15);
			wake();
		};

		const onPointerLeave = () => {
			state.pointer.inside = false;
			wake();
		};

		const onVisibility = () => {
			last = 0;
			wake();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				last = 0;
				wake();
			}
		});
		intersection.observe(container);
		addEventListener('pointermove', onPointerMove, { passive: true });
		addEventListener('pointerdown', onPointerDown);
		document.documentElement.addEventListener('pointerleave', onPointerLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();
		wake();

		refresh = () => {
			if (!raf) render();
			wake();
		};

		return () => {
			alive = false;
			refresh = undefined;
			cancelAnimationFrame(raf);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onPointerMove);
			removeEventListener('pointerdown', onPointerDown);
			document.documentElement.removeEventListener('pointerleave', onPointerLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteBuffer(gridBuffer);
			gl.deleteBuffer(indexBuffer);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(surface.program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// any prop change draws a frame and wakes the loop
	$effect(() => {
		void [config, color, accentColor, secondaryColor, lightMode, paused, mouseInteraction];
		refresh?.();
	});
</script>

<div bind:this={container} class={['acid-squares', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.acid-squares {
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
