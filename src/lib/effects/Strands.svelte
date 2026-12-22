<script module lang="ts">
	const PALETTE_SIZE = 8;
	// warm sheet: edge, outer, mid, core; cool sheet: core, mid, edge
	const ROLES = 7;
	const defaultColors = ['#0c6e49', '#149e69', '#6fddad', '#e9fbf3', '#a3eccb', '#7c4dfc', '#0a5539'];

	const rgb = (hex: string) => {
		let clean = String(hex).replace('#', '').trim();
		if (clean.length === 3) clean = clean.replace(/(.)/g, '$1$1');
		const n = parseInt(clean.slice(0, 6), 16);
		return Number.isFinite(n) ? [n >> 16, (n >> 8) & 255, n & 255].map((c) => c / 255) : [1, 1, 1];
	};
	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smooth = (a: number, b: number, x: number) => {
		const t = clamp((x - a) / (b - a), 0, 1);
		return t * t * (3 - 2 * t);
	};
	// eases toward a target with time constant tau, frame-rate independent
	const ease = (from: number, to: number, dt: number, tau: number) =>
		from + (to - from) * (1 - Math.exp(-dt / tau));

	/** A made-up speaking voice level, for `listening` without a real `level`. */
	function voice(t: number) {
		const phrase = smooth(-0.8, -0.3, 0.6 * Math.sin(t * 2.7) + 0.5 * Math.sin(t * 1.53 + 1.2));
		const syllable = Math.max(0, Math.sin(t * 17 + 1.6 * Math.sin(t * 5.3)));
		const stress = 0.6 + 0.4 * Math.sin(t * 3.7 + 0.7);
		return phrase * (0.35 + 0.65 * syllable) * (0.25 + stress);
	}

	/** Stretches any number of colours over the seven roles the shader paints with. */
	function palette(colors: string[]) {
		const list = (colors.length ? colors : defaultColors).slice(0, PALETTE_SIZE).map(rgb);
		return Array.from({ length: PALETTE_SIZE }, (_, i) => {
			if (i >= ROLES) return [0, 0, 0];
			const t = list.length > 1 ? (i / (ROLES - 1)) * (list.length - 1) : 0;
			const a = Math.floor(t);
			const b = Math.min(a + 1, list.length - 1);
			return list[a].map((c, k) => c + (list[b][k] - c) * (t - a));
		});
	}

	const vertex = /* glsl */ `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uMotion;
uniform float uLevel;
uniform vec3 uColors[8];
uniform int uCount;
uniform float uAmplitude;
uniform float uWaviness;
uniform float uThickness;
uniform float uGlow;
uniform float uTaper;
uniform float uSpread;
uniform float uHueShift;
uniform float uIntensity;
uniform float uSaturation;
uniform float uScale;
uniform float uGlass;
uniform float uRadius;
uniform float uRefraction;
uniform float uDispersion;
uniform float uRim;
uniform vec2 uLean;
uniform float uIntro;
uniform float uPulse;
uniform float uLight;
uniform float uOpacity;
out vec4 fragColor;
const float PI = 3.14159265;

float sq(float v) { return v * v; }

// smoothstep that also runs downhill when a > b
float sstep(float a, float b, float x) {
  float t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

float erfApprox(float x) {
  float a = abs(x);
  float t = 1.0 / (1.0 + 0.3275911 * a);
  float y = 1.0 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-a * a);
  return sign(x) * y;
}

float softplus(float z) { return 0.03 * log(1.0 + exp(clamp(z / 0.03, -60.0, 60.0))); }

vec3 hueRotate(vec3 c, float a) {
  const mat3 toYiq = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
  const mat3 toRgb = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
  vec3 yiq = toYiq * c;
  yiq.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * yiq.yz;
  return max(toRgb * yiq, 0.0);
}

vec3 grade(vec3 c) {
  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = clamp(mix(vec3(grey), c, 1.5 * uSaturation), 0.0, 1.0);
  return hueRotate(c, uHueShift * 6.2831853);
}

// light mode: strands read as ink on a pale body instead of light on black
vec3 ink(vec3 light, float halo, vec3 body) {
  vec3 graded = grade(light);
  float lum = dot(graded, vec3(0.2126, 0.7152, 0.0722));
  float cover = 1.0 - exp(-lum * 2.6);
  vec3 hue = graded / max(max(graded.r, max(graded.g, graded.b)), 1e-4);
  float white = pow(clamp(min(hue.r, min(hue.g, hue.b)), 0.0, 1.0), 1.4);
  float core = white * smoothstep(0.05, 2.2, lum) * 0.92;
  vec3 cream = mix(mix(uColors[3], vec3(1.0), 0.3), vec3(1.0, 0.985, 0.95), smoothstep(1.2, 3.5, lum));
  vec3 c = mix(body, vec3(0.66, 0.69, 0.76), halo * 0.32);
  c = mix(c, pow(hue, vec3(2.2)) * 0.88, cover * (1.0 - white));
  return mix(c, cream, clamp(core, 0.0, 1.0));
}

vec3 ramp(vec3 c0, vec3 c1, vec3 c2, vec3 c3, float p1, float p2, float f) {
  vec3 c = mix(c0, c1, sstep(0.0, p1, f));
  c = mix(c, c2, sstep(p1, p2, f));
  return mix(c, c3, sstep(p2, 1.0, f));
}

vec3 rampMean(vec3 c0, vec3 c1, vec3 c2, vec3 c3, float p1, float p2) {
  return (ramp(c0, c1, c2, c3, p1, p2, 0.1) + ramp(c0, c1, c2, c3, p1, p2, 0.35)
    + ramp(c0, c1, c2, c3, p1, p2, 0.6) + ramp(c0, c1, c2, c3, p1, p2, 0.9)) * 0.25;
}

// brightness across one sheet of height h, blurred by sg: a soft fill, a bright edge and ridges
float sheet(float t, float h, float sg, float ridges) {
  float ew = 0.04 * uThickness;
  float fill = 0.5 * (erfApprox(t / sg) - erfApprox((t - h) / sg)) / h;
  float se = sqrt(sg * sg + 0.25 * ew * ew * h * h);
  float de = (t - h + 0.5 * ew * h) / se;
  float edge = exp(-de * de) / (se * 1.7724539);
  float rw = sqrt(sg * sg + 0.0025 * h * h);
  float d1 = (t - 0.45 * h) / rw;
  float d2 = (t - 0.241 * h) / rw;
  float ridge = 0.04 * (exp(-d1 * d1) * step(1.5, ridges) + 0.7 * exp(-d2 * d2) * step(2.5, ridges)) / (rw * 1.7724539);
  return 0.6 * fill * (1.0 - 0.55 * uLight) + (1.6 * ew * 0.886 * edge + ridge) * (1.0 + 1.3 * uLight);
}

float axis(float x) {
  float a = uAmplitude;
  return -0.2318 + uLean.y * 0.06 + (-0.2394 + uLean.x * 0.1) * x + 0.2815 * a * x * x + 0.3368 * a * x * x * x;
}

vec3 strands(vec2 u, float footprint, float bend, float level, out float halo) {
  float amp = level < 0.65 ? mix(0.25, 1.0, sstep(0.0, 0.65, level)) : mix(1.0, 1.12, (level - 0.65) / 0.35);
  float grow = clamp((amp - 0.25) / 0.75, 0.0, 1.25);
  float x = u.x / uScale;
  float y = u.y;
  float ya = axis(x);
  float taper = max(uTaper, 0.05);
  float bulgeAt = 0.0437 + uMotion.z + uLean.x * 0.08;
  float bulge = exp(-sq((x - bulgeAt) / (0.6879 * taper)));
  float warmHeight = 0.02 + softplus(-0.12 + 0.5324 * uAmplitude * grow * uMotion.y * bulge - 0.02);
  float k = uWaviness;
  float phase = cos(0.5 * PI + k * (x + 0.0664) + uMotion.x);
  float envelope = (0.0886 + 0.3 * exp(-sq((x - 0.0634) / 0.6873))) * uSpread * grow;
  float coolHeight = -envelope * tanh(phase / 0.6);
  float twist = 0.051 * uThickness * exp(-sq(phase / 0.5));
  float sig = sqrt(sq(0.005 + 0.05 * bend) + footprint * footprint + twist * twist);
  float glowWidth = max(uGlow, 0.05);
  float sigB = sqrt(0.0064 * glowWidth * glowWidth + footprint * footprint + twist * twist);
  float mend = exp(-pow(abs((x + 0.0421) / (0.4235 * taper)), 2.2689));

  vec3 edge = uColors[0];
  vec3 outer = uColors[1];
  vec3 mid = uColors[2];
  vec3 core = uColors[3];
  vec3 coolMid = uColors[4];
  vec3 coolOuter = uColors[5];
  vec3 coolEdge = uColors[6];
  vec3 outerEdge = outer * vec3(1.0, 0.85, 0.77);
  vec3 coolCore = mix(core, vec3(1.0, 1.0, 0.7), 0.6);
  vec3 mint = clamp(mix(coolMid, core, 0.35) * vec3(0.92, 1.05, 0.95), 0.0, 1.0);
  float ridges = float(uCount);
  float glow = max(uGlow, 0.0);
  vec3 sharp = vec3(0.0);
  vec3 soft = vec3(0.0);

  {
    float h = max(abs(warmHeight), 1e-4);
    float t = y - ya;
    float f = clamp(t / h, 0.0, 1.0);
    vec3 c = ramp(core, mid, outer, outerEdge, 0.2351, 0.5643, f);
    c = mix(c, edge, sstep(0.75, 1.0, f) * sstep(0.196, 0.3376, warmHeight));
    vec3 mean = rampMean(core, mid, outer, outerEdge, 0.2351, 0.5643);
    sharp += mix(c, mean, sstep(0.3, 1.2, sig / h)) * (sheet(t, h, sig, ridges) * 0.2101 * mend);
    soft += mix(c, mean, sstep(0.3, 1.2, sigB / h)) * (sheet(t, h, sigB, ridges) * 0.2101 * mend);
  }
  {
    float h = max(abs(coolHeight), 1e-4);
    float t = (y - ya) * (coolHeight >= 0.0 ? 1.0 : -1.0);
    float f = clamp(t / h, 0.0, 1.0);
    vec3 c = ramp(coolCore, coolMid, coolOuter, coolEdge, 0.15, 0.7931, f);
    vec3 mean = rampMean(coolCore, coolMid, coolOuter, coolEdge, 0.15, 0.7931);
    sharp += mix(c, mean, sstep(0.3, 1.2, sig / h)) * (sheet(t, h, sig, 1.0) * 0.28 * mend);
    soft += mix(c, mean, sstep(0.3, 1.2, sigB / h)) * (sheet(t, h, sigB, 1.0) * 0.28 * mend);
  }

  float wh = sqrt(0.0256 + envelope * envelope * phase * phase);
  float dg = (y - ya) / wh;
  vec3 bloom = vec3(1.0, 0.97, 0.92) * (exp(-dg * dg) * 0.0315 / wh * mend * glow);
  // the bright knot where the two sheets cross
  float knot = -0.0664 - uMotion.x / k + 0.2168;
  float kx = (x - knot) / 0.1849;
  float ky = (y - axis(knot) - 0.0333) / (0.0544 * mix(0.7, 1.0, min(amp, 1.0)));
  bloom += mint * (exp(-kx * kx - ky * ky) * 1.4 * glow * sstep(0.0, 0.6, amp));

  float hb = (y - ya - 0.3 * warmHeight) / (0.07 + 0.45 * warmHeight + 0.3 * envelope);
  float appear = smoothstep(0.0, 0.3, uIntro);
  halo = exp(-hb * hb) * mend * appear;
  vec3 total = sharp + 0.16 * glow * soft + 1.16 * bloom;
  return total * 2.4 * uIntensity * appear * sstep(uIntro * 1.6, uIntro * 1.6 - 0.5, abs(x));
}

// the glass lens: magnifies the middle and squeezes toward the rim
vec2 lens(vec2 p, float zoom, out float r, out float bend) {
  r = min(length(p), 0.9995);
  bend = pow(r, 5.17);
  float k = clamp(uRefraction, 0.0, 1.8);
  float s = (1.0 - 0.278 * k * (1.0 - bend)) * (1.0 - 0.632 * k * bend) / (1.0 - 0.278 * k);
  return p * s * zoom;
}

void main() {
  vec2 res = uResolution;
  vec2 p = (gl_FragCoord.xy - 0.5 * res) / min(res.x, res.y);
  float level = clamp(uLevel, 0.0, 1.0);
  float appear = smoothstep(0.0, 0.35, uIntro);

  if (uGlass < 0.5) {
    float span = 0.5 * res.x / min(res.x, res.y);
    vec2 u = p * (0.78 / span) + vec2(0.0, -0.15);
    float footprint = 0.5 * max(length(dFdx(u)), length(dFdy(u)));
    float halo;
    float fade = sstep(0.82, 0.55, abs(u.x));
    vec3 light = strands(u, footprint, 0.0, level, halo) * fade;
    if (uLight > 0.5) {
      vec3 c = ink(light, halo * fade * 0.6, vec3(1.0));
      float a = clamp(1.0 - min(c.r, min(c.g, c.b)), 0.0, 1.0) * appear;
      fragColor = vec4((c - (1.0 - a)) * appear, a) * uOpacity;
    } else {
      vec3 col = grade(1.0 - exp(-light)) * appear;
      fragColor = vec4(col, max(max(col.r, col.g), col.b)) * uOpacity;
    }
    return;
  }

  float radius = uRadius * mix(0.94, 1.0, uIntro) * (1.0 + 0.03 * uPulse);
  float px = 1.0 / (min(res.x, res.y) * radius);
  vec2 pc = p / radius;
  float rho = length(pc);
  if (rho > 1.0 + 2.0 * px) {
    // light mode drops a faint shadow under the orb
    float shadow = uLight * 0.07 * exp(-sq((rho - 0.985) / 0.07)) * smoothstep(-0.6, 0.4, -pc.y) * appear * uOpacity;
    fragColor = vec4(0.0, 0.0, 0.0, shadow);
    return;
  }
  float r;
  float bend;
  vec2 u = lens(pc, 1.0, r, bend);
  float footprint = 0.5 * max(length(dFdx(u)), length(dFdy(u)));
  float halo;
  float unused;
  vec3 light = strands(u, footprint, bend, level, halo);
  float split = 0.02 * uDispersion * bend;
  if (split > 0.0015) {
    float r2;
    float b2;
    light.r = strands(lens(pc, 1.0 - split, r2, b2), footprint, bend, level, unused).r;
    light.b = strands(lens(pc, 1.0 + split, r2, b2), footprint, bend, level, unused).b;
  }
  vec2 d = pc / max(rho, 1e-6);
  float key = 0.4 * pow(max(0.0, d.x * 0.94 - d.y * 0.34), 6.0) + 0.2 * pow(max(0.0, -d.x * 0.5 + d.y * 0.87), 6.0);
  float ring = exp(-sq((r - 0.985) / 0.011));
  float hazeShape = 0.25 + 0.7 * sq(max(0.0, -d.x * 0.6 + d.y * 0.8)) + sq(max(0.0, d.x * 0.8 - d.y * 0.6));
  float haze = exp(-sq((1.0 - r) / 0.09)) * hazeShape * 0.13 * uRim;
  vec3 orb;
  if (uLight > 0.5) {
    float lz = dot(d * r, vec2(-0.55, 0.83));
    vec3 body = mix(vec3(0.885, 0.893, 0.915), vec3(0.972, 0.975, 0.983), 0.5 + 0.5 * lz);
    float fresnel = smoothstep(0.8, 1.0, r);
    body = mix(body, vec3(0.82, 0.83, 0.86), fresnel * fresnel * 0.5);
    orb = ink(light, halo, body);
    float spec = exp(-sq((r - 0.955) / 0.03)) * pow(max(0.0, dot(d, vec2(-0.55, 0.83))), 3.0);
    orb = mix(orb, vec3(1.0), clamp(spec * 0.85 * uRim + haze * 0.6, 0.0, 1.0));
    orb *= 1.0 - 0.12 * exp(-sq((1.0 - r) / (0.01 + 1.2 * px)));
  } else {
    orb = vec3(0.04) + (1.0 - exp(-light)) * (1.0 + 0.1 * bend * uRim) + ring * key * uRim * (1.0 + 0.4 * level) + haze * vec3(1.0, 1.02, 1.04);
    orb = grade(clamp(orb, 0.0, 1.0));
  }
  float inside = clamp((1.0 - rho) / px + 0.5, 0.0, 1.0) * appear;
  vec3 color = orb * inside;
  fragColor = vec4(color, max(inside * mix(0.92, 1.0, uLight), max(max(color.r, color.g), color.b))) * uOpacity;
}`;
</script>

