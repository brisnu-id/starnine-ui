<script module lang="ts">
	export interface InfiniteMenuItem {
		image: string;
		title?: string;
		description?: string;
		link?: string;
	}

	type Vec3 = number[];
	type Quat = number[];

	const VERTEX = `#version 300 es
in vec2 aCorner;
in vec4 aTile;
uniform vec4 uOrientation;
uniform mat4 uProjection;
uniform float uCamera;
uniform float uRadius;
uniform float uTileRadius;
uniform vec4 uSpin;
uniform float uStretch;
uniform float uShift;
out vec2 vUv;
out float vFront;
flat out float vItem;

vec3 rotate(vec4 q, vec3 v) {
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

void main() {
  vec3 center = normalize(rotate(uOrientation, aTile.xyz));
  vec3 reference = abs(center.y) > 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  vec3 tangent = normalize(cross(reference, center));
  vec3 bitangent = cross(center, tangent);
  float front = max(center.z, 0.0);
  vec3 offset = (tangent * aCorner.x + bitangent * aCorner.y) * uTileRadius * mix(0.5, 1.0, front);
  // tiles stretch along the direction they are sweeping in
  vec3 motion = cross(uSpin.xyz, center);
  float sweep = length(motion);
  if (sweep > 0.0001) {
    vec3 direction = motion / sweep;
    float amount = min(0.9, uSpin.w * uStretch * 0.12) * sweep;
    offset += direction * dot(offset, direction) * amount;
  }
  vec3 world = normalize(center * uRadius + offset) * uRadius * (1.0 + 0.003 * center.z);
  gl_Position = uProjection * vec4(world.xy, world.z - uCamera, 1.0);
  gl_Position.y += uShift * gl_Position.w;
  vUv = aCorner;
  vFront = center.z;
  vItem = aTile.w;
}`;

	const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uAtlas;
uniform float uCells;
uniform float uInset;
uniform float uRoundness;
uniform float uGrayscale;
uniform float uDim;
uniform float uReveal;
uniform vec3 uPlaceholder;
uniform vec3 uTone;
in vec2 vUv;
in float vFront;
flat in float vItem;
out vec4 outColor;

