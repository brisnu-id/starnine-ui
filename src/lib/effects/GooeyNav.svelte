<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type GooeyNavPalette = 'dark' | 'light';
	export type GooeyNavSize = 'sm' | 'md' | 'lg';

	export interface GooeyNavItem {
		label?: string;
		href?: string;
		/** A snippet, or a short string such as an emoji. */
		icon?: Snippet | string;
	}

	type Rgba = number[];
	type Rect = { x: number; y: number; w: number; h: number };
	/** A pill is the active highlight; `mass` is how much of it exists, `scale` how big it is drawn. */
	type PillState = { mass: number; scale: number; velocity: number; outgoing: number };
	/** A drop of goo that breaks off one pill and flies to the next. */
	type Drop = {
		x: number;
		y: number;
		vx: number;
		vy: number;
		mass: number;
		size: number;
		given: number;
		source: number;
		index: number;
		leave: number;
		emerged: number;
		absorbed: number;
		state: 'waiting' | 'flying' | 'absorbing';
		tint: Rgba | null;
		start: number;
		duration: number;
		/** Cubic bezier control points, x0 y0 x1 y1 x2 y2 x3 y3. */
		path: number[];
	};
	type Box = { cx: number; cy: number; hw: number; hh: number };
	type Blob = { x: number; y: number; r: number; tx: number; ty: number; tint: Rgba | null };
	type Pipeline = {
		program: WebGLProgram;
		uniforms: Record<string, WebGLUniformLocation | null>;
		buffer: WebGLBuffer;
		position: number;
	};

	// colours that go into WebGL are plain values; the frame and text colours live in the CSS
	const pills: Record<GooeyNavPalette, { color: string; hover: string; shadow: number }> = {
		dark: { color: '#3dca8f', hover: 'rgb(255 255 255 / 0.08)', shadow: 0.4 },
		light: { color: '#0f8a5b', hover: 'rgb(10 10 10 / 0.06)', shadow: 0.2 }
	};

	const sampleItems: GooeyNavItem[] = [
		{ label: 'Beranda', href: '#' },
		{ label: 'Layanan', href: '#' },
		{ label: 'Tentang', href: '#' },
		{ label: 'Kontak', href: '#' }
	];

	const MAX_DROPS = 32;
	const MAX_PILLS = 4;
	// the canvas reaches this far past the nav so goo can fly outside it
	const MARGIN = 72;

	// `#version` must be the very first characters of each shader
	const vertexShader = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

	// Signed-distance field of pills and drops, blended with a smooth minimum so they merge like goo.
	const fragmentShader = `#version 300 es
precision highp float;

uniform vec2 uSize;
uniform float uRatio;
uniform vec4 uPills[${MAX_PILLS}];
uniform vec4 uHover;
uniform vec4 uDrops[${MAX_DROPS}];
uniform vec2 uTails[${MAX_DROPS}];
uniform vec3 uTints[${MAX_DROPS}];
uniform int uCount;
uniform float uSmooth;
uniform vec3 uPill;
uniform vec4 uHoverColor;
uniform float uShadow;

out vec4 outColor;

float sdPill(vec2 p, vec4 box) {
  vec2 extent = max(box.zw, vec2(0.0));
  float r = min(extent.x, extent.y);
  vec2 q = abs(p - box.xy) - extent + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float sdCapsule(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

vec4 blend(vec4 a, vec4 b, float k) {
  float h = clamp(0.5 + 0.5 * (b.w - a.w) / k, 0.0, 1.0);
  return vec4(mix(b.rgb, a.rgb, h), mix(b.w, a.w, h) - k * h * (1.0 - h));
}

vec4 field(vec2 p) {
  vec4 shape = vec4(uPill, 1e5);
  for (int i = 0; i < ${MAX_PILLS}; i++) {
    vec4 pill = uPills[i];
    if (pill.z <= 0.0) continue;
    shape = blend(shape, vec4(uPill, sdPill(p, pill)), uSmooth);
  }
  for (int i = 0; i < ${MAX_DROPS}; i++) {
    if (i >= uCount) break;
    vec4 drop = uDrops[i];
    if (drop.z <= 0.0) continue;
    float d = sdCapsule(p, drop.xy, drop.xy - uTails[i], drop.z);
    if (d > shape.w + uSmooth) continue;
    shape = blend(shape, vec4(uTints[i], d), uSmooth);
  }
  return shape;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uRatio - gl_FragCoord.y) / uRatio;
  vec4 shape = field(p);
  float d = shape.w;
  float aa = max(fwidth(d), 0.35);
  float body = clamp(0.5 - d / aa, 0.0, 1.0);

  vec2 grad = vec2(dFdx(d), -dFdy(d));
  vec2 n = length(grad) > 0.0001 ? normalize(grad) : vec2(0.0, 1.0);
  float rim = (1.0 - smoothstep(0.0, 1.6, -d)) * max(0.0, -n.y) * 0.3;
  vec3 fill = mix(shape.rgb, vec3(1.0), rim) * (1.0 - 0.06 * max(0.0, n.y) * (1.0 - smoothstep(0.0, 6.0, -d)));

  float lifted = field(p - vec2(0.0, 3.0)).w;
  float shadow = (1.0 - smoothstep(-3.0, 9.0, lifted)) * uShadow * (1.0 - body);

  float hover = clamp(0.5 - sdPill(p, uHover) / aa, 0.0, 1.0) * uHoverColor.a;

  vec4 color = vec4(0.0, 0.0, 0.0, shadow);
  color = vec4(uHoverColor.rgb * hover, hover) + color * (1.0 - hover);
  color = vec4(fill * body, body) + color * (1.0 - body);
  outColor = color;
}
`;

	const uniformNames = [
		'uSize',
		'uRatio',
		'uPills',
		'uHover',
		'uDrops',
		'uTails',
		'uTints',
		'uCount',
		'uSmooth',
		'uPill',
		'uHoverColor',
		'uShadow'
	];

	/** Hex or rgb()/rgba() to 0-1 floats [r, g, b, a]; white when unreadable. */
	function parseColor(value: string): Rgba {
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
		if (hex) {
			const full = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
			return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).concat(1);
		}
		const fn = /rgba?\(([^)]+)\)/i.exec(value);
		if (fn) {
			const parts = fn[1]
				.split(/[\s,/]+/)
				.filter(Boolean)
				.map(parseFloat);
			return [parts[0] / 255, parts[1] / 255, parts[2] / 255, parts[3] ?? 1];
		}
		return [1, 1, 1, 1];
	}

	/** Dark ink on light pills, white on dark ones. */
	const inkOn = (rgb: Rgba) =>
		0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 0.55 ? '#0a0a0a' : '#ffffff';

	const unit = (value: number) => Math.min(1, Math.max(0, value));
	const easeInOutCubic = (t: number) => {
		const x = unit(t);
		return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
	};
	const bezier = (a: number, b: number, c: number, d: number, t: number) => {
		const u = 1 - t;
		return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
	};

	/** SVG path of a pill (stadium) shape, for clipping the inverted-colour text layer. */
	function pillPath(x: number, y: number, w: number, h: number) {
		if (w <= 0.5 || h <= 0.5) return '';
		const r = Math.min(w, h) / 2;
		return `M${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h - r}A${r},${r} 0 0 1 ${x + w - r},${y + h}H${x + r}A${r},${r} 0 0 1 ${x},${y + h - r}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}Z`;
	}

	function buildPipeline(gl: WebGL2RenderingContext): Pipeline | null {
		const program = gl.createProgram()!;
		const compile = (type: number, source: string) => {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		};
		compile(gl.VERTEX_SHADER, vertexShader);
		compile(gl.FRAGMENT_SHADER, fragmentShader);
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const buffer = gl.createBuffer()!;
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		return {
			program,
			buffer,
			uniforms: Object.fromEntries(
				uniformNames.map((name) => [name, gl.getUniformLocation(program, name)])
			),
			position: gl.getAttribLocation(program, 'aPosition')
		};
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		items?: GooeyNavItem[];
		/** Item that starts active when the component manages its own state. */
		initialActiveIndex?: number;
		/** Controls the active item from outside. */
		activeIndex?: number;
		onChange?: (index: number, item: GooeyNavItem) => void;
		theme?: GooeyNavPalette;
		/** Pill colour as hex or rgb(); follows the theme when left out. */
		color?: string;
		/** Text colour on the pill; picked for contrast when left out. */
		activeTextColor?: string;
		/** Tints for the drops of goo, as hex or rgb(); the pill colour when empty. */
		colors?: string[];
		size?: GooeyNavSize;
		/** Wrap the list in a frosted, rounded bar. */
		frame?: boolean;
		/** Travel time of the goo, in ms. */
		animationTime?: number;
		/** Drops released when the pill moves. */
		particleCount?: number;
		/** Random spread of the drops' travel time, in ms. */
		timeVariance?: number;
		/** How far drops burst out and swing, in px. */
		spread?: number;
		/** How strongly shapes merge, 0 to 1. */
		gooeyness?: number;
		/** Bounciness of the pill as it settles, 0 to 1. */
		wobble?: number;
		/** Light pill that follows the pointer over inactive items. */
		hoverEffect?: boolean;
		class?: string;
		style?: string;
	}

	let {
		items = sampleItems,
		initialActiveIndex = 0,
		activeIndex,
		onChange,
		theme = 'dark',
		color,
		activeTextColor,
		colors = [],
		size = 'md',
		frame = true,
		animationTime = 600,
		particleCount = 15,
		timeVariance = 300,
		spread = 56,
		gooeyness = 0.5,
		wobble = 0.5,
		hoverEffect = true,
		class: className,
		style
	}: Props = $props();

	let ownIndex = $state(untrack(() => initialActiveIndex));
	let stage = $state<HTMLDivElement>();
	let list = $state<HTMLUListElement>();
	let overlay = $state<HTMLUListElement>();
	let fallback = $state<HTMLSpanElement>();
	let engine: { go: (index: number) => void; refresh: () => void } | undefined;

	const current = $derived(
		Math.min(Math.max(0, activeIndex ?? ownIndex), Math.max(0, items.length - 1))
	);
	const palette = $derived<GooeyNavPalette>(theme === 'light' ? 'light' : 'dark');
	const pillColor = $derived(color || pills[palette].color);
	const pillRgb = $derived(parseColor(pillColor));
	const textColor = $derived(activeTextColor || inkOn(pillRgb));

	// what the render loop reads
	const look = $derived({
		animationTime,
		particleCount,
		timeVariance,
		spread,
		gooeyness,
		wobble,
		hoverEffect,
		pillRgb,
		tints: colors.map(parseColor),
		hoverRgb: parseColor(pills[palette].hover),
		shadow: pills[palette].shadow
	});

	function select(index: number) {
		if (index === current) return;
		if (activeIndex === undefined) ownIndex = index;
		onChange?.(index, items[index]);
	}

	function onLinkClick(event: MouseEvent, item: GooeyNavItem, index: number) {
		if (!item.href || item.href === '#') event.preventDefault();
		select(index);
	}

	function start(
		stageEl: HTMLElement,
		listEl: HTMLElement,
		overlayEl: HTMLElement,
		fallbackEl: HTMLElement
	) {
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const canvas = document.createElement('canvas');
		canvas.setAttribute('aria-hidden', 'true');
		let gl: WebGL2RenderingContext | null = null;
		let pipeline: Pipeline | null = null;
		try {
			gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
			pipeline = gl && buildPipeline(gl);
		} catch {
			// no WebGL: the plain CSS pill below stands in
		}
		if (pipeline) stageEl.prepend(canvas);
		else fallbackEl.hidden = false;

		const view = { width: 0, height: 0 };
		let rects: Rect[] = [];
		let target = -1;
		const pillStates = new Map<number, PillState>();
		const drops: Drop[] = [];
		const hover = { x: 0, y: 0, w: 0, h: 0, alpha: 0, index: -1 };
		const pillData = new Float32Array(MAX_PILLS * 4);
		const dropData = new Float32Array(MAX_DROPS * 4);
		const tailData = new Float32Array(MAX_DROPS * 2);
		const tintData = new Float32Array(MAX_DROPS * 3);
		let frameId = 0;
		let last = 0;
		let disposed = false;

		function measure() {
			const box = stageEl.getBoundingClientRect();
			const ratio = Math.min(devicePixelRatio || 1, 2);
			view.width = box.width;
			view.height = box.height;
			const outerWidth = box.width + MARGIN * 2;
			const outerHeight = box.height + MARGIN * 2;
			Object.assign(canvas.style, {
				left: `${-MARGIN}px`,
				top: `${-MARGIN}px`,
				width: `${outerWidth}px`,
				height: `${outerHeight}px`
			});
			const width = Math.max(1, Math.round(outerWidth * ratio));
			const height = Math.max(1, Math.round(outerHeight * ratio));
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			}
			rects = [...listEl.children].map((item) => {
				const rect = item.getBoundingClientRect();
				return { x: rect.left - box.left, y: rect.top - box.top, w: rect.width, h: rect.height };
			});
		}

		/**
		 * Marches the same smooth-minimum field on the CPU and returns it as an SVG path of 1px rows.
		 * Clipping the inverted-colour text layer to it keeps the label readable on the goo.
		 */
		function outline(boxes: Box[], blobs: Blob[], smooth: number) {
			const field = (x: number, y: number) => {
				let d = 1e5;
				const merge = (value: number) => {
					const h = unit(0.5 + (0.5 * (value - d)) / smooth);
					d = value + (d - value) * h - smooth * h * (1 - h);
				};
				for (const box of boxes) {
					const r = Math.min(box.hw, box.hh);
					const qx = Math.abs(x - box.cx) - box.hw + r;
					const qy = Math.abs(y - box.cy) - box.hh + r;
					merge(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r);
				}
				for (const blob of blobs) {
					const px = x - blob.x;
					const py = y - blob.y;
					const bx = -blob.tx;
					const by = -blob.ty;
					const span = bx * bx + by * by;
					const h = span > 0.0001 ? unit((px * bx + py * by) / span) : 0;
					const value = Math.hypot(px - bx * h, py - by * h) - blob.r;
					if (value > d + smooth) continue;
					merge(value);
				}
				return d;
			};
			const step = 2;
			const parts: string[] = [];
			for (let y = 0; y < view.height; y++) {
				const cy = y + 0.5;
				let previous = field(0, cy);
				let from: number | null = previous < 0 ? 0 : null;
				for (let x = step; x <= view.width + step; x += step) {
					const value = field(Math.min(x, view.width), cy);
					if (previous < 0 !== value < 0) {
						const edge = x - step + (step * previous) / (previous - value);
						if (value < 0) from = edge;
						else if (from !== null) {
							parts.push(
								`M${from.toFixed(1)},${y}H${edge.toFixed(1)}V${y + 1}H${from.toFixed(1)}Z`
							);
							from = null;
						}
					}
					previous = value;
				}
				if (from !== null)
					parts.push(`M${from.toFixed(1)},${y}H${view.width}V${y + 1}H${from.toFixed(1)}Z`);
			}
			return parts.join('');
		}

		const pillAt = (index: number): PillState => {
			let state = pillStates.get(index);
			if (!state) pillStates.set(index, (state = { mass: 0, scale: 0, velocity: 0, outgoing: 0 }));
			return state;
		};

		/** The drawn rectangle of a pill: it grows from a bead into the full item shape. */
		function pillShape(index: number, amount: number): Rect | null {
			const rect = rects[index];
			if (!rect || amount <= 0.002) return null;
			const h = rect.h * Math.min(1.08, 0.42 + 0.58 * Math.sqrt(Math.max(0, amount)));
			const w = Math.max(h, rect.w * Math.max(0, amount) ** 0.75);
			return { x: rect.x + rect.w / 2 - w / 2, y: rect.y + rect.h / 2 - h / 2, w, h };
		}

		/** Gives a drop a fresh bezier route to `index`; `fresh` drops burst outward first. */
		function route(drop: Drop, index: number, now: number, fresh: boolean) {
			const rect = rects[index];
			if (!rect) return;
			const reach = Math.max(0, look.spread);
			const ex = rect.x + rect.w / 2 + (Math.random() - 0.5) * rect.w * 0.45;
			const ey = rect.y + rect.h / 2 + (Math.random() - 0.5) * rect.h * 0.2;
			const base = Math.max(0.15, look.animationTime / 1000);
			const variance = (Math.random() - 0.5) * (Math.max(0, look.timeVariance) / 1000);
			const duration = Math.max(0.15, base * (0.62 + Math.random() * 0.32) + variance * 0.6);
			const out = Math.random() * Math.PI * 2;
			const into = Math.random() * Math.PI * 2;
			const burst = reach * (0.7 + Math.random() * 0.6);
			const swing = reach * (0.55 + Math.random() * 0.55);
			const carry = Math.min(duration / 3, 0.12);
			drop.index = index;
			drop.start = now;
			drop.duration = duration;
			drop.path = [
				drop.x,
				drop.y,
				fresh ? drop.x + Math.cos(out) * burst * 1.6 : drop.x + drop.vx * carry,
				fresh ? drop.y + Math.sin(out) * burst * 1.6 : drop.y + drop.vy * carry,
				ex + Math.cos(into) * swing * 1.5,
				ey + Math.sin(into) * swing * 1.5,
				ex,
				ey
			];
		}

		/** Splits the not-yet-launched mass of a pill into drops bound for `to`. */
		function emit(from: number, to: number, now: number) {
			const source = pillStates.get(from);
			const rect = rects[from];
			if (!source || !rect || !rects[to]) return;
			const available = source.mass - source.outgoing;
			if (available <= 0.002) return;
			const room = MAX_DROPS - drops.length;
			const count = Math.min(
				room,
				Math.max(1, Math.round(Math.max(1, look.particleCount) * available))
			);
			if (count <= 0) return;
			const stagger = Math.max(0.15, look.animationTime / 1000) * 0.16;
			for (let i = 0; i < count; i++) {
				const mass = available / count;
				source.outgoing += mass;
				drops.push({
					x: rect.x + rect.w / 2 + (Math.random() - 0.5) * rect.w * 0.6,
					y: rect.y + rect.h / 2 + (Math.random() - 0.5) * rect.h * 0.3,
					vx: 0,
					vy: 0,
					mass,
					size: 0.8 + Math.random() * 0.4,
					given: 0,
					source: from,
					index: to,
					leave: now + Math.random() * stagger * 1000,
					emerged: 0,
					absorbed: 0,
					state: 'waiting',
					tint: look.tints.length
						? look.tints[Math.floor(Math.random() * look.tints.length)]
						: null,
					start: 0,
					duration: 1,
					path: []
				});
			}
		}

		function render() {
			const height = rects[target]?.h ?? rects[0]?.h ?? 36;
			const smooth = height * (0.18 + 0.5 * unit(look.gooeyness));
			const boxes: Box[] = [];
			const blobs: Blob[] = [];
			for (const [index, state] of pillStates) {
				const box = pillShape(index, state.scale);
				if (box)
					boxes.push({
						cx: box.x + box.w / 2,
						cy: box.y + box.h / 2,
						hw: box.w / 2,
						hh: box.h / 2
					});
			}
			for (const drop of drops) {
				if (drop.state === 'waiting') continue;
				const r = 0.26 * height * drop.size * Math.min(drop.emerged, 1 - drop.absorbed);
				if (r <= 0.05) continue;
				const speed = Math.hypot(drop.vx, drop.vy);
				const tail = Math.min(r * 1.1, speed * 0.018);
				blobs.push({
					x: drop.x,
					y: drop.y,
					r,
					tx: speed > 0.01 ? (drop.vx / speed) * tail : 0,
					ty: speed > 0.01 ? (drop.vy / speed) * tail : 0,
					tint: drop.tint
				});
			}

			// a lone resting pill has an exact path; anything else is traced
			if (boxes.length === 1 && !blobs.length) {
				const box = boxes[0];
				overlayEl.style.clipPath = `path('${pillPath(box.cx - box.hw, box.cy - box.hh, box.hw * 2, box.hh * 2)}')`;
			} else {
				overlayEl.style.clipPath = `path('${outline(boxes, blobs, smooth) || 'M0,0Z'}')`;
			}
			overlayEl.style.visibility = 'visible';

			if (!gl || !pipeline) {
				const box = pillShape(target, 1);
				if (box) {
					fallbackEl.style.transform = `translate(${box.x.toFixed(2)}px, ${box.y.toFixed(2)}px)`;
					fallbackEl.style.width = `${box.w}px`;
					fallbackEl.style.height = `${box.h}px`;
				}
				fallbackEl.style.opacity = box ? '1' : '0';
				return;
			}

			pillData.fill(0);
			boxes.slice(0, MAX_PILLS).forEach((box, slot) => {
				pillData.set([box.cx + MARGIN, box.cy + MARGIN, box.hw, box.hh], slot * 4);
			});
			const shown = blobs.slice(0, MAX_DROPS);
			shown.forEach((blob, slot) => {
				dropData.set([blob.x + MARGIN, blob.y + MARGIN, blob.r, 0], slot * 4);
				tailData.set([blob.tx, blob.ty], slot * 2);
				tintData.set((blob.tint || look.pillRgb).slice(0, 3), slot * 3);
			});

			const { program, uniforms, buffer, position } = pipeline;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(program);
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.enableVertexAttribArray(position);
			gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
			gl.uniform2f(uniforms.uSize, view.width + MARGIN * 2, view.height + MARGIN * 2);
			gl.uniform1f(uniforms.uRatio, canvas.width / Math.max(1, view.width + MARGIN * 2));
			gl.uniform4fv(uniforms.uPills, pillData);
			gl.uniform4f(uniforms.uHover, hover.x + MARGIN, hover.y + MARGIN, hover.w / 2, hover.h / 2);
			gl.uniform4fv(uniforms.uDrops, dropData);
			gl.uniform2fv(uniforms.uTails, tailData);
			gl.uniform3fv(uniforms.uTints, tintData);
			gl.uniform1i(uniforms.uCount, shown.length);
			gl.uniform1f(uniforms.uSmooth, smooth);
			gl.uniform3f(uniforms.uPill, look.pillRgb[0], look.pillRgb[1], look.pillRgb[2]);
			gl.uniform4f(
				uniforms.uHoverColor,
				look.hoverRgb[0],
				look.hoverRgb[1],
				look.hoverRgb[2],
				look.hoverRgb[3] * hover.alpha
			);
			gl.uniform1f(uniforms.uShadow, look.shadow);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		}

		function tick(now: number) {
			frameId = 0;
			const dt = Math.min(0.05, (now - last) / 1000 || 0);
			last = now;
			const emergeTime = 0.09;
			const absorbTime = 0.12;

			for (let i = drops.length - 1; i >= 0; i--) {
				const drop = drops[i];
				if (drop.state === 'waiting') {
					if (now < drop.leave) continue;
					drop.state = 'flying';
					route(drop, drop.index, now, true);
				}
				if (drop.state === 'flying') {
					drop.emerged = Math.min(1, drop.emerged + dt / emergeTime);
					// the source pill shrinks by what each drop carries away
					const source = pillStates.get(drop.source);
					if (source && drop.given < drop.mass) {
						const give = Math.min(drop.mass * (dt / emergeTime), drop.mass - drop.given);
						source.mass = Math.max(0, source.mass - give);
						source.outgoing = Math.max(0, source.outgoing - give);
						drop.given += give;
					}
					const t = unit((now - drop.start) / 1000 / drop.duration);
					const eased = easeInOutCubic(t);
					const [x0, y0, x1, y1, x2, y2, x3, y3] = drop.path;
					const x = bezier(x0, x1, x2, x3, eased);
					const y = bezier(y0, y1, y2, y3, eased);
					if (dt > 0) {
						drop.vx = (x - drop.x) / dt;
						drop.vy = (y - drop.y) / dt;
					}
					[drop.x, drop.y] = [x, y];
					if (t >= 1) drop.state = 'absorbing';
				}
				if (drop.state === 'absorbing') {
					const take = Math.min(1 - drop.absorbed, dt / absorbTime);
					drop.absorbed += take;
					drop.vx *= 0.8;
					drop.vy *= 0.8;
					const host = pillAt(drop.index);
					host.mass = Math.min(1, host.mass + drop.mass * take);
					if (drop.absorbed >= 1) drops.splice(i, 1);
				}
			}

			// each pill springs toward its mass
			const zeta = calm ? 1 : 1 - 0.72 * unit(look.wobble);
			const omega = 26;
			const steps = Math.max(1, Math.ceil(dt * 240));
			const h = dt / steps;
			for (const [index, state] of pillStates) {
				for (let n = 0; n < steps; n++) {
					state.velocity +=
						(omega * omega * (state.mass - state.scale) - 2 * zeta * omega * state.velocity) * h;
					state.scale += state.velocity * h;
				}
				const gone =
					state.mass <= 0.002 && state.outgoing <= 0.002 && Math.abs(state.scale) < 0.004;
				if (index !== target && gone) pillStates.delete(index);
			}

			const hoverRect = rects[hover.index];
			if (hoverRect) {
				const k = 1 - Math.exp(-dt / 0.06);
				hover.x += (hoverRect.x + hoverRect.w / 2 - hover.x) * k;
				hover.y += (hoverRect.y + hoverRect.h / 2 - hover.y) * k;
				hover.w += (hoverRect.w - hover.w) * k;
				hover.h += (hoverRect.h - hover.h) * k;
			}
			const hoverGoal = look.hoverEffect && hover.index >= 0 && hover.index !== target ? 1 : 0;
			hover.alpha += (hoverGoal - hover.alpha) * (1 - Math.exp(-dt / 0.08));

			render();

			const host = pillStates.get(target);
			const resting =
				drops.length === 0 &&
				pillStates.size === 1 &&
				host !== undefined &&
				Math.abs(host.mass - host.scale) < 0.0008 &&
				Math.abs(host.velocity) < 0.004;
			const hovering =
				Math.abs(hoverGoal - hover.alpha) > 0.003 ||
				(hoverRect &&
					Math.abs(hoverRect.x + hoverRect.w / 2 - hover.x) + Math.abs(hoverRect.w - hover.w) >
						0.1);
			if (!resting || hovering) frameId = requestAnimationFrame(tick);
			else if (host) {
				// snap the last fraction so the pill is exact at rest
				host.mass = host.scale = 1;
				host.velocity = 0;
				hover.alpha = hoverGoal;
				render();
			}
		}

		function wake() {
			if (frameId || disposed) return;
			last = performance.now();
			frameId = requestAnimationFrame(tick);
		}

		/** Jump to `index` without any animation. */
		function settle(index: number) {
			pillStates.clear();
			drops.length = 0;
			target = index;
			Object.assign(pillAt(index), { mass: 1, scale: 1, velocity: 0 });
			render();
		}

		function go(index: number) {
			if (index === target) return;
			if (!rects[index] || calm || target < 0) return settle(index);
			const now = performance.now();
			target = index;
			pillAt(index);
			// drops already in the air change course; landed ones take off again
			for (const drop of drops) {
				drop.index = index;
				if (drop.state === 'flying') route(drop, index, now, false);
				if (drop.state === 'absorbing') {
					drop.state = 'flying';
					drop.mass *= 1 - drop.absorbed;
					drop.absorbed = 0;
					route(drop, index, now, false);
				}
			}
			for (const from of [...pillStates.keys()]) if (from !== index) emit(from, index, now);
			wake();
		}

		const onOver = (event: PointerEvent) => {
			const item = (event.target as Element).closest<HTMLElement>('[data-index]');
			if (!item || !listEl.contains(item)) return;
			const index = Number(item.dataset.index);
			const rect = rects[index];
			if (!rect) return;
			// the light pill appears on the item instead of sliding in from nowhere
			if (hover.alpha < 0.01)
				Object.assign(hover, {
					x: rect.x + rect.w / 2,
					y: rect.y + rect.h / 2,
					w: rect.w,
					h: rect.h
				});
			hover.index = index;
			wake();
		};
		const onLeave = () => {
			hover.index = -1;
			wake();
		};

		const observer = new ResizeObserver(() => {
			measure();
			if (drops.length) render();
			else settle(target < 0 ? current : target);
		});
		observer.observe(stageEl);
		observer.observe(listEl);
		listEl.addEventListener('pointerover', onOver);
		listEl.addEventListener('pointerleave', onLeave);

		measure();
		settle(current);
		// web fonts change item widths once loaded
		document.fonts?.ready.then(() => {
			if (disposed) return;
			measure();
			if (!drops.length) settle(target);
		});

		engine = {
			go,
			refresh: () => {
				render();
				wake();
			}
		};

		return () => {
			disposed = true;
			cancelAnimationFrame(frameId);
			observer.disconnect();
			listEl.removeEventListener('pointerover', onOver);
			listEl.removeEventListener('pointerleave', onLeave);
			if (gl && pipeline) {
				gl.deleteBuffer(pipeline.buffer);
				gl.deleteProgram(pipeline.program);
			}
			gl?.getExtension('WEBGL_lose_context')?.loseContext();
			canvas.remove();
			fallbackEl.hidden = true;
			engine = undefined;
		};
	}

	$effect(() => {
		void items.length;
		if (!stage || !list || !overlay || !fallback) return;
		const [stageEl, listEl, overlayEl, fallbackEl] = [stage, list, overlay, fallback];
		return untrack(() => start(stageEl, listEl, overlayEl, fallbackEl));
	});

	$effect(() => {
		const index = current;
		untrack(() => engine?.go(index));
	});

	// colour, theme and shape options only need a redraw
	$effect(() => {
		void [look, size, frame];
		untrack(() => engine?.refresh());
	});
