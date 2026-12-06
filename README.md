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

Semua service berjalan di satu host dengan Docker Compose. Panah biru menunjukkan data dan API. Panah oranye menunjukkan permintaan analisis ke Claude. Panah hijau menunjukkan notifikasi.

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

- Pembacaan setiap rak di tabel `racks` (136 rak), tiap 10 menit selama 7 hari.
- Laporan baterai selama 6 kuartal.
- Hasil 12 uji beban genset.

Setiap subsistem dapat berstatus Normal, Waspada, atau Kritis. Jumlah kombinasinya 81. Sistem memilih aset yang rusak secara acak.

1. Buka http://localhost:8080/monitoring.
2. Di panel **Simulasi**, pilih kondisi untuk setiap subsistem.
3. Klik **Jalankan**.
4. Tunggu sampai run selesai. Alarm baru tampil di daftar alarm.
5. Periksa pesan WhatsApp. Periksa email di http://localhost:8025 atau di inbox Gmail.
6. Klik alarm untuk membuka detailnya.
7. Nilai saran dengan tombol **Tepat** atau **Keliru**.

| Subsistem | Waspada | Kritis |
|---|---|---|
| Suhu rak (1 rak acak, 6 jam) | Inlet 27,5 sampai 28,5 °C (C1 WARNING) | Inlet > 32 °C (C1 CRITICAL) |
| Kelembapan (1 rak acak lain) | RH 62 sampai 64 %, titik embun > 15 °C (H1 WARNING) | RH > 80 % (H1 CRITICAL) |
| Baterai UPS-03 (6 blok) | IR +28 % dari baseline (U1 WARNING) | IR +52 % dan tegangan 12,92 V (U1 dan U2 CRITICAL) |
| Genset GEN-01/02 (4 uji beban) | Deviasi tegangan > 2,5 %, starter < 25,2 V, cetane < 40 | Tegangan < 207 V, frekuensi 49,3 Hz |

Skenario **Semua normal** menghasilkan run tanpa alarm dan tanpa notifikasi.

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

## 10. Referensi teknis

### Halaman dashboard

| Halaman | Isi |
|---|---|
| **Beranda** (`/`) | Denah isometrik gedung per lantai dengan status run terakhir. Anda dapat klik setiap rak untuk melihat lantai, ruang, baris, posisi, sensor, nilai terkini, dan alarm. `?rack=H3-A-05` membuka rak secara langsung. |
| **Monitoring** (`/monitoring`) | Panel simulasi, panel rak per hall, baterai, genset, dan daftar alarm. `?asset=<id>` membuka grafik aset. `?finding=<id>` membuka detail alarm. |
| **Dokumen** (`/documents`) | Dokumen SOP, playbook, standar, dan katalog harga. `?id=PB-U1` membuka satu dokumen secara langsung. |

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
| §7–8 Playbook | 13 kartu (C1–C4, H1–H4, U1–U5) di `n8n/knowledge/documents.json`. Claude harus mengikuti kartu dan tidak boleh membuat prosedur baru. |
| §2, §12 Otonomi | Rekomendasi L1 atau L2. Tidak ada write-back ke BMS atau UPS. |
| §11 Alarm fatigue | Pantau hanya tampil di dashboard. WhatsApp untuk Waspada ke atas. Email untuk Kritis dan Darurat. |

Data untuk aturan C2, C4, H3, H4, U3 EMERGENCY, U4, dan U5 belum tersedia. Kartunya sudah ada di menu Dokumen. Genset di luar fokus SOP v2 dan memakai aturan EN 50160 dan ISO 8528.

### Yang perlu diubah sebelum pilot

| Apa | Di mana |
|---|---|
| Ambang deteksi | `THRESHOLDS` di `n8n/code/detect-anomalies.js` dan `dashboard/src/thresholds.js` |
| Dokumen SOP, standar, dan katalog harga | `n8n/knowledge/documents.json` |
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

> **PERHATIAN:** sebelum Anda membuka sistem ke internet, buka hanya port dashboard. Tutup port n8n, WAHA, Adminer, dan PostgreSQL. Ganti semua kunci di `.env`. Lindungi tombol Simulasi, karena setiap run memanggil Claude dan mengirim notifikasi.
