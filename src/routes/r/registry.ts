import { effects } from './effects';

// shadcn "universal" registry items, built from the files in src/lib so there is no second copy.
// Every file has an explicit target, so `shadcn add <url>` works without components.json.
const sources = import.meta.glob<string>(
	[
		'/src/lib/components/*.svelte',
		'/src/lib/components/*.tsx',
		'/src/lib/components/illustrations.js',
		'/src/lib/components/dropdownMenu.ts',
		'/src/lib/components/tooltipBehavior.ts',
		'/src/lib/components/breadcrumbMotion.ts',
		'/src/lib/components/loginMotion.ts',
		'/src/lib/components/googleFonts.ts',
		'/src/lib/swift/*.swift',
		'/src/lib/kotlin/*.kt',
		'/src/lib/effects/*.svelte',
		'/src/lib/effects/starTile.ts',
		'/src/lib/styles/*.css',
		'/src/lib/assets/brand/*.svg',
		'/registry/NU-UI-RULES.md'
	],
	{ query: '?raw', import: 'default', eager: true }
);

interface RegistryFile {
	path: string;
	type: 'registry:file';
	target: string;
	content: string;
}

export interface RegistryItem {
	$schema: string;
	name: string;
	type: 'registry:item';
	title: string;
	description: string;
	dependencies?: string[];
	files: RegistryFile[];
	docs: string;
}

/** Where installed files land in the consumer project. */
export const FOLDER = '~/src/lib/nu-ui';

function file(source: string, target: string): RegistryFile {
	const content = sources[source];
	if (!content) throw new Error(`registry: missing source ${source}`);
	return { path: source.slice(1), type: 'registry:file', target, content };
}

const lib = (path: string) => file(`/src/lib/${path}`, `${FOLDER}/${path.replace('assets/', '')}`);

const rules = [file('/registry/NU-UI-RULES.md', '~/NU-UI-RULES.md')];
// Carried by every component: identical files are skipped when installing the next one.
const styles = [lib('styles/tokens.css'), lib('styles/components.css'), ...rules];
const fonts = {
	dependencies: [
		'@fontsource-variable/geist',
		'@fontsource-variable/geist-mono',
		'@fontsource-variable/sora'
	],
	files: [lib('styles/fonts.css')]
};
const brand = ['mark', 'mark-white', 'mark-green', 'mark-ink'].map((name) =>
	lib(`assets/brand/${name}.svg`)
);

/** Item name to [Svelte file name, one-line description]. */
export const components: Record<string, [string, string]> = {
	alert: ['Alert', 'Pemberitahuan di dalam halaman: sukses, info, peringatan, atau gagal.'],
	tooltip: [
		'Tooltip',
		'Keterangan singkat yang muncul saat tombol disorot, menerima fokus, atau diketuk.'
	],
	avatar: ['Avatar', 'Identitas pengguna dengan foto, inisial, dan indikator status.'],
	badge: ['Badge', 'Label status kecil, selalu dengan teks.'],
	breadcrumbs: [
		'Breadcrumbs',
		'Jalur dari halaman induk ke halaman aktif dengan tautan untuk kembali ke tiap tingkat.'
	],
	'login-button': [
		'LoginButton',
		'Tombol login NU.ID dengan tiga belas gaya dan contoh status loading di web.'
	],
	button: ['Button', 'Tombol untuk menjalankan tindakan.'],
	combobox: ['Combobox', 'Select dengan kotak cari, untuk daftar pilihan yang panjang.'],
	card: ['Card', 'Kotak bergaris dengan judul dan aksi.'],
	dropdown: ['Dropdown', 'Menu berisi tautan atau aksi yang terbuka dari satu tombol.'],
	dialog: ['Dialog', 'Dialog modal dari elemen dialog bawaan browser.'],
	'empty-state': ['EmptyState', 'Keadaan kosong dengan ajakan bertindak.'],
	field: ['Field', 'Label, petunjuk, dan pesan salah untuk input, select, atau textarea.'],
	'hero-section': [
		'HeroSection',
		'Pilih dari 12 layout untuk halaman depan situsmu. Coba tiap contoh dan salin kodenya.'
	],
	illustration: ['Illustration', 'Enam ilustrasi garis isometrik yang bergerak mengikuti pointer.'],
	logo: ['Logo', 'Logo Starnine UI dalam empat varian warna.'],
	navbar: ['Navbar', 'Navigasi atas dengan logo, tautan aktif, dan menu ringkas di layar kecil.'],
	'page-header': ['PageHeader', 'Judul halaman dengan label kecil, keterangan, dan aksi.']
};

