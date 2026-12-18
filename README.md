# NaekMJT

Pencari rute dan titik transit **Metro Jabar Trans (MJT)** untuk wilayah Bandung Raya. Dibangun 100% *client-side* dengan Vite, React, TypeScript, dan Tailwind CSS agar ringan dibuka di ponsel saat menunggu di halte.

Demo: https://ridhozahrann.github.io/NaekMJT/

Aplikasi ini menangani dua kendala utama penumpang MJT: jalur *loop* satu arah yang sering berbeda nama halte saat berangkat dan pulang, serta pencarian berbasis nama tempat/landmark (seperti `Tel-U`, `BIP`, `Braga`, atau `Gasibu`) tanpa harus hafal nama resmi halte.

## Koridor yang Didukung

| Kode | Rute | Jam Operasional | Catatan |
| :--- | :--- | :--- | :--- |
| **1** | Leuwipanjang - Soreang | 04:40 - 20:30 | Setiap hari (dari Terminal Leuwipanjang) |
| **2** | Kota Baru Parahyangan - Alun-Alun Bandung | 04:30 - 20:00 | Setiap hari (dari Kota Baru Parahyangan) |
| **3** | Baleendah - Bandung Electronic Center | 04:30 - 20:00 | Minggu mulai 16:00 WIB dari Baleendah; halte bertanda `*` khusus jadwal tertentu |
| **4** | Leuwipanjang - Dago | 04:30 - 20:30 | Titik akhir utara di Halte UNPAD Dipatiukur |
| **5** | UNPAD Dipatiukur - UNPAD Jatinangor | 04:30 - 20:00 | Setiap hari (dari UNPAD Dipatiukur) |
| **6** | Terminal Leuwipanjang - Terminal Majalaya | 06:00 - 13:00 | Keberangkatan terakhir pukul 13:00 WIB |
| **FD1** | Simpang Soetta Kircon - Pasar Baru ABC | 04:30 - 20:00 | Feeder dalam kota |
| **FD2** | Cicadas - Elang | 04:30 - 20:00 | Feeder lintas timur-barat |

## Cara Kerja

- **Graf berarah per arah:** Setiap halte disimpan dengan ID unik `<slug-halte>-<direction-id>` di `src/data/routes.json` sehingga halte arah pergi dan pulang pada rute *loop* tidak tertukar.
- **Dijkstra dengan penalti transit:** Mengurutkan opsi rute berdasarkan jumlah pindah bus paling sedikit, lalu jumlah halte dan waktu jalan kaki paling singkat.
- **Pencarian toleran typo:** Menggunakan `Fuse.js` untuk mencocokkan nama halte resmi maupun 39 entri alias landmark di `src/data/aliases.json`.
- **Fallback alamat bebas dan peta:** Jika lokasi tidak ada di daftar halte/alias, pengguna dapat mencari alamat melalui OpenStreetMap Nominatim atau menjatuhkan pin di peta Leaflet untuk menghitung jarak halte terdekat (*First Mile* / *Last Mile*) dengan rumus Haversine.
- **Halte sekitar dan jam operasi:** Pencarian dari alamat atau pin mencoba hingga lima halte terdekat di tiap ujung perjalanan. Jam operasi disaring berdasarkan waktu berangkat dalam WIB. Jam di data berlaku dari terminal dan belum memperhitungkan waktu tiba bus di halte atau waktu transit.
- **Statis tanpa backend:** Seluruh data rute dan riwayat pencarian (`localStorage`) berjalan di browser.

## Menjalankan Secara Lokal

```bash
git clone https://github.com/ridhozahrann/NaekMJT.git
cd NaekMJT
npm install
npm run dev
```

Untuk membuat *production build*:

```bash
npm run build
npm run preview
```

Preview produksi tersedia di path `/NaekMJT/`. Server pengembangan tetap memakai `/`.

> **Catatan Windows:** Jika PowerShell memblokir `npm.ps1` karena *ExecutionPolicy*, gunakan `npm.cmd install`, `npm.cmd run dev`, dan `npm.cmd run build`.

## Struktur Proyek

```text
NaekMJT/
├── src/
│   ├── components/         # Form input lokasi, modal peta, kartu rute, penjelajah koridor
│   ├── data/               # routes.json (8 koridor) & aliases.json (landmark)
│   ├── lib/                # routing.ts (Dijkstra), search.ts (Fuse.js), geo.ts (Haversine/Nominatim)
│   ├── types/              # Definisi tipe TypeScript
│   ├── App.tsx
│   └── main.tsx
├── index.html
├── package.json
└── vite.config.ts
```

## Catatan Data

- Daftar halte disusun dari transkrip 8 peta resmi Metro Jabar Trans.
- Sebanyak 380 dari 448 node halte sudah memiliki koordinat `lat`/`lng` dari OpenStreetMap (Overpass API & Nominatim); 68 halte minor sisanya masih bernilai `null`.
- Proyek ini bersifat independen dan tidak berafiliasi dengan Dinas Perhubungan Provinsi Jawa Barat maupun operator resmi Metro Jabar Trans.