void main() {
  // rounded-rectangle signed distance, antialiased by its screen-space derivative
  float corner = clamp(uRoundness, 0.0, 1.0);
  vec2 q = abs(vUv) - (1.0 - corner);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
  float aa = max(fwidth(d), 0.0001);
  float mask = 1.0 - smoothstep(-aa, aa, d);
  float alpha = mask * smoothstep(0.02, 0.4, vFront) * uReveal;
  if (alpha < 0.002) discard;
  // flat varying plus rounding: an interpolated index just below a cell boundary would sample the wrong cell
  float item = floor(vItem + 0.5);
  vec2 cell = vec2(mod(item, uCells), floor(item / uCells));
  vec2 local = vec2(vUv.x, -vUv.y) * 0.5 + 0.5;
  vec4 sampled = texture(uAtlas, (cell + uInset + local * (1.0 - 2.0 * uInset)) / uCells);
  vec3 color = mix(uPlaceholder, sampled.rgb, sampled.a);
  // only the tile facing the viewer keeps its colour and brightness
  float focus = smoothstep(0.93, 0.997, vFront);
  float gray = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(color, vec3(gray), uGrayscale * (1.0 - focus));
  color = mix(color, uTone, uDim * (1.0 - focus));
  outColor = vec4(color * alpha, alpha);
}`;

	const UNIFORMS = [
		'uOrientation',
		'uProjection',
		'uCamera',
		'uRadius',
		'uTileRadius',
		'uSpin',
		'uStretch',
		'uShift',
		'uAtlas',
		'uCells',
		'uInset',
		'uRoundness',
		'uGrayscale',
		'uDim',
		'uReveal',
		'uPlaceholder',
		'uTone'
	];

	/** Subdivisions along each side of a tile, so it can bend over the sphere. */
	const GRID = 12;
	const RADIUS = 2;
	const FOV = (30 * Math.PI) / 180;
	const FRONT: Vec3 = [0, 0, 1];
	const ARROWS: Record<string, [number, number]> = {
		ArrowRight: [1, 0],
		ArrowLeft: [-1, 0],
		ArrowUp: [0, 1],
		ArrowDown: [0, -1]
	};

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
	const cross = (a: Vec3, b: Vec3): Vec3 => [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0]
	];
	const normalize = (v: Vec3): Vec3 => {
		const length = Math.hypot(v[0], v[1], v[2]) || 1;
		return [v[0] / length, v[1] / length, v[2] / length];
	};
	const quatMultiply = (a: Quat, b: Quat): Quat => [
		a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
		a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
		a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
		a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
	];
	const quatAxisAngle = (axis: Vec3, angle: number): Quat => {
		const s = Math.sin(angle / 2);
		return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
	};
	const quatNormalize = (q: Quat): Quat => {
		const length = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
		return [q[0] / length, q[1] / length, q[2] / length, q[3] / length];
	};
	const rotate = (q: Quat, v: Vec3): Vec3 => {
		const t = cross(q, v).map((value) => value * 2);
		const u = cross(q, t);
		return [v[0] + q[3] * t[0] + u[0], v[1] + q[3] * t[1] + u[1], v[2] + q[3] * t[2] + u[2]];
	};

	/** Evenly spread points on the unit sphere (Fibonacci spiral). */
	function spherePoints(count: number): Vec3[] {
		const golden = Math.PI * (3 - Math.sqrt(5));
		return Array.from({ length: count }, (_, i) => {
			const y = 1 - (2 * (i + 0.5)) / count;
			const ring = Math.sqrt(1 - y * y);
			return [Math.cos(golden * i) * ring, y, Math.sin(golden * i) * ring];
		});
	}

	function luminance(hex: string) {
		const value = hex.replace('#', '');
		const full = value.length === 3 ? value.replace(/./g, (c) => c + c) : value.slice(0, 6);
		const n = parseInt(full, 16);
		if (Number.isNaN(n)) return 0;
		return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
	}

	function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}
</script>

<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';

	interface Props {
		items?: InfiniteMenuItem[];
		/** Number of tiles on the sphere. */
		count?: number;
		/** Size of a tile relative to its share of the sphere. */
		tileSize?: number;
		/** Corner rounding of the tiles, 0 (square) to 1 (circle). */
		roundness?: number;
		/** How large the front of the sphere appears. */
		zoom?: number;
		/** How far the camera backs away while spinning. */
		pullBack?: number;
		/** How much tiles smear along the spin. */
		stretch?: number;
		/** How long the sphere keeps turning after a throw, 0 to 1. */
		inertia?: number;
		/** Seconds of rest before the next tile comes forward by itself; 0 switches it off. */
		autoplay?: number;
		/** Desaturate the tiles that are not in front. */
		grayscale?: boolean;
		/** Darken (or, on the light theme, whiten) the tiles that are not in front, 0 to 1. */
		dim?: number;
		/** Spin the sphere in once on load. */
		intro?: boolean;
		showInfo?: boolean;
		/** Replaces the built-in title, description and button; gets the item, its index and whether the sphere is moving. */
		renderInfo?: Snippet<[InfiniteMenuItem, number, boolean]>;
		theme?: 'dark' | 'light';
		/** Colour of the open button; any 3 or 6 digit hex. */
		accentColor?: string;
		/** Any CSS colour behind the sphere; transparent when left out. */
		backgroundColor?: string;
		/** Called when a tile settles in front. */
		onActiveChange?: (item: InfiniteMenuItem, index: number) => void;
		/** Called when the front tile is clicked or opened; its `link` is followed when this is left out. */
		onItemClick?: (item: InfiniteMenuItem, index: number) => void;
		class?: string;
		style?: string;
	}

	let {
		items = [],
		count = 160,
		tileSize = 0.63,
		roundness = 0.2,
		zoom = 1.65,
		pullBack = 1,
		stretch = 0.6,
		inertia = 0.6,
		autoplay = 3,
		grayscale = true,
		dim = 0.5,
		intro = true,
		showInfo = true,
		renderInfo,
		theme = 'dark',
		accentColor = '#19b378',
		backgroundColor,
		onActiveChange,
		onItemClick,
		class: className,
		style
	}: Props = $props();

	let root = $state<HTMLDivElement>();
	let canvas = $state<HTMLCanvasElement>();
	let active = $state(0);
	let moving = $state(true);
	let stacked = $state(false);
	let engine: { loadItems: (list: InfiniteMenuItem[]) => void; wake: () => void } | null = null;
	let loaded: InfiniteMenuItem[] | null = null;

	const options = $derived({
		count: clamp(Math.round(count), 6, 400),
		tileSize: clamp(tileSize, 0.2, 1.2),
		roundness: clamp(roundness, 0, 1),
		zoom: clamp(zoom, 0.2, 4),
		pullBack: clamp(pullBack, 0, 3),
		stretch: clamp(stretch, 0, 3),
		inertia: clamp(inertia, 0, 1),
		autoplay: Math.max(0, autoplay),
		grayscale,
		dim: clamp(dim, 0, 1),
		intro,
		light: theme === 'light'
	});

	onMount(() => {
		const host = root;
		const surface = canvas;
		const gl = surface?.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true });
		if (!host || !surface || !gl) return; // no WebGL 2: leave the box empty

		const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX);
		const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT);
		const program = gl.createProgram();
		if (!vertex || !fragment || !program) return;
		gl.attachShader(program, vertex);
		gl.attachShader(program, fragment);
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
		gl.useProgram(program);

		const uniform = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));

		// one grid of corners shared by every tile, drawn once per tile with an instanced attribute
		const corners: number[] = [];
		const indices: number[] = [];
		for (let y = 0; y <= GRID; y++) for (let x = 0; x <= GRID; x++) corners.push((x / GRID) * 2 - 1, (y / GRID) * 2 - 1);
		for (let y = 0; y < GRID; y++) {
			for (let x = 0; x < GRID; x++) {
				const i = y * (GRID + 1) + x;
				indices.push(i, i + 1, i + GRID + 1, i + 1, i + GRID + 2, i + GRID + 1);
			}
		}

		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const cornerBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
		const cornerAt = gl.getAttribLocation(program, 'aCorner');
		gl.enableVertexAttribArray(cornerAt);
		gl.vertexAttribPointer(cornerAt, 2, gl.FLOAT, false, 0, 0);
		const indexBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
		const tileBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, tileBuffer);
		const tileAt = gl.getAttribLocation(program, 'aTile');
		gl.enableVertexAttribArray(tileAt);
		gl.vertexAttribPointer(tileAt, 4, gl.FLOAT, false, 0, 0);
		gl.vertexAttribDivisor(tileAt, 1);
		gl.bindVertexArray(null);

		const texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
		gl.uniform1i(uniform.uAtlas, 0);

		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		// every item is drawn into one square atlas, so the whole sphere is a single draw call
		const atlas = { canvas: document.createElement('canvas'), cells: 1, cell: 512, request: 0, dirty: false };
		const drag = { active: false, id: -1, x: 0, y: 0, dx: 0, dy: 0, moved: 0, start: 0 };
		const view = {
			width: 1,
			height: 1,
			tiles: [] as Vec3[],
			assign: [] as number[],
			count: 0,
			orientation: quatNormalize([0.08, -0.3, 0, 1]),
			axis: [0, 1, 0] as Vec3,
			speed: options.intro && !calm ? 3.2 : 0,
			camera: 0,
			target: -1,
			front: 0,
			shown: -1,
			moving: true,
			reveal: 0,
			hovered: false,
			focused: false,
			idle: 0,
			settle: 0,
			tilePx: 0,
			layout: 'side',
			shift: 0,
			started: false
		};
		let frame = 0;
		let timer = 0;
		let last = 0;
		let onscreen = true;
		let alive = true;

		/** Spreads the items over the tiles so that neighbours rarely share one. */
		const arrange = () => {
			if (options.count === view.count) return;
			view.count = options.count;
			view.tiles = spherePoints(options.count);
			const itemCount = Math.max(1, items.length);
			const usage: number[] = new Array(itemCount).fill(0);
			view.assign = view.tiles.map(() => -1);
			view.tiles.forEach((tile, i) => {
				const near = view.tiles
					.map((other, j): [number, number] => [j === i ? -2 : dot(tile, other), j])
					.sort((a, b) => b[0] - a[0])
					.slice(0, 6)
					.map(([, j]) => view.assign[j]);
				let pick = -1;
				for (let k = 0; k < itemCount; k++) {
					const candidate = (i + k) % itemCount;
					if (near.includes(candidate)) continue;
					if (pick < 0 || usage[candidate] < usage[pick]) pick = candidate;
				}
				if (pick < 0) pick = i % itemCount;
				view.assign[i] = pick;
				usage[pick] += 1;
			});
			const data = new Float32Array(options.count * 4);
			view.tiles.forEach((tile, i) => data.set([tile[0], tile[1], tile[2], view.assign[i]], i * 4));
			gl.bindBuffer(gl.ARRAY_BUFFER, tileBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
			// start on the first item, wherever it landed
			let first = -1;
			let firstZ = -2;
			view.tiles.forEach((tile, i) => {
				const z = rotate(view.orientation, tile)[2];
				if (view.assign[i] === 0 && z > firstZ) [first, firstZ] = [i, z];
			});
			view.target = first;
		};

		const uploadAtlas = () => {
			atlas.dirty = false;
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
			gl.generateMipmap(gl.TEXTURE_2D);
		};

		const loadItems = (list: InfiniteMenuItem[]) => {
			const request = ++atlas.request;
			atlas.cells = Math.ceil(Math.sqrt(Math.max(1, list.length)));
			atlas.cell = clamp(Math.floor(4096 / atlas.cells), 64, 512);
			atlas.canvas.width = atlas.canvas.height = atlas.cells * atlas.cell;
			const pen = atlas.canvas.getContext('2d');
			pen?.clearRect(0, 0, atlas.canvas.width, atlas.canvas.height);
			uploadAtlas();
			view.count = 0;
			arrange();
			let pending = list.length;
			if (!pending) view.started = true;
			const settle = () => {
				if (--pending <= 0) view.started = true;
				wake();
			};
			list.forEach((item, index) => {
				const image = new Image();
				image.crossOrigin = 'anonymous';
				image.decoding = 'async';
				image.onload = () => {
					if (!alive || request !== atlas.request || !pen) return;
					// cover-fit the picture into its square cell
					const size = atlas.cell;
					const fit = Math.max(size / image.naturalWidth, size / image.naturalHeight);
					const [w, h] = [image.naturalWidth * fit, image.naturalHeight * fit];
					const x = (index % atlas.cells) * size;
					const y = Math.floor(index / atlas.cells) * size;
					pen.save();
					pen.beginPath();
					pen.rect(x, y, size, size);
					pen.clip();
					pen.drawImage(image, x + (size - w) / 2, y + (size - h) / 2, w, h);
					pen.restore();
					atlas.dirty = true;
					settle();
				};
				image.onerror = () => {
					if (alive && request === atlas.request) settle();
				};
				image.src = item?.image ?? '';
			});
		};

		const tileRadius = () => 0.5 * RADIUS * Math.sqrt((4 * Math.PI) / Math.max(1, view.count)) * options.tileSize;

		/** Camera distance at which the front of the sphere fills the view as `zoom` asks. */
		const restDistance = () => {
			const span = Math.tan(FOV / 2) * Math.min(1, view.width / view.height);
			return RADIUS + tileRadius() / (0.46 * options.zoom * span);
		};

		/** Publishes the on-screen tile size as a CSS variable and switches to the stacked caption when there is no room beside the sphere. */
		const measure = () => {
			const rest = restDistance();
			const radius = (tileRadius() / ((rest - RADIUS) * Math.tan(FOV / 2))) * (view.height / 2);
			const rounded = Math.round(radius);
			if (rounded !== view.tilePx) {
				view.tilePx = rounded;
				host.style.setProperty('--im-tile', `${rounded}px`);
			}
			const mode = view.width / 2 - radius < 120 ? 'stacked' : 'side';
			if (mode !== view.layout) {
				view.layout = mode;
				stacked = mode === 'stacked';
			}
		};

		const nearest = () => {
			let best = 0;
			let bestZ = -2;
			view.tiles.forEach((tile, i) => {
				const z = rotate(view.orientation, tile)[2];
				if (z > bestZ) [best, bestZ] = [i, z];
			});
			return best;
		};

		/** The visible tile closest to `from` in an on-screen direction, or -1. */
		const neighbor = (from: number, direction: number[]) => {
			const origin = rotate(view.orientation, view.tiles[from]);
			let best = -1;
			let bestScore = Infinity;
			view.tiles.forEach((tile, i) => {
				if (i === from) return;
				const c = rotate(view.orientation, tile);
				if (c[2] < 0) return;
				const dx = c[0] - origin[0];
				const dy = c[1] - origin[1];
				const length = Math.hypot(dx, dy);
				if (length < 0.0001) return;
				const align = (dx * direction[0] + dy * direction[1]) / length;
				if (align < 0.55) return;
				const score = length * (2.2 - align);
				if (score < bestScore) [best, bestScore] = [i, score];
			});
			return best;
		};

		const goTo = (index: number) => {
			if (index < 0) return;
			view.target = index;
			view.speed = 0;
			view.idle = 0;
			wake();
		};

		/** The front-facing tile under a pointer position, or -1. */
		const pick = (clientX: number, clientY: number) => {
			const rect = surface.getBoundingClientRect();
			const span = Math.tan(FOV / 2);
			const x = (((clientX - rect.left) / rect.width) * 2 - 1) * (rect.width / rect.height);
			const y = 1 - ((clientY - rect.top) / rect.height) * 2 - view.shift;
			const radius = tileRadius();
			let best = -1;
			let bestDistance = Infinity;
			view.tiles.forEach((tile, i) => {
				const c = rotate(view.orientation, tile);
				if (c[2] < 0.2) return;
				const depth = view.camera - c[2] * RADIUS;
				const sx = (c[0] * RADIUS) / (depth * span);
				const sy = (c[1] * RADIUS) / (depth * span);
				const reach = (radius * (0.5 + 0.5 * c[2])) / (depth * span);
				const distance = Math.hypot(sx - x, sy - y);
				if (distance < reach && distance < bestDistance) [best, bestDistance] = [i, distance];
			});
			return best;
		};

		const open = (index: number) => {
			if (!items.length) return;
			const itemIndex = (view.assign[index] ?? 0) % items.length;
			const item = items[itemIndex];
			if (onItemClick) onItemClick(item, itemIndex);
			else if (item?.link) window.open(item.link, item.link.startsWith('http') ? '_blank' : '_self', 'noopener');
		};

		/** Tells the parent which item came to rest in front. */
		const report = () => {
			const index = items.length ? (view.assign[view.front] ?? 0) % items.length : 0;
			if (!view.moving && index !== view.shown) {
				view.shown = index;
				active = index;
				onActiveChange?.(items[index], index);
			}
		};

		const render = () => {
			const aspect = view.width / view.height;
			const f = 1 / Math.tan(FOV / 2);
			const [near, far] = [0.05, 50];
			// column-major perspective matrix
			const projection = new Float32Array([
				f / aspect, 0, 0, 0,
				0, f, 0, 0,
				0, 0, (far + near) / (near - far), -1,
				0, 0, (2 * far * near) / (near - far), 0
			]);
			gl.viewport(0, 0, surface.width, surface.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			gl.enable(gl.DEPTH_TEST);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.useProgram(program);
			const [qx, qy, qz, qw] = view.orientation;
			gl.uniform4f(uniform.uOrientation, qx, qy, qz, qw);
			gl.uniformMatrix4fv(uniform.uProjection, false, projection);
			gl.uniform1f(uniform.uCamera, view.camera);
			gl.uniform1f(uniform.uRadius, RADIUS);
			gl.uniform1f(uniform.uTileRadius, tileRadius());
			gl.uniform4f(uniform.uSpin, view.axis[0], view.axis[1], view.axis[2], calm ? 0 : view.speed);
			gl.uniform1f(uniform.uStretch, options.stretch);
			gl.uniform1f(uniform.uShift, view.shift);
			gl.uniform1f(uniform.uCells, atlas.cells);
			gl.uniform1f(uniform.uInset, 2 / atlas.cell);
			gl.uniform1f(uniform.uRoundness, options.roundness);
			gl.uniform1f(uniform.uGrayscale, options.grayscale ? 1 : 0);
			gl.uniform1f(uniform.uDim, options.dim * (0.45 + 0.55 * view.settle));
			gl.uniform1f(uniform.uReveal, view.reveal);
			if (options.light) {
				gl.uniform3f(uniform.uPlaceholder, 0.93, 0.93, 0.93);
				gl.uniform3f(uniform.uTone, 1, 1, 1);
			} else {
				gl.uniform3f(uniform.uPlaceholder, 0.1, 0.1, 0.1);
				gl.uniform3f(uniform.uTone, 0.04, 0.04, 0.04);
			}
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.bindVertexArray(vao);
			gl.drawElementsInstanced(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0, view.tiles.length);
			gl.bindVertexArray(null);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!alive || !onscreen) return;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			arrange();
			if (atlas.dirty) uploadAtlas();
			if (view.started) view.reveal = Math.min(1, view.reveal + dt / (calm ? 0.01 : 0.7));
			const minSide = Math.min(view.width, view.height);

			if (drag.active) {
				if (drag.dx || drag.dy) {
					const angle = (Math.hypot(drag.dx, drag.dy) / minSide) * 2.6;
					const axis = normalize([drag.dy, drag.dx, 0]);
					view.orientation = quatNormalize(quatMultiply(quatAxisAngle(axis, angle), view.orientation));
					const blend = 1 - Math.exp(-dt * 30);
					view.axis = normalize(view.axis.map((value, i) => value + (axis[i] - value) * blend));
					view.speed += (angle / dt - view.speed) * blend;
					drag.dx = drag.dy = 0;
				} else {
					view.speed *= Math.exp(-dt * 14);
				}
			} else {
				if (view.speed > 0.0005) {
					view.orientation = quatNormalize(quatMultiply(quatAxisAngle(view.axis, view.speed * dt), view.orientation));
					view.speed *= Math.exp(-dt * (6 - 5 * options.inertia));
				} else view.speed = 0;
				// pull the chosen (or nearest) tile to the front once the spin has died down
				const goal = view.target >= 0 ? view.target : nearest();
				const current = rotate(view.orientation, view.tiles[goal]);
				const angle = Math.acos(clamp(dot(current, FRONT), -1, 1));
				const pull = clamp(1 - view.speed / 1.4, 0, 1);
				if (angle > 0.0002 && pull > 0) {
					const axis = cross(current, FRONT);
					const step = angle * (1 - Math.exp(-dt * (view.target >= 0 ? 6 : 8))) * pull;
					if (Math.hypot(axis[0], axis[1], axis[2]) > 1e-6) {
						view.orientation = quatNormalize(quatMultiply(quatAxisAngle(normalize(axis), step), view.orientation));
					}
				} else if (view.target >= 0 && view.speed === 0) view.target = -1;
				view.front = goal;
			}

			const offAngle = Math.acos(clamp(rotate(view.orientation, view.tiles[view.front])[2], -1, 1));
			const isMoving = drag.active || view.speed > 0.08 || offAngle > 0.01;
			if (isMoving !== view.moving) {
				view.moving = isMoving;
				moving = isMoving;
			}
			view.settle += ((isMoving ? 0 : 1) - view.settle) * (1 - Math.exp(-dt * (isMoving ? 10 : 3)));
			if (!isMoving) report();

			const pullAmount = clamp(drag.active ? 1 : view.speed / 2.2, 0, 1);
			const goalCamera = restDistance() + options.pullBack * pullAmount * RADIUS * 1.25 + (1 - view.reveal) * RADIUS * 1.5;
			if (!view.camera) view.camera = goalCamera + RADIUS;
			view.camera += (goalCamera - view.camera) * (1 - Math.exp(-dt * 4.5));

			const autoplays = options.autoplay > 0 && !isMoving && !view.hovered && !view.focused && !calm;
			if (autoplays) {
				view.idle += dt;
				if (view.idle >= options.autoplay) {
					view.idle = 0;
					goTo(neighbor(view.front, [1, 0]));
				}
			} else view.idle = 0;

			measure();
			const shiftGoal = view.layout === 'stacked' ? Math.min(0.3, 72 / view.height) : 0;
			view.shift += (shiftGoal - view.shift) * (1 - Math.exp(-dt * 6));
			render();

			const busy =
				isMoving ||
				Math.abs(goalCamera - view.camera) > 0.001 ||
				Math.abs(shiftGoal - view.shift) > 0.0005 ||
				Math.abs((isMoving ? 0 : 1) - view.settle) > 0.002 ||
				view.reveal < 1 ||
				atlas.dirty ||
				!view.started;
			if (busy) frame = requestAnimationFrame(tick);
			else {
				// idle: sleep until the autoplay is due
				last = 0;
				if (options.autoplay > 0 && !view.hovered && !view.focused && !calm) {
					clearTimeout(timer);
					timer = window.setTimeout(wake, Math.max(16, (options.autoplay - view.idle) * 1000));
				}
			}
		};

		function wake() {
			clearTimeout(timer);
			if (frame || !alive || !onscreen) return;
			frame = requestAnimationFrame(tick);
		}

		const onPointerDown = (event: PointerEvent) => {
			if (event.pointerType === 'mouse' && event.button !== 0) return;
			surface.setPointerCapture?.(event.pointerId);
			Object.assign(drag, { active: true, id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0, moved: 0, start: performance.now() });
			view.target = -1;
			wake();
		};

		const onPointerMove = (event: PointerEvent) => {
			if (!drag.active || event.pointerId !== drag.id) return;
			const dx = event.clientX - drag.x;
			const dy = event.clientY - drag.y;
			drag.x = event.clientX;
			drag.y = event.clientY;
			drag.dx += dx;
			drag.dy += dy;
			drag.moved += Math.hypot(dx, dy);
			wake();
		};

		const onPointerUp = (event: PointerEvent) => {
			if (!drag.active || event.pointerId !== drag.id) return;
			drag.active = false;
			surface.releasePointerCapture?.(event.pointerId);
			// a short, still press is a click: open the front tile or bring the one that was hit forward
			if (drag.moved < 6 && performance.now() - drag.start < 450) {
				const index = pick(event.clientX, event.clientY);
				if (index >= 0 && index === view.front) open(index);
				else if (index >= 0) goTo(index);
			}
			wake();
		};

		const onKeyDown = (event: KeyboardEvent) => {
			const direction = ARROWS[event.key];
			if (direction) {
				event.preventDefault();
				goTo(neighbor(view.target >= 0 ? view.target : view.front, direction));
			} else if (event.key === 'Enter' && event.target === host) {
				event.preventDefault();
				open(view.front);
			}
		};

		const onEnter = () => (view.hovered = true);
		const onLeave = () => {
			view.hovered = false;
			wake();
		};
		const onFocusIn = () => (view.focused = true);
		const onFocusOut = (event: FocusEvent) => {
			if (host.contains(event.relatedTarget as Node | null)) return;
			view.focused = false;
			wake();
		};

		const resize = () => {
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			view.width = Math.max(1, host.clientWidth);
			view.height = Math.max(1, host.clientHeight);
			surface.width = Math.round(view.width * dpr);
			surface.height = Math.round(view.height * dpr);
			render();
			wake();
		};

		engine = { loadItems, wake };

		surface.addEventListener('pointerdown', onPointerDown);
		surface.addEventListener('pointermove', onPointerMove);
		surface.addEventListener('pointerup', onPointerUp);
		surface.addEventListener('pointercancel', onPointerUp);
		host.addEventListener('keydown', onKeyDown);
		host.addEventListener('pointerenter', onEnter);
		host.addEventListener('pointerleave', onLeave);
		host.addEventListener('focusin', onFocusIn);
		host.addEventListener('focusout', onFocusOut);
		const resizer = new ResizeObserver(resize);
		resizer.observe(host);
		// nothing to animate while scrolled out of view
		const visibility = new IntersectionObserver((entries) => {
			onscreen = entries.some((entry) => entry.isIntersecting);
			if (onscreen) {
				last = 0;
				wake();
			}
		});
		visibility.observe(host);
		arrange();
		resize();

		loaded = items;
		loadItems(items);

		return () => {
			alive = false;
			cancelAnimationFrame(frame);
			clearTimeout(timer);
			engine = null;
			surface.removeEventListener('pointerdown', onPointerDown);
			surface.removeEventListener('pointermove', onPointerMove);
			surface.removeEventListener('pointerup', onPointerUp);
			surface.removeEventListener('pointercancel', onPointerUp);
			host.removeEventListener('keydown', onKeyDown);
			host.removeEventListener('pointerenter', onEnter);
			host.removeEventListener('pointerleave', onLeave);
			host.removeEventListener('focusin', onFocusIn);
			host.removeEventListener('focusout', onFocusOut);
			resizer.disconnect();
			visibility.disconnect();
			gl.deleteTexture(texture);
			gl.deleteBuffer(cornerBuffer);
			gl.deleteBuffer(indexBuffer);
			gl.deleteBuffer(tileBuffer);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			gl.deleteShader(vertex);
			gl.deleteShader(fragment);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	$effect(() => {
		const list = items;
		untrack(() => {
			if (!engine || list === loaded) return;
			loaded = list;
			engine.loadItems(list);
		});
	});

	// options are read inside the render loop; this only wakes it
	$effect(() => {
		void [options, showInfo, renderInfo, accentColor, backgroundColor];
		untrack(() => engine?.wake());
	});

	const current = $derived(items.length ? items[active % items.length] : null);
	const currentIndex = $derived(items.length ? active % items.length : 0);
	const ink = $derived(options.light ? '#0a0a0a' : '#ffffff');
	const accent = $derived(accentColor || ink);
	const onAccent = $derived(luminance(accent) > 0.5 ? '#0a0a0a' : '#ffffff');
	const external = $derived(Boolean(current?.link?.startsWith('http')));
	const actionable = $derived(Boolean(current?.link || onItemClick));
	const actionLabel = $derived(current?.title ? `Buka ${current.title}` : 'Buka');

	function onAction(event: MouseEvent) {
		if (!current || !onItemClick) return;
		onItemClick(current, currentIndex);
		if (!current.link) event.preventDefault();
	}
</script>

{#snippet arrow()}
	<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
		<path
			d="M7 17L17 7M17 7H9M17 7V15"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
{/snippet}

<!-- the arrow keys move between tiles, so the sphere takes focus as a whole -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	bind:this={root}
	class={['infinite-menu', className]}
	tabindex="0"
	role="group"
	aria-roledescription="karusel"
	aria-label={current?.title || 'Menu tak terbatas'}
	style:background-color={backgroundColor}
	style:--im-text={ink}
	style:--im-accent={accent}
	style:--im-on-accent={onAccent}
	style:--im-shadow={options.light ? '0 2px 18px rgb(255 255 255 / 0.7)' : '0 2px 18px rgb(10 10 10 / 0.45)'}
	{style}
>
	<canvas bind:this={canvas}></canvas>
	{#if showInfo && current}
		{#if renderInfo}
			<div class="custom">{@render renderInfo(current, currentIndex, moving)}</div>
		{:else}
			<div class="layer" data-moving={moving} data-layout={stacked ? 'stacked' : 'side'}>
				{#if current.title}<h2 class="title">{current.title}</h2>{/if}
				{#if current.description}<p class="description">{current.description}</p>{/if}
				{#if actionable}
					{#if current.link}
						<a
							class="action"
							href={current.link}
							target={external ? '_blank' : undefined}
							rel={external ? 'noreferrer' : undefined}
							aria-label={actionLabel}
							onclick={onAction}
						>
							{@render arrow()}
						</a>
					{:else}
						<button type="button" class="action" aria-label={actionLabel} onclick={onAction}>
							{@render arrow()}
						</button>
					{/if}
				{/if}
			</div>
		{/if}
	{/if}
</div>

<style>
	.infinite-menu {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		color: var(--im-text);
		outline: none;
		container-type: inline-size;
		-webkit-tap-highlight-color: transparent;
	}
	.infinite-menu:focus-visible {
		box-shadow: inset 0 0 0 2px var(--im-text);
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		cursor: grab;
		touch-action: none;
	}
	canvas:active {
		cursor: grabbing;
	}
	.layer,
	.custom {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.title,
	.description,
	.action {
		transition:
			opacity 450ms cubic-bezier(0.22, 1, 0.36, 1),
			translate 450ms cubic-bezier(0.22, 1, 0.36, 1),
			scale 450ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	[data-moving='true'] :is(.title, .description, .action) {
		opacity: 0;
		transition-duration: 180ms;
	}
	.title {
		position: absolute;
		top: 50%;
		right: calc(50% + var(--im-tile, 160px) + 28px);
		max-width: calc(50% - var(--im-tile, 160px) - 48px);
		margin: 0;
		translate: 0 -50%;
		text-align: right;
		text-wrap: balance;
		text-shadow: var(--im-shadow);
		font-size: clamp(1.2rem, calc((50cqw - var(--im-tile, 160px)) * 0.2), 3.4rem);
		font-weight: 600;
		line-height: 1.05;
		letter-spacing: -0.03em;
	}
	[data-moving='true'] .title {
		translate: 1rem -50%;
	}
	.description {
		position: absolute;
		top: 50%;
		left: calc(50% + var(--im-tile, 160px) + 28px);
		max-width: min(22ch, calc(50% - var(--im-tile, 160px) - 48px));
		margin: 0;
		translate: 0 -50%;
		text-shadow: var(--im-shadow);
		font-size: clamp(0.85rem, 1.5cqw, 1.05rem);
		line-height: 1.55;
		opacity: 0.72;
	}
	[data-moving='true'] .description {
		translate: -1rem -50%;
	}
	.action {
		position: absolute;
		bottom: 7%;
		left: 50%;
		display: grid;
		width: 52px;
		height: 52px;
		padding: 0;
		translate: -50% 0;
		place-items: center;
		border: 0;
		border-radius: 50%;
		background: var(--im-accent);
		color: var(--im-on-accent);
		text-decoration: none;
		cursor: pointer;
		pointer-events: auto;
	}
	.action:hover {
		scale: 1.06;
	}
	.action:focus-visible {
		outline: 2px solid var(--im-accent);
		outline-offset: 3px;
	}
	[data-moving='true'] .action {
		translate: -50% 1rem;
		scale: 0.6;
		pointer-events: none;
	}

	/* no room beside the sphere: caption and button sit along the bottom */
	[data-layout='stacked'] .title {
		top: auto;
		right: 88px;
		bottom: 52px;
		left: 20px;
		max-width: none;
		translate: 0 0;
		text-align: left;
		font-size: clamp(1.3rem, 6cqw, 1.8rem);
	}
	[data-layout='stacked'] .description {
		top: auto;
		right: 88px;
		bottom: 22px;
		left: 20px;
		max-width: 36ch;
		overflow: hidden;
		translate: 0 0;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	[data-layout='stacked'] .action {
		right: 20px;
		bottom: 22px;
		left: auto;
		translate: 0 0;
	}
	[data-layout='stacked'][data-moving='true'] :is(.title, .description, .action) {
		translate: 0 0.75rem;
	}

	@media (prefers-reduced-motion: reduce) {
		.title,
		.description,
		.action {
			transition: none;
		}
	}
</style>
