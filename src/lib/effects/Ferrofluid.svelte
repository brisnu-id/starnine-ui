<script module lang="ts">
	export type FerrofluidFlow = 'up' | 'down' | 'left' | 'right' | 'none';

	type Rgb = [number, number, number];
	type Vec3 = [number, number, number];
	type Target = { texture: WebGLTexture | null; framebuffer: WebGLFramebuffer | null };

	// size of one simulation cell and of one cell of the coarse height bound, in world units
	const CELL = 1 / 3;
	const BOUND_CELL = 1;
	const INTRO_SECONDS = 2.4;
	const FOV = (38 * Math.PI) / 180;
	const FLOW: Record<FerrofluidFlow, [number, number]> = {
		up: [0, 1],
		down: [0, -1],
		left: [-1, 0],
		right: [1, 0],
		none: [0, 0]
	};

	const VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	// advances the height of every spike one step on a spring towards the magnetic field
	const SIM_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uCells;
uniform vec2 uOrigin;
uniform float uCellSize;
uniform float uStep;
uniform float uClock;
uniform vec2 uDrift;
uniform float uChurn;
uniform float uPull;
uniform float uFieldSize;
uniform vec2 uOffset;
uniform vec4 uPointer;
uniform vec4 uRing;
uniform float uRingSpeed;
uniform float uRingWidth;
uniform vec3 uRise;
uniform float uPeak;
uniform float uCrown;
uniform float uSpring;
uniform float uDrag;
uniform float uSnap;
out vec4 outState;

float hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash2(i);
  float b = hash2(i + vec2(1.0, 0.0));
  float c = hash2(i + vec2(0.0, 1.0));
  float d = hash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float magnetField(vec2 p) {
  vec2 q = p / uFieldSize + uOffset;
  vec2 drift = uDrift * uClock * 0.55;
  vec2 warp = vec2(valueNoise(q * 0.6 + vec2(uClock * 0.07, 3.1)), valueNoise(q * 0.6 - vec2(7.3, uClock * 0.06))) - 0.5;
  vec2 r = q + warp * 1.8 * uChurn - drift;
  float n = valueNoise(r) * 0.65 + valueNoise(r * 2.03 + 11.7 - drift * 0.5) * 0.35;
  return smoothstep(0.44, 0.86, n);
}

void main() {
  vec2 texel = floor(gl_FragCoord.xy);
  vec2 p = uOrigin + (texel + 0.5) * uCellSize;
  vec4 prev = texelFetch(uCells, ivec2(texel), 0);
  float billow = magnetField(p);
  float field = uPull * (0.03 + 1.0 * billow * billow);
  vec2 dc = p - uPointer.xy;
  float falloff = dot(dc, dc) / (uPointer.w * uPointer.w);
  field += uPointer.z * exp(-falloff);
  float crown = uPointer.z * exp(-falloff / 2.2);
  if (uRing.w > 0.0) {
    float ring = length(p - uRing.xy) - uRing.z * uRingSpeed;
    float envelope = smoothstep(0.0, 0.08, uRing.z) * exp(-uRing.z * 1.1);
    field += uRing.w * envelope * exp(-ring * ring / (uRingWidth * uRingWidth));
  }
  float wave = clamp((uRise.z - length(p - uRise.xy)) / 3.0, 0.0, 1.0);
  wave = wave * wave * (3.0 - 2.0 * wave);
  float target = uPeak * min(pow(max(field * wave - 0.04, 0.0), 1.6), 1.0);
  float height = prev.x;
  float velocity = prev.y;
  if (uSnap > 0.5) {
    height = target;
    velocity = 0.0;
  } else {
    float substeps = ceil(uStep / 0.008);
    float h = uStep / substeps;
    for (int k = 0; k < 8; k++) {
      if (float(k) >= substeps) break;
      velocity += (uSpring * (target - height) - uDrag * velocity) * h;
      height += velocity * h;
    }
    if (height < 0.0) {
      height = 0.0;
      velocity = max(velocity, 0.0);
    }
  }
  outState = vec4(height, velocity, crown * wave * uCrown, 1.0);
}`;

	// a coarse grid of the highest point per area, so the ray march can skip empty space
	const BOUND_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uCells;
uniform vec2 uOrigin;
uniform float uCellSize;
uniform vec2 uGridSize;
uniform float uBoundSize;
out vec4 outBound;

void main() {
  vec2 center = uOrigin + (floor(gl_FragCoord.xy) + 0.5) * uBoundSize;
  vec2 base = floor((center - uOrigin) / uCellSize);
  float top = 0.0;
  float peak = 0.0;
  for (int y = -4; y <= 4; y++) {
    for (int x = -4; x <= 4; x++) {
      vec2 texel = clamp(base + vec2(float(x), float(y)), vec2(0.0), uGridSize - 1.0);
      vec4 s = texelFetch(uCells, ivec2(texel), 0);
      top = max(top, max(s.x, 0.0) * 1.05 + s.z);
      peak = max(peak, s.x);
    }
  }
  outBound = vec4(top, peak, 0.0, 1.0);
}`;

	const RENDER_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uHeights;
