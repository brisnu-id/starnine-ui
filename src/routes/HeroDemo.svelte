<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';

	// Each edit is a single gesture in artboard coordinates.
	const page = { focus: 162, top: 168, zoom: 0.89 };
	const nav = { focus: 162, top: 86, zoom: 1.08 };
	const hero = { focus: 162, top: 143, zoom: 1.12 };
	const typography = { focus: 112, top: 128, zoom: 1.86 };
	const button = { focus: 100, top: 159, zoom: 2.12 };
	const cards = { focus: 162, top: 245, zoom: 1.12 };
	const edits = [
		{ name: 'Desktop', tool: 'frame', x: 30, y: 40, w: 264, h: 256, camera: page },
		{ name: 'Logo', tool: 'component', x: 41, y: 51, w: 62, h: 20, camera: nav },
		{ name: 'Menu', tool: 'text', x: 160, y: 54, w: 57, h: 13, camera: nav },
		{ name: 'Button', tool: 'component', x: 235, y: 51, w: 46, h: 20, camera: nav },
		{ name: 'Hero', tool: 'frame', x: 38, y: 82, w: 248, h: 124, camera: hero },
		{ name: 'Landscape', tool: 'component', x: 118, y: 99, w: 168, h: 107, camera: hero },
		{ name: 'Heading', tool: 'text', x: 52, y: 102, w: 115, h: 28, camera: typography },
		{ name: 'Subtitle', tool: 'text', x: 52, y: 133, w: 115, h: 13, camera: typography },
		{ name: 'Button', tool: 'rect', x: 52, y: 164, w: 80, h: 26, camera: button },
		{ name: 'Label', tool: 'text', x: 61, y: 170, w: 62, h: 14, camera: button },
		{ name: 'Card', tool: 'component', x: 38, y: 214, w: 80, h: 74, camera: cards },
		{ name: 'Card', tool: 'copy', x: 122, y: 214, w: 80, h: 74, camera: cards },
		{ name: 'Card', tool: 'copy', x: 206, y: 214, w: 80, h: 74, camera: cards }
	] as const;
	const step = 1900;
	const finish = edits.length * step;
	const duration = finish + 4200;
	const lines = [
		[0, 'const Landing = () => ('],
		[0.65, '  <main>'],
		[1.6, '    <Navbar />'],
		[4.55, '    <Hero title="Ruang ide">'],
		[8.3, '      <Button>'],
		[9.35, '        Mulai gratis'],
		[9.85, '      </Button>'],
		[10.2, '    </Hero>'],
		[10.65, '    <Features />'],
		[12.3, '  </main>'],
		[13, ');']
	] as const;
	let panel: SVGSVGElement;
	let time = $state(finish + 1800);

	$effect(() => {
		if (prefersReducedMotion.current) {
			time = finish + 1800;
			return;
		}
		let frame = 0;
		let elapsed = -420;
		let last = 0;
		function tick(now: number) {
			elapsed += Math.min(now - last, 64);
			last = now;
			time = Math.max(0, elapsed) % duration;
			frame = requestAnimationFrame(tick);
		}
		const observer = new IntersectionObserver(([entry]) => {
			cancelAnimationFrame(frame);
			if (entry.isIntersecting) {
				last = performance.now();
				frame = requestAnimationFrame(tick);
			}
		});
		observer.observe(panel);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
		};
	});

	function mix(a: number, b: number, t: number) {
		return a + (b - a) * t;
	}
	function ease(t: number) {
		t = Math.min(1, Math.max(0, t));
		return t * t * (3 - 2 * t);
	}
	function progress(i: number, delay = 0.38, length = 0.4) {
		return ease((time / step - i - delay) / length);
	}
	function typed(i: number, value: string) {
		return value.slice(
			0,
			Math.floor(value.length * Math.min(1, Math.max(0, (time / step - i - 0.38) / 0.46)))
		);
	}
	let index = $derived(Math.floor(time / step));
	let local = $derived(time / step - index);
	let edit = $derived(edits[index]);
	let previous = $derived(edits[index - 1]);
	let pan = $derived(ease(local / 0.36));
	let before = $derived(previous?.camera ?? page);
	let camera = $derived(edit?.camera ?? page);
	let zoom = $derived(mix(before.zoom, camera.zoom, pan));
	let focus = $derived(mix(before.focus, camera.focus, pan));
	let top = $derived(mix(before.top, camera.top, pan));
	let drag = $derived(progress(index));
	let fade = $derived(ease(time / 300) * (1 - ease((time - duration + 480) / 480)));
	let active = $derived(lines.findLastIndex(([start]) => time >= start * step));
	let copy = $derived(edit?.tool === 'copy');
	let typing = $derived(edit?.tool === 'text');
	let color = $derived(edit?.tool === 'component' || copy ? '#8846e8' : '#1674ef');

	// Carry the cursor from the previous handle to the next drag origin.
	function handle(i: number, t: number) {
		const item = edits[i];
		if (!item) return { x: 245, y: 239 };
		if (item.tool === 'copy') return { x: item.x + 40 - 84 * (1 - t), y: item.y + 37 };
		if (item.tool === 'text') return { x: item.x + item.w * t, y: item.y + item.h * 0.65 };
		return { x: item.x + item.w * t, y: item.y + item.h * t };
	}
	let from = $derived(handle(index - 1, 1));
	let to = $derived(handle(index, typing ? Math.min(1, Math.max(0, (local - 0.38) / 0.46)) : drag));
	let cursorX = $derived(162 + (mix(from.x, to.x, pan) - focus) * zoom);
	let cursorY = $derived(168 + (mix(from.y, to.y, pan) - top) * zoom);
