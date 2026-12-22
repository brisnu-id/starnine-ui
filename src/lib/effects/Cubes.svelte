<script module lang="ts">
	export type CubesEdgeStyle = 'solid' | 'dashed' | 'dotted' | 'none';

	type Quaternion = [number, number, number, number];

	const vertexShader = /* glsl */ `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
in vec2 aUv;
in vec2 aCenter;
in vec4 aRotation;
in vec2 aState; // x: ripple flash, y: intro growth
uniform mat4 uProjection;
uniform float uSize;
out vec3 vNormal;
out vec2 vUv;
out float vFlash;

vec3 turn(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void main() {
  vNormal = turn(aRotation, aNormal);
  vUv = aUv;
  vFlash = aState.x;
  vec3 local = turn(aRotation, aPosition * uSize * aState.y);
  gl_Position = uProjection * vec4(vec3(aCenter, 0.0) + local, 1.0);
}`;

	const fragmentShader = /* glsl */ `#version 300 es
precision highp float;
in vec3 vNormal;
in vec2 vUv;
in float vFlash;
uniform vec3 uFace;
uniform vec3 uEdge;
uniform vec3 uRipple;
uniform vec3 uLight;
uniform float uShading;
uniform float uEdgeWidth;
uniform float uStyle;
uniform float uMarks;
uniform float uOpacity;
out vec4 outColor;

void main() {
  // distance to the face border in screen pixels, for a constant-width outline
  vec2 span = max(fwidth(vUv), vec2(0.00001));
  vec2 border = min(vUv, 1.0 - vUv) / span;
  bool vertical = border.x < border.y;
  float edge = min(border.x, border.y);
  float halfWidth = uEdgeWidth * 0.5;
  float cover = 1.0 - smoothstep(halfWidth - 0.5, halfWidth + 0.5, edge);
  float along = (vertical ? vUv.y : vUv.x) * uMarks;
  float pixel = max(vertical ? span.y : span.x, 0.00001) * uMarks;
  float offset = abs(fract(along + 0.5) - 0.5);
  if (uStyle > 2.5) {
    cover = 0.0;
  } else if (uStyle > 1.5) {
    float dot = length(vec2(offset / pixel, edge));
    float radius = max(uEdgeWidth * 0.9, 1.0);
    cover = 1.0 - smoothstep(radius - 0.75, radius + 0.75, dot);
  } else if (uStyle > 0.5) {
    cover *= 1.0 - smoothstep(0.25 - pixel, 0.25 + pixel, offset);
  }
  vec3 normal = normalize(vNormal);
  // outlines fade out on faces turned edge-on
  cover *= smoothstep(0.06, 0.28, abs(normal.z));
  float side = clamp(1.0 - normal.z, 0.0, 1.0);
  float toward = clamp(0.6 + 0.6 * dot(normalize(normal.xy + vec2(0.00001)), normalize(uLight.xy)), 0.0, 1.0);
  vec3 face = mix(uFace, uEdge, side * mix(0.12, 0.42, toward) * uShading);
  face = mix(face, uRipple, vFlash * 0.22);
  vec3 color = mix(face, mix(uEdge, uRipple, vFlash), cover);
  float alpha = mix(uOpacity, 1.0, cover);
  outColor = vec4(color * alpha, alpha);
}`;

	const ATTRIBUTES = ['aPosition', 'aNormal', 'aUv', 'aCenter', 'aRotation', 'aState'];
	const STYLES: Record<CubesEdgeStyle, number> = { solid: 0, dashed: 1, dotted: 2, none: 3 };
	const INTRO_SECONDS = 1.1;
	const LIGHT = (() => {
		const light = [-0.42, 0.55, 0.72];
		const length = Math.hypot(...light);
		return light.map((value) => value / length);
	})();

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	/** A unit cube: per vertex position, normal and face uv, plus the triangle indices. */
	function cubeMesh() {
		// each face: its normal, then the axes that u and v run along
		const faces = [
			[0, 0, 1, 1, 0, 0, 0, 1, 0],
			[0, 0, -1, -1, 0, 0, 0, 1, 0],
			[1, 0, 0, 0, 0, -1, 0, 1, 0],
			[-1, 0, 0, 0, 0, 1, 0, 1, 0],
			[0, 1, 0, 1, 0, 0, 0, 0, -1],
			[0, -1, 0, 1, 0, 0, 0, 0, 1]
		];
		const vertices: number[] = [];
		const indices: number[] = [];
		faces.forEach(([nx, ny, nz, ux, uy, uz, vx, vy, vz], face) => {
			for (const [u, v] of [
				[0, 0],
				[1, 0],
				[1, 1],
				[0, 1]
			]) {
				const [a, b] = [u - 0.5, v - 0.5];
				vertices.push(nx / 2 + a * ux + b * vx, ny / 2 + a * uy + b * vy, nz / 2 + a * uz + b * vz);
				vertices.push(nx, ny, nz, u, v);
			}
			const base = face * 4;
			indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
		});
		return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
	}

	function createProgram(gl: WebGL2RenderingContext) {
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, vertexShader],
			[gl.FRAGMENT_SHADER, fragmentShader]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		ATTRIBUTES.forEach((name, index) => gl.bindAttribLocation(program, index, name));
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const name = gl.getActiveUniform(program, i)?.name;
			if (name) uniforms[name] = gl.getUniformLocation(program, name);
		}
		return { program, uniforms };
	}

	/** Writes the rotation by angle |(rx, ry)| around the axis (rx, ry, 0) into out. */
	function axisAngle(rx: number, ry: number, out: Quaternion) {
		const angle = Math.hypot(rx, ry);
		const s = angle < 0.000001 ? 0 : Math.sin(angle / 2) / angle;
		[out[0], out[1], out[2], out[3]] = [rx * s, ry * s, 0, Math.cos(angle / 2)];
	}

	function multiply([ax, ay, az, aw]: Quaternion, [bx, by, bz, bw]: Quaternion, out: Float32Array, at: number) {
		out[at] = aw * bx + ax * bw + ay * bz - az * by;
		out[at + 1] = aw * by - ax * bz + ay * bw + az * bx;
		out[at + 2] = aw * bz + ax * by - ay * bx + az * bw;
		out[at + 3] = aw * bw - ax * bx - ay * by - az * bz;
	}

	/** Orthographic at perspective 0, otherwise a camera whose field of view widens with it. */
	function projection(width: number, height: number, scale: number, perspective: number) {
		const halfW = width / 2 / scale;
		const halfH = height / 2 / scale;
		const depth = Math.max(halfW, halfH) * 4 + 4;
		if (perspective <= 0.001)
			return new Float32Array([1 / halfW, 0, 0, 0, 0, 1 / halfH, 0, 0, 0, 0, -1 / depth, 0, 0, 0, 0, 1]);
		const fov = ((8 + perspective * 52) * Math.PI) / 180;
		const f = 1 / Math.tan(fov / 2);
		const distance = halfH * f;
		const near = Math.max(0.1, distance - depth);
		const far = distance + depth;
		const z = (far + near) / (near - far);
		return new Float32Array([
			(f * halfH) / halfW, 0, 0, 0,
			0, f, 0, 0,
			0, 0, z, -1,
			0, 0, (2 * far * near) / (near - far) - z * distance, distance
		]);
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Cubes per row and column, 1 to 40. */
		gridSize?: number;
		/** Space between cubes, as a share of a cell, 0 to 0.9. */
		gap?: number;
		faceColor?: string;
		edgeColor?: string;
		/** Outline width, in px. */
		edgeWidth?: number;
		edgeStyle?: CubesEdgeStyle;
		/** Opacity of the faces, 0 to 1; 0 leaves a wireframe. */
		faceOpacity?: number;
		/** How much the sides darken toward the edge colour. */
		shading?: number;
		/** Strongest tilt toward the pointer, in degrees. */
		maxAngle?: number;
		/** Reach of the pointer, in cells. */
		radius?: number;
		/** Spring speed; higher is snappier. */
		speed?: number;
		/** Overshoot of the spring, 0 to 1. */
		bounce?: number;
		/** How much a fast sweep spins the cubes. */
		brush?: number;
		/** 0 is flat; up to 1 adds depth. */
		perspective?: number;
		/** Wander on their own while the pointer is away. */
		autoAnimate?: boolean;
		rippleOnClick?: boolean;
		rippleColor?: string;
		rippleSpeed?: number;
		/** Grow the cubes in from the centre on mount. */
		intro?: boolean;
		/** Freeze the animation. */
		paused?: boolean;
		/** Pixel ratio; the device ratio, capped at 2, when left out. */
		dpr?: number;
		class?: string;
	}

	let {
		gridSize = 10,
		gap = 0.18,
		faceColor = '#0a0a0a',
		edgeColor = '#ffffff',
		edgeWidth = 1,
		edgeStyle = 'solid',
		faceOpacity = 1,
		shading = 0.6,
		maxAngle = 45,
		radius = 3,
		speed = 1,
		bounce = 0.4,
		brush = 1,
		perspective = 0,
		autoAnimate = true,
		rippleOnClick = true,
		rippleColor = '#3dca8f',
		rippleSpeed = 1,
		intro = true,
		paused = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	const look = $derived({
		size: Math.round(clamp(gridSize, 1, 40)),
		gap: clamp(gap, 0, 0.9),
		faceColor,
		edgeColor,
		edgeWidth: Math.max(0, edgeWidth),
		edgeStyle,
		faceOpacity: clamp(faceOpacity, 0, 1),
		shading: Math.max(0, shading),
		maxAngle: (maxAngle * Math.PI) / 180,
		radius: Math.max(0.5, radius),
		speed: Math.max(0.05, speed),
		bounce: clamp(bounce, 0, 1),
		brush: Math.max(0, brush),
		perspective: clamp(perspective, 0, 1),
		autoAnimate,
		rippleOnClick,
		rippleColor,
		rippleSpeed: Math.max(0.05, rippleSpeed),
		paused,
		dpr
	});

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let refresh: (() => void) | undefined;

	// set up once; props are read live inside the loop
	$effect(() => untrack(start));

	function start() {
		const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: true });
		const shader = gl && createProgram(gl);
		if (!gl || !shader) return; // no WebGL2: leave the box empty

		const mesh = cubeMesh();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const meshBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
		// location, components, byte offset: position, normal, uv
		for (const [location, size, offset] of [
			[0, 3, 0],
			[1, 3, 12],
			[2, 2, 24]
		]) {
			gl.enableVertexAttribArray(location);
			gl.vertexAttribPointer(location, size, gl.FLOAT, false, 32, offset);
		}
		const indexBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
		// one record of 8 floats per cube: centre, rotation, state
		const instanceBuffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
		for (const [location, size, offset] of [
			[3, 2, 0],
			[4, 4, 8],
			[5, 2, 24]
		]) {
			gl.enableVertexAttribArray(location);
			gl.vertexAttribPointer(location, size, gl.FLOAT, false, 32, offset);
			gl.vertexAttribDivisor(location, 1);
		}

		const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const colors = new Map<string, number[]>();
		const rgb = (value: string) => {
			let color = colors.get(value);
			if (color) return color;
			color = [1, 1, 1];
			if (probe) {
				probe.fillStyle = '#ffffff';
				probe.fillStyle = value;
				probe.fillRect(0, 0, 1, 1);
				color = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((c) => c / 255);
			}
			colors.set(value, color);
			return color;
		};

		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const view = { width: 1, height: 1, ratio: 1, scale: 1 };
		const pointer = { x: 0, y: 0, inside: false, movedAt: -Infinity };
		const cursor = { x: 0, y: 0, vx: 0, vy: 0, weight: 0, primed: false };
		const rings: { x: number; y: number; born: number }[] = [];
		const tilt: Quaternion = [0, 0, 0, 1];
		let size = 0;
		let count = 0;
		let tiltX = new Float32Array(0);
		let tiltY = new Float32Array(0);
		let spinX = new Float32Array(0);
		let spinY = new Float32Array(0);
		let glow = new Float32Array(0);
		let delay = new Float32Array(0);
		let instances = new Float32Array(0);
		let clock = 0;
		let introClock = intro && !still ? 0 : Infinity;
		let raf = 0;
		let last = 0;
		let visible = true;
		let fittedSize = 0;
		let fittedDpr: number | undefined;

		const allocate = (next: number) => {
			if (size === next) return;
			size = next;
			count = next * next;
			[tiltX, tiltY, spinX, spinY, glow, delay] = Array.from(
				{ length: 6 },
				() => new Float32Array(count)
			);
			instances = new Float32Array(count * 8);
			const centre = (next - 1) / 2;
			for (let i = 0; i < count; i++)
				delay[i] = Math.hypot((i % next) - centre, Math.floor(i / next) - centre) / Math.max(1, next / 2);
		};

		const toWorld = (x: number, y: number) => [
			(x - view.width / 2) / view.scale,
			(view.height / 2 - y) / view.scale
		];

		const render = () => {
			const s = look;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			if (!count) return;
			const u = shader.uniforms;
			gl.useProgram(shader.program);
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, instances, gl.DYNAMIC_DRAW);
			gl.uniformMatrix4fv(u.uProjection, false, projection(view.width, view.height, view.scale, s.perspective));
			gl.uniform1f(u.uSize, 1 - s.gap);
			gl.uniform3fv(u.uFace, rgb(s.faceColor));
			gl.uniform3fv(u.uEdge, rgb(s.edgeColor));
			gl.uniform3fv(u.uRipple, rgb(s.rippleColor));
			gl.uniform3fv(u.uLight, LIGHT);
			gl.uniform1f(u.uShading, s.shading);
			gl.uniform1f(u.uEdgeWidth, s.edgeWidth * view.ratio);
			gl.uniform1f(u.uStyle, STYLES[s.edgeStyle] ?? 0);
			// whole dashes or dots per cube side
			const spacing = s.edgeStyle === 'dotted' ? Math.max(4, s.edgeWidth * 4) : Math.max(6, s.edgeWidth * 6);
			gl.uniform1f(u.uMarks, Math.max(1, Math.round(((1 - s.gap) * view.scale) / spacing)));
			gl.uniform1f(u.uOpacity, s.faceOpacity);

			gl.enable(gl.DEPTH_TEST);
			gl.enable(gl.CULL_FACE);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			const draw = () => gl.drawElementsInstanced(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0, count);
			if (s.faceOpacity >= 0.999) {
				gl.depthMask(true);
				gl.cullFace(gl.BACK);
				draw();
				return;
			}
			// see-through cubes: back faces first, without depth writes
			gl.depthMask(false);
			gl.cullFace(gl.FRONT);
			draw();
			gl.cullFace(gl.BACK);
			draw();
			gl.depthMask(true);
		};

		/** Advances the simulation; returns whether anything is still moving. */
		const step = (dt: number) => {
			const s = look;
			allocate(s.size);
			clock += dt;
			introClock += dt;

			const recent = pointer.inside && clock - pointer.movedAt <= 3;
			const live = s.autoAnimate && !still && !recent;
			let [goalX, goalY] = [cursor.x, cursor.y];
			if (recent) [goalX, goalY] = toWorld(pointer.x, pointer.y);
			else if (live) {
				const reach = size * 0.42;
				goalX = Math.sin(clock * 0.37) * reach * Math.cos(clock * 0.11);
				goalY = Math.sin(clock * 0.53 + 1.2) * reach;
			}
			const engaged = recent || live;
			if (!cursor.primed && engaged) {
				[cursor.x, cursor.y] = [goalX, goalY];
				cursor.primed = true;
			}
			const follow = 1 - Math.exp(-dt * 18);
			const [lastX, lastY] = [cursor.x, cursor.y];
			cursor.x += (goalX - cursor.x) * follow;
			cursor.y += (goalY - cursor.y) * follow;
			const blend = 1 - Math.exp(-dt * 10);
			const safeDt = Math.max(dt, 0.001);
			cursor.vx += ((cursor.x - lastX) / safeDt - cursor.vx) * blend;
			cursor.vy += ((cursor.y - lastY) / safeDt - cursor.vy) * blend;
			cursor.weight += ((engaged ? 1 : 0) - cursor.weight) * (1 - Math.exp(-dt * (engaged ? 6 : 2.5)));

			const stiffness = 160 * s.speed * s.speed;
			const damping = 2 * (1 - 0.82 * s.bounce) * Math.sqrt(stiffness);
			const travel = 8 * s.rippleSpeed;
			const fade = Math.exp(-dt * 3.2);
			for (let k = rings.length - 1; k >= 0; k--)
				if ((clock - rings[k].born) * travel > size * 1.5 + 2) rings.splice(k, 1);
			// a fast sweep spins the cubes across the direction of travel
			const pace = Math.hypot(cursor.vx, cursor.vy);
			const sweepX = pace > 0.0001 ? -cursor.vy / pace : 0;
			const sweepY = pace > 0.0001 ? cursor.vx / pace : 0;
			const sweep = still ? 0 : Math.min(pace, 40) * s.brush * 1.6;
			const centre = (size - 1) / 2;
			let moving = false;

			for (let i = 0; i < count; i++) {
				const cx = (i % size) - centre;
				const cy = centre - Math.floor(i / size);
				const dx = cx - cursor.x;
				const dy = cy - cursor.y;
				const distance = Math.hypot(dx, dy);
				const t = distance / s.radius;
				const falloff = t < 1 ? (1 - t * t) ** 2 * cursor.weight : 0;
				let [goalTiltX, goalTiltY] = [0, 0];
				if (falloff > 0 && distance > 0.0001) {
					// tilt the top face toward the pointer, as if it were lifted 0.8 cells above
					const angle = s.maxAngle * falloff * (distance / Math.hypot(distance, 0.8));
					[goalTiltX, goalTiltY] = [(dy / distance) * angle, (-dx / distance) * angle];
				}
				if (falloff > 0 && sweep > 0) {
					spinX[i] += sweepX * sweep * falloff * dt * 4;
					spinY[i] += sweepY * sweep * falloff * dt * 4;
				}
				glow[i] *= fade;
				for (const ring of rings) {
					const [ox, oy] = [cx - ring.x, cy - ring.y];
					const reach = Math.hypot(ox, oy);
					const front = (clock - ring.born) * travel;
					// kick each cube once, in the frame the wave front passes it
					if (reach > front || reach <= front - travel * dt || reach < 0.0001) continue;
					const strength = Math.exp(-reach / (size * 0.8));
					spinX[i] -= (oy / reach) * 13 * strength;
					spinY[i] += (ox / reach) * 13 * strength;
					glow[i] = Math.max(glow[i], strength);
				}
				if (still) {
					[tiltX[i], tiltY[i], spinX[i], spinY[i]] = [goalTiltX, goalTiltY, 0, 0];
				} else {
					spinX[i] += (stiffness * (goalTiltX - tiltX[i]) - damping * spinX[i]) * dt;
					spinY[i] += (stiffness * (goalTiltY - tiltY[i]) - damping * spinY[i]) * dt;
					tiltX[i] += spinX[i] * dt;
					tiltY[i] += spinY[i] * dt;
				}
				if (
					glow[i] > 0.01 ||
					Math.abs(goalTiltX - tiltX[i]) + Math.abs(goalTiltY - tiltY[i]) > 0.0005 ||
					Math.abs(spinX[i]) + Math.abs(spinY[i]) > 0.0005
				)
					moving = true;

				let grow = 1;
				let tumble = 0;
				if (introClock < INTRO_SECONDS + 0.6) {
					const local = clamp((introClock - delay[i] * 0.55) / INTRO_SECONDS, 0, 1);
					grow = 1 - (1 - local) ** 3;
					tumble = (1 - grow) * (Math.PI / 2);
					if (local < 1) moving = true;
				}

				axisAngle(tiltX[i], tiltY[i], tilt);
				const at = i * 8;
				instances[at] = cx;
				instances[at + 1] = cy;
				multiply(tilt, [Math.sin(tumble / 2), 0, 0, Math.cos(tumble / 2)], instances, at + 2);
				instances[at + 6] = glow[i];
				instances[at + 7] = grow;
			}
			return (
				moving ||
				live ||
				rings.length > 0 ||
				(engaged && pace > 0.01) ||
				Math.abs((engaged ? 1 : 0) - cursor.weight) > 0.002
			);
		};

		const frame = (now: number) => {
			raf = 0;
			if (!visible || document.hidden) return;
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
			last = now;
			const active = !look.paused && step(dt);
			render();
			if (active) raf = requestAnimationFrame(frame);
			else last = 0;
		};

		const wake = () => {
			if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
		};

		const resize = () => {
			const { size: next, dpr: ratio } = look;
			[fittedSize, fittedDpr] = [next, ratio];
			view.width = Math.max(1, container.clientWidth);
			view.height = Math.max(1, container.clientHeight);
			view.ratio = Math.min(ratio || devicePixelRatio || 1, 2);
			view.scale = Math.min(view.width, view.height) / (next + 0.9);
			canvas.width = Math.max(1, Math.round(view.width * view.ratio));
			canvas.height = Math.max(1, Math.round(view.height * view.ratio));
			allocate(next);
			step(0);
			render();
			wake();
		};

		refresh = () => {
			if (look.size !== fittedSize || look.dpr !== fittedDpr) return resize();
			if (!raf) {
				step(0);
				render();
			}
			wake();
		};

		const onMove = (event: PointerEvent) => {
			const rect = container.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.inside =
				pointer.x >= 0 && pointer.y >= 0 && pointer.x <= rect.width && pointer.y <= rect.height;
			if (pointer.inside) pointer.movedAt = clock;
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		const onDown = (event: PointerEvent) => {
			if (!look.rippleOnClick || still) return;
			const rect = container.getBoundingClientRect();
			const [x, y] = toWorld(event.clientX - rect.left, event.clientY - rect.top);
			rings.push({ x, y, born: clock });
			if (rings.length > 6) rings.shift();
			wake();
		};
		const onVisibility = () => {
			last = 0;
			wake();
		};

		const resizer = new ResizeObserver(resize);
		resizer.observe(container);
		const viewer = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) onVisibility();
		});
		viewer.observe(container);
		addEventListener('pointermove', onMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		container.addEventListener('pointerdown', onDown);
		document.addEventListener('visibilitychange', onVisibility);
		resize();

		return () => {
			cancelAnimationFrame(raf);
			refresh = undefined;
			resizer.disconnect();
			viewer.disconnect();
			removeEventListener('pointermove', onMove);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			container.removeEventListener('pointerdown', onDown);
			document.removeEventListener('visibilitychange', onVisibility);
			gl.deleteBuffer(meshBuffer);
			gl.deleteBuffer(indexBuffer);
			gl.deleteBuffer(instanceBuffer);
			gl.deleteVertexArray(vao);
			gl.deleteProgram(shader.program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	}

	// redraw once when a prop changes while the loop sleeps
	$effect(() => {
		void look;
		refresh?.();
	});
</script>

<div bind:this={container} class={['cubes', className]} {...rest}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
	.cubes {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		touch-action: pan-y;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