export const chartVariants = {
	'area-chart': [
		'AreaChart',
		'Lihat tren kunjungan harian dan bandingkan total 7, 14, atau 30 hari dengan periode sebelumnya.'
	],
	'line-chart': [
		'LineChart',
		'Ikuti tren pendaftar harian dan bandingkan total 7, 14, atau 30 hari dengan periode sebelumnya.'
	],
	'bar-chart': [
		'BarChart',
		'Bandingkan pesanan harian selama 7, 14, atau 30 hari. Sorot batang untuk melihat jumlah pesanan pada tanggal tersebut.'
	],
	'dot-chart': [
		'DotChart',
		'Lihat waktu respons harian dan bandingkan rata-rata 7, 14, atau 30 hari dengan periode sebelumnya.'
	]
} as const;
export const charts = {
	...chartVariants,
	'donut-chart': [
		'DonutChart',
		'Lihat porsi kunjungan dari tiap sumber selama 7, 14, atau 30 hari. Pilih segmen atau label untuk membaca nilainya.'
	],
	'pie-chart': [
		'PieChart',
		'Bandingkan penjualan per kategori selama 7, 14, atau 30 hari dalam bentuk lingkaran penuh, cincin, atau setengah lingkaran.'
	],
	'contribution-chart': [
		'ContributionChart',
		'Jelajahi aktivitas 365 hari lewat kalender 3D dan peta warna harian. Lihat hari tersibuk dan rentetan hari aktif.'
	]
} as const;
export const svelteComponents = {
	'animated-button': [
		'AnimatedButton',
		'Tombol dengan kilau, huruf bergulir, dan ikon yang bergerak saat kursor diarahkan atau tombol mendapat fokus keyboard.'
	],
	...charts,
	chart: [
		'Chart',
		'Grafik D3 interaktif dengan animasi saat data berubah. Pilih area, garis, batang, titik, atau donat.'
	],
	'rich-text-editor': [
		'RichTextEditor',
		'Atur jenis huruf, warna, perataan, dan spasi paragraf. Tambahkan judul, daftar centang, tautan, dan kutipan.'
	],
	select: ['Select', 'Pilih satu opsi dari dropdown tanpa kolom pencarian.'],
	'date-picker': [
		'DatePicker',
		'Pilih satu tanggal dari kalender untuk menentukan jadwal atau tenggat.'
	]
} as const;
export const textures = {
	'star-texture': [
		'StarTexture',
		'Pola bintang geometris untuk latar header, kartu, dan panel.',
		108
	],
	'honeycomb-texture': [
		'HoneycombTexture',
		'Pola segi enam yang tersusun seperti sarang lebah.',
		52
	],
	'diamond-texture': [
		'DiamondTexture',
		'Pola belah ketupat dengan garis diagonal yang saling bersilangan.',
		64
	],
	'grid-texture': ['GridTexture', 'Kisi persegi dengan jarak garis yang bisa diatur.', 36],
	'dots-texture': ['DotsTexture', 'Pola titik berulang dengan jarak yang bisa diatur.', 20]
} as const;
const component = (name: string) => lib(`components/${name}.svelte`);
/** What a component needs besides its own file and the styles. */
const extras: Record<string, { files: RegistryFile[]; dependencies: string[] }> = {
	breadcrumbs: { files: [lib('components/breadcrumbMotion.ts')], dependencies: [] },
	'login-button': { files: [lib('components/loginMotion.ts')], dependencies: [] },
	tooltip: { files: [lib('components/tooltipBehavior.ts')], dependencies: [] },
	dropdown: { files: [lib('components/dropdownMenu.ts')], dependencies: [] },
	illustration: {
		files: [lib('components/illustrations.js')],
		dependencies: ['@lucasmarkes/hairline']
	}
};

