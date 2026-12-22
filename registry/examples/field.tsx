import Field from '@/lib/nu-ui/components/Field';

export function Example() {
	return (
		<div className="grid gap-4 sm:grid-cols-2">
			<Field label="Email" hint="Gunakan email yang terdaftar.">
				{(control) => (
					<input className="nu-input" type="email" placeholder="nama@mail.nu.id" {...control} />
				)}
			</Field>
			<Field label="Aplikasi">
				{(control) => (
					<select className="nu-input" {...control}>
						<option>Persuratan</option>
						<option>Kepengurusan</option>
					</select>
				)}
			</Field>
			<Field label="Judul aduan" error="Judul wajib diisi.">
				{(control) => <input className="nu-input" {...control} />}
			</Field>
			<Field label="Keterangan">
				{(control) => <textarea className="nu-input" {...control} />}
			</Field>
		</div>
	);
}
