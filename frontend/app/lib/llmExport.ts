import { sanitizeChartForAi } from "../components/ui/api";
import { buildChartTxtReport } from "./chartExport";

function parseDashaDate(s?: string): Date | null {
  if (!s) return null;
  const parts = s.trim().split(/[-/]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      return new Date(
        `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}T00:00:00Z`,
      );
    }
    return new Date(
      `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}T00:00:00Z`,
    );
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getDashaRange(d: any): { start: string; end: string } {
  return {
    start: String(d?.start || d?.start_date || ""),
    end: String(d?.end || d?.end_date || ""),
  };
}

function isDashaActive(d: any, now = new Date()): boolean {
  if (d?.is_current) return true;
  const { start, end } = getDashaRange(d);
  const st = parseDashaDate(start);
  const en = parseDashaDate(end);
  return Boolean(st && en && now >= st && now <= en);
}

function getKarakaPlanet(jaimini: any, code: string): string | undefined {
  const ck = jaimini?.chara_karakas;
  if (!ck) return undefined;
  if (Array.isArray(ck)) {
    const found = ck.find((k: any) => k?.code === code || k?.karaka === code);
    return found?.planet || found?.name;
  }
  if (ck[code]?.planet) return ck[code].planet;
  for (const [planet, val] of Object.entries<any>(ck)) {
    const karakaCode = typeof val === "string" ? val : val?.code || val?.karaka;
    if (karakaCode === code) return planet;
  }
  return undefined;
}

function isDoshaActive(value: any): boolean {
  if (typeof value === "boolean") return value;
  return Boolean(value?.present ?? value?.has_dosha ?? value?.active);
}

function formatDegree(value: any): string {
  const n = Number(value);
  return Number.isFinite(n) ? `${n.toFixed(2)}°` : "";
}

function clipText(value: any, max = 360): string {
  const text = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  const limit = Math.max(24, Math.trunc(max));
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

/**
 * Format the classical interpretations composed by the shared Rust
 * `jyotish-interpret` engine (planet-in-house, house-lord, Moon-sign,
 * yoga, dosha references) as prompt-ready context. All data comes from the
 * chart's own `interpretations` payload, so it stays chart-specific.
 */
export function buildClassicalInterpretationContext(
  sanitizedChart: any,
  options: { maxChars?: number; includeReferences?: boolean } = {},
): string {
  const s = sanitizedChart || {};
  const interp = s.interpretations;
  if (!interp || typeof interp !== "object") return "";
  const maxChars = options.maxChars ?? 360;
  const includeReferences = options.includeReferences ?? true;
  const lines: string[] = [];

  const moon = interp.moon_sign;
  if (moon && Array.isArray(moon.sections) && moon.sections.length > 0) {
    lines.push(`Moon sign (Janma Rasi: ${moon.sign || "?"}) classical tendencies:`);
    for (const sec of moon.sections) {
      const text = clipText(sec?.text, maxChars + 160);
      if (text) lines.push(`  - ${sec?.heading || "Tendency"}: ${text}`);
    }
  }

  if (interp.house_lords && typeof interp.house_lords === "object") {
    const lordLines = Object.entries<any>(interp.house_lords)
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([house, h]) => {
        const summary = clipText(h?.summary, maxChars);
        if (!summary) return "";
        const ref =
          includeReferences && h?.classical_reference
            ? ` Classical reference: ${clipText(h.classical_reference, maxChars + 100)}`
            : "";
        return `  - House ${house} (${h?.headline || h?.lord || "Lord"}): ${summary}${ref}`;
      })
      .filter(Boolean);
    if (lordLines.length > 0) lines.push("House-lord placements (D1):", ...lordLines);
  }

  if (interp.planets && typeof interp.planets === "object") {
    const planetLines = Object.entries<any>(interp.planets)
      .map(([name, p]) => {
        const summary = clipText(p?.summary, maxChars);
        if (!summary) return "";
        const modifiers =
          Array.isArray(p?.modifiers) && p.modifiers.length > 0
            ? ` Modifiers: ${clipText(p.modifiers.slice(0, 3).join("; "), Math.round(maxChars * 0.65))}.`
            : "";
        const ref = p?.classical_house_reference
          ? ` Classical placement reference: ${clipText(p.classical_house_reference, maxChars + 140)}`
          : "";
        return `  - ${p?.headline || name}: ${summary}${modifiers}${ref}`;
      })
      .filter(Boolean);
    if (planetLines.length > 0) lines.push("Planet-in-house interpretations (D1):", ...planetLines);
  }

  if (Array.isArray(s.yogas) && s.yogas.length > 0) {
    const yogaLines = s.yogas
      .filter((y: any) => y?.present !== false)
      .map((y: any) => {
        const result = clipText(y.result || y.description, maxChars);
        const rule = clipText(y.rule, Math.round(maxChars * 0.6));
        if (!result && !rule) return "";
        const parts = [result, rule ? `Formation: ${rule}` : ""].filter(Boolean);
        const planets =
          Array.isArray(y.planets) && y.planets.length > 0 ? ` (${y.planets.join(", ")})` : "";
        return `  - ${y.name || y.title || "Yoga"}${planets}: ${parts.join(" ")}`;
      })
      .filter(Boolean);
    if (yogaLines.length > 0) lines.push("Active yogas (classical reference):", ...yogaLines);
  }

  if (
    interp.doshas &&
    typeof interp.doshas === "object" &&
    s.doshas &&
    typeof s.doshas === "object"
  ) {
    const doshaKeyMap: Record<string, string> = {
      kala_sarpa: "kala_sarpa",
      manglik_lagna: "manglik",
      manglik_moon: "manglik",
      manglik_venus: "manglik",
      pitru: "pitru_dosha",
      guru_chandala: "guru_chandala",
      ganda_moola: "ganda_moola",
      kalathra_lagna: "kalathra",
      kalathra_moon: "kalathra",
      ghata: "ghata",
      shrapit: "shrapit",
    };
    const doshaLines: string[] = [];
    let manglikShown = false;
    const seenTexts = new Set<string>();
    for (const [rawKey, interpKey] of Object.entries(doshaKeyMap)) {
      const v = s.doshas?.[rawKey];
      const active = typeof v === "boolean" ? v : Boolean(v?.present ?? v?.has_dosha);
      if (!active) continue;
      if (interpKey === "manglik" && manglikShown) continue;
      const text = interp.doshas?.[interpKey];
      if (!text || seenTexts.has(text)) continue;
      if (interpKey === "manglik") manglikShown = true;
      seenTexts.add(text);
      const exceptionNote = v?.has_exceptions ? " (classical exception/cancellation present)" : "";
      doshaLines.push(
        `  - ${rawKey.replace(/_/g, " ")}${exceptionNote}: ${clipText(text, maxChars + 100)}`,
      );
    }
    if (doshaLines.length > 0) lines.push("Active dosha notes (not verdicts):", ...doshaLines);
  }

  if (interp.general_caution) {
    lines.push(`Interpretation caution: ${clipText(interp.general_caution, 420)}`);
  }
  return lines.join("\n");
}

/**
 * Domain-filtered classical context (used by tool calls for career, marriage,
 * wealth, health, education, children, property and spirituality).
 */
export function buildClassicalDomainContext(
  sanitizedChart: any,
  houses: number[],
  maxChars = 300,
): string {
  const s = sanitizedChart || {};
  const interp = s.interpretations;
  if (!interp || typeof interp !== "object") return "";
  const houseSet = new Set((houses || []).map((h) => Number(h)));
  const lines: string[] = [];

  const moon = interp.moon_sign;
  if (moon && Array.isArray(moon.sections) && moon.sections.length > 0) {
    lines.push(`Janma Rasi (Moon in ${moon.sign || "?"}) tendencies:`);
    for (const sec of moon.sections) {
      const text = clipText(sec?.text, maxChars);
      if (text) lines.push(`  - ${sec?.heading || "Tendency"}: ${text}`);
    }
  }

  const houseLords = interp.house_lords;
  if (houseLords && typeof houseLords === "object") {
    for (const h of Array.from(houseSet).sort((a, b) => a - b)) {
      const lord = houseLords[String(h)];
      if (!lord) continue;
      const summary = clipText(lord.summary, maxChars);
      const ref = lord.classical_reference
        ? ` Classical reference: ${clipText(lord.classical_reference, maxChars + 80)}`
        : "";
      lines.push(
        `  - Lord of House ${h} (${lord.headline || lord.lord || ""}): ${summary}${ref}`,
      );
    }
  }

  const planets = interp.planets;
  if (planets && typeof planets === "object") {
    for (const [name, p] of Object.entries<any>(planets)) {
      if (!houseSet.has(Number(p?.house))) continue;
      const summary = clipText(p?.summary, maxChars);
      const ref = p?.classical_house_reference
        ? ` Classical placement reference: ${clipText(p.classical_house_reference, maxChars + 100)}`
        : "";
      lines.push(`  - ${p?.headline || name}: ${summary}${ref}`);
    }
  }

  const doshas = interp.doshas;
  if (doshas && typeof doshas === "object" && s.doshas && typeof s.doshas === "object") {
    const relevant: Array<[string, string]> = [
      ["kala_sarpa", "kala_sarpa"],
      ["manglik_lagna", "manglik"],
      ["pitru", "pitru_dosha"],
      ["guru_chandala", "guru_chandala"],
      ["ganda_moola", "ganda_moola"],
      ["kalathra_lagna", "kalathra"],
      ["ghata", "ghata"],
      ["shrapit", "shrapit"],
    ];
    for (const [rawKey, interpKey] of relevant) {
      const v = s.doshas?.[rawKey];
      const active = typeof v === "boolean" ? v : Boolean(v?.present ?? v?.has_dosha);
      if (!active) continue;
      const text = doshas[interpKey];
      if (!text) continue;
      const exceptionNote = v?.has_exceptions ? " (classical exception/cancellation present)" : "";
      lines.push(
        `  - Dosha note — ${rawKey.replace(/_/g, " ")}${exceptionNote}: ${clipText(text, maxChars)}`,
      );
    }
  }

  return lines.join("\n");
}

/**
 * Build a comprehensive, privacy-safe, structured Vedic chart summary
 * (used by Gemini Edge streaming, Copy-for-AI, and external LLM links).
 */
export function buildStructuredChartContext(chart: any): {
  contextText: string;
  currentMaha: string;
  currentAntar: string;
} {
  const s = sanitizeChartForAi(chart || {});
  const analysisDate = new Date().toUTCString();
  const lines: string[] = [`Analysis Date/Time (Current Reference): ${analysisDate}`];

  if (s.birth_date) {
    lines.push(`Subject Chronological Context: Date of Birth: ${s.birth_date}`);
  }
  if (s.profile) {
    lines.push(
      `Calculation Profile: Ayanamsa=${s.profile.ayanamsa || "Lahiri"}, Node=${s.profile.node_type || "Mean"}, Houses=${s.profile.house_system || "WholeSign"}, DashaYear=${s.profile.dasha_year || "MeanSidereal365.256364"}, DashaStart=${s.profile.dasha_start || "birth"}${s.profile.d2_method != null ? `, D2Method=${Number(s.profile.d2_method) === 1 ? "Uma Shambhu" : "Traditional Le/Cn"}` : ""}`,
    );
  }
  if (s.ascendant?.sign) {
    lines.push(
      `Ascendant (Lagna): ${s.ascendant.sign} (${Number(s.ascendant.degree || 0).toFixed(2)}°)`,
    );
  }
  const moonSign = s.moon_intelligence?.sign || s.moon_intelligence?.rashi || "?";
  const moonNak = s.moon_intelligence?.nakshatra || "?";
  const moonPada = s.moon_intelligence?.pada || 1;
  const moonStrength = s.moon_intelligence?.strength
    ? ` (${s.moon_intelligence.strength})`
    : s.moon_intelligence?.paksha_bala != null
      ? ` (Paksha Bala: ${s.moon_intelligence.paksha_bala})`
      : "";
  lines.push(`Moon: ${moonSign} in ${moonNak} Pada ${moonPada}${moonStrength}`);

  if (s.panchanga) {
    const p = s.panchanga;
    lines.push(
      `Birth Panchanga: Vara=${p.vara || "?"}, Tithi=${p.tithi?.name || "?"}, Nakshatra=${p.nakshatra?.name || "?"}, Yoga=${p.yoga?.name || "?"}, Karana=${p.karana?.name || "?"}`,
    );
  }

  // Full Vimshottari Dasha Timeline (all 9 Mahadashas + Antardashas + active Pratyantardashas)
  let currentMaha = "Unknown";
  let currentAntar = "Unknown";
  if (Array.isArray(s.vimshottari_timeline) && s.vimshottari_timeline.length > 0) {
    const now = new Date();
    const getStart = (d: any) => d?.start || d?.start_date || "";
    const getEnd = (d: any) => d?.end || d?.end_date || "";
    const isRangeActive = (d: any) => isDashaActive(d, now);

    const activeIdx = s.vimshottari_timeline.findIndex(isRangeActive);
    const active = activeIdx >= 0 ? s.vimshottari_timeline[activeIdx] : s.vimshottari_timeline[0];

    if (active) {
      currentMaha = `${active.lord} (${getStart(active)} - ${getEnd(active)})`;
      if (Array.isArray(active.antardashas)) {
        const curAd = active.antardashas.find(isRangeActive);
        if (curAd) {
          currentAntar = `${curAd.lord} (${getStart(curAd)} - ${getEnd(curAd)})`;
        }
      }
    }

    lines.push(`Current Running Period: Maha Dasha: ${currentMaha} | Antar Dasha: ${currentAntar}`);
    lines.push("", "Full Vimshottari Dasha Timeline from Birth (Mahadashas & Antardashas):");
    s.vimshottari_timeline.forEach((md: any, idx: number) => {
      const marker = idx === activeIdx ? " [ACTIVE]" : "";
      lines.push(`  - ${md.lord}: ${getStart(md)} to ${getEnd(md)}${marker}`);

      // Include all Antardashas for every Mahadasha from birth date
      if (Array.isArray(md.antardashas)) {
        for (const ad of md.antardashas) {
          const adActive = idx === activeIdx && isRangeActive(ad);
          lines.push(
            `      • ${md.lord}/${ad.lord}: ${getStart(ad)} to ${getEnd(ad)}${adActive ? " [ACTIVE]" : ""}`,
          );
          if (adActive && Array.isArray(ad.pratyantardashas)) {
            const padStr = ad.pratyantardashas
              .map(
                (pad: any) =>
                  `${pad.lord} (${getStart(pad)}..${getEnd(pad)}${isRangeActive(pad) ? "*" : ""})`,
              )
              .join(", ");
            if (padStr) {
              lines.push(`        Pratyantardashas: ${padStr}`);
            }
          }
        }
      }
    });
  }

  // Jaimini Chara Dasha (server-side / Rasi dasha)
  if (Array.isArray(s.chara_dasha?.periods) && s.chara_dasha.periods.length > 0) {
    lines.push("", "Jaimini Chara Dasha (Rasi periods):");
    for (const period of s.chara_dasha.periods) {
      const st = period.start_date || period.start || "";
      const en = period.end_date || period.end || "";
      const active = isDashaActive(period);
      const dur = period.duration_years != null ? ` (${period.duration_years}y)` : "";
      lines.push(
        `  - ${period.sign || period.lord}${dur}: ${st} to ${en || "—"}${active ? " [ACTIVE]" : ""}`,
      );
    }
  }

  // Additional Dasha systems computed by the Rust engine
  if (s.additional_dashas && typeof s.additional_dashas === "object") {
    const extraSections: string[] = [];
    for (const [system, data] of Object.entries<any>(s.additional_dashas)) {
      const periods = Array.isArray(data?.periods) ? data.periods : [];
      if (periods.length === 0) continue;
      extraSections.push(`  ${system} Dasha:`);
      for (const md of periods) {
        const { start, end } = getDashaRange(md);
        const active = isDashaActive(md);
        let activeAd = "";
        if (active && Array.isArray(md.antardashas)) {
          const ad = md.antardashas.find((x: any) => isDashaActive(x));
          if (ad) {
            const r = getDashaRange(ad);
            activeAd = ` | Active Antardasha: ${ad.lord} (${r.start} to ${r.end || "—"})`;
          }
        }
        extraSections.push(
          `    - ${md.lord}: ${start} to ${end || "—"}${active ? " [ACTIVE]" : ""}${activeAd}`,
        );
      }
    }
    if (extraSections.length > 0) {
      lines.push("", "Additional Dasha Systems:", ...extraSections);
    }
  }

  // D1 Planetary Table with exact degrees
  const degreeMap: Record<string, number> = {};
  if (s.chart_data && typeof s.chart_data === "object") {
    for (const h of Object.values(s.chart_data) as any[]) {
      for (const p of h?.planets || []) {
        if (p?.name && typeof p.full_degree === "number") {
          degreeMap[p.name] = p.full_degree;
        }
      }
    }
  }

  if (Array.isArray(s.planetary_table) && s.planetary_table.length > 0) {
    lines.push("", "Planetary Positions (D1 Rasi):");
    for (const p of s.planetary_table) {
      const degStr =
        typeof degreeMap[p.name] === "number" ? ` ${(degreeMap[p.name] % 30).toFixed(2)}°` : "";
      const flags = [
        p.retrograde ? "Retrograde" : "",
        p.combust ? "Combust" : "",
        p.chara_karaka ? `Karaka: ${p.chara_karaka}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      lines.push(
        `  ${p.name}: ${p.sign}${degStr} (House ${p.house}, ${p.dignity}, Nakshatra: ${p.nakshatra} Pada ${p.pada}, Navamsa: ${p.navamsa_sign}${flags ? `, ${flags}` : ""})`,
      );
    }
  }

  // D1 House-by-House Summary
  if (s.chart_data && typeof s.chart_data === "object") {
    const houseSummaries: string[] = [];
    for (let h = 1; h <= 12; h++) {
      const hd = s.chart_data[`house_${h}`];
      if (!hd) continue;
      const pNames = (hd.planets || []).map((p: any) => p?.name).filter(Boolean);
      houseSummaries.push(`H${h}(${hd.sign}): ${pNames.length ? pNames.join(",") : "Empty"}`);
    }
    if (houseSummaries.length > 0) {
      lines.push("", `D1 Houses: ${houseSummaries.join(" | ")}`);
    }
  }

  // Navamsa Chart (D9)
  if (s.navamsa_chart && typeof s.navamsa_chart === "object") {
    const navLagna = s.navamsa_chart.house_1?.sign || "?";
    lines.push("", `Navamsa Chart (D9) — Navamsa Lagna: ${navLagna}:`);
    for (let h = 1; h <= 12; h++) {
      const houseObj = s.navamsa_chart[`house_${h}`];
      if (!houseObj) continue;
      const planets = Array.isArray(houseObj.planets)
        ? houseObj.planets.map((p: any) => (typeof p === "string" ? p : p?.name)).filter(Boolean)
        : [];
      lines.push(
        `  House ${h} (${houseObj.sign}): ${planets.length > 0 ? planets.join(", ") : "Empty"}`,
      );
    }
  }

  // Key Divisional Charts (Vargas: D2, D3, D4, D7, D10, D12, D16, D20, D24, D30, D60)
  const vargaKeys = ["D2", "D3", "D4", "D7", "D10", "D12", "D16", "D20", "D24", "D30", "D60"];
  const vargaLines: string[] = [];
  for (const vk of vargaKeys) {
    const chartGrid = s.divisional_charts?.[vk];
    const vPlanets = s.divisional_planets?.[vk];
    if (chartGrid && typeof chartGrid === "object" && chartGrid.house_1?.sign) {
      const lagnaSign = chartGrid.house_1.sign;
      const occupied: string[] = [];
      for (let h = 1; h <= 12; h++) {
        const hd = chartGrid[`house_${h}`];
        if (!hd) continue;
        const pList = Array.isArray(hd.planets)
          ? hd.planets.map((p: any) => (typeof p === "string" ? p : p?.name)).filter(Boolean)
          : [];
        if (pList.length > 0) {
          occupied.push(`H${h}(${hd.sign}):${pList.join(",")}`);
        }
      }
      if (occupied.length > 0) {
        vargaLines.push(`  ${vk} (Lagna ${lagnaSign}): ${occupied.join(" | ")}`);
        continue;
      }
    }
    if (Array.isArray(vPlanets)) {
      const items = vPlanets
        .filter((row: any) => row?.name && row?.sign)
        .map((row: any) => `${row.name}:${row.sign}`);
      if (items.length > 0) vargaLines.push(`  ${vk}: ${items.join(", ")}`);
    } else if (vPlanets && typeof vPlanets === "object") {
      const items = Object.entries(vPlanets).map(([planet, sign]) => `${planet}:${sign}`);
      if (items.length > 0) vargaLines.push(`  ${vk}: ${items.join(", ")}`);
    }
  }
  if (vargaLines.length > 0) {
    lines.push("", "Key Divisional Charts (Vargas):", ...vargaLines);
  }

  // Planetary Strength (Shadbala) & House Strength (Bhava Bala)
  if (s.shadbala?.planet_balas && typeof s.shadbala.planet_balas === "object") {
    const sbLines: string[] = [];
    for (const [planet, b] of Object.entries<any>(s.shadbala.planet_balas)) {
      const ratio = Number(b?.strength_ratio ?? b?.strength_ratio_raw ?? 0);
      sbLines.push(
        `  ${planet}: ${Number(b?.total_rupas || 0).toFixed(2)} Rupas (${ratio.toFixed(2)}x required; Sthana=${Number(b?.sthana_bala || 0).toFixed(0)}, Dig=${Number(b?.dig_bala || 0).toFixed(0)}, Kaala=${Number(b?.kaala_bala || 0).toFixed(0)}, Cheshta=${Number(b?.cheshta_bala || 0).toFixed(0)}, Naisargika=${Number(b?.naisargika_bala || 0).toFixed(0)}, Drik=${Number(b?.drik_bala || 0).toFixed(0)})`,
      );
    }
    if (sbLines.length > 0) lines.push("", "Shadbala (Planetary Strength):", ...sbLines);
  }
  if (Array.isArray(s.bhava_bala) && s.bhava_bala.length === 12) {
    lines.push(
      "",
      `Bhava Bala (House 1-12, Shashtiamsas): ${s.bhava_bala
        .map((v: any, i: number) => `H${i + 1}:${Number(v).toFixed(0)}`)
        .join(", ")}`,
    );
  }
  if (s.strength && typeof s.strength === "object") {
    const strength = s.strength;
    const vimshopakaSets: Array<[string, string]> = [
      ["vimshopaka_shadvarga", "Shadvarga"],
      ["vimshopaka_saptavarga", "Saptavarga"],
      ["vimshopaka_dasavarga", "Dasavarga"],
      ["vimshopaka_shodhasavarga", "Shodhasavarga"],
    ];
    const vimshopakaPlanets = [
      "Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu", "Ketu",
    ].filter((planet) =>
      vimshopakaSets.some(([key]) => strength[key]?.[planet]),
    );
    if (vimshopakaPlanets.length > 0) {
      lines.push("", "Vimshopaka Bala (varga-weighted scores):");
      for (const planet of vimshopakaPlanets) {
        const parts = vimshopakaSets
          .map(([key, label]) => {
            const row = strength[key]?.[planet];
            return row ? `${label}=${Number(row.score ?? 0).toFixed(2)}` : "";
          })
          .filter(Boolean);
        if (parts.length > 0) lines.push(`  ${planet}: ${parts.join(", ")}`);
      }
    }
    const balaKeys: Array<[string, string]> = [
      ["panchavargeeya_bala", "Panchavargeeya"],
      ["dwadasavargeeya_bala", "Dwadasavargeeya"],
      ["harsha_bala", "Harsha"],
    ];
    const balaLines: string[] = [];
    for (const [key, label] of balaKeys) {
      const map = strength[key];
      if (!map || typeof map !== "object") continue;
      const entries = Object.entries<any>(map).map(
        ([planet, val]) => `${planet}:${Number(val).toFixed(2)}`,
      );
      if (entries.length > 0) balaLines.push(`  ${label}: ${entries.join(", ")}`);
    }
    if (Array.isArray(strength.bhava_drishti_bala) && strength.bhava_drishti_bala.length > 0) {
      balaLines.push(
        `  Bhava Drishti Bala: ${strength.bhava_drishti_bala
          .map((r: any) => `H${r.house}:${Number(r.value).toFixed(2)}`)
          .join(", ")}`,
      );
    }
    if (balaLines.length > 0) lines.push("", "Additional Balas:", ...balaLines);
  }

  // Bhava Chalit spans
  if (Array.isArray(s.bhava_chalit?.houses) && s.bhava_chalit.houses.length > 0) {
    lines.push("", "Bhava Chalit (KN Rao Bhava Madhya Spans):");
    for (const h of s.bhava_chalit.houses) {
      const fmt = (p: any) =>
        p?.sign ? `${p.sign} ${Number(p.sign_degree ?? 0).toFixed(2)}°` : "?";
      lines.push(
        `  House ${h.house}: Begin ${fmt(h.begin)} | Madhya ${fmt(h.madhya)} | End ${fmt(h.end)} | Planets: ${(h.planets || []).join(", ") || "None"}`,
      );
    }
  }

  // Longevity classification (calculation data only)
  if (s.longevity && typeof s.longevity === "object") {
    const cls = s.longevity.life_span_classification;
    if (cls?.name) {
      lines.push(
        "",
        `Longevity Classification (Ayurdaya, calculation data only): ${cls.name} (code ${cls.code ?? "?"}, mode ${s.longevity.mode || "Intended"})`,
      );
    }
  }

  // Ashtakavarga: SAV 12-sign bindus + BAV planet x sign grid
  if (s.ashtakavarga && typeof s.ashtakavarga === "object") {
    const zodiac = [
      "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
      "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
    ];
    const shortCodes: Record<string, string> = {
      Aries: "Ar", Taurus: "Ta", Gemini: "Ge", Cancer: "Cn", Leo: "Le", Virgo: "Vi",
      Libra: "Li", Scorpio: "Sc", Sagittarius: "Sg", Capricorn: "Cp", Aquarius: "Aq", Pisces: "Pi",
    };
    const sav = s.ashtakavarga.sav || {};
    const savParts = zodiac.map((sign, idx) => {
      const val =
        sav[sign] ??
        sav[shortCodes[sign]] ??
        (Array.isArray(s.ashtakavarga.sarvashtakavarga)
          ? s.ashtakavarga.sarvashtakavarga[idx]
          : 0);
      return `${sign}:${val}`;
    });
    lines.push("", `Ashtakavarga SAV (Sarvashtakavarga bindus by sign): ${savParts.join(", ")}`);
    const bav = s.ashtakavarga.bav;
    if (bav && typeof bav === "object") {
      lines.push("Ashtakavarga BAV (Bhinnashtakavarga bindus by sign):");
      for (const planet of ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"]) {
        const row = bav[planet];
        if (!row) continue;
        const parts = zodiac.map(
          (sign) => `${shortCodes[sign]}:${row[sign] ?? row[shortCodes[sign]] ?? 0}`,
        );
        lines.push(`  ${planet}: ${parts.join(", ")}`);
      }
    }
    if (s.ashtakavarga.sodhana_pindas && typeof s.ashtakavarga.sodhana_pindas === "object") {
      const pindas = Object.entries<any>(s.ashtakavarga.sodhana_pindas).map(
        ([planet, p]) =>
          `${planet}(Rasi=${p?.rasi_pinda ?? 0}, Graha=${p?.graha_pinda ?? 0}, Sodhya=${p?.sodhya_pinda ?? 0})`,
      );
      if (pindas.length > 0) lines.push(`Sodhana Pindas: ${pindas.join("; ")}`);
    }
  }

  // Upagrahas & Sphutas
  if (s.upagrahas && typeof s.upagrahas === "object" && Object.keys(s.upagrahas).length > 0) {
    const upLines = Object.entries<any>(s.upagrahas).map(([name, u]) => {
      const deg = formatDegree(u?.sign_degree ?? (Number(u?.longitude_deg) || 0) % 30);
      const nak = u?.nakshatra ? `, ${u.nakshatra}${u?.nakshatra_pada ? ` P${u.nakshatra_pada}` : ""}` : "";
      const house = u?.house != null ? `, House ${u.house}` : "";
      return `  ${name}: ${u?.sign || "?"} ${deg}${house}${nak}${u?.source ? ` [${u.source}]` : ""}`;
    });
    lines.push("", "Upagrahas:", ...upLines);
  }
  if (s.sphutas && typeof s.sphutas === "object" && Object.keys(s.sphutas).length > 0) {
    const sphLines = Object.entries<any>(s.sphutas).map(([name, v]) => {
      const deg = formatDegree(v?.sign_degree ?? (Number(v?.longitude_deg) || 0) % 30);
      const nak = v?.nakshatra ? `, ${v.nakshatra}${v?.nakshatra_pada ? ` P${v.nakshatra_pada}` : ""}` : "";
      return `  ${name}: ${v?.sign || "?"} ${deg}${nak}`;
    });
    lines.push("", "Sphutas:", ...sphLines);
  }

  // Planetary Aspects (Graha Drishti & Rasi Drishti) & Planetary Wars (Graha Yuddha)
  if (s.aspects?.graha_drishti && typeof s.aspects.graha_drishti === "object") {
    const drishtiLines = Object.entries<any>(s.aspects.graha_drishti).map(
      ([planet, d]) =>
        `  ${planet} -> houses [${(d.aspected_houses || []).join(",")}]${d.aspected_planets?.length ? ` & planets [${d.aspected_planets.join(",")}]` : ""}`,
    );
    if (drishtiLines.length > 0) {
      lines.push("", "Planetary Aspects (Graha Drishti):", ...drishtiLines);
    }
  }
  if (s.aspects?.rasi_drishti && typeof s.aspects.rasi_drishti === "object") {
    const rasiLines = Object.entries<any>(s.aspects.rasi_drishti).map(
      ([sign, d]) =>
        `  ${sign} -> signs [${(d.aspected_signs || []).join(",")}]${d.aspected_planets?.length ? ` & planets [${d.aspected_planets.join(",")}]` : ""}`,
    );
    if (rasiLines.length > 0) {
      lines.push("Sign Aspects (Rasi Drishti):", ...rasiLines);
    }
  }

  if (Array.isArray(s.graha_yuddha) && s.graha_yuddha.length > 0) {
    lines.push(
      "",
      `Planetary Wars (Graha Yuddha): ${s.graha_yuddha
        .map((g: any) => `${g.planet_1} vs ${g.planet_2} (Winner: ${g.winner})`)
        .join(", ")}`,
    );
  }

  // Yogas
  if (Array.isArray(s.yogas) && s.yogas.length > 0) {
    const activeYogas = s.yogas
      .filter((y: any) => y.present !== false)
      .map(
        (y: any) =>
          `  ${y.name}${y.type || y.category ? ` (${y.type || y.category})` : ""}: ${y.description || ""}`,
      );
    if (activeYogas.length > 0) {
      lines.push("", "Yogas Detected:", ...activeYogas);
    }
  }

  // Doshas (aligned with vedic_core::models::DoshaResponse)
  if (s.doshas && typeof s.doshas === "object") {
    const dList: string[] = [];
    const doshaEntries: Array<[string, string]> = [
      ["manglik_lagna", "Manglik Dosha (Lagna)"],
      ["manglik_moon", "Manglik Dosha (Moon)"],
      ["manglik_venus", "Manglik Dosha (Venus)"],
      ["kala_sarpa", "Kala Sarpa Dosha"],
      ["pitru", "Pitru Dosha"],
      ["guru_chandala", "Guru Chandala Dosha"],
      ["kalathra_lagna", "Kalathra Dosha (Lagna)"],
      ["kalathra_moon", "Kalathra Dosha (Moon)"],
      ["ganda_moola", "Ganda Moola Dosha"],
      ["ghata", "Ghata Dosha"],
      ["shrapit", "Shrapit Dosha"],
    ];
    for (const [key, label] of doshaEntries) {
      const d = s.doshas[key];
      if (isDoshaActive(d)) {
        const extra = d?.severity || d?.type || d?.description || "";
        const exceptions = d?.has_exceptions ? " (cancelled by exception)" : "";
        dList.push(extra ? `${label}: ${extra}${exceptions}` : `${label}${exceptions}`);
      }
    }
    if (dList.length > 0) {
      lines.push("", "Doshas:", ...dList.map((d) => `  - ${d}`));
    }
  }

  // Chart-specific classical interpretations from the shared Rust engine.
  const classicalContext = buildClassicalInterpretationContext(s, { maxChars: 340 });
  if (classicalContext) {
    lines.push(
      "",
      "Classical Interpretations (shared Rust jyotish-interpret engine — integrate with the calculated placement, dignity, Shadbala, aspects, varga and dasha; treat as general tendencies, not verdicts):",
      classicalContext,
    );
  }

  // Full Jaimini (Karakas, Arudhas, special lagnas, Karakamsha)
  if (s.jaimini && typeof s.jaimini === "object") {
    const ak = getKarakaPlanet(s.jaimini, "AK") || s.jaimini.atmakaraka;
    const amk = getKarakaPlanet(s.jaimini, "AmK");
    const bk = getKarakaPlanet(s.jaimini, "BK");
    const mk = getKarakaPlanet(s.jaimini, "MK");
    const pik = getKarakaPlanet(s.jaimini, "PiK");
    const pk = getKarakaPlanet(s.jaimini, "PK");
    const gk = getKarakaPlanet(s.jaimini, "GK");
    const dk = getKarakaPlanet(s.jaimini, "DK");
    const al = s.jaimini.arudha_lagna?.sign;
    const ul = s.jaimini.upapada_lagna?.sign;
    const kl = s.jaimini.karakamsha_lagna?.sign || s.jaimini.karakamsa?.sign;
    const jParts = [
      ak ? `Atmakaraka(AK): ${ak}` : "",
      amk ? `Amatyakaraka(AmK): ${amk}` : "",
      bk ? `Bhratrukaraka(BK): ${bk}` : "",
      mk ? `Matrukaraka(MK): ${mk}` : "",
      pik ? `Pitrukaraka(PiK): ${pik}` : "",
      pk ? `Putrakaraka(PK): ${pk}` : "",
      gk ? `Gnatikaraka(GK): ${gk}` : "",
      dk ? `Darakaraka(DK): ${dk}` : "",
      al ? `Arudha Lagna(AL): ${al}${s.jaimini.arudha_lagna?.house ? ` (H${s.jaimini.arudha_lagna.house})` : ""}` : "",
      ul ? `Upapada Lagna(UL): ${ul}${s.jaimini.upapada_lagna?.house ? ` (H${s.jaimini.upapada_lagna.house})` : ""}` : "",
      kl ? `Karakamsha Lagna(KL): ${kl}` : "",
    ].filter(Boolean);
    if (jParts.length > 0) {
      lines.push("", `Jaimini Indicators: ${jParts.join(" | ")}`);
    }
    if (s.jaimini.arudhas && typeof s.jaimini.arudhas === "object") {
      const arudhaParts = Object.entries<any>(s.jaimini.arudhas)
        .sort((a, b) => Number(a[0].replace(/\D/g, "")) - Number(b[0].replace(/\D/g, "")))
        .map(([key, v]) => `${key}:${v?.sign || "?"}${v?.house_from_lagna ? `(H${v.house_from_lagna})` : ""}`);
      if (arudhaParts.length > 0) lines.push(`Arudha Padas: ${arudhaParts.join(", ")}`);
    }
  }

  // Argala & Virodhargala
  if (s.argala?.house_argalas && typeof s.argala.house_argalas === "object") {
    const argLines: string[] = [];
    for (const [house, details] of Object.entries<any>(s.argala.house_argalas)) {
      const aList = (details?.argala_contributors || [])
        .map((c: any) => `${c.planet_name}(H${c.argala_house})`)
        .join(",");
      const vList = (details?.virodhargala_contributors || [])
        .map((c: any) => `${c.planet_name}(H${c.argala_house})`)
        .join(",");
      argLines.push(
        `  House ${house}: Argala=[${aList || "none"}] Virodhargala=[${vList || "none"}] -> ${details?.net_argala_status || "Neutral"}`,
      );
    }
    if (argLines.length > 0) lines.push("", "Argala & Virodhargala:", ...argLines);
  }

  if (s.sade_sati && (s.sade_sati.is_active || s.sade_sati.active)) {
    lines.push(
      "",
      `Sade Sati: Active (${s.sade_sati.phase || "Phase ongoing"}; Saturn in ${s.sade_sati.saturn_sign || "?"} from natal Moon ${s.sade_sati.moon_sign || "?"})`,
    );
  } else if (s.sade_sati && s.sade_sati.saturn_sign) {
    lines.push(
      "",
      `Sade Sati: Not active (Saturn transiting ${s.sade_sati.saturn_sign} relative to natal Moon ${s.sade_sati.moon_sign || "?"})`,
    );
  }

  return {
    contextText: lines.join("\n"),
    currentMaha,
    currentAntar,
  };
}

/**
 * Build a complete prompt for external AI apps (ChatGPT, Claude, Gemini).
 */
export function buildExternalLlmPrompt(chart: any, question?: string): string {
  const { contextText } = buildStructuredChartContext(chart);
  const q =
    question && question.trim()
      ? question.trim()
      : "Please provide a holistic analysis covering personality, career, relationships, wealth, health indicators, and current Dasha timing.";

  const ayanamsa = chart?.profile?.ayanamsa || "Lahiri";
  const sanitized = sanitizeChartForAi(chart || {});
  const fullSheet = buildChartTxtReport(sanitized, chart?.live_transits || chart?.transits);
  return [
    `You are an expert Parashari Vedic Astrologer (Jyotishi). Analyze the following astronomically verified birth chart (${ayanamsa} Ayanamsa, Swiss Ephemeris via Rust jyotish engine).`,
    "",
    "### Interpretation Guidance",
    "Ground every planet-in-house, house-lord, yoga, dosha and Janma Rasi statement in the Classical Interpretations section and the calculated chart data below. Integrate those references with the actual dignity, Shadbala, aspects, divisional charts and dasha; treat classical reference passages as general tendencies rather than verdicts, and never invent placements not present in the data.",
    "",
    contextText,
    "",
    "### Full Calculation Sheet (All 24 Vargas, Ashtakavarga BAV/SAV, Shadbala, Sphutas, Transits)",
    fullSheet,
    "",
    "### Question",
    q,
  ].join("\n");
}

