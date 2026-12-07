import { sanitizeChartForAi } from "../components/ui/api";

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
      `Calculation Profile: Ayanamsa=${s.profile.ayanamsa || "Lahiri"}, Node=${s.profile.node_type || "Mean"}, Houses=${s.profile.house_system || "WholeSign"}`,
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
    const isRangeActive = (d: any) => {
      if (d?.is_current) return true;
      const st = parseDashaDate(getStart(d));
      const en = parseDashaDate(getEnd(d));
      return Boolean(st && en && now >= st && now <= en);
    };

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
  // Note: Beta modules (Shadbala, Bhava Bala, Chara Dasha, Argala) are intentionally excluded.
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

  // Planetary Aspects (Graha Drishti) & Planetary Wars (Graha Yuddha)
  if (s.aspects?.graha_drishti && typeof s.aspects.graha_drishti === "object") {
    const drishtiLines = Object.entries<any>(s.aspects.graha_drishti).map(
      ([planet, d]) =>
        `  ${planet} -> houses [${(d.aspected_houses || []).join(",")}]${d.aspected_planets?.length ? ` & planets [${d.aspected_planets.join(",")}]` : ""}`,
    );
    if (drishtiLines.length > 0) {
      lines.push("", "Planetary Aspects (Graha Drishti):", ...drishtiLines);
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
      if (d?.present) {
        const extra = d.severity || d.type || d.description || "";
        dList.push(extra ? `${label}: ${extra}` : label);
      }
    }
    if (dList.length > 0) {
      lines.push("", "Doshas:", ...dList.map((d) => `  - ${d}`));
    }
  }

  // Full Jaimini (excluding Beta Chara Dasha / Argala)
  if (s.jaimini && typeof s.jaimini === "object") {
    const ck = s.jaimini.chara_karakas || {};
    const ak = ck.AK?.planet || s.jaimini.atmakaraka;
    const amk = ck.AmK?.planet;
    const bk = ck.BK?.planet;
    const mk = ck.MK?.planet;
    const pk = ck.PK?.planet;
    const gk = ck.GK?.planet;
    const dk = ck.DK?.planet;
    const al = s.jaimini.arudha_lagna?.sign;
    const ul = s.jaimini.upapada_lagna?.sign;
    const kl = s.jaimini.karakamsha_lagna?.sign;
    const jParts = [
      ak ? `Atmakaraka(AK): ${ak}` : "",
      amk ? `Amatyakaraka(AmK): ${amk}` : "",
      bk ? `Bhratrukaraka(BK): ${bk}` : "",
      mk ? `Matrukaraka(MK): ${mk}` : "",
      pk ? `Putrakaraka(PK): ${pk}` : "",
      gk ? `Gnatikaraka(GK): ${gk}` : "",
      dk ? `Darakaraka(DK): ${dk}` : "",
      al ? `Arudha Lagna(AL): ${al}` : "",
      ul ? `Upapada Lagna(UL): ${ul}` : "",
      kl ? `Karakamsha Lagna(KL): ${kl}` : "",
    ].filter(Boolean);
    if (jParts.length > 0) {
      lines.push("", `Jaimini Indicators: ${jParts.join(" | ")}`);
    }
  }

  if (s.sade_sati?.active) {
    lines.push("", `Sade Sati: Active (${s.sade_sati.phase || "Phase ongoing"})`);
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

  return [
    "You are an expert Parashari Vedic Astrologer (Jyotishi). Analyze the following astronomically verified birth chart (Lahiri Ayanamsa, Swiss Ephemeris).",
    "",
    contextText,
    "",
    "### Question",
    q,
  ].join("\n");
}
