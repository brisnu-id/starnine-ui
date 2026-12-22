<script module lang="ts">
	export type CurvedInputShadowSize = 'none' | 'sm' | 'md' | 'lg';
	export type CurvedInputTheme = 'dark' | 'light';

	type Palette = {
		backgroundColor: string;
		textColor: string;
		placeholderColor: string;
		borderColor: string;
		buttonColor: string;
		buttonTextColor: string;
		shadowColor: string;
	}

	/** Colours go into SVG attributes, so they have to be plain colour values. */
	const palettes: Record<CurvedInputTheme, Palette> = {
		dark: {
			backgroundColor: '#0a0a0a',
			textColor: '#f4f4f4',
			placeholderColor: '#737373',
			borderColor: '#2b2b2b',
			buttonColor: '#19b378',
			buttonTextColor: '#ffffff',
			shadowColor: '#000000'
		},
		light: {
			backgroundColor: '#ffffff',
			textColor: '#0a0a0a',
			placeholderColor: '#737373',
			borderColor: '#d4d4d4',
			buttonColor: '#19b378',
			buttonTextColor: '#ffffff',
			shadowColor: '#0a0a0a'
		}
	};

	/** y offset, blur and opacity of the drop shadow. */
	const shadows: Record<Exclude<CurvedInputShadowSize, 'none'>, [number, number, number]> = {
		sm: [5, 12, 30],
		md: [10, 24, 40],
		lg: [16, 40, 52]
	};

	const textTypes = ['text', 'search', 'tel', 'url', 'password'];
	const DEGREES = 180 / Math.PI;
	const round = (value: number) => Math.round(value * 100) / 100;

	/**
	 * Lays the bar out in (u, v): u runs along the bent centre line from 0 to the width, v is the
	 * distance from it. `point` maps that to SVG coordinates, so shapes and text follow the arc.
	 */
	type Arc = {
		straight: boolean;
		width: number;
		height: number;
		radius?: number;
		dir?: number;
		/** How much u advances per unit of arc length. */
		uPerLength: number;
		point: (u: number, v: number) => [number, number];
		angleAt: (u: number) => number;
		uFromPoint: (x: number, y?: number) => number;
	}

	function bend(width: number, sag: number, thickness: number, pad: number): Arc {
		const depth = Math.max(-width * 0.35, Math.min(sag, width * 0.35));
		const rise = Math.abs(depth);
		const dir = depth >= 0 ? 1 : -1;
		const height = thickness + rise + pad * 2;

		if (rise < 0.75) {
			const middle = pad + thickness / 2;
			return {
				straight: true,
				width,
				height,
				uPerLength: 1,
				point: (u, v) => [u, middle + v],
				angleAt: () => 0,
				uFromPoint: (x) => x
			};
		}

		const radius = (width * width * 0.25 + rise * rise) / (2 * rise);
		const cx = width / 2;
		const cy = pad + thickness / 2 + (dir > 0 ? 0 : rise) + dir * radius;
		const half = Math.asin(Math.min(1, width / (2 * radius)));
		return {
			straight: false,
			width,
			height,
			radius,
			dir,
			uPerLength: width / (2 * radius * half),
			point: (u, v) => {
				const theta = ((u - cx) / cx) * half;
				const rho = radius - dir * v;
				return [cx + rho * Math.sin(theta), cy - dir * rho * Math.cos(theta)];
			},
			angleAt: (u) => dir * ((u - cx) / cx) * half * DEGREES,
			uFromPoint: (x, y = 0) => cx + (Math.atan2(x - cx, dir * (cy - y)) / half) * cx
		};
	}

	const at = (arc: Arc, u: number, v: number) => {
		const [x, y] = arc.point(u, v);
		return `${round(x)} ${round(y)}`;
	};

	/** A line along the arc at distance v, from the current point to u. */
	function along(arc: Arc, to: number, v: number, forward: boolean) {
		if (arc.straight) return `L ${at(arc, to, v)}`;
		const rho = round(arc.radius! - arc.dir! * v);
		return `A ${rho} ${rho} 0 0 ${forward === arc.dir! > 0 ? 1 : 0} ${at(arc, to, v)}`;
	}

	function bentRect(arc: Arc, u0: number, u1: number, top: number, bottom: number, radius: number) {
		const r = Math.max(0, Math.min(radius, (bottom - top) / 2, (u1 - u0) / 2));
		return [
			`M ${at(arc, u0 + r, top)}`,
			along(arc, u1 - r, top, true),
			`Q ${at(arc, u1, top)} ${at(arc, u1, top + r)}`,
			`L ${at(arc, u1, bottom - r)}`,
			`Q ${at(arc, u1, bottom)} ${at(arc, u1 - r, bottom)}`,
			along(arc, u0 + r, bottom, false),
			`Q ${at(arc, u0, bottom)} ${at(arc, u0, bottom - r)}`,
			`L ${at(arc, u0, top + r)}`,
			`Q ${at(arc, u0, top)} ${at(arc, u0 + r, top)}`,
			'Z'
		].join(' ');
	}

	const bentLine = (arc: Arc, u0: number, u1: number, v: number) =>
		`M ${at(arc, u0, v)} ${along(arc, u1, v, true)}`;
