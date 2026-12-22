<script module lang="ts">
	import { Mesh, Plane, Program, Renderer, RenderTarget, Texture, Triangle } from 'ogl';

	export type FlexCarouselBend = 'liquid' | 'ribbon' | 'vortex' | 'arch';
	export type FlexCarouselCurl = 'twist' | 'rise' | 'fall';
	export type FlexCarouselIntro = 'rise' | 'bloom' | 'spin' | 'deal' | 'none';
	export type FlexCarouselFit = 'natural' | 'portrait' | 'square' | 'landscape';

	export interface FlexCarouselItem {
		src: string;
		alt?: string;
		title?: string;
		subtitle?: string;
	}

	/** The shape of the invisible glass, one value per lens option. */
	interface Lens {
		lensWidth: number;
		lensHeight: number;
		tilt: number;
		roundness: number;
		bend: number;
		reach: number;
		curl: FlexCarouselCurl;
		dispersion: number;
		liquid: number;
		followCursor: boolean;
	}

	interface Look extends Lens {
		intro: FlexCarouselIntro;
		cardHeight: number;
		gap: number;
		radius: number;
		fit: FlexCarouselFit;
		squeeze: number;
		focusOnClick: boolean;
		autoplay: boolean;
		interval: number;
		captureWheel: boolean;
	}

	interface Slot {
		texture: Texture;
		/** Width over height of the image. */
		aspect: number;
		loaded: boolean;
		failed: boolean;
		/** Fade-in of the image over its placeholder, 0 to 1. */
		ready: number;
		/** Average colour, shown until the image is in. */
		color: number[];
		size: number[];
		dispose: () => void;
	}

	interface Layout {
		cardH: number;
		widths: number[];
		centers: number[];
		gap: number;
		/** Length of one full turn of the row. */
		loop: number;
	}

	interface Hit {
		index: number;
		x0: number;
		x1: number;
		y0: number;
		y1: number;
	}

	interface CardEffect {
		alpha: number;
		x: number;
		y: number;
		scale: number;
	}

	interface IntroEffects {
		sceneAlpha: number;
		strength: number;
		card: ((rel: number) => CardEffect) | null;
	}

	interface Engine {
		wake: () => void;
		setItems: (items: FlexCarouselItem[]) => void;
	}

	const sample = (file: string, title: string, alt: string): FlexCarouselItem => ({
		src: `/effects/demo/${file}.webp`,
		title,
		alt
	});

	const sampleItems: FlexCarouselItem[] = [
		sample('day-sky', 'Langit Senja', 'Langit senja berawan dengan semburat jingga'),
		sample('day-portrait', 'Dermaga Pagi', 'Dermaga panjang menjorok ke laut biru'),
		sample('day-landscape', 'Ladang Bunga', 'Hamparan ladang bunga kuning di bawah langit cerah'),
		sample('night-portrait', 'Dermaga Senja', 'Dermaga berlampu di bawah langit ungu'),
		sample('night-landscape', 'Bulan Purnama', 'Ladang di bawah bulan purnama'),
		sample('night-sky', 'Malam Biru', 'Langit malam biru tua yang berbintang'),
		sample('poster', 'Tirai Ungu', 'Bentuk lengkung berkilau dalam warna ungu')
	];

	const bends: Record<FlexCarouselBend, Lens> = {
		liquid: {
			lensWidth: 0.74,
			lensHeight: 1.18,
			tilt: 62,
			roundness: 1,
			bend: 0.34,
			reach: 0.38,
			curl: 'twist',
			dispersion: 0.45,
			liquid: 0,
			followCursor: false
		},
		ribbon: {
			lensWidth: 0.8,
			lensHeight: 0.8,
			tilt: 0,
			roundness: 1,
			bend: 0.34,
			reach: 0.34,
			curl: 'twist',
			dispersion: 0.4,
			liquid: 0,
			followCursor: false
		},
		vortex: {
			lensWidth: 0.7,
			lensHeight: 0.95,
			tilt: 30,
			roundness: 1,
			bend: 0.46,
			reach: 0.3,
			curl: 'twist',
			dispersion: 0.5,
			liquid: 0,
			followCursor: false
		},
		arch: {
			lensWidth: 0.8,
			lensHeight: 0.8,
			tilt: 0,
			roundness: 1,
			bend: 0.3,
			reach: 0.36,
			curl: 'rise',
			dispersion: 0.4,
			liquid: 0,
			followCursor: false
		}
	};

	const fitAspect: Partial<Record<FlexCarouselFit, number>> = { portrait: 0.75, square: 1, landscape: 4 / 3 };
	// colour taps of the chromatic split
	const taps = 12;
	// the scene is drawn at lower resolution when the box is huge
	const pixelBudget = 4.5e6;
	// seconds
	const introLength: Record<string, number> = { rise: 2.1, bloom: 1.6, spin: 2.2, deal: 1.5, fade: 0.35 };

	/** `value` folded into [-size / 2, size / 2). */
	const wrap = (value: number, size: number) => ((((value + size / 2) % size) + size) % size) - size / 2;
	const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);
	const easeOut = (value: number) => 1 - (1 - clamp01(value)) ** 3;
	const easeOutQuint = (value: number) => 1 - (1 - clamp01(value)) ** 5;
	const easeInOut = (value: number) => {
		const t = clamp01(value);
		return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
	};

	// one image, drawn as a rounded card into the scene texture
	const cardVertex = /* glsl */ `#version 300 es
in vec3 position;
in vec2 uv;
uniform vec4 uRect;
uniform vec2 uResolution;
out vec2 vUv;
out vec2 vLocal;
void main() {
  vUv = uv;
  vLocal = vec2(position.x, -position.y) * uRect.zw;
  vec2 px = uRect.xy + vLocal;
  gl_Position = vec4(px.x / uResolution.x * 2.0 - 1.0, 1.0 - px.y / uResolution.y * 2.0, 0.0, 1.0);
}`;

	const cardFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D tMap;
