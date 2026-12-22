<script module lang="ts">
	export type WaveName = 'top' | 'middle' | 'bottom';
	export type WavePosition = { x?: number; y?: number; rotate?: number };
	export type LineStyle = 'solid' | 'dotted' | 'dashed';

	const MAX_LINES = 24;
	const MAX_STOPS = 8;
	const MAX_CLICKS = 3;
	const INTRO_SECONDS = 1.8;
	const WAVES: WaveName[] = ['top', 'middle', 'bottom'];
	const placement: Record<WaveName, Required<WavePosition>> = {
		top: { x: 10, y: 0.5, rotate: -0.4 },
		middle: { x: 5, y: 0, rotate: 0.2 },
		bottom: { x: 2, y: -0.7, rotate: -1 }
	};
	// per wave: phase offset, phase step per line, light, mirrored, depth (blur) and parallax drift
	const character: Record<
		WaveName,
		{ offset: number; step: number; light: number; flip: number; depth: number; drift: number }
	> = {
		top: { offset: 1, step: 0.2, light: 0.2, flip: 1, depth: 1, drift: 0.6 },
		middle: { offset: 2, step: 0.15, light: 1, flip: 0, depth: 0, drift: 1 },
		bottom: { offset: 1.5, step: 0.2, light: 0.32, flip: 0, depth: 0.6, drift: 1.4 }
	};

	const vertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uResolution;
uniform float uRatio;
uniform vec4 uWave[3];
uniform vec4 uShape[3];
uniform vec4 uParallax[3];
uniform int uCount[3];
uniform vec4 uLine[${MAX_LINES * 3}];
uniform vec3 uLineColor[${MAX_LINES * 3}];
uniform vec2 uMouseWarp[3];
uniform float uHaloReach;
uniform float uWidth;
uniform float uGlow;
uniform float uBrightness;
uniform float uFocus;
uniform float uEdgeFade;
uniform float uInfluence;
uniform float uBendRadius;
uniform float uBendStrength;
uniform vec4 uClicks[${MAX_CLICKS}];
uniform float uLight;
uniform float uOpaque;
uniform vec3 uBackground;
uniform float uOpacity;
uniform float uStyle;
uniform float uSpacing;
out vec4 outColor;

vec3 toSrgb(vec3 c) {
  return pow(max(c, 0.0), vec3(1.0 / 2.2));
}

vec3 inkOf(vec3 color) {
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  return color * min(1.0, 0.16 / max(luma, 0.001));
}

vec2 warp(vec2 p, float rotate, float flip) {
  float angle = rotate * log(length(p) + 1.0);
  vec2 r = p * mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  if (flip > 0.5) r.x = -r.x;
  return r;
}

