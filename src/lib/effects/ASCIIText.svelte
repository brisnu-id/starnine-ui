<script module lang="ts">
	const GLYPHS = ' .\'`^",:;Il!i~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$';
	const FONT =
		"'Geist Mono Variable', 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
	// size of one glyph in the atlas, and the height the text is drawn at before it is sampled
	const GLYPH_WIDTH = 40;
	const GLYPH_HEIGHT = 64;
	const TEXT_HEIGHT = 256;
	const MAX_RIPPLES = 4;
	const INTRO_SECONDS = 1.4;
	const RIPPLE_SECONDS = 1.3;

	const vertex = /* glsl */ `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

	const fragment = /* glsl */ `#version 300 es
precision highp float;
#define RIPPLES ${MAX_RIPPLES}
uniform sampler2D uText;
uniform sampler2D uGlyphs;
uniform vec2 uSize;
uniform vec2 uCell;
uniform float uGlyphCount;
uniform float uTextAspect;
uniform float uPlaneHeight;
uniform vec2 uTilt;
uniform float uTime;
uniform float uWaves;
uniform float uWaveSpeed;
uniform float uChroma;
uniform float uBlocks;
uniform vec3 uColors[3];
uniform float uHue;
uniform vec2 uPointer;
uniform float uHover;
uniform float uScramble;
uniform vec4 uRipples[RIPPLES];
uniform float uIntro;
uniform float uLight;
uniform float uReady;
out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 hueRotate(vec3 color, float angle) {
  const vec3 axis = vec3(0.57735);
  float c = cos(angle);
  return color * c + cross(axis, color) * sin(angle) + axis * dot(axis, color) * (1.0 - c);
}

