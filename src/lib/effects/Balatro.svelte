<script module lang="ts">
	const PIXEL_BUDGET = 2.4e6;
	const MAX_TWIRLS = 4;
	/** CSS px per cell of the stir field. */
	const FIELD_SCALE = 8;
	/** Reach of the cursor's stir, in CSS px. */
	const STIR_RADIUS = 90;

	const VERTEX = `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() { gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0); }`;

	// a low-res displacement field the cursor drags along; it advects itself and decays
	const FIELD = `#version 300 es
precision highp float;
uniform sampler2D uPrev;
uniform vec2 uSize;
uniform vec2 uCss;
uniform vec2 uFrom;
uniform vec2 uTo;
uniform vec2 uPush;
uniform float uRadius;
uniform float uDecay;
out vec4 fragColor;

void main() {
  vec2 cell = gl_FragCoord.xy / uSize;
  vec2 p = vec2(cell.x, 1.0 - cell.y) * uCss;
  vec2 seg = uTo - uFrom;
  float h = clamp(dot(p - uFrom, seg) / max(dot(seg, seg), 1e-6), 0.0, 1.0);
  vec2 gap = p - uFrom - seg * h;
  vec2 delta = uPush * exp(-dot(gap, gap) / (uRadius * uRadius));
  vec2 src = p - delta;
  vec2 prev = texture(uPrev, vec2(src.x / uCss.x, 1.0 - src.y / uCss.y)).xy;
  fragColor = vec4((prev + delta) * uDecay, 0.0, 1.0);
}`;

	// the Balatro background shader: a spiral of folded sine paint
	const PAINT = `#version 300 es
precision highp float;
uniform vec2 uCss;
uniform vec2 uCanvas;
uniform float uBlock;
uniform float uFlow;
uniform float uSpin;
uniform vec2 uOffset;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform float uContrast;
uniform float uLighting;
uniform float uSwirl;
uniform float uScale;
uniform int uDetail;
uniform sampler2D uField;
uniform float uFieldOn;
uniform vec4 uTwirls[${MAX_TWIRLS}];
uniform float uReveal;
uniform float uLight;
uniform float uOpacity;
out vec4 fragColor;

vec3 paint(vec2 screenSize, vec2 coords) {
  vec2 uv = (coords - 0.5 * screenSize) / length(screenSize) - uOffset;
  float radius = length(uv);
  float angle = atan(uv.y, uv.x) + uSpin + 302.2 - 20.0 * (uSwirl * radius + (1.0 - uSwirl));
  vec2 mid = (screenSize / length(screenSize)) / 2.0;
  uv = vec2(radius * cos(angle) + mid.x, radius * sin(angle) + mid.y) - mid;

  uv *= 30.0 / uScale;
  vec2 uv2 = vec2(uv.x + uv.y);
  for (int i = 0; i < 8; i++) {
    if (i >= uDetail) break;
    uv2 += sin(max(uv.x, uv.y)) + uv;
    uv += 0.5 * vec2(cos(5.1123314 + 0.353 * uv2.y + uFlow * 0.131121), sin(uv2.x - 0.113 * uFlow));
    uv -= cos(uv.x + uv.y) - sin(uv.x * 0.711 - uv.y);
  }

  float contrastMod = 0.25 * uContrast + 0.5 * uSwirl + 1.2;
  float amount = min(2.0, max(0.0, length(uv) * 0.035 * contrastMod));
  float c1 = max(0.0, 1.0 - contrastMod * abs(1.0 - amount));
  float c2 = max(0.0, 1.0 - contrastMod * abs(amount));
  float c3 = 1.0 - min(1.0, c1 + c2);
  float light = (uLighting - 0.2) * max(c1 * 5.0 - 4.0, 0.0) + uLighting * max(c2 * 5.0 - 4.0, 0.0);
  vec3 gap = uLight > 0.5 ? mix(uColor3, vec3(1.0), 0.9) : uColor3;
  float base = 0.3 / uContrast;
  vec3 color = base * uColor1 + (1.0 - base) * (uColor1 * c1 + uColor2 * c2 + gap * c3) + light;
  return mix(gap, color, uReveal);
}

void main() {
  vec2 cell = floor(gl_FragCoord.xy) + 0.5;
  vec2 p = vec2(cell.x, uCanvas.y - cell.y) * uBlock;
  if (uFieldOn > 0.5) p -= texture(uField, vec2(p.x / uCss.x, 1.0 - p.y / uCss.y)).xy;
  for (int i = 0; i < ${MAX_TWIRLS}; i++) {
    vec4 twirl = uTwirls[i];
    if (twirl.w <= 0.0) continue;
    vec2 rel = p - twirl.xy;
    float turn = twirl.z * exp(-dot(rel, rel) / (twirl.w * twirl.w));
    float c = cos(turn), s = sin(turn);
    p = twirl.xy + vec2(c * rel.x - s * rel.y, s * rel.x + c * rel.y);
  }
  vec3 color = paint(uCss, vec2(p.x, uCss.y - p.y));
  float grain = (fract(52.9829189 * fract(dot(cell, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  fragColor = vec4(clamp(color + grain, 0.0, 1.0) * uOpacity, uOpacity);
}`;

	// upscales the pixel art with scanlines and a soft edge falloff
	const SCREEN = `#version 300 es
precision highp float;
uniform sampler2D uPaint;
uniform vec2 uCanvas;
uniform vec2 uSource;
uniform float uDevice;
uniform float uCrt;
out vec4 fragColor;

float ramp(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 device = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y);
  vec2 cell = floor(device / uDevice);
  vec4 texel = texture(uPaint, vec2((cell.x + 0.5) / uSource.x, 1.0 - (cell.y + 0.5) / uSource.y));
  vec3 color = texel.rgb;
  float glow = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float row = fract(device.y / max(uDevice, 3.0));
  float line = ramp(0.5, 0.92, row) * (1.0 - ramp(0.92, 1.0, row));
  color *= 1.0 - uCrt * 0.34 * line * (1.0 - 0.7 * glow);
  vec2 screen = gl_FragCoord.xy / uCanvas;
  float edge = ramp(0.0, 0.18, screen.x) * ramp(0.0, 0.18, 1.0 - screen.x);
  edge *= ramp(0.0, 0.24, screen.y) * ramp(0.0, 0.24, 1.0 - screen.y);
  color *= mix(1.0, 0.78 + 0.22 * edge, uCrt) * (1.0 + uCrt * 0.1);
  fragColor = vec4(min(color, vec3(texel.a)), texel.a);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const smoother = (t: number) => {
		const x = clamp(t, 0, 1);
		return x * x * x * (x * (x * 6 - 15) + 10);
	};

	/** Hex (#rgb, #rrggbb) or rgb()/rgba() to 0-1 channels, or null. */
	function parseColor(value: string) {
		const text = String(value ?? '').trim();
		const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)?.[1];
		if (hex) {
			const full = hex.length === 3 ? hex.replace(/./g, (digit) => digit + digit) : hex;
			return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
		}
		const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
		return rgb ? rgb.slice(1, 4).map((channel) => clamp(parseFloat(channel) / 255, 0, 1)) : null;
	}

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
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)!.name;
			uniforms[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Main paint, as hex or rgb(). */
		color1?: string;
		/** Second paint, swirled into the first. */
		color2?: string;
		/** The gaps between the two paints. */
		color3?: string;
		/** How sharply the paints separate; lower blends them into soft washes. */
		contrast?: number;
		/** Strength of the glossy highlights. */
		lighting?: number;
		/** How tightly the paint spirals around the centre, 0 to 1. */
		swirl?: number;
		/** How fast the paint flows; 0 freezes it. */
		speed?: number;
		/** Turns the whole swirl; negative turns it the other way. */
		rotationSpeed?: number;
		/** Size of the paint shapes; higher zooms in. */
		scale?: number;
		/** How often the paint folds over itself, 1 to 8. */
		detail?: number;
		/** Moves the centre of the swirl, as a share of the box diagonal. */
		offset?: [number, number];
		/** Pixel size in CSS px; 0 renders smooth. */
		pixelSize?: number;
		/** Scanlines and edge falloff of an old CRT, 0 to 1. */
		crt?: number;
		/** The cursor stirs the paint and steers the swirl. */
		mouseInteraction?: boolean;
		mouseStrength?: number;
		/** A click spins the paint into a whirlpool that slowly unwinds. */
		clickSwirl?: boolean;
		/** Spin the swirl into place on mount. */
		intro?: boolean;
		/** Lightens the gaps so it sits on light pages. */
		lightMode?: boolean;
		/** 0 to 1. */
		opacity?: number;
		maxDevicePixelRatio?: number;
		class?: string;
		style?: string;
	}

	let {
		color1 = '#19b378',
		color2 = '#a3eccb',
		color3 = '#0a0a0a',
		contrast = 3.5,
		lighting = 0.4,
		swirl = 0.25,
		speed = 1,
		rotationSpeed = 0,
		scale = 1,
		detail = 5,
		offset = [0, 0],
		pixelSize = 1.5,
		crt = 0,
		mouseInteraction = true,
		mouseStrength = 1,
		clickSwirl = true,
		intro = true,
		lightMode = false,
		opacity = 1,
		maxDevicePixelRatio = 2,
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let refresh = () => {};

	const config = $derived({
		color1: parseColor(color1) ?? [0.098, 0.702, 0.471],
		color2: parseColor(color2) ?? [0.639, 0.925, 0.796],
		color3: parseColor(color3) ?? [0.039, 0.039, 0.039],
		contrast: clamp(contrast, 0.5, 10),
		lighting: clamp(lighting, 0, 1.5),
		swirl: clamp(swirl, 0, 1),
		speed: Math.max(0, speed),
		rotation: clamp(rotationSpeed, -10, 10),
		scale: clamp(scale, 0.2, 5),
		detail: clamp(Math.round(detail), 1, 8),
		offset: Array.isArray(offset) ? [Number(offset[0]) || 0, Number(offset[1]) || 0] : [0, 0],
		pixelSize: clamp(pixelSize, 0, 24),
		crt: clamp(crt, 0, 1),
		mouse: mouseInteraction,
		strength: clamp(mouseStrength, 0, 3),
		clickSwirl,
		intro,
		light: lightMode,
		opacity: clamp(opacity, 0, 1),
		maxRatio: clamp(maxDevicePixelRatio, 0.5, 3)
	});

	function start() {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false });
		const paint = gl && link(gl, PAINT);
		const screen = gl && link(gl, SCREEN);
		if (!gl || !paint || !screen) return; // no WebGL2: leave the box empty
		canvas.setAttribute('aria-hidden', 'true');
		container.append(canvas);

		// stirring needs float render targets; without them the cursor only steers
		const floatTargets =
			gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
		const stirrer = floatTargets ? link(gl, FIELD) : null;

		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { cssWidth: 1, cssHeight: 1, block: 1, device: 1, width: 1, height: 1, crt: false };
		// with crt on, the paint renders small into this target and the screen pass upscales it
		const pixels = {
			texture: gl.createTexture(),
			framebuffer: gl.createFramebuffer(),
			width: 0,
			height: 0
		};
		type Target = { texture: WebGLTexture | null; framebuffer: WebGLFramebuffer | null };
		const field = { width: 0, height: 0, targets: [] as Target[], energy: 0 };
		const pointer = { x: 0, y: 0, lastX: 0, lastY: 0, vx: 0, inside: false, ready: false };
		const twirls: { x: number; y: number; age: number; direction: number }[] = [];
		const twirlData = new Float32Array(MAX_TWIRLS * 4);
		let steer = 0;
		let flow = 14;
		let spin = 0;
		let opening = config.intro && !reduce ? 0 : 1;
		let frame = 0;
		let last = 0;
		let visible = true;
		let resizePending = true;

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
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			return { texture, framebuffer };
		};
		const dropField = () => {
			for (const target of field.targets) {
				gl.deleteTexture(target.texture);
				gl.deleteFramebuffer(target.framebuffer);
			}
			Object.assign(field, { width: 0, height: 0, targets: [], energy: 0 });
		};
		const clearField = () => {
			for (const target of field.targets) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
				gl.clearColor(0, 0, 0, 0);
				gl.clear(gl.COLOR_BUFFER_BIT);
			}
		};

		const applyResize = () => {
			const c = config;
			const rect = container.getBoundingClientRect();
			const cssWidth = Math.max(1, rect.width);
			const cssHeight = Math.max(1, rect.height);
			const dpr = Math.min(devicePixelRatio || 1, c.maxRatio);
			// grow the pixels past the budget on huge screens rather than render too many
			const budget = Math.ceil(Math.sqrt((cssWidth * cssHeight * dpr * dpr) / PIXEL_BUDGET) - 0.05);
			const device = Math.max(c.pixelSize > 0 ? Math.round(c.pixelSize * dpr) : 1, budget, 1);
			const width = Math.max(1, Math.ceil((cssWidth * dpr) / device));
			const height = Math.max(1, Math.ceil((cssHeight * dpr) / device));
			const crt = c.crt > 0;
			canvas.width = crt ? width * device : width;
			canvas.height = crt ? height * device : height;
			canvas.style.width = `${(width * device) / dpr}px`;
			canvas.style.height = `${(height * device) / dpr}px`;
			canvas.style.imageRendering = !crt && c.pixelSize > 0 && device >= 2 ? 'pixelated' : 'auto';
			if (crt && (pixels.width !== width || pixels.height !== height)) {
				gl.bindTexture(gl.TEXTURE_2D, pixels.texture);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
				gl.bindFramebuffer(gl.FRAMEBUFFER, pixels.framebuffer);
				gl.framebufferTexture2D(
					gl.FRAMEBUFFER,
					gl.COLOR_ATTACHMENT0,
					gl.TEXTURE_2D,
					pixels.texture,
					0
				);
				Object.assign(pixels, { width, height });
			}
			Object.assign(view, { cssWidth, cssHeight, block: device / dpr, device, width, height, crt });
			if (!stirrer) return;
			const fieldWidth = clamp(Math.ceil(cssWidth / FIELD_SCALE), 8, 320);
			const fieldHeight = clamp(Math.ceil(cssHeight / FIELD_SCALE), 8, 320);
			if (fieldWidth === field.width && fieldHeight === field.height) return;
			dropField();
			Object.assign(field, {
				width: fieldWidth,
				height: fieldHeight,
				targets: [makeTarget(fieldWidth, fieldHeight), makeTarget(fieldWidth, fieldHeight)]
			});
		};

		const stir = (
			from: [number, number],
			to: [number, number],
			push: [number, number],
			decay: number
		) => {
			if (!stirrer) return;
			const [read, write] = field.targets;
			const u = stirrer.uniforms;
			gl.bindFramebuffer(gl.FRAMEBUFFER, write.framebuffer);
			gl.viewport(0, 0, field.width, field.height);
			gl.useProgram(stirrer.program);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, read.texture);
			gl.uniform1i(u.uPrev, 0);
			gl.uniform2f(u.uSize, field.width, field.height);
			gl.uniform2f(u.uCss, view.cssWidth, view.cssHeight);
			gl.uniform2f(u.uFrom, ...from);
			gl.uniform2f(u.uTo, ...to);
			gl.uniform2f(u.uPush, ...push);
			gl.uniform1f(u.uRadius, STIR_RADIUS);
			gl.uniform1f(u.uDecay, decay);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			field.targets = [write, read];
		};

		const tick = (now: number) => {
			frame = 0;
			if (resizePending) {
				resizePending = false;
				applyResize();
			}
			const c = config;
			const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
			last = Math.max(last, now);
			if (!reduce) {
				flow += dt * c.speed * 7;
				spin += dt * c.rotation * 0.2;
			}
			if (opening < 1) opening = Math.min(1, opening + dt / 2.2);

			const tracking = c.mouse && pointer.inside;
			const steerTarget = tracking ? (pointer.x / view.cssWidth - 0.5) * 0.35 * c.strength : 0;
			steer += (steerTarget - steer) * (1 - Math.exp(-dt / 0.8));

			// drag the field along the pointer's path in short segments so fast moves stay smooth
			if (stirrer && field.targets.length) {
				const dx = pointer.x - pointer.lastX;
				const dy = pointer.y - pointer.lastY;
				const moved = tracking && pointer.ready && (dx !== 0 || dy !== 0);
				const decay = Math.exp(-dt / 1.6);
				if (moved || field.energy > 0.05) {
					const amount = 0.85 * c.strength * (reduce ? 0.4 : 1);
					const travel = moved ? Math.hypot(dx, dy) * amount : 0;
					const steps = Math.max(1, Math.ceil(travel / (STIR_RADIUS * 0.3)));
					for (let step = 0; step < steps; step++) {
						const a = step / steps;
						const b = (step + 1) / steps;
						stir(
							[pointer.lastX + dx * a, pointer.lastY + dy * a],
							[pointer.lastX + dx * b, pointer.lastY + dy * b],
							moved ? [dx * (b - a) * amount, dy * (b - a) * amount] : [0, 0],
							step === steps - 1 ? decay : 1
						);
					}
					field.energy = field.energy * decay + travel;
					if (field.energy <= 0.05) clearField();
				}
			}
			pointer.lastX = pointer.x;
			pointer.lastY = pointer.y;

			for (let i = twirls.length - 1; i >= 0; i--)
				if ((twirls[i].age += dt) >= 3.2) twirls.splice(i, 1);
			twirlData.fill(0);
			twirls.forEach((twirl, i) => {
				const rise = smoother(twirl.age / 0.25);
				const fall = 1 - smoother((twirl.age - 0.25) / 2.95);
				const radius = 150 * (1 + 0.6 * smoother(twirl.age / 3.2));
				twirlData.set([twirl.x, twirl.y, twirl.direction * 1.9 * rise * fall, radius], i * 4);
			});

			const unwind = Math.pow(1 - opening, 3);
			let u = paint.uniforms;
			gl.bindFramebuffer(gl.FRAMEBUFFER, view.crt ? pixels.framebuffer : null);
			gl.viewport(0, 0, view.width, view.height);
			gl.useProgram(paint.program);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, field.targets[0]?.texture ?? null);
			gl.uniform1i(u.uField, 0);
			gl.uniform1f(u.uFieldOn, field.targets.length && field.energy > 0.05 ? 1 : 0);
			gl.uniform2f(u.uCss, view.cssWidth, view.cssHeight);
			gl.uniform2f(u.uCanvas, view.width, view.height);
			gl.uniform1f(u.uBlock, view.block);
			gl.uniform1f(u.uFlow, flow);
			gl.uniform1f(u.uSpin, -0.4 + spin + steer + 2.6 * unwind * unwind);
			gl.uniform2f(u.uOffset, c.offset[0], c.offset[1]);
			gl.uniform3fv(u.uColor1, c.color1);
			gl.uniform3fv(u.uColor2, c.color2);
			gl.uniform3fv(u.uColor3, c.color3);
			gl.uniform1f(u.uContrast, c.contrast);
			gl.uniform1f(u.uLighting, c.lighting);
			gl.uniform1f(u.uSwirl, Math.min(1, c.swirl + 0.55 * unwind));
			gl.uniform1f(u.uScale, c.scale);
			gl.uniform1i(u.uDetail, c.detail);
			gl.uniform4fv(u.uTwirls, twirlData);
			gl.uniform1f(u.uReveal, smoother(opening / 0.45));
			gl.uniform1f(u.uLight, c.light ? 1 : 0);
			gl.uniform1f(u.uOpacity, c.opacity);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			if (view.crt) {
				u = screen.uniforms;
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);
				gl.viewport(0, 0, canvas.width, canvas.height);
				gl.useProgram(screen.program);
				gl.activeTexture(gl.TEXTURE0);
				gl.bindTexture(gl.TEXTURE_2D, pixels.texture);
				gl.uniform1i(u.uPaint, 0);
				gl.uniform2f(u.uCanvas, canvas.width, canvas.height);
				gl.uniform2f(u.uSource, view.width, view.height);
				gl.uniform1f(u.uDevice, view.device);
				gl.uniform1f(u.uCrt, c.crt);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}

			const settling =
				Math.abs(steerTarget - steer) > 0.0005 || field.energy > 0.05 || twirls.length > 0;
			const flowing = (c.speed > 0 || c.rotation !== 0) && !reduce;
			if ((flowing || opening < 1 || settling) && visible && !document.hidden)
				frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (frame || !visible || document.hidden) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		};
		const resize = () => {
			resizePending = true;
			wake();
		};
		refresh = resize;

		// listen on the window so content laid over the background does not block the cursor
		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};
		const onMove = (event: PointerEvent) => {
			const spot = locate(event);
			if (!pointer.ready || !pointer.inside) Object.assign(pointer, { lastX: spot.x, lastY: spot.y });
			Object.assign(pointer, { ...spot, vx: spot.x - pointer.x, ready: true });
			wake();
		};
		const onDown = (event: PointerEvent) => {
			const spot = locate(event);
			if (!spot.inside || !config.clickSwirl || reduce) return;
			twirls.push({ x: spot.x, y: spot.y, age: 0, direction: pointer.vx < 0 ? 1 : -1 });
			if (twirls.length > MAX_TWIRLS) twirls.shift();
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') onLeave();
		};
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('pointercancel', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', wake);

		const resizer = new ResizeObserver(resize);
		resizer.observe(container);
		const watcher = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			wake();
		});
		watcher.observe(container);
		wake();

		return () => {
			cancelAnimationFrame(frame);
			refresh = () => {};
			resizer.disconnect();
			watcher.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', wake);
			dropField();
			gl.deleteTexture(pixels.texture);
			gl.deleteFramebuffer(pixels.framebuffer);
			gl.deleteProgram(paint.program);
			gl.deleteProgram(screen.program);
			if (stirrer) gl.deleteProgram(stirrer.program);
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

<div bind:this={container} class={['balatro', className]} {style}></div>

<style>
	.balatro {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	/* sized in script so the pixels stay whole */
	.balatro :global(canvas) {
		position: absolute;
		top: 0;
		left: 0;
		display: block;
	}
</style>
