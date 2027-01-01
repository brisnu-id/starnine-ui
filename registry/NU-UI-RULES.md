# Aturan Starnine UI

File ini ikut terpasang bersama Starnine UI. Berlaku untuk developer dan AI agent: baca sebelum menulis UI.

## Pasang

Di React dan Svelte, import sekali di layout utama, urutannya penting:

```js
import './lib/nu-ui/styles/tokens.css';
import './lib/nu-ui/styles/components.css';
```

Sesuaikan path dengan letak file kamu. Pasang `class="nu-root"` pada pembungkus halaman atau `body`.

## Aturan

1. **Hijau dan putih.** Warna diambil dari token (`var(--nu-primary)`, `var(--nu-ink)`, dan lainnya),
   jangan menulis hex langsung di komponen.
2. **Ungu hanya aksen**, seperti di nu.id: `var(--nu-accent)`, tombol `accent`, badge `accent`.
   Satu aksen ungu per tampilan; aksi utama tetap hijau. Logo tidak diubah warnanya di luar
   varian `brand`, `white`, `green`, `ink`.
3. Hindari glow dan bayangan tebal. Gradasi pada komponen hanya untuk latar tombol NU.ID varian `gradient` dan `gradient-motion`.
4. **Radius** maksimal 4px untuk kartu, dialog, dan pemberitahuan (`--nu-radius-card`) serta
   kontrol (`--nu-radius-control`). Semua varian tombol NU.ID, termasuk saat loading, wajib
   memakai radius 4px dari `--nu-radius-control` melalui `.nu-btn`. Jangan menimpa radius di `.nu-login`.
   Bentuk lingkaran dan pil dikecualikan dari batas umum ini. Untuk elemen di dalam
   wadah, kurangi radius luar dengan jarak termasuk border, dengan batas bawah 0px.
5. **Isian selalu berlabel.** Pakai `Field`, atau `<label class="nu-label" for="…">`.
6. **Status selalu dengan teks**, tidak hanya warna.
7. **Aksi yang menghapus atau menutup** memakai tombol `danger` dan dialog konfirmasi.
8. **Ilustrasi** memakai `Illustration`, dengan sorotan hijau.
9. **Pakai yang sudah ada** sebelum membuat komponen atau class baru.

## Status tiket

| Status     | Badge     |
| ---------- | --------- |
| Diterima   | `neutral` |
| Ditinjau   | `cyan`    |
| Diteruskan | `warning` |
| Dikerjakan | `info`    |
| Selesai    | `success` |
| Ditutup    | `danger`  |

## Class tanpa komponen

Bisa dipakai di React, Svelte, atau HTML biasa:

| Kebutuhan     | Class                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------- |
| Lebar halaman | `nu-container` (84rem, jarak tepi 20–48px) untuk header, isi, dan footer                 |
| Hero          | `nu-hero` > `nu-hero-inner nu-hero-split` > `nu-hero-copy` dan `nu-hero-media`           |
| Tombol        | `nu-btn` + `nu-btn-primary` / `-accent` / `-outline` / `-ghost` / `-danger`              |
| Isian         | `nu-field`, `nu-label`, `nu-input`, `nu-hint`, `nu-error`                                |
| Pilihan       | `nu-choice`, `nu-choice-card`                                                            |
| Select + cari | `Combobox` (Svelte, React, SwiftUI, Compose); HTML: `nu-input` + `<datalist>`            |
| Saklar        | `nu-choice` > `input.nu-switch` (`type="checkbox" role="switch"`)                        |
| Input + teks  | `nu-input-group` > `nu-input-addon` / `nu-input` / `nu-btn`                              |
| Berkas        | `nu-input nu-file` pada `input type="file"`                                              |
| Slider        | `nu-range` pada `input type="range"`                                                     |
| Form          | `nu-form`, `nu-fieldset` + `nu-legend`, tombol di `nu-actions`                           |
| Status        | `nu-badge` + `nu-badge-success` / `-info` / `-cyan` / `-warning` / `-danger` / `-accent` |
| Pemberitahuan | `nu-alert` + `nu-alert-success` / `-info` / `-warning` / `-danger`                       |
| Kartu         | `nu-card`, `nu-card-header`, `nu-card-title`, `nu-card-body`                             |
| Tabel         | `nu-card nu-table-wrap` > `nu-table`                                                     |
| Menu samping  | `nu-nav` (tautan aktif: `aria-current="page"`)                                           |

## Catatan

- Teks putih di atas hijau utama berkontras 2,71:1 (di bawah WCAG AA). Ini mengikuti tampilan nu.id.
  Kalau perlu lolos AA, timpa di stylesheet aplikasimu yang dimuat setelah `tokens.css`:
  `:root { --nu-primary: var(--nu-brand-800); --nu-primary-hover: var(--nu-brand-900); }`
- Jangan mengedit file di `nu-ui/`. File yang sudah diubah ditanyakan lagi setiap kali memasang komponen.
- Efek di `effects/` boleh memakai gradient dan cahaya. Pakai untuk halaman muka dan pemasaran, bukan
  untuk layar kerja aplikasi; warna bawaannya sudah hijau NU.
- Komponen Svelte butuh Svelte 5.29 atau lebih baru. Komponen React ada di `components/*.tsx`.
- SwiftUI dan Compose tidak memakai class CSS: ambil warna dari `Nu` (`NuTokens`), jangan menulis hex,
  dan pakai komponen `Nu…`. Aturan di atas tetap berlaku.
