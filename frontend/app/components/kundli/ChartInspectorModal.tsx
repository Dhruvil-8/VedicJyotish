"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Star, Eye, Flame, ArrowRight, BookOpen, Layers } from "lucide-react";
import { computeClientInterpret } from "../../lib/ephemeris/engine";

export interface InspectedItem {
  type: "planet" | "house";
  houseNumber: number;
  houseSign: string;
  planet?: {
    name: string;
    sign: string;
    house: number;
    strength?: string;
    dignity?: string;
    nature?: string;
    nakshatra?: string;
    pada?: number;
    nakshatra_lord?: string;
    full_degree?: number;
    deg_in_sign?: number;
    retrograde?: boolean;
    combust?: boolean;
    navamsa_sign?: string;
  };
  housePlanets?: any[];
  aspects?: string[];
}

interface ChartInspectorModalProps {
  item: InspectedItem | null;
  onClose: () => void;
  interpretations?: any;
  varga?: string;
}

const HOUSE_NAMES: Record<number, { sanskrit: string; meaning: string; category: string }> = {
  1: { sanskrit: "Lagna / Tanu Bhava", meaning: "Self, Physical Body, Vitality, Identity", category: "Kendra / Trikona" },
  2: { sanskrit: "Dhana Bhava", meaning: "Wealth, Family, Speech, Assets, Food", category: "Panaphara / Maraka" },
  3: { sanskrit: "Sahaja / Bhratru Bhava", meaning: "Courage, Siblings, Communication, Short Travel", category: "Apoklima / Upachaya" },
  4: { sanskrit: "Sukha / Matru Bhava", meaning: "Mother, Mind, Comforts, Vehicles, Home", category: "Kendra / Moksha" },
  5: { sanskrit: "Putra / Purvapunya Bhava", meaning: "Children, Intellect, Past Life Merits, Romance", category: "Trikona / Dharma" },
  6: { sanskrit: "Ari / Shatru Bhava", meaning: "Enemies, Health Obstacles, Daily Work, Debts", category: "Apoklima / Dusthana / Upachaya" },
  7: { sanskrit: "Yuvati / Kalatra Bhava", meaning: "Spouse, Marriage, Business Partnerships, Public", category: "Kendra / Maraka" },
  8: { sanskrit: "Randhra / Ayur Bhava", meaning: "Longevity, Transformation, Hidden Knowledge, Crisis", category: "Panaphara / Dusthana" },
  9: { sanskrit: "Dharma / Bhagya Bhava", meaning: "Fortune, Higher Wisdom, Guru, Father, Righteousness", category: "Trikona / Dharma" },
  10: { sanskrit: "Karma Bhava", meaning: "Career, Status, Authority, Social Duty, Fame", category: "Kendra / Upachaya" },
  11: { sanskrit: "Labha / Aya Bhava", meaning: "Gains, Aspirations, Income, Social Network", category: "Panaphara / Upachaya" },
  12: { sanskrit: "Vyaya / Moksha Bhava", meaning: "Expenses, Foreign Lands, Subconscious, Liberation", category: "Apoklima / Dusthana / Moksha" },
};

