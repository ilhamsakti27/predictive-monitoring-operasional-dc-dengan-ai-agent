// Monthly customer service report of one colocation customer for one period:
//   email_html  the cover letter (body of the email)
//   html        the A4 report document, rendered to PDF by Gotenberg and attached to the email
//   summary     headline figures for the dashboard
// Input: one row of "Load customer report data": { report: { customer, contract, period_start, period_end, racks, power,
// power_by_hall, history, incidents, facility_events, infrastructure, simulated, language, created_by } }.
// history = reports already sent to this customer in the previous 12 months (monthly energy chart, year-to-date SLA).
// Layout follows the team's report design reference (8 A4 pages, Lato, navy/red); images and fonts come from
// n8n/knowledge/report-assets.json as data URIs, so the preview and the PDF need no network access.
// Customer-facing by design: only measured facts about the customer's service. Internal details stay out (costs,
// escalation names, AI recommendations, procedure codes, sensor checks, WATCH trends). Indicators the EWS cannot
// measure yet (power availability, network, tickets, physical access) are marked "not measured", never invented.
if (!$json.report) return { json: {} }; // unknown customer or invalid period: "Save report draft" fails, the caller gets 400
const ASSET_REGISTER = /* @json:assets.json */ [];
const REPORT_ASSETS = /* @json:report-assets.json */ [];
const ALL_ART = Array.isArray(REPORT_ASSETS) ? { fonts: {} } : REPORT_ASSETS; // [] when the file is not inlined (tests without it)
// The logo and cover photo belong to NeutraDC / Telkom. Reports that reach a customer (CUSTOMER_REPORT_MODE=live) use
// them only after corporate communications approved it (CUSTOMER_REPORT_BRANDING=approved); until then the cover is
// neutral (navy shape and text wordmark). Internal test sends keep the reference design.
const LIVE = String($env.CUSTOMER_REPORT_MODE || '').toLowerCase() === 'live';
const BRANDING_APPROVED = String($env.CUSTOMER_REPORT_BRANDING || '').toLowerCase() === 'approved';
const ART = LIVE && !BRANDING_APPROVED ? { fonts: ALL_ART.fonts } : ALL_ART;
const data = $json.report;
const customer = data.customer;
const contract = data.contract || {};
const language = ['id', 'en'].includes(data.language) ? data.language : customer.language;
const intl = language === 'en' ? 'en-US' : 'id-ID';
const ENV_TARGET_PCT = 99.9;      // [L] share of measured time within the contract range (replace with the contract value)
const RESPONSE_TARGET_MIN = 15;   // SOP-SEV-01: CRITICAL response time
const POWER_ATTENTION_PCT = 80;   // load above 80 % of the contracted power calls for a capacity review