uniform vec2 uSize;
uniform vec2 uImage;
uniform float uRadius;
uniform float uAlpha;
uniform float uReady;
uniform float uShift;
uniform float uDpr;
uniform vec3 uPlaceholder;
in vec2 vUv;
in vec2 vLocal;
out vec4 fragColor;

float roundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  float sd = roundedBox(vLocal, uSize * 0.5, min(uRadius, min(uSize.x, uSize.y) * 0.5));
  float mask = clamp(0.5 - sd * uDpr, 0.0, 1.0);
  vec2 local = vLocal / uSize + 0.5;
  float cardAspect = uSize.x / uSize.y;
  float imageAspect = uImage.x / max(uImage.y, 1.0);
  vec2 scale = imageAspect > cardAspect ? vec2(cardAspect / imageAspect, 1.0) : vec2(1.0, imageAspect / cardAspect);
  scale /= 1.08;
  vec2 uv = vec2(local.x, 1.0 - local.y);
  uv = (uv - 0.5) * scale + 0.5;
  uv.x += uShift * (1.0 - scale.x) * 0.5;
  vec3 image = texture(tMap, uv).rgb;
  vec3 color = mix(uPlaceholder, image, uReady);
  float alpha = mask * uAlpha;
  fragColor = vec4(color * alpha, alpha);
}`;

	// the glass: a superellipse that pulls the scene sideways and splits its colours
	const lensVertex = /* glsl */ `#version 300 es
