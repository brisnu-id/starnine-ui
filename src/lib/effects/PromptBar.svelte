<script module lang="ts">
	import type { Snippet } from 'svelte';

	/** 24x24 stroke icons, one path per entry. */
	const icons = {
		attachment: [
			'm21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48'
		],
		globe: [
			'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z',
			'M2 12h20',
			'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z'
		],
		chart: ['M3 3v16a2 2 0 0 0 2 2h16', 'm19 9-5 5-4-4-3 3'],
		file: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z', 'M14 3v5h5'],
		mail: ['M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7'],
		calendar: ['M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'M16 2v4M8 2v4M3 10h18'],
		plus: ['M12 5v14M5 12h14'],
		chevron: ['m6 9 6 6 6-6'],
		close: ['M18 6 6 18M6 6l12 12'],
		check: ['M20 6 9 17l-5-5'],
		help: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z', 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3', 'M12 17h.01'],
		mic: ['M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z', 'M19 10v2a7 7 0 0 1-14 0v-2', 'M12 19v3'],
		sparkles: [
			'M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0Z',
			'M20 3v4M22 5h-4M4 17v2M5 18H3'
		]
	};

	/** Built-in icons for a source; pass a snippet for anything else. */
	export type PromptBarIcon = 'attachment' | 'globe' | 'chart' | 'file' | 'mail' | 'calendar';

	export interface PromptBarSource {
		key: string;
		name: string;
		description?: string;
		icon?: Snippet | PromptBarIcon;
		/** Picking it calls onAttach instead of mentioning the source. */
		attach?: boolean;
	}

	export interface PromptBarCommand {
		key: string;
		name: string;
		description?: string;
	}

	export interface PromptBarModel {
		key: string;
		name: string;
		tag?: string;
	}

	export interface PromptBarSendDetail {
		attachments: string[];
		model?: PromptBarModel;
		effort?: string;
	}

	type Row = PromptBarSource & PromptBarModel;
	/** The @ or / word being typed at the end of the draft. */
	type Token = { kind: 'at' | 'slash'; query: string; start: number };
	type Spark = { x: number; y: number; r: number; vy: number; sway: number; phase: number; life: number; span: number };

	// the send glyph is one polygon that morphs from an arrow to a stop square
	const arrowUp = [12, 4.5, 18.5, 11, 14.25, 11, 14.25, 19.5, 9.75, 19.5, 9.75, 11, 5.5, 11];
	const square = [12, 6, 18, 6, 18, 12, 18, 18, 6, 18, 6, 12, 6, 6];
	const easeInOut: [number, number, number, number] = [0.77, 0, 0.175, 1];
	/** Line height of the textarea, in px. */
	const lineHeight = 22;
	/** Inset of the effort slider's first and last stop, in px. */
	const sliderEdge = 11;

	const defaultSources: PromptBarSource[] = [
		{ key: 'files', name: 'Foto & berkas', description: 'Unggah dari perangkat ini', icon: 'attachment', attach: true },
		{ key: 'web', name: 'Pencarian web', description: 'Hasil terkini', icon: 'globe' },
		{ key: 'sales', name: 'Data penjualan', description: 'Pendapatan dan churn', icon: 'chart' },
		{ key: 'docs', name: 'Dokumen', description: 'Spesifikasi, catatan, brief', icon: 'file' },
		{ key: 'mail', name: 'Surel', description: 'Baca dan susun surel', icon: 'mail' },
		{ key: 'calendar', name: 'Kalender', description: 'Acara dan ketersediaan', icon: 'calendar' }
	];
	const defaultCommands: PromptBarCommand[] = [
		{ key: 'summarize', name: '/ringkas', description: 'Ringkas percakapan sejauh ini' },
		{ key: 'compare', name: '/bandingkan', description: 'Dua pilihan berdampingan' },
		{ key: 'draft', name: '/susun', description: 'Tulis draf pertama' },
		{ key: 'explain', name: '/jelaskan', description: 'Penjelasan yang mudah dipahami' },
		{ key: 'tasks', name: '/tugas', description: 'Ubah jadi daftar tugas' }
	];
	const defaultModels: PromptBarModel[] = [
		{ key: 'nova-3', name: 'Nova 3', tag: 'Unggulan' },
		{ key: 'nova-mini', name: 'Nova Mini', tag: 'Cepat' },
		{ key: 'nova-2', name: 'Nova 2', tag: 'Lawas' }
	];
	const defaultEfforts = ['Rendah', 'Sedang', 'Tinggi', 'Ekstra', 'Maks'];

	const mix = (from: number, to: number, t: number) => from + (to - from) * t;
	function glyphPath(t: number) {
		let d = '';
		for (let i = 0; i < arrowUp.length; i += 2)
			d += `${i ? 'L' : 'M'}${mix(arrowUp[i], square[i], t).toFixed(2)} ${mix(arrowUp[i + 1], square[i + 1], t).toFixed(2)}`;
		return `${d}Z`;
	}

	function parseToken(draft: string): Token | null {
		const match = /(^|\s)([@/])([\w-]*)$/.exec(draft);
		if (!match) return null;
		return {
			kind: match[2] === '@' ? 'at' : 'slash',
			query: match[3].toLowerCase(),
			start: match.index + match[1].length
		};
	}

	function capture(element: HTMLElement, pointerId: number) {
		try {
			element.setPointerCapture(pointerId);
		} catch {
			// a synthetic or already released pointer cannot be captured
		}
	}
