<script setup>
import { ref } from 'vue';

const dialog = ref(null);
</script>

<template>
	<button type="button" class="nu-btn nu-btn-outline" @click="dialog.showModal()">
		Tutup aduan
	</button>

	<dialog ref="dialog" class="nu-dialog" aria-labelledby="tutup-aduan-title">
		<h2 class="nu-dialog-title" id="tutup-aduan-title">Tutup aduan?</h2>
		<p>Aduan yang ditutup tidak dikerjakan lagi.</p>
		<form method="dialog" class="nu-actions">
			<button class="nu-btn nu-btn-outline">Batal</button>
			<button class="nu-btn nu-btn-danger" value="tutup">Tutup aduan</button>
		</form>
	</dialog>
</template>
