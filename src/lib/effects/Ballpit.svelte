<script module lang="ts">
	export type BallpitMaterial = 'satin' | 'matte' | 'gloss' | 'frosted' | 'metal';

	const FOV = 50;
	const CAMERA_Z = 20;
	const MAX_ASPECT = 1.5;
	const MAX_SPEED = 16;
	/** Floats per ball in the instance buffer: sphere, colour, contact shade. */
	const STRIDE = 12;
	/** Overlap the position pass leaves alone, so resting balls do not jitter. */
	const SLOP = 0.01;

	const MATERIALS: Record<BallpitMaterial, number[]> = {
		// roughness, metalness, coat, coat roughness, scatter, frost
		satin: [0.42, 0, 0.35, 0.22, 1, 0],
		matte: [0.92, 0, 0, 0.5, 0.5, 0],
		gloss: [0.2, 0, 1, 0.08, 1, 0],
		frosted: [0.55, 0, 0.6, 0.18, 1.5, 1],
		metal: [0.3, 1, 0, 0.2, 0, 0]
	};

	// a camera-facing quad per ball, just big enough to hold its sphere
	const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aSphere;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec4 aShade;
uniform mat4 uProj;
uniform float uCameraZ;
uniform float uPixel;
out vec3 vPoint;
flat out vec3 vCenter;
flat out float vRadius;
flat out vec4 vColor;
flat out vec4 vShade;
void main() {
  vec3 c = vec3(aSphere.xy, aSphere.z - uCameraZ);
  float r = aSphere.w;
  float d = length(c);
  vec3 toCamera = -c / d;
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCamera));
  vec3 up = cross(toCamera, right);
  float reach = r * d / sqrt(max(d * d - r * r, 1e-4)) + uPixel * d * 2.0;
  vec3 p = c + (right * aCorner.x + up * aCorner.y) * reach;
  vPoint = p;
  vCenter = c;
  vRadius = r;
  vColor = aColor;
  vShade = aShade;
  gl_Position = uProj * vec4(p, 1.0);
}`;

	// ray-traces the sphere and lights it with a studio environment, the cursor lamp and a clear coat
	const FRAGMENT = `#version 300 es
precision highp float;
in vec3 vPoint;
flat in vec3 vCenter;
flat in float vRadius;
flat in vec4 vColor;
flat in vec4 vShade;
uniform mat4 uProj;
uniform vec3 uLightPos;
uniform vec3 uLight;
uniform float uExposure;
uniform float uShadow;
uniform vec4 uSurface;
uniform vec2 uExtra;
out vec4 outColor;

const float PI = 3.14159265;

float lobe(vec3 d, vec3 axis, float sharp) {
  return pow(max(dot(d, axis), 0.0), sharp) * (sharp + 1.0) * 0.16;
}

vec3 studio(vec3 d, float rough) {
  float sharp = mix(60.0, 1.2, sqrt(clamp(rough, 0.0, 1.0)));
  vec3 col = mix(vec3(0.085, 0.085, 0.09), vec3(0.38, 0.38, 0.39), smoothstep(-0.7, 0.9, d.y));
  col += vec3(1.0, 0.99, 0.97) * 2.6 * lobe(d, normalize(vec3(-0.42, 0.78, 0.47)), sharp);
  col += vec3(0.97, 0.98, 1.0) * 1.1 * lobe(d, normalize(vec3(0.78, 0.22, 0.58)), sharp * 0.7);
  col += vec3(1.0) * 1.3 * lobe(d, normalize(vec3(0.15, 0.55, -0.82)), sharp * 0.8);
  return col;
}

vec2 envBRDF(float NoV, float rough) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}

float ggx(float NoH, float a) {
  float a2 = a * a;
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}

