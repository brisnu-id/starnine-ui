<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';

	const tickets = [
		{ title: 'Tidak bisa masuk ke Persuratan', unit: 'PCNU', status: 'Diterima', tone: 'neutral' },
		{ title: 'Tanda tangan surat gagal', unit: 'PWNU', status: 'Ditinjau', tone: 'cyan' },
		{ title: 'Data pengurus belum muncul', unit: 'MWCNU', status: 'Diteruskan', tone: 'warning' },
		{ title: 'Unggah berkas berhenti', unit: 'PBNU', status: 'Dikerjakan', tone: 'info' },
		{ title: 'Ganti email akun', unit: 'PCNU', status: 'Selesai', tone: 'success' },
		{ title: 'Aduan ganda', unit: 'PRNU', status: 'Ditutup', tone: 'danger' }
	] as const;
</script>

<div class="nu-card nu-table-wrap">
	<table class="nu-table">
		<thead>
			<tr><th scope="col">Aduan</th><th scope="col">Unit</th><th scope="col">Status</th></tr>
		</thead>
		<tbody>
			{#each tickets as ticket (ticket.title)}
				<tr>
					<td>{ticket.title}</td>
					<td>{ticket.unit}</td>
					<td><Badge tone={ticket.tone}>{ticket.status}</Badge></td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
