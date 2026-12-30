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
  // Mirrors the Rust engine's `ProfileParsed::ayanamsa_mode` + `swe_sid_mode`
  // table so the browser Swiss provider and the jyotish-wasm profile agree.
  const normalized = (name || "lahiri")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  switch (normalized) {
    case "raman":
      return { sidMode: 3, isSidereal: true };
    case "kp":
    case "krishnamurti":
      return { sidMode: 5, isSidereal: true };
    case "yukteshwar":
      return { sidMode: 7, isSidereal: true };
    case "truechitra":
    case "truecitra":
    case "truelahiri":
      return { sidMode: 27, isSidereal: true };
    case "truepushya":
    case "pushyapaksha":
      return { sidMode: 29, isSidereal: true };
    case "suryasiddhanta":
      return { sidMode: 21, isSidereal: true };
    case "sscitra":
      return { sidMode: 26, isSidereal: true };
    case "ushashashi":
      return { sidMode: 4, isSidereal: true };
    case "suryasiddhantamsun":
      return { sidMode: 22, isSidereal: true };
    case "aryabhata":
      return { sidMode: 23, isSidereal: true };
    case "aryabhatamsun":
      return { sidMode: 24, isSidereal: true };
    case "ssrevati":
      return { sidMode: 25, isSidereal: true };
    case "truerevati":
      return { sidMode: 28, isSidereal: true };
    case "truemula":
      return { sidMode: 35, isSidereal: true };
    case "kpsenthil":
    case "krishnamurtivp291":
      return { sidMode: 45, isSidereal: true };
    case "fagan":
    case "faganbradley":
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
    .replace(/[\s_-]+/g, "");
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
    case "whole":
    case "wholesign":
      return 87; // 'W'
    default:
      return 65; // 'A' (Equal / Ascendant cusp)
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
  // Prefer direct Emscripten exports (avoid cwrap argument marshalling on
  // hot paths); fall back to cwrap if the build does not expose them.
  const setSidMode =
    swe._swe_set_sid_mode_wrap ||
    swe.cwrap("swe_set_sid_mode_wrap", null, ["number", "number", "number"]);
  const getAyanamsa =
    swe._swe_get_ayanamsa_ut_wrap ||
    swe.cwrap("swe_get_ayanamsa_ut_wrap", "number", ["number"]);
  const calcUt =
    swe._swe_calc_ut_wrap ||
    swe.cwrap("swe_calc_ut_wrap", "number", [
      "number",
      "number",
      "number",
      "number",
      "number",
    ]);
  const housesWrap =
    swe._swe_houses_wrap ||
    swe.cwrap("swe_houses_wrap", "number", [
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

  // Local rise/set solver matching jyotish-panchanga's geometric-altitude
  // crossing algorithm. Running the scan in JS (instead of falling back to
  // the Rust altitude solver that crosses the WASM boundary on every
  // 5-minute sample) cuts monthly Panchanga calendar time from seconds to
  // a fraction of a second.
  const OBLIQUITY_DEG = 23.4392811;
  const DEG2RAD = Math.PI / 180;
  const EARTH_RADIUS_M = 6371000;
  const norm360 = (x: number) => ((x % 360) + 360) % 360;
  const riseSetCache = new Map<string, number | null>();

  const riseSetEvent = (
    jdSeed: number,
    body: number,
    rising: boolean,
    lat: number,
    lon: number,
    elevation: number,
    targetAlt: number,
  ): number | null => {
    const cacheKey = `${Math.round(jdSeed * 86400)}|${body}|${rising ? 1 : 0}|${lat.toFixed(5)}|${lon.toFixed(5)}|${elevation}|${targetAlt}`;
    if (riseSetCache.has(cacheKey)) return riseSetCache.get(cacheKey) ?? null;
    if (isSidereal) setSidMode(sidMode, 0, 0);
    const bodyId = bodyIds[body];
    if (bodyId === undefined) return null;
    const ayanamsaVal = isSidereal ? getAyanamsa(jdSeed + 0.5) : 0.0;
    const dip =
      Number.isFinite(elevation) && elevation > 0
        ? Math.acos(EARTH_RADIUS_M / (EARTH_RADIUS_M + elevation)) / DEG2RAD
        : 0;
    const threshold = targetAlt - dip;
    const eps = OBLIQUITY_DEG * DEG2RAD;
    const cosEps = Math.cos(eps);
    const sinEps = Math.sin(eps);
    const sinLat = Math.sin(lat * DEG2RAD);
    const cosLat = Math.cos(lat * DEG2RAD);

    const gmstDeg = (jd: number): number => {
      const t = (jd - 2451545.0) / 36525.0;
      return norm360(
        280.46061837 +
          360.98564736629 * (jd - 2451545.0) +
          0.000387933 * t * t -
          (t * t * t) / 38710000.0,
      );
    };
    const positionAt = (jd: number): { raDeg: number; decRad: number } => {
      calcUt(jd, bodyId, planetFlags, xxPtr, serrPtr);
      const siderealLon = norm360(swe.getValue(xxPtr, "double"));
      const lonTrop = isSidereal ? siderealLon + ayanamsaVal : siderealLon;
      const lam = lonTrop * DEG2RAD;
      const raDeg = norm360(
        Math.atan2(cosEps * Math.sin(lam), Math.cos(lam)) / DEG2RAD,
      );
      const decRad = Math.asin(Math.max(-1, Math.min(1, sinEps * Math.sin(lam))));
      return { raDeg, decRad };
    };
    const altitudeAt = (jd: number): number => {
      const { raDeg, decRad } = positionAt(jd);
      const hourAngle = (gmstDeg(jd) + lon - raDeg) * DEG2RAD;
      const sinAlt =
        sinLat * Math.sin(decRad) + cosLat * Math.cos(decRad) * Math.cos(hourAngle);
      return Math.asin(Math.max(-1, Math.min(1, sinAlt))) / DEG2RAD;
    };

    let result: number | null = null;

    // Fast analytic start + Newton refinement for the Sun (used heavily by
    // the monthly calendar scan). Falls back to the full 5-minute scan when
    // the quick solve is ambiguous (high latitudes, polar transitions).
    if (body === 0) {
      let jd = jdSeed + 0.5;
      const sinTarget = Math.sin(threshold * DEG2RAD);
      let validGuess = true;
      for (let iter = 0; iter < 5; iter++) {
        const { raDeg, decRad } = positionAt(jd);
        const denom = cosLat * Math.cos(decRad);
        const cosH = denom !== 0 ? (sinTarget - sinLat * Math.sin(decRad)) / denom : NaN;
        if (!Number.isFinite(cosH) || cosH <= -0.99999 || cosH >= 0.99999) {
          validGuess = false;
          break;
        }
        const h0 = Math.acos(cosH) / DEG2RAD;
        const targetH = rising ? -h0 : h0;
        const currentH = gmstDeg(jd) + lon - raDeg;
        let delta = targetH - currentH;
        delta = (((delta + 540) % 360) + 360) % 360 - 180;
        jd += delta / 360.98564736629;
        if (jd < jdSeed - 0.2 || jd > jdSeed + 1.2) {
          validGuess = false;
          break;
        }
        if (Math.abs(delta) < 0.00005) break;
      }
      if (validGuess && jd >= jdSeed && jd <= jdSeed + 1) {
        const residual = altitudeAt(jd) - threshold;
        if (Math.abs(residual) < 0.02) {
          const after = altitudeAt(jd + 1 / 1440) - threshold;
          const dirOk = rising ? after > residual : after < residual;
          if (dirOk) result = jd;
        }
      }
    }

    if (result === null) {
      const spanDays = body === 1 ? 2.0 : 1.0;
      const stepDays = 5.0 / 1440.0;
      const steps = Math.ceil(spanDays / stepDays);
      const end = jdSeed + spanDays;
      let prevJd = jdSeed;
      let prevValue = altitudeAt(prevJd) - threshold;

      for (let i = 1; i <= steps; i++) {
        const jd = Math.min(jdSeed + i * stepDays, end);
        const value = altitudeAt(jd) - threshold;
        const crossed = rising
          ? prevValue < 0 && value >= 0
          : prevValue > 0 && value <= 0;
        if (crossed) {
          let lo = prevJd;
          let hi = jd;
          for (let k = 0; k < 80; k++) {
            if (hi - lo < 0.5 / 86400.0) break;
            const mid = (lo + hi) * 0.5;
            const fm = altitudeAt(mid) - threshold;
            const isPrevSide = rising ? fm < 0 : fm > 0;
            if (isPrevSide) lo = mid;
            else hi = mid;
          }
          result = (lo + hi) * 0.5;
          break;
        }
        prevJd = jd;
        prevValue = value;
        if (jd >= end) break;
      }
    }

    if (riseSetCache.size > 512) riseSetCache.clear();
    riseSetCache.set(cacheKey, result);
    return result;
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
    riseSetHindu(
      jdUtSeed: number,
      body: number,
      rising: boolean,
      lat: number,
      lon: number,
      elevation: number,
    ) {
      return riseSetEvent(jdUtSeed, body, rising, lat, lon, elevation, 0.0);
    },
    riseSetApparent(
      jdUtSeed: number,
      rising: boolean,
      lat: number,
      lon: number,
      elevation: number,
    ) {
      return riseSetEvent(jdUtSeed, 0, rising, lat, lon, elevation, -0.8333333333333334);
    },
  };
}

const wasmEngineCache = new Map<string, any>();
const wasmJsonCache = new Map<string, string>();

function cachedEngineJson(key: string, compute: () => string): string {
  const hit = wasmJsonCache.get(key);
  if (hit !== undefined) return hit;
  const raw = compute();
  if (wasmJsonCache.size >= 64) {
    const oldest = wasmJsonCache.keys().next().value;
    if (oldest !== undefined) wasmJsonCache.delete(oldest);
  }
  wasmJsonCache.set(key, raw);
  return raw;
}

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

const NAKSHATRA_NAMES_27 = [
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

const NAKSHATRA_LORDS_9 = [
  "Ketu",
  "Venus",
  "Sun",
  "Moon",
  "Mars",
  "Rahu",
  "Jupiter",
  "Saturn",
  "Mercury",
];

const MASA_NAMES_12 = [
  "Chaitra",
  "Vaishakha",
  "Jyaishtha",
  "Ashadha",
  "Shravana",
  "Bhadrapada",
  "Ashwina",
  "Kartika",
  "Margashirsha",
  "Pausha",
  "Magha",
  "Phalguna",
];

const RITU_BY_MASA_12 = [
  "Vasanta",
  "Vasanta",
  "Grishma",
  "Grishma",
  "Varsha",
  "Varsha",
  "Sharad",
  "Sharad",
  "Hemanta",
  "Hemanta",
  "Shishira",
  "Shishira",
];

const SAMVATSARA_NAMES_60 = [
  "Prabhava",
  "Vibhava",
  "Shukla",
  "Pramoda",
  "Prajapatti",
  "Angirasa",
  "Shri Mukha",
  "Bhava",
  "Yuva",
  "Dhatri",
  "Ishvara",
  "Bahudhanya",
  "Pramathi",
  "Vikrama",
  "Vrisha",
  "Chitrabhanu",
  "Svabhanu",
  "Tarana",
  "Parthiva",
  "Vyaya",
  "Sarvajeeth",
  "Sarvadhari",
  "Virodhi",
  "Vikriti",
  "Khara",
  "Nandana",
  "Vijaya",
  "Jaya",
  "Manmatha",
  "Durmukhi",
  "Hevilambi",
  "Vilambi",
  "Vikari",
  "Sharvari",
  "Plava",
  "Shubhakruti",
  "Shobhakruti",
  "Krodhi",
  "Vishvavasu",
  "Parabhava",
  "Plavanga",
  "Kilaka",
  "Saumya",
  "Sadharana",
  "Virodhikruthi",
  "Paridhavi",
  "Pramadicha",
  "Ananda",
  "Rakshasa",
  "Anala",
  "Pingala",
  "Kalayukti",
  "Siddharthi",
  "Raudra",
  "Durmathi",
  "Dundubhi",
  "Rudhirodgari",
  "Raktakshi",
  "Krodhana",
  "Akshaya",
];

const WEEKDAY_LORDS: Record<string, string> = {
  Sunday: "Sun",
  Monday: "Moon",
  Tuesday: "Mars",
  Wednesday: "Mercury",
  Thursday: "Jupiter",
  Friday: "Venus",
  Saturday: "Saturn",
};

export const EXTRA_DASHA_SYSTEMS = ["Yogini", "Ashtottari", "Kalachakra", "Narayana"] as const;

const VIMSHOTTARI_LORD_YEARS: Record<string, number> = {
  Ketu: 7,
  Venus: 20,
  Sun: 6,
  Moon: 10,
  Mars: 7,
  Rahu: 18,
  Jupiter: 16,
  Saturn: 19,
  Mercury: 17,
};

const DASHA_YEAR_DAYS: Record<string, number> = {
  "MeanSidereal365.256364": 365.256364,
  "Sidereal365.256363004": 365.256363004,
  Savana360: 360,
  "Tropical365.2422": 365.2422,
  "Lunar354.36707": 354.36707,
};

function formatEngineLocalDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function backfillLastVimshottariEnd(timeline: any[], dashaYear?: string): void {
  if (!Array.isArray(timeline) || timeline.length === 0) return;
  const last = timeline[timeline.length - 1];
  if (!last || last.end || last.end_date || !last.start) return;
  const years = VIMSHOTTARI_LORD_YEARS[last.lord];
  if (!years) return;
  const days =
    DASHA_YEAR_DAYS[String(dashaYear || "")] || DASHA_YEAR_DAYS["MeanSidereal365.256364"];
  const startMs = Date.parse(String(last.start));
  if (!Number.isFinite(startMs)) return;
  last.end = formatEngineLocalDateTime(new Date(startMs + years * days * 86400000));
}

function houseFromSignName(sign: string | undefined, lagnaSign: string | undefined): number | undefined {
  const sIdx = FULL_SIGNS_ORDERED.indexOf(expandSignCode(sign || ""));
  const lIdx = FULL_SIGNS_ORDERED.indexOf(expandSignCode(lagnaSign || ""));
  if (sIdx < 0 || lIdx < 0) return undefined;
  return ((sIdx - lIdx + 12) % 12) + 1;
}

function computeDurationYears(start?: string, end?: string): number | undefined {
  if (!start || !end) return undefined;
  const s = Date.parse(start);
  const e = Date.parse(end);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return undefined;
  return Math.round(((e - s) / (365.2425 * 86400000)) * 10) / 10;
}

function normalizeDashaNode(node: any, fallbackEnd?: any): any {
  if (!node || typeof node !== "object") return node;
  const fallback = typeof fallbackEnd === "string" ? fallbackEnd : "";
  const start = node.start || node.start_date || "";
  // The Rust pivot emits the final child at each nesting level without an
  // `end` (it coincides with the parent period's end). Backfill it from the
  // parent so sub-periods show their real end date instead of "Ongoing".
  const end = node.end || node.end_date || fallback || "";
  const out: any = {
    ...node,
    lord: expandSignCode(node.lord),
    start,
    start_date: start,
    end,
    end_date: end,
  };
  if (out.duration_years == null) {
    const dur = computeDurationYears(start, end);
    if (dur !== undefined) out.duration_years = dur;
  }
  if (Array.isArray(node.antardashas)) {
    out.antardashas = node.antardashas.map((child: any) => normalizeDashaNode(child, end));
  }
  if (Array.isArray(node.pratyantardashas)) {
    out.pratyantardashas = node.pratyantardashas.map((child: any) => normalizeDashaNode(child, end));
  }
  return out;
}

export function normalizeDashaResponse(res: any): any {
  if (!res || typeof res !== "object") return res;
  return {
    ...res,
    periods: Array.isArray(res.periods)
      ? res.periods.map((p: any) => normalizeDashaNode(p))
      : res.periods,
  };
}

function computeCharaKarakas(planetaryTable: any[]): Record<string, string> {
  const codes = ["AK", "AmK", "BK", "MK", "PiK", "PK", "GK", "DK"];
  const planets = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu"];
  const rows: Array<{ name: string; value: number; order: number }> = [];
  for (let i = 0; i < planets.length; i++) {
    const name = planets[i];
    const p = planetaryTable.find((row) => row?.name === name);
    if (!p) continue;
    let deg =
      typeof p.sign_degree === "number"
        ? p.sign_degree
        : typeof p.full_degree === "number"
          ? ((p.full_degree % 30) + 30) % 30
          : 0;
    if (name === "Rahu") deg = 30 - deg;
    rows.push({ name, value: deg, order: i });
  }
  rows.sort((a, b) => b.value - a.value || a.order - b.order);
  const map: Record<string, string> = {};
  rows.forEach((row, idx) => {
    if (codes[idx]) map[row.name] = codes[idx];
  });
  return map;
}

function normalizeJaimini(raw: any, planetaryTable: any[]): any {
  const j = raw.jaimini && typeof raw.jaimini === "object" ? raw.jaimini : {};
  const arudhas: Record<string, any> = {};
  for (const [key, val] of Object.entries<any>(j.arudhas || {})) {
    arudhas[key] = { ...val, sign: expandSignCode(val?.sign || "") };
  }
  const special: Record<string, any> = {};
  for (const [key, val] of Object.entries<any>(j.special_lagnas || {})) {
    special[key] = { ...val, sign: expandSignCode(val?.sign || "") };
  }
  const lagnaSign = expandSignCode(raw.ascendant?.sign || "");
  const d9LagnaSign = expandSignCode(
    raw.divisional_charts?.D9?.lagna?.sign ||
      raw.divisional_charts?.D9?.house_1?.sign ||
      "",
  );
  const chara = computeCharaKarakas(planetaryTable);
  for (const p of planetaryTable) {
    if (p?.name && chara[p.name]) p.chara_karaka = chara[p.name];
  }
  const alSource = arudhas.A1 || special.AL || j.arudha_lagna || {};
  const ulSource = arudhas.A12 || special.UL || j.upapada_lagna || {};
  const kSign = expandSignCode(j.karakamsa?.sign || j.karakamsha_lagna?.sign || "");
  const alSign = expandSignCode(alSource?.sign || "");
  const ulSign = expandSignCode(ulSource?.sign || "");
  return {
    ...j,
    arudhas,
    special_lagnas: special,
    chara_karakas: chara,
    arudha_lagna: {
      ...alSource,
      sign: alSign,
      house:
        alSource?.house ??
        alSource?.house_from_lagna ??
        houseFromSignName(alSign, lagnaSign),
    },
    upapada_lagna: {
      ...ulSource,
      sign: ulSign,
      house:
        ulSource?.house ??
        ulSource?.house_from_lagna ??
        houseFromSignName(ulSign, lagnaSign),
    },
    karakamsha_lagna: {
      ...j.karakamsa,
      sign: kSign,
      house: houseFromSignName(kSign, d9LagnaSign || lagnaSign),
    },
  };
}

function normalizeAshtakavarga(ash: any): any {
  if (!ash || typeof ash !== "object") return ash;
  const convert = (m: any) => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries<any>(m || {})) {
      out[expandSignCode(k)] = Number(v);
    }
    return out;
  };
  const sav = convert(ash.sav);
  const bav: Record<string, Record<string, number>> = {};
  for (const [planet, row] of Object.entries<any>(ash.bav || {})) {
    bav[planet] = convert(row);
  }
  const sodhita_bav: Record<string, Record<string, number>> = {};
  for (const [planet, row] of Object.entries<any>(ash.sodhita_bav || {})) {
    sodhita_bav[planet] = convert(row);
  }
  const sarvashtakavarga = FULL_SIGNS_ORDERED.map((sign) => Number(sav[sign] ?? 0));
  return {
    ...ash,
    bav,
    sav,
    sodhita_bav,
    sarvashtakavarga,
    sav_total: ash.sav_total ?? sarvashtakavarga.reduce((a, b) => a + b, 0),
  };
}

function normalizeSphutas(rawS: any): any {
  const inner =
    rawS && typeof rawS === "object" && rawS.sphutas && typeof rawS.sphutas === "object"
      ? rawS.sphutas
      : rawS;
  const out: Record<string, any> = {};
  for (const [name, v] of Object.entries<any>(inner || {})) {
    if (!v || typeof v !== "object" || typeof v.sign !== "string") continue;
    out[name] = { ...v, sign: expandSignCode(v.sign) };
  }
  return out;
}

function normalizeUpagrahas(rawUp: any, planetaryTable: any[], ascSign: string): any {
  const out: Record<string, any> = {};
  for (const [name, v] of Object.entries<any>(rawUp || {})) {
    if (!v || typeof v !== "object") continue;
    out[name] = { ...v, sign: expandSignCode(v.sign || "") };
  }
  const makePoint = (longitude: number, source: string, lagnaSign: string) => {
    const lon = ((longitude % 360) + 360) % 360;
    const sIdx = Math.floor(lon / 30) % 12;
    const deg = lon % 30;
    const nakIdx = Math.floor((lon * 27) / 360) % 27;
    const pada = Math.floor(((lon * 108) / 360) % 4) + 1;
    return {
      sign: FULL_SIGNS_ORDERED[sIdx],
      sign_degree: Math.round(deg * 1e6) / 1e6,
      longitude_deg: Math.round(lon * 1e6) / 1e6,
      nakshatra: NAKSHATRA_NAMES_27[nakIdx],
      nakshatra_pada: pada,
      house: houseFromSignName(FULL_SIGNS_ORDERED[sIdx], lagnaSign),
      source,
    };
  };
  // The Rust chart aggregate emits Gulika/Maandi; add the five Sun-derived
  // upagrahas using the same formulas as jyotish-sphuta::solar_upagraha_longitudes.
  const sun = planetaryTable.find((p) => p?.name === "Sun");
  if (sun && typeof sun.full_degree === "number") {
    const sunLon = ((sun.full_degree % 360) + 360) % 360;
    const dhuma = (sunLon + 133 + 20 / 60) % 360;
    const vyatipaata = (360 - dhuma) % 360;
    const parivesha = (vyatipaata + 180) % 360;
    const indrachaapa = (360 - parivesha) % 360;
    const upaketu = (sunLon - 30 + 360) % 360;
    const solarPoints: Array<[string, number]> = [
      ["Dhuma", dhuma],
      ["Vyatipaata", vyatipaata],
      ["Parivesha", parivesha],
      ["Indrachaapa", indrachaapa],
      ["Upaketu", upaketu],
    ];
    for (const [name, lon] of solarPoints) {
      if (!out[name]) out[name] = makePoint(lon, "Derived (Sun)", ascSign);
    }
  }
  return out;
}

function normalizeDoshas(rawD: any): any {
  if (!rawD || typeof rawD !== "object") return rawD;
  if (rawD.doshas && typeof rawD.doshas === "object") {
    const d = rawD.doshas;
    const manglikArr = Array.isArray(d.manglik) ? d.manglik : [Boolean(d.manglik), false];
    const pitruArr = Array.isArray(d.pitru_dosha)
      ? d.pitru_dosha
      : [Boolean(d.pitru_dosha)];
    const guruArr = Array.isArray(d.guru_chandala)
      ? d.guru_chandala
      : [Boolean(d.guru_chandala), false];
    return {
      ...rawD,
      kala_sarpa: { has_dosha: Boolean(d.kala_sarpa) },
      manglik_lagna: {
        has_dosha: Boolean(manglikArr[0]),
        has_exceptions: Boolean(manglikArr[1]),
        exception_houses: manglikArr[2] || [],
      },
      manglik_moon: {
        has_dosha: Boolean(manglikArr[0]),
        has_exceptions: Boolean(manglikArr[1]),
        exception_houses: manglikArr[2] || [],
      },
      manglik_venus: {
        has_dosha: Boolean(manglikArr[0]),
        has_exceptions: Boolean(manglikArr[1]),
        exception_houses: manglikArr[2] || [],
      },
      pitru: { has_dosha: Boolean(pitruArr[0]), condition_indices: pitruArr[1] || [] },
      guru_chandala: {
        has_dosha: Boolean(guruArr[0]),
        jupiter_stronger: Boolean(guruArr[1]),
      },
      ganda_moola: { has_dosha: Boolean(d.ganda_moola) },
      kalathra_lagna: Boolean(d.kalathra),
      kalathra_moon: Boolean(d.kalathra),
      ghata: Boolean(d.ghata),
      shrapit: Boolean(d.shrapit),
    };
  }
  return rawD;
}

function normalizeArgala(res: any): any {
  if (!res || typeof res !== "object") return res;
  if (res.house_argalas && typeof res.house_argalas === "object") return res;
  if (!Array.isArray(res.houses)) return res;
  const slotLabels = ["2nd", "4th", "5th", "11th"];
  const virodhaSlots = ["12th", "10th", "9th", "3rd"];
  const house_argalas: Record<string, any> = {};
  for (const h of res.houses) {
    const argalaSlots = h.argala && typeof h.argala === "object" ? h.argala : {};
    const virodhaSlotsObj =
      h.virodhargala && typeof h.virodhargala === "object" ? h.virodhargala : {};
    const argala_contributors: any[] = [];
    for (const slot of slotLabels) {
      const slotNum = parseInt(slot, 10);
      for (const planet_name of argalaSlots[slot] || []) {
        argala_contributors.push({ planet_name, argala_house: slotNum });
      }
    }
    const virodhargala_contributors: any[] = [];
    for (const slot of virodhaSlots) {
      const slotNum = parseInt(slot, 10);
      for (const planet_name of virodhaSlotsObj[slot] || []) {
        virodhargala_contributors.push({ planet_name, argala_house: slotNum });
      }
    }
    const aCount = argala_contributors.length;
    const vCount = virodhargala_contributors.length;
    const net_argala_status =
      aCount === 0 && vCount === 0
        ? "Neutral"
        : aCount > vCount
          ? "Active"
          : vCount > aCount
            ? "Obstructed"
            : "Balanced";
    house_argalas[String(h.house)] = {
      house: h.house,
      sign: expandSignCode(h.sign || ""),
      argala_contributors,
      virodhargala_contributors,
      net_argala_status,
      argala_slots: argalaSlots,
      virodhargala_slots: virodhaSlotsObj,
    };
  }
  return { ...res, house_argalas };
}

function deriveAspects(planetaryTable: any[]): any {
  const drishtiOffsets: Record<string, number[]> = {
    Sun: [7],
    Moon: [7],
    Mercury: [7],
    Venus: [7],
    Mars: [4, 7, 8],
    Jupiter: [5, 7, 9],
    Saturn: [3, 7, 10],
    Rahu: [5, 7, 9],
    Ketu: [5, 7, 9],
  };
  const graha_drishti: Record<string, any> = {};
  for (const p of planetaryTable) {
    const house = Number(p?.house);
    if (!house) continue;
    const aspected_houses = (drishtiOffsets[p.name] || [7]).map(
      (offset) => ((house - 1 + offset - 1) % 12) + 1,
    );
    const aspected_planets = planetaryTable
      .filter((q) => q.name !== p.name && aspected_houses.includes(Number(q.house)))
      .map((q) => q.name);
    graha_drishti[p.name] = { aspected_houses, aspected_planets };
  }
  const rasi_drishti: Record<string, any> = {};
  for (let s = 0; s < 12; s++) {
    const targets: number[] = [];
    for (let t = 0; t < 12; t++) {
      if (t === s) continue;
      const adjacent = (s + 1) % 12 === t;
      if (adjacent) continue;
      if (
        (s % 3 === 0 && t % 3 === 1) ||
        (s % 3 === 1 && t % 3 === 2) ||
        (s % 3 === 2 && t % 3 === 0)
      ) {
        targets.push(t);
      }
    }
    const signName = FULL_SIGNS_ORDERED[s];
    const aspected_signs = targets.map((idx) => FULL_SIGNS_ORDERED[idx]);
    const aspected_planets = planetaryTable
      .filter((p) => aspected_signs.includes(p.sign))
      .map((p) => p.name);
    rasi_drishti[signName] = { aspected_signs, aspected_planets };
  }
  return { graha_drishti, rasi_drishti };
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
    const DIGNITY_LABELS: Record<string, string> = {
      exalted: "Exalted",
      debilitated: "Debilitated",
      moolatrikona: "Moolatrikona",
      own: "Own Sign",
      friend: "Friend",
      enemy: "Enemy",
      neutral: "Neutral",
      "own sign": "Own Sign",
      "moola trikona": "Moolatrikona",
    };
    raw.planetary_table = raw.planetary_table.map((p: any) => {
      const d9Match = d9Planets.find((x: any) => x.name === p.name);
      const fullDegree = Number(p.full_degree ?? p.longitude_deg ?? p.degree ?? 0);
      const signDegree = Number(
        p.sign_degree ?? (((fullDegree % 30) + 30) % 30),
      );
      const nakIdx = NAKSHATRA_NAMES_27.indexOf(String(p.nakshatra || ""));
      const dignityRaw = typeof p.dignity === "string" ? p.dignity.trim().toLowerCase() : "";
      return {
        ...p,
        sign: expandSignCode(p.sign),
        navamsa_sign: expandSignCode(p.navamsa_sign || d9Match?.sign || ""),
        pada: p.nakshatra_pada ?? p.pada ?? 1,
        nakshatra_lord:
          p.nakshatra_lord || (nakIdx >= 0 ? NAKSHATRA_LORDS_9[nakIdx % 9] : undefined),
        dignity: DIGNITY_LABELS[dignityRaw] || p.dignity || "Neutral",
        deg_in_sign: signDegree,
        sign_degree: signDegree,
        full_degree: fullDegree,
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
    if (!p.vara_lord && p.vara && WEEKDAY_LORDS[String(p.vara)]) {
      p.vara_lord = WEEKDAY_LORDS[String(p.vara)];
    }
    if (Array.isArray(raw.planetary_table)) {
      const sunRow = raw.planetary_table.find((x: any) => x?.name === "Sun");
      const moonRow = raw.planetary_table.find((x: any) => x?.name === "Moon");
      const sunLon = Number(sunRow?.full_degree);
      const moonLon = Number(moonRow?.full_degree);
      if (Number.isFinite(sunLon) && Number.isFinite(moonLon)) {
        const diff = (((moonLon - sunLon) % 360) + 360) % 360;
        const sum = (((sunLon + moonLon) % 360) + 360) % 360;
        const nakWidth = 360 / 27;
        if (p.tithi && p.tithi.progress == null) {
          p.tithi.progress = (diff % 12) / 12;
        }
        if (p.nakshatra && p.nakshatra.progress == null) {
          const mLon = ((moonLon % 360) + 360) % 360;
          p.nakshatra.progress = (mLon % nakWidth) / nakWidth;
        }
        if (p.yoga && p.yoga.progress == null) {
          p.yoga.progress = (sum % nakWidth) / nakWidth;
        }
        if (p.karana && p.karana.progress == null) {
          p.karana.progress = (diff % 6) / 6;
        }
      }
    }
    if (!p.nakshatra_lord && p.nakshatra?.index != null) {
      const nkIdx = Number(p.nakshatra.index);
      if (Number.isFinite(nkIdx) && nkIdx >= 1) {
        p.nakshatra_lord = NAKSHATRA_LORDS_9[(Math.trunc(nkIdx) - 1) % 9];
      }
    }
    let masaBaseIdx = -1;
    if (p.lunar_month && typeof p.lunar_month === "object") {
      if (typeof p.lunar_month.name === "string" && p.lunar_month.name) {
        p.masa_base = p.lunar_month.name;
        p.masa_adhika = Boolean(p.lunar_month.adhika_maasa);
        p.adhika_maasa = Boolean(p.lunar_month.adhika_maasa);
        p.nija_maasa = Boolean(p.lunar_month.nija_maasa);
        masaBaseIdx = MASA_NAMES_12.indexOf(p.lunar_month.name);
      } else if (Number.isFinite(Number(p.lunar_month.index))) {
        // Rust engine index convention: 1..=12 = Chaitra..Phalguna, 0 wraps to Phalguna.
        const mi = ((Math.trunc(Number(p.lunar_month.index)) - 1) % 12 + 12) % 12;
        masaBaseIdx = mi;
        p.masa_base = MASA_NAMES_12[mi];
        p.masa_adhika = Boolean(p.lunar_month.adhika_maasa);
        p.adhika_maasa = Boolean(p.lunar_month.adhika_maasa);
        p.nija_maasa = Boolean(p.lunar_month.nija_maasa);
      }
    }
    if (!p.masa && p.masa_base) {
      p.masa = p.masa_adhika ? `Adhika ${p.masa_base}` : p.masa_base;
    }
    if (!p.masa_amanta && p.masa_base) {
      p.masa_amanta = p.masa_base;
    }
    if (!p.ritu && masaBaseIdx >= 0) {
      p.ritu = RITU_BY_MASA_12[masaBaseIdx];
    }
    if (!p.ayana && Array.isArray(raw.planetary_table)) {
      const sun = raw.planetary_table.find((x: any) => x?.name === "Sun");
      const sunSignIdx = FULL_SIGNS_ORDERED.indexOf(sun?.sign || "");
      if (sunSignIdx >= 0) {
        p.ayana = [9, 10, 11, 0, 1, 2].includes(sunSignIdx) ? "Uttarayana" : "Dakshinayana";
      }
    }
    if (!p.samvatsara_name && p.samvatsara != null) {
      const rawIndex = p.samvatsara_index != null ? Number(p.samvatsara_index) : Number(p.samvatsara);
      if (Number.isFinite(rawIndex)) {
        p.samvatsara_name =
          SAMVATSARA_NAMES_60[((Math.trunc(rawIndex) % 60) + 60) % 60];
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
    if (!p.yama_ganda && p.yamagandam) {
      p.yama_ganda = p.yamagandam;
    }
    if (!p.gulikai && p.kaala_windows?.gulikai) {
      p.gulikai = fmtPair(p.kaala_windows.gulikai);
    }
    if (!p.abhijit_muhurat && p.abhijit_muhurta) {
      p.abhijit_muhurat = fmtPair(p.abhijit_muhurta);
    }
    if (!p.brahma_muhurat && !p.brahma_muhurta && typeof p.sunrise === "string") {
      const m = p.sunrise.match(/^(\d{1,2}):(\d{2})/);
      if (m) {
        const srMin = Number(m[1]) * 60 + Number(m[2]);
        const fmtMin = (total: number) => {
          const w = ((total % 1440) + 1440) % 1440;
          return `${String(Math.floor(w / 60)).padStart(2, "0")}:${String(w % 60).padStart(2, "0")}`;
        };
        const bm = `${fmtMin(srMin - 96)} - ${fmtMin(srMin - 48)}`;
        p.brahma_muhurat = bm;
        p.brahma_muhurta = bm;
      }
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
  if (raw.yogas?.yogas_engine_raw && !Array.isArray(raw.yogas)) {
    raw.yogas_raw = raw.yogas;
    const yogaRaw = raw.yogas.yogas_engine_raw;
    const classicalYogas = Array.isArray(yogaRaw.classical_yogas) ? yogaRaw.classical_yogas : [];
    const rajaYogas = Array.isArray(yogaRaw.raja_yogas) ? yogaRaw.raja_yogas : [];
    const seenYogaKeys = new Set<string>();
    raw.yogas = [...classicalYogas, ...rajaYogas]
      .filter((y: any) => {
        const key = String(y?.name || "");
        if (seenYogaKeys.has(key)) return false;
        seenYogaKeys.add(key);
        return true;
      })
      .map((y: any) => ({
        ...y,
        raw_name: String(y.name || ""),
        name: String(y.name || "Yoga")
          .replace(/_/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase()),
        description: Array.isArray(y.planets) ? `Planets: ${y.planets.join(", ")}` : "",
      }));
  }
  if (Array.isArray(raw.vimshottari_timeline)) {
    // The engine omits the final Mahadasha's end date; derive it from the
    // standard Vimshottari lord years so its sub-periods also get closed.
    backfillLastVimshottariEnd(raw.vimshottari_timeline, raw.profile?.dasha_year);
    raw.vimshottari_timeline = raw.vimshottari_timeline.map((node: any) =>
      normalizeDashaNode(node),
    );
  }
  if (!raw.bhava_bala && Array.isArray(raw.strength?.bhava_bala)) {
    raw.bhava_bala = raw.strength.bhava_bala.map((b: any) =>
      Math.round(Number(b?.total_shashtiamsa ?? b?.rupas ?? 0)),
    );
  }
  if (Array.isArray(raw.strength?.bhava_bala)) {
    raw.bhava_bala_detail = raw.strength.bhava_bala;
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
  raw.doshas = normalizeDoshas(raw.doshas);
  if (raw.chara_dasha?.periods && Array.isArray(raw.chara_dasha.periods)) {
    raw.chara_dasha.periods = raw.chara_dasha.periods.map((p: any) => {
      const normalized = normalizeDashaNode(p);
      const sign = expandSignCode(p.sign || p.lord || normalized.lord || "");
      return {
        ...normalized,
        sign,
        start: normalized.start,
        start_date: normalized.start,
        end: normalized.end,
        end_date: normalized.end,
      };
    });
  }
  if (raw.jaimini && typeof raw.jaimini === "object") {
    raw.jaimini = normalizeJaimini(raw, raw.planetary_table || []);
  }
  if (raw.ashtakavarga && typeof raw.ashtakavarga === "object") {
    raw.ashtakavarga = normalizeAshtakavarga(raw.ashtakavarga);
  }
  if (raw.sphutas && typeof raw.sphutas === "object") {
    raw.sphutas_meta = {
      skipped: raw.sphutas.skipped,
      gulika_source: raw.sphutas.gulika_source,
      note: raw.sphutas.note,
    };
    raw.sphutas = normalizeSphutas(raw.sphutas);
  }
  raw.upagrahas = normalizeUpagrahas(
    raw.upagrahas,
    raw.planetary_table || [],
    raw.ascendant?.sign || "",
  );
  if (raw.argala) {
    raw.argala = normalizeArgala(raw.argala);
  }
  if (!raw.aspects) {
    raw.aspects = deriveAspects(raw.planetary_table || []);
  }
  if (raw.bhava_chalit?.houses && Array.isArray(raw.bhava_chalit.houses)) {
    raw.bhava_chalit.houses = raw.bhava_chalit.houses.map((h: any) => ({
      ...h,
      begin: h.begin ? { ...h.begin, sign: expandSignCode(h.begin.sign) } : h.begin,
      madhya: h.madhya ? { ...h.madhya, sign: expandSignCode(h.madhya.sign) } : h.madhya,
      end: h.end ? { ...h.end, sign: expandSignCode(h.end.sign) } : h.end,
    }));
  }
  if (raw.additional_dashas && typeof raw.additional_dashas === "object") {
    const normalizedExtra: Record<string, any> = {};
    for (const [sys, res] of Object.entries<any>(raw.additional_dashas)) {
      normalizedExtra[sys] = normalizeDashaResponse(res);
    }
    raw.additional_dashas = normalizedExtra;
  }
  raw.city = birth.city || raw.location?.city || "";
  raw.latitude = Number(birth.lat);
  raw.longitude = Number(birth.lon);
  raw.timezone = tz;
  raw.birth_date = birth.date;
  raw.birth_time = birth.time;
  if (raw.profile && typeof raw.profile === "object") {
    raw.profile = {
      ...raw.profile,
      ...(birth.profile || {}),
    };
  }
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
function toEngineDate(dateStr: string): string {
  const clean = String(dateStr || "").trim();
  if (!clean) return clean;
  const ymd = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) {
    return `${ymd[3].padStart(2, "0")}/${ymd[2].padStart(2, "0")}/${ymd[1]}`;
  }
  const dmy = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    return `${dmy[1].padStart(2, "0")}/${dmy[2].padStart(2, "0")}/${dmy[3]}`;
  }
  return clean;
}

const DEFAULT_ENGINE_PROFILE = {
  ayanamsa: "Lahiri",
  node_type: "Mean",
  house_system: "WholeSign",
  dasha_year: "MeanSidereal365.256364",
  dasha_start: "birth",
  d2_method: 2,
};

function buildEngineReq(date: string, time: string, city: string, lat: number, lon: number, tz: number, profile: any) {
  return {
    birth_data: {
      date: toEngineDate(date),
      time: String(time || "12:00"),
      city: city || "Custom",
      lat,
      lon,
      timezone_offset_hours: tz,
    },
    profile,
  };
}

function computeCurrentSadeSati(engine: any, req: any, tz: number): any | undefined {
  try {
    const nowMs = Date.now() + tz * 3600 * 1000;
    const d = new Date(nowMs);
    const pad = (n: number) => String(n).padStart(2, "0");
    const dd = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
    const tt = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    const tr = JSON.parse(
      engine.transits(JSON.stringify({ ...req, transit_date: dd, transit_time: tt })),
    );
    const saturn = Array.isArray(tr?.transit_planets)
      ? tr.transit_planets.find((p: any) => p?.name === "Saturn")
      : undefined;
    const moonSign = expandSignCode(tr?.natal_moon_sign || "");
    const saturnSign = expandSignCode(tr?.sade_sati?.saturn_sign || saturn?.sign || "");
    if (tr?.sade_sati?.is_active) {
      return {
        ...tr.sade_sati,
        active: true,
        saturn_sign: saturnSign,
        moon_sign: expandSignCode(tr.sade_sati.moon_sign || moonSign),
        description: `Saturn is transiting ${saturnSign} relative to natal Moon ${expandSignCode(tr.sade_sati.moon_sign || moonSign)} (${tr.sade_sati.phase || "Sade Sati"}).`,
      };
    }
    return {
      is_active: false,
      active: false,
      phase: null,
      saturn_sign: saturnSign,
      moon_sign: moonSign,
      description:
        "Saturn is transiting in a supportive house relative to your natal Moon sign, indicating no active Sade Sati challenges currently.",
    };
  } catch {
    return undefined;
  }
}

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

  const profile = {
    ...DEFAULT_ENGINE_PROFILE,
    ...(data.profile && typeof data.profile === "object" ? data.profile : {}),
  };
  const engine = await getWasmEngine(profile.ayanamsa, profile.node_type);
  const req = buildEngineReq(data.date, data.time, data.city || "Custom", lat, lon, tz, profile);
  const raw = JSON.parse(engine.chartComplete(JSON.stringify(req)));

  // Public web UI shows civil/almanac sunrise/sunset (upper limb + refraction),
  // whereas chartComplete's embedded panchanga defaults to the PyJHora/Hindu
  // centre-horizon convention for engine parity. Replace the displayed
  // panchanga with the apparent-mode result so sunrise/sunset and derived
  // windows match standard almanac times.
  try {
    const apparentPan = JSON.parse(
      engine.panchanga(
        JSON.stringify({
          date: toEngineDate(data.date),
          time: String(data.time || "12:00"),
          lat,
          lon,
          timezone_offset_hours: tz,
          place_name: data.city || "Custom",
          rise_set_mode: "apparent",
        }),
      ),
    );
    if (apparentPan && apparentPan.tithi) raw.panchanga = apparentPan;
  } catch {}

  // D2 Hora method option: chartComplete defaults to traditional Parashara
  // Le/Cn (method 2); method 1 is Uma Shambhu parivritti.
  if (Number(profile.d2_method) === 1) {
    try {
      const d2Res = JSON.parse(
        engine.chartVarga(JSON.stringify({ ...req, division: "D2", chart_method: 1 })),
      );
      if (raw.divisional_charts) {
        raw.divisional_charts.D2 = d2Res?.chart ?? d2Res;
      }
    } catch {}
  }

  // Argala is not part of chartComplete — fetch it from the same engine.
  try {
    const argalaRes = JSON.parse(engine.dispatch("chart/argala", JSON.stringify(req)));
    if (argalaRes) raw.argala = argalaRes;
  } catch {}

  // Longevity classification (Ayurdaya) — calculation data only.
  try {
    const longevity = JSON.parse(engine.dispatch("chart/longevity", JSON.stringify(req)));
    if (longevity) raw.longevity = longevity;
  } catch {}

  // Additional graha/rasi dasha systems exposed by the Rust engine.
  try {
    const extra: Record<string, any> = {};
    for (const system of EXTRA_DASHA_SYSTEMS) {
      try {
        const res = JSON.parse(
          engine.dasha(JSON.stringify({ ...req, system, level: 2 })),
        );
        extra[system] = normalizeDashaResponse(res);
      } catch {
        // A single unsupported dasha system should not break chart creation.
      }
    }
    if (Object.keys(extra).length > 0) raw.additional_dashas = extra;
  } catch {}

  // Sade Sati snapshot from current transits.
  const sadeSati = computeCurrentSadeSati(engine, req, tz);
  if (sadeSati) raw.sade_sati = sadeSati;

  const normalizedBirth = {
    ...data,
    date: toEngineDate(data.date),
    profile,
  };
  return normalizeChartForWeb(raw, normalizedBirth, tz);
}

/**
 * Interpret a single planet placement, varga house, yoga, dosha or dasha using
 * the shared Rust jyotish-interpret engine (`POST /chart/interpret` contract)
 * entirely in the browser WASM runtime (no network required).
 */
export async function computeClientInterpret(request: any): Promise<any> {
  const engine = await getWasmEngine();
  const raw = engine.dispatch("chart/interpret", JSON.stringify(request || {}));
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

export async function computeClientExtraDasha(
  birthData: any,
  profile: any,
  system: string,
): Promise<any> {
  const prof = {
    ...DEFAULT_ENGINE_PROFILE,
    ...(profile && typeof profile === "object" ? profile : {}),
  };
  const engine = await getWasmEngine(prof.ayanamsa, prof.node_type);
  const lat = Number(birthData.lat ?? birthData.location?.lat);
  const lon = Number(birthData.lon ?? birthData.location?.lon);
  const tz = Number(
    birthData.timezone ??
      birthData.timezone_offset_hours ??
      birthData.location?.tz ??
      5.5,
  );
  const req = {
    ...buildEngineReq(
      birthData.date,
      birthData.time,
      birthData.city || birthData.location?.city || "Custom",
      lat,
      lon,
      tz,
      prof,
    ),
    system,
    level: 2,
  };
  const cacheKey = `dasha|${system}|${JSON.stringify(req)}`;
  const raw = cachedEngineJson(cacheKey, () => engine.dasha(JSON.stringify(req)));
  return normalizeDashaResponse(JSON.parse(raw));
}

export async function computeClientTajaka(
  birthData: any,
  profile: any,
  targetYear: number,
): Promise<any> {
  const prof = {
    ...DEFAULT_ENGINE_PROFILE,
    ...(profile && typeof profile === "object" ? profile : {}),
  };
  const engine = await getWasmEngine(prof.ayanamsa, prof.node_type);
  const lat = Number(birthData.lat ?? birthData.location?.lat);
  const lon = Number(birthData.lon ?? birthData.location?.lon);
  const tz = Number(
    birthData.timezone ??
      birthData.timezone_offset_hours ??
      birthData.location?.tz ??
      5.5,
  );
  const req = {
    ...buildEngineReq(
      birthData.date,
      birthData.time,
      birthData.city || birthData.location?.city || "Custom",
      lat,
      lon,
      tz,
      prof,
    ),
    target_year: Math.trunc(Number(targetYear)),
  };
  const cacheKey = `tajaka|${JSON.stringify(req)}`;
  const raw = JSON.parse(
    cachedEngineJson(cacheKey, () => engine.dispatch("chart/tajaka", JSON.stringify(req))),
  );
  if (raw && typeof raw === "object") {
    if (raw.annual_lagna?.sign) raw.annual_lagna.sign = expandSignCode(raw.annual_lagna.sign);
    if (raw.muntha?.sign) raw.muntha.sign = expandSignCode(raw.muntha.sign);
    if (Array.isArray(raw.planets)) {
      raw.planets = raw.planets.map((p: any) => ({
        ...p,
        sign: expandSignCode(p.sign),
      }));
    }
    if (raw.sahams && typeof raw.sahams === "object") {
      const sahams: Record<string, any> = {};
      for (const [key, val] of Object.entries<any>(raw.sahams)) {
        sahams[key] = { ...val, sign: expandSignCode(val?.sign || "") };
      }
      raw.sahams = sahams;
    }
  }
  return raw;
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
    rise_set_mode: payload.rise_set_mode || "apparent",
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
    rise_set_mode: "apparent",
    lunar_masa: payload.lunar_masa ?? undefined,
    masa_type: payload.masa_type ?? undefined,
    is_adhik: payload.is_adhik ?? undefined,
  };
  const cacheKey = `calendar|${JSON.stringify(req)}`;
  return JSON.parse(cachedEngineJson(cacheKey, () => engine.calendar(JSON.stringify(req))));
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
  const profile = {
    ayanamsa: "Lahiri",
    node_type: "Mean",
    house_system: "WholeSign",
    ...(payload.birth_data.profile || {}),
  };
  const engine = await getWasmEngine(profile.ayanamsa, profile.node_type);
  const tz = Number(payload.birth_data.timezone ?? 5.5);
  const req = {
    birth_data: {
      date: toEngineDate(payload.birth_data.date),
      time: payload.birth_data.time,
      city: payload.birth_data.city || "Custom",
      lat: Number(payload.birth_data.lat),
      lon: Number(payload.birth_data.lon),
      timezone_offset_hours: tz,
    },
    profile,
    transit_date: toEngineDate(payload.transit_date),
    transit_time: payload.transit_time,
  };
  const res = JSON.parse(engine.transits(JSON.stringify(req)));
  if (Array.isArray(res.transit_planets)) {
    res.transit_planets = res.transit_planets.map((p: any) => ({
      ...p,
      sign: expandSignCode(p.sign),
      transit_house_from_lagna: Number(p.house_from_lagna ?? p.transit_house_from_lagna ?? 1),
      transit_house_from_moon: Number(p.house_from_moon ?? p.transit_house_from_moon ?? 1),
    }));
  }

  // The AI chat router only knows natal Lagna degree + Moon sign (privacy
  // sanitization strips birth time/place). Recompute the transit houses and
  // Sade Sati from those natal references when supplied.
  const ascDeg = Number(payload.natal_ascendant_degree);
  const hasAscOverride = Number.isFinite(ascDeg);
  const moonOverride = payload.natal_moon_sign
    ? expandSignCode(String(payload.natal_moon_sign))
    : "";
  if (hasAscOverride || moonOverride) {
    const lagnaNormalized = hasAscOverride
      ? FULL_SIGNS_ORDERED[Math.floor((((ascDeg % 360) + 360) % 360) / 30) % 12]
      : expandSignCode(res.natal_lagna_sign || "");
    const moonNormalized = moonOverride || expandSignCode(res.natal_moon_sign || "");
    const lIdx = FULL_SIGNS_ORDERED.indexOf(lagnaNormalized);
    const mIdx = FULL_SIGNS_ORDERED.indexOf(moonNormalized);
    if (hasAscOverride && lIdx >= 0) res.natal_lagna_sign = lagnaNormalized;
    if (mIdx >= 0) res.natal_moon_sign = moonNormalized;
    if (Array.isArray(res.transit_planets)) {
      res.transit_planets = res.transit_planets.map((p: any) => {
        const pIdx = FULL_SIGNS_ORDERED.indexOf(expandSignCode(p.sign || ""));
        const fromSignIdx = (base: number) =>
          pIdx >= 0 && base >= 0 ? ((pIdx - base + 12) % 12) + 1 : undefined;
        const fromLagna = hasAscOverride ? fromSignIdx(lIdx) : p.house_from_lagna;
        const fromMoon = moonOverride ? fromSignIdx(mIdx) : p.house_from_moon;
        return {
          ...p,
          house_from_lagna: fromLagna ?? p.house_from_lagna,
          house_from_moon: fromMoon ?? p.house_from_moon,
          transit_house_from_lagna: Number(
            fromLagna ?? p.house_from_lagna ?? p.transit_house_from_lagna ?? 1,
          ),
          transit_house_from_moon: Number(
            fromMoon ?? p.house_from_moon ?? p.transit_house_from_moon ?? 1,
          ),
        };
      });
    }
    if (mIdx >= 0) {
      const saturn = res.transit_planets?.find((p: any) => p.name === "Saturn");
      const satIdx = FULL_SIGNS_ORDERED.indexOf(expandSignCode(saturn?.sign || ""));
      if (satIdx >= 0) {
        const diff = (satIdx - mIdx + 12) % 12;
        if ([11, 0, 1].includes(diff)) {
          res.sade_sati = {
            is_active: true,
            phase:
              diff === 11
                ? "Phase 1: Rising"
                : diff === 0
                  ? "Phase 2: Peak"
                  : "Phase 3: Setting",
            saturn_sign: FULL_SIGNS_ORDERED[satIdx],
            moon_sign: FULL_SIGNS_ORDERED[mIdx],
          };
        } else {
          res.sade_sati = null;
        }
      }
    }
  }
  return res;
}
