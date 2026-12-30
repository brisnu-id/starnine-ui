# Starnine UI

Starnine UI, UI library dan brand kit NU: hijau dan putih dengan aksen ungu, tanpa gradient. Mengikuti tampilan nu.id.

## Pasang di proyek lain

Cara kerjanya seperti shadcn: file sumber disalin ke proyekmu dan jadi milikmu. Jalankan di folder
proyek. Tidak perlu `components.json` atau Tailwind. `<URL>` adalah alamat tempat repo ini di-host.

```bash
npx shadcn@latest add <URL>/r/all-react.json      # semua komponen React (juga all-swift, all-kotlin)
npx shadcn@latest add <URL>/r/button-react.json   # satu komponen (juga button-swift, button-kotlin)
npx shadcn@latest add <URL>/r/all.json            # seluruh library Svelte
npx shadcn@latest add <URL>/r/styles.json         # gaya dan aturan saja (HTML)
```

| Item                                                                                                        | Isi                                      |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `all`                                                                                                       | semua di bawah ini                       |
| `hero-section`                                                                                              | hero dengan 12 layout web                |
| `alert`, `badge`, `button`, `card`, `dialog`, `empty-state`, `field`, `illustration`, `logo`, `page-header` | komponen Svelte, beserta gaya dan aturan |
| `styles`                                                                                                    | `tokens.css`, `components.css`, aturan   |
| `fonts`                                                                                                     | Sora, Geist, Geist Mono                  |
| `brand`                                                                                                     | logo SVG, empat varian                   |
| `rules`                                                                                                     | `NU-UI-RULES.md`                         |

- Efek dan animasi (218, dari [svelte-bits](https://sveltebits.xyz)): satu per satu, misalnya
  `npx shadcn@latest add <URL>/r/blur-text.json`, atau semuanya lewat `<URL>/r/effects.json`. Tidak
  ikut `all`, karena butuh three, gsap, ogl, motion, matter-js, dan vgpu.
- File masuk ke `src/lib/nu-ui/`, aturan ke `NU-UI-RULES.md` di root proyek.
- Folder lain: tambahkan `--path web/nu-ui` (semua file masuk ke satu folder itu, tanpa subfolder).
- File yang sama dilewati. File yang sudah kamu ubah ditanyakan dulu sebelum ditimpa.
- React: `.tsx` di `src/lib/nu-ui/components/`, memakai class CSS kit. Import `tokens.css` dan
  `components.css` sekali di layout.
- SwiftUI (iOS 16+, macOS 13+): file masuk ke `NuUI/`. Jetpack Compose (Material 3): ke `nu-ui/`,
  package `id.nu.ui`. Keduanya memakai font sistem, dan `Illustration` tidak tersedia.
- Komponen Svelte (`all`, `button`, dan lainnya) butuh Svelte 5.29+ dan dipakai situs ini sendiri.

## Hero Section

Buka `/docs/components/hero-section` untuk memilih layout, mencoba tampilan ponsel, dan
menyalin kode React atau Svelte. Tautan seperti `/docs/components/hero-section?layout=gallery`
langsung membuka contoh yang dipilih. SwiftUI dan Compose menyediakan `centered`, `split`,
`reverse`, `showcase`, dan `banner`.

Ganti gambar, tautan, dan data contoh sesuai kebutuhan. Formulir buletin hanya menyimulasikan
pengiriman. Lihat [catatan aset hero](docs/aset-hero.md) untuk asal gambar.

## Aturan

Ada di [registry/NU-UI-RULES.md](registry/NU-UI-RULES.md) dan ikut terpasang. Supaya AI agent
membacanya, rujuk file itu dari `AGENTS.md` atau `CLAUDE.md` proyekmu.

## Kembangkan

```bash
bun install
bun run dev --open     # / contoh, /docs dokumentasi, /brand, /llms.txt, /r/<item>.json registry
bun run lint && bun run check && bun run test
BASE_PATH=/starnine-ui SITE_ORIGIN=https://brisnu-id.github.io bun run build
```

Setiap push ke `main` memublikasikan folder statis `build/` melalui GitHub Actions ke
[GitHub Pages](https://brisnu-id.github.io/starnine-ui/). Gunakan URL tersebut tanpa garis miring terakhir untuk mengganti `<URL>`.

| Folder            | Isi                                                             |
| ----------------- | --------------------------------------------------------------- |
| `src/lib`         | komponen, gaya, logo                                            |
| `src/routes/r`    | definisi registry, dibangun dari `src/lib`                      |
| `src/routes/docs` | halaman dokumentasi dan contoh per komponen                     |
| `registry`        | aturan yang ikut terpasang                                      |
| `adapters`        | [penyesuaian untuk helpdesk dan form.nu.id](adapters/README.md) |
| `docs`            | [hasil riset](docs/riset-ui-kit.md)                             |

Komponen baru: taruh di `src/lib/components` (`.svelte` dan `.tsx`), `src/lib/swift/Nu<Nama>.swift`, dan
`src/lib/kotlin/Nu<Nama>.kt`, ekspor di `src/lib/index.ts`, daftarkan di
`src/routes/r/registry.ts`, beri class CSS-nya di `src/routes/docs/docs.ts`, dan buat contohnya di
`src/routes/docs/examples/<nama>.svelte`. Halaman docs, versi `.md`, dan `llms.txt` ikut terisi.

Efek baru: taruh di `src/lib/effects/<Nama>.svelte` (CSS biasa, tanpa Tailwind), daftarkan di
`src/routes/r/effects.ts`, dan buat contohnya di `src/routes/docs/effects/<nama>.svelte`. Efek hanya
untuk Svelte dan dimuat di browser saja.

Efek di `src/lib/effects` diporting dari [svelte-bits](https://github.com/DavidHDev/svelte-bits) karya
David Haz, dengan izin pembuatnya.

Contoh di docs ditulis di `registry/examples/<nama>.tsx`, `.swift`, dan `.kt`. Pola yang hanya class
CSS tidak perlu `.tsx`: contoh React-nya dibuat otomatis dari contoh Svelte.
