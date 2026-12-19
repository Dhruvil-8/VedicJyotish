export interface DashaSystemGroup {
  label: string;
  systems: string[];
}

/**
 * Dasha systems supported by the Rust jyotish engine via `chart/dasha`
 * (excluding Vimshottari/Chara which have dedicated timeline panels and
 * Sudarsana whose response uses an engine-specific raw row format).
 */
export const DASHA_SYSTEM_GROUPS: DashaSystemGroup[] = [
  {
    label: "Special Vimshottari",
    systems: ["TribhagiVimshottari"],
  },
  {
    label: "Graha Dashas",
    systems: [
      "Ashtottari",
      "Yogini",
      "Shodasottari",
      "Dwadasottari",
      "Panchottari",
      "Satabdika",
      "Tara",
      "Moola",
      "Kaala",
      "Karaka",
      "Aayu",
      "Buddhigathi",
      "Naisargika",
      "TithiAshtottari",
      "TithiYogini",
      "Chaturaseeti",
      "Dwisaptati",
      "Shashtisama",
      "Shattrimsa",
      "Saptharishi",
      "Rashmi",
      "Panchasvara",
      "Karanachathuraaseethi",
      "Karanachathuraseethi",
      "AshtakavargaDasha",
      "YogaVimsottari",
    ],
  },
  {
    label: "Rasi (Jaimini) Dashas",
    systems: [
      "Narayana",
      "Sudasa",
      "Drig",
      "Shoola",
      "Niryaana",
      "Kalachakra",
      "Chara",
      "LagnaKendradi",
      "Kendradirasi",
      "Brahma",
      "Mandooka",
      "Padhanadhamsa",
      "Sthira",
      "Trikona",
      "Varnada",
      "Yogardha",
      "Lagnamsaka",
      "Paryaaya",
      "TaraLagna",
      "Sandhya",
      "Raashiyanka",
      "Chathurvidhautthara",
      "Moolarasi",
      "Nirayana",
      "Navamsa",
      "Karakakendraadhi",
      "Chakra",
    ],
  },
  {
    label: "Annual (Varshaphala) Dashas",
    systems: ["Mudda", "Patyayini", "VarshaNarayana", "VarshaVimsottari"],
  },
];

export const ALL_DASHA_SYSTEMS: string[] = DASHA_SYSTEM_GROUPS.flatMap((g) => g.systems);

export const COMMON_EXTRA_DASHA_SYSTEMS = ["Yogini", "Ashtottari", "Kalachakra", "Narayana"] as const;

export function canonicalDashaSystemName(input: string): string | undefined {
  const wanted = String(input || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  if (!wanted) return undefined;
  if (wanted === "vimshottari") return "Vimshottari";
  return ALL_DASHA_SYSTEMS.find(
    (name) => name.toLowerCase().replace(/[\s_-]+/g, "") === wanted,
  );
}
