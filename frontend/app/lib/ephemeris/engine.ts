// In-browser WebAssembly calculation engine
// Combines Swiss Ephemeris WASM (for planetary positions & houses)
// with vedic_wasm (for pure Parashari calculations, D1-D60, Shadbala, Ashtakavarga, Dashas, Yogas, Panchanga).
// Zero network calls, zero backend server required.
// STRICT SECURITY: Never imports or accesses any API keys or client secrets.

let sweModuleInstance: any = null;
let swePromise: Promise<any> | null = null;
let wasmInitPromise: Promise<any> | null = null;
let customWasmBaseUrl = "";
let precompiledSweModule: WebAssembly.Module | null = null;
let precompiledVedicModule: WebAssembly.Module | null = null;

/**
 * Configure precompiled WebAssembly.Module instances for Cloudflare Workers / Edge Runtime
 * (where dynamic WebAssembly.instantiate(ArrayBuffer) is disallowed by the embedder).
 */
export function setPrecompiledWasmModules(mods: {
  swisseph?: WebAssembly.Module | null;
  vedic?: WebAssembly.Module | null;
}) {
  if (mods.swisseph) precompiledSweModule = mods.swisseph;
  if (mods.vedic) precompiledVedicModule = mods.vedic;
}

/**
 * Configure origin URL for loading .wasm files in server/edge environments.
 */
export function setWasmBaseUrl(origin: string) {
  if (!origin) return;
  let clean = "";
  try {
    const url = new URL(origin);
    const isLocalHost =
      url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
    // Only https origins (http allowed for local development hosts).
    if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalHost)) return;
    clean = url.origin;
  } catch {
    return;
  }
  if (clean && clean !== customWasmBaseUrl) {
    customWasmBaseUrl = clean;
  }
}

// Swiss Ephemeris planet indices (SE_*)
const SE_SUN = 0;
const SE_MOON = 1;
const SE_MERCURY = 2;
const SE_VENUS = 3;
const SE_MARS = 4;
const SE_JUPITER = 5;
const SE_SATURN = 6;
const SE_MEAN_NODE = 10;
const SE_TRUE_NODE = 11;

// Flags: SEFLG_SWIEPH = 2, SEFLG_SPEED = 256, SEFLG_SIDEREAL = 65536
const SEFLG_SWIEPH = 2;
const SEFLG_SIDEREAL = 65536;
const SEFLG_SPEED = 256;
const CALC_FLAGS = SEFLG_SIDEREAL | SEFLG_SPEED | SEFLG_SWIEPH;
const SE_ECL2HOR = 0;

function ayanamsaToSidMode(name?: string): {
  sidMode: number;
  isSidereal: boolean;
} {
  const normalized = (name || "lahiri")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "_");
  switch (normalized) {
    case "raman":
      return { sidMode: 3, isSidereal: true };
    case "kp":
    case "krishnamurti":
      return { sidMode: 5, isSidereal: true };
    case "yukteshwar":
      return { sidMode: 7, isSidereal: true };
    case "true_chitra":
    case "true_citra":
      return { sidMode: 27, isSidereal: true };
    case "true_pushya":
      return { sidMode: 29, isSidereal: true };
    case "surya_siddhanta":
    case "suryasiddhanta":
      return { sidMode: 21, isSidereal: true };
    case "fagan_bradley":
      return { sidMode: 0, isSidereal: true };
    case "tropical":
      return { sidMode: 0, isSidereal: false };
    default:
      return { sidMode: 1, isSidereal: true }; // SE_SIDM_LAHIRI
  }
}

function houseSystemToHsys(name?: string): number {
  const normalized = (name || "wholesign")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "_");
  switch (normalized) {
    case "placidus":
      return 80; // 'P'
    case "koch":
      return 75; // 'K'
    case "campanus":
      return 67; // 'C'
    case "regiomontanus":
      return 82; // 'R'
    case "porphyry":
    case "sripati":
      return 79; // 'O'
    default:
      return 65; // 'A' (Equal / Ascendant cusp, matches backend_rust::swiss)
  }
}

/**
 * Initialize Swiss Ephemeris WASM module
 */
export async function initSwissEphemeris(): Promise<any> {
  if (sweModuleInstance) return sweModuleInstance;
  if (swePromise) return swePromise;

  swePromise = (async () => {
    if (typeof window === "undefined" && typeof self !== "undefined" && !(self as any).location) {
      try {
        Object.defineProperty(self, "location", {
          value: { href: customWasmBaseUrl ? `${customWasmBaseUrl}/` : "https://localhost/" },
          configurable: true,
        });
      } catch {}
    }

    const sweModuleImport = await import("./swisseph.js");
    const factory = (sweModuleImport as any).default || sweModuleImport;

    let wasmBinary: ArrayBuffer | null = null;
    const sweWasmUrl = precompiledSweModule
      ? ""
      : typeof window !== "undefined"
        ? "/swisseph.wasm"
        : customWasmBaseUrl
          ? `${customWasmBaseUrl}/swisseph.wasm`
          : "";
    if (sweWasmUrl) {
      try {
        const res = await fetch(sweWasmUrl, {
          headers: typeof window === "undefined" ? { "User-Agent": "Mozilla/5.0" } : undefined,
        });
        if (res.ok) {
          wasmBinary = await res.arrayBuffer();
        }
      } catch (err) {
        console.warn("Could not fetch /swisseph.wasm, falling back to default loader:", err);
      }
    }

    const config: any = {
      locateFile: (path: string) => {
        if (path === "swisseph.wasm") {
          return sweWasmUrl || "/swisseph.wasm";
        }
        return path;
      },
    };

    if (precompiledSweModule) {
      const mod = precompiledSweModule;
      config.instantiateWasm = (imports: any, successCallback: any) => {
        WebAssembly.instantiate(mod, imports)
          .then((instance) => successCallback(instance))
          .catch((err) => console.error("SwissEphemeris precompiled instantiateWasm failed:", err));
        return {};
      };
    } else if (wasmBinary) {
      config.instantiateWasm = (imports: any, successCallback: any) => {
        WebAssembly.instantiate(wasmBinary!, imports)
          .then((output) => successCallback(output.instance))
          .catch((err) => console.error("SwissEphemeris instantiateWasm failed:", err));
        return {};
      };
    }

    const mod = await factory(config);
    sweModuleInstance = mod;
    return mod;
  })();

  return swePromise;
}

/**
 * Initialize vedic_wasm engine
 */
export async function initVedicWasm(): Promise<any> {
  if (wasmInitPromise) return wasmInitPromise;

  wasmInitPromise = (async () => {
    const wasmModule = await import("../wasm/jyotish_wasm.js");
    const initWasm = wasmModule.default;
    if (precompiledVedicModule) {
      await initWasm(precompiledVedicModule);
    } else if (typeof window !== "undefined") {
      await initWasm("/jyotish_wasm_bg.wasm");
    } else if (customWasmBaseUrl) {
      const res = await fetch(`${customWasmBaseUrl}/jyotish_wasm_bg.wasm`, {
        headers: { "User-Agent": "Mozilla/5.0" },
      });
      if (!res.ok) {
        throw new Error(`Failed to fetch jyotish_wasm_bg.wasm (${res.status})`);
      }
      const buf = await res.arrayBuffer();
      await initWasm(buf);
    } else {
      await initWasm();
    }
    return wasmModule;
  })();

  return wasmInitPromise;
}

