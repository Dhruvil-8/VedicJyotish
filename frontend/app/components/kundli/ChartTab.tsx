import React, { useState, useMemo, useEffect } from "react";
import { Star, Moon, Sun, Sparkles, Compass, Clock, Calendar, AlertTriangle, User, Radio, RefreshCw, Layers, FileJson, FileText, Printer, BookOpen } from "lucide-react";
import NorthIndianChart from "../NorthIndianChart";
import SouthIndianChart from "../SouthIndianChart";
import EastIndianChart from "../EastIndianChart";
import PlanetaryTable from "../PlanetaryTable";
import DashaTimeline from "../DashaTimeline";
import YogaCards from "../YogaCards";
import Accordion from "../shared/Accordion";
import ChartInspectorModal, { InspectedItem } from "./ChartInspectorModal";
import { calculateExtraDasha, calculateTajaka, calculateTransits } from "../ui/api";
import { useToast } from "../../hooks/useToast";
import { VARGA_INFO } from "../../lib/constants";
import { downloadChartJson, downloadChartTxt, printChartPdf } from "../../lib/chartExport";
import { COMMON_EXTRA_DASHA_SYSTEMS, DASHA_SYSTEM_GROUPS } from "../../lib/dashaSystems";
import { formatDate, isCurrent } from "../../lib/helpers";

interface ChartTabProps {
  chartData: any;
}

export type ChartStyleType = "north" | "south" | "east";

const EXTRA_DASHAS = [...COMMON_EXTRA_DASHA_SYSTEMS];
const ALL_PLANETS = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu", "Ketu"];
const BAV_PLANETS = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];
const VIMSHOPAKA_SETS: Array<{ key: string; label: string }> = [
  { key: "vimshopaka_shadvarga", label: "Shadvarga" },
  { key: "vimshopaka_saptavarga", label: "Saptavarga" },
  { key: "vimshopaka_dasavarga", label: "Dasavarga" },
  { key: "vimshopaka_shodhasavarga", label: "Shodhasavarga" },
];
const ADDITIONAL_BALA_KEYS: Array<{ key: string; label: string }> = [
  { key: "panchavargeeya_bala", label: "Panchavargeeya" },
  { key: "dwadasavargeeya_bala", label: "Dwadasavargeeya" },
  { key: "harsha_bala", label: "Harsha Bala" },
];
const SIGN_CODES_SHORT: Record<string, string> = {
  Aries: "Ar",
  Taurus: "Ta",
  Gemini: "Ge",
  Cancer: "Cn",
  Leo: "Le",
  Virgo: "Vi",
  Libra: "Li",
  Scorpio: "Sc",
  Sagittarius: "Sg",
  Capricorn: "Cp",
  Aquarius: "Aq",
  Pisces: "Pi",
};
const SPHUTA_LABELS: Record<string, string> = {
  deha: "Deha Sphuta (Body)",
  jeeva: "Jeeva Sphuta (Life)",
  beeja: "Beeja Sphuta (Seed)",
  kshetra: "Kshetra Sphuta (Field)",
  mrityu: "Mrityu Sphuta (Death)",
  tri: "Tri Sphuta",
  chatur: "Chatur Sphuta",
  pancha: "Pancha Sphuta",
  prana: "Prana Sphuta",
  sookshma_tri: "Sookshma Tri Sphuta",
  tithi: "Tithi Sphuta",
  yoga: "Yoga Sphuta",
  rahu_tithi: "Rahu Tithi Sphuta",
  yogi: "Yogi Sphuta",
  avayogi: "Avayogi Sphuta",
};
const UPAGRAHA_ORDER = [
  "Gulika",
  "Maandi",
  "Dhuma",
  "Vyatipaata",
  "Parivesha",
  "Indrachaapa",
  "Upaketu",
];

