<script module lang="ts">
	import * as THREE from 'three';
	import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
	import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
	import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
	import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
	import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
	import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
	import { HorizontalBlurShader } from 'three/examples/jsm/shaders/HorizontalBlurShader.js';
	import { VerticalBlurShader } from 'three/examples/jsm/shaders/VerticalBlurShader.js';

	export type ModelViewerEnvironment =
		| 'apartment'
		| 'city'
		| 'dawn'
		| 'forest'
		| 'lobby'
		| 'night'
		| 'park'
		| 'studio'
		| 'sunset'
		| 'warehouse'
		| 'none';

	export type ModelViewerIntro = 'rise' | 'spin' | 'fade' | 'none';

	export interface ModelViewerHandle {
		/** The current frame as a data URL. */
		capture: (type?: string) => string | null;
	}

	/** Everything the render loop reads each frame. */
	type Options = {
		autoRotate: boolean;
		autoRotateSpeed: number;
		autoRotateDelay: number;
		dragRotate: boolean;
		turntable: boolean;
		zoom: boolean;
		minZoom: number;
		maxZoom: number;
		hoverTilt: number;
		float: number;
		shadow: boolean;
		shadowOpacity: number;
		intro: ModelViewerIntro;
		startAngle: number;
		tilt: number;
		offsetX: number;
		offsetY: number;
		fit: number;
	}

	type Shadows = {
		group: THREE.Group;
		material: THREE.MeshBasicMaterial;
		render: (scene: THREE.Scene) => void;
		dispose: () => void;
	}

	/** Mutable pose of the model on screen. */
	type Pose = {
		yaw: number;
		pitch: number;
		yawSpeed: number;
		pitchSpeed: number;
		zoom: number;
		zoomGoal: number;
		leanX: number;
		leanY: number;
		leanGoalX: number;
		leanGoalY: number;
		spin: number;
		idle: number;
		dragging: boolean;
		intro: number;
		clock: number;
		home: { yaw: number; pitch: number } | null;
	}

	type Stage = {
		bounds: { radius: number; floor: number };
		place: THREE.Group;
		bob: THREE.Group;
		lean: THREE.Group;
		turn: THREE.Group;
		pose: Pose;
		shadows: Shadows | null;
	}

	type Viewer = {
		invalidate: () => void;
		load: (url: string) => void;
		setEnvironment: (name: ModelViewerEnvironment, intensity: number) => void;
		setExposure: (value: number) => void;
		capture: (type?: string) => string | null;
		destroy: () => void;
	}

	const FOV = 30;
	const INTRO_SECONDS = 1.3;
	const DRAG_SPEED = 0.0065;
	const PITCH_LIMIT = (65 * Math.PI) / 180;
	const DRACO_DECODERS = 'https://www.gstatic.com/draco/versioned/decoders/1.5.5/';

	/** Top, horizon and ground colours of the dome that lights each named environment. */
	const skies: Record<Exclude<ModelViewerEnvironment, 'studio' | 'none'>, [string, string, string]> = {
		apartment: ['#e9dfd0', '#cdbba3', '#5b4b3b'],
		city: ['#9fb6cf', '#d9dfe5', '#4b5056'],
		dawn: ['#6c80b8', '#f3bba2', '#3c3b47'],
		forest: ['#90b28b', '#d0e1c1', '#304b2d'],
		lobby: ['#e8e2d7', '#d0c7b7', '#6f6858'],
		night: ['#0c1332', '#2b3c6e', '#0a0a13'],
		park: ['#90c0e9', '#e5efde', '#4e6c3b'],
		sunset: ['#4f5e9d', '#ff9e5d', '#2e2631'],
		warehouse: ['#8b9095', '#babdc0', '#4b4d4f']
	};

	const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
	const clamp = THREE.MathUtils.clamp;

	const models = new Map<string, Promise<THREE.Object3D>>();
	let draco: DRACOLoader | null = null;

	function loadModel(url: string) {
		const cached = models.get(url);
		if (cached) return cached;
		const extension = (url.split('?')[0].split('.').pop() ?? '').toLowerCase();
		let pending: Promise<THREE.Object3D>;
		if (extension === 'fbx') pending = new FBXLoader().loadAsync(url);
		else if (extension === 'obj') pending = new OBJLoader().loadAsync(url);
		else {
			draco ??= new DRACOLoader().setDecoderPath(DRACO_DECODERS);
			const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
			pending = loader.loadAsync(url).then((gltf) => gltf.scene);
		}
		models.set(url, pending);
		pending.catch(() => models.delete(url));
		return pending;
	}

	/** Lighting for a named environment, prefiltered for reflections. */
	function buildEnvironment(pmrem: THREE.PMREMGenerator, name: Exclude<ModelViewerEnvironment, 'none'>) {
		if (name === 'studio') {
			const room = new RoomEnvironment();
			const target = pmrem.fromScene(room, 0.04);
			room.dispose();
			return target;
		}
		const [top, horizon, ground] = skies[name];
		const canvas = document.createElement('canvas');
		canvas.width = 256;
		canvas.height = 128;
		const context = canvas.getContext('2d');
		if (context) {
			const dome = context.createLinearGradient(0, 0, 0, 128);
			dome.addColorStop(0, top);
			dome.addColorStop(0.5, horizon);
			dome.addColorStop(0.56, ground);
			dome.addColorStop(1, ground);
			context.fillStyle = dome;
			context.fillRect(0, 0, 256, 128);
			// two soft lights so metal and gloss have something to reflect
			for (const [x, y, size, strength] of [
				[0.22, 0.24, 0.16, 0.95],
				[0.72, 0.32, 0.12, 0.55]
			]) {
				const light = context.createRadialGradient(x * 256, y * 128, 0, x * 256, y * 128, size * 256);
				light.addColorStop(0, `rgba(255, 255, 255, ${strength})`);
				light.addColorStop(1, 'rgba(255, 255, 255, 0)');
				context.fillStyle = light;
				context.fillRect(0, 0, 256, 128);
			}
		}
		const sky = new THREE.CanvasTexture(canvas);
		sky.colorSpace = THREE.SRGBColorSpace;
		sky.mapping = THREE.EquirectangularReflectionMapping;
		const target = pmrem.fromEquirectangular(sky);
		sky.dispose();
		return target;
	}

	/** A blurred depth render under the model that reads as a soft contact shadow. */
	function createShadows(gl: THREE.WebGLRenderer, y: number, size: number, far: number, opacity: number): Shadows {
		const resolution = 512;
		const blur = 2.6;
		const target = new THREE.WebGLRenderTarget(resolution, resolution);
		const scratch = new THREE.WebGLRenderTarget(resolution, resolution);
		target.texture.generateMipmaps = scratch.texture.generateMipmaps = false;
		const plane = new THREE.PlaneGeometry(size, size).rotateX(Math.PI / 2);
		const blurMesh = new THREE.Mesh(plane);
		const depth = new THREE.MeshDepthMaterial();
		depth.depthTest = depth.depthWrite = false;
		depth.onBeforeCompile = (shader) => {
			shader.uniforms = { ...shader.uniforms, ucolor: { value: new THREE.Color('#000000') } };
			shader.fragmentShader = shader.fragmentShader
				.replace('void main() {', 'uniform vec3 ucolor;\nvoid main() {')
				.replace(
					'vec4( vec3( 1.0 - fragCoordZ ), opacity );',
					'vec4( ucolor * fragCoordZ * 2.0, ( 1.0 - fragCoordZ ) * 1.0 );'
				);
		};
		const horizontal = new THREE.ShaderMaterial(HorizontalBlurShader);
		const vertical = new THREE.ShaderMaterial(VerticalBlurShader);
		horizontal.depthTest = vertical.depthTest = false;

		const group = new THREE.Group();
		group.rotation.x = Math.PI / 2;
		group.position.set(0, y, 0);
		const material = new THREE.MeshBasicMaterial({ transparent: true, map: target.texture, opacity, depthWrite: false });
		const mesh = new THREE.Mesh(plane, material);
		mesh.scale.set(1, -1, 1);
		mesh.rotation.set(-Math.PI / 2, 0, 0);
		const camera = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0, far);
		group.add(mesh, camera);

		const smooth = (amount: number) => {
			blurMesh.visible = true;
			blurMesh.material = horizontal;
			horizontal.uniforms.tDiffuse.value = target.texture;
			horizontal.uniforms.h.value = amount / 256;
			gl.setRenderTarget(scratch);
			gl.render(blurMesh, camera);
			blurMesh.material = vertical;
			vertical.uniforms.tDiffuse.value = scratch.texture;
			vertical.uniforms.v.value = amount / 256;
			gl.setRenderTarget(target);
			gl.render(blurMesh, camera);
			blurMesh.visible = false;
		};

		return {
			group,
			material,
			render(scene) {
				const { background, overrideMaterial } = scene;
				group.visible = false;
				scene.background = null;
				scene.overrideMaterial = depth;
				gl.setRenderTarget(target);
				gl.render(scene, camera);
				smooth(blur);
				smooth(blur * 0.4);
				gl.setRenderTarget(null);
				group.visible = true;
				scene.overrideMaterial = overrideMaterial;
				scene.background = background;
			},
			dispose() {
				group.removeFromParent();
				for (const item of [target, scratch, plane, depth, horizontal, vertical, material]) item.dispose();
			}
		};
	}

	function createViewer(
		canvas: HTMLCanvasElement,
		frame: HTMLElement,
		host: HTMLElement,
		read: () => Options,
		onReady: () => void
	): Viewer {
		const gl = new THREE.WebGLRenderer({
			canvas,
			antialias: true,
			alpha: true,
			preserveDrawingBuffer: true,
			powerPreference: 'high-performance'
		});
		gl.outputColorSpace = THREE.SRGBColorSpace;
		gl.toneMapping = THREE.NeutralToneMapping;
		gl.setPixelRatio(Math.min(Math.max(1, devicePixelRatio), 2));

		const scene = new THREE.Scene();
		const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);
		const key = new THREE.DirectionalLight(0xffffff, 0.6);
		key.position.set(3, 5, 4);
		scene.add(key);
		const pmrem = new THREE.PMREMGenerator(gl);
		const calm = matchMedia('(prefers-reduced-motion: reduce)');

		let stage: Stage | null = null;
		let visible = true;
		let disposed = false;
		let raf = 0;
		let before = 0;
		let loaded: string | undefined;
		let loadToken = 0;
		let environmentName: ModelViewerEnvironment | null = null;
		let environmentTarget: THREE.WebGLRenderTarget | null = null;
		const size = { width: 0, height: 0 };

		const invalidate = () => {
			if (!disposed && !raf) raf = requestAnimationFrame(render);
		};

		const resize = (width: number, height: number) => {
			if (width === size.width && height === size.height) return;
			[size.width, size.height] = [width, height];
			gl.setSize(width, height);
			camera.aspect = width / Math.max(height, 1);
			camera.updateProjectionMatrix();
			invalidate();
		};

		/** Advances the pose by `delta` seconds and returns whether it is still moving. */
		function advance(current: Stage, delta: number) {
			const o = read();
			const { place, bob, lean, turn, bounds, pose: p } = current;
			const dt = Math.min(delta, 0.05);
			const reduce = calm.matches;
			p.clock += dt;
			p.idle += dt;

			if (p.intro < 1) p.intro = reduce ? 1 : Math.min(1, p.intro + dt / INTRO_SECONDS);
			const arrived = 1 - Math.pow(1 - p.intro, 3);

			if (p.home) {
				p.yaw += (p.home.yaw - p.yaw) * (1 - Math.exp(-dt * 7));
				p.pitch += (p.home.pitch - p.pitch) * (1 - Math.exp(-dt * 7));
				if (Math.abs(p.home.yaw - p.yaw) < 0.001 && Math.abs(p.home.pitch - p.pitch) < 0.001) p.home = null;
			} else if (!p.dragging) {
				const decay = Math.exp(-dt * 4.5);
				p.yaw += p.yawSpeed * dt;
				p.pitch = clamp(p.pitch + p.pitchSpeed * dt, -PITCH_LIMIT, PITCH_LIMIT);
				p.yawSpeed *= decay;
				p.pitchSpeed *= decay;
				if (o.turntable) p.pitch += (toRadians(o.tilt) - p.pitch) * (1 - Math.exp(-dt * 4));
			}

			const spinning = o.autoRotate && !reduce && !p.dragging && p.idle > o.autoRotateDelay;
			p.spin += ((spinning ? o.autoRotateSpeed : 0) - p.spin) * (1 - Math.exp(-dt * 2));
			p.yaw += p.spin * dt;

			p.zoom += (p.zoomGoal - p.zoom) * (1 - Math.exp(-dt * 8));
			p.leanX += (p.leanGoalX - p.leanX) * (1 - Math.exp(-dt * 6));
			p.leanY += (p.leanGoalY - p.leanY) * (1 - Math.exp(-dt * 6));

			const aspect = size.width / Math.max(size.height, 1);
			const halfView = Math.tan(toRadians(FOV) / 2);
			const fitDistance = bounds.radius / (Math.max(o.fit, 0.05) * halfView * Math.min(1, aspect));
			const distance = fitDistance / p.zoom;
			camera.position.set(0, 0, distance);
			camera.near = distance / 50;
			camera.far = distance * 50;
			camera.lookAt(0, 0, 0);
			camera.updateProjectionMatrix();

			const halfHeight = fitDistance * halfView;
			place.position.set(o.offsetX * halfHeight * aspect, o.offsetY * halfHeight, 0);

			const rise = o.intro === 'rise' ? (1 - arrived) * -0.45 : 0;
			const grow = o.intro === 'rise' ? 0.9 + 0.1 * arrived : 1;
			const twist =
				o.intro === 'spin' ? (1 - arrived) * -Math.PI * 1.2 : o.intro === 'rise' ? (1 - arrived) * -0.5 : 0;
			bob.position.y = rise + (reduce ? 0 : Math.sin(p.clock * 1.3) * o.float * 0.06);
			bob.scale.setScalar(grow);
			lean.rotation.set(p.leanX, p.leanY, 0);
			turn.rotation.set(p.pitch, p.yaw + twist, 0, 'YXZ');

			return (
				p.intro < 1 ||
				p.dragging ||
				!!p.home ||
				Math.abs(p.yawSpeed) + Math.abs(p.pitchSpeed) > 0.0005 ||
				Math.abs(p.zoomGoal - p.zoom) > 0.0005 ||
				Math.abs(p.leanGoalX - p.leanX) + Math.abs(p.leanGoalY - p.leanY) > 0.0005 ||
				p.spin > 0.0005 ||
				(o.autoRotate && !reduce) ||
				(o.float > 0 && !reduce)
			);
		}

		function render(now: number) {
			raf = 0;
			if (disposed) return;
			const delta = before ? (now - before) / 1000 : 0;
			before = now;
			const moving = stage ? advance(stage, delta) : false;
			syncShadows();
			stage?.shadows?.render(scene);
			gl.render(scene, camera);
			if (moving && visible) invalidate();
		}

		function syncShadows() {
			if (!stage) return;
			const { shadow, shadowOpacity } = read();
			if (shadow && !stage.shadows) {
				const { radius, floor } = stage.bounds;
				stage.shadows = createShadows(gl, -floor - 0.08, radius * 4, floor * 2 + 0.5, shadowOpacity);
				stage.place.add(stage.shadows.group);
			} else if (!shadow && stage.shadows) {
				stage.shadows.dispose();
				stage.shadows = null;
			}
			if (stage.shadows) stage.shadows.material.opacity = shadowOpacity;
		}

		function clearStage() {
			stage?.shadows?.dispose();
			stage?.place.removeFromParent();
			stage = null;
		}

		function mount(object: THREE.Object3D) {
			const o = read();
			const box = new THREE.Box3().setFromObject(object);
			const extent = box.getSize(new THREE.Vector3());
			const center = box.getCenter(new THREE.Vector3());
			// scale the longest side to 2 units and centre it, so every model frames the same way
			const scale = 2 / Math.max(extent.x, extent.y, extent.z, 0.0001);
			const fitted = new THREE.Group();
			fitted.scale.setScalar(scale);
			fitted.position.copy(center).multiplyScalar(-scale);
			fitted.add(object);
			const [place, bob, lean, turn] = [new THREE.Group(), new THREE.Group(), new THREE.Group(), new THREE.Group()];
			turn.add(fitted);
			lean.add(turn);
			bob.add(lean);
			place.add(bob);
			scene.add(place);
			stage = {
				bounds: { radius: (extent.length() / 2) * scale, floor: (extent.y / 2) * scale },
				place,
				bob,
				lean,
				turn,
				shadows: null,
				pose: {
					yaw: toRadians(o.startAngle),
					pitch: toRadians(o.tilt),
					yawSpeed: 0,
					pitchSpeed: 0,
					zoom: 1,
					zoomGoal: 1,
					leanX: 0,
					leanY: 0,
					leanGoalX: 0,
					leanGoalY: 0,
					spin: 0,
					idle: 0,
					dragging: false,
					intro: o.intro === 'none' ? 1 : 0,
					clock: 0,
					home: null
				}
			};
			onReady();
			invalidate();
		}

		const touches = new Map<number, { x: number; y: number; t: number }>();
		let pinch = 0;
		let zoomFrom = 1;

		const onDown = (event: PointerEvent) => {
			if (!stage) return;
			const o = read();
			const p = stage.pose;
			touches.set(event.pointerId, { x: event.clientX, y: event.clientY, t: event.timeStamp });
			if (touches.size === 2 && o.zoom) {
				const [a, b] = [...touches.values()];
				pinch = Math.hypot(a.x - b.x, a.y - b.y);
				zoomFrom = p.zoomGoal;
				p.dragging = false;
			} else if (touches.size === 1 && o.dragRotate && (event.pointerType !== 'mouse' || event.button === 0)) {
				p.dragging = true;
				p.yawSpeed = p.pitchSpeed = 0;
				canvas.setPointerCapture?.(event.pointerId);
				canvas.style.cursor = 'grabbing';
			}
			p.idle = 0;
			invalidate();
		};

		const onMove = (event: PointerEvent) => {
			if (!stage) return;
			const o = read();
			const p = stage.pose;
			if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
				const rect = canvas.getBoundingClientRect();
				p.leanGoalX = (((event.clientY - rect.top) / rect.height) * 2 - 1) * o.hoverTilt * 0.6;
				p.leanGoalY = (((event.clientX - rect.left) / rect.width) * 2 - 1) * o.hoverTilt;
			}
			const touch = touches.get(event.pointerId);
			if (touch) {
				const dx = event.clientX - touch.x;
				const dy = event.clientY - touch.y;
				const elapsed = Math.max((event.timeStamp - touch.t) / 1000, 1 / 240);
				[touch.x, touch.y, touch.t] = [event.clientX, event.clientY, event.timeStamp];
				if (touches.size === 2 && o.zoom && pinch > 0) {
					const [a, b] = [...touches.values()];
					p.zoomGoal = clamp((zoomFrom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch, o.minZoom, o.maxZoom);
				} else if (p.dragging) {
					p.yaw += dx * DRAG_SPEED;
					p.yawSpeed = p.yawSpeed * 0.4 + ((dx * DRAG_SPEED) / elapsed) * 0.6;
					if (!o.turntable) {
						p.pitch = clamp(p.pitch + dy * DRAG_SPEED, -PITCH_LIMIT, PITCH_LIMIT);
						p.pitchSpeed = p.pitchSpeed * 0.4 + ((dy * DRAG_SPEED) / elapsed) * 0.6;
					}
					p.idle = 0;
				}
			}
			invalidate();
		};

		const onUp = (event: PointerEvent) => {
			if (!stage) return;
			const p = stage.pose;
			const touch = touches.get(event.pointerId);
			// a pause before letting go means no fling
			if (touch && event.timeStamp - touch.t > 80) p.yawSpeed = p.pitchSpeed = 0;
			touches.delete(event.pointerId);
			if (touches.size < 2) pinch = 0;
			if (!touches.size) {
				p.dragging = false;
				canvas.style.cursor = '';
			}
			invalidate();
		};

		const onLeave = () => {
			if (!stage) return;
			stage.pose.leanGoalX = stage.pose.leanGoalY = 0;
			invalidate();
		};

		const onWheel = (event: WheelEvent) => {
			const o = read();
			if (!stage || !o.zoom || !(event.ctrlKey || event.metaKey)) return;
			event.preventDefault();
			const p = stage.pose;
			p.zoomGoal = clamp(p.zoomGoal * Math.exp(-event.deltaY * 0.01), o.minZoom, o.maxZoom);
			p.idle = 0;
			invalidate();
		};

		const onDoubleClick = () => {
			const o = read();
			if (!stage || !o.resetOnDoubleClick) return;
			const p = stage.pose;
			// take the nearest full turn so it never spins the long way round
			const turns = Math.round((p.yaw - toRadians(o.startAngle)) / (Math.PI * 2));
			p.home = { yaw: toRadians(o.startAngle) + turns * Math.PI * 2, pitch: toRadians(o.tilt) };
			p.zoomGoal = 1;
			p.yawSpeed = p.pitchSpeed = 0;
			p.idle = 0;
			invalidate();
		};

		const listeners: [string, EventListener, AddEventListenerOptions?][] = [
			['pointerdown', onDown as EventListener],
			['pointermove', onMove as EventListener],
			['pointerup', onUp as EventListener],
			['pointercancel', onUp as EventListener],
			['pointerleave', onLeave],
			['wheel', onWheel as EventListener, { passive: false }],
			['dblclick', onDoubleClick]
		];
		for (const [type, handler, options] of listeners) canvas.addEventListener(type, handler, options);

		const resizeObserver = new ResizeObserver(() => {
			const rect = frame.getBoundingClientRect();
			resize(rect.width, rect.height);
		});
		resizeObserver.observe(frame);
		resize(frame.clientWidth, frame.clientHeight);

		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) invalidate();
		});
		intersection.observe(host);

		return {
			invalidate,
			load(url) {
				if (url === loaded) return;
				loaded = url;
				const token = ++loadToken;
				clearStage();
				invalidate();
				loadModel(url)
					.then((source) => {
						if (!disposed && token === loadToken) mount(source.clone(true));
					})
					.catch((error) => {
						if (!disposed && token === loadToken) console.error(error);
					});
			},
			setEnvironment(name, intensity) {
				scene.environmentIntensity = intensity;
				if (name !== environmentName) {
					environmentName = name;
					environmentTarget?.dispose();
					environmentTarget = name === 'none' ? null : buildEnvironment(pmrem, name);
					scene.environment = environmentTarget?.texture ?? null;
				}
				invalidate();
			},
			setExposure(value) {
				gl.toneMappingExposure = value;
				invalidate();
			},
			capture: (type = 'image/png') => (disposed ? null : canvas.toDataURL(type)),
			destroy() {
				disposed = true;
				cancelAnimationFrame(raf);
				resizeObserver.disconnect();
				intersection.disconnect();
				for (const [type, handler] of listeners) canvas.removeEventListener(type, handler);
				clearStage();
				environmentTarget?.dispose();
				scene.environment = null;
				pmrem.dispose();
				gl.renderLists.dispose();
				gl.dispose();
				gl.forceContextLoss();
			}
		};
	}