uniform sampler2D uCeiling;
uniform vec2 uOrigin;
uniform vec2 uWorldSpan;
uniform vec2 uCeilingSpan;
uniform float uCellSize;
uniform vec2 uScreen;
uniform vec3 uEye;
uniform vec3 uLook;
uniform vec3 uUp;
uniform float uTan;
uniform float uPixelTan;
uniform float uReach;
uniform float uFog;
uniform float uCeil;
uniform float uFloor;
uniform float uClock;
uniform vec4 uPointer;
uniform float uCrown;
uniform float uTip;
uniform float uTaper;
uniform float uPower;
uniform float uSway;
uniform vec3 uSoftbox;
uniform vec3 uStrips;
uniform vec3 uFill;
uniform float uGain;
uniform float uPale;
uniform float uSolid;
uniform vec3 uPaint;
uniform float uAlpha;
out vec4 outColor;

const float G = 7.2551975;
const vec2 E1 = vec2(0.8660254, 0.5);
const vec2 E2 = vec2(-0.8660254, 0.5);
const vec2 E3 = vec2(0.0, -1.0);
const mat2 TURN = mat2(0.9902681, 0.1391731, -0.1391731, 0.9902681);
const float F0 = 0.06;

vec3 crown(vec2 p) {
  vec2 d = p - uPointer.xy;
  float inv = 1.0 / (uPointer.w * uPointer.w * 2.2);
  float e = uPointer.z * exp(-dot(d, d) * inv);
  return vec3(e, -2.0 * inv * e * d) * uCrown;
}

vec2 warpedGrid(vec2 p) {
  vec2 q = TURN * p;
  float t = uClock * 0.35;
  return q + uSway * vec2(sin(q.y * 0.9 + t), cos(q.x * 0.8 - t * 0.8));
}

float sharpness(float t) {
  return smoothstep(3.0, 8.0, 1.0 / max(t * uPixelTan, 1e-5)) * (1.0 - smoothstep(uFog, mix(uFog, uReach, 0.7), t));
}

float tipProfile(float u, out float rate) {
  float root = sqrt(max(1.0 - u, 0.0) + uTip * uTip);
  rate = 0.5 / (uTaper * root);
  return clamp(1.0 - (root - uTip) / uTaper, 0.0, 1.0);
}

float spikeHeight(vec2 p, float a, float rise, out float clearance) {
  clearance = 10.0;
  if (a < 0.002) return 0.0;
  vec2 q = warpedGrid(p);
  float u = (cos(G * dot(E1, q)) + cos(G * dot(E2, q)) + cos(G * dot(E3, q)) + 1.5) / 4.5;
  if (a > 0.05) {
    float root = uTip + (1.0 - pow(clamp(rise / a, 0.0, 1.0), 1.0 / uPower)) * uTaper;
    clearance = sqrt(max(1.0 - u, 0.0) / 8.77) - sqrt(max(root * root - uTip * uTip, 0.0) / 8.77);
  }
  float rate;
  return a * pow(tipProfile(u, rate), uPower);
}

vec2 spikeSlope(vec2 p, float a, vec2 aSlope) {
  if (a < 0.002) return vec2(0.0);
  vec2 q = warpedGrid(p);
  float c1 = G * dot(E1, q);
  float c2 = G * dot(E2, q);
  float c3 = G * dot(E3, q);
  float u = (cos(c1) + cos(c2) + cos(c3) + 1.5) / 4.5;
  vec2 du = -(G / 4.5) * (sin(c1) * E1 + sin(c2) * E2 + sin(c3) * E3) * TURN;
  float rate;
  float s = max(tipProfile(u, rate), 1e-4);
  float shape = pow(s, uPower);
  return a * uPower * shape / s * rate * du + aSlope * shape;
}

float heightAt(vec2 p, float z, float t, out float clearance) {
  vec4 f = texture(uHeights, (p - uOrigin) / uWorldSpan);
  return f.z + spikeHeight(p, f.x * sharpness(t), z - f.z, clearance);
}

vec2 ceilingAt(vec2 p) {
  return texture(uCeiling, (p - uOrigin) / uCeilingSpan).rg;
}

