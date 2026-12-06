"use client";

import { Clock, Moon, Sun, Sunrise, Sunset } from "lucide-react";
import { useMemo, useState } from "react";
import type {
	PanchangaTimelineData,
	PanchangaTimelineSegment,
} from "../lib/ephemeris/engine";

interface ChoghadiyaSlot {
	name: string;
	start: string;
	end: string;
	nature: string;
}

interface PanchangaTimelineProps {
	timeline: PanchangaTimelineData;
	varaName: string;
	varaSanskrit: string;
	choghadiya?: ChoghadiyaSlot[];
	rahuKaal?: string;
	abhijitMuhurat?: string;
	currentTime: Date;
}

function formatJdTime(jd: number, tzHours: number, use24h: boolean): string {
	const unixMs = (jd - 2440587.5) * 86400000 + tzHours * 3600000;
	const d = new Date(unixMs);
	const hh = d.getUTCHours();
	const mm = d.getUTCMinutes();
	if (use24h) {
		return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
	}
	const period = hh >= 12 ? "PM" : "AM";
	const h12 = hh % 12 === 0 ? 12 : hh % 12;
	return `${h12}:${String(mm).padStart(2, "0")} ${period}`;
}

function formatHourTick(hour24: number, use24h: boolean): string {
	const h = ((hour24 % 24) + 24) % 24;
	if (use24h) return `${String(h).padStart(2, "0")}`;
	if (h === 0) return "12a";
	if (h === 12) return "12p";
	return h > 12 ? `${h - 12}p` : `${h}a`;
}

function parseSlotToJd(
	timeStr: string,
	sunriseJd: number,
	tzHours: number,
): number | null {
	const parts = timeStr.trim().split(":").map(Number);
	if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) {
		return null;
	}
	const sunriseUnixMs = (sunriseJd - 2440587.5) * 86400000 + tzHours * 3600000;
	const srDate = new Date(sunriseUnixMs);
	const srMins = srDate.getUTCHours() * 60 + srDate.getUTCMinutes();
	const slotMins = parts[0] * 60 + parts[1];
	let deltaMins = slotMins - srMins;
	if (deltaMins < -120) deltaMins += 1440;
	return sunriseJd + deltaMins / 1440.0;
}