// the text, as a tilted and waving plane seen by a 45 degree camera 30 units away
vec4 scene(vec2 pixel) {
  vec2 ndc = vec2(pixel.x / uSize.x * 2.0 - 1.0, 1.0 - pixel.y / uSize.y * 2.0);
  float tanHalf = 0.41421356;
  vec3 dir = normalize(vec3(ndc.x * tanHalf * uSize.x / uSize.y, ndc.y * tanHalf, -1.0));
  vec3 origin = vec3(0.0, 0.0, 30.0);
  float cx = cos(uTilt.x);
  float sx = sin(uTilt.x);
  float cy = cos(uTilt.y);
  float sy = sin(uTilt.y);
  mat3 rotation = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx) * mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
  vec3 normal = rotation * vec3(0.0, 0.0, 1.0);
  float facing = dot(dir, normal);
  if (abs(facing) < 0.0001) return vec4(0.0);
  vec3 hit = origin + dir * (-dot(origin, normal) / facing);
  vec3 local = transpose(rotation) * hit;
  float planeHeight = 24.8528 * uPlaneHeight;
  float planeWidth = planeHeight * uTextAspect;
  float wave = 5.0 * sin(uTime * uWaveSpeed);
  local.x -= sin(wave + local.y) * 0.5 * uWaves;
  local.y -= cos(wave) * 0.15 * uWaves;
  local.xy /= 1.0 + sin(wave + local.x) * uWaves / 30.0;
  vec2 uv = vec2(local.x / planeWidth + 0.5, 0.5 - local.y / planeHeight);
  float t = sin(uTime);
  float red = texture(uText, uv + cos(t + uv.x) * 0.01 * uChroma).r;
  float green = texture(uText, uv + clamp(tan(uv.x - t * 0.5), -3.0, 3.0) * 0.01 * uChroma).g;
  float blue = texture(uText, uv - cos(t * 3.0 + uv.y) * 0.01 * uChroma).b;
  vec4 base = texture(uText, uv);
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  return vec4(red, green, blue, base.a) * inside;
}

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  vec2 cell = floor(pixel / uCell);
  vec2 local = fract(pixel / uCell);
  vec2 center = (cell + 0.5) * uCell;
  float tick = floor(uTime * 18.0);

  // click rings push the cells outward and turn them into random glyphs
  float ring = 0.0;
  vec2 push = vec2(0.0);
  for (int i = 0; i < RIPPLES; i++) {
    vec4 ripple = uRipples[i];
    if (ripple.w <= 0.0) continue;
    float radius = ripple.z * max(uSize.x, uSize.y) * 0.75;
    float gap = abs(distance(center, ripple.xy) - radius);
    float band = max(uCell.y * 3.0, 24.0);
    float strength = (1.0 - smoothstep(0.0, 1.2, ripple.z)) * (1.0 - smoothstep(0.0, band, gap));
    ring = max(ring, strength);
    push += normalize(center - ripple.xy + 0.001) * strength * uCell.y * 1.5;
  }

  vec4 base = scene(center - push);
  float content = step(0.02, base.a);
  float gray = clamp(dot(base.rgb, vec3(0.3, 0.6, 0.1)), 0.0, 1.0);
  float index = content > 0.0 ? max(1.0, floor(gray * (uGlyphCount - 1.0) + 0.5)) : 0.0;
  float randomGlyph = 1.0 + floor(hash(cell * 1.7 + tick * 0.37) * (uGlyphCount - 1.0));

  float reach = uSize.y * 0.18 * (0.5 + uScramble);
  float scramble = uHover * uScramble * (1.0 - smoothstep(reach * 0.35, reach, distance(center, uPointer)));
  if (content > 0.0 && hash(cell + tick * 7.13) < scramble * 0.8) index = randomGlyph;
  if (hash(cell + tick * 3.1) < ring) index = randomGlyph;
  float decoding = step(hash(cell * 0.37 + 2.1), uIntro);
  if (content > 0.0 && decoding > 0.0) index = randomGlyph;

  float mask = texture(uGlyphs, vec2((index + local.x) / uGlyphCount, local.y)).a;
  float glyphAlpha = mask * max(content * (1.0 - decoding * 0.35), ring * 0.75);

  float spread = length((pixel - uSize * 0.5) / (uSize * 0.5)) * 0.7071;
  vec3 tint = mix(mix(uColors[0], uColors[1], smoothstep(0.0, 0.5, spread)), uColors[2], smoothstep(0.5, 1.0, spread));
  float blockAlpha = base.a * uBlocks * (1.0 - uIntro);
  vec3 under = base.rgb * blockAlpha;
  vec3 color = mix(under, abs(tint - under), glyphAlpha);
  float alpha = max(blockAlpha, glyphAlpha) * uReady;
  color = clamp(hueRotate(color, uHue), 0.0, 1.0) * uReady;
  if (uLight > 0.5) color = vec3(alpha) - color;
  fragColor = vec4(color, alpha);
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** Any CSS colour as 0 to 1 RGB, resolved by a canvas. */
	function rgb(color: string) {
		const context = document.createElement('canvas').getContext('2d');
		if (!context) return [1, 1, 1];
		context.fillStyle = '#ffffff';
		context.fillStyle = color;
		// reads back as '#rrggbb', or 'rgba(r, g, b, a)' when translucent
		const resolved = String(context.fillStyle);
		const channels = resolved.startsWith('#')
			? [1, 3, 5].map((i) => parseInt(resolved.slice(i, i + 2), 16))
			: (resolved.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255]);
		return channels.slice(0, 3).map((channel) => channel / 255);
	}

	function drawText(text: string, family: string, weight: number | string, color: string) {
		const canvas = document.createElement('canvas');
		const context = canvas.getContext('2d');
		if (!context) return null;
		const font = `${weight} ${TEXT_HEIGHT}px ${family}`;
		context.font = font;
		const width = Math.max(TEXT_HEIGHT * 0.6, context.measureText(text || ' ').width);
		// resizing a canvas resets its context
		canvas.width = Math.ceil(width + TEXT_HEIGHT * 0.3);
		canvas.height = Math.ceil(TEXT_HEIGHT * 1.3);
		context.font = font;
		context.fillStyle = color;
		context.textAlign = 'center';
		context.textBaseline = 'middle';
		context.fillText(text, canvas.width / 2, canvas.height / 2);
		return canvas;
	}

	/** One row of glyphs, white on transparent, one GLYPH_WIDTH slot per character. */
	function drawGlyphs(characters: string[], family: string) {
		const canvas = document.createElement('canvas');
		const context = canvas.getContext('2d');
		if (!context) return null;
		canvas.width = characters.length * GLYPH_WIDTH;
		canvas.height = GLYPH_HEIGHT;
		context.font = `500 ${GLYPH_HEIGHT * 0.74}px ${family}`;
		context.fillStyle = '#ffffff';
		context.textAlign = 'center';
		context.textBaseline = 'middle';
		characters.forEach((char, i) =>
			context.fillText(char, i * GLYPH_WIDTH + GLYPH_WIDTH / 2, GLYPH_HEIGHT * 0.54)
		);
		return canvas;
	}
</script>

