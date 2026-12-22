<script module lang="ts">
	export type StickerFinish = 'gloss' | 'matte' | 'holo';

	type Point = { x: number; y: number };
	type Press = {
		id: number;
		grab: Point;
		origin: Point;
		pointer: Point;
		pivot: Point;
		moving: boolean;
		samples: { x: number; y: number; t: number }[];
	};
	type Linked = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> };

	const GRID = 96;
	// transparent margin round the art, so the curl and shadow have room inside the mesh
	const PAD = 0.18;
	const MAX_TEXTURE = 1024;
	const MASK_SIZE = 96;
	const LIGHT_HEIGHT = 260;
	const finishes: Record<string, number> = { gloss: 0, matte: 1, holo: 2 };
	// shared by every sticker on the page, so the one grabbed last sits on top
	let stack = 1;

	// the mesh folds back over a cylinder of radius uRadius along uDir, past uFold
	const VERTEX = /* glsl */ `#version 300 es
in vec2 aGrid;
uniform vec2 uCanvas;
uniform vec2 uMesh;
uniform vec2 uCenter;
uniform vec2 uDir;
uniform float uFold;
uniform float uRadius;
uniform float uAngle;
uniform float uScale;
uniform float uLift;
uniform int uPass;
uniform vec2 uShadowOffset;
uniform vec2 uShadowSlope;
out vec2 vUv;
out float vFold;
out vec3 vNormal;
out vec3 vPos;
out float vHeight;
out float vCurl;
const float PI = 3.14159265;

void main() {
  vec2 local = (aGrid - 0.5) * uMesh;
  float s = dot(local, uDir);
  float d = uFold - s;
  vec3 normal = vec3(0.0, 0.0, 1.0);
  float z = 0.0;
  vec2 p = local;
  if (d > 0.0) {
    float theta = d / uRadius;
    float along = uFold + d - PI * uRadius;
    z = 2.0 * uRadius;
    normal = vec3(0.0, 0.0, -1.0);
    if (theta < PI) {
      along = uFold - uRadius * sin(theta);
      z = uRadius * (1.0 - cos(theta));
      normal = vec3(uDir * sin(theta), cos(theta));
    }
    p += (along - s) * uDir;
  }
  float c = cos(uAngle);
  float sn = sin(uAngle);
  vec2 turned = vec2(c * p.x - sn * p.y, sn * p.x + c * p.y) * uScale;
  vNormal = vec3(c * normal.x - sn * normal.y, sn * normal.x + c * normal.y, normal.z);
  vUv = aGrid;
  vFold = d;
  vCurl = z * uScale;
  float height = z * uScale + uLift;
  vec2 screen = uCenter + turned;
  float depth = 0.0;
  if (uPass == 0 || uPass == 2) {
    // shadows fall further from the parts that stand higher
    vHeight = uPass == 0 ? height : z * uScale;
    screen += uShadowOffset + uShadowSlope * vHeight;
  } else {
    vHeight = height;
    depth = clamp(-height / 1000.0, -1.0, 1.0);
  }
  vPos = vec3(uCenter + turned, height);
  gl_Position = vec4(screen.x / uCanvas.x * 2.0 - 1.0, 1.0 - screen.y / uCanvas.y * 2.0, depth, 1.0);
}`;

	// passes: 0 drop shadow, 1 flat part, 2 curl mask (for its soft shadow), 3 curled part
	const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uImage;
uniform int uPass;
uniform int uFinish;
uniform vec3 uBack;
uniform vec3 uLight;
uniform float uShine;
uniform float uShadow;
uniform float uTexel;
uniform float uLod;
uniform float uRadius;
uniform vec2 uGlint;
in vec2 vUv;
in float vFold;
in vec3 vNormal;
in vec3 vPos;
in float vHeight;
in float vCurl;
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec3 spectrum(float t) {
  t = fract(t) * 6.0;
  vec3 a = vec3(1.0, 0.478, 0.46);
  vec3 b = vec3(1.0, 0.928, 0.38);
  vec3 c = vec3(0.659, 1.0, 0.38);
  vec3 d = vec3(0.52, 1.0, 0.968);
  vec3 e = vec3(0.48, 0.584, 1.0);
  vec3 f = vec3(0.68, 0.52, 1.0);
  if (t < 1.0) return mix(a, b, t);
  if (t < 2.0) return mix(b, c, t - 1.0);
  if (t < 3.0) return mix(c, d, t - 2.0);
  if (t < 4.0) return mix(d, e, t - 3.0);
  if (t < 5.0) return mix(e, f, t - 4.0);
  return mix(f, a, t - 5.0);
}

// the bright diagonal bands of a holographic foil
float bars(float t) {
  t = fract(t) * 12.0;
  if (t < 3.8) return mix(0.08, 0.6, t / 3.8);
  if (t < 4.5) return mix(0.6, 0.72, (t - 3.8) / 0.7);
  if (t < 5.2) return mix(0.72, 0.6, (t - 4.5) / 0.7);
  if (t < 10.0) return mix(0.6, 0.08, (t - 5.2) / 4.8);
  return 0.08;
}