const SIGN_CODE_TO_FULL: Record<string, string> = {
  Ar: "Aries",
  Ta: "Taurus",
  Ge: "Gemini",
  Cn: "Cancer",
  Le: "Leo",
  Vi: "Virgo",
  Li: "Libra",
  Sc: "Scorpio",
  Sg: "Sagittarius",
  Cp: "Capricorn",
  Aq: "Aquarius",
  Pi: "Pisces",
};

function expandSignCode(s: any): string {
  if (typeof s !== "string") return "";
  return SIGN_CODE_TO_FULL[s.trim()] || s;
}

function createBrowserSwissProvider(swe: any, ayanamsa?: string, nodeType?: string) {
  const setSidMode = swe.cwrap("swe_set_sid_mode_wrap", null, ["number", "number", "number"]);
  const getAyanamsa = swe.cwrap("swe_get_ayanamsa_ut_wrap", "number", ["number"]);
  const calcUt = swe.cwrap("swe_calc_ut_wrap", "number", [
    "number",
    "number",
    "number",
    "number",
    "number",
  ]);
  const housesWrap = swe.cwrap("swe_houses_wrap", "number", [
    "number",
    "number",
    "number",
    "number",
    "number",
    "number",
  ]);
  const { sidMode, isSidereal } = ayanamsaToSidMode(ayanamsa);
  if (isSidereal) {
    setSidMode(sidMode, 0, 0);
  }
  const planetFlags = isSidereal ? CALC_FLAGS : SEFLG_SPEED | SEFLG_SWIEPH;
  const useTrueNode = (nodeType || "mean").trim().toLowerCase() === "true";
  const bodyIds = [
    SE_SUN,
    SE_MOON,
    SE_MARS,
    SE_MERCURY,
    SE_JUPITER,
    SE_VENUS,
    SE_SATURN,
    useTrueNode ? SE_TRUE_NODE : SE_MEAN_NODE,
  ];

  // Pre-allocate scratch buffers once per provider to avoid thousands of WASM malloc/free calls.
  const xxPtr = swe._malloc(6 * 8);
  const serrPtr = swe._malloc(256);
  const cuspsPtr = swe._malloc(13 * 8);
  const ascmcPtr = swe._malloc(10 * 8);
  const lonCache = new Map<string, [number, number]>();

  const calcLonSpeed = (jdUt: number, planet: number): [number, number] => {
    if (planet === 8) {
      const [lon, spd] = calcLonSpeed(jdUt, 7);
      return [((lon + 180) % 360 + 360) % 360, spd];
    }
    const body = bodyIds[planet];
    if (body === undefined) throw new Error(`Unknown planet id: ${planet}`);
    const key = `${Math.round(jdUt * 86400)}|${planet}`;
    const cached = lonCache.get(key);
    if (cached) return cached;

    if (isSidereal) setSidMode(sidMode, 0, 0);
    calcUt(jdUt, body, planetFlags, xxPtr, serrPtr);
    const lon = ((swe.getValue(xxPtr, "double") % 360) + 360) % 360;
    const spd = swe.getValue(xxPtr + 24, "double");
    const pair: [number, number] = [lon, spd];
    if (lonCache.size > 4096) lonCache.clear();
    lonCache.set(key, pair);
    return pair;
  };

  return {
    planetLongitude(jdUt: number, planet: number): number {
      return calcLonSpeed(jdUt, planet)[0];
    },
    planetLongitudeAndSpeed(jdUt: number, planet: number): [number, number] {
      return calcLonSpeed(jdUt, planet);
    },
    houses(jdUt: number, lat: number, lon: number, hsys: number) {
      let nutLon = 0;
      if (isSidereal) {
        setSidMode(sidMode, 0, 0);
        calcUt(jdUt, -1, 0, xxPtr, serrPtr);
        nutLon = swe.getValue(xxPtr + 16, "double");
      }
      const ayanamsaVal = isSidereal ? getAyanamsa(jdUt) : 0.0;
      housesWrap(jdUt, lat, lon, hsys, cuspsPtr, ascmcPtr);
      const toSid = (deg: number) =>
        isSidereal ? (((deg - nutLon - ayanamsaVal) % 360) + 360) % 360 : ((deg % 360) + 360) % 360;
      const ascendant = toSid(swe.getValue(ascmcPtr, "double"));
      const mc = toSid(swe.getValue(ascmcPtr + 8, "double"));
      const cusps: number[] = [];
      for (let i = 1; i <= 12; i++) {
        cusps.push(toSid(swe.getValue(cuspsPtr + i * 8, "double")));
      }
      return { ascendant, mc, cusps };
    },
  };
}

const wasmEngineCache = new Map<string, any>();

export async function getWasmEngine(ayanamsa?: string, nodeType?: string): Promise<any> {
  const key = `${(ayanamsa || "Lahiri").trim().toLowerCase()}|${(nodeType || "Mean").trim().toLowerCase()}`;
  const cached = wasmEngineCache.get(key);
  if (cached) return cached;
  const [swe, wasm] = await Promise.all([initSwissEphemeris(), initVedicWasm()]);
  const provider = createBrowserSwissProvider(swe, ayanamsa, nodeType);
  const eng = new wasm.WasmEngine(provider);
  wasmEngineCache.set(key, eng);
  return eng;
}

