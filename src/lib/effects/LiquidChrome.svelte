<script module lang="ts">
	// cap on rendered pixels, so large screens stay smooth
	const PIXEL_BUDGET = 2.4e6;
	// CSS px per ripple simulation cell
	const RIPPLE_CELL = 4;
	const RIPPLE_STEP = 1 / 120;

	type Pass = { program: WebGLProgram; uniform: Record<string, WebGLUniformLocation | null> };
	type Target = { texture: WebGLTexture; framebuffer: WebGLFramebuffer };
	type Stroke = { ax: number; ay: number; bx: number; by: number; strength: number; radius: number };

	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	// a damped wave equation: r holds the height now, g the height one step ago
	const ripple = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uState;
uniform vec2 uSize;
uniform vec4 uStroke;
uniform vec2 uImpulse;
out vec4 fragColor;

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  return length(p - a - ab * t);
}

void main() {
  vec2 texel = 1.0 / uSize;
  vec2 uv = gl_FragCoord.xy * texel;
  vec2 state = texture(uState, uv).rg;
  vec2 around =
    texture(uState, uv - vec2(texel.x, 0.0)).rg +
    texture(uState, uv + vec2(texel.x, 0.0)).rg +
    texture(uState, uv - vec2(0.0, texel.y)).rg +
    texture(uState, uv + vec2(0.0, texel.y)).rg -
    4.0 * state;
  float next = (state.r + (state.r - state.g) * 0.982 + 0.3 * around.r + 0.08 * (around.r - around.g)) * 0.998;
  if (uImpulse.x != 0.0) {
    float d = segment(gl_FragCoord.xy, uStroke.xy, uStroke.zw) / uImpulse.y;
    next += uImpulse.x * exp(-d * d);
  }
  fragColor = vec4(next, state.r, 0.0, 1.0);
}`;

	const slope = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uState;
uniform vec2 uSize;
out vec4 fragColor;

void main() {
  vec2 texel = 1.0 / uSize;
  vec2 uv = gl_FragCoord.xy * texel;
  float left = texture(uState, uv - vec2(texel.x, 0.0)).r;
  float right = texture(uState, uv + vec2(texel.x, 0.0)).r;
  float down = texture(uState, uv - vec2(0.0, texel.y)).r;
  float up = texture(uState, uv + vec2(0.0, texel.y)).r;
  fragColor = vec4((right - left) * 0.5, (up - down) * 0.5, 0.0, 1.0);
}`;

	const chrome = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uUnit;
uniform float uTime;
uniform float uAmplitude;
uniform vec2 uFrequency;
uniform float uDetail;
uniform float uSharpness;
uniform float uDepth;
uniform float uPresence;
uniform vec3 uTint;
uniform vec2 uShift;
uniform float uRoughness;
uniform float uExposure;
uniform float uLight;
uniform sampler2D uSlope;
uniform vec2 uSlopeSize;
uniform float uRipple;
out vec4 fragColor;

