<script lang="ts">
	import Field from '#lib/components/Field.svelte';
</script>

<div class="grid gap-4 sm:grid-cols-2">
	<Field label="Nomor WhatsApp">
		{#snippet children(control)}
			<div class="nu-input-group">
				<span class="nu-input-addon">+62</span>
				<input class="nu-input" type="tel" placeholder="812 3456 7890" {...control} />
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
