// Content of the Standards page, in Indonesian and English.
// Every limit is read from THRESHOLDS (thresholds.js), which mirrors the rule engine (n8n/code/detect-anomalies.js),
// so this page cannot show a number the system does not use.
import { THRESHOLDS } from '../thresholds.js';

const { temperature: T, humidity: H, internalResistance: IR, blockVoltage: V, batteryTemperature: BT, genset: G } = THRESHOLDS;

// Severity matrix of SOP UMRO v2 §3: same as SEVERITY_MATRIX in n8n/code/merge-ai-result.js and the notification
// routing of the pipeline (WATCH stays on the dashboard, email for CRITICAL and EMERGENCY).
const RESPONSE = {
  EMERGENCY: { minutes: 5, channels: ['dashboard', 'whatsapp', 'email'] },
  CRITICAL: { minutes: 15, channels: ['dashboard', 'whatsapp', 'email'] },
  WARNING: { minutes: 240, channels: ['dashboard', 'whatsapp'] },
  WATCH: { minutes: 1440, channels: ['dashboard'] },
  SENSOR_CHECK: { minutes: 240, channels: ['dashboard', 'whatsapp'] },
};
export const SEVERITY_STATUS = { EMERGENCY: 'emergency', CRITICAL: 'critical', WARNING: 'warning', WATCH: 'watch', SENSOR_CHECK: 'check' };

