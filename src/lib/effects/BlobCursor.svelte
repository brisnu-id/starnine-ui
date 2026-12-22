<script module lang="ts">
	import * as THREE from 'three';
	import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

	export type BlobCursorMaterial = 'chrome' | 'jelly' | 'pearl' | 'ink';
	export type BlobCursorBlend =
		'normal' | 'difference' | 'exclusion' | 'multiply' | 'screen' | 'overlay';

	/** A point mass on a spring. */
	type Body = { x: number; y: number; vx: number; vy: number; size: number };

	/** A droplet thrown off the blob. `share` is the part of the blob's mass it carries. */
	type Drop = {
		x: number;
		y: number;
		vx: number;
		vy: number;
		/** Velocity the drag settles towards. */
		cx: number;
		cy: number;
		r: number;
		share: number;
		age: number;
		life: number;
		drag: number;
		/** Has left the blob and is drawn as a separate sphere. */
		free: boolean;
		/** 0 to 1 while being soaked back in, -1 otherwise. */
		sink: number;
	};

	/** One capsule of the blob: ends (x1 y1 x2 y2), radii at both ends and the smoothing radius. */
	type Part = [number, number, number, number, number, number, number];

	/** Metaballs in the head, each chasing the pointer on its own spring. */
	const BEADS = 8;
	const BEAD_RADIUS = 0.7;
	const BEAD_BLEND = 0.6;
	const MAX_TRAIL = 16;
	const MAX_DROPS = 96;
	/** Capsules the shader can union at once. */
	const MAX_PARTS = 48;
	/** Seconds a splash droplet may live. */
	const SPLASH_LIFE = 30;
	const MATERIALS: BlobCursorMaterial[] = ['chrome', 'jelly', 'pearl', 'ink'];
	const BLENDS: BlobCursorBlend[] = [
		'normal',
		'difference',
		'exclusion',
		'multiply',
		'screen',
		'overlay'
	];
	/** The blob swells over these. */
	const INTERACTIVE =
		'a, button, input, select, textarea, label, summary, [role="button"], [data-blob-grow]';

	// The blob is a flat quad whose fragment shader ray-marches a smooth union of capsules to get
	// a depth and a normal, so the stock three.js materials light it like a real 3D surface.
	// `FIELD` is the shared distance function, `SURFACE` finds the surface point on the quad.
	const FIELD = /* glsl */ `
#define MAX_CAPSULES ${MAX_PARTS}
uniform vec4 capsuleEnds[MAX_CAPSULES];
uniform vec4 capsuleSize[MAX_CAPSULES];
uniform int capsuleCount;
uniform int headEnd;
uniform int tailEnd;
uniform float tailJoin;
uniform float heightScale;
uniform float maxHeight;
uniform float refRadius;
uniform vec2 clipDepth;
varying vec2 vSurfacePoint;

vec4 partField(vec2 p, int i, float z) {
	vec4 seg = capsuleEnds[i];
	vec2 r = capsuleSize[i].xy;
	vec2 axis = seg.zw - seg.xy;
	float len = length(axis);
	if (len <= abs(r.x - r.y) + 0.001) {
		vec2 d = p - (r.x >= r.y ? seg.xy : seg.zw);
		float dist = max(sqrt(dot(d, d) + z * z), 0.0001);
		return vec4(dist - max(r.x, r.y), vec3(d, z) / dist);
	}
	vec2 dir = axis / len;
	vec2 rel = p - seg.xy;
	float u = dot(rel, dir);
	vec2 side = rel - dir * u;
	float w = sqrt(dot(side, side) + z * z);
	float b = (r.x - r.y) / len;
	float a = sqrt(1.0 - b * b);
	float along = a * u - b * w;
	vec3 f = vec3(a * w + b * u - r.x, a, b);
	if (along < 0.0) {
		float d = max(sqrt(w * w + u * u), 0.0001);
		f = vec3(d - r.x, w / d, u / d);
	} else if (along > a * len) {
		float d = max(sqrt(w * w + (u - len) * (u - len)), 0.0001);
		f = vec3(d - r.y, w / d, (u - len) / d);
	}
	return vec4(f.x, vec3(dir * f.z, 0.0) + vec3(side, z) / max(w, 0.0001) * f.y);
}

vec4 smoothUnion(vec4 a, vec4 b, float k) {
	float h = k > 0.0 ? max(k - abs(a.x - b.x), 0.0) / k : 0.0;
	float weight = b.x < a.x ? 1.0 - 0.5 * h * h : 0.5 * h * h;
	return vec4(min(a.x, b.x) - h * h * h * k / 6.0, mix(a.yzw, b.yzw, weight));
}

vec4 surfaceField(vec2 p, float z) {
	vec4 body = partField(p, 0, z);
	for (int i = 1; i < MAX_CAPSULES; i++) {
		if (i >= headEnd) break;
		body = smoothUnion(body, partField(p, i, z), capsuleSize[i].z);
	}
	if (tailEnd > headEnd) {
		vec4 tube = partField(p, headEnd, z);
		for (int i = headEnd + 1; i < MAX_CAPSULES; i++) {
			if (i >= tailEnd) break;
			tube = smoothUnion(tube, partField(p, i, z), capsuleSize[i].z);
		}
		body = smoothUnion(body, tube, tailJoin);
	}
	for (int i = tailEnd; i < MAX_CAPSULES; i++) {
		if (i >= capsuleCount) break;
		body = smoothUnion(body, partField(p, i, z), capsuleSize[i].z);
	}
	return body;
}
`;

	const SURFACE = /* glsl */ `
	vec4 flatField = surfaceField(vSurfacePoint, 0.0);
	float coverage = clamp(0.5 - flatField.x / max(fwidth(flatField.x), 0.0001), 0.0, 1.0);
	if (coverage <= 0.0) discard;
	float zLow = 0.0;
	float zHigh = maxHeight;
	float zHit = min(sqrt(max(-flatField.x, 0.0) * max(2.0 * refRadius + flatField.x, 0.0)), maxHeight);
	for (int k = 0; k < 8; k++) {
		vec4 zProbe = surfaceField(vSurfacePoint, zHit);
		if (zProbe.x > 0.0) zHigh = zHit;
		else zLow = zHit;
		float zNext = zHit - zProbe.x / max(zProbe.w, 0.0001);
		zHit = zNext > zLow && zNext < zHigh ? zNext : 0.5 * (zLow + zHigh);
	}
	vec4 atHit = surfaceField(vSurfacePoint, zHit);
	vec3 hitNormal = normalize(vec3(atHit.yz, atHit.w / heightScale));
	gl_FragDepth = clipDepth.x - clipDepth.y * zHit * heightScale;
`;

	const SURFACE_NORMAL = /* glsl */ `
	float faceDirection = 1.0;
	vec3 normal = normalize((viewMatrix * vec4(hitNormal, 0.0)).xyz);
	vec3 nonPerturbedNormal = normal;
`;

	/** Patches a stock three.js material so it shades the blob's surface instead of the flat quad. */
	const sculpt = (
		shader: THREE.WebGLProgramParametersWithUniforms,
		uniforms: Record<string, THREE.IUniform>,
		body: string
	) => {
		Object.assign(shader.uniforms, uniforms);
		shader.vertexShader = shader.vertexShader
			.replace('void main() {', 'varying vec2 vSurfacePoint;\nvoid main() {')
			.replace(
				'#include <project_vertex>',
				'#include <project_vertex>\n\tvSurfacePoint = (modelMatrix * vec4(transformed, 1.0)).xy;'
			);
		shader.fragmentShader = shader.fragmentShader
			.replace('void main() {', `${FIELD}\nvoid main() {\n${body}`)
			.replace(
				'vec4 diffuseColor = vec4( diffuse, opacity );',
				'vec4 diffuseColor = vec4( diffuse, opacity * coverage );'
			)
			.replace('#include <normal_fragment_begin>', SURFACE_NORMAL);
	};

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const mix = (a: number, b: number, t: number) => a + (b - a) * t;
	const smooth = (t: number) => t * t * (3 - 2 * t);
	const newBody = (): Body => ({ x: 0, y: 0, vx: 0, vy: 0, size: 0 });
