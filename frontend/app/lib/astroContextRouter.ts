import { sanitizeChartForAi } from "../components/ui/api";
import {
  computeClientExtraDasha,
  computeClientTransits,
  normalizeDashaResponse,
  setWasmBaseUrl,
} from "./ephemeris/engine";
import { ALL_DASHA_SYSTEMS, canonicalDashaSystemName } from "./dashaSystems";
import {
  buildClassicalDomainContext,
  buildClassicalInterpretationContext,
} from "./llmExport";

const ZODIAC_SIGNS = [
  "Aries",
  "Taurus",
  "Gemini",
  "Cancer",
  "Leo",
  "Virgo",
  "Libra",
  "Scorpio",
  "Sagittarius",
  "Capricorn",
  "Aquarius",
  "Pisces",
];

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

function getStart(d: any): string {
  return d?.start || d?.start_date || "";
}

function getEnd(d: any): string {
  return d?.end || d?.end_date || "";
}

function isRangeActive(d: any, now = new Date()): boolean {
  if (d?.is_current) return true;
  const st = parseDashaDate(getStart(d));
  const en = parseDashaDate(getEnd(d));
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

const EXTRA_DASHA_NAMES = ["Yogini", "Ashtottari", "Kalachakra", "Narayana"];
const ZODIAC_SHORT: Record<string, string> = {
  Aries: "Ar", Taurus: "Ta", Gemini: "Ge", Cancer: "Cn", Leo: "Le", Virgo: "Vi",
  Libra: "Li", Scorpio: "Sc", Sagittarius: "Sg", Capricorn: "Cp", Aquarius: "Aq", Pisces: "Pi",
};

function formatDashaSystemBlock(label: string, data: any): string {
  const periods = Array.isArray(data?.periods) ? data.periods : [];
  if (periods.length === 0) return "";
  const now = new Date();
  const lines = [`${label}:`];
  for (const md of periods) {
    const st = getStart(md);
    const en = getEnd(md);
    const act = isRangeActive(md, now) ? " [ACTIVE]" : "";
    let adStr = "";
    if (act && Array.isArray(md.antardashas)) {
      const activeAd = md.antardashas.find((ad: any) => isRangeActive(ad, now));
      if (activeAd) {
        adStr = ` | Active Antardasha: ${activeAd.lord} (${getStart(activeAd)} to ${getEnd(activeAd) || "—"})`;
      }
    }
    lines.push(`  - ${md.lord}: ${st} to ${en || "—"}${act}${adStr}`);
  }
  return lines.join("\n");
}

function findExtraDashaKey(additional: any, systemRaw: string): string | undefined {
  if (!additional || typeof additional !== "object") return undefined;
  const wanted = systemRaw.toLowerCase().replace(/[\s_-]+/g, "");
  return Object.keys(additional).find(
    (k) => k.toLowerCase().replace(/[\s_-]+/g, "") === wanted,
  );
}

/**
 * Lean, high-signal natal baseline sent on every chat turn.
 * Detailed Vargas (D2..D60), Shadbala, Ashtakavarga, full Dashas, and Live Transits
 * are dynamically pulled via Gemini function calls based on the user's question.
 */
export function buildCoreNatalSummary(chart: any): string {
  const s = sanitizeChartForAi(chart || {});
  const now = new Date();
  const lines: string[] = [
    `Reference Date/Time (UTC): ${now.toUTCString()}`,
    s.birth_date ? `Subject Date of Birth: ${s.birth_date}` : "",
    s.profile
      ? `Profile: Ayanamsa=${s.profile.ayanamsa || "Lahiri"}, Node=${s.profile.node_type || "Mean"}, Houses=${s.profile.house_system || "WholeSign"}`
      : "",
    s.ascendant?.sign
      ? `Ascendant (Lagna): ${s.ascendant.sign} (${Number(s.ascendant.degree || 0).toFixed(2)}°)`
      : "",
  ].filter(Boolean);

  const moonSign = s.moon_intelligence?.sign || s.moon_intelligence?.rashi || "?";
  const moonNak = s.moon_intelligence?.nakshatra || "?";
  const moonPada = s.moon_intelligence?.pada || 1;
  lines.push(`Moon: ${moonSign} in ${moonNak} Pada ${moonPada}`);

  if (s.panchanga) {
    const p = s.panchanga;
    lines.push(
      `Birth Panchanga: Vara=${p.vara || "?"}, Tithi=${p.tithi?.name || "?"}, Nakshatra=${p.nakshatra?.name || "?"}, Yoga=${p.yoga?.name || "?"}`,
    );
  }

  // Active Dasha snapshot (Maha / Antar / Pratyantar)
  if (Array.isArray(s.vimshottari_timeline) && s.vimshottari_timeline.length > 0) {
    const activeIdx = s.vimshottari_timeline.findIndex((d: any) => isRangeActive(d, now));
    const active = activeIdx >= 0 ? s.vimshottari_timeline[activeIdx] : s.vimshottari_timeline[0];
    if (active) {
      let maha = `${active.lord} (${getStart(active)} to ${getEnd(active)})`;
      let antar = "Unknown";
      let pratyantar = "";
      if (Array.isArray(active.antardashas)) {
        const curAd = active.antardashas.find((ad: any) => isRangeActive(ad, now));
        if (curAd) {
          antar = `${curAd.lord} (${getStart(curAd)} to ${getEnd(curAd)})`;
          if (Array.isArray(curAd.pratyantardashas)) {
            const curPad = curAd.pratyantardashas.find((p: any) => isRangeActive(p, now));
            if (curPad) {
              pratyantar = ` | Pratyantardasha: ${curPad.lord} (${getStart(curPad)} to ${getEnd(curPad)})`;
            }
          }
        }
      }
      lines.push(
        `Active Vimshottari Dasha: Mahadasha: ${maha} | Antardasha: ${antar}${pratyantar}`,
      );
    }
  }

  // D1 Planetary Positions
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
    lines.push("", "D1 Rasi Planetary Positions:");
    for (const p of s.planetary_table) {
      const degStr =
        typeof degreeMap[p.name] === "number" ? ` ${(degreeMap[p.name] % 30).toFixed(2)}°` : "";
      const flags = [
        p.retrograde ? "Retrograde" : "",
        p.combust ? "Combust" : "",
        p.chara_karaka ? `Karaka:${p.chara_karaka}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      lines.push(
        `  ${p.name}: ${p.sign}${degStr} (House ${p.house}, ${p.dignity}, Nakshatra ${p.nakshatra} P${p.pada}, D9 ${p.navamsa_sign}${flags ? `, ${flags}` : ""})`,
      );
    }
  }

  // D1 House Map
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

  // Jaimini indicators
  if (s.jaimini && typeof s.jaimini === "object") {
    const parts = [
      getKarakaPlanet(s.jaimini, "AK") ? `AK=${getKarakaPlanet(s.jaimini, "AK")}` : "",
      getKarakaPlanet(s.jaimini, "AmK") ? `AmK=${getKarakaPlanet(s.jaimini, "AmK")}` : "",
      getKarakaPlanet(s.jaimini, "DK") ? `DK=${getKarakaPlanet(s.jaimini, "DK")}` : "",
      s.jaimini.arudha_lagna?.sign ? `AL=${s.jaimini.arudha_lagna.sign}` : "",
      s.jaimini.upapada_lagna?.sign ? `UL=${s.jaimini.upapada_lagna.sign}` : "",
      s.jaimini.karakamsha_lagna?.sign || s.jaimini.karakamsa?.sign
        ? `KL=${s.jaimini.karakamsha_lagna?.sign || s.jaimini.karakamsa?.sign}`
        : "",
    ].filter(Boolean);
    if (parts.length > 0) lines.push(`Jaimini: ${parts.join(", ")}`);
  }

  // Sade Sati snapshot (present in normalized chart payload)
  if (s.sade_sati) {
    const active = s.sade_sati.is_active || s.sade_sati.active;
    if (active) {
      lines.push(
        `Sade Sati: ACTIVE (${s.sade_sati.phase || "Phase ongoing"}; Saturn in ${s.sade_sati.saturn_sign || "?"} vs natal Moon ${s.sade_sati.moon_sign || "?"})`,
      );
    } else if (s.sade_sati.saturn_sign) {
      lines.push(
        `Sade Sati: Not active (Saturn in ${s.sade_sati.saturn_sign}, natal Moon ${s.sade_sati.moon_sign || "?"})`,
      );
    }
  }

  // Ashtakavarga SAV & BAV snapshot
  if (s.ashtakavarga && typeof s.ashtakavarga === "object") {
    const sav = s.ashtakavarga.sav || {};
    const savParts = ZODIAC_SIGNS.map((sign, idx) => {
      const val =
        sav[sign] ??
        sav[ZODIAC_SHORT[sign]] ??
        (Array.isArray(s.ashtakavarga.sarvashtakavarga)
          ? s.ashtakavarga.sarvashtakavarga[idx]
          : 0);
      return `${ZODIAC_SHORT[sign]}:${val}`;
    });
    lines.push("", `Ashtakavarga SAV: ${savParts.join(", ")}`);
    const bav = s.ashtakavarga.bav;
    if (bav && typeof bav === "object") {
      lines.push("Ashtakavarga BAV:");
      for (const planet of ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"]) {
        const row = bav[planet];
        if (!row) continue;
        lines.push(
          `  ${planet}: ${ZODIAC_SIGNS.map((sign) => `${ZODIAC_SHORT[sign]}:${row[sign] ?? row[ZODIAC_SHORT[sign]] ?? 0}`).join(", ")}`,
        );
      }
    }
  }

  // Upagrahas & Sphutas snapshot
  if (s.upagrahas && typeof s.upagrahas === "object" && Object.keys(s.upagrahas).length > 0) {
    const parts = Object.entries<any>(s.upagrahas).map(
      ([name, u]) =>
        `${name}: ${u?.sign || "?"} ${Number(u?.sign_degree ?? 0).toFixed(2)}°${u?.house != null ? ` H${u.house}` : ""}`,
    );
    lines.push(`Upagrahas: ${parts.join("; ")}`);
  }
  if (s.sphutas && typeof s.sphutas === "object" && Object.keys(s.sphutas).length > 0) {
    const parts = Object.entries<any>(s.sphutas).map(
      ([name, v]) => `${name}: ${v?.sign || "?"} ${Number(v?.sign_degree ?? 0).toFixed(2)}°`,
    );
    lines.push(`Sphutas: ${parts.join("; ")}`);
  }

  // Additional Dasha systems (active period snapshot)
  if (s.additional_dashas && typeof s.additional_dashas === "object") {
    const extraSnapshots: string[] = [];
    for (const [system, data] of Object.entries<any>(s.additional_dashas)) {
      const periods = Array.isArray(data?.periods) ? data.periods : [];
      const active = periods.find((p: any) => isRangeActive(p, now)) || periods[0];
      if (!active) continue;
      let ad = "";
      if (Array.isArray(active.antardashas)) {
        const activeAd = active.antardashas.find((a: any) => isRangeActive(a, now));
        if (activeAd) ad = ` / ${activeAd.lord}`;
      }
      extraSnapshots.push(
        `${system}: ${active.lord}${ad} (${getStart(active)} to ${getEnd(active) || "—"})`,
      );
    }
    if (extraSnapshots.length > 0) {
      lines.push("", `Additional Dashas (active): ${extraSnapshots.join(" | ")}`);
    }
  }

  // Active Chara Dasha snapshot
  if (Array.isArray(s.chara_dasha?.periods)) {
    const activeChara =
      s.chara_dasha.periods.find((p: any) => isRangeActive(p, now)) || null;
    if (activeChara) {
      lines.push(
        `Active Chara Dasha: ${activeChara.sign || activeChara.lord} (${getStart(activeChara)} to ${getEnd(activeChara) || "—"})`,
      );
    }
  }

  // Active Yogas (names) & Present Doshas
  if (Array.isArray(s.yogas)) {
    const yogaNames = s.yogas
      .filter((y: any) => y.present !== false)
      .map((y: any) => y.name)
      .filter(Boolean);
    if (yogaNames.length > 0) {
      lines.push("", `Active Yogas: ${yogaNames.join(", ")}`);
    }
  }

  if (s.doshas && typeof s.doshas === "object") {
    const doshaKeys = [
      "kala_sarpa",
      "manglik_lagna",
      "manglik_moon",
      "manglik_venus",
      "pitru",
      "guru_chandala",
      "ganda_moola",
      "kalathra_lagna",
      "kalathra_moon",
      "ghata",
      "shrapit",
    ];
    const presentDoshas = doshaKeys
      .filter((k) => {
        const v = s.doshas[k];
        return typeof v === "boolean" ? v : Boolean(v?.present ?? v?.has_dosha);
      })
      .map((k) => {
        const v = s.doshas[k];
        return v?.has_exceptions ? `${k} (cancelled by exception)` : k;
      });
    if (presentDoshas.length > 0) {
      lines.push(`Present Doshas: ${presentDoshas.join(", ")}`);
    }
  }

  const classicalCore = buildClassicalInterpretationContext(s, {
    maxChars: 240,
    includeReferences: false,
  });
  if (classicalCore) {
    lines.push(
      "",
      "Classical Interpretations (shared Rust jyotish-interpret engine — weigh with placement, dignity, strength, varga and dasha):",
      classicalCore,
    );
  }

  return lines.join("\n");
}

function formatHouseGrid(housesObj: Record<string, any> | undefined, title: string): string {
  if (!housesObj || typeof housesObj !== "object") return "";
  const lines = [`${title} (Lagna: ${housesObj.house_1?.sign || "?"}):`];
  for (let h = 1; h <= 12; h++) {
    const hd = housesObj[`house_${h}`];
    if (!hd) continue;
    const planets = Array.isArray(hd.planets)
      ? hd.planets.map((p: any) => (typeof p === "string" ? p : p?.name)).filter(Boolean)
      : [];
    lines.push(`  House ${h} (${hd.sign}): ${planets.length > 0 ? planets.join(", ") : "Empty"}`);
  }
  return lines.join("\n");
}

export function extractDivisionalChart(chart: any, vargaRaw: string): string {
  const s = sanitizeChartForAi(chart || {});
  const varga = String(vargaRaw || "D9")
    .toUpperCase()
    .trim();
  const parts: string[] = [];

  if (varga === "D9" && s.navamsa_chart) {
    parts.push(formatHouseGrid(s.navamsa_chart, "D9 Navamsa Chart"));
  } else if (s.divisional_charts?.[varga]) {
    parts.push(formatHouseGrid(s.divisional_charts[varga], `${varga} Divisional Chart`));
  }

  const vp = s.divisional_planets?.[varga];
  if (Array.isArray(vp) && vp.length > 0) {
    parts.push(
      `${varga} Planet Positions: ${vp
        .map((r: any) =>
          r.deg_in_sign != null
            ? `${r.name}: ${r.sign} (${Number(r.deg_in_sign).toFixed(2)}°)`
            : `${r.name}: ${r.sign}`,
        )
        .join(", ")}`,
    );
  }

  if (parts.length === 0) {
    return `${varga} divisional chart data is not available in this chart payload.`;
  }
  return parts.join("\n");
}

function formatHousesDetail(chart: any, houseNums: number[]): string {
  const s = sanitizeChartForAi(chart || {});
  const lines: string[] = [];
  const ascSignIdx = ZODIAC_SIGNS.indexOf(s.ascendant?.sign || "");
  const sav: number[] = Array.isArray(s.ashtakavarga?.sarvashtakavarga)
    ? s.ashtakavarga.sarvashtakavarga
    : [];
  const bhavaBala: number[] = Array.isArray(s.bhava_bala) ? s.bhava_bala : [];

  for (const h of houseNums) {
    const hd = s.chart_data?.[`house_${h}`];
    if (!hd) continue;
    const planets = (hd.planets || [])
      .map((p: any) => `${p.name} (${Number(p.full_degree % 30).toFixed(1)}°)`)
      .join(", ");
    const signIdx = ascSignIdx >= 0 ? (ascSignIdx + h - 1) % 12 : ZODIAC_SIGNS.indexOf(hd.sign);
    const savStr = signIdx >= 0 && sav[signIdx] != null ? ` | SAV Bindus: ${sav[signIdx]}` : "";
    const bbStr =
      bhavaBala[h - 1] != null ? ` | Bhava Bala: ${Number(bhavaBala[h - 1]).toFixed(1)}` : "";
    lines.push(`  House ${h} (${hd.sign}): ${planets || "Empty"}${savStr}${bbStr}`);
  }
  return lines.join("\n");
}

function formatShadbalaForPlanets(chart: any, planetNames?: string[]): string {
  const balas = chart?.shadbala?.planet_balas;
  if (!balas || typeof balas !== "object") return "";
  const entries = Object.entries<any>(balas).filter(
    ([name]) => !planetNames || planetNames.includes(name),
  );
  if (entries.length === 0) return "";
  const lines = ["Shadbala Planetary Strength:"];
  for (const [name, b] of entries) {
    lines.push(
      `  ${name}: ${Number(b.total_rupas || 0).toFixed(2)} Rupas (Ratio: ${Number(b.strength_ratio || 0).toFixed(2)}x, Sthana=${Number(b.sthana_bala || 0).toFixed(0)}, Dig=${Number(b.dig_bala || 0).toFixed(0)}, Kaala=${Number(b.kaala_bala || 0).toFixed(0)})`,
    );
  }
  return lines.join("\n");
}

export function extractDomainAnalysis(chart: any, domainRaw: string): string {
  const s = sanitizeChartForAi(chart || {});
  const domain = String(domainRaw || "career")
    .toLowerCase()
    .trim();
  const sections: string[] = [];

  if (domain === "career" || domain === "job" || domain === "business") {
    sections.push("=== CAREER & PROFESSION CONTEXT (D1 + D10 + Dasha + Strength) ===");
    sections.push(extractDivisionalChart(s, "D10"));
    sections.push(extractDivisionalChart(s, "D2"));
    sections.push("Key Career Houses (1st, 2nd, 6th, 9th, 10th, 11th):");
    sections.push(formatHousesDetail(s, [1, 2, 6, 9, 10, 11]));
    const shadbala = formatShadbalaForPlanets(s, ["Sun", "Saturn", "Mercury", "Jupiter", "Mars"]);
    if (shadbala) sections.push(shadbala);
    const amk = getKarakaPlanet(s.jaimini, "AmK");
    const kl = s.jaimini?.karakamsha_lagna?.sign || s.jaimini?.karakamsa?.sign;
    if (amk || kl) {
      sections.push(
        `Jaimini Career Indicators: Amatyakaraka (AmK)=${amk || "?"}, Karakamsha Lagna=${kl || "?"}`,
      );
    }
  } else if (domain === "marriage" || domain === "relationship" || domain === "love") {
    sections.push("=== MARRIAGE & PARTNERSHIP CONTEXT (D1 + D9 + Jaimini + Doshas) ===");
    sections.push(extractDivisionalChart(s, "D9"));
    sections.push("Key Relationship Houses (1st, 2nd, 5th, 7th, 8th, 11th, 12th):");
    sections.push(formatHousesDetail(s, [1, 2, 5, 7, 8, 11, 12]));
    const shadbala = formatShadbalaForPlanets(s, ["Venus", "Jupiter", "Moon", "Mars"]);
    if (shadbala) sections.push(shadbala);
    const dk = getKarakaPlanet(s.jaimini, "DK");
    const ul = s.jaimini?.upapada_lagna?.sign;
    if (dk || ul) {
      sections.push(
        `Jaimini Marriage Indicators: Darakaraka (DK)=${dk || "?"}, Upapada Lagna (UL)=${ul || "?"}`,
      );
    }
    if (s.doshas) {
      const relDoshas = [
        "manglik_lagna",
        "manglik_moon",
        "manglik_venus",
        "kalathra_lagna",
        "kalathra_moon",
        "shrapit",
      ]
        .map((k) => {
          const v = s.doshas[k];
          const active = typeof v === "boolean" ? v : Boolean(v?.present ?? v?.has_dosha);
          return active
            ? `${k}: ${v?.has_exceptions ? "cancelled by exception" : v?.severity || v?.description || "Present"}`
            : "";
        })
        .filter(Boolean);
      if (relDoshas.length > 0) sections.push(`Relationship Doshas: ${relDoshas.join(" | ")}`);
    }
  } else if (domain === "wealth" || domain === "finance" || domain === "money") {
    sections.push("=== WEALTH & FINANCE CONTEXT (D1 + D2 + D4 + Ashtakavarga) ===");
    sections.push(extractDivisionalChart(s, "D2"));
    sections.push(extractDivisionalChart(s, "D4"));
    sections.push("Key Wealth Houses (1st, 2nd, 5th, 9th, 11th):");
    sections.push(formatHousesDetail(s, [1, 2, 5, 9, 11]));
    const shadbala = formatShadbalaForPlanets(s, ["Jupiter", "Venus", "Mercury", "Moon"]);
    if (shadbala) sections.push(shadbala);
  } else if (domain === "health" || domain === "medical" || domain === "longevity") {
    sections.push("=== HEALTH & VITALITY CONTEXT (D1 + D30 + Shadbala + Sade Sati) ===");
    sections.push(extractDivisionalChart(s, "D30"));
    sections.push("Key Health Houses (1st, 6th, 8th, 12th):");
    sections.push(formatHousesDetail(s, [1, 6, 8, 12]));
    const shadbala = formatShadbalaForPlanets(s);
    if (shadbala) sections.push(shadbala);
    if (Array.isArray(s.graha_yuddha) && s.graha_yuddha.length > 0) {
      sections.push(
        `Planetary Wars (Graha Yuddha): ${s.graha_yuddha.map((g: any) => `${g.planet_1} vs ${g.planet_2} (Winner: ${g.winner})`).join(", ")}`,
      );
    }
  } else if (domain === "education" || domain === "study" || domain === "exam") {
    sections.push("=== EDUCATION & INTELLECT CONTEXT (D1 + D24 + Mercury/Jupiter) ===");
    sections.push(extractDivisionalChart(s, "D24"));
    sections.push("Key Education Houses (2nd, 4th, 5th, 9th):");
    sections.push(formatHousesDetail(s, [2, 4, 5, 9]));
    const shadbala = formatShadbalaForPlanets(s, ["Mercury", "Jupiter", "Moon", "Sun"]);
    if (shadbala) sections.push(shadbala);
  } else if (domain === "children" || domain === "progeny") {
    sections.push("=== CHILDREN & PROGENY CONTEXT (D1 + D7 + 5th House) ===");
    sections.push(extractDivisionalChart(s, "D7"));
    sections.push("Key Progeny Houses (5th, 9th, 11th):");
    sections.push(formatHousesDetail(s, [5, 9, 11]));
    const pk = getKarakaPlanet(s.jaimini, "PK");
    if (pk) sections.push(`Putrakaraka (PK): ${pk}`);
  } else if (domain === "property" || domain === "real_estate" || domain === "home") {
    sections.push("=== PROPERTY, HOME & VEHICLES CONTEXT (D1 + D4 + D16) ===");
    sections.push(extractDivisionalChart(s, "D4"));
    sections.push(extractDivisionalChart(s, "D16"));
    sections.push("Key Property Houses (4th, 11th, 12th):");
    sections.push(formatHousesDetail(s, [4, 11, 12]));
  } else {
    sections.push("=== SPIRITUALITY & DHARMA CONTEXT (D1 + D20 + D60 + Jaimini) ===");
    sections.push(extractDivisionalChart(s, "D20"));
    sections.push(extractDivisionalChart(s, "D60"));
    sections.push("Key Spiritual Houses (1st, 5th, 8th, 9th, 12th):");
    sections.push(formatHousesDetail(s, [1, 5, 8, 9, 12]));
    const ak = getKarakaPlanet(s.jaimini, "AK") || s.jaimini?.atmakaraka;
    const kl = s.jaimini?.karakamsha_lagna?.sign || s.jaimini?.karakamsa?.sign;
    if (ak || kl) {
      sections.push(`Atmakaraka (AK)=${ak || "?"}, Karakamsha Lagna=${kl || "?"}`);
    }
  }

  // Always include matching Yogas with descriptions
  if (Array.isArray(s.yogas) && s.yogas.length > 0) {
    const yogaLines = s.yogas
      .filter((y: any) => y.present !== false)
      .map(
        (y: any) =>
          `  - ${y.name}${Array.isArray(y.planets) && y.planets.length ? ` (${y.planets.join(", ")})` : ""}: ${y.description || ""}${y.rule ? ` | Formation: ${y.rule}` : ""}`,
      );
    if (yogaLines.length > 0) {
      sections.push("Yogas Detected:", ...yogaLines);
    }
  }

  const domainHouseMap: Record<string, number[]> = {
    career: [1, 2, 6, 9, 10, 11],
    marriage: [1, 2, 5, 7, 8, 11, 12],
    wealth: [1, 2, 5, 9, 11],
    health: [1, 6, 8, 12],
    education: [2, 4, 5, 9],
    children: [5, 9, 11],
    property: [4, 11, 12],
    spirituality: [1, 5, 8, 9, 12],
  };
  let domainKey = "spirituality";
  if (["career", "job", "business"].includes(domain)) domainKey = "career";
  else if (["marriage", "relationship", "love"].includes(domain)) domainKey = "marriage";
  else if (["wealth", "finance", "money"].includes(domain)) domainKey = "wealth";
  else if (["health", "medical", "longevity"].includes(domain)) domainKey = "health";
  else if (["education", "study", "exam"].includes(domain)) domainKey = "education";
  else if (["children", "progeny"].includes(domain)) domainKey = "children";
  else if (["property", "real_estate", "home"].includes(domain)) domainKey = "property";

  const classicalDomain = buildClassicalDomainContext(
    s,
    domainHouseMap[domainKey] || domainHouseMap.spirituality,
  );
  if (classicalDomain) {
    sections.push(
      `Classical Interpretations for ${domainKey} (shared Rust jyotish-interpret engine — integrate with the calculated chart; general tendencies, not verdicts):\n${classicalDomain}`,
    );
  }

  return sections.filter(Boolean).join("\n\n");
}

export function extractDashaTimeline(chart: any, systemRaw = "both"): string {
  const s = sanitizeChartForAi(chart || {});
  const system = String(systemRaw || "both").toLowerCase().trim();
  const now = new Date();
  const lines: string[] = [];

  const wantVim = ["vimshottari", "both", "all"].includes(system);
  const wantChara = ["chara", "both", "all"].includes(system);
  const wantAllExtra = ["all", "extra", "additional", "other"].includes(system);
  const canonical = canonicalDashaSystemName(systemRaw);
  const requestedExtra = wantAllExtra
    ? Array.from(
        new Set([
          ...Object.keys(s.additional_dashas || {}),
          ...EXTRA_DASHA_NAMES,
        ]),
      )
    : canonical && canonical !== "Vimshottari" && canonical !== "Chara" && !wantVim && !wantChara
      ? [canonical]
      : [];

  if (wantVim && Array.isArray(s.vimshottari_timeline)) {
    const activeIdx = s.vimshottari_timeline.findIndex((d: any) => isRangeActive(d, now));
    lines.push("Vimshottari Dasha Timeline:");
    s.vimshottari_timeline.forEach((md: any, idx: number) => {
      const isAct = idx === activeIdx;
      lines.push(
        `  - ${md.lord}: ${getStart(md)} to ${getEnd(md) || "—"}${isAct ? " [ACTIVE]" : ""}`,
      );
      if ((isAct || idx === activeIdx + 1) && Array.isArray(md.antardashas)) {
        for (const ad of md.antardashas) {
          const adAct = isAct && isRangeActive(ad, now);
          lines.push(
            `      • ${md.lord}/${ad.lord}: ${getStart(ad)} to ${getEnd(ad) || "—"}${adAct ? " [ACTIVE]" : ""}`,
          );
          if (adAct && Array.isArray(ad.pratyantardashas)) {
            const pads = ad.pratyantardashas
              .map(
                (p: any) =>
                  `${p.lord} (${getStart(p)}..${getEnd(p) || "—"}${isRangeActive(p, now) ? "*" : ""})`,
              )
              .join(", ");
            if (pads) lines.push(`        Pratyantardashas: ${pads}`);
          }
        }
      }
    });
  }

  if (wantChara && Array.isArray(s.chara_dasha?.periods)) {
    lines.push("", "Jaimini Chara Dasha Timeline:");
    for (const p of s.chara_dasha.periods) {
      const act = isRangeActive(p, now) ? " [ACTIVE]" : "";
      const dur = p.duration_years != null ? ` (${p.duration_years}y)` : "";
      lines.push(
        `  - ${p.sign || p.lord}${dur}: ${getStart(p)} to ${getEnd(p) || "—"}${act}`,
      );
    }
  }

  for (const name of requestedExtra) {
    const key = findExtraDashaKey(s.additional_dashas, name);
    if (key) {
      const block = formatDashaSystemBlock(`${name} Dasha Timeline`, s.additional_dashas[key]);
      if (block) lines.push("", block);
    } else if (requestedExtra.length === 1) {
      lines.push(
        "",
        `${name} Dasha data is not embedded in this chart payload; compute it with the dasha engine first.`,
      );
    }
  }

  return lines.join("\n") || "Dasha timeline not available.";
}

export function extractStrengthAndAshtakavarga(chart: any): string {
  const s = sanitizeChartForAi(chart || {});
  const sections: string[] = [];

  const shadbala = formatShadbalaForPlanets(s);
  if (shadbala) sections.push(shadbala);

  if (Array.isArray(s.bhava_bala) && s.bhava_bala.length === 12) {
    sections.push(
      `Bhava Bala (House 1-12 Strengths, Shashtiamsas): ${s.bhava_bala
        .map((v: any, i: number) => `H${i + 1}:${Number(v).toFixed(1)}`)
        .join(", ")}`,
    );
  }

  if (s.ashtakavarga && typeof s.ashtakavarga === "object") {
    const savMap = s.ashtakavarga.sav || {};
    const savValues = ZODIAC_SIGNS.map((sign, idx) => {
      const v =
        savMap[sign] ??
        savMap[ZODIAC_SHORT[sign]] ??
        (Array.isArray(s.ashtakavarga.sarvashtakavarga)
          ? s.ashtakavarga.sarvashtakavarga[idx]
          : 0);
      return `${sign}:${v}`;
    });
    sections.push(`Sarvashtakavarga (SAV bindus by sign): ${savValues.join(", ")}`);
    if (s.ashtakavarga.bav && typeof s.ashtakavarga.bav === "object") {
      const bavLines: string[] = ["Bhinnashtakavarga (BAV bindus by sign):"];
      for (const planet of ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"]) {
        const row = s.ashtakavarga.bav[planet];
        if (!row) continue;
        bavLines.push(
          `  ${planet}: ${ZODIAC_SIGNS.map((sign) => `${ZODIAC_SHORT[sign]}:${row[sign] ?? row[ZODIAC_SHORT[sign]] ?? 0}`).join(", ")}`,
        );
      }
      if (bavLines.length > 1) sections.push(bavLines.join("\n"));
    }
    if (s.ashtakavarga.sodhita_bav && typeof s.ashtakavarga.sodhita_bav === "object") {
      const sodhitaLines: string[] = ["Sodhita BAV (after trikona/ekadhipatya reduction):"];
      for (const planet of ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"]) {
        const row = s.ashtakavarga.sodhita_bav[planet];
        if (!row) continue;
        sodhitaLines.push(
          `  ${planet}: ${ZODIAC_SIGNS.map((sign) => `${ZODIAC_SHORT[sign]}:${row[sign] ?? row[ZODIAC_SHORT[sign]] ?? 0}`).join(", ")}`,
        );
      }
      if (sodhitaLines.length > 1) sections.push(sodhitaLines.join("\n"));
    }
    if (s.ashtakavarga.sodhana_pindas && typeof s.ashtakavarga.sodhana_pindas === "object") {
      sections.push(
        `Sodhana Pindas: ${Object.entries<any>(s.ashtakavarga.sodhana_pindas)
          .map(
            ([planet, p]) =>
              `${planet}(Rasi=${p?.rasi_pinda ?? 0}, Graha=${p?.graha_pinda ?? 0}, Sodhya=${p?.sodhya_pinda ?? 0})`,
          )
          .join("; ")}`,
      );
    }
  }

  if (s.upagrahas && typeof s.upagrahas === "object" && Object.keys(s.upagrahas).length > 0) {
    const upLines = Object.entries<any>(s.upagrahas).map(([name, u]) => {
      const deg = Number(u?.sign_degree ?? (Number(u?.longitude_deg) || 0) % 30).toFixed(2);
      const nak = u?.nakshatra ? `, ${u.nakshatra}${u?.nakshatra_pada ? ` P${u.nakshatra_pada}` : ""}` : "";
      return `  ${name}: ${u?.sign || "?"} ${deg}°${u?.house != null ? ` House ${u.house}` : ""}${nak}${u?.source ? ` [${u.source}]` : ""}`;
    });
    sections.push("Upagrahas:", ...upLines);
  }

  if (s.sphutas && typeof s.sphutas === "object" && Object.keys(s.sphutas).length > 0) {
    const sphLines = Object.entries<any>(s.sphutas).map(([name, v]) => {
      const deg = Number(v?.sign_degree ?? (Number(v?.longitude_deg) || 0) % 30).toFixed(2);
      const nak = v?.nakshatra ? `, ${v.nakshatra}${v?.nakshatra_pada ? ` P${v.nakshatra_pada}` : ""}` : "";
      return `  ${name}: ${v?.sign || "?"} ${deg}°${nak}`;
    });
    sections.push("Sphutas:", ...sphLines);
  }

  if (s.aspects?.graha_drishti && typeof s.aspects.graha_drishti === "object") {
    const drishtiLines = Object.entries<any>(s.aspects.graha_drishti).map(
      ([planet, d]) =>
        `  ${planet} aspects houses [${(d.aspected_houses || []).join(", ")}]${d.aspected_planets?.length ? ` & planets [${d.aspected_planets.join(", ")}]` : ""}`,
    );
    if (drishtiLines.length > 0) {
      sections.push(`Planetary Aspects (Graha Drishti):\n${drishtiLines.join("\n")}`);
    }
  }

  if (s.aspects?.rasi_drishti && typeof s.aspects.rasi_drishti === "object") {
    const rasiLines = Object.entries<any>(s.aspects.rasi_drishti).map(
      ([sign, d]) =>
        `  ${sign} aspects signs [${(d.aspected_signs || []).join(", ")}]${d.aspected_planets?.length ? ` & planets [${d.aspected_planets.join(", ")}]` : ""}`,
    );
    if (rasiLines.length > 0) {
      sections.push(`Sign Aspects (Rasi Drishti):\n${rasiLines.join("\n")}`);
    }
  }

  if (Array.isArray(s.graha_yuddha) && s.graha_yuddha.length > 0) {
    sections.push(
      `Graha Yuddha (Planetary Wars): ${s.graha_yuddha
        .map((g: any) => `${g.planet_1} vs ${g.planet_2} (Winner: ${g.winner})`)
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
    const vimsLines: string[] = [];
    for (const planet of ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"]) {
      const parts = vimshopakaSets
        .map(([key, label]) => {
          const row = strength[key]?.[planet];
          return row ? `${label}=${Number(row.score ?? 0).toFixed(2)}` : "";
        })
        .filter(Boolean);
      if (parts.length > 0) vimsLines.push(`  ${planet}: ${parts.join(", ")}`);
    }
    if (vimsLines.length > 0) sections.push(`Vimshopaka Bala:\n${vimsLines.join("\n")}`);
    const balaLines: string[] = [];
    for (const [key, label] of [
      ["panchavargeeya_bala", "Panchavargeeya"],
      ["dwadasavargeeya_bala", "Dwadasavargeeya"],
      ["harsha_bala", "Harsha"],
    ] as Array<[string, string]>) {
      const map = strength[key];
      if (!map || typeof map !== "object") continue;
      balaLines.push(
        `  ${label}: ${Object.entries<any>(map)
          .map(([planet, val]) => `${planet}:${Number(val).toFixed(2)}`)
          .join(", ")}`,
      );
    }
    if (Array.isArray(strength.bhava_drishti_bala) && strength.bhava_drishti_bala.length > 0) {
      balaLines.push(
        `  Bhava Drishti Bala: ${strength.bhava_drishti_bala
          .map((r: any) => `H${r.house}:${Number(r.value).toFixed(2)}`)
          .join(", ")}`,
      );
    }
    if (balaLines.length > 0) sections.push(`Additional Balas:\n${balaLines.join("\n")}`);
  }

  if (Array.isArray(s.bhava_chalit?.houses) && s.bhava_chalit.houses.length > 0) {
    const chalitLines = s.bhava_chalit.houses.map((h: any) => {
      const fmt = (p: any) =>
        p?.sign ? `${p.sign} ${Number(p.sign_degree ?? 0).toFixed(2)}°` : "?";
      return `  House ${h.house}: Begin ${fmt(h.begin)}, Madhya ${fmt(h.madhya)}, End ${fmt(h.end)} | Planets: ${(h.planets || []).join(", ") || "None"}`;
    });
    sections.push(`Bhava Chalit (Bhava Madhya spans):\n${chalitLines.join("\n")}`);
  }

  if (s.longevity?.life_span_classification?.name) {
    sections.push(
      `Longevity Classification (Ayurdaya, calculation data only): ${s.longevity.life_span_classification.name} (code ${s.longevity.life_span_classification.code ?? "?"}, mode ${s.longevity.mode || "Intended"})`,
    );
  }

  return sections.join("\n\n") || "Strength and Ashtakavarga data not available.";
}

export function extractSphutasAndUpagrahas(chart: any): string {
  const s = sanitizeChartForAi(chart || {});
  const sections: string[] = [];
  if (s.upagrahas && typeof s.upagrahas === "object" && Object.keys(s.upagrahas).length > 0) {
    const lines = Object.entries<any>(s.upagrahas).map(([name, u]) => {
      const deg = Number(u?.sign_degree ?? (Number(u?.longitude_deg) || 0) % 30).toFixed(2);
      const nak = u?.nakshatra ? `, ${u.nakshatra}${u?.nakshatra_pada ? ` P${u.nakshatra_pada}` : ""}` : "";
      return `  ${name}: ${u?.sign || "?"} ${deg}°${u?.house != null ? ` House ${u.house}` : ""}${nak}${u?.source ? ` [${u.source}]` : ""}`;
    });
    sections.push("Upagrahas:", ...lines);
  }
  if (s.sphutas && typeof s.sphutas === "object" && Object.keys(s.sphutas).length > 0) {
    const lines = Object.entries<any>(s.sphutas).map(([name, v]) => {
      const deg = Number(v?.sign_degree ?? (Number(v?.longitude_deg) || 0) % 30).toFixed(2);
      const nak = v?.nakshatra ? `, ${v.nakshatra}${v?.nakshatra_pada ? ` P${v.nakshatra_pada}` : ""}` : "";
      return `  ${name}: ${v?.sign || "?"} ${deg}°${nak}`;
    });
    sections.push("Sphutas:", ...lines);
  }
  if (s.sphutas_meta?.gulika_source) {
    sections.push(`Gulika source tier: ${s.sphutas_meta.gulika_source}`);
  }
  return sections.join("\n\n") || "Sphutas and upagrahas data not available.";
}

async function computeExtraDashaForChat(
  chart: any,
  system: string,
  origin?: string,
): Promise<string> {
  const raw = chart || {};
  const location = raw.location || {};
  const birthData = {
    date: raw.birth_date,
    time: raw.birth_time || "12:00",
    city: raw.city || location.city || "Custom",
    lat: Number(raw.latitude ?? location.lat ?? raw.lat),
    lon: Number(raw.longitude ?? location.lon ?? raw.lon),
    timezone: Number(raw.timezone ?? location.tz ?? 5.5),
  };
  if (!birthData.date || !Number.isFinite(birthData.lat) || !Number.isFinite(birthData.lon)) {
    return `${system} dasha unavailable: birth details missing from chart payload.`;
  }
  if (origin) setWasmBaseUrl(origin);
  try {
    const res = normalizeDashaResponse(
      await computeClientExtraDasha(birthData, raw.profile, system),
    );
    return formatDashaSystemBlock(`${system} Dasha Timeline`, res) || `${system} dasha returned no periods.`;
  } catch (e: any) {
    return `${system} dasha calculation unavailable: ${e?.message || "engine error"}`;
  }
}

export async function fetchLiveTransitsForChat(
  chart: any,
  dateStr?: string,
  origin?: string,
): Promise<string> {
  const s = sanitizeChartForAi(chart || {});
  const natalAscDeg = s.ascendant?.degree;
  const natalMoonSign = s.moon_intelligence?.sign || s.moon_intelligence?.rashi;
  if (natalAscDeg == null || !natalMoonSign) {
    return "Cannot compute live transits: natal ascendant degree or moon sign missing.";
  }

  const targetDate =
    dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())
      ? dateStr.trim()
      : new Date().toISOString().slice(0, 10);

  if (origin) {
    setWasmBaseUrl(origin);
  }

  try {
    const transitData = await computeClientTransits({
      birth_data: {
        date: "2000-01-01",
        time: "12:00",
        lat: 0,
        lon: 0,
        timezone: 5.5,
        profile: s.profile || { ayanamsa: "Lahiri", node_type: "Mean", house_system: "WholeSign" },
      },
      transit_date: targetDate,
      transit_time: "12:00",
      natal_ascendant_degree: Number(natalAscDeg),
      natal_moon_sign: String(natalMoonSign),
    });

    const planets = Array.isArray(transitData?.planets)
      ? transitData.planets
      : Array.isArray(transitData?.transit_planets)
        ? transitData.transit_planets
        : [];

    if (planets.length === 0) {
      return `Live Gochar Transits for ${targetDate}: ${JSON.stringify(transitData).slice(0, 1200)}`;
    }

    const lines = [
      `Live Gochar Transits on ${targetDate} (relative to Natal Lagna ${s.ascendant?.sign} & Natal Moon ${natalMoonSign}):`,
    ];
    for (const p of planets) {
      const retro = p.is_retrograde || p.retrograde ? " [Retrograde]" : "";
      const deg = p.deg_in_sign != null ? ` ${Number(p.deg_in_sign).toFixed(2)}°` : "";
      const fromLagna = p.house_from_lagna ?? p.house ?? "?";
      const fromMoon = p.house_from_moon ?? "?";
      lines.push(
        `  ${p.name}: ${p.sign}${deg}${retro} — House ${fromLagna} from Lagna, House ${fromMoon} from Moon`,
      );
    }
    return lines.join("\n");
  } catch {
    // Keep exception details out of the LLM prompt/context.
    return "Live transits unavailable. Use Dasha timeline and natal chart.";
  }
}

export const GEMINI_ASTRO_TOOLS = [
  {
    functionDeclarations: [
      {
        name: "get_domain_analysis",
        description:
          "Pulls the exact divisional charts (D2, D4, D7, D9, D10, D16, D20, D24, D30, D60), house strengths (Bhava Bala), Sarvashtakavarga bindus, Shadbala, Jaimini indicators, and Yogas relevant to a specific life domain.",
        parameters: {
          type: "OBJECT",
          properties: {
            domain: {
              type: "STRING",
              enum: [
                "career",
                "marriage",
                "wealth",
                "health",
                "education",
                "children",
                "property",
                "spirituality",
              ],
              description: "The primary life domain of the user's question.",
            },
          },
          required: ["domain"],
        },
      },
      {
        name: "get_divisional_chart",
        description:
          "Fetches full 12-house planetary placements for a specific Vedic Divisional Chart (Varga).",
        parameters: {
          type: "OBJECT",
          properties: {
            varga: {
              type: "STRING",
              enum: ["D2", "D3", "D4", "D7", "D9", "D10", "D12", "D16", "D20", "D24", "D30", "D60"],
              description:
                "The Varga code, e.g. D10 for career, D9 for marriage/dharma, D24 for education.",
            },
          },
          required: ["varga"],
        },
      },
      {
        name: "get_dasha_timeline",
        description:
          "Fetches complete dasha timelines: Vimshottari (Mahadasha, Antardasha, active Pratyantardashas), Jaimini Chara Dasha, and the additional Rust-engine systems Yogini, Ashtottari, Kalachakra, and Narayana.",
        parameters: {
          type: "OBJECT",
          properties: {
            system: {
              type: "STRING",
              enum: [
                "vimshottari",
                "chara",
                "both",
                "all",
                ...ALL_DASHA_SYSTEMS,
              ],
              description:
                "Dasha system to fetch (case-insensitive): any Rust-engine Graha/Rasi/Annual dasha, Vimshottari, Chara, both, all, or a specific system like Yogini, Ashtottari, Kalachakra, Narayana, Mudda, VarshaVimsottari.",
            },
          },
          required: ["system"],
        },
      },
      {
        name: "get_strength_and_ashtakavarga",
        description:
          "Fetches full Shadbala (planetary strength in Rupas), Bhava Bala (12-house strengths), Vimshopaka Bala (Shadvarga/Saptavarga/Dasavarga/Shodhasavarga), Panchavargeeya/Dwadasavargeeya/Harsha/Bhava Drishti balas, Ashtakavarga SAV/BAV/Sodhita BAV/Sodhana Pindas, Bhava Chalit spans, Graha/Rasi Drishti aspects, Graha Yuddha, Upagrahas, Sphuta points, and Ayurdaya longevity classification.",
        parameters: {
          type: "OBJECT",
          properties: {},
        },
      },
      {
        name: "get_sphutas_and_upagrahas",
        description:
          "Fetches all Sphuta points (Deha, Jeeva, Beeja, Kshetra, Mrityu, Tri, Chatur, Pancha, Prana, Tithi, Yoga, Yogi, Avayogi, etc.) and Upagrahas (Gulika, Maandi, Dhuma, Vyatipaata, Parivesha, Indrachaapa, Upaketu) with signs, degrees, nakshatras, and houses.",
        parameters: {
          type: "OBJECT",
          properties: {},
        },
      },
      {
        name: "get_live_transits",
        description:
          "Computes real-time planetary Gochar (transits) via Swiss Ephemeris for today or a specified future/past date (YYYY-MM-DD), showing each transit planet's sign, retrograde state, house from Natal Lagna, and house from Natal Moon.",
        parameters: {
          type: "OBJECT",
          properties: {
            date: {
              type: "STRING",
              description: "Optional target date in YYYY-MM-DD format. Defaults to today.",
            },
          },
        },
      },
    ],
  },
];

export async function executeAstroToolCall(
  name: string,
  args: Record<string, any> | undefined,
  chart: any,
  origin?: string,
): Promise<string> {
  switch (name) {
    case "get_domain_analysis":
      return extractDomainAnalysis(chart, args?.domain);
    case "get_divisional_chart":
      return extractDivisionalChart(chart, args?.varga);
    case "get_dasha_timeline": {
      const systemRaw = String(args?.system || "both");
      const canonical = canonicalDashaSystemName(systemRaw);
      const isSpecial = ["both", "all", "vimshottari", "chara", "extra", "additional", "other"].includes(
        systemRaw.toLowerCase().trim(),
      );
      if (
        canonical &&
        !isSpecial &&
        canonical !== "Vimshottari" &&
        canonical !== "Chara" &&
        !findExtraDashaKey(chart?.additional_dashas, canonical)
      ) {
        return await computeExtraDashaForChat(chart, canonical, origin);
      }
      const passSystem = canonical && !isSpecial ? canonical : systemRaw;
      return extractDashaTimeline(chart, passSystem);
    }
    case "get_strength_and_ashtakavarga":
      return extractStrengthAndAshtakavarga(chart);
    case "get_sphutas_and_upagrahas":
      return extractSphutasAndUpagrahas(chart);
    case "get_live_transits":
      return await fetchLiveTransitsForChat(chart, args?.date, origin);
    default:
      return "Requested astrological module not found.";
  }
}

export function formatToolStatusLabel(
  calls: Array<{ name: string; args?: Record<string, any> }>,
): string {
  const labels = new Set<string>();
  for (const c of calls) {
    if (c.name === "get_domain_analysis") {
      const d = String(c.args?.domain || "").toLowerCase();
      if (d === "career") labels.add("D10 Dashamsa & Career");
      else if (d === "marriage") labels.add("D9 Navamsa & Marriage");
      else if (d === "wealth") labels.add("D2 Hora & Wealth");
      else if (d === "health") labels.add("D30 & Health");
      else if (d === "education") labels.add("D24 & Education");
      else if (d === "children") labels.add("D7 Saptamsa");
      else if (d === "property") labels.add("D4 & D16");
      else labels.add("D20 & Spirituality");
    } else if (c.name === "get_divisional_chart") {
      labels.add(`${String(c.args?.varga || "Varga").toUpperCase()} Chart`);
    } else if (c.name === "get_dasha_timeline") {
      const rawSys = String(c.args?.system || "both");
      const canonical = canonicalDashaSystemName(rawSys);
      if (canonical && !["Vimshottari", "Chara"].includes(canonical)) {
        labels.add(`${canonical} Dasha`);
      } else {
        labels.add("Dasha Timeline");
      }
    } else if (c.name === "get_strength_and_ashtakavarga") {
      labels.add("Shadbala, Ashtakavarga & Sphutas");
    } else if (c.name === "get_sphutas_and_upagrahas") {
      labels.add("Sphutas & Upagrahas");
    } else if (c.name === "get_live_transits") {
      labels.add("Live Gochar Transits");
    }
  }
  const list = Array.from(labels);
  return list.length > 0 ? `Checking ${list.join(", ")}...` : "Analyzing chart...";
}

/**
 * Heuristic fallback enrichment used only if Gemini tool calling is unavailable on a fallback model.
 */
export function detectFallbackContexts(chart: any, question: string): string {
  const q = (question || "").toLowerCase();
  const blocks: string[] = [];

  if (/(career|job|work|business|promotion|profession|salary|office|startup|switch)/.test(q)) {
    blocks.push(extractDomainAnalysis(chart, "career"));
  }
  if (/(marr|wife|husband|spouse|partner|love|relationship|divorce|wedding)/.test(q)) {
    blocks.push(extractDomainAnalysis(chart, "marriage"));
  }
  if (/(money|wealth|rich|finance|invest|debt|income|stock|profit|loss)/.test(q)) {
    blocks.push(extractDomainAnalysis(chart, "wealth"));
  }
  if (/(health|sick|disease|medical|body|mental|stress|anxiety|surgery)/.test(q)) {
    blocks.push(extractDomainAnalysis(chart, "health"));
  }
  if (/(study|education|exam|degree|college|school|learn)/.test(q)) {
    blocks.push(extractDomainAnalysis(chart, "education"));
  }
  if (/(yogini|ashtottari|kalachakra|narayana)/.test(q)) {
    blocks.push(extractDashaTimeline(chart, "all"));
  } else if (/(when|timing|year|month|next|future|202|dasha|transit|sade|saturn|jupiter)/.test(q)) {
    blocks.push(extractDashaTimeline(chart, "both"));
  }
  if (/(ashtakavarga|sav|bav|shadbala|bhava bala|sphuta|upagraha|gulika|maandi|strength)/.test(q)) {
    blocks.push(extractStrengthAndAshtakavarga(chart));
  }
  if (blocks.length === 0) {
    blocks.push(extractDivisionalChart(chart, "D9"), extractDashaTimeline(chart, "vimshottari"));
  }
  return blocks.join("\n\n");
}

