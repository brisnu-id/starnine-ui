<script module lang="ts">
	export type GalaxyDirection = 'forward' | 'backward';

	type Linked = { program: WebGLProgram; at: Record<string, WebGLUniformLocation | null> };
	// a shader variant is compiled on first need; `linked` fills in once the driver is done
	type Variant = { program: WebGLProgram | null; linked: Linked | null; done: boolean };

	const MAX_LAYERS = 8;
	const MAX_COLORS = 4;
	const INTRO_SECONDS = 2.2;
	const NU_STARS = ['#e9fbf3', '#a3eccb', '#6fddad', '#3dca8f'];

	const vertex = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	const fragment = `#version 300 es
precision highp float;
precision highp int;
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uFocal;
uniform vec2 uRotation;
uniform float uGloss;
uniform float uDepth;
uniform float uDensity;
uniform float uHueShift;
uniform float uSpeed;
uniform vec2 uMouse;
uniform float uStarGlow;
uniform float uFlareGain;
uniform float uSquash;
uniform float uSaturation;
uniform float uMouseRepulsion;
uniform float uTwinkleIntensity;
uniform float uRotationAngle;
uniform float uRepulsionStrength;
uniform float uMouseActiveFactor;
uniform float uAutoCenterRepulsion;
uniform int uLayers;
uniform vec3 uColors[${MAX_COLORS}];
uniform int uColorCount;
uniform float uWarp;
uniform float uReveal;
uniform float uMode;
uniform vec3 uBackground;
uniform float uOpacity;
out vec4 outColor;

#define STAR_COLOR_CUTOFF 0.2
#define MAT45 mat2(0.7071, -0.7071, 0.7071, 0.7071)
#define PERIOD 3.0

float Hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float tri(float x) {
  return abs(fract(x) * 2.0 - 1.0);
}

float tris(float x) {
  float t = fract(x);
  return 1.0 - smoothstep(0.0, 1.0, abs(2.0 * t - 1.0));
}

float trisn(float x) {
  float t = fract(x);
  return 2.0 * (1.0 - smoothstep(0.0, 1.0, abs(2.0 * t - 1.0))) - 1.0;
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

float Star(vec2 uv, float flare, vec2 radial, float invReach) {
#ifdef WARP
  float along = dot(uv, radial);
  float d = sqrt(max(dot(uv, uv) - uSquash * along * along, 0.0));
#else
  float d = length(uv);
#endif
  float m = uStarGlow / d;
  float rays = smoothstep(0.0, 1.0, 1.0 - abs(uv.x * uv.y * 1000.0));
  m += rays * flare * uFlareGain;
  uv *= MAT45;
  rays = smoothstep(0.0, 1.0, 1.0 - abs(uv.x * uv.y * 1000.0));
  m += rays * 0.3 * flare * uFlareGain;
  m *= smoothstep(1.0, 0.2, d * invReach);
#ifdef WARP
  m *= mix(1.0, smoothstep(1.0, 0.55, length(uv) * invReach), min(uWarp * 4.0, 1.0));
#endif
  return m;
}

vec3 StarLayer(vec2 uv, vec2 radial, vec2 repelAt, float pushCells, float spread) {
  vec3 col = vec3(0.0);
  vec2 gv = fract(uv) - 0.5;
  vec2 id = floor(uv);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offset = vec2(float(x), float(y));
      vec2 si = id + offset;
      float seed = Hash21(si);
      float size = fract(seed * 345.32);
      float glossLocal = tri(uGloss / (PERIOD * seed + 1.0));
      float flareSize = smoothstep(0.9, 1.0, size) * glossLocal;

#ifdef PALETTE
      float pick = Hash21(si + 7.0) * float(uColorCount);
      vec3 base = uColors[int(min(floor(pick), float(uColorCount - 1)))];
#else
      float red = smoothstep(STAR_COLOR_CUTOFF, 1.0, Hash21(si + 1.0)) + STAR_COLOR_CUTOFF;
      float blu = smoothstep(STAR_COLOR_CUTOFF, 1.0, Hash21(si + 3.0)) + STAR_COLOR_CUTOFF;
      float grn = min(red, blu) * seed;
      vec3 base = vec3(red, grn, blu);
      float hue = atan(base.g - base.r, base.b - base.r) / (2.0 * 3.14159) + 0.5;
      hue = fract(hue + uHueShift / 360.0);
      float sat = length(base - vec3(dot(base, vec3(0.299, 0.587, 0.114)))) * uSaturation;
      float val = max(max(base.r, base.g), base.b);
      base = hsv2rgb(vec3(hue, sat, val));
#endif

      vec2 pad = vec2(tris(seed * 34.0 + uTime * uSpeed / 10.0), tris(seed * 38.0 + uTime * uSpeed / 30.0)) - 0.5;
      vec2 shift = vec2(0.0);
      float invReach = 1.0;
#ifdef REPEL
      vec2 away = si + 0.5 + pad - repelAt;
      float dist = length(away);
      float q = dist * spread;
      float cells = pushCells * exp(-q * q);
      float moved = cells * inversesqrt(1.0 + cells * cells * 2.78);
      shift = away * (moved / max(dist, 0.0001));
      invReach = 1.0 / (1.0 - moved);
#endif
      float star = Star(gv - offset - pad - shift, flareSize, radial, invReach);
      float twinkle = trisn(uTime * uSpeed + seed * 6.2831) * 0.5 + 1.0;
      twinkle = mix(1.0, twinkle, uTwinkleIntensity);
      col += star * twinkle * size * base;
    }
  }
  return col;
}

void main() {
  vec2 focalPx = uFocal * uResolution;
  vec2 uv = (gl_FragCoord.xy - focalPx) / uResolution.y;
  vec2 mouseNorm = uMouse - vec2(0.5);

  vec2 repelAt = vec2(0.0);
  float strength = 0.0;
  float push = 0.0;
  if (uAutoCenterRepulsion > 0.0) {
    strength = uAutoCenterRepulsion;
    push = strength * 0.05;
  } else if (uMouseRepulsion > 0.5) {
    repelAt = (uMouse * uResolution - focalPx) / uResolution.y;
    strength = max(uRepulsionStrength, 0.0);
    push = strength * 0.05 * uMouseActiveFactor;
  } else {
    uv += mouseNorm * 0.1 * uMouseActiveFactor;
  }
  float radius = 0.16 + 0.04 * strength;

  vec2 radial = length(uv) > 0.0001 ? normalize(uv) : vec2(1.0, 0.0);
  float angle = uRotationAngle;
  uv = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * uv;
  uv = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * uv;
  radial = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * radial;
  radial = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * radial;
  repelAt = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * repelAt;
  repelAt = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * repelAt;

  vec3 col = vec3(0.0);
  float layers = float(uLayers);
  for (int k = 0; k < ${MAX_LAYERS}; k++) {
    if (k >= uLayers) break;
    float i = float(k) / layers;
    float depth = fract(i + uDepth);
    float scale = mix(20.0 * uDensity, 0.5 * uDensity, depth);
    float fade = depth * smoothstep(1.0, 0.9, depth);
    vec2 offset = vec2(i * 453.32);
    col += StarLayer(uv * scale + offset, radial, repelAt * scale + offset, push * scale, 1.0 / (scale * radius)) * fade;
  }
  col *= uReveal;

  if (uMode > 1.5) {
    vec3 lit = col * smoothstep(0.0, 0.3, length(col));
    float energy = max(max(lit.r, lit.g), lit.b);
    vec3 tint = lit / max(energy, 0.0001);
    vec3 ink = tint * (0.16 / max(dot(tint, vec3(0.2126, 0.7152, 0.0722)), 0.16));
    float coverage = pow(min(energy * 1.3, 1.0), 1.3) * 0.92 * uOpacity;
    outColor = uMode > 2.5 ? vec4(ink * coverage, coverage) : vec4(mix(uBackground, ink, coverage), 1.0);
  } else if (uMode > 0.5) {
    float alpha = min(smoothstep(0.0, 0.3, length(col)), 1.0) * uOpacity;
    outColor = vec4(col * alpha, alpha);
  } else {
    outColor = vec4(mix(uBackground, col, uOpacity), 1.0);
  }
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	// shader variants differ by #defines so the common case stays cheap
	const variantKey = (palette: boolean, repel: boolean, warp: boolean) =>
		(palette ? 4 : 0) + (repel ? 2 : 0) + (warp ? 1 : 0);

	function startVariant(
		gl: WebGL2RenderingContext,
		palette: boolean,
		repel: boolean,
		warp: boolean
	) {
		const defines = [palette && 'PALETTE', repel && 'REPEL', warp && 'WARP']
			.filter(Boolean)
			.map((name) => `#define ${name}\n`)
			.join('');
		const program = gl.createProgram();
		const vs = gl.createShader(gl.VERTEX_SHADER);
		const fs = gl.createShader(gl.FRAGMENT_SHADER);
		if (!program || !vs || !fs) return null;
		gl.shaderSource(vs, vertex);
		// the defines go right after the #version line
		gl.shaderSource(fs, fragment.replace('\n', `\n${defines}`));
		gl.compileShader(vs);
		gl.compileShader(fs);
		gl.attachShader(program, vs);
		gl.attachShader(program, fs);
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		gl.deleteShader(vs);
		gl.deleteShader(fs);
		return program;
	}

	function finishVariant(gl: WebGL2RenderingContext, program: WebGLProgram): Linked | null {
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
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
		/** Where the flight points to, as a share of the box (0 to 1 on each axis). */
		focal?: [number, number];
		/** Rotation of the field as [cos, sin]. */
		rotation?: [number, number];
		/** Speed of the flight; the field drifts and shimmers faster the higher it is. */
		starSpeed?: number;
		/** Number of stars per layer. */
		density?: number;
		/** Hue offset in degrees, used when no `starColors` are given. */
		hueShift?: number;
		/** Freeze the stars. */
		disableAnimation?: boolean;
		/** Overall speed of the flight, twinkle and shimmer. */
		speed?: number;
		mouseInteraction?: boolean;
		glowIntensity?: number;
		/** Colour saturation of the natural stars, used when no `starColors` are given. */
		saturation?: number;
		/** Stars part around the cursor instead of the field shifting with it. */
		mouseRepulsion?: boolean;
		repulsionStrength?: number;
		twinkleIntensity?: number;
		/** Rotation speed in radians per second. */
		rotationSpeed?: number;
		/** Repel from the centre without any cursor; 0 switches it off. */
		autoCenterRepulsion?: number;
		/** Leave the background see-through. */
		transparent?: boolean;
		lightMode?: boolean;
		/** Up to four CSS colours the stars are picked from; an empty list gives natural star colours. */
		starColors?: string[];
		starSize?: number;
		/** Strength of the cross-shaped flares on the biggest stars. */
		flareIntensity?: number;
		/** Depth layers, 2 to 8. */
		layers?: number;
		direction?: GalaxyDirection;
		/** Click for a warp jump. */
		clickWarp?: boolean;
		/** Warp in from nothing when the effect first appears. */
		intro?: boolean;
		/** Used when `transparent` is off. */
		backgroundColor?: string;
		opacity?: number;
		/** Maximum device pixel ratio, capped at 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		focal = [0.5, 0.5],
		rotation = [1, 0],
		starSpeed = 0.5,
		density = 1,
		hueShift = 140,
		disableAnimation = false,
		speed = 1,
		mouseInteraction = true,
		glowIntensity = 0.3,
		saturation = 0,
		mouseRepulsion = true,
		repulsionStrength = 2,
		twinkleIntensity = 0.3,
		rotationSpeed = 0.1,
		autoCenterRepulsion = 0,
		transparent = true,
		lightMode = false,
		starColors = NU_STARS,
		starSize = 1,
		flareIntensity = 1,
		layers = 4,
		direction = 'forward',
		clickWarp = true,
		intro = true,
		backgroundColor,
		opacity = 1,
		dpr,
		class: className,
		style
	}: Props = $props();

	let canvas: HTMLCanvasElement;
	let poke: (() => void) | undefined;

	const options = $derived({
		focal: Array.isArray(focal) ? focal : [0.5, 0.5],
		rotation: Array.isArray(rotation) ? rotation : [1, 0],
		starSpeed,
		density: Math.max(0.01, density),
		hueShift,
		disableAnimation,
		speed,
		mouseInteraction,
		glowIntensity: Math.max(0, glowIntensity),
		saturation: Math.max(0, saturation),
		mouseRepulsion,
		repulsionStrength,
		twinkleIntensity: clamp(twinkleIntensity, 0, 1),
		rotationSpeed,
		autoCenterRepulsion: Math.max(0, autoCenterRepulsion),
		transparent,
		lightMode,
		palette: Array.isArray(starColors) ? starColors.filter(Boolean).slice(0, MAX_COLORS) : [],
		starSize: Math.max(0, starSize),
		flareIntensity: Math.max(0, flareIntensity),
		layers: clamp(Math.round(layers), 2, MAX_LAYERS),
		reverse: direction === 'backward',
		clickWarp,
		intro,
		backgroundColor,
		opacity: clamp(opacity, 0, 1),
		dpr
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

		const parallel = gl.getExtension('KHR_parallel_shader_compile');
		const variants: Record<number, Variant> = {};
		const request = (palette: boolean, repel: boolean, warp: boolean) => {
			const key = variantKey(palette, repel, warp);
			let found = variants[key];
			if (!found) {
				found = { program: startVariant(gl, palette, repel, warp), linked: null, done: false };
				variants[key] = found;
			}
			return found;
		};
		// with `wait` off, a variant still compiling returns null and the caller keeps the base one
		const variant = (palette: boolean, repel: boolean, warp: boolean, wait: boolean) => {
			const found = request(palette, repel, warp);
			if (!found.done && found.program) {
				if (
					!wait &&
					parallel &&
					!gl.getProgramParameter(found.program, parallel.COMPLETION_STATUS_KHR)
				)
					return null;
				found.linked = finishVariant(gl, found.program);
				found.done = true;
			}
			return found.linked;
		};
		const dispose = () => {
			Object.values(variants).forEach((found) => found.program && gl.deleteProgram(found.program));
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
		const first = options;
		if (!variant(first.palette.length > 0, false, false, true)) return dispose();

		const buffer = gl.createBuffer();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const swatches: Record<string, number[]> = {};
		/** Any CSS colour as 0..1 RGB, through a 1px canvas. */
		const rgb = (value: string | undefined, fallback: number[]) => {
			if (!value) return fallback;
			const known = swatches[value];
			if (known) return known;
			let result = fallback;
			if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#000000';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
				result = [r / 255, g / 255, b / 255];
			}
			swatches[value] = result;
			return result;
		};
		const palette = new Float32Array(MAX_COLORS * 3);

		const pointer = { x: 0.5, y: 0.5, inside: false };
		const flight = {
			time: 0,
			gloss: 0,
			depth: 0,
			angle: 0,
			mouseX: 0.5,
			mouseY: 0.5,
			active: 0,
			// warp strength: spikes on click, then decays
			boost: 0,
			reveal: first.intro && !still.matches ? 0 : 1
		};
		let frame = 0;
		let previous = 0;
		let visible = true;

		function draw() {
			const o = options;
			o.palette.forEach((value, index) => palette.set(rgb(value, [1, 1, 1]), index * 3));
			// 0 opaque, 1 transparent, 2 and 3 the same for light backgrounds
			const mode = o.lightMode ? (o.transparent ? 3 : 2) : o.transparent ? 1 : 0;
			const background = rgb(o.backgroundColor, o.lightMode ? [1, 1, 1] : [0, 0, 0]);
			const tinted = o.palette.length > 0;
			const repel =
				o.autoCenterRepulsion > 0 ||
				(o.mouseRepulsion && o.repulsionStrength > 0 && flight.active > 0);
			const warp = flight.boost > 0;
			const base = variant(tinted, false, false, true);
			if (!base) return;
			const linked = (repel || warp ? variant(tinted, repel, warp, false) : null) ?? base;
			const u = linked.at;
			gl!.viewport(0, 0, canvas.width, canvas.height);
			gl!.useProgram(linked.program);
			gl!.bindVertexArray(vao);
			gl!.uniform1f(u.uTime, flight.time);
			gl!.uniform2f(u.uResolution, canvas.width, canvas.height);
			gl!.uniform2f(u.uFocal, o.focal[0], o.focal[1]);
			gl!.uniform2f(u.uRotation, o.rotation[0], o.rotation[1]);
			gl!.uniform1f(u.uGloss, flight.gloss);
			gl!.uniform1f(u.uDepth, flight.depth);
			gl!.uniform1f(u.uDensity, o.density);
			gl!.uniform1f(u.uHueShift, o.hueShift);
			gl!.uniform1f(u.uSpeed, o.speed);
			gl!.uniform2f(u.uMouse, flight.mouseX, flight.mouseY);
			// stars stretch into streaks while warping
			const stretch = 1 + flight.boost * 5;
			gl!.uniform1f(u.uStarGlow, (0.05 * o.glowIntensity * o.starSize) / Math.pow(stretch, 0.6));
			gl!.uniform1f(u.uFlareGain, o.glowIntensity * o.flareIntensity);
			gl!.uniform1f(u.uSquash, 1 - 1 / (stretch * stretch));
			gl!.uniform1f(u.uSaturation, o.saturation);
			gl!.uniform1f(u.uMouseRepulsion, o.mouseRepulsion ? 1 : 0);
			gl!.uniform1f(u.uTwinkleIntensity, o.twinkleIntensity);
			gl!.uniform1f(u.uRotationAngle, flight.angle);
			gl!.uniform1f(u.uRepulsionStrength, o.repulsionStrength);
			gl!.uniform1f(u.uMouseActiveFactor, flight.active);
			gl!.uniform1f(u.uAutoCenterRepulsion, o.autoCenterRepulsion);
			gl!.uniform1i(u.uLayers, o.layers);
			gl!.uniform3fv(u.uColors, palette);
			gl!.uniform1i(u.uColorCount, o.palette.length);
			gl!.uniform1f(u.uWarp, flight.boost);
			const fade = Math.min(1, flight.reveal / 0.35);
			gl!.uniform1f(u.uReveal, fade * fade * (3 - 2 * fade));
			gl!.uniform1f(u.uMode, mode);
			gl!.uniform3fv(u.uBackground, background);
			gl!.uniform1f(u.uOpacity, o.opacity);
			gl!.drawArrays(gl!.TRIANGLES, 0, 3);
		}

		function tick(now: number) {
			frame = 0;
			if (!visible || document.hidden) return;
			const o = options;
			const dt = previous ? clamp((now - previous) / 1000, 0.0005, 0.05) : 1 / 60;
			previous = now;
			const motion = o.disableAnimation || still.matches ? 0 : 1;
			if (o.intro && !still.matches && flight.reveal < 1) {
				flight.reveal = Math.min(1, flight.reveal + dt / INTRO_SECONDS);
				flight.boost = Math.max(flight.boost, (1 - flight.reveal) ** 2 * 1.4);
			} else if (!o.intro || still.matches) {
				flight.reveal = 1;
			}
			const pace = (o.starSpeed / 10) * (o.reverse ? -1 : 1);
			flight.time += dt * motion;
			flight.gloss += dt * pace * motion;
			flight.depth += dt * pace * o.speed * motion * (1 + flight.boost * 14);
			flight.angle += dt * o.rotationSpeed * motion;
			flight.boost *= Math.exp(-dt * 1.3);
			if (flight.boost < 0.001) flight.boost = 0;

			const follow = 1 - Math.exp(-dt / 0.325);
			const engaged = o.mouseInteraction && pointer.inside && !still.matches;
			if (engaged) {
				flight.mouseX += (pointer.x - flight.mouseX) * follow;
				flight.mouseY += (pointer.y - flight.mouseY) * follow;
			}
			const goal = engaged ? 1 : 0;
			flight.active += (goal - flight.active) * follow;
			if (Math.abs(goal - flight.active) < 0.001) flight.active = goal;

			draw();
			const busy = motion > 0 || flight.boost > 0 || flight.active !== goal || flight.reveal < 1;
			if (busy) frame = requestAnimationFrame(tick);
			else previous = 0;
		}

		function wake() {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		}

		const resize = () => {
			const ratio = Math.min(options.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(Math.max(1, canvas.clientWidth) * ratio));
			canvas.height = Math.max(1, Math.round(Math.max(1, canvas.clientHeight) * ratio));
			draw();
			wake();
		};

		const locate = (event: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
			pointer.x = x / Math.max(1, rect.width);
			pointer.y = 1 - y / Math.max(1, rect.height);
		};
		const onMove = (event: PointerEvent) => {
			locate(event);
			wake();
		};
		const onDown = (event: PointerEvent) => {
			locate(event);
			if (!pointer.inside || !options.clickWarp || still.matches) return;
			flight.boost = Math.min(1.6, flight.boost + 1);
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

		// compile the variants a click or the cursor will need while the first frames play
		const repelling =
			first.autoCenterRepulsion > 0 || (first.mouseInteraction && first.mouseRepulsion);
		const tinted = first.palette.length > 0;
		if (first.clickWarp || first.intro) request(tinted, false, true);
		if (repelling) request(tinted, true, false);
		if (repelling && first.clickWarp) request(tinted, true, true);

		let sharpness = first.dpr;
		poke = () => {
			if (options.dpr !== sharpness) {
				sharpness = options.dpr;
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
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			dispose();
		};
	}
</script>

<div class={['galaxy', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.galaxy {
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