/** All page text and data for one language. `locale` is 'id' or 'en'. */
export function getStandardsContent(locale) {
  const en = locale === 'en';
  const t = (indonesian, english) => (en ? english : indonesian);
  const num = (value, digits = 1) => value.toLocaleString(en ? 'en-US' : 'id-ID', { maximumFractionDigits: digits });
  const pct = (ratio) => num(Math.round(ratio * 100), 0);
  const duration = (minutes) => (minutes < 60 ? `< ${minutes} ${t('menit', 'min')}` : `< ${minutes / 60} ${t('jam', 'h')}`);

  const severity = {
    EMERGENCY: t('Darurat', 'Emergency'), CRITICAL: t('Kritis', 'Critical'), WARNING: t('Waspada', 'Warning'),
    WATCH: t('Pantau', 'Watch'), SENSOR_CHECK: t('Cek sensor', 'Sensor check'),
  };
  const channel = { dashboard: 'Dashboard', whatsapp: 'WhatsApp', email: 'Email' };
  const impact = {
    high: t('Dampak tinggi', 'High impact'), medium: t('Dampak sedang', 'Medium impact'), low: t('Dampak rendah', 'Low impact'),
  };
  const sourceType = {
    standard: t('Standar', 'Standard'), manufacturer: t('Pabrikan', 'Manufacturer'), site: t('Site NeutraDC', 'NeutraDC site'),
    sop: 'SOP UMRO v2', mentor: t('Arahan mentor', 'Mentor guidance'),
  };

  const ui = {
    title: t('Standar & ambang', 'Standards & thresholds'),
    lead: t(
      'Batas yang dipakai sistem untuk memutuskan kapan sebuah kondisi menjadi alarm, beserta dasar rujukannya.',
      'The limits the system uses to decide when a condition becomes an alarm, and the references behind them.',
    ),
    topics: t('Parameter', 'Parameters'),
    howToRead: t('Cara membaca', 'How to read this'),
    principles: [
      t(`Setiap batas punya pre-alarm sedikit di dalamnya (contoh: ${num(T.preAlarmHighC)} °C sebelum ${num(T.alarmHighC)} °C), jadi teknisi bertindak sebelum batas tersentuh.`,
        `Every limit has a pre-alarm just inside it (for example ${num(T.preAlarmHighC)} °C before ${num(T.alarmHighC)} °C), so technicians act before the limit is reached.`),
      t('Tingkat alarm mengikuti dampak ke data center: baterai UPS tinggi, kelembapan sedang, suhu di bawah rentang rendah.',
        'Alarm levels follow the impact on the data center: UPS battery high, humidity medium, temperature below the range low.'),
      t('Setiap batas merujuk ke standar dan ke spesifikasi pabrikan atau site.',
        'Every limit cites a standard and a manufacturer or site specification.'),
    ],
    normal: t('Rentang normal', 'Normal range'),
    whenItActs: t('Kapan sistem bertindak', 'When the system acts'),
    columns: { level: t('Tingkat', 'Level'), condition: t('Kondisi', 'Condition'), respond: t('Tangani dalam', 'Respond within'), notify: t('Notifikasi', 'Notified via') },
    sources: t('Dasar ambang', 'Basis'),
    documents: t('Playbook terkait', 'Related playbooks'),
    responseNote: t(
      'Batas waktu tindakan = waktu terdeteksi + waktu respons. Tingkat, batas waktu, dan eskalasi berasal dari matriks SOP, bukan dari AI.',
      'Action deadline = detection time + response time. Level, deadline and escalation come from the SOP matrix, never from the AI.',
    ),
    escalation: t('Eskalasi', 'Escalation'),
    glossary: t('Istilah', 'Terms'),
  };

  const rule = (level, condition) => ({
    severity: level, condition, respond: duration(RESPONSE[level].minutes), channels: RESPONSE[level].channels.map((key) => channel[key]),
  });

  const topics = [
    {
      id: 'temperature',
      title: t('Suhu inlet rak', 'Rack inlet temperature'),
      impact: 'high',
      why: t('Udara yang masuk ke server menentukan kinerja dan umur perangkat IT. Di atas batas, server menurunkan kinerja atau mati.',
        'The air entering a server sets the performance and life of IT equipment. Above the limit, servers throttle or shut down.'),
      normal: `${num(T.preAlarmLowC)}–${num(T.watchC)} °C`,
      axes: [{
        label: t('Suhu inlet', 'Inlet temperature'), unit: '°C', min: 15, max: 34,
        bands: [
          [15, T.alarmLowC, 'warning'], [T.alarmLowC, T.preAlarmLowC, 'watch'], [T.preAlarmLowC, T.watchC, 'ok'],
          [T.watchC, T.preAlarmHighC, 'watch'], [T.preAlarmHighC, T.alarmHighC, 'warning'], [T.alarmHighC, T.emergencyHighC, 'critical'], [T.emergencyHighC, 34, 'emergency'],
        ],
      }],
      rules: [
        rule('WATCH', t(`Bertahan ≥ ${num(T.watchC)} °C selama 2 jam, naik ≥ 1 °C/jam, atau proyeksi tembus ${num(T.alarmHighC)} °C dalam 1 jam`,
          `Held at ≥ ${num(T.watchC)} °C for 2 h, rising ≥ 1 °C/h, or projected to reach ${num(T.alarmHighC)} °C within 1 h`)),
        rule('WARNING', t(`Pre-alarm: ≥ ${num(T.preAlarmHighC)} °C`, `Pre-alarm: ≥ ${num(T.preAlarmHighC)} °C`)),
        rule('CRITICAL', t(`Alarm: ≥ ${num(T.alarmHighC)} °C, batas rekomendasi tersentuh`, `Alarm: ≥ ${num(T.alarmHighC)} °C, recommended limit reached`)),
        rule('EMERGENCY', t(`> ${num(T.emergencyHighC)} °C (allowable A1), atau naik > 5 °C per 15 menit di ≥ 3 sensor satu hall`,
          `> ${num(T.emergencyHighC)} °C (allowable A1), or a rise > 5 °C per 15 min on ≥ 3 sensors of one hall`)),
        rule('WATCH', t(`Sisi bawah, pre-alarm: ≤ ${num(T.preAlarmLowC)} °C`, `Lower side, pre-alarm: ≤ ${num(T.preAlarmLowC)} °C`)),
        rule('WARNING', t(`Sisi bawah, alarm: < ${num(T.alarmLowC)} °C (overcooling, server tidak berisiko)`, `Lower side, alarm: < ${num(T.alarmLowC)} °C (overcooling, no server risk)`)),
      ],
      sources: [
        ['standard', t('ASHRAE TC9.9: rekomendasi 18–27 °C, allowable A1 15–32 °C', 'ASHRAE TC9.9: recommended 18–27 °C, allowable A1 15–32 °C')],
        ['manufacturer', t('Server kelas A1/A2: batas operasi 32 °C / 35 °C', 'Class A1/A2 servers: operating limit 32 °C / 35 °C')],
        ['site', t(`Batas bawah ${num(T.alarmLowC)} °C, batas atas ${num(T.alarmHighC)} °C, peringatan dini di ${num(T.watchC)} °C`, `Lower limit ${num(T.alarmLowC)} °C, upper limit ${num(T.alarmHighC)} °C, early warning at ${num(T.watchC)} °C`)],
        ['mentor', t('Mentoring 7 Des 2026: alarm harus muncul sebelum 27 °C', 'Mentoring 7 Dec 2026: the alarm must fire before 27 °C')],
      ],
      documents: ['PB-C1', 'PB-C3', 'STD-ASHRAE-T'],
    },
    {
      id: 'humidity',
      title: t('Kelembapan & titik embun', 'Humidity & dew point'),
      impact: 'medium',
      why: t('Udara lembap menimbulkan kondensasi dan korosi; udara kering menaikkan risiko listrik statis. Keduanya berkembang lebih lambat daripada masalah suhu.',
        'Humid air causes condensation and corrosion; dry air raises the risk of static discharge. Both develop more slowly than temperature problems.'),
      normal: t(`RH < ${num(H.preAlarmPct)} %, titik embun ${num(H.preAlarmLowDewPointC)} s/d ${num(H.preAlarmDewPointC)} °C`,
        `RH < ${num(H.preAlarmPct)} %, dew point ${num(H.preAlarmLowDewPointC)} to ${num(H.preAlarmDewPointC)} °C`),
      axes: [
        {
          label: t('Kelembapan relatif', 'Relative humidity'), unit: '%', min: 0, max: 100,
          bands: [[0, H.criticalLowPct, 'critical'], [H.criticalLowPct, H.preAlarmPct, 'ok'], [H.preAlarmPct, H.alarmPct, 'watch'], [H.alarmPct, H.criticalPct, 'warning'], [H.criticalPct, 100, 'critical']],
        },
        {
          label: t('Titik embun', 'Dew point'), unit: '°C', min: -15, max: 20,
          bands: [
            [-15, H.criticalLowDewPointC, 'critical'], [H.criticalLowDewPointC, H.alarmLowDewPointC, 'warning'], [H.alarmLowDewPointC, H.preAlarmLowDewPointC, 'watch'],
            [H.preAlarmLowDewPointC, H.preAlarmDewPointC, 'ok'], [H.preAlarmDewPointC, H.alarmDewPointC, 'watch'], [H.alarmDewPointC, H.criticalDewPointC, 'warning'], [H.criticalDewPointC, 20, 'critical'],
          ],
        },
      ],
      rules: [
        rule('WATCH', t(`Pre-alarm: RH ≥ ${num(H.preAlarmPct)} % atau titik embun ≥ ${num(H.preAlarmDewPointC)} °C`, `Pre-alarm: RH ≥ ${num(H.preAlarmPct)} % or dew point ≥ ${num(H.preAlarmDewPointC)} °C`)),
        rule('WARNING', t(`Alarm: RH ≥ ${num(H.alarmPct)} % atau titik embun ≥ ${num(H.alarmDewPointC)} °C`, `Alarm: RH ≥ ${num(H.alarmPct)} % or dew point ≥ ${num(H.alarmDewPointC)} °C`)),
        rule('CRITICAL', t(`RH > ${num(H.criticalPct)} % atau titik embun > ${num(H.criticalDewPointC)} °C (allowable A1)`, `RH > ${num(H.criticalPct)} % or dew point > ${num(H.criticalDewPointC)} °C (allowable A1)`)),
        rule('WARNING', t(`Udara kering: titik embun < ${num(H.alarmLowDewPointC)} °C`, `Dry air: dew point < ${num(H.alarmLowDewPointC)} °C`)),
        rule('CRITICAL', t(`Udara sangat kering: titik embun < ${num(H.criticalLowDewPointC)} °C atau RH < ${num(H.criticalLowPct)} %`, `Very dry air: dew point < ${num(H.criticalLowDewPointC)} °C or RH < ${num(H.criticalLowPct)} %`)),
      ],
      sources: [
        ['standard', t('ASHRAE TC9.9: rekomendasi titik embun −9 s/d 15 °C dan RH ≤ 60 %; allowable A1 titik embun ≤ 17 °C, RH 8–80 %',
          'ASHRAE TC9.9: recommended dew point −9 to 15 °C and RH ≤ 60 %; allowable A1 dew point ≤ 17 °C, RH 8–80 %')],
        ['site', t(`Kunjungan 23 Nov 2026: RH ${H.siteRangePct[0]}–${H.siteRangePct[1]} %`, `Site visit 23 Nov 2026: RH ${H.siteRangePct[0]}–${H.siteRangePct[1]} %`)],
        ['sop', t('SOP UMRO v2 §5.2: titik embun dihitung dengan rumus Magnus', 'SOP UMRO v2 §5.2: dew point from the Magnus formula')],
      ],
      documents: ['PB-H1', 'PB-H2', 'STD-ASHRAE-T'],
    },
    {
      id: 'battery',
      title: t('Baterai UPS', 'UPS battery'),
      impact: 'high',
      why: t('Baterai menanggung beban IT sampai genset siap. Satu blok yang lemah memperpendek runtime seluruh string.',
        'The battery carries the IT load until the generators are ready. One weak block shortens the runtime of the whole string.'),
      normal: t(`IR < +${pct(IR.watchIncreaseRatio)} % dari baseline, float ${num(V.floatTargetV)} ± ${num(V.maxTargetDeviationV)} V, ${num(BT.nominalC)} ± 3 °C`,
        `IR < +${pct(IR.watchIncreaseRatio)} % over baseline, float ${num(V.floatTargetV)} ± ${num(V.maxTargetDeviationV)} V, ${num(BT.nominalC)} ± 3 °C`),
      axes: [
        {
          label: t('Kenaikan tahanan dalam (IR) dari baseline', 'Internal resistance (IR) rise over baseline'), unit: '%', min: 0, max: 70,
          bands: [[0, IR.watchIncreaseRatio * 100, 'ok'], [IR.watchIncreaseRatio * 100, IR.warningIncreaseRatio * 100, 'watch'], [IR.warningIncreaseRatio * 100, IR.criticalIncreaseRatio * 100, 'warning'], [IR.criticalIncreaseRatio * 100, 70, 'critical']],
        },
        {
          label: t('Suhu baterai', 'Battery temperature'), unit: '°C', min: 18, max: 40,
          bands: [[18, BT.preAlarmC, 'ok'], [BT.preAlarmC, BT.alarmC, 'warning'], [BT.alarmC, BT.emergencyC, 'critical'], [BT.emergencyC, 40, 'emergency']],
        },
      ],
      rules: [
        rule('WATCH', t(`IR naik ≥ ${pct(IR.watchIncreaseRatio)} % dari baseline blok`, `IR up ≥ ${pct(IR.watchIncreaseRatio)} % over the block baseline`)),
        rule('WARNING', t(`IR naik ≥ ${pct(IR.warningIncreaseRatio)} %, atau tren IR diproyeksikan tembus +${pct(IR.criticalIncreaseRatio)} % dalam 2 kuartal`,
          `IR up ≥ ${pct(IR.warningIncreaseRatio)} %, or the IR trend is projected to pass +${pct(IR.criticalIncreaseRatio)} % within 2 quarters`)),
        rule('WARNING', t(`Tegangan float menyimpang > ${num(V.maxTargetDeviationV)} V dari target terkompensasi suhu, atau suhu ≥ ${num(BT.preAlarmC)} °C`,
          `Float voltage off the temperature-compensated target by > ${num(V.maxTargetDeviationV)} V, or temperature ≥ ${num(BT.preAlarmC)} °C`)),
        rule('CRITICAL', t(`IR naik ≥ ${pct(IR.criticalIncreaseRatio)} % (kandidat ganti), tegangan < ${num(V.criticalV)} V, atau suhu > ${num(BT.alarmC)} °C`,
          `IR up ≥ ${pct(IR.criticalIncreaseRatio)} % (replace candidate), voltage < ${num(V.criticalV)} V, or temperature > ${num(BT.alarmC)} °C`)),
        rule('EMERGENCY', t(`Suhu > ${num(BT.emergencyC)} °C: risiko thermal runaway`, `Temperature > ${num(BT.emergencyC)} °C: thermal runaway risk`)),
      ],
      sources: [
        ['manufacturer', t('Datasheet ESC 150-12 (12 V 150 Ah): IR baru ≤ 4,0 mΩ, float 13,4–13,8 V, 25 ± 3 °C', 'ESC 150-12 datasheet (12 V 150 Ah): new IR ≤ 4.0 mΩ, float 13.4–13.8 V, 25 ± 3 °C')],
        ['standard', t('IEEE 1188: tren ohmic terhadap baseline blok', 'IEEE 1188: ohmic trend against the block baseline')],
        ['sop', 'SOP UMRO v2 §5.3 (U1–U3)'],
        ['mentor', t('Mentoring 7 Des 2026: alarm baterai = Kritis', 'Mentoring 7 Dec 2026: battery alarms are Critical')],
      ],
      documents: ['PB-U1', 'PB-U2', 'PB-U3', 'DS-BAT-ESC150'],
    },
    {
      id: 'genset',
      title: 'Genset',
      impact: 'high',
      why: t('Genset menanggung beban saat PLN padam. Tegangan atau frekuensi di luar toleransi merusak beban dan membuat transfer gagal.',
        'Generators carry the load when mains power fails. Voltage or frequency outside tolerance damages loads and makes the transfer fail.'),
      normal: `${G.nominalVoltageV} V ± ${num(G.maxRegulationDeviation * 100)} %, ${G.nominalFrequencyHz} Hz ± ${num(G.frequencyTolerance * 100)} %`,
      axes: [{
        label: t('Tegangan fasa rata-rata, uji beban terakhir', 'Average phase voltage, latest load test'), unit: 'V', min: 195, max: 265,
        bands: [
          [195, G.nominalVoltageV * (1 - G.voltageTolerance), 'critical'], [G.nominalVoltageV * (1 - G.voltageTolerance), G.nominalVoltageV * (1 - G.maxRegulationDeviation), 'warning'],
          [G.nominalVoltageV * (1 - G.maxRegulationDeviation), G.nominalVoltageV * (1 + G.maxRegulationDeviation), 'ok'],
          [G.nominalVoltageV * (1 + G.maxRegulationDeviation), G.nominalVoltageV * (1 + G.voltageTolerance), 'warning'], [G.nominalVoltageV * (1 + G.voltageTolerance), 265, 'critical'],
        ],
      }],
      rules: [
        rule('WARNING', t(`Deviasi tegangan rata-rata > ${num(G.maxRegulationDeviation * 100)} %, baterai starter < ${num(G.minStarterVoltageV)} V, atau cetane solar < ${G.minFuelCetane}`,
          `Average voltage deviation > ${num(G.maxRegulationDeviation * 100)} %, starter battery < ${num(G.minStarterVoltageV)} V, or fuel cetane < ${G.minFuelCetane}`)),
        rule('CRITICAL', t(`Tegangan fasa di luar ${G.nominalVoltageV} V ± ${num(G.voltageTolerance * 100)} %, atau frekuensi di luar ${G.nominalFrequencyHz} Hz ± ${num(G.frequencyTolerance * 100)} %`,
          `Phase voltage outside ${G.nominalVoltageV} V ± ${num(G.voltageTolerance * 100)} %, or frequency outside ${G.nominalFrequencyHz} Hz ± ${num(G.frequencyTolerance * 100)} %`)),
      ],
      sources: [
        ['standard', t('EN 50160 / SPLN: tegangan ± 10 %, frekuensi 50 Hz ± 1 %', 'EN 50160 / SPLN: voltage ± 10 %, frequency 50 Hz ± 1 %')],
        ['standard', t('ISO 8528-5 kelas G2: regulasi tegangan ± 2,5 %', 'ISO 8528-5 class G2: voltage regulation ± 2.5 %')],
        ['site', t('Kunjungan 23 Nov 2026: cetane solar minimal 40', 'Site visit 23 Nov 2026: fuel cetane at least 40')],
      ],
      documents: ['SOP-GEN-01', 'EOP-GEN-02', 'STD-EN50160', 'STD-ISO8528'],
    },
    {
      id: 'data-quality',
      title: t('Kualitas data sensor', 'Sensor data quality'),
      impact: 'medium',
      why: t('Sensor juga bisa salah. Data rusak dipisahkan dari alarm nyata supaya teknisi tidak lelah oleh alarm palsu.',
        'Sensors can be wrong too. Bad data is kept apart from real alarms so technicians are not worn down by false alarms.'),
      normal: t('Nilai berubah wajar dan berada di rentang fisik sensor', 'Values change plausibly and stay within the sensor range'),
      axes: [],
      rules: [
        rule('SENSOR_CHECK', t('Nilai datar (flatline) lebih dari 30 menit', 'Flat value for more than 30 min')),
        rule('SENSOR_CHECK', t('Di luar rentang fisik: suhu 0–60 °C, RH 0–100 %, IR > 20 (kemungkinan salah satuan)', 'Outside the physical range: 0–60 °C, RH 0–100 %, IR > 20 (probably the wrong unit)')),
        rule('SENSOR_CHECK', t('Lonjakan > 5 °C per 15 menit hanya di 1–2 sensor; aturan darurat butuh ≥ 3 sensor satu hall', 'Jump > 5 °C per 15 min on only 1–2 sensors; the emergency rule needs ≥ 3 sensors in one hall')),
      ],
      sources: [['sop', t('SOP UMRO v2 §4 (kualitas data) dan §11 (alarm fatigue)', 'SOP UMRO v2 §4 (data quality) and §11 (alarm fatigue)')]],
      documents: ['SOP-DATA-01'],
    },
  ];

  const responses = [
    ['EMERGENCY', t('Gangguan terjadi atau sangat dekat', 'Failure happening or imminent'), t('Shift Leader memimpin EOP; UMRO Lead, vendor, pelanggan', 'Shift Leader runs the EOP; UMRO Lead, vendor, customer')],
    ['CRITICAL', t('Batas tersentuh pada aset berdampak tinggi', 'Limit reached on a high-impact asset'), t('Teknisi shift; Shift Leader, lalu UMRO Lead', 'Shift technician; Shift Leader, then UMRO Lead')],
    ['WARNING', t('Pre-alarm, atau batas aset berdampak sedang', 'Pre-alarm, or limit of a medium-impact asset'), t('Teknisi shift; Shift Leader', 'Shift technician; Shift Leader')],
    ['WATCH', t('Tren awal, atau pre-alarm berdampak rendah', 'Early trend, or low-impact pre-alarm'), t('Teknisi shift, review tren', 'Shift technician, trend review')],
    ['SENSOR_CHECK', t('Data sensor diragukan', 'Sensor data in doubt'), t('Teknisi instrumen; ITAS atau vendor BMS', 'Instrument technician; ITAS or BMS vendor')],
  ].map(([level, meaning, escalation]) => ({ ...rule(level, meaning), escalation }));

  const glossary = [
    [t('Pre-alarm', 'Pre-alarm'), t('Peringatan sebelum nilai mencapai batas.', 'A warning before a value reaches its limit.')],
    ['Inlet', t('Udara yang masuk ke depan rak server (cold aisle).', 'Air entering the front of a server rack (cold aisle).')],
    [t('Titik embun', 'Dew point'), t('Suhu saat uap air mulai mengembun; lebih stabil daripada RH untuk menilai kondensasi.', 'The temperature at which water vapour condenses; steadier than RH for judging condensation.')],
    ['Allowable A1', t('Rentang yang masih diizinkan ASHRAE untuk perangkat kelas A1, bukan untuk operasi terus-menerus.', 'The range ASHRAE still allows for class A1 equipment, not for continuous operation.')],
    [t('IR (tahanan dalam)', 'IR (internal resistance)'), t('Indikator kesehatan blok baterai; naik seiring penuaan.', 'Health indicator of a battery block; rises as it ages.')],
    ['Baseline', t('Nilai awal blok yang sama, dari dua laporan pertama.', 'The starting value of the same block, from its first two reports.')],
  ];

  return { ui, severity, channel, impact, sourceType, topics, responses, glossary, num };
}
