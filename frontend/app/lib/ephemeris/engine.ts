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
    const wasmModule = await import("../wasm/vedic_wasm.js");
    const initWasm = wasmModule.default;
    if (precompiledVedicModule) {
      await initWasm(precompiledVedicModule);
    } else if (typeof window !== "undefined") {
      await initWasm("/vedic_wasm_bg.wasm");
    } else if (customWasmBaseUrl) {
      const res = await fetch(`${customWasmBaseUrl}/vedic_wasm_bg.wasm`, {
        headers: { "User-Agent": "Mozilla/5.0" },
      });
      if (!res.ok) {
        throw new Error(`Failed to fetch vedic_wasm_bg.wasm (${res.status})`);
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
  const [swe, wasm] = await Promise.all([initSwissEphemeris(), initVedicWasm()]);

  if (typeof data?.date !== "string" || typeof data?.time !== "string") {
    throw new Error("Invalid date/time input.");
  }
  const tz = Number(data.timezone ?? 5.5);
  const lat = Number(data.lat);
  const lon = Number(data.lon);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new Error("Invalid latitude.");
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new Error("Invalid longitude.");
  if (!Number.isFinite(tz) || tz < -24 || tz > 24) throw new Error("Invalid timezone offset.");

  const { jdUT, year, month, day } = getJulianDayUT(data.date, data.time, tz);

  // Set Ayanamsa mode matching backend_rust::swiss::ayanamsa_to_sid_mode
  const setSidMode = swe.cwrap("swe_set_sid_mode_wrap", null, ["number", "number", "number"]);
  const getAyanamsa = swe.cwrap("swe_get_ayanamsa_ut_wrap", "number", ["number"]);
  const { sidMode, isSidereal } = ayanamsaToSidMode(data.profile?.ayanamsa);
  if (isSidereal) {
    setSidMode(sidMode, 0, 0);
  }

  const ayanamsa = isSidereal ? getAyanamsa(jdUT) : 0.0;
  const planetFlags = isSidereal ? CALC_FLAGS : SEFLG_SPEED | SEFLG_SWIEPH;

  // Calculate Planetary Coordinates buffer (also used to read SE_ECL_NUT nutation)
  const xxPtr = swe._malloc(6 * 8);
  const serrPtr = swe._malloc(256);
  let cuspsPtr: number | null = null;
  let ascmcPtr: number | null = null;
  let cuspsSidereal: number[] = [];
  let rawPlanets: Array<{ name: string; longitude: number; speed: number }> = [];
  let currentSaturnLon = 0.0;
  let ascSidereal = 0.0;

  let nutLon = 0.0;

  try {
  if (isSidereal) {
    swe.ccall(
      "swe_calc_ut_wrap",
      "number",
      ["number", "number", "number", "number", "number"],
      [jdUT, -1, 0, xxPtr, serrPtr],
    );
    nutLon = swe.getValue(xxPtr + 16, "double");
  }

  // Calculate Houses & Ascendant matching backend_rust::swiss::house_system_to_hsys
  const houseSysCode = houseSystemToHsys(data.profile?.house_system);
  cuspsPtr = swe._malloc(13 * 8);
  ascmcPtr = swe._malloc(10 * 8);

  swe.ccall(
    "swe_houses_wrap",
    "number",
    ["number", "number", "number", "number", "number", "number"],
    [jdUT, lat, lon, houseSysCode, cuspsPtr, ascmcPtr],
  );

  const ascTropical = swe.getValue(ascmcPtr!, "double");
  ascSidereal = isSidereal
    ? (((ascTropical - nutLon - ayanamsa) % 360) + 360) % 360
    : ((ascTropical % 360) + 360) % 360;

  cuspsSidereal = [];
  for (let i = 1; i <= 12; i++) {
    const cuspTropical = swe.getValue(cuspsPtr! + i * 8, "double");
    cuspsSidereal.push(
      isSidereal
        ? (((cuspTropical - nutLon - ayanamsa) % 360) + 360) % 360
        : ((cuspTropical % 360) + 360) % 360,
    );
  }

  const useTrueNode = (data.profile?.node_type || "mean").trim().toLowerCase() === "true";
  const planetsToCalc = [
    { name: "Sun", id: SE_SUN },
    { name: "Moon", id: SE_MOON },
    { name: "Mars", id: SE_MARS },
    { name: "Mercury", id: SE_MERCURY },
    { name: "Jupiter", id: SE_JUPITER },
    { name: "Venus", id: SE_VENUS },
    { name: "Saturn", id: SE_SATURN },
    { name: "Rahu", id: useTrueNode ? SE_TRUE_NODE : SE_MEAN_NODE },
  ];

  let sunLon = 0;

  for (const p of planetsToCalc) {
    swe.ccall(
      "swe_calc_ut_wrap",
      "number",
      ["number", "number", "number", "number", "number"],
      [jdUT, p.id, planetFlags, xxPtr, serrPtr],
    );
    const lonVal = swe.getValue(xxPtr, "double");
    const speed = swe.getValue(xxPtr + 24, "double");

    if (p.name === "Sun") sunLon = lonVal;

    rawPlanets.push({
      name: p.name,
      longitude: lonVal,
      speed: speed,
    });
  }

  // Calculate today's Saturn for Sade Sati
  const now = new Date();
  const nowJd = getJulianDayUT(
    `${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()}`,
    "12:00:00",
    tz,
  ).jdUT;

  swe.ccall(
    "swe_calc_ut_wrap",
    "number",
    ["number", "number", "number", "number", "number"],
    [nowJd, SE_SATURN, planetFlags, xxPtr, serrPtr],
  );
  currentSaturnLon = swe.getValue(xxPtr, "double");
  } finally {
    if (cuspsPtr !== null) swe._free(cuspsPtr);
    if (ascmcPtr !== null) swe._free(ascmcPtr);
    swe._free(xxPtr);
    swe._free(serrPtr);
  }

  // Exact Swiss Ephemeris Sunrise & Sunset (matching swe_rise_trans)
  const { sunriseJd, sunsetJd, nextSunriseJd } = calculateSwissSunriseSunset(
    swe,
    year,
    month,
    day,
    lat,
    lon,
    tz,
  );

  // Compute classical Hindu Lunar Month Index using precise New Moon calculation
  const { lunarMonth: amantaMasaIdx, isLeap: amantaIsAdhik } = getLunarMonthInfo(swe, jdUT, false);
  const { lunarMonth: purnimantaMasaIdx } = getLunarMonthInfo(swe, jdUT, true);

  // Build CoreChartInput for vedic_wasm
  const coreInput = {
    date: data.date,
    time: data.time,
    lat: lat,
    lon: lon,
    timezone: tz,
    city: data.city || "",
    timezone_name: null,
    ascendant_degree: ascSidereal,
    ayanamsa_value: ayanamsa,
    house_cusps: cuspsSidereal,
    planets: rawPlanets,
    profile: data.profile || {
      ayanamsa: "Lahiri",
      node_type: "Mean",
      house_system: "WholeSign",
      dasha_year: "365.25",
    },
    current_saturn_longitude: currentSaturnLon,
    sunrise_jd: sunriseJd,
    sunset_jd: sunsetJd,
    next_sunrise_jd: nextSunriseJd,
    jd_ut: jdUT,
    amanta_month: amantaMasaIdx,
    purnimanta_month: purnimantaMasaIdx,
    is_adhika_month: amantaIsAdhik,
  };

  const chartJson = wasm.compute_chart_wasm(JSON.stringify(coreInput));
  const parsedChart = JSON.parse(chartJson);
  parsedChart.raw_planets = rawPlanets;
  parsedChart.sunriseJd = sunriseJd;
  parsedChart.sunsetJd = sunsetJd;
  parsedChart.nextSunriseJd = nextSunriseJd;
  parsedChart.jdUT = jdUT;

  // Saṅkrānti detection between today's sunrise and tomorrow's sunrise
  const sankrantiInfo = checkDaySankranti(swe, sunriseJd, nextSunriseJd);
  if (sankrantiInfo && parsedChart.panchanga) {
    let sankrantiLabel = `${sankrantiInfo.signName} Sankranti`;
    if (sankrantiInfo.signName === "Capricorn") {
      sankrantiLabel = "Makar Sankranti / Pongal / Uttarayana";
    } else if (sankrantiInfo.signName === "Aries") {
      sankrantiLabel = "Mesha Sankranti / Vaisakhi / Solar New Year";
    } else if (sankrantiInfo.signName === "Cancer") {
      sankrantiLabel = "Karka Sankranti / Dakshinayana";
    } else if (sankrantiInfo.signName === "Libra") {
      sankrantiLabel = "Tula Sankranti";
    }
    parsedChart.panchanga.is_sankranti = true;
    if (!parsedChart.panchanga.vrats) parsedChart.panchanga.vrats = [];
    if (!parsedChart.panchanga.vrats.includes(sankrantiLabel)) {
      parsedChart.panchanga.vrats.push(sankrantiLabel);
    }
    if (!parsedChart.panchanga.festival) {
      parsedChart.panchanga.festival = sankrantiLabel;
    }
  }

  if (parsedChart.panchanga?.festival) {
    if (!parsedChart.panchanga.vrats) parsedChart.panchanga.vrats = [];
    if (!parsedChart.panchanga.vrats.includes(parsedChart.panchanga.festival)) {
      parsedChart.panchanga.vrats.push(parsedChart.panchanga.festival);
    }
  }

  return parsedChart;
}

/**
 * Compute Guna Milan in the browser using WASM
 */
export async function computeClientGunaMilan(
  boyNakshatra: number,
  boyPada: number,
  girlNakshatra: number,
  girlPada: number,
  method: string = "ashtakoota",
): Promise<any> {
  const wasm = await initVedicWasm();
  const resultJson = wasm.calculate_guna_milan_wasm(
    boyNakshatra,
    boyPada,
    girlNakshatra,
    girlPada,
    method,
  );
  return JSON.parse(resultJson);
}

/**
 * Compute Muhurtha in the browser using WASM
 */
export async function computeClientMuhurtha(payload: any): Promise<any> {
  const wasm = await initVedicWasm();

  const chartRes = await computeClientChart({
    date: payload.date,
    time: payload.time,
    lat: payload.lat,
    lon: payload.lon,
    timezone: payload.timezone,
    city: "",
  });

  const muhurthaInput = {
    chart_input: {
      date: payload.date,
      time: payload.time,
      lat: payload.lat,
      lon: payload.lon,
      timezone: payload.timezone,
      city: "",
      timezone_name: null,
      ascendant_degree: chartRes.ascendant.degree,
      ayanamsa_value: chartRes.panchanga?.ayanamsha || 24.0,
      house_cusps: chartRes.house_cusps || [],
      planets: chartRes.raw_planets || [],
      profile: null,
      current_saturn_longitude: null,
      sunrise_jd: chartRes.sunriseJd || null,
      sunset_jd: chartRes.sunsetJd || null,
      next_sunrise_jd: chartRes.nextSunriseJd || null,
      jd_ut: chartRes.jdUT || null,
      amanta_month: null,
      purnimanta_month: null,
      is_adhika_month: null,
    },
    activity: payload.activity || "general",
    direction: payload.direction || null,
    birth_moon_nakshatra: payload.birth_moon_nakshatra || null,
    birth_moon_sign: payload.birth_moon_sign || null,
  };

  const resJson = wasm.calculate_muhurtha_wasm(JSON.stringify(muhurthaInput));
  return JSON.parse(resJson);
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
  const swe = await initSwissEphemeris();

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
  const tradition = (payload.tradition || "gujarat").toLowerCase();
  const isLunarView = (payload.view_mode || "lunar").toLowerCase() === "lunar";
  const isAdhikTarget = payload.is_adhik ?? payload.masa_type === "adhik";

  const isPurnimanta = tradition === "purnimanta" || tradition === "north";
  const isGujarat = tradition === "gujarat";

  // Pre-calculate full year lunar cycles
  const cycles = getYearLunarCycles(swe, year, tradition, lat, lon, tz);

  const yearCycles = cycles.filter(
    (c) =>
      c.startDate.year === year ||
      (c.startDate.year === year - 1 && c.masaIndex >= 10 && isPurnimanta),
  );

  const seen = new Set<string>();
  const availableMasas: Array<{
    index: number;
    name: string;
    is_adhik: boolean;
    masa_type: string;
    masa_id: string;
  }> = [];

  for (const c of yearCycles) {
    const key = `${c.masaIndex}_${c.isAdhik}`;
    if (!seen.has(key)) {
      seen.add(key);
      const mName = MASA_NAMES[c.masaIndex] || "Chaitra";
      const mType = c.isAdhik ? "adhik" : c.isNija ? "nija" : "regular";
      availableMasas.push({
        index: c.masaIndex,
        name: mName,
        is_adhik: c.isAdhik,
        masa_type: mType,
        masa_id: `${year}_${mName.toLowerCase()}_${mType}`,
      });
    }
  }

  // Sort available masas according to tradition sequence
  if (isGujarat) {
    availableMasas.sort((a, b) => {
      const orderA = a.index >= 7 ? a.index - 7 : a.index + 5;
      const orderB = b.index >= 7 ? b.index - 7 : b.index + 5;
      return orderA * 2 + (a.is_adhik ? 0 : 1) - (orderB * 2 + (b.is_adhik ? 0 : 1));
    });
  } else {
    availableMasas.sort((a, b) => {
      return a.index * 2 + (a.is_adhik ? 0 : 1) - (b.index * 2 + (b.is_adhik ? 0 : 1));
    });
  }

  let datesToCalculate: Array<{ year: number; month: number; day: number }> = [];
  let primaryMasaIdx = 0;
  let calcStartDate = "";
  let calcEndDate = "";
  let monthIsAdhik = false;
  let monthIsNija = false;

  if (isLunarView) {
    let matched = cycles[0];
    if (payload.lunar_masa == null) {
      const now = new Date();
      const localNow = new Date(now.getTime() + tz * 3600000);
      const isCurrentMonth =
        year === localNow.getUTCFullYear() && month === localNow.getUTCMonth() + 1;
      const targetD = isCurrentMonth ? localNow.getUTCDate() : 15;
      const byDay = cycles.find((c) =>
        c.days.some((d) => d.year === year && d.month === month && d.day === targetD),
      );
      if (byDay) {
        matched = byDay;
      } else {
        const { jdUT: refJd } = getJulianDayUT(
          `${String(targetD).padStart(2, "0")}/${String(Math.min(12, month)).padStart(2, "0")}/${year}`,
          "12:00",
          tz,
        );
        const { lunarMonth } = getLunarMonthInfo(swe, refJd, isPurnimanta);
        matched = cycles.find((c) => c.masaIndex === lunarMonth && !c.isAdhik) || cycles[0];
      }
    } else {
      const targetMasa = payload.lunar_masa % 12;
      matched =
        cycles.find(
          (c) =>
            c.masaIndex === targetMasa &&
            (isAdhikTarget ? c.isAdhik : !c.isAdhik) &&
            c.startDate.year === year,
        ) ||
        cycles.find(
          (c) =>
            c.masaIndex === targetMasa &&
            (isAdhikTarget ? c.isAdhik : !c.isAdhik) &&
            (c.startDate.year === year || c.startDate.year === year + 1),
        ) ||
        cycles.find(
          (c) => c.masaIndex === targetMasa && (isAdhikTarget ? c.isAdhik : !c.isAdhik),
        ) ||
        cycles.find((c) => c.masaIndex === targetMasa) ||
        cycles[0];
    }

    datesToCalculate = matched.days;
    primaryMasaIdx = matched.masaIndex;
    calcStartDate = `${String(matched.startDate.day).padStart(2, "0")}/${String(matched.startDate.month).padStart(2, "0")}/${matched.startDate.year}`;
    const endD = matched.days[matched.days.length - 1] || matched.startDate;
    calcEndDate = `${String(endD.day).padStart(2, "0")}/${String(endD.month).padStart(2, "0")}/${endD.year}`;
    monthIsAdhik = matched.isAdhik;
    monthIsNija = matched.isNija;
  } else {
    const daysInMonth = new Date(year, month, 0).getDate();
    datesToCalculate = [];
    for (let d = 1; d <= daysInMonth; d++) {
      datesToCalculate.push({ year, month, day: d });
    }
    calcStartDate = `01/${String(month).padStart(2, "0")}/${year}`;
    calcEndDate = `${String(daysInMonth).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
    primaryMasaIdx = (month + 7) % 12;
  }

  const days: any[] = [];
  let primaryMasa = "";
  let primaryVikram = year + 57;
  let primaryShaka = year - 78;
  let primarySamvatsara = "";
  let primaryRitu = "";
  let primaryAyana = "";

  for (let idx = 0; idx < datesToCalculate.length; idx++) {
    const dObj = datesToCalculate[idx];
    const dayStr = `${String(dObj.day).padStart(2, "0")}/${String(dObj.month).padStart(2, "0")}/${dObj.year}`;
    const dateObj = new Date(Date.UTC(dObj.year, dObj.month - 1, dObj.day));
    const dayOfWeek = dateObj.toLocaleDateString("en-US", {
      weekday: "long",
      timeZone: "UTC",
    });
    const weekdayIdx = (dateObj.getUTCDay() + 6) % 7; // Monday = 0

    try {
      // Calculate chart at midday (12:00) exactly as in the Parashari backend
      const chartRes = await computeClientChart({
        date: dayStr,
        time: "12:00",
        lat,
        lon,
        timezone: tz,
        city: "",
      });

      const p = chartRes.panchanga || {};
      const tithiIdx = p.tithi?.index || 1;
      const isEkadashi = tithiIdx === 11 || tithiIdx === 26;
      const isPradosh = tithiIdx === 13 || tithiIdx === 28;
      const isPurnima = tithiIdx === 15;
      const isAmavasya = tithiIdx === 30;

      const vrats: string[] = Array.isArray(p.vrats) ? [...p.vrats] : [];
      if (isEkadashi && !vrats.includes("Ekadashi Vrat")) vrats.push("Ekadashi Vrat");
      if (isPradosh && !vrats.includes("Pradosh Vrat")) vrats.push("Pradosh Vrat");
      if (isPurnima && !vrats.some((v) => v.includes("Purnima")))
        vrats.push("Purnima Vrat / Satyanarayan");
      if (isAmavasya && !vrats.some((v) => v.includes("Amavasya")))
        vrats.push("Amavasya / Pitru Tarpan");
      if (tithiIdx === 4 && !vrats.includes("Vinayaka Chaturthi")) vrats.push("Vinayaka Chaturthi");
      if (tithiIdx === 19 && !vrats.includes("Sankashti Chaturthi"))
        vrats.push("Sankashti Chaturthi");

      // Saṅkrānti detection between today's sunrise and tomorrow's sunrise
      const sunriseJd = chartRes.sunriseJd;
      const nextSunriseJd = chartRes.nextSunriseJd || sunriseJd + 1.0;
      const sankrantiInfo = checkDaySankranti(swe, sunriseJd, nextSunriseJd);
      const isSankranti = !!sankrantiInfo;
      if (sankrantiInfo) {
        let sankrantiLabel = `${sankrantiInfo.signName} Sankranti`;
        if (sankrantiInfo.signName === "Capricorn") {
          sankrantiLabel = "Makar Sankranti / Pongal / Uttarayana";
        } else if (sankrantiInfo.signName === "Aries") {
          sankrantiLabel = "Mesha Sankranti / Vaisakhi / Solar New Year";
        } else if (sankrantiInfo.signName === "Cancer") {
          sankrantiLabel = "Karka Sankranti / Dakshinayana";
        } else if (sankrantiInfo.signName === "Libra") {
          sankrantiLabel = "Tula Sankranti";
        }
        if (!vrats.some((v) => v.includes("Sankranti"))) {
          vrats.push(sankrantiLabel);
        }
      }

      if (p.festival && !vrats.includes(p.festival)) {
        vrats.push(p.festival);
      }

      const mAmanta = p.masa_amanta || "Kartika";
      const mPurnimanta = p.masa_purnimanta || "Margashirsha";

      if (idx === 14 || !primaryMasa) {
        primaryMasa = isLunarView
          ? monthIsAdhik
            ? `Adhik ${MASA_NAMES[primaryMasaIdx]}`
            : MASA_NAMES[primaryMasaIdx]
          : tradition === "amanta"
            ? mAmanta
            : mPurnimanta;
        primaryVikram = p.vikram_samvat || year + 57;
        primaryShaka = p.shaka_samvat || year - 78;
        primarySamvatsara = p.samvatsara_name || "";
        primaryRitu = p.ritu || "";
        primaryAyana = p.ayana || "";
      }

      days.push({
        date: dayStr,
        day_of_month: dObj.day,
        tithi_day_number: idx + 1,
        day_of_week: dayOfWeek,
        vara_sanskrit: VARA_SANSKRIT[weekdayIdx] || "Ravivara",
        tithi_name: p.tithi?.name || "Pratipada",
        tithi_index: tithiIdx,
        paksha: p.paksha || "Shukla",
        nakshatra_name: p.nakshatra?.name || "Ashwini",
        yoga_name: p.yoga?.name || "Vishkambha",
        karana_name: p.karana?.name || "Bava",
        masa_amanta: mAmanta,
        masa_purnimanta: mPurnimanta,
        is_adhika: monthIsAdhik,
        ritu: p.ritu || primaryRitu,
        ayana: p.ayana || primaryAyana,
        vikram_samvat: p.vikram_samvat || primaryVikram,
        shaka_samvat: p.shaka_samvat || primaryShaka,
        sunrise: p.sunrise || "06:45",
        sunset: p.sunset || "17:35",
        rahu_kaal: p.rahu_kaal || "N/A",
        abhijit_muhurat: p.abhijit_muhurat || "N/A",
        vrats,
        is_ekadashi: isEkadashi,
        is_pradosh: isPradosh,
        is_purnima: isPurnima,
        is_amavasya: isAmavasya,
        is_sankranti: isSankranti,
        festival: p.festival || null,
      });
    } catch (dayErr) {
      console.warn("Failed calculating calendar day:", dayStr, dayErr);
    }
  }

  const masaTypeStr = monthIsAdhik ? "adhik" : monthIsNija ? "nija" : "regular";
  const masaIdStr = `${year}_${(MASA_NAMES[primaryMasaIdx] || "chaitra").toLowerCase()}_${masaTypeStr}`;

  return {
    requested_year: year,
    requested_month: month,
    tradition: tradition === "amanta" ? "Amanta" : "Purnimanta",
    view_mode: isLunarView ? "lunar" : "gregorian",
    primary_masa: primaryMasa,
    primary_masa_index: primaryMasaIdx,
    is_adhika: monthIsAdhik,
    masa_type: masaTypeStr,
    masa_id: masaIdStr,
    primary_vikram_samvat: primaryVikram,
    primary_shaka_samvat: primaryShaka,
    primary_samvatsara: primarySamvatsara,
    primary_ritu: primaryRitu,
    primary_ayana: primaryAyana,
    start_date: calcStartDate,
    end_date: calcEndDate,
    days,
    available_masas: availableMasas,
  };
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
  const [swe, wasm] = await Promise.all([initSwissEphemeris(), initVedicWasm()]);

  let natalAscDeg = payload.natal_ascendant_degree;
  let natalMoonSign = payload.natal_moon_sign;

  if (natalAscDeg == null || !natalMoonSign) {
    const natalChart = await computeClientChart(payload.birth_data);
    natalAscDeg = natalChart.ascendant.degree;
    natalMoonSign = natalChart.moon_intelligence?.rashi || "Aries";
  }

  const tz = Number(payload.birth_data.timezone ?? 5.5);
  const { jdUT } = getJulianDayUT(payload.transit_date, payload.transit_time, tz);

  const setSidMode = swe.cwrap("swe_set_sid_mode_wrap", null, ["number", "number", "number"]);
  const { sidMode, isSidereal } = ayanamsaToSidMode(payload.birth_data.profile?.ayanamsa);
  if (isSidereal) {
    setSidMode(sidMode, 0, 0);
  }
  const planetFlags = isSidereal ? CALC_FLAGS : SEFLG_SPEED | SEFLG_SWIEPH;

  const xxPtr = swe._malloc(6 * 8);
  const serrPtr = swe._malloc(256);

  const useTrueNode =
    (payload.birth_data.profile?.node_type || "mean").trim().toLowerCase() === "true";
  const planetsToCalc = [
    { name: "Sun", id: SE_SUN },
    { name: "Moon", id: SE_MOON },
    { name: "Mars", id: SE_MARS },
    { name: "Mercury", id: SE_MERCURY },
    { name: "Jupiter", id: SE_JUPITER },
    { name: "Venus", id: SE_VENUS },
    { name: "Saturn", id: SE_SATURN },
    { name: "Rahu", id: useTrueNode ? SE_TRUE_NODE : SE_MEAN_NODE },
  ];

  const transitPlanets: Array<{ name: string; longitude: number; speed: number }> = [];
  try {
    for (const p of planetsToCalc) {
      swe.ccall(
        "swe_calc_ut_wrap",
        "number",
        ["number", "number", "number", "number", "number"],
        [jdUT, p.id, planetFlags, xxPtr, serrPtr],
      );
      transitPlanets.push({
        name: p.name,
        longitude: swe.getValue(xxPtr, "double"),
        speed: swe.getValue(xxPtr + 24, "double"),
      });
    }
  } finally {
    swe._free(xxPtr);
    swe._free(serrPtr);
  }

  const resJson = wasm.compute_transits_wasm(
    JSON.stringify({
      natal_ascendant_degree: natalAscDeg,
      natal_moon_sign: natalMoonSign,
      transit_date: payload.transit_date,
      transit_time: payload.transit_time,
      transit_planets: transitPlanets,
    }),
  );
  return JSON.parse(resJson);
}
