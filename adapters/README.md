# Menerapkan kit ke aplikasi lain

File di sini untuk disalin ke repo masing-masing. Belum diterapkan dan belum diuji di aplikasinya.

## Helpdesk (`pbnu-digital/digdaya-ops/digdaya-support`)

1. Salin `helpdesk/theme.ts` ke `src/theme/index.ts`.
2. Di `src/app/layout.tsx`, ganti Manrope dengan `Geist` dan `Sora` dari `next/font/google`,
   dengan `variable: "--font-geist-sans"` dan `variable: "--font-sora"`, lalu pasang keduanya di `<html>`.
3. Di `src/lib/types.ts`, status `ditinjau`: `color: "violet"` menjadi `color: "cyan"`.
4. Ganti warna yang ditulis langsung:

| Lama                            | Baru                            | File                                            |
| ------------------------------- | ------------------------------- | ----------------------------------------------- |
| `#017534`                       | `#149E69`                       | `app/globals.css`                               |
| `#EFF7F2`                       | `#E9FBF3`                       | `app/globals.css`                               |
| `#82C69D`                       | `#3DCA8F`                       | `app/globals.css`                               |
| `#292D32`                       | `#0A0A0A`                       | `app/globals.css`                               |
| `#E4E5E8`, `#CBD5E0`            | `#D8D8D8`                       | `app/globals.css`, `components/markdown.tsx`    |
| `#F8F9FA`, `#F1F3F5`            | `#F4F4F4`                       | `app/globals.css`                               |
| `#A0AEC0`                       | `#A3A3A3`                       | `app/globals.css`                               |
| `#CFE6D8`                       | `#D0F6E4`                       | `app/[app]/tiket/[id]/ticket-chat.tsx`          |
| `#4A5568`                       | `#404040`                       | `components/ui.tsx`                             |
| `#FFF8F0`, `#FDEBD8`, `#F2994A` | `#FFFBEB`, `#FDE68A`, `#92400E` | `components/ui.tsx`, `app/login/login-view.tsx` |

## form.nu.id (`pbnu-digital/digdaya-form`)

Kalau mau memasang komponennya, **wajib pakai `--path`**: di repo ini `src/` berisi backend Rust,
sedangkan kode Svelte ada di `web/`.

```bash
npx shadcn@latest add <URL>/r/all.json --path web/nu-ui
```

Semua file masuk rata ke `web/nu-ui/` (tanpa subfolder), termasuk aturannya. Jadi impornya
`./nu-ui/tokens.css`, `./nu-ui/components.css`, dan `./nu-ui/Button.svelte`.

1. Salin `form-nuid/digdaya-form.json` ke `branding/digdaya-form.json` (dipakai saat build lewat
   `FORM_BRAND`).
2. **Teks tombol:** form.nu.id memilih warna teks otomatis, dan untuk `#19B378` hasilnya **hitam**.
   Supaya putih seperti nu.id, di `web/main.js` ganti `accentText(brand.primary)` dan
   `accentText(brand.primaryHover)` menjadi `'#fff'`. Warna khusus per formulir
   (`web/Answer.svelte`) tetap otomatis.
3. Font: ganti `@fontsource-variable/plus-jakarta-sans` di `web/main.js` dengan paket Geist dan Sora,
   lalu `font` di `web/style.css`.
4. `web/style.css`: `--radius-surface: 12px` menjadi `6px`.
5. `web/FormDemo.svelte`: hapus pola titik (`radial-gradient`).

## nu.id

Warna dan fontnya sudah sama dengan kit ini. Yang perlu dibuang: palet `accent` (ungu),
`brand-gradient`, `glow`, `glow-accent`, `.btn-accent`, `.figures-accent`, dan gelombang ungu CTA.
Logo tetap.