const FULL_SIGNS_ORDERED = [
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

function buildVargaHouseMap(vargaObj: any): Record<string, any> {
  const out: Record<string, any> = {};
  if (!vargaObj || typeof vargaObj !== "object") return out;
  if (vargaObj.house_1) return vargaObj;
  const lagnaSign = expandSignCode(vargaObj.lagna?.sign || "Ar");
  const lagnaIdx = Math.max(0, FULL_SIGNS_ORDERED.indexOf(lagnaSign));
  for (let h = 1; h <= 12; h++) {
    out[`house_${h}`] = {
      sign: FULL_SIGNS_ORDERED[(lagnaIdx + h - 1) % 12],
      planets: [],
    };
  }
  const planets = Array.isArray(vargaObj.planets) ? vargaObj.planets : [];
  for (const p of planets) {
    const hNum = Math.min(12, Math.max(1, Number(p.house || 1)));
    out[`house_${hNum}`].planets.push({
      ...p,
      sign: expandSignCode(p.sign),
    });
  }
  return out;
}

function normalizeChartForWeb(raw: any, birth: any, tz: number): any {
  if (!raw || typeof raw !== "object") return raw;
  if (raw.ascendant?.sign) {
    raw.ascendant.sign = expandSignCode(raw.ascendant.sign);
  }
  if (Array.isArray(raw.planetary_table)) {
    const d9Planets = Array.isArray(raw.divisional_charts?.D9?.planets)
      ? raw.divisional_charts.D9.planets
      : [];
    raw.planetary_table = raw.planetary_table.map((p: any) => {
      const d9Match = d9Planets.find((x: any) => x.name === p.name);
      const deg = p.longitude_deg ?? p.degree ?? 0;
      return {
        ...p,
        sign: expandSignCode(p.sign),
        navamsa_sign: expandSignCode(p.navamsa_sign || d9Match?.sign || ""),
        pada: p.nakshatra_pada ?? p.pada ?? 1,
        deg_in_sign: p.sign_degree ?? (typeof deg === "number" ? deg % 30 : 0),
        full_degree: deg,
      };
    });
  }
  // Build D1 chart_data (house_1..house_12) from raw.houses + raw.planetary_table
  const d1Map: Record<string, any> = {};
  const housesArr = Array.isArray(raw.houses) ? raw.houses : [];
  const ascIdx = Math.max(0, FULL_SIGNS_ORDERED.indexOf(raw.ascendant?.sign || "Aries"));
  for (let h = 1; h <= 12; h++) {
    const hObj = housesArr.find((x: any) => Number(x.number) === h);
    d1Map[`house_${h}`] = {
      sign: hObj?.sign ? expandSignCode(hObj.sign) : FULL_SIGNS_ORDERED[(ascIdx + h - 1) % 12],
      planets: [],
    };
  }
  for (const p of raw.planetary_table || []) {
    const hNum = Math.min(12, Math.max(1, Number(p.house || 1)));
    d1Map[`house_${hNum}`].planets.push(p);
  }
  raw.chart_data = d1Map;

  if (raw.divisional_charts && typeof raw.divisional_charts === "object") {
    raw.divisional_charts.D1 = d1Map;
    for (const vargaKey of Object.keys(raw.divisional_charts)) {
      if (vargaKey === "D1") continue;
      raw.divisional_charts[vargaKey] = buildVargaHouseMap(raw.divisional_charts[vargaKey]);
    }
    raw.navamsa_chart = raw.divisional_charts.D9 || raw.navamsa_chart || {};
  }
  if (raw.moon && typeof raw.moon === "object") {
    const moonSign = expandSignCode(raw.moon.sign);
    raw.moon.sign = moonSign;
    raw.moon_intelligence = {
      ...raw.moon,
      sign: moonSign,
      rashi: moonSign,
      pada: raw.moon.nakshatra_pada ?? raw.moon.pada ?? 1,
    };
  }
  if (raw.panchanga && typeof raw.panchanga === "object") {
    const p = raw.panchanga;
    if (!p.paksha && p.tithi?.paksha) {
      p.paksha = p.tithi.paksha;
    }
    if (!p.masa && p.lunar_month?.name) {
      p.masa = p.lunar_month.name;
    }
    if (!p.samvatsara_name && p.samvatsara != null) {
      const SAMVATSARA_60 = [
        "Prabhava", "Vibhava", "Shukla", "Pramodoota", "Prajothpatti", "Angirasa",
        "Shrimukha", "Bhava", "Yuva", "Dhata", "Ishvara", "Bahudhanya",
        "Pramadi", "Vikrama", "Vrisha", "Chitrabhanu", "Svabhanu", "Tarana",
        "Parthiva", "Vyaya", "Sarvajit", "Sarvadhari", "Virodhi", "Vikriti",
        "Khara", "Nandana", "Vijaya", "Jaya", "Manmatha", "Durmukhi",
        "Hevilambi", "Vilambi", "Vikari", "Sharvari", "Plava", "Shubhakrit",
        "Shobhakrit", "Krodhi", "Vishvavasu", "Parabhava", "Plavanga", "Kilaka",
        "Saumya", "Sadharana", "Virodhikrit", "Paridhavi", "Pramadicha", "Ananda",
        "Rakshasa", "Nala", "Pingala", "Kalayukti", "Siddharthi", "Raudra",
        "Durmati", "Dundubhi", "Rudhirodgari", "Raktakshi", "Krodhana", "Akshaya",
      ];
      if (typeof p.samvatsara === "number") {
        p.samvatsara_name = SAMVATSARA_60[((Math.round(p.samvatsara) - 1) % 60 + 60) % 60];
      } else {
        p.samvatsara_name = String(p.samvatsara);
      }
    }
    if (p.choghadiya && !Array.isArray(p.choghadiya) && typeof p.choghadiya === "object") {
      const mapChog = (arr: any) =>
        Array.isArray(arr)
          ? arr.map((c: any) => {
              const nm = String(c.name || "");
              const isGood = ["Amrit", "Shubh", "Labh", "Char"].includes(nm);
              return {
                ...c,
                nature: isGood ? "Auspicious" : "Inauspicious",
                start: String(c.start || "").slice(0, 5),
                end: String(c.end || "").slice(0, 5),
              };
            })
          : [];
      const dayArr = mapChog(p.choghadiya.day);
      const nightArr = mapChog(p.choghadiya.night);
      p.choghadiya_raw = p.choghadiya;
      p.choghadiya = dayArr;
      p.choghadiya_night = nightArr;
    }
    if (Array.isArray(p.shubha_hora) && !p.horas_day) {
      const mapHora = (arr: any[], offset: number) =>
        arr.map((h: any, idx: number) => {
          const pl = String(h.planet || "");
          const isGood = ["Jupiter", "Venus", "Mercury", "Moon"].includes(pl);
          return {
            hora_num: offset + idx + 1,
            planet: pl,
            nature: isGood ? "Auspicious" : "Inauspicious",
            start: String(h.start || "").slice(0, 5),
            end: String(h.end || "").slice(0, 5),
          };
        });
      p.horas_day = mapHora(p.shubha_hora.slice(0, 12), 0);
      p.horas_night = mapHora(p.shubha_hora.slice(12, 24), 12);
    }
    if (!p.masa_amanta && p.lunar_month?.name) {
      p.masa_amanta = p.lunar_month.name;
    }
    const fmtPair = (arr: any) =>
      Array.isArray(arr) && arr.length >= 2
        ? `${String(arr[0]).slice(0, 5)} - ${String(arr[1]).slice(0, 5)}`
        : undefined;
    if (!p.rahu_kaal && p.kaala_windows?.rahu_kaalam) {
      p.rahu_kaal = fmtPair(p.kaala_windows.rahu_kaalam);
    }
    if (!p.yamagandam && p.kaala_windows?.yamagandam) {
      p.yamagandam = fmtPair(p.kaala_windows.yamagandam);
    }
    if (!p.gulikai && p.kaala_windows?.gulikai) {
      p.gulikai = fmtPair(p.kaala_windows.gulikai);
    }
    if (!p.abhijit_muhurat && p.abhijit_muhurta) {
      p.abhijit_muhurat = fmtPair(p.abhijit_muhurta);
    }
    const parts = String(birth.date || "").split("/");
    const yr = parts.length === 3 ? Number(parts[2]) : new Date().getFullYear();
    const mo = parts.length === 3 ? Number(parts[1]) : new Date().getMonth() + 1;
    if (!p.vikram_samvat && Number.isFinite(yr)) {
      p.vikram_samvat = mo >= 4 ? yr + 57 : yr + 56;
    }
    if (!p.shaka_samvat && Number.isFinite(yr)) {
      p.shaka_samvat = mo >= 4 ? yr - 78 : yr - 79;
    }
  }
  if (raw.yogas?.yogas_engine_raw?.classical_yogas && !Array.isArray(raw.yogas)) {
    raw.yogas_raw = raw.yogas;
    raw.yogas = raw.yogas.yogas_engine_raw.classical_yogas.map((y: any) => ({
      ...y,
      name: String(y.name || "Yoga")
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase()),
      description: Array.isArray(y.planets) ? `Planets: ${y.planets.join(", ")}` : "",
    }));
  }
  if (Array.isArray(raw.vimshottari_timeline)) {
    const normDasha = (node: any): any => {
      if (!node || typeof node !== "object") return node;
      const start = node.start || node.start_date || "";
      const end = node.end || node.end_date || "";
      return {
        ...node,
        start,
        start_date: start,
        end,
        end_date: end,
        antardashas: Array.isArray(node.antardashas) ? node.antardashas.map(normDasha) : undefined,
        pratyantardashas: Array.isArray(node.pratyantardashas)
          ? node.pratyantardashas.map(normDasha)
          : undefined,
      };
    };
    raw.vimshottari_timeline = raw.vimshottari_timeline.map(normDasha);
  }
  if (!raw.shadbala && raw.strength?.shadbala && typeof raw.strength.shadbala === "object") {
    const planet_balas: Record<string, any> = {};
    for (const [k, v] of Object.entries<any>(raw.strength.shadbala)) {
      planet_balas[k] = {
        ...v,
        strength_ratio: v.strength_ratio ?? v.strength_ratio_raw ?? 1.0,
      };
    }
    raw.shadbala = { planet_balas };
  }
  raw.city = birth.city || raw.location?.city || "";
  raw.latitude = Number(birth.lat);
  raw.longitude = Number(birth.lon);
  raw.timezone = tz;
  raw.birth_date = birth.date;
  raw.birth_time = birth.time;
  return raw;
}

