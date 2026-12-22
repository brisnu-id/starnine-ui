<script module lang="ts">
	export type FlyingPostersItem = string | { image: string; link?: string; alt?: string };

	type Poster = { image: string; link?: string; alt?: string };
	type Engine = { loadItems: (list: FlyingPostersItem[]) => void; wake: () => void };

	const axes: Record<string, [number, number, number]> = {
		vertical: [0, 1, 0],
		horizontal: [1, 0, 0],
		diagonal: [1, 1, 0]
	};
	// the camera the pixel sizes are measured against
	const REFERENCE_FOV = (45 * Math.PI) / 180;
	const REFERENCE_Z = 20;
	// each poster is a 100 x 1 strip of quads, so it can bend along its width
	const GRID_X = 100;
	const GRID_Y = 1;

	const uniformNames = [
		'uProjection',
		'uCamera',
		'uPoster',
		'uDepth',
		'uSpacing',
		'uLoop',
		'uColumnGap',
		'uColumns',
		'uScroll',
		'uAlternate',
		'uViewHeight',
		'uRotation',
		'uDistortion',
		'uAxis',
		'uLean',
		'uAtlas',
		'uCells',
		'uInset',
		'uRadius',
		'uFade',
		'uShading',
		'uReveal'
	];

	const vertexSource = /* glsl */ `#version 300 es
in vec2 aPosition;
in vec4 aPoster;
uniform mat4 uProjection;
uniform float uCamera;
uniform vec2 uPoster;
uniform float uDepth;
uniform float uSpacing;
uniform float uLoop;
uniform float uColumnGap;
uniform float uColumns;
uniform float uScroll;
uniform float uAlternate;
uniform float uViewHeight;
uniform float uRotation;
uniform float uDistortion;
uniform vec3 uAxis;
uniform float uLean;
out vec2 vUv;
// flat: an interpolated whole number can land just under it and pick the wrong atlas cell
flat out float vItem;
out float vFacing;
out float vScreenY;

mat4 rotationMatrix(vec3 axis, float angle) {
  axis = normalize(axis);
  float s = sin(angle);
  float c = cos(angle);
  float oc = 1.0 - c;
  return mat4(
    oc * axis.x * axis.x + c, oc * axis.x * axis.y - axis.z * s, oc * axis.z * axis.x + axis.y * s, 0.0,
    oc * axis.x * axis.y + axis.z * s, oc * axis.y * axis.y + c, oc * axis.y * axis.z - axis.x * s, 0.0,
    oc * axis.z * axis.x - axis.y * s, oc * axis.y * axis.z + axis.x * s, oc * axis.z * axis.z + c, 0.0,
    0.0, 0.0, 0.0, 1.0
  );
}

vec3 rotate(vec3 v, vec3 axis, float angle) {
  return (rotationMatrix(axis, angle) * vec4(v, 1.0)).xyz;
}

float qinticInOut(float t) {
  return t < 0.5 ? 16.0 * pow(t, 5.0) : -0.5 * abs(pow(2.0 * t - 2.0, 5.0)) + 1.0;
}

void main() {
  float column = aPoster.x;
  float direction = uAlternate > 0.5 && mod(column, 2.0) > 0.5 ? -1.0 : 1.0;
  float base = -uLoop * 0.5 + (aPoster.y + 0.5) * uSpacing + column * 0.41 * uSpacing;
  float y = mod(base - uScroll * direction + uLoop * 0.5, uLoop) - uLoop * 0.5;
  float x = (column - (uColumns - 1.0) * 0.5) * uColumnGap;
  // how far up the view the poster is, which drives its turn
  float position = 5.0 + (y + uViewHeight) / (2.0 * uViewHeight) * 10.0;
  float offset = (dot(vec2(1.0, 1.0), aPosition) + 0.25) / 0.5;
  float progress = clamp(
    (clamp(position * 0.05, 0.0, 1.0) - 0.01 * uDistortion * offset) / (1.0 - 0.01 * uDistortion),
    0.0,
    2.0
  );
  float angle = qinticInOut(progress) * uRotation;
  vec3 local = rotate(vec3(aPosition, 0.0), uAxis, angle);
  vec3 normal = rotate(vec3(0.0, 0.0, 1.0), uAxis, angle);
  local = rotate(local * vec3(uPoster, uDepth), vec3(1.0, 0.0, 0.0), uLean * direction);
  normal = rotate(normal, vec3(1.0, 0.0, 0.0), uLean * direction);
  vec3 world = local + vec3(x, y, 0.0);
  gl_Position = uProjection * vec4(world.xy, world.z - uCamera, 1.0);
  vUv = aPosition + 0.5;
  vItem = aPoster.z;
  vFacing = normal.z;
  vScreenY = gl_Position.y / gl_Position.w;
}`;

	const fragmentSource = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uAtlas;