void main() {
  if (uPass == 0) {
    float alpha = vFold > 0.0
      ? textureLod(uImage, vUv, log2(max(1.5 * uTexel, 1.0))).a * (1.0 - smoothstep(0.0, uRadius, vCurl))
      : textureLod(uImage, vUv, log2(max((1.2 + vHeight * 0.55) * uTexel, 1.0))).a;
    outColor = vec4(0.0, 0.0, 0.0, alpha * uShadow / (1.0 + vHeight * 0.03));
    return;
  }
  if (uPass == 2) {
    if (vFold <= 0.0) discard;
    outColor = vec4(textureLod(uImage, vUv, log2(max(uTexel, 1.0))).a * smoothstep(0.0, uRadius, vCurl));
    return;
  }
  if (uPass == 1 && vFold > 0.0) discard;
  if (uPass == 3 && vFold <= 0.0) discard;
  vec4 art = textureLod(uImage, vUv, uLod);
  if (art.a < 0.004) discard;
  bool front = vNormal.z >= 0.0;
  vec3 n = normalize(front ? vNormal : -vNormal);
  vec3 toLight = normalize(uLight - vPos);
  vec3 halfway = normalize(toLight + vec3(0.0, 0.0, 1.0));
  float diffuse = max(dot(n, toLight), 0.0);
  float nh = max(dot(n, halfway), 0.0);
  vec3 key = normalize(vec3(-0.45, -0.6, 0.66));
  float shade = uPass == 1 ? 1.0 : clamp(0.5 + 0.25 * dot(n, key) / key.z + 0.25 * n.z, 0.5, front ? 1.0 : 1.08);
  vec3 color;
  if (!front) {
    // the paper backing
    float grain = hash(floor(vUv * 700.0)) * 0.06 - 0.03;
    color = uBack * (0.7 + 0.3 * diffuse + grain) * art.a + vec3(pow(nh, 24.0) * 0.2 * uShine) * art.a;
  } else if (uFinish == 1) {
    color = art.rgb * (0.8 + 0.22 * diffuse) + vec3(pow(nh, 8.0) * 0.08 * uShine) * art.a;
  } else if (uFinish == 2) {
    vec3 albedo = art.rgb / art.a;
    float lum = dot(albedo, vec3(0.299, 0.587, 0.114));
    float foil = smoothstep(0.5, 0.92, lum);
    vec2 q = vUv - uGlint;
    float near = exp(-dot(q, q) * 3.0);
    float tilt = dot(n.xy, vec2(0.6, 0.8)) * 1.6;
    vec3 rainbow = spectrum((vUv.x + vUv.y) * 0.85 - (uGlint.x + uGlint.y) * 1.2 + tilt);
    float band = smoothstep(0.32, 0.7, bars((vUv.x - vUv.y) * 2.6 + uGlint.x * 1.8 - uGlint.y * 0.6 + tilt * 0.5));
    vec3 silver = vec3(0.8, 0.82, 0.86) * (0.88 + 0.16 * diffuse);
    vec3 film = mix(silver, rainbow * 1.08, clamp(band * (0.55 + 0.45 * near) + 0.18 * near, 0.0, 1.0));
    vec3 ink = albedo * (0.86 + 0.14 * diffuse) + rainbow * band * 0.22 * (0.4 + 0.6 * near);
    vec3 base = mix(albedo * (0.86 + 0.14 * diffuse), mix(ink, film, foil), uShine * 0.6 + 0.4);
    // sparkling flakes, one in some cells of a fine grid
    vec2 cell = floor(vUv * 180.0);
    vec2 jitter = vec2(hash(cell), hash(cell + 7.3)) * 0.6 + 0.2;
    float dist = length(fract(vUv * 180.0) - jitter);
    vec3 facet = normalize(vec3(vec2(hash(cell + 2.1), hash(cell + 5.7)) * 2.0 - 1.0, 1.6));
    float glint = pow(max(dot(facet, halfway), 0.0), 60.0) * smoothstep(0.32, 0.05, dist) * step(0.55, hash(cell + 3.1)) * (0.15 + 0.85 * foil);
    color = (base + spectrum(hash(cell) + uGlint.x) * glint * 1.6 * uShine + vec3(pow(nh, 140.0) * 0.4 * uShine)) * art.a;
  } else {
    color = art.rgb * (0.86 + 0.16 * diffuse) + vec3(pow(nh, 220.0) * 0.4 + pow(nh, 24.0) * 0.03) * uShine * art.a;
  }
  float bend = uPass == 3 ? smoothstep(0.0, uRadius * 0.6, vCurl) : 0.0;
  float glare = pow(max(dot(n, normalize(key + vec3(0.0, 0.0, 1.0))), 0.0), 28.0) * bend * (0.18 + 0.3 * uShine);
  outColor = vec4(min(color * shade + vec3(glare) * art.a, vec3(art.a)), art.a);
}`;

	// a full-screen triangle from gl_VertexID, for the blur and shadow passes
	const POST_VERTEX = /* glsl */ `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	// mode 0: one direction of a gaussian blur; mode 1: draw the blurred mask as shadow
	const POST_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uStep;