/**
 * Convert standard calendar date & time into UTC Julian Day
 */
export function getJulianDayUT(
  dateStr: string, // "YYYY-MM-DD" or "DD/MM/YYYY"
  timeStr: string, // "HH:MM" or "HH:MM:SS"
  tzOffsetHours: number,
): { jdUT: number; year: number; month: number; day: number; hourUT: number } {
  let year = 2000,
    month = 1,
    day = 1;
  const cleanDate = dateStr.trim();
  if (cleanDate.includes("/")) {
    const parts = cleanDate.split("/").map(Number);
    day = parts[0];
    month = parts[1];
    year = parts[2];
  } else if (cleanDate.includes("-")) {
    const parts = cleanDate.split("-").map(Number);
    if (parts[0] > 1000) {
      year = parts[0];
      month = parts[1];
      day = parts[2];
    } else {
      day = parts[0];
      month = parts[1];
      year = parts[2];
    }
  }

  const timeParts = timeStr.trim().split(":").map(Number);
  const hour = timeParts[0] || 0;
  const minute = timeParts[1] || 0;
  const second = timeParts[2] || 0;

  const localDecimalHour = hour + minute / 60 + second / 3600;
  const utDecimalHour = localDecimalHour - tzOffsetHours;

  let y = year;
  let m = month;
  const d = day + utDecimalHour / 24.0;

  if (m <= 2) {
    y -= 1;
    m += 12;
  }

  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);

  const jdUT = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;

  if (![jdUT, year, month, day, utDecimalHour].every(Number.isFinite)) {
    throw new Error("Invalid date/time input.");
  }

  return { jdUT, year, month, day, hourUT: utDecimalHour };
}

/**
 * High-precision Astronomical Sunrise and Sunset calculation
 * Accurately aligns local solar noon, Equation of Time, and atmospheric refraction.
 */
export function calcAstronomicalSunriseSunset(
  year: number,
  month: number,
  day: number,
  lat: number,
  lon: number,
  tz: number,
): {
  sunriseJd: number;
  sunsetJd: number;
  nextSunriseJd: number;
  sunriseLocal: string;
  sunsetLocal: string;
} {
  let y = year,
    m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  const jd0 = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + B - 1524.5;
  const jdMidnightUT = jd0 - tz / 24.0;

  function calcSun(jdMidUT: number) {
    const T = (jdMidUT + 0.5 - 2451545.0) / 36525.0;
    let L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360;
    if (L0 < 0) L0 += 360;

    let M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) % 360;
    if (M < 0) M += 360;
    const Mrad = (M * Math.PI) / 180;

    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const C =
      Math.sin(Mrad) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
      Math.sin(2 * Mrad) * (0.019993 - 0.000101 * T) +
      Math.sin(3 * Mrad) * 0.000289;

    const trueLon = L0 + C;
    const eps = (23.439291 - 0.0130042 * T) * (Math.PI / 180);
    const y_tan = Math.tan(eps / 2) * Math.tan(eps / 2);
    const L0rad = (L0 * Math.PI) / 180;

    const eot =
      4 *
      (180 / Math.PI) *
      (y_tan * Math.sin(2 * L0rad) -
        2 * e * Math.sin(Mrad) +
        4 * e * y_tan * Math.sin(Mrad) * Math.cos(2 * L0rad) -
        0.5 * y_tan * y_tan * Math.sin(4 * L0rad) -
        1.25 * e * e * Math.sin(2 * Mrad));

    const sinDec = Math.sin(eps) * Math.sin((trueLon * Math.PI) / 180);
    const dec = Math.asin(sinDec);

    const rad = Math.PI / 180;
    const phi = lat * rad;
    // Standard atmospheric refraction + solar radius = 50 arcminutes = 0.8333 degrees
    const cosH0 =
      (Math.sin(-0.8333 * rad) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    const H0 = Math.acos(Math.max(-1, Math.min(1, cosH0))) / rad;

    const solarNoonLocal = 12.0 - (lon - tz * 15) / 15.0 - eot / 60.0;
    const sunriseLocalH = solarNoonLocal - H0 / 15.0;
    const sunsetLocalH = solarNoonLocal + H0 / 15.0;

    return {
      sunriseJd: jdMidUT + sunriseLocalH / 24.0,
      sunsetJd: jdMidUT + sunsetLocalH / 24.0,
      sunriseLocalH,
      sunsetLocalH,
    };
  }

  const today = calcSun(jdMidnightUT);
  const tomorrow = calcSun(jdMidnightUT + 1.0);

  const formatH = (h: number) => {
    let normalized = ((h % 24) + 24) % 24;
    const totalSecs = Math.round(normalized * 3600);
    const hh = Math.floor(totalSecs / 3600) % 24;
    const mm = Math.floor((totalSecs % 3600) / 60);
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  };

  return {
    sunriseJd: today.sunriseJd,
    sunsetJd: today.sunsetJd,
    nextSunriseJd: tomorrow.sunriseJd,
    sunriseLocal: formatH(today.sunriseLocalH),
    sunsetLocal: formatH(today.sunsetLocalH),
  };
}

