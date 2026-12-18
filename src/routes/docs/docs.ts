// The docs pages, the .md pages and llms.txt are all built from this list.
import { FOLDER, components, items } from '../r/registry';

const examples = import.meta.glob<string>('./examples/*.svelte', {
	query: '?raw',
	import: 'default',
	eager: true
});

export interface Doc {
	name: string;
	title: string;
	description: string;
	/** Registry items the example needs. */
	install: string[];
	/** Usage as it reads in a consumer project. */
	code: string;
	/** For React and plain HTML. */
	classes: string;
	/** TypeScript interfaces taken from the component source, empty for CSS-only patterns. */
	props: string;
}

const classes: Record<string, string> = {
	alert: 'nu-alert + nu-alert-success | -info | -warning | -danger, judul: nu-alert-title',
	badge: 'nu-badge + nu-badge-success | -info | -cyan | -warning | -danger',
	button: 'nu-btn + nu-btn-primary | -outline | -ghost | -danger',
	card: 'nu-card, nu-card-header, nu-card-title, nu-card-body',
	dialog: 'nu-dialog, nu-dialog-title, di elemen <dialog>',
	'empty-state': 'nu-empty, nu-empty-title, nu-empty-description',
	field: 'nu-field, nu-label, nu-input, nu-hint, nu-error',
	logo: 'nu-logo',
	'page-header': 'nu-page-header, nu-page-title, nu-page-description',
	choice: 'nu-choice, nu-choice-card',
	table: 'nu-card nu-table-wrap > nu-table',
	nav: 'nu-nav (tautan aktif: aria-current="page")'
};

// Where `#lib/...` ends up after installing from the registry.
const installed = `${FOLDER.replace('~/src/lib', '#lib')}/`;

function interfaces(source: string) {
	const blocks = source.match(/^(\t\/\*\*.*\*\/\n)?\tinterface [\s\S]*?^\t\}/gm) ?? [];
	return blocks.join('\n\n').replace(/^\t/gm, '');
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
		props: isComponent ? interfaces(items[name].files[0].content) : ''
	};
}

export const componentDocs = Object.entries(components).map(([name, [title, description]]) =>
	doc(name, title, description)
);

/** CSS classes without a Svelte component. */
export const patternDocs = [
	doc('choice', 'Checkbox & Radio', 'Pilihan ganda dan tunggal dari input bawaan.'),
	doc('table', 'Table', 'Tabel di dalam kartu, bisa digeser di layar kecil.'),
	doc('nav', 'Sidebar Nav', 'Menu samping dengan penanda halaman aktif.')
];

export const docs = [...componentDocs, ...patternDocs];

export const installCommand = (origin: string, ...names: string[]) =>
	`npx shadcn@latest add ${names.map((name) => `${origin}/r/${name}.json`).join(' ')}`;

/** The examples lay themselves out with utilities that the kit itself does not ship. */
export const tailwindNote =
	'Class tata letak di contoh (grid, gap, sm: dan sejenisnya) adalah Tailwind, bukan bagian NU UI. Tanpa Tailwind, ganti dengan CSS-mu sendiri.';

const fence = (language: string, code: string) => `\`\`\`${language}\n${code}\n\`\`\``;

export function markdown(doc: Doc, origin: string) {
	return [
		`# ${doc.title}`,
		doc.description,
		'## Pasang',
		fence('bash', installCommand(origin, ...doc.install)),
		'## Contoh',
		fence('svelte', doc.code),
		tailwindNote,
		...(doc.props ? ['## Props', fence('ts', doc.props)] : []),
		'## Class untuk React dan HTML',
		`\`${doc.classes}\``,
		''
	].join('\n\n');
}

export function llms(origin: string) {
	const link = (path: string, title: string, description: string) =>
		`- [${title}](${origin}${path}): ${description}`;
	const page = (doc: Doc) => link(`/docs/components/${doc.name}.md`, doc.title, doc.description);

	return [
		'# NU UI',
		'',
		'> UI library dan brand kit NU Identity: hijau dan putih, tanpa gradient. Komponen Svelte 5 dan class CSS biasa untuk React atau HTML. File sumber disalin ke proyekmu lewat CLI shadcn.',
		'',
		'Baca Aturan sebelum menulis UI.',
		'',
		'## Mulai',
		'',
		link('/docs/rules.md', 'Aturan', 'Cara import, aturan warna dan bentuk, daftar class.'),
		link('/docs', 'Pengantar', 'Cara pasang dan ganti tema.'),
		link('/brand', 'Brand kit', 'Logo, warna, dan tipografi.'),
		'',
		'## Komponen Svelte',
		'',
		...componentDocs.map(page),
		'',
		'## Pola class CSS',
		'',
		...patternDocs.map(page),
		'',
		'## Registry',
		'',
		...Object.values(items).map((item) =>
			link(`/r/${item.name}.json`, item.name, item.description)
		),
		''
	].join('\n');
}