</script>

<script lang="ts">
	interface Props {
		/** Model file: .glb, .gltf, .fbx or .obj. */
		url: string;
		/** A number is in px. */
		width?: number | string;
		/** A number is in px. */
		height?: number | string;
		/** Lighting; the named ones are built in, nothing is downloaded. */
		environment?: ModelViewerEnvironment;
		/** Strength of the light and reflections from the environment. */
		environmentIntensity?: number;
		/** Overall brightness of the render. */
		exposure?: number;
		/** Turn slowly while nobody is dragging. */
		autoRotate?: boolean;
		/** Radians per second. */
		autoRotateSpeed?: number;
		/** Seconds without interaction before the idle spin eases back in. */
		autoRotateDelay?: number;
		dragRotate?: boolean;
		/** Dragging only turns around the vertical axis, and the pitch eases back to `tilt`. */
		turntable?: boolean;
		/** Pinch, or ctrl/cmd and wheel, to zoom. */
		zoom?: boolean;
		minZoom?: number;
		maxZoom?: number;
		/** How far the model leans toward the pointer, in radians. */
		hoverTilt?: number;
		/** Height of the idle bob; 0 keeps the model still. */
		float?: number;
		/** Soft shadow on the floor under the model. */
		shadow?: boolean;
		shadowOpacity?: number;
		intro?: ModelViewerIntro;
		/** Starting turn around the vertical axis, in degrees. */
		startAngle?: number;
		/** Pitch, in degrees. */
		tilt?: number;
		/** Shift of the model in the view, as a share of half its width. */
		offsetX?: number;
		/** Shift of the model in the view, as a share of half its height. */
		offsetY?: number;
		/** Share of the view the model fills. */
		fit?: number;
		/** Double click or tap to return to the starting angle and zoom. */
		resetOnDoubleClick?: boolean;
		class?: string;
		style?: string;
		onModelLoaded?: () => void;
	}

	let {
		url,
		width = 400,
		height = 400,
		environment = 'studio',
		environmentIntensity = 1,
		exposure = 1,
		autoRotate = true,
		autoRotateSpeed = 0.4,
		autoRotateDelay = 2,
		dragRotate = true,
		turntable = false,
		zoom = true,
		minZoom = 0.7,
		maxZoom = 2,
		hoverTilt = 0.15,
		float = 0.3,
		shadow = true,
		shadowOpacity = 0.45,
		intro = 'rise',
		startAngle = -30,
		tilt = 10,
		offsetX = 0,
		offsetY = 0,
		fit = 0.8,
		resetOnDoubleClick = true,
		class: className,
		style,
		onModelLoaded
	}: Props = $props();

	let host: HTMLDivElement;
	let frame: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let viewer = $state.raw<Viewer | null>(null);
	let ready = $state(false);

	const options = $derived<Options>({
		autoRotate,
		autoRotateSpeed,
		autoRotateDelay: Math.max(0, autoRotateDelay),
		dragRotate,
		turntable,
		zoom,
		minZoom: Math.min(minZoom, maxZoom),
		maxZoom: Math.max(minZoom, maxZoom),
		hoverTilt: Math.max(0, hoverTilt),
		float: Math.max(0, float),
		shadow,
		shadowOpacity,
		intro,
		startAngle,
		tilt,
		offsetX,
		offsetY,
		fit
	});

	const px = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);

	export function capture(type = 'image/png') {
		return viewer?.capture(type) ?? null;
	}

	$effect(() => {
		let instance: Viewer;
		try {
			instance = createViewer(
				canvas,
				frame,
				host,
				() => options,
				() => {
					ready = true;
					onModelLoaded?.();
				}
			);
		} catch {
			return; // no WebGL: leave the box empty
		}
		viewer = instance;
		return () => {
			instance.destroy();
			viewer = null;
		};
	});

	$effect(() => {
		void options;
		viewer?.invalidate();
	});
	$effect(() => viewer?.setExposure(exposure));
	$effect(() => viewer?.setEnvironment(environment, environmentIntensity));
	$effect(() => {
		if (!viewer) return;
		ready = false;
		viewer.load(url);
	});
</script>

<div bind:this={host} class={['model-viewer', className]} style:width={px(width)} style:height={px(height)} {style}>
	<div
		bind:this={frame}
		class="stage"
		data-ready={ready || intro === 'none' ? '' : undefined}
		data-instant={intro === 'none' ? '' : undefined}
		data-drag={dragRotate ? '' : undefined}
	>
		<canvas bind:this={canvas}></canvas>
	</div>
</div>

<style>
	.model-viewer {
		position: relative;
	}
	.stage {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		opacity: 0;
		touch-action: pan-y;
		transition: opacity 0.6s ease;
	}
	.stage[data-ready] {
		opacity: 1;
	}
	.stage[data-instant] {
		transition: none;
	}
	.stage[data-drag] {
		cursor: grab;
	}
	canvas {
		display: block;
	}
	@media (prefers-reduced-motion: reduce) {
		.stage {
			transition: none;
		}
	}
</style>
