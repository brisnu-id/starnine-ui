<script lang="ts">
	let session = $state('pagi');
</script>

<div class="grid gap-4">
	<label class="nu-choice"><input type="checkbox" checked /> Kirim salinan ke email saya</label>
	<fieldset class="grid gap-2 sm:grid-cols-2">
		<legend class="nu-label mb-2">Pilih sesi</legend>
		<label class="nu-choice nu-choice-card">
			<input type="radio" name="sesi" bind:group={session} value="pagi" /> Pagi
		</label>
		<label class="nu-choice nu-choice-card">
			<input type="radio" name="sesi" bind:group={session} value="siang" /> Siang
		</label>
	</fieldset>
</div>
