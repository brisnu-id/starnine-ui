<script module lang="ts">
	const VERTEX = `#version 300 es
in vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }`;

	// light reflected off the rippled ribbons: r = radiance, g = glint, b = what feeds the bloom
	const FIELD = `#version 300 es
precision highp float;
uniform vec2 uView;
uniform vec2 uScale;
uniform vec2 uTurn;
uniform float uTime;
uniform float uWidth;
uniform float uWave;
uniform float uDepth;
uniform float uRough;
uniform float uSeed;
uniform float uTwist;
uniform vec3 uLight;
uniform float uFill;
uniform float uCamera;
uniform vec4 uPointer;
out vec4 outColor;

const float PI = 3.141592653589793;

vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
vec3 fade(vec3 t) { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }

// classic Perlin noise, Stefan Gustavson
float cnoise(vec3 P) {
  vec3 Pi0 = mod(floor(P), 289.0);
  vec3 Pi1 = mod(floor(P) + vec3(1.0), 289.0);
  vec3 Pf0 = fract(P);
  vec3 Pf1 = Pf0 - vec3(1.0);
  vec4 ix = vec4(Pi0.x, Pi1.x, Pi0.x, Pi1.x);
  vec4 iy = vec4(Pi0.yy, Pi1.yy);
  vec4 ixy = permute(permute(ix) + iy);
  vec4 ixy0 = permute(ixy + Pi0.zzzz);
  vec4 ixy1 = permute(ixy + Pi1.zzzz);
  vec4 gx0 = ixy0 / 7.0;
  vec4 gy0 = fract(floor(gx0) / 7.0) - 0.5;
  gx0 = fract(gx0);
  vec4 gz0 = vec4(0.5) - abs(gx0) - abs(gy0);
  vec4 sz0 = step(gz0, vec4(0.0));
  gx0 -= sz0 * (step(0.0, gx0) - 0.5);
  gy0 -= sz0 * (step(0.0, gy0) - 0.5);
  vec4 gx1 = ixy1 / 7.0;
  vec4 gy1 = fract(floor(gx1) / 7.0) - 0.5;
  gx1 = fract(gx1);
  vec4 gz1 = vec4(0.5) - abs(gx1) - abs(gy1);
  vec4 sz1 = step(gz1, vec4(0.0));
  gx1 -= sz1 * (step(0.0, gx1) - 0.5);
  gy1 -= sz1 * (step(0.0, gy1) - 0.5);
  vec3 g000 = vec3(gx0.x, gy0.x, gz0.x);
  vec3 g100 = vec3(gx0.y, gy0.y, gz0.y);
  vec3 g010 = vec3(gx0.z, gy0.z, gz0.z);
  vec3 g110 = vec3(gx0.w, gy0.w, gz0.w);
  vec3 g001 = vec3(gx1.x, gy1.x, gz1.x);
  vec3 g101 = vec3(gx1.y, gy1.y, gz1.y);
  vec3 g011 = vec3(gx1.z, gy1.z, gz1.z);
  vec3 g111 = vec3(gx1.w, gy1.w, gz1.w);
  vec4 norm0 = taylorInvSqrt(vec4(dot(g000, g000), dot(g010, g010), dot(g100, g100), dot(g110, g110)));
  g000 *= norm0.x; g010 *= norm0.y; g100 *= norm0.z; g110 *= norm0.w;
  vec4 norm1 = taylorInvSqrt(vec4(dot(g001, g001), dot(g011, g011), dot(g101, g101), dot(g111, g111)));
  g001 *= norm1.x; g011 *= norm1.y; g101 *= norm1.z; g111 *= norm1.w;
  float n000 = dot(g000, Pf0);
  float n100 = dot(g100, vec3(Pf1.x, Pf0.yz));
  float n010 = dot(g010, vec3(Pf0.x, Pf1.y, Pf0.z));
  float n110 = dot(g110, vec3(Pf1.xy, Pf0.z));
  float n001 = dot(g001, vec3(Pf0.xy, Pf1.z));
  float n101 = dot(g101, vec3(Pf1.x, Pf0.y, Pf1.z));
  float n011 = dot(g011, vec3(Pf0.x, Pf1.yz));
  float n111 = dot(g111, Pf1);
  vec3 f = fade(Pf0);
  vec4 nz = mix(vec4(n000, n100, n010, n110), vec4(n001, n101, n011, n111), f.z);
  vec2 nyz = mix(nz.xy, nz.zw, f.y);
  return 2.2 * mix(nyz.x, nyz.y, f.x);
}

float laneHash(float lane) {
  return fract(sin(lane * 91.3458 + uSeed * 17.17) * 47453.5453);
}

// GGX specular lobe with Smith visibility and Schlick fresnel
float lobe(float nh, float nl, float nv, float vh, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float distribution = a2 / (PI * d * d);
  float gv = nl * sqrt(nv * nv * (1.0 - a2) + a2);
  float gl = nv * sqrt(nl * nl * (1.0 - a2) + a2);
  float visibility = 0.5 / max(gv + gl, 0.0001);
  float fresnel = 0.028 + 0.972 * pow(1.0 - vh, 5.0);
  return distribution * visibility * fresnel * nl;
}

float glint(float lane, vec2 local) {
  float along = local.y / uWave - laneHash(lane) * 60.0;
  float h = 0.01;
  float slope = (cnoise(vec3(0.0, along + h, uTime)) - cnoise(vec3(0.0, along - h, uTime))) / (2.0 * h);
  slope *= 0.2 * uDepth;
  float spin = laneHash(lane + 0.37);
  float tilt = ((spin - 0.5) * 0.5 + sin(uTime * 2.1 + spin * 6.2831) * 0.06) * uTwist;
  vec3 normal = normalize(vec3(tilt, -slope, 1.0));
  vec3 view = normalize(vec3(-local, uCamera));
  float nv = max(dot(normal, view), 0.0001);
  vec3 light = normalize(uLight);
  vec3 halfway = normalize(light + view);
  float core = lobe(max(dot(normal, halfway), 0.0), max(dot(normal, light), 0.0), nv, max(dot(view, halfway), 0.0), uRough);
  vec3 fill = normalize(vec3(0.0, -uLight.y * 1.25, uLight.z));
  vec3 fillHalf = normalize(fill + view);
  return core + uFill * lobe(max(dot(normal, fillHalf), 0.0), max(dot(normal, fill), 0.0), nv, max(dot(view, fillHalf), 0.0), uRough);
}

void main() {
  vec2 css = gl_FragCoord.xy * uScale;
  vec2 local = mat2(uTurn.x, -uTurn.y, uTurn.y, uTurn.x) * (css - uView * 0.5);

  float across = local.x / uWidth + 0.5;
  float lane = floor(across);
  float u = across - lane;
  float value = glint(lane, local);

  // blend into the neighbouring beam across the seam so it does not alias
  float pixel = max(uScale.x, uScale.y);
  float seam = min(u, 1.0 - u) * uWidth;
  if (seam < pixel * 1.5) {
    float other = u < 0.5 ? lane - 1.0 : lane + 1.0;
    value = mix(value, glint(other, local), 0.5 * (1.0 - smoothstep(0.0, pixel * 1.5, seam)));
  }

  vec2 toPointer = css - uPointer.xy;
  value *= 1.0 + exp(-dot(toPointer, toPointer) / (2.0 * uPointer.w * uPointer.w)) * uPointer.z * 0.8;
  outColor = vec4(value, value, min(max(value - 0.18, 0.0), 6.0), 1.0);
}`;

	const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uField;
