// Client-side full calculation exporters (JSON, JHora-style TXT, Print/Save PDF).
// Runs 100% in the browser with zero external dependencies or API keys.

import { VARGA_INFO } from "./constants";

const SIGNS_SHORT = ["Ar", "Ta", "Ge", "Cn", "Le", "Vi", "Li", "Sc", "Sg", "Cp", "Aq", "Pi"];
const SIGNS_FULL = [
  "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
  "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
];

function safeName(chartData: any): string {
  const birth = chartData?.birth_data || chartData?.birth || {};
  const city = String(birth.city || chartData?.place_name || "chart")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  const date = String(birth.date || chartData?.date || "").replace(/[^0-9]+/g, "-");
  return `vedic_chart_${city || "export"}${date ? `_${date}` : ""}`;
}

function fmtDeg(val: any): string {
  const n = Number(val);
  if (!Number.isFinite(n)) return "-";
  const rem = ((n % 30) + 30) % 30;
  const d = Math.floor(rem);
  const mf = (rem - d) * 60;
  const m = Math.floor(mf);
  const s = (mf - m) * 60;
  return `${String(d).padStart(2, "0")}°${String(m).padStart(2, "0")}'${s.toFixed(1).padStart(4, "0")}"`;
}

function escHtml(s: any): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readSignVal(row: any, idx: number): number | undefined {
  if (!row) return undefined;
  if (Array.isArray(row)) {
    const v = Number(row[idx]);
    return Number.isFinite(v) ? v : undefined;
  }
  if (typeof row === "object") {
    const raw =
      row[SIGNS_FULL[idx]] ??
      row[SIGNS_SHORT[idx]] ??
      row[String(idx)] ??
      row[String(idx + 1)];
    if (raw !== undefined && raw !== null) {
      const v = Number(raw);
      return Number.isFinite(v) ? v : undefined;
    }
  }
  return undefined;
}

