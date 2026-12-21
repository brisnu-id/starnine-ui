// Without Svelte: the browser's own search list, no JavaScript needed.
const regions = ['Jawa Barat', 'Jawa Tengah', 'Jawa Timur', 'DI Yogyakarta', 'Banten'];

export function Example() {
	return (
		<div className="nu-field">
			<label className="nu-label" htmlFor="wilayah">
				Wilayah
			</label>
			<input
				className="nu-input"
				id="wilayah"
				name="wilayah"
				list="wilayah-list"
				placeholder="Ketik untuk mencari"
			/>
			<datalist id="wilayah-list">
				{regions.map((region) => (
					<option key={region} value={`PWNU ${region}`} />
				))}
			</datalist>
		</div>
	);
}
