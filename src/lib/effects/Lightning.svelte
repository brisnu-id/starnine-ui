<script module lang="ts">
	const MAX_BOLTS = 4;
	const MAX_STRIKES = 4;
	/** Seconds a click strike takes to travel down before it flashes. */
	const LEADER = 0.11;
	/** Seconds a click strike lives. */
	const LIFE = 1.3;

	const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 uResolution;
uniform float uPhase;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uSize;
uniform float uThickness;
uniform float uGlow;
uniform float uFlicker;
uniform float uBranches;
uniform float uXOffset;
uniform float uAngle;
uniform float uSpread;
uniform int uBolts;
uniform vec4 uPointer;
uniform vec4 uStrikes[${MAX_STRIKES}];
uniform vec4 uStrikeInfo[${MAX_STRIKES}];
uniform float uFlash;
uniform float uIntro;
uniform float uLight;
uniform float uFade;
uniform float uOpacity;

out vec4 outColor;

const float TAU = 6.28318530718;
const float PERIOD = 8.0;
const float WARP = 2.1;

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
}

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float gnoise(vec2 p, float period) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash22(mod(i, period)), f);
  float b = dot(hash22(mod(i + vec2(1.0, 0.0), period)), f - vec2(1.0, 0.0));
  float c = dot(hash22(mod(i + vec2(0.0, 1.0), period)), f - vec2(0.0, 1.0));
  float d = dot(hash22(mod(i + vec2(1.0, 1.0), period)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  float period = PERIOD;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    value += amplitude * gnoise(p, period);
    p = p * 2.0 + vec2(17.0, 31.0);
    period *= 2.0;
    amplitude *= 0.5;
  }
  return value;
}

float warpField(vec2 q, float base, float reach, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  float period = PERIOD;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    float weight = 1.0;
    if (i >= 3) {
      float estimate = abs(base + value * WARP);
      weight = 1.0 - smoothstep(reach * 0.6, reach, estimate);
      if (weight <= 0.0) break;
      reach *= 0.62;
    }
    value += amplitude * gnoise(q, period) * weight;
    q = q * 2.0 + vec2(17.0, 31.0);
    period *= 2.0;
    amplitude *= 0.5;
  }
  return value * WARP;
}

float flicker(float seed) {
  float steady = 0.82 + 0.18 * sin(TAU * (uPhase * 13.0 + seed)) * sin(TAU * (uPhase * 7.0 + seed * 1.7));
  float burst = 0.0;
  for (int j = 0; j < 3; j++) {
    float at = hash11(seed * 17.0 + float(j) * 5.3);
    float since = fract(uPhase - at) * 10.0;
    burst += exp(-since * 7.0) * (0.75 + 0.45 * sin(since * 70.0));
  }
  return mix(1.0, steady + burst * 0.9, uFlicker);
}

float glow(float d, float width) {
  float reach = d / (width * 3.5);
  return width / (d + width * 0.08) / (1.0 + reach * reach);
}

vec2 gDrift;
float gWidth;
float gCore;
float gPixel;