export default function ChartTab({ chartData }: ChartTabProps) {
  const { showToast } = useToast();
  const [selectedVarga, setSelectedVarga] = useState<string>("D1");
  const [chartStyle, setChartStyle] = useState<ChartStyleType>("north");
  const [inspectedItem, setInspectedItem] = useState<InspectedItem | null>(null);
  const [isTransitActive, setIsTransitActive] = useState(false);
  const [transitData, setTransitData] = useState<Record<string, any[]> | null>(null);
  const [isTransitLoading, setIsTransitLoading] = useState(false);
  const [expandedAccordions, setExpandedAccordions] = useState<Record<string, boolean>>({
    panchanga: true,
    planets: true,
    dasha: false,
  });
  const [extraDashas, setExtraDashas] = useState<Record<string, any>>(
    () => chartData?.additional_dashas || {},
  );
  const [extraDashaSystem, setExtraDashaSystem] = useState<string>("Yogini");
  const [extraDashaLoading, setExtraDashaLoading] = useState(false);
  const [extraDashaError, setExtraDashaError] = useState<string | null>(null);
  const [bavMode, setBavMode] = useState<"raw" | "sodhita">("raw");
  const [tajakaYear, setTajakaYear] = useState<number>(() => new Date().getFullYear());
  const [tajakaData, setTajakaData] = useState<any>(null);
  const [tajakaLoading, setTajakaLoading] = useState(false);
  const [tajakaError, setTajakaError] = useState<string | null>(null);

  useEffect(() => {
    setExtraDashas(chartData?.additional_dashas || {});
    setExtraDashaError(null);
    setTajakaData(null);
    setTajakaError(null);
    const birthYearMatch = String(chartData?.birth_date || "").match(/(\d{4})/);
    const birthYear = birthYearMatch ? Number(birthYearMatch[1]) : new Date().getFullYear();
    setTajakaYear(Math.max(new Date().getFullYear(), birthYear));
    setTransitData(null);
    setIsTransitActive(false);
    setInspectedItem(null);
  }, [chartData]);

  const toggleAccordion = (id: string) => {
    setExpandedAccordions((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const getBirthData = () => {
    const location = chartData?.location || {};
    return {
      date: chartData?.birth_date || "",
      time: chartData?.birth_time || "12:00",
      city: chartData?.city || location.city || "Custom",
      lat: Number(chartData?.latitude ?? location.lat),
      lon: Number(chartData?.longitude ?? location.lon),
      timezone: Number(chartData?.timezone ?? location.tz ?? 5.5),
    };
  };

  const loadExtraDasha = async (system: string) => {
    if (extraDashas[system]?.periods || extraDashaLoading) return;
    setExtraDashaLoading(true);
    setExtraDashaError(null);
    try {
      const res = await calculateExtraDasha(getBirthData(), chartData?.profile, system);
      setExtraDashas((prev) => ({ ...prev, [system]: res }));
    } catch (e: any) {
      setExtraDashaError(e?.message || `Could not compute ${system} dasha.`);
    } finally {
      setExtraDashaLoading(false);
    }
  };

  const handleExtraDashaSelect = (system: string) => {
    setExtraDashaSystem(system);
    if (!extraDashas[system]?.periods) {
      void loadExtraDasha(system);
    }
  };

  const loadTajaka = async (year = tajakaYear) => {
    if (tajakaLoading) return;
    setTajakaLoading(true);
    setTajakaError(null);
    try {
      const res = await calculateTajaka(getBirthData(), chartData?.profile, Number(year));
      setTajakaData(res);
    } catch (e: any) {
      setTajakaError(e?.message || "Could not compute Tajaka annual chart.");
    } finally {
      setTajakaLoading(false);
    }
  };

  useEffect(() => {
    if (
      expandedAccordions.extradasha &&
      !extraDashas[extraDashaSystem]?.periods &&
      !extraDashaLoading &&
      !extraDashaError
    ) {
      void loadExtraDasha(extraDashaSystem);
    }
  }, [
    expandedAccordions.extradasha,
    extraDashaSystem,
    chartData,
    extraDashaLoading,
    extraDashaError,
    extraDashas,
  ]);

  useEffect(() => {
    if (
      expandedAccordions.tajaka &&
      !tajakaData &&
      !tajakaLoading &&
      !tajakaError
    ) {
      void loadTajaka(tajakaYear);
    }
  }, [expandedAccordions.tajaka, chartData]);

  const bhavaBalaScores = useMemo<number[] | null>(() => {
    if (
      Array.isArray(chartData?.bhava_bala) &&
      chartData.bhava_bala.every((v: any) => typeof v === "number")
    ) {
      return chartData.bhava_bala;
    }
    if (Array.isArray(chartData?.strength?.bhava_bala)) {
      return chartData.strength.bhava_bala.map((b: any) =>
        typeof b === "number" ? b : Math.round(Number(b?.total_shashtiamsa ?? b?.rupas ?? 0)),
      );
    }
    return null;
  }, [chartData]);

  // Extract Planetary Strengths (Dig Bala) from house planets
  const digBalaPlanets = useMemo(() => {
    const list: any[] = [];
    if (chartData && chartData.chart_data) {
      Object.values(chartData.chart_data).forEach((house: any) => {
        (house.planets || []).forEach((planet: any) => {
          if (planet.dig_bala_points !== undefined && planet.dig_bala_points !== null) {
            list.push(planet);
          }
        });
      });
      list.sort((a, b) => (b.dig_bala_percentage || 0) - (a.dig_bala_percentage || 0));
    }
    return list;
  }, [chartData]);

  const signsList = useMemo(() => {
    return [
      "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
      "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"
    ];
  }, []);

  const strengthData = chartData?.strength && typeof chartData.strength === "object"
    ? chartData.strength
    : null;
  const vimshopakaAvailable = Boolean(
    strengthData &&
      VIMSHOPAKA_SETS.some(
        (set) => strengthData[set.key] && Object.keys(strengthData[set.key]).length > 0,
      ),
  );
  const additionalBalasAvailable = Boolean(
    strengthData &&
      (ADDITIONAL_BALA_KEYS.some(
        (b) => strengthData[b.key] && Object.keys(strengthData[b.key]).length > 0,
      ) ||
        (Array.isArray(strengthData.bhava_drishti_bala) &&
          strengthData.bhava_drishti_bala.length > 0)),
  );
  const bhavaChalitHouses = useMemo<any[]>(() => {
    const houses = chartData?.bhava_chalit?.houses;
    if (!Array.isArray(houses)) return [];
    return [...houses].sort((a: any, b: any) => Number(a?.house || 0) - Number(b?.house || 0));
  }, [chartData]);
  const longevity = chartData?.longevity || null;

  const ashtakavarga = useMemo(() => {
    const ash = chartData?.ashtakavarga;
    if (!ash) return null;
    const sav: Record<string, number> = {};
    for (const sign of signsList) {
      sav[sign] = Number(ash.sav?.[sign] ?? ash.sav?.[SIGN_CODES_SHORT[sign]] ?? 0);
    }
    const sarva: number[] =
      Array.isArray(ash.sarvashtakavarga) && ash.sarvashtakavarga.length === 12
        ? ash.sarvashtakavarga
        : signsList.map((sign) => sav[sign]);
    const mapGrid = (source: any) => {
      const out: Record<string, Record<string, number>> = {};
      if (!source || typeof source !== "object") return out;
      for (const planet of BAV_PLANETS) {
        const row = source[planet];
        if (!row) continue;
        out[planet] = {};
        for (const sign of signsList) {
          out[planet][sign] = Number(row[sign] ?? row[SIGN_CODES_SHORT[sign]] ?? 0);
        }
      }
      return out;
    };
    const bav = mapGrid(ash.bav);
    const sodhita = mapGrid(ash.sodhita_bav);
    return {
      sav,
      sarva,
      bav,
      sodhita,
      hasSodhita: Object.keys(sodhita).length > 0,
      total: Number(ash.sav_total ?? sarva.reduce((a, b) => a + b, 0)),
      sodhana: ash.sodhana_pindas || {},
    };
  }, [chartData, signsList]);

  const upagrahasList = useMemo(() => {
    const entries = Object.entries<any>(chartData?.upagrahas || {});
    entries.sort((a, b) => {
      const ia = UPAGRAHA_ORDER.indexOf(a[0]);
      const ib = UPAGRAHA_ORDER.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a[0].localeCompare(b[0]);
    });
    return entries;
  }, [chartData]);

  const sphutasList = useMemo(
    () => Object.entries<any>(chartData?.sphutas || {}),
    [chartData],
  );

  const getSignLord = (signIdx: number) => {
    switch (signIdx) {
      case 0: case 7: return "Mars"; // Aries, Scorpio
      case 1: case 6: return "Venus"; // Taurus, Libra
      case 2: case 5: return "Mercury"; // Gemini, Virgo
      case 3: return "Moon"; // Cancer
      case 4: return "Sun"; // Leo
      case 8: case 11: return "Jupiter"; // Sagittarius, Pisces
      case 9: case 10: return "Saturn"; // Capricorn, Aquarius
      default: return "Unknown";
    }
  };

  const handleSelectHouse = (houseNumber: number, signName: string, planets: any[]) => {
    setInspectedItem({
      type: "house",
      houseNumber,
      houseSign: signName,
      housePlanets: planets,
    });
  };

  const handleSelectPlanet = (planet: any, houseNumber: number, signName: string) => {
    const pName = typeof planet === "string" ? planet : planet.name;
    const base =
      typeof planet === "object" && planet
        ? planet
        : { name: pName, sign: signName, house: houseNumber };
    // Only enrich with D1 details when viewing D1; for divisional charts keep the
    // varga placement (sign/house) and let the Rust engine interpret that varga.
    const matched =
      selectedVarga === "D1"
        ? (chartData.planetary_table || []).find((p: any) => p.name === pName)
        : null;
    setInspectedItem({
      type: "planet",
      houseNumber,
      houseSign: signName,
      planet: {
        ...(matched || {}),
        ...base,
        name: pName,
        sign: signName,
        house: houseNumber,
      },
    });
  };

  const handleToggleTransits = async () => {
    if (isTransitActive) {
      setIsTransitActive(false);
      return;
    }

    if (transitData) {
      setIsTransitActive(true);
      return;
    }

    setIsTransitLoading(true);
    try {
      const now = new Date();
      const pad = (n: number) => n.toString().padStart(2, "0");
      const transitDate = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
      const transitTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

      const res = await calculateTransits({
        birth_data: {
          date: chartData.birth_date || "01/01/2000",
          time: chartData.birth_time || "12:00",
          city: chartData.city || "New Delhi",
          lat: chartData.latitude || 28.61,
          lon: chartData.longitude || 77.2,
          timezone: chartData.timezone ?? chartData.location?.tz ?? 5.5,
          profile: chartData.profile,
        },
        transit_date: transitDate,
        transit_time: transitTime,
      });

      if (res && res.transit_planets) {
        const transitsByHouse: Record<string, any[]> = {};
        res.transit_planets.forEach((tp: any) => {
          const houseNum = Number(tp.transit_house_from_lagna ?? tp.house_from_lagna);
          if (!Number.isFinite(houseNum) || houseNum < 1 || houseNum > 12) return;
          const hKey = `house_${houseNum}`;
          if (!transitsByHouse[hKey]) transitsByHouse[hKey] = [];
          transitsByHouse[hKey].push(tp);
        });
        setTransitData(transitsByHouse);
        setIsTransitActive(true);
        showToast("Live celestial transit (Gochara) overlay activated.", "success");
      }
    } catch (e) {
      showToast("Could not load real-time transits. Please try again.", "error");
    } finally {
      setIsTransitLoading(false);
    }
  };

  // Tithi Category Helper
  const tithiMeta = useMemo(() => {
    const tName = chartData.panchanga?.tithi?.name || "";
    const lower = tName.toLowerCase();
    if (lower.includes("pratipada") || lower.includes("shashthi") || lower.includes("ekadashi")) {
      return { category: "Nanda (नन्दा)", nature: "Joy & Prosperity", deity: "Agni / Fire" };
    }
    if (lower.includes("dwitiya") || lower.includes("saptami") || lower.includes("dwadashi")) {
      return { category: "Bhadra (भद्रा)", nature: "Auspicious & Fortunate", deity: "Brahma / Creation" };
    }
    if (lower.includes("tritiya") || lower.includes("ashtami") || lower.includes("trayodashi")) {
      return { category: "Jaya (जया)", nature: "Victory & Success", deity: "Ganesha / Shiva" };
    }
    if (lower.includes("chaturthi") || lower.includes("navami") || lower.includes("chaturdashi")) {
      return { category: "Rikta (रिक्ता)", nature: "Power & Elimination", deity: "Kali / Transformation" };
    }
    if (lower.includes("panchami") || lower.includes("dashami") || lower.includes("purnima") || lower.includes("amavasya")) {
      return { category: "Poorna (पूर्णा)", nature: "Abundance & Fullness", deity: "Moon / Sun / Lakshmi" };
    }
    return { category: "Vedic Tithi", nature: "Lunisolar Vibration", deity: "Graha Lord" };
  }, [chartData]);

  const interpretations = chartData?.interpretations || null;
  const classicalPlanetEntries = ALL_PLANETS.map(
    (name) => [name, interpretations?.planets?.[name]] as const,
  ).filter(([, ip]) => Boolean(ip));
  const classicalHouseLordEntries = Array.from({ length: 12 }, (_, idx) => {
    const house = idx + 1;
    return { house, data: interpretations?.house_lords?.[String(house)] };
  }).filter((entry) => Boolean(entry.data));
  const signPropertyEntries = Object.entries<any>(interpretations?.sign_properties || {});

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Ascendant */}
        <div className="glass-parchment p-4 rounded-xl border-l-4 border-l-primary flex items-center gap-4">
          <div className="p-2 bg-primary/10 rounded-full text-primary">
            <Star className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-muted-foreground font-heading uppercase tracking-tighter">
              Ascendant (लग्न)
            </div>
            <div className="font-heading text-lg font-bold">{chartData.ascendant.sign}</div>
          </div>
        </div>

        {/* Moon Sign */}
        <div className="glass-parchment p-4 rounded-xl border-l-4 border-l-secondary flex items-center gap-4">
          <div className="p-2 bg-secondary/10 rounded-full text-secondary">
            <Moon className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-muted-foreground font-heading uppercase tracking-tighter">
              Moon Sign (राशि)
            </div>
            <div className="font-heading text-lg font-bold">{chartData.moon_intelligence.sign}</div>
          </div>
        </div>

        {/* Nakshatra */}
        <div className="glass-parchment p-4 rounded-xl border-l-4 border-l-accent flex items-center gap-4">
          <div className="p-2 bg-accent/10 rounded-full text-accent">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-muted-foreground font-heading uppercase tracking-tighter">
              Nakshatra (नक्षत्र)
            </div>
            <div className="font-heading text-lg leading-tight font-bold">
              {chartData.moon_intelligence.nakshatra}
            </div>
          </div>
        </div>

        {/* Janma Tithi */}
        <div className="glass-parchment p-4 rounded-xl border-l-4 border-l-amber-500 flex items-center gap-4">
          <div className="p-2 bg-amber-500/10 rounded-full text-amber-600 dark:text-amber-400">
            <Sun className="w-5 h-5" />
          </div>
          <div className="truncate">
            <div className="text-xs text-muted-foreground font-heading uppercase tracking-tighter">
              Janma Tithi (जन्म तिथि)
            </div>
            <div className="font-heading text-base leading-tight font-bold text-foreground truncate">
              {chartData.panchanga?.tithi?.name || "Tithi"}
            </div>
            <div className="text-[10px] text-muted-foreground font-serif truncate">
              {chartData.panchanga?.paksha || ""} Paksha {chartData.panchanga?.masa ? `| ${chartData.panchanga.masa}` : ""}
            </div>
          </div>
        </div>
      </div>

      {/* Chart and Table Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Interactive Divisional Kundli Chart */}
        <div className="glass-parchment p-6 rounded-2xl vedic-border shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h3 className="text-secondary font-heading mb-0.5 gold-glow">Divisional Kundli</h3>
              <p className="text-xs text-muted-foreground font-serif">
                Explore 16 divisional charts mapping distinct life aspects. Click houses or planets to inspect.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleToggleTransits}
                disabled={isTransitLoading}
                className={`px-3 py-1.5 rounded-lg border font-heading text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                  isTransitActive
                    ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-600 dark:text-emerald-400 font-bold shadow-sm"
                    : "bg-card border-border/50 text-muted-foreground hover:text-foreground"
                }`}
                title="Overlay real-time celestial planetary transits (Gochara)"
              >
                {isTransitLoading ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Radio className="w-3.5 h-3.5" />
                )}
                <span>{isTransitActive ? "Transits: ON" : "Transits (Gochara)"}</span>
              </button>

              {/* Chart Style Switcher */}
              <select
                value={chartStyle}
                onChange={(e) => setChartStyle(e.target.value as ChartStyleType)}
                className="bg-card border border-border/50 text-foreground rounded-lg p-2 font-heading text-xs outline-none focus:border-primary cursor-pointer transition-all"
                title="Switch Chart Tradition Style"
              >
                <option value="north">North Indian (Diamond)</option>
                <option value="south">South Indian (Rasi Chakra)</option>
                <option value="east">East Indian (Bengali)</option>
              </select>

              {/* Varga Divisional Selection */}
              <select
                value={selectedVarga}
                onChange={(e) => setSelectedVarga(e.target.value)}
                className="bg-card border border-border/50 text-foreground rounded-lg p-2 font-heading text-xs outline-none focus:border-primary cursor-pointer transition-all"
              >
                {Object.entries(VARGA_INFO).map(([key, info]) => (
                  <option key={key} value={key} className="bg-card font-serif text-xs">
                    {key}: {info.title.split(" (")[0]}
                  </option>
                ))}
              </select>

              {/* Full Calculation Exporters (100% client-side, includes live transits on export day) */}
              <div className="flex items-center gap-1" role="group" aria-label="Export calculations">
                {([
                  { key: "json", label: "JSON", title: "Download complete raw calculations + live transits as JSON", Icon: FileJson },
                  { key: "txt", label: "TXT", title: "Download formatted JHora-style TXT report + live transits", Icon: FileText },
                  { key: "pdf", label: "PDF", title: "Print or save complete calculations + live transits as PDF", Icon: Printer },
                ] as const).map(({ key, label, title, Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={async () => {
                      let live: any = transitData;
                      if (!live) {
                        try {
                          const now = new Date();
                          const pad = (n: number) => n.toString().padStart(2, "0");
                          const res = await calculateTransits({
                            birth_data: {
                              date: chartData.birth_date || "01/01/2000",
                              time: chartData.birth_time || "12:00",
                              city: chartData.city || "New Delhi",
                              lat: chartData.latitude || 28.61,
                              lon: chartData.longitude || 77.2,
                              timezone: chartData.timezone ?? chartData.location?.tz ?? 5.5,
                              profile: chartData.profile,
                            },
                            transit_date: `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`,
                            transit_time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
                          });
                          live = res?.transit_planets || res;
                        } catch {}
                      }
                      if (key === "json") {
                        downloadChartJson(chartData, live);
                        showToast("Downloaded full chart JSON (with live transits).", "success");
                      } else if (key === "txt") {
                        downloadChartTxt(chartData, live);
                        showToast("Downloaded full chart TXT report (with live transits).", "success");
                      } else {
                        printChartPdf(chartData, live);
                      }
                    }}
                    className="px-2 py-1.5 rounded-lg border border-border/50 bg-card hover:bg-primary/10 text-muted-foreground hover:text-foreground font-heading text-[11px] flex items-center gap-1 cursor-pointer transition-all"
                    title={title}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {chartStyle === "north" ? (
            <NorthIndianChart
              chartData={
                selectedVarga === "D1"
                  ? chartData.chart_data
                  : selectedVarga === "D9"
                    ? chartData.navamsa_chart || {}
                    : chartData.divisional_charts?.[selectedVarga] || {}
              }
              ascendantSign={
                selectedVarga === "D1"
                  ? chartData.ascendant.sign
                  : selectedVarga === "D9"
                    ? chartData.navamsa_chart?.house_1?.sign || chartData.ascendant.sign
                    : chartData.divisional_charts?.[selectedVarga]?.house_1?.sign ||
                      chartData.ascendant.sign
              }
              title={VARGA_INFO[selectedVarga]?.title}
              onSelectHouse={handleSelectHouse}
              onSelectPlanet={handleSelectPlanet}
              transitData={transitData}
              isTransitActive={isTransitActive}
            />
          ) : chartStyle === "south" ? (
            <SouthIndianChart
              chartData={
                selectedVarga === "D1"
                  ? chartData.chart_data
                  : selectedVarga === "D9"
                    ? chartData.navamsa_chart || {}
                    : chartData.divisional_charts?.[selectedVarga] || {}
              }
              ascendantSign={
                selectedVarga === "D1"
                  ? chartData.ascendant.sign
                  : selectedVarga === "D9"
                    ? chartData.navamsa_chart?.house_1?.sign || chartData.ascendant.sign
                    : chartData.divisional_charts?.[selectedVarga]?.house_1?.sign ||
                      chartData.ascendant.sign
              }
              title={VARGA_INFO[selectedVarga]?.title}
              onSelectHouse={handleSelectHouse}
              onSelectPlanet={handleSelectPlanet}
              transitData={transitData}
              isTransitActive={isTransitActive}
            />
          ) : (
            <EastIndianChart
              chartData={
                selectedVarga === "D1"
                  ? chartData.chart_data
                  : selectedVarga === "D9"
                    ? chartData.navamsa_chart || {}
                    : chartData.divisional_charts?.[selectedVarga] || {}
              }
              ascendantSign={
                selectedVarga === "D1"
                  ? chartData.ascendant.sign
                  : selectedVarga === "D9"
                    ? chartData.navamsa_chart?.house_1?.sign || chartData.ascendant.sign
                    : chartData.divisional_charts?.[selectedVarga]?.house_1?.sign ||
                      chartData.ascendant.sign
              }
              title={VARGA_INFO[selectedVarga]?.title}
              onSelectHouse={handleSelectHouse}
              onSelectPlanet={handleSelectPlanet}
              transitData={transitData}
              isTransitActive={isTransitActive}
            />
          )}

          <div className="mt-6 text-center px-4 py-3 bg-primary/5 border border-primary/10 rounded-xl">
            <p className="font-serif italic text-xs text-foreground/80 leading-relaxed">
              <span className="font-heading font-semibold text-primary block sm:inline not-italic mr-1">
                {VARGA_INFO[selectedVarga]?.title}:
              </span>{" "}
              {VARGA_INFO[selectedVarga]?.description}
            </p>
          </div>
        </div>

        {/* Planetary Table */}
        <div className="glass-parchment p-6 rounded-2xl shadow-xl overflow-hidden flex flex-col justify-between">
          <div>
            <h3 className="text-secondary font-heading mb-1 gold-glow">Planetary Details</h3>
            <p className="text-xs text-muted-foreground font-serif mb-4">
              Accurate planetary positions, retrogrades, and dignities in your natal chart.
            </p>
            <PlanetaryTable planets={chartData.planetary_table || []} />
          </div>
        </div>
      </div>

      {/* Educational Accordion Section */}
      <div className="mt-8 space-y-4" style={{ overflowAnchor: "none" }}>
        {/* Panchanga */}
        <Accordion
          id="panchanga"
          title="Janma Panchanga Elements (जन्म पञ्चाङ्ग)"
          explanation="The five vital cosmic components representing divine time and lunisolar alignment at birth."
          icon={Clock}
          isOpen={expandedAccordions.panchanga || false}
          onToggle={() => toggleAccordion("panchanga")}
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
              {[
                {
                  label: "Vara (Day of Birth)",
                  val: chartData.panchanga.vara,
                  sub: `Lord: ${chartData.panchanga.vara_lord || "Graha"}`,
                },
                {
                  label: "Janma Tithi (Lunar)",
                  val: chartData.panchanga.tithi.name,
                  pct: chartData.panchanga.tithi.progress,
                  sub: `${tithiMeta.category} | ${tithiMeta.deity}`,
                },
                {
                  label: "Nakshatra",
                  val: chartData.panchanga.nakshatra.name,
                  pct: chartData.panchanga.nakshatra.progress,
                  sub: `Lord: ${chartData.panchanga.nakshatra_lord || "Graha"}`,
                },
                {
                  label: "Yoga (Angle)",
                  val: chartData.panchanga.yoga.name,
                  pct: chartData.panchanga.yoga.progress,
                  sub: `Lord: ${chartData.panchanga.yoga_lord || "Graha"}`,
                },
                {
                  label: "Karana (Half Tithi)",
                  val: chartData.panchanga.karana.name,
                  pct: chartData.panchanga.karana.progress,
                  sub: `Lord: ${chartData.panchanga.karana_lord || "Graha"}`,
                },
              ].map((item, i) => (
                <div
                  key={i}
                  className="bg-card/40 p-4 rounded-xl border border-border/20 flex flex-col justify-between"
                >
                  <div>
                    <div className="text-[9px] text-muted-foreground font-heading uppercase tracking-widest">
                      {item.label}
                    </div>
                    <div className="font-heading text-sm text-primary mt-1 font-bold">{item.val}</div>
                    {item.sub && (
                      <div className="text-[9px] text-muted-foreground font-serif mt-0.5 truncate">
                        {item.sub}
                      </div>
                    )}
                  </div>
                  {item.pct !== undefined ? (
                    <div className="mt-3">
                      <div className="w-full h-1 bg-border/40 rounded-full overflow-hidden">
                        <div className="h-full bg-primary" style={{ width: `${item.pct * 100}%` }} />
                      </div>
                      <div className="text-[8px] text-muted-foreground mt-1 text-right">
                        {Math.round(item.pct * 100)}% elapsed at birth
                      </div>
                    </div>
                  ) : (
                    <div className="text-[8px] text-muted-foreground mt-3 italic">
                      Natal solar alignment
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Birth Cosmic Context (Masa, Samvat, Ritu, Ayana) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-card/30 p-3.5 rounded-xl border border-border/20 text-center text-xs">
              <div>
                <span className="text-[9px] text-muted-foreground font-heading uppercase block">
                  Janma Masa
                </span>
                <span className="font-heading font-bold text-foreground">
                  {chartData.panchanga.masa || "Shravana"} Masa
                </span>
              </div>
              <div>
                <span className="text-[9px] text-muted-foreground font-heading uppercase block">
                  Vikram / Shaka Samvat
                </span>
                <span className="font-heading font-bold text-foreground">
                  VS {chartData.panchanga.vikram_samvat || "--"} | SS {chartData.panchanga.shaka_samvat || "--"}
                </span>
              </div>
              <div>
                <span className="text-[9px] text-muted-foreground font-heading uppercase block">
                  Ritu / Season
                </span>
                <span className="font-heading font-bold text-primary">
                  {chartData.panchanga.ritu || "Varsha"}
                </span>
              </div>
              <div>
                <span className="text-[9px] text-muted-foreground font-heading uppercase block">
                  Ayana
                </span>
                <span className="font-heading font-bold text-foreground">
                  {chartData.panchanga.ayana || "Dakshinayana"}
                </span>
              </div>
            </div>
          </div>
        </Accordion>

        {/* Shadbala / Dig Bala */}
        {chartData.shadbala ? (
          <Accordion
            id="shadbala"
            title="Planetary Strengths (Shadbala)"
            explanation="Six-fold planetary strength (Shadbala) representing each planet's capability to deliver results across life."
            icon={Star}
            isOpen={expandedAccordions.shadbala || false}
            onToggle={() => toggleAccordion("shadbala")}
          >
            {chartData.graha_yuddha && chartData.graha_yuddha.length > 0 && (
              <div className="mb-6 p-4 rounded-xl border border-red-500/30 bg-red-950/20 text-red-100">
                <h4 className="font-heading text-xs font-bold text-red-400 uppercase tracking-widest mb-2 flex items-center gap-2">
                  <AlertTriangle size={14} className="animate-pulse" /> Graha Yuddha (Planetary War)
                  Active
                </h4>
                <div className="space-y-2">
                  {chartData.graha_yuddha.map((war: any, i: number) => (
                    <div key={i} className="text-xs font-serif leading-relaxed">
                      A celestial battle is active between{" "}
                      <span className="font-bold text-foreground">{war.planet_1}</span> and{" "}
                      <span className="font-bold text-foreground">{war.planet_2}</span> (Distance:{" "}
                      <span className="text-primary font-bold">{war.degree_diff}°</span>). The victor
                      is declared as <span className="font-bold text-yellow-400">{war.winner}</span>
                      .
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {Object.entries(chartData.shadbala.planet_balas || {}).map(
                ([name, bala]: [string, any], i: number) => {
                  const pct = Math.min(100, Math.round(bala.strength_ratio * 100));
                  const statusColor = bala.strength_ratio >= 1.0 ? "text-emerald-500" : "text-amber-500";
                  return (
                    <div
                      key={i}
                      className="bg-card/40 p-4 rounded-xl border border-border/20 flex flex-col justify-between hover:border-primary/30 transition-all"
                    >
                      <div>
                        <div className="flex items-center justify-between border-b border-border/10 pb-2 mb-3">
                          <span className="font-heading text-xs font-bold text-foreground">
                            {name}
                          </span>
                          <span className={`text-xs font-heading font-bold ${statusColor}`}>
                            {bala.strength_ratio}x req
                          </span>
                        </div>
                        <div className="text-xs space-y-1.5 font-serif text-muted-foreground">
                          <div className="flex justify-between">
                            <span>Total Rupas:</span>{" "}
                            <span className="text-foreground font-semibold">{bala.total_rupas}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Shashtiamsa:</span>{" "}
                            <span className="text-foreground font-semibold">
                              {bala.total_shashtiamsa}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2 border-t border-border/10 pt-2 text-[9px]">
                            <div className="flex justify-between">
                              <span>Sthana:</span>{" "}
                              <span className="text-foreground font-medium">
                                {Math.round(bala.sthana_bala)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>Dig:</span>{" "}
                              <span className="text-foreground font-medium">
                                {Math.round(bala.dig_bala)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>Kaala:</span>{" "}
                              <span className="text-foreground font-medium">
                                {Math.round(bala.kaala_bala)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>Cheshta:</span>{" "}
                              <span className="text-foreground font-medium">
                                {Math.round(bala.cheshta_bala)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>Naisargika:</span>{" "}
                              <span className="text-foreground font-medium">
                                {Math.round(bala.naisargika_bala)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>Drik:</span>{" "}
                              <span className="text-foreground font-medium">
                                {Math.round(bala.drik_bala)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="mt-4">
                        <div className="w-full h-1.5 bg-border/40 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${
                              bala.strength_ratio >= 1.0 ? "bg-emerald-500" : "bg-amber-500"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[8px] text-muted-foreground mt-1">
                          <span>Ratio</span>
                          <span>{Math.round(bala.strength_ratio * 100)}%</span>
                        </div>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </Accordion>
        ) : (
          digBalaPlanets.length > 0 && (
            <Accordion
              id="digbala"
              title="Planetary Strengths (Dig Bala)"
              explanation="Directional strength coordinates determining a planet's capability to manifest outcomes."
              icon={Star}
              isOpen={expandedAccordions.digbala || false}
              onToggle={() => toggleAccordion("digbala")}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {digBalaPlanets.map((p: any, i: number) => (
                  <div
                    key={i}
                    className="bg-card/40 p-4 rounded-xl border border-border/20 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-heading text-xs font-bold text-foreground">{p.name}</span>
                      <span className="text-xs font-heading text-primary font-bold">
                        {p.dig_bala_points} Pts
                      </span>
                    </div>
                    <div className="mt-3">
                      <div className="w-full h-1.5 bg-border/40 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary"
                          style={{ width: `${p.dig_bala_percentage || 0}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[8px] text-muted-foreground mt-1">
                        <span>Lagna Power</span>
                        <span>{Math.round(p.dig_bala_percentage || 0)}%</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Accordion>
          )
        )}

        {/* Bhava Bala */}
        {bhavaBalaScores && (
          <Accordion
            id="bhavabala"
            title="House Strengths (Bhava Bala)"
            explanation="The computed strength of the 12 houses (Bhavas), determining which domains of life naturally flow with ease."
            icon={Compass}
            isOpen={expandedAccordions.bhavabala || false}
            onToggle={() => toggleAccordion("bhavabala")}
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {bhavaBalaScores.map((score: number, i: number) => {
                const ascSignIdx = signsList.indexOf(chartData.ascendant.sign);
                const houseSignIdx = (ascSignIdx + i) % 12;
                const sign = signsList[houseSignIdx];
                const lord = getSignLord(houseSignIdx);

                const minBala = 250;
                const maxBala = 550;
                const displayPct = Math.min(
                  100,
                  Math.max(10, Math.round(((score - minBala) / (maxBala - minBala)) * 100))
                );

                return (
                  <div
                    key={i}
                    className="bg-card/40 p-4 rounded-xl border border-border/20 flex flex-col justify-between hover:border-primary/30 transition-all text-foreground"
                  >
                    <div>
                      <div className="text-[9px] text-muted-foreground font-heading uppercase tracking-widest">
                        House {i + 1}
                      </div>
                      <div className="font-heading text-sm text-primary font-bold mt-1">
                        {score} Pts
                      </div>
                      <div className="text-[9px] text-muted-foreground font-serif leading-normal mt-1 italic text-center sm:text-left">
                        {sign} • {lord}
                      </div>
                    </div>
                    <div className="mt-3">
                      <div className="w-full h-1 bg-border/40 rounded-full overflow-hidden">
                        <div className="h-full bg-primary" style={{ width: `${displayPct}%` }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Accordion>
        )}

        {/* Ashtakavarga (SAV & BAV) */}
        {ashtakavarga && (
          <Accordion
            id="ashtakavarga"
            title="Ashtakavarga (SAV & BAV)"
            explanation="Sarvashtakavarga (total bindus across 12 signs) and Bhinnashtakavarga (planet-wise bindus) showing transit and house strength potentials."
            icon={Layers}
            isOpen={expandedAccordions.ashtakavarga || false}
            onToggle={() => toggleAccordion("ashtakavarga")}
          >
            <div className="space-y-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h5 className="font-heading text-xs text-secondary tracking-widest uppercase">
                    Sarvashtakavarga (SAV) — 12 Signs
                  </h5>
                  <span className="text-[10px] font-heading text-muted-foreground">
                    Total: <span className="text-primary font-bold">{ashtakavarga.total}</span> bindus
                    (avg {(ashtakavarga.total / 12).toFixed(1)}/sign)
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                  {signsList.map((sign, idx) => {
                    const val = ashtakavarga.sarva[idx] ?? 0;
                    const pct = Math.min(100, Math.round((val / 45) * 100));
                    const tone =
                      val >= 30
                        ? "text-emerald-500 border-emerald-500/30"
                        : val <= 24
                          ? "text-amber-500 border-amber-500/30"
                          : "text-primary border-border/30";
                    return (
                      <div
                        key={sign}
                        className={`bg-card/40 p-3 rounded-xl border ${tone} flex flex-col justify-between`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-heading uppercase tracking-wider text-muted-foreground">
                            {sign}
                          </span>
                          <span className="text-[9px] font-mono text-muted-foreground">
                            {SIGN_CODES_SHORT[sign]}
                          </span>
                        </div>
                        <div className="font-heading text-lg font-bold mt-1">{val}</div>
                        <div className="mt-2 w-full h-1 bg-border/40 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${val >= 30 ? "bg-emerald-500" : val <= 24 ? "bg-amber-500" : "bg-primary"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h5 className="font-heading text-xs text-secondary tracking-widest uppercase">
                    Bhinnashtakavarga (BAV) — Planet × Sign Bindus
                  </h5>
                  {ashtakavarga.hasSodhita && (
                    <div className="flex items-center gap-1 text-[10px] font-heading">
                      <button
                        type="button"
                        onClick={() => setBavMode("raw")}
                        className={`px-2.5 py-1 rounded-full border transition-colors cursor-pointer ${
                          bavMode === "raw"
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-card border-border/40 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Raw BAV
                      </button>
                      <button
                        type="button"
                        onClick={() => setBavMode("sodhita")}
                        className={`px-2.5 py-1 rounded-full border transition-colors cursor-pointer ${
                          bavMode === "sodhita"
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-card border-border/40 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Sodhita BAV
                      </button>
                    </div>
                  )}
                </div>
                <div className="overflow-x-auto scroll-thin">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-muted/50">
                      <tr className="border-b border-border">
                        <th className="px-2 py-2 font-heading text-primary sticky left-0 bg-muted/80">
                          Planet
                        </th>
                        {signsList.map((sign) => (
                          <th
                            key={sign}
                            className="px-2 py-2 font-heading text-primary text-center"
                            title={sign}
                          >
                            {SIGN_CODES_SHORT[sign]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/20">
                      {BAV_PLANETS.filter(
                        (planet) =>
                          (bavMode === "sodhita" && ashtakavarga.hasSodhita
                            ? ashtakavarga.sodhita[planet]
                            : ashtakavarga.bav[planet]),
                      ).map((planet) => {
                        const grid =
                          bavMode === "sodhita" && ashtakavarga.hasSodhita
                            ? ashtakavarga.sodhita[planet]
                            : ashtakavarga.bav[planet];
                        return (
                          <tr key={planet} className="hover:bg-primary/5">
                            <td className="px-2 py-2 font-heading font-bold text-foreground whitespace-nowrap sticky left-0 bg-card/80">
                              {planet}
                            </td>
                            {signsList.map((sign) => {
                              const val = grid?.[sign] ?? 0;
                              return (
                                <td
                                  key={sign}
                                  className={`px-2 py-2 text-center font-mono font-semibold ${
                                    val >= 5
                                      ? "text-emerald-500"
                                      : val <= 1
                                        ? "text-rose-500"
                                        : "text-foreground/80"
                                  }`}
                                >
                                  {val}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {Object.keys(ashtakavarga.sodhana).length > 0 && (
                <div>
                  <h5 className="font-heading text-xs text-secondary tracking-widest uppercase mb-2">
                    Sodhana Pindas
                  </h5>
                  <div className="overflow-x-auto scroll-thin">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-muted/50">
                        <tr className="border-b border-border">
                          <th className="px-2 py-2 font-heading text-primary">Planet</th>
                          <th className="px-2 py-2 font-heading text-primary text-center">Rasi Pinda</th>
                          <th className="px-2 py-2 font-heading text-primary text-center">Graha Pinda</th>
                          <th className="px-2 py-2 font-heading text-primary text-center">Sodhya Pinda</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/20">
                        {BAV_PLANETS.filter((p) => ashtakavarga.sodhana[p]).map((planet) => {
                          const row = ashtakavarga.sodhana[planet];
                          return (
                            <tr key={planet} className="hover:bg-primary/5">
                              <td className="px-2 py-2 font-heading font-bold text-foreground">
                                {planet}
                              </td>
                              <td className="px-2 py-2 text-center font-mono">{row.rasi_pinda}</td>
                              <td className="px-2 py-2 text-center font-mono">{row.graha_pinda}</td>
                              <td className="px-2 py-2 text-center font-mono font-bold text-primary">
                                {row.sodhya_pinda}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </Accordion>
        )}

        {/* Sphutas & Upagrahas */}
        {(upagrahasList.length > 0 || sphutasList.length > 0) && (
          <Accordion
            id="sphutas"
            title="Sphutas & Upagrahas"
            explanation="Sensitive calculation points (Sphutas) and shadow/sub-planetary points (Upagrahas) derived from solar and diurnal motion."
            icon={Layers}
            isOpen={expandedAccordions.sphutas || false}
            onToggle={() => toggleAccordion("sphutas")}
          >
            <div className="space-y-6">
              {upagrahasList.length > 0 && (
                <div>
                  <h5 className="font-heading text-xs text-secondary tracking-widest uppercase mb-2">
                    Upagrahas
                  </h5>
                  <div className="overflow-x-auto scroll-thin">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-muted/50">
                        <tr className="border-b border-border">
                          <th className="px-2 py-2 font-heading text-primary">Upagraha</th>
                          <th className="px-2 py-2 font-heading text-primary">Sign</th>
                          <th className="px-2 py-2 font-heading text-primary">Degree</th>
                          <th className="px-2 py-2 font-heading text-primary">Nakshatra</th>
                          <th className="px-2 py-2 font-heading text-primary text-center">House</th>
                          <th className="px-2 py-2 font-heading text-primary">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/20">
                        {upagrahasList.map(([name, v]: [string, any]) => {
                          const deg = Number(
                            v?.sign_degree ?? ((Number(v?.longitude_deg) || 0) % 30),
                          );
                          return (
                            <tr key={name} className="hover:bg-primary/5">
                              <td className="px-2 py-2 font-heading font-bold text-foreground">
                                {name}
                              </td>
                              <td className="px-2 py-2 font-serif text-muted-foreground">
                                {v?.sign || "—"}
                              </td>
                              <td className="px-2 py-2 font-mono text-foreground">
                                {deg.toFixed(2)}°
                              </td>
                              <td className="px-2 py-2 font-serif text-muted-foreground">
                                {v?.nakshatra
                                  ? `${v.nakshatra}${v.nakshatra_pada ? ` P${v.nakshatra_pada}` : ""}`
                                  : "—"}
                              </td>
                              <td className="px-2 py-2 text-center font-heading font-semibold text-primary">
                                {v?.house != null ? v.house : "—"}
                              </td>
                              <td className="px-2 py-2 font-serif text-[10px] text-muted-foreground">
                                {v?.source || "Rust engine"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {sphutasList.length > 0 && (
                <div>
                  <h5 className="font-heading text-xs text-secondary tracking-widest uppercase mb-2">
                    Sphuta Points
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {sphutasList.map(([name, v]: [string, any]) => {
                      const deg = Number(
                        v?.sign_degree ?? ((Number(v?.longitude_deg) || 0) % 30),
                      );
                      return (
                        <div
                          key={name}
                          className="bg-card/40 p-3 rounded-xl border border-border/20 flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-heading text-xs font-bold text-foreground">
                              {SPHUTA_LABELS[name] || SPHUTA_LABELS[name.toLowerCase()] || name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                            </div>
                            <div className="text-[10px] font-serif text-muted-foreground mt-0.5">
                              {v?.nakshatra
                                ? `${v.nakshatra}${v.nakshatra_pada ? ` P${v.nakshatra_pada}` : ""}`
                                : v?.source
                                  ? `Source: ${v.source}`
                                  : "Engine sphuta"}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-heading text-sm font-bold text-primary">
                              {v?.sign || "—"}
                            </div>
                            <div className="text-[10px] font-mono text-muted-foreground">
                              {deg.toFixed(2)}°
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </Accordion>
        )}

        {/* Vimshottari Dasha */}
        <Accordion
          id="dasha"
          title="Vimshottari Dasha Periods"
          explanation="Planetary period timeline mapping cyclic life progression over a 120-year cycle."
          icon={Calendar}
          isOpen={expandedAccordions.dasha || false}
          onToggle={() => toggleAccordion("dasha")}
        >
          <DashaTimeline timeline={chartData.vimshottari_timeline || []} className="w-full" />
        </Accordion>

        {/* All Dasha Systems */}
        <Accordion
          id="extradasha"
          title="All Dasha Systems (Graha, Rasi & Annual)"
          explanation="Complete set of Rust-engine dasha systems: 26 Graha dashas, 27 Rasi (Jaimini) dashas, 4 Varshaphala annual dashas, and Tribhagi Vimshottari — computed on demand."
          icon={Calendar}
          isOpen={expandedAccordions.extradasha || false}
          onToggle={() => toggleAccordion("extradasha")}
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-heading text-muted-foreground uppercase tracking-widest">
                Common
              </span>
              {EXTRA_DASHAS.map((system) => (
                <button
                  key={system}
                  type="button"
                  onClick={() => handleExtraDashaSelect(system)}
                  className={`px-3 py-1.5 rounded-full text-xs font-heading tracking-wide border transition-all cursor-pointer ${
                    extraDashaSystem === system
                      ? "bg-primary text-primary-foreground border-primary shadow-sm"
                      : "bg-card/60 text-foreground/80 border-border/40 hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  {system}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-center">
              <select
                value={extraDashaSystem}
                onChange={(e) => handleExtraDashaSelect(e.target.value)}
                className="w-full bg-background/80 border border-border/50 rounded-lg p-2.5 font-serif text-sm text-foreground outline-none focus:border-primary cursor-pointer"
                aria-label="Select dasha system"
              >
                {DASHA_SYSTEM_GROUPS.map((group) => (
                  <optgroup key={group.label} label={`${group.label} (${group.systems.length})`}>
                    {group.systems.map((system) => (
                      <option key={system} value={system}>
                        {system}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <span className="text-[10px] font-heading text-muted-foreground uppercase tracking-wider px-1">
                {DASHA_SYSTEM_GROUPS.reduce((sum, g) => sum + g.systems.length, 0)} systems supported
              </span>
            </div>

            {extraDashaLoading && !extraDashas[extraDashaSystem]?.periods ? (
              <div className="flex items-center gap-2 text-xs font-serif text-muted-foreground py-6 justify-center">
                <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                Computing {extraDashaSystem} dasha periods...
              </div>
            ) : extraDashaError && !extraDashas[extraDashaSystem]?.periods ? (
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-amber-500/30 bg-amber-950/10 text-xs font-serif text-amber-200">
                <span>{extraDashaError}</span>
                <button
                  type="button"
                  onClick={() => void loadExtraDasha(extraDashaSystem)}
                  className="px-2.5 py-1 rounded-lg border border-amber-500/40 font-heading text-[10px] uppercase cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : extraDashas[extraDashaSystem]?.periods?.length ? (
              <DashaTimeline
                key={extraDashaSystem}
                timeline={extraDashas[extraDashaSystem].periods}
                title={`${extraDashaSystem} Maha Dasha`}
                className="w-full"
              />
            ) : (
              <div className="text-xs text-muted-foreground font-serif italic py-4">
                Select a dasha system to load its timeline.
              </div>
            )}

            <p className="text-[10px] text-muted-foreground font-serif leading-relaxed">
              Graha dashas display planet or Yogini lords; rasi dashas display full sign names. Annual dasha systems compute the first year&apos;s periods; blank end dates are shown as — instead of today&apos;s date.
            </p>
          </div>
        </Accordion>

        {/* Advanced Strength: Vimshopaka & Additional Balas */}
        {strengthData && (vimshopakaAvailable || additionalBalasAvailable) && (
          <Accordion
            id="vimsopaka"
            title="Advanced Strength (Vimshopaka & Additional Balas)"
            explanation="Varga-weighted Vimshopaka scores plus Panchavargeeya, Dwadasavargeeya, Harsha and Bhava Drishti strength measures."
            icon={Star}
            isOpen={expandedAccordions.vimsopaka || false}
            onToggle={() => toggleAccordion("vimsopaka")}
          >
            <div className="space-y-6">
              {vimshopakaAvailable && (
                <div>
                  <h5 className="font-heading text-xs text-secondary tracking-widest uppercase mb-3">
                    Vimshopaka Bala (varga-weighted scores)
                  </h5>
                  <div className="overflow-x-auto scroll-thin">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-muted/50">
                        <tr className="border-b border-border">
                          <th className="px-2 py-2 font-heading text-primary sticky left-0 bg-muted/80">
                            Planet
                          </th>
                          {VIMSHOPAKA_SETS.map((set) => (
                            <th key={set.key} className="px-2 py-2 font-heading text-primary text-center">
                              {set.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/20">
                        {ALL_PLANETS.filter((planet) =>
                          VIMSHOPAKA_SETS.some((set) => strengthData[set.key]?.[planet]),
                        ).map((planet) => (
                          <tr key={planet} className="hover:bg-primary/5">
                            <td className="px-2 py-2 font-heading font-bold text-foreground sticky left-0 bg-card/80">
                              {planet}
                            </td>
                            {VIMSHOPAKA_SETS.map((set) => {
                              const row = strengthData[set.key]?.[planet];
                              return (
                                <td
                                  key={set.key}
                                  className="px-2 py-2 text-center font-mono text-foreground"
                                  title={
                                    row
                                      ? `${row.amsa_name || ""} ${row.group ? `(${row.group})` : ""}`.trim()
                                      : ""
                                  }
                                >
                                  {row ? Number(row.score ?? 0).toFixed(2) : "—"}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {strengthData.vimshopaka_shodhasavarga_note && (
                    <p className="text-[10px] text-muted-foreground font-serif mt-2 italic">
                      {strengthData.vimshopaka_shodhasavarga_note}
                    </p>
                  )}
                </div>
              )}

              {strengthData &&
                ADDITIONAL_BALA_KEYS.some(
                  (b) => strengthData[b.key] && Object.keys(strengthData[b.key]).length > 0,
                ) && (
                  <div>
                    <h5 className="font-heading text-xs text-secondary tracking-widest uppercase mb-3">
                      Additional Balas
                    </h5>
                    <div className="overflow-x-auto scroll-thin">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-muted/50">
                          <tr className="border-b border-border">
                            <th className="px-2 py-2 font-heading text-primary sticky left-0 bg-muted/80">
                              Planet
                            </th>
                            {ADDITIONAL_BALA_KEYS.filter(
                              (b) => strengthData[b.key] && Object.keys(strengthData[b.key]).length > 0,
                            ).map((b) => (
                              <th key={b.key} className="px-2 py-2 font-heading text-primary text-center">
                                {b.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/20">
                          {ALL_PLANETS.filter((planet) =>
                            ADDITIONAL_BALA_KEYS.some((b) => strengthData[b.key]?.[planet] != null),
                          ).map((planet) => (
                            <tr key={planet} className="hover:bg-primary/5">
                              <td className="px-2 py-2 font-heading font-bold text-foreground sticky left-0 bg-card/80">
                                {planet}
                              </td>
                              {ADDITIONAL_BALA_KEYS.filter(
                                (b) => strengthData[b.key] && Object.keys(strengthData[b.key]).length > 0,
                              ).map((b) => (
                                <td
                                  key={b.key}
                                  className="px-2 py-2 text-center font-mono text-foreground"
                                >
                                  {strengthData[b.key]?.[planet] != null
                                    ? Number(strengthData[b.key][planet]).toFixed(2)
                                    : "—"}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

              {Array.isArray(strengthData?.bhava_drishti_bala) &&
                strengthData.bhava_drishti_bala.length > 0 && (
                  <div>
                    <h5 className="font-heading text-xs text-secondary tracking-widest uppercase mb-3">
                      Bhava Drishti Bala (House Aspect Strength)
                    </h5>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                      {strengthData.bhava_drishti_bala.map((row: any, i: number) => (
                        <div
                          key={i}
                          className="bg-card/40 p-3 rounded-xl border border-border/20 text-center"
                        >
                          <div className="text-[9px] font-heading uppercase tracking-widest text-muted-foreground">
                            House {row.house ?? i + 1}
                          </div>
                          <div className="font-heading text-base font-bold text-primary mt-1">
                            {Number(row.value ?? 0).toFixed(2)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          </Accordion>
        )}

        {/* Bhava Chalit (Bhava Madhya Spans) */}
        {bhavaChalitHouses.length > 0 && (
          <Accordion
            id="bhavachalit"
            title="Bhava Chalit (Bhava Madhya Spans)"
            explanation="KN Rao bhava-madhya spans showing the exact begin, midpoint and end longitudes for each house and its occupants."
            icon={Compass}
            isOpen={expandedAccordions.bhavachalit || false}
            onToggle={() => toggleAccordion("bhavachalit")}
          >
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-muted/50">
                  <tr className="border-b border-border">
                    <th className="px-2 py-2 font-heading text-primary">House</th>
                    <th className="px-2 py-2 font-heading text-primary">Begin</th>
                    <th className="px-2 py-2 font-heading text-primary">Madhya</th>
                    <th className="px-2 py-2 font-heading text-primary">End</th>
                    <th className="px-2 py-2 font-heading text-primary">Planets</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/20">
                  {bhavaChalitHouses.map((h: any) => {
                    const fmtPoint = (p: any) =>
                      p?.sign ? `${p.sign} ${Number(p.sign_degree ?? 0).toFixed(2)}°` : "—";
                    return (
                      <tr key={h.house} className="hover:bg-primary/5">
                        <td className="px-2 py-2 font-heading font-bold text-foreground">
                          House {h.house}
                        </td>
                        <td className="px-2 py-2 font-serif text-muted-foreground">{fmtPoint(h.begin)}</td>
                        <td className="px-2 py-2 font-serif text-foreground">{fmtPoint(h.madhya)}</td>
                        <td className="px-2 py-2 font-serif text-muted-foreground">{fmtPoint(h.end)}</td>
                        <td className="px-2 py-2 font-heading font-semibold text-primary">
                          {Array.isArray(h.planets) && h.planets.length > 0
                            ? h.planets.join(", ")
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Accordion>
        )}

        {/* Longevity Classification (Ayurdaya) */}
        {longevity && (
          <Accordion
            id="longevity"
            title="Longevity Classification (Ayurdaya)"
            explanation="Classical Ayurdaya classification checks from the Rust jyotish engine, provided as calculation data only."
            icon={Clock}
            isOpen={expandedAccordions.longevity || false}
            onToggle={() => toggleAccordion("longevity")}
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-card/40 p-4 rounded-xl border border-primary/25">
                  <div className="text-[9px] font-heading uppercase tracking-widest text-muted-foreground">
                    Classification
                  </div>
                  <div className="font-heading text-xl font-bold text-primary mt-1">
                    {longevity.life_span_classification?.name || "—"}
                  </div>
                  <div className="text-[10px] font-mono text-muted-foreground">
                    Code {longevity.life_span_classification?.code ?? "—"}
                  </div>
                </div>
                <div className="bg-card/40 p-4 rounded-xl border border-border/20">
                  <div className="text-[9px] font-heading uppercase tracking-widest text-muted-foreground">
                    Mode
                  </div>
                  <div className="font-heading text-sm font-bold text-foreground mt-1">
                    {longevity.mode || "Intended"}
                  </div>
                </div>
                <div className="bg-card/40 p-4 rounded-xl border border-border/20">
                  <div className="text-[9px] font-heading uppercase tracking-widest text-muted-foreground">
                    Checks Matched
                  </div>
                  <div className="text-xs font-serif text-foreground mt-1 space-y-0.5">
                    {[
                      ["Balarishta", longevity.baladrishta_checks],
                      ["Alpayu", longevity.alpayu_checks],
                      ["Madhyayu", longevity.madhyayu_checks],
                    ]
                      .filter(([, arr]) => Array.isArray(arr))
                      .map(([label, arr]: any) => (
                        <div key={label}>
                          {label}: {arr.filter(Boolean).length} / {arr.length}
                        </div>
                      ))}
                  </div>
                </div>
              </div>
              {longevity.note && (
                <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-950/10 text-[11px] font-serif text-amber-200/90 leading-relaxed">
                  {longevity.note}
                </div>
              )}
            </div>
          </Accordion>
        )}

        {/* Tajaka Annual Chart (Varshaphala) */}
        <Accordion
          id="tajaka"
          title="Tajaka Annual Chart (Varshaphala)"
          explanation="Annual solar-return chart with annual Lagna, Muntha, Varsha Pravesh, Sahams and Tajaka yogas."
          icon={Calendar}
          isOpen={expandedAccordions.tajaka || false}
          onToggle={() => toggleAccordion("tajaka")}
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[10px] font-heading text-muted-foreground uppercase mb-1">
                  Target Year
                </label>
                <input
                  type="number"
                  value={tajakaYear}
                  onChange={(e) => setTajakaYear(Number(e.target.value) || new Date().getFullYear())}
                  min={1900}
                  max={2200}
                  className="w-32 bg-background/80 border border-border/50 rounded-lg p-2 font-serif text-sm text-foreground outline-none focus:border-primary"
                />
              </div>
              <button
                type="button"
                onClick={() => void loadTajaka(tajakaYear)}
                disabled={tajakaLoading}
                className="px-4 py-2 rounded-lg bg-primary text-primary-foreground font-heading text-xs tracking-wider uppercase hover:opacity-90 transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
              >
                {tajakaLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                Compute Tajaka
              </button>
              <span className="text-[10px] text-muted-foreground font-serif">
                Varshaphala chart cast for the solar return in the target year.
              </span>
            </div>

            {tajakaLoading && !tajakaData ? (
              <div className="flex items-center gap-2 text-xs font-serif text-muted-foreground py-6 justify-center">
                <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                Computing Tajaka annual chart...
              </div>
            ) : tajakaError ? (
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-amber-500/30 bg-amber-950/10 text-xs font-serif text-amber-200">
                <span>{tajakaError}</span>
                <button
                  type="button"
                  onClick={() => void loadTajaka(tajakaYear)}
                  className="px-2.5 py-1 rounded-lg border border-amber-500/40 font-heading text-[10px] uppercase cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : tajakaData ? (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-card/40 p-4 rounded-xl border border-primary/25">
                    <div className="text-[9px] font-heading uppercase tracking-widest text-muted-foreground">
                      Annual Lagna ({tajakaData.target_year || tajakaYear})
                    </div>
                    <div className="font-heading text-lg font-bold text-primary mt-1">
                      {tajakaData.annual_lagna?.sign || "—"}{" "}
                      <span className="text-xs font-mono text-muted-foreground">
                        {Number(tajakaData.annual_lagna?.sign_degree ?? 0).toFixed(2)}°
                      </span>
                    </div>
                  </div>
                  <div className="bg-card/40 p-4 rounded-xl border border-border/20">
                    <div className="text-[9px] font-heading uppercase tracking-widest text-muted-foreground">
                      Varsha Pravesh (Solar Return)
                    </div>
                    <div className="font-heading text-sm font-bold text-foreground mt-1">
                      {Array.isArray(tajakaData.varsha_pravesh_local) &&
                      Array.isArray(tajakaData.varsha_pravesh_local[0])
                        ? `${String(tajakaData.varsha_pravesh_local[0][2]).padStart(2, "0")}/${String(tajakaData.varsha_pravesh_local[0][1]).padStart(2, "0")}/${tajakaData.varsha_pravesh_local[0][0]} ${tajakaData.varsha_pravesh_local[1] || ""}`
                        : "—"}
                    </div>
                  </div>
                  <div className="bg-card/40 p-4 rounded-xl border border-border/20">
                    <div className="text-[9px] font-heading uppercase tracking-widest text-muted-foreground">
                      Muntha
                    </div>
                    <div className="font-heading text-lg font-bold text-secondary mt-1">
                      {tajakaData.muntha?.sign || "—"}
                    </div>
                  </div>
                </div>

                {Array.isArray(tajakaData.planets) && tajakaData.planets.length > 0 && (
                  <div>
                    <h5 className="font-heading text-xs text-secondary tracking-widest uppercase mb-2">
                      Annual Planetary Positions
                    </h5>
                    <div className="overflow-x-auto scroll-thin">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-muted/50">
                          <tr className="border-b border-border">
                            <th className="px-2 py-2 font-heading text-primary">Planet</th>
                            <th className="px-2 py-2 font-heading text-primary">Sign</th>
                            <th className="px-2 py-2 font-heading text-primary">Degree</th>
                            <th className="px-2 py-2 font-heading text-primary text-center">
                              House from Annual Lagna
                            </th>
                            <th className="px-2 py-2 font-heading text-primary text-center">Retro</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/20">
                          {tajakaData.planets.map((p: any, i: number) => (
                            <tr key={i} className="hover:bg-primary/5">
                              <td className="px-2 py-2 font-heading font-bold text-foreground">
                                {p.name}
                              </td>
                              <td className="px-2 py-2 font-serif text-foreground">{p.sign}</td>
                              <td className="px-2 py-2 font-mono text-muted-foreground">
                                {Number(p.sign_degree ?? 0).toFixed(2)}°
                              </td>
                              <td className="px-2 py-2 text-center font-heading font-semibold text-primary">
                                {p.house_from_annual_lagna ?? "—"}
                              </td>
                              <td className="px-2 py-2 text-center text-amber-500">
                                {p.retrograde ? "R" : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {tajakaData.sahams && typeof tajakaData.sahams === "object" && (
                  <div>
                    <h5 className="font-heading text-xs text-secondary tracking-widest uppercase mb-2">
                      Sahams
                    </h5>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                      {Object.entries<any>(tajakaData.sahams)
                        .sort((a, b) => a[0].localeCompare(b[0]))
                        .map(([name, s]) => (
                          <div
                            key={name}
                            className="bg-card/40 px-3 py-2 rounded-lg border border-border/20 flex items-center justify-between gap-2"
                          >
                            <span className="text-[10px] font-heading uppercase tracking-wider text-muted-foreground truncate">
                              {name.replace(/_/g, " ")}
                            </span>
                            <span className="text-[10px] font-mono text-primary whitespace-nowrap">
                              {s?.sign || "—"} {Number(s?.sign_degree ?? 0).toFixed(1)}°
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {tajakaData.yogas_detected &&
                  typeof tajakaData.yogas_detected === "object" &&
                  Object.keys(tajakaData.yogas_detected).length > 0 && (
                    <div>
                      <h5 className="font-heading text-xs text-secondary tracking-widest uppercase mb-2">
                        Tajaka Yogas
                      </h5>
                      <div className="space-y-1.5">
                        {Object.entries<any>(tajakaData.yogas_detected).map(([key, values]) => (
                          <div
                            key={key}
                            className="text-xs font-serif bg-card/40 px-3 py-2 rounded-lg border border-border/20"
                          >
                            <span className="font-heading font-bold text-foreground">
                              {key.replace(/_/g, " ")}:
                            </span>{" "}
                            <span className="text-muted-foreground">
                              {Array.isArray(values)
                                ? values
                                    .map((v: any) =>
                                      typeof v === "string" ? v : JSON.stringify(v),
                                    )
                                    .join(", ")
                                : JSON.stringify(values)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            ) : (
              <div className="text-xs text-muted-foreground font-serif italic py-4">
                Open this section to compute the Tajaka annual chart for {tajakaYear}.
              </div>
            )}
          </div>
        </Accordion>

        {/* Chara Dasha */}
        {chartData.chara_dasha && (
          <Accordion
            id="charadasha"
            title="Jaimini Chara Dasha"
            explanation="Sign-based cyclic timeline mapping spiritual and material periods of experiences."
            icon={Compass}
            isOpen={expandedAccordions.charadasha || false}
            onToggle={() => toggleAccordion("charadasha")}
          >
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full text-left border-collapse">
                <thead className="bg-muted/50">
                  <tr className="border-b border-border">
                    <th className="px-3 py-3 font-heading text-primary text-xs tracking-wider">
                      Sign
                    </th>
                    <th className="px-3 py-3 font-heading text-primary text-xs tracking-wider text-center">
                      Duration (Years)
                    </th>
                    <th className="px-3 py-3 font-heading text-primary text-xs tracking-wider">
                      Start Date
                    </th>
                    <th className="px-3 py-3 font-heading text-primary text-xs tracking-wider">
                      End Date
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {(chartData.chara_dasha.periods || []).map((period: any, i: number) => {
                    const startDate = period.start_date ?? period.start ?? "";
                    const endDate = period.end_date ?? period.end ?? "";
                    const current = isCurrent(startDate, endDate);
                    return (
                      <tr
                        key={i}
                        className={`hover:bg-primary/5 transition-colors ${
                          current ? "bg-primary/5 font-bold" : ""
                        }`}
                      >
                        <td className="px-3 py-3 font-heading font-bold text-foreground flex items-center gap-2">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              current ? "bg-primary animate-pulse" : "bg-transparent"
                            }`}
                          />
                          {period.sign}
                        </td>
                        <td className="px-3 py-3 text-center font-serif text-foreground">
                          {period.duration_years != null ? period.duration_years : "—"}
                        </td>
                        <td className="px-3 py-3 font-serif text-muted-foreground text-xs">
                          {formatDate(startDate)}
                        </td>
                        <td className="px-3 py-3 font-serif text-muted-foreground text-xs flex items-center justify-between">
                          {endDate ? formatDate(endDate) : "—"}
                          {current && (
                            <span className="text-[8px] font-heading text-primary px-1.5 py-0.5 bg-primary/10 rounded-full border border-primary/20">
                              NOW
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Accordion>
        )}

        {/* Yogas */}
        <Accordion
          id="yogas"
          title="Auspicious Yogas"
          explanation="Vedic planetary configurations forming special fortunes and life paths."
          icon={Sparkles}
          isOpen={expandedAccordions.yogas || false}
          onToggle={() => toggleAccordion("yogas")}
        >
          <YogaCards yogas={chartData.yogas || []} interpretations={interpretations?.yogas} />
        </Accordion>

        {/* Doshas */}
        {chartData.doshas && (
          <Accordion
            id="doshas"
            title="Vedic Doshas"
            explanation="Cosmic faults and planetary afflictions affecting emotional and relational harmony."
            icon={AlertTriangle}
            isOpen={expandedAccordions.doshas || false}
            onToggle={() => toggleAccordion("doshas")}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {[
                {
                  name: "Kala Sarpa",
                  interpKey: "kala_sarpa",
                  val: chartData.doshas.kala_sarpa?.has_dosha,
                  desc: "Formed when all planets are hemmed between Rahu and Ketu, creating karmic lessons.",
                },
                {
                  name: "Manglik (Lagna)",
                  interpKey: "manglik",
                  val: chartData.doshas.manglik_lagna?.has_dosha,
                  exceptions: chartData.doshas.manglik_lagna?.has_exceptions,
                  desc: "Mars placement in houses 1, 4, 7, 8, or 12 of the birth chart, indicating martial passion.",
                },
                {
                  name: "Manglik (Moon)",
                  interpKey: "manglik",
                  val: chartData.doshas.manglik_moon?.has_dosha,
                  exceptions: chartData.doshas.manglik_moon?.has_exceptions,
                  desc: "Mars placement relative to Moon sign, affecting emotional relationship harmony.",
                },
                {
                  name: "Manglik (Venus)",
                  interpKey: "manglik",
                  val: chartData.doshas.manglik_venus?.has_dosha,
                  exceptions: chartData.doshas.manglik_venus?.has_exceptions,
                  desc: "Mars placement relative to Venus, affecting love compatibility and passion.",
                },
                {
                  name: "Pitru Dosha",
                  interpKey: "pitru_dosha",
                  val: chartData.doshas.pitru?.has_dosha,
                  desc: "Classical lineage-karma indicators involving the 9th house, Sun/Moon and Rahu–Ketu.",
                },
                {
                  name: "Guru Chandala",
                  interpKey: "guru_chandala",
                  val: chartData.doshas.guru_chandala?.has_dosha,
                  mitigated: chartData.doshas.guru_chandala?.jupiter_stronger,
                  desc: "Jupiter conjoined with Rahu or Ketu, testing moral wisdom and spiritual beliefs.",
                },
                {
                  name: "Ganda Moola",
                  interpKey: "ganda_moola",
                  val: chartData.doshas.ganda_moola?.has_dosha,
                  desc: "Moon at birth in one of the six Gandamoola nakshatras — Ashwini, Ashlesha, Magha, Jyeshtha, Mula, or Revati.",
                },
                {
                  name: "Kalathra Dosha",
                  interpKey: "kalathra",
                  val: chartData.doshas.kalathra_lagna || chartData.doshas.kalathra_moon,
                  desc: "Afflictions on the 7th house or lord, affecting relationships and partnership success.",
                },
                {
                  name: "Ghata Dosha",
                  interpKey: "ghata",
                  val: chartData.doshas.ghata,
                  desc: "Mars–Saturn conjunction combining drive with discipline; friction must be channelled constructively.",
                },
                {
                  name: "Shrapit Dosha",
                  interpKey: "shrapit",
                  val: chartData.doshas.shrapit,
                  desc: "Saturn and Rahu conjunction, representing deep karmic obstacles requiring patience.",
                },
              ].map((d, i) => (
                <div
                  key={i}
                  className={`p-4 rounded-xl border flex flex-col justify-between transition-all ${
                    d.val ? (d.mitigated ? "bg-amber-950/20 border-amber-500/30 text-amber-100" : "bg-red-950/20 border-red-500/30 text-red-100") : (d.exceptions ? "bg-amber-950/20 border-amber-500/30 text-amber-100" : "bg-card/40 border-border/20 text-foreground")
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-heading text-xs font-bold">{d.name}</span>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-1 rounded-full border shadow-sm ${
                          d.val
                            ? (d.mitigated ? "bg-amber-900/60 border-amber-500/80 text-amber-300" : "bg-red-900/60 border-red-500/80 text-red-300")
                            : (d.exceptions ? "bg-amber-900/60 border-amber-500/80 text-amber-300" : "bg-emerald-950/40 border-emerald-500/40 text-emerald-400")
                        }`}
                      >
                        {d.val ? (d.mitigated ? "MITIGATED" : "ACTIVE") : (d.exceptions ? "CANCELLED" : "NO DOSHA")}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground font-serif leading-relaxed mt-2">
                      {interpretations?.doshas?.[d.interpKey] || d.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Accordion>
        )}

        {/* Classical Interpretations from the shared Rust jyotish-interpret engine */}
        {interpretations && (
          <Accordion
            id="classical-interpretations"
            title="Classical Interpretations (Rust Jyotish Engine)"
            explanation="Chart-specific planet-in-house, house-lord, Janma Rasi and sign-trait references composed by the shared Rust engine (same layer used by API, Android, desktop and web)."
            icon={BookOpen}
            isOpen={expandedAccordions.classical || false}
            onToggle={() => toggleAccordion("classical")}
          >
            <div className="space-y-6">
              {interpretations.moon_sign?.sections?.length > 0 && (
                <div className="p-4 rounded-xl border border-primary/20 bg-primary/5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-heading text-sm text-primary font-bold gold-glow">
                      Janma Rasi — Moon in {interpretations.moon_sign.sign}
                    </h4>
                    <span className="text-[10px] font-heading uppercase tracking-widest px-2.5 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary">
                      Classical Moon-sign tendencies
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {interpretations.moon_sign.sections.map((sec: any, idx: number) => (
                      <div
                        key={idx}
                        className="p-3 bg-card/50 rounded-lg border border-border/30 space-y-1"
                      >
                        <div className="text-[10px] font-heading uppercase tracking-wide text-secondary font-bold">
                          {sec.heading}
                        </div>
                        <p className="text-xs font-serif text-foreground/85 leading-relaxed">
                          {sec.text}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {classicalPlanetEntries.length > 0 && (
                <div className="space-y-3">
                  <div>
                    <h4 className="font-heading text-sm text-primary font-bold">
                      Planet-in-House Interpretations (D1)
                    </h4>
                    <p className="text-[11px] text-muted-foreground font-serif italic">
                      Dynamically composed from each planet's actual sign, house, dignity, strength, nakshatra and house-lord placement.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {classicalPlanetEntries.map(([name, ip]: any) => (
                      <div
                        key={name}
                        className="p-4 bg-card/50 rounded-xl border border-border/30 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-heading text-sm font-bold text-foreground">
                            {ip.headline || name}
                          </span>
                          <span className="text-[10px] font-heading px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary">
                            {ip.house_category || "Bhava"}
                          </span>
                        </div>
                        <p className="text-xs font-serif text-foreground/85 leading-relaxed">
                          {ip.summary}
                        </p>
                        {Array.isArray(ip.modifiers) && ip.modifiers.length > 0 && (
                          <ul className="text-[11px] font-serif text-muted-foreground space-y-0.5 list-disc pl-4">
                            {ip.modifiers.map((m: string, mIdx: number) => (
                              <li key={mIdx}>{m}</li>
                            ))}
                          </ul>
                        )}
                        {ip.sign_traits && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {[
                              ip.sign_traits.element,
                              ip.sign_traits.quality,
                              ip.sign_traits.lord ? `Lord: ${ip.sign_traits.lord}` : "",
                              ip.sign_traits.guna,
                              ip.sign_traits.purushartha,
                            ]
                              .filter(Boolean)
                              .map((tag: string, tIdx: number) => (
                                <span
                                  key={tIdx}
                                  className="text-[9px] font-heading px-2 py-0.5 rounded-full bg-secondary/10 border border-secondary/20 text-secondary"
                                >
                                  {tag}
                                </span>
                              ))}
                            {ip.sign_traits.positive_trait && (
                              <span className="text-[10px] font-serif text-foreground/75 basis-full pt-0.5">
                                <strong>Positive:</strong> {ip.sign_traits.positive_trait}
                                {ip.sign_traits.growth_area
                                  ? ` · Growth: ${ip.sign_traits.growth_area}`
                                  : ""}
                              </span>
                            )}
                          </div>
                        )}
                        {ip.classical_house_reference && (
                          <details className="text-[11px] font-serif text-muted-foreground pt-1 border-t border-border/20">
                            <summary className="cursor-pointer font-heading text-primary text-[10px] uppercase tracking-wide">
                              View classical placement reference
                            </summary>
                            <p className="pt-1 leading-relaxed">{ip.classical_house_reference}</p>
                          </details>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {classicalHouseLordEntries.length > 0 && (
                <div className="space-y-3">
                  <div>
                    <h4 className="font-heading text-sm text-primary font-bold">
                      House Lords &amp; Their Placements (D1)
                    </h4>
                    <p className="text-[11px] text-muted-foreground font-serif italic">
                      How each bhava's matters are routed through its sign lord's actual sign, house, dignity and strength.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {classicalHouseLordEntries.map(({ house, data }: any) => (
                      <div
                        key={house}
                        className="p-4 bg-card/50 rounded-xl border border-border/30 space-y-1.5"
                      >
                        <div className="font-heading text-xs font-bold text-foreground">
                          {data.headline || `House ${house}`}
                        </div>
                        <p className="text-xs font-serif text-foreground/85 leading-relaxed">
                          {data.summary}
                        </p>
                        {Array.isArray(data.modifiers) && data.modifiers.length > 0 && (
                          <ul className="text-[11px] font-serif text-muted-foreground space-y-0.5 list-disc pl-4">
                            {data.modifiers.map((m: string, mIdx: number) => (
                              <li key={mIdx}>{m}</li>
                            ))}
                          </ul>
                        )}
                        {data.classical_reference && (
                          <details className="text-[11px] font-serif text-muted-foreground pt-1 border-t border-border/20">
                            <summary className="cursor-pointer font-heading text-primary text-[10px] uppercase tracking-wide">
                              View classical house-lord reference
                            </summary>
                            <p className="pt-1 leading-relaxed">{data.classical_reference}</p>
                          </details>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {signPropertyEntries.length > 0 && (
                <div className="space-y-3">
                  <div>
                    <h4 className="font-heading text-sm text-primary font-bold">
                      Classical Sign Traits
                    </h4>
                    <p className="text-[11px] text-muted-foreground font-serif italic">
                      Element, quality, guna, purushartha, body part, positive trait and growth area for all twelve rasis.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {signPropertyEntries.map(([sign, sp]: any) => (
                      <div
                        key={sign}
                        className="p-3 bg-card/40 rounded-lg border border-border/20 text-[11px] font-serif space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-heading text-xs text-primary font-bold">{sign}</span>
                          <span className="text-[9px] text-muted-foreground font-heading uppercase">
                            {[sp.element, sp.quality].filter(Boolean).join(" · ")}
                          </span>
                        </div>
                        <div className="text-foreground/85">
                          Lord: <strong>{sp.lord || "—"}</strong>
                          {sp.guna ? ` · Guna: ${sp.guna}` : ""}
                          {sp.purushartha ? ` · ${sp.purushartha}` : ""}
                        </div>
                        <div className="text-foreground/80">
                          Positive: {sp.positive_trait || "—"}
                        </div>
                        <div className="text-muted-foreground">
                          Growth: {sp.growth_area || "—"}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          Body part: {sp.body_part || "—"}
                          {sp.constitution ? ` · ${sp.constitution}` : ""}
                          {sp.symbol ? ` · ${sp.symbol}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {interpretations.general_caution && (
                <p className="text-[11px] font-serif text-muted-foreground italic leading-relaxed border-t border-border/20 pt-3">
                  {interpretations.general_caution}
                </p>
              )}
            </div>
          </Accordion>
        )}

        {/* Jaimini Lagnas & Karakas */}
        {chartData.jaimini && (
          <Accordion
            id="jaimini"
            title="Jaimini Lagnas & Karakas"
            explanation="Subtle focal points representing your soul's desires, material status, and public image."
            icon={User}
            isOpen={expandedAccordions.jaimini || false}
            onToggle={() => toggleAccordion("jaimini")}
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
              {[
                {
                  title: "Arudha Lagna (AL)",
                  val: chartData.jaimini.arudha_lagna?.sign,
                  h: chartData.jaimini.arudha_lagna?.house,
                  desc: "How the world perceives you, your public image, and material status.",
                },
                {
                  title: "Upapada Lagna (UL)",
                  val: chartData.jaimini.upapada_lagna?.sign,
                  h: chartData.jaimini.upapada_lagna?.house,
                  desc: "Marriage, life partner's nature, status, and long-term relational bond.",
                },
                {
                  title: "Karakamsha Lagna (KL)",
                  val: chartData.jaimini.karakamsha_lagna?.sign,
                  h: chartData.jaimini.karakamsha_lagna?.house,
                  desc: "Soul's primary desire and direction, based on Atmakaraka's D9 position.",
                },
              ].map((item, i) => (
                <div
                  key={i}
                  className="bg-card/40 p-4 rounded-xl border border-border/20 flex flex-col justify-between text-foreground"
                >
                  <div>
                    <span className="text-[9px] text-muted-foreground font-heading uppercase tracking-widest">
                      {item.title}
                    </span>
                    <div className="font-heading text-base text-primary font-bold mt-1">
                      {item.val}{" "}
                      <span className="text-xs text-muted-foreground font-serif">
                        (House {item.h})
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground font-serif italic mt-2 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto scroll-thin">
              <table className="w-full text-left border-collapse">
                <thead className="bg-muted/50">
                  <tr className="border-b border-border">
                    <th className="px-3 py-3 font-heading text-primary text-xs tracking-wider">
                      Chara Karaka
                    </th>
                    <th className="px-3 py-3 font-heading text-primary text-xs tracking-wider">
                      Significance
                    </th>
                    <th className="px-3 py-3 font-heading text-primary text-xs tracking-wider">
                      Planet
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {[
                    {
                      code: "AK",
                      name: "Atmakaraka",
                      meaning: "Soul indicator, primary lessons and spiritual path.",
                    },
                    {
                      code: "AmK",
                      name: "Amatyakaraka",
                      meaning: "Career, profession, intellectual path, and counselors.",
                    },
                    {
                      code: "BK",
                      name: "Bhratrukaraka",
                      meaning: "Siblings, companions, gurus, and helpful guides.",
                    },
                    {
                      code: "MK",
                      name: "Matrukaraka",
                      meaning: "Mother, home environment, emotional peace, and luxury.",
                    },
                    {
                      code: "PiK",
                      name: "Pitrukaraka",
                      meaning: "Father, lineage, ancestors, and higher duties.",
                    },
                    {
                      code: "PK",
                      name: "Putrakaraka",
                      meaning: "Children, creative pursuits, education, and followers.",
                    },
                    {
                      code: "GK",
                      name: "Gnatikaraka",
                      meaning: "Rivals, disputes, conflicts, health challenges, and struggles.",
                    },
                    {
                      code: "DK",
                      name: "Darakaraka",
                      meaning: "Life partner, marriage, business partners, and physical wellness.",
                    },
                  ].map((k, i) => {
                    const planetName =
                      Object.entries(chartData.jaimini.chara_karakas || {}).find(
                        ([_, code]) => code === k.code
                      )?.[0] || "None";
                    return (
                      <tr key={i} className="hover:bg-primary/5 transition-colors">
                        <td className="px-3 py-2 font-heading font-bold text-foreground">
                          {k.code} ({k.name})
                        </td>
                        <td className="px-3 py-2 font-serif text-muted-foreground text-xs leading-relaxed">
                          {k.meaning}
                        </td>
                        <td className="px-3 py-2 font-heading font-semibold text-primary">
                          {planetName}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Accordion>
        )}

        {/* Aspects */}
        {chartData.aspects && (
          <Accordion
            id="aspects"
            title="Graha & Rasi Aspects"
            explanation="Planetary aspect configurations (Graha Drishti) and sign-based aspects (Rasi Drishti) representing mutual influences."
            icon={Compass}
            isOpen={expandedAccordions.aspects || false}
            onToggle={() => toggleAccordion("aspects")}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Graha Drishti */}
              <div className="space-y-3">
                <h5 className="font-heading text-xs text-secondary tracking-widest uppercase mb-2">
                  Graha Drishti (Planetary Aspects)
                </h5>
                <div className="overflow-x-auto scroll-thin max-h-[300px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-muted/50">
                      <tr className="border-b border-border">
                        <th className="px-2 py-2 font-heading text-primary">Graha</th>
                        <th className="px-2 py-2 font-heading text-primary">Aspected Houses</th>
                        <th className="px-2 py-2 font-heading text-primary">Aspected Grahas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/20">
                      {Object.entries(chartData.aspects.graha_drishti || {}).map(
                        ([planet, details]: any, i) => (
                          <tr key={i} className="hover:bg-primary/5">
                            <td className="px-2 py-2 font-heading font-bold text-foreground">
                              {planet}
                            </td>
                            <td className="px-2 py-2 font-serif text-muted-foreground">
                              {details.aspected_houses?.join(", ") || "None"}
                            </td>
                            <td className="px-2 py-2 font-heading font-semibold text-primary">
                              {details.aspected_planets?.join(", ") || "None"}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Rasi Drishti */}
              <div className="space-y-3">
                <h5 className="font-heading text-xs text-secondary tracking-widest uppercase mb-2">
                  Rasi Drishti (Sign Aspects)
                </h5>
                <div className="overflow-x-auto scroll-thin max-h-[300px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-muted/50">
                      <tr className="border-b border-border">
                        <th className="px-2 py-2 font-heading text-primary">Rasi</th>
                        <th className="px-2 py-2 font-heading text-primary">Aspected Rasis</th>
                        <th className="px-2 py-2 font-heading text-primary">Aspected Grahas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/20">
                      {Object.entries(chartData.aspects.rasi_drishti || {}).map(
                        ([sign, details]: any, i) => (
                          <tr key={i} className="hover:bg-primary/5">
                            <td className="px-2 py-2 font-heading font-bold text-foreground">
                              {sign}
                            </td>
                            <td className="px-2 py-2 font-serif text-muted-foreground">
                              {details.aspected_signs?.join(", ") || "None"}
                            </td>
                            <td className="px-2 py-2 font-heading font-semibold text-primary">
                              {details.aspected_planets?.join(", ") || "None"}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </Accordion>
        )}

        {/* Argala */}
        {chartData.argala && (
          <Accordion
            id="argala"
            title="Argala & Virodhargala"
            explanation="Direct planetary interventions (Argala) and obstructions (Virodhargala) formed on houses."
            icon={Compass}
            isOpen={expandedAccordions.argala || false}
            onToggle={() => toggleAccordion("argala")}
          >
            <div className="overflow-x-auto scroll-thin max-h-[400px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-muted/50">
                  <tr className="border-b border-border">
                    <th className="px-3 py-3 font-heading text-primary">House</th>
                    <th className="px-3 py-3 font-heading text-primary">
                      Argala Contributors (Interventions)
                    </th>
                    <th className="px-3 py-3 font-heading text-primary">
                      Virodhargala Contributors (Obstructions)
                    </th>
                    <th className="px-3 py-3 font-heading text-primary text-center">Net Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {Object.entries(chartData.argala.house_argalas || {}).map(
                    ([house, details]: any, i) => (
                      <tr key={i} className="hover:bg-primary/5">
                        <td className="px-3 py-2 font-heading font-bold text-foreground">
                          House {house}
                        </td>
                        <td className="px-3 py-2 font-serif text-muted-foreground leading-relaxed">
                          {details.argala_contributors?.length > 0
                            ? details.argala_contributors
                                .map((c: any) => `${c.planet_name} (H${c.argala_house})`)
                                .join(", ")
                            : "None"}
                        </td>
                        <td className="px-3 py-2 font-serif text-muted-foreground leading-relaxed">
                          {details.virodhargala_contributors?.length > 0
                            ? details.virodhargala_contributors
                                .map((c: any) => `${c.planet_name} (H${c.argala_house})`)
                                .join(", ")
                            : "None"}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[9px] font-heading font-bold border ${
                              details.net_argala_status === "Active"
                                ? "bg-emerald-950/20 border-emerald-500/20 text-emerald-400"
                                : details.net_argala_status === "Obstructed"
                                  ? "bg-amber-950/20 border-amber-500/20 text-amber-400"
                                  : "bg-card border-border/20 text-muted-foreground"
                            }`}
                          >
                            {details.net_argala_status}
                          </span>
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          </Accordion>
        )}

        {/* Sade Sati */}
        {chartData.sade_sati && (
          <Accordion
            id="sadesati"
            title="Sade Sati & Transits"
            explanation="Current transit status of Saturn relative to natal Moon sign."
            icon={Star}
            isOpen={expandedAccordions.sadesati || false}
            onToggle={() => toggleAccordion("sadesati")}
          >
            <div className="space-y-4">
              <div
                className={`p-5 rounded-2xl border ${
                  chartData.sade_sati.is_active
                    ? "bg-amber-950/20 border-amber-500/30 text-amber-100"
                    : "bg-emerald-950/10 border-emerald-500/20 text-emerald-100"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h5 className="font-heading text-sm font-bold flex items-center gap-2">
                      <Star
                        className={`w-4 h-4 ${
                          chartData.sade_sati.is_active
                            ? "text-amber-500 animate-pulse"
                            : "text-emerald-500"
                        }`}
                      />
                      Saturn Sade Sati: {chartData.sade_sati.is_active ? "ACTIVE" : "INACTIVE"}
                    </h5>
                    <p className="text-xs text-muted-foreground font-serif mt-1">
                      Sade Sati is the 7.5-year cycle of Saturn transiting over the natal Moon sign
                      and adjacent houses.
                    </p>
                  </div>
                  {chartData.sade_sati.is_active && (
                    <span className="px-3 py-1 bg-amber-500/20 border border-amber-500/30 text-amber-400 rounded-full font-heading text-[9px] uppercase tracking-widest text-center">
                      {chartData.sade_sati.phase || "Active Phase"}
                    </span>
                  )}
                </div>
                <p className="text-xs font-serif leading-relaxed mt-4 border-t border-border/10 pt-3">
                  {chartData.sade_sati.description ||
                    "Saturn is transiting in a supportive house relative to your natal Moon sign, indicating no active Sade Sati challenges currently."}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-card/40 p-4 rounded-xl border border-border/20 text-foreground">
                  <div className="text-[8px] text-muted-foreground font-heading uppercase tracking-widest">
                    Natal Moon Sign
                  </div>
                  <div className="font-heading text-sm text-primary font-bold mt-1">
                    {chartData.sade_sati.moon_sign || chartData.moon_intelligence.sign}
                  </div>
                </div>
                <div className="bg-card/40 p-4 rounded-xl border border-border/20 text-foreground">
                  <div className="text-[8px] text-muted-foreground font-heading uppercase tracking-widest">
                    Current Saturn Transit
                  </div>
                  <div className="font-heading text-sm text-secondary font-bold mt-1">
                    {chartData.sade_sati.saturn_sign || "Aquarius"}
                  </div>
                </div>
                <div className="bg-card/40 p-4 rounded-xl border border-border/20 text-foreground">
                  <div className="text-[8px] text-muted-foreground font-heading uppercase tracking-widest">
                    Sade Sati Impact
                  </div>
                  <div className="font-heading text-sm text-foreground font-bold mt-1">
                    {chartData.sade_sati.is_active ? "Karmic Refinement" : "Supportive Period"}
                  </div>
                </div>
              </div>
            </div>
          </Accordion>
        )}
      </div>

      {/* Chart Inspector Modal */}
      <ChartInspectorModal
        item={inspectedItem}
        onClose={() => setInspectedItem(null)}
        interpretations={chartData?.interpretations}
        varga={selectedVarga}
      />
    </div>
  );
}