</script>

<script lang="ts">
	import { animate, motionValue } from 'motion';
	import { untrack } from 'svelte';

	interface Props {
		placeholder?: string;
		/** Entries of the @ menu and the + button. */
		sources?: PromptBarSource[];
		/** Entries of the / menu. */
		commands?: PromptBarCommand[];
		/** Hidden when empty. */
		models?: PromptBarModel[];
		/** Key of the model selected at first. */
		defaultModel?: string;
		/** Steps of the effort slider, lowest first; hidden when empty. The last one lights up the bar. */
		efforts?: string[];
		defaultEffort?: string;
		onEffortChange?: (effort: string) => void;
		/** Turns the send button into a stop button. */
		busy?: boolean;
		onSend?: (text: string, detail: PromptBarSendDetail) => void;
		onStop?: () => void;
		/** Resolve with the names of the files that were attached. */
		onAttach?: () => string | string[] | void | Promise<string | string[] | void>;
		/** Resolve with the dictated text; the microphone button only shows when this is given. */
		onDictate?: () => string | void | Promise<string | void>;
		/** Any CSS colour. */
		background?: string;
		color?: string;
		menuBackground?: string;
		/** Colour of the sparks and accents at the highest effort. */
		sparkColor?: string;
		/** How strongly typing excites the sparks; 0 keeps them calm. */
		sparkBoost?: number;
		/** In px. */
		width?: number;
		radius?: number;
		/** Rows the textarea grows to before it scrolls. */
		maxRows?: number;
		/** Send/stop morph, in ms. */
		morphDuration?: number;
		/** How much the glyph squashes while morphing, 0 to 1. */
		squash?: number;
		/** Rotation of the glyph while morphing, in degrees. */
		tilt?: number;
		/** Scale of the send button while pressed. */
		pressScale?: number;
		class?: string;
	}

	let {
		placeholder = 'Tanyakan apa saja',
		sources = defaultSources,
		commands = defaultCommands,
		models = defaultModels,
		defaultModel = '',
		efforts = defaultEfforts,
		defaultEffort = '',
		onEffortChange,
		busy = false,
		onSend,
		onStop,
		onAttach,
		onDictate,
		background = '#0a0a0a',
		color = '#f4f4f4',
		menuBackground = '#1c1c1c',
		sparkColor = '#3dca8f',
		sparkBoost = 1,
		width = 400,
		radius = 4,
		maxRows = 5,
		morphDuration = 240,
		squash = 0.12,
		tilt = 8,
		pressScale = 0.96,
		class: className
	}: Props = $props();

	let root: HTMLDivElement;
	let input: HTMLTextAreaElement;
	let sparks: HTMLCanvasElement;
	let glyph: SVGSVGElement;
	let glyphShape: SVGPathElement;
	// created and removed with the menu, so effects need to notice them
	let menu = $state<HTMLDivElement>();
	let glow = $state<HTMLSpanElement>();

	/** Read by the spark canvas every frame. */
	const typing = { energy: 0, strokes: 0 };
	let dictation = 0;

	let reduce = $state(false);
	let draft = $state('');
	let attachments = $state<string[]>([]);
	let modelKey = $state(untrack(() => defaultModel));
	let plusOpen = $state(false);
	let modelOpen = $state(false);
	let effortOpen = $state(false);
	let effortIndex = $state(
		untrack(() => {
			const index = efforts.indexOf(defaultEffort);
			return index >= 0 ? index : Math.max(0, Math.floor((efforts.length - 1) / 2));
		})
	);
	let dismissed = $state(false);
	let active = $state(0);
	let listening = $state(false);
	let pressed = $state(false);

	const model = $derived(models.find((entry) => entry.key === modelKey) ?? models[0]);
	const token = $derived(dismissed ? null : parseToken(draft));
	const open = $derived(
		plusOpen ? 'at' : (token?.kind ?? (modelOpen ? 'model' : effortOpen ? 'effort' : null))
	);
	const query = $derived(plusOpen ? '' : (token?.query ?? ''));
	const list = $derived.by((): Row[] => {
		if (open === 'at') return sources.filter((source) => source.name.toLowerCase().includes(query)) as Row[];
		if (open === 'slash')
			return commands.filter((command) => command.name.slice(1).toLowerCase().startsWith(query)) as Row[];
		if (open === 'model') return models as Row[];
		return [];
	});
	const cursor = $derived(Math.min(active, Math.max(0, list.length - 1)));
	const canSend = $derived(draft.trim().length > 0 || attachments.length > 0);
	const armed = $derived(busy || canSend);
	const level = $derived(efforts[effortIndex] ?? '');
	const maxed = $derived(efforts.length > 1 && effortIndex === efforts.length - 1);
	const menuLabel = $derived(
		{ at: 'Sumber', slash: 'Perintah', model: 'Model', effort: 'Daya pikir' }[open ?? 'at']
	);

	const focusInput = () => input.focus({ preventScroll: true });
	function closeMenus() {
		plusOpen = modelOpen = effortOpen = false;
	}

	$effect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		reduce = media.matches;
		const change = () => (reduce = media.matches);
		media.addEventListener('change', change);
		return () => media.removeEventListener('change', change);
	});

	// slide the highlight to the active row; the first placement of a menu jumps instead
	let placedFor: string | null = null;
	$effect(() => {
		const kind = open;
		const index = cursor;
		void list;
		if (!kind || !menu || !glow) {
			placedFor = null;
			return;
		}
		const row = menu.querySelectorAll<HTMLElement>('[role="option"]')[index];
		if (!row) {
			glow.style.opacity = '0';
			return;
		}
		const fresh = placedFor !== kind;
		placedFor = kind;
		if (fresh) glow.style.transition = 'none';
		glow.style.top = `${row.offsetTop}px`;
		glow.style.height = `${row.offsetHeight}px`;
		glow.style.opacity = '1';
		if (fresh) {
			void glow.offsetHeight; // commit the jump before transitions come back
			glow.style.transition = '';
		}
	});

	$effect(() => {
		if (!plusOpen && !modelOpen && !effortOpen) return;
		const onDown = (event: PointerEvent) => {
			if (!root.contains(event.target as Node)) closeMenus();
		};
		document.addEventListener('pointerdown', onDown);
		return () => document.removeEventListener('pointerdown', onDown);
	});

	// grow with the text up to maxRows
	$effect(() => {
		void draft;
		const limit = lineHeight * maxRows;
		input.style.height = '0px';
		input.style.height = `${Math.min(input.scrollHeight, limit)}px`;
		input.style.overflowY = input.scrollHeight > limit ? 'auto' : 'hidden';
	});

	$effect(() => () => void dictation++);

	// sparks drift up behind the bar while the effort is at its highest
	$effect(() => {
		const tint = sparkColor;
		if (!maxed || reduce) return;
		const context = sparks.getContext('2d');
		if (!context) return;
		typing.strokes = 0;
		const particles: Spark[] = [];
		let frame = 0;
		let last = performance.now();
		let [w, h] = [0, 0];
		let spawnClock = 0;
		let speed = 1;
		let pulse = 0;

		const resize = () => {
			const box = sparks.getBoundingClientRect();
			const dpr = Math.min(2, devicePixelRatio || 1);
			[w, h] = [box.width, box.height];
			sparks.width = Math.round(w * dpr);
			sparks.height = Math.round(h * dpr);
			context.setTransform(dpr, 0, 0, dpr, 0, 0);
		};
		const spawn = (scatter: boolean) =>
			particles.push({
				x: Math.random() * w,
				y: scatter ? h * (0.2 + Math.random() * 0.8) : h + 3,
				r: 0.9 + Math.random() * 1.1,
				vy: -(7 + Math.random() * 9),
				sway: (Math.random() - 0.5) * 10,
				phase: Math.random() * Math.PI * 2,
				life: scatter ? Math.random() * 1.2 : 0,
				span: 2.4 + Math.random() * 2.4
			});

		const tick = (now: number) => {
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			typing.energy *= Math.exp(-dt / 0.8);
			pulse *= Math.exp(-dt / 0.16);
			if (typing.strokes > 0) {
				typing.strokes = 0;
				if (sparkBoost > 0) pulse = 1;
			}
			const energy = typing.energy * sparkBoost;
			speed += (1 + energy * 6 - speed) * (1 - Math.exp(-dt / 0.15));
			for (spawnClock += dt; spawnClock > 0.14; spawnClock -= 0.14) if (particles.length < 30) spawn(false);

			context.clearRect(0, 0, w, h);
			context.fillStyle = context.shadowColor = tint;
			context.shadowBlur = 6 + energy * 10 + pulse * 6;
			for (let i = particles.length - 1; i >= 0; i--) {
				const spark = particles[i];
				spark.life += dt;
				if (spark.life > spark.span) {
					particles.splice(i, 1);
					continue;
				}
				const twinkle = 0.7 + 0.3 * Math.sin((now / 160) * (1 + energy) + spark.phase);
				spark.y += spark.vy * dt * speed;
				if (spark.y < -4) [spark.y, spark.x] = [h + 3, Math.random() * w];
				// fade at the top and bottom edges
				const edge = Math.min(1, Math.max(0, spark.y / 14), Math.max(0, (h - spark.y) / 14));
				context.globalAlpha =
					Math.min(1, Math.sin((spark.life / spark.span) * Math.PI) * (0.9 + energy * 0.25) * twinkle) * edge;
				context.beginPath();
				context.arc(
					spark.x + Math.sin((now / 900) * (1 + energy * 0.8) + spark.phase) * spark.sway,
					spark.y,
					spark.r * twinkle * (1 + energy * 0.35),
					0,
					Math.PI * 2
				);
				context.fill();
			}
			frame = requestAnimationFrame(tick);
		};

		resize();
		for (let i = 0; i < 26; i++) spawn(true);
		const observer = new ResizeObserver(resize);
		observer.observe(sparks);
		frame = requestAnimationFrame(tick);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			context.clearRect(0, 0, w, h);
		};
	});

	const morph = motionValue(untrack(() => (busy ? 1 : 0)));
	const glyphStart = glyphPath(morph.get());
	let morphDirection = untrack(() => (busy ? 1 : -1));

	$effect(() => {
		const stop = morph.on('change', (value) => {
			glyphShape.setAttribute('d', glyphPath(value));
			// the glyph squashes and twists mid-morph
			const bulge = reduce ? 0 : Math.sin(value * Math.PI);
			const sx = 1 - squash * bulge;
			glyph.style.transform = bulge ? `rotate(${morphDirection * tilt * bulge}deg) scale(${sx}, ${1 / sx})` : '';
		});
		return () => {
			stop();
			morph.destroy();
		};
	});

	$effect(() => {
		const target = busy ? 1 : 0;
		morphDirection = busy ? 1 : -1;
		if (morph.get() === target) return;
		const controls = animate(
			morph,
			target,
			reduce ? { duration: 0 } : { duration: morphDuration / 1000, ease: easeInOut }
		);
		return () => controls.stop();
	});

	function setEffort(index: number) {
		const next = Math.max(0, Math.min(efforts.length - 1, index));
		if (next === effortIndex) return;
		effortIndex = next;
		onEffortChange?.(efforts[next]);
	}
	function effortFromPointer(event: PointerEvent & { currentTarget: HTMLElement }) {
		const box = event.currentTarget.getBoundingClientRect();
		const share = (event.clientX - box.left - sliderEdge) / Math.max(1, box.width - 2 * sliderEdge);
		setEffort(Math.round(share * (efforts.length - 1)));
	}
	function onEffortKey(event: KeyboardEvent) {
		const step =
			event.key === 'ArrowRight' || event.key === 'ArrowUp'
				? 1
				: event.key === 'ArrowLeft' || event.key === 'ArrowDown'
					? -1
					: 0;
		if (step) setEffort(effortIndex + step);
		else if (event.key === 'Home') setEffort(0);
		else if (event.key === 'End') setEffort(efforts.length - 1);
		else if (event.key === 'Escape') {
			effortOpen = false;
			focusInput();
		} else return;
		event.preventDefault();
	}
	const stopAt = (index: number) =>
		`calc(${sliderEdge}px + (100% - ${sliderEdge * 2}px) * ${index / Math.max(1, efforts.length - 1)})`;
	const fillAt = (index: number) => (index === efforts.length - 1 ? '100%' : `calc(${stopAt(index)} + 7px)`);

	function pick(row: Row) {
		if (open === 'model') {
			modelKey = row.key;
			modelOpen = false;
			focusInput();
			return;
		}
		const head = token ? draft.slice(0, token.start) : draft;
		if (row.attach) {
			draft = head;
			Promise.resolve(onAttach?.()).then((files) => {
				if (files) attachments = [...attachments, ...(Array.isArray(files) ? files : [files])];
			});
		} else draft = `${head}${open === 'at' ? '@' : ''}${row.name} `;
		plusOpen = false;
		dismissed = false;
		focusInput();
	}

	function send() {
		if (!canSend || busy) return;
		onSend?.(draft.trim(), { attachments: [...attachments], model, effort: level });
		draft = '';
		attachments = [];
		dismissed = false;
		closeMenus();
		focusInput();
	}

	function toggleDictation() {
		if (listening) {
			dictation++;
			listening = false;
			return;
		}
		const run = ++dictation;
		listening = true;
		Promise.resolve(onDictate?.()).then(
			(text) => {
				if (run !== dictation) return;
				listening = false;
				if (text) draft = draft.trim() ? `${draft.trimEnd()} ${text}` : text;
				focusInput();
			},
			() => {
				if (run === dictation) listening = false;
			}
		);
	}

	function onkeydown(event: KeyboardEvent) {
		if (open && list.length) {
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				active = (cursor + (event.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length;
				return;
			}
			if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
				event.preventDefault();
				pick(list[cursor]);
				return;
			}
		}
		if (event.key === 'Escape') {
			if (open) {
				event.preventDefault();
				dismissed = true;
				closeMenus();
			}
			return;
		}
		if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
			event.preventDefault();
			send();
		}
	}

	function toggleMenu(which: 'plus' | 'model' | 'effort') {
		const wasOpen = { plus: plusOpen, model: modelOpen, effort: effortOpen }[which];
		closeMenus();
		active = which === 'model' ? Math.max(0, models.indexOf(model)) : 0;
		if (which === 'plus') plusOpen = !wasOpen;
		else if (which === 'model') modelOpen = !wasOpen;
		else effortOpen = !wasOpen;
		focusInput();
	}