/** npm packages a file imports; subpaths (gsap/ScrollTrigger) count as their package. */
const packages = (content: string) => [
	...new Set(
		[...content.matchAll(/from '(@[^/']+\/[^/']+|[^@./'][^/']*)/g)]
			.map((match) => match[1])
			.filter((name) => name !== 'svelte')
	)
];

function chartDependencies(name: string) {
	const file =
		name === 'chart' || name in chartVariants ? 'Chart' : charts[name as keyof typeof charts][0];
	return packages(component(file).content).flatMap((pkg) => [pkg, '@types/' + pkg]);
}
const fontCatalog = lib('components/googleFonts.ts');
const editorDependencies = packages(component('RichTextEditor').content);

/** The effects whose file is in place: slug, Svelte file name, category, description. */
export const ported = Object.entries(effects)
	.filter(([, [svelte]]) => sources[`/src/lib/effects/${svelte}.svelte`])
	.map(([name, [svelte, category, description]]) => ({ name, svelte, category, description }));
const effectFile = (svelte: string) => lib(`effects/${svelte}.svelte`);

const starTile = lib('effects/starTile.ts');
const textureFiles = [
	starTile,
	...Object.values(textures).map(([name]) => component(name)),
	effectFile('ShapeGrid')
];

const docs =
	'Baca NU-UI-RULES.md. Import styles/tokens.css lalu styles/components.css sekali di layout.';

function item(
	name: string,
	title: string,
	description: string,
	files: RegistryFile[],
	dependencies?: string[]
): [string, RegistryItem] {
	return [
		name,
		{
			$schema: 'https://ui.shadcn.com/schema/registry-item.json',
			name,
			type: 'registry:item',
			title,
			description,
			dependencies,
			files,
			docs
		}
	];
}

// Native projects have no src/lib, so their files go into a folder of their own.
const natives = [
	{ platform: 'swift', title: 'SwiftUI', folder: '~/NuUI', extension: 'swift' },
	{ platform: 'kotlin', title: 'Jetpack Compose', folder: '~/nu-ui', extension: 'kt' }
] as const;
const native = ({ platform, folder, extension }: (typeof natives)[number], name: string) =>
	file(`/src/lib/${platform}/${name}.${extension}`, `${folder}/${name}.${extension}`);

/** Components with a SwiftUI and Compose version: Illustration draws into the DOM, so it is web only. */
export const nativeComponents = Object.keys(components).filter((name) => name !== 'illustration');

const platformItems = [
	...Object.entries(components).map(([name, [svelte, description]]) =>
		item(
			`${name}-react`,
			`${svelte} (React)`,
			description,
			[
				lib(`components/${svelte}.tsx`),
				...(name === 'login-button' ? [lib('components/Button.tsx'), starTile] : []),
				...(name === 'navbar' ? [lib('components/Dropdown.tsx'), ...extras.dropdown.files] : []),
				...(name === 'breadcrumbs' ? [lib('components/Tooltip.tsx'), ...extras.tooltip.files] : []),
				...(extras[name]?.files ?? []),
				...styles
			],
			extras[name]?.dependencies
		)
	),
	item(
		'all-react',
		'Semua (React)',
		'Semua komponen React, gaya, font, logo, dan aturan.',
		[
			...Object.values(components).map(([svelte]) => lib(`components/${svelte}.tsx`)),
			starTile,
			...Object.values(extras).flatMap((extra) => extra.files),
			...styles,
			...fonts.files,
			...brand
		],
		[...fonts.dependencies, ...Object.values(extras).flatMap((extra) => extra.dependencies)]
	),
	...natives.flatMap((target) => {
		const { platform, title } = target;
		const base = [native(target, 'NuTokens'), ...rules];
		const source = (name: string) => native(target, `Nu${components[name][0]}`);
		return [
			item(`tokens-${platform}`, `Token (${title})`, `Warna dan radius untuk ${title}.`, base),
			...nativeComponents.map((name) =>
				item(`${name}-${platform}`, `${components[name][0]} (${title})`, components[name][1], [
					source(name),
					...(name === 'login-button' ? [source('button')] : []),
					...base
				])
			),
			item(`all-${platform}`, `Semua (${title})`, `Semua komponen ${title} dan token.`, [
				...nativeComponents.map(source),
				...base
			])
		];
	})
];

// the web instructions about CSS imports do not apply to the native files
const nativeDocs: Record<string, string> = {
	swift: 'Baca NU-UI-RULES.md. Tambahkan folder NuUI ke target aplikasimu di Xcode.',
	kotlin:
		'Baca NU-UI-RULES.md. Pindahkan folder nu-ui ke source set aplikasimu (package id.nu.ui), butuh Material 3.'
};
for (const [name, entry] of platformItems)
	entry.docs = nativeDocs[name.split('-').pop()!] ?? entry.docs;

export const items: Record<string, RegistryItem> = Object.fromEntries([
	...platformItems,
	item('styles', 'Gaya dasar', 'Token, class komponen, dan aturan. Untuk React atau HTML.', styles),
	item('rules', 'Aturan', 'Aturan pemakaian Starnine UI.', rules),
	item('fonts', 'Font', 'Sora, Geist, dan Geist Mono yang di-host sendiri.', fonts.files, [
		...fonts.dependencies
	]),
	item('brand', 'Logo', 'Empat varian logo dalam SVG.', brand),
	...Object.entries({ ...components, ...svelteComponents }).map(([name, [svelte, description]]) =>
		item(
			name,
			svelte,
			description,
			[
				component(svelte),
				...(name === 'login-button'
					? [
							component('Button'),
							component('StarTexture'),
							component('Texture'),
							effectFile('ShapeGrid'),
							starTile
						]
					: []),
				...(name in chartVariants ? [component('Chart')] : []),
				...(name === 'navbar' ? [component('Dropdown'), ...extras.dropdown.files] : []),
				...(name === 'breadcrumbs' ? [component('Tooltip'), ...extras.tooltip.files] : []),
				...(name === 'rich-text-editor'
					? [component('Select'), component('Combobox'), fontCatalog]
					: []),
				...(name === 'select' ? [component('Combobox')] : []),
				...(extras[name]?.files ?? []),
				...styles
			],
			name === 'rich-text-editor'
				? editorDependencies
				: name === 'chart' || name in charts
					? chartDependencies(name)
					: extras[name]?.dependencies
		)
	),
	item('texture', 'Texture', 'Lima pola geometris untuk latar.', [
		component('Texture'),
		...textureFiles,
		...styles
	]),
	...Object.entries(textures).map(([slug, [name, description]]) =>
		item(slug, name, description, [
			component(name),
			component('Texture'),
			effectFile('ShapeGrid'),
			starTile,
			...styles
		])
	),
	...ported.map(({ name, svelte, description }) => {
		const own = effectFile(svelte);
		const dependencies = packages(own.content);
		return item(
			name,
			svelte,
			description,
			[own, ...(name === 'shape-grid' ? [starTile] : []), ...styles],
			dependencies.length ? dependencies : undefined
		);
	}),
	// kept out of `all`: together they pull in three, gsap, ogl, motion and matter-js
	item(
		'effects',
		'Semua efek',
		'Seluruh efek dan animasi Svelte. Butuh three, gsap, ogl, motion, matter-js, dan vgpu.',
		[...ported.map(({ svelte }) => effectFile(svelte)), starTile, ...styles],
		[...new Set(ported.flatMap(({ svelte }) => packages(effectFile(svelte).content)))]
	),
	item(
		'all',
		'Semua',
		'Seluruh library: komponen Svelte, gaya, font, logo, dan aturan.',
		[
			...Object.values({ ...components, ...svelteComponents }).map(([svelte]) => component(svelte)),
			component('Texture'),
			fontCatalog,
			...textureFiles,
			...Object.values(extras).flatMap((extra) => extra.files),
			...styles,
			...fonts.files,
			...brand
		],
		[
			...editorDependencies,
			...new Set(['chart', ...Object.keys(charts)].flatMap(chartDependencies)),
			...fonts.dependencies,
			...Object.values(extras).flatMap((extra) => extra.dependencies)
		]
	)
]);
