"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Compass,
  MapPin,
  RefreshCw,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { calculateChart } from "../components/ui/api";
import { getCachedLocation } from "../lib/locationCache";

const MUHURTA_NAMES = [
  "Rudra",
  "Ahi",
  "Mitra",
  "Pitr",
  "Vasu",
  "Varaha",
  "Vishwa",
  "Vidhi",
  "Sutamukhi",
  "Puruhuta",
  "Vahni",
  "Naktanchara",
  "Varuna",
  "Aryama",
  "Bhaga",
  "Girisha",
  "Ajapada",
  "Ahirbudhnya",
  "Pushan",
  "Ashwini",
  "Yama",
  "Agni",
  "Vidhatr",
  "Chanda",
  "Aditi",
  "Jiva",
  "Vishnu",
  "Dyumani",
  "Brahma",
  "Samudram",
];

function parseMins(hhmm?: string): number | null {
  if (!hhmm || !hhmm.includes(":")) return null;
  const [h, m] = hhmm.trim().split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function isInWindow(nowMins: number, startStr?: string, endStr?: string): boolean {
  const s = parseMins(startStr);
  const e = parseMins(endStr);
  if (s == null || e == null) return false;
  if (e >= s) return nowMins >= s && nowMins < e;
  return nowMins >= s || nowMins < e;
}

function formatCountdown(nowMins: number, endStr?: string): string {
  const e = parseMins(endStr);
  if (e == null) return "--:--";
  let diffSecs = Math.round(((e >= nowMins ? e - nowMins : e + 1440 - nowMins) || 0) * 60);
  if (diffSecs < 0) diffSecs = 0;
  const hh = Math.floor(diffSecs / 3600);
  const mm = Math.floor((diffSecs % 3600) / 60);
  const ss = diffSecs % 60;
  if (hh > 0) return `${hh}h ${String(mm).padStart(2, "0")}m`;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

export default function LiveWidgetPage() {
  const [city, setCity] = useState({
    name: "New Delhi, India",
    lat: 28.6139,
    lon: 77.209,
    timezone: 5.5,
  });
  const [panchang, setPanchang] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState<Date>(new Date());

  const loadWidgetData = useCallback(async (loc: typeof city) => {
    setLoading(true);
    try {
      const d = new Date();
      const local = new Date(d.getTime() + loc.timezone * 3600000);
      const dd = String(local.getUTCDate()).padStart(2, "0");
      const mm = String(local.getUTCMonth() + 1).padStart(2, "0");
      const yyyy = local.getUTCFullYear();
      const hh = String(local.getUTCHours()).padStart(2, "0");
      const min = String(local.getUTCMinutes()).padStart(2, "0");

      const res = await calculateChart({
        date: `${dd}/${mm}/${yyyy}`,
        time: `${hh}:${min}`,
        city: loc.name,
        lat: loc.lat,
        lon: loc.lon,
        timezone: loc.timezone,
      });
      if (res?.panchanga) {
        setPanchang(res.panchanga);
      }
    } catch (err) {
      console.warn("Widget calculation error:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = getCachedLocation();
    const initial = cached
      ? {
          name: cached.name,
          lat: cached.lat,
          lon: cached.lon,
          timezone: typeof cached.timezone === "number" ? cached.timezone : 5.5,
        }
      : city;
    setCity(initial);
    loadWidgetData(initial);
  }, [loadWidgetData]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const live = useMemo(() => {
    if (!panchang?.sunrise) return null;
    const sunriseMins = parseMins(panchang.sunrise);
    const sunsetMins = parseMins(panchang.sunset) ?? 1110;
    if (sunriseMins == null) return null;

    const utcMins = now.getUTCHours() * 60 + now.getUTCMinutes() + now.getUTCSeconds() / 60;
    const nowMins = (((utcMins + city.timezone * 60) % 1440) + 1440) % 1440;

    let diffMins = nowMins - sunriseMins;
    if (diffMins < 0) diffMins += 1440;

    const totalGhatis = diffMins / 24.0;
    const ghati = Math.floor(totalGhatis) % 60;
    const remVighati = (totalGhatis - Math.floor(totalGhatis)) * 60;
    const vighati = Math.floor(remVighati) % 60;
    const vipal = Math.floor((remVighati - Math.floor(remVighati)) * 60) % 60;

    const isDay = nowMins >= sunriseMins && nowMins < sunsetMins;
    const dayLen = sunsetMins > sunriseMins ? sunsetMins - sunriseMins : 720;

    let praharNum = 1;
    let praharName = "Pratah";
    let muhurtaNum = 1;

    if (isDay) {
      const pIdx = Math.min(3, Math.max(0, Math.floor((nowMins - sunriseMins) / (dayLen / 4))));
      praharNum = pIdx + 1;
      muhurtaNum =
        Math.min(14, Math.max(0, Math.floor((nowMins - sunriseMins) / (dayLen / 15)))) + 1;
      praharName = ["Pratah", "Madhyahna", "Aparahna", "Sayahna"][pIdx];
    } else {
      let nightMins = nowMins - sunsetMins;
      if (nightMins < 0) nightMins += 1440;
      const nightLen = 1440 - dayLen;
      const pIdx = Math.min(3, Math.max(0, Math.floor(nightMins / (nightLen / 4))));
      praharNum = pIdx + 5;
      muhurtaNum = Math.min(14, Math.max(0, Math.floor(nightMins / (nightLen / 15)))) + 16;
      praharName = ["Pradosha", "Nishitha", "Triyama", "Usha"][pIdx];
    }

    const choghadiyaList = [
      ...(Array.isArray(panchang.choghadiya) ? panchang.choghadiya : []),
      ...(Array.isArray(panchang.choghadiya_night) ? panchang.choghadiya_night : []),
    ];
    const activeChoghadiya = choghadiyaList.find((c: any) => isInWindow(nowMins, c.start, c.end));

    const horaList = [
      ...(Array.isArray(panchang.horas_day) ? panchang.horas_day : []),
      ...(Array.isArray(panchang.horas_night) ? panchang.horas_night : []),
    ];
    const activeHora = horaList.find((h: any) => isInWindow(nowMins, h.start, h.end));

    const [rahuStart, rahuEnd] = (panchang.rahu_kaal || "").split("-").map((s: string) => s.trim());
    const rahuActive = isInWindow(nowMins, rahuStart, rahuEnd);

    const [abhiStart, abhiEnd] = (panchang.abhijit_muhurat || "")
      .split("-")
      .map((s: string) => s.trim());
    const abhijitActive =
      panchang.abhijit_muhurat &&
      panchang.abhijit_muhurat !== "N/A" &&
      isInWindow(nowMins, abhiStart, abhiEnd);

    const localHh = String(Math.floor(nowMins / 60)).padStart(2, "0");
    const localMm = String(Math.floor(nowMins % 60)).padStart(2, "0");
    const localSs = String(Math.floor((nowMins * 60) % 60)).padStart(2, "0");

    return {
      nowMins,
      localClock: `${localHh}:${localMm}:${localSs}`,
      ghati,
      vighati,
      vipal,
      praharNum,
      praharName,
      muhurtaNum,
      muhurtaName: MUHURTA_NAMES[muhurtaNum - 1] || "Abhijit",
      activeChoghadiya,
      activeHora,
      rahuActive,
      abhijitActive,
    };
  }, [panchang, now, city.timezone]);

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-background text-foreground">
      <div className="w-full max-w-md glass-parchment rounded-3xl vedic-border shadow-2xl p-5 space-y-4">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-primary/15 pb-3">
          <Link
            href="/panchanga"
            className="inline-flex items-center gap-1.5 text-xs font-heading text-muted-foreground hover:text-primary transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Panchanga</span>
          </Link>
          <div className="flex items-center gap-1.5 text-xs font-heading text-primary truncate max-w-[200px]">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{city.name}</span>
          </div>
          <button
            type="button"
            onClick={() => loadWidgetData(city)}
            className="p-1.5 rounded-lg border border-border/40 text-muted-foreground hover:text-primary transition-colors cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Live Vedic Clock */}
        {live && panchang ? (
          <>
            <div className="text-center space-y-1.5 py-2">
              <span className="text-[10px] font-heading uppercase tracking-widest text-secondary block">
                Live Vedic Clock (Ishta Kala)
              </span>
              <div className="font-heading text-3xl sm:text-4xl font-extrabold text-primary tracking-wider">
                {String(live.ghati).padStart(2, "0")}{" "}
                <span className="text-xs font-normal text-muted-foreground">Gh</span>{" "}
                {String(live.vighati).padStart(2, "0")}{" "}
                <span className="text-xs font-normal text-muted-foreground">Vigh</span>{" "}
                {String(live.vipal).padStart(2, "0")}{" "}
                <span className="text-xs font-normal text-muted-foreground">Vip</span>
              </div>
              <div className="flex items-center justify-center gap-3 text-xs font-mono text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 text-primary" />
                  {live.localClock}
                </span>
                <span className="inline-flex items-center gap-1 text-amber-500">
                  <Sunrise className="w-3.5 h-3.5" />
                  {panchang.sunrise}
                </span>
                <span className="inline-flex items-center gap-1 text-orange-400">
                  <Sunset className="w-3.5 h-3.5" />
                  {panchang.sunset}
                </span>
              </div>
            </div>

            {/* Prahar & Muhurta */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-card/50 border border-border/30 rounded-2xl p-3 text-center">
                <span className="text-[10px] font-heading uppercase tracking-wider text-muted-foreground block">
                  Prahar ({live.praharNum}/8)
                </span>
                <p className="font-heading text-sm font-bold text-foreground mt-0.5">
                  {live.praharName}
                </p>
              </div>
              <div className="bg-card/50 border border-border/30 rounded-2xl p-3 text-center">
                <span className="text-[10px] font-heading uppercase tracking-wider text-muted-foreground block">
                  Muhurta ({live.muhurtaNum}/30)
                </span>
                <p className="font-heading text-sm font-bold text-primary mt-0.5">
                  {live.muhurtaName}
                </p>
              </div>
            </div>

            {/* Current Choghadiya & Hora with Live Countdowns */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-card/50 border border-border/30 rounded-2xl p-3 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-heading uppercase tracking-wider text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Sun className="w-3 h-3 text-amber-500" /> Choghadiya
                  </span>
                  <span className="font-mono text-primary">
                    {formatCountdown(live.nowMins, live.activeChoghadiya?.end)}
                  </span>
                </div>
                <p className="font-heading text-sm font-bold text-foreground">
                  {live.activeChoghadiya?.name || "--"}
                </p>
                <p className="text-[10px] font-serif text-muted-foreground">
                  {live.activeChoghadiya?.nature || "Calculating"} (
                  {live.activeChoghadiya?.start || "--"} - {live.activeChoghadiya?.end || "--"})
                </p>
              </div>

              <div className="bg-card/50 border border-border/30 rounded-2xl p-3 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-heading uppercase tracking-wider text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Compass className="w-3 h-3 text-indigo-400" /> Hora
                  </span>
                  <span className="font-mono text-primary">
                    {formatCountdown(live.nowMins, live.activeHora?.end)}
                  </span>
                </div>
                <p className="font-heading text-sm font-bold text-foreground">
                  {live.activeHora?.lord || live.activeHora?.planet || "--"}
                </p>
                <p className="text-[10px] font-serif text-muted-foreground">
                  {live.activeHora?.start || "--"} - {live.activeHora?.end || "--"}
                </p>
              </div>
            </div>

            {/* Rahu Kaal & Abhijit Alerts */}
            <div className="grid grid-cols-2 gap-2.5">
              <div
                className={`rounded-2xl p-3 border text-xs ${
                  live.rahuActive
                    ? "bg-rose-500/15 border-rose-500/40 text-rose-500"
                    : "bg-card/40 border-border/30 text-muted-foreground"
                }`}
              >
                <div className="flex items-center gap-1 font-heading font-bold text-[10px] uppercase">
                  <AlertTriangle className="w-3 h-3" />
                  Rahu Kaal {live.rahuActive ? "(ACTIVE)" : ""}
                </div>
                <p className="font-mono text-xs mt-0.5 text-foreground">
                  {panchang.rahu_kaal || "--"}
                </p>
              </div>

              <div
                className={`rounded-2xl p-3 border text-xs ${
                  live.abhijitActive
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-500"
                    : "bg-card/40 border-border/30 text-muted-foreground"
                }`}
              >
                <div className="flex items-center gap-1 font-heading font-bold text-[10px] uppercase">
                  <Sparkles className="w-3 h-3" />
                  Abhijit {live.abhijitActive ? "(ACTIVE)" : ""}
                </div>
                <p className="font-mono text-xs mt-0.5 text-foreground">
                  {panchang.abhijit_muhurat || "N/A"}
                </p>
              </div>
            </div>

            {/* Footer Link */}
            <div className="pt-1 flex items-center justify-between text-[11px] font-heading text-muted-foreground border-t border-border/20">
              <span>
                {panchang.tithi?.name} · {panchang.nakshatra?.name}
              </span>
              <Link href="/" className="text-primary hover:underline">
                Open Kundli
              </Link>
            </div>
          </>
        ) : (
          <div className="py-12 text-center text-xs font-heading text-muted-foreground">
            Calculating live Vedic Clock & Muhurta in WebAssembly...
          </div>
        )}
      </div>
    </main>
  );
}
