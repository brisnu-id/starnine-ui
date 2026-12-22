<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type GlassIconsContent = string | number | Snippet;

	export interface GlassIconsItem {
		icon: GlassIconsContent;
		label?: string;
		/** A name from the built-in set, or any CSS colour or `linear-gradient()` (no var()). */
		color?: string;
		href?: string;
		target?: string;
		onClick?: (event: MouseEvent) => void;
		id?: string | number;
		class?: string;
	}

	/** Data URLs of the bevel's refraction, highlight and shade, drawn once per size. */
	type Maps = {
		refraction: string;
		shine: string;
		shade: string;
	}

	type Gradient = {
		angle: number;
		stops: [number, string][];
	}

	type Spring = {
		value: number;
		velocity: number;
		target: number;
	}

	/** Animated state of one icon. */
	type Tile = {
		hover: Spring;
		press: Spring;
		x: Spring;
		y: Spring;
		enter: Spring;
		/** Time when its intro may start, in seconds. */
		at: number;
	}

	/** Props resolved and clamped, in the units the renderer works in. */
	type Look = {
		count: number;
		tile: number;
		radius: number;
		edge: number;
		strength: number;
		split: number;
		soft: number;
		shine: number;
		shade: number;
		tint: string;
		tintOpacity: number;
		plate: string;
		hover: string;
		labels: string;
		tilt: number;
		spread: number;
		parallax: number;
		intro: boolean;
		colors: string[];
		colorKey: string;
	}

	type Engine = {
		hover: (index: number, on: boolean) => void;
		aim: (index: number, x: number, y: number) => void;
		press: (index: number, on: boolean) => void;
		sync: () => void;
	}

	const gradients: Record<string, string> = {
		brand: 'linear-gradient(135deg, #6fddad, #0f8a5b)',
		green: 'linear-gradient(135deg, #3dca8f, #0a5539)',
		purple: 'linear-gradient(135deg, #b392ff, #6a35ee)',
		blue: 'linear-gradient(135deg, hsl(214, 95%, 66%), hsl(226, 80%, 50%))',
		red: 'linear-gradient(135deg, hsl(354, 95%, 68%), hsl(342, 80%, 52%))',
		indigo: 'linear-gradient(135deg, hsl(236, 90%, 72%), hsl(246, 64%, 54%))',
		orange: 'linear-gradient(135deg, hsl(38, 100%, 62%), hsl(20, 94%, 54%))',
		teal: 'linear-gradient(135deg, hsl(184, 80%, 56%), hsl(196, 84%, 40%))',
		pink: 'linear-gradient(135deg, hsl(326, 92%, 74%), hsl(314, 70%, 54%))',
		graphite: 'linear-gradient(135deg, hsl(0, 0%, 46%), hsl(0, 0%, 20%))',
		silver: 'linear-gradient(135deg, hsl(0, 0%, 94%), hsl(0, 0%, 72%))'
	};

	const themes = {
		dark: {
			'--gi-label': 'rgb(244 244 244 / 0.86)',
			'--gi-drop': 'rgb(0 0 0 / 0.45)'
		},
		light: {
			'--gi-label': 'rgb(10 10 10 / 0.78)',
			'--gi-drop': 'rgb(10 10 10 / 0.28)'
		}
	};

	const plates = ['tilt', 'offset', 'circle', 'none'];
	const hovers = ['lift', 'float', 'press', 'none'];
	const labelModes = ['hover', 'always', 'none'];
	const plateCodes: Record<string, number> = { none: 0, tilt: 1, offset: 2, circle: 3 };
	const sideAngles: Record<string, number> = { top: 0, right: 90, bottom: 180, left: 270 };
	/** Stiffness and damping of each animated value. */
	const springs = {
		hover: [170, 24],
		press: [420, 40],
		x: [90, 19],
		y: [90, 19],
		enter: [60, 15.5]
	} as const;
	const STAGGER = 0.07;
	const mapCache = new Map<string, Maps>();

	// `#version` has to be the very first thing in a GLSL ES 3.00 source
	const vertex = `#version 300 es
in vec2 aCorner;
uniform vec2 uCanvas;
uniform vec2 uCenter;
uniform float uExtent;
out vec2 vLocal;
void main() {
	vLocal = aCorner * uExtent;
	vec2 position = (uCenter + vLocal) / uCanvas * 2.0 - 1.0;
	gl_Position = vec4(position.x, -position.y, 0.0, 1.0);
}`;

	// One quad per icon. The coloured plate is a rounded box (or disc) sampled from a gradient row;
	// the glass above it bends what it sees near the bevel, splits the channels and adds rim light.
	const fragment = `#version 300 es
precision highp float;
in vec2 vLocal;
out vec4 outColor;
uniform float uSize;
uniform float uRadius;
uniform float uBevel;
uniform float uStrength;
uniform float uSplit;
uniform float uSoft;
uniform float uShine;
uniform float uShade;
uniform vec4 uTint;
uniform vec2 uLight;
uniform int uPlate;
uniform vec2 uOrigin;
uniform mat2 uTurn;
uniform vec2 uShift;
uniform vec2 uOffset;
uniform float uScale;
uniform float uDisc;
uniform float uRow;
uniform vec2 uDirection;
uniform float uSpan;
uniform sampler2D uGradients;
uniform vec2 uLift;
uniform float uGlassScale;
uniform float uGlassAlpha;
uniform float uPlateAlpha;
uniform float uPixel;

float roundBox(vec2 p, float reach, float radius) {
	vec2 q = abs(p) - vec2(reach - radius);
	return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

vec2 roundNormal(vec2 p, float reach, float radius) {
	vec2 q = abs(p) - vec2(reach - radius);
	vec2 s = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
	if (q.x > 0.0 && q.y > 0.0) return normalize(q) * s;
	return q.x > q.y ? vec2(s.x, 0.0) : vec2(0.0, s.y);
}

vec4 plate(vec2 p, float soft) {
	if (uPlate == 0) return vec4(0.0);
	vec2 q = uTurn * ((p - uOrigin - uShift) / uScale) + uOrigin - uOffset;
	float d = uPlate == 3 ? length(q) - uDisc : roundBox(q, uSize * 0.5, uRadius);
	float a = clamp(0.5 - d / soft, 0.0, 1.0);
	if (a <= 0.0) return vec4(0.0);
	float t = clamp(dot(q, uDirection) / uSpan + 0.5, 0.0, 1.0);
	return vec4(texture(uGradients, vec2(t, uRow)).rgb * a, a);
}

void main() {
	vec2 p = vLocal;
	float reach = uSize * 0.5;
	vec2 g = (p - uLift) / uGlassScale;
	float dg = roundBox(g, reach, uRadius);
	float glass = clamp(0.5 - dg * uGlassScale / uPixel, 0.0, 1.0) * uGlassAlpha;

	vec4 color = plate(p, uPixel) * uPlateAlpha;
	if (color.a > 0.0) {
		float drop = roundBox(g - vec2(0.0, uSize * 0.1), reach, uRadius);
		color.rgb *= 1.0 - (1.0 - smoothstep(-uSize * 0.12, uSize * 0.14, drop)) * 0.28 * uGlassAlpha;
	}

	if (glass > 0.0) {
		float inside = max(0.0, -dg);
		float t = 1.0 - clamp(inside / uBevel, 0.0, 1.0);
		vec2 n = roundNormal(g, reach, uRadius);
		vec2 bend = n * pow(t, 2.2);
		vec4 seen = vec4(0.0);
		if (uPlate != 0) {
			vec4 red = plate(p - bend * (uStrength + uSplit), uSoft);
			vec4 green = plate(p - bend * uStrength, uSoft);
			vec4 blue = plate(p - bend * (uStrength - uSplit), uSoft);
			seen = vec4(red.r, green.g, blue.b, green.a) * uPlateAlpha;
			float luma = dot(seen.rgb, vec3(0.2126, 0.7152, 0.0722));
			seen.rgb = clamp(mix(vec3(luma), seen.rgb, 1.25) * 1.04, 0.0, 1.0);
			seen.rgb = min(mix(seen.rgb, uTint.rgb * seen.a, uTint.a), vec3(seen.a));
		}
		float facing = dot(n, uLight);
		float rim = clamp(inside / 1.2, 0.0, 1.0);
		float shade = (max(-facing, 0.0) * 0.75 + 0.25) * t * t * rim * uShade;
		float light = clamp((max(facing, 0.0) * 0.95 + max(-facing, 0.0) * 0.35) * t * t * t * rim * uShine, 0.0, 1.0);
		seen = seen * (1.0 - shade) + vec4(0.0, 0.0, 0.0, shade);
		seen = seen * (1.0 - light) + vec4(light);
		color = mix(color, seen, glass);
	}
	outColor = color;
}`;

	const uniformNames = [
		'uCanvas',
		'uCenter',
		'uExtent',
		'uSize',
		'uRadius',
		'uBevel',
		'uStrength',
		'uSplit',
		'uSoft',
		'uShine',
		'uShade',
		'uTint',
		'uLight',
		'uPlate',
		'uOrigin',
		'uTurn',
		'uShift',
		'uOffset',
		'uScale',
		'uDisc',
		'uRow',
		'uDirection',
		'uSpan',
		'uGradients',
		'uLift',
		'uGlassScale',
		'uGlassAlpha',
		'uPlateAlpha',
		'uPixel'
	];

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
	const smooth = (from: number, to: number, t: number) => {
		const x = clamp((t - from) / (to - from), 0, 1);
		return x * x * (3 - 2 * x);
	};

	const spring = (value: number): Spring => ({ value, velocity: 0, target: value });

	const isDark = (color: string) => {
		const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
		if (!hex) return false;
		const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
		const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
		return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5;
	};

	/** Splits on commas that are not inside parentheses, so `hsl(1, 2%, 3%)` stays whole. */
	function splitTopLevel(text: string) {
		const parts: string[] = [];
		let depth = 0;
		let start = 0;
		for (let i = 0; i < text.length; i++) {
			if (text[i] === '(') depth++;
			else if (text[i] === ')') depth--;
			else if (text[i] === ',' && depth === 0) {
				parts.push(text.slice(start, i).trim());
				start = i + 1;
			}
		}
		parts.push(text.slice(start).trim());
		return parts;
	}

	/** Reads a `linear-gradient()` into an angle and stops; a plain colour becomes a flat gradient. */
	function parseGradient(value: string): Gradient {
		const text = value.trim();
		const match = /^linear-gradient\((.*)\)$/is.exec(text);
		if (!match) {
			return {
				angle: 180,
				stops: [
					[0, text],
					[1, text]
				]
			};
		}
		const parts = splitTopLevel(match[1]);
		const head = parts[0].toLowerCase();
		let angle = 180;
		if (/^-?[\d.]+(deg|turn|rad|grad)$/.test(head)) {
			const number = parseFloat(head);
			if (head.endsWith('turn')) angle = number * 360;
			else if (head.endsWith('grad')) angle = number * 0.9;
			else if (head.endsWith('rad')) angle = (number * 180) / Math.PI;
			else angle = number;
			parts.shift();
		} else if (head.startsWith('to ')) {
			const sides = head.slice(3).split(/\s+/);
			const vertical = sides.includes('top') ? -1 : sides.includes('bottom') ? 1 : 0;
			const horizontal = sides.includes('left') ? -1 : sides.includes('right') ? 1 : 0;
			angle =
				sides.length === 1 ? (sideAngles[sides[0]] ?? 180) : (Math.atan2(horizontal, -vertical) * 180) / Math.PI;
			parts.shift();
		}
		const stops = parts.map((part): [number | null, string] => {
			const stop = /^(.*?)\s+(-?[\d.]+)%$/.exec(part);
			return stop ? [Number(stop[2]) / 100, stop[1].trim()] : [null, part];
		});
		if (!stops.length) stops.push([0, '#ffffff']);
		stops[0][0] ??= 0;
		stops[stops.length - 1][0] ??= 1;
		// stops without a position spread evenly between their neighbours
		for (let i = 1; i < stops.length - 1; i++) {
			if (stops[i][0] !== null) continue;
			let next = i + 1;
			while (stops[next][0] === null) next++;
			const from = stops[i - 1][0] as number;
			stops[i][0] = from + ((stops[next][0] as number) - from) / (next - i + 1);
		}
		return { angle, stops: stops as [number, string][] };
	}

	/**
	 * Draws the bevel as three images: where the edge bends the view (red/green encode the push),
	 * the rim highlight and the rim shade. Used by the DOM path, which cannot run the shader.
	 */
	function buildMaps(size: number, radius: number, bevel: number): Maps | null {
		const key = `${size}:${radius}:${bevel}`;
		const cached = mapCache.get(key);
		if (cached) return cached;
		const scale = 2;
		const side = Math.max(8, Math.round(size * scale));
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = side;
		const context = canvas.getContext('2d');
		if (!context) return null;
		const refraction = context.createImageData(side, side);
		const shine = context.createImageData(side, side);
		const shade = context.createImageData(side, side);
		const corner = Math.min(radius * scale, side / 2);
		const band = Math.max(1, bevel * scale);
		const half = side / 2;
		const [lightX, lightY] = [-0.55, -0.83];
		for (let y = 0; y < side; y++) {
			for (let x = 0; x < side; x++) {
				const px = x + 0.5 - half;
				const py = y + 0.5 - half;
				const qx = Math.abs(px) - (half - corner);
				const qy = Math.abs(py) - (half - corner);
				const ox = Math.max(qx, 0);
				const oy = Math.max(qy, 0);
				const inside = -(Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - corner);
				let nx = 0;
				let ny = 0;
				if (qx > 0 && qy > 0) {
					const length = Math.hypot(ox, oy) || 1;
					nx = (ox / length) * Math.sign(px);
					ny = (oy / length) * Math.sign(py);
				} else if (qx > qy) nx = Math.sign(px);
				else ny = Math.sign(py);
				const t = inside >= band ? 0 : inside <= 0 ? 1 : 1 - inside / band;
				const slope = Math.pow(t, 2.2);
				const i = (y * side + x) * 4;
				refraction.data.set([Math.round(128 + 127 * nx * slope), Math.round(128 + 127 * ny * slope), 128, 255], i);
				const facing = nx * lightX + ny * lightY;
				const rim = inside <= 0 ? 0 : Math.min(1, inside / (1.2 * scale));
				const glow = (Math.max(0, facing) * 0.95 + Math.max(0, -facing) * 0.35) * t * t * t * rim;
				shine.data.set([255, 255, 255, Math.round(255 * Math.min(1, glow))], i);
				const dim = (Math.max(0, -facing) * 0.75 + 0.25) * t * t * rim;
				shade.data[i + 3] = Math.round(255 * Math.min(1, dim));
			}
		}
		const url = (image: ImageData) => {
			context.putImageData(image, 0, 0);
			return canvas.toDataURL();
		};
		const maps = { refraction: url(refraction), shine: url(shine), shade: url(shade) };
		mapCache.set(key, maps);
		return maps;
	}

	/** The SVG filter that refracts the backdrop needs `backdrop-filter: url()`, which only Chromium has. */
	function supportsLiquid() {
		const agent = navigator.userAgent;
		const safari = /Safari/.test(agent) && !/Chrome|Chromium|Edg/.test(agent);
		if (safari || /Firefox/.test(agent)) return false;
		return CSS.supports?.('backdrop-filter', 'url(#a)') ?? false;
	}

	function compile(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	/** Where every moving part of an icon should be, from its animated state. */
	function poseOf(tile: Tile, look: Look) {
		const size = look.tile;
		const enter = clamp(tile.enter.value, 0, 1);
		const swing = easeOut((enter - 0.18) / 0.82);
		const hover = tile.hover.value;
		const lift = look.hover === 'lift' ? hover : 0;
		const bare = look.plate === 'none';
		let liftY = 0;
		let glassScale = 1;
		if (!bare && look.hover === 'lift') liftY = -0.08 * size * hover;
		if (!bare && look.hover === 'float') liftY = -0.14 * size * hover;
		if (look.hover === 'press') {
			liftY = bare ? 0 : -0.03 * size * hover;
			glassScale = 1 - 0.08 * tile.press.value;
		}
		const settle = bare ? 1 : 0.92 + 0.08 * easeOut(enter);
		const glyphRise = (1 - easeOut((enter - 0.25) / 0.75)) * 0.1 * size;
		const shift = [-tile.x.value * look.parallax * 0.07 * size, -tile.y.value * look.parallax * 0.07 * size];
		let angle = 0;
		let offset: [number, number] = [0, 0];
		let grow = 1;
		if (look.plate === 'tilt') {
			angle = (look.tilt + 10 * lift) * swing;
			offset = [-0.08 * size * lift, -0.08 * size * lift];
		} else if (look.plate === 'offset') {
			const reach = look.spread * (0.26 + 0.08 * lift) * size * swing;
			offset = [reach, -reach];
		} else if (look.plate === 'circle') {
			const reach = (look.spread * (0.24 + 0.06 * lift) + 0.06 * lift) * size * swing;
			offset = [reach, -reach];
			grow = 1 + 0.08 * lift;
		}
		const light = [-0.55 + tile.x.value * 0.35, -0.83 + tile.y.value * 0.35];
		const length = Math.hypot(light[0], light[1]) || 1;
		return {
			liftY,
			glassScale: bare ? 1 : glassScale * settle,
			glassAlpha: smooth(0, 0.55, enter),
			plateAlpha: smooth(0, 0.35, enter),
			faceY: (bare ? -0.05 * size * hover : liftY) + glyphRise,
			faceScale: glassScale,
			faceAlpha: smooth(0.3, 0.85, enter),
			plateScale: (look.hover === 'press' ? 1 - 0.08 * tile.press.value : 1) * grow,
			shift,
			angle,
			offset,
			bend: 1 + 1.2 * (1 - easeOut(enter)),
			glow: 1 + (bare ? 0.6 : 0.25) * hover,
			light: [light[0] / length, light[1] / length]
		};
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';

	interface Props {
		items?: GlassIconsItem[];
		/** Edge of each icon, in px. */
		size?: number;
		/** Space between icons, in px. */
		gap?: number;
		/** Icons per row; 0 puts them all in one row. */
		columns?: number;
		/** From square at 0 to a circle at 1. */
		roundness?: number;
		/** How strongly the bevel bends what is behind it. */
		refraction?: number;
		/** Width of the bevel, 0 to 1. */
		bevel?: number;
		/** Colour fringing at the bevel, 0 to 1. */
		dispersion?: number;
		/** Softness of the coloured plate seen through the glass, 0 to 1. */
		frost?: number;
		/** Strength of the rim highlight, 0 to 1. */
		shine?: number;
		/** Tint of the glass, as a hex or rgb() colour. */
		tint?: string;
		tintOpacity?: number;
		/** Colour of the icons; white, or dark for bare glass on the light theme. */
		iconColor?: string;
		/** Coloured shape behind the glass; `none` leaves clear glass over the page. */
		plate?: 'tilt' | 'offset' | 'circle' | 'none';
		/** Angle of the `tilt` plate, in degrees. */
		tilt?: number;
		/** How far the `offset` and `circle` plates slide from the centre, 0 to 1. */
		spread?: number;
		hover?: 'lift' | 'float' | 'press' | 'none';
		/** How much the plate shifts against the pointer, 0 to 1. */
		parallax?: number;
		labels?: 'hover' | 'always' | 'none';
		/** Pop the icons in one by one when they scroll into view. */
		intro?: boolean;
		/** Colour of the labels and drop shadow. */
		theme?: 'dark' | 'light';
		class?: string;
		style?: string;
	}

	let {
		items = [],
		size = 82,
		gap = 66,
		columns = 3,
		roundness = 0.6,
		refraction = 0.8,
		bevel = 0.6,
		dispersion = 0,
		frost = 0.2,
		shine = 0.85,
		tint = '#f4f4f4',
		tintOpacity = 0.2,
		iconColor,
		plate = 'tilt',
		tilt = 30,
		spread = 0.5,
		hover = 'press',
		parallax = 1,
		labels = 'hover',
		intro = true,
		theme = 'dark',
		class: className,
		style
	}: Props = $props();

	const id = $props.id();
	const filterId = `glass-icons-${id.replace(/[^a-zA-Z0-9-]/g, '')}`;

	let root: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	const plateNodes = $state<(HTMLElement | null)[]>([]);
	const glassNodes = $state<(HTMLElement | null)[]>([]);
	const faceNodes = $state<(HTMLElement | null)[]>([]);
	const labelNodes = $state<(HTMLElement | null)[]>([]);
	let engine: Engine | null = null;
	let gpu = $state(false);
	let liquid = $state(false);
	let maps = $state.raw<Maps | null>(null);

	const tile = $derived(Math.max(24, Math.round(size)));
	const radius = $derived(Math.round((tile / 2) * clamp(roundness, 0, 1)));
	const edge = $derived(Math.max(2, Math.round(tile * 0.26 * clamp(bevel, 0, 1))));
	const plateMode = $derived(plates.includes(plate) ? plate : 'tilt');
	const hoverMode = $derived(hovers.includes(hover) ? hover : 'lift');
	const labelMode = $derived(labelModes.includes(labels) ? labels : 'hover');
	const bare = $derived(plateMode === 'none');
	const ink = $derived(iconColor ?? (theme === 'light' && bare ? '#292524' : '#ffffff'));
	const colors = $derived(items.map((item) => (item.color && gradients[item.color]) || item.color || gradients.brand));

	const look: Look = $derived({
		count: items.length,
		tile,
		radius,
		edge,
		strength: tile * 0.3 * clamp(refraction, 0, 1.5),
		split: tile * 0.07 * clamp(dispersion, 0, 1) * clamp(refraction, 0, 1.5),
		soft: 1 + clamp(frost, 0, 1) * tile * 0.15,
		shine: clamp(shine, 0, 1),
		shade: theme === 'light' ? 0.22 : 0.35,
		tint,
		tintOpacity: clamp(tintOpacity, 0, 1),
		plate: plateMode,
		hover: hoverMode,
		labels: labelMode,
		tilt,
		spread: clamp(spread, 0, 1),
		parallax: clamp(parallax, 0, 1),
		intro,
		colors,
		colorKey: colors.join('|')
	});

	const glassFilter = $derived(
		bare && liquid && maps
			? `url(#${filterId}) saturate(1.35) brightness(1.04)`
			: `blur(${(2 + clamp(frost, 0, 1) * 10).toFixed(1)}px) saturate(1.4)`
	);
	const channels = $derived([
		{ name: 'red', reach: look.strength * 2 + look.split * 2, matrix: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0' },
		{ name: 'green', reach: look.strength * 2, matrix: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0' },
		{ name: 'blue', reach: look.strength * 2 - look.split * 2, matrix: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0' }
	]);
	const frostBlur = $derived(clamp(frost, 0, 1) * tile * 0.06);

	const rootStyle = $derived(
		[
			...Object.entries(themes[theme] ?? themes.dark).map(([key, value]) => `${key}: ${value}`),
			`--gi-size: ${tile}px`,
			`--gi-radius: ${radius}px`,
			`--gi-gap: ${Math.max(0, gap)}px`,
			`--gi-row-gap: ${Math.max(0, gap) + (labelMode === 'always' ? 26 : 0)}px`,
			`--gi-columns: ${columns > 0 ? Math.round(columns) : Math.max(1, items.length)}`,
			`--gi-tint: color-mix(in srgb, ${tint} ${Math.round(clamp(tintOpacity, 0, 1) * 100)}%, transparent)`,
			`--gi-ink: ${ink}`,
			`--gi-glyph-shadow: ${isDark(ink) ? 'rgb(255 255 255 / 0.35)' : 'rgb(0 0 0 / 0.28)'}`,
			`--gi-tilt: ${tilt}deg`,
			`--gi-spread: ${clamp(spread, 0, 1)}`,
			`--gi-shine: ${clamp(shine, 0, 1)}`,
			`--gi-shade: ${look.shade}`
		].join('; ') + (style ? `; ${style}` : '')
	);

	$effect(() => {
		maps = buildMaps(tile, radius, edge);
	});

	onMount(() => {
		liquid = supportsLiquid();
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const tiles: Tile[] = [];
		const layout = { width: 1, height: 1, ratio: 1, centers: [] as number[][] };
		const paint = document.createElement('canvas');
		const paintContext = paint.getContext('2d', { willReadFrequently: true });
		let gl: WebGL2RenderingContext | null = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false
		});
		let program: WebGLProgram | null = null;
		let buffer: WebGLBuffer | null = null;
		let texture: WebGLTexture | null = null;
		let vertexShader: WebGLShader | null = null;
		let fragmentShader: WebGLShader | null = null;
		const uniform: Record<string, WebGLUniformLocation | null> = {};
		let gradientKey = '';
		let parsed: Gradient[] = [];
		let tintKey = '';
		let tintRgb = [1, 1, 1];
		let frame = 0;
		let before = 0;
		let alive = true;
		let entered = false;

		if (gl) {
			vertexShader = compile(gl, gl.VERTEX_SHADER, vertex);
			fragmentShader = compile(gl, gl.FRAGMENT_SHADER, fragment);
			program = gl.createProgram();
			if (vertexShader && fragmentShader && program) {
				gl.attachShader(program, vertexShader);
				gl.attachShader(program, fragmentShader);
				gl.linkProgram(program);
			}
			if (!program || !vertexShader || !fragmentShader || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
				gl = null; // the DOM path draws the plates instead
			} else {
				gl.useProgram(program);
				buffer = gl.createBuffer();
				gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
				gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
				const corner = gl.getAttribLocation(program, 'aCorner');
				gl.enableVertexAttribArray(corner);
				gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
				for (const name of uniformNames) uniform[name] = gl.getUniformLocation(program, name);
				texture = gl.createTexture();
				gl.activeTexture(gl.TEXTURE0);
				gl.bindTexture(gl.TEXTURE_2D, texture);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
				gl.uniform1i(uniform.uGradients, 0);
				gl.enable(gl.BLEND);
				gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			}
		}
		gpu = Boolean(gl);

		const tileAt = (index: number) => {
			while (tiles.length <= index) {
				const start = look.intro && !calm ? 0 : 1;
				tiles.push({
					hover: spring(0),
					press: spring(0),
					x: spring(0),
					y: spring(0),
					enter: spring(start),
					at: 0
				});
			}
			return tiles[index];
		};

		/** Uploads the tint colour and one gradient row per icon whenever they change. */
		const refreshTextures = () => {
			if (paintContext && look.tint !== tintKey) {
				tintKey = look.tint;
				paint.width = paint.height = 1;
				paintContext.fillStyle = '#ffffff';
				paintContext.fillStyle = look.tint;
				paintContext.fillRect(0, 0, 1, 1);
				const [r, g, b] = paintContext.getImageData(0, 0, 1, 1).data;
				tintRgb = [r / 255, g / 255, b / 255];
			}
			if (!gl || !paintContext || look.colorKey === gradientKey) return;
			gradientKey = look.colorKey;
			parsed = look.colors.map(parseGradient);
			paint.width = 256;
			paint.height = Math.max(1, parsed.length);
			parsed.forEach((gradient, row) => {
				const fill = paintContext.createLinearGradient(0, 0, 256, 0);
				for (const [at, color] of gradient.stops) {
					try {
						fill.addColorStop(clamp(at, 0, 1), color);
					} catch {
						fill.addColorStop(clamp(at, 0, 1), '#ffffff');
					}
				}
				paintContext.fillStyle = fill;
				paintContext.fillRect(0, row, 256, 1);
			});
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint);
		};

		/** The canvas reaches past the grid so tilted plates are not cut off. */
		const measure = () => {
			const margin = Math.ceil(look.tile * 0.7);
			layout.width = Math.max(1, root.clientWidth + margin * 2);
			layout.height = Math.max(1, root.clientHeight + margin * 2);
			layout.ratio = Math.min(devicePixelRatio || 1, 2);
			canvas.style.left = `${-margin}px`;
			canvas.style.top = `${-margin}px`;
			canvas.style.width = `${layout.width}px`;
			canvas.style.height = `${layout.height}px`;
			const width = Math.round(layout.width * layout.ratio);
			const height = Math.round(layout.height * layout.ratio);
			if (canvas.width !== width) canvas.width = width;
			if (canvas.height !== height) canvas.height = height;
			layout.centers = Array.from(root.querySelectorAll<HTMLElement>('[data-glass-icon]')).map((icon) => [
				icon.offsetLeft + icon.offsetWidth / 2 + margin,
				icon.offsetTop + icon.offsetHeight / 2 + margin
			]);
		};

		const applyDom = () => {
			for (let i = 0; i < look.count; i++) {
				const pose = poseOf(tileAt(i), look);
				const glass = glassNodes[i];
				if (glass) {
					glass.style.transform = `translate3d(0, ${pose.liftY.toFixed(2)}px, 0) scale(${pose.glassScale.toFixed(4)})`;
					glass.style.opacity = pose.glassAlpha.toFixed(3);
				}
				const face = faceNodes[i];
				if (face) {
					face.style.transform = `translate3d(0, ${pose.faceY.toFixed(2)}px, 0) scale(${pose.faceScale.toFixed(4)})`;
					face.style.opacity = pose.faceAlpha.toFixed(3);
				}
				const label = labelNodes[i];
				if (label && look.labels === 'always') label.style.opacity = pose.faceAlpha.toFixed(3);
				const card = plateNodes[i];
				if (card) {
					const [sx, sy] = pose.shift;
					const [ox, oy] = pose.offset;
					card.style.transform = `translate(${sx.toFixed(2)}px, ${sy.toFixed(2)}px) scale(${pose.plateScale.toFixed(4)}) rotate(${pose.angle.toFixed(3)}deg) translate(${ox.toFixed(2)}px, ${oy.toFixed(2)}px)`;
					card.style.opacity = pose.plateAlpha.toFixed(3);
				}
			}
		};

		const draw = () => {
			if (!gl) return;
			refreshTextures();
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			if (!look.count) return;
			const size = look.tile;
			gl.uniform2f(uniform.uCanvas, layout.width, layout.height);
			gl.uniform1f(uniform.uExtent, size * 1.08);
			gl.uniform1f(uniform.uSize, size);
			gl.uniform1f(uniform.uRadius, Math.min(look.radius, size / 2));
			gl.uniform1f(uniform.uBevel, look.edge);
			gl.uniform1f(uniform.uSoft, look.soft);
			gl.uniform1f(uniform.uShade, look.shade);
			gl.uniform4f(uniform.uTint, tintRgb[0], tintRgb[1], tintRgb[2], look.tintOpacity);
			gl.uniform1i(uniform.uPlate, plateCodes[look.plate]);
			gl.uniform1f(uniform.uDisc, size * 0.41);
			gl.uniform1f(uniform.uPixel, 1 / layout.ratio);
			const origin = look.plate === 'tilt' ? size / 2 : 0;
			gl.uniform2f(uniform.uOrigin, origin, origin);
			for (let i = 0; i < look.count; i++) {
				const center = layout.centers[i];
				if (!center) continue;
				const pose = poseOf(tileAt(i), look);
				const turn = (-pose.angle * Math.PI) / 180;
				const box = look.plate === 'circle' ? size * 0.82 : size;
				const direction = ((parsed[i]?.angle ?? 180) * Math.PI) / 180;
				const dx = Math.sin(direction);
				const dy = -Math.cos(direction);
				gl.uniform2f(uniform.uCenter, center[0], center[1]);
				gl.uniform1f(uniform.uStrength, look.strength * pose.bend);
				gl.uniform1f(uniform.uSplit, look.split * pose.bend);
				gl.uniform1f(uniform.uShine, look.shine * pose.glow);
				gl.uniform2f(uniform.uLight, pose.light[0], pose.light[1]);
				gl.uniformMatrix2fv(uniform.uTurn, false, [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn)]);
				gl.uniform2f(uniform.uShift, pose.shift[0], pose.shift[1]);
				gl.uniform2f(uniform.uOffset, pose.offset[0], pose.offset[1]);
				gl.uniform1f(uniform.uScale, pose.plateScale);
				gl.uniform1f(uniform.uRow, (i + 0.5) / Math.max(1, parsed.length));
				gl.uniform2f(uniform.uDirection, dx, dy);
				gl.uniform1f(uniform.uSpan, Math.max(1, Math.abs(box * dx) + Math.abs(box * dy)));
				gl.uniform2f(uniform.uLift, 0, pose.liftY);
				gl.uniform1f(uniform.uGlassScale, pose.glassScale);
				gl.uniform1f(uniform.uGlassAlpha, pose.glassAlpha);
				gl.uniform1f(uniform.uPlateAlpha, pose.plateAlpha);
				gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			}
		};

		const tick = (now: number) => {
			frame = 0;
			if (!alive) return;
			const time = now / 1000;
			const dt = before ? Math.min(1 / 30, time - before) : 1 / 60;
			before = time;
			const steps = Math.max(1, Math.ceil(dt * 240));
			const h = dt / steps;
			let moving = false;
			for (let i = 0; i < look.count; i++) {
				const t = tileAt(i);
				if (t.enter.target === 0) {
					if (entered && time >= t.at) t.enter.target = 1;
					else moving ||= entered;
				}
				for (const [name, [stiffness, damping]] of Object.entries(springs)) {
					const s = t[name as keyof typeof springs];
					if (calm) {
						s.value = s.target;
						continue;
					}
					for (let k = 0; k < steps; k++) {
						s.velocity += (stiffness * (s.target - s.value) - damping * s.velocity) * h;
						s.value += s.velocity * h;
					}
					if (Math.abs(s.target - s.value) < 0.0005 && Math.abs(s.velocity) < 0.001) {
						s.value = s.target;
						s.velocity = 0;
					} else moving = true;
				}
			}
			applyDom();
			draw();
			if (moving) frame = requestAnimationFrame(tick);
			else before = 0;
		};

		const wake = () => {
			if (!frame && alive) frame = requestAnimationFrame(tick);
		};

		// the intro plays once the grid first scrolls into view
		const visibility = new IntersectionObserver(
			(entries) => {
				if (entered || !entries.some((entry) => entry.isIntersecting)) return;
				entered = true;
				const time = performance.now() / 1000;
				for (let i = 0; i < look.count; i++) tileAt(i).at = time + i * STAGGER;
				wake();
			},
			{ threshold: 0.15 }
		);
		visibility.observe(root);

		const resizeObserver = new ResizeObserver(() => {
			measure();
			applyDom();
			draw();
		});
		resizeObserver.observe(root);

		const onContextLost = (event: Event) => {
			event.preventDefault();
			gl = null;
			gpu = false;
		};
		canvas.addEventListener('webglcontextlost', onContextLost);

		engine = {
			hover(index, on) {
				const t = tileAt(index);
				t.hover.target = on ? 1 : 0;
				if (!on) t.x.target = t.y.target = t.press.target = 0;
				wake();
			},
			aim(index, x, y) {
				const t = tileAt(index);
				t.x.target = x;
				t.y.target = y;
				wake();
			},
			press(index, on) {
				tileAt(index).press.target = on ? 1 : 0;
				wake();
			},
			sync() {
				measure();
				applyDom();
				draw();
				wake();
			}
		};
		engine.sync();

		return () => {
			alive = false;
			cancelAnimationFrame(frame);
			engine = null;
			visibility.disconnect();
			resizeObserver.disconnect();
			canvas.removeEventListener('webglcontextlost', onContextLost);
			if (gl) {
				gl.deleteTexture(texture);
				gl.deleteBuffer(buffer);
				gl.deleteProgram(program);
				gl.deleteShader(vertexShader);
				gl.deleteShader(fragmentShader);
				gl.getExtension('WEBGL_lose_context')?.loseContext();
			}
		};
	});

	// a change in any prop lays the icons out and draws them again
	$effect(() => {
		void [look, rootStyle, gpu, maps, glassFilter];
		engine?.sync();
	});

	function aim(index: number, event: PointerEvent) {
		if (event.pointerType === 'touch') return;
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
		const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
		engine?.aim(index, clamp(x, -1, 1), clamp(y, -1, 1));
	}

	function keyboardFocus(element: HTMLElement) {
		try {
			return element.matches(':focus-visible');
		} catch {
			return false;
		}
	}
</script>

{#snippet content(value: GlassIconsContent | undefined)}
	{#if typeof value === 'function'}
		{@render value()}
	{:else if value !== undefined && value !== null}
		{value}
	{/if}
{/snippet}

<div
	bind:this={root}
	class={['glass-icons', className]}
	data-intro={intro ? '' : undefined}
	style={rootStyle}
>
	{#if bare && liquid && maps}
		<svg class="defs" aria-hidden="true" focusable="false">
			<filter id={filterId} color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
				<feImage href={maps.refraction} x="0" y="0" width={tile} height={tile} preserveAspectRatio="none" result="map" />
				<!-- one displacement per colour channel; a spread between them gives the rainbow fringe -->
				{#each channels as channel (channel.name)}
					<feDisplacementMap
						in="SourceGraphic"
						in2="map"
						scale={-channel.reach}
						xChannelSelector="R"
						yChannelSelector="G"
						result="shift-{channel.name}"
					/>
					<feColorMatrix in="shift-{channel.name}" type="matrix" values={channel.matrix} result={channel.name} />
				{/each}
				<feBlend in="red" in2="green" mode="screen" result="redGreen" />
				<feBlend in="redGreen" in2="blue" mode="screen" result="glass" />
				{#if frostBlur > 0}
					<feGaussianBlur in="glass" stdDeviation={frostBlur.toFixed(2)} />
				{/if}
			</filter>
		</svg>
	{/if}

	<canvas bind:this={canvas} aria-hidden="true"></canvas>

	{#each items as item, index (item.id ?? index)}
		<svelte:element
			this={item.href ? 'a' : 'button'}
			class={['icon', item.class]}
			data-glass-icon=""
			aria-label={item.label}
			href={item.href}
			target={item.href ? item.target : undefined}
			rel={item.href && item.target === '_blank' ? 'noreferrer' : undefined}
			type={item.href ? undefined : 'button'}
			role={item.href ? 'link' : 'button'}
			onclick={(event: MouseEvent) => item.onClick?.(event)}
			onpointerenter={(event: PointerEvent) => {
				if (event.pointerType !== 'touch') engine?.hover(index, true);
			}}
			onpointermove={(event: PointerEvent) => aim(index, event)}
			onpointerleave={() => engine?.hover(index, false)}
			onpointerdown={() => engine?.press(index, true)}
			onpointerup={() => engine?.press(index, false)}
			onpointercancel={() => engine?.press(index, false)}
			onfocus={(event: FocusEvent) => {
				if (keyboardFocus(event.currentTarget as HTMLElement)) engine?.hover(index, true);
			}}
			onblur={() => engine?.hover(index, false)}
		>
			{#if !gpu && !bare}
				<span bind:this={plateNodes[index]} class="plate {plateMode}" style:background={look.colors[index]}></span>
			{/if}
			<span
				bind:this={glassNodes[index]}
				class="glass"
				style:backdrop-filter={glassFilter}
				style:-webkit-backdrop-filter={glassFilter}
			>
				{#if !gpu && maps}
					<span class="shade" style:background-image="url({maps.shade})"></span>
					<span class="shine" style:background-image="url({maps.shine})"></span>
				{/if}
			</span>
			<span bind:this={faceNodes[index]} class="face">
				<span class="glyph" aria-hidden="true">{@render content(item.icon)}</span>
			</span>
			{#if labelMode !== 'none' && item.label}
				<span bind:this={labelNodes[index]} class="label {labelMode}">{item.label}</span>
			{/if}
		</svelte:element>
	{/each}
</div>

<style>
	.glass-icons {
		position: relative;
		isolation: isolate;
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		box-sizing: border-box;
		margin-inline: auto;
		gap: var(--gi-row-gap) var(--gi-gap);
		max-width: calc(
			var(--gi-columns) * var(--gi-size) + (var(--gi-columns) - 1) * var(--gi-gap)
		);
	}
	.defs {
		position: absolute;
		width: 0;
		height: 0;
		overflow: hidden;
		pointer-events: none;
	}
	canvas {
		position: absolute;
		z-index: 1;
		display: block;
		pointer-events: none;
	}
	.icon {
		position: relative;
		flex: none;
		width: var(--gi-size);
		height: var(--gi-size);
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-decoration: none;
		cursor: pointer;
		outline: none;
		-webkit-tap-highlight-color: transparent;
	}
	.plate,
	.glass,
	.face {
		will-change: transform, opacity;
	}
	.plate {
		position: absolute;
		z-index: 0;
	}
	.plate.tilt {
		inset: 0;
		border-radius: var(--gi-radius);
		transform-origin: bottom right;
		transform: rotate(var(--gi-tilt));
	}
	.plate.offset {
		inset: 0;
		border-radius: var(--gi-radius);
		transform: translate(calc(var(--gi-spread) * 26%), calc(var(--gi-spread) * -26%));
	}
	.plate.circle {
		inset: 9%;
		border-radius: 50%;
		transform: translate(calc(var(--gi-spread) * 29%), calc(var(--gi-spread) * -29%));
	}
	.glass {
		position: absolute;
		inset: 0;
		z-index: 0;
		overflow: hidden;
		border-radius: var(--gi-radius);
		background: linear-gradient(var(--gi-tint), var(--gi-tint));
		box-shadow: 0 12px 24px -14px var(--gi-drop);
	}
	.shade,
	.shine {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background-size: 100% 100%;
		pointer-events: none;
	}
	.shade {
		opacity: var(--gi-shade);
	}
	.shine {
		opacity: var(--gi-shine);
	}
	.face {
		position: absolute;
		inset: 0;
		z-index: 2;
		display: grid;
		place-items: center;
		border-radius: var(--gi-radius);
		pointer-events: none;
	}
	.icon:focus-visible .face {
		outline: 2px solid var(--gi-label);
		outline-offset: 4px;
	}
	.glyph {
		display: grid;
		place-items: center;
		width: 40%;
		height: 40%;
		color: var(--gi-ink);
		filter: drop-shadow(0 1px 3px var(--gi-glyph-shadow));
	}
	/* the icon comes from the consumer, so its svg is not ours to scope */
	.glyph > :global(svg) {
		width: 100%;
		height: 100%;
	}
	.label {
		position: absolute;
		top: calc(100% + 10px);
		left: 50%;
		z-index: 2;
		color: var(--gi-label);
		font-size: 13px;
		font-weight: 500;
		line-height: 1.2;
		white-space: nowrap;
		pointer-events: none;
		transition:
			opacity 0.3s cubic-bezier(0.22, 1, 0.36, 1),
			transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
	}
	.label.always {
		transform: translateX(-50%);
	}
	.label.hover {
		opacity: 0;
		transform: translate(-50%, -4px);
	}
	.icon:hover .label.hover,
	.icon:focus-visible .label.hover {
		opacity: 1;
		transform: translate(-50%, 0);
	}
	/* hidden until the first pose is applied, so nothing flashes before the intro */
	.glass-icons[data-intro] :is(.plate, .glass, .face, .label.always) {
		opacity: 0;
	}
	@media (prefers-reduced-motion: reduce) {
		.label {
			transition: none;
		}
	}
</style>
