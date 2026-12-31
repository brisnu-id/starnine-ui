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
	const page = { focus: 195, top: 422, zoom: 0.35 };
	const nav = { focus: 195, top: 142, zoom: 0.76 };
	const hero = { focus: 195, top: 338, zoom: 0.65 };
	const typography = { focus: 184, top: 365, zoom: 1.04 };
	const button = { focus: 195, top: 435, zoom: 0.94 };
	const cards = { focus: 195, top: 672, zoom: 0.8 };
	const cardGap = 12;
	const rowHeight = 72 + cardGap;
	const edits = [
		{ name: 'Mobile', tool: 'frame', x: 0, y: 0, w: 390, h: 844, camera: page },
		{ name: 'Logo', tool: 'component', x: 24, y: 60, w: 160, h: 32, camera: nav },
		{ name: 'Search', tool: 'component', x: 266, y: 54, w: 44, h: 44, camera: nav },
		{ name: 'Menu', tool: 'component', x: 322, y: 54, w: 44, h: 44, camera: nav },
		{ name: 'Hero', tool: 'frame', x: 24, y: 124, w: 342, h: 404, camera: hero },
		{ name: 'Illustration', tool: 'component', x: 83, y: 132, w: 224, h: 179, camera: hero },
		{ name: 'Heading', tool: 'text', x: 48, y: 314, w: 105, h: 48, camera: typography },
		{ name: 'Subtitle', tool: 'text', x: 48, y: 371, w: 238, h: 26, camera: typography },
		{ name: 'Button', tool: 'rect', x: 48, y: 432, w: 294, h: 64, camera: button },
		{ name: 'Label', tool: 'text', x: 139, y: 451, w: 112, h: 26, camera: button },
		{ name: 'Card', tool: 'component', x: 24, y: 552, w: 342, h: 72, camera: cards },
		{ name: 'Card', tool: 'copy', x: 24, y: 552 + rowHeight, w: 342, h: 72, camera: cards },
		{ name: 'Card', tool: 'copy', x: 24, y: 552 + 2 * rowHeight, w: 342, h: 72, camera: cards }
	] as const;
	const step = 1900;
	const finish = edits.length * step;
	const duration = finish + 4200;
	const lines = [
		[0, 'const Mobile = () => ('],
		[0.65, '  <main>'],
		[1.15, '    <MobileNav />'],
		[4.55, '    <Hero title="Kit UI">'],
		[8.05, '      <Button variant="accent">'],
		[9.35, '        Lihat koleksi'],
		[9.85, '      </Button>'],
		[10.2, '    </Hero>'],
		[10.65, '    {kits.map(renderCard)}'],
		[12.3, '  </main>'],
		[13, ');']
	] as const;
	let time = $state(finish + 1800);

	function animate(panel: SVGSVGElement) {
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
	}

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
		if (!item) return { x: i < 0 ? 245 : 386, y: i < 0 ? 239 : 822 };
		if (item.tool === 'copy')
			return { x: item.x + item.w / 2, y: item.y + item.h / 2 - rowHeight * (1 - t) };
		if (item.tool === 'text') return { x: item.x + item.w * t, y: item.y + item.h * 0.65 };
		return { x: item.x + item.w * t, y: item.y + item.h * t };
	}
	let from = $derived(handle(index - 1, 1));
	let to = $derived(handle(index, typing ? Math.min(1, Math.max(0, (local - 0.38) / 0.46)) : drag));
	// Interpolate on screen so the pointer stays visible during long camera moves.
	let cursorX = $derived(
		162 + mix((from.x - before.focus) * before.zoom, (to.x - camera.focus) * camera.zoom, pan)
	);
	let cursorY = $derived(
		168 + mix((from.y - before.top) * before.zoom, (to.y - camera.top) * camera.zoom, pan)
	);
</script>