</script>

{#snippet content(item: GooeyNavItem)}
	{@const icon = item.icon}
	{#if icon}
		<span class="icon">
			{#if typeof icon === 'string'}{icon}{:else}{@render icon()}{/if}
		</span>
	{/if}
	{#if item.label}<span>{item.label}</span>{/if}
{/snippet}

<nav
	class={['gooey-nav', className]}
	data-theme={palette}
	data-size={size}
	data-frame={frame || undefined}
	{style}
	style:--gn-pill={pillColor}
	style:--gn-active-ink={textColor}
>
	{#if frame}<span class="rim"></span>{/if}
	<div bind:this={stage} class="stage">
		<span bind:this={fallback} class="fallback" aria-hidden="true" hidden></span>
		<ul bind:this={list} class="list">
			{#each items as item, index (index)}
				<li class="item" data-index={index} data-active={index === current || undefined}>
					{#if item.href}
						<a
							class="link"
							href={item.href}
							aria-current={index === current ? 'page' : undefined}
							onclick={(event) => onLinkClick(event, item, index)}
						>
							{@render content(item)}
						</a>
					{:else}
						<button
							type="button"
							class="link"
							aria-current={index === current ? 'page' : undefined}
							onclick={(event) => onLinkClick(event, item, index)}
						>
							{@render content(item)}
						</button>
					{/if}
				</li>
			{/each}
		</ul>
		<!-- a copy of the labels in the pill's text colour, clipped to wherever the goo is -->
		<ul bind:this={overlay} class="list overlay" aria-hidden="true">
			{#each items as item, index (index)}
				<li class="item"><span class="link ghost">{@render content(item)}</span></li>
			{/each}
		</ul>
	</div>
</nav>

<style>
	.gooey-nav {
		--gn-pad: 6px;
		--gn-gap: 4px;
		--gn-font: 14px;
		--gn-x: 16px;
		--gn-y: 9px;

		position: relative;
		display: inline-flex;
		max-width: 100%;
		font-family: var(--nu-font-sans, inherit);
		font-size: var(--gn-font);
		line-height: 1.2;
	}
	.gooey-nav[data-theme='dark'] {
		--gn-frame: rgb(20 20 20 / 0.72);
		--gn-frame-edge: rgb(255 255 255 / 0.08);
		--gn-frame-highlight: rgb(255 255 255 / 0.07);
		--gn-frame-shadow: 0 22px 44px -20px rgb(0 0 0 / 0.8), 0 6px 16px -8px rgb(0 0 0 / 0.5);
		--gn-ink: #fafafa;
		--gn-muted: rgb(250 250 250 / 0.62);
	}
	.gooey-nav[data-theme='light'] {
		--gn-frame: rgb(244 244 244 / 0.8);
		--gn-frame-edge: rgb(10 10 10 / 0.07);
		--gn-frame-highlight: rgb(255 255 255 / 0.95);
		--gn-frame-shadow: 0 22px 44px -22px rgb(10 10 10 / 0.3), 0 6px 16px -10px rgb(10 10 10 / 0.16);
		--gn-ink: var(--nu-ink, #0a0a0a);
		--gn-muted: rgb(10 10 10 / 0.62);
	}
	.gooey-nav[data-size='sm'] {
		--gn-pad: 5px;
		--gn-gap: 2px;
		--gn-font: 13px;
		--gn-x: 13px;
		--gn-y: 7px;
	}
	.gooey-nav[data-size='lg'] {
		--gn-pad: 7px;
		--gn-gap: 6px;
		--gn-font: 16px;
		--gn-x: 20px;
		--gn-y: 11px;
	}
	.gooey-nav[data-frame] {
		padding: var(--gn-pad);
		border-radius: 999px;
		background: var(--gn-frame);
		box-shadow: var(--gn-frame-shadow);
		-webkit-backdrop-filter: blur(20px) saturate(1.6);
		backdrop-filter: blur(20px) saturate(1.6);
	}
	.rim {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow:
			inset 0 0 0 1px var(--gn-frame-edge),
			inset 0 1px 0 var(--gn-frame-highlight);
		pointer-events: none;
	}

	.stage {
		position: relative;
		max-width: 100%;
	}
	.stage > :global(canvas) {
		position: absolute;
		pointer-events: none;
	}
	/* shown by the script only when WebGL is unavailable; no display here so [hidden] keeps working */
	.fallback {
		position: absolute;
		top: 0;
		left: 0;
		border-radius: 999px;
		background: var(--gn-pill);
		pointer-events: none;
	}

	.list {
		display: flex;
		flex-wrap: wrap;
		gap: var(--gn-gap);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.list:not(.overlay) {
		position: relative;
	}
	.overlay {
		position: absolute;
		inset: 0;
		color: var(--gn-active-ink);
		visibility: hidden;
		clip-path: inset(100%);
		pointer-events: none;
	}
	.item {
		display: flex;
	}

	.link {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: var(--gn-y) var(--gn-x);
		border: none;
		border-radius: 999px;
		background: transparent;
		color: var(--gn-muted);
		font: inherit;
		font-weight: 500;
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
		transition: color 200ms;
		-webkit-tap-highlight-color: transparent;
	}
	.link:hover,
	.item[data-active] .link {
		color: var(--gn-ink);
	}
	.link:focus-visible {
		outline: 2px solid var(--gn-ink);
		outline-offset: 2px;
	}
	.ghost {
		color: inherit;
		cursor: default;
	}
	.icon {
		display: inline-flex;
		flex: none;
	}
	.icon :global(svg) {
		width: 1.15em;
		height: 1.15em;
	}
</style>
