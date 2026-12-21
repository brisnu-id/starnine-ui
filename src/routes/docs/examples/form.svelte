<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';

	// Digits only, no leading 0, in groups of four: 8125 1234 3242.
	function formatPhone(input: HTMLInputElement) {
		const digits = input.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 13);
		input.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
	}
</script>

<form class="nu-form" onsubmit={(event) => event.preventDefault()}>
	<fieldset class="nu-fieldset sm:grid-cols-2">
		<legend class="nu-legend">Data diri</legend>
		<Field label="Nama lengkap">
			{#snippet children(control)}
				<input class="nu-input" name="nama" placeholder="Sesuai KTP" required {...control} />
			{/snippet}
		</Field>
		<Field label="Nomor WhatsApp">
			{#snippet children(control)}
				<div class="nu-input-group">
					<span class="nu-input-addon">+62</span>
					<input
						class="nu-input"
						type="tel"
						name="telepon"
						inputmode="numeric"
						placeholder="8125 1234 3242"
						oninput={(event) => formatPhone(event.currentTarget)}
						{...control}
					/>
				</div>
			{/snippet}
		</Field>
		<Field label="Wilayah">
			{#snippet children(control)}
				<select class="nu-input" name="wilayah" {...control}>
					<option>PWNU Jawa Timur</option>
					<option>PWNU Jawa Tengah</option>
					<option>PWNU Jawa Barat</option>
				</select>
			{/snippet}
		</Field>
		<Field label="Tanggal lahir">
			{#snippet children(control)}
				<input class="nu-input" type="date" name="lahir" {...control} />
			{/snippet}
		</Field>
	</fieldset>
	<fieldset class="nu-fieldset">
		<legend class="nu-legend">Berkas dan pengaturan</legend>
		<Field label="Kartu anggota" hint="JPG atau PDF, paling besar 2 MB.">
			{#snippet children(control)}
				<input
					class="nu-input nu-file"
					type="file"
					name="kartu"
					accept="image/*,.pdf"
					{...control}
				/>
			{/snippet}
		</Field>
		<label class="nu-choice">
			<input type="checkbox" role="switch" class="nu-switch" name="kabar" checked /> Kirim kabar kegiatan
		</label>
		<label class="nu-choice">
			<input type="checkbox" name="setuju" required /> Data yang saya isi benar
		</label>
	</fieldset>
	<div class="nu-actions">
		<Button type="submit">Daftar</Button>
		<Button variant="ghost" type="reset">Kosongkan</Button>
	</div>
</form>
