export const principle =
	'Dekatkan elemen yang saling terkait. Beri jarak lebih besar saat pembaca beralih ke kelompok baru.';
export const scale = [
	[4, 'Judul ke subjudul atau deskripsi, serta tombol ke label contoh di bawahnya'],
	[8, 'Judul utama (hero) ke deskripsi, serta label ke kolom isian'],
	[12, 'Antartombol dalam satu kelompok'],
	[16, 'Deskripsi ke konten, seperti tabel atau contoh kode'],
	[24, 'Antarkelompok contoh, seperti Variant dan State'],
	[32, 'Dari tabel properti ke catatan pendukung'],
	[40, 'Antarbagian utama pada layar hingga 740 px'],
	[48, 'Antarbagian utama pada layar di atas 740 px']
] as const;

export const spacingMarkdown = [
	'# Spacing',
	principle,
	'## Skala jarak',
	scale.map(([px, use]) => `- ${px} px — ${use}`).join('\n')
].join('\n\n');