</script>

{#snippet symbol(name: keyof typeof icons, size: number, stroke = 2)}
	<svg
		viewBox="0 0 24 24"
		width={size}
		height={size}
		fill="none"
		stroke="currentColor"
		stroke-width={stroke}
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		{#each icons[name] as d (d)}<path {d} />{/each}
	</svg>
{/snippet}

<div
	bind:this={root}
	class={['prompt-bar', className]}
	data-busy={busy || undefined}
	data-max={maxed || undefined}
	style:--pb-bg={background}
	style:--pb-ink={color}
	style:--pb-menu={menuBackground}
	style:--pb-w="{width}px"
	style:--pb-radius="{radius}px"
	style:--pb-spark={sparkColor}
	style:--pb-press={pressScale}
>
	{#if open}
		<div
			bind:this={menu}
			class="menu"
			role={open === 'effort' ? 'dialog' : 'listbox'}
			aria-label={menuLabel}
			data-kind={open}
		>
			{#if open === 'effort'}
				<div class="effort-head">
					<span class="muted">Daya pikir</span>
					<span class="level">{level}</span>
					<span class="muted hint" title="Daya pikir lebih tinggi berpikir lebih lama sebelum menjawab">
						{@render symbol('help', 14, 1.8)}
					</span>
				</div>
				<div class="effort-scale muted">
					<span>Lebih cepat</span>
					<span>Lebih cerdas</span>
				</div>
				<div
					class="slider"
					role="slider"
					tabindex="0"
					aria-label="Daya pikir"
					aria-valuemin={0}
					aria-valuemax={efforts.length - 1}
					aria-valuenow={effortIndex}
					aria-valuetext={level}
					style:--pb-effort-x={stopAt(effortIndex)}
					style:--pb-effort-fill={fillAt(effortIndex)}
					onpointerdown={(event) => {
						if (event.button !== 0) return;
						capture(event.currentTarget, event.pointerId);
						event.currentTarget.focus({ preventScroll: true });
						effortFromPointer(event);
					}}
					onpointermove={(event) => {
						if (event.buttons & 1) effortFromPointer(event);
					}}
					onkeydown={onEffortKey}
				>
					<span class="slider-fill"></span>
					{#each efforts as label, i (label)}
						<i class="slider-stop" style:left={stopAt(i)}></i>
					{/each}
					<span class="slider-thumb"></span>
				</div>
			{:else}
				<span bind:this={glow} class="glow" aria-hidden="true"></span>
				{#each list as row, i (row.key)}
					<button
						type="button"
						role="option"
						class="row"
						aria-selected={i === cursor}
						onmousedown={(event) => event.preventDefault()}
						onpointerenter={() => (active = i)}
						onclick={() => pick(row)}
					>
						{#if open === 'at'}
							<span class="row-icon">
								{#if typeof row.icon === 'function'}
									{@render row.icon()}
								{:else if row.icon}
									{@render symbol(row.icon, 15, 1.8)}
								{/if}
							</span>
						{/if}
						<span class="row-name">{row.name}</span>
						{#if row.description}<span class="row-description muted">{row.description}</span>{/if}
						{#if open === 'model'}
							<span class="row-tag muted">{row.tag}</span>
							<span class="row-check" data-on={row.key === model?.key || undefined}>
								{@render symbol('check', 13, 2.5)}
							</span>
						{/if}
					</button>
				{/each}
				{#if list.length === 0}
					<div class="empty muted">Tidak ada hasil untuk “{query}”</div>
				{/if}
			{/if}
		</div>
	{/if}

	<div
		class="composer"
		role="presentation"
		data-max={maxed || undefined}
		onpointerdown={(event) => {
			if (event.target === event.currentTarget || event.target === input) closeMenus();
		}}
		onclick={focusInput}
	>
		<canvas bind:this={sparks} class="sparks" aria-hidden="true"></canvas>
		{#if attachments.length > 0}
			<div class="files">
				{#each attachments as file, i (`${file}-${i}`)}
					<span class="file">
						{@render symbol('file', 12)}
						<span class="file-name">{file}</span>
						<button
							type="button"
							class="file-remove"
							aria-label="Hapus {file}"
							onclick={() => (attachments = attachments.filter((_, j) => j !== i))}
						>
							{@render symbol('close', 10, 2.5)}
						</button>
					</span>
				{/each}
			</div>
		{/if}

		<textarea
			bind:this={input}
			rows="1"
			value={draft}
			placeholder={listening ? 'Mendengarkan…' : placeholder}
			aria-label="Pesan"
			oninput={(event) => {
				draft = event.currentTarget.value;
				typing.energy = Math.min(1.6, typing.energy + 0.22);
				typing.strokes = Math.min(4, typing.strokes + 1);
				dismissed = false;
				closeMenus();
				active = 0;
			}}
			onfocus={closeMenus}
			{onkeydown}
		></textarea>

		<div class="bar">
			<button
				type="button"
				class="tool"
				aria-label="Tambah berkas dan sumber"
				aria-expanded={plusOpen}
				data-on={plusOpen || undefined}
				onmousedown={(event) => event.preventDefault()}
				onclick={() => toggleMenu('plus')}
			>
				{@render symbol('plus', 16)}
			</button>
			{#if models.length > 0}
				<button
					type="button"
					class="pick-button"
					aria-label="Pilih model"
					aria-expanded={modelOpen}
					data-on={modelOpen || undefined}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => toggleMenu('model')}
				>
					<span>{model.name}</span>
					{@render symbol('chevron', 12, 2.4)}
				</button>
			{/if}
			{#if efforts.length > 0}
				<button
					type="button"
					class="pick-button"
					aria-label="Pilih daya pikir"
					aria-expanded={effortOpen}
					data-on={effortOpen || undefined}
					data-max={maxed || undefined}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => toggleMenu('effort')}
				>
					{@render symbol('sparkles', 13)}
					<span>{level}</span>
				</button>
			{/if}
			<span class="spacer"></span>
			{#if onDictate}
				<button
					type="button"
					class="tool"
					aria-label={listening ? 'Hentikan dikte' : 'Dikte'}
					aria-pressed={listening}
					data-on={listening || undefined}
					onmousedown={(event) => event.preventDefault()}
					onclick={toggleDictation}
				>
					{#if listening}
						<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>
					{:else}
						{@render symbol('mic', 15)}
					{/if}
				</button>
			{/if}
			<button
				type="button"
				class="send"
				disabled={!armed}
				aria-label={busy ? 'Berhenti' : 'Kirim'}
				data-armed={armed || undefined}
				data-pressed={pressed || undefined}
				onmousedown={(event) => event.preventDefault()}
				onpointerdown={(event) => (pressed = event.button === 0 && armed)}
				onpointerup={() => (pressed = false)}
				onpointercancel={() => (pressed = false)}
				onpointerleave={() => (pressed = false)}
				onclick={() => (busy ? onStop?.() : send())}
			>
				<svg
					bind:this={glyph}
					class="glyph"
					viewBox="0 0 24 24"
					aria-hidden="true"
					fill="currentColor"
					stroke="currentColor"
					stroke-width="2"
					stroke-linejoin="round"
				>
					<path bind:this={glyphShape} d={glyphStart} />
				</svg>
			</button>
		</div>
	</div>
</div>

<style>
	.prompt-bar {
		position: relative;
		width: var(--pb-w);
		max-width: 100%;
		color: var(--pb-ink);
		font-size: 14px;
		line-height: 22px;
	}
	.muted {
		color: color-mix(in srgb, var(--pb-ink) 55%, transparent);
	}

	/* menus */
	.menu {
		position: absolute;
		inset-inline: 0;
		bottom: calc(100% + 8px);
		z-index: 2;
		padding: 4px;
		border-radius: var(--nu-radius-control, 4px);
		background: var(--pb-menu);
		box-shadow:
			0 10px 30px -10px rgb(0 0 0 / 0.35),
			0 1px 2px rgb(0 0 0 / 0.08);
		transform-origin: bottom;
		animation: pop 180ms cubic-bezier(0.23, 1, 0.32, 1) both;
	}
	.menu[data-kind='model'],
	.menu[data-kind='effort'] {
		right: auto;
		transform-origin: bottom left;
	}
	.menu[data-kind='model'] {
		width: 200px;
	}
	.menu[data-kind='effort'] {
		width: 248px;
		padding: 12px 14px 14px;
	}
	.glow {
		position: absolute;
		inset-inline: 4px;
		border-radius: var(--nu-radius-control, 4px);
		background: color-mix(in srgb, var(--pb-ink) 8%, transparent);
		opacity: 0;
		pointer-events: none;
		transition:
			top 220ms cubic-bezier(0.23, 1, 0.32, 1),
			height 220ms cubic-bezier(0.23, 1, 0.32, 1),
			opacity 150ms ease;
	}
	.row {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		height: 36px;
		padding: 0 8px;
		border: 0;
		border-radius: var(--nu-radius-control, 4px);
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		outline: none;
		-webkit-tap-highlight-color: transparent;
	}
	.row-icon {
		display: inline-flex;
		flex: none;
		justify-content: center;
		width: 20px;
		color: color-mix(in srgb, var(--pb-ink) 70%, transparent);
	}
	.row-name {
		flex: none;
		font-size: 13px;
		font-weight: 500;
	}
	.row-description {
		flex: auto;
		min-width: 0;
		overflow: hidden;
		font-size: 12px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.row-tag {
		flex: none;
		margin-left: auto;
		font-size: 11px;
	}
	.row-check {
		display: inline-flex;
		flex: none;
		justify-content: center;
		width: 16px;
		opacity: 0;
	}
	.row-check[data-on] {
		opacity: 1;
	}
	.empty {
		display: flex;
		align-items: center;
		height: 36px;
		padding: 0 8px;
		font-size: 12px;
	}

	/* effort slider */
	.effort-head {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		line-height: 18px;
	}
	.level {
		font-weight: 500;
	}
	.hint {
		display: inline-flex;
		margin-left: auto;
	}
	.effort-scale {
		display: flex;
		justify-content: space-between;
		margin-top: 12px;
		font-size: 12px;
		line-height: 16px;
	}
	.slider {
		position: relative;
		height: 22px;
		margin-top: 8px;
		border-radius: var(--nu-radius-control, 4px);
		background: color-mix(in srgb, var(--pb-ink) 8%, transparent);
		cursor: pointer;
		outline: none;
		touch-action: none;
		user-select: none;
	}
	.slider:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--pb-ink) 45%, transparent);
		outline-offset: 2px;
	}
	.slider-fill {
		position: absolute;
		inset-block: 0;
		left: 0;
		width: var(--pb-effort-fill);
		border-radius: var(--nu-radius-control, 4px);
		background: color-mix(in srgb, var(--pb-ink) 18%, transparent);
		transition:
			width 220ms cubic-bezier(0.23, 1, 0.32, 1),
			background-color 300ms ease;
	}
	.slider-stop {
		position: absolute;
		top: 50%;
		width: 4px;
		height: 4px;
		margin: -2px 0 0 -2px;
		border-radius: 9999px;
		background: color-mix(in srgb, var(--pb-ink) 30%, transparent);
	}
	.slider-thumb {
		position: absolute;
		top: -3px;
		left: var(--pb-effort-x);
		width: 14px;
		height: 28px;
		margin-left: -7px;
		border-radius: var(--nu-radius-control, 4px);
		background: var(--pb-ink);
		box-shadow: 0 2px 6px rgb(0 0 0 / 0.25);
		transition:
			left 220ms cubic-bezier(0.23, 1, 0.32, 1),
			background-color 300ms ease;
	}
	[data-max] .slider-fill {
		background: color-mix(in srgb, var(--pb-spark) 35%, transparent);
	}
	[data-max] .slider-thumb {
		background: var(--pb-spark);
	}

	/* composer */
	.composer {
		position: relative;
		isolation: isolate;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border-radius: var(--pb-radius);
		background: var(--pb-bg);
		cursor: text;
	}
	.composer::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -10;
		border-radius: inherit;
		background: radial-gradient(
			140% 120% at 0% 100%,
			color-mix(in srgb, var(--pb-spark) 26%, transparent),
			transparent 62%
		);
		opacity: 0;
		pointer-events: none;
		transition: opacity 500ms ease;
	}
	.composer[data-max]::before {
		opacity: 1;
	}
	.sparks {
		position: absolute;
		inset: 0;
		z-index: -10;
		width: 100%;
		height: 100%;
		border-radius: inherit;
		pointer-events: none;
	}
	.files {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.file {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 26px;
		padding: 0 4px 0 8px;
		border-radius: var(--nu-radius-control, 4px);
		background: color-mix(in srgb, var(--pb-ink) 8%, transparent);
		font-size: 12px;
		animation: pop 200ms cubic-bezier(0.23, 1, 0.32, 1) both;
	}
	.file-name {
		max-width: 144px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.file-remove {
		display: inline-grid;
		place-items: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border: 0;
		border-radius: var(--nu-radius-control, 4px);
		background: transparent;
		color: inherit;
		opacity: 0.6;
		cursor: pointer;
		outline: none;
		transition:
			opacity 120ms ease,
			background-color 120ms ease;
	}
	.file-remove:hover,
	.file-remove:focus-visible {
		background: color-mix(in srgb, var(--pb-ink) 10%, transparent);
		opacity: 1;
	}
	textarea {
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: 14px;
		line-height: 22px;
		overflow-wrap: anywhere;
		resize: none;
		outline: none;
	}
	textarea::placeholder {
		color: color-mix(in srgb, var(--pb-ink) 45%, transparent);
	}
	@media (pointer: coarse) {
		textarea {
			font-size: 16px;
		}
	}

	/* toolbar */
	.bar {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.spacer {
		flex: auto;
	}
	.tool,
	.pick-button,
	.send {
		flex: none;
		height: 28px;
		padding: 0;
		border: 0;
		border-radius: var(--nu-radius-control, 4px);
		font: inherit;
		cursor: pointer;
		outline: none;
		user-select: none;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}
	.tool:focus-visible,
	.pick-button:focus-visible,
	.send:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--pb-ink) 45%, transparent);
		outline-offset: 1px;
	}
	.tool,
	.pick-button {
		background: transparent;
		transition:
			background-color 150ms ease,
			color 150ms ease,
			transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	.tool {
		display: inline-grid;
		place-items: center;
		width: 28px;
		color: color-mix(in srgb, var(--pb-ink) 60%, transparent);
	}
	.tool:active {
		transform: scale(0.94);
	}
	.pick-button {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 0 8px;
		color: color-mix(in srgb, var(--pb-ink) 70%, transparent);
		font-size: 12px;
		font-weight: 500;
	}
	.tool[data-on],
	.pick-button[data-on] {
		background: color-mix(in srgb, var(--pb-ink) 8%, transparent);
		color: var(--pb-ink);
	}
	@media (hover: hover) and (pointer: fine) {
		.tool:hover,
		.pick-button:hover {
			background: color-mix(in srgb, var(--pb-ink) 8%, transparent);
			color: var(--pb-ink);
		}
	}
	.pick-button[data-max] {
		color: var(--pb-spark) !important;
	}
	.eq {
		display: flex;
		align-items: center;
		gap: 2.5px;
		height: 14px;
	}
	.eq i {
		display: block;
		width: 2.5px;
		height: 100%;
		border-radius: 9999px;
		background: currentColor;
		transform-origin: center;
		animation: eq 900ms ease-in-out infinite;
	}
	.eq i:nth-child(2) {
		animation-delay: 150ms;
	}
	.eq i:nth-child(3) {
		animation-delay: 300ms;
	}
	.send {
		position: relative;
		display: inline-grid;
		place-items: center;
		width: 28px;
		background: color-mix(in srgb, var(--pb-ink) 12%, var(--pb-bg));
		color: color-mix(in srgb, var(--pb-ink) 55%, var(--pb-bg));
		transition:
			background-color 200ms ease,
			color 200ms ease,
			transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	.send:disabled {
		cursor: default;
	}
	.send[data-armed] {
		background: var(--pb-ink);
		color: var(--pb-bg);
	}
	.send[data-pressed] {
		transform: scale(var(--pb-press));
	}
	.glyph {
		display: block;
		width: 16px;
		height: 16px;
		transform-origin: center;
	}

	@keyframes pop {
		from {
			opacity: 0;
			transform: translateY(4px) scale(0.98);
		}
	}
	@keyframes eq {
		0%,
		100% {
			transform: scaleY(0.35);
		}
		50% {
			transform: scaleY(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.menu,
		.file {
			animation: none;
		}
		.glow {
			transition: opacity 150ms ease;
		}
		.slider-fill,
		.slider-thumb {
			transition: background-color 300ms ease;
		}
		.tool:active,
		.send[data-pressed] {
			transform: none;
		}
	}
</style>
