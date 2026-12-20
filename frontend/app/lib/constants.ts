// --- Divisional Varga Chart Explanations ---
export const VARGA_INFO: Record<string, { title: string; description: string }> = {
  D1: { title: "D1 Lagna (Birth / Rasi)", description: "Primary birth chart: physical body, temperament, life path, health, and overall destiny." },
  D2: { title: "D2 Hora (Wealth)", description: "Wealth accumulation, financial stability, resources, speech, and family assets. Supports Traditional (Le/Cn) and Uma Shambhu methods." },
  D3: { title: "D3 Drekkana (Siblings & Courage)", description: "Siblings, courage, initiative, energy, short travels, and self-effort (Parashari 1/5/9 rulership)." },
  D4: { title: "D4 Chaturthamsa (Property & Fortune)", description: "Fixed assets, home, land, vehicles, ancestral property, and inner contentment." },
  D5: { title: "D5 Panchamsa (Fame & Power)", description: "Fame, authority, spiritual merit (Purva Punya), followers, and power over others." },
  D6: { title: "D6 Shashthamsa (Health & Obstacles)", description: "Acute illness, resistance to disease, enemies, debts, litigation, and daily struggles." },
  D7: { title: "D7 Saptamsa (Progeny)", description: "Children, lineage, fertility, grandchildren, and creative legacy." },
  D8: { title: "D8 Ashtamsa (Longevity & Sudden Events)", description: "Sudden transformations, crises, unearned wealth, inheritance, and chronic vulnerabilities." },
  D9: { title: "D9 Navamsa (Destiny & Marriage)", description: "Dharma, marriage/partnership, inner planetary strength, and overall fruition especially in the second half of life." },
  D10: { title: "D10 Dasamsa (Career & Status)", description: "Profession, karma in society, authority, achievements, and public reputation." },
  D11: { title: "D11 Rudramsa (Gains & Destruction)", description: "Income, financial gains, victories, and sudden losses or battles (Ekadasamsa)." },
  D12: { title: "D12 Dwadasamsa (Parents & Lineage)", description: "Parents, grandparents, inherited karmic patterns, and family roots." },
  D16: { title: "D16 Shodasamsa (Vehicles & Comforts)", description: "Vehicles, luxuries, material comforts, mental peace, and conveyances." },
  D20: { title: "D20 Vimsamsa (Spirituality)", description: "Spiritual inclination, sadhana, devotion, mantra, and inner awakening." },
  D24: { title: "D24 Chaturvimsamsa (Education)", description: "Formal education, scholarship, learning, memory, and mastery of disciplines (Siddhamsa)." },
  D27: { title: "D27 Saptavimsamsa (Stamina)", description: "Physical vitality, endurance, mental resilience, and core strengths/weaknesses (Bhamsha)." },
  D30: { title: "D30 Trimsamsa (Misfortunes)", description: "Arishthas, karmic trials, hidden weaknesses, temperament flaws, and health vulnerabilities." },
  D40: { title: "D40 Khavedamsa (Maternal Heritage)", description: "Auspicious/inauspicious legacy from the maternal line and subtle past-life merits." },
  D45: { title: "D45 Akshavedamsa (Character)", description: "Moral integrity, conduct, paternal heritage, and refined indicators of overall fortune." },
  D60: { title: "D60 Shastiamsa (Past-Life Karma)", description: "Deep karmic root (Sanchita karma) and fine-grained differentiation of charts with similar D1–D10." },
  D81: { title: "D81 Navanavamsa (Subtle Dharma)", description: "Ninth harmonic of Navamsa: refined spiritual/karmic nuances and precision chart rectification." },
  D108: { title: "D108 Ashtottaramsa (Soul & Lineage)", description: "12th harmonic of Navamsa (108 padas): subtle synthesis of destiny, dharma, and ancestry." },
  D144: { title: "D144 Dwadasa-Dwadasamsa (Ancestry)", description: "12th harmonic of D12: deepest ancestral karma and micro-level birth-time verification." },
  D150: { title: "D150 Nadiamsa (Fine Nadi)", description: "Ultra-fine 0°12′ Nadi division used in Nadi astrology and exact birth-time rectification." },
};

export const LANGUAGES = [
  { code: "English", label: "English" },
  { code: "Hindi", label: "हिन्दी (Hindi)" },
  { code: "Gujarati", label: "ગુજરાતી (Gujarati)" },
  { code: "Marathi", label: "मराठी (Marathi)" },
  { code: "Tamil", label: "தமிழ் (Tamil)" },
  { code: "Telugu", label: "తెలుగు (Telugu)" },
  { code: "Bengali", label: "বাংলা (Bengali)" },
  { code: "Kannada", label: "ಕನ್ನಡ (Kannada)" },
];

export const ZODIAC_SIGNS = [
  "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
  "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
];