/**
 * Compute sunrise & sunset using Swiss Ephemeris (`swe_calc_ut_wrap` + `swe_azalt_wrap`)
 * matching `backend_rust::swiss::calculate_sunrise_sunset` (`swe_rise_trans` apparent upper limb,
 * true altitude threshold -50 arcmin = -0.8333333 deg).
 * Falls back to `calcAstronomicalSunriseSunset` if polar day/night prevents crossing.
 */
function calculateSwissSunriseSunset(
  swe: any,
  year: number,
  month: number,
  day: number,
  lat: number,
  lon: number,
  tz: number,
): { sunriseJd: number; sunsetJd: number; nextSunriseJd: number } {
  const approx = calcAstronomicalSunriseSunset(year, month, day, lat, lon, tz);
  const xx = swe._malloc(6 * 8);
  const serr = swe._malloc(256);
  const geopos = swe._malloc(3 * 8);
  const xaz = swe._malloc(3 * 8);

  try {
    swe.setValue(geopos, lon, "double");
    swe.setValue(geopos + 8, lat, "double");
    swe.setValue(geopos + 16, 0, "double");

    const evalAltAndTarget = (jd: number): { alt: number; target: number } => {
      swe.ccall(
        "swe_calc_ut_wrap",
        "number",
        ["number", "number", "number", "number", "number"],
        [jd, SE_SUN, SEFLG_SWIEPH, xx, serr],
      );
      const distAu = swe.getValue(xx + 16, "double") || 1.0;
      swe.ccall(
        "swe_azalt_wrap",
        null,
        ["number", "number", "number", "number", "number", "number", "number"],
        [jd, SE_ECL2HOR, geopos, 0, 0, xx, xaz],
      );
      const alt = swe.getValue(xaz + 8, "double"); // xaz[1] = true altitude
      // Match swe_rise_trans (swecl.c): 34.4556' horizon refraction + distance-adjusted solar semidiameter
      const semiDiamDeg = (Math.asin(0.0046524 / distAu) * 180.0) / Math.PI;
      return { alt, target: -(34.4556 / 60.0 + semiDiamDeg) };
    };

    const bracket = 1.5 / 24.0; // +/- 90 min around analytical estimate

    const bisect = (guess: number, rising: boolean): number | null => {
      let lo = guess - bracket;
      let hi = guess + bracket;
      const loEval = evalAltAndTarget(lo);
      const hiEval = evalAltAndTarget(hi);
      if (
        rising
          ? !(loEval.alt < loEval.target && hiEval.alt >= hiEval.target)
          : !(loEval.alt > loEval.target && hiEval.alt <= hiEval.target)
      ) {
        return null;
      }
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) * 0.5;
        const midEval = evalAltAndTarget(mid);
        if (rising ? midEval.alt < midEval.target : midEval.alt > midEval.target) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      return (lo + hi) * 0.5;
    };

    const sunriseJd = bisect(approx.sunriseJd, true) ?? approx.sunriseJd;
    const sunsetJd = bisect(approx.sunsetJd, false) ?? approx.sunsetJd;
    const nextSunriseJd = bisect(approx.nextSunriseJd, true) ?? approx.nextSunriseJd;
    return { sunriseJd, sunsetJd, nextSunriseJd };
  } finally {
    swe._free(xx);
    swe._free(serr);
    swe._free(geopos);
    swe._free(xaz);
  }
}

/**
 * Compute Vedic Chart in the browser using WASM
 */
export async function computeClientChart(data: any): Promise<any> {
  if (typeof data?.date !== "string" || typeof data?.time !== "string") {
    throw new Error("Invalid date/time input.");
  }
  const tz = Number(data.timezone ?? data.timezone_offset_hours ?? 5.5);
  const lat = Number(data.lat);
  const lon = Number(data.lon);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new Error("Invalid latitude.");
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new Error("Invalid longitude.");
  if (!Number.isFinite(tz) || tz < -24 || tz > 24) throw new Error("Invalid timezone offset.");

  const profile = data.profile || {
    ayanamsa: "Lahiri",
    node_type: "Mean",
    house_system: "WholeSign",
    dasha_year: "MeanSidereal365.256364",
    dasha_start: "birth",
  };
  const engine = await getWasmEngine(profile.ayanamsa, profile.node_type);
  const req = {
    birth_data: {
      date: data.date,
      time: data.time,
      city: data.city || "Custom",
      lat,
      lon,
      timezone_offset_hours: tz,
    },
    profile,
  };
  const raw = JSON.parse(engine.chartComplete(JSON.stringify(req)));
  return normalizeChartForWeb(raw, data, tz);
}

export async function computeClientCompatibility(payload: any): Promise<any> {
  const engine = await getWasmEngine("Lahiri", "Mean");
  const normSide = (side: any) => {
    const b = side?.birth_data || side || {};
    return {
      birth_data: {
        date: b.date,
        time: b.time,
        city: b.city || "Custom",
        lat: Number(b.lat),
        lon: Number(b.lon),
        timezone_offset_hours: Number(b.timezone_offset_hours ?? b.timezone ?? 5.5),
      },
    };
  };
  const req = {
    boy: normSide(payload.boy),
    girl: normSide(payload.girl),
    method: payload.method || "North",
  };
  return JSON.parse(engine.compatibility(JSON.stringify(req)));
}

/**
 * Compute Muhurtha in the browser using jyotish-wasm
 */
export async function computeClientMuhurtha(payload: any): Promise<any> {
  const engine = await getWasmEngine("Lahiri", "Mean");
  const req = {
    date: payload.date,
    time: payload.time,
    lat: Number(payload.lat),
    lon: Number(payload.lon),
    timezone_offset_hours: Number(payload.timezone_offset_hours ?? payload.timezone ?? 5.5),
    activity: String(payload.activity || "general").toLowerCase(),
    direction: payload.direction || undefined,
    birth_moon_nakshatra: payload.birth_moon_nakshatra || undefined,
    birth_moon_sign: payload.birth_moon_sign || undefined,
  };
  return JSON.parse(engine.muhurthaEvaluate(JSON.stringify(req)));
}

const MASA_NAMES = [
  "Chaitra",
  "Vaishakha",
  "Jyeshtha",
  "Ashadha",
  "Shravana",
  "Bhadrapada",
  "Ashvina",
  "Kartika",
  "Margashirsha",
  "Pausha",
  "Magha",
  "Phalguna",
];

const VARA_SANSKRIT = [
  "Somavara",
  "Mangalavara",
  "Budhavara",
  "Guruvara",
  "Shukravara",
  "Shanivara",
  "Ravivara",
];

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