// bicubic B-spline read of the ripple slopes from four bilinear taps
vec2 slopeAt(vec2 uv) {
  vec2 st = uv * uSlopeSize - 0.5;
  vec2 i = floor(st);
  vec2 f = st - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (-f3 + 3.0 * f2 - 3.0 * f + 1.0) / 6.0;
  vec2 w1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0;
  vec2 w2 = (-3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 h0 = (i - 0.5 + w1 / g0) / uSlopeSize;
  vec2 h1 = (i + 1.5 + w3 / g1) / uSlopeSize;
  vec2 a = texture(uSlope, h0).rg;
  vec2 b = texture(uSlope, vec2(h1.x, h0.y)).rg;
  vec2 c = texture(uSlope, vec2(h0.x, h1.y)).rg;
  vec2 d = texture(uSlope, h1).rg;
  return g0.y * (g0.x * a + g1.x * b) + g1.y * (g0.x * c + g1.x * d);
}

// a soft rounded-rectangle softbox
float lamp(vec2 p, vec2 center, vec2 size, float soft) {
  vec2 grown = size + soft;
  vec2 q = (p - center) / grown;
  q *= q;
  float d = sqrt(sqrt(dot(q, q)));
  float edge = soft / min(grown.x, grown.y);
  float shape = (1.0 - smoothstep(1.0 - edge, 1.0 + edge, d)) * (1.0 - 0.45 * d * d);
  return shape * size.x * size.y / (grown.x * grown.y);
}

// the studio the chrome reflects: softboxes over a dark floor, or a bright one in light mode
vec3 studio(vec3 r, float blur) {
  vec2 p = r.xy / max(r.z + 1.0, 0.05);
  p += uShift * smoothstep(0.3, 1.0, length(p));
  float radius = length(p);
  float soft = 0.008 + blur;
  vec2 dir = p / max(radius, 1e-3);
  float key = lamp(p, vec2(-0.25, 0.42), vec2(0.3, 0.12), soft);
  float side = lamp(p, vec2(0.48, 0.12), vec2(0.06, 0.3), soft);
  float ground = lamp(p, vec2(-0.1, -0.55), vec2(0.45, 0.06), soft);
  float rise = smoothstep(-1.0, 1.0, dir.y);
  if (uLight > 0.5) {
    float edge = 0.008 + blur * 0.8;
    float lobe = smoothstep(0.15, 0.85, 0.5 + 0.5 * sin(atan(dir.y, dir.x) * 2.0 + 0.9));
    float tone = mix(2.4, 0.95, smoothstep(0.5 - edge, 1.0 + edge, radius));
    tone = mix(tone, 0.02, smoothstep(0.98 - edge, 1.12 + edge, radius));
    tone = mix(tone, mix(0.03, 0.3, lobe) * (0.8 + 0.4 * rise), smoothstep(1.15 - edge, 1.3 + edge, radius));
    float width = 0.035 + edge;
    tone += 2.4 * exp(-pow((radius - 1.4) / width, 2.0)) * min(1.0, 0.06 / width) * (0.6 + 0.4 * rise);
    return vec3(tone) * (1.0 - 0.5 * side) * (1.0 - 0.3 * ground) + 0.8 * key;
  }
  float width = 0.015 + soft * 2.0;
  float rim = exp(-abs(radius - 1.0) / width) * 0.031 / width * (0.8 + smoothstep(-0.5, 0.8, p.y));
  float band = 1.0 - 0.95 * smoothstep(1.04 - soft, 1.12 + soft, radius);
  float wall = smoothstep(1.25, 1.55, radius) * (0.6 + 0.4 * rise);
  float streak = smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(atan(dir.y, dir.x) * 3.0 + 0.6));
  vec3 color = vec3(0.004, 0.004, 0.005) + 0.02 * smoothstep(-0.4, 0.6, p.y);
  color += vec3(1.0, 0.97, 0.94) * key * 4.0 + vec3(0.9, 0.95, 1.0) * side * 3.0 + ground * 1.2;
  color += vec3(1.0, 0.98, 0.95) * rim;
  return color * band + vec3(mix(0.45, 1.8, streak)) * wall;
}