vec3 bolt(
  vec2 p,
  vec2 offset,
  float seed,
  float pinned,
  float front,
  float strength,
  float branches,
  float blink,
  float branchGain,
  vec2 range,
  float heat,
  int octaves
) {
  vec2 q = p * uSize + gDrift + offset;
  float pin = pinned > 0.5 ? fbm(gDrift + offset, octaves) * WARP : 0.0;
  float warp = warpField(q, p.x - pin, 1.3 * max(1.0, uGlow), octaves) - pin;
  float crackle = heat > 0.001 ? heat * 0.012 * gnoise(q * 9.0 + vec2(41.0, 7.0), PERIOD * 9.0) : 0.0;
  float x = p.x + warp + crackle;
  float d = length(vec2(x, max(front - p.y, 0.0)));
  float energy = glow(d, gWidth * (1.0 + heat * 0.6)) * strength;
  float core = (1.0 - smoothstep(gCore - gPixel, gCore + gPixel, d)) * min(strength, 1.6);
  float line = glow(d, gWidth * 0.55) * strength;

  for (int k = 0; k < 6; k++) {
    float order = float(k) + 0.5;
    if (order > branches + heat * 2.0) break;
    float h = seed * 31.0 + float(k) * 13.7;
    float start = mix(range.x, range.y, hash11(h));
    float span = mix(0.22, 0.7, hash11(h + 3.0));
    if (pinned > 0.5) span = min(span, max(start - 0.04, 0.06));
    float along = (start - p.y) / span;
    if (along <= 0.0 || along >= 1.0) continue;
    float side = hash11(h + 1.0) > 0.5 ? 1.0 : -1.0;
    float slope = mix(0.35, 1.15, hash11(h + 2.0));
    float offset = x - side * slope * (start - p.y);
    if (abs(offset) - 0.12 * along > gWidth * 13.0) continue;
    float gain = branchGain;
    if (blink > 0.5) {
      float window = fract(uPhase * 3.0 + hash11(h + 4.0));
      float shown = smoothstep(0.0, 0.03, window) * (1.0 - smoothstep(0.3, 0.42, window));
      gain *= max(shown, heat * 0.8);
      if (gain <= 0.001) continue;
      gain *= flicker(seed + order);
    }
    if (gain <= 0.001) continue;
    vec2 jq = q * 3.0 + vec2(order * 11.0, order * 5.0);
    float jag = (gnoise(jq, PERIOD * 3.0) * 0.12 + gnoise(jq * 3.0 + vec2(5.0, 9.0), PERIOD * 9.0) * 0.035) * along;
    float bd = abs(offset - jag);
    float taper = pow(1.0 - along, 1.6) * smoothstep(0.0, 0.2, along) * smoothstep(front, front + 0.08, p.y);
    energy += glow(bd, gWidth * 0.4) * taper * gain;
    line += glow(bd, gWidth * 0.2) * taper * gain;
    core += (1.0 - smoothstep(gCore * 0.6 - gPixel, gCore * 0.6 + gPixel, bd)) * taper * min(gain, 1.0) * 0.8;
  }
  return vec3(energy, core, line);
}