<svg {@attach animate} viewBox="0 0 656 336" aria-hidden="true" fill="#256fea" opacity={fade}>
	<defs>
		<clipPath id="design-viewport"><rect width="324" height="336" rx="4" /></clipPath>
		<clipPath id="star-demo-hero"><rect x="24" y="124" width="342" height="404" rx="4" /></clipPath>
	</defs>
	<g clip-path="url(#design-viewport)">
		<g transform="translate(162 168) scale({zoom}) translate({-focus} {-top})">
			<rect
				width={390 * progress(0)}
				height={844 * progress(0)}
				rx="4"
				fill="white"
				stroke="#b0c8be"
				stroke-width="2"
				opacity={progress(0, 0.38, 0.14)}
			/>
			<g fill="#101915" opacity={progress(0, 0.8, 0.18)}>
				<text x="28" y="29" font-size="16" font-weight="600">9:41</text>
				<path d="M290 27v-4h3v4zm5 0v-7h3v7zm5 0V17h3v10zm5 0V14h3v13z" />
				<path
					d="M315 19q9-8 18 0m-15 4q6-6 12 0m-9 4q3-3 6 0"
					stroke="#101915"
					stroke-width="2.6"
					fill="none"
				/>
				<rect x="340" y="15" width="23" height="12" rx="3" fill="none" stroke="#101915" />
				<rect x="342" y="17" width="19" height="8" rx="1.5" />
				<path d="M365 19v4M132 826H258" stroke="#101915" stroke-width="4" stroke-linecap="round" />
			</g>
			<g opacity={progress(1)} transform="translate(24 60) scale({progress(1)})">
				<foreignObject width={edits[1].w} height={edits[1].h}>
					<div class="demo-logo" inert><Logo size={32} /></div>
				</foreignObject>
			</g>
			{#each [2, 3] as i (i)}
				<g opacity={progress(i)} transform="translate({edits[i].x} 54) scale({progress(i)})">
					<foreignObject width="44" height="44">
						<div class="demo-nav" inert>
							<Button
								variant={i === 2 ? 'outline' : 'ghost'}
								aria-label={i === 2 ? 'Cari' : 'Menu'}
							>
								<svg
									width="24"
									height="24"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
								>
									{#if i === 2}<circle cx="10" cy="10" r="7" /><path d="M15 15l6 6" />{:else}<path
											d="M3 7h18M3 12h18M3 17h18"
										/>{/if}
								</svg>
							</Button>
						</div>
					</foreignObject>
				</g>
			{/each}
			<g opacity={progress(4, 0.38, 0.1)} clip-path="url(#star-demo-hero)">
				<rect x="24" y="124" width={342 * progress(4)} height={404 * progress(4)} fill="#d9f6e8" />
				<g opacity={progress(5)} transform="translate(83 132) scale({progress(5)})">
					<foreignObject width="224" height="180">
						<div class="demo-illustration" inert><Illustration name="identity" /></div>
					</foreignObject>
				</g>
				<text x="48" y="352" font-size="42" font-weight="700" letter-spacing="-1.5" fill="#0a392d">
					{@render typeText(6, 'Kit UI')}
				</text>
				<text x="48" y="392" font-size="20" fill="#205743">
					{@render typeText(7, 'Untuk web dan aplikasi.')}
				</text>
			</g>
			<g opacity={progress(8, 0.38, 0.1)} transform="translate(48 432) scale({progress(8)})">
				<foreignObject width="294" height="64">
					<div class="demo-cta" inert>
						<Button variant="accent">
							<span class:typing={index === 9 && local > 0.36}>{typed(9, 'Lihat koleksi')}</span>
						</Button>
					</div>
				</foreignObject>
			</g>
			{#each platforms as platform, i (platform.title)}
				{@const show = progress(10 + i)}
				<g
					transform="translate(24 {edits[10 + i].y - (i ? rowHeight * (1 - show) : 0)}) scale({i
						? 1
						: show})"
					opacity={progress(10 + i, 0.38, 0.1)}
				>
					<foreignObject width="342" height="72">
						<div class="demo-card" inert>
							<Card>
								<img src={platform.icon} width="30" height="30" alt="" />
								<strong>{platform.title}</strong>
								<Badge tone={platform.tone}>{platform.badge}</Badge>
							</Card>
						</div>
					</foreignObject>
				</g>
			{/each}
		</g>
		{#if edit}
			{@const x = 162 + (edit.x - focus) * zoom}
			{@const y = 168 + (edit.y - top - (copy ? rowHeight * (1 - drag) : 0)) * zoom}
			{@const w = edit.w * (copy || typing ? 1 : drag) * zoom}
			{@const h = edit.h * (copy || typing ? 1 : drag) * zoom}
			<g opacity={ease((local - 0.29) / 0.1) * (1 - ease((local - 0.9) / 0.1))} fill={color}>
				<g
					stroke="#ef5272"
					stroke-width=".8"
					stroke-dasharray="3 3"
					opacity={0.8 * (1 - ease((local - 0.75) / 0.12))}
				>
					<path d="M{x} 0V336M0 {y}H324" />
					{#if !typing}<path d="M{x + w} 0V336M0 {y + h}H324" />{/if}
				</g>
				{#if !typing}
					<rect {x} {y} width={w} height={h} stroke={color} fill-opacity=".04" />
					{#each [0, 1] as column (column)}
						{@const left = x + column * w}
						{#each [0, 1] as row (row)}
							{@const edge = y + row * h}
							<rect x={left - 3} y={edge - 3} width="6" height="6" fill="white" stroke={color} />
						{/each}
					{/each}
					{#if copy}
						<g opacity={ease((local - 0.65) / 0.1)} fill="#ed4166">
							<rect {x} y={y - cardGap * zoom} width={w} height={cardGap * zoom} opacity=".28" />
							<rect
								x={x + w / 2 - 12}
								y={y - (cardGap * zoom) / 2 - 9}
								width="24"
								height="18"
								rx="4"
							/>
							<text
								x={x + w / 2}
								y={y - (cardGap * zoom) / 2 + 4}
								fill="white"
								text-anchor="middle"
								font-size="12"
							>
								{cardGap}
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
		<text x="388" y="34">Mobile.tsx</text>
		{#each lines as [start, code], i (start)}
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
	svg[aria-hidden] {
		--nu-radius-card: 4px;
		--nu-radius-control: 4px;
		position: absolute;
		inset: 0 0 auto;
		width: 100%;
		pointer-events: none;
		font: 500 15px var(--nu-font-sans);
	}
	@media (prefers-reduced-motion: no-preference) {
		svg[aria-hidden] {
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
	/* WebKit paints positioned descendants outside the foreignObject's SVG transforms. */
	.demo-illustration :global(.nu-illustration),
	.demo-illustration :global(.nu-illustration > svg) {
		position: static;
	}
	.demo-logo {
		display: flex;
		align-items: center;
		height: 100%;
	}
	.demo-logo :global(.nu-logo) {
		white-space: nowrap;
		font-size: 22px;
		gap: 8px;
	}
	.demo-nav :global(.nu-btn),
	.demo-cta :global(.nu-btn) {
		/* Keep the button aligned with its frame even before it has a text baseline. */
		display: flex;
		width: 100%;
		min-height: 0;
		padding: 0;
		height: 44px;
	}
	.demo-cta :global(.nu-btn) {
		height: 64px;
		font-size: 19px;
	}
	.demo-cta span {
		width: 112px;
		text-align: left;
		white-space: pre;
	}
	.typing::after {
		content: '';
		border-right: 1px solid currentColor;
	}
	.demo-card :global(.nu-card-body) {
		padding: 0 18px;
		height: 70px;
		display: flex;
		align-items: center;
		gap: 14px;
		color: var(--nu-ink);
		font: 18px/24px var(--nu-font-sans);
	}
	.demo-card :global(.nu-badge) {
		margin-left: auto;
		border-radius: 4px;
		font-size: 13px;
	}
	.mono {
		font: 400 13px var(--nu-font-mono);
	}
</style>
