<script module lang="ts">
	const MAX_SWIRLS = 6;
	const SWIRL_LIFE = 3.2;
	// columns of the stir field; rows follow the aspect ratio
	const FIELD_COLUMNS = 48;

	const vertex = /* glsl */ `#version 300 es
out vec2 vUv;
void main() {
  vUv = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uTime;
uniform vec3 uTint;
uniform vec2 uLean;
uniform float uAmplitude;
uniform float uScale;
uniform float uRotation;
uniform int uDetail;
uniform float uWarp;
uniform float uHue;
uniform float uSaturation;
uniform float uBrightness;
uniform float uContrast;
uniform float uGrain;
uniform float uSeed;
uniform float uFade;
uniform float uOpacity;
uniform sampler2D uField;
uniform float uStir;
uniform vec3 uPointer;
uniform float uSheen;
uniform vec4 uSwirls[${MAX_SWIRLS}];
in vec2 vUv;
out vec4 outColor;

vec3 hueRotate(vec3 c, float angle) {
  const vec3 k = vec3(0.57735027);
  float ca = cos(angle);
  return c * ca + cross(k, c) * sin(angle) + k * dot(k, c) * (1.0 - ca);
}

float ramp(float edge, float x) {
  float t = clamp(x / edge, 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

float hash(vec2 p) {
  p = fract(p * vec2(443.897, 441.423));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}

void main() {
  float unit = min(uSize.x, uSize.y);
  vec2 aspect = uSize / unit;
  vec2 st = vUv - texture(uField, vUv).rg * uStir;

  // each click twists the surface around its point, fading with distance
  for (int k = 0; k < ${MAX_SWIRLS}; k++) {
    vec4 swirl = uSwirls[k];
    if (swirl.w == 0.0) continue;
    vec2 delta = (st - swirl.xy) * aspect;
    float angle = swirl.w * exp(-dot(delta, delta) / (swirl.z * swirl.z));
    float ca = cos(angle);
    float sa = sin(angle);
    st = swirl.xy + vec2(ca * delta.x - sa * delta.y, sa * delta.x + ca * delta.y) / aspect;
  }

  vec2 uv = (st * 2.0 - 1.0) * aspect;
  float c = cos(uRotation);
  float s = sin(uRotation);
  uv = mat2(c, -s, s, c) * uv / uScale + (uLean - 0.5) * uAmplitude;

  float d = -uTime * 0.5;
  float a = 0.0;
  for (int i = 0; i < 24; i++) {
    if (i >= uDetail) break;
    float fi = float(i);
    a += cos(fi - d - a * uv.x * uWarp);
    d += sin(uv.y * fi + a);
  }
  d += uTime * 0.5;
  vec3 col = vec3(cos(uv * vec2(d, a)) * 0.6 + 0.4, cos(a + d) * 0.5 + 0.5);
  col = cos(col * cos(vec3(d, a, 2.5)) * 0.5 + 0.5) * uTint;

  vec2 toPointer = (vUv - uPointer.xy) * aspect;
  col += col * uPointer.z * uSheen * 0.8 * exp(-dot(toPointer, toPointer) / 0.09);

  col = hueRotate(col, uHue);
  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, uSaturation);
  col = ((col - 0.5) * uContrast + 0.5) * uBrightness;
  col += (hash(gl_FragCoord.xy + uSeed) - 0.5) * uGrain * 0.12;
  col = clamp(col, 0.0, 1.0);

  float alpha = uOpacity;
  if (uFade > 0.0) {
    vec2 px = vUv * uSize;
    float edge = uFade * unit * 0.5;
    alpha *= ramp(edge, px.x) * ramp(edge, uSize.x - px.x) * ramp(edge, px.y) * ramp(edge, uSize.y - px.y);
  }
  outColor = vec4(col * alpha, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Tint multiplied over the colours: any CSS colour, or RGB from 0 to 1. */
		color?: string | [number, number, number];
		/** 0 holds the pattern still. */
		speed?: number;
		/** How far the pattern drifts toward the pointer. */
		amplitude?: number;
		/** Pointer parallax, stir and sheen. */
		mouseReact?: boolean;
		/** Size of the pattern; higher gives broader folds. */
		scale?: number;
		/** Layers of folds, 1 to 24. */
		detail?: number;
		/** In degrees. */
		rotation?: number;
		/** How strongly the folds bend into each other. */
		warp?: number;
		/** In degrees. */
		hueShift?: number;
		/** 0 gives a monochrome chrome look. */
		saturation?: number;
		brightness?: number;
		contrast?: number;
		/** How far the pointer drags the folds like a liquid; 0 switches it off. */
		stir?: number;
		/** Soft brightening around the pointer. */
		sheen?: number;
		/** Twist a slowly unwinding swirl into the surface on click. */
		clickSwirl?: boolean;
		/** Film grain, 0 to 1. */
		grain?: number;
		/** Fade the edges into the page, 0 to 1. */
		fade?: number;
		opacity?: number;
		/** Render scale, 0.1 to 2; lower trades sharpness for speed. */
		resolution?: number;
		paused?: boolean;
		class?: string;
		style?: string;
	}

	let {
		color = '#6fddad',
		speed = 1,
		amplitude = 0.1,
		mouseReact = true,
		scale = 1,
		detail = 8,
		rotation = 0,
		warp = 1,
		hueShift = 0,
		saturation = 1,
		brightness = 1.5,
		contrast = 1,
		stir = 0.5,
		sheen = 0.3,
		clickSwirl = true,
		grain = 0,
		fade = 0,
		opacity = 1,
		resolution = 1,
		paused = false,
		class: className,
		style
	}: Props = $props();

	let host: HTMLDivElement;
	let refresh: (() => void) | undefined;

	const look = $derived({
		color,
		speed,
		amplitude,
		mouseReact,
		scale: Math.max(0.05, scale),
		detail: clamp(Math.round(detail), 1, 24),
		rotation: (rotation * Math.PI) / 180,
		warp,
		hue: (hueShift * Math.PI) / 180,
		saturation: Math.max(0, saturation),
		brightness: Math.max(0, brightness),
		contrast: Math.max(0, contrast),
		stir: Math.max(0, stir),
		sheen: Math.max(0, sheen),
		clickSwirl,
		grain: clamp(grain, 0, 1),
		fade: clamp(fade, 0, 1),
		opacity: clamp(opacity, 0, 1),
		resolution: clamp(resolution, 0.1, 2),
		paused
	});

	$effect(() => untrack(mount));

	// a sleeping loop has to repaint when a prop changes
	$effect(() => {
		void look;
		refresh?.();
	});

	function mount() {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
		const program = gl && link(gl);
		if (!gl || !program) return; // no WebGL2: leave the box empty
		canvas.setAttribute('aria-hidden', 'true');
		host.append(canvas);
		gl.useProgram(program);

		const uniform: Record<string, WebGLUniformLocation | null> = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const name = gl.getActiveUniform(program, i)!.name.replace(/\[0\]$/, '');
			uniform[name] = gl.getUniformLocation(program, name);
		}

		const fieldTexture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const pointer = { x: 0.5, y: 0.5, inside: false, seen: false };
		const lean = [0.5, 0.5];
		const swirlData = new Float32Array(MAX_SWIRLS * 4);
		let swirls: { x: number; y: number; age: number }[] = [];
		// a coarse 2D offset field the pointer pushes around and that relaxes back to zero
		let field = new Float32Array(0);
		let scratch = new Float32Array(0);
		let columns = 0;
		let rows = 0;
		let stirring = false;
		let width = 1;
		let height = 1;
		let phase = 0;
		let presence = 0;
		let seed = 0;
		let tintKey = '';
		let tint = [1, 1, 1];
		let raf = 0;
		let last = 0;
		let visible = true;

		const readTint = () => {
			const key = String(look.color);
			if (key === tintKey) return;
			tintKey = key;
			if (Array.isArray(look.color)) {
				tint = [0, 1, 2].map((i) => clamp(Number(look.color[i] ?? 1), 0, 1));
			} else if (probe) {
				probe.clearRect(0, 0, 1, 1);
				probe.fillStyle = '#ffffff';
				probe.fillStyle = key;
				probe.fillRect(0, 0, 1, 1);
				tint = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => v / 255);
			}
		};

		const layoutField = () => {
			const next = clamp(Math.round((FIELD_COLUMNS * height) / width), 6, 96);
			if (columns === FIELD_COLUMNS && rows === next) return;
			[columns, rows] = [FIELD_COLUMNS, next];
			field = new Float32Array(columns * rows * 2);
			scratch = new Float32Array(columns * rows * 2);
			gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, columns, rows, 0, gl.RG, gl.FLOAT, field);
		};

		const brush = (x: number, y: number, dx: number, dy: number) => {
			const radius = 0.22;
			const limit = 0.4;
			const aspect = width / height;
			const fromColumn = Math.max(0, Math.floor((x - radius / aspect) * columns));
			const toColumn = Math.min(columns - 1, Math.ceil((x + radius / aspect) * columns));
			const fromRow = Math.max(0, Math.floor((y - radius) * rows));
			const toRow = Math.min(rows - 1, Math.ceil((y + radius) * rows));
			for (let row = fromRow; row <= toRow; row++)
				for (let column = fromColumn; column <= toColumn; column++) {
					const ox = ((column + 0.5) / columns - x) * aspect;
					const oy = (row + 0.5) / rows - y;
					const falloff = 1 - (ox * ox + oy * oy) / (radius * radius);
					if (falloff <= 0) continue;
					const i = (row * columns + column) * 2;
					const px = field[i] + dx * falloff * falloff * 3.2;
					const py = field[i + 1] + dy * falloff * falloff * 3.2;
					// soft-limit the offset so fast strokes do not tear the surface
					const length = Math.hypot(px, py);
					const k = length > 0 ? (limit * Math.tanh(length / limit)) / length : 0;
					field[i] = px * k;
					field[i + 1] = py * k;
				}
			stirring = true;
		};

		const relax = (dt: number) => {
			const decay = Math.exp(-dt * 1.4);
			const at = (row: number, column: number) => (row * columns + column) * 2;
			let peak = 0;
			for (let row = 0; row < rows; row++)
				for (let column = 0; column < columns; column++) {
					const i = at(row, column);
					const l = at(row, Math.max(0, column - 1));
					const r = at(row, Math.min(columns - 1, column + 1));
					const u = at(Math.max(0, row - 1), column);
					const b = at(Math.min(rows - 1, row + 1), column);
					for (let c = 0; c < 2; c++) {
						const sum = field[i + c] * 12 + field[l + c] + field[r + c] + field[u + c] + field[b + c];
						scratch[i + c] = (sum / 16) * decay;
						peak = Math.max(peak, Math.abs(scratch[i + c]));
					}
				}
			field.set(scratch);
			if (peak < 0.0004) {
				field.fill(0);
				stirring = false;
			}
		};

		const render = () => {
			readTint();
			layoutField();
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, columns, rows, gl.RG, gl.FLOAT, field);
			swirlData.fill(0);
			swirls.forEach((swirl, k) => {
				const radius = 0.21 * (1 + 0.4 * swirl.age);
				const twist = Math.exp(-swirl.age * 1.35) - Math.exp(-swirl.age * 10);
				const out = Math.min(1, (SWIRL_LIFE - swirl.age) / 0.8);
				swirlData.set([swirl.x, swirl.y, radius, 3 * twist * out * (0.21 / radius) ** 2], k * 4);
			});
			const reacting = look.mouseReact;
			gl.uniform2f(uniform.uSize, width, height);
			gl.uniform1f(uniform.uTime, phase);
			gl.uniform3fv(uniform.uTint, tint);
			gl.uniform2fv(uniform.uLean, lean);
			gl.uniform1f(uniform.uAmplitude, look.amplitude);
			gl.uniform1f(uniform.uScale, look.scale);
			gl.uniform1f(uniform.uRotation, look.rotation);
			gl.uniform1i(uniform.uDetail, look.detail);
			gl.uniform1f(uniform.uWarp, look.warp);
			gl.uniform1f(uniform.uHue, look.hue);
			gl.uniform1f(uniform.uSaturation, look.saturation);
			gl.uniform1f(uniform.uBrightness, look.brightness);
			gl.uniform1f(uniform.uContrast, look.contrast);
			gl.uniform1f(uniform.uGrain, look.grain);
			gl.uniform1f(uniform.uSeed, seed);
			gl.uniform1f(uniform.uFade, look.fade);
			gl.uniform1f(uniform.uOpacity, look.opacity);
			gl.uniform1i(uniform.uField, 0);
			gl.uniform1f(uniform.uStir, reacting ? look.stir : 0);
			gl.uniform3f(uniform.uPointer, pointer.x, pointer.y, reacting ? presence : 0);
			gl.uniform1f(uniform.uSheen, look.sheen);
			gl.uniform4fv(uniform.uSwirls, swirlData);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const frame = (now: number) => {
			raf = 0;
			if (!visible) return;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			const moving = !look.paused && !reduce;
			if (moving) phase += dt * look.speed;
			const target = look.mouseReact && pointer.seen ? [pointer.x, pointer.y] : [0.5, 0.5];
			const follow = 1 - Math.exp(-dt * 5);
			lean[0] += (target[0] - lean[0]) * follow;
			lean[1] += (target[1] - lean[1]) * follow;
			const goal = pointer.inside ? 1 : 0;
			presence += (goal - presence) * (1 - Math.exp(-dt * 4));
			if (stirring) relax(dt);
			swirls = swirls.filter((swirl) => (swirl.age += dt) < SWIRL_LIFE);
			if (look.grain > 0 && moving) seed = Math.floor(now / 42) % 997;
			render();
			const settling =
				Math.abs(target[0] - lean[0]) > 0.0005 ||
				Math.abs(target[1] - lean[1]) > 0.0005 ||
				Math.abs(goal - presence) > 0.002;
			if (moving || settling || stirring || swirls.length) raf = requestAnimationFrame(frame);
			else last = 0;
		};

		const wake = () => {
			if (!raf && visible) raf = requestAnimationFrame(frame);
		};

		const resize = () => {
			const ratio = Math.min(devicePixelRatio || 1, 2) * look.resolution;
			width = Math.max(1, host.clientWidth);
			height = Math.max(1, host.clientHeight);
			const [w, h] = [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
			if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
			render();
			wake();
		};
		refresh = resize;

		// 0 to 1 within the box, y up
		const locate = (event: PointerEvent) => {
			const rect = host.getBoundingClientRect();
			const x = (event.clientX - rect.left) / Math.max(1, rect.width);
			const y = 1 - (event.clientY - rect.top) / Math.max(1, rect.height);
			return { x, y, inside: x >= 0 && x <= 1 && y >= 0 && y <= 1 };
		};

		// listen on the window so content layered over the background does not block the pointer
		const onMove = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (inside && pointer.inside && look.mouseReact && look.stir > 0 && !reduce)
				brush(x, y, x - pointer.x, y - pointer.y);
			Object.assign(pointer, { x, y, inside, seen: pointer.seen || inside });
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		const onDown = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (!look.clickSwirl || reduce || !inside) return;
			if (swirls.length >= MAX_SWIRLS) {
				if (swirls[0].age < SWIRL_LIFE - 0.4) return;
				swirls.shift();
			}
			swirls.push({ x, y, age: 0 });
			wake();
		};

		const sizes = new ResizeObserver(resize);
		sizes.observe(host);
		const sight = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			last = 0;
			wake();
		});
		sight.observe(host);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		resize();

		return () => {
			cancelAnimationFrame(raf);
			refresh = undefined;
			sizes.disconnect();
			sight.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			gl.deleteTexture(fieldTexture);
			gl.deleteProgram(program);
			canvas.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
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

<div bind:this={host} class={['iridescence', className]} {style}></div>

<style>
	.iridescence {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.iridescence :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
