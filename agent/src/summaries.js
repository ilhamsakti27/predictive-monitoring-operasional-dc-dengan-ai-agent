// One-line Indonesian summary of a tool result, shown in the investigation trail of the dashboard and stored in
// agent_traces. The full result went to Claude; the trail keeps what a technician needs to follow the reasoning.
const decimal = (value, digits = 1) => (value == null || !Number.isFinite(Number(value)) ? '-' : Number(value).toFixed(digits).replace('.', ','));
const signed = (value, digits = 1) => (value == null ? '-' : `${Number(value) > 0 ? '+' : ''}${decimal(value, digits)}`);

const PATTERN = { isolated: 'hanya rak ini yang tinggi', zone_wide: 'satu zona ikut hangat', normal_spread: 'dekat median hall', mixed: 'campuran' };
const ASSESSMENT = { intact: 'utuh', attention: 'perlu perhatian', at_risk: 'berisiko' };

const SUMMARIES = {
  get_sensor_history(result) {
    if (!result.found) return result.note || 'Data tidak ditemukan.';
    if (result.module === 'temperature') {
      const step = result.largest_step;
      return `${result.samples} sampel (${result.from} - ${result.to}), ${decimal(result.temperature_c.min)}-${decimal(result.temperature_c.max)} °C, `
        + `tren ${signed(result.trend_c_per_hour, 2)} °C/jam, lonjakan terbesar ${signed(step?.change_c, 2)} °C`
        + (result.longest_flat_run?.samples > 6 ? `, nilai datar ${result.longest_flat_run.samples} sampel` : '');
    }
    if (result.module === 'battery') {
      const last = result.quarters[result.quarters.length - 1];
      return `${result.quarters.length} kuartal, IR ${decimal(last.internal_resistance_mohm, 2)} mΩ (${signed(result.increase_pct_latest, 0)} % dari baseline ${decimal(result.baseline_internal_resistance_mohm, 2)} mΩ)`;
    }
    return `${result.tests.length} uji beban, terakhir ${result.tests[result.tests.length - 1].test_date}`;
  },
  get_zone_neighbors(result) {
    if (!result.found) return result.note || 'Data tetangga tidak ditemukan.';
    if (result.module === 'temperature') {
      return `${PATTERN[result.pattern] || result.pattern}: rak ini ${signed(result.self_minus_median_c)} °C dari median ${result.hall} (${decimal(result.hall_median_last_c)} °C), `
        + `${result.racks_at_or_above_26_5_c} dari ${result.racks_compared} rak lain ≥ 26,5 °C`;
    }
    if (result.module === 'battery') {
      return `IR blok ${signed(result.self_vs_string_median_pct, 0)} % dari median string; blok lain naik ≥ 25 %: ${result.other_blocks_increase_25_pct_or_more.join(', ') || 'tidak ada'}`;
    }
    return `${result.generators.length} genset dibandingkan`;
  },
  get_asset_profile: (result) => `${result.items.length} aset: ${result.items.map((item) => `${item.tag}${item.maintenance?.overdue ? ' (PM terlambat)' : ''}`).join(', ') || '-'}`,
  run_forecast(result) {
    const describe = (prediction) => (prediction
      ? `${prediction.status}${prediction.days != null ? `, tembus batas ±${decimal(prediction.days, 0)} hari` : ''}${prediction.trend_p != null ? ` (p ${decimal(prediction.trend_p, 3)})` : ''}`
      : 'tidak ada tren signifikan');
    if (result.module === 'temperature') {
      return `Hall ${result.hall}: ${describe(result.hall_prediction)}; PAC ${result.pac_performance?.status || '-'}`;
    }
    if (result.module === 'battery') return `${describe(result.prediction)}${result.battery_plan?.first_order_by ? `; pesan blok paling lambat ${result.battery_plan.first_order_by}` : ''}`;
    return result.predictions.length ? result.predictions.map((prediction) => `${prediction.parameter}: ${describe(prediction)}`).join('; ') : 'Belum cukup data uji';
  },
  check_redundancy: (result) => `Desain ${result.design}; penilaian: ${ASSESSMENT[result.assessment] || result.assessment}${result.reasons?.length ? ` (${result.reasons[0]})` : ''}`,
  find_similar_cases: (result) => `${result.same_asset_count} alarm aset yang sama, ${result.same_playbook_count} alarm playbook ${result.playbook_code}; `
    + `ulasan teknisi: ${result.reviews.correct} tepat, ${result.reviews.incorrect} keliru`,
  search_sop: (result) => (result.documents
    ? `Membaca ${result.documents.map((document) => document.id).join(', ')}`
    : `Hasil cari: ${result.results.map((document) => document.id).join(', ') || 'tidak ada'}`),
  list_findings: (result) => `${result.total} alarm dalam ${result.hours} jam (${result.unacknowledged} belum ditanggapi)`,
  get_risk_overview: (result) => `${result.closest_to_limit.length} aset dengan tren menuju batas; ${result.cooling_attention.length} hall perlu perhatian pendinginan`,
};

function summarizeResult(name, result) {
  try {
    return SUMMARIES[name] ? SUMMARIES[name](result) : '';
  } catch {
    return '';
  }
}

module.exports = { summarizeResult };
