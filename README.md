# EWS NeutraDC: Predictive Monitoring Operasional DC dengan AI Agent

Sistem peringatan dini (Early Warning System, EWS) untuk data hall NeutraDC Serpong.
Proyek ALP-18, Kelompok 18, ALP Telkom × NeutraDC.

> **Prinsip utama:** mesin aturan mendeteksi masalah. Claude memberi saran. Teknisi membuat keputusan.

## Daftar isi

1. [Apa yang dibuat](#1-apa-yang-dibuat)
2. [Latar belakang](#2-latar-belakang)
3. [Solusi yang ditawarkan](#3-solusi-yang-ditawarkan)
4. [Arsitektur](#4-arsitektur)
5. [Keunggulan, manfaat, dan kelemahan](#5-keunggulan-manfaat-dan-kelemahan)
6. [Teknologi dan fungsi setiap service](#6-teknologi-dan-fungsi-setiap-service)
7. [Cara menjalankan](#7-cara-menjalankan)
8. [Cara menjalankan simulasi](#8-cara-menjalankan-simulasi)
9. [Konfigurasi notifikasi](#9-konfigurasi-notifikasi)
10. [Referensi teknis](#10-referensi-teknis)
11. [Batasan dan pagar keamanan](#11-batasan-dan-pagar-keamanan)
12. [Rencana pengembangan: fondasi data, prediktif, dan preskriptif](#12-rencana-pengembangan-fondasi-data-prediktif-dan-preskriptif)
13. [Status fitur dan matriks pengujian](#13-status-fitur-dan-matriks-pengujian)
14. [Analisis biaya penerapan](#14-analisis-biaya-penerapan)

---

## 1. Apa yang dibuat

Sistem ini memantau tiga area operasional data center:

| Area | Data yang dipantau |
|---|---|
| Suhu dan kelembapan rak | Suhu inlet, kelembapan relatif (RH), dan titik embun dari 136 sensor rak, setiap 10 menit |
| Baterai UPS | Tahanan dalam (IR), tegangan blok, dan suhu baterai dari service report per kuartal |
| Genset | Tegangan 3 fasa, frekuensi, baterai starter, dan kualitas solar dari uji beban bulanan |

Sistem menghasilkan keluaran berikut:

- **Alarm** dengan severity sesuai SOP UMRO v2: Pantau, Waspada, Kritis, Darurat, atau Cek sensor.
- **Investigasi AI agent dan saran tindakan.** Untuk setiap alarm, AI agent (Claude dengan tools hanya-baca) memeriksa riwayat sensor, rak atau blok tetangga, redundansi, prediksi tren, kasus serupa, dan SOP. Lalu agent menulis aksi segera, keputusan, langkah, penyebab, dan estimasi biaya. Setiap saran menyebut bukti dan dokumen SOP sumbernya.
- **Ops Copilot.** Tim on-shift bertanya kondisi site dalam bahasa sehari-hari di menu **Copilot**. Agent mencari jawabannya di data EWS dan menyebut sumbernya.
- **Notifikasi** ke WhatsApp teknisi dan email supervisor, dengan eskalasi L1–L5 bila alarm tidak ditanggapi.
- **Prediksi** kapan aset mencapai batasnya, **rencana penggantian baterai** dengan biaya terendah, dan **kinerja PAC** per hall.
- **Respons insiden** di tiket: EOP sebagai checklist, RCA (5-Why, CAPA), dan ekspor data bukti (CSV).
- **Laporan layanan bulanan** untuk pelanggan colocation (email + PDF).
- **Dashboard web** dengan denah lantai, posisi setiap rak, grafik riwayat, dan dokumen SOP.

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
- **Lapis 2, AI agent (Investigator Agent).** Service `ews-agent` menerima alarm dari n8n. Claude memilih sendiri tools hanya-baca yang dibutuhkan (riwayat sensor, tetangga, aset, prediksi, redundansi, kasus serupa, dokumen SOP), mengamati hasilnya, dan mengulang sampai buktinya cukup (paling banyak 8 langkah). Setelah itu Claude menyusun saran dalam format JSON yang tetap, ditambah hasil investigasi. Bila agent mati atau gagal, sistem memakai satu panggilan Claude seperti sebelumnya. Bila Claude juga gagal, sistem memakai templat kartu playbook.
- **Ops Copilot.** Agent yang sama menjawab pertanyaan tim on-shift dari dashboard, dengan tools yang sama ditambah daftar alarm dan ringkasan risiko. Copilot tidak dapat mengubah apa pun.

Matriks severity SOP menentukan batas waktu tindakan, eskalasi, dan saluran notifikasi. AI agent tidak dapat mengubah nilai ini.

![Matriks severity dan notifikasi](docs/images/matriks-severity.svg)

### Statistika dan AI agent: apa bedanya

Sistem memakai statistika dan AI agent untuk pertanyaan yang berbeda. **Statistika mengukur dan memprediksi. AI agent menyelidiki dan menjelaskan.** Agent tidak menggantikan statistika. Agent membaca hasil statistika lewat tool `run_forecast`, lalu menggabungkannya dengan data lain.

| | Statistika (`n8n/code/analyze-assets.js`) | AI agent (service `ews-agent`) |
|---|---|---|
| Metode | Theil-Sen (kemiringan tren), uji Mann-Kendall (apakah tren nyata), interval 95 %, backtest | Claude memilih tools hanya-baca yang dibutuhkan, membaca hasilnya, lalu menyimpulkan |
| Pertanyaan yang dijawab | Seberapa cepat nilai naik? Kapan tembus batas? Apakah trennya signifikan? | Kenapa ini terjadi? Sensornya rusak atau tidak? Apa yang dilakukan sekarang menurut SOP? |
| Data yang dilihat | Satu seri data per aset | Riwayat sensor, rak atau blok tetangga, redundansi, prediksi statistik, kasus serupa, dan dokumen SOP |
| Hasil | Angka: laju, tanggal tembus batas, p-value, galat backtest | Kalimat: kesimpulan, bukti dengan sumber, aksi segera, dan langkah |
| Konsistensi | Data sama, hasil selalu sama | Hasil bisa sedikit berbeda setiap kali dijalankan |
| Waktu dan biaya | Dihitung di n8n, tanpa biaya tambahan | Beberapa panggilan Claude, paling lama 150 detik per alarm, berbayar per token (bagian 14) |
| Risiko salah | Rendah, rumusnya tetap. Bisa meleset bila pola kerusakan tidak linear | Bisa salah tafsir. Karena itu agent tidak boleh mengubah severity, dan setiap bukti menyebut sumbernya |
| Bila gagal | Prediksi hanya tampil bila trennya signifikan | Sistem memakai satu panggilan Claude, lalu templat SOP |

**Contoh ilustrasi** (bukan data nyata). Suhu inlet rak di sebuah hall naik selama beberapa hari:

- **Statistika:** "Suhu naik 0,4 °C per hari. Tren signifikan (p = 0,01). Perkiraan tembus 27 °C sekitar 18 Desember, rentang ±2 hari."
- **AI agent:** "Rak tetangga juga naik, jadi sensornya kemungkinan tidak rusak. Redundansi pendingin di hall ini tinggal N. Kasus serupa sebelumnya disebabkan filter kotor. Sesuai SOP, cek filter dan aliran udara sebelum menurunkan setpoint."

**Pembagian tugas:**

1. **Mesin aturan SOP** mendeteksi masalah dan menentukan severity. Hasilnya pasti dan bisa diaudit.
2. **Statistika** memprediksi kapan aset mencapai batasnya. Hasilnya pasti dan tanpa AI.
3. **AI agent** menyelidiki penyebab dan menyusun saran berbasis bukti. Agent fleksibel, tetapi dibatasi pagar keamanan (bagian 11).

Keputusan kritis (severity, batas waktu, eskalasi) tetap di lapis 1 tanpa AI. Agent hanya memberi saran, dan teknisi yang memverifikasi.

## 4. Arsitektur

![Arsitektur sistem dengan AI agent](docs/images/arsitektur-ai-agent.png)

Semua service berjalan di satu host dengan Docker Compose. Panah biru menunjukkan data dan API. Panah oranye menunjukkan AI (agent dan Claude). Panah hijau menunjukkan notifikasi. Panah ungu menunjukkan alur laporan pelanggan. Label **BARU** dan teks oranye menandai komponen AI agent. Versi SVG: `docs/images/arsitektur-ai-agent.svg` (dibuat oleh `docs/tools/figure-ai-agent.js`). Arsitektur sebelum AI agent: `docs/images/arsitektur.png`.

### Alur kerja satu run

![Alur kerja satu run](docs/images/alur-kerja.svg)

1. **Terima data.** Webhook `ews/ingest` menerima data BMS. Tombol Simulasi memanggil webhook `ews/simulate`.
2. **Simpan run.** n8n menyimpan run dan semua pembacaan ke PostgreSQL.
3. **Deteksi anomali.** Mesin aturan memeriksa data 12 jam terakhir. Bila tidak ada alarm, run selesai.
4. **Investigasi AI agent.** n8n mengirim setiap alarm ke service `ews-agent`. Agent memanggil tools hanya-baca (paling banyak 8 langkah), lalu menulis saran beserta buktinya. Bila agent mati atau gagal, n8n memakai satu panggilan Claude, lalu templat SOP.
5. **Matriks severity.** Sistem mengisi severity, batas waktu, dan eskalasi dari matriks SOP.
6. **Simpan alarm.** n8n menyimpan alarm, saran, dan bukti sensor ke tabel `findings`, serta jejak investigasi agent ke tabel `agent_traces`.
7. **Kirim notifikasi.** WhatsApp untuk Waspada ke atas dan Cek sensor. Email untuk Kritis dan Darurat.
8. **Penilaian teknisi.** Teknisi menilai saran **Tepat** atau **Keliru** di dashboard.

### Lapisan sistem

| Lapisan | Komponen | Tanggung jawab |
|---|---|---|
| Masukan | Webhook `ews/ingest` dan `ews/simulate` | Menerima pembacaan rak, laporan baterai, dan uji genset |
| Deteksi | `n8n/code/detect-anomalies.js` | Menjalankan rule library SOP UMRO v2 tanpa AI |
| AI agent | `agent/` (service `ews-agent`): Claude Messages API dengan tool use | Investigator Agent per alarm dan Ops Copilot. 9 tools hanya-baca (`agent/src/tools.js`) lewat role database `ews_agent` |
| Analisis cadangan | `n8n/code/build-claude-request.js` | Satu panggilan Claude bila agent mati atau gagal, lalu templat kartu playbook |
| Aturan SOP | `n8n/code/merge-ai-result.js` | Mengisi severity, batas waktu, dan eskalasi dari matriks SOP |
| Prediksi dan preskripsi | `n8n/code/analyze-assets.js` | Menghitung tren (Theil-Sen, Mann-Kendall, backtest), tanggal tembus batas, rencana penggantian baterai, umur aset, dan kinerja PAC. Tanpa AI |
| Eskalasi | `n8n/code/escalate-findings.js`, jadwal tiap 5 menit | Menaikkan alarm yang belum ditanggapi ke L2–L5 menurut `escalation.json` |
| Penyimpanan | PostgreSQL | Menyimpan run, inventaris rak, pembacaan sensor, alarm, penilaian, log EOP, eskalasi, RCA, persetujuan dokumen, dan laporan pelanggan |
| Notifikasi | WAHA dan SMTP | Mengirim pesan dengan link ke detail alarm |
| Tampilan | Dashboard Vue | Menampilkan denah, monitoring, prediksi, detail alarm (dengan investigasi agent), dokumen SOP, pelanggan, dan Ops Copilot |

## 5. Keunggulan, manfaat, dan kelemahan

![Keunggulan dan manfaat](docs/images/keunggulan-manfaat.svg)

**Keunggulan**

- **Peringatan dini.** Sistem membaca tren. Teknisi mendapat alarm sebelum nilai mencapai batas kritis.
- **AI agent yang menyelidiki dulu.** Sebelum memberi saran, agent memeriksa data seperti teknisi senior: riwayat sensor, rak tetangga, redundansi, tren, dan kasus lama. Dugaan sensor rusak ditandai, sehingga alarm palsu lebih cepat dikenali. Setiap langkahnya tercatat.
- **Saran siap pakai.** Setiap alarm berisi aksi segera, langkah, dan biaya. Setiap saran menyebut bukti dan dokumen sumber.
- **Tetap berjalan tanpa AI.** Bila agent gagal, sistem memakai satu panggilan Claude. Bila Claude gagal, sistem memakai templat kartu playbook. Notifikasi tetap terkirim.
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

**Kelemahan**

Kelemahan berikut perlu diketahui sebelum pilot. Status penanganannya ada di [matriks bagian 13](#13-status-fitur-dan-matriks-pengujian).

| Kelemahan | Dampak | Penanganan |
|---|---|---|
| Data masih simulasi dan contoh [L]: rak, harga, pelanggan, merek aset | Angka di dashboard belum menggambarkan site nyata | Isi registri aset, rak, dan CRM dari data site (bagian 10, *Yang perlu diubah sebelum pilot*) |
| Prediksi memakai tren statistik, belum model ML. Akurasinya belum diuji pada data nyata | Tanggal prediksi bisa meleset bila pola kerusakan tidak linear | Jalankan berdampingan dengan alarm SOP (*shadow mode*). Model ML di tahap T1–T3 |
| Satu server, tanpa cadangan (*high availability*), tanpa backup database otomatis, dan tanpa pemantau dirinya sendiri | Bila server mati, alarm tidak terkirim dan tidak ada yang tahu | Tambahkan backup harian dan *heartbeat* (G7, G8 di matriks) |
| Data masuk dari ekspor BMS setiap 10 menit, bukan *streaming* | Kejadian yang lebih cepat dari 10 menit tetap bergantung pada alarm BMS | Sistem ini pelengkap BMS, bukan pengganti alarm BMS |
| WhatsApp lewat WAHA (tidak resmi) | Nomor pengirim bisa diblokir WhatsApp | Pakai nomor khusus. Untuk produksi, pakai WhatsApp Business Platform resmi (G9) |
| Satu akun login bersama. Nama pelaksana EOP, penanggap, penulis RCA, dan penyetuju diketik | Jejak audit bisa dipalsukan | Hubungkan dengan SSO (G1) |
| Claude adalah layanan cloud di luar Indonesia | Nilai sensor, nama aset, dan lokasi rak dikirim ke Anthropic. Tanpa internet, saran memakai templat SOP | Tidak ada data pribadi atau data pelanggan di prompt. Minta persetujuan keamanan informasi NeutraDC sebelum pilot |
| AI agent memanggil Claude beberapa kali per alarm | Biaya dan waktu analisis per alarm naik (sekitar 3–5 kali token satu panggilan; lihat bagian 14) | Batas 8 langkah, prompt caching, model dan effort bisa diatur, `AGENT_ENABLED=off` kembali ke satu panggilan |
| AI agent belum diuji dengan Claude sungguhan pada data nyata | Kualitas investigasi baru terbukti dengan tes otomatis (Claude dan database tiruan) | Uji H6–H8 di matriks bagian 13, lalu ukur ketepatan dengan penilaian teknisi |
| Kinerja PAC dihitung dari suhu inlet rak, bukan titik internal PAC | Diagnosis PAC masih tidak langsung | Hubungkan titik suplai, return, dan kompresor dari BMS (G5) |
| Aturan C2, C4, H3, H4, U4, U5 belum aktif | Sebagian kartu playbook belum punya pemicu otomatis | Butuh data sensor tambahan (G3) |

## 6. Teknologi dan fungsi setiap service

| | Service / teknologi | Versi | Fungsi | URL lokal |
|---|---|---|---|---|
| <img src="docs/images/logos/n8n.svg" width="22"> | **n8n** (`n8n`) | 2.50.6 | Mengatur workflow, menyediakan webhook API, dan menjalankan kode deteksi | http://localhost:5678 |
| <img src="docs/images/logos/claude.svg" width="22"> | **Claude** (Anthropic API) | `CLAUDE_MODEL` / `AGENT_MODEL` di `.env` | Otak AI agent (tool use) dan jalur cadangan satu panggilan. Menyusun saran dalam JSON terstruktur dengan sitasi SOP | layanan cloud |
|  | **AI agent** (`ews-agent`) | Node.js 24 + Anthropic SDK 1.20 | Investigator Agent dan Ops Copilot: loop tool use Claude dengan tools hanya-baca. Membaca database sebagai role `ews_agent` | Internal saja (dashboard: `/api/agent/copilot`, `/api/agent/trace/<id>`) |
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
| | `db-migrate` | - | Memasang atau mengubah skema `db/schema.sql`, lalu view dan role hanya-baca agent `db/agent.sql`, setiap start. Service ini berhenti setelah selesai | - |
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
3. Isi nilai berikut di `.env`: `POSTGRES_PASSWORD`, `N8N_ENCRYPTION_KEY`, `WAHA_API_KEY`, `ANTHROPIC_API_KEY`, dan `AGENT_DB_PASSWORD` (password role database hanya-baca untuk AI agent, buat sekali, mis. `openssl rand -hex 16`).
4. Jalankan semua service:
   ```bash
   docker compose up -d --build
   ```
5. Buka http://localhost:5678. Buat akun owner n8n. Langkah ini hanya perlu satu kali.
6. Buka http://localhost:8080. Pastikan dashboard tampil.

> **CATATAN:** tanpa `ANTHROPIC_API_KEY`, sistem tetap berjalan. Saran memakai templat SOP. Dashboard memberi label "templat SOP" pada saran ini.

> **CATATAN:** tanpa `AGENT_DB_PASSWORD`, AI agent tidak dapat membaca database. Setiap alarm otomatis memakai satu panggilan Claude, dan halaman Copilot menampilkan pesan bahwa agent belum siap. Status agent: `docker compose logs ews-agent` atau http://localhost:8080/api/agent/health.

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

### AI agent (Investigator Agent dan Ops Copilot)

Service `ews-agent` (folder `agent/`) menjalankan loop *tool use* Claude: Claude memilih tool, membaca hasilnya, dan mengulang sampai buktinya cukup. Semua tool hanya membaca. Database dibaca sebagai role `ews_agent`, yang hanya boleh `SELECT` dari view di skema `agent` (`db/agent.sql`) dengan transaksi read-only. Data pelanggan, log EOP, dan n8n tidak terlihat oleh agent.

| Variabel `.env` | Bawaan | Fungsi |
|---|---|---|
| `AGENT_ENABLED` | `on` | `off` = satu panggilan Claude per alarm seperti sebelumnya. Halaman Copilot menampilkan bahwa agent mati |
| `AGENT_DB_PASSWORD` | kosong | Password role `ews_agent`. **Wajib** untuk agent. Kosong = setiap alarm memakai satu panggilan Claude |
| `AGENT_MODEL` | `CLAUDE_MODEL` | Model Claude untuk agent dan Copilot |
| `AGENT_EFFORT`, `COPILOT_EFFORT` | `CLAUDE_EFFORT` | Kedalaman berpikir untuk investigasi dan Copilot (`low`, `medium`, `high`) |
| `AGENT_MAX_STEPS` | `8` | Batas panggilan tool per alarm atau per pertanyaan (1–15) |

| Tool | Isi | Dipakai oleh |
|---|---|---|
| `get_sensor_history` | Riwayat suhu dan RH rak (rata-rata per jam, lonjakan terbesar, nilai datar), IR baterai per kuartal, atau uji beban genset | Investigator, Copilot |
| `get_zone_neighbors` | Rak lain di hall yang sama (pola *isolated* atau *zone_wide*), blok lain dalam satu string, atau genset lain | Investigator, Copilot |
| `get_asset_profile` | Registri aset: umur terhadap design life, status PM, garansi, harga, lead time | Investigator, Copilot |
| `run_forecast` | Prediksi dari `analyze-assets.js` (Theil-Sen, Mann-Kendall, backtest), rencana ganti baterai, kinerja PAC | Investigator, Copilot |
| `check_redundancy` | Desain N+1, unit cadangan, alarmnya, dan PM terlambat. Penilaian: `intact`, `attention`, `at_risk` | Investigator, Copilot |
| `find_similar_cases` | Alarm aset atau playbook yang sama dalam 180 hari, penilaian teknisi, dan akar masalah dari RCA | Investigator, Copilot |
| `search_sop` | Teks lengkap dokumen SOP UMRO v2 menurut ID, atau pencarian kata kunci | Investigator, Copilot |
| `list_findings` | Alarm N jam terakhir, status tanggapan, dan level eskalasi | Copilot |
| `get_risk_overview` | Aset terdekat ke batasnya, rencana baterai, umur aset, hall dengan pendinginan yang perlu perhatian | Copilot |

Hasil agent tampil di tiga tempat:
- **Detail alarm:** bagian **Investigasi AI agent** berisi kesimpulan, bukti beserta sumbernya, dugaan sensor rusak, dan status redundansi. **Lihat langkah investigasi** menampilkan setiap panggilan tool dari tabel `agent_traces`.
- **WhatsApp dan email:** bagian **HASIL INVESTIGASI AI AGENT**.
- **Menu Copilot:** tanya jawab. Setiap jawaban menampilkan daftar **Data yang diperiksa**.

Status agent: `docker compose logs ews-agent` atau `/api/agent/health` di dashboard. Untuk server yang sudah berjalan (mis. VM GCP), tambahkan `AGENT_DB_PASSWORD` ke `.env`, lalu jalankan `docker compose up -d --build`.

> **CATATAN:** agent tidak pernah menurunkan atau menaikkan severity. Severity, batas waktu, dan eskalasi tetap dari matriks SOP (`merge-ai-result.js`). Bila investigasi gagal (timeout, penolakan, jawaban tidak lengkap), n8n memakai satu panggilan Claude, lalu templat SOP. Alasannya tercatat di `ai_note` dan di `agent_traces`.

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
| **Monitoring** (`/monitoring`) | Panel simulasi, ekspor data (CSV), panel rak per hall, **kinerja PAC per hall**, baterai, genset, dan daftar alarm. Tiket memuat **investigasi AI agent** (bukti dan langkah), **respons dan eskalasi L1–L5** (tombol Tanggapi alarm), dan **analisis akar masalah (RCA)**. `?asset=<id>` membuka grafik aset. `?finding=<id>` membuka detail alarm. |
| **Standar** (`/standards`) | Standar dan ambang per parameter (suhu, kelembapan, baterai UPS, genset, kualitas data) serta respons dan eskalasi. Halaman ini hanya rujukan, tanpa data monitoring. Setiap parameter menampilkan sumbu ambang proporsional, tabel "kapan sistem bertindak", dan dasar rujukan. Tersedia dalam bahasa Indonesia dan Inggris. `?topic=battery&lang=en` membuka satu parameter dalam bahasa tertentu. |
| **Dokumen** (`/documents`) | Dokumen SOP, playbook, standar, dan katalog harga. Prosedur yang berada di bawah kontrol dokumen menampilkan status revisinya (draf atau disetujui) dan formulir persetujuan. `?id=PB-U1` membuka satu dokumen secara langsung. |
| **Prediksi** (`/predictions`) | Kapan setiap aset diperkirakan mencapai batasnya: suhu inlet per hall (dan rak tercepat), IR per blok baterai, serta tegangan genset dan baterai starter. Setiap prediksi memuat tanggal, rentang 95 %, uji signifikansi, galat backtest, dan tindakan paling lambat. Ada juga **rencana penggantian baterai** dengan biaya terendah (dibanding ganti per blok dan ganti semua sekarang) dan **umur aset** terhadap design life. `?id=battery:UPS-03-S1-B5` membuka satu prediksi. |
| **Copilot** (`/copilot`) | Tanya jawab dengan AI agent tentang kondisi site: alarm terbuka, aset paling berisiko, kondisi satu hall atau aset, draf serah terima shift atau WO. Agent hanya membaca data dan menyebut sumbernya. Percakapan hilang saat tab ditutup. |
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

Endpoint AI agent (service `ews-agent`, port 8000, tidak dibuka ke host):

| Endpoint | Fungsi |
|---|---|
| `POST /investigate` | Dipanggil n8n untuk setiap alarm: `{ "finding" }` → `{ "ok", "analysis", "trace" }`. Tidak diteruskan oleh nginx, jadi tidak bisa dipanggil dari luar |
| `POST /api/agent/copilot` (lewat dashboard) | Ops Copilot: `{ "messages": [{ "role": "user" \| "assistant", "content" }] }` → `{ "reply", "tools_used" }`. Paling banyak 10 per menit per klien |
| `GET /api/agent/trace/<finding id>` (lewat dashboard) | Jejak investigasi satu alarm dari tabel `agent_traces` |
| `GET /api/agent/health` (lewat dashboard) | Status agent: aktif, siap, model, effort, batas langkah (tanpa rahasia) |

### Struktur folder

```
docker-compose.yml        semua service
.env.example              contoh konfigurasi dan rahasia (salin ke .env)
db/init.sql               membuat database ews (volume baru)
db/schema.sql             tabel runs, racks, rack_readings, findings, agent_traces (db-migrate memasangnya setiap start)
db/agent.sql              view hanya-baca skema agent dan role ews_agent untuk AI agent
agent/                    AI agent (Node.js + Anthropic SDK): Investigator Agent dan Ops Copilot
  src/tools.js            9 tools hanya-baca
  src/agent-loop.js       loop tool use dengan batas langkah dan jejak
  src/investigate.js      prompt dan skema jawaban Investigator Agent
  src/copilot.js          prompt Ops Copilot
  src/server.js           HTTP /investigate, /copilot, /trace/<id>, /health
n8n/
  workflows/*.json        workflow ews-pipeline dan ews-dashboard-api
  code/*.js               kode Code node: simulasi, aturan EWS, prompt Claude, matriks SOP, pesan
  knowledge/documents.json dokumen SOP, playbook, standar, dan katalog harga
  knowledge/assets.json   registri aset (merek, seri, umur, PM, harga)
  knowledge/report-assets.json logo, foto sampul, dan font Lato laporan pelanggan (data URI)
  knowledge/escalation.json tangga eskalasi L1-L5 per severity (salinan di dashboard/src/data/escalation.js)
  bootstrap/build.js      merakit kredensial dan workflow sebelum impor
dashboard/                Vue 3 + Vite; Dockerfile multi-stage ke nginx
docs/images/              infografis README (arsitektur-ai-agent.png: arsitektur dengan AI agent)
docs/tools/               skrip pembuat infografis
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
| `tests/agent.test.js` | AI agent dengan Claude dan database tiruan: skema tool *strict*, hasil setiap tool (lonjakan dan nilai datar, pola *isolated*/*zone_wide*, baterai per string, redundansi, kasus serupa, SOP, prediksi), loop tool use (hasil paralel dalam satu pesan, error tool, batas langkah, penolakan, error API), permintaan Investigator Agent, penggabungan di n8n (severity tetap dari SOP, cadangan satu panggilan, templat), isi WhatsApp dan email, input Copilot, alur workflow, dan pagar keamanan (`agent.sql`, nginx) |

> **PERHATIAN:** jalankan tes setiap kali Anda mengubah `THRESHOLDS` atau generator simulasi. Ubah `dashboard/src/thresholds.js` bersama `n8n/code/detect-anomalies.js`, supaya warna dashboard sama dengan alarm.

### Konvensi kode

Kode, nama variabel, kolom database, dan kunci JSON memakai bahasa Inggris. Teks untuk teknisi memakai bahasa Indonesia. Contohnya: UI dashboard, pesan WhatsApp dan email, saran Claude, dan dokumen SOP.

## 11. Batasan dan pagar keamanan

**Pagar keamanan**

- Mesin aturan mendeteksi alarm tanpa AI. Setiap alarm menyebut aturan dan standar sumbernya.
- Claude hanya memberi saran. Claude harus menyebut ID dokumen sumber.
- AI agent hanya membaca: role database `ews_agent` hanya boleh `SELECT` dari view `agent.*`, transaksi read-only, batas waktu query 15 detik. Tidak ada tool yang menulis, mengirim pesan, atau menyentuh peralatan.
- AI agent dibatasi `AGENT_MAX_STEPS` panggilan tool dan 150 detik per alarm. Setiap langkah tercatat di `agent_traces`. Hasil tool dianggap data, bukan perintah.
- Severity, batas waktu, dan eskalasi tidak bisa diubah oleh agent. Dugaan sensor rusak hanya ditandai; teknisi yang memverifikasi.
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
- Ops Copilot dibatasi 10 pertanyaan per menit per klien. Endpoint `/investigate` milik agent tidak dibuka lewat nginx.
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

## 13. Status fitur dan matriks pengujian

Matriks ini mencatat apa yang sudah dibuat, cara mengujinya, dan apa yang belum. Setiap baris punya ID (A1, C3, G7, ...). Rujuk ID ini di commit, catatan rapat, dan laporan uji.

**Status per 12 Desember 2026**

| Status | Arti |
|---|---|
| ✅ Selesai | Fitur berjalan dan langkah uji di bawah memberi hasil yang diharapkan |
| 🟡 Proses | Fitur sudah ada, tetapi uji akhir atau keputusan pihak lain belum dilakukan |
| 🔧 Perlu perbaikan | Fitur berjalan, tetapi ada kekurangan yang diketahui |
| ⬜ Belum | Belum dibuat. Kolom *Cara uji* berisi kriteria terima saat nanti dibuat |

Urgensi: **Tinggi** = sebelum presentasi 12–14 Des 2026 · **Sedang** = sebelum pilot · **Rendah** = Fase 3 atau pengembangan lanjut.

### Persiapan uji

1. Jalankan `docker compose ps`. Semua service berstatus `running` atau `healthy`; `db-migrate` dan `n8n-init` berstatus `exited (0)`.
2. Buka dashboard di http://localhost:8080 (atau port `DASHBOARD_PORT`).
3. Jalankan tes otomatis: `node --test "tests/*.test.js"`. Semua tes harus lulus.
4. Langkah bertanda ⚠️ mengirim WhatsApp atau email ke penerima di `.env`. Untuk uji, isi `WA_CHAT_ID` dengan nomor uji dan pakai Mailpit (`SMTP_HOST=mailpit`, `SMTP_PORT=1025`), lalu jalankan `docker compose up -d`.
5. Simulasi menimpa data sensor di luar jendela bukti alarm. Jangan jalankan simulasi saat data BMS nyata sedang dipakai.

### A. Data masuk dan deteksi

| ID | Fitur | Status | Cara uji | Hasil yang diharapkan | Tes otomatis |
|---|---|---|---|---|---|
| A1 | Simulasi 4 subsistem (81 kombinasi) | ✅ | ⚠️ Monitoring → Simulasi. Pilih Suhu = Kritis, lainnya Normal. Klik **Jalankan** | Run selesai. Satu alarm C1 Kritis untuk satu rak. Rak itu merah di panel rak dan di denah Beranda | `scenarios.test.js` |
| A2 | Degradasi bertahap 14 hari | ✅ | Pilih **Semua normal**, centang **Degradasi bertahap 14 hari**, klik **Jalankan** | Tidak ada alarm dan tidak ada notifikasi. Halaman Prediksi menampilkan hall H3 dengan status "Dalam … hari" | `analytics.test.js` |
| A3 | Data bukti alarm tidak ditimpa | ✅ | Buka tiket alarm. Unduh **Data sensor 12 jam sebelum alarm**. Jalankan simulasi lagi, lalu unduh lagi | Kedua file CSV sama | Manual |
| A4 | Data BMS nyata (JSON dan CSV) | ✅ | Kirim `contoh-data/log_bms_format_panjang.csv` dengan perintah di bagian 10, *Mengirim data nyata* | Run baru tercatat. Label sumber berubah menjadi **Data BMS** | Manual |
| A5 | Pre-alarm dan severity menurut dampak | ✅ | Simulasi Suhu = Waspada. Bandingkan dengan menu **Standar** | Alarm C1 Waspada pada inlet 26,5–26,9 °C, sesuai tabel di menu Standar | `thresholds.test.js` |
| A6 | Cek sensor (flatline, nilai di luar rentang fisik) | ✅ | Kirim lewat `ews/ingest` satu sensor dengan nilai sama selama lebih dari 30 menit | Alarm **Cek sensor**, bukan alarm suhu | Manual |
| A7 | Notifikasi tidak berulang dalam 60 menit | ✅ | ⚠️ Simulasi Baterai = Waspada dua kali dalam 60 menit | Run kedua mencatat alarm, tetapi tidak mengirim WhatsApp lagi untuk aset dan severity yang sama | Manual |

### B. Analisis AI dan notifikasi

| ID | Fitur | Status | Cara uji | Hasil yang diharapkan | Tes otomatis |
|---|---|---|---|---|---|
| B1 | Saran Claude dengan rujukan SOP | ✅ | Buka tiket alarm dari A1 | Tiket memuat aksi segera, langkah, penyebab, biaya, dan ID dokumen sumber. Label sumber: AI agent (atau Claude bila `AGENT_ENABLED=off`) | Manual (memakai API berbayar) |
| B2 | Templat SOP bila Claude gagal | ✅ | Kosongkan `ANTHROPIC_API_KEY`, jalankan `docker compose up -d`, lalu jalankan A1 | Alarm tetap tercatat dan terkirim. Saran berlabel **templat SOP** | Manual |
| B3 | WhatsApp ke beberapa tujuan | ✅ | ⚠️ Isi `WA_CHAT_ID` dengan dua tujuan, lalu jalankan A1 | Setiap tujuan menerima satu pesan, berjarak sekitar 2 detik | `assets.test.js` (isi pesan) |
| B4 | Email untuk Kritis dan Darurat | ✅ | ⚠️ Jalankan A1, lalu buka Mailpit (http://localhost:8025) atau inbox Gmail | Satu email berisi ringkasan, langkah, EOP, dan link ke tiket | `assets.test.js` (isi email) |
| B5 | Penilaian teknisi Tepat atau Keliru | ✅ | Di tiket, klik **Tepat** dan isi catatan | Tiket menampilkan "Dinilai tepat". Angka **Saran tepat** di ringkasan ikut berubah | Manual |

### C. Respons insiden

| ID | Fitur | Status | Cara uji | Hasil yang diharapkan | Tes otomatis |
|---|---|---|---|---|---|
| C1 | Detail aset di tiket | ✅ | Buka tiket alarm baterai | Tiket menampilkan model, umur terhadap design life, PM, harga KHS atau "perlu RFQ", dan datasheet | `assets.test.js` |
| C2 | EOP otomatis sebagai checklist | ✅ | Di tiket Kritis, klik **Mulai EOP**. Centang setiap langkah dengan pelaksana dan verifikator. Klik **Tutup EOP** | Setiap langkah tercatat dengan jam. Setelah ditutup, tidak ada langkah yang bisa ditambah (API menjawab 409) | `assets.test.js` (pemilihan EOP) |
| C3 | Eskalasi L1–L5 | ✅ | Jalankan A1 dan biarkan alarm tanpa tanggapan selama 20 menit. Lalu klik **Tanggapi alarm** | Tangga eskalasi menampilkan L2 "Dieskalasi". Setelah ditanggapi, level berikutnya berstatus "Tidak perlu, sudah ditanggapi". Tanggapan kedua ditolak (409). Pesan hanya terkirim bila `ESCALATION_NOTIFY=on` | `escalation.test.js` |
| C4 | RCA (5-Why, CAPA) | ✅ | Di tiket, isi RCA lalu klik **Simpan draf**. Lengkapi tindakan korektif dan preventif, centang **Final, tidak bisa diubah lagi**, klik **Finalkan RCA** | RCA tersimpan dengan revisi dan penulis. RCA final tidak bisa diubah (409). Finalisasi tanpa CAPA ditolak (400) | Manual (API) |
| C5 | Penanda insiden berulang | ✅ | Jalankan Baterai = Waspada dua kali, lalu buka tiket kedua | Tiket menampilkan "Berulang: 1 alarm lain di aset ini dalam 90 hari" | Manual |
| C6 | Ekspor CSV | ✅ | Monitoring → **Ekspor data (CSV)**. Pilih **Alarm, respons, dan RCA** dan rentang 7 hari, klik **Unduh CSV**, lalu buka di Excel | Kolom terbaca rapi dan waktu dalam WIB. Rentang lebih dari 31 hari ditolak | `escalation.test.js` (ekspor CSV) |

### D. Prediksi dan preskripsi

| ID | Fitur | Status | Cara uji | Hasil yang diharapkan | Tes otomatis |
|---|---|---|---|---|---|
| D1 | Prediksi tanggal tembus batas | ✅ | Setelah A2, buka **Prediksi** dan klik hall H3 | Detail menampilkan grafik dengan rentang 95 %, tanggal perkiraan, p-value Mann-Kendall, galat backtest, dan tindakan paling lambat | `analytics.test.js` |
| D2 | Tidak ada prediksi bila tren tidak signifikan | ✅ | Lihat aset tanpa degradasi di halaman Prediksi | Status "Tidak ada tren menuju batas", tanpa tanggal | `analytics.test.js` |
| D3 | Rencana penggantian baterai (biaya terendah) | ✅ | Jalankan Baterai = Waspada dengan degradasi aktif, lalu buka **Rencana penggantian baterai UPS** | Rencana tidak lebih mahal dari "ganti per blok" dan "ganti semua sekarang". Maksimal 4 blok per kunjungan. Tanggal pesan tidak lebih awal dari hari ini dan tidak melewati batas lead time | `analytics.test.js` |
| D4 | Umur aset terhadap design life | ✅ | Prediksi → **Umur aset**, pilih **Semua aset** | Setiap aset menampilkan persentase umur dan tanggal 70 % dan 90 % | `analytics.test.js` |
| D5 | Kinerja PAC per hall | ✅ | Monitoring → **Kinerja PAC per hall** setelah A2 | H3 ditandai dengan alasan (tren naik, PM terlambat) dan PAC yang perlu dicek | `analytics.test.js` |

### E. Dokumen dan pelanggan

| ID | Fitur | Status | Cara uji | Hasil yang diharapkan | Tes otomatis |
|---|---|---|---|---|---|
| E1 | Menu Standar dan Dokumen | ✅ | Buka `/standards?topic=battery&lang=en` dan `/documents?id=PB-U1` | Halaman terbuka langsung pada parameter atau dokumen itu, dalam bahasa yang diminta | `i18n.test.js` |
| E2 | Persetujuan revisi EOP | 🟡 Sedang | Dokumen → buka EOP → **Setujui revisi ini**. Isi nama dan jabatan, centang konfirmasi, klik **Setujui** | Status menjadi "Disetujui · revisi x.y". Tiket tidak lagi menandai EOP sebagai draf. Persetujuan kedua untuk revisi yang sama ditolak (409). *Fitur selesai; persetujuan oleh UMRO Lead belum dilakukan* | `escalation.test.js` (persetujuan dokumen) |
| E3 | CRM pelanggan dan kapasitas | ✅ | Buka **Pelanggan**, lalu klik satu pelanggan | Ringkasan site, okupansi per hall, kontrak, rak, dan daya tampil | Manual |
| E4 | Pratinjau laporan bulanan (PDF 8 halaman) | ✅ | Di detail pelanggan, klik **Buat pratinjau**, lalu **Unduh PDF** | PDF A4 8 halaman. Tidak memuat biaya, eskalasi, saran AI, atau kode prosedur | `customer-report.test.js` |
| E5 | Kirim laporan (email + lampiran PDF) | 🟡 Tinggi | ⚠️ Di pratinjau, isi nama pemeriksa, centang konfirmasi, klik **Kirim uji ke …** | Email di `EMAIL_TO` dengan subjek `[UJI, untuk …]` dan lampiran PDF. Status menjadi **Terkirim**. Kirim ulang ditolak (409). *Belum diuji ujung-ke-ujung lewat Gmail* | `customer-report.test.js` (isi) |
| E6 | Draf laporan bulanan otomatis | ✅ | Di editor n8n, jalankan workflow `ews-dashboard-api` dari node **Monthly: draft customer reports** | Draf bulan lalu muncul untuk setiap pelanggan. Tidak ada email yang terkirim | Manual |
| E7 | Sampul netral di mode live | 🟡 Sedang | Isi `CUSTOMER_REPORT_MODE=live` tanpa `CUSTOMER_REPORT_BRANDING`, lalu buat pratinjau. **Jangan klik Kirim** | Sampul tanpa logo dan foto NeutraDC. *Izin komunikasi korporat untuk logo dan foto belum ada* | `customer-report.test.js` |

### F. Platform dan keamanan

| ID | Fitur | Status | Cara uji | Hasil yang diharapkan | Tes otomatis |
|---|---|---|---|---|---|
| F1 | Bahasa Indonesia dan Inggris | ✅ | Klik **ID \| EN** di kanan atas | Semua teks antarmuka berganti bahasa. Pilihan tetap setelah halaman dimuat ulang | `i18n.test.js` |
| F2 | Mode terang dan gelap | ✅ | Ganti tema di kanan atas | Semua halaman terbaca jelas di kedua mode | Manual |
| F3 | Login dashboard | ✅ | Isi `DASHBOARD_PASSWORD`, jalankan `docker compose up -d --build dashboard`, lalu jalankan `curl -I http://localhost:8080/api/dashboard` | Browser meminta login. `curl` tanpa login menjawab 401 | Manual |
| F4 | Port internal hanya dari mesin ini | ✅ | Dari perangkat lain di jaringan yang sama, buka `http://<ip-host>:5678` dan `http://<ip-host>:8080` | Port 5678 tidak bisa dibuka. Dashboard bisa dibuka | Manual |
| F5 | Batas laju tombol Simulasi | ✅ | Jalankan 4 kali dengan cepat: `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/api/simulate` (GET tidak menjalankan simulasi) | Permintaan keempat menjawab 429 | Manual |
| F6 | Header keamanan | ✅ | `curl -I http://localhost:8080` | Ada `X-Content-Type-Options`, `X-Frame-Options`, dan `Referrer-Policy` | Manual |
| F7 | Tes otomatis | ✅ | `node --test "tests/*.test.js"` | 158 tes lulus | Semua file di `tests/` |

### H. AI agent

| ID | Fitur | Status | Cara uji | Hasil yang diharapkan | Tes otomatis |
|---|---|---|---|---|---|
| H1 | Investigator Agent per alarm | 🟡 | ⚠️ Isi `AGENT_DB_PASSWORD`, jalankan `docker compose up -d --build`, lalu A1 (Suhu = Kritis). Buka tiket | Bagian **Investigasi AI agent** tampil: kesimpulan, 2–5 bukti dengan sumber tool, status redundansi. Catatan kaki: "disusun AI agent setelah memeriksa data" | `agent.test.js` (Claude tiruan) |
| H2 | Jejak investigasi (audit) | 🟡 | Di tiket H1, klik **Lihat langkah investigasi**. Atau buka Adminer → tabel `agent_traces` | Setiap panggilan tool tampil dengan input, ringkasan hasil, dan durasi. Jumlah tool ≤ `AGENT_MAX_STEPS` | `agent.test.js` |
| H3 | Dugaan sensor rusak | 🟡 | Kirim lewat `ews/ingest` satu rak yang naik 15 °C dalam 10 menit, sementara rak tetangga tetap normal | Investigasi menandai **Dugaan sensor bermasalah** dan aksi segera = verifikasi dengan alat ukur terkalibrasi. Severity tetap dari rule engine | `agent.test.js` (pola *isolated*, merge) |
| H4 | Cadangan bila agent mati atau gagal | 🟡 | Isi `AGENT_ENABLED=off` (atau `docker compose stop ews-agent`), lalu jalankan A1 | Alarm tetap terkirim dengan saran "disusun Claude" atau templat SOP. `ai_note` menyebut alasan agent tidak tersedia | `agent.test.js` |
| H5 | Ops Copilot | 🟡 | Buka menu **Copilot**, klik contoh "Alarm apa saja yang belum ditanggapi dalam 24 jam terakhir?" | Jawaban berbahasa Indonesia dengan sumber, mis. [list_findings]. Daftar **Data yang diperiksa** tampil | `agent.test.js` (input) |
| H6 | WhatsApp dan email memuat hasil investigasi | 🟡 | ⚠️ Jalankan H1 | Pesan punya bagian **HASIL INVESTIGASI AI AGENT** dengan bukti dan status redundansi | `agent.test.js` |
| H7 | Akses database hanya baca | ✅ | `docker compose exec postgres psql -U <POSTGRES_USER> -d ews -c "SET ROLE ews_agent; SELECT * FROM public.customers;"` | `permission denied`. Role `ews_agent` hanya membaca view `agent.*` | `agent.test.js` + uji database (riwayat 12 Des) |
| H8 | Batas pertanyaan Copilot | 🟡 | Kirim lebih dari 13 pertanyaan dalam satu menit | nginx menjawab 429. Halaman menampilkan "Terlalu banyak pertanyaan" | Manual |

### G. Belum dikerjakan atau perlu perbaikan

| ID | Item | Status | Urgensi | Kriteria terima (cara uji saat selesai) |
|---|---|---|---|---|
| G1 | Identitas lewat SSO untuk EOP, tanggapan, RCA, dan persetujuan | 🔧 | Rendah | Nama terisi otomatis dari login dan tidak bisa diubah di formulir |
| G2 | Draf laporan pelanggan lama (id 6, 8, 9, 10) | 🔧 | Rendah | Draf dihapus atau dibuat ulang. Daftar laporan hanya berisi draf yang masih relevan |
| G3 | Aturan C2, C4, H3, H4, U3 Darurat, U4, U5 | ⬜ | Rendah | Data sensornya terhubung. Setiap aturan punya tes ambang di `thresholds.test.js` |
| G4 | Merek dan model PAC, UPS, dan sensor | ⬜ | Rendah | Tiket menampilkan merek dan model dari nameplate atau CMMS, bukan "Merek belum tercatat" |
| G5 | Titik internal PAC, ITSM, NMS, access control, meter PUE | ⬜ | Rendah | Kinerja PAC memakai suhu suplai dan return. Laporan pelanggan tidak lagi menandai indikator "belum terukur" |
| G6 | Model ML T1–T4 dan optimasi jadwal WO | ⬜ | Rendah | Galat backtest model lebih kecil dari Theil-Sen pada data nyata. Lihat target SMART di bagian 12 |
| G7 | Backup harian database `ews` | ⬜ | Sedang | File backup terbentuk setiap hari. Restore ke database kosong berhasil dan jumlah alarm sama |
| G8 | Heartbeat: memberi tahu bila sistem sendiri berhenti | ⬜ | Sedang | Bila n8n atau data BMS berhenti lebih dari 30 menit, Shift Leader menerima pesan |
| G9 | WhatsApp Business Platform resmi | ⬜ | Sedang | Pesan terkirim lewat template yang disetujui Meta. Tidak ada risiko blokir nomor |
| G10 | Hosting agar dashboard bisa diakses dari internet | ⬜ | Sedang | Dashboard terbuka lewat HTTPS dengan login. n8n, WAHA, dan database tetap tertutup dari internet |

### Cara memperbarui matriks

1. Saat fitur berubah, jalankan kembali langkah uji pada baris ID itu dan tes otomatisnya.
2. Ubah kolom **Status**. Untuk fitur baru, tambahkan baris dengan ID berikutnya di kelompok yang sesuai.
3. Saat item G selesai, pindahkan ke kelompok A–F atau H dan tulis langkah uji yang sebenarnya.
4. Catat hasilnya di tabel di bawah.

**Riwayat verifikasi**

| Tanggal | ID | Hasil |
|---|---|---|
| 10 Des 2026 | F7 | 158 tes lulus, tiga kali berturut-turut |
| 10 Des 2026 | C3 | Jadwal eskalasi berjalan. Alarm Kritis dicatat sampai L4 dan alarm Waspada sampai L3, tanpa pesan terkirim (`ESCALATION_NOTIFY=off`) |
| 10 Des 2026 | C2, C4, C6, E2 | API menolak masukan salah (400), alarm yang tidak ada (404), dan perubahan setelah final (409). Data uji dihapus setelahnya |
| 10 Des 2026 | D1, D5, E2 | Halaman Prediksi, panel Kinerja PAC, dan formulir persetujuan dokumen diperiksa lewat tangkapan layar |
| 10 Des 2026 | F5, F6 | Permintaan keempat ke `/api/simulate` menjawab 429. Ketiga header keamanan ada |
| 10 Des 2026 | E5 | Belum diuji. Menunggu kiriman uji lewat Gmail |
| 12 Des 2026 | F7, H1–H6 | 184 tes lulus, termasuk 26 tes AI agent dengan Claude dan database tiruan. Belum diuji dengan Claude sungguhan |
| 12 Des 2026 | H7 | Database uji sementara: `schema.sql` dan `agent.sql` dipasang dua kali tanpa error. Kesembilan tool berjalan sebagai `ews_agent`. Membaca `public.customers` dan `public.findings`, `INSERT`, dan `CREATE TABLE` ditolak. *Save finding* menyimpan satu jejak untuk alarm agent dan tidak ada jejak untuk alarm lain |
| 12 Des 2026 | H1, H4, H8 | Image `ews-agent` berhasil dibangun. Tanpa API key, `/health` melapor belum siap dan `/investigate` menjawab `ok: false` (n8n beralih ke satu panggilan). `nginx -t` lulus. Build dashboard berhasil |

## 14. Analisis biaya penerapan

Bagian ini menghitung biaya bulanan bila sistem dipakai di satu site. Asumsi:

- Kurs Rp16.500 per USD dan Rp19.000 per EUR. Harga belum termasuk pajak.
- Harga vendor diperiksa pada 10 Desember 2026. Periksa ulang sebelum anggaran disusun.
- Angka bertanda [L] adalah asumsi tim. Ganti dengan data NeutraDC.

### Komponen biaya

| Komponen | Yang dipakai sekarang | Model biaya |
|---|---|---|
| Lisensi perangkat lunak | n8n Community (self-host), PostgreSQL, Vue, nginx, WAHA Core, Gotenberg, Mailpit, Adminer | Rp0. Lisensi n8n (*Sustainable Use License*) mengizinkan pemakaian internal perusahaan |
| Analisis AI | Claude API (`claude-opus-5-5`, effort `low`) | Per token, dibayar per alarm |
| Server | Satu host Docker | Per bulan, atau biaya internal bila memakai VM NeutraDC |
| WhatsApp | WAHA dengan nomor khusus | Rp0 (tidak resmi). Versi resmi dibayar per pesan |
| Email | Gmail SMTP | Rp0. Untuk produksi, SMTP korporat |
| Perangkat keras | Tidak ada. Sistem membaca ekspor BMS dan service report | Rp0. Sensor getaran (T4) perlu anggaran terpisah |
| Tenaga | Admin sistem dan kalibrasi ambang | Waktu staf internal, sekitar 4 jam per minggu [L] |

### Biaya Claude per alarm

Pemakaian token diukur dari 34 alarm yang tersimpan di tabel `findings` (kolom `token_usage`): rata-rata **8.628 token input** dan **2.522 token output** per alarm. Laporan pelanggan, prediksi, dan eskalasi tidak memakai Claude.

| Model | Harga per 1 juta token (input / output) | Biaya per alarm |
|---|---|---|
| Claude Opus 5.5 (sekarang) | US$4 / US$20 | US$0,085 ≈ **Rp1.400** |
| Claude Sonnet 5.5 | US$2 / US$10 | US$0,042 ≈ Rp700 |
| Claude Haiku 5.5 | US$0,10 / US$0,50 | US$0,002 ≈ Rp35 |

| Alarm per bulan [L] | Opus 5.5 | Sonnet 5.5 | Haiku 5.5 |
|---|---|---|---|
| 100 | Rp140 rb | Rp70 rb | Rp3,5 rb |
| 300 | Rp420 rb | Rp210 rb | Rp10,5 rb |
| 1.000 | Rp1,40 jt | Rp700 rb | Rp35 rb |

- 300 alarm per bulan dipakai sebagai skenario tengah. Target KPI alarm palsu (≤ 5 per minggu per hall, 8 hall) saja sudah sekitar 170 alarm per bulan.
- Pindah ke model yang lebih murah boleh dilakukan hanya bila penilaian teknisi tetap ≥ 70 % **Tepat**. Uji dulu pada alarm yang sama sebelum mengganti `CLAUDE_MODEL`.
- *Prompt caching* hanya menghemat bila alarm datang berdekatan, karena cache bertahan 5 menit sampai 1 jam. *Batch API* (diskon 50 %) tidak cocok, karena saran dibutuhkan saat itu juga.

### Biaya AI agent per alarm

AI agent memanggil Claude beberapa kali per alarm (biasanya 3–5 putaran, paling banyak 8 panggilan tool). Setiap putaran mengirim ulang percakapan, tetapi *prompt caching* membuat bagian yang sama (prompt sistem, definisi tool, langkah sebelumnya) dibaca dari cache dengan harga sekitar 5 % input. Perkiraan per alarm, **belum diukur** pada Claude sungguhan:

| Model | Satu panggilan (sebelumnya) | AI agent (perkiraan) | 300 alarm per bulan |
|---|---|---|---|
| Claude Opus 5.5 (bawaan) | ≈ Rp1.400 | ≈ Rp2.500–5.000 | ≈ Rp0,75–1,5 jt |
| Claude Sonnet 5.5 | ≈ Rp700 | ≈ Rp1.200–2.500 | ≈ Rp360–750 rb |
| Claude Haiku 5.5 | ≈ Rp35 | ≈ Rp70–150 | ≈ Rp20–45 rb |

- Satu pertanyaan Copilot kira-kira sama dengan satu investigasi. Batas 10 pertanyaan per menit mencegah pemakaian berlebihan.
- Setelah agent berjalan, ukur biaya nyata dari tabel `agent_traces`:
  ```sql
  SELECT count(*), avg((usage->>'input_tokens')::int) AS input, avg((usage->>'cache_read_input_tokens')::int) AS cache_read,
         avg((usage->>'output_tokens')::int) AS output, avg(tool_calls) AS tools, avg(duration_ms) / 1000 AS seconds
  FROM agent_traces WHERE outcome = 'completed';
  ```
- Untuk menekan biaya: turunkan `AGENT_MAX_STEPS`, pakai `AGENT_MODEL=claude-sonnet-5-5` setelah penilaian teknisi tetap ≥ 70 % **Tepat**, atau kembali ke satu panggilan dengan `AGENT_ENABLED=off`.

### Server

Pemakaian terukur saat semua service berjalan: memori sekitar **2,4 GB** (WAHA 1,2 GB, n8n 0,5 GB, PostgreSQL 0,5 GB, Gotenberg 0,2 GB). Database berukuran 80 MB untuk data 14 hari dari 136 sensor. Minimum server: 2 vCPU, 4 GB RAM, 40 GB SSD. Disarankan 4 vCPU, 8 GB RAM.

| Pilihan | Spesifikasi | Biaya per bulan | Lokasi data | Catatan |
|---|---|---|---|---|
| **VM di DC NeutraDC sendiri** (disarankan untuk pilot dan produksi) | 4 vCPU, 8 GB, 100 GB | Biaya internal | Indonesia, satu jaringan dengan BMS | Tidak perlu membuka BMS ke internet. Paling mudah lolos kebijakan keamanan |
| VPS lokal, contoh Biznet Gio NEO Lite MS 4.2 | 2 vCPU, 4 GB, 60 GB | Rp139–209 rb (harga di situs berbeda) | Jakarta | Memenuhi spesifikasi minimum, sisa memori kecil |
| VPS luar negeri, contoh Hetzner CX23 | 2 vCPU, 4 GB, 40 GB | €5,99 ≈ Rp114 rb (dengan IPv4) | Jerman atau Finlandia | Murah, tetapi data di luar Indonesia. Stok sering habis |
| Oracle Cloud Always Free (ARM) | 2 OCPU, 12 GB (dilaporkan sejak Juni 2026) | Rp0 | Region pilihan, mis. Singapura | Tanpa SLA. Instance yang lama menganggur bisa diambil kembali. Cocok untuk demo, bukan produksi |

### Notifikasi

| Saluran | Biaya | Catatan |
|---|---|---|
| WAHA (sekarang) | Rp0 + nomor khusus | Tidak resmi, nomor bisa diblokir |
| WhatsApp Business Platform resmi | ± US$0,025 ≈ Rp410 per pesan *utility* di Indonesia | 300 alarm × 3 penerima ≈ Rp370 rb per bulan. Penyedia BSP bisa menambah biaya |
| Gmail | Rp0 | Batas pengiriman harian akun Gmail. Untuk produksi pakai SMTP korporat |

### Total per bulan

| Skenario | Susunan | Biaya per bulan | Per tahun |
|---|---|---|---|
| Demo dan uji coba | Oracle Always Free, Claude Opus 100 alarm, WAHA, Gmail, domain (± US$11 per tahun) | ± Rp155 rb | ± Rp1,9 jt |
| **Pilot satu site (disarankan)** | VM NeutraDC, Claude Opus 300 alarm, WAHA dengan nomor khusus, SMTP korporat | ± **Rp420 rb** + biaya internal VM | ± **Rp5 jt** |
| Produksi dengan WhatsApp resmi | VM NeutraDC, Claude Opus 1.000 alarm, WhatsApp resmi 3 penerima, SMTP korporat | ± Rp2,6 jt + biaya internal VM | ± Rp32 jt |

### Biaya satu kali sebelum pilot

Pekerjaan berikut memakai waktu tim internal, tanpa pembelian lisensi atau perangkat. Perkiraan hari kerja adalah asumsi tim [L].

| Pekerjaan | Perkiraan |
|---|---|
| Jadwal ekspor BMS ke `ews/ingest` | 3–5 hari |
| Registri aset, rak, dan pelanggan dari data site | 3–5 hari |
| SSO, backup harian, dan heartbeat (G1, G7, G8) | 5–8 hari |
| Validasi ambang [L] dengan OEM dan site | 1–2 workshop |
| Pelatihan teknisi dan Shift Leader | 1 hari |

### Perbandingan dengan manfaat

- Pada simulasi, rencana penggantian baterai satu UPS lebih hemat **Rp27,4 jt** dibanding mengganti blok satu per satu. Penghematan itu menutup sekitar 5 tahun biaya pilot (Rp5 jt per tahun). Angka ini berasal dari data simulasi dan harga [L].
- Biaya Claude sekitar Rp1.400 per alarm. Sebagai pembanding, satu alarm yang terlambat ditangani di hall colocation bisa melanggar SLA pelanggan. Nilai penalti SLA tergantung kontrak, jadi NeutraDC yang menghitungnya.
- Sumber harga: [harga Claude API](https://platform.claude.com/docs/en/about-claude/pricing), [Biznet Gio NEO Lite](https://www.biznetgio.com/product/neo-lite), [Hetzner Cloud](https://www.hetzner.com/cloud), [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm), dan [tarif WhatsApp Business Platform](https://developers.facebook.com/docs/whatsapp/pricing).
