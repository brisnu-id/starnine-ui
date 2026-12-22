<script module lang="ts">
	export type PlasmaDirection = 'forward' | 'reverse' | 'pingpong';

	const VERTEX = `#version 300 es
in vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }`;

	// raymarches the twisting shell at reduced resolution; r = density, g = band
	const VOLUME = `#version 300 es
precision highp float;
uniform vec2 uView;
uniform vec2 uScale;
uniform float uZoom;
uniform float uTime;
uniform float uTwist;
uniform float uWave;
uniform float uSharpness;
uniform vec2 uOrbit;
uniform float uDither;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 c = (gl_FragCoord.xy * uScale - 0.5 * uView) / uZoom;
  vec3 rd = normalize(vec3(c, uView.y));
  vec3 ro = vec3(0.0, 0.0, -4.0);
  float cy = cos(uOrbit.x), sy = sin(uOrbit.x), cx = cos(uOrbit.y), sx = sin(uOrbit.y);
  mat3 orbit = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
  ro = orbit * ro;
  rd = orbit * rd;
  float z = 0.0;
  float density = 0.0;
  float band = 0.0;
  for (int i = 0; i < 60; i++) {
    vec3 p = ro + rd * z;
    vec3 s = p;
    float d = p.y - uTime;
    p.x += uWave * (1.0 + p.y) * sin(d + p.x * 0.1) * cos(0.34 * d + p.x * 0.05);
    vec2 q = p.xz *= mat2(cos(p.y * uTwist + vec4(0.0, 11.0, 33.0, 0.0) - uTime));
    float shell = abs(sqrt(length(q * q)) - 0.25 * (5.0 + s.y)) / 3.0;
    float stride = shell + 0.0008;
    z += stride;
    float phase = s.y + p.z * 0.5 + s.z - length(s - p);
    float weight = (1.0 + sin(phase + 8.0)) * exp(-shell * uSharpness) * stride;
    density += weight;
    band += weight * (0.5 + 0.5 * sin(phase * 0.5 + 1.0));
  }
  vec2 encoded = sqrt(vec2(density, band) / (1.0 + vec2(density, band)));
  encoded += (vec2(hash(gl_FragCoord.xy), hash(gl_FragCoord.yx + 17.0)) - 0.5) * uDither;
  outColor = vec4(encoded, 0.0, 1.0);
}`;

	const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uVolume;
