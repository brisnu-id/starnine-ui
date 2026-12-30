<script lang="ts">
	import CardNav from '#lib/effects/CardNav.svelte';

	const items = [
		{
			label: 'Layanan',
			description: 'Urus dokumen dan laporan dari satu tempat.',
			bgColor: '#0c6e49',
			textColor: '#ffffff',
			links: [
				{ label: 'Laporan bulanan', href: '#' },
				{ label: 'Permohonan izin', href: '#' }
			]
		},
		{
			label: 'Bantuan',
			description: 'Jawaban untuk pertanyaan yang sering muncul.',
			links: [
				{ label: 'Pusat bantuan', href: '#' },
				{ label: 'Hubungi petugas', href: '#' }
			]
		},
		{
			label: 'Tentang',
			description: 'Siapa kami dan bagaimana kami bekerja.',
			links: [
				{ label: 'Profil', href: '#' },
				{ label: 'Karier', href: '#' }
			]
		}
	];
</script>

<div style="width: 100%; height: 340px; padding: 24px 16px; background: var(--nu-stone, #f4f4f4);">
	<CardNav
		logo="/effects/demo/nu-mark.svg"
		logoAlt="Starnine UI"
		{items}
		cta={{ label: 'Masuk', href: '#' }}
		defaultOpen
	/>
</div>
