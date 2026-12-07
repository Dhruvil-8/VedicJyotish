import type { NextRequest } from "next/server";
import {
  computeClientChart,
  computeClientGunaMilan,
  computeClientMuhurtha,
  computeClientTransits,
  setPrecompiledWasmModules,
  setWasmBaseUrl,
} from "@/app/lib/ephemeris/engine";
// @ts-expect-error Next.js Edge Runtime bundles ?module imports as WebAssembly.Module
import sweWasmModule from "../../../public/swisseph.wasm?module";
// @ts-expect-error Next.js Edge Runtime bundles ?module imports as WebAssembly.Module
import vedicWasmModule from "../../../public/vedic_wasm_bg.wasm?module";

export const runtime = "edge";

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
}

const MCP_TOOLS = [
  {
    name: "calculate_chart",
    description:
      "Calculate a complete Parashari Vedic Astrology Kundli (D1-D60 divisional charts, Shadbala, Ashtakavarga, Vimshottari & Chara Dasha, Yogas, Panchanga) using Swiss Ephemeris + vedic_wasm.",
    inputSchema: {
      type: "object",
      required: ["date", "time", "lat", "lon"],
      properties: {
        date: { type: "string", description: "Birth date in DD/MM/YYYY format" },
        time: { type: "string", description: "Birth time in HH:MM (24h) format" },
        lat: { type: "number", description: "Latitude in decimal degrees" },
        lon: { type: "number", description: "Longitude in decimal degrees" },
        timezone: { type: "number", description: "UTC offset in hours (e.g. 5.5 for IST)" },
        city: { type: "string", description: "Optional city name" },
      },
    },
  },
  {
    name: "calculate_compatibility",
    description:
      "Calculate Ashtakoota / Dashakoota Guna Milan marriage compatibility score between two Moon Nakshatras.",
    inputSchema: {
      type: "object",
      required: ["boy_nakshatra", "boy_pada", "girl_nakshatra", "girl_pada"],
      properties: {
        boy_nakshatra: { type: "integer", minimum: 1, maximum: 27 },
        boy_pada: { type: "integer", minimum: 1, maximum: 4 },
        girl_nakshatra: { type: "integer", minimum: 1, maximum: 27 },
        girl_pada: { type: "integer", minimum: 1, maximum: 4 },
        method: { type: "string", enum: ["ashtakoota", "dashakoota"] },
      },
    },
  },
  {
    name: "calculate_transits",
    description:
      "Evaluate planetary Gochara transits from natal Lagna & Moon sign, including Sade Sati and combustion.",
    inputSchema: {
      type: "object",
      required: ["birth_data", "transit_date", "transit_time"],
      properties: {
        birth_data: {
          type: "object",
          required: ["date", "time", "lat", "lon"],
          properties: {
            date: { type: "string" },
            time: { type: "string" },
            lat: { type: "number" },
            lon: { type: "number" },
            timezone: { type: "number" },
          },
        },
        transit_date: { type: "string", description: "DD/MM/YYYY" },
        transit_time: { type: "string", description: "HH:MM" },
      },
    },
  },
  {
    name: "calculate_muhurtha",
    description:
      "Calculate auspicious Muhurtha electional astrology timing, Hora, Choghadiya, and Tarabala/Chandrabala.",
    inputSchema: {
      type: "object",
      required: ["date", "time", "lat", "lon"],
      properties: {
        date: { type: "string", description: "DD/MM/YYYY" },
        time: { type: "string", description: "HH:MM" },
        lat: { type: "number" },
        lon: { type: "number" },
        timezone: { type: "number" },
        activity: { type: "string" },
      },
    },
  },
  {
    name: "search_city",
    description: "Resolve a city name to latitude and longitude coordinates via Photon.",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: { type: "string", description: "City name (at least 3 characters)" },
      },
    },
  },
];

function rpcOk(id: string | number | null | undefined, result: any): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: id ?? null, result }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function rpcErr(id: string | number | null | undefined, code: number, message: string): Response {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

export async function GET(req: NextRequest) {
  const origin = new URL(req.url).origin;
  return new Response(
    JSON.stringify(
      {
        name: "vedic-jyotish-mcp",
        version: "2.0.0",
        engine: "swisseph.wasm + vedic_wasm (zero backend dependency)",
        protocol: "Model Context Protocol (JSON-RPC 2.0 over HTTP POST)",
        endpoint: `${origin}/api/mcp`,
        tools: MCP_TOOLS.map((t) => t.name),
      },
      null,
      2,
    ),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

export async function POST(req: NextRequest) {
  let payload: JsonRpcRequest;
  try {
    payload = await req.json();
  } catch {
    return rpcErr(null, -32700, "Parse error");
  }

  const { id, method, params } = payload;

  if (method === "initialize") {
    return rpcOk(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "vedic-jyotish-mcp", version: "2.0.0" },
    });
  }

  if (method === "notifications/initialized") {
    return rpcOk(id, {});
  }

  if (method === "tools/list") {
    return rpcOk(id, { tools: MCP_TOOLS });
  }

  if (method === "tools/call") {
    const toolName = String(params?.name || "");
    const args = (params?.arguments || {}) as Record<string, any>;
    const origin = new URL(req.url).origin;
    setPrecompiledWasmModules({ swisseph: sweWasmModule, vedic: vedicWasmModule });
    setWasmBaseUrl(origin);

    try {
      let data: any;
      if (toolName === "search_city") {
        const q = String(args.query || "").trim();
        const photon = await fetch(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5`,
        );
        if (!photon.ok) {
          throw new Error(`Geocoding service returned HTTP ${photon.status}`);
        }
        const pj = await photon.json();
        data = (pj.features || []).map((f: any) => ({
          name: [f.properties?.name, f.properties?.state, f.properties?.country]
            .filter(Boolean)
            .join(", "),
          lat: f.geometry?.coordinates?.[1],
          lon: f.geometry?.coordinates?.[0],
        }));
      } else if (toolName === "calculate_chart") {
        data = await computeClientChart({
          date: args.date,
          time: args.time,
          lat: Number(args.lat),
          lon: Number(args.lon),
          timezone: args.timezone != null ? Number(args.timezone) : 5.5,
          city: args.city || "",
          profile: args.profile,
        });
      } else if (toolName === "calculate_compatibility") {
        data = await computeClientGunaMilan(
          Number(args.boy_nakshatra),
          Number(args.boy_pada),
          Number(args.girl_nakshatra),
          Number(args.girl_pada),
          String(args.method || "ashtakoota"),
        );
      } else if (toolName === "calculate_transits") {
        data = await computeClientTransits({
          birth_data: args.birth_data,
          transit_date: String(args.transit_date),
          transit_time: String(args.transit_time),
        });
      } else if (toolName === "calculate_muhurtha") {
        data = await computeClientMuhurtha({
          date: args.date,
          time: args.time,
          lat: Number(args.lat),
          lon: Number(args.lon),
          timezone: args.timezone != null ? Number(args.timezone) : 5.5,
          activity: args.activity || "general",
        });
      } else {
        return rpcErr(id, -32601, `Unknown tool: ${toolName}`);
      }

      return rpcOk(id, {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      });
    } catch (err: any) {
      return rpcOk(id, {
        isError: true,
        content: [{ type: "text", text: String(err?.message || "Tool execution failed") }],
      });
    }
  }

  return rpcErr(id, -32601, `Method not found: ${method}`);
}