uniform float uSigma;
uniform float uStrength;
uniform int uMode;
in vec2 vUv;
out vec4 outColor;
void main() {
  if (uMode == 1) {
    outColor = vec4(0.0, 0.0, 0.0, texture(uSource, vUv).a * uStrength);
    return;
  }
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = -8; i <= 8; i++) {
    float offset = float(i);
    float weight = exp(-0.5 * offset * offset / (uSigma * uSigma));
    sum += texture(uSource, vUv + uStep * offset) * weight;
    total += weight;
  }
  outColor = sum / total;
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
	const radians = (degrees: number) => (degrees * Math.PI) / 180;

	/** One step of a damped spring: returns [value, velocity]. */
	function spring(value: number, velocity: number, target: number, hz: number, damping: number, dt: number) {
		const omega = 2 * Math.PI * hz;
		velocity += (omega * omega * (target - value) - 2 * damping * omega * velocity) * dt;
		return [value + velocity * dt, velocity];
	}

	function link(gl: WebGL2RenderingContext, vertex: string, fragment: string): Linked | null {
		const shader = (type: number, source: string) => {
			const result = gl.createShader(type);
			if (!result) return null;
			gl.shaderSource(result, source);
			gl.compileShader(result);
			if (gl.getShaderParameter(result, gl.COMPILE_STATUS)) return result;
			gl.deleteShader(result);
			return null;
		};
		const vs = shader(gl.VERTEX_SHADER, vertex);
		const fs = shader(gl.FRAGMENT_SHADER, fragment);
		const program = gl.createProgram();
		if (!vs || !fs || !program) return null;
		gl.attachShader(program, vs);
		gl.attachShader(program, fs);
		gl.bindAttribLocation(program, 0, 'aGrid');
		gl.linkProgram(program);
		gl.deleteShader(vs);
		gl.deleteShader(fs);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Linked['uniforms'] = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}

	/** Andrew's monotone chain. */
	function convexHull(points: [number, number][]) {
		const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
		if (sorted.length < 3) return sorted;
		const cross = (o: number[], a: number[], b: number[]) =>
			(a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
		const chain = (list: [number, number][]) => {
			const out: [number, number][] = [];
			for (const point of list) {
				while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], point) <= 0) out.pop();
				out.push(point);
			}
			return out.slice(0, -1);
		};
		return [...chain(sorted), ...chain(sorted.reverse())];
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props
		extends Omit<
			HTMLAttributes<HTMLDivElement>,
			'style' | 'draggable' | 'class' | 'ondragstart' | 'ondragend'
		> {
		/** The sticker art; transparent areas are cut away. */
		imageSrc: string;
		/** In px. */
		width?: number;
		/** In degrees. */
		rotate?: number;
		/** Edge the sticker peels from at rest, in degrees; 0 is the bottom. */
		peelDirection?: number;
		/** How far it peels on hover, in percent. */
		peelBackHoverPct?: number;
		/** How far it peels while pressed, in percent. */
		peelBackActivePct?: number;
		/** Radius of the curl, in px. */
		curlRadius?: number;
		finish?: StickerFinish;
		/** Colour of the backing paper; any CSS colour. */
		backColor?: string;
		/** Strength of highlights, 0 to 1. */
		lightingIntensity?: number;
		/** Strength of shadows, 0 to 1. */
		shadowIntensity?: number;
		/** Peel from the edge nearest the pointer. */
		followPointer?: boolean;
		/** Drag and throw it round its parent. */
		draggable?: boolean;
		/** How much it swings while dragged, 0 to 3. */
		swing?: number;
		/** How fast a throw slows down, 0 to 1. */
		friction?: number;
		/** Bounce off the parent's edges, 0 to 1. */
		bounce?: number;
		/** Drop in when it loads. */
		intro?: boolean;
		/** 'center', or an offset from the centre of the parent in px. */
		initialPosition?: 'center' | { x: number; y: number };
		onDragStart?: () => void;
		onDragEnd?: () => void;
		/** Pixel ratio of the canvas; defaults to the screen's, up to 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		imageSrc,
		width = 200,
		rotate = 0,
		peelDirection = 0,
		peelBackHoverPct = 25,
		peelBackActivePct = 40,
		curlRadius = 12,
		finish = 'gloss',
		backColor = '#d0f6e4',
		lightingIntensity = 0.5,
		shadowIntensity = 0.6,
		followPointer = true,
		draggable = true,
		swing = 1,
		friction = 0.5,
		bounce = 0.35,
		intro = true,
		initialPosition = 'center',
		onDragStart,
		onDragEnd,
		dpr,
		class: className,
		style,
		...rest
	}: Props = $props();

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let hit: HTMLDivElement;
	let box = $state(0);
	let hitWidth = $state(0);
	let hitHeight = $state(0);
	let cursor = $state<'grab' | 'grabbing'>();
	let z = $state<number>();

	const cfg = $derived({
		width: Math.max(16, width),
		rotate: radians(rotate),
		peelDirection: radians(peelDirection),
		hoverPeel: clamp(peelBackHoverPct, 0, 100) / 100,
		activePeel: clamp(peelBackActivePct, 0, 100) / 100,
		curlRadius: Math.max(2, curlRadius),
		finish: finishes[finish] ?? 0,
		lighting: clamp(lightingIntensity, 0, 1),
		shadow: clamp(shadowIntensity, 0, 1),
		swing: clamp(swing, 0, 3),
		friction: clamp(friction, 0, 1),
		bounce: clamp(bounce, 0, 1)
	});

	// lays out again and restarts the loop, which sleeps once everything settles
	let relayout = () => {};

	$effect(() => {
		void [cfg, imageSrc, backColor, followPointer, draggable, initialPosition, dpr];
		relayout();
	});

	$effect(() => {
		const parent = root.parentElement;
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: true,
			depth: true,
			stencil: false
		});
		if (!parent || !gl) return; // no WebGL2: nothing is drawn
		const mesh = link(gl, VERTEX, FRAGMENT);
		const post = link(gl, POST_VERTEX, POST_FRAGMENT);
		if (!mesh || !post) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		const u = mesh.uniforms;
		const pu = post.uniforms;

		// two half-resolution targets, ping-ponged to blur the curl's shadow
		const targets = [0, 1].map(() => {
			const texture = gl.createTexture()!;
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			return { texture, buffer: gl.createFramebuffer(), size: 0 };
		});
		const sizeTargets = (size: number) => {
			for (const target of targets) {
				if (target.size === size) continue;
				target.size = size;
				gl.bindTexture(gl.TEXTURE_2D, target.texture);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
				gl.bindFramebuffer(gl.FRAMEBUFFER, target.buffer);
				gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
			}
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		};

		const vertices = new Float32Array((GRID + 1) * (GRID + 1) * 2);
		for (let y = 0; y <= GRID; y++)
			for (let x = 0; x <= GRID; x++) vertices.set([x / GRID, y / GRID], (y * (GRID + 1) + x) * 2);
		const indices = new Uint16Array(GRID * GRID * 6);
		for (let y = 0; y < GRID; y++)
			for (let x = 0; x < GRID; x++) {
				const a = y * (GRID + 1) + x;
				const c = a + GRID + 1;
				indices.set([a, a + 1, c + 1, a, c + 1, c], (y * GRID + x) * 6);
			}
		const count = indices.length;
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const vertexBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		const indexBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

		const art = gl.createTexture();
		const scratch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const colours = new Map<string, number[]>();
		// any CSS colour, resolved by letting a 2D canvas parse it
		const parse = (value: string) => {
			let rgb = colours.get(value);
			if (rgb) return rgb;
			rgb = [0.83, 0.83, 0.85];
			if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#d4d4d8';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				rgb = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((c) => c / 255);
			}
			colours.set(value, rgb);
			return rgb;
		};

		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const sticker = {
			ready: false,
			aspect: 1,
			meshX: 1,
			meshY: 1,
			texel: 1,
			mask: null as Uint8Array | null,
			maskW: 1,
			maskH: 1,
			hull: [] as [number, number][]
		};
		const view = { ratio: 1, size: 1, density: 0 };
		const bounds = { width: 1, height: 1 };
		const introOn = untrack(() => intro) && !reduce;
		const s = {
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
			placed: false,
			// a dropped-in sticker starts lifted, part peeled and turned
			swing: introOn ? 0.1 : 0,
			swingV: 0,
			peel: introOn ? 0.3 : 0,
			peelV: 0,
			lift: introOn ? 1.5 : 0,
			liftV: 0,
			dir: untrack(() => cfg.peelDirection) + (introOn ? 0.6 : 0),
			hover: false,
			local: { x: 0, y: 0 },
			press: null as Press | null,
			pivotV: { x: 0, y: 0 },
			light: { x: 0, y: 0, z: LIGHT_HEIGHT },
			pointer: { x: 0, y: 0, inside: false },
			intro: introOn ? 0 : 1
		};
		let frame = 0;
		let last = 0;
		let visible = true;
		let dirty = true;
		let loaded: string | null = null;
		let alive = true;

		const stickerHeight = () => cfg.width * sticker.aspect;
		const grow = () => 1 + 0.07 * Math.max(0, s.lift);

		// how far the cut shape reaches along a direction, from its centre
		const extentAlong = (dx: number, dy: number): [number, number] => {
			const w = cfg.width;
			const h = stickerHeight();
			if (!sticker.hull.length) {
				const half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
				return [-half, half];
			}
			let [min, max] = [Infinity, -Infinity];
			for (const [px, py] of sticker.hull) {
				const value = px * w * dx + py * h * dy;
				[min, max] = [Math.min(min, value), Math.max(max, value)];
			}
			return [min, max];
		};

		const load = (src: string) => {
			loaded = src;
			sticker.ready = false;
			if (!src) return;
			const image = new Image();
			image.crossOrigin = 'anonymous';
			image.decoding = 'async';
			image.onload = () => {
				if (!alive || loaded !== src || !scratch) return;
				const iw = image.naturalWidth || 1;
				const ih = image.naturalHeight || 1;
				const fit = Math.min(1, MAX_TEXTURE / (Math.max(iw, ih) * (1 + 2 * PAD)));
				const w = Math.max(1, Math.round(iw * fit));
				const h = Math.max(1, Math.round(ih * fit));
				const padX = Math.round(w * PAD);
				const padY = Math.round(h * PAD);
				scratch.canvas.width = w + padX * 2;
				scratch.canvas.height = h + padY * 2;
				scratch.clearRect(0, 0, scratch.canvas.width, scratch.canvas.height);
				scratch.drawImage(image, padX, padY, w, h);
				gl.bindTexture(gl.TEXTURE_2D, art);
				gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scratch.canvas);
				gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
				gl.generateMipmap(gl.TEXTURE_2D);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
				sticker.aspect = ih / iw;
				sticker.meshX = scratch.canvas.width / w;
				sticker.meshY = scratch.canvas.height / h;
				sticker.texel = scratch.canvas.width;

				// hit mask: flood the transparent outside from the border, so holes inside still count
				const maskW = Math.max(8, Math.round(MASK_SIZE * Math.min(1, iw / ih)));
				const maskH = Math.max(8, Math.round(MASK_SIZE * Math.min(1, ih / iw)));
				scratch.canvas.width = maskW;
				scratch.canvas.height = maskH;
				scratch.clearRect(0, 0, maskW, maskH);
				scratch.drawImage(image, 0, 0, maskW, maskH);
				const pixels = scratch.getImageData(0, 0, maskW, maskH).data;
				const mask = new Uint8Array(maskW * maskH).fill(255);
				const queue: number[] = [];
				const visit = (x: number, y: number) => {
					const i = y * maskW + x;
					if (mask[i] === 0 || pixels[i * 4 + 3] > 100) return;
					mask[i] = 0;
					queue.push(i);
				};
				for (let x = 0; x < maskW; x++) {
					visit(x, 0);
					visit(x, maskH - 1);
				}
				for (let y = 0; y < maskH; y++) {
					visit(0, y);
					visit(maskW - 1, y);
				}
				while (queue.length) {
					const i = queue.pop()!;
					const x = i % maskW;
					const y = (i - x) / maskW;
					if (x > 0) visit(x - 1, y);
					if (x < maskW - 1) visit(x + 1, y);
					if (y > 0) visit(x, y - 1);
					if (y < maskH - 1) visit(x, y + 1);
				}
				const solidPoints: [number, number][] = [];
				for (let y = 0; y < maskH; y++)
					for (let x = 0; x < maskW; x++)
						if (pixels[(y * maskW + x) * 4 + 3] > 127)
							solidPoints.push([(x + 0.5) / maskW - 0.5, (y + 0.5) / maskH - 0.5]);
				Object.assign(sticker, { mask, maskW, maskH, hull: convexHull(solidPoints), ready: true });
				relayout();
			};
			image.src = src;
		};

		// half-size of the turned sticker's bounding box
		const reach = () => {
			const angle = cfg.rotate + s.swing;
			const w = (cfg.width / 2) * grow();
			const h = (stickerHeight() / 2) * grow();
			const [c, sn] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
			return { x: w * c + h * sn, y: w * sn + h * c };
		};

		// keep it inside the parent, bouncing a throw off the edges
		const confine = () => {
			const half = reach();
			const keep = (value: number, velocity: number, halfSize: number, span: number) => {
				const min = Math.min(halfSize, span / 2);
				const max = Math.max(span - halfSize, span / 2);
				if (value < min) return [min, velocity < 0 ? -velocity * cfg.bounce : velocity];
				if (value > max) return [max, velocity > 0 ? -velocity * cfg.bounce : velocity];
				return [value, velocity];
			};
			[s.x, s.vx] = keep(s.x, s.vx, half.x, bounds.width);
			[s.y, s.vy] = keep(s.y, s.vy, half.y, bounds.height);
		};

		const layout = () => {
			view.ratio = Math.min(dpr || devicePixelRatio || 1, 2);
			bounds.width = Math.max(1, parent.clientWidth);
			bounds.height = Math.max(1, parent.clientHeight);
			const h = stickerHeight();
			// room for the sticker at any angle, plus its curl and shadow
			const size = Math.ceil(Math.hypot(cfg.width, h) * 1.16 + 2 * (36 + cfg.curlRadius));
			if (size !== view.size || view.ratio !== view.density) {
				view.size = box = size;
				view.density = view.ratio;
				canvas.width = canvas.height = Math.round(size * view.ratio);
			}
			hitWidth = cfg.width;
			hitHeight = h;
			if (!s.placed) {
				const offset = typeof initialPosition === 'object' ? initialPosition : { x: 0, y: 0 };
				s.x = bounds.width / 2 + (offset.x || 0);
				s.y = bounds.height / 2 + (offset.y || 0);
				s.light = { x: s.x - cfg.width * 0.45, y: s.y - h * 0.9, z: LIGHT_HEIGHT * 1.6 };
				s.placed = true;
			}
			confine();
		};

		const toParent = (event: PointerEvent): Point => {
			const rect = parent.getBoundingClientRect();
			return {
				x: event.clientX - rect.left - parent.clientLeft,
				y: event.clientY - rect.top - parent.clientTop
			};
		};
		// into the sticker's own unturned, unscaled frame
		const toLocal = (point: Point): Point => {
			const angle = -(cfg.rotate + s.swing);
			const [dx, dy] = [point.x - s.x, point.y - s.y];
			return {
				x: (Math.cos(angle) * dx - Math.sin(angle) * dy) / grow(),
				y: (Math.sin(angle) * dx + Math.cos(angle) * dy) / grow()
			};
		};
		const solid = (local: Point) => {
			if (!sticker.mask) return false;
			const mx = Math.floor((local.x / cfg.width + 0.5) * sticker.maskW);
			const my = Math.floor((local.y / stickerHeight() + 0.5) * sticker.maskH);
			if (mx < 0 || my < 0 || mx >= sticker.maskW || my >= sticker.maskH) return false;
			return sticker.mask[my * sticker.maskW + mx] > 100;
		};

		const render = () => {
			const size = view.size;
			const angle = cfg.rotate + s.swing;
			const scale = grow();
			root.style.transform = `translate3d(${s.x - size / 2}px, ${s.y - size / 2}px, 0)`;
			hit.style.transform = `translate(-50%, -50%) rotate(${angle}rad) scale(${scale})`;
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clearDepth(1);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			if (!sticker.ready) return;

			const w = cfg.width;
			const h = stickerHeight();
			const meshW = w * sticker.meshX;
			const [dx, dy] = [-Math.sin(s.dir), Math.cos(s.dir)];
			const [start, end] = extentAlong(dx, dy);
			const peel = clamp(s.peel, 0, 1);
			const peeled = peel > 0.001;
			const center = size / 2;
			const glint = toLocal(s.light);
			gl.useProgram(mesh.program);
			gl.bindVertexArray(vao);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, art);
			gl.uniform1i(u.uImage, 0);
			gl.uniform2f(u.uCanvas, size, size);
			gl.uniform2f(u.uMesh, meshW, h * sticker.meshY);
			gl.uniform2f(u.uCenter, center, center);
			gl.uniform2f(u.uDir, dx, dy);
			gl.uniform1f(u.uFold, start + peel * (end - start));
			gl.uniform1f(u.uRadius, cfg.curlRadius);
			gl.uniform1f(u.uAngle, angle);
			gl.uniform1f(u.uScale, scale);
			gl.uniform1f(u.uLift, Math.max(0, s.lift) * 26);
			gl.uniform2f(u.uShadowOffset, 1.2, 2.4);
			gl.uniform2f(u.uShadowSlope, 0.28, 0.55);
			gl.uniform1i(u.uFinish, cfg.finish);
			gl.uniform3fv(u.uBack, parse(backColor));
			gl.uniform3f(u.uLight, s.light.x - (s.x - center), s.light.y - (s.y - center), s.light.z);
			gl.uniform1f(u.uShine, cfg.lighting);
			gl.uniform1f(u.uShadow, cfg.shadow * 0.55);
			gl.uniform1f(u.uTexel, sticker.texel / meshW);
			gl.uniform1f(u.uLod, Math.max(0, Math.log2(sticker.texel / (meshW * scale * view.ratio))));
			gl.uniform2f(u.uGlint, glint.x / meshW + 0.5, glint.y / (h * sticker.meshY) + 0.5);
			gl.disable(gl.DEPTH_TEST);

			if (peeled) {
				// render the curl's silhouette offset like a shadow, then blur it both ways
				sizeTargets(Math.max(1, Math.round(size / 2)));
				const [first, second] = targets;
				gl.bindFramebuffer(gl.FRAMEBUFFER, first.buffer);
				gl.viewport(0, 0, first.size, first.size);
				gl.clear(gl.COLOR_BUFFER_BIT);
				gl.disable(gl.BLEND);
				gl.uniform1i(u.uPass, 2);
				gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
				gl.useProgram(post.program);
				gl.uniform1i(pu.uSource, 1);
				gl.uniform1i(pu.uMode, 0);
				gl.uniform1f(pu.uSigma, Math.min(4, (2.5 + cfg.curlRadius * 0.15) / 2));
				gl.activeTexture(gl.TEXTURE1);
				gl.bindFramebuffer(gl.FRAMEBUFFER, second.buffer);
				gl.bindTexture(gl.TEXTURE_2D, first.texture);
				gl.uniform2f(pu.uStep, 1 / first.size, 0);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				gl.bindFramebuffer(gl.FRAMEBUFFER, first.buffer);
				gl.bindTexture(gl.TEXTURE_2D, second.texture);
				gl.uniform2f(pu.uStep, 0, 1 / first.size);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);
				gl.viewport(0, 0, canvas.width, canvas.height);
				gl.useProgram(mesh.program);
				gl.activeTexture(gl.TEXTURE0);
			}
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.uniform1i(u.uPass, 0);
			gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
			gl.uniform1i(u.uPass, 1);
			gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
			if (peeled) {
				gl.useProgram(post.program);
				gl.activeTexture(gl.TEXTURE1);
				gl.bindTexture(gl.TEXTURE_2D, targets[0].texture);
				gl.uniform1i(pu.uMode, 1);
				gl.uniform1f(pu.uStrength, cfg.shadow * 0.6);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				gl.useProgram(mesh.program);
				gl.activeTexture(gl.TEXTURE0);
				gl.enable(gl.DEPTH_TEST);
				gl.depthFunc(gl.LESS);
				gl.uniform1i(u.uPass, 3);
				gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
				gl.disable(gl.DEPTH_TEST);
			}
		};

		const tick = (now: number) => {
			frame = 0;
			if (dirty) {
				dirty = false;
				layout();
			}
			if (!visible) return;
			const dt = last ? clamp((now - last) / 1000, 0.001, 1 / 30) : 1 / 60;
			last = now;
			if (imageSrc !== loaded) load(imageSrc);
			const h = stickerHeight();
			if (s.intro < 1 && sticker.ready) s.intro = Math.min(1, s.intro + dt / 1.1);

			const press = s.press;
			const drag = press?.moving ? press : null;
			if (drag) {
				// the grab point follows the pointer; its acceleration swings the sticker like a pendulum
				const target = drag.pointer;
				const smoothing = 1 - Math.exp(-dt / 0.045);
				const vx = s.pivotV.x + ((target.x - drag.pivot.x) / dt - s.pivotV.x) * smoothing;
				const vy = s.pivotV.y + ((target.y - drag.pivot.y) / dt - s.pivotV.y) * smoothing;
				const ax = clamp((vx - s.pivotV.x) / dt, -24000, 24000);
				const ay = clamp((vy - s.pivotV.y) / dt, -24000, 24000);
				s.pivotV = { x: vx, y: vy };
				drag.pivot = { ...target };
				const angle = cfg.rotate + s.swing;
				const rx = -(Math.cos(angle) * drag.grab.x - Math.sin(angle) * drag.grab.y);
				const ry = -(Math.sin(angle) * drag.grab.x + Math.cos(angle) * drag.grab.y);
				const inertia = (cfg.width * cfg.width + h * h) / 12 + rx * rx + ry * ry;
				const torque = (rx * -ay - ry * -ax) / inertia;
				const omega = 2 * Math.PI * 1.5;
				s.swingV += (torque * 1.1 * cfg.swing - omega * omega * s.swing - 2 * 0.45 * omega * s.swingV) * dt;
				s.swing = clamp(s.swing + s.swingV * dt, -1.2, 1.2);
				const turned = cfg.rotate + s.swing;
				s.x = target.x - (Math.cos(turned) * drag.grab.x - Math.sin(turned) * drag.grab.y) * grow();
				s.y = target.y - (Math.sin(turned) * drag.grab.x + Math.cos(turned) * drag.grab.y) * grow();
			} else {
				[s.swing, s.swingV] = spring(s.swing, s.swingV, 0, 1.4, 0.32, dt);
				const decay = Math.exp(-dt * (1.5 + 9 * cfg.friction));
				s.vx *= decay;
				s.vy *= decay;
				if (Math.hypot(s.vx, s.vy) < 4) s.vx = s.vy = 0;
				s.x += s.vx * dt;
				s.y += s.vy * dt;
			}
			confine();

			const holding = s.intro < 0.2;
			const peelTarget = holding ? 0.3 : press ? cfg.activePeel : s.hover ? cfg.hoverPeel : 0;
			const engaged = press || s.hover;
			[s.peel, s.peelV] = spring(s.peel, s.peelV, peelTarget, engaged ? 3 : 3.6, engaged ? 0.7 : 0.62, dt);
			[s.lift, s.liftV] = spring(s.lift, s.liftV, drag ? 1 : 0, 3.2, 0.55, dt);
			// peel from the grabbed point, or from the edge under the pointer
			const near = Math.min(cfg.width, h) * 0.12;
			let dirTarget = cfg.peelDirection;
			if (press && Math.hypot(press.grab.x, press.grab.y) > near)
				dirTarget = Math.atan2(press.grab.x, -press.grab.y);
			else if (followPointer && s.hover && Math.hypot(s.local.x, s.local.y) > near)
				dirTarget = Math.atan2(s.local.x, -s.local.y);
			if (!holding) s.dir += wrapAngle(dirTarget - s.dir) * (1 - Math.exp(-dt / 0.12));

			const light = s.pointer.inside
				? { x: s.pointer.x, y: s.pointer.y, z: LIGHT_HEIGHT }
				: { x: s.x - cfg.width * 0.45, y: s.y - h * 0.9, z: LIGHT_HEIGHT * 1.6 };
			const follow = 1 - Math.exp(-dt / 0.08);
			s.light.x += (light.x - s.light.x) * follow;
			s.light.y += (light.y - s.light.y) * follow;
			s.light.z += (light.z - s.light.z) * follow;
			canvas.style.opacity = String(clamp(s.intro / 0.12, 0, 1));
			render();

			const settled = (value: number, target = 0) => Math.abs(value - target) <= 0.0005;
			const moving =
				(s.intro < 1 && sticker.ready) ||
				press ||
				!settled(s.peel, peelTarget) ||
				!settled(s.peelV) ||
				!settled(s.lift, drag ? 1 : 0) ||
				!settled(s.liftV) ||
				!settled(s.swing) ||
				!settled(s.swingV) ||
				s.vx !== 0 ||
				s.vy !== 0 ||
				Math.abs(wrapAngle(dirTarget - s.dir)) > 0.002 ||
				Math.hypot(light.x - s.light.x, light.y - s.light.y, light.z - s.light.z) > 0.5;
			if (moving) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		const wake = () => {
			if (!frame && visible) frame = requestAnimationFrame(tick);
		};
		relayout = () => {
			dirty = true;
			wake();
		};

		const updateHover = (event: PointerEvent) => {
			s.local = toLocal(toParent(event));
			s.hover = solid(s.local);
			cursor = s.hover && draggable ? (s.press ? 'grabbing' : 'grab') : undefined;
		};
		// the light follows the pointer anywhere over the parent
		const onWindowMove = (event: PointerEvent) => {
			const point = toParent(event);
			s.pointer = {
				...point,
				inside: point.x >= 0 && point.y >= 0 && point.x <= bounds.width && point.y <= bounds.height
			};
			wake();
		};
		const onWindowLeave = () => {
			s.pointer.inside = false;
			wake();
		};
		const onMove = (event: PointerEvent) => {
			const press = s.press;
			if (!press) updateHover(event);
			else if (press.id === event.pointerId) {
				const point = toParent(event);
				press.pointer = point;
				if (!press.moving && Math.hypot(point.x - press.origin.x, point.y - press.origin.y) > 3) {
					press.moving = draggable;
					if (press.moving) onDragStart?.();
				}
				press.samples.push({ ...point, t: performance.now() });
				if (press.samples.length > 8) press.samples.shift();
			}
			wake();
		};
		const onLeave = () => {
			if (s.press) return;
			s.hover = false;
			cursor = undefined;
			wake();
		};
		const onDown = (event: PointerEvent) => {
			if (event.button !== 0 || !sticker.ready) return;
			updateHover(event);
			if (!s.hover) return;
			const point = toParent(event);
			s.press = { id: event.pointerId, grab: toLocal(point), origin: point, pointer: point, pivot: point, moving: false, samples: [] };
			s.pivotV = { x: 0, y: 0 };
			s.vx = s.vy = 0;
			hit.setPointerCapture(event.pointerId);
			if (draggable) {
				cursor = 'grabbing';
				z = ++stack;
			}
			event.preventDefault();
			wake();
		};
		const onUp = (event: PointerEvent) => {
			const press = s.press;
			if (!press || press.id !== event.pointerId) return;
			s.press = null;
			if (hit.hasPointerCapture(event.pointerId)) hit.releasePointerCapture(event.pointerId);
			// throw with the speed of the last 90 ms of the drag
			const now = performance.now();
			const recent = press.samples.filter((sample) => now - sample.t < 90);
			if (press.moving && recent.length > 1 && !reduce) {
				const [a, b] = [recent[0], recent[recent.length - 1]];
				const span = Math.max(b.t - a.t, 16) / 1000;
				s.vx = clamp((b.x - a.x) / span, -2600, 2600);
				s.vy = clamp((b.y - a.y) / span, -2600, 2600);
			}
			updateHover(event);
			if (event.pointerType !== 'mouse') s.hover = false;
			if (press.moving) onDragEnd?.();
			wake();
		};

		const resizer = new ResizeObserver(relayout);
		resizer.observe(parent);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (!visible) return;
			last = 0;
			wake();
		});
		watcher.observe(parent);
		addEventListener('pointermove', onWindowMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onWindowLeave);
		hit.addEventListener('pointermove', onMove);
		hit.addEventListener('pointerleave', onLeave);
		hit.addEventListener('pointerdown', onDown);
		hit.addEventListener('pointerup', onUp);
		hit.addEventListener('pointercancel', onUp);
		relayout();

		return () => {
			alive = false;
			cancelAnimationFrame(frame);
			relayout = () => {};
			resizer.disconnect();
			watcher.disconnect();
			removeEventListener('pointermove', onWindowMove);
			document.documentElement.removeEventListener('pointerleave', onWindowLeave);
			hit.removeEventListener('pointermove', onMove);
			hit.removeEventListener('pointerleave', onLeave);
			hit.removeEventListener('pointerdown', onDown);
			hit.removeEventListener('pointerup', onUp);
			hit.removeEventListener('pointercancel', onUp);
			gl.deleteTexture(art);
			for (const target of targets) {
				gl.deleteTexture(target.texture);
				gl.deleteFramebuffer(target.buffer);
			}
			gl.deleteBuffer(vertexBuffer);
			gl.deleteBuffer(indexBuffer);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(mesh.program);
			gl.deleteProgram(post.program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div
	bind:this={root}
	class={['sticker-peel', className]}
	style:width="{box}px"
	style:height="{box}px"
	style:z-index={z}
	{style}
	{...rest}
>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	<div
		bind:this={hit}
		class="hit"
		style:width="{hitWidth}px"
		style:height="{hitHeight}px"
		style:cursor
	></div>
</div>

<style>
	.sticker-peel {
		position: absolute;
		top: 0;
		left: 0;
		pointer-events: none;
		will-change: transform;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.hit {
		position: absolute;
		top: 50%;
		left: 50%;
		pointer-events: auto;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-tap-highlight-color: transparent;
		-webkit-touch-callout: none;
	}
</style>
