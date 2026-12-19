export interface CalculationProfile {
  ayanamsa: string;
  node_type: string;
  house_system: string;
  dasha_year: string;
  dasha_start: string;
  d2_method: number;
}

export const CALC_PROFILE_STORAGE_KEY = "vedic_calc_profile";
export const LAST_BIRTH_STORAGE_KEY = "vedic_last_birth";
export const LAST_PROFILE_ID_STORAGE_KEY = "vedic_last_profile_id";
export const SAVED_PROFILES_STORAGE_KEY = "vedic_saved_profiles";

export const DEFAULT_CALC_PROFILE: CalculationProfile = {
  ayanamsa: "Lahiri",
  node_type: "Mean",
  house_system: "WholeSign",
  dasha_year: "MeanSidereal365.256364",
  dasha_start: "birth",
  d2_method: 2,
};

export const AYANAMSA_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "Lahiri", label: "Lahiri (Chitrapaksha) — Default" },
  { value: "Raman", label: "B.V. Raman" },
  { value: "KP", label: "Krishnamurti (KP)" },
  { value: "TrueChitra", label: "True Chitra" },
  { value: "Yukteshwar", label: "Yukteshwar" },
  { value: "SuryaSiddhanta", label: "Surya Siddhanta" },
  { value: "TruePushya", label: "True Pushya" },
  { value: "SsCitra", label: "SS Citra" },
  { value: "True-Lahiri", label: "True Lahiri (alias of True Chitra)" },
  { value: "Fagan", label: "Fagan / Bradley" },
  { value: "Tropical", label: "Tropical (no ayanamsa)" },
  { value: "Ushashashi", label: "Ushashashi" },
  { value: "Aryabhata", label: "Aryabhata" },
  { value: "Aryabhata-Msun", label: "Aryabhata (Mean Sun)" },
  { value: "SuryaSiddhanta-Msun", label: "Surya Siddhanta (Mean Sun)" },
  { value: "SS-Revati", label: "SS Revati" },
  { value: "TrueRevati", label: "True Revati" },
  { value: "TrueMula", label: "True Mula" },
  { value: "KP-Senthil", label: "KP Senthil (VP291)" },
];

export const NODE_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "Mean", label: "Mean Nodes (Classical)" },
  { value: "True", label: "True Nodes" },
];

export const HOUSE_SYSTEM_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "WholeSign", label: "Whole Sign (Rasi = Bhava) — Default" },
  { value: "Placidus", label: "Placidus (KP)" },
  { value: "Sripati", label: "Sripati / Porphyry" },
  { value: "Equal", label: "Equal Houses" },
  { value: "Koch", label: "Koch" },
];

export const DASHA_YEAR_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: "MeanSidereal365.256364",
    label: "Mean Sidereal (365.256364 days) — Default",
  },
  {
    value: "Sidereal365.256363004",
    label: "True Sidereal (365.256363004 days)",
  },
  { value: "Savana360", label: "Savana Year (360 days)" },
  { value: "Tropical365.2422", label: "Tropical Year (365.2422 days)" },
  { value: "Lunar354.36707", label: "Lunar Year (354.36707 days)" },
];

export const DASHA_START_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "birth", label: "Clamp to Birth (periods start at birth)" },
  { value: "pre_birth", label: "Pre-Birth Balance (theoretical start dates)" },
];

export const D2_METHOD_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 2, label: "Traditional Parashari (Sun → Leo, Moon → Cancer)" },
  { value: 1, label: "Uma Shambhu (continuous parivritti)" },
];

export function normalizeCalcProfile(raw: any): CalculationProfile {
  const input = raw && typeof raw === "object" ? raw : {};
  const ayanamsaValues = new Set(AYANAMSA_OPTIONS.map((o) => o.value));
  const nodeValues = new Set(NODE_TYPE_OPTIONS.map((o) => o.value));
  const houseValues = new Set(HOUSE_SYSTEM_OPTIONS.map((o) => o.value));
  const dashaYearValues = new Set(DASHA_YEAR_OPTIONS.map((o) => o.value));
  const dashaStartValues = new Set(DASHA_START_OPTIONS.map((o) => o.value));

  // Older builds exposed a "365.25" value that the Rust engine does not
  // accept; fold it into the closest supported sidereal year model.
  let dashaYear = String(input.dasha_year ?? DEFAULT_CALC_PROFILE.dasha_year);
  if (!dashaYearValues.has(dashaYear)) {
    if (dashaYear === "365.25" || dashaYear === "Julian") {
      dashaYear = "Sidereal365.256363004";
    } else if (dashaYear === "360" || dashaYear === "Savana") {
      dashaYear = "Savana360";
    } else {
      dashaYear = DEFAULT_CALC_PROFILE.dasha_year;
    }
  }

  return {
    ayanamsa: ayanamsaValues.has(String(input.ayanamsa))
      ? String(input.ayanamsa)
      : DEFAULT_CALC_PROFILE.ayanamsa,
    node_type: nodeValues.has(String(input.node_type))
      ? String(input.node_type)
      : DEFAULT_CALC_PROFILE.node_type,
    house_system: houseValues.has(String(input.house_system))
      ? String(input.house_system)
      : DEFAULT_CALC_PROFILE.house_system,
    dasha_year: dashaYear,
    dasha_start: dashaStartValues.has(String(input.dasha_start))
      ? String(input.dasha_start)
      : DEFAULT_CALC_PROFILE.dasha_start,
    d2_method: Number(input.d2_method) === 1 ? 1 : 2,
  };
}

export function loadCalcProfile(): CalculationProfile {
  try {
    if (typeof window === "undefined") return { ...DEFAULT_CALC_PROFILE };
    const raw = localStorage.getItem(CALC_PROFILE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CALC_PROFILE };
    return normalizeCalcProfile(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CALC_PROFILE };
  }
}

export function saveCalcProfile(profile: CalculationProfile): CalculationProfile {
  const normalized = normalizeCalcProfile(profile);
  try {
    if (typeof window !== "undefined") {
      localStorage.setItem(CALC_PROFILE_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage quota / private mode failures.
  }
  return normalized;
}
