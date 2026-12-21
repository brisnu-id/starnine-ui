<script lang="ts">
	import Field from '#lib/components/Field.svelte';

	// Digits only, no leading 0, in groups of four: 8125 1234 3242.
	// shortcut: the caret jumps to the end when editing mid-number, keep the caret position if that bothers users
	function formatPhone(input: HTMLInputElement) {
		const digits = input.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 13);
		input.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
	}
</script>

<div class="grid gap-4 sm:grid-cols-2">
	<Field label="Nomor WhatsApp">
		{#snippet children(control)}
			<div class="nu-input-group">
				<span class="nu-input-addon">+62</span>
				<input
					class="nu-input"
					type="tel"
					inputmode="numeric"
					placeholder="8125 1234 3242"
					oninput={(event) => formatPhone(event.currentTarget)}
					{...control}
				/>
			</div>
		{/snippet}
	</Field>
	<Field label="Alamat email" hint="Domain sudah ditentukan.">
		{#snippet children(control)}
			<div class="nu-input-group">
				<input class="nu-input" placeholder="nama" {...control} />
				<span class="nu-input-addon">@mail.nu.id</span>
			</div>
		{/snippet}
	</Field>
	<Field label="Cari anggota">
		{#snippet children(control)}
			<div class="nu-input-group">
				<input class="nu-input" type="search" placeholder="Nama atau NIK" {...control} />
				<button class="nu-btn nu-btn-primary" type="button">Cari</button>
			</div>
		{/snippet}
	</Field>
</div>
