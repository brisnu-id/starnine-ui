<script module lang="ts">
	import { googleFonts } from './googleFonts.js';

	const fonts = Object.keys(googleFonts)
		.sort((a, b) => Number(b === 'Geist') - Number(a === 'Geist'))
		.map((label) => ({
			label,
			value: label === 'Geist' ? '' : label
		}));
	function loadFont(family: string) {
		if (!Object.hasOwn(googleFonts, family)) return;
		const id = 'nu-google-font-' + family.replaceAll(' ', '_');
		if (document.getElementById(id)) return;
		const link = document.createElement('link');
		link.id = id;
		link.rel = 'stylesheet';
		link.href =
			'https://fonts.googleapis.com/css2?family=' +
			encodeURIComponent(family).replaceAll('%20', '+') +
			googleFonts[family] +
			'&display=swap';
		link.onerror = () => link.remove();
		document.head.append(link);
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import TiptapImage from '@tiptap/extension-image';
	import Picture from '@lucide/svelte/icons/image';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { NodeSelection, type Transaction } from '@tiptap/pm/state';
	import More from '@lucide/svelte/icons/ellipsis';
	import Combobox from './Combobox.svelte';
	import Select from './Select.svelte';
	import { Editor, Extension } from '@tiptap/core';
	import StarterKit from '@tiptap/starter-kit';
	import Bold from '@lucide/svelte/icons/bold';
	import Italic from '@lucide/svelte/icons/italic';
	import Underline from '@lucide/svelte/icons/underline';
	import Strike from '@lucide/svelte/icons/strikethrough';
	import List from '@lucide/svelte/icons/list';
	import Ordered from '@lucide/svelte/icons/list-ordered';
	import Quote from '@lucide/svelte/icons/quote';
	import Link from '@lucide/svelte/icons/link';
	import Undo from '@lucide/svelte/icons/undo-2';
	import Redo from '@lucide/svelte/icons/redo-2';

	import { TextStyleKit } from '@tiptap/extension-text-style';
	import TextAlign from '@tiptap/extension-text-align';
	import { TaskList, TaskItem } from '@tiptap/extension-list';
	import Subscript from '@tiptap/extension-subscript';
	import Superscript from '@tiptap/extension-superscript';
	import Left from '@lucide/svelte/icons/text-align-start';
	import Center from '@lucide/svelte/icons/text-align-center';
	import Right from '@lucide/svelte/icons/text-align-end';
	import Justify from '@lucide/svelte/icons/text-align-justify';
	import Tasks from '@lucide/svelte/icons/list-todo';
	import Clear from '@lucide/svelte/icons/remove-formatting';
	import Baseline from '@lucide/svelte/icons/baseline';
	import Marker from '@lucide/svelte/icons/highlighter';
	import Sub from '@lucide/svelte/icons/subscript';
	import Super from '@lucide/svelte/icons/superscript';
	import Code from '@lucide/svelte/icons/code';

	const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'];
	const imageExtension = TiptapImage.extend({
		addAttributes() {
			return {
				...this.parent?.(),
				alignment: {
					default: 'left',
					parseHTML: (element: HTMLElement) => element.dataset.align ?? 'left',
					renderHTML: ({ alignment, width }) => {
						const align =
							alignment === 'right' ? 'right' : alignment === 'center' ? 'center' : 'left';
						const margin =
							align === 'right' ? '0 0 0 auto' : align === 'center' ? '0 auto' : '0 auto 0 0';
						const size = Number(width) > 0 ? Number(width) + 'px' : 'auto';
						return {
							'data-align': align,
							style: `display:block;max-width:100%;width:${size};height:auto;margin:${margin}`
						};
					}
				}
			};
		}
	}).configure({
		allowBase64: true,
		resize: {
			enabled: true,
			directions: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
			alwaysPreserveAspectRatio: true,
			minWidth: 24,
			minHeight: 24
		}
	});
	let imageInput: HTMLInputElement;
	let imageError = $state('');
	function readImage(file: File) {
		return new Promise<string>((resolve, reject) => {
			const reader = new FileReader();
			reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
			reader.onload = () => {
				const src = reader.result;
				if (typeof src !== 'string') return reject(new Error('Invalid image data'));
				const img = new Image();
				img.onload = () => resolve(src);
				img.onerror = () => reject(new Error('Invalid image'));
				img.src = src;
			};
			reader.readAsDataURL(file);
		});
	}
	async function insertImages(instance: Editor, files: File[]) {
		if (!files.length || !instance.isEditable) return;
		imageError = '';
		if (files.some((file) => !imageTypes.includes(file.type))) {
			imageError = 'Pilih gambar PNG, JPEG, WebP, GIF, atau AVIF.';
			return;
		}
		// Keep the insertion point in sync while the file is being decoded.
		let bookmark = instance.state.selection.getBookmark();
		function track({ transaction }: { transaction: Transaction }) {
			bookmark = bookmark.map(transaction.mapping);
		}
		instance.on('transaction', track);
		try {
			const images = await Promise.all(
				files.map(async (file) => ({
					type: 'image',
					attrs: { src: await readImage(file), alt: file.name.replace(/\.[^.]+$/, '') }
				}))
			);
			if (instance.isDestroyed || !instance.isEditable) return;
			const { from, to } = bookmark.resolve(instance.state.doc);
			instance.chain().focus().insertContentAt({ from, to }, images).run();
		} catch {
			imageError = 'Gambar tidak bisa dibaca. Coba berkas lain.';
		} finally {
			instance.off('transaction', track);
		}
	}
	function pasteImage(event: ClipboardEvent) {
		if (!editor?.isEditable) return false;
		const images = Array.from(event.clipboardData?.files ?? []).filter((file) =>
			file.type.startsWith('image/')
		);
		if (!images.length) return false;
		void insertImages(editor, images);
		return true;
	}
	function resizeImage(instance: Editor, percent: number) {
		const container = instance.view.dom.querySelector<HTMLElement>(
			'[data-resize-container].ProseMirror-selectednode'
		);
		if (!container) return;
		const width = Math.round((container.clientWidth * percent) / 100);
		instance.chain().focus().updateAttributes('image', { width, height: null }).run();
	}
	const levels = [1, 2, 3, 4, 5, 6] as const;
	const blockOptions = [
		{ value: '0', label: 'Paragraf' },
		...levels.map((level) => ({ value: String(level), label: 'Judul ' + level })),
		{ value: 'code', label: 'Blok kode' }
	];
	const sizes = [
		{ value: '', label: 'Auto' },
		...[10, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 56, 64, 72].map((n) => ({
			value: n + 'px',
			label: String(n)
		}))
	];
	const spacing = [
		{ value: '', label: 'Auto' },
		...['1', '1.15', '1.5', '1.75', '2', '2.5', '3'].map((value) => ({ value, label: value }))
	];
	const colors = [
		'#111827',
		'#475569',
		'#94a3b8',
		'#cbd5e1',
		'#e2e8f0',
		'#ffffff',
		'#b91c1c',
		'#c2410c',
		'#a16207',
		'#047857',
		'#1d4ed8',
		'#7e22ce',
		'#ef4444',
		'#f97316',
		'#facc15',
		'#22c55e',
		'#3b82f6',
		'#a855f7',
		'#fecaca',
		'#fed7aa',
		'#fef08a',
		'#bbf7d0',
		'#bfdbfe',
		'#e9d5ff'
	];
	let expanded = $state(false);
	let palette = $state<'color' | 'backgroundColor' | null>(null);
	const blocks = ['paragraph', 'heading'];
	// Apply spacing to whole paragraphs, even with a collapsed selection.
	const paragraphSpacing = Extension.create({
		name: 'paragraphSpacing',
		addGlobalAttributes() {
			return [
				{
					types: blocks,
					attributes: {
						lineHeight: {
							default: null,
							parseHTML: (node: HTMLElement) =>
								spacing.find((item) => item.value === node.style.lineHeight)?.value || null,
							renderHTML: ({ lineHeight }) =>
								lineHeight ? { style: 'line-height: ' + String(lineHeight) } : {}
						}
					}
				}
			];
		}
	});
	function setSpacing(e: Editor, value: string) {
		e.chain()
			.focus()
			.updateAttributes('paragraph', { lineHeight: value || null })
			.updateAttributes('heading', { lineHeight: value || null })
			.run();
	}
	function setColor(e: Editor, color: string) {
		const chain = e.chain().focus();
		if (palette === 'color') (color ? chain.setColor(color) : chain.unsetColor()).run();
		else (color ? chain.setBackgroundColor(color) : chain.unsetBackgroundColor()).run();
		palette = null;
	}
	interface Props {
		/** HTML. Nilai kosong disimpan sebagai string kosong. */
		value?: string;
		name?: string;
		label?: string;
		placeholder?: string;
		disabled?: boolean;
		readonly?: boolean;
	}

	let {
		value = $bindable(''),
		name,
		label = 'Isi artikel',
		placeholder = 'Mulai menulis…',
		disabled = false,
		readonly = false
	}: Props = $props();
	let editor = $state.raw<Editor>();
	let locked = $derived(disabled || readonly);
	let href = $state<string | null>(null);
	let linkInput: HTMLInputElement;
	let revision = $state(0);

	function fontName(value: unknown) {
		return (typeof value === 'string' ? value : '')
			.replace(/['"]/g, '')
			.replace(/^(Sora|Geist Mono) Variable$/, '$1');
	}
	function loadDocumentFonts(instance: Editor) {
		instance.state.doc.descendants((node) => {
			for (const mark of node.marks)
				if (mark.type.name === 'textStyle' && mark.attrs.fontFamily)
					loadFont(fontName(mark.attrs.fontFamily));
		});
	}
	function changeFont(instance: Editor, family: string) {
		if (family) {
			loadFont(family);
			instance.chain().focus().setFontFamily(family).run();
		} else instance.chain().focus().unsetFontFamily().run();
	}
	function mount(element: HTMLElement) {
		const instance = untrack(
			() =>
				new Editor({
					element,
					content: value,
					editable: !locked,
					extensions: [
						imageExtension,
						TextStyleKit.configure({ lineHeight: false }),
						TextAlign.configure({ types: blocks }),
						paragraphSpacing,
						TaskList,
						TaskItem.configure({ nested: true }),
						Subscript,
						Superscript,
						StarterKit.configure({
							link: { openOnClick: false, defaultProtocol: 'https' }
						})
					],
					onTransaction: ({ editor, transaction }) => {
						revision = untrack(() => revision) + 1;
						if (transaction.docChanged) loadDocumentFonts(editor);
					},
					onUpdate: ({ editor }) => {
						value = editor.isEmpty ? '' : editor.getHTML();
					}
				})
		);
		loadDocumentFonts(instance);
		editor = instance;
		return () => instance.destroy();
	}

	function syncContent() {
		if (!editor) return;
		if (value !== (editor.isEmpty ? '' : editor.getHTML()))
			editor.commands.setContent(value, { emitUpdate: false });
	}
	function syncAttributes() {
		if (!editor) return;
		editor.setEditable(!locked, false);
		editor.setOptions({
			editorProps: {
				handlePaste: (_view, event) => pasteImage(event),
				attributes: {
					role: 'textbox',
					'aria-label': label,
					'aria-multiline': 'true',
					'aria-readonly': String(readonly),
					'aria-disabled': String(disabled),
					'data-placeholder': placeholder,
					tabindex: disabled ? '-1' : '0'
				}
			}
		});
	}
	$effect(syncContent);
	$effect(syncAttributes);

	function toolbar(e: Editor) {
		const chain = () => e.chain().focus();
		const mark = (icon: typeof Bold, label: string, name: string, run: () => void) => ({
			icon,
			label,
			active: e.isActive(name),
			run
		});
		const align = (icon: typeof Left, label: string, textAlign: string) => ({
			icon,
			label,
			active:
				e.isActive({ textAlign }) ||
				(textAlign === 'left' &&
					!e.getAttributes(e.isActive('heading') ? 'heading' : 'paragraph').textAlign),
			run: () => chain().setTextAlign(textAlign).run()
		});
		return {
			history: [
				{ icon: Undo, label: 'Urungkan', off: !e.can().undo(), run: () => chain().undo().run() },
				{ icon: Redo, label: 'Ulangi', off: !e.can().redo(), run: () => chain().redo().run() }
			],
			marks: [
				mark(Bold, 'Tebal', 'bold', () => chain().toggleBold().run()),
				mark(Italic, 'Miring', 'italic', () => chain().toggleItalic().run()),
				mark(Underline, 'Garis bawah', 'underline', () => chain().toggleUnderline().run()),
				mark(Strike, 'Coret', 'strike', () => chain().toggleStrike().run())
			],
			scripts: [
				mark(Super, 'Superskrip', 'superscript', () =>
					chain().unsetSubscript().toggleSuperscript().run()
				),
				mark(Sub, 'Subskrip', 'subscript', () =>
					chain().unsetSuperscript().toggleSubscript().run()
				),
				mark(Code, 'Kode', 'code', () => chain().toggleCode().run())
			],
			alignment: [
				align(Left, 'Rata kiri', 'left'),
				align(Center, 'Rata tengah', 'center'),
				align(Right, 'Rata kanan', 'right'),
				align(Justify, 'Rata kiri kanan', 'justify')
			],
			lists: [
				mark(List, 'Daftar berpoin', 'bulletList', () => chain().toggleBulletList().run()),
				mark(Ordered, 'Daftar bernomor', 'orderedList', () => chain().toggleOrderedList().run()),
				mark(Tasks, 'Daftar centang', 'taskList', () => chain().toggleTaskList().run())
			],
			insert: [
				{
					icon: Picture,
					label: 'Sisipkan gambar',
					run: () => {
						href = null;
						palette = null;
						imageInput.click();
					}
				},
				mark(Quote, 'Kutipan', 'blockquote', () => chain().toggleBlockquote().run()),
				mark(Link, 'Tautan', 'link', () => {
					palette = null;
					href = href === null ? String(e.getAttributes('link').href ?? '') : null;
				}),
				{
					icon: Clear,
					label: 'Hapus format',
					run: () =>
						chain()
							.unsetAllMarks()
							.clearNodes()
							.unsetTextAlign()
							.resetAttributes('paragraph', 'lineHeight')
							.run()
				}
			]
		};
	}
	type Tool = {
		icon: typeof Bold;
		label: string;
		active?: boolean;
		off?: boolean;
		run: () => void;
	};
	let viewState = $derived.by(() => {
		// Tiptap mutates its editor in place, including on selection changes.
		void revision;
		if (!editor) return;
		const style = editor.getAttributes('textStyle');
		const paragraph = editor.getAttributes(editor.isActive('heading') ? 'heading' : 'paragraph');
		return {
			font: fontName(style.fontFamily),
			size: String(style.fontSize ?? ''),
			spacing: String(paragraph.lineHeight ?? ''),
			color: String(style.color ?? '#222222'),
			backgroundColor: String(style.backgroundColor ?? '#facc15'),
			tools: toolbar(editor),
			image:
				editor.state.selection instanceof NodeSelection &&
				editor.state.selection.node.type.name === 'image'
					? String(editor.getAttributes('image').alignment ?? 'left')
					: null,
			level: editor.isActive('codeBlock') ? 'code' : String(paragraph.level ?? 0),
			empty: editor.isEmpty
		};
	});

	function changeBlock(e: Editor, value: string) {
		const level = levels.find((n) => String(n) === value);
		const chain = e.chain().focus();
		if (value === 'code') chain.setCodeBlock().run();
		else if (level) chain.setHeading({ level }).run();
		else chain.setParagraph().run();
	}
	function saveLink(e: Editor, input: HTMLInputElement) {
		const url = input.value.trim();
		if (url && (!URL.canParse(url) || !/^https?:\/\//i.test(url))) {
			input.setCustomValidity('Masukkan alamat lengkap dengan https:// atau http://.');
			input.reportValidity();
			return;
		}
		const chain = e.chain().focus().extendMarkRange('link');
		if (!url) chain.unsetLink().run();
		else if (e.state.selection.empty && !e.isActive('link'))
			chain
				.insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] })
				.run();
		else chain.setLink({ href: url }).run();
		href = null;
	}
</script>

{#snippet group(tools: Tool[])}
	<div class="cluster">
		{#each tools as tool (tool.label)}
			<button
				type="button"
				title={tool.label}
				aria-label={tool.label}
				aria-pressed={tool.active}
				disabled={tool.off}
				onmousedown={(event) => event.preventDefault()}
				onclick={tool.run}
			>
				<tool.icon size={17} strokeWidth={2} />
			</button>
		{/each}
	</div>
{/snippet}
<div class="editor" class:disabled data-empty={viewState?.empty}>
	{#if editor && viewState && !locked}
		{@const instance = editor}
		<div class="bar" role="group" aria-label="Format teks">
			{@render group(viewState.tools.history)}
			<Select
				aria-label="Gaya teks"
				size="sm"
				--nu-select-width="7.25rem"
				options={blockOptions}
				bind:value={() => viewState?.level ?? '0', (v) => changeBlock(instance, v)}
			/>
			<div class="font-picker">
				<Combobox
					aria-label="Jenis huruf"
					search="Cari Google Fonts…"
					empty="Font tidak ditemukan"
					placeholder="Geist"
					options={fonts}
					bind:value={() => viewState?.font ?? '', (family) => changeFont(instance, family)}
				/>
			</div>
			<Select
				aria-label="Ukuran huruf (px)"
				title="Ukuran huruf (px)"
				size="sm"
				--nu-select-width="5rem"
				options={sizes}
				bind:value={
					() => viewState?.size ?? '',
					(v) =>
						v
							? instance.chain().focus().setFontSize(v).run()
							: instance.chain().focus().unsetFontSize().run()
				}
			/>
			{@render group(viewState.tools.marks)}
			<div class="cluster">
				{#each [{ key: 'color', label: 'Warna teks', icon: Baseline }, { key: 'backgroundColor', label: 'Stabilo', icon: Marker }] as item (item.key)}
					<button
						type="button"
						class="color"
						title={item.label}
						aria-label={item.label}
						aria-expanded={palette === item.key}
						onclick={() => {
							href = null;
							palette =
								palette === item.key ? null : item.key === 'color' ? 'color' : 'backgroundColor';
						}}
					>
						<item.icon size={17} /><span
							style:background={item.key === 'color' ? viewState.color : viewState.backgroundColor}
						></span>
					</button>
				{/each}
			</div>
			<button
				class="more"
				type="button"
				aria-expanded={expanded}
				aria-label="Format lainnya"
				title="Format lainnya"
				onclick={() => (expanded = !expanded)}
			>
				<More size={18} />
			</button>
		</div>

		<input
			type="file"
			hidden
			multiple
			accept={imageTypes.join(',')}
			aria-label="Pilih gambar"
			{@attach (node: HTMLInputElement) => {
				imageInput = node;
			}}
			onchange={(event) => {
				const input = event.currentTarget;
				void insertImages(instance, Array.from(input.files ?? []));
				input.value = '';
			}}
		/>
		{#if viewState.image}
			<div class="bar secondary expanded image-tools" role="group" aria-label="Format gambar">
				<div class="cluster">
					{#each [{ icon: Left, label: 'Rata kiri', value: 'left' }, { icon: Center, label: 'Rata tengah', value: 'center' }, { icon: Right, label: 'Rata kanan', value: 'right' }] as option (option.value)}
						<button
							type="button"
							aria-label={option.label}
							title={option.label}
							aria-pressed={viewState.image === option.value}
							onmousedown={(event) => event.preventDefault()}
							onclick={() =>
								instance
									.chain()
									.focus()
									.updateAttributes('image', { alignment: option.value })
									.run()}
						>
							<option.icon size={15} />
						</button>
					{/each}
				</div>
				<div class="cluster">
					{#each [25, 50, 75, 100] as percent (percent)}
						<button
							type="button"
							title={'Lebar gambar ' + percent + '%'}
							onclick={() => resizeImage(instance, percent)}
						>
							{percent}%
						</button>
					{/each}
				</div>
				<div class="cluster">
					<button
						type="button"
						title="Sisipkan gambar"
						aria-label="Sisipkan gambar"
						onclick={() => imageInput.click()}
					>
						<Picture size={15} />
					</button>
					<button
						type="button"
						title="Hapus gambar"
						aria-label="Hapus gambar"
						onclick={() => instance.chain().focus().deleteSelection().run()}
					>
						<Trash size={15} />
					</button>
				</div>
			</div>
		{:else}
			<div class="bar secondary" class:expanded role="group" aria-label="Format paragraf">
				{@render group(viewState.tools.alignment)}
				<div class="cluster spacing" title="Spasi baris">
					<span aria-hidden="true">
						<svg
							width="17"
							height="17"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path d="M5 3v18M2 6l3-3 3 3M2 18l3 3 3-3M12 5h10M12 12h10M12 19h10" />
						</svg>
					</span>
					<Select
						aria-label="Spasi baris"
						size="sm"
						--nu-select-width="5.25rem"
						options={spacing}
						bind:value={() => viewState?.spacing ?? '', (v) => setSpacing(instance, v)}
					/>
				</div>
				{@render group(viewState.tools.lists)}
				{@render group(viewState.tools.scripts)}
				{@render group(viewState.tools.insert)}
			</div>
		{/if}
		{#if imageError}<div role="alert" class="bar">
				{imageError}<button type="button" onclick={() => (imageError = '')}>Tutup</button>
			</div>{/if}
		{#if palette}
			<div class="bar palette" role="group" aria-label="Palet warna">
				<span>{palette === 'color' ? 'Warna teks' : 'Stabilo'}</span>
				<div class="swatches">
					{#each colors as color (color)}
						<button
							type="button"
							title={color}
							aria-label={color}
							style:background={color}
							onclick={() => setColor(instance, color)}
						></button>
					{/each}
				</div>
				<input
					aria-label="Warna khusus"
					type="color"
					onchange={(event) => setColor(instance, event.currentTarget.value)}
				/>
				<button type="button" onclick={() => setColor(instance, '')}>Reset</button>
				<button
					type="button"
					onclick={() => {
						palette = null;
						instance.commands.focus();
					}}
				>
					Tutup
				</button>
			</div>
		{/if}
		{#if href !== null}
			<div class="bar">
				<input
					type="url"
					aria-label="Alamat tautan"
					placeholder="https://"
					value={href}
					{@attach (node: HTMLInputElement) => {
						linkInput = node;
						node.focus();
						node.select();
					}}
					oninput={(e) => e.currentTarget.setCustomValidity('')}
					onkeydown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault();
							saveLink(instance, e.currentTarget);
						}
						if (e.key === 'Escape') {
							e.stopPropagation();
							href = null;
							instance.commands.focus();
						}
					}}
				/>
				<button type="button" onclick={() => saveLink(instance, linkInput)}> Terapkan </button>
				{#if instance.isActive('link')}<button
						type="button"
						onclick={() => {
							instance.chain().focus().extendMarkRange('link').unsetLink().run();
							href = null;
						}}
					>
						Hapus
					</button>{/if}
				<button
					type="button"
					onclick={() => {
						href = null;
						instance.commands.focus();
					}}
				>
					Batal
				</button>
			</div>
		{/if}
	{/if}
	<div class="body" {@attach mount}></div>
	{#if name}<input type="hidden" {name} {value} {disabled} />{/if}
</div>

<style>
	.editor {
		width: 100%;
		container-type: inline-size;
		min-width: 0;
		box-sizing: border-box;
		border: 1px solid var(--nu-line-strong);
		border-radius: 4px;
		background: var(--nu-canvas);
		color: var(--nu-ink);
		text-align: left;
	}
	.editor:focus-within {
		border-color: var(--nu-primary);
		box-shadow: 0 0 0 3px var(--nu-brand-50);
	}
	.disabled {
		opacity: 0.55;
	}
	.bar {
		display: flex;
		gap: 4px;
		align-items: center;
		flex-wrap: wrap;
		padding: 7px 8px;
		border-bottom: 1px solid var(--nu-line);
	}
	.font-picker {
		width: 8rem;
		max-width: 100%;
	}
	.font-picker :global(.nu-combobox-trigger) {
		padding: 7px 30px 7px 12px;
		font-size: 14px;
		line-height: 20px;
		background-position: right 10px center;
	}
	.font-picker :global(.nu-combobox-panel) {
		width: min(16rem, 90cqw);
		max-width: 90vw;
	}
	.font-picker :global(.nu-combobox-option) {
		padding: 8px 12px;
		font-size: 14px;
		line-height: 20px;
	}
	@container (max-width:480px) {
		.font-picker :global(.nu-combobox-panel) {
			width: min(14rem, 85cqw);
		}
	}
	.cluster {
		display: flex;
		align-items: center;
		gap: 1px;
		color: var(--nu-ink-soft);
	}
	.cluster + .cluster {
		padding-left: 4px;
		border-left: 1px solid var(--nu-line);
	}
	.secondary {
		padding: 3px 8px;
		background: var(--nu-stone);
	}
	.secondary button {
		min-width: 28px;
		min-height: 28px;
		padding: 4px;
	}
	.secondary :global(svg) {
		width: 15px;
		height: 15px;
	}
	.spacing {
		position: relative;
	}
	.spacing > span {
		position: absolute;
		inset-inline-start: calc(50% - 33px);
		display: flex;
		pointer-events: none;
		z-index: 1;
	}
	.spacing :global(.select[data-size='sm'] .nu-combobox-trigger) {
		padding: 3px 22px 3px 26px;
		font-size: 13px;
		background-size: 14px;
		border-color: transparent;
		border-radius: 4px;
		outline-offset: -2px;
		background-color: transparent;
		background-position: right 6px center;
		font-weight: 500;
		font-variant-numeric: tabular-nums;
		color: inherit;
	}
	.spacing:has(:global([aria-expanded='true'])) > span,
	.spacing :global(.select[data-size='sm'] .nu-combobox-trigger[aria-expanded='true']) {
		color: var(--nu-brand-900);
	}
	.spacing :global(.nu-combobox-trigger:hover) {
		background-color: var(--nu-canvas);
	}
	.spacing :global(.nu-combobox-trigger[aria-expanded='true']) {
		background-color: var(--nu-brand-50);
	}
	.spacing :global(.nu-combobox-panel) {
		min-width: 7rem;
	}

	.color {
		gap: 1px;
	}
	.color span {
		width: 18px;
		height: 3px;
		border-radius: 1px;
	}
	.palette {
		font-size: 13px;
		gap: 8px;
	}
	.swatches {
		display: grid;
		grid-template-columns: repeat(12, 22px);
		gap: 3px;
	}
	.swatches button {
		min-height: 22px;
		min-width: 22px;
		border: 1px solid var(--nu-line-strong);
		border-radius: 50%;
	}
	.swatches button:hover {
		outline: 2px solid var(--nu-ink);
		outline-offset: 1px;
	}
	.palette input {
		width: 32px;
		height: 32px;
		padding: 0;
		cursor: pointer;
	}
	button.more {
		display: none;
	}
	@container (max-width:620px) {
		button.more {
			display: grid;
		}
		.secondary:not(.expanded) {
			display: none;
		}
	}
	@container (max-width:480px) {
		.bar {
			padding: 6px;
			gap: 4px;
		}
		.cluster + .cluster {
			border: 0;
			padding: 0;
		}
		.swatches {
			grid-template-columns: repeat(6, 26px);
		}
		.swatches button {
			min-height: 26px;
		}
		.body :global(.tiptap) {
			padding: 16px;
		}
	}
	button,
	input[type='url'] {
		font: inherit;
		font-size: 14px;
		color: var(--nu-ink-soft);
		background: transparent;
		border: 0;
		border-radius: 6px;
		padding: 6px;
		min-height: 34px;
	}
	button {
		cursor: pointer;
		display: grid;
		place-items: center;
		min-width: 32px;
	}
	button:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.cluster button {
		border-radius: 4px;
	}
	button:enabled:where(:not([aria-pressed='true'])):hover {
		background-color: var(--nu-line);
	}
	button[aria-pressed='true'] {
		background-color: var(--nu-brand-800);
		color: var(--nu-on-primary);
	}
	input[type='url'] {
		flex: 1;
		min-width: 100px;
		border: 1px solid var(--nu-line-strong);
	}
	.image-tools button {
		font-size: 12px;
	}
	.body :global([data-resize-wrapper]) {
		max-width: 100%;
		min-width: 0;
	}
	.body :global([data-resize-container]:has(img[data-align='center'])) {
		justify-content: center;
	}
	.body :global([data-resize-container]:has(img[data-align='right'])) {
		justify-content: flex-end;
	}
	.body :global([data-resize-wrapper] img) {
		height: auto !important;
		max-width: 100%;
		cursor: pointer;
	}
	.body :global(.ProseMirror-selectednode [data-resize-wrapper]) {
		outline: 2px solid var(--nu-primary);
		outline-offset: 1px;
	}
	.body :global([data-resize-handle]) {
		display: none;
		width: 12px;
		height: 12px;
		background: var(--nu-primary);
		border: 2px solid var(--nu-canvas);
		border-radius: 3px;
		touch-action: none;
		z-index: 1;
	}
	.body :global(.ProseMirror-selectednode [data-resize-handle]) {
		display: block;
	}
	.body :global([data-resize-handle='top-left']) {
		transform: translate(-50%, -50%);
		cursor: nwse-resize;
	}
	.body :global([data-resize-handle='top-right']) {
		transform: translate(50%, -50%);
		cursor: nesw-resize;
	}
	.body :global([data-resize-handle='bottom-left']) {
		transform: translate(-50%, 50%);
		cursor: nesw-resize;
	}
	.body :global([data-resize-handle='bottom-right']) {
		transform: translate(50%, 50%);
		cursor: nwse-resize;
	}
	.body :global(.tiptap) {
		outline: none;
		min-height: var(--nu-editor-height, 12rem);
		padding: 20px 24px;
		font-size: 16px;
		line-height: 1.65;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.body :global(.tiptap > *) {
		margin: 0;
	}
	.body :global(.tiptap > * + *) {
		margin-top: 0.85em;
	}
	.body :global(:is(h1, h2, h3, h4, h5, h6)) {
		font-weight: 650;
		line-height: 1.25;
		letter-spacing: -0.03em;
	}
	.body :global(h1) {
		font-size: 1.75em;
	}
	.body :global(h2) {
		font-size: 1.45em;
	}
	.body :global(h3) {
		font-size: 1.2em;
	}

	.body :global(h4) {
		font-size: 1.1em;
	}
	.body :global(h5) {
		font-size: 1em;
	}
	.body :global(h6) {
		font-size: 0.9em;
	}
	.body :global(ul[data-type='taskList']) {
		list-style: none;
		padding-left: 0;
	}
	.body :global(ul[data-type='taskList'] > li) {
		display: flex;
		gap: 10px;
	}
	.body :global(ul[data-type='taskList'] > li > div) {
		flex: 1;
		min-width: 0;
	}
	.body :global(input[type='checkbox']) {
		accent-color: var(--nu-primary);
	}
	.body :global(li[data-checked='true'] > div > p) {
		text-decoration: line-through;
		color: var(--nu-muted);
	}
	.body :global(:not(pre) > code) {
		background: var(--nu-stone);
		font-family: var(--nu-font-mono);
		padding: 1px 4px;
		border-radius: 4px;
	}
	.body :global(ul) {
		list-style: disc;
		padding-left: 1.5em;
	}
	.body :global(ol) {
		list-style: decimal;
		padding-left: 1.5em;
	}
	.body :global(blockquote) {
		padding: 10px 16px;
		border-left: 3px solid var(--nu-primary);
		color: var(--nu-brand-900);
		background: var(--nu-brand-50);
	}
	.body :global(a) {
		color: var(--nu-link);
		text-decoration: underline;
	}
	.body :global(pre) {
		overflow: auto;
		background: var(--nu-stone);
		padding: 12px;
	}
	[data-empty='true'] .body :global(.tiptap)::before {
		content: attr(data-placeholder);
		float: left;
		height: 0;
		pointer-events: none;
		color: var(--nu-muted);
	}
</style>