<script lang="ts">
	import { Mesh, Program, Renderer, Triangle } from 'ogl';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'color'> {
		/** Up to 8 hex colours, stretched over the warm and the cool strand. */
		colors?: string[];
		/** Ridges in the warm strand, 1 to 3. */
		count?: number;
		speed?: number;
		/** How far the strands swing from the axis. */
		amplitude?: number;
		/** How often the cool strand twists. */
		waviness?: number;
		thickness?: number;
		glow?: number;
		/** Width of the bulge; lower pinches it. */
		taper?: number;
		/** How far the cool strand opens out. */
		spread?: number;
		/** Rotates every colour round the wheel, in turns. */
		hueShift?: number;
		intensity?: number;
		saturation?: number;
		opacity?: number;
		/** Horizontal stretch of the strands. */
		scale?: number;
		/** Hold the strands inside a glass orb. */
		glass?: boolean;
		/** Lens strength of the orb, 0 to 1.8. */
		refraction?: number;
		/** Colour fringes near the rim of the orb. */
		dispersion?: number;
		/** Orb size, relative to the shorter side. */
		glassSize?: number;
		/** Strength of the rim highlight. */
		rim?: number;
		/** Resting activity, 0 to 1. */
		energy?: number;
		/** Pulse as if hearing someone speak. */
		listening?: boolean;
		/** A live voice level, 0 to 1; overrides the simulated one. */
		level?: number;
		/** Swell and lean toward the pointer. */
		interactive?: boolean;
		/** Bounce on click. */
		clickPulse?: boolean;
		/** Grow in when first seen. */
		intro?: boolean;
		/** Dark ink on a pale orb, for light backgrounds. */
		lightMode?: boolean;
		maxDevicePixelRatio?: number;
		class?: string;
	}

	let {
		colors = defaultColors,
		count = 3,
		speed = 1,
		amplitude = 1,
		waviness = 1,
		thickness = 1,
		glow = 1,
		taper = 1,
		spread = 1,
		hueShift = 0,
		intensity = 1,
		saturation = 1,
		opacity = 1,
		scale = 1,
		glass = true,
		refraction = 1,
		dispersion = 1,
		glassSize = 1,
		rim = 1,
		energy = 0.65,
		listening = false,
		level,
		interactive = true,
		clickPulse = true,
		intro = true,
		lightMode = false,
		maxDevicePixelRatio = 2,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	const colorList = $derived(palette(Array.isArray(colors) ? colors : []));

	$effect(() => {
		let renderer: Renderer;
		try {
			renderer = new Renderer({
				webgl: 2,
				alpha: true,
				premultipliedAlpha: true,
				antialias: false,
				dpr: Math.min(devicePixelRatio || 1, Math.max(0.5, maxDevicePixelRatio))
			});
		} catch {
			return; // no WebGL: leave the box empty
		}
		const gl = renderer.gl;
		// the shader needs GLSL 3.00
		if (!renderer.isWebgl2) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		gl.clearColor(0, 0, 0, 0);
		gl.canvas.setAttribute('aria-hidden', 'true');
		container.append(gl.canvas);

		const program = new Program(gl, {
			vertex,
			fragment,
			depthTest: false,
			uniforms: Object.fromEntries(
				[
					'uResolution',
					'uMotion',
					'uLevel',
					'uColors',
					'uCount',
					'uAmplitude',
					'uWaviness',
					'uThickness',
					'uGlow',
					'uTaper',
					'uSpread',
					'uHueShift',
					'uIntensity',
					'uSaturation',
					'uScale',
					'uGlass',
					'uRadius',
					'uRefraction',
					'uDispersion',
					'uRim',
					'uLean',
					'uIntro',
					'uPulse',
					'uLight',
					'uOpacity'
				].map((name) => [name, { value: 0 as unknown }])
			)
		});
		const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });

		const resize = () => {
			renderer.setSize(container.clientWidth, container.clientHeight);
			program.uniforms.uResolution.value = [gl.canvas.width, gl.canvas.height];
		};
		const resizer = new ResizeObserver(resize);
		resizer.observe(container);
		resize();

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const s = {
			clock: 0,
			pace: 0,
			activity: 0,
			hover: 0,
			hoverTarget: 0,
			burst: 0,
			lean: [0, 0],
			leanTarget: [0, 0],
			pulse: 0,
			pulseV: 0,
			introStart: -1,
			speech: 0
		};

		const local = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const half = (Math.min(rect.width, rect.height) || 1) / 2;
			return [
				(event.clientX - rect.left - rect.width / 2) / half,
				(event.clientY - rect.top - rect.height / 2) / half
			];
		};
		const onMove = (event: PointerEvent) => {
			if (!interactive) return;
			const [x, y] = local(event);
			s.hoverTarget = clamp(1.6 - Math.hypot(x, y), 0, 1);
			s.leanTarget = [clamp(x, -1.2, 1.2) * 0.8, clamp(-y, -1.2, 1.2) * 0.8];
		};
		const onLeave = () => {
			s.hoverTarget = 0;
			s.leanTarget = [0, 0];
		};
		const onDown = () => {
			if (!clickPulse) return;
			s.pulseV += 5;
			s.burst = Math.min(1.2, s.burst + 0.9);
		};
		container.addEventListener('pointermove', onMove);
		container.addEventListener('pointerleave', onLeave);
		container.addEventListener('pointerdown', onDown);

		let frame = 0;
		let last = 0;
		let visible = false;
		const draw = (now: number) => {
			frame = 0;
			const dt = last ? clamp((now - last) / 1000, 0, 0.05) : 0;
			last = now;
			const reduced = still.matches;
			if (s.introStart < 0) s.introStart = now;
			const grown =
				intro && !reduced ? 1 - (1 - clamp((now - s.introStart) / 1400, 0, 1)) ** 3 : 1;

			s.hover = ease(s.hover, s.hoverTarget, dt, s.hoverTarget > s.hover ? 0.25 : 0.6);
			s.lean = s.lean.map((value, i) => ease(value, s.leanTarget[i], dt, 0.35));
			// a damped spring for the click bounce
			s.pulseV += (-170 * s.pulse - 14 * s.pulseV) * dt;
			s.pulse += s.pulseV * dt;
			s.burst *= Math.exp(-dt / 0.45);
			if (listening && !reduced) s.speech += dt;
			const heard =
				typeof level === 'number'
					? clamp(level, 0, 1)
					: listening && !reduced
						? voice(s.speech)
						: 0;
			const target = Math.min(1.2, Math.max(clamp(energy, 0, 1), heard) + s.hover * 0.18 + s.burst);
			s.activity = ease(s.activity, target, dt, target > s.activity ? 0.12 : 0.4);
			s.pace = ease(s.pace, Math.min(1, s.activity), dt, 0.8);
			if (!reduced) s.clock += dt * speed * (0.6 + 1.6 * s.pace);

			const c = s.clock;
			const sway = 0.75 + 0.45 * s.pace;
			const u = program.uniforms;
			u.uMotion.value = [
				(0.26 * Math.sin(0.53 * c) + 0.1 * Math.sin(1.19 * c + 1.3)) * sway,
				1 + (0.06 * Math.sin(0.71 * c) + 0.035 * Math.sin(1.37 * c + 0.4)) * sway,
				0.06 * Math.sin(0.41 * c + 2) * sway
			];
			u.uLevel.value = clamp(s.activity, 0, 1);
			u.uColors.value = colorList;
			u.uCount.value = clamp(Math.round(count), 1, 3);
			u.uAmplitude.value = amplitude;
			u.uWaviness.value = waviness;
			u.uThickness.value = thickness;
			u.uGlow.value = glow;
			u.uTaper.value = Math.max(0.05, taper);
			u.uSpread.value = spread;
			u.uHueShift.value = hueShift;
			u.uIntensity.value = intensity;
			u.uSaturation.value = saturation;
			u.uScale.value = Math.max(0.05, scale);
			u.uGlass.value = glass ? 1 : 0;
			u.uRadius.value = 0.42 * glassSize;
			u.uRefraction.value = refraction;
			u.uDispersion.value = dispersion;
			u.uRim.value = rim;
			u.uLean.value = s.lean;
			u.uIntro.value = grown;
			u.uPulse.value = s.pulse;
			u.uLight.value = lightMode ? 1 : 0;
			u.uOpacity.value = opacity;
			renderer.render({ scene: mesh });
			if (visible) frame = requestAnimationFrame(draw);
		};

		// only animate while on screen; the intro starts the first time it is seen
		const watcher = new IntersectionObserver((entries) => {
			visible = entries[entries.length - 1].isIntersecting;
			if (visible && !frame) {
				last = 0;
				frame = requestAnimationFrame(draw);
			}
		});
		watcher.observe(container);

		return () => {
			cancelAnimationFrame(frame);
			resizer.disconnect();
			watcher.disconnect();
			container.removeEventListener('pointermove', onMove);
			container.removeEventListener('pointerleave', onLeave);
			container.removeEventListener('pointerdown', onDown);
			gl.canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div bind:this={container} class={['strands', className]} {...rest}></div>

<style>
	.strands {
		position: relative;
		width: 100%;
		height: 100%;
		-webkit-tap-highlight-color: transparent;
	}
	.strands :global(canvas) {
		display: block;
	}
</style>
