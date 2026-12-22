<script lang="ts">
	import Stepper from '#lib/effects/Stepper.svelte';

	const steps = [
		{ title: 'Data pemohon', content: applicant },
		{ title: 'Layanan', content: service },
		{ title: 'Tinjau', content: review }
	];
</script>

{#snippet applicant()}
	<p class="nu-heading" style="margin: 0 0 4px;">Data pemohon</p>
	<p class="nu-page-description" style="margin: 0;">Pastikan nama dan NIK sama dengan KTP Anda.</p>
{/snippet}

{#snippet service()}
	<p class="nu-heading" style="margin: 0 0 4px;">Pilih layanan</p>
	<p class="nu-page-description" style="margin: 0;">Akta kelahiran, kartu keluarga, atau surat pindah.</p>
{/snippet}

{#snippet review()}
	<p class="nu-heading" style="margin: 0 0 4px;">Tinjau permohonan</p>
	<p class="nu-page-description" style="margin: 0;">Periksa sekali lagi sebelum dikirim ke petugas.</p>
{/snippet}

{#snippet sent()}
	<p class="nu-heading" style="margin: 0 0 4px;">Permohonan terkirim</p>
	<p class="nu-page-description" style="margin: 0;">Kami kabari lewat pesan saat dokumen Anda selesai.</p>
{/snippet}

<div style="width: 100%; display: grid; place-items: center; padding: 40px 24px;">
	<Stepper {steps} theme="light" completedContent={sent} />
</div>
