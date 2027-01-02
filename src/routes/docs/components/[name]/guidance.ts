export interface Guidance {
	parts: [string, string][];
	good: string;
	avoid: string;
	access: string;
}

const guides: Record<string, Guidance> = {
	'animated-button': {
		parts: [
			[
				'Label dan ikon',
				'Gunakan label untuk menggulir huruf satu per satu. Teks di antara tag bergulir sekaligus. Isi icon dengan simbol seperti ↗ atau ✓, atau kosongkan untuk menyembunyikannya.'
			],
			[
				'Tautan dan aksi',
				'Gunakan href untuk membuka tautan. Tanpa href, komponen menampilkan tombol dengan tipe button. Gunakan onclick untuk aksi atau type="submit" untuk mengirim formulir.'
			],
			[
				'Tampilan dan kecepatan',
				'Pilih variant dark, primary, atau accent dan size sm, md, atau lg. Nilai bawaan adalah dark, md, dan speed 1. Gunakan speed 2 untuk gerakan dua kali lebih cepat atau 0.5 untuk memperlambatnya.'
			]
		],
		good: 'Pilih label singkat yang menjelaskan tujuan tombol, misalnya “Buka GitHub”.',
		avoid: 'Mengandalkan gerakan ikon sebagai satu-satunya petunjuk aksi.',
		access:
			'Tekan Tab untuk melihat animasi fokus. Jika pengguna mengaktifkan pengurangan gerakan, huruf dan ikon tetap diam dan kilau dinonaktifkan.'
	},
	'login-button': {
		parts: [
			[
				'Tampilan',
				'Tampilan bawaan outline memakai logo NU.ID dua warna di atas latar putih. Gunakan outline-green atau outline-purple untuk garis tepi berwarna. Pada outline-motion, garis tepi abu-abu berubah menjadi garis hijau dan ungu yang bergerak mengelilingi tombol saat loading. Varian gradient memakai latar ungu ke hijau dengan logo dan teks putih. Varian gradient-motion menambahkan aliran warna dan kilau berulang. Varian star-motion menggerakkan pola Star Texture di atas latar hijau tua. Pilih boxed untuk menempatkan logo di dalam kotak putih pada tombol gelap.'
			],
			[
				'Label',
				'Teks bawaan “Continue with NU.ID” dapat diubah melalui properti label. Ukuran web tersedia dalam sm, md, dan lg.'
			],
			[
				'Integrasi',
				'Hubungkan onclick di Svelte atau onClick di React ke fungsi login aplikasi. Aktifkan loading selama proses berlangsung. Lingkaran loading mengikuti warna logo tiap varian tanpa menggeser teks.'
			]
		],
		good: 'Tampilkan satu gaya tombol NU.ID di halaman masuk.',
		avoid: 'Meminta kata sandi NU.ID di formulir aplikasi.',
		access:
			'Pertahankan nama NU.ID dalam teks tombol. Sampaikan hasil proses melalui pesan status yang dapat dibaca pembaca layar.'
	},
	'contribution-chart': {
		parts: [
			[
				'Data',
				'Masukkan date dalam format YYYY-MM-DD dan value berupa jumlah aktivitas. Entri pada tanggal yang sama dijumlahkan.'
			],
			[
				'Periode',
				'Kalender mencakup 365 hari hingga endDate atau tanggal terakhir dalam data. Hari tanpa data dihitung nol.'
			],
			[
				'Tampilan',
				'Gunakan view dengan nilai both, 3d, atau calendar. Atur duration dalam milidetik untuk animasi awal.'
			]
		],
		good: 'Tentukan endDate hari ini untuk menghitung rentetan hari aktif sampai hari ini.',
		avoid: 'Menggabungkan waktu lokal dan UTC tanpa menyamakan tanggal lebih dahulu.',
		access:
			'Tekan Tab lalu gunakan tombol panah untuk membaca aktivitas tiap tanggal. Kalender datar membantu membaca batang yang tertutup.'
	},
	'donut-chart': {
		parts: [
			[
				'Data',
				'Isi label dan value untuk setiap sumber kunjungan. Warna tiap segmen bisa diatur lewat color pada data.'
			],
			[
				'Periode',
				'Kirim nilai baru dalam urutan kategori yang sama saat berganti periode agar gerakan segmen mudah diikuti.'
			],
			[
				'Angka',
				'Gunakan formatValue untuk mengatur format jumlah. Atur duration menjadi 0 untuk mematikan animasi.'
			]
		],
		good: 'Pilih kategori yang saling terpisah dan membentuk satu total.',
		avoid: 'Memakai angka negatif atau total nol.',
		access:
			'Gunakan Tab untuk berpindah antartombol legenda dan Enter untuk memilih sumber kunjungan.'
	},
	'pie-chart': {
		parts: [
			[
				'Data',
				'Isi label dan value untuk tiap kategori. Gunakan color untuk mengubah warna segmen.'
			],
			[
				'Tampilan',
				'Pilih variant pie, ring, atau semi. Gunakan showTotal={false} jika total sudah ditampilkan di atas grafik.'
			],
			[
				'Angka',
				'Gunakan formatValue untuk menampilkan jumlah sesuai satuan data. Persentase dihitung dari total semua kategori.'
			]
		],
		good: 'Gunakan sedikit kategori dengan total yang jelas.',
		avoid: 'Menggunakan nilai negatif atau menghitung satu transaksi dalam dua kategori.',
		access:
			'Pilih kategori melalui tombol legenda dengan Tab dan Enter. Setiap tombol memuat jumlah dan persentase.'
	},
	chart: {
		parts: [
			[
				'Data',
				'Isi data dengan pasangan label singkat dan value berupa angka. Urutan data menentukan posisi saat animasi.'
			],
			[
				'Tampilan',
				'Gunakan type untuk mengganti grafik. Atur color untuk seluruh seri atau beri warna pada tiap titik.'
			],
			[
				'Animasi',
				'Atur duration dalam milidetik (bawaan 850). Gunakan 0 untuk menonaktifkan gerakan.'
			]
		],
		good: 'Gunakan garis untuk tren dan batang untuk membandingkan kategori.',
		avoid: 'Diagram donat untuk nilai negatif atau data yang totalnya nol.',
		access:
			'Beri nama grafik melalui label. Tekan Tab lalu gunakan tombol panah untuk membaca nilai. Animasi mengikuti preferensi pengurangan gerak perangkat.'
	},
	dialog: {
		parts: [
			['Judul', 'Sebutkan tindakan yang perlu dikonfirmasi, misalnya “Tutup aduan?”'],
			['Pesan', 'Jelaskan apa yang berubah setelah pengguna melanjutkan.'],
			['Tindakan', 'Sediakan jalan keluar yang jelas dan beri nama tindakan utama sesuai hasilnya.']
		],
		good: '“Hapus foto?” diikuti tombol Batal dan Hapus foto.',
		avoid: '“Anda yakin?” dengan pilihan Ya dan Tidak tanpa keterangan.',
		access:
			'Saat dialog terbuka, fokus harus berada di dalamnya. Coba berpindah dengan Tab, lalu tekan Escape dan pastikan fokus kembali ke tombol pembuka.'
	},
	form: {
		parts: [
			['Kelompok', 'Satukan isian yang berhubungan dalam fieldset dengan judul singkat.'],
			['Validasi', 'Tampilkan alasan kesalahan dan cara memperbaikinya di dekat isian.'],
			['Pengiriman', 'Pertahankan data yang sudah diisi saat proses gagal.']
		],
		good: 'Kelompokkan nama dan nomor telepon dalam bagian Data diri.',
		avoid: 'Mencampur data pembayaran dan identitas tanpa pembatas.',
		access:
			'Gunakan label pada setiap isian dan urutkan fokus mengikuti urutan baca. Saat pengiriman gagal, arahkan fokus ke isian pertama yang perlu diperbaiki.'
	},
	field: {
		parts: [
			['Label', 'Sebutkan data yang diminta dan pertahankan label setelah pengguna mengetik.'],
			['Petunjuk', 'Tambahkan contoh format atau ketentuan jika diperlukan.'],
			['Pesan kesalahan', 'Tunjukkan bagian yang perlu diperbaiki dan berikan contoh yang valid.']
		],
		good: '“Alamat email” dengan contoh nama@contoh.id.',
		avoid: 'Menggunakan placeholder sebagai satu-satunya label.',
		access:
			'Teruskan atribut control ke input, select, atau textarea agar label dan pesan terbaca bersama isian.'
	},
	'rich-text-editor': {
		parts: [
			[
				'Format',
				'Pilih teks lalu cari nama font di Jenis huruf. Editor memuat font dari Google Fonts saat dipilih atau saat dokumen dibuka.'
			],
			[
				'Struktur',
				'Atur judul, perataan, spasi baris, dan daftar centang. Di layar kecil, buka Format lainnya untuk melihat semua alat.'
			],
			[
				'Gambar',
				'Klik Sisipkan gambar atau tempel dengan Ctrl/⌘ + V. Pilih gambar untuk mengatur posisi dan lebar, atau tarik sudutnya. Gambar lokal disimpan sebagai Base64 di HTML.'
			],
			[
				'Nilai',
				'Gunakan bind:value untuk membaca HTML atau name untuk mengirimnya melalui formulir.'
			]
		],
		good: 'Gunakan untuk isi artikel yang membutuhkan subjudul dan daftar.',
		avoid:
			'Untuk jawaban pendek tanpa format, gunakan isian teks biasa. Sanitasi HTML dari pengguna sebelum menampilkannya kembali.',
		access:
			'Beri label yang menjelaskan isi editor. Gunakan Tab untuk menjangkau tombol dan Ctrl atau Command + B untuk menebalkan teks.'
	},
	'date-picker': {
		parts: [
			['Tanggal', 'Tampilkan tanggal terpilih dengan urutan hari, bulan, dan tahun.'],
			[
				'Navigasi',
				'Gunakan panah untuk berpindah bulan. Klik judul bulan dan tahun untuk memilih tahun, lalu pilih tanggal.'
			],
			['Pilihan', 'Klik tanggal untuk memperbarui nilai dan menutup kalender.']
		],
		good: '“Tanggal keberangkatan” agar konteks pilihan jelas.',
		avoid: 'Tanggal singkat seperti 03/04/26 tanpa petunjuk format.',
		access:
			'Gunakan Tab untuk berpindah tombol dan Enter untuk memilih. Escape kembali dari daftar tahun ke kalender. Di kalender, Escape mengembalikan fokus ke kolom tanggal.'
	},
	select: {
		parts: [
			['Label', 'Sebutkan informasi yang perlu dipilih.'],
			['Pilihan', 'Tampilkan satu nilai terpilih saat daftar tertutup.'],
			[
				'Ikon',
				'Tambahkan snippet icon pada opsi. Ikon muncul di daftar dan di samping nilai terpilih. Tetap gunakan label teks yang jelas.'
			],
			[
				'Ukuran',
				'Tinggi opsi sm dan md (standar) adalah 32 px di desktop dan 44 px di layar hingga 40rem. Opsi lg tetap 48 px.'
			],
			[
				'Nonaktif',
				'Gunakan disabled pada Select untuk menonaktifkan seluruh kontrol, atau disabled: true pada satu opsi agar pilihan lain tetap tersedia.'
			]
		],
		good: 'Gunakan Select untuk daftar singkat, seperti pilihan warna.',
		avoid: 'Untuk daftar panjang yang perlu dicari, gunakan Combobox.',
		access:
			'Gunakan panah untuk menelusuri pilihan, Enter atau Spasi untuk memilih, dan Escape untuk menutup daftar.'
	},
	combobox: {
		parts: [
			['Label', 'Beri nama yang menjelaskan jenis pilihan.'],
			['Pencarian', 'Gunakan kata yang dikenal pengguna dan kelompokkan daftar yang panjang.'],
			['Hasil', 'Tampilkan nilai terpilih saat daftar tertutup.']
		],
		good: 'Kolom provinsi yang bisa dicari berdasarkan nama wilayah.',
		avoid: 'Memaksa pengguna mengingat kode wilayah untuk mencari nama.',
		access:
			'Pastikan pengguna dapat menelusuri opsi dengan tombol panah, memilih dengan Enter, dan menutup daftar dengan Escape.'
	},
	'input-group': {
		parts: [
			['Awalan', 'Letakkan kode negara atau mata uang sebelum kolom.'],
			['Isian', 'Biarkan pengguna mengetik bagian yang dapat berubah.'],
			['Akhiran', 'Tempatkan satuan setelah nilai jika dibaca dari kiri ke kanan.']
		],
		good: 'Tampilkan +62 sekali di depan nomor telepon.',
		avoid: 'Meminta pengguna mengetik ulang awalan yang sudah ada.',
		access:
			'Sertakan satuan atau kode negara dalam label atau petunjuk yang terhubung dengan input.'
	},
	choice: {
		parts: [
			['Checkbox', 'Gunakan untuk pilihan mandiri yang boleh dipilih bersamaan.'],
			['Radio', 'Gunakan untuk satu pilihan dari satu kelompok.'],
			['Kelompok', 'Tulis pertanyaan sebagai judul dan gunakan jawaban yang sejajar.']
		],
		good: '“Pilih sesi” dengan opsi Pagi dan Siang berupa radio.',
		avoid: 'Checkbox untuk beberapa pilihan yang saling meniadakan.',
		access:
			'Gabungkan pilihan terkait dalam fieldset dan legend. Hubungkan label agar teksnya bisa diklik.'
	},
	switch: {
		parts: [
			['Label', 'Sebutkan pengaturan yang akan diubah.'],
			['Status', 'Terapkan perubahan segera setelah saklar diaktifkan.'],
			['Nonaktif', 'Berikan alasan ketika pengguna tidak dapat mengubah pengaturan.']
		],
		good: '“Notifikasi email” dengan status aktif atau nonaktif.',
		avoid: 'Menggunakan saklar untuk tindakan sekali jalan seperti mengirim pesan.',
		access:
			'Pertahankan label yang sama untuk kedua status. Pastikan tombol Spasi bisa mengubah pilihan saat saklar mendapat fokus.'
	},
	file: {
		parts: [
			['Berkas', 'Jelaskan dokumen yang perlu disiapkan.'],
			['Batasan', 'Sebutkan format, ukuran maksimum, dan jumlah berkas sebelum pemilihan.'],
			['Hasil', 'Tampilkan nama berkas dan sediakan cara mengganti pilihan.']
		],
		good: '“Unggah foto profil” dengan petunjuk JPG atau PNG, maksimal 2 MB.',
		avoid: 'Baru menjelaskan persyaratan setelah unggahan gagal.',
		access:
			'Pertahankan input berkas bawaan agar pemilih berkas dapat dibuka dengan keyboard. Kaitkan petunjuk format dengan input.'
	},
	range: {
		parts: [
			['Rentang', 'Tentukan nilai paling rendah dan paling tinggi.'],
			['Langkah', 'Atur perubahan nilai sesuai tingkat ketelitian yang dibutuhkan.'],
			['Nilai', 'Tampilkan satuan dan arti batas skala.']
		],
		good: 'Skala prioritas 1 sampai 5 dengan penjelasan pada kedua ujung.',
		avoid: 'Slider untuk nomor identitas atau nominal yang harus tepat.',
		access:
			'Gunakan input range dengan label yang jelas. Tombol panah mengubah nilai sesuai langkah yang ditentukan.'
	},
	alert: {
		parts: [
			['Sukses', 'Konfirmasi hasil tindakan, seperti perubahan yang tersimpan.'],
			['Informasi', 'Sampaikan konteks yang membantu pengguna mengambil keputusan.'],
			['Peringatan', 'Jelaskan risiko atau persyaratan yang masih kurang.'],
			['Kesalahan', 'Terangkan kendala dan cara melanjutkan.']
		],
		good: '“Unggahan gagal. Periksa koneksi lalu coba lagi.”',
		avoid: '“Error 500” tanpa langkah pemulihan.',
		access:
			'Tuliskan status dalam teks. Gunakan pengumuman mendesak hanya untuk informasi yang membutuhkan perhatian segera.'
	},
	avatar: {
		parts: [
			[
				'Identitas',
				'Isi name dengan nama pengguna dan src dengan URL fotonya. Jika foto belum tersedia, Avatar menampilkan inisial nama pertama dan terakhir. Tanpa nama, ikon pengguna akan muncul.'
			],
			[
				'Ukuran',
				'Pilih xs (24 px), sm (32 px), md (40 px), lg (48 px), atau xl (64 px). Gunakan ukuran yang sama dalam satu grup.'
			],
			[
				'Status',
				'Gunakan online, away, busy, atau offline sesuai informasi kehadiran yang tersedia. Kosongkan status jika belum diketahui.'
			]
		],
		good: 'Tampilkan nama dan peran di samping foto pada profil anggota tim.',
		avoid: 'Mengandalkan inisial saja untuk membedakan dua anggota dengan nama serupa.',
		access:
			'Sertakan nama dan status dalam teks. Gunakan decorative jika informasi yang sama sudah tertulis di samping avatar.'
	},
	badge: {
		parts: [
			['Label', 'Gunakan satu atau dua kata yang mudah dipindai.'],
			['Warna', 'Pertahankan arti warna pada semua daftar.'],
			[
				'Ukuran',
				'Gunakan sm di tabel padat, md (bawaan) di daftar, dan lg untuk menonjolkan status utama.'
			],
			['Posisi', 'Dekatkan status dengan objek yang dijelaskan.']
		],
		good: '“Diterima”, “Dikerjakan”, dan “Selesai” pada daftar tiket.',
		avoid: 'Titik warna tanpa teks atau keterangan status.',
		access:
			'Pastikan status bisa dibaca tanpa mengandalkan warna. Untuk tindakan interaktif gunakan tombol atau tautan.'
	},
	'empty-state': {
		parts: [
			['Judul', 'Jelaskan apa yang belum tersedia.'],
			['Deskripsi', 'Beri tahu kapan data akan muncul atau mengapa daftar kosong.'],
			['Tindakan', 'Tawarkan langkah pertama yang relevan.']
		],
		good: '“Belum ada proyek” dengan tombol Buat proyek.',
		avoid: '“Tidak ada data” tanpa konteks atau langkah berikutnya.',
		access:
			'Sediakan judul dan penjelasan dalam teks. Sembunyikan ilustrasi dekoratif dari pembaca layar.'
	},
	card: {
		parts: [
			['Judul', 'Kenalkan satu objek atau topik pada setiap kartu.'],
			['Isi', 'Utamakan informasi yang dibutuhkan untuk mengambil keputusan.'],
			[
				'Footer',
				'Gunakan footer untuk menampilkan ringkasan atau tindakan yang berkaitan dengan isi kartu.'
			]
		],
		good: 'Satu kartu untuk satu tiket dengan ringkasan dan tautan detail.',
		avoid: 'Menyatukan beberapa tiket dan satu tombol tanpa objek yang jelas.',
		access:
			'Gunakan tingkat judul yang sesuai dengan halaman. Hindari meletakkan tombol di dalam tautan yang membungkus seluruh kartu.'
	},
	'hero-section': {
		parts: [
			[
				'Layout',
				'Pilih tata letak di galeri. Buka tab Kode untuk menyalin contoh yang sedang dipilih. Tanpa prop layout, isi tampil rata tengah.'
			],
			[
				'Judul',
				'Gunakan title untuk pesan utama. Tambahkan eyebrow untuk kategori dan description untuk penjelasan singkat.'
			],
			[
				'Aksi',
				'Isi actions dengan tautan atau tombol. Sesuaikan tujuan tautan, data, dan proses pengiriman formulir dengan aplikasimu.'
			],
			[
				'Media',
				'Isi media dengan gambar, ilustrasi, atau formulir. Galeri memakai tiga gambar. Layout dua kolom akan bertumpuk saat ruangnya sempit.'
			]
		],
		good: 'Pilih satu ajakan yang jelas, seperti “Lihat rute” untuk halaman wisata.',
		avoid: 'Menaruh judul di dalam gambar atau memberi semua tombol penekanan yang sama.',
		access:
			'Judul memakai h1 secara bawaan. Pilih heading="h2" jika halaman sudah memiliki judul utama. Beri gambar informatif teks alternatif, kosongkan alt untuk gambar dekoratif, dan periksa kontras teks di atas foto.'
	},
	'page-header': {
		parts: [
			['Konteks', 'Tampilkan nama bagian induk bila membantu orientasi.'],
			['Judul', 'Gunakan nama yang konsisten dengan menu aktif.'],
			['Aksi', 'Pilih satu tindakan utama untuk halaman ini.']
		],
		good: 'Judul “Proyek” dengan tombol Buat proyek.',
		avoid: 'Memenuhi area judul dengan semua tindakan pada setiap baris.',
		access:
			'Jadikan judul halaman sebagai heading utama. Pastikan urutan baca tetap jelas ketika tombol berpindah ke baris berikutnya.'
	},
	table: {
		parts: [
			['Kolom', 'Berikan nama yang spesifik pada setiap kolom.'],
			['Baris', 'Tampilkan satu objek per baris dan pertahankan format yang seragam.'],
			['Layar kecil', 'Izinkan tabel digeser secara horizontal tanpa menggeser halaman.']
		],
		good: 'Kolom terpisah untuk nama, unit, dan status yang perlu dibandingkan.',
		avoid: 'Menggabungkan semua informasi dalam satu kolom panjang.',
		access:
			'Gunakan elemen table dan th dengan scope yang sesuai. Tambahkan caption jika isi tabel tidak jelas dari judul terdekat.'
	},
	dropdown: {
		parts: [
			[
				'Pemicu',
				'Pilih variant dan size sesuai konteks. Saat memakai iconOnly, isi label dengan nama aksi untuk pembaca layar.'
			],
			[
				'Tujuan',
				'Isi href untuk tautan atau onSelect untuk menjalankan aksi. Gunakan disabled jika aksi belum tersedia.'
			],
			[
				'Posisi',
				'Gunakan align="end" untuk menu di tepi kanan baris. Secara default, menu sejajar dengan sisi kiri tombol.'
			],
			[
				'Navbar',
				'Untuk submenu di Navbar, isi items pada satu entri dengan daftar tautan. Tandai tujuan aktif lewat current.'
			]
		],
		good: 'Kelompokkan Panduan, Komponen, dan Spasi di bawah Sumber daya.',
		avoid: 'Memakai menu aksi untuk memilih nilai formulir. Gunakan Select untuk pilihan tersebut.',
		access:
			'Gunakan tombol panah untuk berpindah, Enter untuk memilih, dan Escape untuk menutup menu. Home dan End menuju awal dan akhir daftar.'
	},
	tooltip: {
		parts: [
			[
				'Pemicu',
				'Masukkan teks atau ikon ke dalam Tooltip. Komponen web menyediakan tombol atau tautan jika href diisi. Gunakan label untuk menamai tombol yang hanya berisi ikon.'
			],
			[
				'Posisi',
				'Pilih top, right, bottom, atau left lewat side. Tooltip berpindah sisi bila ruang tidak cukup. Gunakan arrow={false} untuk menyembunyikan panah.'
			],
			[
				'Warna',
				'Atur tone ke dark, light, brand, atau accent. Pastikan teks tetap kontras dengan latarnya.'
			],
			[
				'Gerakan',
				'Tooltip mengembang dari arah tombol dengan pantulan ringan. Atur jeda lewat delay dalam milidetik. Jeda bawaan 180 milidetik hanya berlaku untuk kursor. Fokus keyboard langsung menampilkan keterangan.'
			]
		],
		good: 'Jelaskan siapa yang bisa membaca dokumen lewat keterangan di tombol Akses.',
		avoid: 'Menyembunyikan instruksi wajib, pesan kesalahan, atau tautan di dalam tooltip.',
		access:
			'Tombol terhubung ke keterangan lewat aria-describedby. Tekan Escape untuk menutup tanpa memindahkan fokus. Animasi dinonaktifkan saat pengguna memilih gerakan terbatas.'
	},
	breadcrumbs: {
		parts: [
			['Urutan', 'Susun items dari halaman induk paling atas hingga halaman yang sedang dibuka.'],
			[
				'Tautan',
				'Isi label dengan nama halaman dan href dengan alamatnya. Tanpa href, label tampil sebagai teks.'
			],
			[
				'Tampilan',
				'Pilih separator berupa chevron, slash, atau dot. Gunakan homeIcon jika tautan pertama menuju beranda.'
			],
			[
				'Halaman aktif',
				'Item terakhir selalu tampil sebagai teks. Aktifkan highlight untuk memberi latar hijau pada halaman aktif.'
			],
			[
				'Jalur panjang',
				'Aktifkan collapsible untuk meringkas jalur dengan empat item atau lebih. Tekan tombol tiga titik untuk menampilkan semua tingkat, lalu tombol minus untuk meringkasnya kembali.'
			]
		],
		good: 'Gunakan jalur “Dokumentasi › Komponen › Breadcrumbs” agar pembaca bisa kembali ke daftar komponen.',
		avoid: 'Menampilkan riwayat klik pengguna yang bisa berbeda untuk halaman yang sama.',
		access:
			'Gunakan label yang membedakan navigasi ini dari menu lain. Pembaca layar mengenali halaman aktif melalui aria-current="page".'
	},
	navbar: {
		parts: [
			['Identitas', 'Letakkan logo atau nama situs di awal baris.'],
			[
				'Tautan',
				'Gunakan alamat unik untuk setiap tujuan. Isi current dengan href halaman yang sedang dibuka.'
			],
			['Aksi', 'Letakkan aksi utama seperti Masuk di ujung baris.']
		],
		good: 'Beranda, Artikel, dan Agenda sebagai tujuan utama.',
		avoid: 'Memasukkan seluruh isi peta situs ke baris navigasi.',
		access:
			'Beri setiap navigasi nama yang berbeda. Di layar kecil, tekan Escape untuk menutup menu dan kembali ke tombol Menu.'
	},
	nav: {
		parts: [
			['Kelompok', 'Susun tautan yang saling terkait di bawah judul yang ringkas.'],
			['Halaman aktif', 'Tandai satu tujuan yang sedang dibuka.'],
			['Urutan', 'Pertahankan posisi menu antarhalaman.']
		],
		good: '“Profil”, “Kotak surat”, dan “Keamanan” sebagai tujuan yang jelas.',
		avoid: 'Beberapa tautan dengan nama “Lainnya” pada tingkat yang sama.',
		access:
			'Beri nama pada setiap navigasi dan gunakan aria-current="page" pada tautan aktif. Pertahankan indikator fokus keyboard.'
	},
	logo: {
		parts: [
			['Warna', 'Gunakan logo gelap pada latar terang dan logo putih pada latar gelap.'],
			['Ukuran', 'Pertahankan proporsi logo saat mengubah tinggi.'],
			['Ruang bebas', 'Sisakan jarak yang cukup dari teks dan ikon lain.']
		],
		good: 'Gunakan simbol saja ketika nama produk sudah terlihat di sebelahnya.',
		avoid: 'Menarik logo ke satu arah atau menambahkan bayangan tebal.',
		access:
			'Berikan nama yang bermakna pada tautan beranda. Hindari pengulangan nama produk oleh pembaca layar.'
	},
	texture: {
		parts: [
			[
				'Posisi',
				'Gunakan position: relative dan isolation: isolate pada wadah. Beri tinggi atau padding agar pola terlihat.'
			],
			['Ukuran', 'Atur cellSize dalam piksel. Nilai kecil membuat pola lebih rapat.'],
			[
				'Warna',
				'Gunakan background untuk latar, lineColor untuk garis, dan hoverColor untuk sorotan.'
			],
			['Gerak', 'Atur speed untuk mengubah kecepatan atau gunakan paused untuk menjeda animasi.']
		],
		good: 'Gunakan garis tipis di belakang judul atau panel dengan latar solid.',
		avoid: 'Hindari pola kontras di belakang paragraf panjang.',
		access:
			'Pola bersifat dekoratif dan diabaikan pembaca layar. Gerak otomatis berhenti saat pengguna mengaktifkan pengurangan gerak.'
	},
	illustration: {
		parts: [
			['Konteks', 'Pilih gambar yang mendukung pesan utama.'],
			['Ukuran', 'Sisakan ruang untuk judul dan tindakan.'],
			['Gerak', 'Gunakan interaksi penunjuk sebagai detail tambahan.']
		],
		good: 'Ilustrasi gembok di samping penjelasan tentang privasi akun.',
		avoid: 'Mengandalkan animasi untuk menyampaikan instruksi penting.',
		access:
			'Jelaskan informasi penting dalam teks dan hormati pengaturan pengurangan gerak pengguna.'
	}
};

