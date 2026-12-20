const isClient = typeof window !== "undefined";
// In browser environments, route through the secure Next.js server proxy `/api/backend`.
// The server proxy attaches the secret API_SECRET_KEY server-side, protecting it from browser exposure
// and ensuring zero secrets are committed or exposed in public client bundles.
// Direct connection can still be opted into explicitly via NEXT_PUBLIC_DIRECT_API_URL if ever needed.
const RAW_API_BASE = isClient
  ? process.env.NEXT_PUBLIC_DIRECT_API_URL || "/api/backend"
  : process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:7860";
const API_BASE = RAW_API_BASE.replace(/\/+$/, "");

const getHeaders = (extraHeaders: Record<string, string> = {}) => {
  return { ...extraHeaders };
};

const SENSITIVE_CHART_KEYS = new Set<string>([
  // UI-only interpretation cards must never be sent to AI/chat/report endpoints.
  "interpretations",
  "time",
  "birth_time",
  "time_of_birth",
  "location",
  "city",
  "lat",
  "lon",
  "latitude",
  "longitude",
  "timezone",
  "tz",
]);

export const sanitizeChartForAi = (value: any): any => {
  if (Array.isArray(value)) {
    return value.map(sanitizeChartForAi);
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SENSITIVE_CHART_KEYS.has(key.toLowerCase()))
        .map(([key, nestedValue]) => [key, sanitizeChartForAi(nestedValue)]),
    );
  }

  return value;
};

const OFFLINE_CITIES = [
  { name: "New Delhi, Delhi, India", lat: 28.6139, lon: 77.209 },
  { name: "Mumbai, Maharashtra, India", lat: 19.076, lon: 72.8777 },
  { name: "Ahmedabad, Gujarat, India", lat: 23.0225, lon: 72.5714 },
  { name: "Surat, Gujarat, India", lat: 21.1702, lon: 72.8311 },
  { name: "Gandevi, Gujarat, India", lat: 20.8167, lon: 72.998 },
  { name: "Navsari, Gujarat, India", lat: 20.9467, lon: 72.952 },
  { name: "Valsad, Gujarat, India", lat: 20.5992, lon: 72.9342 },
  { name: "Vadodara, Gujarat, India", lat: 22.3072, lon: 73.1812 },
  { name: "Rajkot, Gujarat, India", lat: 22.3039, lon: 70.8022 },
  { name: "Bengaluru, Karnataka, India", lat: 12.9716, lon: 77.5946 },
  { name: "Chennai, Tamil Nadu, India", lat: 13.0827, lon: 80.2707 },
  { name: "Kolkata, West Bengal, India", lat: 22.5726, lon: 88.3639 },
  { name: "Hyderabad, Telangana, India", lat: 17.385, lon: 78.4867 },
  { name: "Pune, Maharashtra, India", lat: 18.5204, lon: 73.8567 },
  { name: "Jaipur, Rajasthan, India", lat: 26.9124, lon: 75.7873 },
  { name: "Varanasi, Uttar Pradesh, India", lat: 25.3176, lon: 82.9739 },
  { name: "Lucknow, Uttar Pradesh, India", lat: 26.8467, lon: 80.9462 },
  { name: "Ujjain, Madhya Pradesh, India", lat: 23.1765, lon: 75.7885 },
  { name: "London, United Kingdom", lat: 51.5074, lon: -0.1278 },
  { name: "New York, United States", lat: 40.7128, lon: -74.006 },
  { name: "Toronto, Canada", lat: 43.6532, lon: -79.3832 },
  { name: "Sydney, Australia", lat: -33.8688, lon: 151.2093 },
  { name: "Singapore, Singapore", lat: 1.3521, lon: 103.8198 },
  { name: "Dubai, United Arab Emirates", lat: 25.2048, lon: 55.2708 },
  { name: "Tokyo, Japan", lat: 35.6762, lon: 139.6503 },
];

