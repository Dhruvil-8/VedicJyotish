/**
 * Converts a flexible time string (e.g. "10:30", "2:30pm", "14:00") to 24-hour "HH:MM" format.
 */
export function convertTo24Hour(timeStr: string): string {
  const clean = timeStr.trim().toLowerCase();
  const isPm = clean.includes("pm");
  const isAm = clean.includes("am");
  let numbersOnly = clean.replace(/[a-z]/g, "").trim();
  numbersOnly = numbersOnly.replace(/[;.,-]/g, ":");
  const parts = numbersOnly.split(":");
  if (parts.length < 2) return timeStr;
  let hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1], 10);
  if (isNaN(hours) || isNaN(minutes)) return timeStr;
  if (isPm && hours < 12) {
    hours += 12;
  } else if (isAm && hours === 12) {
    hours = 0;
  }
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Normalizes date inputs from various formats (e.g. YYYY-MM-DD, YYYY/MM/DD, DD-MM-YYYY)
 * to the backend-required DD/MM/YYYY format.
 */
export function normalizeDateInput(d: string): string {
  if (!d) return "";
  const clean = d.trim();
  const ymd = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) {
    const [, y, m, day] = ymd;
    return `${day.padStart(2, "0")}/${m.padStart(2, "0")}/${y}`;
  }
  const dmy = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    const [, day, m, y] = dmy;
    return `${day.padStart(2, "0")}/${m.padStart(2, "0")}/${y}`;
  }
  return clean;
}

/**
 * Parses a date string (DD/MM/YYYY, YYYY-MM-DD, or ISO datetime) into a JS Date.
 * Returns null for empty/invalid values so callers never silently substitute today's date.
 */
export function parseDate(dateStr?: string | null): Date | null {
  if (!dateStr || typeof dateStr !== "string") return null;
  const s = dateStr.trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (iso) {
    const d = new Date(
      parseInt(iso[1], 10),
      parseInt(iso[2], 10) - 1,
      parseInt(iso[3], 10),
      parseInt(iso[4] || "0", 10),
      parseInt(iso[5] || "0", 10),
      parseInt(iso[6] || "0", 10),
    );
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    const d = new Date(
      parseInt(dmy[3], 10),
      parseInt(dmy[2], 10) - 1,
      parseInt(dmy[1], 10),
    );
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Formats a date string into a human-readable form (e.g. "14 Dec 2023").
 * Returns the fallback when the date is blank or invalid.
 */
export function formatDate(dateStr?: string | null, fallback = "—"): string {
  const d = parseDate(dateStr);
  if (!d) return fallback;
  try {
    return d.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return dateStr || fallback;
  }
}

/**
 * Returns true if the current date falls within [startStr, endStr].
 * Missing/invalid dates return false rather than falling back to today.
 */
export function isCurrent(startStr?: string | null, endStr?: string | null): boolean {
  const now = new Date();
  const start = parseDate(startStr);
  const end = parseDate(endStr);
  return Boolean(start && end && now >= start && now <= end);
}
