<script lang="ts">
	import { LoginButton, Logo } from '#lib';
	import DatePicker from '#lib/components/DatePicker.svelte';
	let selected = $state(new Date(2026, 11, 18));
	let open = $state(true);
	let time = $state('09:30');
	let saved = $state('');
	let account = $state('Profil');

	let submitted = $state(false);
	let connecting = $state(false);

	async function previewLogin() {
		connecting = true;
		await new Promise((resolve) => setTimeout(resolve, 1500));
		connecting = false;
	}
	let composing = $state(false);
	let complaint = $state('');
	let hasDraft = $state(false);
</script>

<div class="showcase" data-reveal>
	<div class="stack" data-reveal>
		<form
			class="login"
			onsubmit={(event) => {
				event.preventDefault();
				submitted = true;
			}}
		>
			<Logo wordmark={false} size={52} />
			<h3>Masuk dengan akun</h3>
			<p>Satu akun untuk seluruh layanan digital.</p>
			<LoginButton
				variant="outline"
				size="lg"
				class="mt-4 w-full"
				loading={connecting}
				onclick={previewLogin}
			/>
			<input
				type="email"
				oninput={() => (submitted = false)}
				aria-label="Email contoh"
				placeholder="nama@contoh.com"
				required
			/>
			<button>{submitted ? 'Email valid' : 'Lanjutkan'}</button>
		</form>
		<div class="panel">
			<h4>Menu akun</h4>
			{#each ['Profil', 'Kotak surat', 'Keamanan'] as item (item)}
				<button aria-pressed={account === item} onclick={() => (account = item)}>{item}</button>
			{/each}
		</div>
	</div>
	<div class="stack" data-reveal>
		<form
			class="report"
			onsubmit={(event) => {
				event.preventDefault();
				if (composing) {
					hasDraft = true;
				}
				composing = !composing;
			}}
		>
			<h3>{composing ? 'Buat aduan' : hasDraft ? 'Draf tersimpan' : 'Belum ada aduan'}</h3>
			{#if composing}<input
					required
					aria-label="Isi aduan"
					placeholder="Tulis aduan"
					bind:value={complaint}
				/>{:else}<p>
					{hasDraft ? complaint : 'Aduan yang kamu kirim muncul di sini.'}
				</p>{/if}
			<button>{composing ? 'Simpan draf' : hasDraft ? 'Edit draf' : 'Buat aduan'}</button>
		</form>
		<div class="panel">
			<h4>Pemberitahuan</h4>
			<p><strong>Tersimpan</strong><br />Perubahan profil sudah disimpan.</p>
			<p>Tim support membalas di hari kerja.</p>
		</div>
	</div>
	<div class="schedule">
		<h3>Jadwal acara</h3>
		<p>Pilih tanggal dan waktu pelaksanaan.</p>
		<div class="picker">
			<DatePicker label="Mulai acara" bind:selected bind:open />
			<input type="time" aria-label="Waktu acara" bind:value={time} required />
		</div>
		<div class="actions">
			<button
				onclick={() => {
					selected = new Date(2026, 11, 18);
					open = true;
					time = '09:30';
					saved = '';
				}}
			>
				Batal
			</button>
			<button
				disabled={!time}
				onclick={() => {
					open = false;
					saved = selected.toISOString() + time;
				}}
			>
				{saved === selected.toISOString() + time && !open ? 'Tersimpan' : 'Simpan jadwal'}
			</button>
		</div>
	</div>
</div>

<style>
	.showcase {
		display: grid;
		grid-template-columns: 347fr 360fr 468fr;
		padding: 3.04878%;
		gap: var(--card-gap);
		background: #f4f5f4;
		box-shadow: inset 0 0 0 1px var(--nu-line);
		border-radius: 4px;
		color: #111412;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--card-gap);
		min-width: 0;
	}
	form,
	.panel,
	.schedule {
		background: white;
		border: 1px solid #ddd;
		border-radius: 4px;
	}
	form {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		padding: 22px 26px;
	}
	.login {
		min-height: 307px;
	}
	.login h3 {
		margin-top: 19px;
		font-size: 20px;
	}
	h3,
	strong {
		font-weight: 600;
		letter-spacing: -0.03em;
	}
	h3 {
		font-size: 18px;
	}
	form p,
	.schedule p {
		color: #737373;
		margin-top: 10px;
		font-size: 15px;
	}
	input,
	form button,
	.actions button {
		border-radius: 4px;
		height: 48px;
		padding: 0 16px;
		font-weight: 500;
	}
	input {
		width: 100%;
		border: 1px solid #ccc;
		margin-top: 18px;
		font-weight: 400;
	}
	form button {
		background: #19b378;
		color: white;
		margin-top: 18px;
		min-width: 130px;
	}
	.login button {
		width: 100%;
	}
	.report {
		min-height: 250px;
		justify-content: center;
	}
	.panel {
		min-height: 252px;
		padding-bottom: 20px;
		color: #525252;
		font-size: 15px;
	}
	h4 {
		font: 12px/54px var(--nu-font-mono);
		letter-spacing: 0.15em;
		text-transform: uppercase;
		padding-left: 26px;
		border-bottom: 1px solid #ddd;
		margin-bottom: 22px;
	}
	.panel button {
		display: block;
		width: 70%;
		margin-left: 26px;
		height: 43px;
		text-align: left;
		border-radius: 4px;
		padding-left: 13px;
	}
	.panel button[aria-pressed='true'],
	.panel p {
		background: #e9faf3;
		color: #0c6e49;
	}
	.panel p {
		margin: 0 7.5% 14px;
		border: 1px solid #a3edcc;
		border-radius: 4px;
		padding: 15px;
	}
	.panel p + p {
		background: #eff9ff;
		border-color: #bce6ff;
		color: #075985;
	}
	.stack:nth-child(2) .panel {
		min-height: 318px;
	}
	.schedule {
		min-width: 0;
		min-height: 594px;
		padding: 22px 13.25% 60px;
		position: relative;
	}
	.schedule h3 {
		font-size: 24px;
		letter-spacing: -0.05em;
	}
	.schedule p {
		margin: 5px 0 32px;
		font-size: 16px;
		color: #525252;
	}
	.schedule :global(.sample) {
		border: none;
		padding: 0;
		box-shadow: none;
		margin: auto;
	}
	.schedule :global(.value) {
		margin-top: 10px;
	}
	.report p {
		overflow-wrap: anywhere;
		max-width: 100%;
	}
	.picker {
		position: relative;
		max-width: 420px;
		margin: auto;
	}
	.picker input {
		position: absolute;
		right: 11%;
		top: calc(1.5em + 17px);
		width: 34%;
		height: 24px;
		font-size: 14px;
		margin: 0;
		padding: 0 4px;
		border: 0;
		border-left: 1px solid #ddd;
		border-radius: 0;
		background: white;
	}
	.picker input::-webkit-calendar-picker-indicator {
		display: none;
	}
	.actions {
		position: absolute;
		bottom: 18px;
		right: 6%;
		display: flex;
		gap: 12px;
	}
	.actions button {
		border: 1px solid #ccc;
		height: 40px;
		min-width: 95px;
	}
	.actions button + button {
		color: white;
		background: #0c6e49;
		border: none;
		width: 190px;
	}
	button:hover {
		filter: brightness(0.94);
		text-decoration: underline;
	}
	@media (max-width: 1279px) {
		.schedule {
			padding-inline: 6%;
		}
		form {
			padding-inline: 14px;
		}
		.showcase {
			font-size: 14px;
		}
		.actions button + button {
			width: auto;
		}
	}
	@media (max-width: 1080px) {
		.showcase {
			grid-template-columns: 1fr 1fr;
		}
		.schedule {
			grid-column: 1/-1;
			padding-inline: max(12px, 50% - 180px);
		}
		.actions {
			right: 50%;
			transform: translateX(50%);
			white-space: nowrap;
		}
	}
	@media (max-width: 680px) {
		.showcase {
			grid-template-columns: 1fr;
		}
		.schedule :global(.value) {
			gap: 5px;
			padding: 0 6px;
			font-size: 13px;
		}
		.picker input {
			font-size: 12px;
		}
	}
</style>