const L = {
  id: {
    site: 'NeutraDC Serpong', ops: 'Data Center Operations', confidential: 'Rahasia pelanggan', prototype: 'Prototipe EWS ALP-18, bukan laporan resmi NeutraDC',
    title1: 'Laporan Layanan', title2: 'Pelanggan Bulanan', preparedFor: 'Disiapkan untuk',
    sections: ['Ringkasan layanan', 'Infrastruktur', 'Penyampaian layanan', 'Perbaikan layanan'],
    footer: 'Laporan layanan pelanggan bulanan', simulatedTag: 'Data simulasi',
    photoCredit: 'Foto ilustrasi: Laporan Tahunan Telkom 2025, hal. 129 (Segmen B2B Infra).', version: 'Versi 2.0',
    execTitle: 'Ringkasan eksekutif', execLead: (period) => `Performa layanan pelanggan selama ${period} (WIB).`,
    heroLabel: 'Suhu inlet dalam rentang kontrak',
    heroText: (ok, minutes, range) => (ok ? `Suhu inlet seluruh rak Anda terjaga dalam rentang kontrak ${range} sepanjang periode.` : `Suhu inlet sempat di luar rentang kontrak ${range} selama total ${minutes}. Rincian dan tindak lanjutnya ada di halaman insiden.`),
    target: (value) => `Target: ${value}`,
    tiles: { rh: 'Kelembapan dalam rentang', critical: 'Insiden kritis', sla: 'Indikator SLA terpenuhi', pm: 'Pemeliharaan preventif', power: 'Utilisasi daya kontrak', open: 'Insiden masih ditangani' },
    noP1: 'Tidak ada P1/P2', pmNote: (overdue) => (overdue ? `${overdue} terlambat` : 'Tidak ada yang terlambat'), measured: 'dari indikator yang terukur', reviewNeeded: 'Perlu capacity review', withinContract: 'Dalam batas kontrak', total: (count) => `dari ${count} insiden`,
    profileTitle: 'Profil layanan', profile: { customer: 'Pelanggan / ID', facility: 'Fasilitas / layanan', contract: 'Masa kontrak', rack: 'Rak / daya', sla: 'SLA lingkungan / daya' },
    rackPower: (racks, kw, feed) => `${racks} rak; ${kw} kontrak; feed ${feed}`,
    fictitious: 'Nama pelanggan, kontrak, dan angka daya adalah data contoh [L] untuk demonstrasi; suhu dan kelembapan berasal dari data sensor EWS.',
    slaTitle: 'SLA & kapasitas', slaLead: 'Pencapaian indikator layanan dan penggunaan kapasitas kontrak.',
    slaTable: 'Kinerja service level agreement', cols: { indicator: 'Indikator', target: 'Target', actual: 'Aktual', result: 'Hasil' },
    indicators: { temp: 'Suhu inlet dalam rentang', rh: 'Kelembapan dalam rentang', response: 'Respons insiden', power: 'Ketersediaan daya' },
    met: 'Terpenuhi', notMet: 'Tidak terpenuhi', notMeasured: 'Belum terukur', noIncident: 'Tidak ada insiden', noRecord: 'Belum ada catatan', minutes: 'menit', seeIncidents: 'Lihat halaman insiden',
    responseActual: (minutes) => `maks. ${minutes} menit`, powerNote: 'perlu meter daya per rak (EPMS/PDU)',
    slaFormula: 'Kepatuhan = durasi pembacaan dalam rentang kontrak / total durasi pembacaan × 100 %, dibulatkan ke bawah. Respons = waktu dari deteksi sampai prosedur penanganan dimulai.',
    capacityTitle: 'Utilisasi kapasitas', capacity: { load: 'Beban IT terhadap daya kontrak', contract: 'Daya kontrak terhadap kapasitas rak', racks: 'Rak yang disewa' },
    energy: (kwh, kw) => `Energi IT periode ini (estimasi): ${kwh} kWh dari beban rata-rata ${kw}. Estimasi dari snapshot PDU, bukan dasar penagihan.`,
    capacityAlert: (pct) => `Beban IT ${pct} dari daya kontrak melewati ambang pemantauan ${POWER_ATTENTION_PCT} %.`,
    infraTitle: 'Daya & lingkungan', infraLead: 'Kesiapan infrastruktur pendukung dan parameter lingkungan rak Anda.',
    powerTable: 'Kesiapan infrastruktur daya', powerCols: { equipment: 'Peralatan', observation: 'Observasi', status: 'Status' },
    battery: (ups, blocks) => `Baterai ${ups} (${blocks} blok)`, batteryObs: (min, max, quarter) => `Tegangan blok ${min}-${max} V; laporan ${quarter}`,
    genset: (id) => `Genset ${id}`, gensetObs: (voltage, frequency, starter, date) => `${voltage} V, ${frequency} Hz, starter ${starter} V; uji ${date}`,
    redundancy: 'Redundansi genset', redundancyObs: 'N+1 (2 unit)',
    statusNormal: 'Normal', statusAttention: 'Perhatian, tindak lanjut terjadwal', noInfra: 'Belum ada laporan infrastruktur pada periode ini.',
    envTable: 'Kinerja pendinginan & lingkungan', envRows: { temp: 'Suhu inlet rak', rh: 'Kelembapan relatif', alarms: 'Alarm lingkungan di rak Anda' },
    rangeTitle: 'Rentang suhu inlet', min: 'min', avg: 'rata-rata', max: 'maks',
    envNote: 'Diukur sensor inlet rak (BMS) setiap 5-15 menit. Acuan: ASHRAE TC 9.9. Detail topologi sensitif tidak disertakan.',
    incTitle: 'Insiden', incLead: 'Kejadian pada rak Anda dan kejadian fasilitas bersama, beserta penanganannya.',
    registerTitle: 'Register insiden', incCols: { id: 'ID / tanggal', description: 'Kejadian', impact: 'Dampak / tingkat', status: 'Status' },
    tempEvent: (value) => `Suhu inlet mencapai ${value} °C`, rhEvent: (value) => `Kelembapan mencapai ${value} % RH`, envEvent: 'Kondisi rak di luar batas pantau',
    facilityEvent: (module, asset) => (module === 'battery' ? `Fasilitas: baterai UPS (${asset})` : `Fasilitas: genset ${asset}`),
    impactRack: (rack) => `Rak ${rack}`, impactNone: 'Tidak ada alarm di rak Anda', impactSameDay: 'Lihat insiden rak di hari yang sama',
    resolved: 'Selesai', open: 'Ditangani', noIncidents: 'Tidak ada insiden pada rak Anda dan tidak ada kejadian fasilitas kritis selama periode ini.',
    moreEvents: (count) => `${count} kejadian lebih lama tidak ditampilkan.`,
    highlight: 'Sorotan insiden', timelineEvents: { detected: 'Kondisi terdeteksi oleh sistem pemantauan.', start: 'Prosedur penanganan dimulai.', step: (n) => `Langkah ${n} selesai.`, close: 'Penanganan ditutup; kondisi kembali normal.' },
    noTimeline: 'Catatan penanganan rinci belum tersedia untuk insiden ini.',
    networkTitle: 'Jaringan', networkNote: 'Data jaringan (bandwidth, latensi, downtime cross-connect) belum terhubung ke EWS. Sumber yang direncanakan: NMS.',
    pmTitle: 'Pemeliharaan & dukungan', pmLead: 'Pemeliharaan preventif peralatan yang melayani rak Anda.',
    pmTable: 'Pemeliharaan preventif', pmCols: { equipment: 'Peralatan', last: 'PM terakhir', next: 'PM berikutnya', status: 'Status' },
    pmDone: 'Selesai dalam periode', pmScheduled: 'Sesuai jadwal', pmOverdue: 'Terlambat',
    pmSummary: (done, total, overdue) => `${done} dari ${total} jadwal jatuh tempo selesai dalam periode; ${overdue} terlambat.`,
    supportTitle: 'Dukungan & keamanan fisik',
    supportNote: 'Tiket dukungan (remote hands, akses, technical support) dan log akses fisik belum terhubung ke EWS. Sumber yang direncanakan: sistem ITSM dan access control. Ringkasannya akan tampil di bagian ini setelah integrasi.',
    energyTitle: 'Energi & proyeksi kapasitas', energyLead: 'Tren energi IT, efisiensi, dan kebutuhan daya rak Anda.',
    energyChart: 'Konsumsi energi IT bulanan', mom: (pct) => `${pct} MoM`, firstMonth: 'Belum ada bulan pembanding',
    energyNote: 'Energi = beban IT dari PDU × jam periode (estimasi, bukan dasar penagihan). Bulan bertanda – belum memiliki laporan terkirim.',
    efficiencyTitle: 'Efisiensi energi', pue: 'PUE fasilitas', pueNote: 'Belum terukur (perlu meter energi fasilitas)',
    avgLoad: 'Beban IT rata-rata', avgLoadNote: (kwh, hours) => `${kwh} kWh / ${hours} jam`, headroom: 'Sisa daya kontrak', headroomNote: (pct) => `${pct} dari daya kontrak`,
    outlookTitle: 'Proyeksi beban daya', hallTitle: 'Beban IT per data hall',
    outlookPending: (count) => `Proyeksi tren membutuhkan riwayat beban minimal 3 bulan (tersedia ${count}). Sementara ini ditampilkan beban saat ini per data hall terhadap daya kontrak.`,
    outlookTrend: (pct, month) => `Tren linear ${pct} per bulan dari riwayat laporan; ${month ? `daya kontrak berpotensi terlampaui ${month}` : 'daya kontrak tidak terlampaui dalam 6 bulan ke depan'}. Bukan forecast tervalidasi.`,
    contractLine: (value) => `${value} kontrak`,
    ytdTitle: 'Kinerja tahun berjalan', ytdLabel: 'bulan seluruh SLA terukur terpenuhi',
    ytdNote: 'Dari laporan bulanan yang sudah terkirim dan periode ini. Abu-abu: belum ada laporan; merah: ada indikator yang tidak terpenuhi.',
    actionTitle: 'Rencana tindak lanjut & persetujuan', actionLead: 'Tindak lanjut operasional dan persetujuan laporan.',
    riskTable: 'Risiko & tindakan', riskCols: { risk: 'Risiko / temuan', priority: 'Prioritas', action: 'Tindakan / pemilik' },
    priorities: { high: 'Tinggi', medium: 'Sedang', monitor: 'Pantau' },
    risks: {
      renewal: (date) => [`Kontrak berakhir ${date}`, 'Diskusi perpanjangan / Account Manager'],
      capacity: (pct) => [`Beban IT ${pct} dari daya kontrak`, 'Capacity review / Service Delivery'],
      compliance: (rack) => [`Suhu inlet sempat di luar rentang (${rack})`, 'Review aliran udara rak / Operations'],
      openIncidents: (count) => [`${count} insiden masih ditangani`, 'Penyelesaian dan laporan penutupan / Operations'],
      facility: ['Ketahanan daya bersama (baterai/genset)', 'Pengujian dan penggantian terjadwal / Electrical'],
      none: ['Tidak ada risiko yang memerlukan tindakan', '-'],
    },
    plannedTitle: (month) => `Aktivitas terencana | ${month}`, plannedCols: { plan: 'Rencana', date: 'Tanggal', impact: 'Dampak ke pelanggan' }, noImpact: 'Tidak ada downtime yang diharapkan', noPlanned: 'Tidak ada aktivitas terencana pada bulan berikutnya.',
    approvalTitle: 'Pemeriksaan & persetujuan', prepared: 'Disiapkan oleh', reviewed: 'Diperiksa oleh', approved: 'Disetujui oleh',
    roles: ['DC Operations Engineer', 'Operations Manager', 'Service Delivery Manager'], namePlaceholder: '[Nama / tanggal]',
    draftNote: 'Laporan dibuat otomatis oleh sistem EWS dan diperiksa tim operasi sebelum dikirim. Definisi SLA, pengecualian maintenance, dan service credit mengikuti kontrak yang ditandatangani.',
    subject: (name, month) => `Laporan Layanan Pelanggan Bulanan ${month} - ${name}`,
    dear: 'Yth. Pelanggan,',
    thanks: (name) => `Terima kasih atas kepercayaan ${name} dalam menggunakan layanan Data Center NeutraDC Serpong.`,
    intro: (month) => `Sebagai bagian dari komitmen kami terhadap kualitas layanan, transparansi, dan keandalan operasional, bersama email ini kami menyampaikan <b>Laporan Layanan Pelanggan Bulanan periode ${month}</b>.`,
    summaryLine: 'Berikut ringkasan performa layanan selama periode tersebut:',
    bullets: { temp: 'Suhu inlet dalam rentang kontrak', rh: 'Kelembapan dalam rentang kontrak', critical: 'Insiden kritis pada rak Anda', sla: 'Indikator SLA terpenuhi', pm: 'Pemeliharaan preventif selesai', power: 'Utilisasi daya kontrak' },
    attachment: 'Laporan terlampir mencakup pencapaian SLA, utilisasi kapasitas, kesiapan infrastruktur daya, kondisi lingkungan rak, insiden dan penanganannya, pemeliharaan preventif, serta rencana tindak lanjut untuk periode berikutnya.',
    allMet: 'Seluruh target SLA yang terukur telah terpenuhi selama periode pelaporan.',
    someMissed: (count) => `${count} indikator SLA belum memenuhi target; rincian dan tindak lanjutnya tersedia di laporan terlampir.`,
    questions: 'Apabila terdapat pertanyaan atau diperlukan pembahasan lebih lanjut mengenai laporan ini, silakan menghubungi tim Service Delivery kami dengan membalas email ini.',
    closing: 'Terima kasih atas kepercayaan dan kerja sama yang telah terjalin.', regards: 'Hormat kami,',
    signature: ['Data Center Operations & Service Delivery', 'NeutraDC Serpong', 'PT Telkom Data Ekosistem'],
    confidentialMail: 'Email ini dan lampirannya berisi informasi rahasia yang hanya ditujukan kepada penerima yang dimaksud.',
    simulatedMail: 'Catatan: laporan ini berisi data simulasi uji sistem dan tidak dapat digunakan untuk klaim SLA.',
  },
  en: {
    site: 'NeutraDC Serpong', ops: 'Data Center Operations', confidential: 'Customer confidential', prototype: 'ALP-18 EWS prototype, not an official NeutraDC report',
    title1: 'Monthly Customer', title2: 'Service Report', preparedFor: 'Prepared for',
    sections: ['Service overview', 'Infrastructure', 'Service delivery', 'Service improvement'],
    footer: 'Monthly customer service report', simulatedTag: 'Simulated data',
    photoCredit: 'Illustrative photo: Telkom Annual Report 2025, p. 129 (B2B Infra segment).', version: 'Version 2.0',
    execTitle: 'Executive summary', execLead: (period) => `Customer service performance for ${period} (WIB).`,
    heroLabel: 'Inlet temperature within contract range',
    heroText: (ok, minutes, range) => (ok ? `The inlet temperature of all your racks stayed within the contract range of ${range} throughout the period.` : `The inlet temperature was outside the contract range of ${range} for ${minutes} in total. Details and follow-up are on the incidents page.`),
    target: (value) => `Target: ${value}`,
    tiles: { rh: 'Humidity within range', critical: 'Critical incidents', sla: 'SLA indicators met', pm: 'Preventive maintenance', power: 'Contracted power utilisation', open: 'Incidents being handled' },
    noP1: 'No P1/P2', pmNote: (overdue) => (overdue ? `${overdue} overdue` : 'None overdue'), measured: 'of the measured indicators', reviewNeeded: 'Capacity review needed', withinContract: 'Within contract', total: (count) => `of ${count} incidents`,
    profileTitle: 'Service profile', profile: { customer: 'Customer / ID', facility: 'Facility / service', contract: 'Contract term', rack: 'Racks / power', sla: 'Environment / power SLA' },
    rackPower: (racks, kw, feed) => `${racks} racks; ${kw} contracted; ${feed} feed`,
    fictitious: 'Customer name, contract and power figures are example data [L] for demonstration; temperature and humidity come from EWS sensor data.',
    slaTitle: 'SLA & capacity', slaLead: 'Service indicator performance and use of the contracted capacity.',
    slaTable: 'Service level agreement performance', cols: { indicator: 'Indicator', target: 'Target', actual: 'Actual', result: 'Result' },
    indicators: { temp: 'Inlet temperature within range', rh: 'Humidity within range', response: 'Incident response', power: 'Power availability' },
    met: 'Met', notMet: 'Not met', notMeasured: 'Not measured', noIncident: 'No incidents', noRecord: 'No record yet', minutes: 'min', seeIncidents: 'See incidents page',
    responseActual: (minutes) => `max. ${minutes} min`, powerNote: 'needs per-rack power meters (EPMS/PDU)',
    slaFormula: 'Compliance = duration of readings within the contract range / total duration of readings × 100 %, rounded down. Response = time from detection until the response procedure starts.',
    capacityTitle: 'Capacity utilisation', capacity: { load: 'IT load against contracted power', contract: 'Contracted power against rack capacity', racks: 'Rented racks' },
    energy: (kwh, kw) => `IT energy this period (estimate): ${kwh} kWh at an average load of ${kw}. Estimated from a PDU snapshot, not a billing basis.`,
    capacityAlert: (pct) => `IT load at ${pct} of contracted power exceeds the ${POWER_ATTENTION_PCT} % monitoring threshold.`,
    infraTitle: 'Power & environment', infraLead: 'Readiness of the supporting infrastructure and the environment of your racks.',
    powerTable: 'Power infrastructure readiness', powerCols: { equipment: 'Equipment', observation: 'Observation', status: 'Status' },
    battery: (ups, blocks) => `${ups} battery (${blocks} blocks)`, batteryObs: (min, max, quarter) => `Block voltage ${min}-${max} V; ${quarter} report`,
    genset: (id) => `Generator ${id}`, gensetObs: (voltage, frequency, starter, date) => `${voltage} V, ${frequency} Hz, starter ${starter} V; test ${date}`,
    redundancy: 'Generator redundancy', redundancyObs: 'N+1 (2 units)',
    statusNormal: 'Normal', statusAttention: 'Attention, follow-up scheduled', noInfra: 'No infrastructure report in this period.',
    envTable: 'Cooling & environmental performance', envRows: { temp: 'Rack inlet temperature', rh: 'Relative humidity', alarms: 'Environment alarms on your racks' },
    rangeTitle: 'Inlet temperature range', min: 'min', avg: 'avg', max: 'max',
    envNote: 'Measured by rack inlet sensors (BMS) every 5-15 minutes. Reference: ASHRAE TC 9.9. Sensitive topology details are not included.',
    incTitle: 'Incidents', incLead: 'Events on your racks and on shared facilities, and how they were handled.',
    registerTitle: 'Incident register', incCols: { id: 'ID / date', description: 'Event', impact: 'Impact / level', status: 'Status' },
    tempEvent: (value) => `Inlet temperature reached ${value} °C`, rhEvent: (value) => `Humidity reached ${value} % RH`, envEvent: 'Rack environment outside the monitoring limit',
    facilityEvent: (module, asset) => (module === 'battery' ? `Facility: UPS battery (${asset})` : `Facility: generator ${asset}`),
    impactRack: (rack) => `Rack ${rack}`, impactNone: 'No alarm on your racks', impactSameDay: 'See rack incident on the same day',
    resolved: 'Closed', open: 'Being handled', noIncidents: 'No incidents on your racks and no critical facility events during this period.',
    moreEvents: (count) => `${count} older events are not shown.`,
    highlight: 'Incident highlight', timelineEvents: { detected: 'Condition detected by the monitoring system.', start: 'Response procedure started.', step: (n) => `Step ${n} completed.`, close: 'Response closed; conditions back to normal.' },
    noTimeline: 'A detailed response record is not available for this incident yet.',
    networkTitle: 'Network', networkNote: 'Network data (bandwidth, latency, cross-connect downtime) is not connected to the EWS yet. Planned source: NMS.',
    pmTitle: 'Maintenance & support', pmLead: 'Preventive maintenance of the equipment that serves your racks.',
    pmTable: 'Preventive maintenance', pmCols: { equipment: 'Equipment', last: 'Last PM', next: 'Next PM', status: 'Status' },
    pmDone: 'Done in period', pmScheduled: 'On schedule', pmOverdue: 'Overdue',
    pmSummary: (done, total, overdue) => `${done} of ${total} due schedules done in the period; ${overdue} overdue.`,
    supportTitle: 'Support & physical security',
    supportNote: 'Support tickets (remote hands, access, technical support) and physical access logs are not connected to the EWS yet. Planned sources: the ITSM and access control systems. Their summary will appear here after integration.',
    energyTitle: 'Energy & capacity outlook', energyLead: 'IT energy trend, efficiency and the power needs of your racks.',
    energyChart: 'Monthly IT energy consumption', mom: (pct) => `${pct} MoM`, firstMonth: 'No comparison month yet',
    energyNote: 'Energy = PDU IT load × hours in the period (estimate, not a billing basis). Months marked – have no sent report yet.',
    efficiencyTitle: 'Energy efficiency', pue: 'Facility PUE', pueNote: 'Not measured (needs facility energy meters)',
    avgLoad: 'Average IT load', avgLoadNote: (kwh, hours) => `${kwh} kWh / ${hours} hours`, headroom: 'Contracted power headroom', headroomNote: (pct) => `${pct} of contracted power`,
    outlookTitle: 'Power load outlook', hallTitle: 'IT load per data hall',
    outlookPending: (count) => `A trend projection needs at least 3 months of load history (${count} available). Until then the current load per data hall is shown against contracted power.`,
    outlookTrend: (pct, month) => `Linear trend of ${pct} per month from report history; ${month ? `contracted power may be exceeded in ${month}` : 'contracted power is not exceeded in the next 6 months'}. Not a validated forecast.`,
    contractLine: (value) => `${value} contracted`,
    ytdTitle: 'Year-to-date performance', ytdLabel: 'months with all measured SLAs met',
    ytdNote: 'From monthly reports already sent and this period. Grey: no report yet; red: at least one indicator not met.',
    actionTitle: 'Action plan & approval', actionLead: 'Operational follow-up and report approval.',
    riskTable: 'Risks & actions', riskCols: { risk: 'Risk / finding', priority: 'Priority', action: 'Action / owner' },
    priorities: { high: 'High', medium: 'Medium', monitor: 'Monitor' },
    risks: {
      renewal: (date) => [`Contract ends ${date}`, 'Renewal discussion / Account Manager'],
      capacity: (pct) => [`IT load at ${pct} of contracted power`, 'Capacity review / Service Delivery'],
      compliance: (rack) => [`Inlet temperature briefly out of range (${rack})`, 'Rack airflow review / Operations'],
      openIncidents: (count) => [`${count} incidents still being handled`, 'Resolution and closing report / Operations'],
      facility: ['Shared power resilience (battery/generator)', 'Scheduled testing and replacement / Electrical'],
      none: ['No risks requiring action', '-'],
    },
    plannedTitle: (month) => `Planned activity | ${month}`, plannedCols: { plan: 'Plan', date: 'Date', impact: 'Expected customer impact' }, noImpact: 'No expected downtime', noPlanned: 'No planned activity next month.',
    approvalTitle: 'Review & approval', prepared: 'Prepared by', reviewed: 'Reviewed by', approved: 'Approved by',
    roles: ['DC Operations Engineer', 'Operations Manager', 'Service Delivery Manager'], namePlaceholder: '[Name / date]',
    draftNote: 'This report is generated by the EWS system and reviewed by the operations team before it is sent. SLA definitions, maintenance exclusions and service credits follow the signed contract.',
    subject: (name, month) => `Monthly Customer Service Report ${month} - ${name}`,
    dear: 'Dear Valued Customer,',
    thanks: (name) => `Thank you for the trust ${name} places in the NeutraDC Serpong Data Center services.`,
    intro: (month) => `As part of our commitment to service quality, transparency and operational reliability, please find attached the <b>Monthly Customer Service Report for ${month}</b>.`,
    summaryLine: 'A summary of service performance during the period:',
    bullets: { temp: 'Inlet temperature within contract range', rh: 'Humidity within contract range', critical: 'Critical incidents on your racks', sla: 'SLA indicators met', pm: 'Preventive maintenance completed', power: 'Contracted power utilisation' },
    attachment: 'The attached report covers SLA performance, capacity utilisation, power infrastructure readiness, rack environment, incidents and their handling, preventive maintenance, and the action plan for the next period.',
    allMet: 'All measured SLA targets were met during the reporting period.',
    someMissed: (count) => `${count} SLA indicators did not meet their target; details and follow-up are in the attached report.`,
    questions: 'If you have any questions or would like to discuss this report, please contact our Service Delivery team by replying to this email.',
    closing: 'Thank you for your continued trust and cooperation.', regards: 'Best regards,',
    signature: ['Data Center Operations & Service Delivery', 'NeutraDC Serpong', 'PT Telkom Data Ekosistem'],
    confidentialMail: 'This email and its attachment contain confidential information intended solely for the designated recipient.',
    simulatedMail: 'Note: this report contains simulated system-test data and cannot be used for SLA claims.',
  },
}[language];