const PLANET_DRISHTI: Record<string, number[]> = {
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

function formatDegree(deg?: number) {
  if (deg === undefined || deg === null || isNaN(deg)) return "N/A";
  const d = Math.floor(deg);
  const m = Math.floor((deg - d) * 60);
  const s = Math.round(((deg - d) * 60 - m) * 60);
  return `${d}° ${m}' ${s}"`;
}

function SignTraitsGrid({ traits }: { traits: any }) {
  if (!traits) return null;
  const rows: Array<[string, string]> = [
    ["Element", traits.element],
    ["Quality", traits.quality],
    ["Sign Lord", traits.lord],
    ["Guna", traits.guna],
    ["Purushartha", traits.purushartha],
    ["Constitution", traits.constitution],
    ["Body Part", traits.body_part],
    ["Symbol", traits.symbol],
    ["Positive Trait", traits.positive_trait],
    ["Growth Area", traits.growth_area],
  ];
  const visible = rows.filter(([, v]) => v && String(v).trim().length > 0);
  if (visible.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[10px] font-serif border-t border-primary/10 pt-2">
      {visible.map(([label, value]) => (
        <div key={label} className="flex flex-col">
          <span className="uppercase tracking-wide text-[9px] font-heading text-muted-foreground">
            {label}
          </span>
          <span className="text-foreground/90 capitalize">{String(value)}</span>
        </div>
      ))}
    </div>
  );
}

export default function ChartInspectorModal({
  item,
  onClose,
  interpretations,
  varga = "D1",
}: ChartInspectorModalProps) {
  const vargaKey = String(varga || "D1").toUpperCase();
  const [vargaInterp, setVargaInterp] = useState<any>(null);
  const [vargaInterpLoading, setVargaInterpLoading] = useState(false);
  const [vargaInterpFailed, setVargaInterpFailed] = useState(false);

  // For non-D1 vargas, ask the same Rust jyotish-interpret engine for a
  // varga-aware interpretation via the shared `chart/interpret` contract.
  useEffect(() => {
    let cancelled = false;
    setVargaInterp(null);
    setVargaInterpFailed(false);

    if (
      !item ||
      item.type !== "planet" ||
      !item.planet?.name ||
      vargaKey === "D1"
    ) {
      setVargaInterpLoading(false);
      return;
    }

    const planet = item.planet;
    setVargaInterpLoading(true);
    computeClientInterpret({
      planet_placement: {
        planet: planet.name,
        sign: planet.sign,
        house: Number(planet.house || item.houseNumber || 1),
        varga: vargaKey,
        dignity: planet.dignity || planet.strength || undefined,
        retrograde: Boolean(planet.retrograde),
        combust: Boolean(planet.combust),
      },
    })
      .then((res) => {
        if (!cancelled) setVargaInterp(res);
      })
      .catch(() => {
        if (!cancelled) setVargaInterpFailed(true);
      })
      .finally(() => {
        if (!cancelled) setVargaInterpLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item, vargaKey]);

  if (!item) return null;

  const houseInfo = HOUSE_NAMES[item.houseNumber] || {
    sanskrit: `House ${item.houseNumber}`,
    meaning: "Astrological House",
    category: "General",
  };

  const isPlanet = item.type === "planet" && item.planet;
  const p = item.planet;

  const plInterp =
    isPlanet && p?.name
      ? vargaKey === "D1"
        ? interpretations?.planets?.[p.name] || null
        : vargaInterp || null
      : null;

  const vargaHouseMeanings =
    interpretations?.house_meanings?.[vargaKey] ||
    interpretations?.house_meanings?.D1 ||
    null;
  const hMeaning =
    vargaHouseMeanings?.[String(item.houseNumber)] || houseInfo.meaning;
  const vargaPrinciple = interpretations?.varga_principles?.[vargaKey] || null;
  const signTraits =
    plInterp?.sign_traits ||
    interpretations?.sign_properties?.[p?.sign || item.houseSign] ||
    null;
  const houseLord =
    vargaKey === "D1"
      ? interpretations?.house_lords?.[String(item.houseNumber)] || null
      : null;
  const houseCard =
    vargaKey === "D1"
      ? interpretations?.houses?.[String(item.houseNumber)] || null
      : null;

  // Calculate aspects cast by this planet if viewing a D1 planet placement.
  const aspectsCast =
    isPlanet && p?.name && p.house && vargaKey === "D1"
      ? (PLANET_DRISHTI[p.name] || [7]).map((offset) => {
          const targetHouse = ((p.house - 1 + offset) % 12) + 1;
          return { offset, targetHouse };
        })
      : [];

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.6 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          style={{ overflowY: "auto" }}
          className="relative w-full max-w-lg glass-parchment p-6 rounded-2xl shadow-2xl border border-primary/30 z-10 space-y-5 max-h-[90vh] overscroll-contain scroll-thin select-none"
        >
          {/* Header */}
          <div className="flex items-start justify-between border-b border-primary/20 pb-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-heading uppercase tracking-widest px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                  {isPlanet ? "Planetary Placement" : "House Focus"}
                </span>
                <span className="text-[10px] font-heading uppercase tracking-widest px-2 py-0.5 rounded-full bg-secondary/10 text-secondary border border-secondary/20">
                  {vargaKey}
                </span>
                <span className="text-xs font-serif text-muted-foreground">
                  House {item.houseNumber} ({p?.sign || item.houseSign})
                </span>
              </div>
              <h3 className="text-xl font-heading text-primary font-bold mt-1 gold-glow">
                {isPlanet ? p?.name : houseInfo.sanskrit}
              </h3>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-primary/10 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* House Info Badge */}
          <div className="p-3.5 bg-primary/5 rounded-xl border border-primary/15 text-xs space-y-1 font-serif">
            <div className="flex items-center justify-between text-[11px] font-heading text-primary">
              <span>{houseInfo.sanskrit}</span>
              <span className="text-muted-foreground font-normal">{houseInfo.category}</span>
            </div>
            <p className="text-foreground/80 leading-relaxed italic">{hMeaning}</p>
          </div>

          {/* Varga lens */}
          {vargaKey !== "D1" && (vargaPrinciple || vargaHouseMeanings) && (
            <div className="p-3 bg-secondary/5 rounded-xl border border-secondary/20 space-y-1 text-xs font-serif">
              <div className="text-[10px] font-heading uppercase tracking-widest text-secondary font-bold flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" /> {vargaKey} Divisional Lens
              </div>
              {vargaPrinciple && (
                <p className="text-foreground/85 leading-relaxed">{vargaPrinciple}</p>
              )}
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                House {item.houseNumber} in {vargaKey}: {hMeaning}.
              </p>
            </div>
          )}

          {/* Planet Details Section */}
          {isPlanet && p && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                {/* Sign & House */}
                <div className="p-3 bg-card/50 rounded-xl border border-border/30">
                  <div className="text-[10px] font-heading text-muted-foreground uppercase">
                    Sign & House ({vargaKey})
                  </div>
                  <div className="font-heading font-bold text-foreground mt-0.5">{p.sign}</div>
                  <div className="text-[11px] text-muted-foreground font-serif">
                    House {p.house}
                  </div>
                </div>

                {/* Degrees */}
                <div className="p-3 bg-card/50 rounded-xl border border-border/30">
                  <div className="text-[10px] font-heading text-muted-foreground uppercase">
                    Exact Position ({vargaKey})
                  </div>
                  <div className="font-heading font-bold text-primary mt-0.5">
                    {formatDegree(p.deg_in_sign ?? p.full_degree)}
                  </div>
                  <div className="text-[10px] text-muted-foreground font-serif">
                    Varga longitude: {typeof p.full_degree === "number" ? `${p.full_degree.toFixed(2)}°` : "N/A"}
                  </div>
                </div>

                {/* Nakshatra & Pada (D1) */}
                {vargaKey === "D1" && (
                  <div className="p-3 bg-card/50 rounded-xl border border-border/30">
                    <div className="text-[10px] font-heading text-muted-foreground uppercase">
                      Nakshatra & Pada
                    </div>
                    <div className="font-heading font-bold text-foreground mt-0.5">
                      {p.nakshatra || "N/A"}
                    </div>
                    <div className="text-[11px] text-muted-foreground font-serif">
                      Pada {p.pada || 1} {p.nakshatra_lord ? `(${p.nakshatra_lord} Lord)` : ""}
                    </div>
                  </div>
                )}

                {/* Dignity & Navamsa (D1) */}
                {vargaKey === "D1" && (
                  <div className="p-3 bg-card/50 rounded-xl border border-border/30">
                    <div className="text-[10px] font-heading text-muted-foreground uppercase">
                      Dignity & D9
                    </div>
                    <div className="font-heading font-bold text-secondary mt-0.5">
                      {p.dignity || p.strength || "Neutral"}
                    </div>
                    <div className="text-[11px] text-muted-foreground font-serif">
                      D9: {p.navamsa_sign || "N/A"}
                    </div>
                  </div>
                )}

                {/* Varga sign traits summary for non-D1 charts */}
                {vargaKey !== "D1" && (
                  <>
                    <div className="p-3 bg-card/50 rounded-xl border border-border/30">
                      <div className="text-[10px] font-heading text-muted-foreground uppercase">
                        Varga Element & Quality
                      </div>
                      <div className="font-heading font-bold text-foreground mt-0.5">
                        {signTraits?.element || "—"}
                      </div>
                      <div className="text-[11px] text-muted-foreground font-serif">
                        {signTraits?.quality || "—"}
                      </div>
                    </div>
                    <div className="p-3 bg-card/50 rounded-xl border border-border/30">
                      <div className="text-[10px] font-heading text-muted-foreground uppercase">
                        Varga Sign Lord
                      </div>
                      <div className="font-heading font-bold text-secondary mt-0.5">
                        {signTraits?.lord || "—"}
                      </div>
                      <div className="text-[11px] text-muted-foreground font-serif">
                        Guna: {signTraits?.guna || "—"}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Status Badges */}
              {(p.retrograde || p.combust) && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {p.retrograde && (
                    <span className="px-3 py-1 bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 font-heading text-[10px] rounded-full flex items-center gap-1.5 font-bold">
                      <Star className="w-3 h-3" /> Retrograde (Vakri) — Internalized Strong Karma
                    </span>
                  )}
                  {p.combust && (
                    <span className="px-3 py-1 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 font-heading text-[10px] rounded-full flex items-center gap-1.5 font-bold">
                      <Flame className="w-3 h-3" /> Combust (Asta) — Under Solar Rays
                    </span>
                  )}
                </div>
              )}

              {/* Drishti (Aspects Cast) */}
              {aspectsCast.length > 0 && (
                <div className="p-3.5 bg-primary/5 rounded-xl border border-primary/15 space-y-2">
                  <div className="text-[11px] font-heading text-primary font-bold flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5" /> Planetary Aspects (Drishti) Cast
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs font-serif">
                    {aspectsCast.map((asp, i) => (
                      <span
                        key={i}
                        className="px-2.5 py-1 bg-card rounded-lg border border-border/40 text-foreground flex items-center gap-1.5 text-[11px]"
                      >
                        <span>{asp.offset}th Aspect</span>
                        <ArrowRight className="w-3 h-3 text-primary" />
                        <span className="font-heading font-bold text-primary">House {asp.targetHouse}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* House Planets List (when viewing house) */}
          {!isPlanet && (
            <div className="space-y-3">
              <div className="text-xs font-heading text-primary font-bold uppercase tracking-wider">
                Occupying Planets in House {item.houseNumber}
              </div>
              {item.housePlanets && item.housePlanets.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {item.housePlanets.map((hp: any, idx: number) => {
                    const name = typeof hp === "string" ? hp : hp.name;
                    const deg = typeof hp === "object" ? hp.deg_in_sign ?? hp.full_degree : null;
                    const dignity = typeof hp === "object" ? hp.dignity || hp.strength : null;
                    return (
                      <div
                        key={idx}
                        className="p-2.5 bg-card/60 rounded-lg border border-border/30 flex items-center justify-between text-xs font-serif"
                      >
                        <span className="font-heading font-bold text-foreground">{name}</span>
                        <div className="text-right text-[10px] text-muted-foreground">
                          {dignity && <div className="text-secondary font-bold">{dignity}</div>}
                          {deg !== null && deg !== undefined && <div>{formatDegree(deg)}</div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-4 bg-muted/20 rounded-xl text-center text-xs font-serif text-muted-foreground italic">
                  No planets occupying this house (vacant house). The house is primarily governed by its sign lord.
                </div>
              )}
            </div>
          )}

          {/* Interpretation card from the shared Rust jyotish-interpret engine */}
          {(() => {
            const card = plInterp?.card || houseCard?.card || null;
            const reference = plInterp
              ? plInterp.card?.classical_reference || plInterp.classical_house_reference || null
              : null;
            if (!plInterp && !houseCard && !hMeaning && !houseLord) return null;
            const headline =
              plInterp?.headline ||
              houseCard?.headline ||
              houseLord?.headline ||
              `House ${item.houseNumber} (${p?.sign || item.houseSign}) in ${vargaKey}`;
            const summaryText =
              card?.summary_short ||
              plInterp?.summary ||
              houseCard?.card?.summary_short ||
              houseLord?.card?.summary_short ||
              houseLord?.summary ||
              `In ${vargaKey}, House ${item.houseNumber} (${p?.sign || item.houseSign}) governs ${hMeaning}`;
            const themes: string[] = Array.isArray(card?.themes) ? card.themes : [];
            const factors: any[] = Array.isArray(card?.factors) ? card.factors : [];
            const modifiers: string[] = Array.isArray(plInterp?.modifiers)
              ? plInterp.modifiers
              : [];
            const lordCard = houseLord?.card || null;
            return (
              <div className="p-3.5 bg-amber-500/5 rounded-xl border border-amber-500/20 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[11px] font-heading font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>{headline}</span>
                  </div>
                  {card?.status_label && (
                    <span className="text-[9px] font-heading uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 whitespace-nowrap">
                      {card.status_label}
                    </span>
                  )}
                </div>

                {vargaInterpLoading && !plInterp && (
                  <p className="text-xs font-serif text-muted-foreground italic">
                    Computing {vargaKey} interpretation from the Rust Jyotish engine…
                  </p>
                )}

                {vargaKey !== "D1" && vargaInterpFailed && !plInterp && (
                  <p className="text-xs font-serif text-muted-foreground italic">
                    Could not load the on-demand {vargaKey} interpretation. Showing the varga house meaning instead.
                  </p>
                )}

                <p className="text-xs font-serif text-foreground/90 leading-relaxed">
                  {summaryText}
                </p>

                {themes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {themes.map((theme, idx) => (
                      <span
                        key={idx}
                        className="text-[9px] font-heading px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary"
                      >
                        {theme}
                      </span>
                    ))}
                  </div>
                )}

                {(factors.length > 0 || modifiers.length > 0) && (
                  <details className="text-[11px] font-serif text-muted-foreground bg-card/50 rounded-lg border border-border/30 p-2.5">
                    <summary className="cursor-pointer text-primary font-heading text-[10px] uppercase tracking-wide">
                      Chart factors &amp; reasoning
                    </summary>
                    {factors.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 pt-2">
                        {factors.map((factor, idx) => (
                          <div key={idx} className="flex flex-col">
                            <span className="text-[9px] font-heading uppercase tracking-wide text-muted-foreground">
                              {factor.label}
                            </span>
                            <span className="text-foreground/85 leading-snug">{factor.value}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {modifiers.length > 0 && (
                      <ul className="space-y-0.5 pt-2 list-disc pl-4 border-t border-border/20 mt-2">
                        {modifiers.map((m, idx) => (
                          <li key={idx}>{m}</li>
                        ))}
                      </ul>
                    )}
                  </details>
                )}

                {reference && (
                  <details className="text-[11px] font-serif text-muted-foreground bg-card/60 rounded-lg border border-border/30 p-2.5">
                    <summary className="cursor-pointer font-heading text-[10px] uppercase tracking-wide text-muted-foreground">
                      Classical placement reference
                    </summary>
                    <p className="pt-1.5 text-foreground/85 leading-relaxed">{reference}</p>
                  </details>
                )}

                {signTraits && (
                  <details className="text-[11px] font-serif bg-card/50 rounded-lg border border-border/30 p-2.5">
                    <summary className="cursor-pointer font-heading text-[10px] uppercase tracking-wide text-muted-foreground">
                      Sign traits — {p?.sign || item.houseSign}
                    </summary>
                    <div className="pt-2">
                      <SignTraitsGrid traits={signTraits} />
                    </div>
                  </details>
                )}

                {houseLord && (
                  <div className="p-2.5 bg-primary/5 rounded-lg border border-primary/15 space-y-1">
                    <div className="text-[10px] font-heading uppercase tracking-wide text-primary font-bold">
                      House Lord in D1
                    </div>
                    <div className="text-[11px] font-heading font-semibold text-foreground">
                      {houseLord.headline}
                    </div>
                    <p className="text-[11px] font-serif text-foreground/85 leading-relaxed">
                      {lordCard?.summary_short || houseLord.summary}
                    </p>
                    {Array.isArray(lordCard?.themes) && lordCard.themes.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {lordCard.themes.slice(0, 5).map((theme: string, idx: number) => (
                          <span
                            key={idx}
                            className="text-[9px] font-heading px-1.5 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary"
                          >
                            {theme}
                          </span>
                        ))}
                      </div>
                    )}
                    {houseLord.classical_reference && (
                      <details className="text-[10px] font-serif text-muted-foreground">
                        <summary className="cursor-pointer text-primary font-heading">
                          Classical house-lord reference
                        </summary>
                        <p className="pt-1 leading-relaxed">{houseLord.classical_reference}</p>
                      </details>
                    )}
                  </div>
                )}

                {(card?.caution || interpretations?.general_caution) && (
                  <p className="text-[10px] font-serif text-muted-foreground italic leading-relaxed pt-1 border-t border-amber-500/10">
                    {card?.caution || interpretations?.general_caution}
                  </p>
                )}
              </div>
            );
          })()}

          {/* Footer Action */}
          <div className="pt-2 flex justify-end">
            <button
              onClick={onClose}
              className="px-5 py-2 bg-primary text-primary-foreground font-heading text-xs rounded-full hover:shadow-md transition-all cursor-pointer"
            >
              Close Inspector
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body,
  );
}
