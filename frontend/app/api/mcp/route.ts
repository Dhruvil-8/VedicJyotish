import type { NextRequest } from "next/server";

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
			"Calculate a complete Parashari Vedic Astrology Kundli (D1-D60 divisional charts, Shadbala, Ashtakavarga, Vimshottari & Chara Dasha, Yogas, Panchanga) using Swiss Ephemeris.",
		inputSchema: {
			type: "object",
			required: ["date", "time", "lat", "lon"],
			properties: {
				date: {
					type: "string",
					description: "Birth date in DD/MM/YYYY format",
				},
				time: {
					type: "string",
					description: "Birth time in HH:MM (24h) format",
				},
				lat: { type: "number", description: "Latitude in decimal degrees" },
				lon: { type: "number", description: "Longitude in decimal degrees" },
				timezone: {
					type: "number",
					description: "UTC offset in hours (e.g. 5.5 for IST)",
				},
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
		description: "Resolve a city name to latitude and longitude coordinates.",
		inputSchema: {
			type: "object",
			required: ["query"],
			properties: {
				query: {
					type: "string",
					description: "City name (at least 3 characters)",
				},
			},
		},
	},
];

function getBackendUrl(): string {
	const raw =
		process.env.BACKEND_URL ||
		process.env.NEXT_PUBLIC_API_URL ||
		(typeof globalThis !== "undefined" && (globalThis as any).BACKEND_URL) ||
		"http://127.0.0.1:7860";
	return String(raw).replace(/\/+$/, "");
}

function getServerApiKey(): string {
	const raw =
		process.env.API_SECRET_KEY ||
		process.env.BACKEND_API_KEY ||
		(typeof globalThis !== "undefined" && (globalThis as any).API_SECRET_KEY) ||
		"";
	return String(raw)
		.replace(/^["']|["']$/g, "")
		.trim();
}

function rpcOk(id: string | number | null | undefined, result: any): Response {
	return new Response(
		JSON.stringify({ jsonrpc: "2.0", id: id ?? null, result }),
		{
			status: 200,
			headers: { "content-type": "application/json" },
		},
	);
}

function rpcErr(
	id: string | number | null | undefined,
	code: number,
	message: string,
): Response {
	return new Response(
		JSON.stringify({
			jsonrpc: "2.0",
			id: id ?? null,
			error: { code, message },
		}),
		{ status: 200, headers: { "content-type": "application/json" } },
	);
}

async function callBackend(path: string, body?: any): Promise<any> {
	const backendUrl = getBackendUrl();
	const headers: Record<string, string> = {
		"content-type": "application/json",
	};
	const apiKey = getServerApiKey();
	if (apiKey) headers["X-API-Key"] = apiKey;

	const res = await fetch(`${backendUrl}${path}`, {
		method: body ? "POST" : "GET",
		headers,
		body: body ? JSON.stringify(body) : undefined,
	});
	if (!res.ok) {
		throw new Error(`Backend returned HTTP ${res.status}`);
	}
	return res.json();
}

export async function GET(req: NextRequest) {
	const origin = new URL(req.url).origin;
	return new Response(
		JSON.stringify(
			{
				name: "vedic-jyotish-mcp",
				version: "1.0.0",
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
			serverInfo: { name: "vedic-jyotish-mcp", version: "1.0.0" },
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

		try {
			let data: any;
			if (toolName === "search_city") {
				const q = String(args.query || "").trim();
				const photon = await fetch(
					`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5`,
				);
				if (photon.ok) {
					const pj = await photon.json();
					data = (pj.features || []).map((f: any) => ({
						name: [
							f.properties?.name,
							f.properties?.state,
							f.properties?.country,
						]
							.filter(Boolean)
							.join(", "),
						lat: f.geometry?.coordinates?.[1],
						lon: f.geometry?.coordinates?.[0],
					}));
				} else {
					data = await callBackend(
						`/search_city?query=${encodeURIComponent(q)}`,
					);
				}
			} else if (toolName === "calculate_chart") {
				data = await callBackend("/calculate_chart", args);
			} else if (toolName === "calculate_compatibility") {
				data = await callBackend("/api/v1/match/compatibility", args);
			} else if (toolName === "calculate_transits") {
				data = await callBackend("/calculate_transits", args);
			} else if (toolName === "calculate_muhurtha") {
				data = await callBackend("/calculate_muhurtha", args);
			} else {
				return rpcErr(id, -32601, `Unknown tool: ${toolName}`);
			}

			return rpcOk(id, {
				content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
			});
		} catch (err: any) {
			return rpcOk(id, {
				isError: true,
				content: [
					{
						type: "text",
						text: String(err?.message || "Tool execution failed"),
					},
				],
			});
		}
	}

	return rpcErr(id, -32601, `Method not found: ${method}`);
}