void main() {
  vec2 screen = (2.0 * gl_FragCoord.xy - uResolution) / uResolution.y;
  screen.y = -screen.y;
  // each click curls the space around it, then slowly unwinds
  for (int k = 0; k < ${MAX_CLICKS}; k++) {
    vec4 click = uClicks[k];
    if (click.w == 0.0) continue;
    float age = click.z;
    float turn = 1.9 * smoothstep(0.0, 0.23, age) * exp(-max(age - 0.23, 0.0) * 1.1) * click.w;
    float spread = 0.3 * (1.0 + age * 0.55);
    vec2 offset = screen - click.xy;
    float angle = turn * exp(-dot(offset, offset) / (spread * spread));
    screen = click.xy + mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * offset;
  }
  vec3 light = vec3(0.0);
  vec3 bloom = vec3(0.0);
  vec3 inkColor = vec3(0.0);
  float inkAlpha = 0.0;
  float aa = 0.75 * uRatio;
  float invSigma = 1.0 / max(uBendRadius * uBendRadius, 1e-4);
  float tight = 1.0 / (2.6 * uRatio);
  float wide = 1.0 / (11.0 * uRatio);

  for (int w = 0; w < 3; w++) {
    int count = uCount[w];
    if (count <= 0) continue;
    vec4 wave = uWave[w];
    vec4 shape = uShape[w];
    vec2 r = warp(screen + uParallax[w].xy, wave.z, shape.w);
    vec2 rm = uMouseWarp[w];
    float blur = uFocus * uParallax[w].z;
    float width = uWidth * (1.0 + blur * 2.5);
    float soft = aa * (1.0 + blur * 7.0);
    float energy = (uWidth + aa) / (width + soft) * shape.z;
    float cut = uHaloReach + width * 2.0 + soft;
    float sx = sin(r.x);
    float cx = cos(r.x);
    float along = r.x - rm.x;
    float pull = uInfluence * exp(-along * along * invSigma);
    float level = r.y + wave.y;
    int first = w * ${MAX_LINES};

    for (int i = 0; i < ${MAX_LINES}; i++) {
      if (i >= count) break;
      vec4 line = uLine[first + i];
      float y = (sx * line.x + cx * line.y) * line.z;
      float near = 0.0;
      if (pull > 0.002) {
        float across = (y - wave.y) - rm.y;
        near = exp(-across * across * invSigma) * pull;
        float push = uBendStrength * near;
        y += across * (uBendStrength < 0.0 ? min(-push, 2.5) : -min(push, 0.9));
      }
      float m = level - y;
      float d = abs(m) / max(length(vec2(dFdx(m), dFdy(m))), 1e-5);
      if (d < cut) {
        float gap = d;
        float size = width;
        if (uStyle > 0.5) {
          float period = uSpacing / (uResolution.y * 0.5);
          float cell = (fract((r.x + line.w) / period + float(i) * 0.37) - 0.5) * uSpacing;
          float span = uStyle > 1.5 ? max(uSpacing * 0.32 - width, 0.0) : 0.0;
          gap = length(vec2(max(abs(cell) - span, 0.0), d));
          size = uStyle > 1.5 ? width : width * 1.6;
        }
        float core = smoothstep(size + soft, size - soft, gap);
        float fall = 1.0 - d / cut;
        float halo = (exp(-gap * tight) * 0.3 + exp(-d * wide) * 0.02 * fall * fall) * uGlow;
        vec3 color = uLineColor[first + i];
        float lift = 1.0 + near * 0.8;
        light += color * core * energy * lift;
        bloom += color * halo * shape.z * lift;
        float a = clamp(clamp(core * energy * 1.15 + halo * shape.z * 0.12, 0.0, 1.0) * lift, 0.0, 1.0);
        inkColor = inkOf(color) * a + inkColor * (1.0 - a);
        inkAlpha = a + inkAlpha * (1.0 - a);
      }
    }
  }

  float edge = 1.0;
  if (uEdgeFade > 0.0) {
    float u = gl_FragCoord.x / uResolution.x;
    float left = smoothstep(0.0, uEdgeFade * 0.45, u);
    float right = smoothstep(0.0, uEdgeFade * 0.45, 1.0 - u);
    edge = left * left * (3.0 - 2.0 * left) * right * right * (3.0 - 2.0 * right);
  }

  if (uLight > 0.5) {
    float alpha = inkAlpha * edge * uOpacity;
    vec3 ink = toSrgb(inkColor / max(inkAlpha, 1e-4));
    outColor = uOpaque > 0.5 ? vec4(mix(uBackground, ink, alpha), 1.0) : vec4(ink * alpha, alpha);
    return;
  }

  vec3 capped = 0.28 * (1.0 - exp(-bloom / 0.28));
  vec3 glow = toSrgb(1.0 - exp(-(light + capped) * uBrightness * 1.2)) * edge * uOpacity;
  outColor = uOpaque > 0.5
    ? vec4(uBackground + glow * (1.0 - uBackground), 1.0)
    : vec4(glow, max(glow.r, max(glow.g, glow.b)));
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** The same log-spiral warp as the shader, for the cursor. */
	function warp(x: number, y: number, rotate: number, flip: number) {
		const angle = rotate * Math.log(Math.hypot(x, y) + 1);
		const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
		const rx = x * cos + y * sin;
		return [flip > 0.5 ? -rx : rx, y * cos - x * sin];
	}

	/** A number for every wave, or one entry per enabled wave (the last one repeats). */
	function perWave(value: number | number[], enabled: WaveName[], wave: WaveName, fallback: number) {
		if (typeof value === 'number') return value;
		if (!value.length) return fallback;
		return value[enabled.indexOf(wave)] ?? value[value.length - 1];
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
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i)!.name;
			uniforms[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Up to 8 colours blended across the lines of each wave. */
		linesGradient?: string[];
		enabledWaves?: WaveName[];
		/** Lines per wave, 1 to 24; an array sets each enabled wave. */
		lineCount?: number | number[];
		/** Spacing between the lines of a wave; an array sets each enabled wave. */
		lineDistance?: number | number[];
		/** Offset, height and curl of the top wave. */
		topWavePosition?: WavePosition;
		middleWavePosition?: WavePosition;
		bottomWavePosition?: WavePosition;
		animationSpeed?: number;
		/** Height of the waves. */
		amplitude?: number;
		/** In px. */
		lineWidth?: number;
		lineStyle?: LineStyle;
		glow?: number;
		brightness?: number;
		/** How much the back waves soften out of focus, 0 to 1. */
		depthOfField?: number;
		/** Fades the lines toward the left and right edges, 0 to 1. */
		edgeFade?: number;
		/** Bend the lines around the cursor. */
		interactive?: boolean;
		/** Size of the area around the cursor that bends the lines. */
		bendRadius?: number;
		/** Negative parts the lines around the cursor, positive pulls them in. */
		bendStrength?: number;
		/** How quickly the bend follows the cursor, 0 (frozen) to 1 (instant). */
		mouseDamping?: number;
		/** Shift the waves in depth as the cursor moves. */
		parallax?: boolean;
		parallaxStrength?: number;
		/** A click stirs the lines into a curl turning the way the cursor moved. */
		clickSwirl?: boolean;
		/** Swell the waves in from flat lines on mount. */
		intro?: boolean;
		/** CSS mix-blend-mode of the container on dark pages. */
		mixBlendMode?: string;
		/** Paints an opaque background; leave it out for a transparent canvas. */
		backgroundColor?: string;
		/** Draw the lines as ink for light backgrounds. */
		lightMode?: boolean;
		/** 0 to 1. */
		opacity?: number;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
	}

	let {
		linesGradient = ['#19b378', '#ffffff'],
		enabledWaves = ['top', 'middle', 'bottom'],
		lineCount = 10,
		lineDistance = 6,
		topWavePosition,
		middleWavePosition,
		bottomWavePosition,
		animationSpeed = 1,
		amplitude = 1,
		lineWidth = 1,
		lineStyle = 'solid',
		glow = 1,
		brightness = 1,
		depthOfField = 0.5,
		edgeFade = 0,
		interactive = true,
		bendRadius = 5,
		bendStrength = -0.5,
		mouseDamping = 0.05,
		parallax = true,
		parallaxStrength = 0.2,
		clickSwirl = true,
		intro = true,
		mixBlendMode = 'screen',
		backgroundColor,
		lightMode = false,
		opacity = 1,
		dpr,
		class: className,
		style,
		...rest
	}: Props = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	// set once WebGL is up: re-size, redraw and restart the loop after a prop change
	let refresh = () => {};

	const settings = $derived.by(() => {
		const enabled = enabledWaves.filter((wave) => WAVES.includes(wave));
		const positions = { top: topWavePosition, middle: middleWavePosition, bottom: bottomWavePosition };
		return {
			stops: linesGradient.length ? linesGradient.slice(0, MAX_STOPS) : ['#ffffff'],
			waves: WAVES.map((wave) => ({
				count: enabled.includes(wave)
					? clamp(Math.round(perWave(lineCount, enabled, wave, 10)), 0, MAX_LINES)
					: 0,
				distance: perWave(lineDistance, enabled, wave, 6) * 0.01,
				position: { ...placement[wave], ...positions[wave] },
				...character[wave]
			})),
			animationSpeed: Math.max(0, animationSpeed),
			amplitude: Math.max(0, amplitude),
			lineWidth: Math.max(0.1, lineWidth),
			style: lineStyle === 'dashed' ? 2 : lineStyle === 'dotted' ? 1 : 0,
			glow: Math.max(0, glow),
			brightness: Math.max(0, brightness),
			depthOfField: clamp(depthOfField, 0, 1),
			edgeFade: clamp(edgeFade, 0, 1),
			interactive,
			bendRadius: Math.max(0.1, bendRadius),
			bendStrength,
			mouseDamping: clamp(mouseDamping, 0, 1),
			parallax,
			parallaxStrength: Math.max(0, parallaxStrength),
			clickSwirl,
			intro,
			backgroundColor,
			lightMode,
			opacity: clamp(opacity, 0, 1),
			dpr
		};
	});

	$effect(() => {
		void settings;
		refresh();
	});

	onMount(() => {
		const gl = canvas.getContext('webgl2', {
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		const shader = gl && link(gl);
		if (!gl || !shader) return; // no WebGL2: leave the box empty
		const { program, uniforms: u } = shader;
		const vao = gl.createVertexArray();
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

		// hex fast, anything else through a 1px 2D canvas
		let probe: CanvasRenderingContext2D | null | undefined;
		const parsed = new Map<string, number[]>();
		const rgb = (value: string) => {
			let channels = parsed.get(value);
			if (channels) return channels;
			const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)?.[1];
			if (hex) {
				const packed = parseInt(hex.length === 3 ? hex.replace(/./g, (d) => d + d) : hex, 16);
				channels = [packed >> 16, (packed >> 8) & 255, packed & 255].map((c) => c / 255);
			} else {
				probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
				channels = [1, 1, 1];
				if (probe) {
					probe.clearRect(0, 0, 1, 1);
					probe.fillStyle = '#000000';
					probe.fillStyle = value;
					probe.fillRect(0, 0, 1, 1);
					channels = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((c) => c / 255);
				}
			}
			parsed.set(value, channels);
			return channels;
		};

		const pointer = { x: 0, y: 0, nx: 0, ny: 0, vx: 0, inside: false };
		const bend = { x: 0, y: 0, influence: 0, px: 0, py: 0 };
		const clicks: { x: number; y: number; age: number; spin: number }[] = [];
		const waveData = new Float32Array(12);
		const shapeData = new Float32Array(12);
		const parallaxData = new Float32Array(12);
		const countData = new Int32Array(3);
		const lineData = new Float32Array(MAX_LINES * 3 * 4);
		const colorData = new Float32Array(MAX_LINES * 3 * 3);
		const mouseData = new Float32Array(6);
		const clickData = new Float32Array(MAX_CLICKS * 4);
		let ratio = 1;
		let time = 0;
		let reveal = settings.intro && !still ? 0 : 1;
		let frame = 0;
		let last = 0;
		let onScreen = true;

		const render = () => {
			const s = settings;
			const { width, height } = canvas;
			const eased = reveal * reveal * (3 - 2 * reveal);
			// blend in linear light
			const stops = s.stops.map((value) => rgb(value).map((c) => c ** 2.2));
			const mouseX = (2 * bend.x - width) / height;
			const mouseY = -(2 * bend.y - height) / height;
			s.waves.forEach((wave, index) => {
				const { x: shift, y: lift, rotate } = wave.position;
				const px = bend.px * wave.drift;
				const py = -bend.py * wave.drift;
				waveData.set([shift, lift, rotate, 0], index * 4);
				shapeData.set([wave.offset, wave.step, wave.light, wave.flip], index * 4);
				parallaxData.set([px, py, wave.depth, 0], index * 4);
				mouseData.set(warp(mouseX + px, mouseY + py, rotate, wave.flip), index * 2);
				countData[index] = wave.count;
				for (let line = 0; line < wave.count; line++) {
					const offset = wave.offset + wave.step * line;
					const along = wave.distance * line + shift;
					const phase = along + offset + time * 0.1;
					const amp = Math.sin(offset + time * 0.2) * 0.3 * s.amplitude * eased;
					const slot = index * MAX_LINES + line;
					lineData.set([Math.cos(phase), Math.sin(phase), amp, along], slot * 4);
					// smoothstep between the two nearest gradient stops
					const scaled = (wave.count > 1 ? line / (wave.count - 1) : 0) * Math.max(stops.length - 1, 0);
					const from = Math.min(Math.floor(scaled), Math.max(stops.length - 2, 0));
					const to = Math.min(from + 1, stops.length - 1);
					const f = clamp(scaled - from, 0, 1);
					const e = f * f * (3 - 2 * f);
					for (let c = 0; c < 3; c++)
						colorData[slot * 3 + c] = stops[from][c] + (stops[to][c] - stops[from][c]) * e;
				}
			});
			clickData.fill(0);
			clicks.forEach((click, index) =>
				clickData.set([click.x, click.y, click.age, click.spin], index * 4)
			);

			gl.viewport(0, 0, width, height);
			gl.useProgram(program);
			gl.bindVertexArray(vao);
			gl.uniform2f(u.uResolution, width, height);
			gl.uniform1f(u.uRatio, ratio);
			gl.uniform4fv(u.uWave, waveData);
			gl.uniform4fv(u.uShape, shapeData);
			gl.uniform4fv(u.uParallax, parallaxData);
			gl.uniform1iv(u.uCount, countData);
			gl.uniform4fv(u.uLine, lineData);
			gl.uniform3fv(u.uLineColor, colorData);
			gl.uniform2fv(u.uMouseWarp, mouseData);
			gl.uniform1f(u.uHaloReach, 11 * ratio * Math.log(160 * s.glow + 1));
			gl.uniform1f(u.uWidth, s.lineWidth * 0.5 * ratio);
			gl.uniform1f(u.uGlow, s.glow);
			gl.uniform1f(u.uBrightness, s.brightness * eased);
			gl.uniform1f(u.uFocus, s.depthOfField);
			gl.uniform1f(u.uEdgeFade, s.edgeFade);
			gl.uniform1f(u.uInfluence, bend.influence);
			gl.uniform1f(u.uBendRadius, s.bendRadius * 0.09);
			gl.uniform1f(u.uBendStrength, s.bendStrength * 2.5);
			gl.uniform4fv(u.uClicks, clickData);
			gl.uniform1f(u.uLight, s.lightMode ? 1 : 0);
			gl.uniform1f(u.uOpaque, s.backgroundColor ? 1 : 0);
			gl.uniform3fv(
				u.uBackground,
				s.backgroundColor ? rgb(s.backgroundColor) : s.lightMode ? [1, 1, 1] : [0, 0, 0]
			);
			gl.uniform1f(u.uOpacity, s.opacity * eased);
			gl.uniform1f(u.uStyle, s.style);
			gl.uniform1f(u.uSpacing, (s.style === 2 ? 22 : 9) * ratio);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			frame = 0;
			if (!onScreen || document.hidden) return;
			const s = settings;
			const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
			last = now;
			// with reduced motion the waves hold still and ignore the cursor
			if (!still) time += dt * s.animationSpeed;
			reveal = s.intro && !still ? Math.min(1, reveal + dt / INTRO_SECONDS) : 1;

			const follow = 1 - Math.pow(1 - s.mouseDamping, dt * 60);
			const engaged = s.interactive && pointer.inside && !still;
			if (engaged) {
				bend.x += (pointer.x - bend.x) * follow;
				bend.y += (pointer.y - bend.y) * follow;
			}
			bend.influence += ((engaged ? 1 : 0) - bend.influence) * follow;
			const drift = s.parallax && engaged ? s.parallaxStrength : 0;
			bend.px += (pointer.nx * drift - bend.px) * follow;
			bend.py += (pointer.ny * drift - bend.py) * follow;
			for (let i = clicks.length - 1; i >= 0; i--) if ((clicks[i].age += dt) > 4) clicks.splice(i, 1);

			render();
			frame = requestAnimationFrame(tick);
		};

		const wake = () => {
			if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(tick);
		};

		const resize = () => {
			ratio = Math.min(settings.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(Math.max(1, container.clientWidth) * ratio));
			canvas.height = Math.max(1, Math.round(Math.max(1, container.clientHeight) * ratio));
			render();
			wake();
		};

		/** Pointer in canvas pixels, y up, plus -0.5..0.5 for the parallax. */
		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			const scale = canvas.width / Math.max(1, rect.width);
			pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
			if (Math.abs(x * scale - pointer.x) > 0.5) pointer.vx = x * scale - pointer.x;
			pointer.x = x * scale;
			pointer.y = (rect.height - y) * scale;
			pointer.nx = x / Math.max(1, rect.width) - 0.5;
			pointer.ny = 0.5 - y / Math.max(1, rect.height);
		};

		// listen on the window so content laid over the lines still steers them
		const onMove = (event: PointerEvent) => {
			const was = pointer.inside;
			locate(event);
			// start the bend under the cursor instead of sliding in from the last spot
			if (pointer.inside && !was && bend.influence < 0.05) Object.assign(bend, { x: pointer.x, y: pointer.y });
			wake();
		};
		const onDown = (event: PointerEvent) => {
			locate(event);
			if (!pointer.inside || !settings.clickSwirl || still) return;
			clicks.unshift({
				x: (2 * pointer.x - canvas.width) / canvas.height,
				y: -(2 * pointer.y - canvas.height) / canvas.height,
				age: 0,
				spin: pointer.vx < 0 ? -1 : 1
			});
			if (clicks.length > MAX_CLICKS) clicks.pop();
			wake();
		};
		// a touch does not hover once it lifts
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') pointer.inside = false;
		};
		const onLeave = () => (pointer.inside = false);
		const onVisibility = () => {
			last = 0;
			wake();
		};

		const sizes = new ResizeObserver(resize);
		sizes.observe(container);
		const visibility = new IntersectionObserver((entries) => {
			onScreen = entries.some((entry) => entry.isIntersecting);
			if (onScreen) onVisibility();
		});
		visibility.observe(container);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('pointercancel', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);
		resize();
		refresh = resize;

		return () => {
			refresh = () => {};
			cancelAnimationFrame(frame);
			sizes.disconnect();
			visibility.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	});
</script>

<div
	bind:this={container}
	class={['floating-lines', className]}
	{style}
	style:mix-blend-mode={lightMode || backgroundColor ? 'normal' : mixBlendMode}
	{...rest}
>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.floating-lines {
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
