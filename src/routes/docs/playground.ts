// Live controls for a component page. Kept apart from examples/*.svelte: those files are shown as code.
export type Value = string | number | boolean;
export type Values = Record<string, Value>;

export type Control = {
	prop: string;
	label: string;
	/** What the component does when the prop is left out; such values are left out of the code. */
	omit?: Value;
} & (
	| { type: 'text' }
	| { type: 'switch' }
	| { type: 'select'; options: readonly string[] }
	| { type: 'range'; min: number; max: number; step: number; unit?: string }
);

export interface Playground {
	controls: Control[];
	values: Values;
	/** React usage for the current values. */
	code: (values: Values) => string;
}

const tones = ['success', 'info', 'warning', 'danger'] as const;
export const buttonVariants = ['primary', 'accent', 'outline', 'ghost', 'danger'] as const;
const quote = (text: string) => text.replaceAll('"', '&quot;');

function attributes(controls: Control[], values: Values, skip: string[] = []) {
	return controls
		.filter(({ prop }) => !skip.includes(prop))
		.map(({ prop, omit }) => {
			const value = values[prop];
			if (value === omit || value === '') return '';
			if (typeof value === 'boolean') return value ? ` ${prop}` : ` ${prop}={false}`;
			return typeof value === 'number' ? ` ${prop}={${value}}` : ` ${prop}="${quote(value)}"`;
		})
		.join('');
}

const use = (name: string) => `import ${name} from '@/lib/nu-ui/components/${name}';`;
/** Text between JSX tags; characters JSX would read as syntax go in a string. */
const child = (value: string) => (/[<>{}]/.test(value) ? `{${JSON.stringify(value)}}` : value);

/** A component whose text sits between its tags, in the `text` value. */
function simple(name: string, controls: Control[], values: Values): Playground {
	return {
		controls,
		values,
		code: (current) => {
			const open = `<${name}${attributes(controls, current, ['text'])}`;
			const tag =
				'text' in current ? `${open}>${child(String(current.text))}</${name}>` : `${open} />`;
			return `${use(name)}\n\n${tag}`;
		}
	};
}

const text = (prop: string, label: string): Control => ({ prop, label, type: 'text' });
const fieldControls = [
	text('label', 'Label'),
	text('hint', 'Petunjuk'),
	text('error', 'Pesan salah')
];

export const playgrounds: Record<string, Playground> = {
	button: simple(
		'Button',
		[
			{
				prop: 'variant',
				label: 'Varian',
				type: 'select',
				options: buttonVariants,
				omit: 'primary'
			},
			text('text', 'Teks'),
			{ prop: 'loading', label: 'Memuat', type: 'switch', omit: false },
			{ prop: 'disabled', label: 'Nonaktif', type: 'switch', omit: false }
		],
		{ variant: 'primary', text: 'Simpan', loading: false, disabled: false }
	),
	badge: simple(
		'Badge',
		[
			{
				prop: 'tone',
				label: 'Nada',
				type: 'select',
				options: ['neutral', 'cyan', ...tones, 'accent'],
				omit: 'neutral'
			},
			text('text', 'Teks')
		],
		{ tone: 'success', text: 'Selesai' }
	),
	alert: simple(
		'Alert',
		[
			{ prop: 'tone', label: 'Nada', type: 'select', options: tones, omit: 'info' },
			text('title', 'Judul'),
			text('text', 'Isi')
		],
		{ tone: 'success', title: 'Tersimpan', text: 'Perubahan profil sudah disimpan.' }
	),
	card: simple('Card', [text('title', 'Judul'), text('text', 'Isi')], {
		title: 'Aduan saya',
		text: 'Tidak bisa masuk ke Persuratan. Sedang ditinjau tim support.'
	}),
	'empty-state': simple('EmptyState', [text('title', 'Judul'), text('description', 'Keterangan')], {
		title: 'Belum ada aduan',
		description: 'Aduan yang kamu kirim muncul di sini.'
	}),
	'page-header': simple(
		'PageHeader',
		[text('eyebrow', 'Label kecil'), text('title', 'Judul'), text('description', 'Keterangan')],
		{ eyebrow: 'Helpdesk', title: 'Aduan saya', description: 'Semua aduan yang pernah kamu kirim.' }
	),
	logo: simple(
		'Logo',
		[
			{
				prop: 'color',
				label: 'Warna',
				type: 'select',
				options: ['brand', 'green', 'ink', 'white'],
				omit: 'brand'
			},
			{ prop: 'wordmark', label: 'Tulisan', type: 'switch', omit: true },
			{
				prop: 'size',
				label: 'Tinggi',
				type: 'range',
				min: 16,
				max: 96,
				step: 2,
				unit: 'px',
				omit: 20
			}
		],
		{ color: 'brand', wordmark: true, size: 40 }
	),
	illustration: simple(
		'Illustration',
		[
			{
				prop: 'name',
				label: 'Gambar',
				type: 'select',
				options: ['identity', 'padlock', 'plug', 'lockers', 'qr', 'laptop']
			}
		],
		{ name: 'identity' }
	),
	dialog: {
		controls: [text('title', 'Judul'), text('text', 'Isi'), text('action', 'Tombol')],
		values: {
			title: 'Tutup aduan?',
			text: 'Aduan yang ditutup tidak dikerjakan lagi.',
			action: 'Tutup aduan'
		},
		code: ({ title, text, action }) =>
			`${use('Button')}
${use('Dialog')}

const [open, setOpen] = useState(false);

<Button variant="outline" onClick={() => setOpen(true)}>${child(String(action))}</Button>

<Dialog
	open={open}
	onClose={() => setOpen(false)}
	title="${quote(String(title))}"
	actions={
		<>
			<Button variant="outline" onClick={() => setOpen(false)}>Batal</Button>
			<Button variant="danger" onClick={() => setOpen(false)}>${child(String(action))}</Button>
		</>
	}
>
	<p>${child(String(text))}</p>
</Dialog>`
	},
	field: {
		controls: fieldControls,
		values: { label: 'Email', hint: 'Gunakan email yang terdaftar.', error: '' },
		code: (values) => `${use('Field')}

<Field${attributes(fieldControls, values)}>
	{(control) => <input className="nu-input" type="email" {...control} />}
</Field>`
	}
};