const chartTips: Record<string, [string, string]> = {
	'area-chart': [
		'Mulai sumbu nilai dari nol agar luas area sebanding dengan jumlahnya.',
		'Mengisi area untuk data yang tidak memiliki urutan waktu.'
	],
	'line-chart': [
		'Urutkan data dari waktu paling awal ke paling akhir.',
		'Menghubungkan kategori yang tidak memiliki urutan.'
	],
	'bar-chart': [
		'Gunakan label pendek agar nama kategori mudah dibaca.',
		'Menampilkan terlalu banyak batang dalam ruang sempit.'
	],
	'dot-chart': [
		'Gunakan satu titik untuk setiap pengamatan dengan satuan yang sama.',
		'Mencampur beberapa satuan dalam satu skala.'
	]
};

export function guidance(name: string, category: string): Guidance {
	if (category === 'Texture') return guides.texture;
	if (guides[name]) return guides[name];
	if (category === 'Chart') {
		const [good, avoid] = chartTips[name];
		return {
			...guides.chart,
			parts: [
				guides.chart.parts[0],
				[
					'Tampilan',
					'Kirim seluruh seri melalui data. Ubah windowSize untuk memperbesar rentang tanggal terakhir tanpa mengubah skala vertikal.'
				],
				guides.chart.parts[2]
			],
			good,
			avoid
		};
	}
	const notes: Record<string, [string, string]> = {
		'Teks bergerak': [
			'Gunakan frasa singkat yang terbaca saat animasi berhenti.',
			'Sediakan isi teks dalam urutan baca yang utuh meski huruf bergerak terpisah.'
		],
		Animasi: [
			'Pilih satu objek yang perlu mendapat perhatian.',
			'Pastikan konten tetap terlihat ketika animasi dinonaktifkan.'
		],
		Latar: [
			'Letakkan efek di belakang konten utama dan sisakan area tenang untuk teks.',
			'Periksa kontras teks saat latar paling terang dan paling gelap.'
		],
		Interaktif: [
			'Berikan petunjuk visual bahwa elemen dapat digunakan.',
			'Sediakan interaksi keyboard atau sentuhan untuk fungsi yang dijalankan dengan penunjuk.'
		],
		Mikro: [
			'Gunakan gerak singkat untuk memperjelas hasil tindakan.',
			'Lengkapi perubahan visual dengan teks atau status yang dapat dibaca teknologi bantu.'
		]
	};
	const [purpose, access] = notes[category];
	return {
		parts: [
			['Penempatan', purpose],
			['Pratinjau', 'Muat ulang halaman untuk menjalankan contoh dari awal.'],
			['Implementasi', 'Buka tab Kode untuk menyalin contoh Svelte dan memeriksa dependensi.']
		],
		good: 'Batasi efek pada bagian yang membantu pengguna memahami halaman.',
		avoid: 'Menjalankan beberapa efek yang berebut perhatian dalam satu area.',
		access: access + ' Sediakan tampilan statis saat pengurangan gerak aktif.'
	};
}
