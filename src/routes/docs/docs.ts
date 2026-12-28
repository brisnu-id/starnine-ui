// The docs pages, the .md pages and llms.txt are all built from this list.
import type { Language } from './highlight.server';
import { FOLDER, components, items, ported, svelteComponents } from '../r/registry';

const examples = import.meta.glob<string>('./examples/*.svelte', {
	query: '?raw',
	import: 'default',
	eager: true
});
const effectExamples = import.meta.glob<string>('./effects/*.svelte', {
	query: '?raw',
	import: 'default',
	eager: true
});

export interface Doc {
	name: string;
	title: string;
	description: string;
	/** Registry items the Svelte example needs. */
	install: string[];
	/** The Svelte usage as it reads in a consumer project; shown for effects only. */
	code: string;
	/** For React and plain HTML. */
	classes: string;
	/** TypeScript interfaces from the React source (Svelte for effects), empty for CSS-only patterns. */
	props: string;
	/** A ported effect: Svelte only, no classes, previewed on the client. */
	effect?: boolean;
	svelteOnly?: boolean;
}

const classes: Record<string, string> = {
	alert: 'nu-alert + nu-alert-success | -info | -warning | -danger, judul: nu-alert-title',
	badge: 'nu-badge + nu-badge-success | -info | -cyan | -warning | -danger',
	button: 'nu-btn + nu-btn-primary | -accent | -outline | -ghost | -danger',
	combobox:
		'nu-combobox, nu-combobox-list, nu-combobox-option (di HTML biasa: nu-input + <datalist>)',
	card: 'nu-card, nu-card-header, nu-card-title, nu-card-body',
	dialog: 'nu-dialog, nu-dialog-title, di elemen <dialog>',
	'empty-state': 'nu-empty, nu-empty-title, nu-empty-description',
	field: 'nu-field, nu-label, nu-input, nu-hint, nu-error',
	illustration: 'nu-illustration (gambarnya butuh JavaScript: @lucasmarkes/hairline)',
	logo: 'nu-logo',
	'page-header': 'nu-page-header, nu-page-title, nu-page-description',
	choice: 'nu-choice, nu-choice-card',
	switch: 'nu-choice > input.nu-switch (type="checkbox" role="switch")',
	'input-group': 'nu-input-group > nu-input-addon | nu-input | nu-btn',
	file: 'nu-input nu-file, di input type="file"',
	range: 'nu-range, di input type="range"',
	form: 'nu-form, nu-fieldset, nu-legend, nu-actions',
	table: 'nu-card nu-table-wrap > nu-table',
	nav: 'nu-nav (tautan aktif: aria-current="page")'
};

/** The same example for one framework. */
export interface Example {
	framework: string;
	language: Language;
	code: string;
	install: string[];
}

// Where `#lib/...` ends up after installing from the registry.
export const installed = `${FOLDER.replace('~/src/lib', '#lib')}/`;

/** Component name to what an example mentions when it uses the native version. */
const symbols: Record<string, RegExp> = {
	alert: /\bNuAlert\b/,
	badge: /\bNuBadge\b/,
	button: /\bNuButton(Style|Variant)?\b/,
	combobox: /\bNu(Combobox|Option)\b/,
	card: /\bNuCard\b/,
	dialog: /\b[Nn]uDialog\b/,
	'empty-state': /\bNuEmptyState\b/,
	field: /\b(NuField|NuTextField|nuInput)\b/,
	logo: /\bNuLogo(Color)?\b/,
	'page-header': /\bNuPageHeader\b/
};

export function reactInstalls(code: string) {
	const used = Object.keys(components).filter((name) =>
		code.includes(`/components/${components[name][0]}'`)
	);
	return used.length ? used.map((name) => `${name}-react`) : ['styles'];
}

export function nativeInstalls(code: string, platform: 'swift' | 'kotlin') {
	const used = Object.keys(symbols).filter((name) => symbols[name].test(code));
	return used.length ? used.map((name) => `${name}-${platform}`) : [`tokens-${platform}`];
}

// keeps the indentation of the fields; Svelte scripts are indented one level more
function interfaces(source: string) {
	const blocks = source.match(/^(\t?\/\*\*.*\*\/\n)?\t?interface [\s\S]*?^\t?\}/gm) ?? [];
	return blocks
		.map((block) => (/^\t/.test(block) ? block.replace(/^\t/gm, '') : block))
		.join('\n\n');
}

function doc(name: string, title: string, description: string): Doc {
	const example = examples[`./examples/${name}.svelte`];
	if (!example) throw new Error(`docs: missing example ${name}`);
	const isComponent = name in components;
	// an example may use other components too (a Button inside a Card), so install those as well
	const imported = Object.keys(components).filter((item) =>
		example.includes(`/components/${components[item][0]}.svelte`)
	);
	const install = [...new Set([...(isComponent ? [name] : []), ...imported])];
	return {
		name,
		title,
		description,
		install: install.length ? install : ['styles'],
		code: example.trim().replaceAll('#lib/', installed),
		classes: classes[name],
		props: isComponent ? interfaces(items[`${name}-react`].files[0].content) : ''
	};
}

export const componentDocs = Object.entries(components).map(([name, [title, description]]) =>
	doc(name, title, description)
);

export const svelteDocs: Doc[] = Object.entries(svelteComponents).map(
	([name, [title, description]]) => ({
		...doc(name, title.replace(/([a-z])([A-Z])/g, '$1 $2'), description),
		install: [name],
		classes: '',
		props: interfaces(items[name].files[0].content),
		svelteOnly: true
	})
);