</script>

<script lang="ts">
	interface Props {
		/** Chrome is liquid metal, jelly a glossy gel, pearl an iridescent shell, ink a flat goo. */
		material?: BlobCursorMaterial;
		/** Tints the reflections on chrome and pearl, fills jelly and ink. */
		color?: string;
		/** Diameter of the main blob, in px. */
		size?: number;
		/** 0 is a round bead, 1 a restless, shapeshifting puddle. */
		morph?: number;
		/** How fast the shape keeps changing; 0 freezes it. */
		morphSpeed?: number;
		/** 0 is a flat puddle, 1 a full round bead. */
		depth?: number;
		/** Links in the liquid tail, 0 to 16. */
		trail?: number;
		/** How lazily the blob follows the pointer, 0 is tight and 1 floaty. */
		lag?: number;
		/** How syrupy the liquid is where tail and droplets meet the blob. */
		goo?: number;
		/** How far the blob pulls into a teardrop as it moves. */
		stretch?: number;
		/** How bouncy it is when it stops, turns or gets clicked. */
		wobble?: number;
		/** Droplets flung off the tail on fast moves. */
		drip?: number;
		/** Clicking bursts droplets out of the blob; it grows back afterwards. */
		splash?: boolean;
		/** Droplets per click, 1 to 32. */
		splashCount?: number;
		splashSpeed?: number;
		/** Droplet size relative to the blob; bigger ones take more of it along. */
		splashSize?: number;
		/** 0 flies droplets straight, 1 pulls them into a heavy arc. */
		splashGravity?: number;
		/** How quickly the blob grows back after a splash. */
		regrow?: number;
		/** Strength of highlights and reflections. */
		shine?: number;
		/** Soft shadow under the blob. */
		shadow?: boolean;
		/** How the blob mixes with the page under it. */
		blend?: BlobCursorBlend;
		/** Hide the system cursor over the parent element, so the blob is the cursor. */
		hideCursor?: boolean;
		class?: string;
		style?: string;
	}

	let {
		material = 'chrome',
		color = '#19b378',
		size = 140,
		morph = 0,
		morphSpeed = 0.4,
		depth = 1,
		trail = 16,
		lag = 0.55,
		goo = 1,
		stretch = 0.6,
		wobble = 1,
		drip = 0,
		splash = true,
		splashCount = 6,
		splashSpeed = 0.5,
		splashSize = 0.5,
		splashGravity = 0,
		regrow = 0.5,
		shine = 1,
		shadow = false,
		blend = 'normal',
		hideCursor = true,
		class: className,
		style
	}: Props = $props();

	let root: HTMLDivElement;
	/** Pushes the current settings into the scene; set while the scene exists. */
	let sync: (() => void) | undefined;

	// out-of-range values are clamped rather than rejected
	const settings = $derived({
		material: MATERIALS.includes(material) ? material : 'chrome',
		color,
		size: clamp(size, 12, 400),
		morph: clamp(morph, 0, 1),
		morphSpeed: clamp(morphSpeed, 0, 1),
		depth: clamp(depth, 0, 1),
		trail: clamp(Math.round(trail), 0, MAX_TRAIL),
		lag: clamp(lag, 0, 1),
		goo: clamp(goo, 0, 1),
		stretch: clamp(stretch, 0, 1),
		wobble: clamp(wobble, 0, 1),
		drip: clamp(drip, 0, 1),
		splash,
		splashCount: clamp(Math.round(splashCount), 1, 32),
		splashSpeed: clamp(splashSpeed, 0, 1),
		splashSize: clamp(splashSize, 0, 1),
		splashGravity: clamp(splashGravity, 0, 1),
		regrow: clamp(regrow, 0, 1),
		shine: clamp(shine, 0, 1),
		shadow,
		blend: BLENDS.includes(blend) ? blend : 'normal',
		hideCursor
	});

	$effect(() => {
		let renderer: THREE.WebGLRenderer;
		try {
			renderer = new THREE.WebGLRenderer({
				alpha: true,
				antialias: true,
				premultipliedAlpha: true
			});
		} catch {
			return; // no WebGL: leave the box empty
		}
		renderer.setClearColor(0x000000, 0);
		renderer.outputColorSpace = THREE.SRGBColorSpace;
		renderer.toneMapping = THREE.ACESFilmicToneMapping;
		renderer.shadowMap.enabled = true;
		renderer.shadowMap.type = THREE.VSMShadowMap;
		const canvas = renderer.domElement;
		canvas.setAttribute('aria-hidden', 'true');
		root.append(canvas);

		const scene = new THREE.Scene();
		const room = new RoomEnvironment();
		const pmrem = new THREE.PMREMGenerator(renderer);
		const environment = pmrem.fromScene(room, 0.03);
		pmrem.dispose();
		room.dispose();
		scene.environment = environment.texture;
		scene.environmentRotation.set(-0.9, 0.35, 0);

		const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
		camera.position.set(0, 0, 2000);

		const key = new THREE.DirectionalLight(0xffffff, 1.4);
		key.castShadow = true;
		key.shadow.mapSize.set(2048, 2048);
		key.shadow.radius = 14;
		key.shadow.blurSamples = 20;
		key.shadow.bias = -0.0004;
		scene.add(key, key.target);

		// uniforms the patched shaders read to rebuild the blob's distance field
		const field = {
			capsuleEnds: { value: new Float32Array(MAX_PARTS * 4) },
			capsuleSize: { value: new Float32Array(MAX_PARTS * 4) },
			capsuleCount: { value: 0 },
			headEnd: { value: 0 },
			tailEnd: { value: 0 },
			tailJoin: { value: 0 },
			heightScale: { value: 1 },
			maxHeight: { value: 1 },
			refRadius: { value: 1 },
			clipDepth: {
				value: new THREE.Vector2(
					(camera.position.z - camera.near) / (camera.far - camera.near),
					1 / (camera.far - camera.near)
				)
			}
		};
		const coat = (shader: THREE.WebGLProgramParametersWithUniforms) =>
			sculpt(shader, field, SURFACE);
		const blobPhysical = new THREE.MeshPhysicalMaterial({ transparent: true });
		const blobFlat = new THREE.MeshBasicMaterial({ transparent: true });
		blobPhysical.onBeforeCompile = coat;
		blobFlat.onBeforeCompile = coat;
		const casting = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
		casting.onBeforeCompile = (shader) =>
			sculpt(shader, field, 'if (surfaceField(vSurfacePoint, 0.0).x > 0.0) discard;');
		const sprayPhysical = new THREE.MeshPhysicalMaterial();
		const sprayFlat = new THREE.MeshBasicMaterial();
		const blob = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(
			new THREE.PlaneGeometry(1, 1),
			blobPhysical
		);
		blob.castShadow = true;
		blob.frustumCulled = false;
		blob.customDepthMaterial = casting;
		scene.add(blob);

		const ground = new THREE.Mesh(
			new THREE.PlaneGeometry(1, 1),
			new THREE.ShadowMaterial({ opacity: 0.22 })
		);
		ground.receiveShadow = true;
		scene.add(ground);

		// loose droplets are plain instanced spheres
		const sphere = new THREE.SphereGeometry(1, 32, 24);
		const spray = new THREE.InstancedMesh<THREE.SphereGeometry, THREE.Material>(
			sphere,
			sprayPhysical,
			MAX_DROPS
		);
		spray.castShadow = true;
		spray.frustumCulled = false;
		spray.count = 0;
		scene.add(spray);
		const placement = new THREE.Matrix4();
		const spin = new THREE.Quaternion();
		const stretchAxis = new THREE.Vector3();
		const xAxis = new THREE.Vector3(1, 0, 0);
		const spot = new THREE.Vector3();
		const extent = new THREE.Vector3();

		// With reduced motion the blob follows tightly and neither splashes, morphs nor drips.
		const still = matchMedia('(prefers-reduced-motion: reduce)');
		const view = { width: 1, height: 1 };
		const pointer = { x: 0, y: 0, inside: false, down: false, hover: false, seen: false };
		/** Follows the pointer; everything else follows it. */
		const lead = newBody();
		const beads = Array.from({ length: BEADS }, (_, i) => ({
			...newBody(),
			spread: i / (BEADS - 1),
			angle: (i / BEADS) * Math.PI * 2,
			/** Current bend of the outline at this bead, from the morph. */
			shape: 0,
			/** Rest offset from the lead. */
			tx: 0,
			ty: 0,
			grow: 1
		}));
		const links = Array.from({ length: MAX_TRAIL }, newBody);
		const drops: Drop[] = [];
		const swell = { value: 0, velocity: 0 };
		/** Share of the blob's liquid still in it; splashes and drips take some, it regrows after `wait`. */
		const mass = { value: 1, wait: 0 };
		const seeds = Array.from({ length: 4 }, () => Math.random() * Math.PI * 2);
		let clock = Math.random() * 60;
		let dripping = 0;
		let frameId = 0;
		let last = 0;
		let alive = true;
		let restoreCursor: (() => void) | null = null;
		let quiet = 0;
		let resizeDue = false;

		const applyResize = () => {
			view.width = Math.max(1, root.clientWidth);
			view.height = Math.max(1, root.clientHeight);
			renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
			renderer.setSize(view.width, view.height, false);
			camera.left = -view.width / 2;
			camera.right = view.width / 2;
			camera.top = view.height / 2;
			camera.bottom = -view.height / 2;
			camera.updateProjectionMatrix();
			const reach = Math.max(view.width, view.height) * 0.75;
			const frustum = key.shadow.camera;
			frustum.left = -reach;
			frustum.right = reach;
			frustum.top = reach;
			frustum.bottom = -reach;
			frustum.near = 1;
			frustum.far = reach * 6;
			frustum.updateProjectionMatrix();
			ground.scale.set(view.width * 1.5, view.height * 1.5, 1);
		};

		sync = () => {
			const s = settings;
			const tint = new THREE.Color();
			try {
				tint.set(s.color);
			} catch {
				tint.set('#ffffff');
			}
			for (const physical of [blobPhysical, sprayPhysical]) {
				physical.color.copy(tint);
				physical.metalness = 0;
				physical.roughness = 0.2;
				physical.clearcoat = 0;
				physical.clearcoatRoughness = 0;
				physical.iridescence = 0;
				physical.envMapIntensity = 1;
				if (s.material === 'chrome') {
					physical.metalness = 1;
					physical.roughness = mix(0.3, 0.04, s.shine);
					physical.envMapIntensity = mix(0.9, 1.3, s.shine);
				} else if (s.material === 'jelly') {
					physical.roughness = mix(0.5, 0.18, s.shine);
					physical.clearcoat = 1;
					physical.clearcoatRoughness = mix(0.25, 0.02, s.shine);
					physical.envMapIntensity = mix(0.5, 0.9, s.shine);
				} else if (s.material === 'pearl') {
					physical.metalness = 0.35;
					physical.roughness = mix(0.4, 0.1, s.shine);
					physical.clearcoat = 1;
					physical.clearcoatRoughness = 0.05;
					physical.iridescence = 1;
					physical.iridescenceIOR = 1.75;
					physical.iridescenceThicknessMinimum = 240;
					physical.iridescenceThicknessMaximum = 820;
					physical.envMapIntensity = 1.15;
				}
				physical.needsUpdate = true;
			}
			// the shadow map is only used by the ground, so skip rendering it otherwise
			key.castShadow = s.shadow;
			blobFlat.color.copy(tint);
			sprayFlat.color.copy(tint);
			const ink = s.material === 'ink';
			blob.material = ink ? blobFlat : blobPhysical;
			spray.material = ink ? sprayFlat : sprayPhysical;
			const parent = root.parentElement;
			if (s.hideCursor && parent && !restoreCursor) {
				const previous = parent.style.cursor;
				parent.style.cursor = 'none';
				restoreCursor = () => {
					parent.style.cursor = previous;
				};
			} else if (!s.hideCursor && restoreCursor) {
				restoreCursor();
				restoreCursor = null;
			}
			start();
		};

		/** Puts every body on one spot, so the blob appears in place instead of flying in. */
		const place = (x: number, y: number) => {
			for (const part of [lead, ...beads, ...links]) {
				part.x = x;
				part.y = y;
				part.vx = 0;
				part.vy = 0;
			}
		};

		const locate = (event: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};

		const onMove = (event: PointerEvent) => {
			if (event.pointerType === 'touch' && !pointer.down) return;
			const at = locate(event);
			if (at.inside && (!pointer.inside || !pointer.seen) && swell.value < 0.05) place(at.x, at.y);
			pointer.x = at.x;
			pointer.y = at.y;
			pointer.inside = at.inside;
			pointer.seen = true;
			const target = event.target instanceof Element ? event.target : null;
			pointer.hover = at.inside && !!target?.closest(INTERACTIVE);
			start();
		};

		/** A click: the beads jolt and, with splash on, droplets fly out and take part of the mass. */
		const burst = () => {
			const s = settings;
			const radius = (s.size / 2) * Math.cbrt(mass.value);
			for (const bead of beads) {
				const angle = Math.random() * Math.PI * 2;
				const push = radius * mix(4, 9, Math.random()) * mix(0.6, 1.2, s.wobble);
				bead.vx += Math.cos(angle) * push;
				bead.vy += Math.sin(angle) * push;
			}
			if (!s.splash) return;
			const scale = mix(0.12, 0.42, s.splashSize);
			const speed = mix(320, 1600, s.splashSpeed);
			const offset = Math.random() * Math.PI * 2;
			const fresh: Drop[] = [];
			let lost = 0;
			for (let i = 0; i < s.splashCount; i++) {
				const angle =
					offset +
					(i / s.splashCount) * Math.PI * 2 +
					(Math.random() - 0.5) * (Math.PI / s.splashCount);
				const grain = Math.random();
				const pace = speed * mix(1.3, 0.75, grain) * mix(0.85, 1.15, Math.random());
				const r = (s.size / 2) * scale * mix(0.65, 1.3, grain);
				const vx = Math.cos(angle) * pace + lead.vx * 0.4;
				const vy = Math.sin(angle) * pace + lead.vy * 0.4;
				lost += Math.pow(r / (s.size / 2), 3);
				fresh.push({
					x: lead.x + Math.cos(angle) * radius * 0.35,
					y: lead.y + Math.sin(angle) * radius * 0.35,
					vx,
					vy,
					cx: vx * 0.45,
					cy: vy * 0.45,
					r,
					share: 0,
					age: 0,
					life: SPLASH_LIFE,
					drag: 0.6,
					free: false,
					sink: -1
				});
			}
			const before = mass.value;
			mass.value = Math.max(0.2, before - clamp(lost * 2.4, 0.25, 0.7));
			mass.wait = 0.28;
			for (const drop of fresh) {
				drop.share = ((before - mass.value) * Math.pow(drop.r / (s.size / 2), 3)) / lost;
				if (drops.length >= MAX_DROPS) drops.shift();
				drops.push(drop);
			}
		};

		const onDown = (event: PointerEvent) => {
			const at = locate(event);
			if (!at.inside) return;
			if (event.pointerType === 'touch' && swell.value < 0.05) place(at.x, at.y);
			pointer.x = at.x;
			pointer.y = at.y;
			pointer.inside = true;
			pointer.seen = true;
			pointer.down = true;
			swell.velocity -= 2;
			if (!still.matches) burst();
			start();
		};

		const onUp = (event: PointerEvent) => {
			if (!pointer.down) return;
			pointer.down = false;
			swell.velocity += 1.2;
			if (event.pointerType === 'touch') pointer.inside = false;
			start();
		};

		const onLeave = (event: PointerEvent) => {
			if (event.relatedTarget) return;
			pointer.inside = false;
			pointer.down = false;
			start();
		};

		const onBlur = () => {
			pointer.inside = false;
			pointer.down = false;
			start();
		};

		/** One spring step; `frameX/Y` is the velocity of the frame the body rides in. */
		const spring = (
			part: Body,
			tx: number,
			ty: number,
			stiffness: number,
			damping: number,
			h: number,
			frameX = 0,
			frameY = 0
		) => {
			part.vx += ((tx - part.x) * stiffness - (part.vx - frameX) * damping) * h;
			part.vy += ((ty - part.y) * stiffness - (part.vy - frameY) * damping) * h;
			part.x += part.vx * h;
			part.y += part.vy * h;
		};

		const step = (dt: number) => {
			const s = settings;
			const radius = s.size / 2;
			const calm = still.matches;
			// sub-steps of at most 1/240 s keep the stiff springs stable
			const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
			const h = dt / steps;
			const leadStiffness = calm ? 2400 : mix(1200, 160, s.lag);
			const beadStiffness = mix(900, 260, s.lag);
			const linkStiffness = mix(30000, 1500, s.stretch);
			const linkDamping = 2 * Math.sqrt(linkStiffness) * mix(0.95, 0.65, s.wobble);
			const bounce = mix(0.95, 0.4, s.wobble);
			const visible = pointer.inside && pointer.seen;
			const swellTarget = visible ? (pointer.down ? 0.86 : pointer.hover ? 1.3 : 1) : 0;

			// morph: a slow drift of two lobed deformations of the head
			if (!calm) clock += dt * 4 * Math.pow(s.morphSpeed, 1.5);
			const bend = s.morph * (0.6 + 0.4 * Math.sin(clock * 0.71 + seeds[0]));
			const bendAngle = clock * 0.23 + seeds[1];
			const fold = s.morph * 0.8 * (0.5 + 0.5 * Math.sin(clock * 0.53 + seeds[2]));
			const foldAngle = seeds[3] - clock * 0.17;
			let strain = 0;
			for (const bead of beads) {
				bead.shape =
					bend * Math.cos(2 * (bead.angle - bendAngle)) +
					fold * Math.cos(3 * (bead.angle - foldAngle));
				strain += (bead.shape * bead.shape) / BEADS;
			}
			const hold = 1 / (1 + 0.3 * strain);
			for (const bead of beads) {
				const out = radius * clamp(0.14 + 0.75 * bead.shape, 0, 0.8) * hold;
				bead.tx = Math.cos(bead.angle) * out;
				bead.ty = Math.sin(bead.angle) * out;
				bead.grow = (1 + 0.35 * bead.shape) * hold;
			}

			for (let i = 0; i < steps; i++) {
				spring(lead, pointer.x, pointer.y, leadStiffness, 2 * Math.sqrt(leadStiffness) * 0.9, h);
				for (const bead of beads) {
					const k = beadStiffness * mix(1.3, 0.7, bead.spread);
					spring(
						bead,
						lead.x + bead.tx,
						lead.y + bead.ty,
						k,
						2 * Math.sqrt(k) * bounce,
						h,
						lead.vx,
						lead.vy
					);
				}
				for (let c = 0; c < s.trail; c++) {
					const leader = c > 0 ? links[c - 1] : lead;
					spring(links[c], leader.x, leader.y, linkStiffness, linkDamping, h);
				}
				const fall = s.splashGravity * 2200;
				const inward = 1 - Math.exp(-18 * h);
				for (const drop of drops) {
					drop.age += h;
					if (drop.sink >= 0) {
						// being soaked back into the blob
						const sunk = Math.min(1, drop.sink + h / 0.14);
						mass.value = Math.min(1.35, mass.value + drop.share * (sunk - drop.sink));
						drop.sink = sunk;
						drop.x += (lead.x - drop.x) * inward;
						drop.y += (lead.y - drop.y) * inward;
						continue;
					}
					const ease = Math.exp(-drop.drag * h);
					drop.vx = drop.cx + (drop.vx - drop.cx) * ease;
					drop.vy = drop.cy + (drop.vy - drop.cy) * ease + fall * h;
					drop.x += drop.vx * h;
					drop.y += drop.vy * h;
				}
				swell.velocity +=
					((swellTarget - swell.value) * 300 -
						swell.velocity * 2 * Math.sqrt(300) * mix(0.8, 0.38, s.wobble)) *
					h;
				swell.value += swell.velocity * h;
				if (swell.value < 0) {
					swell.value = 0;
					swell.velocity = Math.max(0, swell.velocity);
				}
			}

			const reach = radius * Math.max(swell.value, 0) * Math.cbrt(mass.value);
			const touching = (drop: Drop, bodies: Body[]) =>
				bodies.some(
					(part) =>
						part.size > 0 && Math.hypot(drop.x - part.x, drop.y - part.y) < part.size + drop.r * 0.9
				);
			const tail = s.trail > 0 ? links[s.trail - 1] : beads[BEADS - 1];
			const rush = Math.hypot(lead.vx, lead.vy);
			if (visible && !calm) dripping += dt * s.drip * 26 * clamp((rush - 600) / 1800, 0, 1);
			while (dripping >= 1) {
				dripping -= 1;
				const r = radius * mix(0.07, 0.17, Math.random());
				if (Math.hypot(tail.x - lead.x, tail.y - lead.y) < reach + r * 2) continue;
				const share = Math.pow(r / radius, 3) * 2.4;
				mass.value = Math.max(0.2, mass.value - share);
				if (drops.length >= MAX_DROPS) drops.shift();
				drops.push({
					x: tail.x + (Math.random() - 0.5) * r,
					y: tail.y + (Math.random() - 0.5) * r,
					vx: tail.vx * 0.2,
					vy: tail.vy * 0.2,
					cx: 0,
					cy: 0,
					r,
					share,
					age: 0,
					life: mix(2.5, 4, Math.random()),
					drag: 9,
					free: true,
					sink: -1
				});
			}
			for (let i = drops.length - 1; i >= 0; i--) {
				const drop = drops[i];
				// a drip that lands on the blob is soaked back in
				if (
					drop.free &&
					drop.sink < 0 &&
					drop.age > 0.3 &&
					swell.value > 0.05 &&
					(touching(drop, beads) || touching(drop, links))
				) {
					drop.sink = 0;
					const kick = Math.min(0.5, drop.share * 4);
					for (const bead of beads) {
						bead.vx += (drop.vx - lead.vx) * kick;
						bead.vy += (drop.vy - lead.vy) * kick;
					}
				}
				const margin = drop.r * 3;
				const outside =
					drop.x < -margin ||
					drop.y < -margin ||
					drop.x > view.width + margin ||
					drop.y > view.height + margin;
				if (outside || drop.sink >= 1 || drop.age > drop.life) drops.splice(i, 1);
			}
			if (mass.wait > 0) mass.wait -= dt;
			else mass.value += (1 - mass.value) * (1 - Math.exp(-dt * mix(0.9, 6, s.regrow)));
		};

		/** Turns the simulation into shader uniforms and spray instances; reports what is visible. */
		const build = () => {
			const s = settings;
			const radius = (s.size / 2) * Math.max(swell.value, 0) * Math.cbrt(mass.value);
			const present = radius >= 0.5;
			const reachOut = radius * mix(0.3, 0.9, s.goo);
			const release = radius + reachOut;
			const lift = mix(0.3, 1, s.depth);
			const room = MAX_PARTS - BEADS - s.trail;
			const parts: Part[] = [];
			const merging: Part[] = [];
			spray.count = 0;
			for (const bead of beads) bead.size = 0;
			for (const link of links) link.size = 0;

			for (const drop of drops) {
				const gap = Math.hypot(drop.x - lead.x, drop.y - lead.y);
				const rise =
					drop.free || !present ? 1 : clamp((gap - radius * 0.55) / (radius * 0.6), 0, 1);
				const fade = Math.min(smooth(rise), drop.age / 0.06, (drop.life - drop.age) / 0.9);
				const r = drop.r * fade * (drop.sink < 0 ? 1 : Math.cbrt(1 - drop.sink));
				if (r < 0.6) continue;
				// droplets near the blob join its metaball union, the rest are separate spheres
				if (
					present &&
					merging.length < room &&
					(drop.sink >= 0 || (!drop.free && gap < release + r))
				) {
					const firm =
						drop.sink >= 0 ? 0 : clamp((gap - radius * 0.6) / (release + r - radius * 0.6), 0, 1);
					merging.push([
						drop.x,
						drop.y,
						drop.x,
						drop.y,
						r,
						r,
						Math.min(reachOut, r * 1.2) * (1 - smooth(firm))
					]);
					continue;
				}
				drop.free = true;
				if (spray.count >= MAX_DROPS) continue;
				const speed = Math.hypot(drop.vx, drop.vy);
				const settle = present ? clamp((gap - release - r) / (r * 2), 0, 1) : 1;
				const pull = 1 + Math.min(speed / 2600, 0.6) * s.stretch * settle;
				stretchAxis.set(drop.vx, -drop.vy, 0);
				if (speed > 1) spin.setFromUnitVectors(xAxis, stretchAxis.normalize());
				else spin.identity();
				spot.set(drop.x - view.width / 2, view.height / 2 - drop.y, 0);
				extent.set(r * pull, r / Math.sqrt(pull), (r / Math.sqrt(pull)) * lift);
				placement.compose(spot, spin, extent);
				spray.setMatrixAt(spray.count, placement);
				spray.count++;
			}
			spray.instanceMatrix.needsUpdate = true;

			const floor = -(s.size / 2) * 0.9 * lift;
			ground.position.set(0, 0, floor);
			key.target.position.set(0, 0, floor);
			key.position.set(-0.42, 0.5, 0.76).multiplyScalar(Math.max(view.width, view.height) * 2);
			if (!present) return { blob: false, spray: spray.count > 0 };

			for (const bead of beads) {
				const r = radius * BEAD_RADIUS * bead.grow;
				bead.size = r + radius * 0.3;
				parts.push([bead.x, bead.y, bead.x, bead.y, r, r, radius * BEAD_BLEND]);
			}
			// the tail: capsules spaced evenly along the polyline lead -> links, thinning towards the end
			const route = [lead, ...links.slice(0, s.trail)];
			const marks = [0];
			for (let c = 1; c < route.length; c++) {
				marks.push(
					marks[c - 1] + Math.hypot(route[c].x - route[c - 1].x, route[c].y - route[c - 1].y)
				);
			}
			const length = marks[marks.length - 1];
			const grown = clamp(length / radius, 0, 1);
			const base = radius * mix(0.6, 0.95, smooth(grown));
			const taper = mix(0.75, 1.6, clamp(length / (radius * 6), 0, 1));
			const thickness = (u: number) => mix(radius * 0.1, base, Math.pow(1 - u, taper));
			const sample = (distance: number) => {
				let c = 1;
				while (c < marks.length - 1 && marks[c] < distance) c++;
				const span = marks[c] - marks[c - 1];
				const t = span > 0 ? clamp((distance - marks[c - 1]) / span, 0, 1) : 0;
				return [mix(route[c - 1].x, route[c].x, t), mix(route[c - 1].y, route[c].y, t)];
			};
			for (let c = 0; c < s.trail; c++)
				links[c].size = thickness(length > 0 ? marks[c + 1] / length : 1);
			let previous = [lead.x, lead.y];
			for (let m = 1; m <= s.trail; m++) {
				const next = sample((length * m) / s.trail);
				parts.push([
					previous[0],
					previous[1],
					next[0],
					next[1],
					thickness((m - 1) / s.trail),
					thickness(m / s.trail),
					radius * 0.06
				]);
				previous = next;
			}
			parts.push(...merging);

			const seg = field.capsuleEnds.value;
			const info = field.capsuleSize.value;
			let minX = Infinity;
			let minY = Infinity;
			let maxX = -Infinity;
			let maxY = -Infinity;
			const join = radius * mix(0.2, 0.6, s.goo);
			let top = join;
			parts.forEach(([ax, ay, bx, by, r1, r2, k], i) => {
				// screen px (y down) to scene units (y up, centred)
				const x1 = ax - view.width / 2;
				const y1 = view.height / 2 - ay;
				const x2 = bx - view.width / 2;
				const y2 = view.height / 2 - by;
				const reach = Math.max(r1, r2) + k;
				seg.set([x1, y1, x2, y2], i * 4);
				info.set([r1, r2, k, 0], i * 4);
				minX = Math.min(minX, x1 - reach, x2 - reach);
				maxX = Math.max(maxX, x1 + reach, x2 + reach);
				minY = Math.min(minY, y1 - reach, y2 - reach);
				maxY = Math.max(maxY, y1 + reach, y2 + reach);
				top = Math.max(top, reach);
			});
			field.capsuleCount.value = parts.length;
			field.headEnd.value = BEADS;
			field.tailEnd.value = BEADS + s.trail;
			field.tailJoin.value = join;
			field.maxHeight.value = top;
			field.refRadius.value = radius;
			field.heightScale.value = lift;
			// the quad only covers the blob, so the shader runs on as few pixels as possible
			blob.position.set((minX + maxX) / 2, (minY + maxY) / 2, 0);
			blob.scale.set(maxX - minX + 4, maxY - minY + 4, 1);
			return { blob: true, spray: spray.count > 0 };
		};

		const tick = (now: number) => {
			frameId = 0;
			if (resizeDue) {
				resizeDue = false;
				applyResize();
			}
			if (!alive) return;
			const dt = Math.min(1 / 30, Math.max(1 / 240, (now - last) / 1000));
			last = now;
			step(dt);
			const built = build();
			const shown = built.blob || built.spray;
			blob.visible = built.blob;
			spray.visible = built.spray;
			ground.visible = shown && settings.shadow;
			renderer.render(scene, camera);

			// stop the loop once everything has settled; any pointer event restarts it
			let energy =
				Math.hypot(lead.vx, lead.vy) +
				Math.abs(swell.velocity) * 40 +
				drops.length * 100 +
				Math.abs(1 - mass.value) * 400;
			for (const bead of beads) energy += Math.hypot(bead.vx, bead.vy);
			for (let c = 0; c < settings.trail; c++) energy += Math.hypot(links[c].vx, links[c].vy);
			const breathing =
				pointer.inside && settings.morph > 0 && settings.morphSpeed > 0 && !still.matches;
			quiet = energy > 1.5 || breathing ? 0 : quiet + dt;
			if (!shown && !pointer.inside) return;
			if (quiet > 0.4) return;
			frameId = requestAnimationFrame(tick);
		};

		function start() {
			if (frameId || !alive) return;
			quiet = 0;
			last = performance.now();
			frameId = requestAnimationFrame(tick);
		}

		const resizeObserver = new ResizeObserver(() => {
			resizeDue = true;
			start();
		});
		resizeObserver.observe(root);
		// the pointer is tracked on the window, so the blob works over any content in the parent
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('pointercancel', onUp, { passive: true });
		document.addEventListener('pointerout', onLeave);
		addEventListener('blur', onBlur);
		resizeDue = true;

		return () => {
			alive = false;
			sync = undefined;
			cancelAnimationFrame(frameId);
			restoreCursor?.();
			resizeObserver.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			document.removeEventListener('pointerout', onLeave);
			removeEventListener('blur', onBlur);
			blob.geometry.dispose();
			blobPhysical.dispose();
			blobFlat.dispose();
			casting.dispose();
			sphere.dispose();
			spray.dispose();
			sprayPhysical.dispose();
			sprayFlat.dispose();
			ground.geometry.dispose();
			ground.material.dispose();
			key.shadow.dispose();
			environment.dispose();
			renderer.dispose();
			renderer.forceContextLoss();
			canvas.remove();
		};
	});

	// settings reach the scene without rebuilding it
	$effect(() => {
		void settings;
		sync?.();
	});
</script>

<div
	bind:this={root}
	class={['blob-cursor', className]}
	{style}
	style:mix-blend-mode={settings.blend}
></div>

<style>
	.blob-cursor {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.blob-cursor :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
