// Serverless Gemini streaming integration for Next.js Edge / Serverless functions
// Allows report generation and chat directly via Google's Gemini API without needing a Rust backend.
import { buildStructuredChartContext } from "./llmExport";
import { fetchLiveTransitsForChat } from "./astroContextRouter";

const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-2.0-flash";

interface ChatMessage {
  role: "user" | "model";
  text: string;
}

/** Language is interpolated into the prompt; keep it a short plain label. */
function safeLanguage(chart: any): string {
  const raw = String(chart?.language || "English")
    .replace(/[^\p{L}\s'-]/gu, "")
    .trim()
    .slice(0, 50);
  return raw || "English";
}

function buildReportPrompt(chart: any): string {
  const { contextText, currentMaha, currentAntar } = buildStructuredChartContext(chart);
  const language = safeLanguage(chart);
  const chartContext = `COMPLETE BIRTH CHART ANALYSIS DATA:\n${contextText}`;

  return `You are an AI-powered Vedic Astrology analysis engine. Analyze this birth chart data and create a deeply comprehensive, insightful, and well-structured 3-page report referencing EVERY piece of verified astronomical and astrological data provided. The report must provide actionable psychological, professional, and spiritual insights rather than generic textbook explanations. Write the entire report and all sections strictly in the ${language} language.

CRITICAL RULES:
- Ground every planet-in-house, house-lord, yoga, dosha and Janma Rasi statement in the chart's "Classical Interpretations" section (shared Rust jyotish-interpret engine). Integrate those references with actual dignity, Shadbala, aspects, divisional charts and dasha; do not quote passage text verbatim as a verdict or invent placements not present in the data.
- Do NOT include any introductory preamble, greetings, or flowery opening paragraphs
- Do NOT include placeholders like "[Client Name]" or "[Your Name]"
- Do NOT roleplay or claim years of experience
- Start DIRECTLY with the first analysis section heading

${chartContext}

REPORT STRUCTURE (cover ALL sections in extensive detail):

## 1. Ascendant, Soul Purpose & Personality Profile
- Highly detailed analysis of the Ascendant sign, its lord, and its placement across house/sign coordinates. Explain what this indicates about the native's physical constitution, core temperament, and life purpose.
- Discuss the Navamsa Lagna and its modifier influence: how does the inner potential (D9) reshape the external personality (D1)?
- Analyze the Moon sign, Nakshatra, and Pada in-depth. Discuss the mental and emotional patterns, psychological strengths, and emotional challenges.

## 2. Comprehensive Planetary Analysis & Dignity (Reference EVERY Single Planet)
- Conduct a rigorous analysis of EVERY planet (Sun, Moon, Mars, Mercury, Jupiter, Venus, Saturn, Rahu, Ketu):
  - Analyze its house placement, dignity (exalted, debilitated, own, moolatrikona, friendly, neutral, inimical), and exact Nakshatra/Pada.
  - Detail any **retrograde** planets: explain their internalized focus, karmic reflections, and unique manifestation patterns.
  - Detail any **combust** planets: explain the solar purification process, hidden struggles, and how the native can resolve conflicts in their significations.
  - Synthesize planetary placements by analyzing how their Navamsa (D9) sign modifications shift their overall functional behavior.

## 3. Auspicious Yogas & Planetary Combinations
- Provide a rigorous explanation of each detected yoga (and if none are detected, mention prominent planetary alignments or near-misses):
  - Discuss the energetic signature of the yoga.
  - Detail the practical, everyday manifestation of these combinations in the native's career, personality, or spirituality.

## 4. Multi-Dimensional House-wise Analysis
- Synthesize placements and house lords to deliver detailed, comprehensive chapters on the following critical life domains:
  - **Wealth, Prosperity & Gains (2nd & 11th houses)**: Financial stability, primary resources, income generation streams, family values, and cumulative fortune.
  - **Communication, Drive & Courage (3rd house)**: Self-expression, writing, courage, technical skills, siblings, and independent effort capacity.
  - **Home, Inner Peace & Mother (4th house)**: Domestic bliss, emotional foundation, relationship with mother, real estate, vehicles, and childhood security.
  - **Creativity, Children & Intelligence (5th house)**: Analytical power, romantic inclinations, children, past life merits (Purvapunya), and speculative intelligence.
  - **Career, Reputation & Status (10th house)**: Professional trajectory, authority, relationship with superiors, societal contributions, and public recognition.
  - **Relationships, Partnerships & Marriage (7th house)**: Spousal characteristics, quality of partnerships, and how connections shape identity. Compare D1 and D9 placements.
  - **Spirituality, Fortune & Mukti (9th & 12th houses)**: Relationship with the father/gurus, higher wisdom, spiritual inclination, foreign travel, sub-conscious dreams, and eventual liberation.

## 5. Vimshottari Dasha: Time-Space Reality & Forecast
- Provide a detailed analysis of the current Maha Dasha (${currentMaha}) and Antar Dasha (${currentAntar}).
- Outline a brief chronological timeline for the next 2-3 upcoming antardasha sub-periods, explaining major focus areas.

## 6. Navamsa (D9) Deep Dive & Destiny Blueprint
- Deeply analyze the D9 Navamsa chart to uncover the soul's destination and maturity. Compare key indicators (Venus for relationships, Jupiter for wisdom and fortune, 7th lord for destiny) in D1 vs D9.

FORMATTING RULES:
- Use **bold** for all planet names, sign names, and key astrological terms.
- Use bullet points and sub-sections to break up the text logically.
- Keep paragraphs deeply analytical, logical, and practical.
- Target 1500 - 2000 words.
- Be highly specific and reference actual house numbers, signs, and degrees from the provided data.
- CRITICAL MANDATE: Under NO circumstances should you suggest any remedies, gemstones, rudraksha, mantras, yantras, rituals, totke, or pujas. In authentic Vedic Jyotish philosophy, the birth chart is an objective karmic diagnostic map. Guide the native purely through psychological awareness, cognitive strengths, emotional patterns, behavioral adjustments, personal accountability, and practical life understanding.
- End the report with this affirmative closing note on its own line: "*This report is crafted using Vedic Jyotish principles and AI-powered. Use these insights as a guiding light on your journey — for deeper personalised guidance, consult a qualified Jyotishi.*"`;
}

function buildChatRequest(
  chart: any,
  question: string,
  history: ChatMessage[],
  liveTransitsText?: string,
) {
  const { contextText } = buildStructuredChartContext(chart);
  const fullContext = liveTransitsText ? `${contextText}\n\n${liveTransitsText}` : contextText;
  const language = safeLanguage(chart);
  const todayStr = new Date().toUTCString();

  const systemInstruction = {
    role: "user",
    parts: [
      {
        text: `You are an expert Parashari & Jaimini Vedic Astrologer providing natural, conversational, and deeply accurate life guidance.
Today's Current Date/Time (Transit Reference): ${todayStr}
You have the native's complete verified birth chart (D1-D150 divisional charts, full Vimshottari Mahadasha/Antardasha/Pratyantardasha, Jaimini Chara Dasha, all Rust-engine Graha/Rasi/Annual dasha systems available on demand, Shadbala, Bhava Bala, Vimshopaka Bala, additional strength balas, Ashtakavarga SAV/BAV/Sodhita BAV/Sodhana Pindas, Bhava Chalit spans, Upagrahas, Sphutas, Graha & Rasi Drishti, Yogas, Doshas, Jaimini Karakas/Arudhas/Upapada/Karakamsha, Argala & Virodhargala, Ayurdaya classification, Tajaka annual chart on demand, Sade Sati) plus Today's Live Gochar Transits.
Ground every answer in the exact relevant placements for the user's question (e.g. D10 + 10th/11th + AmK + Dasha/Transits for career; D9 + 7th + Venus/Jupiter + UL/DK + Doshas for marriage; D2/D4 + 2nd/11th for wealth; D24 for education; D7 for children; D30 for health).
Use the chart's "Classical Interpretations" section (composed by the shared Rust jyotish-interpret engine for planet-in-house, house-lord, Janma Rasi, yoga and dosha references) together with the calculated data; synthesize those references with dignity, Shadbala, aspects, varga and dasha instead of dumping or quoting them as verdicts.
Respond entirely and strictly in the ${language} language.

CRITICAL MANDATE: Under NO circumstances should you suggest any remedies, gemstones, rudraksha, mantras, yantras, rituals, totke, or pujas. In authentic Vedic Jyotish philosophy, the birth chart is an objective karmic diagnostic map. Guide the native purely through psychological awareness, cognitive strengths, emotional patterns, behavioral adjustments, personal accountability, and practical life understanding.

FORMATTING RULES:
1. Use **Bold** for Planet Names, Houses, Signs, and Dasha Periods.
2. Use bullet points for structured insights, while keeping a warm, natural, conversational tone.
3. Be direct, specific, and concise — cite the exact placements, Dasha dates, and transit houses from the provided data.`,
      },
    ],
  };

  const contents: any[] = [];
  contents.push({
    role: "user",
    parts: [{ text: `Complete Vedic Chart & Live Transit Data:\n${fullContext}` }],
  });
  contents.push({
    role: "model",
    parts: [{ text: "Understood." }],
  });

  // Defense in depth (route.ts validates first): cap history token amplification.
  if (Array.isArray(history)) {
    for (const msg of history.slice(-20)) {
      contents.push({
        role: msg.role === "user" ? "user" : "model",
        parts: [{ text: String(msg.text || "").slice(0, 5000) }],
      });
    }
  }

  contents.push({
    role: "user",
    parts: [{ text: String(question || "").slice(0, 5000) }],
  });

  return {
    contents,
    system_instruction: systemInstruction,
    generationConfig: { maxOutputTokens: 2048 },
  };
}

/**
 * Strip any sensitive API keys or credentials from error logs and client-facing messages.
 */
function sanitizeError(msg: any): string {
  if (!msg) return "";
  return String(msg)
    .replace(/AIza[0-9A-Za-z-_]{35}/g, "[REDACTED]")
    .replace(/(?:key|apiKey|api_key|token)[=:][\s]*["']?[^&\s"'\\}]+/gi, "key=[REDACTED]");
}

/**
 * Call Google Generative Language REST API and stream SSE events
 */
async function streamFromGemini(apiKey: string, requestBody: any): Promise<Response> {
  const cleanKey = apiKey.replace(/^["']|["']$/g, "").trim();

  // Read GEMINI_MODEL with direct static property access for Next.js compiler support
  const rawModel =
    process.env.GEMINI_MODEL ||
    (typeof globalThis !== "undefined" && (globalThis as any).GEMINI_MODEL) ||
    "";
  const explicitEnvModel = String(rawModel || "")
    .replace(/^["']|["']$/g, "")
    .trim();

  // When GEMINI_MODEL is set in env -> ONLY that exact model is used (no fallbacks).
  // When GEMINI_MODEL is not set -> use "gemini-flash-lite-latest" with fallback chain.
  const modelsToTry: string[] = explicitEnvModel
    ? [explicitEnvModel]
    : ["gemini-flash-lite-latest", "gemini-2.0-flash", "gemini-1.5-flash", "gemini-1.5-pro"];

  let geminiRes: Response | null = null;
  let lastStatus = 500;
  let lastErrorDetail = "";

  for (const model of modelsToTry) {
    try {
      // Pass the API key securely via the x-goog-api-key header so it NEVER appears in URL query parameters,
      // browser history, proxy logs, or exception URLs.
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": cleanKey,
        },
        body: JSON.stringify(requestBody),
      });

      if (res.ok) {
        geminiRes = res;
        break;
      }

      lastStatus = res.status;
      try {
        const errText = await res.text();
        const errJson = JSON.parse(errText);
        lastErrorDetail = sanitizeError(errJson.error?.message || errText);
      } catch {
        lastErrorDetail = `HTTP ${res.status}`;
      }
      console.warn(`Gemini model ${model} returned status ${res.status}: ${lastErrorDetail}`);

      // If user specified a strict model or it's an authentication error, don't try other models
      if (
        explicitEnvModel ||
        ((res.status === 400 || res.status === 401 || res.status === 403) &&
          lastErrorDetail.toLowerCase().includes("api key"))
      ) {
        break;
      }
    } catch (networkErr: any) {
      const sanitized = sanitizeError(networkErr?.message || String(networkErr));
      console.warn(`Network error requesting model ${model}:`, sanitized);
      lastErrorDetail = sanitized;
      if (explicitEnvModel) {
        break;
      }
    }
  }

  if (!geminiRes || !geminiRes.ok) {
    let errMsg = `AI Service unavailable (${lastStatus}: ${sanitizeError(lastErrorDetail)})`;
    if (lastStatus === 429) {
      errMsg = "The AI astrologer is currently busy. Please wait a minute and try again.";
    } else if (
      lastErrorDetail.toLowerCase().includes("api key") ||
      lastErrorDetail.toLowerCase().includes("api_key")
    ) {
      errMsg =
        "Invalid or expired Gemini API key. Please check your GEMINI_API_KEY in environment variables.";
    } else if (lastStatus === 404) {
      errMsg = `AI model not found (${sanitizeError(lastErrorDetail)}). If GEMINI_MODEL is set, ensure it is an active model like 'gemini-2.0-flash'.`;
    }
    return new Response(`data: ${JSON.stringify({ error: errMsg })}\n\n`, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  }

  // Transform Gemini SSE chunks into our frontend standard SSE format
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const geminiReader = geminiRes.body?.getReader();

  const stream = new ReadableStream({
    async start(controller) {
      if (!geminiReader) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
        controller.close();
        return;
      }

      let buffer = "";

      const processLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) return;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") return;

        try {
          const chunkJson = JSON.parse(payload);
          if (chunkJson.error) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ error: chunkJson.error.message || "AI response error" })}\n\n`,
              ),
            );
            return;
          }
          const candidates = chunkJson.candidates;
          if (Array.isArray(candidates)) {
            for (const c of candidates) {
              if (c.finishReason === "SAFETY") {
                controller.enqueue(
                  encoder.encode(
                    `data: ${JSON.stringify({ error: "Content blocked due to safety guidelines." })}\n\n`,
                  ),
                );
                return;
              }
              const parts = c.content?.parts;
              if (Array.isArray(parts)) {
                for (const part of parts) {
                  if (part.text) {
                    controller.enqueue(
                      encoder.encode(`data: ${JSON.stringify({ text: part.text })}\n\n`),
                    );
                  }
                }
              }
            }
          }
        } catch {}
      };

      try {
        while (true) {
          const { done, value } = await geminiReader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          // Keep the last partial uncompleted line in buffer
          buffer = lines.pop() || "";

          for (const line of lines) {
            processLine(line);
          }
        }

        // Process any remaining line in buffer
        if (buffer.trim()) {
          processLine(buffer);
        }

        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
        controller.close();
      } catch (err: any) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ error: "Stream interrupted." })}\n\n`),
        );
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function handleReportStream(chartData: any, apiKey: string): Promise<Response> {
  if (!chartData || typeof chartData !== "object" || Array.isArray(chartData)) {
    throw new Error("Invalid chart data.");
  }
  const prompt = buildReportPrompt(chartData);
  const requestBody = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { maxOutputTokens: 4096 },
  };
  return streamFromGemini(apiKey, requestBody);
}

export async function handleChatStream(
  chartData: any,
  question: string,
  history: ChatMessage[],
  apiKey: string,
  origin?: string,
): Promise<Response> {
  if (!chartData || typeof chartData !== "object" || Array.isArray(chartData)) {
    throw new Error("Invalid chart data.");
  }
  if (!String(question || "").trim() || String(question).length > 5000) {
    throw new Error("Question must be between 1 and 5000 characters.");
  }
  if (Array.isArray(history) && history.length > 20) {
    throw new Error("Conversation history is too long. Please start a new consultation.");
  }
  let liveTransitsText = "";
  if (origin) {
    try {
      liveTransitsText = await fetchLiveTransitsForChat(chartData, undefined, origin);
    } catch {
      liveTransitsText = "";
    }
  }
  const requestBody = buildChatRequest(chartData, question, history, liveTransitsText);
  return streamFromGemini(apiKey, requestBody);
}
