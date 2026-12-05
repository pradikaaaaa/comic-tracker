# Rak Komik

Website Next.js untuk mencatat koleksi komik pribadi dari Google Sheet, supaya tahu komik mana yang sudah dibeli dan mana yang belum. Tampilannya dibuat untuk HP.

## 1. Siapkan Google Sheet

Baris pertama berisi judul kolom. Urutan kolom bebas, dan nama kolom tidak peka huruf besar/kecil.

| Kolom      | Wajib | Isi                                                          |
|------------|-------|--------------------------------------------------------------|
| `Judul`    | ya    | Judul seri. Baris dengan judul sama digabung jadi satu kartu. |
| `Volume`   | tidak | Nomor volume. Kosongkan untuk buku tunggal (one shot).        |
| `Status`   | ya    | `Sudah` / `Belum`, atau checkbox (TRUE/FALSE).                |
| `Penerbit` | tidak |                                                              |
| `Harga`    | tidak | Angka, misalnya `35000`                                      |
| `Tanggal`  | tidak | Tanggal beli                                                 |
| `Catatan`  | tidak |                                                              |

Status dianggap **sudah** bila isinya `Sudah`, `Ya`, `TRUE`, `1`, `v`, `✓`, atau `x`. Isi lain dianggap **belum**.

Supaya cepat, impor `template-sheet.csv` ke Google Sheets lewat **File → Impor**.

Lalu klik **Bagikan → Siapa saja yang memiliki link → Viewer**.

## 2. Atur environment

```bash
cp .env.example .env.local
```

Isi `GOOGLE_SHEET_URL` dengan link sheet. `GOOGLE_SHEET_NAME` boleh diisi nama tab (opsional).
Kalau `GOOGLE_SHEET_URL` kosong, website menampilkan data contoh.

## 3. Aktifkan tambah / edit / hapus (opsional)

Tanpa langkah ini website hanya bisa membaca. Untuk bisa menulis ke sheet, pasang Google Apps Script sebagai jembatan:

1. Buka Google Sheet, lalu pilih **Ekstensi → Apps Script**.
   > Muncul *"Maaf, saat ini tidak dapat membuka file"*? Biasanya browser sedang login ke beberapa akun Google sekaligus. Coba di jendela Incognito dengan akun pemilik sheet saja. Bisa juga karena file masih **.xlsx**; ubah dulu lewat **File → Simpan sebagai Google Spreadsheet**. Kalau tetap gagal, buat project baru di [script.google.com](https://script.google.com) dan isi `SPREADSHEET_ID` di `Code.gs`.
2. Hapus isi `Code.gs`, lalu tempel seluruh isi [apps-script/Code.gs](apps-script/Code.gs).
3. Ganti nilai `SECRET` dengan teks acak yang panjang. Kalau data tidak ada di tab pertama, isi juga `SHEET_NAME`.
4. Klik **Deploy → New deployment**. Pilih ⚙ lalu **Web app**, dengan pengaturan:
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**
5. Klik **Deploy**, izinkan akses (Authorize), lalu salin **Web app URL** yang berakhiran `/exec`.
6. Tambahkan ke `.env.local` (dan Environment Variables di Vercel):
   ```
   APPS_SCRIPT_URL=https://script.google.com/macros/s/…/exec
   APPS_SCRIPT_SECRET=<sama dengan SECRET di Code.gs>
   ADMIN_PASSWORD=<password untuk masuk mode edit>
   ```
7. Restart `npm run dev`, atau di Vercel klik **Redeploy**.

Setelah itu ikon 🔒 muncul di pojok kanan atas. Masukkan `ADMIN_PASSWORD` untuk masuk ke mode edit. Sesi tersimpan di HP/browser itu selama 180 hari.

> Kalau `Code.gs` diubah, buat versi baru lewat **Deploy → Manage deployments → ✏️ → Version: New version**. URL `/exec` tetap sama.

**Keamanan:** URL Apps Script hanya mau dipakai bila `SECRET`-nya cocok. URL dan secret itu disimpan di server, tidak pernah dikirim ke browser. Pengunjung tanpa password hanya bisa melihat data.

## 4. Jalankan

```bash
npm install
npm run dev      # http://localhost:3000
```

Untuk produksi: `npm run build` lalu `npm start`. Bisa juga deploy ke Vercel. Masukkan `GOOGLE_SHEET_URL` di menu Environment Variables.

## Cara pakai

- **Cari** judul. Ketik judul diikuti nomor volume, misalnya `naruto 12`, untuk langsung melihat jawaban **Sudah dibeli** atau **Belum dibeli**.
- **Filter** `Semua` / `Sudah` / `Belum`, lalu urutkan menurut A–Z, jumlah yang belum dibeli, atau progres.
- Ketuk nomor volume untuk melihat detail (harga, tanggal, catatan).
- Data dari sheet di-cache selama 60 detik. Tombol ⟳ mengambil data terbaru saat itu juga.

Di **mode edit**:
- Tombol **+** (kanan bawah) untuk menambah komik. Kolom volume bisa diisi `1-10` atau `1, 3, 5` sekaligus. Volume yang sudah ada otomatis dilewati.
- Ketuk nomor volume untuk **Tandai sudah/belum dibeli**, **Edit**, atau **Hapus**. Saat ditandai sudah dan kolom tanggal masih kosong, tanggal hari ini terisi otomatis.
- Setiap kartu punya tombol **+ Volume** (nomor volume berikutnya terisi otomatis) dan **Hapus seri**.
- Saat mencari `judul 12` dan volume itu belum tercatat, muncul tombol **+ Tambah**.
- Kalau sheet diubah langsung di Google Sheets saat website sedang terbuka, perubahan dari website ditolak dengan pesan "Data di sheet sudah berubah". Muat ulang dulu, supaya baris yang salah tidak ikut tertimpa.
- Di HP, pakai **Add to Home Screen** supaya website bisa dibuka seperti aplikasi.

## Struktur

- `lib/sheet.ts`: membaca sheet (lewat Apps Script atau CSV), mengenali kolom, dan mengelompokkan data per judul
- `lib/appsScript.ts`: klien web app Apps Script
- `lib/auth.ts`: password admin dan cookie sesi
- `app/actions.ts`: server actions untuk login, tambah, ubah, tandai, dan hapus
- `apps-script/Code.gs`: backend yang dipasang di Google Sheet
- `app/page.tsx`: halaman utama (server component, revalidate 60 detik)
- `app/api/comics/route.ts`: endpoint untuk tombol muat ulang
- `components/ComicTracker.tsx`: tampilan, pencarian, filter, dan mode edit
- `components/VolumeForm.tsx`, `components/Sheet.tsx`: form dan bottom sheet
