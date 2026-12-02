# WebGIS Desa Senggigi — Versi 2

## Isi folder
| File | Fungsi |
|---|---|
| `index.html`, `style.css` | Halaman aplikasi |
| `config.js` | **Satu-satunya file yang perlu diubah** (kunci Supabase, nama desa) |
| `schema.js` | Daftar layer & isian form |
| `core.js`, `ui.js`, `admin.js` | Program aplikasi |
| `sw.js` | Membuat aplikasi bisa dibuka tanpa sinyal |
| `setup-supabase-v2.sql` | Skrip pembaruan database (dijalankan sekali di Supabase) |

## Langkah pembaruan dari versi 1
1. **Cadangkan dulu**: buka aplikasi lama → Ekspor → GeoJSON (centang link foto).
2. **Perbarui database**: Supabase → SQL Editor → New query → tempel isi `setup-supabase-v2.sql`.
   Di bagian paling bawah, pastikan email admin benar (`dodiye@gis.org`) → **Run**.
   Hasilnya menampilkan daftar pengguna dan perannya.
3. **Isi `config.js`**: salin `SUPABASE_URL` dan `SUPABASE_KEY` dari `index.html` lama Anda.
4. **Unggah ke GitHub**: di repositori `gisdesasenggigi`, hapus `index.html` lama, lalu unggah
   semua file di folder ini (Add file → Upload files). Tunggu ±1 menit.
5. Buka aplikasi, tekan **Ctrl + F5**, lalu login.

## Peran pengguna
| Peran | Bisa |
|---|---|
| **Admin** | Semua: tambah, ubah, hapus, pulihkan, lihat NIK/HP lengkap, kelola peran, cadangan |
| **Petugas** | Tambah & ubah data, isi NIK/HP (tapi hanya melihat versi tersamar) |
| **Pimpinan** | Melihat peta, statistik, laporan (NIK/HP tersamar) |
| **Publik** | Tanpa login: infrastruktur, fasilitas, wisata, kebencanaan — **tanpa data rumah warga** |

Pengguna lama dari versi 1 otomatis menjadi **Petugas**. Akun baru otomatis menjadi **Pimpinan**
sampai admin mengubahnya di menu **Admin → Pengguna**.

Akun baru dibuat di Supabase → Authentication → Users → Add user (centang Auto Confirm User).
Pastikan **Allow new users to sign up** dalam keadaan **mati** (Authentication → Sign In / Providers).

## Bekerja tanpa sinyal
- Buka aplikasi sekali saat ada sinyal (di HP, lewat alamat GitHub Pages).
- Di tab **Laporan → Simpan Peta Area Ini untuk Offline**, simpan peta dasar area kerja.
- Di lapangan tanpa sinyal: data tetap bisa diisi. Penanda kuning "X menunggu dikirim" muncul
  di atas. Data terkirim otomatis begitu ada sinyal. **Jangan logout/hapus data browser sebelum terkirim.**

## Link peta publik
`https://dodiye.github.io/gisdesasenggigi/?publik` — bisa dibagikan ke warga atau dipasang di website desa.

## Cadangan
Admin akan diingatkan bila lebih dari 7 hari belum mengunduh cadangan (Admin → Unduh Cadangan).
File cadangan berisi NIK & HP lengkap — simpan di tempat aman (Google Drive pribadi/flashdisk), jangan dibagikan.
Cadangan bisa dimasukkan kembali lewat menu Impor.

## Supabase gratis dijeda bila tidak dipakai 7 hari
Bila aplikasi tidak bisa memuat data setelah lama tidak dipakai, buka dashboard Supabase → klik **Restore project**.
