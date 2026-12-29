<script lang="ts">
	import { tick } from 'svelte';
	import { Button } from '#lib';
	import GuideIcon from '../../GuideIcon.svelte';
	import Customize from '../../Customize.svelte';
	import Playground from '../../Playground.svelte';
	import Examples from '../../examples/button.svelte';
	import { playgrounds, type Values } from '../../playground';
	let { values = $bindable() }: { values: Values } = $props();
	const variants = [
		['primary', 'Simpan', 'Tindakan utama pada halaman atau dialog.'],
		['accent', 'Daftar', 'Tindakan khusus yang perlu ditonjolkan.'],
		['outline', 'Batal', 'Pilihan kedua di samping tindakan utama.'],
		['ghost', 'Lewati', 'Tindakan opsional dengan prioritas rendah.'],
		['danger', 'Hapus', 'Tindakan yang menghapus data.']
	] as const;
	let replay = $state(0);
	async function configure(variant: string, text: string) {
		values = { ...playgrounds.button.values, variant, text };
		await tick();
		document.getElementById('pratinjau')?.scrollIntoView();
	}
</script>

<section id="pratinjau" aria-label="Pratinjau">
	<div class="preview">
		<div class="w-full min-w-0"><Playground name="button" {values} /></div>
	</div>
	<div id="pengaturan">
		<Customize playground={playgrounds.button} bind:values showCode={false} />
	</div>
</section>

<section id="varian">
	<h2>Varian tombol</h2>
	<div class="variants">
		{#each variants as [variant, text, note] (variant)}
			<div>
				<Button {variant} onclick={() => configure(variant, text)} title={'Atur varian ' + variant}>
					{text}
				</Button>
				<code>{variant}</code>
				<span>{note}</span>
			</div>
		{/each}
		<div>
			<Button disabled>Nonaktif</Button>
			<code>disabled</code>
			<span>Gunakan prop ini pada varian apa pun saat tindakan belum tersedia.</span>
		</div>
	</div>
</section>

<section id="label">
	<h2>Label tombol</h2>
	<div class="labels">
		<div>
			<strong><GuideIcon path="m4 12 5 5L20 6" />Disarankan</strong>
			<span>Simpan profil</span>
			Sebutkan tindakan dan objeknya.
		</div>
		<div>
			<strong><GuideIcon path="M6 6l12 12M6 18 18 6" />Hindari</strong>
			<span>Ya</span>
			“Ya” tidak menjelaskan hasil tindakan.
		</div>
	</div>
</section>
<section id="aksesibilitas">
	<h2>Aksesibilitas</h2>
	<p>
		Untuk tombol yang hanya berisi ikon, tambahkan aria-label yang menjelaskan tindakan. Misalnya,
		gunakan “Hapus foto” untuk ikon tempat sampah pada foto profil.
	</p>
	<details>
		<summary>Contoh formulir dan tombol ikon</summary>
		<button class="edit" onclick={() => replay++}>Ulangi contoh</button>
		{#key replay}<Examples />{/key}
	</details>
</section>

<style>
	.preview,
	.variants,
	.labels > div {
		border: 1px solid var(--line);
		border-radius: 4px;
	}
	.preview {
		min-height: 298px;
		display: grid;
		place-items: center;
		position: relative;
		background-color: #f8f8f8;
		padding: 46px 16px;
	}
	.edit {
		display: flex;
		align-items: center;
		gap: 6px;
		position: absolute;
		right: 10px;
		top: 8px;
		color: #48665a;
		padding: 4px 8px;
		font-size: 14px;
		font-weight: 500;
		border-radius: 4px;
	}
	.edit:hover {
		background: #e3eee8;
	}
	.variants :global(button),
	.labels span {
		font: 600 16px/22px var(--nu-font-sans);
		letter-spacing: -0.018em;
		padding: 10px 26px;
		min-height: 46px;
	}
	#pengaturan {
		margin-top: 16px;
	}
	.variants {
		margin-top: 24px;
	}
	.variants > div {
		display: grid;
		grid-template-columns: 122px 166px 1fr;
		align-items: center;
		padding: 16px 21px;
		min-height: 78px;
	}
	.variants > div + div {
		border-top: 1px solid var(--line);
	}
	.variants :global(button) {
		min-height: 44px;
		padding-inline: 12px;
	}
	.variants :global(.nu-btn-danger:not(:hover)) {
		background: #bd1d1d;
	}
	code {
		padding-left: 40px;
		color: var(--green);
		font: 500 15px/20px var(--nu-font-mono);
	}
	.variants span {
		color: var(--soft);
		line-height: 22px;
	}
	.labels {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 20px;
		margin-top: 24px;
	}
	.labels > div {
		display: flex;
		align-items: flex-start;
		flex-direction: column;
		padding: 17px 21px 20px;
		background: #f2faf6;
		font-size: 15px;
		color: var(--soft);
	}
	.labels > div + div {
		background: #fff6f6;
	}
	.labels strong {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--green);
		font-size: 16px;
		font-weight: 500;
	}
	.labels > div + div strong {
		color: #b91c1c;
	}
	.labels span {
		background: var(--green);
		border-radius: 4px;
		color: white;
		display: grid;
		place-items: center;
		min-width: 152px;
		margin: 15px 0;
	}
	details {
		position: relative;
		margin-top: 12px;
	}
	summary {
		color: var(--green);
		font-size: 14px;
		font-weight: 500;
	}
	details[open] summary {
		margin-bottom: 18px;
	}
	details .edit {
		top: -5px;
	}
	@media (max-width: 740px) {
		.preview {
			min-height: 260px;
			padding-inline: 12px;
		}
		.variants > div {
			grid-template-columns: 104px 1fr;
			gap: 12px;
			padding: 16px;
		}
		.variants span {
			grid-column: 1/-1;
			font-size: 15px;
		}
		code {
			padding-left: 8px;
		}
		.labels {
			grid-template-columns: 1fr;
			gap: 12px;
		}
		details .edit {
			position: static;
			margin-bottom: 8px;
		}
	}
</style>