float softbox(vec3 r, vec3 dir, vec3 up, vec2 extent, float soft) {
  vec3 side = normalize(cross(dir, up));
  vec3 top = cross(side, dir);
  float facing = dot(r, dir);
  if (facing <= 0.0) return 0.0;
  vec2 q = vec2(dot(r, side), dot(r, top)) / facing;
  vec2 e = smoothstep(extent + soft, extent - soft, abs(q));
  return e.x * e.y;
}

vec3 reflection(vec3 r, vec3 rd, float soft) {
  vec3 z = vec3(0.0, 0.0, 1.0);
  vec3 col = uSoftbox * 4.2 * softbox(r, normalize(vec3(-0.3, -0.5, 0.81)), z, vec2(0.36, 0.22), 0.08 + soft);
  col += uStrips * 1.5 * softbox(r, normalize(vec3(-0.9, -0.2, 0.38)), z, vec2(0.12, 0.7), 0.07 + soft);
  col += uStrips * 1.5 * softbox(r, normalize(vec3(0.9, -0.1, 0.42)), z, vec2(0.12, 0.7), 0.07 + soft);
  float lift = asin(clamp(r.z, -1.0, 1.0)) - asin(clamp(-rd.z, -1.0, 1.0));
  col += uFill * 0.45 * smoothstep(0.08 - soft, 0.7 + soft, lift) * smoothstep(1.6, 1.0, lift);
  return col;
}

vec4 compose(vec3 light, vec3 paper, float alpha) {
  if (uPale > 0.5) {
    if (uSolid > 0.5) return vec4(mix(uPaint, paper, alpha) * uAlpha, uAlpha);
    vec3 shade = mix(vec3(1.0), paper, alpha * uAlpha);
    float cover = 1.0 - min(shade.r, min(shade.g, shade.b));
    return vec4(shade - (1.0 - cover), cover);
  }
  vec3 glow = light * alpha * uAlpha;
  if (uSolid > 0.5) return vec4(uPaint + glow, 1.0);
  return vec4(glow, max(glow.r, max(glow.g, glow.b)));
}