float smith(float NoV, float NoL, float a) {
  float k = a * 0.5;
  return 0.25 / max((NoV * (1.0 - k) + k) * (NoL * (1.0 - k) + k), 1e-4);
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 rd = normalize(vPoint);
  float b = dot(vCenter, rd);
  float h = length(vCenter - rd * b);
  float r = vRadius;
  float cover = clamp((r - h) / max(fwidth(h), 1e-5) + 0.5, 0.0, 1.0);
  if (cover <= 0.002) discard;
  float hc = min(h, r * 0.9995);
  vec3 pos = rd * (b - sqrt(r * r - hc * hc));
  vec3 n = normalize(pos - vCenter);
  vec4 clip = uProj * vec4(pos, 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);

  vec3 v = -rd;
  vec3 albedo = vColor.rgb;
  bool lamp = vColor.a > 0.5;
  vec3 dn = fwidth(n);
  float rough = sqrt(min(uSurface.x * uSurface.x + dot(dn, dn) * 0.6, 1.0));
  float metal = uSurface.y;
  float coat = uSurface.z;
  float coatRough = sqrt(min(uSurface.w * uSurface.w + dot(dn, dn) * 0.6, 1.0));
  float NoV = clamp(dot(n, v), 1e-4, 1.0);
  vec3 R = reflect(-v, n);

  float occlusion = vShade.w * smoothstep(-0.15, 0.9, dot(n, vShade.xyz));
  float ao = 1.0 - uShadow * occlusion;
  float specAo = 1.0 - uShadow * occlusion * 0.7;

  vec3 L = uLightPos - pos;
  float dist2 = dot(L, L);
  L *= inversesqrt(dist2);
  vec3 radiance = lamp ? vec3(0.0) : uLight / (dist2 + 1.0);
  float NoL = clamp(dot(n, L), 0.0, 1.0);
  vec3 H = normalize(L + v);
  float NoH = clamp(dot(n, H), 0.0, 1.0);
  float VoH = clamp(dot(v, H), 0.0, 1.0);

  vec3 F0 = mix(vec3(0.04), albedo, metal);
  vec2 ab = envBRDF(NoV, rough);
  vec3 kS = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - NoV, 5.0);
  vec3 diffuseColor = albedo * (1.0 - metal);
  vec3 col = diffuseColor * studio(n, 1.0) * 1.15 * (1.0 - kS) * ao + studio(R, rough) * (F0 * ab.x + ab.y) * specAo;
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VoH, 5.0);
  float a = max(rough * rough, 0.06);
  vec3 spec = ggx(NoH, a) * smith(NoV, NoL, a) * F;
  float wrap = clamp((dot(n, L) + 0.3) / 1.3, 0.0, 1.0);
  col += (diffuseColor * (1.0 - F) / PI * wrap + spec * NoL) * radiance;
  float scatter = pow(clamp(dot(v, -normalize(L + n * 0.1)), 0.0, 1.0), 2.0) * 10.0 + 0.04;
  col += scatter * albedo * radiance * 0.03 * uExtra.x;
  float alpha = 1.0;
  if (uExtra.y > 0.5) {
    float rim = pow(1.0 - NoV, 2.5);
    col += albedo * (studio(-R, 1.0) * 0.35 + 0.06) * (1.0 - rim);
    col += radiance * albedo * pow(max(dot(-v, L), 0.0), 3.0) * 0.08;
    alpha = mix(0.5, 0.96, rim);
  }
  if (coat > 0.0) {
    float Fc = 0.04 + 0.96 * pow(1.0 - NoV, 5.0);
    float ca = max(coatRough * coatRough, 0.03);
    vec3 coatEnv = studio(R, coatRough) * Fc;
    float coatSpec = ggx(NoH, ca) * smith(NoV, NoL, ca) * (0.04 + 0.96 * pow(1.0 - VoH, 5.0)) * NoL;
    col = col * (1.0 - Fc * coat) + (coatEnv * specAo + radiance * coatSpec) * coat;
    alpha = mix(alpha, 1.0, Fc * coat);
  }
  if (lamp) col += uLight * 0.0025 * (0.4 + 0.6 * albedo);
  col = pow(aces(col * uExposure), vec3(1.0 / 2.2));
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  outColor = vec4(col * alpha * cover, alpha * cover);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function link(gl: WebGL2RenderingContext) {
		const program = gl.createProgram();
		if (!program) return null;
		for (const [type, source] of [
			[gl.VERTEX_SHADER, VERTEX],
			[gl.FRAGMENT_SHADER, FRAGMENT]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)!.name;
			uniforms[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}

	/** A hex string or a number like 0x19b378, as linear RGB. */
	function toLinear(value: string | number) {
		let hex = typeof value === 'number' ? value : NaN;
		if (typeof value === 'string') {
			let text = value.replace('#', '').trim();
			if (text.length === 3 || text.length === 4)
				text = [...text.slice(0, 3)].map((digit) => digit + digit).join('');
			hex = parseInt(text.slice(0, 6), 16);
		}
		const rgb = Number.isNaN(hex) ? [1, 1, 1] : [hex >> 16, hex >> 8, hex].map((c) => (c & 255) / 255);
		return rgb.map((c) => Math.pow(c, 2.2));
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Number of balls, up to 4000. */
		count?: number;
		/** Handed out in turn; hex strings or numbers such as 0x19b378. */
		colors?: Array<string | number>;
		material?: BallpitMaterial;
		/** Smallest radius; the view is about 18 units tall. */
		minSize?: number;
		maxSize?: number;
		/** Pull to the floor; 0 floats, about 0.5 piles them up. */
		gravity?: number;
		/** Share of speed kept each frame; 1 never slows them down. */
		friction?: number;
		/** Speed kept when hitting the edges, 0 to 1. */
		wallBounce?: number;
		/** Bounciness between balls, 0 to 1. */
		bounce?: number;
		/** Depth of the pit, so balls can sit in front of each other. */
		depth?: number;
		/** Gentle wandering that keeps floating balls moving. */
		drift?: number;
		/** A ball follows the cursor and shoves the others aside. */
		followCursor?: boolean;
		/** Radius of the cursor ball. */
		cursorSize?: number;
		/** Press a ball to pick it up, drag it and throw it. */
		grab?: boolean;
		/** A click on an empty spot blasts the nearby balls away with a flash. */
		clickEffect?: 'burst' | 'none';
		/** Hex colour of the light that follows the cursor. */
		lightColor?: string;
		lightIntensity?: number;
		exposure?: number;
		/** Soft shadows where balls touch each other and the floor, 0 to 1. */
		shadows?: number;
		/** Pour in from the top on mount, or burst out of the centre when gravity is near 0. */
		intro?: boolean;
		/** Highest device pixel ratio, capped at 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		count = 200,
		colors = ['#19b378', '#3dca8f', '#a3eccb'],
		material = 'satin',
		minSize = 0.5,
		maxSize = 1,
		gravity = 0.5,
		friction = 0.9975,
		wallBounce = 0.95,
		bounce = 0.85,
		depth = 2,
		drift = 0,
		followCursor = true,
		cursorSize = 1,
		grab = true,
		clickEffect = 'burst',
		lightColor = '#ffffff',
		lightIntensity = 1,
		exposure = 1,
		shadows = 0.6,
		intro = true,
		dpr,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let wake = () => {};

	const config = $derived({
		count: Math.round(clamp(count, 1, 4000)),
		colors: Array.isArray(colors) && colors.length ? colors : ['#19b378'],
		surface: MATERIALS[material] ?? MATERIALS.satin,
		minSize: Math.max(0.05, Math.min(minSize, maxSize)),
		maxSize: Math.max(0.05, Math.max(minSize, maxSize)),
		gravity,
		friction: clamp(friction, 0.5, 1),
		wallBounce: clamp(wallBounce, 0, 1),
		bounce: clamp(bounce, 0, 1),
		depth: Math.max(0, depth),
		drift: Math.max(0, drift),
		followCursor,
		cursorSize: Math.max(0, cursorSize),
		grab,
		clickEffect,
		lightColor,
		// accepts the old three.js scale too, where 200 was the default
		lightIntensity: lightIntensity > 20 ? lightIntensity / 200 : Math.max(0, lightIntensity),
		exposure: Math.max(0, exposure),
		shadows: clamp(shadows, 0, 1),
		intro,
		dpr
	});
	type Config = typeof config;

	function start() {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', { antialias: false, stencil: false });
		const shader = gl && link(gl);
		if (!gl || !shader) return; // no WebGL2: leave the box empty
		canvas.setAttribute('aria-hidden', 'true');
		container.append(canvas);
		const u = shader.uniforms;

		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { width: 1, height: 1, halfW: 9, halfH: 9, fit: 1, tan: 1 };
		const projection = new Float32Array(16);

		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const quad = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, quad);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		const instances = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, instances);
		for (let k = 0; k < 3; k++) {
			gl.enableVertexAttribArray(1 + k);
			gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, STRIDE * 4, k * 16);
			gl.vertexAttribDivisor(1 + k, 1);
		}
		gl.bindVertexArray(null);

		// the balls live in parallel arrays: position, velocity, radius, inverse mass, ...
		let capacity = 0;
		let n = 0;
		let [px, py, pz, vx, vy, vz] = Array.from({ length: 6 }, () => new Float32Array(0));
		let [rad, inv, size, phase, tone, entered] = Array.from({ length: 6 }, () => new Float32Array(0));
		/** Per ball: summed direction to its neighbours and how crowded it is, for the shading. */
		let occ = new Float32Array(0);
		/** Last drawn position per ball, to tell when everything has come to rest. */
		let still = new Float32Array(0);
		let cellOf = new Int32Array(0);
		let sorted = new Int32Array(0);
		/** Draw order, back to front; index n is the cursor ball. */
		let order = new Int32Array(1);
		let data = new Float32Array(STRIDE);
		let table = new Int32Array(2);
		let starts = new Int32Array(2);
		let palette: number[][] = [];
		let paletteKey = '';
		let sizesKey = '';

		const allocate = (total: number) => {
			const grow = (old: Float32Array, width = 1) => {
				const next = new Float32Array(total * width);
				next.set(old.subarray(0, Math.min(old.length, next.length)));
				return next;
			};
			[px, py, pz, vx, vy, vz] = [px, py, pz, vx, vy, vz].map((array) => grow(array));
			[rad, inv, size, phase, tone, entered] = [rad, inv, size, phase, tone, entered].map((array) =>
				grow(array)
			);
			occ = grow(occ, 4);
			still = grow(still, 3);
			cellOf = new Int32Array(total);
			sorted = new Int32Array(total);
			order = new Int32Array(total + 1);
			data = new Float32Array((total + 1) * STRIDE);
			capacity = total;
			gl.bindBuffer(gl.ARRAY_BUFFER, instances);
			gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
		};

		const pointer = { inside: false, down: false, downX: 0, downY: 0, downAt: 0, moved: false };
		// the cursor ball always sits on the z = 0 plane
		const cursor = { x: 0, y: 0, r: 0, tx: 0, ty: 0, vx: 0, vy: 0 };
		const light = { x: 0, y: 5, z: 6, flash: 0 };
		const held = { index: -1, ox: 0, oy: 0, tx: 0, ty: 0, vx: 0, vy: 0 };
		let elapsed = 0;
		let glide = 0;
		let frame = 0;
		let last = 0;
		let visible = true;
		let quiet = 0;

		const radiusOf = (i: number, c: Config) => (c.minSize + size[i] * (c.maxSize - c.minSize)) * view.fit;

		const spawn = (i: number, c: Config, intro: boolean) => {
			const r = rad[i];
			const zr = Math.max(c.depth - r, 0);
			const spread = (half: number) => (Math.random() * 2 - 1) * Math.max(half - r, 0.01);
			entered[i] = 1;
			if (intro && c.gravity > 0.05) {
				// pour in from above the top edge
				px[i] = spread(view.halfW);
				py[i] = view.halfH + r + Math.random() * view.halfH * 2.2;
				pz[i] = (Math.random() * 2 - 1) * zr;
				vx[i] = (Math.random() - 0.5) * 2;
				vy[i] = -(4 + Math.random() * 5);
				vz[i] = 0;
				entered[i] = 0;
			} else if (intro) {
				// burst out of the centre towards a random spot
				const [tx, ty, tz] = [spread(view.halfW), spread(view.halfH), (Math.random() * 2 - 1) * zr];
				px[i] = (Math.random() * 2 - 1) * 0.6;
				py[i] = (Math.random() * 2 - 1) * 0.6;
				pz[i] = (Math.random() * 2 - 1) * Math.min(zr, 0.3);
				vx[i] = (tx - px[i]) * 2.2;
				vy[i] = (ty - py[i]) * 2.2;
				vz[i] = (tz - pz[i]) * 2.2;
				glide = 1;
			} else {
				px[i] = spread(view.halfW);
				py[i] = spread(view.halfH);
				pz[i] = (Math.random() * 2 - 1) * zr;
				vx[i] = vy[i] = vz[i] = 0;
			}
		};

		const sync = (c: Config, first: boolean) => {
			if (c.count !== n) {
				if (c.count > capacity) allocate(Math.max(c.count, Math.ceil(capacity * 1.5)));
				const from = n;
				n = c.count;
				for (let i = from; i < n; i++) {
					size[i] = Math.random();
					tone[i] = i;
					phase[i] = Math.random() * Math.PI * 2;
					rad[i] = radiusOf(i, c);
					inv[i] = 1 / rad[i] ** 3;
					spawn(i, c, (first ? c.intro : true) && !reduce);
				}
				for (let i = 0; i <= n; i++) order[i] = i;
			}
			const key = `${c.minSize}:${c.maxSize}:${view.fit}`;
			if (key !== sizesKey) {
				sizesKey = key;
				for (let i = 0; i < n; i++) {
					rad[i] = radiusOf(i, c);
					inv[i] = 1 / rad[i] ** 3;
				}
			}
			if (c.colors.join('|') !== paletteKey) {
				palette = c.colors.map(toLinear);
				paletteKey = c.colors.join('|');
			}
		};

		// contacts found this step, solved as impulses (sequential impulse solver)
		let contactLimit = 0;
		let contactCount = 0;
		/** Ball pairs; the second is -1 for the cursor ball and -2 for a wall. */
		let pairs = new Int32Array(0);
		let normals = new Float32Array(0);
		let targets = new Float64Array(0);
		let impulses = new Float32Array(0);

		// a uniform grid sorted by cell so each ball only checks its neighbours
		const grid = { scale: 1, x0: 0, y0: 0, z0: 0, nx: 1, ny: 1, nz: 1 };
		const buildGrid = (cell: number, c: Config) => {
			const deep = Math.max(c.depth, c.maxSize);
			grid.scale = 1 / cell;
			grid.x0 = -view.halfW - cell;
			grid.y0 = -view.halfH - cell;
			grid.z0 = -deep - cell;
			grid.nx = Math.max(1, Math.ceil((view.halfW * 2 + cell * 2) * grid.scale) + 1);
			grid.ny = Math.max(1, Math.ceil((view.halfH * 2 + cell * 2) * grid.scale) + 1);
			grid.nz = Math.max(1, Math.ceil((deep * 2 + cell * 2) * grid.scale) + 1);
			const cells = grid.nx * grid.ny * grid.nz;
			if (table.length < cells + 1) {
				table = new Int32Array(cells + 1);
				starts = new Int32Array(cells + 1);
			}
			table.fill(0, 0, cells + 1);
			for (let i = 0; i < n; i++) {
				const cx = clamp(Math.floor((px[i] - grid.x0) * grid.scale), 0, grid.nx - 1);
				const cy = clamp(Math.floor((py[i] - grid.y0) * grid.scale), 0, grid.ny - 1);
				const cz = clamp(Math.floor((pz[i] - grid.z0) * grid.scale), 0, grid.nz - 1);
				cellOf[i] = (cz * grid.ny + cy) * grid.nx + cx;
				table[cellOf[i] + 1]++;
			}
			for (let cell = 1; cell <= cells; cell++) table[cell] += table[cell - 1];
			starts.set(table.subarray(0, cells + 1));
			for (let i = 0; i < n; i++) sorted[starts[cellOf[i]]++] = i;
		};

		const addContact = (i: number, j: number, nx: number, ny: number, nz: number, gap: number, approach: number, restitution: number, dt: number) => {
			const k = contactCount++;
			pairs[k * 2] = i;
			pairs[k * 2 + 1] = j;
			normals.set([nx, ny, nz], k * 3);
			// close the gap this step, or bounce back off a fast hit
			targets[k] = gap > 0 ? -gap / dt : approach < -1.5 ? -restitution * approach : 0;
			impulses[k] = 0;
		};

		const addWall = (i: number, gap: number, nx: number, ny: number, nz: number, c: Config, margin: number, dt: number) => {
			if (gap >= margin || contactCount >= contactLimit) return;
			addContact(i, -2, nx, ny, nz, gap, vx[i] * nx + vy[i] * ny + vz[i] * nz, c.wallBounce, dt);
		};

		const findContacts = (c: Config, dt: number, shade: boolean, margin: number) => {
			const { nx: gx, ny: gy, nz: gz } = grid;
			contactCount = 0;
			for (let i = 0; i < n; i++) {
				const cell = cellOf[i];
				const cx = cell % gx;
				const cy = Math.floor(cell / gx) % gy;
				const cz = Math.floor(cell / (gx * gy));
				const [xi, yi, zi, ri] = [px[i], py[i], pz[i], rad[i]];
				const left = cx > 0 ? cx - 1 : cx;
				const right = cx < gx - 1 ? cx + 2 : cx + 1;
				for (let dz = cz > 0 ? -1 : 0; dz <= (cz < gz - 1 ? 1 : 0); dz++) {
					for (let dy = cy > 0 ? -1 : 0; dy <= (cy < gy - 1 ? 1 : 0); dy++) {
						const row = ((cz + dz) * gy + cy + dy) * gx;
						for (let k = table[row + left], end = table[row + right]; k < end; k++) {
							const j = sorted[k];
							if (j <= i) continue;
							const ddx = px[j] - xi;
							const ddy = py[j] - yi;
							const ddz = pz[j] - zi;
							const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
							const sum = ri + rad[j];
							const reach = Math.max(sum + margin, shade ? sum * 1.4 : 0);
							if (d2 >= reach * reach || d2 < 1e-12) continue;
							const d = Math.sqrt(d2);
							const [nx, ny, nz] = [ddx / d, ddy / d, ddz / d];
							if (shade) {
								// near neighbours darken the side of each ball that faces them
								const w = clamp(1 - (d - sum) / (sum * 0.4), 0, 1);
								occ[i * 4] += nx * w;
								occ[i * 4 + 1] += ny * w;
								occ[i * 4 + 2] += nz * w;
								occ[i * 4 + 3] += w;
								occ[j * 4] -= nx * w;
								occ[j * 4 + 1] -= ny * w;
								occ[j * 4 + 2] -= nz * w;
								occ[j * 4 + 3] += w;
							}
							if (d >= sum + margin || contactCount >= contactLimit) continue;
							const approach = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny + (vz[j] - vz[i]) * nz;
							addContact(i, j, nx, ny, nz, d - sum, approach, c.bounce, dt);
						}
					}
				}
				if (i !== held.index) {
					const zr = Math.max(c.depth - ri, 0);
					addWall(i, xi + view.halfW - ri, 1, 0, 0, c, margin, dt);
					addWall(i, view.halfW - ri - xi, -1, 0, 0, c, margin, dt);
					addWall(i, yi + view.halfH - ri, 0, 1, 0, c, margin, dt);
					// balls pouring in pass through the ceiling until they are inside
					if (entered[i]) addWall(i, view.halfH - ri - yi, 0, -1, 0, c, margin, dt);
					addWall(i, zi + zr, 0, 0, 1, c, margin, dt);
					addWall(i, zr - zi, 0, 0, -1, c, margin, dt);
				}
				if (cursor.r > 0.01 && i !== held.index && contactCount < contactLimit) {
					const [ddx, ddy, ddz] = [xi - cursor.x, yi - cursor.y, zi];
					const sum = ri + cursor.r;
					const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
					if (d2 < (sum + margin) ** 2 && d2 > 1e-12) {
						const d = Math.sqrt(d2);
						const [nx, ny, nz] = [ddx / d, ddy / d, ddz / d];
						const approach = (vx[i] - cursor.vx) * nx + (vy[i] - cursor.vy) * ny + vz[i] * nz;
						addContact(i, -1, nx, ny, nz, d - sum, approach, c.bounce, dt);
					}
				}
			}
		};

		const solveVelocities = () => {
			const iterations = n > 800 ? 5 : 8;
			for (let iteration = 0; iteration < iterations; iteration++) {
				for (let k = 0; k < contactCount; k++) {
					const i = pairs[k * 2];
					const j = pairs[k * 2 + 1];
					const [nx, ny, nz] = [normals[k * 3], normals[k * 3 + 1], normals[k * 3 + 2]];
					const before = impulses[k];
					if (j < 0) {
						// the cursor and the walls do not move, so the ball takes it all
						const vn =
							j === -1
								? (vx[i] - cursor.vx) * nx + (vy[i] - cursor.vy) * ny + vz[i] * nz
								: vx[i] * nx + vy[i] * ny + vz[i] * nz;
						const after = Math.max(before + targets[k] - vn, 0);
						impulses[k] = after;
						vx[i] += (after - before) * nx;
						vy[i] += (after - before) * ny;
						vz[i] += (after - before) * nz;
						continue;
					}
					const wi = i === held.index ? 0 : inv[i];
					const wj = j === held.index ? 0 : inv[j];
					if (wi + wj <= 0) continue;
					const vn = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny + (vz[j] - vz[i]) * nz;
					const after = Math.max(before + (targets[k] - vn) / (wi + wj), 0);
					const change = after - before;
					impulses[k] = after;
					vx[i] -= change * wi * nx;
					vy[i] -= change * wi * ny;
					vz[i] -= change * wi * nz;
					vx[j] += change * wj * nx;
					vy[j] += change * wj * ny;
					vz[j] += change * wj * nz;
				}
			}
		};

		// push apart what still overlaps after the velocity pass
		const correctPositions = () => {
			for (let pass = 0; pass < 2; pass++) {
				for (let k = 0; k < contactCount; k++) {
					const i = pairs[k * 2];
					const j = pairs[k * 2 + 1];
					if (j === -2) continue;
					const toCursor = j === -1;
					const ddx = toCursor ? px[i] - cursor.x : px[j] - px[i];
					const ddy = toCursor ? py[i] - cursor.y : py[j] - py[i];
					const ddz = toCursor ? pz[i] : pz[j] - pz[i];
					const d = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
					const overlap = rad[i] + (toCursor ? cursor.r : rad[j]) - d - SLOP;
					if (overlap <= 0 || d < 1e-6) continue;
					if (toCursor) {
						const f = (overlap * 0.5) / d;
						px[i] += ddx * f;
						py[i] += ddy * f;
						pz[i] += ddz * f;
						continue;
					}
					const wi = i === held.index ? 0 : inv[i];
					const wj = j === held.index ? 0 : inv[j];
					if (wi + wj <= 0) continue;
					const f = (overlap * 0.3) / (d * (wi + wj));
					px[i] -= ddx * f * wi;
					py[i] -= ddy * f * wi;
					pz[i] -= ddz * f * wi;
					px[j] += ddx * f * wj;
					py[j] += ddy * f * wj;
					pz[j] += ddz * f * wj;
				}
			}
		};

		const keepInside = (c: Config) => {
			const e = c.wallBounce;
			// bounce off fast, settle when slow
			const reflect = (v: number) => (Math.abs(v) > 1.5 ? -v * e : 0);
			for (let i = 0; i < n; i++) {
				const r = rad[i];
				const zr = Math.max(c.depth - r, 0);
				if (px[i] < -view.halfW + r) {
					px[i] = -view.halfW + r;
					if (vx[i] < 0) vx[i] = reflect(vx[i]);
				} else if (px[i] > view.halfW - r) {
					px[i] = view.halfW - r;
					if (vx[i] > 0) vx[i] = reflect(vx[i]);
				}
				if (py[i] < -view.halfH + r) {
					py[i] = -view.halfH + r;
					if (vy[i] < 0) vy[i] = reflect(vy[i]);
					vx[i] *= 0.995;
					vz[i] *= 0.995;
				} else if (entered[i] && py[i] > view.halfH - r) {
					py[i] = view.halfH - r;
					if (vy[i] > 0) vy[i] = reflect(vy[i]);
				}
				if (!entered[i] && py[i] < view.halfH - r) entered[i] = 1;
				if (pz[i] < -zr) {
					pz[i] = -zr;
					if (vz[i] < 0) vz[i] = reflect(vz[i]);
				} else if (pz[i] > zr) {
					pz[i] = zr;
					if (vz[i] > 0) vz[i] = reflect(vz[i]);
				}
			}
		};

		const step = (c: Config, dt: number, shade: boolean) => {
			const g = c.gravity * 45;
			const damp = Math.pow(c.friction, dt * 60) * (glide > 0 ? Math.exp(-2.2 * dt) : 1);
			const wander = reduce ? 0 : c.drift * 2.2;
			const biggest = c.maxSize * view.fit;
			if (contactLimit < n * 12) {
				contactLimit = n * 12;
				pairs = new Int32Array(contactLimit * 2);
				normals = new Float32Array(contactLimit * 3);
				targets = new Float64Array(contactLimit);
				impulses = new Float32Array(contactLimit);
			}
			for (let i = 0; i < n; i++) {
				if (i === held.index) {
					// a held ball chases the pointer
					const f = 1 - Math.exp(-dt / 0.02);
					vx[i] = ((held.tx - px[i]) * f) / dt;
					vy[i] = ((held.ty - py[i]) * f) / dt;
					vz[i] = 0;
					continue;
				}
				vy[i] -= g * dt;
				if (wander) {
					vx[i] += Math.sin(elapsed * 0.63 + phase[i]) * wander * dt;
					vy[i] += Math.cos(elapsed * 0.47 + phase[i] * 1.7) * wander * dt;
					vz[i] += Math.sin(elapsed * 0.41 + phase[i] * 2.3) * wander * dt * 0.5;
				}
				vx[i] *= damp;
				vy[i] *= damp;
				vz[i] *= damp;
				const speed = Math.hypot(vx[i], vy[i], vz[i]);
				if (speed > MAX_SPEED) {
					vx[i] *= MAX_SPEED / speed;
					vy[i] *= MAX_SPEED / speed;
					vz[i] *= MAX_SPEED / speed;
				}
			}
			buildGrid(biggest * (shade ? 2.8 : 2.3), c);
			if (shade) occ.fill(0, 0, n * 4);
			findContacts(c, dt, shade, biggest * 0.3);
			solveVelocities();
			for (let i = 0; i < n; i++) {
				px[i] += vx[i] * dt;
				py[i] += vy[i] * dt;
				pz[i] += vz[i] * dt;
			}
			correctPositions();
			keepInside(c);
			if (shade) {
				// and the floor shades the balls resting on it
				for (let i = 0; i < n; i++) {
					const gap = py[i] - rad[i] + view.halfH;
					const reach = rad[i] * 0.5;
					if (gap >= reach) continue;
					const w = 1 - Math.max(gap, 0) / reach;
					occ[i * 4 + 1] -= w;
					occ[i * 4 + 3] += w;
				}
			}
			if (held.index >= 0) {
				const f = 1 - Math.exp(-dt / 0.05);
				held.vx += (vx[held.index] - held.vx) * f;
				held.vy += (vy[held.index] - held.vy) * f;
			}
		};

		// a ray from the camera through a point on screen, in view space
		const rayTo = (clientX: number, clientY: number) => {
			const rect = container.getBoundingClientRect();
			const nx = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
			const ny = 1 - ((clientY - rect.top) / Math.max(rect.height, 1)) * 2;
			return [nx * view.tan * (view.width / view.height), ny * view.tan, -1];
		};
		const onPlane = (ray: number[], z: number) => {
			const t = (z - CAMERA_Z) / ray[2];
			return [ray[0] * t, ray[1] * t];
		};
		const pick = (ray: number[]) => {
			const len = Math.hypot(ray[0], ray[1], ray[2]);
			const [dx, dy, dz] = ray.map((value) => value / len);
			let best = -1;
			let bestT = Infinity;
			for (let i = 0; i < n; i++) {
				const [ox, oy, oz] = [-px[i], -py[i], CAMERA_Z - pz[i]];
				const b = ox * dx + oy * dy + oz * dz;
				const disc = b * b - (ox * ox + oy * oy + oz * oz - (rad[i] * 1.15) ** 2);
				if (disc < 0) continue;
				const t = -b - Math.sqrt(disc);
				if (t > 0 && t < bestT) [bestT, best] = [t, i];
			}
			return best;
		};

		const burst = (x: number, y: number) => {
			const reach = view.halfH * 0.7;
			for (let i = 0; i < n; i++) {
				const [dx, dy, dz] = [px[i] - x, py[i] - y, pz[i]];
				const d = Math.hypot(dx, dy, dz);
				if (d >= reach || d < 1e-4) continue;
				const f = Math.pow(1 - d / reach, 2) * 26 * (1 + 0.6 / (rad[i] + 0.4));
				vx[i] += (dx / d) * f;
				vy[i] += (dy / d) * f + f * 0.25;
				vz[i] += (dz / d) * f * 0.5;
			}
			Object.assign(light, { x, y, z: Math.max(config.depth, 1) + 1.5, flash: 1 });
		};

		const draw = () => {
			const c = config;
			// insertion sort keeps the nearly sorted order cheap; back to front for the blending
			const depthOf = (i: number) => (i === n ? 0 : pz[i]);
			for (let a = 1; a <= n; a++) {
				const item = order[a];
				const z = depthOf(item);
				let b = a - 1;
				for (; b >= 0 && depthOf(order[b]) > z; b--) order[b + 1] = order[b];
				order[b + 1] = item;
			}
			let drawn = 0;
			for (let k = 0; k <= n; k++) {
				const i = order[k];
				const o = drawn * STRIDE;
				if (i === n) {
					if (cursor.r < 0.01 || !c.followCursor) continue;
					data.set([cursor.x, cursor.y, 0, cursor.r, ...(palette[0] ?? [1, 1, 1]), 1, 0, 0, 0, 0], o);
				} else {
					const len = Math.hypot(occ[i * 4], occ[i * 4 + 1], occ[i * 4 + 2]) || 1;
					data.set([px[i], py[i], pz[i], rad[i], ...palette[tone[i] % palette.length], 0], o);
					data.set([occ[i * 4] / len, occ[i * 4 + 1] / len, occ[i * 4 + 2] / len], o + 8);
					data[o + 11] = Math.min(occ[i * 4 + 3] * 0.55, 1);
				}
				drawn++;
			}
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clearDepth(1);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			if (!drawn) return;
			gl.enable(gl.DEPTH_TEST);
			gl.depthFunc(gl.LEQUAL);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.useProgram(shader.program);
			gl.uniformMatrix4fv(u.uProj, false, projection);
			gl.uniform1f(u.uCameraZ, CAMERA_Z);
			gl.uniform1f(u.uPixel, (2 * view.tan) / canvas.height);
			const power = c.lightIntensity * 60 * (1 + light.flash * 3);
			gl.uniform3fv(u.uLight, toLinear(c.lightColor).map((channel) => channel * power));
			gl.uniform3f(u.uLightPos, light.x, light.y, light.z - CAMERA_Z);
			gl.uniform1f(u.uExposure, c.exposure);
			gl.uniform1f(u.uShadow, c.shadows);
			gl.uniform4fv(u.uSurface, c.surface.slice(0, 4));
			gl.uniform2fv(u.uExtra, c.surface.slice(4));
			gl.bindBuffer(gl.ARRAY_BUFFER, instances);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, drawn * STRIDE);
			gl.bindVertexArray(vao);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drawn);
			gl.bindVertexArray(null);
		};

		let sizedDpr = config.dpr;
		const resize = () => {
			const c = config;
			sizedDpr = c.dpr;
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			const ratio = Math.min(c.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * ratio));
			canvas.height = Math.max(1, Math.round(view.height * ratio));
			// wide boxes narrow the field of view, so the balls keep their size
			const aspect = view.width / view.height;
			const base = Math.tan((FOV * Math.PI) / 360);
			view.tan = aspect > MAX_ASPECT ? (base * MAX_ASPECT) / aspect : base;
			view.halfH = view.tan * CAMERA_Z;
			view.halfW = view.halfH * aspect;
			view.fit = clamp(
				Math.sqrt((view.halfW * view.halfH) / (base * base * CAMERA_Z * CAMERA_Z * MAX_ASPECT)),
				0.4,
				1
			);
			const [near, far] = [1, 80];
			projection.fill(0);
			projection[0] = 1 / view.tan / aspect;
			projection[5] = 1 / view.tan;
			projection[10] = (far + near) / (near - far);
			projection[11] = -1;
			projection[14] = (2 * far * near) / (near - far);
			if (!n) sync(c, true);
			draw();
		};

		const tick = (now: number) => {
			frame = 0;
			if (!visible || document.hidden) return;
			const c = config;
			if (c.dpr !== sizedDpr) resize();
			const dt = last ? clamp((now - last) / 1000, 0, 1 / 20) : 1 / 60;
			last = now;
			elapsed += dt;
			glide = Math.max(0, glide - dt);
			sync(c, false);

			const goalR = c.followCursor && pointer.inside && held.index < 0 ? c.cursorSize * view.fit : 0;
			cursor.r += (goalR - cursor.r) * (1 - Math.exp(-dt / 0.12));
			const follow = 1 - Math.exp(-dt / 0.06);
			const [fromX, fromY] = [cursor.x, cursor.y];
			cursor.x += (cursor.tx - cursor.x) * follow;
			cursor.y += (cursor.ty - cursor.y) * follow;
			cursor.vx = clamp((cursor.x - fromX) / Math.max(dt, 1e-3), -MAX_SPEED, MAX_SPEED);
			cursor.vy = clamp((cursor.y - fromY) / Math.max(dt, 1e-3), -MAX_SPEED, MAX_SPEED);

			// the lamp follows the cursor, hangs over a burst, then drifts back to rest
			const [lx, ly, lz] = pointer.inside
				? [cursor.x, cursor.y, c.followCursor ? 0 : 1.5]
				: light.flash > 0.05
					? [light.x, light.y, light.z]
					: [0, view.halfH * 0.75, c.depth + 4];
			const lf = 1 - Math.exp(-dt / 0.08);
			light.x += (lx - light.x) * lf;
			light.y += (ly - light.y) * lf;
			light.z += (lz - light.z) * lf;
			light.flash *= Math.exp(-dt / 0.3);

			if (dt > 1e-4) {
				const steps = Math.min(6, Math.max(1, Math.ceil(dt * 180)));
				for (let k = 0; k < steps; k++) step(c, dt / steps, k === steps - 1);
			}
			draw();

			let moved = 0;
			for (let i = 0; i < n; i++) {
				const k = i * 3;
				moved = Math.max(
					moved,
					Math.abs(px[i] - still[k]) + Math.abs(py[i] - still[k + 1]) + Math.abs(pz[i] - still[k + 2])
				);
				still.set([px[i], py[i], pz[i]], k);
			}
			const busy =
				moved / Math.max(dt, 1e-3) > 0.6 ||
				pointer.inside ||
				held.index >= 0 ||
				light.flash > 0.01 ||
				glide > 0 ||
				cursor.r > 0.01 ||
				(c.drift > 0 && !reduce);
			// sleep once everything has been still for a moment
			quiet = busy ? 0 : quiet + dt;
			if (quiet < 0.8) frame = requestAnimationFrame(tick);
		};

		wake = () => {
			quiet = 0;
			if (frame || !visible || document.hidden) return;
			last = 0;
			frame = requestAnimationFrame(tick);
		};

		// listen on the window so content laid over the background does not block the cursor
		const inside = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
		};
		const aim = (event: PointerEvent) => {
			const ray = rayTo(event.clientX, event.clientY);
			[cursor.tx, cursor.ty] = onPlane(ray, 0);
			if (held.index >= 0) {
				const [hx, hy] = onPlane(ray, pz[held.index]);
				held.tx = hx - held.ox;
				held.ty = hy - held.oy;
			}
			return ray;
		};
		const onMove = (event: PointerEvent) => {
			const was = pointer.inside;
			pointer.inside = inside(event) || held.index >= 0;
			if (pointer.inside) {
				aim(event);
				if (!was) [cursor.x, cursor.y] = [cursor.tx, cursor.ty];
				if (
					pointer.down &&
					Math.hypot(event.clientX - pointer.downX, event.clientY - pointer.downY) > 6
				)
					pointer.moved = true;
			}
			if (pointer.inside || was) wake();
		};
		const onDown = (event: PointerEvent) => {
			const control = event.target instanceof Element && event.target.closest('a, button, input, textarea, select, label, [role="button"]');
			if (event.button !== 0 || !inside(event) || control) return;
			Object.assign(pointer, {
				down: true,
				moved: false,
				downX: event.clientX,
				downY: event.clientY,
				downAt: performance.now()
			});
			const ray = aim(event);
			const i = config.grab ? pick(ray) : -1;
			if (i >= 0) {
				const [hx, hy] = onPlane(ray, pz[i]);
				Object.assign(held, { index: i, ox: hx - px[i], oy: hy - py[i], tx: px[i], ty: py[i], vx: 0, vy: 0 });
				if (event.pointerType === 'mouse') event.preventDefault(); // no text selection while dragging
			}
			wake();
		};
		const release = (event: PointerEvent | null) => {
			if (held.index >= 0) {
				// throw it, at a sane speed
				const i = held.index;
				const f = Math.min(1, 22 / (Math.hypot(held.vx, held.vy) || 1));
				vx[i] = held.vx * f;
				vy[i] = held.vy * f;
				entered[i] = 1;
				held.index = -1;
			} else if (
				event &&
				pointer.down &&
				!pointer.moved &&
				performance.now() - pointer.downAt < 400 &&
				config.clickEffect === 'burst' &&
				!reduce &&
				inside(event)
			) {
				burst(...(onPlane(rayTo(event.clientX, event.clientY), 0) as [number, number]));
			}
			pointer.down = false;
			wake();
		};
		const onUp = (event: PointerEvent) => release(event);
		const onCancel = () => release(null);
		const onLeave = () => {
			pointer.inside = held.index >= 0;
			wake();
		};

		const resizer = new ResizeObserver(() => {
			resize();
			wake();
		});
		resizer.observe(container);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			wake();
		});
		watcher.observe(container);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown);
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('pointercancel', onCancel, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', wake);
		resize();
		wake();

		return () => {
			cancelAnimationFrame(frame);
			resizer.disconnect();
			watcher.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onCancel);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', wake);
			wake = () => {};
			gl.deleteBuffer(quad);
			gl.deleteBuffer(instances);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(shader.program);
			canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	}

	$effect(() => untrack(start));

	$effect(() => {
		void config;
		wake();
	});
</script>

<div bind:this={container} class={['ballpit', className]} {style}></div>

<style>
	.ballpit {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.ballpit :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
