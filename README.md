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
- **Dijkstra yang memperhitungkan status perjalanan:** Pencarian utama meminimalkan jumlah naik bus sehingga jumlah transit paling sedikit, kemudian jumlah halte dan waktu jalan kaki paling singkat. Status tiba menggunakan bus atau berjalan kaki disimpan agar pilihan transit berikutnya dihitung dengan tepat.
- **Pencarian toleran typo:** Menggunakan `Fuse.js` untuk mencocokkan nama halte resmi maupun 40 entri alias landmark di `src/data/aliases.json`.
- **Fallback alamat bebas dan peta:** Jika lokasi tidak ada di daftar halte/alias, pengguna dapat mencari alamat melalui OpenStreetMap Nominatim atau menjatuhkan pin di peta Leaflet untuk menghitung jarak halte terdekat (*First Mile* / *Last Mile*) dengan rumus Haversine.
- **Halte sekitar dan jam operasi:** Pencarian dari alamat atau pin membandingkan rute dari hingga lima halte terdekat di tiap ujung perjalanan. Jumlah transit paling sedikit diprioritaskan, dilanjutkan total perkiraan waktu jalan kaki dan jarak akses ke halte. Jam operasi disaring berdasarkan waktu berangkat dalam WIB. Jam di data berlaku dari terminal dan belum memperhitungkan waktu tiba bus di halte atau waktu transit.
- **Pilihan halte landmark:** Landmark dengan beberapa halte menyediakan daftar pilihan halte sekitar. Gunakan GPS atau pin peta untuk menghitung jarak garis lurus dari lokasi yang tepat.
- **Lokasi saya:** Gunakan GPS untuk asal atau tujuan melalui tombol di form atau peta. Aplikasi menampilkan halte terdekat dan perkiraan akurasi GPS dari perangkat. Jika izin ditolak atau GPS tidak tersedia, gunakan pin peta.
- **Peta mengikuti jalan:** Lintasan bus dan lintasan jalan kaki antartitik transfer yang tersedia dibundel dari jaringan jalan OpenStreetMap. Saat pengguna membuka peta rute yang memiliki pin/alamat, posisi pin dan halte dikirim ke [layanan routing pejalan kaki OSRM (FOSSGIS)](https://routing.openstreetmap.de/about.html) untuk menghitung jalur berjalan kaki, jarak, dan durasi estimasinya. Perhitungan menggunakan maksimal satu permintaan setiap 1,2 detik per tab dan menyimpan hasil sementara di memori tab. Jika koneksi atau layanan routing tidak tersedia, peta menampilkan perkiraan garis lurus dan menyediakan coba lagi. Layanan FOSSGIS menyimpan permintaan routing di log server.
- **Estimasi durasi perjalanan:** Menjumlahkan perkiraan waktu di bus, waktu tunggu setiap kali naik bus, dan jalan kaki (termasuk dari atau ke alamat). Asumsi waktu di bus 2–4 menit antarhalte, disesuaikan untuk jarak yang lebih jauh dengan asumsi kecepatan 15–30 km/jam berdasarkan panjang lintasan jalan. Waktu tunggu diasumsikan 5–15 menit per naik bus.
- **Estimasi tarif perjalanan:** Tarif umum Rp4.900 dan tarif khusus terdaftar Rp2.000. Perpindahan bus dan feeder yang memenuhi syarat integrasi gratis dalam jendela 120 menit sejak tap berbayar. Kartu rute menampilkan rentang tarif berdasarkan waktu perpindahan yang diperkirakan serta tarif umum jika integrasi tidak berlaku. [Sumber tarif Pemprov Jabar](https://jabarprov.go.id/berita/naik-bus-metro-jabar-trans-lebih-asyik-dan-nyaman-ini-dia-caranya-17189) dan [integrasi Dishub Jabar](https://dishub.jabarprov.go.id/postingan/feeder-metro-jabar-trans-resmi-beroperasi-wujud-transformasi-angkot-menuju-transportasi-publik-modern-dan-terintegrasi-68fedb38abe0a12dd9917c71).
- **Lacak bus:** Buka [Passenger Information System MJT](https://mjt.trans.my.id/pis/web) atau unduh aplikasi Metro Jabar Trans di [Google Play](https://play.google.com/store/apps/details?id=ngi.muchi.mjt) dan [App Store](https://apps.apple.com/id/app/metro-jabar-trans/id6749563731). Pelacakan real-time dilakukan lewat layanan resmi MJT.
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

Untuk memperbarui data lintasan ketika urutan atau koordinat halte berubah, jalankan secara manual:

```bash
npm run generate:route-shapes
```

Proses ini menggunakan koordinat halte publik melalui [layanan routing OSRM](https://routing.openstreetmap.de/about.html) dan menyimpan polyline di `src/data/route-shapes.json`. Data jaringan jalan berasal dari [kontributor OpenStreetMap (ODbL)](https://www.openstreetmap.org/copyright). Lintasan bus merupakan perkiraan rute kendaraan, sedangkan peta dasar OpenStreetMap memerlukan koneksi internet.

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
- Seluruh 449 dari 449 node halte (100%) sudah memiliki koordinat `lat`/`lng` dari OpenStreetMap (Overpass API & Nominatim) dan verifikasi manual Google Maps.
- Akses Telkom University melalui Puskesmas Bojongsoang dan Transmart Buah Batu mengacu pada [Peta Transportasi Kampus Tel-U](https://transportforbandung.org/assets/peta/Peta_Transportasi_Kampus_Bojongsoang.pdf). Halte Alun-alun Bandung arah BEC ditambahkan di antara Grand Yogya Kepatihan dan Banceuy sesuai [urutan halte Koridor 3](https://modahub.petakpeta.com/en/route/bandung_raya/BDG_metro_jabar_trans_3/metro-jabar-trans-3-bandung-electronic-centre-baleendah), dengan koordinat [halte Alun-alun Bandung di OpenStreetMap](https://www.openstreetmap.org/node/1013421519).
- Proyek ini bersifat independen dan tidak berafiliasi dengan Dinas Perhubungan Provinsi Jawa Barat maupun operator resmi Metro Jabar Trans.