<script lang="ts">
	import { Mesh, Program, Renderer, Texture, Triangle } from 'ogl';

	interface Props {
		text?: string;
		/** Height of one character cell, in px; smaller is finer. */
		asciiFontSize?: number;
		/** Characters from darkest to brightest. */
		charset?: string;
		/** Font of both the text and the characters. */
		fontFamily?: string;
		fontWeight?: number | string;
		/** Colour of the text behind the characters. */
		textColor?: string;
		/** Gradient for the characters from the centre outward; up to three CSS colours. */
		colors?: string[];
		/** Size of the text relative to the box, 0.1 to 3. */
		textScale?: number;
		/** Opacity of the blocks under the characters, 0 to 1. */
		blocks?: number;
		/** Strength of the wavy motion; 0 keeps the text flat. */
		waves?: number;
		waveSpeed?: number;
		/** Colour fringing around the letters. */
		chroma?: number;
		/** How far the text turns toward the pointer. */
		tilt?: number;
		/** How far the hue turns as the pointer circles the text, 0 to 2. */
		hueShift?: number;
		/** Size and strength of the scramble under the pointer, 0 to 1. */
		scramble?: number;
		/** Send a ring of random characters across the box on click. */
		clickRipple?: boolean;
		/** Decode the text out of random characters on load. */
		intro?: boolean;
		/** Sway gently while nobody interacts. */
		idle?: boolean;
		/** React to the pointer with tilt, hue, scramble and ripples. */
		interactive?: boolean;
		/** Light inverts the colours so the effect works on a white page. */
		theme?: 'dark' | 'light';
		class?: string;
		style?: string;
	}

	let {
		text = 'Halo!',
		asciiFontSize = 8,
		charset = GLYPHS,
		fontFamily = FONT,
		fontWeight = 600,
		textColor = '#19b378',
		colors = ['#21ab75', '#3dca8f', '#7c4dfc'],
		textScale = 1,
		blocks = 0.9,
		waves = 1,
		waveSpeed = 1,
		chroma = 1,
		tilt = 1,
		hueShift = 1,
		scramble = 0.6,
		clickRipple = true,
		intro = true,
		idle = true,
		interactive = true,
		theme = 'dark',
		class: className,
		style
	}: Props = $props();

	let container: HTMLDivElement;
	let failed = $state(false);
	// set by the renderer below, called whenever the text or the glyph set changes
	type Paint = (
		text: string,
		family: string,
		weight: number | string,
		color: string,
		glyphs: string[]
	) => void;
	let paint: Paint | undefined;

	const glyphs = $derived(
		Array.from(charset).length > 1 ? Array.from(charset) : Array.from(GLYPHS)
	);
	const settings = $derived({
		cell: Math.max(3, asciiFontSize),
		textScale: clamp(textScale, 0.1, 3),
		blocks: clamp(blocks, 0, 1),
		waves: Math.max(0, waves),
		waveSpeed: Math.max(0, waveSpeed),
		chroma: Math.max(0, chroma),
		tilt: Math.max(0, tilt),
		hueShift: clamp(hueShift, 0, 2),
		scramble: clamp(scramble, 0, 1),
		palette: [0, 1, 2].map((i) => colors?.[i] ?? colors?.[i - 1] ?? colors?.[0] ?? '#ffffff')
	});

	$effect(() => {
		let renderer: Renderer;
		try {
			renderer = new Renderer({
				webgl: 2,
				alpha: true,
				premultipliedAlpha: true,
				antialias: false,
				dpr: Math.min(devicePixelRatio || 1, 2)
			});
		} catch {
			failed = true;
			return;
		}
		const gl = renderer.gl;
		if (!renderer.isWebgl2) {
			failed = true; // the shader needs GLSL 3: show the plain text instead
			return;
		}
		gl.clearColor(0, 0, 0, 0);
		const canvas = gl.canvas as HTMLCanvasElement;
		canvas.setAttribute('aria-hidden', 'true');
		container.append(canvas);

		const textTexture = new Texture(gl, {
			generateMipmaps: false,
			flipY: false,
			minFilter: gl.NEAREST,
			magFilter: gl.NEAREST,
			wrapS: gl.CLAMP_TO_EDGE,
			wrapT: gl.CLAMP_TO_EDGE
		});
		const glyphTexture = new Texture(gl, {
			flipY: false,
			minFilter: gl.LINEAR_MIPMAP_LINEAR,
			magFilter: gl.LINEAR,
			wrapS: gl.CLAMP_TO_EDGE,
			wrapT: gl.CLAMP_TO_EDGE
		});
		const geometry = new Triangle(gl);
		const program = new Program(gl, {
			vertex,
			fragment,
			depthTest: false,
			depthWrite: false,
			uniforms: {
				uText: { value: textTexture },
				uGlyphs: { value: glyphTexture },
				uSize: { value: [1, 1] },
				uCell: { value: [1, 1] },
				uGlyphCount: { value: 1 },
				uTextAspect: { value: 1 },
				uPlaneHeight: { value: 0.5 },
				uTilt: { value: [0, 0] },
				uTime: { value: 0 },
				uWaves: { value: 0 },
				uWaveSpeed: { value: 0 },
				uChroma: { value: 0 },
				uBlocks: { value: 0 },
				// plain nested arrays: ogl only maps `uniform x[n]` entries onto array values
				uColors: {
					value: [
						[1, 1, 1],
						[1, 1, 1],
						[1, 1, 1]
					]
				},
				uHue: { value: 0 },
				uPointer: { value: [0, 0] },
				uHover: { value: 0 },
				uScramble: { value: 0 },
				uRipples: { value: Array.from({ length: MAX_RIPPLES }, () => [0, 0, 0, 0]) },
				uIntro: { value: 0 },
				uLight: { value: 0 },
				uReady: { value: 0 }
			}
		});
		const mesh = new Mesh(gl, { geometry, program });
		const uniforms = program.uniforms;

		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const sim = {
			time: 0,
			tiltX: 0,
			tiltY: 0,
			hue: 0,
			hover: 0,
			intro: 0,
			// pointer in px inside the box, and as -1 to 1
			x: 0,
			y: 0,
			aimX: 0,
			aimY: 0,
			inside: false
		};
		const ripples: { x: number; y: number; age: number }[] = [];
		let ready = false;
		let introPlayed = false;
		let colorKey = '';
		let visible = true;
		let alive = true;
		let frame = 0;
		let last = performance.now();

		paint = (value, family, weight, color, characters) => {
			const textCanvas = drawText(value, family, weight, color);
			const glyphCanvas = drawGlyphs(characters, family);
			if (!textCanvas || !glyphCanvas) return;
			textTexture.image = textCanvas;
			textTexture.needsUpdate = true;
			glyphTexture.image = glyphCanvas;
			glyphTexture.needsUpdate = true;
			uniforms.uTextAspect.value = textCanvas.width / textCanvas.height;
			uniforms.uGlyphCount.value = characters.length;
			ready = true;
			if (intro && !introPlayed && !still.matches) {
				introPlayed = true;
				sim.intro = 1;
			}
			wake();
		};

		/** Move the simulation forward by dt seconds. */
		function step(dt: number) {
			const o = settings;
			const reduced = still.matches;
			const hovering = interactive && sim.inside;
			if (!reduced) sim.time += dt;

			let aimX = 0;
			let aimY = 0;
			if (hovering) {
				aimX = sim.aimY * 0.5 * o.tilt;
				aimY = sim.aimX * 0.5 * o.tilt;
			} else if (idle && !reduced) {
				aimX = Math.sin(sim.time * 0.55) * 0.12 * o.tilt;
				aimY = Math.sin(sim.time * 0.4 + 1.3) * 0.2 * o.tilt;
			}
			const ease = (seconds: number) => 1 - Math.exp(-dt / seconds);
			sim.tiltX += (aimX - sim.tiltX) * ease(0.3);
			sim.tiltY += (aimY - sim.tiltY) * ease(0.3);

			// turn the hue the short way round towards the pointer's angle
			const hueGoal = hovering ? Math.atan2(sim.aimY, sim.aimX) * o.hueShift : sim.hue;
			const turn = hueGoal - sim.hue;
			sim.hue += Math.atan2(Math.sin(turn), Math.cos(turn)) * ease(0.25);
			sim.hover += ((hovering ? 1 : 0) - sim.hover) * ease(0.2);
			sim.intro = Math.max(0, sim.intro - dt / INTRO_SECONDS);

			for (let i = ripples.length - 1; i >= 0; i--)
				if ((ripples[i].age += dt) >= RIPPLE_SECONDS) ripples.splice(i, 1);
		}

		function draw() {
			const o = settings;
			const { width, height } = gl.canvas;
			const dpr = width / Math.max(1, container.clientWidth);

			const key = o.palette.join();
			if (key !== colorKey) {
				colorKey = key;
				uniforms.uColors.value = o.palette.map(rgb);
			}
			const recent = ripples.slice(-MAX_RIPPLES);
			uniforms.uRipples.value = Array.from({ length: MAX_RIPPLES }, (_, i) =>
				recent[i] ? [recent[i].x * dpr, recent[i].y * dpr, recent[i].age, 1] : [0, 0, 0, 0]
			);

			uniforms.uSize.value = [width, height];
			uniforms.uCell.value = [o.cell * 0.62 * dpr, o.cell * dpr];
			uniforms.uPlaneHeight.value = 0.5 * o.textScale;
			uniforms.uTilt.value = [sim.tiltX, sim.tiltY];
			uniforms.uTime.value = sim.time;
			uniforms.uWaves.value = o.waves;
			uniforms.uWaveSpeed.value = o.waveSpeed;
			uniforms.uChroma.value = o.chroma;
			uniforms.uBlocks.value = o.blocks;
			uniforms.uHue.value = sim.hue;
			uniforms.uPointer.value = [sim.x * dpr, sim.y * dpr];
			uniforms.uHover.value = sim.hover;
			uniforms.uScramble.value = o.scramble;
			uniforms.uIntro.value = sim.intro;
			uniforms.uLight.value = theme === 'light' ? 1 : 0;
			uniforms.uReady.value = ready ? 1 : 0;
			renderer.render({ scene: mesh });
		}

		function tick(now: number) {
			frame = 0;
			if (!alive) return;
			const dt = clamp((now - last) / 1000, 0.001, 0.05);
			last = now;
			step(dt);
			draw();
			if (visible) frame = requestAnimationFrame(tick);
		}

		function wake() {
			if (frame || !alive || !visible) return;
			last = performance.now();
			frame = requestAnimationFrame(tick);
		}

		const resize = () => {
			renderer.dpr = Math.min(devicePixelRatio || 1, 2);
			renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
			// resizing clears the canvas, so draw again before it is shown
			draw();
		};

		const locate = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			sim.x = event.clientX - rect.left;
			sim.y = event.clientY - rect.top;
			sim.aimX = clamp((sim.x / Math.max(1, rect.width)) * 2 - 1, -1, 1);
			sim.aimY = clamp((sim.y / Math.max(1, rect.height)) * 2 - 1, -1, 1);
		};
		const onMove = (event: PointerEvent) => {
			locate(event);
			sim.inside = true;
		};
		const onLeave = () => (sim.inside = false);
		const onDown = (event: PointerEvent) => {
			if (!interactive || !clickRipple) return;
			locate(event);
			ripples.push({ x: sim.x, y: sim.y, age: 0 });
		};
		const onLost = (event: Event) => {
			event.preventDefault();
			alive = false;
			cancelAnimationFrame(frame);
			failed = true;
		};

		const sizing = new ResizeObserver(resize);
		sizing.observe(container);
		const visibility = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) wake();
		});
		visibility.observe(container);
		container.addEventListener('pointermove', onMove);
		container.addEventListener('pointerdown', onDown);
		container.addEventListener('pointerleave', onLeave);
		canvas.addEventListener('webglcontextlost', onLost);
		wake();

		return () => {
			alive = false;
			paint = undefined;
			cancelAnimationFrame(frame);
			sizing.disconnect();
			visibility.disconnect();
			container.removeEventListener('pointermove', onMove);
			container.removeEventListener('pointerdown', onDown);
			container.removeEventListener('pointerleave', onLeave);
			canvas.removeEventListener('webglcontextlost', onLost);
			for (const texture of [textTexture, glyphTexture]) gl.deleteTexture(texture.texture);
			geometry.remove();
			program.remove();
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			canvas.remove();
		};
	});

	// redraw the textures when the text, the font or the characters change, and once more when the font has loaded
	$effect(() => {
		const args = [text, fontFamily, fontWeight, textColor, glyphs] as const;
		let stale = false;
		const run = () => stale || paint?.(...args);
		run();
		const fonts = document.fonts;
		Promise.all([
			fonts?.load(`${fontWeight} ${TEXT_HEIGHT}px ${fontFamily}`, text || 'A'),
			fonts?.load(`500 ${GLYPH_HEIGHT}px ${fontFamily}`, glyphs.join(''))
		])
			.catch(() => undefined)
			.then(run);
		fonts?.addEventListener('loadingdone', run);
		return () => {
			stale = true;
			fonts?.removeEventListener('loadingdone', run);
		};
	});
</script>

<div bind:this={container} class={['ascii-text', className]} {style} role="img" aria-label={text}>
	{#if failed}
		<div
			class="fallback"
			style:font-family={fontFamily}
			style:font-weight={fontWeight}
			style:font-size="{8 * textScale}vw"
			style:color={textColor}
		>
			{text}
		</div>
	{/if}
</div>

<style>
	.ascii-text {
		position: absolute;
		inset: 0;
		touch-action: pan-y;
	}
	.ascii-text :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
	}
	.fallback {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
	}
</style>