function checkDaySankranti(
  swe: any,
  jdStart: number,
  jdEnd: number,
): { signIndex: number; signName: string } | null {
  const { sun: sStart } = getSunMoonSidereal(swe, jdStart);
  const { sun: sEnd } = getSunMoonSidereal(swe, jdEnd);
  const r1 = Math.floor(sStart / 30.0);
  const r2 = Math.floor(sEnd / 30.0);
  if (r1 !== r2) {
    const r2Idx = ((r2 % 12) + 12) % 12;
    return { signIndex: r2Idx, signName: ZODIAC_SIGNS[r2Idx] };
  }
  return null;
}

function getSunMoonSidereal(swe: any, jdUT: number): { sun: number; moon: number } {
  // Always use Lahiri for Panchanga / Lunar Month / Sankranti (matches swiss::get_sun_moon_sidereal)
  swe.ccall("swe_set_sid_mode_wrap", null, ["number", "number", "number"], [1, 0, 0]);
  const xxPtr = swe._malloc(6 * 8);
  const serrPtr = swe._malloc(256);

  try {
    swe.ccall(
      "swe_calc_ut_wrap",
      "number",
      ["number", "number", "number", "number", "number"],
      [jdUT, SE_SUN, CALC_FLAGS, xxPtr, serrPtr],
    );
    const sun = ((swe.getValue(xxPtr, "double") % 360) + 360) % 360;

    swe.ccall(
      "swe_calc_ut_wrap",
      "number",
      ["number", "number", "number", "number", "number"],
      [jdUT, SE_MOON, CALC_FLAGS, xxPtr, serrPtr],
    );
    const moon = ((swe.getValue(xxPtr, "double") % 360) + 360) % 360;

    return { sun, moon };
  } finally {
    swe._free(xxPtr);
    swe._free(serrPtr);
  }
}

function findExactNewMoon(swe: any, jd: number, opt: number): number {
  const { sun, moon } = getSunMoonSidereal(swe, jd);
  const diff = (moon - sun + 360) % 360;
  const initialOffset =
    opt < 0
      ? diff < 1.0
        ? -29.53
        : -diff / 12.190749
      : diff > 359.0
        ? 29.53
        : (360.0 - diff) / 12.190749;

  let curJd = jd + initialOffset;
  for (let i = 0; i < 4; i++) {
    const { sun: sCur, moon: mCur } = getSunMoonSidereal(swe, curJd);
    const d = (mCur - sCur + 360) % 360;
    const dSigned = d > 180.0 ? d - 360.0 : d;
    curJd -= dSigned / 12.190749;
  }
  return curJd;
}

function findExactFullMoon(swe: any, jd: number, opt: number): number {
  const { sun, moon } = getSunMoonSidereal(swe, jd);
  const diff = (moon - sun + 360) % 360;
  const diffFromTarget = (diff - 180 + 360) % 360;
  const initialOffset =
    opt < 0
      ? diffFromTarget < 1.0
        ? -29.53
        : -diffFromTarget / 12.190749
      : diffFromTarget > 359.0
        ? 29.53
        : (360.0 - diffFromTarget) / 12.190749;

  let curJd = jd + initialOffset;
  for (let i = 0; i < 4; i++) {
    const { sun: sCur, moon: mCur } = getSunMoonSidereal(swe, curJd);
    const d = (mCur - sCur + 360) % 360;
    const dDiff = (d - 180 + 360) % 360;
    const dSigned = dDiff > 180.0 ? dDiff - 360.0 : dDiff;
    curJd -= dSigned / 12.190749;
  }
  return curJd;
}

function getLunarMonthInfo(
  swe: any,
  jdUT: number,
  usePurnimanta: boolean,
): { lunarMonth: number; isLeap: boolean; isNija: boolean } {
  const lastNm = findExactNewMoon(swe, jdUT, -1);
  const nextNm = findExactNewMoon(swe, jdUT, 1);
  const { sun: sunLast } = getSunMoonSidereal(swe, lastNm);
  const { sun: sunNext } = getSunMoonSidereal(swe, nextNm);
  const rashiLast = Math.floor(sunLast / 30);
  const rashiNext = Math.floor(sunNext / 30);

  const isLeap = rashiLast === rashiNext;
  let lunarMonth = (rashiLast + 1) % 12;

  let isNija = false;
  if (!isLeap) {
    const prevLastNm = findExactNewMoon(swe, lastNm - 1.0, -1);
    const { sun: prevSunLast } = getSunMoonSidereal(swe, prevLastNm);
    const prevRashiLast = Math.floor(prevSunLast / 30);
    const prevIsLeap = prevRashiLast === rashiLast;
    const prevMasa = (prevRashiLast + 1) % 12;
    if (prevIsLeap && prevMasa === lunarMonth) {
      isNija = true;
    }
  }

  if (usePurnimanta) {
    const { sun: s, moon: m } = getSunMoonSidereal(swe, jdUT);
    const moonSun = (m - s + 360) % 360;
    const tithiIdx = Math.floor(moonSun / 12);
    if (tithiIdx >= 15) {
      lunarMonth = (lunarMonth + 1) % 12;
    }
  }

  return { lunarMonth, isLeap, isNija };
}

