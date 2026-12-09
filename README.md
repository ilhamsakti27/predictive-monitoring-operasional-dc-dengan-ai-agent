# EWS NeutraDC: Predictive Monitoring Operasional DC dengan AI Agent

Sistem peringatan dini (Early Warning System, EWS) untuk data hall NeutraDC Serpong.
Proyek ALP-18, Kelompok 18, ALP Telkom × NeutraDC.

> **Prinsip utama:** mesin aturan mendeteksi masalah. Claude memberi saran. Teknisi membuat keputusan.

## Daftar isi

1. [Apa yang dibuat](#1-apa-yang-dibuat)
2. [Latar belakang](#2-latar-belakang)
3. [Solusi yang ditawarkan](#3-solusi-yang-ditawarkan)
4. [Arsitektur](#4-arsitektur)
5. [Keunggulan dan manfaat](#5-keunggulan-dan-manfaat)
6. [Teknologi dan fungsi setiap service](#6-teknologi-dan-fungsi-setiap-service)
7. [Cara menjalankan](#7-cara-menjalankan)
8. [Cara menjalankan simulasi](#8-cara-menjalankan-simulasi)
9. [Konfigurasi notifikasi](#9-konfigurasi-notifikasi)
10. [Referensi teknis](#10-referensi-teknis)
11. [Batasan dan pagar keamanan](#11-batasan-dan-pagar-keamanan)
12. [Rencana pengembangan: fondasi data, prediktif, dan preskriptif](#12-rencana-pengembangan-fondasi-data-prediktif-dan-preskriptif)

---

## 1. Apa yang dibuat

Sistem ini memantau tiga area operasional data center:

| Area | Data yang dipantau |
|---|---|
| Suhu dan kelembapan rak | Suhu inlet, kelembapan relatif (RH), dan titik embun dari 136 sensor rak, setiap 10 menit |
| Baterai UPS | Tahanan dalam (IR), tegangan blok, dan suhu baterai dari service report per kuartal |
| Genset | Tegangan 3 fasa, frekuensi, baterai starter, dan kualitas solar dari uji beban bulanan |

Sistem menghasilkan empat keluaran:

- **Alarm** dengan severity sesuai SOP UMRO v2: Pantau, Waspada, Kritis, Darurat, atau Cek sensor.
- **Saran tindakan** dari Claude: aksi segera, keputusan, langkah, penyebab, dan estimasi biaya. Setiap saran menyebut dokumen SOP sumbernya.
- **Notifikasi** ke WhatsApp teknisi dan email supervisor.
- **Dashboard web** dengan denah lantai, posisi setiap rak, grafik 7 hari, dan dokumen SOP.

## 2. Latar belakang

![Latar belakang dan solusi](docs/images/latar-belakang-solusi.svg)

Tim mengunjungi DC Serpong pada 23 November 2026. DC Serpong memiliki beban IT 7,5 MW, 8 data hall, dan 14 sistem UPS. Tim menemukan empat masalah:

1. **Alarm terlambat.** Alarm BMS muncul setelah nilai melewati ambang. Teknisi tidak mendapat peringatan sebelumnya.
2. **Data manual.** Teknisi mencatat data maintenance baterai di Excel. Tren degradasi sulit terlihat.
3. **Sensor bisa salah.** Sensor yang rusak memicu alarm palsu. Alarm palsu membuat teknisi lelah dan lambat merespons.
4. **SOP tersebar.** Teknisi mencari prosedur, eskalasi, dan biaya secara manual saat alarm terjadi.

Mentor memberi arahan berikut: pilih 1 sampai 3 parameter sederhana, ambil ambang dari standar tertulis, dan pakai AI hanya untuk memberi saran.

## 3. Solusi yang ditawarkan

Sistem EWS bekerja dalam dua lapis:

- **Lapis 1, mesin aturan (tanpa AI).** Sistem membandingkan data dengan rule library SOP UMRO v2. Sistem membaca nilai sekarang, durasi, laju kenaikan, dan tren. Setiap alarm menyebut aturan dan standar sumbernya.
- **Lapis 2, analisis Claude.** Claude membaca alarm dan kartu playbook SOP yang sesuai. Claude menyusun saran dalam format JSON yang tetap. Bila Claude gagal, sistem memakai templat dari kartu playbook.

Matriks severity SOP menentukan batas waktu tindakan, eskalasi, dan saluran notifikasi. Claude tidak dapat mengubah nilai ini.

![Matriks severity dan notifikasi](docs/images/matriks-severity.svg)

## 4. Arsitektur

![Arsitektur sistem](docs/images/arsitektur.svg)

Semua service berjalan di satu host dengan Docker Compose. Panah biru menunjukkan data dan API. Panah oranye menunjukkan permintaan analisis ke Claude. Panah hijau menunjukkan notifikasi. Panah ungu menunjukkan alur laporan pelanggan. Titik ungu menandai komponen baru: registri aset, prosedur EOP dan log-nya, CRM pelanggan, laporan bulanan, dan Gotenberg. Versi PNG: `docs/images/arsitektur.png`.

### Alur kerja satu run

![Alur kerja satu run](docs/images/alur-kerja.svg)

1. **Terima data.** Webhook `ews/ingest` menerima data BMS. Tombol Simulasi memanggil webhook `ews/simulate`.
2. **Simpan run.** n8n menyimpan run dan semua pembacaan ke PostgreSQL.
3. **Deteksi anomali.** Mesin aturan memeriksa data 12 jam terakhir. Bila tidak ada alarm, run selesai.
4. **Analisis AI.** n8n mengirim setiap alarm dan dokumen SOP terkait ke Claude.
5. **Matriks severity.** Sistem mengisi severity, batas waktu, dan eskalasi dari matriks SOP.
6. **Simpan alarm.** n8n menyimpan alarm, saran, dan bukti sensor ke tabel `findings`.
7. **Kirim notifikasi.** WhatsApp untuk Waspada ke atas dan Cek sensor. Email untuk Kritis dan Darurat.
8. **Penilaian teknisi.** Teknisi menilai saran **Tepat** atau **Keliru** di dashboard.

### Lapisan sistem

| Lapisan | Komponen | Tanggung jawab |
|---|---|---|
| Masukan | Webhook `ews/ingest` dan `ews/simulate` | Menerima pembacaan rak, laporan baterai, dan uji genset |
| Deteksi | `n8n/code/detect-anomalies.js` | Menjalankan rule library SOP UMRO v2 tanpa AI |
| Analisis | Claude, lewat Messages API | Menyusun saran yang mengikuti kartu playbook |
| Aturan SOP | `n8n/code/merge-ai-result.js` | Mengisi severity, batas waktu, dan eskalasi dari matriks SOP |
| Penyimpanan | PostgreSQL | Menyimpan run, inventaris rak, pembacaan 30 hari, alarm, dan penilaian |
| Notifikasi | WAHA dan SMTP | Mengirim pesan dengan link ke detail alarm |
| Tampilan | Dashboard Vue | Menampilkan denah, monitoring, detail alarm, dan dokumen SOP |

## 5. Keunggulan dan manfaat

![Keunggulan dan manfaat](docs/images/keunggulan-manfaat.svg)

**Keunggulan**

- **Peringatan dini.** Sistem membaca tren. Teknisi mendapat alarm sebelum nilai mencapai batas kritis.
- **Saran siap pakai.** Setiap alarm berisi aksi segera, langkah, dan biaya. Setiap saran menyebut dokumen sumber.
- **Tetap berjalan tanpa AI.** Bila Claude gagal, sistem memakai templat kartu playbook. Notifikasi tetap terkirim.
- **Aman.** Sistem hanya membaca data. Sistem tidak mengirim perintah ke BMS, UPS, atau peralatan.
- **Sesuai SOP UMRO v2.** Ambang, severity, dan eskalasi mengikuti dokumen SOP.
- **Belajar dari teknisi.** Penilaian Tepat atau Keliru membantu tim mengkalibrasi ambang.

**Manfaat per peran**

| Peran | Manfaat |
|---|---|
| Teknisi on-shift | Teknisi mendapat masalah, lokasi rak, dan langkah pertama dalam satu pesan. |
| Shift Leader dan supervisor | Supervisor mendapat eskalasi tepat waktu lewat WhatsApp dan email. |
| Manajemen UMRO | Manajemen melihat risiko dan estimasi biaya sebelum gangguan terjadi. |

Target KPI MVP: deteksi dini 80 % atau lebih, alarm palsu 5 atau kurang per minggu per hall, dan saran AI tepat 70 % atau lebih.

## 6. Teknologi dan fungsi setiap service

| | Service / teknologi | Versi | Fungsi | URL lokal |
|---|---|---|---|---|
| <img src="docs/images/logos/n8n.svg" width="22"> | **n8n** (`n8n`) | 2.50.6 | Mengatur workflow, menyediakan webhook API, dan menjalankan kode deteksi | http://localhost:5678 |
| <img src="docs/images/logos/claude.svg" width="22"> | **Claude** (Anthropic API) | `CLAUDE_MODEL` di `.env` | Menyusun saran preskriptif dalam JSON terstruktur dengan sitasi SOP | layanan cloud |
| <img src="docs/images/logos/postgresql.svg" width="22"> | **PostgreSQL** (`postgres`) | 17 | Menyimpan data n8n dan database aplikasi `ews` | `localhost:15432` |
| <img src="docs/images/logos/vuedotjs.svg" width="22"> | **Vue 3 + Vue Router** (`dashboard`) | 3.5 / 4.6 | Menampilkan dashboard. Grafik dan denah memakai SVG tanpa library chart | http://localhost:8080 |
| <img src="docs/images/logos/vite.svg" width="22"> | **Vite** | 7 | Membangun dashboard untuk produksi dan menjalankan dev server | - |
| <img src="docs/images/logos/nginx.svg" width="22"> | **nginx** | 1.29 | Menyajikan dashboard dan meneruskan `/api` ke webhook n8n | - |
| <img src="docs/images/logos/whatsapp.svg" width="22"> | **WAHA** (`waha`) | latest | Mengirim pesan WhatsApp dari nomor yang di-scan QR | http://localhost:3000/dashboard |
| <img src="docs/images/logos/gmail.svg" width="22"> | **Gmail SMTP** | - | Mengirim email alarm ke supervisor | layanan cloud |
| <img src="docs/images/logos/mailpit.svg" width="22"> | **Mailpit** (`mailpit`) | latest | Menangkap email saat pengujian lokal | http://localhost:8025 |
|  | **Gotenberg** (`gotenberg`) | 8 | Mengubah HTML laporan pelanggan menjadi PDF (Chromium) | Internal saja |
| <img src="docs/images/logos/adminer.svg" width="22"> | **Adminer** (`adminer`) | latest | Menampilkan isi database di browser (server `postgres`, DB `ews`) | http://localhost:8081 |
| <img src="docs/images/logos/docker.svg" width="22"> | **Docker Compose** | - | Menjalankan semua service, volume data, dan health check | - |
| | `db-migrate` | - | Memasang atau mengubah skema `db/schema.sql` setiap start. Service ini berhenti setelah selesai | - |
| | `n8n-init` | - | Mengimpor kredensial dan workflow dari repo, lalu mempublikasikannya. Service ini berhenti setelah selesai | - |

**Acuan desain dan standar**

- Tampilan dashboard mengikuti Apple Human Interface Guidelines. Dashboard mendukung mode terang dan mode gelap.
- Ambang deteksi mengikuti SOP UMRO v2, ASHRAE TC9.9, IEEE 1188, EN 50160, dan ISO 8528.

## 7. Cara menjalankan

![Cara menjalankan dan simulasi](docs/images/cara-menjalankan.svg)

**Prasyarat:** Docker Desktop terpasang dan berjalan.

> **PERHATIAN:** file `.env` berisi kunci rahasia. Jangan masukkan `.env` ke Git. Jangan kirim isi `.env` ke orang lain.

1. Buka terminal di folder `Solution`.
2. Salin file konfigurasi:
   ```bash
   cp .env.example .env
   ```
3. Isi nilai berikut di `.env`: `POSTGRES_PASSWORD`, `N8N_ENCRYPTION_KEY`, `WAHA_API_KEY`, dan `ANTHROPIC_API_KEY`.
4. Jalankan semua service:
   ```bash
   docker compose up -d --build
   ```
5. Buka http://localhost:5678. Buat akun owner n8n. Langkah ini hanya perlu satu kali.
6. Buka http://localhost:8080. Pastikan dashboard tampil.

> **CATATAN:** tanpa `ANTHROPIC_API_KEY`, sistem tetap berjalan. Saran memakai templat SOP. Dashboard memberi label "templat SOP" pada saran ini.

> **CATATAN:** setelah Anda mengubah `.env` atau file di folder `n8n/`, jalankan `docker compose up -d` lagi. Service `n8n-init` mengimpor ulang workflow. Webhook tidak tersedia selama sekitar 10 detik.

## 8. Cara menjalankan simulasi

Panel Simulasi membuat data dummy untuk 4 subsistem. Data ini terdiri dari:

- Pembacaan setiap rak di tabel `racks` (136 rak), tiap 10 menit selama 14 hari.
- Laporan baterai selama 6 kuartal.
- Hasil 12 uji beban genset.

Setiap subsistem dapat berstatus Normal, Waspada, atau Kritis. Jumlah kombinasinya 81. Sistem memilih aset yang rusak secara acak, kecuali rak yang alarmnya muncul dalam 24 jam terakhir.

**Degradasi bertahap 14 hari** (kotak centang di panel Simulasi, aktif secara bawaan) menambahkan kondisi yang belum memicu alarm. Kondisi inilah yang harus ditemukan halaman **Prediksi**:

- Pendinginan hall H3 menurun pelan: suhu inlet naik 0,08 sampai 0,11 °C per hari. PM PAC-H3-02 di registri aset terlambat. Hall diperkirakan mencapai 27 °C dalam sekitar 2 minggu.
- Bila skenario baterai bukan Normal, blok 2 dan 5 menua lebih cepat (paling tinggi status Pantau). Rencana penggantian baterai jadi punya beberapa blok untuk dikelompokkan.

**Data bukti tidak ditimpa.** Simulasi berikutnya (atau unggahan BMS ulang) tidak mengubah pembacaan sensor dari 12 jam sebelum sampai 10 menit sesudah sebuah alarm. Dengan begitu, tiket, RCA, dan laporan pelanggan selalu cocok dengan data yang tersimpan.

1. Buka http://localhost:8080/monitoring.
2. Di panel **Simulasi**, pilih kondisi untuk setiap subsistem.
3. Klik **Jalankan**.
4. Tunggu sampai run selesai. Alarm baru tampil di daftar alarm.
5. Periksa pesan WhatsApp. Periksa email di http://localhost:8025 atau di inbox Gmail.
6. Klik alarm untuk membuka detailnya.
7. Nilai saran dengan tombol **Tepat** atau **Keliru**.

| Subsistem | Waspada | Kritis |
|---|---|---|
| Suhu rak (1 rak acak, 6 jam, naik bertahap) | Inlet 26,5 sampai 26,9 °C (C1 pre-alarm, WARNING) | Inlet naik sampai 28,3 °C (C1 alarm ≥ 27 °C, CRITICAL) |
| Kelembapan (1 rak acak lain) | RH 62 sampai 64 %, titik embun > 15 °C (H1 WARNING) | RH > 80 % (H1 CRITICAL) |
| Baterai UPS-03 (6 blok) | IR +28 % dari baseline (U1 WARNING) | IR +52 % dan tegangan 12,92 V (U1 dan U2 CRITICAL) |
| Genset GEN-01/02 (4 uji beban) | Deviasi tegangan > 2,5 %, starter < 25,2 V, cetane < 40 | Tegangan < 207 V, frekuensi 49,3 Hz |

Skenario **Semua normal** menghasilkan run tanpa alarm dan tanpa notifikasi. Dengan degradasi aktif, skenario ini tetap tanpa alarm, tetapi halaman Prediksi menampilkan tren H3.

Untuk menjalankan simulasi tanpa dashboard, kirim permintaan berikut:

```bash
curl -X POST http://localhost:5678/webhook/ews/simulate -H "Content-Type: application/json" \
  -d '{"scenario":{"temperature":"critical","humidity":"normal","battery":"warning","genset":"normal"}}'
```

## 9. Konfigurasi notifikasi

### WhatsApp (satu kali)

> **PERHATIAN:** WAHA bukan API resmi WhatsApp. WhatsApp dapat memblokir nomor yang mengirim pesan otomatis. Pakai nomor khusus, bukan nomor pribadi.

1. Buka http://localhost:3000/dashboard. Masuk dengan user `admin` dan password `WAHA_API_KEY`.
2. Jalankan session `default`.
3. Scan kode QR dengan WhatsApp nomor pengirim.
4. Isi `WA_CHAT_ID` di `.env`. Untuk grup, pakai ID lengkap dengan akhiran `@g.us`. Untuk nomor, pakai `628123456789@c.us` atau nomor biasa (`08123456789`).
5. Untuk beberapa tujuan, pisahkan setiap ID dengan koma:
   ```
   WA_CHAT_ID=120363xxxxxxxxxx@g.us,6281234567890@c.us,081298765432
   ```
6. Jalankan `docker compose up -d`.

> **CATATAN:** untuk mengirim ke grup, nomor pengirim harus menjadi anggota grup. Lihat ID grup dengan `GET /api/default/groups` di Swagger WAHA.

> **CATATAN:** node `Split WhatsApp targets` membuat satu pesan per tujuan. Sistem mengirim satu pesan setiap 2 detik untuk mengurangi risiko blokir.

### Email

Secara default, Mailpit menangkap semua email. Untuk mengirim email sungguhan lewat Gmail:

1. Buat App Password (16 karakter) di akun Google.
2. Isi `.env`: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`.
3. Isi `SMTP_USER` dengan alamat Gmail dan `SMTP_PASS` dengan App Password.
4. Isi `EMAIL_FROM` dengan alamat yang sama dengan `SMTP_USER`.
5. Jalankan `docker compose up -d`.

> **CATATAN:** bila `SMTP_USER` atau `SMTP_PASS` kosong, Gmail menolak email dengan kode 530. Log `n8n-init` menampilkan PERINGATAN.

### Eskalasi L1–L5

Alarm yang belum ditanggapi naik ke level berikutnya setelah satu waktu respons dari severity-nya. Tanggapan bisa berupa tombol **Tanggapi alarm** di tiket, penilaian teknisi, atau EOP yang mulai dijalankan. Kebijakannya ada di `n8n/knowledge/escalation.json`.

| Severity | Level awal | Naik setiap | Level tertinggi |
|---|---|---|---|
| Darurat | L2 Shift Leader | 5 menit | L5 Head of DC Operations dan Service Delivery |
| Kritis | L1 Teknisi shift | 15 menit | L4 Site Manager |
| Waspada | L1 | 4 jam | L3 UMRO Lead |
| Cek sensor | L1 | 4 jam | L2 Shift Leader |
| Pantau | L1 | tidak dieskalasi | L1 |

- Bila tidak ada yang menanggapi, eskalasi selalu dicatat di tiket dan bisa diekspor. Catatan ini tidak bisa diubah.
- `ESCALATION_NOTIFY=on` mengirim pesan untuk level yang jatuh tempo. Penerima per level diisi di `ESCALATION_WA_L2..L5` dan `ESCALATION_EMAIL_L2..L5`; bila kosong, dipakai `WA_CHAT_ID` dan `EMAIL_TO`. Nilai bawaannya `off`, jadi grup WhatsApp tidak menerima pesan eskalasi dari simulasi.
- Hanya level tertinggi yang dikirimi pesan. Eskalasi yang jatuh tempo lebih dari 30 menit lalu, misalnya setelah n8n mati, hanya dicatat.
- Hanya alarm terbaru dari satu aset yang dieskalasi, dan hanya alarm 24 jam terakhir.

### Laporan layanan pelanggan bulanan (email + PDF)

Menu **Pelanggan** membuat laporan layanan bulanan untuk setiap pelanggan colocation. Satu laporan terdiri dari dua bagian:
- **Isi email:** surat pengantar dari Data Center Operations & Service Delivery, berisi ringkasan angka (suhu dan kelembapan dalam rentang kontrak, insiden kritis, indikator SLA terpenuhi, pemeliharaan preventif, dan utilisasi daya).
- **Lampiran PDF (A4, 8 halaman):** sampul, ringkasan eksekutif, SLA & kapasitas, daya & lingkungan, insiden, pemeliharaan & dukungan, energi & proyeksi kapasitas, serta rencana tindak lanjut, kinerja tahun berjalan & persetujuan. PDF dibuat oleh layanan `gotenberg` (Chromium) dari HTML laporan.
- **Desain:** mengikuti referensi desain tim (*NeutraDC Cikarang Monthly Service Report*, redesign): font Lato, warna navy dan merah, tab empat bagian, dan sampul dengan foto ilustrasi dari *Laporan Tahunan Telkom 2025* hal. 129 (sumber dicantumkan di sampul). Logo, foto, dan font disimpan di `n8n/knowledge/report-assets.json` sebagai data URI, jadi pratinjau dan PDF tampil sama tanpa akses internet. Sampul tetap bertanda "Prototipe EWS ALP-18, bukan laporan resmi NeutraDC".
- **Logo dan foto saat mode live:** laporan ke pelanggan (`CUSTOMER_REPORT_MODE=live`) memakai sampul netral sampai komunikasi korporat menyetujui logo dan foto. Setelah disetujui, isi `CUSTOMER_REPORT_BRANDING=approved`. Kiriman uji tetap memakai desain referensi.
- **Grafik energi dan kinerja tahun berjalan** diisi dari laporan yang **sudah terkirim** ke pelanggan itu. Bulan tanpa laporan terkirim ditandai "–" (abu-abu), tidak ditebak. Proyeksi beban daya baru tampil setelah ada riwayat minimal 3 bulan; sebelumnya halaman menampilkan beban per data hall terhadap daya kontrak.

Isi laporan hanya fakta terukur tentang layanan pelanggan. Indikator yang belum bisa diukur EWS (ketersediaan daya per rak, jaringan, tiket, akses fisik) ditandai "belum terukur" atau "sumber data belum terhubung"; angkanya tidak dikarang. Informasi internal tidak dicantumkan: biaya, nama eskalasi, saran AI, kode prosedur, tren Pantau, dan cek sensor. Kejadian baterai dan genset diringkas per sistem.

Alur kerja:
1. Buka pelanggan, pilih periode, lalu klik **Buat pratinjau**. Laporan disimpan sebagai draf. Periode satu bulan kalender diberi nama bulan; periode lain ditulis dengan tanggal.
2. Periksa **Dokumen PDF** dan **Isi email**, atau klik **Unduh PDF**. Isi nama pemeriksa dan centang konfirmasi.
3. Klik **Kirim**. Email terkirim dengan lampiran PDF. Draf yang sudah terkirim tidak bisa dikirim dua kali.

Setiap tanggal 1 pukul 08.00 WIB, jadwal n8n membuat draf bulan lalu untuk semua pelanggan. Jadwal ini **tidak mengirim** apa pun; tim tetap memeriksa dan mengirim.

| `CUSTOMER_REPORT_MODE` | Penerima |
|---|---|
| `test` (default) | `EMAIL_TO` (internal), dengan subjek `[UJI, untuk <alamat pelanggan>]` |
| `live` | Alamat kontak pelanggan di tabel `customers` |

> **PERHATIAN:** pelanggan, kontrak, dan daya per rak saat ini adalah data contoh [L] dengan domain email `.example`. Ganti tabel `customers` dan `customer_racks` dengan data CRM/kontrak, dan kolom `racks.it_load_kw` dengan pembacaan PDU (DCIM), lalu ubah ke `live`.

## 10. Referensi teknis

### Halaman dashboard

| Halaman | Isi |
|---|---|
| **Beranda** (`/`) | Denah isometrik gedung per lantai dengan status run terakhir. Anda dapat klik setiap rak untuk melihat lantai, ruang, baris, posisi, sensor, nilai terkini, dan alarm. `?rack=H3-A-05` membuka rak secara langsung. |
| **Monitoring** (`/monitoring`) | Panel simulasi, ekspor data (CSV), panel rak per hall, **kinerja PAC per hall**, baterai, genset, dan daftar alarm. Tiket memuat **respons dan eskalasi L1–L5** (tombol Tanggapi alarm) dan **analisis akar masalah (RCA)**. `?asset=<id>` membuka grafik aset. `?finding=<id>` membuka detail alarm. |
| **Standar** (`/standards`) | Standar dan ambang per parameter (suhu, kelembapan, baterai UPS, genset, kualitas data) serta respons dan eskalasi. Halaman ini hanya rujukan, tanpa data monitoring. Setiap parameter menampilkan sumbu ambang proporsional, tabel "kapan sistem bertindak", dan dasar rujukan. Tersedia dalam bahasa Indonesia dan Inggris. `?topic=battery&lang=en` membuka satu parameter dalam bahasa tertentu. |
| **Dokumen** (`/documents`) | Dokumen SOP, playbook, standar, dan katalog harga. Prosedur yang berada di bawah kontrol dokumen menampilkan status revisinya (draf atau disetujui) dan formulir persetujuan. `?id=PB-U1` membuka satu dokumen secara langsung. |
| **Prediksi** (`/predictions`) | Kapan setiap aset diperkirakan mencapai batasnya: suhu inlet per hall (dan rak tercepat), IR per blok baterai, serta tegangan genset dan baterai starter. Setiap prediksi memuat tanggal, rentang 95 %, uji signifikansi, galat backtest, dan tindakan paling lambat. Ada juga **rencana penggantian baterai** dengan biaya terendah (dibanding ganti per blok dan ganti semua sekarang) dan **umur aset** terhadap design life. `?id=battery:UPS-03-S1-B5` membuka satu prediksi. |
| **Pelanggan** (`/customers`) | Tampilan CRM dan DCIM: ringkasan site (kapasitas IT, okupansi rak, daya terjual, beban IT terukur, kontrak yang segera berakhir, alarm di rak pelanggan), okupansi per data hall, dan daftar pelanggan dengan layanan, rak, daya, masa kontrak, durasi, dan status perpanjangan. Klik pelanggan untuk detail kontrak, rak dan daya, kondisi rak, dan laporan bulanan (email + PDF). `?customer=CUST-01` membuka satu pelanggan. |

Bahasa antarmuka (Indonesia atau Inggris) dipilih lewat tombol **ID | EN** di kanan atas, di sebelah pemilih tema. Pilihan berlaku untuk semua halaman dan tersimpan di browser. Tautan dengan `?lang=en` membuka halaman dalam bahasa Inggris. Teks yang ditulis sistem (saran Claude, teks aturan, dokumen SOP) tetap berbahasa Indonesia. Teks antarmuka ada di `dashboard/src/locales/id.js` dan `en.js`; `tests/i18n.test.js` memastikan keduanya lengkap.

Setiap halaman menampilkan asal data: **Data simulasi** (latar kuning) atau **Data BMS**.

### Mengirim data nyata

```bash
# Data JSON
curl -X POST http://localhost:5678/webhook/ews/ingest -H "Content-Type: application/json" \
  -d '{"suhu":[...], "baterai":[...], "genset":[...]}'

# Teks CSV (sistem mengenali format panjang BMS "Timestamp;Point Name;Value;Unit")
jq -Rs '{csv_rack_readings: .}' contoh-data/log_bms_format_panjang.csv \
  | curl -X POST http://localhost:5678/webhook/ews/ingest -H "Content-Type: application/json" --data-binary @-
```

- Kirim CSV sebagai `csv_rack_readings`, `csv_battery_reports`, atau `csv_genset_tests`.
- `n8n/code/normalize-input.js` memetakan nama kolom data pilot (`suhu_c`, `kuartal`, `tanggal`) ke nama internal.
- Jadwalkan ekspor BMS (cron atau Task Scheduler) untuk mengirim data setiap 10 menit.
- Sistem tidak mengulang notifikasi untuk aset dan severity yang sama dalam 60 menit.

### Endpoint (webhook n8n)

| Endpoint | Fungsi |
|---|---|
| `POST /webhook/ews/simulate` | Menjalankan simulasi. Isi `scenario` dengan `temperature`, `humidity`, `battery`, `genset`, dan nilai `normal`, `warning`, atau `critical` |
| `POST /webhook/ews/ingest` | Menerima data nyata (JSON atau CSV) |
| `GET /webhook/ews/dashboard` | Mengirim run terakhir, semua rak dengan nilai terkini dan tren 6 jam, dan 200 alarm terbaru |
| `GET /webhook/ews/rack-history?sensor_id=T-H3-A-05&hours=168` | Mengirim riwayat satu sensor dan statistik min, maks, dan rata-rata |
| `GET /webhook/ews/documents` | Mengirim daftar dokumen SOP, MOP, EOP, standar, dan katalog |
| `POST /webhook/ews/review` | Menyimpan penilaian teknisi: `{ "id", "verdict": "correct" \| "incorrect", "note" }` |
| `GET /webhook/ews/asset?module=battery&asset=UPS-03-S1-B1` | Mengirim data aset dari registri (sama dengan data di tiket): model, umur terhadap design life, PM, harga, dan datasheet |
| `POST /webhook/ews/procedure-log` | Mencatat eksekusi EOP di tiket: `{ "finding_id", "procedure_id", "event": "start" \| "step" \| "close", "step_no", "actor", "verifier", "note" }`. Hanya untuk prosedur di tiket itu: `start` satu kali, `step` dan `close` sesudah `start`, dan tidak ada catatan sesudah `close` (409) |
| `GET /webhook/ews/customers` | Mengirim kapasitas per data hall, daftar pelanggan dengan kontrak, rak dan daya, alarm aktif, kepatuhan suhu 30 hari, 20 laporan terakhir, dan mode kirim (`test` atau `live`) |
| `POST /webhook/ews/customer-report/preview` | Membuat dan mengarsipkan draf laporan: `{ "customer_id", "period_start", "period_end", "language": "id" | "en", "created_by" }`. Tanpa periode: bulan lalu |
| `GET /webhook/ews/customer-report?id=` | Mengirim satu laporan dari arsip, lengkap dengan HTML dokumen dan isi email |
| `GET /webhook/ews/customer-report/pdf?id=` | Mengunduh laporan sebagai PDF A4 |
| `GET /webhook/ews/analytics` | Prediksi (Theil-Sen, interval 95 %, Mann-Kendall, backtest), rencana penggantian baterai, umur aset, dan kinerja PAC per hall |
| `POST /webhook/ews/ack` | Menanggapi alarm dan menghentikan eskalasi: `{ "finding_id", "actor", "note" }`. Sekali per alarm (409 bila sudah) |
| `POST /webhook/ews/rca` | Menyimpan RCA: `{ "finding_id", "category", "whys": [1-5], "root_cause", "corrective_action", "preventive_action", "action_owner", "action_due", "status": "draft" \| "final", "author" }`. RCA final terkunci (409) |
| `GET /webhook/ews/export?dataset=&from=&to=&hall=&sensor_id=` | CSV (UTF-8, waktu WIB) untuk `readings` (perlu `hall` atau `sensor_id`), `findings`, `procedure_logs`, `events`, atau `rca`. Paling lama 31 hari |
| `POST /webhook/ews/document-approval` | Menyetujui revisi terkini sebuah prosedur: `{ "document_id", "revision", "approver", "role", "note", "confirmed": true }`. Satu persetujuan per revisi |
| Jadwal tiap 5 menit | Mengeskalasi alarm yang belum ditanggapi ke level berikutnya (lihat **Eskalasi L1–L5**) |
| `POST /webhook/ews/customer-report/send` | Mengirim draf yang sudah diperiksa: `{ "id", "sent_by" }`. Mode uji: ke `EMAIL_TO`. Mode live: ke kontak pelanggan. Draf yang sudah terkirim tidak bisa dikirim ulang (409) |

Dashboard memanggil endpoint yang sama lewat `/api/...`.

### Struktur folder

```
docker-compose.yml        semua service
.env.example              contoh konfigurasi dan rahasia (salin ke .env)
db/init.sql               membuat database ews (volume baru)
db/schema.sql             tabel runs, racks, rack_readings, findings (db-migrate memasangnya setiap start)
n8n/
  workflows/*.json        workflow ews-pipeline dan ews-dashboard-api
  code/*.js               kode Code node: simulasi, aturan EWS, prompt Claude, matriks SOP, pesan
  knowledge/documents.json dokumen SOP, playbook, standar, dan katalog harga
  knowledge/assets.json   registri aset (merek, seri, umur, PM, harga)
  knowledge/report-assets.json logo, foto sampul, dan font Lato laporan pelanggan (data URI)
  knowledge/escalation.json tangga eskalasi L1-L5 per severity (salinan di dashboard/src/data/escalation.js)
  bootstrap/build.js      merakit kredensial dan workflow sebelum impor
dashboard/                Vue 3 + Vite; Dockerfile multi-stage ke nginx
docs/images/              infografis README
contoh-data/              contoh log BMS untuk uji webhook
```

### Kesesuaian dengan SOP UMRO v2

Sumber: `../SOP/Simulasi_Predictive_Prescriptive_DC_UMRO_v2.pdf` (Desember 2026).

| Bagian SOP | Penerapan di sistem |
|---|---|
| §3 Matriks severity | Pantau < 24 jam, Waspada < 4 jam, Kritis < 15 menit, Darurat < 5 menit. Cek sensor < 4 jam (di luar matriks). Lokasi: `SEVERITY_MATRIX` di `merge-ai-result.js`. |
| §4 Kualitas data | Flatline > 30 menit dan nilai di luar rentang fisik memicu Cek sensor. Aturan C3 memerlukan 3 sensor atau lebih di hall yang sama. |
| §5 Rule library | C1, C3, H1, H2, U1, U2, U3 di `THRESHOLDS` (`detect-anomalies.js` dan `dashboard/src/thresholds.js`). Aturan 26 °C selama 2 jam dari kunjungan menjadi Pantau. |
| Arahan mentor 7 Des | **Pre-alarm sebelum batas**: suhu inlet ≥ 26,5 °C = Waspada, ≥ 27 °C = Kritis, > 32 °C = Darurat; batas bawah (site 17 °C) ≤ 17,5 °C = Pantau, < 17 °C = Waspada. **Severity berdasarkan dampak**: baterai UPS tinggi (alarm = Kritis, suhu baterai > 28 °C = Kritis, proyeksi IR = Waspada), suhu di bawah rentang rendah, kelembapan sedang (RH ≥ 58 % = Pantau, ≥ 60 % = Waspada, > 80 % = Kritis). Ringkasannya ada di menu **Standar**. |
| §7–8 Playbook | 13 kartu (C1–C4, H1–H4, U1–U5) di `n8n/knowledge/documents.json`. Claude harus mengikuti kartu dan tidak boleh membuat prosedur baru. |
| Arahan mentor 7 Des: detail aset | Setiap tiket menyimpan salinan data aset saat alarm terjadi: merek, model, nomor seri, rating, tahun produksi, mulai operasi, umur terhadap design life, garansi, PM terakhir dan berikutnya, harga satuan (KHS), lead time, dan datasheet. Suhu dan kelembapan menampilkan PAC yang melayani hall dan sensornya. Baterai menampilkan blok dan UPS induknya. Genset menampilkan unit dan pasangan N+1-nya. Data yang sama tampil di lembar detail rak, baterai, dan genset. Baterai memakai datasheet publik EnerRocket ESC 150-12; genset memakai datasheet publik Cummins C1250 D5 P (Revision-4, 04-2022). Aset tanpa harga KHS ditandai "perlu RFQ", tidak ditebak. Sumber: `n8n/knowledge/assets.json`, aturan di SOP-AST-01 (ISO 55001, ISO 14224). |
| Arahan mentor 7 Des: EOP otomatis | Prosedur dipilih menurut jenis alarm dan severity (SOP-PROC-01). Waspada: kartu playbook (ARP). Kritis: kartu playbook dan EOP siaga beserta kondisi pemicunya. Darurat: EOP tampil paling atas dan aksi segera dimulai dengan EOP itu. Setiap EOP memuat kondisi pemicu, peran (two-person rule), keselamatan, langkah, komunikasi (internal dulu, lalu pelanggan), kriteria selesai, dan pasca-insiden. Tampil di tiket dashboard, WhatsApp, dan email. Di tiket, EOP dijalankan sebagai checklist dari dokumen yang disetujui: Mulai EOP, centang setiap langkah (jam, pelaksana, verifikator), lalu Tutup EOP setelah kriteria selesai terpenuhi. Catatan disimpan di tabel `procedure_logs` dan tidak bisa diubah (jejak audit untuk incident report dan RCA). Setiap EOP punya bagian Kontrol dokumen: revisi, pemilik, status persetujuan, siklus review, dan drill. |
| Arahan mentor: data naik bertahap dan tampilan prediksi | Simulasi 14 hari dengan degradasi bertahap (H3, baterai). Halaman **Prediksi** menghitung tanggal tembus batas dengan rentang 95 %, uji Mann-Kendall, dan galat backtest. Prediksi hanya dibuat bila trennya signifikan. Ini prediksi statistik dari tren; model ML (RUL, Isolation Forest) tetap di tahap T1–T3. |
| Arahan mentor: notifikasi bertingkat L1–L5 | Tangga eskalasi per severity (`escalation.json`), jadwal tiap 5 menit, tombol Tanggapi alarm, dan catatan eskalasi yang tidak bisa diubah di tiket. |
| Arahan mentor: ekspor data dan RCA | Ekspor CSV per rentang (pembacaan, alarm, log EOP, eskalasi, RCA). RCA per tiket: kategori, 5-Why, akar masalah, tindakan korektif dan preventif, penanggung jawab, dan target. RCA final terkunci. Tiket menandai insiden berulang di aset yang sama dalam 90 hari. |
| Arahan mentor: kinerja PAC | Panel Kinerja PAC per hall: inlet 24 jam dibanding setpoint suplai (asset register), sebaran antarrak, tren 14 hari, dan status PM PAC. Hasilnya diagnosis yang menyebut PAC yang perlu diperiksa. Titik internal PAC (suplai/return, kompresor) belum terhubung. |
| Kontrol dokumen EOP (ISO 9001 §7.5) | Setiap prosedur dengan bagian Kontrol dokumen menampilkan status revisinya. UMRO Lead, Site Manager, atau Head of DC Operations menyetujui revisi terkini di menu Dokumen (`document_approvals`, satu kali per revisi). Tiket menandai prosedur yang masih draf. |
| §2, §12 Otonomi | Rekomendasi L1 atau L2. Tidak ada write-back ke BMS atau UPS. |
| §11 Alarm fatigue | Pantau hanya tampil di dashboard. WhatsApp untuk Waspada ke atas. Email untuk Kritis dan Darurat. |

Data untuk aturan C2, C4, H3, H4, U3 EMERGENCY, U4, dan U5 belum tersedia. Kartunya sudah ada di menu Dokumen. Genset di luar fokus SOP v2 dan memakai aturan EN 50160 dan ISO 8528.

### Yang perlu diubah sebelum pilot

| Apa | Di mana |
|---|---|
| Ambang deteksi | `THRESHOLDS` di `n8n/code/detect-anomalies.js` dan `dashboard/src/thresholds.js` |
| Dokumen SOP, standar, dan katalog harga | `n8n/knowledge/documents.json` |
| Registri aset (merek, seri, tanggal, design life, harga) | `n8n/knowledge/assets.json`. Data baterai dan genset dari datasheet publik, bukan nameplate unit site. Nilai bertanda [L] ilustratif: ganti dengan nameplate dan CMMS site. |
| **Merek PAC, UPS, dan sensor (pengembangan lanjut)** | Saat ini tampil "Merek belum tercatat". Isi `manufacturer`, `model`, dan rating di `n8n/knowledge/assets.json` dari nameplate atau CMMS site, lalu tambahkan datasheet-nya ke `documents.json`. Petunjuk awal dari kunjungan 23 Nov: UPS di lantai 5 sayap barat bermerek Emerson (sekarang Vertiv). Merek PAC dan sensor belum diketahui. |
| Status EOP: dari draf ke disetujui | Setujui setiap EOP di menu Dokumen. Revisi baru (nomor di bagian Kontrol dokumen, `n8n/knowledge/documents.json`) perlu persetujuan ulang |
| Penerima eskalasi L2–L5 | `ESCALATION_WA_L2..L5` dan `ESCALATION_EMAIL_L2..L5` di `.env`, lalu `ESCALATION_NOTIFY=on`. Nama peran ada di `n8n/knowledge/escalation.json` |
| Setpoint PAC dan ambang kinerja | Setpoint suplai di `n8n/knowledge/assets.json` (model PAC). Ambang selisih dan sebaran ada di `PAC` di `n8n/code/analyze-assets.js` [L] |
| Biaya mobilisasi vendor baterai | `PLAN.mobilisationIdr` di `n8n/code/analyze-assets.js` [L]. Harga blok dan lead time diambil dari registri aset |
| Identitas pelaksana EOP, penanggap alarm, penulis RCA, dan penyetuju | Saat ini nama diketik. Untuk pilot, hubungkan dengan login (SSO) agar nama tidak bisa dipalsukan |
| Peta jenis alarm ke EOP | `EOP_BY_PLAYBOOK` di `n8n/code/attach-asset-context.js` |
| Denah gedung dan posisi ruang | `dashboard/src/data/floorPlan.js` |
| Daftar rak dan sensor | Tabel `racks` (data awal di `db/schema.sql`) |
| Matriks waktu respons dan eskalasi | `SEVERITY_MATRIX` di `n8n/code/merge-ai-result.js` |
| Model dan kedalaman analisis | `CLAUDE_MODEL` dan `CLAUDE_EFFORT` di `.env` |

> **PERHATIAN:** repo adalah sumber kebenaran. `n8n-init` menimpa perubahan yang Anda buat langsung di UI n8n. Ekspor perubahan ke `n8n/workflows` sebelum Anda menjalankan `docker compose up -d`.

### Pengembangan dashboard

```bash
cd dashboard
npm install
npm run dev   # http://localhost:5173, /api diteruskan ke n8n port 5678
```

### Pengujian

Tes memakai test runner bawaan Node.js (versi 20 atau lebih baru). Tes tidak memerlukan Docker atau dependensi tambahan.

```bash
node --test "tests/*.test.js"
```

| File | Isi |
|---|---|
| `tests/thresholds.test.js` | Tes batas ambang: pre-alarm, alarm, dan severity berdasarkan dampak untuk suhu, kelembapan, dan baterai |
| `tests/scenarios.test.js` | 81 kombinasi skenario simulasi: setiap subsistem memberi level yang diharapkan, tanpa alarm di aset normal |
| `tests/customer-report.test.js` | Laporan pelanggan: angka kepatuhan (dibulatkan ke bawah), periode WIB, 8 halaman sesuai desain referensi, grafik energi dan kinerja tahun berjalan hanya dari laporan terkirim, proyeksi beban setelah 3 bulan, surat pengantar, bahasa ID dan EN, data simulasi ditandai, dan tidak ada informasi internal (biaya, eskalasi, AI, playbook) |
| `tests/analytics.test.js` | Prediksi: tren signifikan dengan rentang 95 % dan backtest, tanpa prediksi bila tren tidak signifikan, hari parsial diabaikan, RUL baterai, rencana penggantian (tidak lebih mahal dari alternatif, maksimal 4 blok per kunjungan, tidak melewati tenggat), genset, kinerja PAC, umur aset, serta degradasi simulasi tanpa alarm |
| `tests/escalation.test.js` | Eskalasi: kebijakan dashboard sama dengan n8n, waktu jatuh tempo per level, level tertinggi per severity, satu pesan setelah jeda panjang, mode off bawaan, eskalasi basi tidak dikirim, penerima per level. Juga ekspor CSV, persetujuan dokumen, dan daftar dokumen dengan status persetujuan |
| `tests/assets.test.js` | Registri aset (model, datasheet, induk), struktur minimal EOP, pemilihan prosedur per severity, dan isi pesan WhatsApp dan email |

> **PERHATIAN:** jalankan tes setiap kali Anda mengubah `THRESHOLDS` atau generator simulasi. Ubah `dashboard/src/thresholds.js` bersama `n8n/code/detect-anomalies.js`, supaya warna dashboard sama dengan alarm.

### Konvensi kode

Kode, nama variabel, kolom database, dan kunci JSON memakai bahasa Inggris. Teks untuk teknisi memakai bahasa Indonesia. Contohnya: UI dashboard, pesan WhatsApp dan email, saran Claude, dan dokumen SOP.

## 11. Batasan dan pagar keamanan

**Pagar keamanan**

- Mesin aturan mendeteksi alarm tanpa AI. Setiap alarm menyebut aturan dan standar sumbernya.
- Claude hanya memberi saran. Claude harus menyebut ID dokumen sumber.
- Tidak ada node yang menulis ke BMS atau peralatan.
- Batas waktu tindakan = waktu terdeteksi + waktu respons dari matriks SOP. Dashboard, WhatsApp, dan email memakai nilai yang sama (`analysis.action_due_at`).
- Teknisi menilai setiap saran. Tabel `findings` menyimpan penilaian di kolom `review_verdict`.

**Batasan**

- Inventaris rak, dokumen SOP, dan harga masih data contoh. Ganti dengan data resmi NeutraDC sebelum pilot.
- Ambang berlabel [L] di SOP harus divalidasi oleh OEM dan site.
- Ruang berlabel *Asumsi* di denah belum berasal dari denah resmi.

**Akses dan port**

- Hanya port dashboard yang terbuka ke jaringan. n8n (5678), WAHA (3000), Mailpit (8025), Adminer (8081), dan PostgreSQL (15432) hanya bisa dibuka dari mesin ini (`127.0.0.1`).
- Login dashboard: isi `DASHBOARD_USER` dan `DASHBOARD_PASSWORD` di `.env`. nginx meminta login untuk seluruh dashboard, termasuk API, dan menyimpan sandi dalam bentuk hash (apr1). Tanpa sandi, dashboard terbuka; log dashboard menampilkan PERINGATAN.
- BMS dari mesin lain mengirim data ke `http://<host>:<DASHBOARD_PORT>/api/ingest` dengan login yang sama.
- Tombol Simulasi dibatasi 6 permintaan per menit per klien, karena setiap run memanggil Claude dan bisa mengirim notifikasi.
- Header keamanan aktif: `X-Content-Type-Options`, `X-Frame-Options`, dan `Referrer-Policy`.

> **PERHATIAN:** sebelum Anda membuka dashboard ke jaringan, isi `DASHBOARD_PASSWORD` dan ganti semua kunci di `.env`.

## 12. Rencana pengembangan: fondasi data, prediktif, dan preskriptif

Sistem sekarang mendeteksi kondisi yang **sedang** menyimpang, dan halaman **Prediksi** sudah memperkirakan **kapan** aset mencapai batas dari tren data, dengan rentang keyakinan dan backtest. Untuk baterai, sistem juga sudah memilih **jadwal penggantian dengan biaya terendah** (optimasi dengan dynamic programming). Tahapan berikut menggantikan model tren dengan model yang dilatih pada data nyata (T1–T4) dan memperluas optimasi ke penjadwalan WO.

DC Serpong masih semi-digital. Teknisi mencatat hasil pengecekan secara manual, mengetik ulang ke Excel, lalu mengekspor data ke sistem. Model prediksi hanya seakurat data yang masuk. Karena itu, pengembangan dimulai dari **Tahap 0: fondasi data**.

### Tahapan

| Tahap | Isi | Data yang dibutuhkan | Metode |
|---|---|---|---|
| T0 | Digitalisasi input: upload Excel service report, foto report, input WA, form dan checklist patroli QR, integrasi CMMS | Template Excel yang sudah dipakai, ekspor CMMS | Parser Excel, Claude vision, aturan validasi, cek silang dengan sensor BMS |
| T1 | Sisa umur (RUL) baterai dan optimasi penggantian batch (SOP P1) | IR per kuartal (sudah ada) dan katalog harga | Regresi tren, optimasi biaya dengan batasan |
| T2 | Penjadwalan WO berbasis risiko (SOP P3) | Daftar WO, kapasitas teknisi | Optimasi jadwal (OR-Tools) |
| T3 | Deteksi anomali kompresor CRAC | Arus dan tekanan kompresor dari BMS | Isolation Forest per unit |
| T4 | Analisis getaran kipas dan motor | Sensor getaran (investasi baru) | FFT, zona ISO 10816-3 |

### Arsitektur pengembangan

Tim menyusun dua versi arsitektur:

| Versi | Isi | Kapan dipakai |
|---|---|---|
| **v2 (sekarang)** | T0 fondasi data + T1–T4 | Rencana utama. Cocok untuk kondisi Serpong yang masih semi-digital |
| v1 (sebelumnya) | T1–T4 saja | Bila data sudah digital dan rapi, misalnya di site lain atau setelah T0 selesai |

**v2: fondasi data, prediktif, dan preskriptif**

![Arsitektur pengembangan v2](docs/images/arsitektur-pengembangan-v2.svg)

**v1: prediktif dan preskriptif**

![Arsitektur pengembangan v1](docs/images/arsitektur-pengembangan-v1.svg)

Perbedaan v2 terhadap v1:

- Sumber data baru: teknisi lapangan (Excel, foto, WA, form, QR).
- Workflow baru `ews-capture` untuk membaca, memvalidasi, dan mengonfirmasi input manual.
- CMMS ditandai sebagai sistem yang sudah ada. Sistem mengambil data WO dari CMMS dan mengirim draf WO untuk diinput petugas.
- WAHA bekerja dua arah: notifikasi keluar dan input teknisi masuk.
- Claude juga membaca foto service report.
- Tabel baru `service_reports` dan `inspections`.

Komponen baru:

- **Workflow `ews-capture`** (n8n, T0). Workflow ini menerima Excel, foto, pesan WA, dan form. Claude membaca angka dari foto. Workflow memvalidasi setiap angka terhadap rentang fisik, nilai kuartal lalu, dan sensor BMS. Teknisi mengonfirmasi data sebelum sistem menyimpannya.
- **Workflow `ews-predict`** (n8n). Workflow ini berjalan setiap hari pukul 02.00 WIB. Workflow ini mengirim riwayat data ke model service, lalu menyimpan prediksi dan opsi keputusan.
- **Model service** (Python, FastAPI, scikit-learn, OR-Tools). Service ini menghitung prediksi dan optimasi. Service ini tidak menyimpan data dan tidak terhubung ke BMS.
- **Tabel baru**: `service_reports`, `inspections`, `predictions`, `recommendations`, `work_orders`, `vibration_features`.
- **Halaman baru** di dashboard: Upload dan form input (T0), Prediksi (T1–T4).
- **Sumber data baru**: teknisi lapangan (T0), CMMS yang sudah ada (T0 dan T2), data kompresor dari BMS (T3), dan sensor getaran (T4).
- **WAHA dua arah**: WAHA mengirim notifikasi dan juga menerima foto serta temuan dari teknisi (T0).

### Rencana SMART

![Rencana pengembangan dengan kerangka SMART](docs/images/smart-pengembangan.svg)

| Tahap | Specific | Measurable | Achievable | Relevant | Time-bound |
|---|---|---|---|---|---|
| **T0** Fondasi data | Ganti ketik ulang Excel service report baterai dengan upload Excel dan foto report. Sistem membaca, memvalidasi, dan meminta konfirmasi teknisi | 100 % report masuk ≤ 1 hari setelah ukur. ≥ 95 % salah ketik buatan tertangkap. Waktu input turun ≥ 50 % | Memakai n8n, Claude, WAHA, dan dashboard yang sudah berjalan. Template Excel tetap sama | Human error input manual. Syarat data bersih untuk T1–T4 | Demo 15 Des 2026. Pilot 1 UPS Jan–Feb 2027 |
| **T1** Baterai UPS | Prediksi sisa umur setiap blok baterai satu UPS dan rekomendasi batch penggantian termurah | Galat ≤ ±30 hari (backtest). Peringatan ≥ 60 hari sebelum batas kritis. Hemat ≥ 30 % | Data IR per kuartal sudah ada. Model sederhana. Mulai dari 1 UPS | Prediksi kapan sparepart diganti. Dasar estimasi RKAP | Prototipe 15 Des 2026. Validasi data nyata Mar 2027 |
| **T2** Jadwal WO | Usulan jadwal WO mingguan menurut risiko dan kapasitas teknisi, sebagai draf untuk CMMS | 0 WO terlambat. Delay berbobot risiko turun ≥ 25 %. ≥ 80 % usulan diterima | Data dari CMMS yang sudah ada. CMMS tidak diubah | Teknisi < 10 orang per site. MTTR turun | Pilot 4 minggu, Q2 2027 |
| **T3** Kompresor CRAC | Skor anomali harian setiap unit CRAC di satu hall | Deteksi ≥ 80 % sebelum alarm BMS. Alarm palsu ≤ 5 per minggu per hall. Lead time ≥ 30 menit | Mulai 1 hall. Data ekspor BMS read-only | Pendinginan adalah risiko downtime terbesar | Shadow mode 3 bulan, Q3 2027 |
| **T4** Getaran motor | Pantau getaran motor kipas kritis dan diagnosis kerusakan bearing | Peringatan ≥ 14 hari sebelum zona D. ≥ 1 kerusakan nyata tertangkap | Pilot 5 motor. Perlu anggaran | BMS tidak mendeteksi getaran dan suara | 6 bulan setelah anggaran disetujui |

> **CATATAN:** angka target dan tanggal adalah usulan tim. Sepakati angka ini dengan NeutraDC dan mentor sebelum pilot.

Prinsip yang tetap berlaku:

- Model menghitung angka prediksi dan optimasi. Claude tidak menghitung angka ini.
- Claude menjelaskan hasil dan menyusun draf WO dengan rujukan playbook.
- Teknisi atau Shift Leader menyetujui setiap draf WO (otonomi L1/L2). Sistem tetap tidak menulis ke BMS.

### Mock halaman Prediksi

![Mock halaman Prediksi](docs/images/mock-prediksi.png)

Buka [docs/mock/prediksi.html](docs/mock/prediksi.html) di browser untuk melihat mock interaktif. Arahkan kursor ke grafik untuk melihat nilai.

> **CATATAN:** semua angka di mock adalah data simulasi. Akurasi model memerlukan data kerusakan nyata dari CMMS. Jalankan model berdampingan dengan alarm SOP (*shadow mode*) sebelum Anda memakai hasilnya untuk keputusan.