uniform vec2 uResolution;
uniform vec3 uColor;
uniform vec3 uHighlight;
uniform vec3 uInk;
uniform float uGain;
uniform float uShine;
uniform float uPresence;
uniform float uGrain;
uniform float uFade;
uniform float uOpacity;
uniform float uTime;
uniform float uLightMode;
uniform vec3 uHeat;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float ramp(float edge, float x) {
  float t = clamp(x / max(edge, 0.0001), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 encoded = clamp(texture(uVolume, uv).rg, 0.0, 0.9995);
  encoded *= encoded;
  vec2 volume = encoded / (1.0 - encoded);
  vec2 offset = (gl_FragCoord.xy - uHeat.xy) / uResolution.y;
  float heat = uHeat.z * exp(-dot(offset, offset) / 0.05);
  float density = volume.r * uGain * uPresence * (1.0 + heat * 0.35);
  float band = clamp(volume.g / max(volume.r, 0.00001), 0.0, 1.0);
  vec3 tint = mix(uColor, uHighlight, band * 0.35);
  vec3 hdr = tint * density + uHighlight * density * density * uShine;
  float peak = max(hdr.r, max(hdr.g, hdr.b));
  float level = 1.0 - exp(-peak);
  float hot = smoothstep(1.0, 3.0, peak);
  float edge = uFade * 0.5;
  float mask = ramp(edge, uv.x) * ramp(edge, 1.0 - uv.x) * ramp(edge, uv.y) * ramp(edge, 1.0 - uv.y) * uOpacity;
  float grain = (hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) - 0.5) * uGrain;
  if (uLightMode > 0.5) {
    vec3 color = mix(uInk, vec3(1.0), hot * 0.75);
    float alpha = clamp(pow(level, 0.8) * 0.9 * (1.0 + grain), 0.0, 1.0) * mask;
    outColor = vec4(color * alpha, alpha);
  } else {
    vec3 hue = hdr / max(peak, 0.0001);
    vec3 color = pow(mix(hue * level, vec3(level), hot * 0.6), vec3(1.0 / 2.2));
    color = clamp(color + grain * level, 0.0, 1.0) * mask;
    outColor = vec4(color, max(color.r, max(color.g, color.b)));
  }
}`;

	const INTRO_SECONDS = 1.6;
	const MAX_VOLUME_PIXELS = 1_600_000;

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
		/** Any CSS colour; the highlights are derived from it. */
		color?: string;
		speed?: number;
		/** Which way it flows; pingpong eases back and forth. */
		direction?: PlasmaDirection;
		/** Zoom; higher values come closer. */
		scale?: number;
		/** How tightly it spirals. */
		twist?: number;
		/** How much it ripples as it flows. */
		wave?: number;
		/** From 0 for crisp folds to 1 for misty ones. */
		softness?: number;
		/** Strength of the bright highlights along the folds. */
		shine?: number;
		brightness?: number;
		/** Film grain strength. */
		grain?: number;
		/** Render resolution, 0.25 to 1; lower is faster. */
		quality?: number;
		/** Turn in 3D towards the cursor and brighten near it. */
		mouseInteractive?: boolean;
		/** Fade in while twisting into place on mount. */
		intro?: boolean;
		/** Fade the edges into the page, 0 to 1. */
		fade?: number;
		opacity?: number;
		/** Tinted satin for light backgrounds. */
		lightMode?: boolean;
		paused?: boolean;
		/** Highest device pixel ratio, capped at 2. */
		dpr?: number;
	}

	let {
		color = '#19b378',
		speed = 1,
		direction = 'forward',
		scale = 1,
		twist = 1,
		wave = 1,
		softness = 0.5,
		shine = 1,
		brightness = 1,
		grain = 0.04,
		quality = 0.75,
		mouseInteractive = true,
		intro = true,
		fade = 0,
		opacity = 1,
		lightMode = false,
		paused = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let refresh = () => {};

	const config = $derived({
		color,
		speed,
		direction,
		scale: Math.max(0.1, scale),
		twist,
		wave: Math.max(0, wave),
		softness: clamp(softness, 0, 1),
		shine: Math.max(0, shine),
		brightness: Math.max(0, brightness),
		grain: Math.max(0, grain),
		quality: clamp(quality, 0.25, 1),
		mouseInteractive,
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
		const volume = gl && link(gl, VOLUME);
		const composite = gl && link(gl, COMPOSITE);
		if (!gl || !volume || !composite) return; // no WebGL2: leave the box empty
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

		const texture = gl.createTexture();
		const framebuffer = gl.createFramebuffer();
		const target = { width: 0, height: 0 };
		const sizeTarget = (width: number, height: number) => {
			if (target.width === width && target.height === height) return;
			Object.assign(target, { width, height });
			gl.bindTexture(gl.TEXTURE_2D, texture);
			if (floatTarget)
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
			else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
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
		const view = { width: 1, height: 1, volumeWidth: 1, volumeHeight: 1 };
		const pointer = { x: 0, y: 0, inside: false };
		const motion = { clock: 0, intro: config.intro && !reduce ? 0 : 1, yaw: 0, pitch: 0, yawV: 0, pitchV: 0 };
		const heat = { level: 0, x: 0, y: 0 };
		let frame = 0;
		let last = 0;
		let visible = true;

		const timeOf = () => {
			const t = motion.clock * 0.4;
			if (config.direction === 'reverse') return -t;
			if (config.direction !== 'pingpong') return t;
			const span = 10;
			const segment = (motion.clock % span) / span;
			const eased = segment * segment * (3 - 2 * segment);
			return (Math.floor(motion.clock / span) % 2 === 0 ? eased : 1 - eased) * span * 0.4;
		};

		const render = () => {
			const c = config;
			const presence = motion.intro * motion.intro * (3 - 2 * motion.intro);
			gl.bindVertexArray(vao);
			sizeTarget(view.volumeWidth, view.volumeHeight);

			let u = volume.uniforms;
			gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
			gl.viewport(0, 0, target.width, target.height);
			gl.useProgram(volume.program);
			gl.uniform2f(u.uView, view.width, view.height);
			gl.uniform2f(u.uScale, view.width / target.width, view.height / target.height);
			gl.uniform1f(u.uZoom, c.scale);
			gl.uniform1f(u.uTime, timeOf() + (1 - presence) * 1.4);
			gl.uniform1f(u.uTwist, c.twist);
			gl.uniform1f(u.uWave, 0.4 * c.wave);
			gl.uniform1f(u.uSharpness, 100 - c.softness * 90);
			gl.uniform2f(u.uOrbit, motion.yaw, motion.pitch);
			gl.uniform1f(u.uDither, floatTarget ? 0 : 1 / 255);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			const base = toLinear(c.color);
			const tone = 0.2126 * base[0] + 0.7152 * base[1] + 0.0722 * base[2];
			const depth = Math.min(1, 0.16 / Math.max(tone, 0.001));
			u = composite.uniforms;
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(composite.program);
			gl.uniform2f(u.uResolution, canvas.width, canvas.height);
			gl.uniform3fv(u.uColor, base);
			gl.uniform3fv(u.uHighlight, base.map((v) => v + (1 - v) * 0.85));
			gl.uniform3fv(u.uInk, base.map((v) => Math.pow(Math.min(1, v * depth), 1 / 2.2)));
			gl.uniform1f(u.uGain, 4.8 * c.brightness);
			gl.uniform1f(u.uShine, 0.025 * c.shine);
			gl.uniform1f(u.uPresence, presence);
			gl.uniform1f(u.uGrain, c.grain);
			gl.uniform1f(u.uFade, c.fade);
			gl.uniform1f(u.uOpacity, c.opacity);
			gl.uniform1f(u.uTime, motion.clock % 1000);
			gl.uniform1f(u.uLightMode, c.lightMode ? 1 : 0);
			gl.uniform3f(
				u.uHeat,
				(heat.x * canvas.width) / view.width,
				((view.height - heat.y) * canvas.height) / view.height,
				heat.level
			);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.uniform1i(u.uVolume, 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!visible || document.hidden) return;
			const c = config;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			const moving = !c.paused && !reduce;
			if (moving) motion.clock += dt * c.speed;
			motion.intro = !c.intro || reduce ? 1 : Math.min(1, motion.intro + dt / INTRO_SECONDS);

			// a damped spring turns the plasma towards the cursor
			const engaged = c.mouseInteractive && pointer.inside && !reduce;
			const goalYaw = engaged ? (pointer.x / view.width - 0.5) * 0.9 : 0;
			const goalPitch = engaged ? (pointer.y / view.height - 0.5) * 0.18 : 0;
			motion.yawV += (40 * (goalYaw - motion.yaw) - 11 * motion.yawV) * dt;
			motion.pitchV += (40 * (goalPitch - motion.pitch) - 11 * motion.pitchV) * dt;
			motion.yaw += motion.yawV * dt;
			motion.pitch += motion.pitchV * dt;
			heat.level += ((engaged ? 1 : 0) - heat.level) * (1 - Math.exp(-dt * (engaged ? 4 : 2)));
			heat.x += (pointer.x - heat.x) * (1 - Math.exp(-dt * 8));
			heat.y += (pointer.y - heat.y) * (1 - Math.exp(-dt * 8));
			render();

			const settling =
				motion.intro < 1 ||
				Math.abs(goalYaw - motion.yaw) + Math.abs(motion.yawV) > 0.0005 ||
				Math.abs(goalPitch - motion.pitch) + Math.abs(motion.pitchV) > 0.0005 ||
				Math.abs((engaged ? 1 : 0) - heat.level) > 0.002;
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
			let share = config.quality;
			if (width * height * share * share > MAX_VOLUME_PIXELS)
				share = Math.sqrt(MAX_VOLUME_PIXELS / (width * height));
			view.volumeWidth = Math.max(1, Math.round(width * share));
			view.volumeHeight = Math.max(1, Math.round(height * share));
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
			gl.deleteProgram(volume.program);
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

<div bind:this={container} class={['plasma', className]} {...rest}></div>

<style>
	.plasma {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.plasma :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