in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}`;

	const lensFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D tScene;
uniform vec2 uResolution;
uniform float uDpr;
uniform vec2 uCenter;
uniform vec2 uHalf;
uniform float uAngle;
uniform float uExponent;
uniform float uInner;
uniform float uOuter;
uniform float uFlow;
uniform float uCurl;
uniform float uDispersion;
uniform float uStrength;
uniform float uSceneAlpha;
out vec4 fragColor;

void main() {
  vec2 frag = gl_FragCoord.xy / uDpr;
  vec2 uv = frag / uResolution;
  vec2 rel = frag - vec2(uCenter.x, uResolution.y - uCenter.y);
  float ca = cos(uAngle);
  float sa = sin(uAngle);
  vec2 local = vec2(ca * rel.x + sa * rel.y, -sa * rel.x + ca * rel.y);
  vec2 k = max(abs(local) / uHalf, vec2(1e-5));
  float nd = pow(pow(k.x, uExponent) + pow(k.y, uExponent), 1.0 / uExponent);
  vec2 grad = pow(k, vec2(uExponent - 1.0)) * sign(local) / uHalf * pow(nd, 1.0 - uExponent);
  float glen = max(length(grad), 1e-6);
  float edge = (nd - 1.0) / glen;
  vec2 outward = grad / glen;
  vec2 normal = vec2(ca * outward.x - sa * outward.y, sa * outward.x + ca * outward.y);
  vec2 along = vec2(-normal.y, normal.x);

  float t = clamp((edge + uInner) / (uInner + uOuter), 0.0, 1.0);
  float ramp = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  float slope = 16.0 * t * t * (1.0 - t) * (1.0 - t);
  float reachX = rel.x / (uResolution.x * 0.5);
  float side = smoothstep(0.02, 0.3, abs(reachX)) * (uCurl == 0.0 ? sign(reachX) : uCurl);
  float lift = ramp * side * uFlow * uStrength;
  vec2 swirl = along * along.y * side * slope * uFlow * uStrength * 0.35;
  vec2 drift = vec2(0.0, -lift) - swirl;
  vec2 shifted = uv + drift / uResolution;

  vec2 texels = uResolution * uDpr;
  vec2 gx = dFdx(shifted);
  vec2 gy = dFdy(shifted);
  gx *= min(1.0, 3.0 / max(length(gx * texels), 1e-4));
  gy *= min(1.0, 3.0 / max(length(gy * texels), 1e-4));

  vec4 color = textureGrad(tScene, shifted, gx, gy);
  vec2 spread = vec2(0.0, side * slope * uFlow * uStrength) / uResolution * uDispersion;
  float spreadPx = length(spread * texels);
  if (color.a > 0.002 && spreadPx > 0.25) {
    vec3 base = color.rgb / color.a;
    vec3 sumColor = vec3(0.0);
    vec3 sumWeight = vec3(0.0);
    for (int i = 0; i < ${taps}; i++) {
      float s = (float(i) + 0.5) / float(${taps});
      vec4 c = textureGrad(tScene, shifted + spread * (s - 0.5), gx, gy);
      vec3 w = max(1.0 - abs(vec3(s) - vec3(0.15, 0.5, 0.85)) * 2.6, 0.0) * c.a;
      sumColor += c.rgb * (w / max(c.a, 0.002));
      sumWeight += w;
    }
    vec3 split = mix(base, sumColor / max(sumWeight, vec3(1e-4)), clamp(sumWeight * 2.0, 0.0, 1.0));
    color.rgb = mix(color.rgb, clamp(split, 0.0, 1.0) * color.a, smoothstep(0.25, 1.5, spreadPx));
  }

  fragColor = color * uSceneAlpha;
}`;
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';

	interface Props extends Partial<Lens> {
		items?: FlexCarouselItem[];
		/** A starting shape for the glass; every lens option you pass overrides it. */
		preset?: FlexCarouselBend;
		intro?: FlexCarouselIntro;
		/** Height of a card as a share of the box, 0 to 1. */
		cardHeight?: number;
		/** Space between cards, in px. */
		gap?: number;
		/** Corner radius of the cards, in px. */
		radius?: number;
		/** Force one aspect ratio on every card instead of the image's own. */
		fit?: FlexCarouselFit;
		/** How much the row shrinks while it moves fast, 0 to 1. */
		squeeze?: number;
		/** Click a card to bring it up large. */
		focusOnClick?: boolean;
		autoplay?: boolean;
		/** Seconds between steps of the autoplay. */
		interval?: number;
		/** Show the title and a counter under the row. */
		captions?: boolean;
		/** Turn the page's vertical scrolling into horizontal movement while the pointer is over the row. */
		captureWheel?: boolean;
		onChange?: (index: number, item: FlexCarouselItem) => void;
		onSelect?: (index: number, item: FlexCarouselItem) => void;
		class?: string;
		style?: string;
	}

	let {
		items = sampleItems,
		preset = 'liquid',
		intro = 'rise',
		cardHeight = 0.5,
		gap = 12,
		radius = 0,
		fit = 'natural',
		lensWidth,
		lensHeight,
		tilt,
		roundness,
		bend,
		reach,
		curl,
		dispersion,
		liquid,
		followCursor,
		squeeze = 0.2,
		focusOnClick = true,
		autoplay = false,
		interval = 4,
		captions = true,
		captureWheel = true,
		onChange,
		onSelect,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let active = $state(0);
	// the captions wait for the intro
	let revealed = $state(false);
	let focusOpen = $state(false);
	// what a click would do under the pointer, for the cursor
	let hover = $state<'' | 'open' | 'close'>('');
	let dragging = $state(false);
	// how much the focused card is enlarged, so the captions can make room
	let lift = $state(1);

	const list = $derived(items?.length ? items : sampleItems);
	const listKey = $derived(list.map((item) => item.src).join('|'));

	const look = $derived.by<Look>(() => {
		const base = bends[preset] ?? bends.liquid;
		const own = { lensWidth, lensHeight, tilt, roundness, bend, reach, curl, dispersion, liquid, followCursor };
		return {
			...base,
			// a lens option left out (or null) falls back to the preset
			...Object.fromEntries(Object.entries(own).filter(([, value]) => value != null)),
			intro,
			cardHeight,
			gap,
			radius,
			fit,
			squeeze,
			focusOnClick,
			autoplay,
			interval,
			captureWheel
		};
	});

	let engine: Engine | null = null;

	function mount(): (() => void) | undefined {
		let renderer: Renderer;
		try {
			renderer = new Renderer({
				dpr: Math.min(devicePixelRatio || 1, 2),
				alpha: true,
				premultipliedAlpha: true,
				antialias: false,
				depth: false
			});
		} catch {
			return; // no WebGL: the box stays empty
		}
		const gl = renderer.gl;
		const canvas = gl.canvas as HTMLCanvasElement;
		if (!renderer.isWebgl2) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		gl.clearColor(0, 0, 0, 0);
		canvas.setAttribute('aria-hidden', 'true');
		container.prepend(canvas);

		const cardProgram = new Program(gl, {
			vertex: cardVertex,
			fragment: cardFragment,
			transparent: true,
			depthTest: false,
			depthWrite: false,
			uniforms: {
				tMap: { value: new Texture(gl) },
				uRect: { value: [0, 0, 1, 1] },
				uResolution: { value: [1, 1] },
				uSize: { value: [1, 1] },
				uImage: { value: [1, 1] },
				uRadius: { value: 16 },
				uAlpha: { value: 1 },
				uReady: { value: 0 },
				uShift: { value: 0 },
				uDpr: { value: 1 },
				uPlaceholder: { value: [0.5, 0.5, 0.5] }
			}
		});
		cardProgram.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		const cardMesh = new Mesh(gl, { geometry: new Plane(gl), program: cardProgram });

		// the row is drawn here first, then the glass bends it onto the canvas
		const scene = new RenderTarget(gl, {
			width: 2,
			height: 2,
			depth: false,
			minFilter: gl.LINEAR_MIPMAP_LINEAR,
			magFilter: gl.LINEAR
		});
		const lens = {
			tScene: { value: scene.texture },
			uResolution: { value: [1, 1] },
			uDpr: { value: 1 },
			uCenter: { value: [0, 0] },
			uHalf: { value: [1, 1] },
			uAngle: { value: 0 },
			uExponent: { value: 2 },
			uInner: { value: 60 },
			uOuter: { value: 80 },
			uFlow: { value: 0 },
			uCurl: { value: 0 },
			uDispersion: { value: 0 },
			uStrength: { value: 0 },
			uSceneAlpha: { value: 0 }
		};
		const lensMesh = new Mesh(gl, {
			geometry: new Triangle(gl),
			program: new Program(gl, {
				vertex: lensVertex,
				fragment: lensFragment,
				uniforms: lens,
				depthTest: false,
				depthWrite: false
			})
		});

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const anisotropy = renderer.getExtension('EXT_texture_filter_anisotropic') ? 8 : 0;

		let slots: Slot[] = [];
		let width = 1;
		let height = 1;
		// the row's scroll position, where it is heading, and how fast it is going
		let pos = 0;
		let vel = 0;
		let goal = 0;
		let mode: 'spring' | 'wheel' = 'spring';
		let wheelAt = 0;
		let raf = 0;
		let last = performance.now();
		let visible = true;
		let alive = true;
		let dirty = true;
		let current = -1;
		let touchedAt = -Infinity;
		let autoplayAt = performance.now();
		let focused = false;
		// the row's sideways push, which squashes the glass
		let deform = 0;
		let deformVel = 0;
		let layout: Layout | null = null;
		let resnap = false;
		let resizePending = false;
		let energy = 0;
		let lastPos = 0;
		let hits: Hit[] = [];
		const glass = { x: 0, y: 0, vx: 0, vy: 0, ready: false };
		const pointer = {
			x: 0,
			y: 0,
			over: false,
			down: false,
			id: -1,
			startX: 0,
			startY: 0,
			startPos: 0,
			dragging: false,
			touch: false,
			samples: [] as { x: number; t: number }[]
		};
		const opening = { kind: 'none', t: 0, running: false, done: false, readyAt: 0 };
		// the enlarged card
		const zoom = { index: -1, pending: -1, t: 0, v: 0, target: 0 };

		function loadSlot(item: FlexCarouselItem): Slot {
			const texture = new Texture(gl, {
				generateMipmaps: true,
				minFilter: gl.LINEAR_MIPMAP_LINEAR,
				magFilter: gl.LINEAR,
				anisotropy
			});
			const image = new Image();
			const slot: Slot = {
				texture,
				aspect: 0.8,
				loaded: false,
				failed: false,
				ready: 0,
				color: [0.5, 0.5, 0.5],
				size: [1, 1],
				dispose() {
					image.onload = image.onerror = null;
					gl.deleteTexture(texture.texture);
				}
			};
			image.crossOrigin = 'anonymous';
			image.decoding = 'async';
			image.onload = () => {
				if (!alive || !slots.includes(slot)) return;
				texture.image = image;
				texture.update();
				slot.size = [image.naturalWidth || 1, image.naturalHeight || 1];
				slot.aspect = slot.size[0] / slot.size[1];
				// an 8 x 8 copy gives the average colour for the placeholder
				try {
					const probe = document.createElement('canvas');
					probe.width = probe.height = 8;
					const paint = probe.getContext('2d', { willReadFrequently: true });
					if (paint) {
						paint.drawImage(image, 0, 0, 8, 8);
						const pixels = paint.getImageData(0, 0, 8, 8).data;
						const sum = [0, 0, 0];
						for (let i = 0; i < pixels.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += pixels[i + c];
						slot.color = sum.map((value) => value / 64 / 255);
					}
				} catch {
					slot.color = [0.5, 0.5, 0.5];
				}
				slot.loaded = true;
				dirty = true;
				wake();
			};
			image.onerror = () => {
				if (!alive) return;
				slot.failed = true;
				dirty = true;
				wake();
			};
			image.src = item.src;
			return slot;
		}

		function setItems(next: FlexCarouselItem[]) {
			slots.forEach((slot) => slot.dispose());
			slots = next.map(loadSlot);
			current = -1;
			layout = null;
			resnap = true;
			Object.assign(zoom, { t: 0, v: 0, target: 0, pending: -1 });
			focusOpen = false;
			opening.readyAt = performance.now();
			dirty = true;
			wake();
		}

		function measure(o: Look): Layout {
			const cardH = Math.max(24, o.cardHeight * height);
			const fixed = fitAspect[o.fit];
			const widths = slots.map((slot) => (fixed || slot.aspect) * cardH);
			const centers: number[] = [];
			let cursor = 0;
			for (const w of widths) {
				centers.push(cursor + w / 2);
				cursor += w + o.gap;
			}
			return { cardH, widths, centers, gap: o.gap, loop: Math.max(cursor, 1) };
		}

		function nearest(m: Layout, at: number) {
			let best = 0;
			let bestDistance = Infinity;
			m.centers.forEach((center, i) => {
				const distance = Math.abs(wrap(center - at, m.loop));
				if (distance < bestDistance) [best, bestDistance] = [i, distance];
			});
			return best;
		}

		const snapPoint = (m: Layout, at: number) => at + wrap(m.centers[nearest(m, at)] - at, m.loop);

		/** The same scroll position after the layout changed size. */
		function remap(from: Layout, to: Layout, at: number) {
			const i = nearest(from, at);
			const offset = wrap(at - from.centers[i], from.loop);
			const turns = Math.round((at - offset - from.centers[i]) / from.loop);
			return turns * to.loop + to.centers[i] + offset * (to.widths[i] / from.widths[i]);
		}

		function step(m: Layout, delta: number) {
			let at = snapPoint(m, goal);
			let index = nearest(m, at);
			const n = m.centers.length;
			for (let k = 0; k < Math.abs(delta); k++) {
				const next = (index + (delta > 0 ? 1 : n - 1)) % n;
				const reachBy = m.widths[index] / 2 + m.gap + m.widths[next] / 2;
				at += delta > 0 ? reachBy : -reachBy;
				index = next;
			}
			goal = at;
			mode = 'spring';
			dirty = true;
			wake();
		}

		function jumpTo(m: Layout, index: number) {
			const i = ((index % m.centers.length) + m.centers.length) % m.centers.length;
			goal += wrap(m.centers[i] - goal, m.loop);
			mode = 'spring';
			dirty = true;
			wake();
		}

		function openZoom(index: number) {
			Object.assign(zoom, { index, pending: -1, target: 1 });
			focusOpen = true;
			dirty = true;
			wake();
		}

		/** True when something was open and is now closing. */
		function closeZoom() {
			zoom.pending = -1;
			if (zoom.target === 0) return false;
			zoom.target = 0;
			focusOpen = false;
			dirty = true;
			wake();
			return true;
		}

		const skipIntro = () => {
			if (opening.running) opening.t = 1;
		};

		/** How the intro changes the scene, cards and lens at its current moment. */
		function introEffects(): IntroEffects {
			const t = opening.running ? opening.t : opening.done ? 1 : 0;
			const fx: IntroEffects = { sceneAlpha: 1, strength: 1, card: null };
			if (!opening.done && !opening.running) {
				fx.sceneAlpha = fx.strength = 0;
				return fx;
			}
			if (t >= 1) return fx;
			const farness = (rel: number) => Math.min(Math.abs(rel) / (width * 0.6), 1);
			switch (opening.kind) {
				case 'rise':
					fx.strength = easeInOut((t - 0.3) / 0.65);
					fx.card = (rel) => {
						const local = clamp01((t - farness(rel) * 0.34) / 0.6);
						return {
							alpha: clamp01(local * 4),
							x: 0,
							y: (1 - easeOutQuint(local)) * height * 0.62,
							scale: 0.5 + 0.5 * easeInOut((local - 0.18) / 0.82)
						};
					};
					break;
				case 'bloom':
					fx.strength = easeInOut((t - 0.2) / 0.8);
					fx.card = (rel) => {
						const local = easeOut((t - farness(rel) * 0.25) / 0.55);
						return { alpha: local, x: 0, y: 0, scale: 0.92 + 0.08 * local };
					};
					break;
				case 'spin':
					fx.sceneAlpha = easeOut(t / 0.25);
					fx.strength = easeOut((t - 0.55) / 0.45);
					break;
				case 'deal':
					fx.strength = easeOut((t - 0.45) / 0.5);
					fx.card = (rel) => {
						const spread = farness(rel) * 0.3;
						const local = easeOut((t - 0.12 - spread) / 0.5);
						return { alpha: easeOut((t - spread) / 0.12), x: -rel * (1 - local), y: 0, scale: 1 };
					};
					break;
				default:
					fx.sceneAlpha = fx.strength = easeOut(t);
			}
			return fx;
		}

		function beginIntro(o: Look, m: Layout) {
			const kind = still && o.intro !== 'none' ? 'fade' : o.intro;
			opening.kind = introLength[kind] ? kind : 'none';
			opening.running = opening.kind !== 'none';
			opening.done = !opening.running;
			opening.t = 0;
			if (opening.done) revealed = true;
			if (opening.kind === 'spin') {
				// start far off and let the spring bring the row in
				const distance = m.loop * 1.6 + width;
				pos = goal + distance;
				vel = -distance * 3;
				mode = 'spring';
			}
		}

		function resize() {
			width = Math.max(1, container.clientWidth);
			height = Math.max(1, container.clientHeight);
			renderer.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(pixelBudget / (width * height)));
			renderer.setSize(width, height);
			scene.setSize(Math.max(2, Math.round(width * renderer.dpr)), Math.max(2, Math.round(height * renderer.dpr)));
			lens.tScene.value = scene.texture;
			dirty = true;
		}

		function frame(now: number) {
			raf = 0;
			if (resizePending) {
				resizePending = false;
				resize();
			}
			if (!alive) return;
			const o = look;
			const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
			last = now;
			if (!slots.length) {
				if (visible) raf = requestAnimationFrame(frame);
				return;
			}

			const m = measure(o);
			const n = slots.length;
			let animating = false;

			if (resnap) {
				goal = snapPoint(m, goal);
				pos = goal;
				vel = 0;
				resnap = false;
			} else if (layout && layout.loop !== m.loop) {
				pos = remap(layout, m, pos);
				goal = remap(layout, m, goal);
				pointer.startPos = pos + (pointer.x - pointer.startX);
				animating = true;
			}
			layout = m;

			// the intro starts once every image is in, or after a while regardless
			if (!opening.running && !opening.done) {
				if (slots.every((slot) => slot.loaded || slot.failed) || now - opening.readyAt > 3500) {
					goal = snapPoint(m, goal);
					pos = goal;
					beginIntro(o, m);
				}
			}
			if (opening.running) {
				opening.t = Math.min(1, opening.t + dt / (introLength[opening.kind] || 1));
				if (opening.t >= 1) {
					opening.running = false;
					opening.done = true;
					revealed = true;
				}
				animating = true;
			}

			if (mode === 'wheel' && now - wheelAt > 150) {
				goal = snapPoint(m, goal);
				mode = 'spring';
			}
			if (pointer.dragging) {
				animating = true;
			} else {
				const spinning = opening.running && opening.kind === 'spin';
				const stiffness = spinning ? 9 : mode === 'wheel' ? 80 : 55;
				const damping = 2 * Math.sqrt(stiffness);
				const steps = Math.ceil(dt * 240);
				const h = dt / steps;
				for (let i = 0; i < steps; i++) {
					vel += (stiffness * (goal - pos) - damping * vel) * h;
					pos += vel * h;
				}
				if (Math.abs(goal - pos) < 0.05 && Math.abs(vel) < 0.5) {
					pos = goal;
					vel = 0;
				} else {
					animating = true;
				}
			}

			// keep the numbers small: shift whole turns out of pos
			if (Math.abs(pos) > m.loop * 8) {
				const shift = Math.round(pos / m.loop) * m.loop;
				pos -= shift;
				goal -= shift;
				pointer.startPos -= shift;
			}

			const centered = nearest(m, pos);
			if (centered !== current) {
				current = centered;
				active = centered;
				onChange?.(centered, list[centered]);
			}

			// a card was clicked while off-centre: it opens once it has arrived
			if (zoom.pending >= 0 && mode === 'spring' && Math.abs(goal - pos) < 1.5 && Math.abs(vel) < 30) {
				if (centered === zoom.pending) openZoom(centered);
				else zoom.pending = -1;
			}

			if (
				o.autoplay &&
				!still &&
				opening.done &&
				zoom.target === 0 &&
				zoom.t < 0.01 &&
				!pointer.over &&
				!pointer.down &&
				!focused &&
				mode === 'spring' &&
				Math.abs(goal - pos) < 1 &&
				now - touchedAt > 3000 &&
				now - autoplayAt > o.interval * 1000
			) {
				autoplayAt = now;
				step(m, 1);
			}
			if (o.autoplay && !still) animating = true;

			// how fast the row is moving, 0 to 1
			const travel = Math.abs(pos - lastPos) / dt;
			lastPos = pos;
			const energyGoal = still ? 0 : Math.min(travel / 2600, 1);
			energy += (energyGoal - energy) * (1 - Math.exp(-dt / (energyGoal > energy ? 0.07 : 0.35)));
			if (energy > 0.001) animating = true;

			const liquidAmount = still ? 0 : o.liquid;
			const push = Math.max(-1, Math.min(1, vel / 2200));
			const deformStiffness = 120;
			const deformDamping = 2 * Math.sqrt(deformStiffness) * 0.32;
			deformVel += (deformStiffness * (push - deform) - deformDamping * deformVel) * dt;
			deform += deformVel * dt;
			if (Math.abs(deform) > 0.0005 || Math.abs(deformVel) > 0.005) animating = true;

			const zoomStiffness = 64;
			zoom.v += (zoomStiffness * (zoom.target - zoom.t) - 2 * Math.sqrt(zoomStiffness) * zoom.v) * dt;
			zoom.t += zoom.v * dt;
			if (Math.abs(zoom.target - zoom.t) < 0.0005 && Math.abs(zoom.v) < 0.001) {
				zoom.t = zoom.target;
				zoom.v = 0;
			} else {
				animating = true;
			}
			const zoomAmount = clamp01(zoom.t);
			const zoomEase = easeInOut(zoomAmount);
			const zoomW = zoom.index >= 0 && zoom.index < n ? m.widths[zoom.index] : m.cardH;
			const zoomScale = Math.max(1, Math.min(1.3, (height * 0.84) / m.cardH, (width * 0.92) / zoomW));
			const nextLift = 1 + (zoomScale - 1) * zoomEase;
			if (Math.abs(nextLift - lift) > 0.0005) lift = nextLift;

			const fx = introEffects();

			const homeX = width / 2;
			const homeY = height / 2;
			const following = o.followCursor && pointer.over && !pointer.dragging && !pointer.touch && zoom.target === 0;
			const aimX = following ? pointer.x : homeX;
			const aimY = following ? pointer.y : homeY;
			if (!glass.ready) {
				glass.x = homeX;
				glass.y = homeY;
				glass.ready = true;
			}
			const glassStiffness = 110;
			const glassDamping = 2 * Math.sqrt(glassStiffness) * 0.8;
			glass.vx += (glassStiffness * (aimX - glass.x) - glassDamping * glass.vx) * dt;
			glass.vy += (glassStiffness * (aimY - glass.y) - glassDamping * glass.vy) * dt;
			glass.x += glass.vx * dt;
			glass.y += glass.vy * dt;
			if (Math.abs(aimX - glass.x) + Math.abs(aimY - glass.y) > 0.2 || Math.abs(glass.vx) + Math.abs(glass.vy) > 0.5)
				animating = true;

			const cardH = m.cardH;
			let halfW = (o.lensWidth * width) / 2;
			let halfH = (o.lensHeight * width) / 2;
			const squash = Math.abs(deform) * liquidAmount;
			halfW *= 1 + squash * 0.16;
			halfH *= 1 - squash * 0.08;
			const glassX = glass.x - deform * 14 * liquidAmount;

			for (const slot of slots) {
				if (slot.loaded && slot.ready < 1) {
					slot.ready = Math.min(1, slot.ready + dt / 0.45);
					animating = true;
				}
			}

			if (dirty || animating || pointer.dragging) {
				dirty = false;
				hits = [];
				const dpr = renderer.dpr;
				cardProgram.uniforms.uResolution.value = [width, height];
				cardProgram.uniforms.uDpr.value = dpr;
				cardProgram.uniforms.uRadius.value = o.radius;
				const shrink = 1 - clamp01(o.squeeze) * energy;

				// every copy of every card that can be on screen, with its place and size
				const draws: { i: number; rel: number; x: number; y: number; cw: number; ch: number; alpha: number }[] = [];
				for (let i = 0; i < n; i++) {
					const w = m.widths[i];
					const baseRel = wrap(m.centers[i] - pos, m.loop);
					for (let k = -3; k <= 3; k++) {
						const rel = baseRel + k * m.loop;
						if (Math.abs(rel) - w / 2 > width + 40) continue;
						const own = fx.card?.(rel);
						let x = homeX + rel + (own ? own.x : 0);
						let scale = shrink * (own ? own.scale : 1);
						let alpha = own ? own.alpha : 1;
						if (zoomAmount > 0) {
							if (i === zoom.index && Math.abs(rel) < w) {
								scale *= 1 + (zoomScale - 1) * zoomEase;
							} else {
								// the others slide away and fade, the farther ones first
								const order = Math.min(Math.abs(rel) / width, 1) * 0.25;
								const part = easeInOut(zoomAmount * 1.25 - order);
								x += Math.sign(rel) * part * width * 0.7;
								alpha *= 1 - part;
							}
						}
						const cw = w * scale;
						if (alpha <= 0.001 || x + cw / 2 < -40 || x - cw / 2 > width + 40) continue;
						draws.push({ i, rel, x, y: homeY + (own ? own.y : 0), cw, ch: cardH * scale, alpha });
					}
				}
				// far cards first, so the middle one is on top
				draws.sort((a, b) => Math.abs(b.rel) - Math.abs(a.rel));
				let first = true;
				for (const d of draws) {
					const slot = slots[d.i];
					const u = cardProgram.uniforms;
					u.tMap.value = slot.texture;
					u.uRect.value = [d.x, d.y, d.cw + 2, d.ch + 2];
					u.uSize.value = [d.cw, d.ch];
					u.uImage.value = slot.size;
					u.uAlpha.value = d.alpha;
					u.uReady.value = slot.ready;
					u.uShift.value = still ? 0 : Math.max(-1, Math.min(1, d.rel / (width * 0.75)));
					u.uPlaceholder.value = slot.color;
					renderer.render({ scene: cardMesh, target: scene, clear: first });
					first = false;
					hits.push({
						index: d.i,
						x0: d.x - d.cw / 2,
						x1: d.x + d.cw / 2,
						y0: d.y - d.ch / 2,
						y1: d.y + d.ch / 2
					});
				}
				if (first) {
					renderer.bindFramebuffer(scene);
					gl.viewport(0, 0, scene.width, scene.height);
					gl.clear(gl.COLOR_BUFFER_BIT);
				}
				renderer.bindFramebuffer();
				scene.texture.bind();
				gl.generateMipmap(gl.TEXTURE_2D);

				const spanW = Math.max(halfW, 1);
				const spanH = Math.max(halfH, 1);
				const inner = Math.max(4, o.reach * (spanW + spanH) * 0.5);
				lens.uResolution.value = [width, height];
				lens.uDpr.value = dpr;
				lens.uCenter.value = [glassX, glass.y];
				lens.uHalf.value = [spanW, spanH];
				lens.uAngle.value = (o.tilt * Math.PI) / 180;
				lens.uExponent.value = 2 + (1 - clamp01(o.roundness)) ** 1.5 * 10;
				lens.uInner.value = inner;
				lens.uOuter.value = inner * 1.6;
				lens.uFlow.value = o.bend * (spanW + spanH) * 0.45;
				lens.uCurl.value = o.curl === 'rise' ? 1 : o.curl === 'fall' ? -1 : 0;
				lens.uDispersion.value = o.dispersion * 0.12 * (1 + Math.abs(deform) * liquidAmount * 1.2);
				lens.uStrength.value = fx.strength * (1 - zoomEase);
				lens.uSceneAlpha.value = fx.sceneAlpha;
				renderer.render({ scene: lensMesh });
			}

			let wanted: typeof hover = '';
			if (pointer.over && !pointer.dragging && opening.done && o.focusOnClick) {
				if (zoom.target > 0) wanted = 'close';
				else if (hitAt(pointer.x, pointer.y)) wanted = 'open';
			}
			if (wanted !== hover) hover = wanted;

			if (visible && (animating || !opening.done || dirty || pointer.down)) raf = requestAnimationFrame(frame);
		}

		function wake() {
			if (raf || !visible || !alive) return;
			last = performance.now();
			raf = requestAnimationFrame(frame);
		}

		const local = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			return [event.clientX - rect.left, event.clientY - rect.top];
		};
		const hitAt = (x: number, y: number) => hits.find((h) => x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1);

		function onPointerDown(event: PointerEvent) {
			if (event.button > 0) return;
			skipIntro();
			const [x, y] = local(event);
			Object.assign(pointer, {
				down: true,
				id: event.pointerId,
				touch: event.pointerType === 'touch',
				startX: x,
				startY: y,
				x,
				y,
				startPos: pos,
				dragging: false,
				samples: [{ x, t: performance.now() }]
			});
			touchedAt = performance.now();
			// a catch of a moving row stops it where it is
			if (Math.abs(vel) > 40) {
				goal = pos;
				vel = 0;
			}
			dirty = true;
			wake();
		}

		function onPointerMove(event: PointerEvent) {
			const [x, y] = local(event);
			pointer.x = x;
			pointer.y = y;
			pointer.over = true;
			if (pointer.down && event.pointerId === pointer.id) {
				const dx = x - pointer.startX;
				const dy = y - pointer.startY;
				const slop = pointer.touch ? 10 : 5;
				if (!pointer.dragging) {
					// a vertical swipe on touch is a page scroll, not a drag
					if (pointer.touch && Math.abs(dy) > slop && Math.abs(dy) > Math.abs(dx)) {
						pointer.down = false;
						return;
					}
					if (Math.abs(dx) > slop) {
						pointer.dragging = dragging = true;
						pointer.startX = x;
						pointer.startPos = pos;
						closeZoom();
						try {
							container.setPointerCapture(event.pointerId);
						} catch {
							// the drag works without capture
						}
					}
				}
				if (pointer.dragging) {
					pos = goal = pointer.startPos - (x - pointer.startX);
					vel = 0;
					const now = performance.now();
					pointer.samples.push({ x, t: now });
					while (pointer.samples.length > 2 && now - pointer.samples[0].t > 100) pointer.samples.shift();
				}
			}
			dirty = true;
			wake();
		}

		function onPointerUp(event: PointerEvent) {
			if (!pointer.down || event.pointerId !== pointer.id) return;
			pointer.down = false;
			dragging = false;
			const m = measure(look);
			touchedAt = performance.now();
			if (pointer.dragging) {
				pointer.dragging = false;
				const now = performance.now();
				const first = pointer.samples[0];
				const latest = pointer.samples[pointer.samples.length - 1];
				let velocity = 0;
				if (first && latest && latest.t > first.t && now - latest.t < 70)
					velocity = -((latest.x - first.x) / (latest.t - first.t)) * 1000;
				vel = velocity;
				// glide on with the throw, then settle on a card
				goal = snapPoint(m, pos + velocity * 0.32);
				if (Math.abs(velocity) > 400 && Math.abs(goal - pos) < 1) step(m, velocity > 0 ? 1 : -1);
				mode = 'spring';
				wake();
				return;
			}
			if (closeZoom()) return;
			const [x, y] = local(event);
			const hit = hitAt(x, y);
			if (!hit) return;
			if (hit.index === current && Math.abs(goal - pos) < 2) {
				onSelect?.(hit.index, list[hit.index]);
				if (look.focusOnClick) openZoom(hit.index);
			} else {
				goal = snapPoint(m, pos + (hit.x0 + hit.x1) / 2 - width / 2);
				mode = 'spring';
				if (look.focusOnClick) zoom.pending = hit.index;
				wake();
			}
		}

		function onPointerLeave() {
			pointer.over = false;
			dirty = true;
			wake();
		}

		function onPointerCancel() {
			pointer.down = pointer.dragging = dragging = false;
			goal = snapPoint(measure(look), pos);
			mode = 'spring';
			wake();
		}

		function onWheel(event: WheelEvent) {
			if (event.ctrlKey) return;
			let dx = event.deltaX;
			let dy = event.deltaY;
			if (event.shiftKey && Math.abs(dx) < Math.abs(dy)) [dx, dy] = [dy, 0];
			const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
			const horizontal = Math.abs(dx) > Math.abs(dy);
			if (!horizontal && !look.captureWheel) return;
			event.preventDefault();
			skipIntro();
			touchedAt = performance.now();
			if (closeZoom()) return;
			goal += Math.max(-120, Math.min(120, (horizontal ? dx : dy) * unit)) * 1.25;
			mode = 'wheel';
			wheelAt = performance.now();
			wake();
		}

		function onKeyDown(event: KeyboardEvent) {
			const m = measure(look);
			const stepBy = (delta: number) => {
				skipIntro();
				closeZoom();
				touchedAt = performance.now();
				step(m, delta);
			};
			switch (event.key) {
				case 'ArrowRight':
				case 'ArrowDown':
					event.preventDefault();
					stepBy(1);
					break;
				case 'ArrowLeft':
				case 'ArrowUp':
					event.preventDefault();
					stepBy(-1);
					break;
				case 'Home':
				case 'End':
					event.preventDefault();
					closeZoom();
					jumpTo(m, event.key === 'Home' ? 0 : slots.length - 1);
					break;
				case 'Escape':
					if (closeZoom()) event.preventDefault();
					break;
				case 'Enter':
				case ' ':
					event.preventDefault();
					if (closeZoom() || current < 0) return;
					onSelect?.(current, list[current]);
					if (look.focusOnClick) openZoom(current);
			}
		}

		const onFocus = () => (focused = true);
		const onBlur = () => (focused = false);
		const onVisibility = () => !document.hidden && wake();
		const onResize = () => {
			resizePending = true;
			wake();
		};

		container.addEventListener('pointerdown', onPointerDown);
		container.addEventListener('pointermove', onPointerMove);
		container.addEventListener('pointerup', onPointerUp);
		container.addEventListener('pointerleave', onPointerLeave);
		container.addEventListener('pointercancel', onPointerCancel);
		container.addEventListener('wheel', onWheel, { passive: false });
		container.addEventListener('keydown', onKeyDown);
		container.addEventListener('focus', onFocus);
		container.addEventListener('blur', onBlur);
		document.addEventListener('visibilitychange', onVisibility);

		const resizeObserver = new ResizeObserver(onResize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			wake();
		});
		intersection.observe(container);

		engine = {
			wake: () => {
				dirty = true;
				wake();
			},
			setItems
		};

		resize();
		setItems(list);

		return () => {
			alive = visible = false;
			engine = null;
			cancelAnimationFrame(raf);
			resizeObserver.disconnect();
			intersection.disconnect();
			container.removeEventListener('pointerdown', onPointerDown);
			container.removeEventListener('pointermove', onPointerMove);
			container.removeEventListener('pointerup', onPointerUp);
			container.removeEventListener('pointerleave', onPointerLeave);
			container.removeEventListener('pointercancel', onPointerCancel);
			container.removeEventListener('wheel', onWheel);
			container.removeEventListener('keydown', onKeyDown);
			container.removeEventListener('focus', onFocus);
			container.removeEventListener('blur', onBlur);
			document.removeEventListener('visibilitychange', onVisibility);
			slots.forEach((slot) => slot.dispose());
			slots = [];
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			canvas.remove();
		};
	}

	// a changed option redraws; these come before the mount so they find no engine on the first run
	$effect(() => {
		void look;
		untrack(() => engine?.wake());
	});

	$effect(() => {
		void listKey;
		untrack(() => engine?.setItems(list));
	});

	onMount(mount);

	const pad = (value: number) => String(value).padStart(2, '0');
	const shown = $derived(list[active] ?? list[0]);
	const label = $derived(shown ? shown.title || shown.alt || `Gambar ${active + 1}` : '');
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	bind:this={container}
	class={['flex-carousel', className]}
	{style}
	style:--flex-carousel-half="{Math.min(Math.max(cardHeight, 0.05), 1) * 50}%"
	style:--flex-carousel-lift={lift.toFixed(4)}
	data-hover={hover || undefined}
	data-dragging={dragging || undefined}
	role="region"
	aria-roledescription="carousel"
	aria-label="Carousel gambar"
	tabindex="0"
