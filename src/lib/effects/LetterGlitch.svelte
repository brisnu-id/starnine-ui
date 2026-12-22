<script module lang="ts">
	export type ClickEffect = 'tear' | 'burst' | 'none';

	interface Walker {
		x: number;
		y: number;
		angle: number;
		/** Distance left to travel, in canvas px. */
		life: number;
		span: number;
		speed: number;
		color: number;
		/** Distance travelled but not yet turned into whole cells. */
		carry: number;
		/** Seconds to wait before it starts. */
		after: number;
		wiggle: number;
		branch: number;
	}

	const DEFAULT_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ!@#$&*()-_+=/[]{};:<>.,0123456789';
	const DEFAULT_FONT =
		"ui-monospace, 'SF Mono', 'JetBrains Mono', Menlo, Consolas, 'Liberation Mono', monospace";
	const DARK_COLORS = ['#ffffff', '#6fddad'];
	const LIGHT_COLORS = ['#0a0a0a', '#149e69'];
	const MAX_COLORS = 8;
	const INTRO_SECONDS = 1.4;
	const REST_RATE = 0.2;
	const GLITCH_RATE = 0.1;
	const MAX_WALKERS = 48;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smoother = (value: number) => {
		const x = clamp(value, 0, 1);
		return x * x * x * (x * (x * 6 - 15) + 10);
	};

	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	// The grid state texture holds glyph index (r), resting opacity (g), glitch heat (b) and colour index (a).
	const fragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uAtlas;