function triggerDownload(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Build the complete export payload (includes live transits on export day). */
export function buildFullExportJson(chartData: any, liveTransits?: any): any {
  const calculationChart = { ...(chartData || {}) };
  // Interpretation cards are UI-only and must not be exported.
  delete calculationChart.interpretations;
  return {
    exported_at: new Date().toISOString(),
    ...calculationChart,
    ...(liveTransits ? { live_transits: liveTransits } : {}),
  };
}

/** Export the complete chart calculation JSON (including live transits when available). */
export function downloadChartJson(chartData: any, liveTransits?: any): void {
  const json = JSON.stringify(buildFullExportJson(chartData, liveTransits), null, 2);
  triggerDownload(json, `${safeName(chartData)}.json`, "application/json;charset=utf-8");
}

function flattenLiveTransits(liveTransits: any): Array<{ name: string; sign: string; deg?: any; house?: any; retro?: boolean }> {
  if (!liveTransits) return [];
  const out: Array<{ name: string; sign: string; deg?: any; house?: any; retro?: boolean }> = [];
  if (Array.isArray(liveTransits)) {
    for (const tp of liveTransits) {
      out.push({
        name: tp.name || tp.planet || "?",
        sign: tp.sign || "-",
        deg: tp.deg_in_sign ?? tp.degree ?? tp.sign_degree ?? tp.full_degree ?? tp.longitude_deg,
        house: tp.transit_house_from_lagna ?? tp.house_from_lagna ?? tp.house,
        retro: Boolean(tp.is_retrograde ?? tp.retrograde),
      });
    }
    return out;
  }
  if (typeof liveTransits === "object") {
    for (const [sign, list] of Object.entries<any>(liveTransits)) {
      if (!Array.isArray(list)) continue;
      for (const tp of list) {
        out.push({
          name: tp.name || tp.planet || "?",
          sign: tp.sign || sign,
          deg: tp.deg_in_sign ?? tp.degree ?? tp.sign_degree ?? tp.full_degree ?? tp.longitude_deg,
          house: tp.transit_house_from_lagna ?? tp.house_from_lagna ?? tp.house,
          retro: Boolean(tp.is_retrograde ?? tp.retrograde),
        });
      }
    }
  }
  return out;
}

/** Build a clean Jagannatha Hora–style plain-text calculation dump. */
export function buildChartTxtReport(chartData: any, liveTransits?: any): string {
  const lines: string[] = [];
  const birth = chartData?.birth_data || chartData?.birth || {};
  const profile = chartData?.profile || {};
  const lagna = chartData?.ascendant || chartData?.lagna || {};
  const nowStr = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";

  lines.push("=========================================================================");
  lines.push("VEDIC JYOTISH — COMPLETE CALCULATION REPORT");
  lines.push(`Exported:     ${nowStr}`);
  lines.push("=========================================================================");
  if (birth.date || chartData?.date) lines.push(`Date:         ${birth.date || chartData?.date}`);
  if (birth.time || chartData?.time) lines.push(`Time:         ${birth.time || chartData?.time}`);
  if (birth.city || chartData?.place_name) lines.push(`Place:        ${birth.city || chartData?.place_name}`);
  if (birth.lat != null && birth.lon != null) {
    lines.push(`Coordinates:  ${Number(birth.lat).toFixed(4)}°, ${Number(birth.lon).toFixed(4)}° (TZ: ${birth.timezone_offset_hours ?? birth.tz ?? "?"})`);
  }
  lines.push(
    `Profile:      Ayanamsa=${profile.ayanamsa || "Lahiri"}, Node=${profile.node_type || "Mean"}, Houses=${profile.house_system || "WholeSign"}, DashaYear=${profile.dasha_year || "MeanSidereal365.256364"}, DashaStart=${profile.dasha_start || "birth"}${profile.d2_method != null ? `, D2=${Number(profile.d2_method) === 1 ? "UmaShambhu" : "Traditional(Le/Cn)"}` : ""}`,
  );
  lines.push("");

  // Birth Panchanga
  const p = chartData?.panchanga || chartData?.panchang;
  if (p) {
    lines.push("--- BIRTH PANCHANGA ---");
    if (p.sunrise) lines.push(`Sunrise:      ${p.sunrise}   Sunset: ${p.sunset || "-"}`);
    if (p.vara) lines.push(`Vara:         ${p.vara}`);
    if (p.tithi?.name) lines.push(`Tithi:        ${p.tithi.name}${p.tithi.paksha ? ` (${p.tithi.paksha})` : ""}`);
    if (p.nakshatra?.name) lines.push(`Nakshatra:    ${p.nakshatra.name}`);
    if (p.yoga?.name) lines.push(`Yoga:         ${p.yoga.name}`);
    if (p.karana?.name) lines.push(`Karana:       ${p.karana.name}`);
    if (p.rahu_kaal) lines.push(`Rahu Kaal:    ${p.rahu_kaal}`);
    if (p.yama_ganda || p.yamagandam) lines.push(`Yama Ganda:   ${p.yama_ganda || p.yamagandam}`);
    if (p.abhijit_muhurat) lines.push(`Abhijit:      ${p.abhijit_muhurat}`);
    if (p.brahma_muhurat || p.brahma_muhurta) lines.push(`Brahma Muh.:  ${p.brahma_muhurat || p.brahma_muhurta}`);
    lines.push("");
  }

  // Planetary Positions (D1)
  lines.push("--- PLANETARY POSITIONS (D1 RASI) ---");
  lines.push(`${"Body".padEnd(12)} ${"Sign".padEnd(13)} ${"Degree".padEnd(12)} ${"Nakshatra".padEnd(17)} ${"Pada".padEnd(5)} ${"House".padEnd(6)} Flags`);
  lines.push("-".repeat(76));
  if (lagna.sign) {
    lines.push(
      `${"Lagna".padEnd(12)} ${String(lagna.sign).padEnd(13)} ${fmtDeg(lagna.degree ?? lagna.sign_degree ?? lagna.longitude_deg).padEnd(12)} ${String(lagna.nakshatra || "-").padEnd(17)} ${String(lagna.nakshatra_pada ?? lagna.pada ?? "-").padEnd(5)} ${"1".padEnd(6)}`,
    );
  }
  const planetsObj = chartData?.planets;
  const planetList: Array<[string, any]> = Array.isArray(planetsObj)
    ? planetsObj.map((x: any) => [x.name || x.planet || "?", x])
    : planetsObj && typeof planetsObj === "object"
      ? Object.entries(planetsObj)
      : [];
  for (const [name, pl] of planetList) {
    const flags: string[] = [];
    if (pl.retrograde || pl.is_retrograde) flags.push("R");
    if (pl.combust || pl.is_combust) flags.push("C");
    if (pl.exalted) flags.push("Ex");
    if (pl.debilitated) flags.push("Db");
    lines.push(
      `${String(name).padEnd(12)} ${String(pl.sign || "-").padEnd(13)} ${fmtDeg(pl.degree ?? pl.sign_degree ?? pl.full_degree ?? pl.longitude_deg).padEnd(12)} ${String(pl.nakshatra || "-").padEnd(17)} ${String(pl.nakshatra_pada ?? pl.pada ?? "-").padEnd(5)} ${String(pl.house ?? "-").padEnd(6)} ${flags.join(",")}`,
    );
  }
  lines.push("");

  // Live Transits on Export Day
  const transitRows = flattenLiveTransits(liveTransits || chartData?.transits);
  if (transitRows.length > 0) {
    lines.push(`--- LIVE PLANETARY TRANSITS (GOCHARA) AS OF ${nowStr} ---`);
    lines.push(`${"Planet".padEnd(12)} ${"Sign".padEnd(13)} ${"Degree".padEnd(12)} ${"From Lagna".padEnd(11)} Flags`);
    for (const tp of transitRows) {
      lines.push(
        `${tp.name.padEnd(12)} ${tp.sign.padEnd(13)} ${fmtDeg(tp.deg).padEnd(12)} ${tp.house != null ? `H${tp.house}`.padEnd(11) : "-".padEnd(11)} ${tp.retro ? "R" : ""}`,
      );
    }
    lines.push("");
  }

  // Sade Sati
  if (chartData?.sade_sati) {
    const ss = chartData.sade_sati;
    lines.push(`--- SADE SATI ---`);
    lines.push(`Status: ${ss.active ? "ACTIVE" : "Inactive"}${ss.phase ? ` (${ss.phase})` : ""}${ss.saturn_sign ? ` | Transit Saturn: ${ss.saturn_sign}` : ""}`);
    lines.push("");
  }

  // Chara Karakas
  const ck = chartData?.jaimini?.chara_karakas || chartData?.chara_karakas;
  if (ck && ((Array.isArray(ck) && ck.length > 0) || (typeof ck === "object" && Object.keys(ck).length > 0))) {
    lines.push("--- JAIMINI CHARA KARAKAS ---");
    if (Array.isArray(ck)) {
      for (const k of ck) {
        lines.push(`${String(k.code || k.karaka || "?").padEnd(6)} ${k.planet || k.name || "?"}`);
      }
    } else {
      for (const [k, v] of Object.entries<any>(ck)) {
        lines.push(`${k.padEnd(10)} ${typeof v === "string" ? v : v?.planet || v?.code || JSON.stringify(v)}`);
      }
    }
    lines.push("");
  }

  // Upagrahas
  if (chartData?.upagrahas && typeof chartData.upagrahas === "object") {
    const entries = Object.entries<any>(chartData.upagrahas);
    if (entries.length > 0) {
      lines.push("--- UPAGRAHAS ---");
      for (const [k, u] of entries) {
        lines.push(`${k.padEnd(14)} ${String(u?.sign || "-").padEnd(5)} ${fmtDeg(u?.sign_degree ?? u?.longitude_deg).padEnd(12)} ${u?.nakshatra || "-"} (P${u?.nakshatra_pada ?? "-"}) H${u?.house ?? "-"}`);
      }
      lines.push("");
    }
  }

  // Special Lagnas
  const sl = chartData?.special_lagnas || chartData?.jaimini?.special_lagnas;
  if (sl && typeof sl === "object") {
    const entries = Object.entries<any>(sl);
    if (entries.length > 0) {
      lines.push("--- SPECIAL LAGNAS ---");
      for (const [k, v] of entries) {
        if (v && typeof v === "object") {
          const deg = v.sign_degree ?? v.longitude_deg;
          lines.push(`${k.padEnd(8)} ${String(v.sign || "-").padEnd(5)} ${deg != null ? fmtDeg(deg) : ""}${v.house_from_lagna != null ? ` (H${v.house_from_lagna})` : ""}`);
        }
      }
      lines.push("");
    }
  }

  // Sphutas
  const sp = chartData?.sphutas?.sphutas || chartData?.sphutas;
  if (sp && typeof sp === "object") {
    const entries = Object.entries<any>(sp).filter(([, v]) => v && typeof v === "object" && v.sign);
    if (entries.length > 0) {
      lines.push(`--- SPHUTAS${chartData?.sphutas?.gulika_source ? ` (Gulika: ${chartData.sphutas.gulika_source})` : ""} ---`);
      for (const [k, v] of entries) {
        lines.push(`${k.padEnd(16)} ${String(v.sign).padEnd(5)} ${fmtDeg(v.sign_degree ?? v.longitude_deg)}`);
      }
      lines.push("");
    }
  }

  // Shadbala
  const strength = chartData?.strength || {};
  const shadbala = strength.shadbala || chartData?.shadbala;
  if (shadbala && typeof shadbala === "object") {
    lines.push("--- SHADBALA ---");
    lines.push(`${"Planet".padEnd(10)} ${"Total".padEnd(9)} ${"Rupas".padEnd(7)} ${"Ratio".padEnd(7)} ${"Sthana".padEnd(8)} ${"Dig".padEnd(7)} ${"Kaala".padEnd(8)} ${"Cheshta".padEnd(8)} ${"Nais.".padEnd(7)} Drik`);
    for (const [k, v] of Object.entries<any>(shadbala)) {
      if (!v || typeof v !== "object") continue;
      lines.push(
        `${k.padEnd(10)} ${String(v.total_shashtiamsa ?? "-").padEnd(9)} ${String(v.total_rupas ?? "-").padEnd(7)} ${String(v.strength_ratio_raw ?? "-").padEnd(7)} ${String(v.sthana_bala ?? "-").padEnd(8)} ${String(v.dig_bala ?? "-").padEnd(7)} ${String(v.kaala_bala ?? "-").padEnd(8)} ${String(v.cheshta_bala ?? "-").padEnd(8)} ${String(v.naisargika_bala ?? "-").padEnd(7)} ${v.drik_bala ?? "-"}`,
      );
    }
    lines.push("");
  }

  // Vimshopaka Bala
  for (const [key, label] of [
    ["vimshopaka_shadvarga", "VIMSHOPAKA (SHAD VARGA - 6)"],
    ["vimshopaka_saptavarga", "VIMSHOPAKA (SAPTA VARGA - 7)"],
    ["vimshopaka_dasavarga", "VIMSHOPAKA (DASA VARGA - 10)"],
    ["vimshopaka_shodhasavarga", "VIMSHOPAKA (SHODASA VARGA - 16)"],
  ] as const) {
    const vb = strength[key];
    if (vb && typeof vb === "object" && Object.keys(vb).length > 0) {
      lines.push(`--- ${label} ---`);
      for (const [pl, v] of Object.entries<any>(vb)) {
        lines.push(`${pl.padEnd(10)} ${String(v?.score ?? v ?? "-").padEnd(8)} ${v?.amsa_name || ""}`);
      }
      lines.push("");
    }
  }

  // Ashtakavarga (BAV + SAV) — supports full sign names, short codes, and arrays
  const ash = chartData?.ashtakavarga;
  const bav = ash?.bav || ash?.bhinnashtakavarga;
  if (bav && typeof bav === "object") {
    lines.push("--- ASHTAKAVARGA (BAV & SAV) ---");
    lines.push(`${"Planet".padEnd(10)} ${SIGNS_SHORT.map((s) => s.padStart(3)).join("")}  Tot`);
    for (const [pl, row] of Object.entries<any>(bav)) {
      if (!row) continue;
      let sum = 0;
      let hasAny = false;
      const cells = SIGNS_SHORT.map((_, i) => {
        const v = readSignVal(row, i);
        if (v !== undefined) {
          sum += v;
          hasAny = true;
          return String(v).padStart(3);
        }
        return "  -";
      }).join("");
      lines.push(`${pl.padEnd(10)} ${cells}  ${hasAny ? String(sum).padStart(3) : "  -"}`);
    }
    const savRow = ash?.sav || ash?.sarvashtakavarga;
    if (savRow) {
      let sum = 0;
      const cells = SIGNS_SHORT.map((_, i) => {
        const v = readSignVal(savRow, i);
        if (v !== undefined) sum += v;
        return v !== undefined ? String(v).padStart(3) : "  -";
      }).join("");
      lines.push("-".repeat(52));
      lines.push(`${"SAV".padEnd(10)} ${cells}  ${String(sum).padStart(3)}`);
    }
    lines.push("");
  }

  // Vimshottari Dasha
  const vim = chartData?.vimshottari_timeline;
  if (Array.isArray(vim) && vim.length > 0) {
    lines.push("--- VIMSHOTTARI DASHA ---");
    for (const md of vim) {
      const start = String(md.start || md.start_date || "").slice(0, 10);
      const end = String(md.end || md.end_date || "").slice(0, 10);
      lines.push(`${String(md.lord || "?").padEnd(9)} ${start} .. ${end}`);
      if (Array.isArray(md.antardashas)) {
        const ads = md.antardashas
          .map((ad: any) => `${ad.lord}:${String(ad.start || ad.start_date || "").slice(0, 10)}`)
          .join("  ");
        lines.push(`   ${ads}`);
      }
    }
    lines.push("");
  }

  // Additional Dashas (Yogini, Ashtottari, Chara, Narayana, etc.)
  const extraDashas = chartData?.additional_dashas;
  if (extraDashas && typeof extraDashas === "object") {
    for (const [sysName, data] of Object.entries<any>(extraDashas)) {
      const periods = Array.isArray(data?.periods) ? data.periods : Array.isArray(data) ? data : [];
      if (periods.length === 0) continue;
      lines.push(`--- ${sysName.toUpperCase()} DASHA ---`);
      for (const md of periods.slice(0, 12)) {
        const s = String(md.start || md.start_date || "").slice(0, 10);
        const e = String(md.end || md.end_date || "").slice(0, 10);
        lines.push(`${String(md.lord || "?").padEnd(10)} ${s}${e ? ` .. ${e}` : ""}`);
      }
      lines.push("");
    }
  }

  // Divisional Charts
  const vargas = chartData?.divisional_charts;
  if (vargas && typeof vargas === "object") {
    lines.push("--- DIVISIONAL CHARTS (ALL 24 VARGAS) ---");
    for (const key of Object.keys(VARGA_INFO)) {
      const v = vargas[key];
      if (!v) continue;
      const vLagna = v.lagna?.sign || v.house_1?.sign || "-";
      let pStr = "";
      if (Array.isArray(v.planets)) {
        pStr = v.planets.map((x: any) => `${String(x.name || "").slice(0, 2)}:${x.sign}`).join(" ");
      }
      lines.push(`${key.padEnd(5)} Lagna=${String(vLagna).padEnd(4)} ${pStr}`);
    }
    lines.push("");
  }

  // Yogas (calculation facts only — UI interpretation copy is intentionally excluded)
  const yogas = chartData?.yogas;
  if (Array.isArray(yogas) && yogas.length > 0) {
    lines.push("--- YOGAS ---");
    for (const y of yogas) {
      const name = y?.name || y?.yoga || String(y);
      const planets = Array.isArray(y?.planets) ? y.planets.filter(Boolean).join(", ") : "";
      lines.push(`• ${name}${planets ? ` — Planets: ${planets}` : ""}`);
    }
    lines.push("");
  }

  // Doshas
  const doshas = chartData?.doshas;
  if (doshas && typeof doshas === "object") {
    lines.push("--- DOSHAS ---");
    for (const [k, v] of Object.entries<any>(doshas)) {
      if (typeof v === "boolean") {
        lines.push(`• ${k}: ${v ? "Present" : "Absent"}`);
      } else if (v && typeof v === "object") {
        const active = v.present ?? v.has_dosha ?? v.active;
        if (active !== undefined) {
          lines.push(`• ${k}: ${active ? "Present" : "Absent"}${v.severity ? ` (${v.severity})` : ""}`);
        }
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}

/** Download the formatted plain-text calculation report. */
export function downloadChartTxt(chartData: any, liveTransits?: any): void {
  const txt = buildChartTxtReport(chartData, liveTransits);
  triggerDownload(txt, `${safeName(chartData)}.txt`, "text/plain;charset=utf-8");
}

/** Open a clean printable report via hidden iframe (Save as PDF in any browser). */
export function printChartPdf(chartData: any, liveTransits?: any): void {
  const txt = buildChartTxtReport(chartData, liveTransits);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escHtml(safeName(chartData))}</title>
  <style>
    @page { margin: 14mm; }
    body { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 9.5px; line-height: 1.45; color: #1a1a1a; background: #fff; margin: 0; }
    pre { white-space: pre-wrap; word-break: break-word; margin: 0; }
    h1 { font-family: Georgia, serif; font-size: 16px; margin: 0 0 8px; border-bottom: 1px solid #b45309; padding-bottom: 4px; color: #78350f; }
  </style>
</head>
<body>
  <h1>Vedic Jyotish — Complete Calculation Sheet</h1>
  <pre>${escHtml(txt)}</pre>
</body>
</html>`);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1500);
  }, 250);
}
