<script lang="ts">
	import Field from '#lib/components/Field.svelte';
</script>

<div class="grid gap-4 sm:grid-cols-2">
	<Field label="Surat pengantar" hint="PDF, paling besar 2 MB.">
		{#snippet children(control)}
			<input class="nu-input nu-file" type="file" accept=".pdf" {...control} />
		{/snippet}
	</Field>
	<Field label="Foto kegiatan" hint="Boleh lebih dari satu.">
		{#snippet children(control)}
			<input class="nu-input nu-file" type="file" accept="image/*" multiple {...control} />
		{/snippet}
	</Field>
</div>
