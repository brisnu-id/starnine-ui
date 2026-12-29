<script lang="ts">
	import { elevation } from './land';

	let { class: className = '' }: { class?: string } = $props();

	const DEG = 180 / Math.PI;
	// Makin terang, makin padat.
	const LAND = ':;=+*xoX%#&@';
	const SEA = ' ..··--~~=';
	const CAMERA = 2.6; // jarak kamera dalam jari-jari bola; makin dekat makin cembung
	const ROLL = -0.2; // kemiringan sumbu
	const RELIEF = 0.11;
	const RIPPLE_LIFE = 1.6;

	function renderGlobe(canvas: HTMLCanvasElement) {
		const ctx = canvas.getContext('2d')!;
		const css = getComputedStyle(canvas);
		const color = (name: string) => css.getPropertyValue(`--nu-${name}`);
		const landColors = [700, 600, 500, 400, 300, 200, 100, 50].map((n) => color(`brand-${n}`));
		const seaColors = [800, 700, 700, 600, 600, 500, 400].map((n) => color(`brand-${n}`));

		// Tiap huruf digambar sekali per warna ke atlas, lalu disalin; jauh lebih ringan dari fillText per sel.
		const atlas = document.createElement('canvas');
		const palette = [...landColors, ...seaColors];
		const glyphs = LAND + SEA;
		const seaRow = landColors.length;

		const reduced = matchMedia('(prefers-reduced-motion: reduce)');

		// Titik tengah pandangan (radian). Bumi muncul terlempar dari Amerika, lalu melambat tepat di Nusantara.
		let lon = (reduced.matches ? 116 : 285) / DEG;
		let lat = 6 / DEG;
		let velocity = reduced.matches ? 0 : -5;
		if (!reduced.matches) canvas.animate({ opacity: [0, 1] }, 600);
		let size = 0;
		let radius = 0;
		let cellH = 0;
		let dpr = 1;
		let tile = 0; // sisi satu huruf di atlas, piksel perangkat
		let last = 0;
		let frame = 0;
		let dragging = false;
		let pointer: { x: number; y: number } | null = null;
		const light = { x: -0.5, y: 0.55 };
		// Tiap sel layar: posisi piksel dan titik permukaan bola yang terlihat di sana.
		let cells: { px: number; py: number; x: number; y: number; z: number }[] = [];

		// Riak yang merambat di permukaan dari titik kursor; `age` dalam detik.
		let ripples: { x: number; y: number; z: number; age: number; power: number }[] = [];
		let rippleAt = { x: 0, y: 0 };

		// Titik bola satuan yang terlihat di (sx, sy), dalam jari-jari layar; null di luar bola.
		function surface(sx: number, sy: number) {
			const k2 = 1 / (CAMERA * CAMERA - 1);
			const r2 = sx * sx + sy * sy;
			if (r2 > 0.985) return null;
			const a = 1 + k2 * r2;
			const t = (CAMERA - Math.sqrt(CAMERA * CAMERA - a / k2)) / a;
			const x = t * sx * Math.sqrt(k2);
			const y = t * sy * Math.sqrt(k2);
			return {
				x: x * Math.cos(ROLL) - y * Math.sin(ROLL),
				y: x * Math.sin(ROLL) + y * Math.cos(ROLL),
				z: CAMERA - t
			};
		}

		function ripple(at: { x: number; y: number }, power: number) {
			const point = surface((at.x - size / 2) / radius, (size / 2 - at.y) / radius);
			if (!point || reduced.matches) return;
			rippleAt = at;
			ripples = [...ripples.slice(-7), { ...point, age: 0, power }];
		}

		function layout() {
			cells = [];
			const cellW = cellH * 0.62;
			const rows = Math.floor(radius / cellH);
			const cols = Math.floor(radius / cellW);
			for (let row = -rows; row <= rows; row++) {
				for (let col = -cols; col <= cols; col++) {
					const point = surface((col * cellW) / radius, (-row * cellH) / radius);
					if (point)
						cells.push({ px: size / 2 + col * cellW, py: size / 2 + row * cellH, ...point });
				}
			}
		}

		function drawAtlas() {
			tile = Math.ceil(cellH * 1.4 * dpr);
			atlas.width = tile * glyphs.length;
			atlas.height = tile * palette.length;
			const a = atlas.getContext('2d')!;
			a.font = `700 ${cellH * 1.05 * dpr}px ui-monospace, Menlo, Consolas, monospace`;
			a.textAlign = 'center';
			a.textBaseline = 'middle';
			palette.forEach((fill, row) => {
				a.fillStyle = fill;
				[...glyphs].forEach((g, col) => a.fillText(g, (col + 0.5) * tile, (row + 0.5) * tile));
			});
		}

		function drawBody() {
			const cx = size / 2;
			const cy = size / 2;
			// Badan bola: terang di sisi cahaya, gelap di sisi seberangnya.
			const lx = cx + light.x * radius * 0.7;
			const ly = cy - light.y * radius * 0.7;
			const body = ctx.createRadialGradient(lx, ly, 0, lx, ly, radius * 1.7);
			body.addColorStop(0, '#0d6b48');
			body.addColorStop(0.45, '#07402b');
			body.addColorStop(1, '#021a11');
			ctx.fillStyle = body;
			ctx.beginPath();
			ctx.arc(cx, cy, radius, 0, Math.PI * 2);
			ctx.fill();
			// Atmosfer tipis di tepi, lebih tebal di sisi yang terkena cahaya.
			const rim = ctx.createRadialGradient(
				cx - light.x * radius * 0.14,
				cy + light.y * radius * 0.14,
				radius * 0.88,
				cx,
				cy,
				radius
			);
			rim.addColorStop(0, 'rgb(111 221 173 / 0)');
			rim.addColorStop(1, 'rgb(111 221 173 / 0.35)');
			ctx.fillStyle = rim;
			ctx.fill();
		}

		function draw(now: number) {
			frame = requestAnimationFrame(draw);
			const dt = Math.min((now - last) / 1000, 0.05);
			last = now;
			if (!dragging) {
				// Setelah dilempar, kecepatan kembali perlahan ke putaran bumi (barat ke timur).
				const cruise = reduced.matches ? 0 : -0.16;
				velocity = reduced.matches ? 0 : cruise + (velocity - cruise) * Math.exp(-dt * 1.8);
				lon += velocity * dt;
			}

			// Sumber cahaya mengikuti kursor, lalu kembali ke kiri atas.
			const targetX = pointer
				? Math.max(-0.75, Math.min(0.75, (pointer.x / size - 0.5) * 1.7))
				: -0.5;
			const targetY = pointer
				? Math.max(-0.75, Math.min(0.75, (0.5 - pointer.y / size) * 1.7))
				: 0.55;
			const ease = 1 - Math.exp(-dt * 5);
			light.x += (targetX - light.x) * ease;
			light.y += (targetY - light.y) * ease;

			ctx.clearRect(0, 0, size, size);
			drawBody();

			const sin = Math.sin(lat);
			const cos = Math.cos(lat);
			const norm = Math.hypot(light.x, light.y, 0.65);
			// Arah cahaya dalam rangka bumi (sumbu Y = kutub).
			const rx = (light.x * Math.cos(ROLL) - light.y * Math.sin(ROLL)) / norm;
			const ry = (light.x * Math.sin(ROLL) + light.y * Math.cos(ROLL)) / norm;
			const rz = 0.65 / norm;
			const ly = ry * cos + rz * sin;
			const lz = rz * cos - ry * sin;
			for (const w of ripples) w.age += dt;
			ripples = ripples.filter((w) => w.age < RIPPLE_LIFE);

			for (const { px, py, x, y, z } of cells) {
				const Y = y * cos + z * sin;
				const Z = z * cos - y * sin;
				const cellLat = Math.asin(Y) * DEG;
				const cellLon = (lon + Math.atan2(x, Z)) * DEG;
				const height = elevation(cellLat, cellLon);
				const diffuse = x * rx + Y * ly + Z * lz;

				let v: number;
				if (height) {
					// Lereng yang menghadap cahaya lebih terang: miringkan normal menurut gradien elevasi.
					const flat = Math.hypot(x, Z) || 1;
					const east = (Z * rx - x * lz) / flat;
					const north = flat * ly - (Y * (x * rx + Z * lz)) / flat;
					const slopeE = elevation(cellLat, cellLon + 1.5) - elevation(cellLat, cellLon - 1.5);
					const slopeN = elevation(cellLat + 1.5, cellLon) - elevation(cellLat - 1.5, cellLon);
					v = 0.16 + 0.72 * Math.max(0, diffuse - RELIEF * (slopeE * east + slopeN * north));
				} else {
					// Laut memantulkan kilau; z mendekati arah pandang kamera.
					const gloss = Math.max(0, 2 * diffuse * z - rz) ** 14;
					v = 0.05 + 0.5 * Math.max(0, diffuse) + 0.45 * gloss;
				}
				let wave = 0;
				for (const w of ripples) {
					// Jarak lurus antar titik di bola: muka gelombang jadi melengkung mengikuti permukaan.
					const dist = Math.sqrt(Math.max(0, 2 - 2 * (x * w.x + y * w.y + z * w.z)));
					const front = (dist - w.age * 0.85) / 0.09;
					const fade = w.power * (1 - w.age / RIPPLE_LIFE);
					// Puncak terang, disusul lembah gelap di belakangnya.
					wave += fade * (Math.exp(-front * front) - 0.8 * Math.exp(-((front + 2) ** 2)));
				}
				wave = Math.max(-1, Math.min(1, wave));
				// Di laut, puncak gelombang memakai huruf padat milik daratan.
				const dense = height > 0 || wave > 0.12;
				v = Math.max(0, Math.min(0.999, v + wave * 0.75));

				// Puncak gelombang terangkat keluar dari pusat bola.
				const gx = px + (px - size / 2) * wave * 0.05;
				const gy = py + (py - size / 2) * wave * 0.05;
				const row = dense
					? Math.floor(v * landColors.length)
					: seaRow + Math.floor(v * seaColors.length);
				const col = dense ? Math.floor(v * LAND.length) : LAND.length + Math.floor(v * SEA.length);
				// Dibulatkan ke piksel perangkat supaya huruf tetap tajam.
				ctx.drawImage(
					atlas,
					col * tile,
					row * tile,
					tile,
					tile,
					Math.round(gx * dpr - tile / 2) / dpr,
					Math.round(gy * dpr - tile / 2) / dpr,
					tile / dpr,
					tile / dpr
				);
			}
		}

		const resize = new ResizeObserver(() => {
			size = canvas.clientWidth;
			radius = size * 0.44;
			cellH = Math.max(6.5, size / 70);
			dpr = Math.min(devicePixelRatio, 2);
			canvas.width = canvas.height = Math.round(size * dpr);
			ctx.scale(dpr, dpr);
			drawAtlas();
			layout();
		});
		resize.observe(canvas);

		// Berhenti menggambar saat hero tidak terlihat.
		const visible = new IntersectionObserver(([entry]) => {
			cancelAnimationFrame(frame);
			if (entry.isIntersecting) frame = requestAnimationFrame(draw);
		});
		visible.observe(canvas);

		let lastMove = 0;
		const down = (e: PointerEvent) => {
			if (e.button !== 0) return;
			dragging = true;
			velocity = 0;
			lastMove = e.timeStamp;
			ripple({ x: e.offsetX, y: e.offsetY }, 1);
			canvas.setPointerCapture(e.pointerId);
		};
		const move = (e: PointerEvent) => {
			const next = { x: e.offsetX, y: e.offsetY };
			if (dragging && pointer) {
				const turn = (pointer.x - next.x) / radius;
				lon += turn;
				lat = Math.max(-1.2, Math.min(1.2, lat + (next.y - pointer.y) / radius));
				const dt = Math.max(e.timeStamp - lastMove, 8) / 1000;
				velocity = Math.max(-6, Math.min(6, turn / dt));
				lastMove = e.timeStamp;
			}
			pointer = next;
			if (!dragging && Math.hypot(next.x - rippleAt.x, next.y - rippleAt.y) > size * 0.09)
				ripple(next, 0.6);
		};
		const up = (e: PointerEvent) => {
			// Ditahan diam sebelum dilepas: jangan dilempar.
			if (e.timeStamp - lastMove > 80) velocity = 0;
			dragging = false;
			if (e.pointerType !== 'mouse') pointer = null;
		};
		const leave = () => {
			if (!dragging) pointer = null;
		};
		const listeners = new AbortController();
		const { signal } = listeners;
		canvas.addEventListener('pointerdown', move, { signal });
		canvas.addEventListener('pointerdown', down, { signal });
		canvas.addEventListener('pointermove', move, { signal });
		canvas.addEventListener('pointerup', up, { signal });
		canvas.addEventListener('pointercancel', up, { signal });
		canvas.addEventListener('pointerleave', leave, { signal });

		return () => {
			listeners.abort();
			resize.disconnect();
			visible.disconnect();
			cancelAnimationFrame(frame);
		};
	}
</script>

<canvas
	{@attach renderGlobe}
	aria-hidden="true"
	class={[
		'block aspect-square cursor-grab touch-pan-y select-none active:cursor-grabbing',
		className
	]}
></canvas>