</script>

<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';

	interface Props {
		/** Controlled value; leave it out to let the input keep its own. */
		value?: string;
		defaultValue?: string;
		onChange?: (value: string) => void;
		/** Called with the value when the button is pressed or Enter is hit. */
		onSubmit?: (value: string) => void;
		placeholder?: string;
		buttonText?: string;
		/** Any input type; ones that cannot hold a selection fall back to text. */
		type?: string;
		name?: string;
		ariaLabel?: string;
		theme?: CurvedInputTheme;
		/** A number is in px. */
		width?: number | string;
		/** How far the middle of the bar sags below its ends, in px; negative arches it up, 0 is straight. */
		bend?: number;
		/** Thickness of the bar, in px. */
		height?: number;
		cornerRadius?: number;
		borderWidth?: number;
		/** In px. */
		fontSize?: number;
		/** Colours below default to the theme; use plain colour values, not var(). */
		backgroundColor?: string;
		textColor?: string;
		placeholderColor?: string;
		borderColor?: string;
		buttonColor?: string;
		buttonTextColor?: string;
		/** Fill of the icon chip; the button colour when left out. */
		iconColor?: string;
		shadowSize?: CurvedInputShadowSize;
		shadowColor?: string;
		showButton?: boolean;
		showIcon?: boolean;
		/** Replaces the envelope; drawn in SVG, centred on the origin. */
		icon?: Snippet;
		class?: string;
		style?: string;
	}

	let {
		value,
		defaultValue = '',
		onChange,
		onSubmit,
		placeholder = 'Masukkan email Anda',
		buttonText = 'Mulai',
		type = 'email',
		name,
		ariaLabel,
		theme = 'dark',
		width = 450,
		bend: sag = 28,
		height = 64,
		cornerRadius = 18,
		borderWidth = 1.5,
		fontSize = 16,
		backgroundColor,
		textColor,
		placeholderColor,
		borderColor,
		buttonColor,
		buttonTextColor,
		iconColor,
		shadowSize = 'md',
		shadowColor,
		showButton = true,
		showIcon = true,
		icon,
		class: className,
		style
	}: Props = $props();

	const id = $props.id();
	const uid = id.replace(/[^a-zA-Z0-9-]/g, '');
	const textPathId = `ci-text-${uid}`;
	const buttonPathId = `ci-button-${uid}`;
	const clipId = `ci-clip-${uid}`;

	let form: HTMLFormElement;
	let svg = $state<SVGSVGElement>();
	let field = $state<HTMLInputElement>();
	let textNode = $state<SVGTextElement>();
	let buttonProbe = $state<SVGTextElement>();

	let boxWidth = $state(0);
	let inner = $state(untrack(() => defaultValue));
	let caret = $state(untrack(() => defaultValue.length));
	let focused = $state(false);
	let caretU = $state(0);
	let scrolled = $state(0);
	let buttonTextWidth = $state(0);
	let fontsReady = $state(0);
	// the same as `scrolled`, but readable without tracking inside the measuring effect
	let scrollNow = 0;

	const text = $derived(value ?? inner);
	const shown = $derived(type === 'password' ? '•'.repeat(text.length) : text);

	const colors = $derived(palettes[theme] ?? palettes.dark);
	const bg = $derived(backgroundColor ?? colors.backgroundColor);
	const ink = $derived(textColor ?? colors.textColor);
	const hint = $derived(placeholderColor ?? colors.placeholderColor);
	const stroke = $derived(borderColor ?? colors.borderColor);
	const accent = $derived(buttonColor ?? colors.buttonColor);
	const onAccent = $derived(buttonTextColor ?? colors.buttonTextColor);
	const shade = $derived(shadowColor ?? colors.shadowColor);

	const pad = $derived(Math.ceil(borderWidth / 2) + 6);
	const arc = $derived(boxWidth > 2 ? bend(boxWidth, sag, height, pad) : null);

	/** Positions along the bar, all in u. */
	const layout = $derived.by(() => {
		if (!arc) return null;
		const inset = Math.max(5, borderWidth + 4);
		const chipHeight = Math.min(34, Math.max(16, height * 0.34));
		const chipWidth = chipHeight * 1.25;
		const textStart = showIcon ? 22 + chipWidth + 13 : 24;
		const buttonWidth = showButton ? Math.max(buttonTextWidth + fontSize * 2.7, height * 1.35) : 0;
		const buttonEnd = arc.width - inset;
		const buttonStart = buttonEnd - buttonWidth;
		const textEnd = Math.max(textStart + 20, showButton ? buttonStart - 14 : arc.width - 24);
		return {
			inset,
			chipHeight,
			chipWidth,
			iconU: 22 + chipWidth / 2,
			textStart,
			textEnd,
			buttonStart,
			buttonEnd,
			/** Length of arc the text may use before it scrolls. */
			room: (textEnd - textStart) / arc.uPerLength
		};
	});

	$effect(() => {
		const observer = new ResizeObserver((entries) => {
			boxWidth = Math.round(entries[0]?.contentRect.width ?? form.clientWidth);
		});
		observer.observe(form);
		return () => observer.disconnect();
	});

	onMount(() => {
		let alive = true;
		// glyph widths change once the web font arrives
		document.fonts?.ready.then(() => alive && fontsReady++);
		return () => (alive = false);
	});

	// measure the button label, then keep the caret in view by scrolling the text along the arc
	$effect(() => {
		void [fontsReady, buttonText, fontSize, showButton, showIcon];
		const geometry = arc;
		const box = layout;
		const content = shown;
		const position = caret;
		const probe = buttonProbe;
		const node = textNode;
		untrack(() => {
			if (probe) {
				const measured = probe.getComputedTextLength();
				if (Math.abs(buttonTextWidth - measured) > 0.5) buttonTextWidth = measured;
			}
			if (!geometry || !box) return;
			const index = Math.min(position, content.length);
			let caretLength = 0;
			let total = 0;
			if (node && content.length) {
				try {
					total = node.getSubStringLength(0, content.length);
					caretLength = index > 0 ? node.getSubStringLength(0, index) : 0;
				} catch {
					total = caretLength = 0;
				}
			}
			let next = scrollNow;
			if (caretLength - next > box.room - 2) next = caretLength - box.room + 2;
			if (caretLength - next < 0) next = caretLength;
			if (total - next < box.room) next = Math.max(0, total - box.room);
			next = Math.max(0, next);
			if (Math.abs(next - scrollNow) > 0.5) scrollNow = scrolled = next;
			caretU = box.textStart + (caretLength - next) * geometry.uPerLength;
		});
	});

	function commit(next: string) {
		if (value === undefined) inner = next;
		onChange?.(next);
	}

	function typed(event: Event & { currentTarget: HTMLInputElement }) {
		commit(event.currentTarget.value);
		caret = event.currentTarget.selectionStart ?? event.currentTarget.value.length;
	}

	function moved(event: Event & { currentTarget: HTMLInputElement }) {
		caret = event.currentTarget.selectionStart ?? event.currentTarget.value.length;
	}

	function submit(event?: Event) {
		event?.preventDefault();
		onSubmit?.(text);
	}

	/** Clicking the drawn text puts the caret at the letter nearest to the click. */
	function place(event: MouseEvent) {
		if (!field) return;
		let index = shown.length;
		if (svg && arc && layout && textNode && shown.length) {
			try {
				const matrix = svg.getScreenCTM();
				if (!matrix) throw new Error('no screen matrix');
				const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
				const goal = scrollNow + (arc.uFromPoint(point.x, point.y) - layout.textStart) / arc.uPerLength;
				let nearest = Infinity;
				for (let i = 0; i <= shown.length; i++) {
					const distance = Math.abs((i ? textNode.getSubStringLength(0, i) : 0) - goal);
					if (distance < nearest) [nearest, index] = [distance, i];
				}
			} catch {
				index = shown.length;
			}
		}
		field.focus();
		try {
			field.setSelectionRange(index, index);
		} catch {
			// types without a selection keep the caret at the end
		}
		caret = index;
	}

	const inputType = $derived(textTypes.includes(type) ? type : 'text');
	const inputMode = $derived(type === 'email' ? 'email' : type === 'number' ? 'decimal' : undefined);
	const dropShadow = $derived(
		shadowSize !== 'none'
			? `drop-shadow(0 ${shadows[shadowSize][0]}px ${shadows[shadowSize][1]}px color-mix(in srgb, ${shade} ${shadows[shadowSize][2]}%, transparent))`
			: undefined
	);

	const view = $derived.by(() => {
		if (!arc || !layout) return null;
		const half = height / 2;
		const baseline = fontSize * 0.34;
		const scrollU = scrolled * arc.uPerLength;
		const chipHeight = layout.chipHeight;
		const envelope = { width: layout.chipWidth * 0.5, height: chipHeight * 0.5, stroke: Math.max(1.1, chipHeight * 0.075) };
		const buttonHeight = height - layout.inset * 2;
		return {
			band: bentRect(arc, 0, arc.width, -half, half, cornerRadius),
			textPath: bentLine(arc, layout.textStart - scrollU, arc.width, baseline),
			clip: bentRect(arc, layout.textStart - 6, layout.textEnd + 8, -half, half, 0),
			icon: arc.point(layout.iconU, 0),
			iconAngle: arc.angleAt(layout.iconU),
			envelope,
			caret: arc.point(caretU, 0),
			caretAngle: arc.angleAt(caretU),
			caretHeight: Math.min(height * 0.58, fontSize * 1.45),
			button: showButton
				? bentRect(
						arc,
						layout.buttonStart,
						layout.buttonEnd,
						-half + layout.inset,
						half - layout.inset,
						Math.min(cornerRadius * 0.72, buttonHeight / 2)
					)
				: '',
			buttonTextPath: showButton ? bentLine(arc, layout.buttonStart, layout.buttonEnd, baseline) : ''
		};
	});