/** Effects whose component and example are both in place. */
export const effectDocs: Doc[] = ported
	.filter(({ name }) => effectExamples[`./effects/${name}.svelte`])
	.map(({ name, svelte, description }) => ({
		name,
		title: svelte.replace(/(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/g, ' '),
		description,
		install: [name],
		code: effectExamples[`./effects/${name}.svelte`].trim().replaceAll('#lib/', installed),
		classes: '',
		props: interfaces(items[name].files[0].content),
		effect: true,
		svelteOnly: true
	}));

/** CSS classes without a Svelte component. */
export const patternDocs = [
	doc('choice', 'Checkbox & Radio', 'Pilihan ganda dan tunggal dari input bawaan.'),
	doc('switch', 'Switch', 'Saklar nyala/mati untuk pengaturan yang langsung berlaku.'),
	doc('input-group', 'Input Group', 'Input dengan teks atau tombol di depan atau belakangnya.'),
	doc('file', 'File Input', 'Pilih berkas dari input file bawaan.'),
	doc('range', 'Slider', 'Pilih angka dalam rentang dari input range bawaan.'),
	doc('form', 'Form', 'Susunan form lengkap: bagian, isian, pilihan, dan tombol.'),
	doc('table', 'Table', 'Tabel di dalam kartu, bisa digeser di layar kecil.'),
	doc('nav', 'Sidebar Nav', 'Menu samping dengan penanda halaman aktif.')
];

const groups: [string, string[]][] = [
	['Aksi', ['button', 'dialog']],
	[
		'Isian',
		['form', 'field', 'date-picker', 'combobox', 'input-group', 'choice', 'switch', 'file', 'range']
	],
	['Status', ['alert', 'badge', 'empty-state']],
	['Tata letak', ['card', 'page-header', 'table', 'nav']],
	['Brand', ['logo', 'illustration']],
	...['Teks bergerak', 'Animasi', 'Latar', 'Interaktif', 'Mikro'].map(
		(category): [string, string[]] => [
			category,
			ported.filter((effect) => effect.category === category).map(({ name }) => name)
		]
	)
];
const all = [...componentDocs, ...svelteDocs, ...patternDocs, ...effectDocs];

/** The sidebar and the gallery, in reading order. */
export const categories = groups.map(([name, names]) => ({
	name,
	docs: names.map((item) => all.find((doc) => doc.name === item)!).filter(Boolean)
}));

/** Every page, in sidebar order, so previous and next follow the sidebar. */
export const docs = categories.flatMap((category) => category.docs);
if (docs.length !== all.length) throw new Error('docs: a page has no category');

export const installCommand = (origin: string, ...names: string[]) =>
	`npx shadcn@latest add ${names.map((name) => `${origin}/r/${name}.json`).join(' ')}`;

/** The examples lay themselves out with utilities that the kit itself does not ship. */
export const tailwindNote =
	'Class tata letak di contoh (grid, gap, sm: dan sejenisnya) adalah Tailwind, bukan bagian Star 9 UI. Tanpa Tailwind, ganti dengan CSS-mu sendiri.';

const fence = (language: string, code: string) => `\`\`\`${language}\n${code}\n\`\`\``;

export function markdown(doc: Doc, examples: Example[], origin: string) {
	return [
		`# ${doc.title}`,
		doc.description,
		...examples.flatMap(({ framework, language, code, install }) => [
			`## ${framework}`,
			...(language === 'swift' || language === 'kotlin' ? [] : [tailwindNote]),
			fence('bash', installCommand(origin, ...install)),
			fence(language, code)
		]),
		...(doc.props
			? [`## Props (${doc.svelteOnly ? 'Svelte' : 'React'})`, fence('ts', doc.props)]
			: []),
		...(doc.classes ? ['## Class CSS (React atau HTML)', `\`${doc.classes}\``] : []),
		''
	].join('\n\n');
}

export function llms(origin: string) {
	const link = (path: string, title: string, description: string) =>
		`- [${title}](${origin}${path}): ${description}`;
	const page = (doc: Doc) => link(`/docs/components/${doc.name}.md`, doc.title, doc.description);

	return [
		'# Star 9 UI',
		'',
		'> Star 9 UI, UI library dan brand kit NU: hijau dan putih dengan aksen ungu, tanpa gradient. Komponen React, SwiftUI, dan Jetpack Compose, plus efek Svelte. File sumber disalin ke proyekmu lewat CLI shadcn.',
		'',
		'Baca Aturan sebelum menulis UI.',
		'',
		'## Mulai',
		'',
		link('/docs/rules.md', 'Aturan', 'Cara import, aturan warna dan bentuk, daftar class.'),
		link('/docs', 'Pengantar', 'Cara pasang dan ganti tema.'),
		link('/brand', 'Brand kit', 'Aturan pakai logo, warna, tipografi, dan bentuk.'),
		'',
		'## Komponen (React, Swift, Kotlin)',
		'',
		...componentDocs.map(page),
		'',
		'## Komponen Svelte',
		'',
		...svelteDocs.map(page),
		'',
		'## Pola class CSS',
		'',
		...patternDocs.map(page),
		'',
		'## Efek dan animasi (Svelte)',
		'',
		...effectDocs.map(page),
		'',
		'## Registry',
		'',
		...Object.values(items).map((item) =>
			link(`/r/${item.name}.json`, item.name, item.description)
		),
		''
	].join('\n');
}