function jdToLocalDate(jdUT: number, tz: number): { year: number; month: number; day: number } {
  const unixTs = (jdUT - 2440587.5) * 86400.0;
  const localMs = (unixTs + tz * 3600) * 1000;
  const d = new Date(localMs);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

interface MonthCycleInfo {
  startDate: { year: number; month: number; day: number };
  days: Array<{ year: number; month: number; day: number }>;
  masaIndex: number;
  isAdhik: boolean;
  isNija: boolean;
  vikramSamvat: number;
  shakaSamvat: number;
}

function getYearLunarCycles(
  swe: any,
  year: number,
  tradition: string,
  lat: number,
  lon: number,
  tz: number,
): MonthCycleInfo[] {
  const usePurnimanta = tradition === "purnimanta" || tradition === "north";
  const isKartikadi = tradition === "gujarat";

  // Scan from Nov 15 previous year to March 15 next year
  const { jdUT: scanStartJd } = getJulianDayUT(`15/11/${year - 1}`, "12:00", tz);
  const { jdUT: scanEndJd } = getJulianDayUT(`15/03/${year + 1}`, "12:00", tz);

  const cycles: MonthCycleInfo[] = [];
  let curNm = findExactNewMoon(swe, scanStartJd, 1);

  for (let step = 0; step < 18; step++) {
    if (curNm >= scanEndJd) break;
    const nextNm = findExactNewMoon(swe, curNm + 20.0, 1);
    if (nextNm <= curNm + 20.0) {
      curNm += 29.53;
      continue;
    }

    const { sun: sunCurr } = getSunMoonSidereal(swe, curNm);
    const { sun: sunNext } = getSunMoonSidereal(swe, nextNm);
    const rashiCurr = Math.floor(sunCurr / 30);
    const rashiNext = Math.floor(sunNext / 30);

    const isLeap = rashiCurr === rashiNext;
    const baseAmantaMasa = (rashiCurr + 1) % 12;

    let isNija = false;
    if (!isLeap) {
      const prevNm = findExactNewMoon(swe, curNm - 1.0, -1);
      const { sun: prevSun } = getSunMoonSidereal(swe, prevNm);
      const prevRashi = Math.floor(prevSun / 30);
      if (prevRashi === rashiCurr) {
        isNija = true;
      }
    }

    let startJd = curNm;
    let endJd = nextNm;
    if (usePurnimanta) {
      startJd = findExactFullMoon(swe, curNm, -1);
      endJd = findExactFullMoon(swe, nextNm, -1);
    }

    const approxStartDate = jdToLocalDate(startJd, tz);
    const sSunrise = calculateSwissSunriseSunset(
      swe,
      approxStartDate.year,
      approxStartDate.month,
      approxStartDate.day,
      lat,
      lon,
      tz,
    ).sunriseJd;
    let startDate = approxStartDate;
    if (startJd >= sSunrise) {
      const nextD = new Date(
        Date.UTC(approxStartDate.year, approxStartDate.month - 1, approxStartDate.day + 1),
      );
      startDate = {
        year: nextD.getUTCFullYear(),
        month: nextD.getUTCMonth() + 1,
        day: nextD.getUTCDate(),
      };
    }

    const approxEndDate = jdToLocalDate(endJd, tz);
    const eSunrise = calculateSwissSunriseSunset(
      swe,
      approxEndDate.year,
      approxEndDate.month,
      approxEndDate.day,
      lat,
      lon,
      tz,
    ).sunriseJd;
    let nextStartDate = approxEndDate;
    if (endJd >= eSunrise) {
      const nextD = new Date(
        Date.UTC(approxEndDate.year, approxEndDate.month - 1, approxEndDate.day + 1),
      );
      nextStartDate = {
        year: nextD.getUTCFullYear(),
        month: nextD.getUTCMonth() + 1,
        day: nextD.getUTCDate(),
      };
    }

    const days: Array<{ year: number; month: number; day: number }> = [];
    let curDayDate = new Date(Date.UTC(startDate.year, startDate.month - 1, startDate.day));
    const endDayDate = new Date(
      Date.UTC(nextStartDate.year, nextStartDate.month - 1, nextStartDate.day),
    );

    let count = 0;
    while (curDayDate < endDayDate && count < 32) {
      days.push({
        year: curDayDate.getUTCFullYear(),
        month: curDayDate.getUTCMonth() + 1,
        day: curDayDate.getUTCDate(),
      });
      curDayDate.setUTCDate(curDayDate.getUTCDate() + 1);
      count++;
    }
    if (days.length < 29) {
      while (days.length < 29) {
        days.push({
          year: curDayDate.getUTCFullYear(),
          month: curDayDate.getUTCMonth() + 1,
          day: curDayDate.getUTCDate(),
        });
        curDayDate.setUTCDate(curDayDate.getUTCDate() + 1);
      }
    } else if (days.length > 30) {
      days.length = 30;
    }

    const isAfterNewYear = isKartikadi
      ? baseAmantaMasa >= 7 || startDate.month >= 11
      : startDate.month >= 4 || (startDate.month === 3 && baseAmantaMasa === 0);

    const vikramSamvat = isAfterNewYear ? startDate.year + 57 : startDate.year + 56;
    const shakaSamvat =
      startDate.month >= 4 || (startDate.month === 3 && baseAmantaMasa === 0)
        ? startDate.year - 78
        : startDate.year - 79;

    cycles.push({
      startDate,
      days,
      masaIndex: baseAmantaMasa,
      isAdhik: isLeap,
      isNija,
      vikramSamvat,
      shakaSamvat,
    });

    curNm = nextNm;
  }

  return cycles;
}

/**
 * Compute Monthly Panchanga Calendar in the browser using WASM
 */
export async function computeClientCalendar(payload: {
  year: number;
  month: number;
  lat: number;
  lon: number;
  timezone: number;
  tradition?: string;
  view_mode?: string;
  lunar_masa?: number;
  masa_type?: string;
  is_adhik?: boolean;
}): Promise<any> {
  const year = Number(payload.year);
  const month = Number(payload.month);
  const lat = Number(payload.lat);
  const lon = Number(payload.lon);
  const tz = Number(payload.timezone ?? 5.5);
  if (!Number.isInteger(year) || year < 1 || year > 9999) throw new Error("Invalid year.");
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error("Invalid month.");
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new Error("Invalid latitude.");
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new Error("Invalid longitude.");
  if (!Number.isFinite(tz) || tz < -24 || tz > 24) throw new Error("Invalid timezone offset.");

  const engine = await getWasmEngine("Lahiri", "Mean");
  const req = {
    year,
    month,
    lat,
    lon,
    timezone_offset_hours: tz,
    tradition: payload.tradition || "gujarat",
    view_mode: payload.view_mode || "lunar",
    lunar_masa: payload.lunar_masa ?? undefined,
    masa_type: payload.masa_type ?? undefined,
    is_adhik: payload.is_adhik ?? undefined,
  };
  return JSON.parse(engine.calendar(JSON.stringify(req)));
}

export interface PanchangaTimelineSegment {
  index: number;
  name: string;
  startJd: number;
  endJd: number;
}

export interface PanchangaTimelineData {
  sunriseJd: number;
  sunsetJd: number;
  nextSunriseJd: number;
  tzHours: number;
  tithis: PanchangaTimelineSegment[];
  nakshatras: PanchangaTimelineSegment[];
  yogas: PanchangaTimelineSegment[];
  karanas: PanchangaTimelineSegment[];
}

const TIMELINE_TITHI_NAMES = [
  "Shukla Pratipada",
  "Shukla Dwitiya",
  "Shukla Tritiya",
  "Shukla Chaturthi",
  "Shukla Panchami",
  "Shukla Shashthi",
  "Shukla Saptami",
  "Shukla Ashtami",
  "Shukla Navami",
  "Shukla Dashami",
  "Shukla Ekadashi",
  "Shukla Dwadashi",
  "Shukla Trayodashi",
  "Shukla Chaturdashi",
  "Purnima",
  "Krishna Pratipada",
  "Krishna Dwitiya",
  "Krishna Tritiya",
  "Krishna Chaturthi",
  "Krishna Panchami",
  "Krishna Shashthi",
  "Krishna Saptami",
  "Krishna Ashtami",
  "Krishna Navami",
  "Krishna Dashami",
  "Krishna Ekadashi",
  "Krishna Dwadashi",
  "Krishna Trayodashi",
  "Krishna Chaturdashi",
  "Amavasya",
];

const TIMELINE_NAKSHATRA_NAMES = [
  "Ashwini",
  "Bharani",
  "Krittika",
  "Rohini",
  "Mrigashira",
  "Ardra",
  "Punarvasu",
  "Pushya",
  "Ashlesha",
  "Magha",
  "Purva Phalguni",
  "Uttara Phalguni",
  "Hasta",
  "Chitra",
  "Swati",
  "Vishakha",
  "Anuradha",
  "Jyeshtha",
  "Mula",
  "Purva Ashadha",
  "Uttara Ashadha",
  "Shravana",
  "Dhanishta",
  "Shatabhisha",
  "Purva Bhadrapada",
  "Uttara Bhadrapada",
  "Revati",
];

const TIMELINE_YOGA_NAMES = [
  "Vishkambha",
  "Priti",
  "Ayushman",
  "Saubhagya",
  "Shobhana",
  "Atiganda",
  "Sukarma",
  "Dhriti",
  "Shoola",
  "Ganda",
  "Vriddhi",
  "Dhruva",
  "Vyaghata",
  "Harshana",
  "Vajra",
  "Siddhi",
  "Vyatipata",
  "Variyana",
  "Parigha",
  "Shiva",
  "Siddha",
  "Sadhya",
  "Shubha",
  "Shukla",
  "Brahma",
  "Indra",
  "Vaidhriti",
];

const TIMELINE_KARANA_NAMES = [
  "Bava",
  "Balava",
  "Kaulava",
  "Taitila",
  "Gara",
  "Vanija",
  "Vishti (Bhadra)",
  "Shakuni",
  "Chatushpada",
  "Naga",
  "Kimstughna",
];

function karanaIndexFromHalfTithi(halfIdx: number): number {
  if (halfIdx === 0) return 10; // Kimstughna
  if (halfIdx >= 1 && halfIdx <= 56) return (halfIdx - 1) % 7;
  if (halfIdx === 57) return 7; // Shakuni
  if (halfIdx === 58) return 8; // Chatushpada
  return 9; // Naga
}

/**
 * Compute exact 24-hour Sunrise-to-Next-Sunrise Panchanga limb transitions
 * using Swiss Ephemeris WASM (Lahiri sidereal) for the Daily Panchang timeline.
 */
export async function computeClientPanchangaTimeline(payload: {
  date: string;
  lat: number;
  lon: number;
  timezone: number;
}): Promise<PanchangaTimelineData> {
  const swe = await initSwissEphemeris();
  const tz = Number(payload.timezone ?? 5.5);
  const lat = Number(payload.lat);
  const lon = Number(payload.lon);
  const { year, month, day } = getJulianDayUT(payload.date, "12:00", tz);

  const { sunriseJd, sunsetJd, nextSunriseJd } = calculateSwissSunriseSunset(
    swe,
    year,
    month,
    day,
    lat,
    lon,
    tz,
  );

  const evalLimbs = (jd: number) => {
    const { sun, moon } = getSunMoonSidereal(swe, jd);
    const diff = (((moon - sun) % 360) + 360) % 360;
    const sum = (((sun + moon) % 360) + 360) % 360;
    return {
      tithi: Math.floor(diff / 12.0) % 30,
      nakshatra: Math.floor((moon * 27.0) / 360.0) % 27,
      yoga: Math.floor((sum * 27.0) / 360.0) % 27,
      karanaHalf: Math.floor(diff / 6.0) % 60,
    };
  };

  const steps = 24;
  const dt = (nextSunriseJd - sunriseJd) / steps;
  const samples = Array.from({ length: steps + 1 }, (_, i) => {
    const jd = sunriseJd + i * dt;
    return { jd, ...evalLimbs(jd) };
  });

  const buildTrack = (
    key: "tithi" | "nakshatra" | "yoga" | "karanaHalf",
    labelFor: (idx: number) => { index: number; name: string },
  ): PanchangaTimelineSegment[] => {
    const segs: PanchangaTimelineSegment[] = [];
    let curVal = samples[0][key];
    let curStart = sunriseJd;

    for (let i = 1; i <= steps; i++) {
      const nextVal = samples[i][key];
      if (nextVal !== curVal) {
        let lo = samples[i - 1].jd;
        let hi = samples[i].jd;
        for (let b = 0; b < 20; b++) {
          const mid = (lo + hi) * 0.5;
          const mVal = evalLimbs(mid)[key];
          if (mVal === curVal) lo = mid;
          else hi = mid;
        }
        const transitionJd = (lo + hi) * 0.5;
        const meta = labelFor(curVal);
        segs.push({ ...meta, startJd: curStart, endJd: transitionJd });
        curVal = nextVal;
        curStart = transitionJd;
      }
    }
    const lastMeta = labelFor(curVal);
    segs.push({ ...lastMeta, startJd: curStart, endJd: nextSunriseJd });
    return segs;
  };

  return {
    sunriseJd,
    sunsetJd,
    nextSunriseJd,
    tzHours: tz,
    tithis: buildTrack("tithi", (idx) => ({
      index: idx,
      name: TIMELINE_TITHI_NAMES[idx] || "Pratipada",
    })),
    nakshatras: buildTrack("nakshatra", (idx) => ({
      index: idx,
      name: TIMELINE_NAKSHATRA_NAMES[idx] || "Ashwini",
    })),
    yogas: buildTrack("yoga", (idx) => ({
      index: idx,
      name: TIMELINE_YOGA_NAMES[idx] || "Vishkambha",
    })),
    karanas: buildTrack("karanaHalf", (halfIdx) => {
      const kIdx = karanaIndexFromHalfTithi(halfIdx);
      return {
        index: kIdx,
        name: TIMELINE_KARANA_NAMES[kIdx] || "Bava",
      };
    }),
  };
}

/**
 * Compute Planetary Transits (Gochara) in the browser using Swiss Ephemeris + vedic_wasm
 */
export async function computeClientTransits(payload: {
  birth_data: {
    date: string;
    time: string;
    city?: string;
    lat: number;
    lon: number;
    timezone?: number;
    profile?: { ayanamsa?: string; node_type?: string; house_system?: string };
  };
  transit_date: string;
  transit_time: string;
  natal_ascendant_degree?: number;
  natal_moon_sign?: string;
}): Promise<any> {
  const profile = payload.birth_data.profile || {
    ayanamsa: "Lahiri",
    node_type: "Mean",
    house_system: "WholeSign",
  };
  const engine = await getWasmEngine(profile.ayanamsa, profile.node_type);
  const tz = Number(payload.birth_data.timezone ?? 5.5);
  const req = {
    birth_data: {
      date: payload.birth_data.date,
      time: payload.birth_data.time,
      city: payload.birth_data.city || "Custom",
      lat: Number(payload.birth_data.lat),
      lon: Number(payload.birth_data.lon),
      timezone_offset_hours: tz,
    },
    profile,
    transit_date: payload.transit_date,
    transit_time: payload.transit_time,
  };
  const res = JSON.parse(engine.transits(JSON.stringify(req)));
  if (Array.isArray(res.transit_planets)) {
    res.transit_planets = res.transit_planets.map((p: any) => ({
      ...p,
      sign: expandSignCode(p.sign),
    }));
  }
  return res;
}