</script>

<form
	bind:this={form}
	class={['curved-input', className]}
	style:width={typeof width === 'number' ? `${width}px` : width}
	{style}
	onsubmit={submit}
	novalidate
>
	{#if arc && layout && view}
		<svg
			bind:this={svg}
			width={arc.width}
			height={round(arc.height)}
			viewBox="0 0 {arc.width} {arc.height}"
			style:filter={dropShadow}
			role="presentation"
			onpointerdown={(event) => event.preventDefault()}
			onclick={place}
		>
			<defs>
				<clipPath id={clipId}><path d={view.clip} /></clipPath>
			</defs>

			<path
				class={['glow', focused && 'on']}
				d={view.band}
				fill="none"
				stroke={accent}
				stroke-width={borderWidth + 6}
			/>
			<path d={view.band} fill={bg} stroke={stroke} stroke-width={borderWidth} />
			<path id={textPathId} d={view.textPath} fill="none" />

			{#if showIcon}
				<g
					transform="translate({round(view.icon[0])} {round(view.icon[1])}) rotate({round(view.iconAngle)})"
					aria-hidden="true"
				>
					{#if icon}
						{@render icon()}
					{:else}
						{@const { width: w, height: h, stroke: sw } = view.envelope}
						<rect
							x={-layout.chipWidth / 2}
							y={-layout.chipHeight / 2}
							width={layout.chipWidth}
							height={layout.chipHeight}
							rx={layout.chipHeight * 0.27}
							fill={iconColor || accent}
						/>
						<rect x={-w / 2} y={-h / 2} width={w} height={h} rx="1.4" fill="none" stroke="#ffffff" stroke-width={sw} stroke-linejoin="round" />
						<path
							d="M {round(-w / 2)} {round(-h / 2 + sw * 0.4)} L 0 {round(h * 0.14)} L {round(w / 2)} {round(-h / 2 + sw * 0.4)}"
							fill="none"
							stroke="#ffffff"
							stroke-width={sw}
							stroke-linejoin="round"
							stroke-linecap="round"
						/>
					{/if}
				</g>
			{/if}

			<g clip-path="url(#{clipId})">
				<!-- no whitespace around textPath: xml:space preserves it and it would shift the glyphs -->
				<text bind:this={textNode} style:font-size="{fontSize}px" fill={ink} xml:space="preserve" aria-hidden="true"
					><textPath href="#{textPathId}">{shown}</textPath></text
				>
				{#if !shown && placeholder}
					<text style:font-size="{fontSize}px" fill={hint} xml:space="preserve" aria-hidden="true"
						><textPath href="#{textPathId}">{placeholder}</textPath></text
					>
				{/if}
				{#if focused}
					<!-- keyed so the blink restarts with every keystroke -->
					{#key `${shown}-${Math.min(caret, shown.length)}`}
						<g transform="translate({round(view.caret[0])} {round(view.caret[1])}) rotate({round(view.caretAngle)})">
							<line
								class="caret"
								y1={-view.caretHeight / 2}
								y2={view.caretHeight / 2}
								stroke={ink}
								stroke-width="1.5"
								stroke-linecap="round"
							/>
						</g>
					{/key}
				{/if}
			</g>

			{#if showButton}
				<g
					class="action"
					role="button"
					tabindex="0"
					aria-label={buttonText}
					onclick={(event) => {
						event.stopPropagation();
						submit();
					}}
					onpointerdown={(event) => event.stopPropagation()}
					onkeydown={(event) => {
						if (event.key !== 'Enter' && event.key !== ' ') return;
						event.preventDefault();
						submit();
					}}
				>
					<path class="action-shape" d={view.button} fill={accent} />
					<path id={buttonPathId} d={view.buttonTextPath} fill="none" />
					<text fill={onAccent} text-anchor="middle" class="action-text" style:font-size="{fontSize}px"
						><textPath href="#{buttonPathId}" startOffset="50%">{buttonText}</textPath></text
					>
				</g>
			{/if}

			<text
				bind:this={buttonProbe}
				class="action-text"
				style:font-size="{fontSize}px"
				x="-9999"
				y="-9999"
				visibility="hidden"
				aria-hidden="true">{buttonText}</text
			>
		</svg>
	{/if}
	<input
		bind:this={field}
		type={inputType}
		inputmode={inputMode}
		{name}
		value={text}
		oninput={typed}
		onselect={moved}
		onkeyup={moved}
		onfocus={() => (focused = true)}
		onblur={() => (focused = false)}
		aria-label={ariaLabel || placeholder || 'Kolom input melengkung'}
		autocomplete="off"
		autocapitalize="none"
		autocorrect="off"
		spellcheck="false"
	/>
</form>

<style>
	.curved-input {
		position: relative;
		display: block;
		width: 100%;
		max-width: 100%;
		margin: 0;
	}
	svg {
		display: block;
		width: 100%;
		height: auto;
		overflow: visible;
		cursor: text;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
	}
	text {
		font-family: inherit;
		font-weight: 500;
	}
	/* the real input only collects keystrokes; the arc draws the text */
	input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: transparent;
		caret-color: transparent;
		font-size: 16px;
		opacity: 0;
		outline: none;
		pointer-events: none;
	}
	.glow {
		opacity: 0;
		transition: opacity 250ms ease-in-out;
	}
	.glow.on {
		opacity: 0.28;
	}
	.caret {
		animation: blink 1.06s infinite;
	}
	@keyframes blink {
		0%,
		49.9% {
			opacity: 1;
		}
		50%,
		100% {
			opacity: 0;
		}
	}
	.action {
		cursor: pointer;
		outline: none;
	}
	.action-shape {
		transition: filter 200ms ease-in-out;
	}
	.action:hover .action-shape {
		filter: brightness(1.12);
	}
	.action:focus-visible .action-shape {
		filter: brightness(1.18);
	}
	.action:active .action-shape {
		filter: brightness(0.94);
	}
	.action-text {
		font-weight: 600;
		pointer-events: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.caret {
			animation: none;
		}
		.glow,
		.action-shape {
			transition: none;
		}
	}
</style>