void main() {
  vec2 uv = (2.0 * gl_FragCoord.xy - uResolution) / uResolution.y;
  gPixel = 2.0 / uResolution.y;
  gDrift = vec2(PERIOD) * uPhase;
  gWidth = 0.07 * uGlow;
  gCore = 0.0032 * uThickness;
  float ca = cos(uAngle);
  float sa = sin(uAngle);
  mat2 turn = mat2(ca, -sa, sa, ca);
  vec2 local = turn * uv;
  vec2 pointer = turn * uPointer.xy;
  vec2 toPointer = uv - uPointer.xy;
  float heat = uPointer.z * exp(-dot(toPointer, toPointer) / 0.09);
  int octaves = uResolution.y > 1400.0 ? 8 : 7;

  float energy = 0.0;
  float core = 0.0;
  float line = 0.0;

  for (int b = 0; b < ${MAX_BOLTS}; b++) {
    if (b >= uBolts) break;
    float seed = float(b) * 7.13 + 0.37;
    float lane = uXOffset + (float(b) - 0.5 * float(uBolts - 1)) * uSpread;
    vec2 p = local - vec2(lane, 0.0);
    float near = exp(-pow(pointer.x - lane, 2.0) / 0.5);
    float lean = uPointer.z * uPointer.w * near * exp(-pow(p.y - pointer.y, 2.0) / 0.14);
    p.x -= lean * clamp(pointer.x - lane, -0.45, 0.45) * 0.55;
    float reveal = uIntro >= 1.0 ? 1.0 : smoothstep(0.0, 0.08, uv.y - (1.1 - 2.4 * uIntro));
    float strength = flicker(seed) * reveal * (1.0 + heat * 1.4) * (1.0 + uFlash);
    vec3 hit = bolt(
      p,
      vec2(float(b) * 3.0, float(b) * 5.0),
      seed,
      0.0,
      -1000.0,
      strength,
      uBranches * 6.0,
      1.0,
      reveal,
      vec2(-0.75, 0.9),
      heat,
      octaves
    );
    energy += hit.x;
    core += hit.y;
    line += hit.z;
  }

  for (int j = 0; j < ${MAX_STRIKES}; j++) {
    vec4 strike = uStrikes[j];
    if (strike.w <= 0.001) continue;
    vec4 info = uStrikeInfo[j];
    vec2 p = local - turn * strike.xy;
    if (p.y < strike.z - 1.6) continue;
    vec3 hit = bolt(
      p,
      vec2(info.x * 0.731, info.x * 1.377),
      info.x,
      1.0,
      strike.z,
      strike.w,
      uBranches * 6.0,
      0.0,
      strike.w,
      vec2(0.12, info.y),
      heat,
      octaves
    );
    energy += hit.x + info.z * strike.w * glow(length(p), gWidth * 0.5) * 0.12;
    core += hit.y;
    line += hit.z;
  }

  float e = energy * uIntensity * 0.6;
  float hot = clamp(core + smoothstep(6.0, 20.0, e) * 0.55, 0.0, 1.0);
  vec2 edge = min(gl_FragCoord.xy, uResolution - gl_FragCoord.xy) / (uResolution.y * max(uFade, 0.0001) * 0.5);
  float fade = uFade > 0.0 ? smoothstep(0.0, 1.0, edge.x) * smoothstep(0.0, 1.0, edge.y) : 1.0;

  vec3 rgb;
  float alpha;
  if (uLight > 0.5) {
    float stroke = smoothstep(1.0, 3.6, line * uIntensity);
    float halo = 1.0 - exp(-e * 0.35);
    vec3 ink = uColor * 0.82;
    alpha = clamp(stroke + halo * 0.15, 0.0, 1.0);
    rgb = mix(ink, vec3(1.0), hot * 0.85) * alpha;
  } else {
    vec3 lit = 1.0 - exp(-uColor * e * 0.9);
    rgb = mix(lit, vec3(1.0), hot);
    alpha = clamp(max(rgb.r, max(rgb.g, rgb.b)), 0.0, 1.0);
  }
  float keep = fade * uOpacity;
  outColor = vec4(rgb * keep, alpha * keep);
}
`;

	const uniformNames = [
		'uResolution',
		'uPhase',
		'uColor',
		'uIntensity',
		'uSize',
		'uThickness',
		'uGlow',
		'uFlicker',
		'uBranches',
		'uXOffset',
		'uAngle',
		'uSpread',
		'uBolts',
		'uPointer',
		'uStrikes',
		'uStrikeInfo',
		'uFlash',
		'uIntro',
		'uLight',
		'uFade',
		'uOpacity'
	];

	interface Strike {
		x: number;
		y: number;
		/** Click time in ms, or -1 while the slot is free. */
		born: number;
		seed: number;
		/** Distance from the click up to the top of the canvas. */
		reach: number;
	}

	const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
	const smootherstep = (t: number) => {
		const x = clamp(t);
		return x * x * x * (x * (x * 6 - 15) + 10);
	};

	function toRgb(color: string): [number, number, number] {
		const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
		if (!match) return [0.239, 0.792, 0.561];
		const hex = match[1].length === 3 ? match[1].replace(/./g, (digit) => digit + digit) : match[1];
		return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
			number,
			number,
			number
		];
	}

	function link(gl: WebGL2RenderingContext) {
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
		gl.deleteProgram(program);
		return null;
	}
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';

	interface Props {
		/** Colour of the bolts as a hex string; the hottest parts glow white. */
		color?: string;
		/** How many bolts to draw, 1 to 4. */
		bolts?: number;
		/** Space between bolts when there are several. */
		spread?: number;
		/** Side branches that split off and flash, 0 to 1. */
		branches?: number;
		/** Moves the bolts sideways. */
		xOffset?: number;
		/** Tilt in degrees; 90 runs the bolts across. */
		angle?: number;
		/** Scale of the jagged path; higher is more crooked. */
		size?: number;
		/** Thickness of the bright core. */
		thickness?: number;
		/** How far the glow spreads around the bolts. */
		glow?: number;
		/** Overall brightness. */
		intensity?: number;
		/** At 1 the motion loops every 10 seconds. */
		speed?: number;
		/** Strength of the flicker and sudden flashes, 0 to 1. */
		flicker?: number;
		/** Bolts bend toward the pointer and crackle near it. */
		mouseInteraction?: boolean;
		mouseStrength?: number;
		/** A click calls down a bolt on that spot. */
		clickStrike?: boolean;
		/** Let the bolts descend from the top on first load. */
		intro?: boolean;
		/** Fades the edges into the page, 0 to 1. */
		fade?: number;
		opacity?: number;
		/** Crisp ink strokes for light backgrounds. */
		lightMode?: boolean;
		paused?: boolean;
		/** Maximum device pixel ratio, capped at 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		color = '#3dca8f',
		bolts = 1,
		spread = 0.6,
		branches = 0.5,
		xOffset = 0,
		angle = 0,
		size = 1,
		thickness = 1,
		glow = 1,
		intensity = 1,
		speed = 1,
		flicker = 0.6,
		mouseInteraction = true,
		mouseStrength = 1,
		clickStrike = true,
		intro = true,
		fade = 0,
		opacity = 1,
		lightMode = false,
		paused = false,
		dpr,
		class: className,
		style
	}: Props = $props();

	let canvas: HTMLCanvasElement;
	/** Set while the GL scene is alive: repaints once, e.g. after a prop change. */
	let refresh: (() => void) | undefined;

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false
		});
		if (!gl) return; // no WebGL 2: leave the canvas empty
		const program = link(gl);
		if (!program) return;
		const uniform = Object.fromEntries(
			uniformNames.map((name) => [name, gl.getUniformLocation(program, name)])
		);
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		const position = gl.getAttribLocation(program, 'aPosition');

		// with reduced motion the bolts hold one frame and ignore the pointer
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { width: 1, height: 1 };
		const pointer = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, presence: 0, inside: false };
		const strikes: Strike[] = Array.from({ length: MAX_STRIKES }, () => ({
			x: 0,
			y: 0,
			born: -1,
			seed: 0,
			reach: 2
		}));
		const strikeData = new Float32Array(MAX_STRIKES * 4);
		const infoData = new Float32Array(MAX_STRIKES * 4);
		let nextStrike = 0;
		let phase = 0.21;
		// -1 waits for the first frame to stamp the start time
		let introStart: number | null = intro && !reduced ? -1 : null;
		let visible = true;
		let frame = 0;
		let last = 0;
		let disposed = false;

		const resize = () => {
			const rect = canvas.getBoundingClientRect();
			const ratio = Math.min(dpr ?? devicePixelRatio ?? 1, 2);
			view.width = Math.max(1, rect.width);
			view.height = Math.max(1, rect.height);
			const width = Math.max(1, Math.round(view.width * ratio));
			const height = Math.max(1, Math.round(view.height * ratio));
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			}
		};

		/** CSS pixels in the canvas to the shader's centred, height-normalised space. */
		const toUv = (x: number, y: number) => [
			(2 * x - view.width) / view.height,
			(view.height - 2 * y) / view.height
		];

		/** Writes the click strikes into the uniform buffers and returns the flash they add. */
		const packStrikes = (now: number) => {
			let flash = 0;
			strikes.forEach((strike, slot) => {
				const at = slot * 4;
				const age = strike.born < 0 ? -1 : (now - strike.born) / 1000;
				if (age < 0 || age > LIFE) {
					strikeData.fill(0, at, at + 4);
					infoData.fill(0, at, at + 4);
					return;
				}
				const descent = Math.min(1, age / LEADER);
				const since = age - LEADER;
				let envelope = 0.45 + 0.35 * descent;
				if (since >= 0) {
					envelope = 1.8 * Math.exp(-since * 5.5) * (0.85 + 0.2 * Math.sin(since * 70));
					if (since > 0.17) envelope += Math.exp(-(since - 0.17) * 9);
					if (since > 0.33) envelope += 0.7 * Math.exp(-(since - 0.33) * 10);
					flash += 0.5 * Math.exp(-since * 9);
					if (since > 0.17) flash += 0.25 * Math.exp(-(since - 0.17) * 12);
				}
				envelope *= 1 - smootherstep((age - (LIFE - 0.4)) / 0.4);
				strikeData.set([strike.x, strike.y, strike.reach * (1 - descent ** 1.6), envelope], at);
				infoData.set([strike.seed, strike.reach, since >= 0 ? 1 : 0, 0], at);
			});
			return flash;
		};

		const draw = (now: number) => {
			const [r, g, b] = toRgb(color);
			const flash = packStrikes(now);
			const introAmount =
				introStart === null ? 1 : introStart < 0 ? 0 : Math.min(1, (now - introStart) / 420);
			const [px, py] = toUv(pointer.x, pointer.y);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(program);
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.enableVertexAttribArray(position);
			gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
			gl.uniform2f(uniform.uResolution, canvas.width, canvas.height);
			gl.uniform1f(uniform.uPhase, phase);
			gl.uniform3f(uniform.uColor, r, g, b);
			gl.uniform1f(uniform.uIntensity, Math.max(0, intensity));
			gl.uniform1f(uniform.uSize, Math.max(0.05, size));
			gl.uniform1f(uniform.uThickness, Math.max(0, thickness));
			gl.uniform1f(uniform.uGlow, Math.max(0.01, glow));
			gl.uniform1f(uniform.uFlicker, reduced ? 0 : clamp(flicker));
			gl.uniform1f(uniform.uBranches, clamp(branches));
			gl.uniform1f(uniform.uXOffset, xOffset);
			gl.uniform1f(uniform.uAngle, (angle * Math.PI) / 180);
			gl.uniform1f(uniform.uSpread, spread);
			gl.uniform1i(uniform.uBolts, clamp(Math.round(bolts), 1, MAX_BOLTS));
			gl.uniform4f(uniform.uPointer, px, py, pointer.presence, Math.max(0, mouseStrength));
			gl.uniform4fv(uniform.uStrikes, strikeData);
			gl.uniform4fv(uniform.uStrikeInfo, infoData);
			gl.uniform1f(uniform.uFlash, Math.min(1, flash));
			gl.uniform1f(uniform.uIntro, introAmount);
			gl.uniform1f(uniform.uLight, lightMode ? 1 : 0);
			gl.uniform1f(uniform.uFade, clamp(fade));
			gl.uniform1f(uniform.uOpacity, clamp(opacity));
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		};

		const tick = (now: number) => {
			frame = 0;
			if (disposed || !visible || document.hidden) return;
			const dt = Math.min(0.05, (now - last) / 1000 || 0);
			last = now;
			if (introStart !== null && introStart < 0) introStart = now;
			if (!paused && !reduced) phase = (phase + (dt * Math.max(0, speed)) / 10) % 1;

			// the pointer trails the cursor on a spring, stepped finely enough to stay stable
			const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
			const h = dt / steps;
			for (let n = 0; n < steps; n++) {
				pointer.vx += (120 * (pointer.tx - pointer.x) - 19 * pointer.vx) * h;
				pointer.vy += (120 * (pointer.ty - pointer.y) - 19 * pointer.vy) * h;
				pointer.x += pointer.vx * h;
				pointer.y += pointer.vy * h;
			}
			const goal = mouseInteraction && pointer.inside && !reduced ? 1 : 0;
			pointer.presence +=
				(goal - pointer.presence) * (1 - Math.exp(-dt / (goal > pointer.presence ? 0.3 : 0.55)));
			draw(now);

			// keep looping only while something still changes
			const striking = strikes.some(
				(strike) => strike.born >= 0 && now - strike.born < LIFE * 1000 + 50
			);
			const introducing = introStart !== null && now - introStart < 450;
			const moving = !paused && !reduced && speed > 0;
			const settling =
				Math.abs(goal - pointer.presence) > 0.002 ||
				Math.abs(pointer.vx) + Math.abs(pointer.vy) > 0.5;
			if (moving || striking || introducing || settling) frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (frame || disposed || !visible || document.hidden) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};

		const locate = (event: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};

		const onMove = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (inside && !pointer.inside && pointer.presence < 0.02) {
				// entering from outside: start at the cursor instead of springing in from the corner
				Object.assign(pointer, { x, y, vx: 0, vy: 0 });
			}
			pointer.tx = x;
			pointer.ty = y;
			pointer.inside = inside;
			if (mouseInteraction) wake();
		};

		const onOut = (event: PointerEvent) => {
			if (event.relatedTarget) return;
			pointer.inside = false;
			wake();
		};

		const onDown = (event: PointerEvent) => {
			if (!clickStrike || reduced) return;
			const { x, y, inside } = locate(event);
			if (!inside) return;
			const [ux, uy] = toUv(x, y);
			const radians = (angle * Math.PI) / 180;
			const sin = Math.sin(radians);
			const cos = Math.cos(radians);
			// how far the strike must reach to run off the top of the rotated canvas
			const top = (view.width / view.height) * Math.abs(sin) + Math.abs(cos);
			Object.assign(strikes[nextStrike], {
				x: ux,
				y: uy,
				reach: top - (-sin * ux + cos * uy) + 0.2,
				born: performance.now(),
				seed: Math.random() * 100
			});
			nextStrike = (nextStrike + 1) % MAX_STRIKES;
			wake();
		};

		// window-level so the bolts keep reacting when content sits on top of the canvas
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerout', onOut);

		refresh = () => {
			resize();
			draw(performance.now());
			wake();
		};
		const resizeObserver = new ResizeObserver(refresh);
		resizeObserver.observe(canvas);
		const visibilityObserver = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			if (visible) wake();
		});
		visibilityObserver.observe(canvas);
		const onVisibility = () => document.hidden || wake();
		document.addEventListener('visibilitychange', onVisibility);

		refresh();

		return () => {
			disposed = true;
			refresh = undefined;
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			visibilityObserver.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerout', onOut);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteBuffer(buffer);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	// the loop idles when nothing moves, so a changed prop has to ask for a repaint
	$effect(() => {
		void [color, bolts, spread, branches, xOffset, angle, size, thickness, glow, intensity];
		void [speed, flicker, fade, opacity, lightMode, paused, dpr];
		untrack(() => refresh?.());
	});
</script>

<canvas bind:this={canvas} class={['lightning', className]} {style} aria-hidden="true"></canvas>

<style>
	.lightning {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