uniform float uCells;
uniform float uInset;
uniform vec2 uPoster;
uniform float uRadius;
uniform float uFade;
uniform float uShading;
uniform float uReveal;
in vec2 vUv;
flat in float vItem;
in float vFacing;
in float vScreenY;
out vec4 outColor;

void main() {
  // rounded-rectangle mask
  vec2 p = (vUv - 0.5) * uPoster;
  float r = min(uRadius, 0.5 * min(uPoster.x, uPoster.y));
  vec2 q = abs(p) - (0.5 * uPoster - r);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  float aa = max(fwidth(d), 0.0001);
  float mask = r > 0.0 ? 1.0 - smoothstep(-aa, aa, d) : 1.0;
  float item = floor(vItem + 0.5);
  vec2 cell = vec2(mod(item, uCells), floor(item / uCells));
  vec2 local = vec2(vUv.x, 1.0 - vUv.y);
  vec4 sampled = texture(uAtlas, (cell + uInset + local * (1.0 - 2.0 * uInset)) / uCells);
  vec3 color = sampled.rgb;
  color *= mix(1.0, 0.4 + 0.6 * abs(vFacing), uShading);
  float t = clamp((1.0 - abs(vScreenY)) / max(uFade, 0.0001), 0.0, 1.0);
  float fade = uFade > 0.0 ? t * t * t * (t * (t * 6.0 - 15.0) + 10.0) : 1.0;
  float alpha = sampled.a * mask * fade * uReveal;
  if (alpha < 0.002) discard;
  outColor = vec4(color * alpha, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	const toPoster = (item: FlyingPostersItem | undefined): Poster =>
		typeof item === 'string' ? { image: item } : (item ?? { image: '' });

	function buildProgram(gl: WebGL2RenderingContext) {
		const program = gl.createProgram();
		if (!program) return null;
		const shaders = [
			[gl.VERTEX_SHADER, vertexSource],
			[gl.FRAGMENT_SHADER, fragmentSource]
		].map(([type, source]) => {
			const shader = gl.createShader(type as number);
			if (!shader) return null;
			gl.shaderSource(shader, source as string);
			gl.compileShader(shader);
			if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) gl.attachShader(program, shader);
			return shader;
		});
		gl.linkProgram(program);
		// the program keeps what it needs once linked
		shaders.forEach((shader) => shader && gl.deleteShader(shader));
		if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
		gl.deleteProgram(program);
		return null;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Image URLs, or objects with a link and alt text. Each is cropped to its poster and they repeat to fill the view. */
		items?: FlyingPostersItem[];
		/** Poster size in px at the default camera. */
		planeWidth?: number;
		planeHeight?: number;
		/** How far one side of a poster turns ahead of the other, which makes the twist. */
		distortion?: number;
		/** How quickly the posters catch up with the wheel and drag; lower glides longer. */
		scrollEase?: number;
		/** Camera field of view, in degrees. */
		cameraFov?: number;
		cameraZ?: number;
		/** Space between posters in px; follows the camera when left out. */
		gap?: number;
		columns?: number;
		/** Space between columns, in px. */
		columnGap?: number;
		/** Every other column moves the opposite way. */
		alternate?: boolean;
		/** Corner radius of the posters, in px. */
		radius?: number;
		/** How far a poster turns while it crosses the view, in degrees. */
		rotation?: number;
		axis?: 'vertical' | 'horizontal' | 'diagonal';
		/** Constant drift in px per second; 0 for none. */
		speed?: number;
		/** How much posters tilt with the scroll speed, 0 to 2. */
		lean?: number;
		/** Share of the view height over which posters fade at the top and bottom, 0 to 1. */
		fade?: number;
		/** Darken posters as they turn edge-on, 0 to 1. */
		shading?: number;
		/** Scroll with the mouse wheel. */
		wheel?: boolean;
		/** Scroll by dragging. */
		drag?: boolean;
		/** How much the page's own scroll moves the posters; 0 to ignore it. */
		pageScroll?: number;
		onItemClick?: (item: Poster, index: number) => void;
		class?: string;
		style?: string;
	}

	let {
		items = [],
		planeWidth = 320,
		planeHeight = 320,
		distortion = 3,
		scrollEase = 0.01,
		cameraFov = 45,
		cameraZ = 20,
		gap,
		columns = 1,
		columnGap = 40,
		alternate = true,
		radius = 0,
		rotation = 180,
		axis = 'vertical',
		speed = 0,
		lean = 0,
		fade = 0,
		shading = 0,
		wheel = true,
		drag = true,
		pageScroll = 0,
		onItemClick,
		class: className,
		style
	}: Props = $props();

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let engine = $state.raw<Engine>();

	const config = $derived({
		width: Math.max(10, planeWidth),
		height: Math.max(10, planeHeight),
		distortion: clamp(distortion, 0, 50),
		ease: clamp(scrollEase, 0.001, 1),
		fov: clamp(cameraFov, 10, 120),
		cameraZ: Math.max(1, cameraZ),
		columns: clamp(Math.round(columns), 1, 8),
		columnGap: Math.max(0, columnGap),
		radius: Math.max(0, radius),
		axis: axes[axis] ?? axes.vertical,
		lean: clamp(lean, 0, 2),
		fade: clamp(fade, 0, 1),
		shading: clamp(shading, 0, 1)
	});

	const label = $derived(
		items
			.map((item) => toPoster(item).alt)
			.filter(Boolean)
			.join(', ') || 'Poster yang berputar'
	);

	function start() {
		const context = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: true
		});
		const built = context && buildProgram(context);
		// no WebGL2: leave the box empty
		if (!context || !built) return;
		const gl: WebGL2RenderingContext = context;
		const program: WebGLProgram = built;
		gl.useProgram(program);

		const uniform = Object.fromEntries(
			uniformNames.map((name) => [name, gl.getUniformLocation(program, name)])
		);

		const positions: number[] = [];
		const indices: number[] = [];
		for (let y = 0; y <= GRID_Y; y++)
			for (let x = 0; x <= GRID_X; x++) positions.push(x / GRID_X - 0.5, y / GRID_Y - 0.5);
		for (let y = 0; y < GRID_Y; y++)
			for (let x = 0; x < GRID_X; x++) {
				const i = y * (GRID_X + 1) + x;
				indices.push(i + GRID_X + 1, i, i + GRID_X + 2, i, i + 1, i + GRID_X + 2);
			}

		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const positionBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
		const aPosition = gl.getAttribLocation(program, 'aPosition');
		gl.enableVertexAttribArray(aPosition);
		gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);
		const indexBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
		// one entry per poster: column, slot in the column, image index
		const posterBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, posterBuffer);
		const aPoster = gl.getAttribLocation(program, 'aPoster');
		gl.enableVertexAttribArray(aPoster);
		gl.vertexAttribPointer(aPoster, 4, gl.FLOAT, false, 0, 0);
		gl.vertexAttribDivisor(aPoster, 1);
		gl.bindVertexArray(null);

		const texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
		gl.uniform1i(uniform.uAtlas, 0);

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		// all images in one texture, as a square grid of cells
		const atlas = {
			canvas: document.createElement('canvas'),
			cells: 1,
			cell: 512,
			images: [] as (HTMLImageElement | null)[],
			aspect: 0,
			dirty: false
		};
		const pointer = { active: false, id: -1, originScroll: 0, startX: 0, startY: 0, startTime: 0 };
		const state = {
			width: 1,
			height: 1,
			scroll: 0,
			target: 0,
			velocity: 0,
			lean: 0,
			reveal: 0,
			slots: 0,
			count: 0,
			layoutKey: '',
			pageY: scrollY
		};
		const projection = new Float32Array(16);
		let frame = 0;
		let last = 0;
		let visible = true;
		let alive = true;
		let request = 0;

		/** Camera numbers for the current size; `unit` is world units per reference pixel. */
		function metrics() {
			const fov = (config.fov * Math.PI) / 180;
			const unit = state.height / (2 * Math.tan(REFERENCE_FOV / 2) * REFERENCE_Z);
			const distance = config.cameraZ * unit;
			return {
				fov,
				unit,
				distance,
				spacing: config.height + (gap ?? 5 * unit),
				scale: (2 * distance * Math.tan(fov / 2)) / state.height
			};
		}

		function layout() {
			const { spacing, scale } = metrics();
			const slots = Math.max(
				items.length,
				Math.ceil((state.height * scale + config.height) / spacing) + 1
			);
			const key = [slots, config.columns, items.length].join('|');
			if (key === state.layoutKey) return;
			state.layoutKey = key;
			state.slots = slots;
			state.count = slots * config.columns;
			const total = Math.max(1, items.length);
			const data = new Float32Array(state.count * 4);
			for (let column = 0; column < config.columns; column++)
				for (let slot = 0; slot < slots; slot++)
					data.set([column, slot, (slot + column * 2) % total, 0], (column * slots + slot) * 4);
			gl.bindBuffer(gl.ARRAY_BUFFER, posterBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
		}

		function paintAtlas() {
			const context = atlas.canvas.getContext('2d');
			if (!context) return;
			const aspect = config.width / config.height;
			atlas.aspect = aspect;
			context.clearRect(0, 0, atlas.canvas.width, atlas.canvas.height);
			atlas.images.forEach((image, index) => {
				if (!image) return;
				// centre-crop to the poster's proportions
				let [sw, sh] = [image.naturalWidth, image.naturalHeight];
				if (sw / sh > aspect) sw = sh * aspect;
				else sh = sw / aspect;
				context.drawImage(
					image,
					(image.naturalWidth - sw) / 2,
					(image.naturalHeight - sh) / 2,
					sw,
					sh,
					(index % atlas.cells) * atlas.cell,
					Math.floor(index / atlas.cells) * atlas.cell,
					atlas.cell,
					atlas.cell
				);
			});
			atlas.dirty = true;
		}

		function uploadAtlas() {
			atlas.dirty = false;
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
			gl.generateMipmap(gl.TEXTURE_2D);
		}

		function loadItems(list: FlyingPostersItem[]) {
			const current = ++request;
			const posters = list.map(toPoster);
			atlas.cells = Math.ceil(Math.sqrt(Math.max(1, posters.length)));
			atlas.cell = clamp(Math.floor(4096 / atlas.cells), 128, 1024);
			atlas.canvas.width = atlas.canvas.height = atlas.cells * atlas.cell;
			atlas.images = posters.map(() => null);
			paintAtlas();
			state.layoutKey = '';
			posters.forEach((poster, index) => {
				const image = new Image();
				image.crossOrigin = 'anonymous';
				image.decoding = 'async';
				image.onload = () => {
					if (!alive || current !== request) return;
					atlas.images[index] = image;
					paintAtlas();
					wake();
				};
				image.src = poster.image;
			});
			wake();
		}

		/** Index of the image under a screen point, or -1. */
		function posterAt(clientX: number, clientY: number) {
			const rect = canvas.getBoundingClientRect();
			const { spacing, scale } = metrics();
			const x = (clientX - rect.left - rect.width / 2) * scale;
			const y = (rect.height / 2 - (clientY - rect.top)) * scale;
			const loop = state.slots * spacing;
			for (let column = 0; column < config.columns; column++) {
				const direction = alternate && column % 2 === 1 ? -1 : 1;
				const centerX = (column - (config.columns - 1) / 2) * (config.width + config.columnGap);
				if (Math.abs(x - centerX) > config.width / 2) continue;
				for (let slot = 0; slot < state.slots; slot++) {
					const base = -loop / 2 + (slot + 0.5) * spacing + column * 0.41 * spacing;
					const raw = base - state.scroll * direction + loop / 2;
					const centerY = (((raw % loop) + loop) % loop) - loop / 2;
					if (Math.abs(y - centerY) <= config.height / 2)
						return (slot + column * 2) % Math.max(1, items.length);
				}
			}
			return -1;
		}

		function draw() {
			const { fov, unit, spacing, distance } = metrics();
			const f = 1 / Math.tan(fov / 2);
			const near = Math.max(0.5, distance * 0.02);
			const far = distance * 4;
			projection[0] = f / (state.width / state.height);
			projection[5] = f;
			projection[10] = (far + near) / (near - far);
			projection[11] = -1;
			projection[14] = (2 * far * near) / (near - far);
			const g = gl;
			g.viewport(0, 0, canvas.width, canvas.height);
			g.clearColor(0, 0, 0, 0);
			g.clear(g.COLOR_BUFFER_BIT);
			g.disable(g.DEPTH_TEST);
			g.enable(g.BLEND);
			g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
			g.useProgram(program);
			g.uniformMatrix4fv(uniform.uProjection, false, projection);
			g.uniform1f(uniform.uCamera, distance);
			g.uniform2f(uniform.uPoster, config.width, config.height);
			g.uniform1f(uniform.uDepth, unit);
			g.uniform1f(uniform.uSpacing, spacing);
			g.uniform1f(uniform.uLoop, state.slots * spacing);
			g.uniform1f(uniform.uColumnGap, config.width + config.columnGap);
			g.uniform1f(uniform.uColumns, config.columns);
			g.uniform1f(uniform.uScroll, state.scroll);
			g.uniform1f(uniform.uAlternate, alternate ? 1 : 0);
			g.uniform1f(uniform.uViewHeight, state.height);
			g.uniform1f(uniform.uRotation, (rotation * Math.PI) / 180);
			g.uniform1f(uniform.uDistortion, config.distortion);
			g.uniform3f(uniform.uAxis, ...config.axis);
			g.uniform1f(uniform.uLean, state.lean);
			g.uniform1f(uniform.uCells, atlas.cells);
			g.uniform1f(uniform.uInset, 1.5 / atlas.cell);
			g.uniform1f(uniform.uRadius, config.radius);
			g.uniform1f(uniform.uFade, config.fade);
			g.uniform1f(uniform.uShading, config.shading);
			g.uniform1f(uniform.uReveal, state.reveal);
			g.activeTexture(g.TEXTURE0);
			g.bindTexture(g.TEXTURE_2D, texture);
			g.bindVertexArray(vao);
			g.drawElementsInstanced(g.TRIANGLES, indices.length, g.UNSIGNED_SHORT, 0, state.count);
			g.bindVertexArray(null);
		}

		function tick(now: number) {
			frame = 0;
			if (!alive || !visible) return;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			layout();
			if (atlas.aspect !== config.width / config.height) paintAtlas();
			if (atlas.dirty) uploadAtlas();
			state.reveal = Math.min(1, state.reveal + dt / (still ? 0.01 : 0.6));
			if (!pointer.active && !still) state.target -= speed * dt;
			const before = state.scroll;
			// with reduced motion the posters follow the input directly instead of gliding
			state.scroll +=
				(state.target - state.scroll) * (still ? 1 : 1 - Math.pow(1 - config.ease, dt * 60));
			state.velocity += ((state.scroll - before) / dt - state.velocity) * (1 - Math.exp(-dt * 8));
			const lean = still ? 0 : clamp(-state.velocity * config.lean * 0.0006, -0.5, 0.5);
			state.lean += (lean - state.lean) * (1 - Math.exp(-dt * 6));
			draw();
			const busy =
				speed !== 0 ||
				Math.abs(state.target - state.scroll) > 0.05 ||
				Math.abs(state.lean) > 0.0005 ||
				state.reveal < 1 ||
				atlas.dirty;
			if (busy) frame = requestAnimationFrame(tick);
			else last = 0;
		}

		function wake() {
			if (frame || !alive || !visible) return;
			frame = requestAnimationFrame(tick);
		}

		const onwheel = (event: WheelEvent) => {
			if (!wheel) return;
			event.preventDefault();
			const lines = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? state.height : 1;
			state.target += event.deltaY * lines * 0.01 * metrics().unit;
			wake();
		};

		const onpointerdown = (event: PointerEvent) => {
			if (event.pointerType === 'mouse' && event.button !== 0) return;
			Object.assign(pointer, {
				startX: event.clientX,
				startY: event.clientY,
				startTime: performance.now()
			});
			if (!drag) return;
			canvas.setPointerCapture?.(event.pointerId);
			Object.assign(pointer, { active: true, id: event.pointerId, originScroll: state.scroll });
			wake();
		};

		const onpointermove = (event: PointerEvent) => {
			if (!pointer.active || event.pointerId !== pointer.id) return;
			state.target = pointer.originScroll + (pointer.startY - event.clientY) * 0.1 * metrics().unit;
			wake();
		};

		const onpointerup = (event: PointerEvent) => {
			const tap =
				Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) < 6 &&
				performance.now() - pointer.startTime < 450;
			if (pointer.active && event.pointerId === pointer.id) {
				pointer.active = false;
				canvas.releasePointerCapture?.(event.pointerId);
			}
			if (tap && onItemClick) {
				const index = posterAt(event.clientX, event.clientY);
				if (index >= 0) onItemClick(toPoster(items[index]), index);
			}
			wake();
		};

		const onscroll = () => {
			if (pageScroll) {
				state.target += (scrollY - state.pageY) * pageScroll;
				wake();
			}
			state.pageY = scrollY;
		};

		const resize = () => {
			const dpr = Math.min(devicePixelRatio || 1, 2);
			state.width = Math.max(1, root.clientWidth);
			state.height = Math.max(1, root.clientHeight);
			canvas.width = Math.round(state.width * dpr);
			canvas.height = Math.round(state.height * dpr);
			state.layoutKey = '';
			layout();
			draw();
			wake();
		};

		canvas.addEventListener('wheel', onwheel, { passive: false });
		canvas.addEventListener('pointerdown', onpointerdown);
		canvas.addEventListener('pointermove', onpointermove);
		canvas.addEventListener('pointerup', onpointerup);
		canvas.addEventListener('pointercancel', onpointerup);
		addEventListener('scroll', onscroll, { passive: true });
		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(root);
		// nothing to animate while it is scrolled out of view
		const visibility = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				last = 0;
				wake();
			}
		});
		visibility.observe(root);
		resize();

		engine = { loadItems, wake };

		return () => {
			alive = false;
			engine = undefined;
			cancelAnimationFrame(frame);
			canvas.removeEventListener('wheel', onwheel);
			canvas.removeEventListener('pointerdown', onpointerdown);
			canvas.removeEventListener('pointermove', onpointermove);
			canvas.removeEventListener('pointerup', onpointerup);
			canvas.removeEventListener('pointercancel', onpointerup);
			removeEventListener('scroll', onscroll);
			resizeObserver.disconnect();
			visibility.disconnect();
			gl.deleteTexture(texture);
			[positionBuffer, indexBuffer, posterBuffer].forEach((buffer) => gl.deleteBuffer(buffer));
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	}

	$effect(() => untrack(start));

	$effect(() => {
		const list = items;
		untrack(() => engine?.loadItems(list));
	});

	// any look or motion setting only needs a fresh frame
	$effect(() => {
		void [config, alternate, rotation, speed, gap, wheel, drag, pageScroll];
		untrack(() => engine?.wake());
	});
</script>

<div bind:this={root} class={['flying-posters', className]} role="img" aria-label={label} {style}>
	<canvas bind:this={canvas} data-drag={drag || undefined}></canvas>
</div>

<style>
	.flying-posters {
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
	canvas[data-drag] {
		cursor: grab;
		touch-action: none;
	}
	canvas[data-drag]:active {
		cursor: grabbing;
	}
</style>
