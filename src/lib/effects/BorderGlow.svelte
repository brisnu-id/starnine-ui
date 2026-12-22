<script module lang="ts">
	const ease = {
		out: (t: number) => 1 - (1 - t) ** 3,
		in: (t: number) => t ** 3
	};
	const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

	// the intro sweep: the cone turns once around the card while the glow fades in and out (ms)
	const SWEEP_MS = 4000;
	const SWEEP_FROM = 110;
	const SWEEP_TURN = 355;

	function sweepAt(ms: number) {
		const fadeIn = ease.out(clamp01(ms / 500));
		const fadeOut = ease.in(clamp01((ms - 2500) / 1500));
		const turned = ms < 1500 ? 0.5 * ease.in(ms / 1500) : 0.5 + 0.5 * ease.out(clamp01((ms - 1500) / 2250));
		return { proximity: ms < 2500 ? fadeIn : 1 - fadeOut, angle: SWEEP_FROM + SWEEP_TURN * turned };
	}

	// [blur, spread, alpha %, inset]
	const glowLayers: [number, number, number, boolean][] = [
		[0, 1, 100, true],
		[1, 0, 60, true],
		[3, 0, 50, true],
		[6, 0, 40, true],
		[15, 0, 30, true],
		[25, 2, 20, true],
		[50, 2, 10, true],
		[1, 0, 60, false],
		[3, 0, 50, false],
		[6, 0, 40, false],
		[15, 0, 30, false],
		[25, 2, 20, false],
		[50, 2, 10, false]
	];

	/** Stacked box-shadows that make up the glow; `hsl` is "H S L" as in "157 70 60". */
	function glowShadow(hsl: string, intensity: number) {
		const [h = 157, s = 70, l = 60] = hsl.match(/[\d.]+/g)?.map(Number) ?? [];
		return glowLayers
			.map(
				([blur, spread, alpha, inset]) =>
					`${inset ? 'inset ' : ''}0 0 ${blur}px ${spread}px hsl(${h}deg ${s}% ${l}% / ${Math.min(alpha * intensity, 100)}%)`
			)
			.join(', ');
	}

	const meshPoints = ['80% 55%', '69% 34%', '8% 6%', '41% 38%', '86% 85%', '82% 18%', '51% 4%'];
	const meshColor = [0, 1, 2, 0, 1, 2, 1];

	function mesh(colors: string[]) {
		return [
			...meshPoints.map(
				(point, i) =>
					`radial-gradient(at ${point}, ${colors[Math.min(meshColor[i], colors.length - 1)]} 0px, transparent 50%)`
			),
			`linear-gradient(${colors[0]} 0 100%)`
		];
	}

	function isLight(color: string) {
		let hex = color.trim().replace('#', '');
		if (!/^[\da-f]{3}([\da-f]{3})?$/i.test(hex)) return false;
		if (hex.length === 3) hex = [...hex].map((char) => char + char).join('');
		const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
		return r * 0.2126 + g * 0.7152 + b * 0.0722 > 180;
	}

	const fillMask = [
		'linear-gradient(to bottom, black, black)',
		'radial-gradient(ellipse at 50% 50%, black 40%, transparent 65%)',
		'radial-gradient(ellipse at 66% 66%, black 5%, transparent 40%)',
		'radial-gradient(ellipse at 33% 33%, black 5%, transparent 40%)',
		'radial-gradient(ellipse at 66% 33%, black 5%, transparent 40%)',
		'radial-gradient(ellipse at 33% 66%, black 5%, transparent 40%)'
	];
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		children?: Snippet;
		class?: string;
		/** How close the pointer has to get to an edge before the glow shows, 0 to 100. */
		edgeSensitivity?: number;
		/** Colour of the outer glow as "H S L", for example "157 70 60". */
		glowColor?: string;
		/** Card background as a hex colour; a light one switches the card to dark text. */
		backgroundColor?: string;
		/** In px. */
		borderRadius?: number;
		/** How far the glow reaches past the card, in px. */
		glowRadius?: number;
		/** Multiplier on the glow opacity. */
		glowIntensity?: number;
		/** Width of the cone that follows the pointer, in percent of a full turn. */
		coneSpread?: number;
		/** Sweep the glow once around the card on mount. */
		animated?: boolean;
		/** Colours of the mesh gradient border, up to three hex values. */
		colors?: string[];
		/** Opacity of the soft fill under the border. */
		fillOpacity?: number;
	}

	let {
		children,
		class: className,
		edgeSensitivity = 30,
		glowColor = '157 70 60',
		backgroundColor = '#0a0a0a',
		borderRadius = 28,
		glowRadius = 40,
		glowIntensity = 1,
		coneSpread = 25,
		animated = false,
		colors = ['#19b378', '#6fddad', '#976bfc'],
		fillOpacity = 0.5
	}: Props = $props();

	let card: HTMLDivElement;
	let hovered = $state(false);
	let sweeping = $state(false);
	let angle = $state(45);
	let proximity = $state(0);

	const light = $derived(isLight(backgroundColor));
	const visible = $derived(hovered || sweeping);

	// 0 to 1: how much of the border and of the glow shows at the current proximity
	const reveal = (start: number) =>
		visible ? Math.max(0, (proximity * 100 - start) / (100 - start)) : 0;
	const borderOpacity = $derived(reveal(edgeSensitivity + 20));
	const glowOpacity = $derived(reveal(edgeSensitivity));

	const gradients = $derived(mesh(colors));
	const from = $derived(`from ${angle.toFixed(3)}deg at center`);
	const borderMask = $derived(
		`conic-gradient(${from}, black ${coneSpread}%, transparent ${coneSpread + 15}%, transparent ${85 - coneSpread}%, black ${100 - coneSpread}%)`
	);
	const fillMaskImage = $derived(
		[...fillMask, `conic-gradient(${from}, transparent 5%, black 15%, black 85%, transparent 95%)`].join(', ')
	);
	const glowMask = $derived(
		`conic-gradient(${from}, black 2.5%, transparent 10%, transparent 90%, black 97.5%)`
	);
	const edgeBackground = $derived(
		[
			`linear-gradient(${backgroundColor} 0 100%) padding-box`,
			'linear-gradient(rgb(255 255 255 / 0%) 0% 100%) border-box',
			...gradients.map((gradient) => `${gradient} border-box`)
		].join(', ')
	);
	const fillBackground = $derived(gradients.map((gradient) => `${gradient} padding-box`).join(', '));

	function track(event: PointerEvent) {
		const { left, top, width, height } = card.getBoundingClientRect();
		const dx = event.clientX - left - width / 2;
		const dy = event.clientY - top - height / 2;
		// 1 on the edge, 0 in the middle, measured along the ray through the pointer
		const reach = Math.min(
			dx ? width / 2 / Math.abs(dx) : Infinity,
			dy ? height / 2 / Math.abs(dy) : Infinity
		);
		proximity = clamp01(1 / reach);
		angle = dx || dy ? ((Math.atan2(dy, dx) * 180) / Math.PI + 450) % 360 : 0;
	}

	$effect(() => {
		if (!animated || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		sweeping = true;
		const start = performance.now();
		let frame = 0;
		const tick = (now: number) => {
			const ms = now - start;
			({ proximity, angle } = sweepAt(Math.min(ms, SWEEP_MS)));
			if (ms < SWEEP_MS) frame = requestAnimationFrame(tick);
			else sweeping = false;
		};
		frame = requestAnimationFrame(tick);
		return () => {
			cancelAnimationFrame(frame);
			sweeping = false;
		};
	});
</script>

<div
	bind:this={card}
	class={['border-glow', className]}
	role="presentation"
	data-light={light || undefined}
	data-visible={visible || undefined}
	style:background={backgroundColor}
	style:border-radius="{borderRadius}px"
	onpointermove={track}
	onpointerenter={() => (hovered = true)}
	onpointerleave={() => (hovered = false)}
>
	<div
		class="edge"
		style:background={edgeBackground}
		style:opacity={borderOpacity}
		style:mask-image={borderMask}
		style:-webkit-mask-image={borderMask}
	></div>
	<div
		class="fill"
		style:background={fillBackground}
		style:opacity={borderOpacity * fillOpacity}
		style:mask-image={fillMaskImage}
		style:-webkit-mask-image={fillMaskImage}
	></div>
	<span
		class="glow"
		style:inset="{-glowRadius}px"
		style:opacity={glowOpacity}
		style:mask-image={glowMask}
		style:-webkit-mask-image={glowMask}
	>
		<span class="halo" style:inset="{glowRadius}px" style:box-shadow={glowShadow(glowColor, glowIntensity)}></span>
	</span>
	<div class="content">
		{@render children?.()}
	</div>
</div>

<style>
	.border-glow {
		position: relative;
		display: grid;
		isolation: isolate;
		border: 1px solid rgb(255 255 255 / 15%);
		color: #fff;
		box-shadow:
			rgb(0 0 0 / 10%) 0 1px 2px,
			rgb(0 0 0 / 10%) 0 2px 4px,
			rgb(0 0 0 / 10%) 0 4px 8px,
			rgb(0 0 0 / 10%) 0 8px 16px,
			rgb(0 0 0 / 10%) 0 16px 32px,
			rgb(0 0 0 / 10%) 0 32px 64px;
		/* a 3D transform keeps the blend modes of the layers inside the card */
		transform: translate3d(0, 0, 0.01px);
	}
	.border-glow[data-light] {
		border-color: rgb(28 25 23 / 12%);
		color: var(--nu-ink, #0a0a0a);
		box-shadow:
			rgb(28 25 23 / 4%) 0 1px 2px,
			rgb(28 25 23 / 5%) 0 8px 24px;
	}
	.edge,
	.fill {
		position: absolute;
		inset: 0;
		z-index: -1;
		border: 1px solid transparent;
		border-radius: inherit;
		transition: opacity 0.75s ease-in-out;
	}
	.fill {
		mix-blend-mode: soft-light;
		mask-composite: subtract, add, add, add, add, add;
		-webkit-mask-composite: source-out, source-over, source-over, source-over, source-over, source-over;
	}
	.border-glow[data-light] .fill {
		mix-blend-mode: normal;
	}
	.glow {
		position: absolute;
		z-index: 1;
		pointer-events: none;
		border-radius: inherit;
		mix-blend-mode: plus-lighter;
		transition: opacity 0.75s ease-in-out;
	}
	.border-glow[data-light] .glow {
		mix-blend-mode: normal;
	}
	.halo {
		position: absolute;
		border-radius: inherit;
	}
	[data-visible] :is(.edge, .fill, .glow) {
		transition-duration: 0.25s;
		transition-timing-function: ease-out;
	}
	.content {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		overflow: auto;
	}
	@media (prefers-reduced-motion: reduce) {
		.edge,
		.fill,
		.glow {
			transition: none;
		}
	}
</style>
