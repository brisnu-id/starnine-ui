<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { Badge, Button, Card, Illustration, Logo } from '#lib';
	import react from './docs/icons/react.svg';
	import swift from './docs/icons/swift.svg';
	import kotlin from './docs/icons/kotlin.svg';

	const platforms = [
		{ title: 'React', badge: 'Web', icon: react, tone: 'info' },
		{ title: 'SwiftUI', badge: 'iOS', icon: swift, tone: 'accent' },
		{ title: 'Kotlin', badge: 'Android', icon: kotlin, tone: 'success' }
	] as const;

	// Each edit is a single gesture in artboard coordinates.
	const page = { focus: 162, top: 168, zoom: 0.89 };
	const nav = { focus: 162, top: 86, zoom: 1.08 };
	const hero = { focus: 162, top: 143, zoom: 1.12 };
	const typography = { focus: 112, top: 128, zoom: 1.86 };
	const button = { focus: 100, top: 159, zoom: 2.12 };
	const cards = { focus: 162, top: 245, zoom: 1.12 };
	const edits = [
		{ name: 'Desktop', tool: 'frame', x: 30, y: 40, w: 264, h: 256, camera: page },
		{ name: 'Logo', tool: 'component', x: 41, y: 51, w: 84, h: 20, camera: nav },
		{ name: 'Menu', tool: 'text', x: 160, y: 54, w: 57, h: 13, camera: nav },
		{ name: 'Button', tool: 'component', x: 235, y: 51, w: 46, h: 20, camera: nav },
		{ name: 'Hero', tool: 'frame', x: 38, y: 82, w: 248, h: 124, camera: hero },
		{ name: 'Illustration', tool: 'component', x: 172, y: 102, w: 108, h: 86, camera: hero },
		{ name: 'Heading', tool: 'text', x: 52, y: 102, w: 62, h: 28, camera: typography },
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
		[1.15, '    <Nav><Logo /></Nav>'],
		[4.55, '    <Hero title="Kit UI">'],
		[8.05, '      <Button variant="accent">'],
		[9.35, '        Lihat koleksi'],
		[9.85, '      </Button>'],
		[10.2, '    </Hero>'],
		[10.65, '    {kits.map(renderCard)}'],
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
		if (!item) return { x: i < 0 ? 245 : 289, y: i < 0 ? 239 : 281 };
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
		<clipPath id="star-demo-hero"><rect x="38" y="82" width="248" height="124" rx="4" /></clipPath>
	</defs>
	<g clip-path="url(#design-viewport)">
		<g transform="translate(162 168) scale({zoom}) translate({-focus} {-top})">
			<rect
				x="30"
				y="40"
				width={264 * progress(0)}
				height={256 * progress(0)}
				rx="4"
				fill="white"
				stroke="#c9ded5"
				opacity={progress(0, 0.38, 0.14)}
			/>
			<g fill="#112920">
				<g
					opacity={progress(1)}
					transform="translate(41 51) scale({progress(1)}) translate(-41 -51)"
				>
					<foreignObject x="41" y="51" width="90" height="20">
						<div class="demo-logo" inert><Logo size={18} /></div>
					</foreignObject>
				</g>
				<text x="160" y="64" font-size="9">{@render typeText(2, 'Docs　 Brand')}</text>
				<g
					opacity={progress(3)}
					transform="translate(235 51) scale({progress(3)}) translate(-235 -51)"
				>
					<foreignObject x="235" y="51" width="46" height="20">
						<div class="demo-nav" inert><Button>GitHub</Button></div>
					</foreignObject>
				</g>
			</g>
			<g opacity={progress(4, 0.38, 0.1)} clip-path="url(#star-demo-hero)">
				<rect x="38" y="82" width={248 * progress(4)} height={124 * progress(4)} fill="#d9f6e8" />
				<g opacity={progress(5)} transform="translate(172 102) scale({progress(5)})">
					<foreignObject width="108" height="87">
						<div inert><Illustration name="identity" /></div>
					</foreignObject>
				</g><text
					x="51"
					y="124"
					font-size="25"
					font-weight="700"
					letter-spacing="-1"
					fill="#0a392d"
				>
					{@render typeText(6, 'Kit UI')}
				</text>
				<text x="52" y="143" font-size="10" fill="#205743">
					{@render typeText(7, 'Untuk web dan aplikasi.')}
				</text>
			</g>
			<g opacity={progress(8, 0.38, 0.1)} transform="translate(52 164) scale({progress(8)})">
				<foreignObject width="80" height="26">
					<div class="demo-cta" inert>
						<Button variant="accent">
							<span class:typing={index === 9 && local > 0.36}>{typed(9, 'Lihat koleksi')}</span>
						</Button>
					</div>
				</foreignObject>
			</g>
			{#each platforms as platform, i}
				{@const show = progress(10 + i)}
				<g
					transform="translate({38 + i * 84 - (i ? 84 * (1 - show) : 0)} 214) scale({i ? 1 : show})"
					opacity={progress(10 + i, 0.38, 0.1)}
				>
					<foreignObject width="80" height="74">
						<div class="demo-card" inert>
							<Card>
								<img src={platform.icon} width="18" height="18" alt="" />
								<strong>{platform.title}</strong>
								<Badge tone={platform.tone}>{platform.badge}</Badge>
							</Card>
						</div>
					</foreignObject>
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
			transform="translate({offset} {label === 'Desainer' && py > 283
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
		--nu-radius-card: 4px;
		--nu-radius-control: 4px;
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
	.demo-logo {
		display: flex;
		align-items: center;
		height: 100%;
	}
	.demo-logo :global(.nu-logo) {
		font-size: 13px;
		gap: 4px;
	}
	.demo-nav :global(.nu-btn),
	.demo-cta :global(.nu-btn) {
		/* Keep the button aligned with its frame even before it has a text baseline. */
		display: flex;
		width: 100%;
		min-height: 0;
		padding: 0;
		font-size: 10px;
		height: 20px;
	}
	.demo-cta :global(.nu-btn) {
		height: 26px;
		font-size: 11px;
	}
	.demo-cta span {
		width: 62px;
		text-align: left;
		white-space: pre;
	}
	.typing::after {
		content: '';
		border-right: 1px solid currentColor;
	}
	.demo-card :global(.nu-card-body) {
		padding: 7px 9px;
		display: grid;
		justify-items: start;
		gap: 4px;
		color: var(--nu-ink);
		font: 11px/16px var(--nu-font-sans);
	}
	.demo-card :global(.nu-badge) {
		border-radius: 4px;
		font-size: 8px;
		line-height: 12px;
		padding: 0 5px;
		letter-spacing: 0.03em;
	}
	.mono {
		font: 400 13px var(--nu-font-mono);
	}
</style>
