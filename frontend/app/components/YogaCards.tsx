"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Star, AlertTriangle, Sparkles, BookOpen, X, CheckCircle2, ChevronRight } from "lucide-react";

interface Yoga {
  name: string;
  description: string;
  type: string;
  planets?: string[];
  houses?: number[];
  present?: boolean;
  category?: string;
  classical_key?: string;
  raw_name?: string;
  title?: string;
  rule?: string;
  result?: string;
  explanation?: string;
  matched_classical_reference?: boolean;
}

interface YogaCardsProps {
  yogas: Yoga[];
  interpretations?: Record<string, any>;
  className?: string;
}

function canonicalYogaKey(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function resolveYogaInterpretation(
  yoga: Yoga,
  interpretations?: Record<string, any>,
): any {
  if (!interpretations || typeof interpretations !== "object") return null;
  const directKey = yoga.classical_key || yoga.raw_name;
  if (directKey && interpretations[directKey]) {
    return interpretations[directKey];
  }
  const target = canonicalYogaKey(directKey || yoga.name);
  for (const [key, value] of Object.entries(interpretations)) {
    if (
      canonicalYogaKey(key) === target ||
      canonicalYogaKey(String(value?.title || "")) === target
    ) {
      return value;
    }
  }
  return null;
}

const YOGA_CLASSICAL_KNOWLEDGE: Record<
  string,
  {
    category: string;
    source: string;
    condition: string;
    mitigation: string;
    impact: string;
  }
> = {
  "Gajakesari Yoga": {
    category: "Auspicious Raja / Dhana Yoga",
    source: "Brihat Parashara Hora Shastra (BPHS Ch. 36) & Phaladeepika",
    condition: "Jupiter is in a Kendra (1st, 4th, 7th, or 10th house) from the Moon or Lagna, free from debilitation.",
    mitigation: "If Jupiter or Moon is afflicted by Rahu or Saturn, the full fruits may be realized later in life after age 32.",
    impact: "Bestows sharp intellect, magnetic speech, lasting reputation, leadership qualities, and unwavering protection in difficult times.",
  },
  "Budhaditya Yoga": {
    category: "Nipuna / Intellect Yoga",
    source: "Saravali & Brihat Jataka",
    condition: "Conjunction of the Sun and Mercury in the same sign (ideally beyond 3° to avoid deep combustion).",
    mitigation: "If Mercury is deeply combust within 1°, intellectual prowess manifests more internally through analytical and research skills.",
    impact: "Exceptional analytical prowess, administrative capability, eloquence in speech, and success in commerce, governance, or academia.",
  },
  "Pancha Mahapurusha - Hamsa": {
    category: "Pancha Mahapurusha (Jupiter)",
    source: "BPHS Ch. 75 & Mantreswara's Phaladeepika",
    condition: "Jupiter in exaltation (Cancer) or own sign (Sagittarius/Pisces) placed in a Kendra house (1, 4, 7, 10).",
    mitigation: "Requires strong Ascendant lord to deliver maximum social and spiritual authority.",
    impact: "Eminent wisdom, righteous character, universal respect, spiritual purity, and high academic or advisory status.",
  },
  "Pancha Mahapurusha - Malavya": {
    category: "Pancha Mahapurusha (Venus)",
    source: "BPHS Ch. 75",
    condition: "Venus in exaltation (Pisces) or own sign (Taurus/Libra) in a Kendra house (1, 4, 7, 10).",
    mitigation: "Weakened if aspected by intense malefic Mars/Rahu without benefic relief.",
    impact: "Refined aesthetic taste, luxury, vehicle comforts, charismatic demeanor, artistic mastery, and happy conjugal life.",
  },
  "Pancha Mahapurusha - Ruchaka": {
    category: "Pancha Mahapurusha (Mars)",
    source: "BPHS Ch. 75",
    condition: "Mars in exaltation (Capricorn) or own sign (Aries/Scorpio) in a Kendra house (1, 4, 7, 10).",
    mitigation: "Needs disciplined channel to avoid excessive impulsiveness or impatience.",
    impact: "Tremendous physical vitality, bold courage, military/executive leadership, land ownership, and triumph over competitors.",
  },
  "Pancha Mahapurusha - Bhadra": {
    category: "Pancha Mahapurusha (Mercury)",
    source: "BPHS Ch. 75",
    condition: "Mercury in exaltation (Virgo) or own sign (Gemini) in a Kendra house (1, 4, 7, 10).",
    mitigation: "Strengthened further when aspected by Jupiter or unafflicted by malefic nodes.",
    impact: "Genius-level mathematical and linguistic acumen, commercial mastery, strategic planning, and youthfulness.",
  },
  "Pancha Mahapurusha - Sasa": {
    category: "Pancha Mahapurusha (Saturn)",
    source: "BPHS Ch. 75",
    condition: "Saturn in exaltation (Libra) or own sign (Capricorn/Aquarius) in a Kendra house (1, 4, 7, 10).",
    mitigation: "Results mature with patient perseverance, yielding lasting triumphs in the second half of life.",
    impact: "Unshakable perseverance, mass appeal, mastery over organizations, deep philosophical maturity, and resilience.",
  },
  "Vipareeta Raja Yoga": {
    category: "Special Protective Raja Yoga",
    source: "Uttara Kalamrita (Kalidasa)",
    condition: "Lords of Dusthana houses (6th, 8th, 12th) placed exclusively in 6th, 8th, or 12th houses without Kendra/Trikona connection.",
    mitigation: "Lords should ideally be free from Kendra lords' conjunctions to preserve pure Vipareeta status.",
    impact: "Rise to unexpected triumph and sudden fortune arising out of adversities, competitors' missteps, or crisis resolutions.",
  },
  "Dharma Karmadhipati Yoga": {
    category: "Supreme Raja Yoga",
    source: "BPHS Ch. 34 & Jataka Parijata",
    condition: "Mutual conjunction, aspect, or mutual reception between the 9th lord (Dharma) and 10th lord (Karma).",
    mitigation: "Most powerful when placed in Kendra or Trikona houses.",
    impact: "Harmonious blend of righteousness and career authority, widespread renown, ethical governance, and immense fortune.",
  },
  "Chandra Mangala Yoga": {
    category: "Dhana / Financial Enterprise Yoga",
    source: "Saravali",
    condition: "Conjunction or mutual opposition (1/7 axis) between Moon and Mars.",
    mitigation: "Benefic influence softens emotional temperament while channeling drive toward constructive enterprise.",
    impact: "High commercial enterprise, financial acumen, earnings through independent initiatives, real estate, and trade.",
  },
  "Kala Sarpa Dosha": {
    category: "Karmic Axis Enclosure",
    source: "Traditional Jyotish Shastras",
    condition: "All seven traditional planets hemmed between Rahu and Ketu axis.",
    mitigation: "If any planet is conjunct Rahu/Ketu or beyond the axis (Kala Amrita), or after age 33, the intense focus yields exceptional achievements.",
    impact: "Initial intense struggles and karmic hurdles followed by profound breakthroughs and unconventional success.",
  },
  "Manglik / Kuja Dosha": {
    category: "Martial Energy Alignment",
    source: "Brihat Parashara Hora Shastra",
    condition: "Mars placed in houses 1, 2, 4, 7, 8, or 12 from Lagna, Moon, or Venus.",
    mitigation: "Mars in own sign (Aries/Scorpio), exalted (Capricorn), conjunct Jupiter, or in mutual matching with a partner's Mars neutralizes friction.",
    impact: "High passion, directness, and dynamism in relationships requiring constructive communication and energetic balance.",
  },
};

interface ResolvedYoga {
  yoga: Yoga;
  interp: any | null;
  knowledge: (typeof YOGA_CLASSICAL_KNOWLEDGE)[string] | undefined;
  card: any;
  key: string;
  title: string;
  rule: string;
  result: string;
  summary: string;
  category: string;
  tier: string;
  groupKey: string;
  groupTitle: string;
  isVariant: boolean;
  planets: string[];
  matched: boolean;
  strengthNote: string;
  cancellationNote: string;
}

const TIER_ORDER: Record<string, number> = {
  raja: 0,
  major: 1,
  notable: 2,
  pattern: 3,
  minor: 4,
  affliction: 5,
  variant: 6,
};

const REQUIRED_TIERS = new Set(["raja", "major", "notable"]);

function fallbackGroupKey(key: string): string {
  return String(key || "")
    .replace(/_\d+$/, "")
    .replace(/_variation$/, "");
}

function prettifyYogaKey(key: string): string {
  return String(key || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function resolveYogaItem(
  yoga: Yoga,
  interpretations?: Record<string, any>,
): ResolvedYoga {
  const interp = resolveYogaInterpretation(yoga, interpretations);
  const knowledge = YOGA_CLASSICAL_KNOWLEDGE[yoga.name];
  const card = interp?.card || null;
  const rawKey = String(
    interp?.key || yoga.classical_key || yoga.raw_name || yoga.name || "",
  );
  const result = String(interp?.result || yoga.result || "");
  const summary = String(
    card?.summary_short || result || yoga.description || "",
  );
  const rule = String(interp?.rule || yoga.rule || knowledge?.condition || "");
  const baseKey = fallbackGroupKey(rawKey);
  const fallbackVariant = Boolean(rawKey && baseKey !== rawKey);
  const groupKey = String(interp?.group_key || baseKey);
  const planets: string[] =
    Array.isArray(interp?.planets) && interp.planets.length > 0
      ? interp.planets
      : Array.isArray(yoga.planets)
        ? yoga.planets
        : [];
  return {
    yoga,
    interp,
    knowledge,
    card,
    key: rawKey,
    title: yoga.name || prettifyYogaKey(rawKey),
    rule,
    result,
    summary,
    category: String(
      interp?.category || knowledge?.category || "Classical Yoga",
    ),
    tier: String(interp?.tier || (fallbackVariant ? "variant" : "minor")),
    groupKey,
    groupTitle: String(interp?.group_title || prettifyYogaKey(groupKey)),
    isVariant: Boolean(interp?.is_variant ?? fallbackVariant),
    planets,
    matched: Boolean(interp?.matched_classical_reference || interp?.matched),
    strengthNote: String(interp?.strength_note || ""),
    cancellationNote: String(interp?.cancellation_note || ""),
  };
}

export default function YogaCards({ yogas, interpretations, className }: YogaCardsProps) {
  const [selectedYoga, setSelectedYoga] = useState<Yoga | null>(null);

  if (!yogas || yogas.length === 0) return null;

  const resolvedYogas = yogas.map((yoga) => resolveYogaItem(yoga, interpretations));
  const tierRank = (tier: string) => TIER_ORDER[tier] ?? 99;
  const requiredYogas = resolvedYogas
    .filter((item) => REQUIRED_TIERS.has(item.tier) && !item.isVariant)
    .sort((a, b) => tierRank(a.tier) - tierRank(b.tier));

  // If a chart has no Raja/Mahapurusha/notable match, show the best available
  // non-variant detections rather than an empty "0 Key Yogas" card.
  const nonAfflictionFallback = resolvedYogas
    .filter((item) => !item.isVariant && item.tier !== "affliction")
    .sort((a, b) => tierRank(a.tier) - tierRank(b.tier));
  const nonVariantFallback = resolvedYogas
    .filter((item) => !item.isVariant)
    .sort((a, b) => tierRank(a.tier) - tierRank(b.tier));
  const fallbackPool =
    nonAfflictionFallback.length > 0
      ? nonAfflictionFallback
      : nonVariantFallback.length > 0
        ? nonVariantFallback
        : resolvedYogas.slice().sort((a, b) => tierRank(a.tier) - tierRank(b.tier));
  const usingFallback = requiredYogas.length === 0;
  const displayYogas = usingFallback ? fallbackPool.slice(0, 4) : requiredYogas;

  const selected = selectedYoga ? resolveYogaItem(selectedYoga, interpretations) : null;

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-3 mb-4">
        <span className="text-[10px] font-heading uppercase tracking-widest text-muted-foreground">
          {usingFallback
            ? "Top detected classical combinations for this chart"
            : "Key classical combinations for this chart"}
        </span>
        <span
          className="text-[10px] font-heading uppercase px-2.5 py-1 bg-primary/10 border border-primary/20 text-primary rounded-full whitespace-nowrap"
          title={`${resolvedYogas.length} raw catalogue matches detected; minor and duplicate matches are hidden from this card view.`}
        >
          {usingFallback
            ? `Top ${displayYogas.length} Detected`
            : `${displayYogas.length} Key ${displayYogas.length === 1 ? "Yoga" : "Yogas"}`}
        </span>
      </div>

      {displayYogas.length === 0 ? (
        <div className="p-4 rounded-xl border border-border/30 bg-card/40 text-xs font-serif text-muted-foreground italic">
          No classical yoga combination is highlighted for this chart.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displayYogas.map((item, i) => {
            const isBenefic = item.tier !== "affliction";
            return (
              <motion.div
                key={`${item.key}-${i}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                onClick={() => setSelectedYoga(item.yoga)}
                className={`p-4 rounded-xl border flex flex-col justify-between cursor-pointer transition-all hover:scale-[1.02] hover:shadow-lg select-none group ${
                  isBenefic
                    ? "glass-parchment border-primary/30 hover:border-primary"
                    : "bg-red-950/20 border-red-500/30 hover:border-red-500"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div
                        className={`p-1.5 rounded-lg ${
                          isBenefic ? "bg-primary/10 text-primary" : "bg-red-500/10 text-red-500"
                        }`}
                      >
                        {isBenefic ? (
                          <Star className="w-4 h-4 fill-primary/30" />
                        ) : (
                          <AlertTriangle className="w-4 h-4" />
                        )}
                      </div>
                      <div>
                        <h4
                          className={`text-sm font-heading font-bold ${
                            isBenefic ? "text-primary" : "text-red-400"
                          }`}
                        >
                          {item.title}
                        </h4>
                        <span className="text-[9px] font-heading uppercase tracking-wide text-muted-foreground">
                          {item.category}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all flex-shrink-0" />
                  </div>

                  <p className="text-xs text-muted-foreground mt-2 font-serif leading-relaxed line-clamp-3">
                    {item.summary}
                  </p>
                  {item.planets.length > 0 && (
                    <p className="text-[10px] font-serif text-muted-foreground/80 mt-1">
                      Planets: {item.planets.join(", ")}
                    </p>
                  )}
                </div>

                <div className="mt-3 pt-2 border-t border-border/20 flex items-center justify-between text-[10px] font-serif text-muted-foreground">
                  <span>{item.category}</span>
                  <span className="text-primary font-heading font-semibold group-hover:underline">
                    View Rules →
                  </span>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Explainer modal portaled to body so glass-parchment ancestors cannot trap fixed positioning */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {selected && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.6 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setSelectedYoga(null)}
                  className="fixed inset-0 bg-black/60 backdrop-blur-sm"
                />

                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 10 }}
                  style={{ overflowY: "auto" }}
                  className="relative w-full max-w-lg glass-parchment p-6 rounded-2xl shadow-2xl border border-primary/30 z-10 space-y-5 max-h-[90vh] overscroll-contain scroll-thin select-none"
                >
                  {/* Header */}
                  <div className="flex items-start justify-between border-b border-primary/20 pb-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[10px] font-heading uppercase tracking-widest px-2.5 py-0.5 rounded-full font-bold ${
                            selected.tier !== "affliction"
                              ? "bg-primary/10 text-primary border border-primary/20"
                              : "bg-red-500/10 text-red-400 border border-red-500/20"
                          }`}
                        >
                          {selected.category}
                        </span>
                        <span className="text-[10px] font-serif text-muted-foreground">
                          {selected.matched ? "Parashari Classical Reference" : "Parashari Standard"}
                        </span>
                      </div>
                      <h3 className="text-xl font-heading text-primary font-bold gold-glow">
                        {selected.title}
                      </h3>
                    </div>
                    <button
                      onClick={() => setSelectedYoga(null)}
                      className="p-1.5 rounded-full hover:bg-primary/10 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="p-3.5 bg-primary/5 rounded-xl border border-primary/15 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[10px] font-heading uppercase tracking-wider text-primary font-bold">
                        Natal Chart Manifestation
                      </div>
                      {selected.card?.status_label && (
                        <span className="text-[9px] font-heading uppercase tracking-wide px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary">
                          {selected.card.status_label}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-serif text-foreground/90 leading-relaxed">
                      {selected.summary}
                    </p>
                    {selected.planets.length > 0 && (
                      <div className="text-[10px] font-serif text-muted-foreground pt-1">
                        Participating planets: {selected.planets.join(", ")}
                      </div>
                    )}
                    {Array.isArray(selected.card?.themes) && selected.card.themes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {selected.card.themes.map((theme: string, idx: number) => (
                          <span
                            key={idx}
                            className="text-[9px] font-heading px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary"
                          >
                            {theme}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {Array.isArray(selected.card?.factors) && selected.card.factors.length > 0 && (
                    <details className="p-3 bg-card/60 rounded-xl border border-border/30 text-xs font-serif">
                      <summary className="cursor-pointer text-[10px] font-heading uppercase text-muted-foreground font-bold">
                        Chart factors &amp; classical rule
                      </summary>
                      <div className="grid grid-cols-1 gap-1.5 pt-2">
                        {selected.card.factors.map((factor: any, idx: number) => (
                          <div key={idx}>
                            <span className="text-[9px] font-heading uppercase tracking-wide text-muted-foreground">
                              {factor.label}
                            </span>
                            <p className="text-foreground/85 leading-relaxed">{factor.value}</p>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  <div className="space-y-3 text-xs font-serif">
                    {/* Classical Formation Condition */}
                    <div className="p-3 bg-card/60 rounded-xl border border-border/30 space-y-1">
                      <div className="text-[10px] font-heading uppercase text-muted-foreground font-bold flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-primary" /> Classical Formation Rule
                      </div>
                      <p className="text-foreground/90 leading-relaxed">
                        {selected.rule ||
                          selected.knowledge?.condition ||
                          "Triggered by specific mathematical house relationships and planetary dignities defined in classical Jyotish treatises."}
                      </p>
                      <div className="text-[10px] text-muted-foreground italic pt-1">
                        Source:{" "}
                        {selected.matched
                          ? "Classical yoga reference via shared Rust jyotish-interpret engine"
                          : selected.knowledge?.source || "Classical Parashari rules"}
                      </div>
                    </div>

                    {(selected.strengthNote || selected.cancellationNote) && (
                      <div className="p-3 bg-amber-500/5 rounded-xl border border-amber-500/20 space-y-1">
                        <div className="text-[10px] font-heading uppercase text-amber-700 dark:text-amber-400 font-bold">
                          Chart Strength Check (our analysis)
                        </div>
                        {selected.strengthNote && (
                          <p className="text-foreground/90 leading-relaxed">
                            {selected.strengthNote}
                          </p>
                        )}
                        {selected.cancellationNote && (
                          <p className="text-amber-800 dark:text-amber-300 leading-relaxed">
                            {selected.cancellationNote}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Mitigation & Bhanga Factors */}
                    <div className="p-3 bg-card/60 rounded-xl border border-border/30 space-y-1">
                      <div className="text-[10px] font-heading uppercase text-muted-foreground font-bold flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-secondary" /> Mitigation &amp; Nuance (Bhanga)
                      </div>
                      <p className="text-foreground/90 leading-relaxed">
                        {selected.knowledge?.mitigation ||
                          "Benefic aspects from Jupiter, Moon, or a strong Ascendant lord modify the intensity and channel its outcomes constructively."}
                      </p>
                    </div>

                    {/* Practical Real-World Impact */}
                    <div className="p-3 bg-card/60 rounded-xl border border-border/30 space-y-1">
                      <div className="text-[10px] font-heading uppercase text-muted-foreground font-bold flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-accent" /> Key Significations
                      </div>
                      <p className="text-foreground/90 leading-relaxed">
                        {selected.result ||
                          selected.knowledge?.impact ||
                          "Shapes character, professional drive, financial resilience, and mental fortitude during active dasha cycles."}
                      </p>
                      {selected.card?.caution && (
                        <div className="text-[10px] text-muted-foreground italic pt-1">
                          {selected.card.caution}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={() => setSelectedYoga(null)}
                      className="px-5 py-2 bg-primary text-primary-foreground font-heading text-xs rounded-full hover:shadow-md transition-all cursor-pointer"
                    >
                      Close Explainer
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
