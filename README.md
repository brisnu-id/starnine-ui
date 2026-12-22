# NU UI

Design System 9, UI library dan brand kit NU: hijau dan putih dengan aksen ungu, tanpa gradient. Mengikuti tampilan nu.id.

## Pasang di proyek lain

Cara kerjanya seperti shadcn: file sumber disalin ke proyekmu dan jadi milikmu. Jalankan di folder
proyek. Tidak perlu `components.json` atau Tailwind. `<URL>` adalah alamat tempat repo ini di-host.

```bash
npx shadcn@latest add <URL>/r/all.json      # seluruh library
npx shadcn@latest add <URL>/r/button.json   # satu komponen
npx shadcn@latest add <URL>/r/styles.json   # gaya dan aturan saja (React, HTML)
```

| Item                                                                                                        | Isi                                      |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `all`                                                                                                       | semua di bawah ini                       |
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
- Komponen hanya untuk Svelte 5.29+. React (nu.id, helpdesk) memakai `styles` dan class CSS-nya.

## Aturan

Ada di [registry/NU-UI-RULES.md](registry/NU-UI-RULES.md) dan ikut terpasang. Supaya AI agent
membacanya, rujuk file itu dari `AGENTS.md` atau `CLAUDE.md` proyekmu.

## Kembangkan

```bash
bun install
bun run dev --open     # / contoh, /docs dokumentasi, /brand, /llms.txt, /r/<item>.json registry
bun run lint && bun run check && bun run test
bun run build
ORIGIN=https://alamat-kamu node build   # tanpa ORIGIN, perintah pasang di halaman bisa salah
```

| Folder            | Isi                                                             |
| ----------------- | --------------------------------------------------------------- |
| `src/lib`         | komponen, gaya, logo                                            |
| `src/routes/r`    | definisi registry, dibangun dari `src/lib`                      |
| `src/routes/docs` | halaman dokumentasi dan contoh per komponen                     |
| `registry`        | aturan yang ikut terpasang                                      |
| `adapters`        | [penyesuaian untuk helpdesk dan form.nu.id](adapters/README.md) |
| `docs`            | [hasil riset](docs/riset-ui-kit.md)                             |

Komponen baru: taruh di `src/lib/components`, ekspor di `src/lib/index.ts`, daftarkan di
`src/routes/r/registry.ts`, beri class CSS-nya di `src/routes/docs/docs.ts`, dan buat contohnya di
`src/routes/docs/examples/<nama>.svelte`. Halaman docs, versi `.md`, dan `llms.txt` ikut terisi.

Efek baru: taruh di `src/lib/effects/<Nama>.svelte` (CSS biasa, tanpa Tailwind), daftarkan di
`src/routes/r/effects.ts`, dan buat contohnya di `src/routes/docs/effects/<nama>.svelte`. Efek hanya
untuk Svelte dan dimuat di browser saja.

Efek di `src/lib/effects` diporting dari [svelte-bits](https://github.com/DavidHDev/svelte-bits) karya
David Haz, dengan izin pembuatnya.

Contoh React, Vue, dan HTML dibuat otomatis dari contoh Svelte. Kalau contohnya butuh skrip atau aset
sendiri (seperti dialog), tulis versinya di `registry/examples/<nama>.tsx`, `.vue`, atau `.html`.