uniform vec2 uResolution;
uniform vec3 uColor;
uniform vec3 uInk;
uniform float uGain;
uniform float uGlow;
uniform float uPresence;
uniform float uGrain;
uniform float uFade;
uniform float uOpacity;
uniform float uLightMode;
out vec4 outColor;

float random(vec2 st) {
  return fract(sin(dot(st, vec2(12.9898, 78.233))) * 43758.5453123);
}

float grainNoise(vec2 st) {
  vec2 i = floor(st);
  vec2 f = fract(st);
  float a = random(i);
  float b = random(i + vec2(1.0, 0.0));
  float c = random(i + vec2(0.0, 1.0));
  float d = random(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

vec3 acesFilmic(vec3 color) {
  const mat3 inputMatrix = mat3(
    vec3(0.59719, 0.07600, 0.02840),
    vec3(0.35458, 0.90834, 0.13383),
    vec3(0.04823, 0.01566, 0.83777)
  );
  const mat3 outputMatrix = mat3(
    vec3(1.60475, -0.10208, -0.00327),
    vec3(-0.53108, 1.10813, -0.07276),
    vec3(-0.07367, -0.00605, 1.07602)
  );
  color = inputMatrix * (color / 0.6);
  vec3 a = color * (color + 0.0245786) - 0.000090537;
  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  return clamp(outputMatrix * (a / b), 0.0, 1.0);
}

vec3 toSrgb(vec3 color) {
  return mix(color * 12.92, 1.055 * pow(color, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), color));
}

float feather(float x, float edge) {
  float t = clamp(x / max(edge, 0.0001), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec4 base = textureLod(uField, uv, 0.0);
  // a cheap bloom from the blurrier mip levels
  float bloom = textureLod(uField, uv, 2.0).b * 0.3 + textureLod(uField, uv, 3.0).b * 0.3
    + textureLod(uField, uv, 4.0).b * 0.22 + textureLod(uField, uv, 5.0).b * 0.18;

  vec3 light = uColor * (base.r + bloom * uGlow) * uGain;
  light += mix(uColor, vec3(1.0), 0.7) * base.g * base.g * 0.12 * uGain;
  vec3 color = toSrgb(acesFilmic(light * uPresence));
  color = max(color - grainNoise(gl_FragCoord.xy) / 15.0 * uGrain, 0.0);

  float edge = uFade * 0.5;
  float mask = feather(uv.x, edge) * feather(1.0 - uv.x, edge) * feather(uv.y, edge) * feather(1.0 - uv.y, edge) * uOpacity;
  float dither = (random(gl_FragCoord.yx + 31.7) - 0.5) / 255.0;

  if (uLightMode > 0.5) {
    float alpha = clamp(max(color.r, max(color.g, color.b)) * 0.9 + dither, 0.0, 1.0) * mask;
    outColor = vec4(uInk * alpha, alpha);
  } else {
    color = clamp(color + dither, 0.0, 1.0) * mask;
    outColor = vec4(color, max(color.r, max(color.g, color.b)));
  }
}`;

	const INTRO_SECONDS = 1.6;
	const MAX_FIELD_PIXELS = 1_600_000;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	function link(gl: WebGL2RenderingContext, fragment: string) {
		const program = gl.createProgram();
		if (!program) return null;
		for (const [type, source] of [
			[gl.VERTEX_SHADER, VERTEX],
			[gl.FRAGMENT_SHADER, fragment]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)!.name;
			uniforms[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Any CSS colour for the light that glints off the beams. */
		color?: string;
		/** In px. */
		beamWidth?: number;
		/** Angle of the beams, in degrees. */
		rotation?: number;
		speed?: number;
		/** Length of the ripples along each beam, in px. */
		waveLength?: number;
		/** How deep the ripples are; deeper ones catch the light in more places. */
		depth?: number;
		/** From 0 for soft satin to 1 for sharp, glossy streaks. */
		sharpness?: number;
		/** Turns each beam a little on its own axis, 0 to 2. */
		twist?: number;
		/** A dimmer second light from the other side, 0 to 1.5. */
		fillLight?: number;
		/** Soft glow around the brightest glints. */
		glow?: number;
		brightness?: number;
		/** Picks another ripple pattern; any number works. */
		variation?: number;
		/** Film grain, 0 to 1. */
		grain?: number;
		/** Render resolution, 0.25 to 1; lower is faster. */
		quality?: number;
		/** The cursor moves the light along the beams and brightens the glints near it. */
		mouseInteraction?: boolean;
		mouseStrength?: number;
		/** Sweep the light in on mount. */
		intro?: boolean;
		/** Fade the edges into the page, 0 to 1. */
		fade?: number;
		opacity?: number;
		/** Soft ink glints for light backgrounds. */
		lightMode?: boolean;
		/** Solid colour behind the beams; transparent when left out. */
		backgroundColor?: string;
		paused?: boolean;
		/** Highest device pixel ratio, capped at 2. */
		dpr?: number;
	}

	let {
		color = '#19b378',
		beamWidth = 140,
		rotation = 30,
		speed = 1,
		waveLength = 233,
		depth = 1,
		sharpness = 0.6,
		twist = 0,
		fillLight = 0.3,
		glow = 0.6,
		brightness = 1.6,
		variation = 0,
		grain = 0.35,
		quality = 0.75,
		mouseInteraction = true,
		mouseStrength = 1,
		intro = true,
		fade = 0,
		opacity = 1,
		lightMode = false,
		backgroundColor,
		paused = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let refresh = () => {};

	const config = $derived({
		color,
		beamWidth: Math.max(8, beamWidth),
		rotation,
		speed,
		waveLength: Math.max(20, waveLength),
		depth: Math.max(0, depth),
		sharpness: clamp(sharpness, 0, 1),
		twist: clamp(twist, 0, 2),
		fillLight: clamp(fillLight, 0, 1.5),
		glow: Math.max(0, glow),
		brightness: Math.max(0, brightness),
		variation: Number(variation) || 0,
		grain: Math.max(0, grain),
		quality: clamp(quality, 0.25, 1),
		mouseInteraction,
		mouseStrength: Math.max(0, mouseStrength),
		intro,
		fade: clamp(fade, 0, 1),
		opacity: clamp(opacity, 0, 1),
		lightMode,
		paused,
		dpr
	});

	function start() {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false });
		const field = gl && link(gl, FIELD);
		const composite = gl && link(gl, COMPOSITE);
		if (!gl || !field || !composite) return; // no WebGL2: leave the box empty
		canvas.setAttribute('aria-hidden', 'true');
		container.append(canvas);

		const floatTarget = !!gl.getExtension('EXT_color_buffer_float');
		const vao = gl.createVertexArray();
		const buffer = gl.createBuffer();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		// the field gets a full mip chain: the composite reads its blurrier levels as bloom
		let texture: WebGLTexture | null = null;
		const framebuffer = gl.createFramebuffer();
		const target = { width: 0, height: 0 };
		const sizeTarget = (width: number, height: number) => {
			if (target.width === width && target.height === height) return;
			Object.assign(target, { width, height });
			gl.deleteTexture(texture);
			texture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, texture);
			const levels = Math.floor(Math.log2(Math.max(width, height))) + 1;
			gl.texStorage2D(gl.TEXTURE_2D, levels, floatTarget ? gl.RGBA16F : gl.RGBA8, width, height);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		};

		// any CSS colour, read back through a 1px canvas and turned linear
		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const linear = new Map<string, number[]>();
		const toLinear = (value: string) => {
			if (!linear.has(value) && probe) {
				probe.fillStyle = '#ffffff';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
				linear.set(value, [r, g, b].map((v) => Math.pow(v / 255, 2.2)));
			}
			return linear.get(value) ?? [1, 1, 1];
		};

		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { width: 1, height: 1, fieldWidth: 1, fieldHeight: 1 };
		const pointer = { x: 0, y: 0, inside: false };
		const glow = { clock: 0, intro: config.intro && !reduce ? 0 : 1, reach: 0, x: 0, y: 0, lightY: 0 };
		let frame = 0;
		let last = 0;
		let visible = true;

		const render = () => {
			const c = config;
			const t = glow.intro;
			const presence = t * t * t * (t * (t * 6 - 15) + 10);
			gl.bindVertexArray(vao);
			sizeTarget(view.fieldWidth, view.fieldHeight);

			const angle = (c.rotation * Math.PI) / 180;
			const reach = glow.reach * c.mouseStrength;
			let u = field.uniforms;
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.viewport(0, 0, target.width, target.height);
			gl.useProgram(field.program);
			gl.uniform2f(u.uView, view.width, view.height);
			gl.uniform2f(u.uScale, view.width / target.width, view.height / target.height);
			gl.uniform2f(u.uTurn, Math.cos(angle), Math.sin(angle));
			gl.uniform1f(u.uTime, (glow.clock * 0.12) % 289);
			gl.uniform1f(u.uWidth, c.beamWidth);
			gl.uniform1f(u.uWave, c.waveLength);
			gl.uniform1f(u.uDepth, c.depth);
			gl.uniform1f(u.uRough, 0.55 - c.sharpness * 0.5);
			gl.uniform1f(u.uSeed, c.variation);
			gl.uniform1f(u.uTwist, c.twist);
			gl.uniform1f(u.uFill, c.fillLight);
			// the intro sweeps the light in from below
			gl.uniform3f(u.uLight, 0, 3 + (1 - presence) * -9 + glow.lightY * reach, 10);
			gl.uniform1f(u.uCamera, view.height * 1.866);
			gl.uniform4f(
				u.uPointer,
				glow.x,
				view.height - glow.y,
				reach,
				Math.max(view.height, view.width) * 0.28
			);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.generateMipmap(gl.TEXTURE_2D);

			const tint = toLinear(c.color);
			const tone = 0.2126 * tint[0] + 0.7152 * tint[1] + 0.0722 * tint[2];
			const shade = Math.min(1, 0.18 / Math.max(tone, 0.001));
			u = composite.uniforms;
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(composite.program);
			gl.uniform2f(u.uResolution, canvas.width, canvas.height);
			gl.uniform3fv(u.uColor, tint);
			gl.uniform3fv(u.uInk, tint.map((v) => Math.pow(Math.min(1, v * shade), 1 / 2.2)));
			gl.uniform1f(u.uGain, c.brightness);
			gl.uniform1f(u.uGlow, c.glow);
			gl.uniform1f(u.uPresence, presence);
			gl.uniform1f(u.uGrain, c.grain * 1.75);
			gl.uniform1f(u.uFade, c.fade);
			gl.uniform1f(u.uOpacity, c.opacity);
			gl.uniform1f(u.uLightMode, c.lightMode ? 1 : 0);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.uniform1i(u.uField, 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!visible || document.hidden) return;
			const c = config;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			const moving = !c.paused && !reduce;
			if (moving) glow.clock += dt * c.speed;
			glow.intro = !c.intro || reduce ? 1 : Math.min(1, glow.intro + dt / INTRO_SECONDS);

			const engaged = c.mouseInteraction && pointer.inside && !reduce;
			if (engaged && glow.reach < 0.01) Object.assign(glow, { x: pointer.x, y: pointer.y });
			const follow = 1 - Math.exp(-dt * 7);
			glow.x += (pointer.x - glow.x) * follow;
			glow.y += (pointer.y - glow.y) * follow;
			glow.reach += ((engaged ? 1 : 0) - glow.reach) * (1 - Math.exp(-dt * (engaged ? 3.2 : 1.8)));
			// how far along the beams the cursor sits moves the light up or down them
			const turn = (c.rotation * Math.PI) / 180;
			const along =
				-Math.sin(turn) * (glow.x - view.width / 2) + Math.cos(turn) * (view.height / 2 - glow.y);
			glow.lightY = clamp((along / (view.height * 0.5)) * 3, -4, 4);
			render();

			const settling =
				glow.intro < 1 ||
				Math.abs((engaged ? 1 : 0) - glow.reach) > 0.002 ||
				Math.abs(pointer.x - glow.x) + Math.abs(pointer.y - glow.y) > 0.3;
			if (moving || settling) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		const wake = () => {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		};

		let sized = { quality: config.quality, dpr: config.dpr };
		const resize = () => {
			sized = { quality: config.quality, dpr: config.dpr };
			const width = Math.max(1, container.clientWidth);
			const height = Math.max(1, container.clientHeight);
			const ratio = Math.min(config.dpr || devicePixelRatio || 1, 2);
			Object.assign(view, { width, height });
			canvas.width = Math.max(1, Math.round(width * ratio));
			canvas.height = Math.max(1, Math.round(height * ratio));
			let share = config.quality * ratio;
			if (width * height * share * share > MAX_FIELD_PIXELS)
				share = Math.sqrt(MAX_FIELD_PIXELS / (width * height));
			view.fieldWidth = Math.max(1, Math.round(width * share));
			view.fieldHeight = Math.max(1, Math.round(height * share));
			render();
			wake();
		};

		refresh = () => {
			if (config.quality !== sized.quality || config.dpr !== sized.dpr) return resize();
			if (!frame) render();
			wake();
		};

		// listen on the window so content laid over the background does not block the cursor
		const onMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.inside =
				pointer.x >= 0 && pointer.y >= 0 && pointer.x <= rect.width && pointer.y <= rect.height;
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		const onVisibility = () => {
			last = 0;
			wake();
		};

		const resizer = new ResizeObserver(resize);
		resizer.observe(container);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			last = 0;
			wake();
		});
		watcher.observe(container);
		addEventListener('pointermove', onMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		return () => {
			cancelAnimationFrame(frame);
			refresh = () => {};
			resizer.disconnect();
			watcher.disconnect();
			removeEventListener('pointermove', onMove);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteTexture(texture);
			gl.deleteFramebuffer(framebuffer);
			gl.deleteProgram(field.program);
			gl.deleteProgram(composite.program);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	}

	$effect(() => untrack(start));

	$effect(() => {
		void config;
		refresh();
	});
</script>

<div
	bind:this={container}
	class={['beams', className]}
	style:background={backgroundColor}
	{...rest}
></div>

<style>
	.beams {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.beams :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
