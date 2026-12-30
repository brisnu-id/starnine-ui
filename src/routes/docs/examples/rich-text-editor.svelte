<script lang="ts">
	import RichTextEditor from '#lib/components/RichTextEditor.svelte';

	let content = $state(`
		<h2>Merancang Pengalaman Pertama</h2>
		<p>Saat membuka aplikasi untuk pertama kali, mereka punya satu pertanyaan sederhana. <strong>Apa yang bisa saya lakukan di sini?</strong></p>
		<img src="/landing/desktop.webp" alt="Halaman panduan awal Starnine UI di layar desktop" width="480" data-align="center">
		<blockquote><p>Berikan satu langkah awal yang mudah dicoba dan langsung terasa manfaatnya.</p></blockquote>
		<p>Misalnya, tampilkan contoh dokumen yang bisa langsung disunting.</p>
	`);
</script>

<RichTextEditor label="Isi artikel" name="content" bind:value={content} />