vec3 shade(vec2 slope, vec3 v, float blur, vec3 f0) {
  float steep = length(slope);
  slope *= 3.0 * tanh(steep / 3.0) / max(steep, 1e-6);
  vec3 n = normalize(vec3(-slope, 1.0));
  float facing = clamp(dot(n, -v), 0.0, 1.0);
  return studio(reflect(v, n), blur) * (f0 + (1.0 - f0) * pow(1.0 - facing, 5.0));
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 uv = (2.0 * frag - uResolution) / uUnit;
  // domain-warp the plane, tracking the Jacobian rows to get the ribbon direction
  vec2 p = uv;
  vec2 rowX = vec2(1.0, 0.0);
  vec2 rowY = vec2(0.0, 1.0);
  float amplitude = uAmplitude * uPresence;
  for (float i = 1.0; i < 9.0; i++) {
    if (i > uDetail) break;
    float a = amplitude / i;
    float soften = exp(0.3 - 0.3 * i);
    float argX = i * uFrequency.x * p.y + uTime;
    p.x += a * cos(argX);
    rowX -= a * sin(argX) * i * uFrequency.x * soften * rowY;
    float argY = i * uFrequency.y * p.x + uTime;
    p.y += a * cos(argY);
    rowY -= a * sin(argY) * i * uFrequency.y * soften * rowX;
  }
  float phase = uTime - p.x - p.y;
  vec2 field = -(rowX + rowY);
  float density = max(length(field), 1e-3);
  vec2 across = field / density;
  float k = uSharpness;
  float sn = sin(phase);
  float cs = cos(phase);
  float th = tanh(k * sn);
  float bevel = (1.0 - th * th) / tanh(k);
  float fade = smoothstep(3.0, 9.0, 3.14159 * uUnit / density);
  float weight = uDepth * uPresence * fade;
  vec2 slope = k * cs * bevel * weight * across + slopeAt(frag / uResolution) * uRipple;
  vec2 sweep = -k * bevel * (sn + 2.0 * k * cs * cs * th) * weight * density * 2.0 / uUnit * across;
  // supersample across the crease where the slope turns faster than a pixel
  vec2 stepX = dFdx(slope);
  vec2 stepY = dFdy(slope);
  vec2 crease = dot(stepX, stepX) > dot(stepY, stepY) ? stepX : stepY;
  if (dot(crease, crease) > dot(sweep, sweep)) sweep = crease;
  float bend = length(sweep);
  float alpha = smoothstep(0.0, 0.1, length(slope));
  vec3 f0 = mix(vec3(1.0), uTint, smoothstep(0.05, 0.6, length(slope))) * 0.92;
  vec3 v = normalize(vec3(uv * 0.08, -1.0));
  float blur = uRoughness * 0.35;
  vec3 light;
  if (bend < 0.01) {
    light = shade(slope, v, blur + bend * 0.5, f0);
  } else {
    light = vec3(0.0);
    for (float t = -0.375; t < 0.4; t += 0.25) {
      light += shade(slope + sweep * t, v, blur + bend * 0.15, f0);
    }
    light *= 0.25;
  }
  vec3 color = pow(aces(light * uExposure), vec3(1.0 / 2.2));
  float grain = fract(52.9829189 * fract(dot(frag, vec2(0.06711056, 0.00583715))));
  color += (grain - 0.5) / 255.0;
  fragColor = vec4(clamp(color, 0.0, 1.0) * alpha, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	// hex or rgb() text, or channels from 0 to 1
	function parseColor(value: string | number[]) {
		if (Array.isArray(value)) return [0, 1, 2].map((i) => clamp(Number(value[i]) || 0, 0, 1));
		const text = String(value || '').trim();
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)?.[1];
		if (hex) {
			const full = hex.length === 3 ? hex.replace(/./g, (digit) => digit + digit) : hex;
			return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
		}
		const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
		if (rgb) return rgb.slice(1, 4).map((channel) => clamp(parseFloat(channel) / 255, 0, 1));
		return [1, 1, 1];
	}

	function link(gl: WebGL2RenderingContext, source: string): Pass | null {
		const program = gl.createProgram();
		for (const [type, text] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, source]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, text);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniform: Pass['uniform'] = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const { name } = gl.getActiveUniform(program, i)!;
			uniform[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniform };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Tint of the chrome where it curves: hex, rgb() or channels from 0 to 1. */
		color?: string | number[];
		/** 0 holds the ribbons still. */
		speed?: number;
		/** How far the ribbons swirl. */
		amplitude?: number;
		/** Ribbon count across the width. */
		frequencyX?: number;
		/** Ribbon count across the height. */
		frequencyY?: number;
		/** Layers of swirl, 1 to 8. */
		detail?: number;
		/** Width of each ribbon. */
		thickness?: number;
		/** How deep the ribbons look. */
		depth?: number;
		/** Blur of the reflections, 0 (mirror) to 1. */
		roughness?: number;
		exposure?: number;
		/** Ripples under the pointer and tilt toward it. */
		interactive?: boolean;
		rippleStrength?: number;
		rippleSize?: number;
		/** How far the reflections turn with the pointer. */
		tilt?: number;
		/** Swirl the ribbons up out of a flat pool on mount. */
		intro?: boolean;
		/** Reflect a bright studio instead of a dark one. */
		lightMode?: boolean;
		maxDevicePixelRatio?: number;
		class?: string;
		style?: string;
	}

	let {
		color = '#a3eccb',
		speed = 0.2,
		amplitude = 0.3,
		frequencyX = 3,
		frequencyY = 3,
		detail = 4,
		thickness = 1,
		depth = 1,
		roughness = 0.3,
		exposure = 1,
		interactive = true,
		rippleStrength = 1,
		rippleSize = 1,
		tilt = 1,
		intro = true,
		lightMode = false,
		maxDevicePixelRatio = 2,
		class: className,
		style
	}: Props = $props();

	let host: HTMLDivElement;
	// bumped when a lost context comes back, to build everything again
	let generation = $state(0);
	let refresh: (() => void) | undefined;

	const look = $derived({
		tint: parseColor(color).map((channel) => channel ** 2.2),
		speed: Math.max(0, speed),
		amplitude: clamp(amplitude, 0, 2),
		frequency: [Math.max(0.1, frequencyX), Math.max(0.1, frequencyY)],
		detail: clamp(Math.round(detail), 1, 8),
		sharpness: 5 / (3 * clamp(thickness, 0.25, 4)),
		depth: Math.max(0, depth),
		roughness: clamp(roughness, 0, 1),
		exposure: Math.max(0, exposure),
		interactive,
		rippleStrength: Math.max(0, rippleStrength),
		rippleSize: clamp(rippleSize, 0.2, 4),
		tilt: Math.max(0, tilt),
		intro,
		lightMode,
		maxRatio: clamp(maxDevicePixelRatio, 0.5, 3)
	});

	$effect(() => {
		const first = generation === 0;
		return untrack(() => mount(first));
	});

	// a sleeping loop has to repaint when a prop changes
	$effect(() => {
		void look;
		refresh?.();
	});

	function mount(first: boolean) {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', {
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			powerPreference: 'high-performance'
		});
		const surface = gl && link(gl, chrome);
		if (!gl || !surface) return; // no WebGL2: leave the box empty
		canvas.setAttribute('aria-hidden', 'true');
		host.append(canvas);

		// the ripples need float render targets; without them the chrome still swirls
		const floats = Boolean(gl.getExtension('EXT_color_buffer_float'));
		const wave = floats ? link(gl, ripple) : null;
		const gradient = floats ? link(gl, slope) : null;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const vao = gl.createVertexArray();
		const grid = { width: 1, height: 1 };
		const states: Target[] = [];
		let slopes: Target | null = null;
		let front = 0;
		let unit = 1;
		const pointer = { x: 0, y: 0, nx: 0, ny: 0, inside: false, ready: false };
		const view = { yaw: 0, pitch: 0, yawSpeed: 0, pitchSpeed: 0 };
		const strokes: Stroke[] = [];
		let time = Math.random() * 40;
		let presence = look.intro && !reduced && first ? 0 : 1;
		let energy = 0;
		let backlog = 0;
		let raf = 0;
		let last = 0;
		let visible = true;
		let lost = false;

		const makeTarget = (width: number, height: number): Target => {
			const texture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, width, height, 0, gl.RG, gl.HALF_FLOAT, null);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			const framebuffer = gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
			gl.clearColor(0, 0, 0, 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			return { texture, framebuffer };
		};
		const dropTargets = () => {
			for (const target of [...states, slopes]) {
				if (!target) continue;
				gl.deleteTexture(target.texture);
				gl.deleteFramebuffer(target.framebuffer);
			}
			states.length = 0;
			slopes = null;
		};

		const resize = () => {
			const rect = host.getBoundingClientRect();
			const cssWidth = Math.max(1, rect.width);
			const cssHeight = Math.max(1, rect.height);
			const ratio = Math.min(
				devicePixelRatio || 1,
				look.maxRatio,
				Math.sqrt(PIXEL_BUDGET / (cssWidth * cssHeight))
			);
			const width = Math.max(1, Math.round(cssWidth * ratio));
			const height = Math.max(1, Math.round(cssHeight * ratio));
			if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
			unit = Math.min(width, height);
			if (!wave || !gradient) return;
			const columns = clamp(Math.round(cssWidth / RIPPLE_CELL), 16, 512);
			const rows = clamp(Math.round(cssHeight / RIPPLE_CELL), 16, 512);
			if (columns === grid.width && rows === grid.height && states.length) return;
			dropTargets();
			Object.assign(grid, { width: columns, height: rows });
			states.push(makeTarget(columns, rows), makeTarget(columns, rows));
			slopes = makeTarget(columns, rows);
		};

		const simulate = (steps: number) => {
			if (!wave || !gradient || !slopes) return;
			gl.useProgram(wave.program);
			gl.viewport(0, 0, grid.width, grid.height);
			gl.uniform2f(wave.uniform.uSize, grid.width, grid.height);
			gl.activeTexture(gl.TEXTURE0);
			gl.uniform1i(wave.uniform.uState, 0);
			for (let step = 0; step < steps; step++) {
				// one stroke per frame keeps a fast drag from piling up in one step
				const stroke = step === 0 ? strokes.shift() : undefined;
				if (stroke) {
					gl.uniform4f(wave.uniform.uStroke, stroke.ax, stroke.ay, stroke.bx, stroke.by);
					gl.uniform2f(wave.uniform.uImpulse, stroke.strength, stroke.radius);
				} else gl.uniform2f(wave.uniform.uImpulse, 0, 1);
				gl.bindTexture(gl.TEXTURE_2D, states[front].texture);
				gl.bindFramebuffer(gl.FRAMEBUFFER, states[1 - front].framebuffer);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				front = 1 - front;
			}
			gl.useProgram(gradient.program);
			gl.uniform2f(gradient.uniform.uSize, grid.width, grid.height);
			gl.uniform1i(gradient.uniform.uState, 0);
			gl.bindTexture(gl.TEXTURE_2D, states[front].texture);
			gl.bindFramebuffer(gl.FRAMEBUFFER, slopes.framebuffer);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const render = () => {
			const u = surface.uniform;
			gl.bindVertexArray(vao);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(surface.program);
			gl.uniform2f(u.uResolution, canvas.width, canvas.height);
			gl.uniform1f(u.uUnit, unit);
			gl.uniform1f(u.uTime, time);
			gl.uniform1f(u.uAmplitude, look.amplitude);
			gl.uniform2fv(u.uFrequency, look.frequency);
			gl.uniform1f(u.uDepth, look.depth);
			gl.uniform1f(u.uDetail, look.detail);
			gl.uniform1f(u.uSharpness, look.sharpness);
			gl.uniform1f(u.uPresence, 1 - (1 - presence) ** 3);
			gl.uniform3fv(u.uTint, look.tint);
			gl.uniform2f(u.uShift, view.yaw, view.pitch);
			gl.uniform1f(u.uRoughness, look.roughness);
			gl.uniform1f(u.uExposure, look.exposure);
			gl.uniform1f(u.uLight, look.lightMode ? 1 : 0);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, slopes?.texture ?? null);
			gl.uniform1i(u.uSlope, 0);
			gl.uniform2f(u.uSlopeSize, grid.width, grid.height);
			gl.uniform1f(u.uRipple, slopes ? look.rippleStrength * 2.2 : 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const frame = (now: number) => {
			raf = 0;
			if (lost) return;
			const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
			last = Math.max(last, now);
			time += dt * look.speed * (reduced ? 0.25 : 1);
			presence = Math.min(1, presence + dt / 1.8);

			// the reflections lean toward the pointer, or sway on their own, on a damped spring
			const hovering = look.interactive && pointer.inside;
			const reach = reduced ? 0 : look.tilt;
			const yaw = (hovering ? pointer.nx * 0.35 : 0.22 * Math.sin(time * 1.3)) * reach;
			const pitch = (hovering ? -pointer.ny * 0.28 : 0.16 * Math.sin(time * 0.9 + 1.7)) * reach;
			const stiffness = 36;
			const damping = 2 * Math.sqrt(stiffness) * 0.95;
			view.yawSpeed += ((yaw - view.yaw) * stiffness - view.yawSpeed * damping) * dt;
			view.pitchSpeed += ((pitch - view.pitch) * stiffness - view.pitchSpeed * damping) * dt;
			view.yaw += view.yawSpeed * dt;
			view.pitch += view.pitchSpeed * dt;

			gl.bindVertexArray(vao);
			if (slopes) {
				backlog += dt;
				const steps = Math.min(4, Math.floor(backlog / RIPPLE_STEP));
				backlog -= steps * RIPPLE_STEP;
				if (steps > 0) {
					simulate(steps);
					energy *= 0.982 ** steps;
				}
			}
			render();

			const settling =
				Math.abs(view.yawSpeed) + Math.abs(view.pitchSpeed) > 1e-4 ||
				Math.abs(yaw - view.yaw) + Math.abs(pitch - view.pitch) > 1e-4;
			const busy = look.speed > 0 || presence < 1 || settling || energy > 0.002 || strokes.length > 0;
			if (busy && visible && !document.hidden) raf = requestAnimationFrame(frame);
		};

		const wake = () => {
			if (raf || lost || !visible || document.hidden) return;
			last = performance.now();
			raf = requestAnimationFrame(frame);
		};
		refresh = () => {
			resize();
			render();
			wake();
		};

		const locate = (clientX: number, clientY: number) => {
			const rect = host.getBoundingClientRect();
			const x = (clientX - rect.left) / rect.width;
			const y = (clientY - rect.top) / rect.height;
			return {
				x: x * grid.width,
				y: (1 - y) * grid.height,
				nx: x * 2 - 1,
				ny: y * 2 - 1,
				inside: clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
			};
		};

		const push = (stroke: Stroke) => {
			if (!slopes || !look.interactive || reduced) return;
			strokes.push(stroke);
			if (strokes.length > 6) strokes.shift();
			energy = 1;
		};

		// listen on the window so content layered over the background does not block the pointer
		const onMove = (event: PointerEvent) => {
			const spot = locate(event.clientX, event.clientY);
			pointer.nx = clamp(spot.nx, -1, 1);
			pointer.ny = clamp(spot.ny, -1, 1);
			pointer.inside = spot.inside;
			if (spot.inside && pointer.ready) {
				const travel = Math.hypot(spot.x - pointer.x, spot.y - pointer.y);
				if (travel > 0.25)
					push({
						ax: pointer.x,
						ay: pointer.y,
						bx: spot.x,
						by: spot.y,
						strength: -Math.min(0.45, 0.04 + travel * 0.045) * look.rippleSize,
						radius: 4 * look.rippleSize
					});
			}
			pointer.x = spot.x;
			pointer.y = spot.y;
			pointer.ready = spot.inside;
			wake();
		};
		const onDown = (event: PointerEvent) => {
			const spot = locate(event.clientX, event.clientY);
			if (!spot.inside) return;
			const { x, y } = spot;
			const size = look.rippleSize;
			push({ ax: x, ay: y, bx: x, by: y, strength: -1.6 * size, radius: 6 * size });
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			pointer.ready = false;
			wake();
		};
		// a lifted finger leaves the surface
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') onLeave();
		};
		const onLost = (event: Event) => {
			event.preventDefault();
			lost = true;
			cancelAnimationFrame(raf);
			raf = 0;
		};
		const onRestored = () => generation++;
		const onVisibility = () => wake();

		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('pointercancel', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		canvas.addEventListener('webglcontextlost', onLost);
		canvas.addEventListener('webglcontextrestored', onRestored);
		const sizes = new ResizeObserver(() => refresh?.());
		sizes.observe(host);
		const sight = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			wake();
		});
		sight.observe(host);
		resize();
		wake();

		return () => {
			cancelAnimationFrame(raf);
			refresh = undefined;
			sizes.disconnect();
			sight.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			canvas.removeEventListener('webglcontextlost', onLost);
			canvas.removeEventListener('webglcontextrestored', onRestored);
			if (!gl.isContextLost()) {
				dropTargets();
				gl.deleteVertexArray(vao);
				for (const pass of [surface, wave, gradient]) if (pass) gl.deleteProgram(pass.program);
				gl.getExtension('WEBGL_lose_context')?.loseContext();
			}
			canvas.remove();
		};
	}
</script>

<div bind:this={host} class={['liquid-chrome', className]} {style}></div>

<style>
	.liquid-chrome {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.liquid-chrome :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
