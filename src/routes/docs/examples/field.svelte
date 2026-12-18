<script lang="ts">
	import Field from '#lib/components/Field.svelte';
</script>

<div class="grid gap-4 sm:grid-cols-2">
	<Field label="Email" hint="Gunakan email yang terdaftar.">
		{#snippet children(control)}
			<input class="nu-input" type="email" placeholder="nama@mail.nu.id" {...control} />
		{/snippet}
	</Field>
	<Field label="Aplikasi">
		{#snippet children(control)}
			<select class="nu-input" {...control}>
				<option>Persuratan</option>
				<option>Kepengurusan</option>
			</select>
		{/snippet}
	</Field>
	<Field label="Judul aduan" error="Judul wajib diisi.">
		{#snippet children(control)}
			<input class="nu-input" {...control} />
		{/snippet}
	</Field>
	<Field label="Keterangan">
		{#snippet children(control)}
			<textarea class="nu-input" {...control}></textarea>
		{/snippet}
	</Field>
</div>