>
	{#if captions && shown && revealed}
		<div class="captions" aria-hidden="true">
			{#key active}
				<span class="title">
					{shown.title || shown.alt}
					{#if shown.subtitle}<span class="subtitle">{shown.subtitle}</span>{/if}
				</span>
			{/key}
			<span class="counter" data-hidden={focusOpen ? '' : undefined}>
				<span class="digits">
					{#each pad(active + 1).split('') as digit, index (index)}
						<span class="digit">
							<span class="column" style:transform="translateY({-Number(digit) * 10}%)">
								{#each '0123456789' as n (n)}
									<span>{n}</span>
								{/each}
							</span>
						</span>
					{/each}
				</span>
				<span class="slash">/</span>
				<span>{pad(list.length)}</span>
			</span>
		</div>
	{/if}
	<div class="sr-only" aria-live="polite" aria-atomic="true">
		{`${label}, ${active + 1} dari ${list.length}`}
	</div>
</div>

<style>
	.flex-carousel {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		overscroll-behavior: contain;
		outline: none;
		cursor: grab;
		touch-action: pan-y;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
	}
	.flex-carousel:focus-visible {
		box-shadow: inset 0 0 0 2px rgb(25 179 120 / 0.55);
	}
	.flex-carousel[data-hover='open'] {
		cursor: zoom-in;
	}
	.flex-carousel[data-hover='close'] {
		cursor: zoom-out;
	}
	.flex-carousel[data-dragging] {
		cursor: grabbing;
	}
	/* the canvas is added from script */
	.flex-carousel > :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}
	/* sits under the row; the lift keeps it clear of a card that is enlarged */
	.captions {
		position: absolute;
		inset-inline: 0;
		top: calc(50% + var(--flex-carousel-half) * var(--flex-carousel-lift, 1) + 22px);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding-inline: 16px;
		text-align: center;
		pointer-events: none;
		animation: reveal 900ms ease both;
	}
	.title {
		display: flex;
		flex-direction: column;
		align-items: center;
		max-width: 100%;
		font-size: 15px;
		font-weight: 500;
		line-height: 1.35;
		animation: rise 520ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.subtitle {
		font-weight: 400;
		opacity: 0.6;
	}
	.counter {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		line-height: 1;
		opacity: 0.5;
		transition: opacity 400ms;
	}
	.counter[data-hidden] {
		opacity: 0;
	}
	.digits {
		display: inline-flex;
	}
	/* each digit is a strip of 0 to 9 that slides */
	.digit {
		display: inline-block;
		height: 1em;
		overflow: hidden;
	}
	.column {
		display: flex;
		flex-direction: column;
		transition: transform 600ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.column > span {
		height: 1em;
	}
	.slash {
		opacity: 0.6;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}
	@keyframes reveal {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.captions,
		.title {
			animation: none;
		}
		.column {
			transition: none;
		}
	}
</style>