uniform sampler2D uState;
uniform ivec2 uCell;
uniform ivec2 uGrid;
uniform int uAtlasColumns;
uniform vec2 uResolution;
uniform vec2 uOrigin;
uniform vec3 uBase;
uniform float uBaseOpacity;
uniform vec3 uColors[8];
uniform float uEdge;
uniform float uCenter;
uniform vec2 uPointer;
uniform float uRadius;
uniform float uPresence;
uniform float uReveal;
uniform float uTime;
uniform float uFlow;
uniform float uFlowScale;
uniform vec4 uBackground;
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 w = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x),
    w.y
  );
}

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) - uOrigin;
  ivec2 q = ivec2(floor(frag));
  ivec2 cell = q / uCell;
  vec4 color = vec4(0.0);
  if (all(greaterThanEqual(q, ivec2(0))) && all(lessThan(cell, uGrid))) {
    vec4 state = texelFetch(uState, cell, 0);
    int glyph = int(state.r * 255.0 + 0.5);
    ivec2 texel = ivec2(glyph % uAtlasColumns, glyph / uAtlasColumns) * uCell + (q - cell * uCell);
    float coverage = texelFetch(uAtlas, texel, 0).a;
    if (coverage > 0.0) {
      vec2 center = vec2(cell * uCell) + vec2(uCell) * 0.5 + uOrigin;
      float mask = 1.0;
      if (uEdge > 0.0) {
        vec2 edge = min(center, uResolution - center) / uEdge;
        mask = smoother(edge.x) * smoother(edge.y);
      }
      if (uCenter > 0.0) {
        vec2 room = max(abs(center - uResolution * 0.5) - uResolution * vec2(0.3, 0.24), 0.0);
        float soft = min(uResolution.x, uResolution.y) * 0.24;
        mask *= 1.0 - uCenter * (1.0 - smoother(length(room) / soft));
      }
      float seed = hash(vec2(cell) + 17.0);
      float rest = state.g * uBaseOpacity * (0.8 + 0.2 * sin(uTime * (0.5 + 1.2 * seed) + seed * 40.0));
      if (uFlow > 0.0) {
        vec2 p = center / uFlowScale;
        float n = 0.65 * noise(p + vec2(uTime * 0.05, uTime * 0.03))
                + 0.35 * noise(p * 2.03 - vec2(uTime * 0.04, -uTime * 0.06));
        rest *= mix(1.0, 0.1 + 1.7 * smoothstep(0.25, 0.8, n), uFlow);
      }
      if (uPresence > 0.0) {
        float d = length(center - uPointer) / uRadius;
        float f = clamp(1.0 - d * d, 0.0, 1.0);
        rest = mix(rest, max(rest, uReveal * step(0.004, state.g)), f * f * uPresence);
      }
      float heat = state.b;
      rest = min(rest, 1.0) * (1.0 - heat);
      vec3 tint = uColors[int(state.a * 255.0 + 0.5)];
      float weight = coverage * mask;
      color = vec4((uBase * rest + tint * heat) * weight, (rest + heat) * weight);
    }
  }
  outColor = color + uBackground * (1.0 - color.a);
}`;

	function compile(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	/** Links the shader pair and looks up every active uniform by its plain name. */
	function link(gl: WebGL2RenderingContext) {
		const vert = compile(gl, gl.VERTEX_SHADER, vertex);
		const frag = compile(gl, gl.FRAGMENT_SHADER, fragment);
		const program = gl.createProgram();
		if (!vert || !frag || !program) return null;
		gl.attachShader(program, vert);
		gl.attachShader(program, frag);
		gl.linkProgram(program);
		gl.deleteShader(vert);
		gl.deleteShader(frag);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < total; i++) {
			const info = gl.getActiveUniform(program, i);
			if (!info) continue;
			const name = info.name.replace(/\[0\]$/, '');
			uniforms[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Up to 8 colours the glitching letters light up in. */
		glitchColors?: string[];
		/** Colour of the letters at rest. */
		baseColor?: string;
		/** Characters to draw; repeat one to make it more common. */
		characters?: string;
		fontFamily?: string;
		/** In px. */
		fontSize?: number;
		/** Room around each letter, relative to the font size. */
		spacing?: number;
		/** Share of the grid that shows a letter at rest, 0 to 1. */
		density?: number;
		/** Opacity of the letters at rest, 0 to 1. */
		baseOpacity?: number;
		/** How often letters glitch, 0 to 1. */
		glitchAmount?: number;
		/** Tempo of the scrambling; 0 freezes the letters. */
		speed?: number;
		/** Fade glitches in and out instead of flicking them on and off. */
		smooth?: boolean;
		/** Light up and scramble the letters near the cursor. */
		interactive?: boolean;
		/** Reach of the cursor, in px. */
		cursorRadius?: number;
		clickEffect?: ClickEffect;
		/** Strength of the soft waves of light drifting across the letters, 0 to 1. */
		flow?: number;
		/** Fade the letters out towards the edges, 0 to 0.5. */
		edgeFade?: number;
		/** Clear the letters behind the middle so content stays readable, 0 to 1. */
		centerFade?: number;
		/** Flicker the letters in on mount. */
		intro?: boolean;
		/** Use dark ink defaults for light backgrounds. */
		lightMode?: boolean;
		/** Paint an opaque background; transparent when left out. */
		backgroundColor?: string;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
	}

	let {
		glitchColors,
		baseColor,
		characters = DEFAULT_CHARACTERS,
		fontFamily = DEFAULT_FONT,
		fontSize = 14,
		spacing = 0.6,
		density = 0.9,
		baseOpacity = 0.16,
		glitchAmount = 0.5,
		speed = 1,
		smooth = true,
		interactive = true,
		cursorRadius = 140,
		clickEffect = 'tear',
		flow = 0.5,
		edgeFade = 0,
		centerFade = 0,
		intro = true,
		lightMode = false,
		backgroundColor,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let wake: (() => void) | undefined;

	// props with their limits applied; read by the render loop, never tracked by it
	const config = $derived({
		colors: (glitchColors?.length ? glitchColors : lightMode ? LIGHT_COLORS : DARK_COLORS).slice(
			0,
			MAX_COLORS
		),
		baseColor: baseColor || (lightMode ? '#0a0a0a' : '#ffffff'),
		characters: characters || DEFAULT_CHARACTERS,
		fontFamily: fontFamily || DEFAULT_FONT,
		fontSize: clamp(fontSize, 6, 96),
		spacing: clamp(spacing, 0, 2),
		density: clamp(density, 0, 1),
		baseOpacity: clamp(baseOpacity, 0, 1),
		glitchAmount: clamp(glitchAmount, 0, 1),
		speed: Math.max(0, speed),
		smooth,
		interactive,
		cursorRadius: Math.max(0, cursorRadius),
		clickEffect,
		flow: clamp(flow, 0, 1),
		edgeFade: clamp(edgeFade, 0, 0.5),
		centerFade: clamp(centerFade, 0, 1),
		intro,
		backgroundColor,
		dpr
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		const atlas = document.createElement('canvas');
		const atlasContext = atlas.getContext('2d');
		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		if (!gl || !atlasContext) return;
		const shader = link(gl);
		if (!shader) return;
		const uniform = shader.uniforms;
		const vao = gl.createVertexArray();

		const makeTexture = () => {
			const texture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, texture);
			for (const [name, value] of [
				[gl.TEXTURE_MIN_FILTER, gl.NEAREST],
				[gl.TEXTURE_MAG_FILTER, gl.NEAREST],
				[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
				[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
			])
				gl.texParameteri(gl.TEXTURE_2D, name, value);
			return texture;
		};
		const atlasTexture = makeTexture();
		const stateTexture = makeTexture();
		const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);

		// any CSS colour to 0..1 rgb, resolved through a 1px canvas
		const colorCache = new Map<string, number[]>();
		const parse = (value: string) => {
			let rgb = colorCache.get(value);
			if (rgb) return rgb;
			rgb = [1, 1, 1];
			if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#ffffff';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
				rgb = [r / 255, g / 255, b / 255];
			}
			colorCache.set(value, rgb);
			return rgb;
		};

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { width: 1, height: 1, ratio: 1 };
		const grid = { cols: 0, rows: 0, cellW: 0, cellH: 0, originX: 0, originY: 0, atlasColumns: 1 };
		const pointer = { x: 0, y: 0, sx: 0, sy: 0, inside: false, presence: 0, stir: 0, fresh: true };
		const walkers: Walker[] = [];
		const palette = new Float32Array(MAX_COLORS * 3);
		const loadedFonts = new Set<string>();

		// per-cell state; `texels` is what the shader reads, the rest drives it
		let texels = new Uint8Array(0);
		let heat = new Float32Array(0);
		let peak = new Float32Array(0);
		let hold = new Float32Array(0);
		let fade = new Float32Array(0);
		let nextSwap = new Float32Array(0);
		let startIn = new Float32Array(0);
		let luck = new Float32Array(0);
		let level = new Float32Array(0);
		let born = new Float32Array(0);
		let slot = new Int32Array(0);
		let active = new Int32Array(0);
		let activeCount = 0;
		let cells = 0;

		let glyphs = [0];
		let typeKey = '';
		let paletteKey = '';
		let paletteSize = 1;
		let appliedDensity = -1;
		let introLeft = config.intro && !still;
		let clock = 0;
		let time = 0;
		let restCarry = 0;
		let glitchCarry = 0;
		let cursorCarry = 0;
		let dirty = true;
		let frame = 0;
		let last = 0;
		let visible = true;
		let alive = true;
		let resizePending = false;

		const randomGlyph = () => glyphs[(Math.random() * glyphs.length) | 0];
		const randomColor = () => (Math.random() * paletteSize) | 0;
		const restingGlyph = (i: number, appear = 1) =>
			luck[i] < config.density ? Math.round(level[i] * 255 * appear) : 0;

		const cellAt = (x: number, y: number) => {
			const col = Math.floor((x - grid.originX) / grid.cellW);
			const row = Math.floor((y - grid.originY) / grid.cellH);
			return col < 0 || row < 0 || col >= grid.cols || row >= grid.rows ? -1 : row * grid.cols + col;
		};

		/** Start or reinforce a glitch on one cell. */
		const ignite = (
			i: number,
			strength: number,
			holdTime: number,
			fadeTime: number,
			color: number,
			after = 0
		) => {
			if (slot[i] < 0) {
				slot[i] = activeCount;
				active[activeCount++] = i;
				heat[i] = 0;
				hold[i] = holdTime;
				peak[i] = strength;
				fade[i] = fadeTime;
				nextSwap[i] = 0;
				startIn[i] = after;
				texels[i * 4 + 3] = color;
				return;
			}
			if (heat[i] < 0.15) texels[i * 4 + 3] = color;
			peak[i] = hold[i] > 0 ? Math.max(peak[i], strength) : strength;
			hold[i] = Math.max(hold[i], holdTime);
			fade[i] = Math.max(fade[i], fadeTime);
			startIn[i] = Math.min(startIn[i], after);
		};

		const release = (k: number) => {
			const i = active[k];
			const moved = active[--activeCount];
			active[k] = moved;
			slot[moved] = k;
			slot[i] = -1;
			heat[i] = 0;
			texels[i * 4 + 2] = 0;
		};

		/** Draws every glyph into the atlas and measures the cell size. */
		const buildType = () => {
			const size = config.fontSize * view.ratio;
			const font = `${size}px ${config.fontFamily}`;
			const chars = Array.from(config.characters);
			const unique = Array.from(new Set(chars)).slice(0, 256);
			atlasContext.font = font;
			let advance = 1;
			for (const char of unique) advance = Math.max(advance, atlasContext.measureText(char).width);
			const metrics = atlasContext.measureText('M');
			const cellW = Math.max(2, Math.ceil(advance + size * config.spacing));
			const cellH = Math.max(2, Math.ceil(size * (0.95 + config.spacing)));
			const columns = Math.max(1, Math.min(unique.length, Math.floor(maxTextureSize / cellW)));
			atlas.width = columns * cellW;
			atlas.height = Math.ceil(unique.length / columns) * cellH;
			// resizing the canvas resets its context state
			atlasContext.font = font;
			atlasContext.textAlign = 'center';
			atlasContext.textBaseline = 'alphabetic';
			atlasContext.fillStyle = '#ffffff';
			const baseline =
				cellH / 2 + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
			unique.forEach((char, i) => {
				const x = (i % columns) * cellW + cellW / 2;
				atlasContext.fillText(char, x, Math.floor(i / columns) * cellH + baseline);
			});
			gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);

			const index = new Map(unique.map((char, i) => [char, i]));
			const next = chars.map((char) => index.get(char)).filter((i): i is number => i !== undefined);
			const charsChanged = next.length !== glyphs.length || next.some((g, i) => g !== glyphs[i]);
			glyphs = next.length ? next : [0];
			const resized = cellW !== grid.cellW || cellH !== grid.cellH;
			Object.assign(grid, { cellW, cellH, atlasColumns: columns });

			// web fonts: redraw the atlas once the face has loaded
			if (!loadedFonts.has(font) && document.fonts?.load) {
				loadedFonts.add(font);
				document.fonts
					.load(font, config.characters)
					.then(() => {
						if (!alive) return;
						typeKey = '';
						wakeUp();
					})
					.catch(() => {});
			}
			return { resized, charsChanged };
		};

		/** When a cell appears during the intro: from the centre out, with some noise. */
		const birthTime = (col: number, row: number, cols: number, rows: number) => {
			const dx = (col + 0.5) / cols - 0.5;
			const dy = (row + 0.5) / rows - 0.5;
			const radial = Math.min(1, Math.hypot(dx, dy * 0.8) * 1.6);
			return INTRO_SECONDS * (0.3 * radial + 0.7 * Math.random() ** 1.3);
		};

		/** Resizes the grid to the canvas, keeping the cells that stay in view. */
		const buildGrid = () => {
			const cols = Math.ceil(canvas.width / grid.cellW) + 1;
			const rows = Math.ceil(canvas.height / grid.cellH) + 1;
			grid.originX = Math.floor((canvas.width - cols * grid.cellW) / 2);
			grid.originY = Math.floor((canvas.height - rows * grid.cellH) / 2);
			if (cols === grid.cols && rows === grid.rows) return;

			const total = cols * rows;
			const nextTexels = new Uint8Array(total * 4);
			const nextLuck = new Float32Array(total);
			const nextLevel = new Float32Array(total);
			const nextBorn = new Float32Array(total);
			const shiftCol = Math.floor((grid.cols - cols) / 2);
			const shiftRow = Math.floor((grid.rows - rows) / 2);
			for (let row = 0; row < rows; row++)
				for (let col = 0; col < cols; col++) {
					const i = row * cols + col;
					const oldCol = col + shiftCol;
					const oldRow = row + shiftRow;
					if (oldCol >= 0 && oldRow >= 0 && oldCol < grid.cols && oldRow < grid.rows) {
						const j = oldRow * grid.cols + oldCol;
						nextTexels[i * 4] = texels[j * 4];
						nextTexels[i * 4 + 1] = texels[j * 4 + 1];
						nextLuck[i] = luck[j];
						nextLevel[i] = level[j];
						nextBorn[i] = born[j];
					} else {
						nextTexels[i * 4] = randomGlyph();
						nextLuck[i] = Math.random();
						nextLevel[i] = 0.55 + 0.45 * Math.random();
						nextBorn[i] = introLeft ? birthTime(col, row, cols, rows) : -1;
					}
				}
			Object.assign(grid, { cols, rows });
			cells = total;
			texels = nextTexels;
			luck = nextLuck;
			level = nextLevel;
			born = nextBorn;
			[heat, peak, hold, fade, nextSwap, startIn] = Array.from({ length: 6 }, () => new Float32Array(total));
			slot = new Int32Array(total).fill(-1);
			active = new Int32Array(total);
			activeCount = 0;
			walkers.length = 0;
			for (let i = 0; i < total; i++) texels[i * 4 + 1] = born[i] >= 0 ? 0 : restingGlyph(i);
			appliedDensity = config.density;
			gl.bindTexture(gl.TEXTURE_2D, stateTexture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, texels);
			dirty = false;
		};

		const syncType = () => {
			const key = `${config.fontSize * view.ratio}|${config.fontFamily}|${config.spacing}|${config.characters}`;
			if (key === typeKey) return;
			typeKey = key;
			const { resized, charsChanged } = buildType();
			if (resized || !grid.cols) buildGrid();
			if (charsChanged) {
				for (let i = 0; i < cells; i++) texels[i * 4] = randomGlyph();
				dirty = true;
			}
		};

		const syncPalette = () => {
			const key = config.colors.join(',');
			if (key === paletteKey) return;
			paletteKey = key;
			paletteSize = Math.max(1, config.colors.length);
			for (let i = 0; i < MAX_COLORS; i++)
				palette.set(parse(config.colors[Math.min(i, paletteSize - 1)] ?? '#ffffff'), i * 3);
			for (let i = 0; i < cells; i++)
				if (texels[i * 4 + 3] >= paletteSize) texels[i * 4 + 3] = randomColor();
			dirty = true;
		};

		// click effects: little agents that walk across the grid and ignite what they pass
		const addWalker = (walker: Partial<Walker> & Pick<Walker, 'x' | 'y' | 'angle' | 'life' | 'span' | 'speed' | 'color'>) => {
			if (walkers.length < MAX_WALKERS)
				walkers.push({ carry: 0, after: 0, wiggle: 0, branch: 0, ...walker });
		};

		const spawnTear = (x: number, y: number) => {
			const center = cellAt(x, y);
			if (center < 0) return;
			const centerRow = Math.floor(center / grid.cols);
			const width = grid.cols * grid.cellW;
			for (let offset = -2; offset <= 2; offset++) {
				const row = centerRow + offset;
				if (row < 0 || row >= grid.rows) continue;
				const weight = 1 - Math.abs(offset) / 3;
				if (offset !== 0 && Math.random() > 0.3 + 0.6 * weight) continue;
				const color = randomColor();
				const rowY = grid.originY + (row + 0.5) * grid.cellH;
				const shift = (Math.random() - 0.5) * 6 * grid.cellW * (1 - weight);
				for (const angle of [0, Math.PI]) {
					const life = width * (0.12 + 0.5 * weight * (0.4 + 0.6 * Math.random()));
					addWalker({
						x: x + shift,
						y: rowY,
						angle,
						life,
						span: life,
						speed: (2200 + Math.random() * 1200) * view.ratio,
						after: Math.abs(offset) * 0.035 + Math.random() * 0.03,
						color
					});
				}
			}
		};

		const spawnRays = (x: number, y: number) => {
			const reach = Math.min(view.width, view.height) * view.ratio;
			const rays = 5 + ((Math.random() * 3) | 0);
			const turn = Math.random() * Math.PI * 2;
			for (let k = 0; k < rays; k++) {
				const life = reach * (0.25 + Math.random() * 0.3);
				addWalker({
					x,
					y,
					angle: turn + (k / rays) * Math.PI * 2 + (Math.random() - 0.5) * 0.4,
					life,
					span: life,
					speed: (700 + Math.random() * 400) * view.ratio,
					wiggle: 0.2,
					branch: 0.03,
					color: randomColor()
				});
			}
		};

		const spawnClick = (x: number, y: number) => {
			const center = cellAt(x, y);
			if (center < 0) return;
			ignite(center, 1, 0.08, 0.8, randomColor());
			if (config.clickEffect === 'burst') spawnRays(x, y);
			else spawnTear(x, y);
		};

		const stepWalkers = (dt: number) => {
			for (let k = walkers.length - 1; k >= 0; k--) {
				const walker = walkers[k];
				if (walker.after > 0) {
					walker.after -= dt;
					continue;
				}
				const step = Math.max(
					1,
					Math.abs(Math.cos(walker.angle)) * grid.cellW +
						Math.abs(Math.sin(walker.angle)) * grid.cellH * 0.6
				);
				walker.carry += walker.speed * dt;
				while (walker.carry >= step && walker.life > 0) {
					walker.carry -= step;
					walker.life -= step;
					walker.angle += (Math.random() - 0.5) * walker.wiggle;
					walker.x += Math.cos(walker.angle) * step;
					walker.y += Math.sin(walker.angle) * step;
					const i = cellAt(walker.x, walker.y);
					if (i < 0) {
						walker.life = 0;
						break;
					}
					const left = walker.life / walker.span;
					ignite(i, 0.5 + 0.5 * left, 0.03 + Math.random() * 0.05, 0.5 + 0.5 * left, walker.color);
					if (walker.branch && Math.random() < walker.branch)
						addWalker({
							x: walker.x,
							y: walker.y,
							angle: walker.angle + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5),
							life: walker.life * (0.45 + Math.random() * 0.3),
							span: walker.span,
							speed: walker.speed,
							wiggle: walker.wiggle,
							color: walker.color
						});
				}
				if (walker.life <= 0) walkers.splice(k, 1);
			}
		};

		/** Random re-rolls of resting letters and the occasional glitch. */
		const ambient = (dt: number) => {
			if (still || config.speed <= 0 || !cells) return;
			restCarry += cells * REST_RATE * config.speed * dt;
			let swaps = Math.min(cells, restCarry | 0);
			restCarry -= swaps;
			while (swaps-- > 0) {
				const i = (Math.random() * cells) | 0;
				if (slot[i] < 0) {
					texels[i * 4] = randomGlyph();
					dirty = true;
				}
			}

			const tempo = Math.max(config.speed, 0.2);
			glitchCarry += cells * config.glitchAmount ** 1.6 * GLITCH_RATE * config.speed * dt;
			let events = Math.min(cells, glitchCarry | 0);
			glitchCarry -= events;
			while (events-- > 0) {
				const i = (Math.random() * cells) | 0;
				const color = randomColor();
				const strength = 0.45 + 0.55 * Math.random();
				const holdTime = (0.04 + Math.random() * 0.26) / tempo;
				const fadeTime = (0.45 + Math.random() * 0.6) / tempo;
				const roll = Math.random();
				if (roll < 0.24) {
					// a run of cells lighting up one after another
					const long = roll < 0.015;
					const length = Math.min(
						grid.cols - (i % grid.cols),
						long ? 10 + ((Math.random() * 24) | 0) : 2 + ((Math.random() * 7) | 0)
					);
					const pace = (long ? 0.012 : 0.028) / tempo;
					for (let k = 0; k < length; k++) ignite(i + k, strength, holdTime, fadeTime, color, k * pace);
				} else {
					ignite(i, strength, holdTime, fadeTime, color);
				}
			}
		};

		/** Scrambles and sparks the cells around the cursor. */
		const excite = (dt: number) => {
			if (pointer.presence < 0.02 || still || !cells) return;
			const radius = config.cursorRadius * view.ratio;
			if (radius < 1) return;
			const col0 = Math.max(0, Math.floor((pointer.sx - radius - grid.originX) / grid.cellW));
			const col1 = Math.min(grid.cols - 1, Math.floor((pointer.sx + radius - grid.originX) / grid.cellW));
			const row0 = Math.max(0, Math.floor((pointer.sy - radius - grid.originY) / grid.cellH));
			const row1 = Math.min(grid.rows - 1, Math.floor((pointer.sy + radius - grid.originY) / grid.cellH));
			const chance = pointer.presence * (3 + 9 * pointer.stir) * dt;
			for (let row = row0; row <= row1; row++) {
				const dy = (grid.originY + (row + 0.5) * grid.cellH - pointer.sy) / radius;
				for (let col = col0; col <= col1; col++) {
					const dx = (grid.originX + (col + 0.5) * grid.cellW - pointer.sx) / radius;
					const d = dx * dx + dy * dy;
					const i = row * grid.cols + col;
					if (d < 1 && slot[i] < 0 && Math.random() < (1 - d) * (1 - d) * chance) {
						texels[i * 4] = randomGlyph();
						dirty = true;
					}
				}
			}

			const inReach = (Math.PI * radius * radius) / (grid.cellW * grid.cellH);
			cursorCarry += inReach * pointer.presence * (0.15 + 4 * pointer.stir) * dt;
			let sparks = Math.min(512, cursorCarry | 0);
			cursorCarry -= sparks;
			while (sparks-- > 0) {
				const angle = Math.random() * Math.PI * 2;
				const distance = Math.sqrt(Math.random());
				if (Math.random() > (1 - distance * distance) ** 2) continue;
				const i = cellAt(
					pointer.sx + Math.cos(angle) * distance * radius,
					pointer.sy + Math.sin(angle) * distance * radius
				);
				if (i < 0) continue;
				ignite(
					i,
					(0.3 + 0.7 * Math.random()) * (0.45 + 0.55 * pointer.stir),
					0.02 + Math.random() * 0.08,
					0.35 + Math.random() * 0.4,
					randomColor()
				);
			}
		};

		/** Advances every lit cell: rise to its peak, hold, then fade out. */
		const settle = (dt: number) => {
			const tempo = Math.max(config.speed, 0.5);
			const attack = 1 - Math.exp(-dt / 0.05);
			for (let k = 0; k < activeCount; ) {
				const i = active[k];
				if (startIn[i] > 0) {
					startIn[i] -= dt;
					k++;
					continue;
				}
				let h = heat[i];
				if (hold[i] > 0) {
					hold[i] -= dt;
					h = config.smooth ? h + (peak[i] - h) * attack : peak[i];
				} else {
					h = config.smooth ? h * Math.exp((-dt * 4) / Math.max(fade[i], 0.05)) : 0;
				}
				if (h < 0.012 && hold[i] <= 0) {
					release(k);
					dirty = true;
					continue;
				}
				heat[i] = h;
				nextSwap[i] -= dt;
				if (nextSwap[i] <= 0) {
					texels[i * 4] = randomGlyph();
					nextSwap[i] = ((0.045 + 0.45 * (1 - h) * (1 - h)) * (0.6 + 0.8 * Math.random())) / tempo;
				}
				texels[i * 4 + 2] = Math.round(h * 255);
				dirty = true;
				k++;
			}
		};

		const reveal = (dt: number) => {
			if (!introLeft) return;
			let pending = false;
			for (let i = 0; i < cells; i++) {
				if (born[i] < 0) continue;
				const age = clock - born[i];
				if (age < 0) {
					pending = true;
					continue;
				}
				if (age < dt && Math.random() < (luck[i] < config.density ? 0.45 : 0.12))
					ignite(i, 0.4 + 0.5 * Math.random(), 0.02, 0.35 + Math.random() * 0.35, randomColor());
				const appear = config.smooth ? smoother(age / 0.35) : 1;
				texels[i * 4 + 1] = restingGlyph(i, appear);
				if (appear >= 1) born[i] = -1;
				else pending = true;
			}
			dirty = true;
			if (!pending) introLeft = false;
		};

		const applyResize = () => {
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			view.ratio = Math.min(config.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * view.ratio));
			canvas.height = Math.max(1, Math.round(view.height * view.ratio));
			syncType();
			if (grid.cols) buildGrid();
		};

		const draw = () => {
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.disable(gl.BLEND);
			gl.useProgram(shader.program);
			gl.bindVertexArray(vao);
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, stateTexture);
			if (dirty) {
				gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.cols, grid.rows, gl.RGBA, gl.UNSIGNED_BYTE, texels);
				dirty = false;
			}
			gl.uniform1i(uniform.uState, 1);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
			gl.uniform1i(uniform.uAtlas, 0);
			gl.uniform2i(uniform.uCell, grid.cellW, grid.cellH);
			gl.uniform2i(uniform.uGrid, grid.cols, grid.rows);
			gl.uniform1i(uniform.uAtlasColumns, grid.atlasColumns);
			gl.uniform2f(uniform.uResolution, canvas.width, canvas.height);
			gl.uniform2f(uniform.uOrigin, grid.originX, grid.originY);
			gl.uniform3fv(uniform.uBase, parse(config.baseColor));
			gl.uniform1f(uniform.uBaseOpacity, config.baseOpacity);
			gl.uniform3fv(uniform.uColors, palette);
			gl.uniform1f(uniform.uEdge, config.edgeFade * Math.min(canvas.width, canvas.height));
			gl.uniform1f(uniform.uCenter, config.centerFade);
			gl.uniform2f(uniform.uPointer, pointer.sx, pointer.sy);
			gl.uniform1f(uniform.uRadius, Math.max(1, config.cursorRadius * view.ratio));
			gl.uniform1f(uniform.uPresence, pointer.presence);
			gl.uniform1f(uniform.uReveal, Math.min(1, config.baseOpacity * 3.5));
			gl.uniform1f(uniform.uTime, time);
			gl.uniform1f(uniform.uFlow, config.flow);
			gl.uniform1f(uniform.uFlowScale, Math.max(canvas.width, canvas.height) * 0.32);
			const [r, g, b] = config.backgroundColor ? parse(config.backgroundColor) : [0, 0, 0];
			gl.uniform4f(uniform.uBackground, r, g, b, config.backgroundColor ? 1 : 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			frame = 0;
			if (resizePending) {
				resizePending = false;
				applyResize();
			}
			if (!visible || document.hidden) return;
			const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
			last = now;
			clock += dt;
			if (!still) time += dt * config.speed;
			syncType();
			syncPalette();
			if (config.density !== appliedDensity) {
				appliedDensity = config.density;
				for (let i = 0; i < cells; i++) if (born[i] < 0) texels[i * 4 + 1] = restingGlyph(i);
				dirty = true;
			}

			// the pointer eases towards its target; "stir" measures how fast it moves
			const goal = config.interactive && pointer.inside && !still ? 1 : 0;
			pointer.presence += (goal - pointer.presence) * (1 - Math.exp(-dt / 0.25));
			if (Math.abs(goal - pointer.presence) < 0.002) pointer.presence = goal;
			const [previousX, previousY] = [pointer.sx, pointer.sy];
			const follow = 1 - Math.exp(-dt / 0.07);
			pointer.sx += (pointer.x - pointer.sx) * follow;
			pointer.sy += (pointer.y - pointer.sy) * follow;
			const moved = Math.hypot(pointer.sx - previousX, pointer.sy - previousY) / view.ratio / dt;
			pointer.stir += (clamp(moved / 1400, 0, 1) - pointer.stir) * (1 - Math.exp(-dt / 0.12));
			if (pointer.stir < 0.001) pointer.stir = 0;

			reveal(dt);
			ambient(dt);
			excite(dt);
			stepWalkers(dt);
			settle(dt);
			draw();

			const busy =
				(!still && config.speed > 0) ||
				activeCount > 0 ||
				walkers.length > 0 ||
				introLeft ||
				(pointer.presence !== 0 && pointer.presence !== 1) ||
				pointer.stir > 0;
			if (busy) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		function wakeUp() {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		}

		const onResize = () => {
			resizePending = true;
			wakeUp();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
			pointer.x = x * view.ratio;
			pointer.y = y * view.ratio;
			if (pointer.fresh || pointer.presence < 0.02) {
				[pointer.sx, pointer.sy, pointer.fresh] = [pointer.x, pointer.y, false];
			}
		};
		const onPointerMove = (event: PointerEvent) => {
			locate(event);
			wakeUp();
		};
		const onPointerDown = (event: PointerEvent) => {
			locate(event);
			if (!pointer.inside || config.clickEffect === 'none' || still || !cells) return;
			spawnClick(pointer.x, pointer.y);
			wakeUp();
		};
		// touch has no hover: let go of the pointer when the finger lifts
		const onPointerUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};
		const onPointerLeave = () => {
			pointer.inside = false;
			wakeUp();
		};
		const onVisibility = () => {
			last = 0;
			wakeUp();
		};
		const onFonts = () => {
			typeKey = '';
			wakeUp();
		};

		const resizeObserver = new ResizeObserver(onResize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				last = 0;
				wakeUp();
			}
		});
		intersection.observe(container);
		const passive = { passive: true };
		addEventListener('pointermove', onPointerMove, passive);
		addEventListener('pointerdown', onPointerDown, passive);
		addEventListener('pointerup', onPointerUp, passive);
		addEventListener('pointercancel', onPointerUp, passive);
		document.documentElement.addEventListener('pointerleave', onPointerLeave);
		document.addEventListener('visibilitychange', onVisibility);
		document.fonts?.addEventListener?.('loadingdone', onFonts);
		onResize();
		wake = wakeUp;

		return () => {
			alive = false;
			wake = undefined;
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onPointerMove);
			removeEventListener('pointerdown', onPointerDown);
			removeEventListener('pointerup', onPointerUp);
			removeEventListener('pointercancel', onPointerUp);
			document.documentElement.removeEventListener('pointerleave', onPointerLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			document.fonts?.removeEventListener?.('loadingdone', onFonts);
			gl.deleteTexture(atlasTexture);
			gl.deleteTexture(stateTexture);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(shader.program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// a prop change restarts a loop that went idle
	$effect(() => {
		void config;
		wake?.();
	});
</script>

<div bind:this={container} class={['letter-glitch', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.letter-glitch {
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