</script>

<svg bind:this={panel} viewBox="0 0 656 336" aria-hidden="true" fill="#256fea" opacity={fade}>
	<defs>
		<clipPath id="design-viewport"><rect width="324" height="336" rx="4" /></clipPath>
		<clipPath id="paper-landscape"><rect x="38" y="82" width="248" height="124" rx="6" /></clipPath>
	</defs>
	<g clip-path="url(#design-viewport)">
		<g transform="translate(162 168) scale({zoom}) translate({-focus} {-top})">
			<rect
				x="30"
				y="40"
				width={264 * progress(0)}
				height={256 * progress(0)}
				rx="2"
				fill="white"
				stroke="#c9ded5"
				opacity={progress(0, 0.38, 0.14)}
			/>
			<g fill="#112920">
				<g
					opacity={progress(1)}
					transform="translate(41 51) scale({progress(1)}) translate(-41 -51)"
				>
					<path d="M43 54h16L49 69l-1-8-7-2 15-4-8 6" fill="#08794e" />
					<text x="63" y="66" font-size="14" font-weight="700">Paper</text>
				</g>
				<text x="160" y="64" font-size="9">{@render typeText(2, 'Fitur　 Harga')}</text>
				<g
					opacity={progress(3)}
					transform="translate(235 51) scale({progress(3)}) translate(-235 -51)"
				>
					<rect x="235" y="51" width="46" height="20" rx="5" />
					<text x="258" y="64" font-size="9" text-anchor="middle" fill="white">Masuk</text>
				</g>
			</g>
			<g opacity={progress(4, 0.38, 0.1)} clip-path="url(#paper-landscape)">
				<rect x="38" y="82" width={248 * progress(4)} height={124 * progress(4)} fill="#d9f6e8" />
				<g
					opacity={progress(5)}
					transform="translate(118 99) scale({progress(5)}) translate(-118 -99)"
				>
					<circle cx="237" cy="120" r="21" fill="#ffbd66" />
					<path d="M148 206Q177 167 216 158T290 119V208Z" fill="#81d9ae" />
					<path d="M118 206Q189 146 233 175T291 160V210Z" fill="#22ae79" />
					<path d="M170 206Q230 180 292 147V210Z" fill="#096448" />
					<path
						d="M182 122q5-4 10 0 5-4 10 0m-9-10q4-3 7 0 4-3 7 0"
						fill="none"
						stroke="#18543f"
						stroke-width="1.3"
					/>
				</g><text
					x="51"
					y="124"
					font-size="25"
					font-weight="700"
					letter-spacing="-1"
					fill="#0a392d"
				>
					{@render typeText(6, 'Ruang ide')}
				</text>
				<text x="52" y="143" font-size="10" fill="#205743">
					{@render typeText(7, 'Catat ide, bagikan cerita.')}
				</text>
			</g>
			<g opacity={progress(8, 0.38, 0.1)}>
				<rect
					x="52"
					y="164"
					width={80 * progress(8)}
					height={26 * progress(8)}
					rx={4 * progress(8, 0.78, 0.22)}
					fill="#744bf5"
				/>
				<text x="61" y="181" font-size="11" fill="white">
					{@render typeText(9, 'Mulai gratis')}
				</text>
			</g>
			{#each ['Catatan', 'Koleksi', 'Tim'] as label, i}
				{@const show = progress(10 + i)}
				<g
					transform="translate({38 + i * 84 - (i ? 84 * (1 - show) : 0)} 214) scale({i ? 1 : show})"
					opacity={progress(10 + i, 0.38, 0.1)}
				>
					<rect width="80" height="74" rx="5" fill={['#eee9ff', '#fff3dc', '#e4f5ed'][i]} />
					<path
						d={[
							'M12 13h13v16H12z M15 18h7m-7 5h5',
							'M12 14h6l3 3h7v11H12z',
							'M11 28q0-8 7-8t7 8M21 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0M24 14q6 3 1 6 5 0 5 7'
						][i]}
						stroke={['#7142dd', '#ae6517', '#08794e'][i]}
						stroke-width="1.6"
						fill="none"
						stroke-linejoin="round"
					/>
					<text x="11" y="48" font-size="11" font-weight="600" fill="#152f27">{label}</text>
					<path
						d="M12 60h48"
						stroke="#1c4031"
						opacity=".2"
						stroke-width="3"
						stroke-linecap="round"
					/>
				</g>
			{/each}
		</g>
		{#if edit}
			{@const x = 162 + (edit.x - focus - (copy ? 84 * (1 - drag) : 0)) * zoom}
			{@const y = 168 + (edit.y - top) * zoom}
			{@const w = edit.w * (copy || typing ? 1 : drag) * zoom}
			{@const h = edit.h * (copy || typing ? 1 : drag) * zoom}
			<g opacity={ease((local - 0.29) / 0.1) * (1 - ease((local - 0.9) / 0.1))} fill={color}>
				<g
					stroke="#ef5272"
					stroke-width=".8"
					stroke-dasharray="3 3"
					opacity={0.8 * (1 - ease((local - 0.75) / 0.12))}
				>
					<path d="M{x} 0V296M0 {y}H324" />
					{#if !typing}<path d="M{x + w} 0V296M0 {y + h}H324" />{/if}
				</g>
				{#if !typing}
					<rect {x} {y} width={w} height={h} stroke={color} fill-opacity=".04" />
					{#each [x, x + w] as left}
						{#each [y, y + h] as edge}
							<rect x={left - 3} y={edge - 3} width="6" height="6" fill="white" stroke={color} />
						{/each}
					{/each}
					{#if copy}
						<g opacity={ease((local - 0.65) / 0.1)} fill="#ed4166">
							<rect x={x - 4 * zoom} {y} width={4 * zoom} height={h} opacity=".28" />
							<rect x={x - 11} y={y + h / 2 - 9} width="18" height="18" rx="4" />
							<text x={x - 2} y={y + h / 2 + 4} fill="white" text-anchor="middle" font-size="12">
								4
							</text>
						</g>
					{:else}
						<g
							transform="translate({Math.min(280, x + w / 2)} {y + h + (index === 0 ? -27 : 7)})"
							opacity={ease((local - 0.62) / 0.15)}
						>
							<rect x="-35" width="70" height="19" rx="4" />
							<text y="14" text-anchor="middle" font-size="12" fill="white">
								{Math.round(edit.w * drag)} × {Math.round(edit.h * drag)}
							</text>
						</g>
					{/if}
				{:else}
					<rect {x} {y} width={w} height={h} stroke={color} fill="none" />
				{/if}
			</g>
		{/if}
		{#if typing && local > 0.36}
			<g transform="translate({Math.min(cursorX + 9, 244)} {cursorY + 20})">
				<rect width="72" height="23" rx="4" /><text
					x="36"
					y="16"
					font-size="12"
					fill="white"
					text-anchor="middle"
				>
					Desainer
				</text>
			</g>
		{:else}
			{@render pointer(cursorX, cursorY, 'Desainer', '#256fea')}
		{/if}
	</g>

	<g class="mono" fill="#eff7f3">
		<text x="388" y="34">Landing.tsx</text>
		{#each lines as [start, code], i}
			{@const row = 85 + i * 22}
			{@const available = ((lines[i + 1]?.[0] ?? duration / step) - start) * step}
			{@const interval = Math.min(i === 3 ? 110 : 54, (available * 0.92) / code.length)}
			{@const count = Math.max(0, Math.floor((time - start * step) / interval))}
			<text x="352" y={row} fill="#82968d">{i + 1}</text>
			<text
				x="379"
				y={row}
				style="white-space: pre"
				fill={code.includes('<') ? '#90e8bc' : i === 0 ? '#cab2ff' : '#ffdcab'}
			>
				{code.slice(0, count)}{#if i === active && !prefersReducedMotion.current}<tspan
						fill="#bb9fff"
						opacity={count < code.length || time % 940 < 550 ? 1 : 0}
					>
						▏
					</tspan>{/if}
			</text>
		{/each}
	</g>
	{@render pointer(
		485 + 25 * Math.sin(Math.min(1, time / finish) * Math.PI),
		Math.min(267, 103 + 22 * (active - 1 + progress(lines[active][0], 0, 0.16))),
		'Developer',
		'#7c4dfc'
	)}
</svg>

{#snippet typeText(i: number, value: string)}
	{typed(i, value)}{#if index === i && local >= 0.36}<tspan
			fill={i === 9 ? 'white' : '#1674ef'}
			font-weight="400"
		>
			▏
		</tspan>{/if}
{/snippet}

{#snippet pointer(px: number, py: number, label: string, color: string)}
	{@const edge = label === 'Desainer' ? 316 : 648}
	{@const width = label === 'Desainer' ? 77 : 88}
	{@const offset = Math.min(13, edge - width - px)}
	<g transform="translate({px} {py})" fill={color}>
		<path d="M0 0L22 12L11 15L6 25Z" stroke="white" stroke-width="2" stroke-linejoin="round" />
		<g
			transform="translate({offset} {label === 'Desainer' && py > 244
				? -30
				: 18 + Math.min(10, 13 - offset)})"
		>
			<rect {width} height="26" rx="4" />
			<text x={width / 2} y="17" text-anchor="middle" fill="white" font-size="13" font-weight="600">
				{label}
			</text>
		</g>
	</g>
{/snippet}

<style>
	svg {
		position: absolute;
		inset: 0 0 auto;
		width: 100%;
		pointer-events: none;
		font: 500 15px var(--nu-font-sans);
	}
	@media (prefers-reduced-motion: no-preference) {
		svg {
			animation: demo-enter 420ms backwards;
		}
	}
	@keyframes demo-enter {
		from {
			visibility: hidden;
		}
		to {
			visibility: hidden;
		}
	}
	.mono {
		font: 400 13px var(--nu-font-mono);
	}
</style>