export const searchCity = async (query: string) => {
  if (!query || query.trim().length < 3) return [];
  const q = query.trim().toLowerCase();

  // 1. Race Photon + Nominatim geocoding in parallel so a slow provider never stalls autocomplete
  try {
    const qEnc = encodeURIComponent(query.trim());
    const photonReq = fetch(`https://photon.komoot.io/api/?q=${qEnc}&limit=8`, {
      signal: AbortSignal.timeout(4000),
    }).then(async (res) => {
      if (!res.ok) throw new Error(`Photon ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data?.features) || data.features.length === 0) {
        throw new Error("Photon empty");
      }
      return data.features.map((feature: any) => {
        const props = feature.properties || {};
        const coords = feature.geometry?.coordinates || [0, 0];
        const parts = [props.name, props.state, props.country].filter(Boolean);
        return {
          name: parts.join(", "),
          lat: Number(coords[1]),
          lon: Number(coords[0]),
        };
      });
    });

    const nominatimReq = fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=8&q=${qEnc}`,
      { signal: AbortSignal.timeout(4000) },
    ).then(async (res) => {
      if (!res.ok) throw new Error(`Nominatim ${res.status}`);
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length === 0) {
        throw new Error("Nominatim empty");
      }
      return rows.map((r: any) => ({
        name: String(r.display_name || query),
        lat: Number(r.lat),
        lon: Number(r.lon),
      }));
    });

    return await Promise.any([photonReq, nominatimReq]);
  } catch (err) {
    console.warn("Live geocoding failed, attempting backend/offline fallback:", err);
  }

  // 3. Seamless fallback to backend /search_city
  try {
    const res = await fetch(`${API_BASE}/search_city?q=${encodeURIComponent(query.trim())}`, {
      headers: getHeaders(),
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        return rows.map((r: any) => ({
          ...r,
          timezone: r.timezone ?? r.timezone_offset_hours,
        }));
      }
    }
  } catch {
    // Offline fallback below
  }

  // 3. Built-in offline major cities fallback
  return OFFLINE_CITIES.filter((c) => c.name.toLowerCase().includes(q));
};

export const calculateChart = async (data: any) => {
  if (isClient) {
    try {
      const { computeClientChart } = await import("../../lib/ephemeris/engine");
      const localResult = await computeClientChart(data);
      if (localResult && localResult.ascendant) {
        return localResult;
      }
    } catch (clientErr) {
      console.warn("Client-side jyotish-wasm failed, falling back to backend:", clientErr);
    }
  }

  const res = await fetch(`${API_BASE}/calculate_chart`, {
    method: "POST",
    headers: getHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    let errorDetail = "Calculation failed";
    try {
      const errJson = await res.json();
      if (errJson?.detail) errorDetail = errJson.detail;
    } catch {}
    const err: any = new Error(errorDetail);
    err.response = res;
    throw err;
  }
  return res.json();
};

// --- SSE Stream Reader (shared by chat and report) ---
async function readSSEStream(
  response: Response,
  onChunk: (text: string) => void,
  onDone?: () => void,
  onError?: (msg: string) => void,
  onStatus?: (status: string) => void,
) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";

  const processBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    let dataPayload = "";
    for (const line of lines) {
      const trimmed = line.trimStart();
      if (trimmed.startsWith("data:")) {
        const val = trimmed.slice(5).trim();
        dataPayload += (dataPayload ? "\n" : "") + val;
      }
    }
    if (!dataPayload) return;
    try {
      const payload = JSON.parse(dataPayload);
      if (payload.status) {
        onStatus?.(payload.status);
      } else if (payload.text) {
        onChunk(payload.text);
      } else if (payload.done) {
        onDone?.();
      } else if (payload.error) {
        onError?.(payload.error);
      }
    } catch (err) {
      console.error("Malformed SSE payload parsing failed:", dataPayload, err);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    let pos: number;
    while ((pos = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, pos);
      buffer = buffer.slice(pos + 2);
      processBlock(block);
    }
  }

  // Flush remaining buffer if present
  if (buffer.trim()) {
    processBlock(buffer);
  }
}

export const generateReportStream = async (
  payload: any,
  onChunk: (text: string) => void,
  onDone?: () => void,
  onError?: (msg: string) => void,
) => {
  const aiPayload = sanitizeChartForAi(payload);
  const res = await fetch(`${API_BASE}/generate_report`, {
    method: "POST",
    headers: getHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(aiPayload),
  });
  if (!res.ok) {
    let errorDetail = "Report generation failed. Please try again.";
    try {
      const errJson = await res.json();
      if (errJson?.detail) errorDetail = errJson.detail;
      else if (errJson?.error) errorDetail = errJson.error;
    } catch {}
    if (res.status === 429 && !errorDetail.includes("limit")) {
      errorDetail = "AI request limit reached. Please wait a moment before trying again.";
    }
    onError?.(errorDetail);
    throw new Error(errorDetail);
  }
  await readSSEStream(res, onChunk, onDone, onError);
};

export const chatWithAstrologerStream = async (
  payload: any,
  onChunk: (text: string) => void,
  onDone?: () => void,
  onError?: (msg: string) => void,
  onStatus?: (status: string) => void,
) => {
  const aiPayload = {
    ...payload,
    chart_data: sanitizeChartForAi(payload?.chart_data),
  };
  const res = await fetch(`${API_BASE}/chat_with_astrologer`, {
    method: "POST",
    headers: getHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(aiPayload),
  });
  if (!res.ok) {
    let errorDetail = "Chat failed. Please try again.";
    try {
      const errJson = await res.json();
      if (errJson?.detail) errorDetail = errJson.detail;
      else if (errJson?.error) errorDetail = errJson.error;
    } catch {}
    if (res.status === 429 && !errorDetail.includes("limit")) {
      errorDetail = "AI request limit reached. Please wait a moment before trying again.";
    }
    onError?.(errorDetail);
    throw new Error(errorDetail);
  }
  await readSSEStream(res, onChunk, onDone, onError, onStatus);
};

export const calculateCompatibility = async (payload: any) => {
  if (isClient && payload?.boy && payload?.girl) {
    try {
      const { computeClientCompatibility } = await import("../../lib/ephemeris/engine");
      const localResult = await computeClientCompatibility(payload);
      if (localResult) {
        return localResult;
      }
    } catch (clientErr) {
      console.warn("Client-side jyotish-wasm compatibility failed, falling back to backend:", clientErr);
    }
  }

  const res = await fetch(`${API_BASE}/api/v1/match/compatibility`, {
    method: "POST",
    headers: getHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err: any = new Error("Compatibility calculation failed");
    err.response = res;
    throw err;
  }
  return res.json();
};

export const calculateExtraDasha = async (
  birthData: {
    date: string;
    time: string;
    city?: string;
    lat: number;
    lon: number;
    timezone?: number;
  },
  profile: any,
  system: string,
) => {
  const { computeClientExtraDasha } = await import("../../lib/ephemeris/engine");
  return computeClientExtraDasha(birthData, profile, system);
};

export const calculateTajaka = async (
  birthData: {
    date: string;
    time: string;
    city?: string;
    lat: number;
    lon: number;
    timezone?: number;
  },
  profile: any,
  targetYear: number,
) => {
  const { computeClientTajaka } = await import("../../lib/ephemeris/engine");
  return computeClientTajaka(birthData, profile, targetYear);
};

export const calculateTransits = async (payload: {
  birth_data: {
    date: string;
    time: string;
    city: string;
    lat: number;
    lon: number;
    timezone?: number;
    profile?: any;
  };
  transit_date: string;
  transit_time: string;
}) => {
  if (isClient) {
    try {
      const { computeClientTransits } = await import("../../lib/ephemeris/engine");
      const localResult = await computeClientTransits(payload);
      if (localResult && localResult.transit_planets) {
        return localResult;
      }
    } catch (clientErr) {
      console.warn("Client-side jyotish-wasm transits failed, falling back to backend:", clientErr);
    }
  }

  const res = await fetch(`${API_BASE}/calculate_transits`, {
    method: "POST",
    headers: getHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err: any = new Error("Transit calculation failed");
    err.response = res;
    throw err;
  }
  return res.json();
};

export const calculateCalendar = async (payload: {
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
}) => {
  if (isClient) {
    try {
      const { computeClientCalendar } = await import("../../lib/ephemeris/engine");
      const localResult = await computeClientCalendar(payload);
      if (localResult && localResult.days && localResult.days.length > 0) {
        return localResult;
      }
    } catch (clientErr) {
      console.warn("Client-side Calendar calculation failed, falling back to backend:", clientErr);
    }
  }

  const res = await fetch(`${API_BASE}/calculate_calendar`, {
    method: "POST",
    headers: getHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err: any = new Error("Calendar calculation failed");
    err.response = res;
    throw err;
  }
  return res.json();
};

export interface TarabalaInfo {
  janma_nakshatra: string;
  transit_nakshatra: string;
  tara_number: number;
  tara_name: string;
  is_favorable: boolean;
  description: string;
}

export interface ChandrabalaInfo {
  janma_sign: string;
  transit_sign: string;
  house_from_moon: number;
  is_favorable: boolean;
  description: string;
}

export interface MuhurthaRequest {
  date: string; // DD/MM/YYYY
  time: string; // HH:MM
  lat: number;
  lon: number;
  timezone: number;
  activity: string; // travel, business, marriage, property, medical, general
  direction?: string; // east, west, north, south
  birth_moon_nakshatra?: string;
  birth_moon_sign?: string;
}

export interface MuhurthaResponse {
  activity: string;
  score: number;
  quality: string;
  is_auspicious: boolean;
  date: string;
  time: string;
  panchanga?: any;
  slots?: any;
  disha_shoola?: any;
  tarabala?: TarabalaInfo;
  chandrabala?: ChandrabalaInfo;
  positive_factors?: string[];
  negative_factors?: string[];
  reasons: string[];
  rules_applied: string[];
  recommendation: string;
  active_rahu_kalam: boolean;
  in_abhijit: boolean;
  in_brahma_muhurta: boolean;
  shoola_warning?: string;
  shoola_mitigation?: string;
}

export const calculateMuhurtha = async (payload: MuhurthaRequest): Promise<MuhurthaResponse> => {
  if (isClient) {
    try {
      const { computeClientMuhurtha } = await import("../../lib/ephemeris/engine");
      const localResult = await computeClientMuhurtha(payload);
      if (localResult && localResult.recommendation) {
        return localResult;
      }
    } catch (clientErr) {
      console.warn("Client-side jyotish-wasm muhurtha failed, falling back to backend:", clientErr);
    }
  }

  const res = await fetch(`${API_BASE}/calculate_muhurtha`, {
    method: "POST",
    headers: getHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let errorDetail = "Muhurtha calculation failed";
    try {
      const errJson = await res.json();
      if (errJson?.detail) errorDetail = errJson.detail;
    } catch {}
    const err: any = new Error(errorDetail);
    err.response = res;
    throw err;
  }
  return res.json();
};