// ---------- Formatting
const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const number = (value, digits = 1) => Number(value).toLocaleString(intl, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const floorPercent = (part, whole) => Math.floor((part / whole) * 1000) / 10; // never rounds up to 100 %
const pctText = (value) => (value == null ? '–' : `${number(value, 1)} %`);
const siteDate = (value, options) => new Date(value).toLocaleString(intl, { timeZone: 'Asia/Jakarta', ...options });
const dayText = (value) => siteDate(value, { day: 'numeric', month: 'short', year: 'numeric' });
const dateOnly = (value) => new Date(`${String(value).slice(0, 10)}T00:00:00+07:00`);
const periodStart = new Date(data.period_start);
const periodEnd = new Date(data.period_end);
const periodText = `${dayText(periodStart)} - ${dayText(new Date(periodEnd - 1))}`;
// A calendar month (1st 00:00 WIB to the next 1st) is named by its month; any other period by its dates.
const wibDay = (date) => siteDate(date, { day: 'numeric' });
const isCalendarMonth = wibDay(periodStart) === '1' && wibDay(periodEnd) === '1' && siteDate(periodStart, { hour: 'numeric', hourCycle: 'h23' }).startsWith('0')
  && Math.round((periodEnd - periodStart) / 864e5) >= 28 && Math.round((periodEnd - periodStart) / 864e5) <= 31;
const monthText = isCalendarMonth ? siteDate(new Date(periodEnd - 1), { month: 'long', year: 'numeric' }) : periodText;
const hoursText = (minutes) => (language === 'en'
  ? (minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`)
  : (minutes >= 60 ? `${Math.floor(minutes / 60)} jam ${minutes % 60} menit` : `${minutes} menit`));
const kw = (value) => `${number(value, 0)} kW`;

// ---------- Environment
const racks = data.racks || [];
const totals = racks.reduce((sum, rack) => ({
  samples: sum.samples + Number(rack.samples), tempOk: sum.tempOk + Number(rack.temp_ok), rhOk: sum.rhOk + Number(rack.rh_ok),
  outside: sum.outside + Number(rack.outside_minutes), weightedAvg: sum.weightedAvg + Number(rack.avg_t) * Number(rack.samples),
}), { samples: 0, tempOk: 0, rhOk: 0, outside: 0, weightedAvg: 0 });
const tempPct = totals.samples ? floorPercent(totals.tempOk, totals.samples) : null;
const rhPct = totals.samples ? floorPercent(totals.rhOk, totals.samples) : null;
const extreme = (field, pick) => (racks.length ? racks.reduce((best, rack) => (pick(Number(rack[field]), Number(best[field])) ? rack : best)) : null);
const hottest = extreme('max_t', (a, b) => a > b);
const coolest = extreme('min_t', (a, b) => a < b);
const minRh = racks.length ? Math.min(...racks.map((rack) => Number(rack.min_rh))) : null;
const maxRh = racks.length ? Math.max(...racks.map((rack) => Number(rack.max_rh))) : null;
const avgTemp = totals.samples ? totals.weightedAvg / totals.samples : null;
const outsideMinutes = Math.round(totals.outside);
const tempRange = `${number(customer.sla_temp_min_c, 0)}-${number(customer.sla_temp_max_c, 0)} °C`;
const rhRange = `${number(customer.sla_rh_min_pct, 0)}-${number(customer.sla_rh_max_pct, 0)} % RH`;
const worstRack = racks.filter((rack) => Number(rack.temp_ok) < Number(rack.samples)).sort((a, b) => Number(b.outside_minutes) - Number(a.outside_minutes))[0];

// ---------- Incidents
const incidents = data.incidents || [];
const facilityEvents = data.facility_events || [];
const PRIORITY = { EMERGENCY: 'P1', CRITICAL: 'P2', WARNING: 'P3' };
const criticalCount = incidents.filter((incident) => ['CRITICAL', 'EMERGENCY'].includes(incident.severity)).length;
const openIncidents = incidents.filter((incident) => incident.status === 'open').length;
const responses = incidents.map((incident) => incident.response_minutes).filter((value) => value != null).map(Number);
const incidentDays = new Set(incidents.map((incident) => dayText(incident.created_at)));
const incidentEvent = (incident) => {
  const facts = incident.facts || {};
  if (incident.kind === 'humidity' && facts.humidity_pct != null) return L.rhEvent(number(facts.humidity_pct, 1));
  if (facts.temperature_c != null) return L.tempEvent(number(facts.temperature_c, 1));
  return L.envEvent;
};

// ---------- Power and capacity
const power = data.power || { racks: racks.length, contracted_kw: 0, it_load_kw: 0, capacity_kw: 0, halls: [] };
const rackCount = Number(power.racks || racks.length);
const loadPct = Number(power.contracted_kw) ? (Number(power.it_load_kw) / Number(power.contracted_kw)) * 100 : null;
const contractPct = Number(power.capacity_kw) ? (Number(power.contracted_kw) / Number(power.capacity_kw)) * 100 : null;
const periodHours = (periodEnd - periodStart) / 3600e3;
const energyKwh = Number(power.it_load_kw) * periodHours;
const powerAlert = loadPct != null && loadPct >= POWER_ATTENTION_PCT;

// ---------- Infrastructure readiness (latest service reports before the end of the period)
const infra = data.infrastructure || {};
const batteryReports = infra.battery_reports || [];
const latestQuarter = batteryReports.length ? batteryReports[batteryReports.length - 1].quarter : null;
const latestBlocks = batteryReports.filter((report) => report.quarter === latestQuarter);
const gensetTests = infra.genset_tests || [];
const latestTests = [...new Set(gensetTests.map((test) => test.genset_id))].map((id) => gensetTests.filter((test) => test.genset_id === id).at(-1));
const openFacility = (module, asset) => facilityEvents.some((event) => event.module === module && event.status === 'open' && (!asset || event.asset === asset));
const powerRows = [];
if (latestBlocks.length) {
  const voltages = latestBlocks.map((block) => Number(block.voltage_v));
  powerRows.push([L.battery(latestBlocks[0].ups_id, latestBlocks.length), L.batteryObs(number(Math.min(...voltages), 2), number(Math.max(...voltages), 2), latestQuarter), openFacility('battery') ? 'attention' : 'normal']);
}
for (const test of latestTests) {
  const voltage = (Number(test.voltage_l1n) + Number(test.voltage_l2n) + Number(test.voltage_l3n)) / 3;
  powerRows.push([L.genset(test.genset_id), L.gensetObs(number(voltage, 0), number(test.frequency_hz, 1), number(test.starter_voltage_v, 1), dayText(dateOnly(test.test_date))), openFacility('genset', test.genset_id) ? 'attention' : 'normal']);
}
if (latestTests.length > 1) powerRows.push([L.redundancy, L.redundancyObs, latestTests.some((test) => openFacility('genset', test.genset_id)) ? 'attention' : 'normal']);

// ---------- Preventive maintenance (asset register, SOP-AST-01): equipment that serves this customer's racks
const models = ASSET_REGISTER.models || {};
const assets = ASSET_REGISTER.assets || [];
const halls = power.halls || [];
const addMonths = (date, months) => { const result = new Date(date); result.setUTCMonth(result.getUTCMonth() + months); return result; };
const servingAssets = [
  ...assets.filter((asset) => (asset.serves || []).some((hall) => halls.includes(hall))),
  ...assets.filter((asset) => ['UPS-03', 'GEN-01', 'GEN-02'].includes(asset.tag)),
  ...assets.filter((asset) => asset.tag_pattern),
];
const maintenance = servingAssets.map((asset) => {
  const interval = models[asset.model]?.maintenance?.interval_months;
  const last = asset.last_pm ? dateOnly(asset.last_pm) : null;
  const next = last && interval ? addMonths(last, interval) : null;
  const status = last && last >= periodStart && last < periodEnd ? 'done' : next && next < periodEnd ? 'overdue' : 'scheduled';
  const name = asset.tag || (language === 'en' ? asset.name_en : asset.name);
  return { name, category: language === 'en' ? models[asset.model]?.category_en : models[asset.model]?.category, last, next, status };
});
const pmDone = maintenance.filter((item) => item.status === 'done').length;
const pmOverdue = maintenance.filter((item) => item.status === 'overdue').length;
const pmDue = pmDone + pmOverdue;
const nextMonthStart = periodEnd;
const nextMonthEnd = addMonths(periodEnd, 1);
const planned = maintenance.filter((item) => item.next && item.next >= nextMonthStart && item.next < nextMonthEnd);

// ---------- SLA indicators (only measured ones count towards "met")
const sla = [
  { name: L.indicators.temp, target: `≥ ${number(ENV_TARGET_PCT, 1)} %`, actual: pctText(tempPct), result: tempPct == null ? 'none' : tempPct >= ENV_TARGET_PCT ? 'met' : 'missed' },
  { name: L.indicators.rh, target: `≥ ${number(ENV_TARGET_PCT, 1)} %`, actual: pctText(rhPct), result: rhPct == null ? 'none' : rhPct >= ENV_TARGET_PCT ? 'met' : 'missed' },
  incidents.length
    ? { name: L.indicators.response, target: `≤ ${RESPONSE_TARGET_MIN} ${L.minutes}`, actual: responses.length ? L.responseActual(Math.max(...responses)) : L.noRecord, result: responses.length ? (Math.max(...responses) <= RESPONSE_TARGET_MIN ? 'met' : 'missed') : 'none' }
    : { name: L.indicators.response, target: `≤ ${RESPONSE_TARGET_MIN} ${L.minutes}`, actual: L.noIncident, result: 'met' },
  { name: L.indicators.power, target: `${number(customer.sla_power_availability_pct, 3)} %`, actual: `${L.notMeasured} (${L.powerNote})`, result: 'none' },
];
const measured = sla.filter((item) => item.result !== 'none');
const slaMet = measured.filter((item) => item.result === 'met').length;
const RESULT_TEXT = { met: L.met, missed: L.notMet, none: L.notMeasured };

// ---------- Risks and actions
const risks = [];
const daysLeft = contract.end ? Math.round((dateOnly(contract.end) - periodEnd) / 864e5) : null;
if (daysLeft != null && daysLeft >= 0 && daysLeft <= 90) risks.push(['high', ...L.risks.renewal(dayText(dateOnly(contract.end)))]);
if (openIncidents) risks.push(['high', ...L.risks.openIncidents(openIncidents)]);
if (powerAlert) risks.push(['medium', ...L.risks.capacity(`${number(loadPct, 0)} %`)]);
if (worstRack) risks.push(['medium', ...L.risks.compliance(worstRack.rack_id)]);
if (facilityEvents.some((event) => event.status === 'open')) risks.push(['monitor', ...L.risks.facility]);
if (!risks.length) risks.push(['monitor', ...L.risks.none]);

// ---------- Summary for the dashboard
const summary = {
  rack_count: racks.length, samples: totals.samples, temp_compliance_pct: tempPct, rh_compliance_pct: rhPct,
  max_temp_c: hottest ? Number(hottest.max_t) : null, max_temp_rack: hottest ? hottest.rack_id : null, outside_minutes: outsideMinutes,
  incident_count: incidents.length, open_incident_count: openIncidents, critical_incident_count: criticalCount,
  sla_met: slaMet, sla_measured: measured.length, pm_done: pmDone, pm_due: pmDue, pm_overdue: pmOverdue,
  power_utilisation_pct: loadPct == null ? null : Math.round(loadPct), facility_event_count: facilityEvents.length,
  energy_kwh: Math.round(energyKwh), it_load_kw: Number(power.it_load_kw), contracted_kw: Number(power.contracted_kw), // monthly history for later reports
  simulated: Boolean(data.simulated),
};

// =====================================================================================================================
// Report document: A4 pages with print CSS (rendered by Gotenberg/Chromium); on screen the pages show as sheets
// =====================================================================================================================
// Palette, type sizes and geometry follow the design reference (measured from its PDF, in pt on a 595 × 842 pt page).
const NAVY = '#18365a';
const RED = '#e63329';
const TEAL = '#008d96';
const BLUE = '#127ba5';
const MUTED = '#657480';
const INK = '#2b3744';
const PAGE_COUNT = 8;
const fontFace = (weight, key) => (ART.fonts && ART.fonts[key] ? `@font-face { font-family: "Lato"; font-weight: ${weight}; font-style: normal; src: url("${ART.fonts[key]}") format("woff2"); }` : '');
const css = `
${fontFace(400, 'lato_400')}
${fontFace(700, 'lato_700')}
${fontFace(900, 'lato_900')}
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Lato", "Noto Sans", "Segoe UI", Arial, sans-serif; color: ${NAVY}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media screen { body { background: #d9dde1; padding: 16px 0; } .page { margin: 0 auto 16px; box-shadow: 0 2px 10px rgb(0 0 0 / .15); } }
.page { width: 595.28pt; height: 841.89pt; padding: 0 52pt; position: relative; overflow: hidden; background: #fff; page-break-after: always; break-after: page; }
.page:last-child { page-break-after: auto; break-after: auto; }
.tabs { display: flex; margin: 0 -52pt 19pt; height: 49pt; background: #f1f2f2; }
.tabs span { flex: 1; display: flex; align-items: center; justify-content: center; gap: 5pt; font-size: 8pt; font-weight: 700; color: ${MUTED}; }
.tabs span.on { background: #fce0d5; color: ${RED}; border-radius: 0 0 10pt 10pt; justify-content: flex-start; padding-left: 13pt; }
.tabs b { color: #fff; font-size: 23pt; font-weight: 900; line-height: 1; }
.eyebrow { font-size: 8pt; font-weight: 700; letter-spacing: .03em; text-transform: uppercase; color: ${MUTED}; }
h1 { font-size: 27pt; font-weight: 900; line-height: 1.12; margin: 6pt 0 5pt; }
.lead { font-size: 10pt; color: ${MUTED}; margin: 0 0 16pt; }
h2 { font-size: 14pt; font-weight: 700; color: ${TEAL}; margin: 18pt 0 8pt; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; color: ${INK}; }
th { background: ${NAVY}; color: #fff; text-align: left; padding: 9pt 8pt; font-weight: 700; }
th.accent { background: ${RED}; }
td { padding: 7.5pt 8pt; vertical-align: top; border-top: .8pt solid #fff; line-height: 1.35; }
tr:nth-child(odd) td { background: #ecf2f6; } tr:nth-child(even) td { background: #f8fafb; }
tr:nth-child(odd) td.accent { background: #fdece5; } tr:nth-child(even) td.accent { background: #fff5ef; }
td.label { font-weight: 700; color: ${NAVY}; }
.sub { display: block; font-weight: 400; color: ${MUTED}; font-size: 8pt; }
.st.bad { color: ${RED}; font-weight: 700; } .st.warn { color: #a35a00; font-weight: 700; } .st.none { color: ${MUTED}; }
.note { font-size: 8pt; color: ${MUTED}; margin: 7pt 0 0; line-height: 1.5; }
.footer { position: absolute; left: 52pt; right: 52pt; top: 785pt; border-top: .6pt solid #d7dee3; padding-top: 8pt; display: flex; justify-content: space-between; align-items: center; font-size: 7pt; font-weight: 700; color: ${MUTED}; text-transform: uppercase; letter-spacing: .02em; }
.footer .num { background: #edf2f5; border-radius: 9pt; padding: 5pt 10pt; color: ${NAVY}; }
.hero { display: flex; align-items: center; background: ${NAVY}; color: #fff; border-radius: 12pt; padding: 20pt 22pt; min-height: 124pt; }
.hero .label { font-size: 9pt; font-weight: 700; text-transform: uppercase; max-width: 175pt; }
.hero .value { font-size: 52pt; font-weight: 900; line-height: 1; margin-top: 4pt; white-space: nowrap; }
.hero .left { width: 197pt; flex: none; }
.hero .text { border-left: 1pt solid #54738f; padding-left: 22pt; font-size: 11pt; line-height: 1.36; }
.hero .text small { display: block; margin-top: 10pt; font-size: 8pt; font-weight: 700; color: #c6e3f1; }
.tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0 18pt; margin-top: 8pt; }
.tile { padding: 12pt 0 10pt; border-bottom: .6pt solid #d7dee3; }
.tile .v { font-size: 30pt; font-weight: 900; color: ${BLUE}; line-height: 1.15; white-space: nowrap; }
.tile .v.alert { color: ${RED}; }
.tile .k { font-size: 10pt; font-weight: 700; margin-top: 6pt; }
.tile .n { font-size: 8.5pt; color: ${MUTED}; margin-top: 2pt; }
.tiles.flat .tile { border-bottom: 0; }
.bars .row { margin: 0 0 13pt; }
.bars .head { display: flex; justify-content: space-between; font-size: 10pt; font-weight: 700; margin-bottom: 5pt; }
.bars .track { height: 9pt; background: #edf2f5; border-radius: 5pt; overflow: hidden; }
.bars .fill { height: 100%; background: ${BLUE}; border-radius: 5pt; }
.bars .fill.alert { background: ${RED}; }
.range { position: relative; height: 54pt; margin: 6pt 6pt 0; }
.range .track { position: absolute; top: 8pt; left: 0; right: 0; height: 11pt; background: #edf2f5; border-radius: 6pt; }
.range .fill { position: absolute; top: 8pt; height: 11pt; background: ${BLUE}; border-radius: 6pt; min-width: 6pt; }
.range .avg { position: absolute; top: 2pt; width: 2pt; height: 23pt; background: ${RED}; }
.range .tick { position: absolute; top: 28pt; font-size: 8pt; color: ${MUTED}; transform: translateX(-50%); white-space: nowrap; }
.timeline { margin: 6pt 0 0; padding: 0; list-style: none; font-size: 9pt; color: ${INK}; }
.timeline li { display: grid; grid-template-columns: 82pt 18pt 1fr; align-items: center; height: 21pt; position: relative; }
.timeline li:not(:last-child)::after { content: ""; position: absolute; left: 86.5pt; top: 12pt; height: 21pt; width: 2pt; background: ${BLUE}; }
.timeline .t { font-weight: 700; color: ${NAVY}; }
.timeline .dot { width: 7pt; height: 7pt; border-radius: 50%; background: ${BLUE}; }
.timeline li:first-child .dot { background: ${RED}; }
.callout { background: #dcedf4; border-radius: 10pt; padding: 12pt 14pt; margin-top: 16pt; font-size: 8pt; color: ${MUTED}; line-height: 1.5; }
.callout b { display: block; font-size: 13pt; font-weight: 900; color: ${NAVY}; margin-bottom: 3pt; }
.pending { border: 1pt dashed #b8c4cf; border-radius: 8pt; padding: 11pt 13pt; font-size: 9pt; color: ${MUTED}; line-height: 1.5; margin: 0; }
.sign { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18pt; margin-top: 4pt; font-size: 8pt; }
.sign .label { color: ${MUTED}; font-weight: 700; }
.sign .role { font-weight: 700; font-size: 10pt; margin: 8pt 0 30pt; }
.sign .line { border-top: .8pt solid #9aa6b2; padding-top: 5pt; color: ${MUTED}; }
.big { display: flex; justify-content: space-between; align-items: flex-end; }
.big .value { font-size: 43pt; font-weight: 900; line-height: 1; } .big .value small { font-size: 16pt; font-weight: 700; color: ${MUTED}; margin-left: 8pt; }
.big .delta { text-align: right; font-size: 18pt; font-weight: 900; color: ${RED}; } .big .delta.flat { color: ${MUTED}; font-size: 11pt; font-weight: 700; }
.big .delta small { display: block; font-size: 9pt; font-weight: 400; color: ${MUTED}; margin-top: 3pt; }
.chart { background: ${NAVY}; border-radius: 12pt; margin-top: 14pt; padding: 8pt 10pt 4pt; }
.chart svg, .outlook svg { display: block; width: 100%; }
.ytd .count { display: flex; align-items: baseline; gap: 14pt; } .ytd .count b { font-size: 28pt; font-weight: 900; } .ytd .count span { font-size: 10pt; font-weight: 700; color: ${MUTED}; }
.months { display: grid; grid-template-columns: repeat(12, 1fr); gap: 3pt; margin-top: 10pt; text-align: center; font-size: 7.5pt; color: ${MUTED}; }
.months i { display: block; height: 13pt; border-radius: 2.5pt; margin-top: 4pt; background: #edf2f5; }
.months i.met { background: ${BLUE}; } .months i.missed { background: ${RED}; }
/* Cover: the photo, arcs and top bar are one SVG on the page; text sits on top at the reference positions. */
.cover { background: #ebebeb; padding: 0; }
.cover > svg { position: absolute; inset: 0; width: 595.28pt; height: 841.89pt; }
.cover .abs { position: absolute; }
.cover .logo { left: 52pt; top: 30pt; width: 151pt; height: 61pt; object-fit: contain; }
.cover .wordmark { left: 52pt; top: 44pt; font-size: 24pt; font-weight: 900; } .cover .wordmark span { color: ${RED}; }
.cover .place { left: 52pt; top: 102pt; font-size: 9pt; }
.cover .conf { right: 52pt; top: 49pt; text-align: right; font-size: 8pt; font-weight: 700; text-transform: uppercase; color: ${MUTED}; line-height: 1.75; } .cover .conf .red { color: ${RED}; }
.cover .credit { left: 52pt; top: 565pt; font-size: 8pt; color: ${MUTED}; }
.cover h1 { position: absolute; left: 52pt; right: 52pt; top: 592pt; margin: 0; font-size: 36pt; line-height: 1.2; }
.cover h1 span { display: block; color: ${RED}; font-size: 42pt; line-height: 1.1; }
.cover .rule { left: 52pt; right: 52pt; top: 704pt; border-top: 1pt solid #c5d0d8; }
.cover .month { left: 52pt; top: 718pt; font-size: 20pt; font-weight: 700; line-height: 1.2; } .cover .month b { display: block; font-size: 38pt; font-weight: 900; line-height: 1.05; }
.cover .month.range-text { font-size: 15pt; max-width: 230pt; }
.cover .for { right: 52pt; top: 722pt; text-align: right; } .cover .for .name { font-size: 18pt; font-weight: 900; margin: 5pt 0 9pt; } .cover .for small { font-size: 8pt; color: ${MUTED}; }
.cover .version { left: 52pt; top: 812pt; font-size: 8pt; color: ${MUTED}; }
`;

const tabs = (active) => `<div class="tabs">${L.sections.map((name, index) => `<span class="${index === active ? 'on' : ''}">${index === active ? `<b>0${index + 1}</b>` : ''}${escapeHtml(name)}</span>`).join('')}</div>`;
const footer = (pageNo) => `<div class="footer"><span>${escapeHtml(L.footer)}${data.simulated ? ` • ${escapeHtml(L.simulatedTag)}` : ''}</span><span class="num">0${pageNo} / 0${PAGE_COUNT}</span></div>`;
const page = (pageNo, section, title, lead, body) => `<section class="page">${tabs(section)}
<div class="eyebrow">${escapeHtml(L.site)} / ${escapeHtml(monthText)}</div><h1>${escapeHtml(title)}</h1><p class="lead">${escapeHtml(lead)}</p>
${body}${footer(pageNo)}</section>`;
// Status words are plain text like the reference; problems are red, "pay attention" amber, unmeasured grey.
const STATUS_TONE = { missed: 'bad', attention: 'bad', overdue: 'bad', open: 'bad', high: 'bad', medium: 'warn', none: 'none', monitor: 'none' };
const badge = (kind, text) => `<span class="st ${STATUS_TONE[kind] || ''}">${escapeHtml(text)}</span>`;
/** Table with escaped headers; cells are trusted HTML built here. accentColumn tints one column like the reference. */
const table = (headers, rows, accentColumn = -1) => `<table>${headers ? `<tr>${headers.map((header, index) => `<th class="${index === accentColumn ? 'accent' : ''}">${escapeHtml(header)}</th>`).join('')}</tr>` : ''}
${rows.map((row) => `<tr>${row.map((cell, index) => `<td class="${index === 0 ? 'label' : ''} ${index === accentColumn ? 'accent' : ''}">${cell}</td>`).join('')}</tr>`).join('')}</table>`;
const bar = (label, value, pct, alert) => `<div class="row"><div class="head"><span>${escapeHtml(label)}</span><span>${escapeHtml(value)}</span></div><div class="track"><div class="fill ${alert ? 'alert' : ''}" style="width:${Math.min(100, Math.max(0, pct || 0))}%"></div></div></div>`;

// Monthly history: one entry per calendar month (WIB) of a sent report; the latest send wins.
const monthKey = (date) => siteDate(date, { year: 'numeric', month: '2-digit' }).split(/\D+/).filter(Boolean).sort((a, b) => b.length - a.length).join('-');
const history = new Map();
for (const item of data.history || []) history.set(monthKey(new Date(new Date(item.period_end) - 1)), item.summary || {});
const currentKey = monthKey(new Date(periodEnd - 1));
history.set(currentKey, summary);
const shortMonth = (date) => siteDate(date, { month: 'short' }).replace('.', '');
const monthsBack = (count) => Array.from({ length: count }, (_, index) => {
  const date = new Date(periodEnd - 1);
  date.setUTCDate(15);
  date.setUTCMonth(date.getUTCMonth() - (count - 1 - index));
  return { date, key: monthKey(date) };
});

// Page 1: cover (geometry of the reference: photo clipped by a half-ellipse, red and grey arcs on the right).
const [monthName, ...yearParts] = isCalendarMonth ? monthText.split(' ') : [periodText, ''];
const photo = ART.cover_photo
  ? `<defs><clipPath id="photo-clip"><path d="M0 145 L335 145 C475 145 565 260 565 355 C565 485 460 555 310 555 L0 555 Z"/></clipPath></defs>
<image href="${ART.cover_photo}" x="0" y="145" width="609.7" height="410" preserveAspectRatio="xMidYMid slice" clip-path="url(#photo-clip)"/>`
  : `<path d="M0 145 L335 145 C475 145 565 260 565 355 C565 485 460 555 310 555 L0 555 Z" fill="${NAVY}"/>`;
const cover = `<section class="page cover">
<svg viewBox="0 0 595.28 841.89" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="0" y="0" width="595.28" height="8" fill="${RED}"/>${photo}
<path d="M543.19 518.35 C572.72 486.77 591.40 425.47 591.99 358.23 C592.57 290.99 574.96 228.41 546 194.79" fill="none" stroke="${RED}" stroke-width="28"/>
<path d="M540.50 548.25 C584.17 517.54 613 440.70 613 355 C613 269.30 584.17 192.46 540.50 161.75" fill="none" stroke="#d8e2e8" stroke-width="1.5"/></svg>
${ART.logo ? `<img class="abs logo" src="${ART.logo}" alt="NeutraDC">` : '<div class="abs wordmark">Neutra<span>DC</span></div>'}
<div class="abs eyebrow place">${escapeHtml(L.site.replace('NeutraDC ', ''))} / ${escapeHtml(L.ops)}</div>
<div class="abs conf">${escapeHtml(L.confidential)}${data.simulated ? `<br><span class="red">${escapeHtml(L.simulatedTag)}</span>` : ''}</div>
${ART.cover_photo ? `<div class="abs credit">${escapeHtml(L.photoCredit)}</div>` : ''}
<h1>${escapeHtml(L.title1)}<span>${escapeHtml(L.title2)}</span></h1>
<div class="abs rule"></div>
<div class="abs month ${isCalendarMonth ? '' : 'range-text'}">${escapeHtml(monthName)}<b>${escapeHtml(yearParts.join(' '))}</b></div>
<div class="abs for"><div class="eyebrow" style="font-size:9pt">${escapeHtml(L.preparedFor)}</div><div class="name">${escapeHtml(customer.name)}</div><small>${escapeHtml(contract.service || '')}  |  ${escapeHtml(contract.number || customer.id)}</small></div>
<div class="abs version">${escapeHtml(L.version)}  •  ${escapeHtml(L.prototype)}</div></section>`;

// Page 2: executive summary
const tempOk = tempPct != null && tempPct >= 100;
const tiles = [
  [pctText(rhPct), L.tiles.rh, L.target(`≥ ${number(ENV_TARGET_PCT, 1)} %`), rhPct != null && rhPct < ENV_TARGET_PCT],
  [String(criticalCount), L.tiles.critical, criticalCount ? `P1/P2` : L.noP1, criticalCount > 0],
  [`${slaMet}/${measured.length}`, L.tiles.sla, L.measured, slaMet < measured.length],
  [`${pmDone}/${pmDue}`, L.tiles.pm, L.pmNote(pmOverdue), pmOverdue > 0],
  [loadPct == null ? '–' : `${number(loadPct, 0)} %`, L.tiles.power, powerAlert ? L.reviewNeeded : L.withinContract, powerAlert],
  [String(openIncidents), L.tiles.open, L.total(incidents.length), openIncidents > 0],
];
const tileHtml = (items, extraClass = '') => `<div class="tiles ${extraClass}">${items.map(([value, key, note, alert]) => `<div class="tile"><div class="v ${alert ? 'alert' : ''}">${escapeHtml(value)}</div><div class="k">${escapeHtml(key)}</div><div class="n">${escapeHtml(note)}</div></div>`).join('')}</div>`;
const exec = page(2, 0, L.execTitle, L.execLead(periodText), `
<div class="hero"><div class="left"><div class="label">${escapeHtml(L.heroLabel)}</div><div class="value">${escapeHtml(pctText(tempPct))}</div></div>
<div class="text">${escapeHtml(L.heroText(tempOk, hoursText(outsideMinutes), tempRange))}<small>${escapeHtml(L.target(`≥ ${number(ENV_TARGET_PCT, 1)} %`))}</small></div></div>
${tileHtml(tiles)}
<h2>${escapeHtml(L.profileTitle)}</h2>
${table(['Parameter', language === 'en' ? 'Contracted service / detail' : 'Layanan kontrak / detail'], [
  [escapeHtml(L.profile.customer), `${escapeHtml(customer.name)} / ${escapeHtml(customer.id)}`],
  [escapeHtml(L.profile.facility), `${escapeHtml(L.site)} / ${escapeHtml(contract.service || '-')}`],
  [escapeHtml(L.profile.contract), contract.start ? `${escapeHtml(dayText(dateOnly(contract.start)))} - ${escapeHtml(dayText(dateOnly(contract.end)))}` : '-'],
  [escapeHtml(L.profile.rack), escapeHtml(L.rackPower(rackCount, kw(power.contracted_kw), contract.power_feed || 'A+B'))],
  [escapeHtml(L.profile.sla), `${escapeHtml(tempRange)}, ${escapeHtml(rhRange)} / ${escapeHtml(number(customer.sla_power_availability_pct, 3))} %`],
])}
<p class="note">${escapeHtml(L.fictitious)}</p>`);

// Page 3: SLA and capacity
const slaPage = page(3, 0, L.slaTitle, L.slaLead, `
<h2>${escapeHtml(L.slaTable)}</h2>
${table([L.cols.indicator, L.cols.target, L.cols.actual, L.cols.result], sla.map((item) => [escapeHtml(item.name), `<span style="white-space:nowrap">${escapeHtml(item.target)}</span>`, escapeHtml(item.actual), badge(item.result, RESULT_TEXT[item.result])]), 2)}
<p class="note">${escapeHtml(L.slaFormula)}</p>
<h2>${escapeHtml(L.capacityTitle)}</h2><div class="bars">
${bar(L.capacity.load, `${kw(power.it_load_kw)} / ${kw(power.contracted_kw)} • ${loadPct == null ? '–' : `${number(loadPct, 0)} %`}`, loadPct, powerAlert)}
${bar(L.capacity.contract, `${kw(power.contracted_kw)} / ${kw(power.capacity_kw)} • ${contractPct == null ? '–' : `${number(contractPct, 0)} %`}`, contractPct, false)}
${bar(L.capacity.racks, `${rackCount} • ${halls.join(', ')}`, 100, false)}
</div>
<p class="note">${escapeHtml(L.energy(number(energyKwh, 0), kw(power.it_load_kw)))}${powerAlert ? ` ${escapeHtml(L.capacityAlert(`${number(loadPct, 0)} %`))}` : ''}</p>`);

// Page 4: power and environment
const scaleMin = Math.min(Number(customer.sla_temp_min_c), coolest ? Number(coolest.min_t) : Infinity);
const scaleMax = Math.max(Number(customer.sla_temp_max_c), hottest ? Number(hottest.max_t) : -Infinity);
const position = (value) => ((value - scaleMin) / (scaleMax - scaleMin || 1)) * 100;
const environmentRows = [
  [escapeHtml(L.envRows.temp), escapeHtml(tempRange), coolest ? `${escapeHtml(number(coolest.min_t))}-${escapeHtml(number(hottest.max_t))} °C` : '–', badge(sla[0].result, RESULT_TEXT[sla[0].result])],
  [escapeHtml(L.envRows.rh), escapeHtml(rhRange), minRh != null ? `${escapeHtml(number(minRh, 0))}-${escapeHtml(number(maxRh, 0))} %` : '–', badge(sla[1].result, RESULT_TEXT[sla[1].result])],
  [escapeHtml(L.envRows.alarms), '0', String(incidents.length), badge(incidents.length ? 'medium' : 'met', incidents.length ? L.seeIncidents : L.met)],
];
const infraPage = page(4, 1, L.infraTitle, L.infraLead, `
<h2>${escapeHtml(L.powerTable)}</h2>
${powerRows.length ? table([L.powerCols.equipment, L.powerCols.observation, L.powerCols.status], powerRows.map(([name, observation, status]) => [escapeHtml(name), escapeHtml(observation), badge(status, status === 'normal' ? L.statusNormal : L.statusAttention)]), 1) : `<p class="pending">${escapeHtml(L.noInfra)}</p>`}
<h2>${escapeHtml(L.envTable)}</h2>
${table([L.cols.indicator, L.cols.target, L.cols.actual, L.cols.result], environmentRows, 2)}
${coolest ? `<h2 style="color:${NAVY};font-size:10pt">${escapeHtml(L.rangeTitle)}  /  °C</h2>
<div class="range"><div class="track"></div><div class="fill" style="left:${position(Number(coolest.min_t))}%;width:${position(Number(hottest.max_t)) - position(Number(coolest.min_t))}%"></div>
<div class="avg" style="left:${position(avgTemp)}%"></div>
${position(Number(coolest.min_t)) > 14 ? `<span class="tick" style="left:0;transform:none">${escapeHtml(number(scaleMin, 0))}</span>` : ''}
<span class="tick" style="left:${position(Number(coolest.min_t))}%">${escapeHtml(number(coolest.min_t))} ${escapeHtml(L.min)}</span>
<span class="tick" style="left:${position(avgTemp)}%;top:40pt">${escapeHtml(number(avgTemp))} ${escapeHtml(L.avg)}</span>
<span class="tick" style="left:${Math.min(position(Number(hottest.max_t)), 92)}%">${escapeHtml(number(hottest.max_t))} ${escapeHtml(L.max)}</span>
${position(Number(hottest.max_t)) < 86 ? `<span class="tick" style="right:0;left:auto;transform:none">${escapeHtml(number(scaleMax, 0))}</span>` : ''}</div>` : ''}
<p class="note">${escapeHtml(L.envNote)}</p>`);

// Page 5: incidents. Facility events are grouped per system (UPS battery, each generator): a customer needs to know
// that shared infrastructure had events and whether they are closed, not every internal alarm. 6 rows fit the page.
const MAX_EVENTS = 6;
const facilityGroups = [...facilityEvents.reduce((groups, event) => {
  const key = event.module === 'battery' ? `battery|${String(event.asset).replace(/-S\d+-B\d+$/, '')}` : `genset|${event.asset}`;
  const group = groups.get(key) || { module: event.module, asset: key.split('|')[1], events: [] };
  group.events.push(event);
  return groups.set(key, group);
}, new Map()).values()].map((group) => {
  const first = group.events[0];
  const last = group.events.at(-1);
  const worst = group.events.reduce((top, event) => (PRIORITY[event.severity] < PRIORITY[top.severity] ? event : top));
  const open = group.events.some((event) => event.status === 'open');
  const span = dayText(first.created_at) === dayText(last.created_at) ? siteDate(first.created_at, { day: 'numeric', month: 'short' })
    : `${siteDate(first.created_at, { day: 'numeric', month: 'short' })}-${siteDate(last.created_at, { day: 'numeric', month: 'short' })}`;
  const sameDay = group.events.some((event) => incidentDays.has(dayText(event.created_at)));
  return { at: last.created_at, cells: [`FAC / ${escapeHtml(span)}`, `${escapeHtml(L.facilityEvent(group.module, group.asset))}${group.events.length > 1 ? ` <span style="color:${MUTED}">(${group.events.length}×)</span>` : ''}`, `${escapeHtml(sameDay ? L.impactSameDay : L.impactNone)} / ${PRIORITY[worst.severity]}`, badge(open ? 'open' : 'resolved', open ? L.open : L.resolved)] };
});
const events = [
  ...incidents.map((incident) => ({ at: incident.created_at, cells: [`INC-${incident.id} / ${escapeHtml(siteDate(incident.created_at, { day: 'numeric', month: 'short' }))}`, escapeHtml(incidentEvent(incident)), `${escapeHtml(L.impactRack(incident.rack_id))} / ${PRIORITY[incident.severity]}`, badge(incident.status, incident.status === 'resolved' ? L.resolved : L.open)] })),
  ...facilityGroups,
].sort((a, b) => new Date(b.at) - new Date(a.at));
const SEVERITY_RANK = { EMERGENCY: 3, CRITICAL: 2, WARNING: 1 };
const highlight = [...incidents].sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || new Date(b.created_at) - new Date(a.created_at))[0];
const clock = (value) => siteDate(value, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const timeline = highlight ? [
  [clock(highlight.created_at), L.timelineEvents.detected],
  ...(highlight.timeline || []).map((entry) => [clock(entry.recorded_at), entry.event === 'step' ? L.timelineEvents.step(entry.step_no) : L.timelineEvents[entry.event]]),
] : [];
const incidentPage = page(5, 2, L.incTitle, L.incLead, `
<h2>${escapeHtml(L.registerTitle)}</h2>
${events.length ? table([L.incCols.id, L.incCols.description, L.incCols.impact, L.incCols.status], events.slice(0, MAX_EVENTS).map((event) => event.cells)) : `<p class="pending">${escapeHtml(L.noIncidents)}</p>`}
${events.length > MAX_EVENTS ? `<p class="note">${escapeHtml(L.moreEvents(events.length - MAX_EVENTS))}</p>` : ''}
${highlight ? `<h2>${escapeHtml(L.highlight)}  |  INC-${highlight.id}</h2>
<div class="eyebrow" style="color:${NAVY}">${escapeHtml(dayText(highlight.created_at))}  •  ${escapeHtml(incidentEvent(highlight))}  •  ${escapeHtml(highlight.rack_id)}</div>
<ul class="timeline">${timeline.slice(0, 6).map(([time, text]) => `<li><span class="t">${escapeHtml(time)}</span><span class="dot"></span><span>${escapeHtml(text)}</span></li>`).join('')}</ul>
${timeline.length < 2 ? `<p class="note">${escapeHtml(L.noTimeline)}</p>` : ''}` : ''}
<div class="callout"><b>${escapeHtml(L.networkTitle)}</b>${escapeHtml(L.networkNote)}</div>`);

// Page 6: maintenance and support
const PM_TEXT = { done: L.pmDone, scheduled: L.pmScheduled, overdue: L.pmOverdue };
const pmPage = page(6, 2, L.pmTitle, L.pmLead, `
<h2>${escapeHtml(L.pmTable)}</h2>
${table([L.pmCols.equipment, L.pmCols.last, L.pmCols.next, L.pmCols.status], maintenance.map((item) => [`${escapeHtml(item.name)}<span class="sub">${escapeHtml(item.category || '')}</span>`, item.last ? escapeHtml(dayText(item.last)) : '–', item.next ? escapeHtml(dayText(item.next)) : '–', badge(item.status, PM_TEXT[item.status])]))}
<p class="note">${escapeHtml(L.pmSummary(pmDone, pmDue, pmOverdue))}</p>
<h2>${escapeHtml(L.supportTitle)}</h2><p class="pending">${escapeHtml(L.supportNote)}</p>`);

// Page 7: energy and capacity outlook. Months come from sent reports only; a month without one shows "–", never a guess.
const energyMonths = monthsBack(6).map((month) => ({ ...month, kwh: history.get(month.key)?.energy_kwh ?? null }));
const previousMonth = energyMonths.at(-2);
const momPct = previousMonth.kwh ? ((energyKwh - previousMonth.kwh) / previousMonth.kwh) * 100 : null;
const energyMax = Math.max(...energyMonths.map((month) => month.kwh || 0), 1);
// Round axis steps (1, 2, 2.5 or 5 × 10^n), about four of them up to the tallest bar.
const magnitude = Math.pow(10, Math.floor(Math.log10(energyMax / 4)));
const axisStep = [1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= energyMax / 4) * magnitude;
const axisTop = Math.ceil(energyMax / axisStep) * axisStep;
const compact = (value) => (value >= 1000 ? `${number(value / 1000, value % 1000 ? 1 : 0)}k` : number(value, 0));
const CHART = { width: 470, height: 170, left: 34, right: 10, top: 14, bottom: 26 };
const plotWidth = CHART.width - CHART.left - CHART.right;
const plotHeight = CHART.height - CHART.top - CHART.bottom;
const slot = plotWidth / energyMonths.length;
const yOf = (value) => CHART.top + plotHeight * (1 - value / axisTop);
const energySvg = `<svg viewBox="0 0 ${CHART.width} ${CHART.height}" xmlns="http://www.w3.org/2000/svg" font-family="Lato, sans-serif">
${Array.from({ length: Math.round(axisTop / axisStep) + 1 }, (_, step) => step).map((step) => { const value = axisStep * step; const y = yOf(value); return `<line x1="${CHART.left}" x2="${CHART.width - CHART.right}" y1="${y}" y2="${y}" stroke="#45627f" stroke-width=".5"/><text x="${CHART.left - 6}" y="${y + 3}" text-anchor="end" font-size="8" fill="#c6d7e6">${escapeHtml(compact(value))}</text>`; }).join('')}
${energyMonths.map((month, index) => {
    const x = CHART.left + slot * index + slot * 0.2;
    const label = `<text x="${x + slot * 0.3}" y="${CHART.height - 8}" text-anchor="middle" font-size="9" fill="#fff">${escapeHtml(shortMonth(month.date))}</text>`;
    if (month.kwh == null) return `${label}<text x="${x + slot * 0.3}" y="${yOf(0) - 6}" text-anchor="middle" font-size="10" font-weight="700" fill="#c6d7e6">–</text>`;
    const y = yOf(month.kwh);
    return `${label}<path d="M${x} ${yOf(0)} V${y + 4} Q${x} ${y} ${x + 4} ${y} H${x + slot * 0.6 - 4} Q${x + slot * 0.6} ${y} ${x + slot * 0.6} ${y + 4} V${yOf(0)} Z" fill="${index === energyMonths.length - 1 ? RED : '#4ca6cb'}"/>
<text x="${x + slot * 0.3}" y="${y - 6}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff">${escapeHtml(number(month.kwh, 0))}</text>`;
  }).join('')}</svg>`;
// Outlook: a linear trend of the IT load needs 3 months; until then the current load per hall against contracted power.
const loadHistory = monthsBack(6).map((month) => history.get(month.key)?.it_load_kw).filter((value) => value != null).map(Number);
let outlook;
if (loadHistory.length >= 3) {
  const count = loadHistory.length;
  const meanX = (count - 1) / 2;
  const meanY = loadHistory.reduce((sum, value) => sum + value, 0) / count;
  const slope = loadHistory.reduce((sum, value, index) => sum + (index - meanX) * (value - meanY), 0) / loadHistory.reduce((sum, _, index) => sum + (index - meanX) ** 2, 0);
  const contracted = Number(power.contracted_kw);
  const points = Array.from({ length: 8 }, (_, step) => Number(power.it_load_kw) + slope * step);
  const crossing = points.findIndex((value) => value > contracted);
  const crossingMonth = crossing > 0 ? (() => { const date = new Date(periodEnd - 1); date.setUTCDate(15); date.setUTCMonth(date.getUTCMonth() + crossing); return siteDate(date, { month: 'long', year: 'numeric' }); })() : null;
  const low = Math.min(...points, contracted) * 0.9;
  const high = Math.max(...points, contracted) * 1.05;
  const W = 470; const H = 120; const x0 = 30; const plotW = W - x0 - 10;
  const px = (index) => x0 + (plotW / 7) * index;
  const py = (value) => 10 + (H - 34) * (1 - (value - low) / (high - low));
  const labels = Array.from({ length: 8 }, (_, step) => { const date = new Date(periodEnd - 1); date.setUTCDate(15); date.setUTCMonth(date.getUTCMonth() + step); return shortMonth(date); });
  outlook = `<div class="outlook"><svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Lato, sans-serif">
<line x1="${x0}" x2="${W - 10}" y1="${py(contracted)}" y2="${py(contracted)}" stroke="${RED}" stroke-width="1"/>
<text x="${W - 10}" y="${py(contracted) - 4}" text-anchor="end" font-size="8" font-weight="700" fill="${RED}">${escapeHtml(L.contractLine(kw(contracted)))}</text>
<polyline points="${points.map((value, index) => `${px(index)},${py(value)}`).join(' ')}" fill="none" stroke="${BLUE}" stroke-width="2"/>
${points.map((value, index) => `<circle cx="${px(index)}" cy="${py(value)}" r="2.6" fill="${BLUE}"/>`).join('')}
${labels.map((label, index) => `<text x="${px(index)}" y="${H - 6}" text-anchor="middle" font-size="8" fill="${MUTED}">${escapeHtml(label)}</text>`).join('')}</svg></div>
<p class="note">${escapeHtml(L.outlookTrend(`${slope >= 0 ? '+' : ''}${number(slope, 1)} kW`, crossingMonth))}</p>`;
} else {
  const hallRows = (data.power_by_hall || []).map((hall) => {
    const pct = Number(hall.contracted_kw) ? (Number(hall.it_load_kw) / Number(hall.contracted_kw)) * 100 : 0;
    return bar(`${hall.hall} · ${hall.racks} ${language === 'en' ? 'racks' : 'rak'}`, `${kw(hall.it_load_kw)} / ${kw(hall.contracted_kw)} • ${number(pct, 0)} %`, pct, pct >= POWER_ATTENTION_PCT);
  }).join('');
  outlook = `<div class="eyebrow" style="color:${NAVY};font-size:9pt;margin-bottom:8pt">${escapeHtml(L.hallTitle)}</div><div class="bars">${hallRows}</div>
<p class="note">${escapeHtml(L.outlookPending(loadHistory.length))}</p>`;
}
const headroomKw = Math.max(0, Number(power.contracted_kw) - Number(power.it_load_kw));
const energyPage = page(7, 3, L.energyTitle, L.energyLead, `
<h2>${escapeHtml(L.energyChart)}</h2>
<div class="big"><div class="value">${escapeHtml(number(energyKwh, 0))}<small>kWh</small></div>
<div class="delta ${momPct == null ? 'flat' : ''}">${momPct == null ? escapeHtml(L.firstMonth) : escapeHtml(L.mom(`${momPct >= 0 ? '+' : ''}${number(momPct, 1)} %`))}<small>${escapeHtml(monthText)}</small></div></div>
<div class="chart">${energySvg}</div>
<h2>${escapeHtml(L.efficiencyTitle)}</h2>
${tileHtml([
    ['–', L.pue, L.pueNote, false],
    [kw(power.it_load_kw), L.avgLoad, L.avgLoadNote(number(energyKwh, 0), number(periodHours, 0)), false],
    [kw(headroomKw), L.headroom, L.headroomNote(`${number(Number(power.contracted_kw) ? (headroomKw / Number(power.contracted_kw)) * 100 : 0, 0)} %`), powerAlert],
  ], 'flat')}
<p class="note" style="margin-top:0">${escapeHtml(L.energyNote)}</p>
<h2>${escapeHtml(L.outlookTitle)}</h2>
${outlook}`);

// Page 8: action plan, year-to-date performance and approval
const yearMonths = (() => {
  const end = new Date(periodEnd - 1);
  const year = Number(siteDate(end, { year: 'numeric' }));
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(year, index, 15));
    const item = history.get(monthKey(date));
    const state = !item || !item.sla_measured ? 'none' : item.sla_met >= item.sla_measured ? 'met' : 'missed';
    return { label: shortMonth(date), state };
  });
})();
const ytdMet = yearMonths.filter((month) => month.state === 'met').length;
const ytdReported = yearMonths.filter((month) => month.state !== 'none').length;
const nextMonthText = siteDate(nextMonthStart, { month: 'long', year: 'numeric' });
const actionPage = page(8, 3, L.actionTitle, L.actionLead, `
<h2 style="margin-top:10pt">${escapeHtml(L.riskTable)}</h2>
${table([L.riskCols.risk, L.riskCols.priority, L.riskCols.action], risks.slice(0, 4).map(([priority, risk, action]) => [escapeHtml(risk), badge(priority, L.priorities[priority]), escapeHtml(action)]), 1)}
<h2>${escapeHtml(L.ytdTitle)}</h2>
<div class="ytd"><div class="count"><b>${ytdMet} / ${ytdReported}</b><span>${escapeHtml(L.ytdLabel)}</span></div>
<div class="months">${yearMonths.map((month) => `<div>${escapeHtml(month.label)}<i class="${month.state}"></i></div>`).join('')}</div>
<p class="note">${escapeHtml(L.ytdNote)}</p></div>
<h2>${escapeHtml(L.plannedTitle(nextMonthText))}</h2>
${planned.length ? table([L.plannedCols.plan, L.plannedCols.date, L.plannedCols.impact], planned.slice(0, 3).map((item) => [`PM ${escapeHtml(item.name)}`, escapeHtml(dayText(item.next)), escapeHtml(L.noImpact)])) : `<p class="pending">${escapeHtml(L.noPlanned)}</p>`}
<h2>${escapeHtml(L.approvalTitle)}</h2>
<div class="sign">${[[L.prepared, L.roles[0], data.created_by && data.created_by !== 'schedule' ? data.created_by : L.namePlaceholder], [L.reviewed, L.roles[1], L.namePlaceholder], [L.approved, L.roles[2], L.namePlaceholder]].map(([label, role, name]) => `<div><div class="label">${escapeHtml(label)}</div><div class="role">${escapeHtml(role)}</div><div class="line">${escapeHtml(name)}</div></div>`).join('')}</div>
<p class="note">${escapeHtml(L.draftNote)}</p>`);

const html = `<!DOCTYPE html><html lang="${language}"><head><meta charset="utf-8"><title>${escapeHtml(L.subject(customer.name, monthText))}</title><style>${css}</style></head>
<body>${cover}${exec}${slaPage}${infraPage}${incidentPage}${pmPage}${energyPage}${actionPage}</body></html>`;

// =====================================================================================================================
// Cover letter (email body), following the Service Delivery template
// =====================================================================================================================
const missed = measured.length - slaMet;
const bulletRows = [
  [L.bullets.temp, pctText(tempPct)], [L.bullets.rh, pctText(rhPct)], [L.bullets.critical, String(criticalCount)],
  [L.bullets.sla, `${slaMet}/${measured.length}`], [L.bullets.pm, `${pmDone}/${pmDue}`], [L.bullets.power, loadPct == null ? '–' : `${number(loadPct, 0)} %`],
];
const paragraph = (content) => `<p style="margin:0 0 14px">${content}</p>`;
const emailHtml = `<!DOCTYPE html><html lang="${language}"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:20px;font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:21px;color:#1d1d1f">
<div style="max-width:640px">
${paragraph(escapeHtml(L.dear))}
${paragraph(escapeHtml(L.thanks(customer.name)))}
${paragraph(L.intro(escapeHtml(monthText)))}
${paragraph(escapeHtml(L.summaryLine))}
<ul style="margin:0 0 14px;padding-left:20px">${bulletRows.map(([label, value]) => `<li>${escapeHtml(label)}: <b>${escapeHtml(value)}</b></li>`).join('')}</ul>
${paragraph(escapeHtml(L.attachment))}
${paragraph(escapeHtml(missed ? L.someMissed(missed) : L.allMet))}
${data.simulated ? paragraph(`<i>${escapeHtml(L.simulatedMail)}</i>`) : ''}
${paragraph(escapeHtml(L.questions))}
${paragraph(escapeHtml(L.closing))}
<p style="margin:0 0 4px">${escapeHtml(L.regards)}</p>
<p style="margin:0 0 14px">${L.signature.map((line, index) => (index < 2 ? `<b>${escapeHtml(line)}</b>` : escapeHtml(line))).join('<br>')}</p>
<p style="margin:0;font-size:12px;color:#6e6e73"><i>${escapeHtml(L.confidentialMail)}</i></p>
</div></body></html>`;

const fileMonth = siteDate(new Date(periodEnd - 1), { year: 'numeric', month: '2-digit' }).split(/\D+/).filter(Boolean).reverse().join('-');
return { json: {
  customer_id: customer.id,
  period_start: data.period_start,
  period_end: data.period_end,
  language,
  summary,
  subject: L.subject(customer.name, monthText),
  html,
  email_html: emailHtml,
  file_name: `Laporan-Layanan-${customer.id}-${fileMonth}.pdf`,
  created_by: data.created_by || null,
} };
