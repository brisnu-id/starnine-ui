# Riset UI kit NU (nu.id, helpdesk, form.nu.id)

Diteliti 18 Desember 2026.

## Keputusan

- Ikut tampilan nu.id sekarang: `#19B378` dengan teks putih, Sora + Geist, radius 8px dan 6px.
- Hijau dan putih, tanpa ungu, tanpa gradient. Logo dikecualikan dari aturan ungu.
- Ikon ditunda.
- Ukuran halaman (lebar container, header, hero, footer) mengikuti revamp nu.id di
  `gryzein/new-nuid`. Gradient, ungu, dan figur hairline dari revamp itu tidak diambil.

## Aplikasi dan kodenya

|                            | Kode                                                   | Teknologi             | Hijau utama            | Font              |
| -------------------------- | ------------------------------------------------------ | --------------------- | ---------------------- | ----------------- |
| nu.id (web)                | GitHub `anvie/nu-iam`                                  | Next.js, Tailwind 3   | `#19B378` + aksen ungu | Sora + Geist      |
| Helpdesk (Digdaya Support) | `scm.nu.id` `pbnu-digital/digdaya-ops/digdaya-support` | Next 16, Mantine 8    | `#017534`              | Manrope           |
| form.nu.id                 | `pbnu-digital/digdaya-form`                            | Svelte 5 + Vite, Rust | `#054B4C`              | Plus Jakarta Sans |

`pbnu-digital/nu-auth/nu.id` di GitLab adalah aplikasi mobile. Helpdesk dianggap `digdaya-support`
dan belum dikonfirmasi.

## Hal yang perlu diketahui

- **Sudah ada UI kit lain:** `pbnu-digital/research/digdaya-ui` (`@digdaya/ui`, React, hijau `#017534`,
  Manrope, versi `0.0.0`). Kit di repo ini berbeda warna dan font dengannya.
- Teks putih di `#19B378` berkontras 2,71:1, di bawah WCAG AA (4,5:1).
- form.nu.id memilih warna teks tombol otomatis, dan untuk `#19B378` hasilnya hitam. Lihat
  `adapters/README.md`.
- Ikon PNG (favicon) di `nu-iam/public` masih logo perisai lama.
- Tidak ada hex hijau resmi NU: [Perkum lambang NU](https://peraturan.nu.id/04-komisi-organisasi/perkum-17-lambang-nu/)
  hanya menyebut "hijau". Logo resmi:
  [hasil Muktamar ke-33](https://jabar.nu.or.id/nasional/banyak-yang-keliru-ini-logo-nu-resmi-hasil-muktamar-ke-33-unduh-di-sini-sG8LU).