export default function PanchangaTimeline({
	timeline,
	varaName,
	varaSanskrit,
	choghadiya,
	rahuKaal,
	abhijitMuhurat,
	currentTime,
}: PanchangaTimelineProps) {
	const [use24h, setUse24h] = useState(false);

	const { sunriseJd, sunsetJd, nextSunriseJd, tzHours } = timeline;
	const totalSpan = Math.max(0.5, nextSunriseJd - sunriseJd);

	const toPct = (jd: number) =>
		Math.min(100, Math.max(0, ((jd - sunriseJd) / totalSpan) * 100));

	const sunsetPct = toPct(sunsetJd);

	const nowJd = currentTime.getTime() / 86400000 + 2440587.5;
	const isLiveToday = nowJd >= sunriseJd && nowJd <= nextSunriseJd;
	const nowPct = isLiveToday ? toPct(nowJd) : null;

	// Hourly tick marks between sunriseJd and nextSunriseJd
	const hourTicks = useMemo(() => {
		const ticks: Array<{ pct: number; label: string }> = [];
		const srUnixMs = (sunriseJd - 2440587.5) * 86400000 + tzHours * 3600000;
		const srDate = new Date(srUnixMs);
		const firstNextHourMs =
			Date.UTC(
				srDate.getUTCFullYear(),
				srDate.getUTCMonth(),
				srDate.getUTCDate(),
				srDate.getUTCHours() + 1,
				0,
				0,
			) -
			tzHours * 3600000;
		const firstHourJd = firstNextHourMs / 86400000 + 2440587.5;

		for (let j = firstHourJd; j < nextSunriseJd - 0.015; j += 1 / 24) {
			const localD = new Date((j - 2440587.5) * 86400000 + tzHours * 3600000);
			ticks.push({
				pct: ((j - sunriseJd) / totalSpan) * 100,
				label: formatHourTick(localD.getUTCHours(), use24h),
			});
		}
		return ticks;
	}, [sunriseJd, nextSunriseJd, tzHours, totalSpan, use24h]);

	// Map Choghadiya slots onto the 24h solar span
	const choghadiyaSegments = useMemo(() => {
		if (!choghadiya || choghadiya.length === 0) return [];
		const out: Array<ChoghadiyaSlot & { leftPct: number; widthPct: number }> =
			[];
		for (const slot of choghadiya) {
			const sJd = parseSlotToJd(slot.start, sunriseJd, tzHours);
			const eJd = parseSlotToJd(slot.end, sunriseJd, tzHours);
			if (sJd == null || eJd == null) continue;
			const adjEnd = eJd < sJd ? eJd + 1.0 : eJd;
			const l = toPct(sJd);
			const r = toPct(adjEnd);
			if (r > l) {
				out.push({ ...slot, leftPct: l, widthPct: r - l });
			}
		}
		return out;
	}, [choghadiya, sunriseJd, tzHours, totalSpan]);

	const rahuRange = useMemo(() => {
		if (!rahuKaal || !rahuKaal.includes("-")) return null;
		const [s, e] = rahuKaal.split("-").map((x) => x.trim());
		const sJd = parseSlotToJd(s, sunriseJd, tzHours);
		const eJd = parseSlotToJd(e, sunriseJd, tzHours);
		if (sJd == null || eJd == null) return null;
		const l = toPct(sJd);
		const r = toPct(eJd < sJd ? eJd + 1.0 : eJd);
		return r > l ? { leftPct: l, widthPct: r - l, label: rahuKaal } : null;
	}, [rahuKaal, sunriseJd, tzHours, totalSpan]);

	const abhijitRange = useMemo(() => {
		if (
			!abhijitMuhurat ||
			!abhijitMuhurat.includes("-") ||
			abhijitMuhurat === "N/A"
		)
			return null;
		const [s, e] = abhijitMuhurat.split("-").map((x) => x.trim());
		const sJd = parseSlotToJd(s, sunriseJd, tzHours);
		const eJd = parseSlotToJd(e, sunriseJd, tzHours);
		if (sJd == null || eJd == null) return null;
		const l = toPct(sJd);
		const r = toPct(eJd < sJd ? eJd + 1.0 : eJd);
		return r > l
			? { leftPct: l, widthPct: r - l, label: abhijitMuhurat }
			: null;
	}, [abhijitMuhurat, sunriseJd, tzHours, totalSpan]);

	const renderLimbTrack = (
		label: string,
		segments: PanchangaTimelineSegment[],
		accentClass: string,
	) => (
		<div className="grid grid-cols-[88px_1fr] sm:grid-cols-[105px_1fr] items-center border-b border-border/20 last:border-b-0">
			<div className="px-2.5 py-2.5 text-[10px] sm:text-[11px] font-heading font-bold uppercase tracking-wider text-muted-foreground bg-card/30 border-r border-border/20 h-full flex items-center">
				{label}
			</div>
			<div className="relative h-10 sm:h-11">
				{segments.map((seg, idx) => {
					const left = toPct(seg.startJd);
					const right = toPct(seg.endJd);
					const width = Math.max(0.5, right - left);
					const hasEndTransition = idx < segments.length - 1;
					const startLabel = formatJdTime(seg.startJd, tzHours, use24h);
					const endLabel = formatJdTime(seg.endJd, tzHours, use24h);
					return (
						<div
							key={`${label}-${idx}`}
							title={`${seg.name} (${startLabel} – ${endLabel})`}
							style={{ left: `${left}%`, width: `${width}%` }}
							className={`absolute inset-y-1 flex items-center justify-center px-1.5 rounded-md border text-[10px] sm:text-xs font-heading font-semibold transition-colors ${accentClass}`}
						>
							<span className="truncate">{seg.name}</span>
							{hasEndTransition && (
								<span className="absolute -right-px top-0 bottom-0 w-px bg-primary/50 z-10">
									<span className="absolute -top-2.5 -translate-x-1/2 bg-background/95 border border-primary/30 text-primary text-[9px] font-mono px-1 rounded shadow-sm whitespace-nowrap">
										{endLabel}
									</span>
								</span>
							)}
						</div>
					);
				})}
			</div>
		</div>
	);

	return (
		<div className="glass-parchment p-4 sm:p-5 rounded-2xl vedic-border shadow-xl space-y-3">
			{/* Header & 12h/24h Toggle */}
			<div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary/10 pb-3">
				<div>
					<span className="text-[10px] font-heading text-secondary tracking-widest uppercase block">
						24-Hour Solar Day Timeline (सूर्योदय से सूर्योदय)
					</span>
					<h3 className="text-sm sm:text-base font-heading text-primary font-bold flex items-center gap-2">
						<Sun className="w-4 h-4 text-amber-500" />
						Live Panchangam Transitions
						{isLiveToday && (
							<span className="inline-flex items-center gap-1 text-[10px] font-mono bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 px-2 py-0.5 rounded-full">
								<span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
								LIVE {formatJdTime(nowJd, tzHours, use24h)}
							</span>
						)}
					</h3>
				</div>

				<div className="flex items-center gap-2">
					<div className="inline-flex p-0.5 bg-card/60 rounded-lg border border-border/40 text-[10px] font-heading">
						<button
							type="button"
							onClick={() => setUse24h(false)}
							className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
								!use24h
									? "bg-primary text-primary-foreground font-bold shadow-sm"
									: "text-muted-foreground hover:text-foreground"
							}`}
						>
							12 Hour
						</button>
						<button
							type="button"
							onClick={() => setUse24h(true)}
							className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
								use24h
									? "bg-primary text-primary-foreground font-bold shadow-sm"
									: "text-muted-foreground hover:text-foreground"
							}`}
						>
							24 Hour
						</button>
					</div>
				</div>
			</div>

			{/* Scrollable Timeline Canvas */}
			<div className="overflow-x-auto pb-1">
				<div className="min-w-[700px] rounded-xl border border-border/30 bg-card/20 overflow-hidden relative">
					{/* Top Solar Axis (Sunrise -> Sunset -> Next Sunrise) */}
					<div className="grid grid-cols-[88px_1fr] sm:grid-cols-[105px_1fr] border-b border-border/30 bg-card/50">
						<div className="px-2.5 py-2 text-[10px] font-heading font-bold uppercase tracking-wider text-muted-foreground border-r border-border/20 flex items-center gap-1">
							<Clock className="w-3 h-3 text-primary" />
							Solar Time
						</div>
						<div className="relative h-12 select-none">
							{/* Sunrise Left */}
							<div className="absolute left-1 top-1 flex items-center gap-1 text-[10px] font-mono text-amber-500 font-bold">
								<Sunrise className="w-3.5 h-3.5" />
								{formatJdTime(sunriseJd, tzHours, use24h)}
							</div>

							{/* Sunset Marker */}
							<div
								style={{ left: `${sunsetPct}%` }}
								className="absolute top-1 -translate-x-1/2 flex items-center gap-1 text-[10px] font-mono text-orange-400 font-bold whitespace-nowrap"
							>
								<Sunset className="w-3.5 h-3.5" />
								{formatJdTime(sunsetJd, tzHours, use24h)}
							</div>

							{/* Next Sunrise Right */}
							<div className="absolute right-1 top-1 flex items-center gap-1 text-[10px] font-mono text-amber-500 font-bold">
								<Sunrise className="w-3.5 h-3.5" />
								{formatJdTime(nextSunriseJd, tzHours, use24h)}
							</div>

							{/* Hourly Ticks */}
							{hourTicks.map((t, i) => (
								<div
									key={i}
									style={{ left: `${t.pct}%` }}
									className="absolute bottom-0 -translate-x-1/2 flex flex-col items-center"
								>
									<span className="text-[9px] font-mono text-muted-foreground/80 leading-none mb-0.5">
										{t.label}
									</span>
									<span className="w-px h-1.5 bg-border/60" />
								</div>
							))}
						</div>
					</div>

					{/* Tracks Container with Day/Night Shading & Live Now Line */}
					<div className="relative">
						{/* Day / Night Backdrop */}
						<div className="grid grid-cols-[88px_1fr] sm:grid-cols-[105px_1fr] absolute inset-0 pointer-events-none">
							<div />
							<div className="relative h-full">
								{/* Daytime */}
								<div
									style={{ left: "0%", width: `${sunsetPct}%` }}
									className="absolute inset-y-0 bg-amber-500/[0.04]"
								/>
								{/* Nighttime */}
								<div
									style={{
										left: `${sunsetPct}%`,
										width: `${100 - sunsetPct}%`,
									}}
									className="absolute inset-y-0 bg-indigo-950/20 border-l border-dashed border-orange-400/30"
								/>
								{/* Hourly grid lines */}
								{hourTicks.map((t, i) => (
									<div
										key={i}
										style={{ left: `${t.pct}%` }}
										className="absolute inset-y-0 w-px bg-border/15"
									/>
								))}
								{/* Live Now Needle */}
								{nowPct !== null && (
									<div
										style={{ left: `${nowPct}%` }}
										className="absolute inset-y-0 w-0.5 bg-primary shadow-[0_0_8px_rgba(var(--primary),0.7)] z-20"
									>
										<span className="absolute -top-1 -translate-x-1/2 w-2 h-2 rounded-full bg-primary" />
									</div>
								)}
							</div>
						</div>

						{/* Limb Tracks */}
						<div className="relative z-10">
							{renderLimbTrack(
								"Tithi",
								timeline.tithis,
								"bg-amber-500/10 border-amber-500/25 text-foreground",
							)}
							{renderLimbTrack(
								"Nakshatra",
								timeline.nakshatras,
								"bg-emerald-500/10 border-emerald-500/25 text-foreground",
							)}
							{renderLimbTrack(
								"Yoga",
								timeline.yogas,
								"bg-sky-500/10 border-sky-500/25 text-foreground",
							)}
							{renderLimbTrack(
								"Karana",
								timeline.karanas,
								"bg-violet-500/10 border-violet-500/25 text-foreground",
							)}

							{/* Choghadiya + Rahu Kaal / Abhijit Track */}
							{choghadiyaSegments.length > 0 && (
								<div className="grid grid-cols-[88px_1fr] sm:grid-cols-[105px_1fr] items-center border-b border-border/20">
									<div className="px-2.5 py-2.5 text-[10px] sm:text-[11px] font-heading font-bold uppercase tracking-wider text-muted-foreground bg-card/30 border-r border-border/20 h-full flex items-center">
										Choghadiya
									</div>
									<div className="relative h-10 sm:h-11">
										{choghadiyaSegments.map((slot, idx) => {
											const isAusp =
												slot.nature.toLowerCase().includes("auspicious") &&
												!slot.nature.toLowerCase().includes("inauspicious");
											const isInausp = slot.nature
												.toLowerCase()
												.includes("inauspicious");
											const colorCls = isAusp
												? "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-300"
												: isInausp
													? "bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-300"
													: "bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300";
											return (
												<div
													key={idx}
													title={`${slot.name} (${slot.nature}): ${slot.start} – ${slot.end}`}
													style={{
														left: `${slot.leftPct}%`,
														width: `${slot.widthPct}%`,
													}}
													className={`absolute inset-y-1 flex items-center justify-center px-0.5 rounded border text-[9px] sm:text-[10px] font-heading font-semibold ${colorCls}`}
												>
													<span className="truncate">{slot.name}</span>
												</div>
											);
										})}
									</div>
								</div>
							)}

							{/* Muhurta / Rahu Kaal Overlay Track */}
							{(rahuRange || abhijitRange) && (
								<div className="grid grid-cols-[88px_1fr] sm:grid-cols-[105px_1fr] items-center border-b border-border/20">
									<div className="px-2.5 py-2 text-[10px] sm:text-[11px] font-heading font-bold uppercase tracking-wider text-muted-foreground bg-card/30 border-r border-border/20 h-full flex items-center">
										Kaal / Abhijit
									</div>
									<div className="relative h-8">
										{abhijitRange && (
											<div
												title={`Abhijit Muhurat (Auspicious): ${abhijitRange.label}`}
												style={{
													left: `${abhijitRange.leftPct}%`,
													width: `${abhijitRange.widthPct}%`,
												}}
												className="absolute inset-y-1 flex items-center justify-center px-1 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 text-[9px] font-heading font-bold"
											>
												<span className="truncate">Abhijit</span>
											</div>
										)}
										{rahuRange && (
											<div
												title={`Rahu Kaal (Inauspicious): ${rahuRange.label}`}
												style={{
													left: `${rahuRange.leftPct}%`,
													width: `${rahuRange.widthPct}%`,
												}}
												className="absolute inset-y-1 flex items-center justify-center px-1 rounded bg-rose-500/20 border border-rose-500/40 text-rose-600 dark:text-rose-300 text-[9px] font-heading font-bold"
											>
												<span className="truncate">Rahu Kaal</span>
											</div>
										)}
									</div>
								</div>
							)}

							{/* Weekday (Vara) Track */}
							<div className="grid grid-cols-[88px_1fr] sm:grid-cols-[105px_1fr] items-center">
								<div className="px-2.5 py-2 text-[10px] sm:text-[11px] font-heading font-bold uppercase tracking-wider text-muted-foreground bg-card/30 border-r border-border/20 h-full flex items-center">
									Vara
								</div>
								<div className="relative h-8 flex items-center justify-center">
									<span className="text-[11px] font-heading font-semibold text-foreground/90 flex items-center gap-1.5">
										<Moon className="w-3 h-3 text-indigo-400" />
										{varaSanskrit} ({varaName}) —{" "}
										{formatJdTime(sunriseJd, tzHours, use24h)} to{" "}
										{formatJdTime(nextSunriseJd, tzHours, use24h)}
									</span>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