void main() {
  vec2 ndc = (gl_FragCoord.xy - 0.5 * uScreen) / (0.5 * uScreen.y);
  vec3 side = normalize(cross(uLook, uUp));
  vec3 rd = normalize(uLook + (ndc.x * side + ndc.y * uUp) * uTan);
  if (rd.z > -0.004) {
    outColor = compose(vec3(0.0), vec3(1.0), 0.0);
    return;
  }
  float tTop = max((uCeil - uEye.z) / rd.z, 0.0);
  float tEnd = min((uFloor - uEye.z) / rd.z, uReach);
  if (tTop >= tEnd) {
    outColor = compose(vec3(0.0), vec3(1.0), 0.0);
    return;
  }
  float sink = max(-rd.z, 0.2);
  float glide = max(length(rd.xy), 0.05);
  float chunk = 0.9 / glide;
  float t = tEnd;
  float tPrev = tEnd;
  bool found = false;
  bool smoothHit = false;
  float t0 = tTop;
  vec2 b0 = ceilingAt(uEye.xy + rd.xy * t0);
  for (int c = 0; c < 64; c++) {
    if (t0 >= tEnd) break;
    float t1 = min(t0 + chunk, tEnd);
    vec2 b1 = ceilingAt(uEye.xy + rd.xy * t1);
    float b = max(b0.x, b1.x) + 0.03;
    float z1 = uEye.z + rd.z * t1;
    if (z1 > b) {
      t0 = t1;
      b0 = b1;
      continue;
    }
    float tt = max(t0, (b - uEye.z) / rd.z);
    if (max(b0.y, b1.y) < 0.002) {
      for (int k = 0; k < 3; k++) {
        vec3 probe = uEye + rd * tt;
        tt += (probe.z - crown(probe.xy).x) / sink * 0.95;
      }
      if (tt <= t1 + 0.02 || t1 >= tEnd) {
        t = tt;
        smoothHit = true;
        break;
      }
      t0 = t1;
      b0 = b1;
      continue;
    }
    float tp = tt;
    for (int k = 0; k < 48; k++) {
      vec3 pos = uEye + rd * tt;
      float clearance;
      float gap = pos.z - heightAt(pos.xy, pos.z, tt, clearance);
      if (gap < 0.0) {
        found = true;
        break;
      }
      tp = tt;
      float pixel = tt * uPixelTan;
      float limit = pos.z > ceilingAt(pos.xy).x + 0.02 ? 0.6 / glide : max(clearance * 0.9, pixel) / glide;
      tt += max(min(gap * 0.75 / sink, limit), pixel);
      if (tt > t1) break;
    }
    if (found) {
      t = tt;
      tPrev = tp;
      break;
    }
    t0 = t1;
    b0 = b1;
  }

  vec3 pos;
  vec2 slope;
  if (smoothHit || !found) {
    pos = uEye + rd * t;
    slope = crown(pos.xy).yz;
  } else {
    float lo = tPrev;
    float hi = t;
    for (int k = 0; k < 4; k++) {
      float mid = 0.5 * (lo + hi);
      vec3 probe = uEye + rd * mid;
      float clearance;
      if (probe.z - heightAt(probe.xy, probe.z, mid, clearance) < 0.0) hi = mid;
      else lo = mid;
    }
    t = hi;
    pos = uEye + rd * t;
    vec2 uv = (pos.xy - uOrigin) / uWorldSpan;
    vec2 step = uCellSize / uWorldSpan;
    float fade = sharpness(t);
    float a = texture(uHeights, uv).x * fade;
    vec2 aSlope = vec2(
      texture(uHeights, uv + vec2(step.x, 0.0)).x - texture(uHeights, uv - vec2(step.x, 0.0)).x,
      texture(uHeights, uv + vec2(0.0, step.y)).x - texture(uHeights, uv - vec2(0.0, step.y)).x
    ) * fade / (2.0 * uCellSize);
    slope = crown(pos.xy).yz + spikeSlope(pos.xy, a, aSlope);
  }

  vec3 n = normalize(vec3(-slope, 1.0));
  vec3 r = reflect(rd, n);
  float soft = length(fwidth(r)) * 0.6;
  float facing = max(dot(n, -rd), 0.0);
  float fresnel = F0 + (1.0 - F0) * pow(1.0 - facing, 5.0);
  float rim = pow(1.0 - clamp(abs(dot(rd, n)), 0.0, 1.0), 3.0) * smoothstep(0.85, 0.4, n.z);
  float distance = 1.0 - smoothstep(uFog, uReach, t);

  if (uPale > 0.5) {
    vec3 key = normalize(vec3(-0.45, -0.55, 0.7));
    float lambert = clamp(dot(n, key) / key.z, 0.0, 1.0);
    float diffuse = mix(0.62, 1.0, lambert);
    float room = mix(0.3, 1.0, smoothstep(-0.25, 0.3, r.z));
    room -= 0.3 * rim;
    float lum = mix(diffuse, room, fresnel);
    lum = 1.0 - (1.0 - lum) * clamp(uGain / 3.0, 0.0, 1.5);
    vec3 shadow = mix(vec3(0.0), uStrips, 0.45);
    vec3 paper = mix(shadow, vec3(1.0), clamp(lum, 0.0, 1.0));
    outColor = compose(vec3(0.0), paper, distance);
    return;
  }

  vec3 shine = 1.0 - exp(-(reflection(r, rd, soft) * fresnel + uFill * rim * 0.35) * uGain);
  outColor = compose(shine, vec3(1.0), distance);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Profile of a spike: sharper values give a pointier tip with a smaller rounding. */
	function spikeShape(sharpness: number) {
		const edge = clamp((sharpness - 1) / 4, 0, 1);
		const round = 1 - edge * 0.7;
		return { round, exponent: 1.05 + edge * 1.2, span: Math.sqrt(1 + round * round) - round };
	}

	function buildShader(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
		gl.deleteShader(shader);
		return null;
	}

	/** Links a full-screen pass and looks up every active uniform by name. */
	function buildPass(gl: WebGL2RenderingContext, fragmentSource: string) {
		const vertex = buildShader(gl, gl.VERTEX_SHADER, VERTEX);
		const fragment = buildShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
		const program = gl.createProgram();
		if (!vertex || !fragment || !program) return null;
		gl.attachShader(program, vertex);
		gl.attachShader(program, fragment);
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		gl.deleteShader(vertex);
		gl.deleteShader(fragment);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'style'> {
		/** Up to three light colours: the main softbox, the side strips and the fill. */
		colors?: string[];
		speed?: number;
		/** Zoom; higher makes the spikes bigger. */
		scale?: number;
		spikeHeight?: number;
		/** From round bumps at 1 to sharp points at 5. */
		sharpness?: number;
		turbulence?: number;
		/** How loosely the spikes spring up and settle, 0 to 1. */
		fluidity?: number;
		/** Camera angle above the surface, 10 to 70 degrees. */
		tilt?: number;
		/** Strength of the magnetic field that raises the spikes. */
		magnetism?: number;
		/** Changes the seed of the pattern. */
		variation?: number;
		flowDirection?: FerrofluidFlow;
		brightness?: number;
		mouseInteraction?: boolean;
		mouseStrength?: number;
		/** Size of the crown around the cursor, as a share of the view height. */
		mouseRadius?: number;
		/** Seconds the crown takes to follow the cursor; 0 follows at once. */
		mouseDampening?: number;
		/** Send a ring of spikes out from every click. */
		clickPulse?: boolean;
		/** Let the spikes rise from the centre outward on first show. */
		intro?: boolean;
		/** Draw dark fluid on a light page. */
		lightMode?: boolean;
		/** Leave the background see-through; off paints `color` underneath. */
		transparent?: boolean;
		/** Background colour when `transparent` is off. */
		color?: string;
		opacity?: number;
		paused?: boolean;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
		/** CSS mix-blend-mode of the whole box. */
		mixBlendMode?: string;
		class?: string;
		style?: string;
	}

	let {
		colors = ['#e9fbf3', '#6fddad', '#976bfc'],
		speed = 0.5,
		scale = 1.6,
		spikeHeight = 1,
		sharpness = 2.5,
		turbulence = 1,
		fluidity = 0.5,
		tilt = 48,
		magnetism = 1,
		variation = 0,
		flowDirection = 'down',
		brightness = 1,
		mouseInteraction = true,
		mouseStrength = 1,
		mouseRadius = 0.22,
		mouseDampening = 0.15,
		clickPulse = true,
		intro = true,
		lightMode = false,
		transparent = true,
		color,
		opacity = 1,
		paused = false,
		dpr,
		mixBlendMode,
		class: className,
		style,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set while mounted, so a prop change can restart the loop
	let refresh: (() => void) | undefined;

	// props with their limits applied, read live by the render loop
	const config = $derived({
		colors: Array.isArray(colors) && colors.length ? colors.slice(0, 3) : ['#ffffff'],
		speed: Math.max(0, speed),
		scale: clamp(scale, 0.2, 6),
		spikeHeight: Math.max(0, spikeHeight),
		sharpness: clamp(sharpness, 0.6, 6),
		turbulence: Math.max(0, turbulence),
		fluidity: clamp(fluidity, 0, 1),
		tilt: clamp(tilt, 10, 70),
		magnetism: Math.max(0, magnetism),
		flow: FLOW[flowDirection] ?? FLOW.down,
		brightness: Math.max(0, brightness),
		mouseStrength: Math.max(0, mouseStrength),
		mouseRadius: clamp(mouseRadius, 0.02, 2),
		mouseDampening: Math.max(0, mouseDampening),
		opacity: clamp(opacity, 0, 1)
	});

	const boxStyle = $derived(
		mixBlendMode ? [style, `mix-blend-mode: ${mixBlendMode}`].filter(Boolean).join('; ') : style
	);

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		if (!gl) return; // no WebGL: leave the box empty

		const halfFloat = Boolean(gl.getExtension('EXT_color_buffer_float'));
		const sim = buildPass(gl, SIM_FRAGMENT);
		const bounds = buildPass(gl, BOUND_FRAGMENT);
		const render = buildPass(gl, RENDER_FRAGMENT);
		if (!sim || !bounds || !render) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}

		const buffer = gl.createBuffer();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		// one oversized triangle covers the screen
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const makeTarget = (width: number, height: number, filter: number): Target => {
			const texture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, texture);
			if (halfFloat)
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
			else
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			const framebuffer = gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			return { texture, framebuffer };
		};
		const dropTarget = (target: Target | null) => {
			if (!target) return;
			gl.deleteTexture(target.texture);
			gl.deleteFramebuffer(target.framebuffer);
		};

		// any CSS colour, resolved through a 1px 2D canvas
		const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const colorCache = new Map<string, Rgb>();
		const toRgb = (value: string | undefined, backup: Rgb): Rgb => {
			if (!value || !swatch) return backup;
			let rgb = colorCache.get(value);
			if (!rgb) {
				swatch.clearRect(0, 0, 1, 1);
				swatch.fillStyle = '#000000';
				swatch.fillStyle = value;
				swatch.fillRect(0, 0, 1, 1);
				const [r, g, b] = swatch.getImageData(0, 0, 1, 1).data;
				rgb = [r / 255, g / 255, b / 255];
				colorCache.set(value, rgb);
			}
			return rgb;
		};

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const tanHalf = Math.tan(FOV / 2);
		const view = { width: 1, height: 1, worldHeight: 10, scale: 0, tilt: -1, reach: 1 };
		const camera = {
			x: 0,
			y: 0,
			z: 1,
			forward: [0, 1, 0] as Vec3,
			upward: [0, 0, 1] as Vec3,
			far: 10,
			distance: 4
		};
		const grid = { width: 0, height: 0, originX: 0, originY: 0, boundWidth: 0, boundHeight: 0 };
		// two height fields that are swapped every step (ping-pong), and the coarse bound derived from them
		let fields: Target[] = [];
		let boundTarget: Target | null = null;
		let current = 0;
		// jump straight to the target heights, after a resize or while motion is reduced
		let settle = true;

		const pointer = { x: 0, y: 0, inside: false };
		const cursor = { x: 0, y: 0, strength: 0 };
		const pulse = { x: 0, y: 0, age: 10 };
		let wander = 0;
		let presence = intro && !still.matches ? 0 : 1;
		let shape = spikeShape(config.sharpness);
		let shapeKey = config.sharpness;
		let raf = 0;
		let last = 0;
		let visible = true;

		/** Direction of the ray through a point of the view, both axes in -1..1. */
		const castRay = (x: number, y: number): Vec3 => {
			const dx = camera.forward[0] + x * (view.width / view.height) * tanHalf;
			const dy = camera.forward[1] + y * tanHalf * camera.upward[1];
			const dz = camera.forward[2] + y * tanHalf * camera.upward[2];
			const length = Math.hypot(dx, dy, dz) || 1;
			return [dx / length, dy / length, dz / length];
		};

		const groundAt = (x: number, y: number): [number, number] => {
			const [dx, dy, dz] = castRay(x, y);
			const t = dz < -0.004 ? Math.min(-camera.z / dz, camera.far) : camera.far;
			return [camera.x + dx * t, camera.y + dy * t];
		};

		const layout = () => {
			const s = config;
			const width = Math.max(1, container.clientWidth);
			const height = Math.max(1, container.clientHeight);
			const ratio = Math.min(dpr || devicePixelRatio || 1, 2);
			canvas.width = view.width = Math.max(1, Math.round(width * ratio));
			canvas.height = view.height = Math.max(1, Math.round(height * ratio));
			view.worldHeight = 22 / s.scale;
			view.scale = s.scale;
			view.tilt = s.tilt;

			const pitch = ((90 - s.tilt) * Math.PI) / 180;
			const distance = view.worldHeight / (2 * tanHalf);
			camera.forward = [0, Math.cos(pitch), -Math.sin(pitch)];
			camera.upward = [0, Math.sin(pitch), Math.cos(pitch)];
			camera.x = 0;
			camera.y = -distance * Math.cos(pitch);
			camera.z = distance * Math.sin(pitch);
			camera.far = distance * 2.5;
			camera.distance = distance;

			// the simulation covers the ground the view can see, plus a margin
			const corners = [
				groundAt(-1, -1),
				groundAt(1, -1),
				groundAt(-1, 1),
				groundAt(1, 1),
				groundAt(0, 1)
			];
			const xs = corners.map((c) => c[0]);
			const ys = corners.map((c) => c[1]);
			const minX = Math.min(...xs) - 3;
			const minY = Math.min(...ys) - 3;
			view.reach = Math.max(...corners.map((c) => Math.hypot(c[0], c[1]))) + 4;
			const gridWidth = Math.ceil((Math.max(...xs) + 3 - minX) / CELL) + 2;
			const gridHeight = Math.ceil((Math.max(...ys) + 3 - minY) / CELL) + 2;
			grid.originX = minX;
			grid.originY = minY;
			if (gridWidth !== grid.width || gridHeight !== grid.height) {
				fields.forEach(dropTarget);
				dropTarget(boundTarget);
				fields = [
					makeTarget(gridWidth, gridHeight, gl.LINEAR),
					makeTarget(gridWidth, gridHeight, gl.LINEAR)
				];
				grid.width = gridWidth;
				grid.height = gridHeight;
				grid.boundWidth = Math.ceil((gridWidth * CELL) / BOUND_CELL);
				grid.boundHeight = Math.ceil((gridHeight * CELL) / BOUND_CELL);
				boundTarget = makeTarget(grid.boundWidth, grid.boundHeight, gl.NEAREST);
				current = 0;
			}
			settle = true;
		};

		const toWorld = (clientX: number, clientY: number) => {
			const rect = container.getBoundingClientRect();
			const x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
			const y = 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2;
			return groundAt(x, y);
		};

		const step = (dt: number) => {
			const s = config;
			if (s.scale !== view.scale || s.tilt !== view.tilt) layout();
			const motion = paused ? 0 : 1;
			const reduced = still.matches;
			wander += dt * motion * (reduced ? 0 : s.speed);
			presence = intro && !reduced ? Math.min(1, presence + (dt * motion) / INTRO_SECONDS) : 1;
			pulse.age += dt * motion;

			const engaged = mouseInteraction && pointer.inside;
			const follow = s.mouseDampening > 0 ? 1 - Math.exp(-dt / s.mouseDampening) : 1;
			if (engaged) {
				cursor.x += (pointer.x - cursor.x) * follow;
				cursor.y += (pointer.y - cursor.y) * follow;
			}
			const goal = engaged ? s.mouseStrength * 1.4 : 0;
			cursor.strength += (goal - cursor.strength) * (1 - Math.exp(-dt / 0.35));
			if (Math.abs(goal - cursor.strength) < 0.001) cursor.strength = goal;
		};

		const draw = (dt: number) => {
			if (!boundTarget || fields.length < 2) return;
			const s = config;
			const radius = s.mouseRadius * view.worldHeight;
			const fullHeight = 1.2 * s.spikeHeight;
			if (s.sharpness !== shapeKey) {
				shapeKey = s.sharpness;
				shape = spikeShape(s.sharpness);
			}
			const reveal = presence * presence * (3 - 2 * presence);
			gl.bindVertexArray(vao);
			gl.activeTexture(gl.TEXTURE0);

			// pass 1: step the spikes
			const read = fields[current];
			const write = fields[1 - current];
			gl.bindFramebuffer(gl.FRAMEBUFFER, write.framebuffer);
			gl.viewport(0, 0, grid.width, grid.height);
			gl.useProgram(sim.program);
			const su = sim.uniforms;
			gl.bindTexture(gl.TEXTURE_2D, read.texture);
			gl.uniform1i(su.uCells, 0);
			gl.uniform2f(su.uOrigin, grid.originX, grid.originY);
			gl.uniform1f(su.uCellSize, CELL);
			gl.uniform1f(su.uStep, Math.max(dt, 0.001));
			gl.uniform1f(su.uClock, wander);
			gl.uniform2f(su.uDrift, s.flow[0], s.flow[1]);
			gl.uniform1f(su.uChurn, s.turbulence);
			gl.uniform1f(su.uPull, s.magnetism);
			gl.uniform1f(su.uFieldSize, 5.5);
			gl.uniform2f(su.uOffset, variation * 17.31, variation * 9.73);
			gl.uniform4f(su.uPointer, cursor.x, cursor.y, cursor.strength, radius);
			gl.uniform4f(su.uRing, pulse.x, pulse.y, pulse.age, pulse.age < 4 ? 1.1 : 0);
			gl.uniform1f(su.uRingSpeed, view.worldHeight * 0.45);
			gl.uniform1f(su.uRingWidth, 1.4);
			gl.uniform3f(su.uRise, 0, 0, reveal * (view.reach + 3));
			gl.uniform1f(su.uPeak, fullHeight);
			gl.uniform1f(su.uCrown, 0.6);
			gl.uniform1f(su.uSpring, 150);
			gl.uniform1f(su.uDrag, 22 - s.fluidity * 15);
			gl.uniform1f(su.uSnap, settle || !halfFloat || still.matches ? 1 : 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			settle = false;
			current = 1 - current;

			// pass 2: the coarse bound
			gl.bindFramebuffer(gl.FRAMEBUFFER, boundTarget.framebuffer);
			gl.viewport(0, 0, grid.boundWidth, grid.boundHeight);
			gl.useProgram(bounds.program);
			const bu = bounds.uniforms;
			gl.bindTexture(gl.TEXTURE_2D, write.texture);
			gl.uniform1i(bu.uCells, 0);
			gl.uniform2f(bu.uOrigin, grid.originX, grid.originY);
			gl.uniform1f(bu.uCellSize, CELL);
			gl.uniform2f(bu.uGridSize, grid.width, grid.height);
			gl.uniform1f(bu.uBoundSize, BOUND_CELL);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			// pass 3: ray march the surface to the screen
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, view.width, view.height);
			gl.useProgram(render.program);
			const ru = render.uniforms;
			gl.bindTexture(gl.TEXTURE_2D, write.texture);
			gl.uniform1i(ru.uHeights, 0);
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, boundTarget.texture);
			gl.uniform1i(ru.uCeiling, 1);
			gl.activeTexture(gl.TEXTURE0);
			gl.uniform2f(ru.uOrigin, grid.originX, grid.originY);
			gl.uniform2f(ru.uWorldSpan, grid.width * CELL, grid.height * CELL);
			gl.uniform2f(ru.uCeilingSpan, grid.boundWidth * BOUND_CELL, grid.boundHeight * BOUND_CELL);
			gl.uniform1f(ru.uCellSize, CELL);
			gl.uniform2f(ru.uScreen, view.width, view.height);
			gl.uniform3f(ru.uEye, camera.x, camera.y, camera.z);
			gl.uniform3fv(ru.uLook, camera.forward);
			gl.uniform3fv(ru.uUp, camera.upward);
			gl.uniform1f(ru.uTan, tanHalf);
			gl.uniform1f(ru.uPixelTan, (2 * tanHalf) / view.height);
			gl.uniform1f(ru.uReach, camera.far);
			gl.uniform1f(ru.uFog, camera.distance * 0.95);
			gl.uniform1f(ru.uCeil, fullHeight * 1.6 + 0.6 * 3 + 0.1);
			gl.uniform1f(ru.uFloor, -0.05);
			gl.uniform1f(ru.uClock, wander * 2);
			gl.uniform4f(ru.uPointer, cursor.x, cursor.y, cursor.strength, radius);
			gl.uniform1f(ru.uCrown, 0.6);
			gl.uniform1f(ru.uTip, shape.round);
			gl.uniform1f(ru.uTaper, shape.span);
			gl.uniform1f(ru.uPower, shape.exponent);
			gl.uniform1f(ru.uSway, 0.06 * s.turbulence);
			const [key, strip = key, fill = strip] = s.colors.map((value) => toRgb(value, [1, 1, 1]));
			gl.uniform3fv(ru.uSoftbox, key);
			gl.uniform3fv(ru.uStrips, strip);
			gl.uniform3fv(ru.uFill, fill);
			gl.uniform1f(ru.uGain, 3 * s.brightness);
			gl.uniform1f(ru.uPale, lightMode ? 1 : 0);
			gl.uniform1f(ru.uSolid, transparent ? 0 : 1);
			gl.uniform3fv(ru.uPaint, toRgb(color, lightMode ? [1, 1, 1] : [0.039, 0.039, 0.039]));
			gl.uniform1f(ru.uAlpha, s.opacity);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const frame = (now: number) => {
			raf = 0;
			if (!visible || document.hidden) return;
			const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
			last = now;
			step(dt);
			draw(dt);
			// with reduced motion the loop only runs while the cursor is shaping the surface
			if (!still.matches || pointer.inside || cursor.strength > 0)
				raf = requestAnimationFrame(frame);
			else last = 0;
		};

		const wake = () => {
			if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
		};

		const resize = () => {
			layout();
			draw(0);
			wake();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
			[pointer.x, pointer.y] = toWorld(event.clientX, event.clientY);
		};

		const onPointerMove = (event: PointerEvent) => {
			const wasInside = pointer.inside;
			locate(event);
			// a fresh entry starts the crown under the cursor instead of sliding in
			if (pointer.inside && !wasInside && cursor.strength < 0.05) {
				cursor.x = pointer.x;
				cursor.y = pointer.y;
			}
			wake();
		};

		const onPointerDown = (event: PointerEvent) => {
			onPointerMove(event);
			if (!pointer.inside || !clickPulse || still.matches) return;
			pulse.x = pointer.x;
			pulse.y = pointer.y;
			pulse.age = 0;
		};

		// touch has no hover: let go of the crown when the finger lifts
		const onPointerUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};

		const onPointerLeave = () => {
			pointer.inside = false;
		};

		const onVisibility = () => {
			last = 0;
			wake();
		};

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(container);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				last = 0;
				wake();
			}
		});
		intersection.observe(container);
		addEventListener('pointermove', onPointerMove, { passive: true });
		addEventListener('pointerdown', onPointerDown, { passive: true });
		addEventListener('pointerup', onPointerUp, { passive: true });
		addEventListener('pointercancel', onPointerUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onPointerLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		let lastDpr = dpr;
		refresh = () => {
			if (dpr !== lastDpr) {
				lastDpr = dpr;
				resize();
				return;
			}
			wake();
		};

		return () => {
			refresh = undefined;
			cancelAnimationFrame(raf);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onPointerMove);
			removeEventListener('pointerdown', onPointerDown);
			removeEventListener('pointerup', onPointerUp);
			removeEventListener('pointercancel', onPointerUp);
			document.documentElement.removeEventListener('pointerleave', onPointerLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			fields.forEach(dropTarget);
			dropTarget(boundTarget);
			[sim, bounds, render].forEach((pass) => gl.deleteProgram(pass.program));
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// any prop change restarts the loop, which may be asleep under reduced motion
	$effect(() => {
		void [config, variation, lightMode, transparent, color, paused, dpr, mouseInteraction];
		refresh?.();
	});
</script>

<div bind:this={container} class={['ferrofluid', className]} style={boxStyle} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.ferrofluid {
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
