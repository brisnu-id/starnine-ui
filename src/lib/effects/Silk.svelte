<script module lang="ts">
	interface Shader {
		program: WebGLProgram;
		uniforms: Record<string, WebGLUniformLocation | null>;
	}

	/** A click ripple spreading from where the container was pressed, in 0..1 coordinates. */
	interface Ripple {
		x: number;
		y: number;
		age: number;
	}

	const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	// The fabric height function and the pointer and ripple distortion, shared by both passes.
	const silkChunk = /* glsl */ `
uniform vec2 uView;
uniform float uScale;
uniform float uRotation;
uniform float uTime;
uniform float uWave;
uniform float uRipple;
uniform float uFold;
uniform vec2 uShift;
uniform vec4 uPointer;
uniform vec2 uDrag;
uniform vec4 uWaves[4];

const float e = 2.71828182845904523536;

float noise(vec2 texCoord) {
  float G = e;
  vec2 r = (G * sin(G * texCoord));
  return fract(r.x * r.y * (1.0 + texCoord.x));
}

vec2 rotateUvs(vec2 uv, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  mat2 rot = mat2(c, -s, s, c);
  return rot * uv;
}

vec2 bend(vec2 uv) {
  vec2 aspect = vec2(uView.x / uView.y, 1.0);
  vec2 offset = (uv - uPointer.xy) * aspect;
  float touch = uPointer.z * exp(-dot(offset, offset) / (uPointer.w * uPointer.w));
  uv -= uDrag * touch;
  for (int i = 0; i < 4; i++) {
    vec4 wave = uWaves[i];
    if (wave.w <= 0.0) continue;
    vec2 q = (uv - wave.xy) * aspect;
    float dist = length(q);
    float front = dist - wave.z;
    float ring = exp(-front * front * 60.0) * wave.w;
    uv += q / max(dist, 0.0001) / aspect * ring * 0.034 * sin(front * 34.0);
  }
  return uv;
}

float silk(vec2 vUv) {
  vec2 uv = rotateUvs(vUv * uScale, uRotation);
  vec2 tex = uv * uScale + uShift;
  float tOffset = uTime;
  tex.y += 0.03 * uWave * sin(8.0 * tex.x - tOffset);
  return 0.6 + 0.4 * uFold * sin(5.0 * (tex.x + tex.y + cos(3.0 * tex.x + 5.0 * tex.y) + 0.02 * tOffset) + uRipple * sin(20.0 * (tex.x + tex.y - 0.1 * tOffset)));
}
`;

	// Low-resolution highlight field; its mip chain becomes the glow.
	const fieldFragment = /* glsl */ `#version 300 es
precision highp float;
${silkChunk}
out vec4 outColor;

void main() {
  vec2 vUv = gl_FragCoord.xy / uView;
  float pattern = silk(bend(vUv));
  float n = clamp((pattern - 0.2) / 0.8, 0.0, 1.0);
  outColor = vec4(pow(n, 6.0), 0.0, 0.0, 1.0);
}`;

	const compositeFragment = /* glsl */ `#version 300 es
precision highp float;
${silkChunk}
uniform sampler2D uBloom;
uniform vec3 uColor;
uniform vec3 uSheenColor;
uniform float uNoiseIntensity;
uniform float uDepth;
uniform float uSheen;
uniform float uGlow;
uniform float uLightMode;
uniform vec3 uLight;
uniform vec2 uStep;
uniform float uPresence;
uniform float uFade;
out vec4 outColor;

float smootherstep01(float t) {
  t = clamp(t, 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

vec3 softClip(vec3 c) {
  vec3 over = max(c - 0.75, 0.0);
  return min(c, 0.75) + 0.25 * (1.0 - exp(-over * 4.0));
}

void main() {
  vec2 vUv = gl_FragCoord.xy / uView;
  vec2 coord = bend(vUv);
  float pattern = silk(coord);
  float rnd = noise(gl_FragCoord.xy);
  float n = clamp((pattern - 0.2) / 0.8, 0.0, 1.0);

  float gx = silk(coord + vec2(uStep.x, 0.0)) - pattern;
  float gy = silk(coord + vec2(0.0, uStep.y)) - pattern;
  vec3 normal = normalize(vec3(-gx * 26.0, -gy * 26.0, 1.0));
  vec3 toLight = normalize(vec3(uLight.xy, 0.85));
  float relief = 1.0 + (dot(normal, toLight) - toLight.z) * 1.8 * uDepth;
  vec3 halfway = normalize(toLight + vec3(0.0, 0.0, 1.0));
  float gloss = pow(max(dot(normal, halfway), 0.0), 48.0) * smoothstep(0.25, 0.85, n);
  float crest = pow(n, 5.0);
  float shine = (gloss * 0.85 + crest * 0.4) * uSheen * (1.0 + uLight.z * 0.6);

  float bloom = 0.0;
  if (uGlow > 0.0) {
    bloom += textureLod(uBloom, vUv, 1.0).r * 0.35;
    bloom += textureLod(uBloom, vUv, 2.0).r * 0.3;
    bloom += textureLod(uBloom, vUv, 3.0).r * 0.2;
    bloom += textureLod(uBloom, vUv, 4.0).r * 0.15;
  }

  vec3 result;
  if (uLightMode > 0.5) {
    float fold = smoothstep(0.28, 0.9, pattern);
    float specular = smoothstep(0.72, 0.98, pattern);
    vec3 shadowColor = uColor * (0.72 - 0.12 * uDepth);
    vec3 bodyColor = min(uColor * 1.18, vec3(1.0));
    vec3 lightBase = mix(shadowColor, bodyColor, fold) * mix(1.0, relief, 0.6);
    lightBase = mix(lightBase, vec3(1.0), clamp(specular * 0.92 + shine * 0.22 + bloom * uGlow * 0.2, 0.0, 1.0));
    float fineNoise = noise(gl_FragCoord.xy * 0.63 + vec2(17.0, 41.0));
    float grainSignal = (rnd + fineNoise - 1.0);
    float grainStrength = clamp(uNoiseIntensity * 0.038, 0.0, 0.16);
    result = clamp(lightBase + grainSignal * grainStrength, 0.0, 1.0);
  } else {
    float grain = rnd / 15.0 * uNoiseIntensity;
    float floorValue = mix(0.2, 0.03, uDepth);
    float curve = uDepth > 0.0 ? pow(n, 1.0 + 1.4 * uDepth) : n;
    float shade = uDepth > 0.0 ? floorValue + (1.0 - floorValue) * curve : pattern;
    vec3 tone = mix(uColor, pow(uColor, vec3(1.45)), (1.0 - n) * uDepth);
    vec3 lit = tone * shade * relief - vec3(grain);
    vec3 tint = mix(uColor, uSheenColor, 0.8);
    vec3 extra = tint * (shine + bloom * uGlow * 0.55);
    float blend = clamp((uSheen + uGlow) * 4.0, 0.0, 1.0);
    result = mix(clamp(lit, 0.0, 1.0), clamp(softClip(lit + extra), 0.0, 1.0), blend);
  }

  float edge = uFade * 0.5;
  float mask = 1.0;
  if (edge > 0.0) {
    mask = smootherstep01(vUv.x / edge) * smootherstep01((1.0 - vUv.x) / edge);
    mask *= smootherstep01(vUv.y / edge) * smootherstep01((1.0 - vUv.y) / edge);
  }
  float alpha = uPresence * mask;
  outColor = vec4(result * alpha, alpha);
}`;

	const INTRO_SECONDS = 2.2;
	/** How far back in time the fabric starts, so it settles into place during the intro. */
	const INTRO_RUSH = 1.6;
	const RIPPLE_LIFE = 1.6;
	/** Where the light comes from at rest, as a direction on the screen. */
	const REST_LIGHT = [-0.55, 0.7];
	const LIGHT_TILT = Math.hypot(REST_LIGHT[0], REST_LIGHT[1]);

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

	/** A stable pseudo-random offset into the fabric pattern per `variation` value. */
	function variationShift(variation: number) {
		const n = Number(variation) || 0;
		if (!n) return [0, 0];
		const wave = (k: number) => {
			const v = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453;
			return v - Math.floor(v) - 0.5;
		};
		return [wave(1) * 6, wave(2) * 6];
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

	function link(gl: WebGL2RenderingContext, fragmentSource: string): Shader | null {
		const vert = compile(gl, gl.VERTEX_SHADER, vertex);
		const frag = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
		const program = gl.createProgram();
		if (!vert || !frag || !program) return null;
		gl.attachShader(program, vert);
		gl.attachShader(program, frag);
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		gl.deleteShader(vert);
		gl.deleteShader(frag);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Shader['uniforms'] = {};
		const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < total; i++) {
			const info = gl.getActiveUniform(program, i);
			if (info) uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, info.name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';

	interface Props {
		/** How fast the fabric flows; 0 holds it still. */
		speed?: number;
		/** Size of the folds. */
		scale?: number;
		/** Colour of the fabric. */
		color?: string;
		/** Colour of the glossy highlights. */
		sheenColor?: string;
		/** Grain on the fabric. */
		noiseIntensity?: number;
		/** Rotation of the folds, in radians. */
		rotation?: number;
		/** Strength of the highlights. */
		sheen?: number;
		/** Contrast between the folds and the troughs, 0 to 1. */
		depth?: number;
		/** Strength of the soft bloom around the highlights; 0 skips that pass. */
		glow?: number;
		/** Amount of fine crinkle across the folds. */
		ripple?: number;
		/** Amount of the slow ripple along the folds. */
		wave?: number;
		/** Any number; each value gives a different pattern. */
		variation?: number;
		/** Turn the light and drag the folds with the cursor. */
		mouseInteraction?: boolean;
		interactionStrength?: number;
		/** Send a ripple across the fabric on click. */
		clickRipple?: boolean;
		/** Let the fabric unfold on mount. */
		intro?: boolean;
		/** Fade the edges out, 0 to 1. */
		fade?: number;
		/** Draw a light fabric for light backgrounds. */
		lightMode?: boolean;
		paused?: boolean;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		speed = 5,
		scale = 1,
		color = '#149e69',
		sheenColor = '#e9fbf3',
		noiseIntensity = 1.5,
		rotation = 0,
		sheen = 0.5,
		depth = 0.5,
		glow = 0.3,
		ripple = 1,
		wave = 1,
		variation = 0,
		mouseInteraction = true,
		interactionStrength = 1,
		clickRipple = true,
		intro = true,
		fade = 0,
		lightMode = false,
		paused = false,
		dpr,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let wake: (() => void) | undefined;

	// props with their limits applied; read by the render loop, never tracked by it
	const config = $derived({
		speed,
		scale,
		color: String(color),
		sheenColor: String(sheenColor),
		noiseIntensity: Math.max(0, noiseIntensity),
		rotation,
		sheen: Math.max(0, sheen),
		depth: clamp(depth, 0, 1),
		glow: Math.max(0, glow),
		ripple: Math.max(0, ripple),
		wave: Math.max(0, wave),
		variation,
		mouseInteraction,
		interactionStrength: Math.max(0, interactionStrength),
		clickRipple,
		intro,
		fade: clamp(fade, 0, 1),
		lightMode,
		paused,
		dpr
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			powerPreference: 'high-performance'
		});
		if (!gl) return;
		const field = link(gl, fieldFragment);
		const composite = link(gl, compositeFragment);
		if (!field || !composite) return;

		const buffer = gl.createBuffer();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const texture = gl.createTexture();
		const framebuffer = gl.createFramebuffer();
		const fieldSize = { width: 0, height: 0 };
		const sizeField = (width: number, height: number) => {
			if (fieldSize.width === width && fieldSize.height === height) return;
			Object.assign(fieldSize, { width, height });
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		};

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const colorCache = new Map<string, number[]>();
		const toRgb = (value: string) => {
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
		const pointer = { x: 0, y: 0, inside: false };
		const ripples: Ripple[] = [];
		const rippleData = new Float32Array(16);
		const state = {
			flow: 0,
			intro: config.intro && !still ? 0 : 1,
			/** Pointer engagement, eased 0..1. */
			touch: 0,
			/** Eased pointer position and the drag it leaves behind. */
			x: 0,
			y: 0,
			dragX: 0,
			dragY: 0,
			lightX: REST_LIGHT[0],
			lightY: REST_LIGHT[1]
		};
		let frame = 0;
		let last = 0;
		let visible = true;

		/** Uniforms both passes share. */
		const setShared = (uniforms: Shader['uniforms'], width: number, height: number, unfold: number) => {
			const [shiftX, shiftY] = variationShift(config.variation);
			gl.uniform2f(uniforms.uView, width, height);
			gl.uniform1f(uniforms.uScale, config.scale);
			gl.uniform1f(uniforms.uRotation, config.rotation);
			gl.uniform1f(uniforms.uTime, state.flow - INTRO_RUSH * (1 - unfold));
			gl.uniform1f(uniforms.uWave, config.wave);
			gl.uniform1f(uniforms.uRipple, config.ripple);
			gl.uniform1f(uniforms.uFold, 0.25 + 0.75 * unfold);
			gl.uniform2f(uniforms.uShift, shiftX, shiftY);
			gl.uniform4f(
				uniforms.uPointer,
				state.x / view.width,
				1 - state.y / view.height,
				state.touch * config.interactionStrength,
				0.32
			);
			gl.uniform2f(uniforms.uDrag, state.dragX, state.dragY);
			gl.uniform4fv(uniforms.uWaves, rippleData);
		};

		const render = () => {
			const unfold = ease(state.intro);
			gl.bindVertexArray(vao);

			rippleData.fill(0);
			ripples.slice(-4).forEach((item, index) => {
				rippleData.set([item.x, item.y, item.age * 0.6, Math.exp(-item.age / (RIPPLE_LIFE * 0.45))], index * 4);
			});

			if (config.glow > 0) {
				sizeField(Math.max(1, Math.round(canvas.width / 4)), Math.max(1, Math.round(canvas.height / 4)));
				gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
				gl.viewport(0, 0, fieldSize.width, fieldSize.height);
				gl.useProgram(field.program);
				setShared(field.uniforms, fieldSize.width, fieldSize.height, unfold);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				gl.bindTexture(gl.TEXTURE_2D, texture);
				gl.generateMipmap(gl.TEXTURE_2D);
			}

			const c = composite.uniforms;
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(composite.program);
			setShared(c, canvas.width, canvas.height, unfold);
			gl.uniform3fv(c.uColor, toRgb(config.color));
			gl.uniform3fv(c.uSheenColor, toRgb(config.sheenColor));
			gl.uniform1f(c.uNoiseIntensity, config.noiseIntensity);
			gl.uniform1f(c.uDepth, config.depth);
			gl.uniform1f(c.uSheen, config.sheen);
			gl.uniform1f(c.uGlow, config.glow);
			gl.uniform1f(c.uLightMode, config.lightMode ? 1 : 0);
			gl.uniform3f(c.uLight, state.lightX, state.lightY, state.touch * config.interactionStrength);
			gl.uniform2f(c.uStep, view.ratio / canvas.width, view.ratio / canvas.height);
			gl.uniform1f(c.uPresence, 1 - (1 - state.intro) ** 3);
			gl.uniform1f(c.uFade, config.fade);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.uniform1i(c.uBloom, 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!visible || document.hidden) return;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			const flowing = !config.paused && !still && config.speed !== 0;
			if (flowing) state.flow += dt * 0.1 * config.speed;
			if (!config.intro || still) state.intro = 1;
			else if (state.intro < 1) state.intro = Math.min(1, state.intro + dt / INTRO_SECONDS);

			// the folds trail the pointer; its speed drags them sideways
			const engaged = config.mouseInteraction && pointer.inside && !still;
			if (engaged && state.touch < 0.01) [state.x, state.y] = [pointer.x, pointer.y];
			const follow = 1 - Math.exp(-dt * 10);
			const [previousX, previousY] = [state.x, state.y];
			state.x += (pointer.x - state.x) * follow;
			state.y += (pointer.y - state.y) * follow;
			const velocityX = (state.x - previousX) / Math.max(dt, 0.001) / view.height;
			const velocityY = (state.y - previousY) / Math.max(dt, 0.001) / view.height;
			const dragBlend = 1 - Math.exp(-dt * 4);
			state.dragX += (clamp(velocityX * 0.03, -0.06, 0.06) - state.dragX) * dragBlend;
			state.dragY += (clamp(-velocityY * 0.03, -0.06, 0.06) - state.dragY) * dragBlend;
			state.touch += ((engaged ? 1 : 0) - state.touch) * (1 - Math.exp(-dt * (engaged ? 3.5 : 1.4)));

			// the light swings round to the pointer's side
			let goalX = REST_LIGHT[0];
			let goalY = REST_LIGHT[1];
			if (engaged) {
				const aimX = (pointer.x / view.width - 0.5) * (view.width / view.height);
				const aimY = 0.5 - pointer.y / view.height;
				const reach = Math.hypot(aimX, aimY);
				if (reach > 0.04) {
					goalX = (aimX / reach) * LIGHT_TILT;
					goalY = (aimY / reach) * LIGHT_TILT;
				} else {
					[goalX, goalY] = [state.lightX, state.lightY];
				}
			}
			const lightFollow = 1 - Math.exp(-dt * 3);
			state.lightX += (goalX - state.lightX) * lightFollow;
			state.lightY += (goalY - state.lightY) * lightFollow;

			for (let i = ripples.length - 1; i >= 0; i--) {
				ripples[i].age += dt;
				if (ripples[i].age > RIPPLE_LIFE * 2.5) ripples.splice(i, 1);
			}
			render();

			const settling =
				state.intro < 1 ||
				ripples.length > 0 ||
				Math.abs((engaged ? 1 : 0) - state.touch) > 0.002 ||
				Math.abs(state.dragX) + Math.abs(state.dragY) > 0.0002 ||
				Math.abs(pointer.x - state.x) + Math.abs(pointer.y - state.y) > 0.3 ||
				Math.abs(goalX - state.lightX) + Math.abs(goalY - state.lightY) > 0.001;
			if (flowing || settling) frame = requestAnimationFrame(tick);
			else last = 0;
		};

		const wakeUp = () => {
			if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const resize = () => {
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			view.ratio = Math.min(config.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * view.ratio));
			canvas.height = Math.max(1, Math.round(view.height * view.ratio));
			render();
			wakeUp();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};
		const onPointerMove = (event: PointerEvent) => {
			Object.assign(pointer, locate(event));
			wakeUp();
		};
		const onPointerDown = (event: PointerEvent) => {
			if (!config.clickRipple || still) return;
			const point = locate(event);
			if (!point.inside) return;
			ripples.push({ x: point.x / view.width, y: 1 - point.y / view.height, age: 0 });
			if (ripples.length > 4) ripples.shift();
			wakeUp();
		};
		const onPointerLeave = () => {
			pointer.inside = false;
			wakeUp();
		};
		const onVisibility = () => {
			last = 0;
			wakeUp();
		};

		const resizeObserver = new ResizeObserver(resize);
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
		document.documentElement.addEventListener('pointerleave', onPointerLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		// a prop change: resize when the pixel ratio moved, otherwise just repaint
		let appliedDpr = config.dpr;
		wake = () => {
			if (config.dpr !== appliedDpr) {
				appliedDpr = config.dpr;
				resize();
				return;
			}
			if (!frame) render();
			wakeUp();
		};

		return () => {
			wake = undefined;
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onPointerMove);
			removeEventListener('pointerdown', onPointerDown);
			document.documentElement.removeEventListener('pointerleave', onPointerLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteTexture(texture);
			gl.deleteFramebuffer(framebuffer);
			gl.deleteProgram(field.program);
			gl.deleteProgram(composite.program);
			gl.deleteBuffer(buffer);
			gl.deleteVertexArray(vao);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});

	$effect(() => {
		void config;
		wake?.();
	});
</script>

<div bind:this={container} class={['silk', className]} {style}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.silk {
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
