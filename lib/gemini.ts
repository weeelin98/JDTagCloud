import { GoogleGenerativeAI } from "@google/generative-ai";

export interface TechKeyword {
  text: string;
  value: number;
}

const SYSTEM_INSTRUCTION = `You are a professional technical recruiting assistant. Extract technical keywords from the job description (JD) the user provides.

Strict filtering rules:
- INCLUDE ONLY: programming languages, frameworks, databases, cloud platforms, middleware, data/streaming systems, observability tools, and common infrastructure (e.g. React, Go, Kubernetes, Redis, AWS, Kafka, Flink, Spark).
- EXCLUDE: soft skills (communication, leadership), generic praise (good coding style, fast learner), education requirements, years of experience, vague phrases.

Output rules:
- Return ONLY a valid JSON array, no markdown fences, no commentary before or after.
- Format: [{"text": "AWS", "value": 10}, {"text": "Kafka", "value": 8}]
- "value" must be a positive integer representing frequency-like importance derived ONLY from this JD (roughly proportional to how strongly or often the technology appears). Do not invent technologies not grounded in the text. If uncertain, omit rather than guess.`;

function stripJsonFences(raw: string): string {
  let s = raw.trim();
  const block = /^```(?:json)?\r?\n?([\s\S]*?)\r?\n?```$/im;
  const m = s.match(block);
  if (m) return m[1].trim();
  if (s.startsWith("```")) {
    s = s.replace(/^```(?:json)?\r?\n?/, "").replace(/\r?\n?```$/, "");
  }
  return s.trim();
}

function extractJsonArrayString(raw: string): string {
  const stripped = stripJsonFences(raw);
  const start = stripped.indexOf("[");
  const end = stripped.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Model response did not contain a JSON array.");
  }
  return stripped.slice(start, end + 1);
}

function validateKeywords(parsed: unknown): TechKeyword[] {
  if (!Array.isArray(parsed)) {
    throw new Error("Expected a JSON array of keywords.");
  }
  const out: TechKeyword[] = [];
  for (const item of parsed) {
    if (
      item &&
      typeof item === "object" &&
      "text" in item &&
      "value" in item &&
      typeof (item as { text: unknown }).text === "string" &&
      typeof (item as { value: unknown }).value === "number"
    ) {
      const text = (item as { text: string }).text.trim();
      const value = (item as { value: number }).value;
      if (text.length === 0 || !Number.isFinite(value) || value <= 0) continue;
      out.push({ text, value });
    }
  }
  return out;
}

export function parseTechKeywordsFromModelText(raw: string): TechKeyword[] {
  let jsonStr: string;
  try {
    jsonStr = extractJsonArrayString(raw);
  } catch (e) {
    const snippet =
      raw.length > 400 ? `${raw.slice(0, 400)}…` : raw;
    throw new Error(
      `${e instanceof Error ? e.message : "Parse error"} Raw response (truncated): ${snippet}`
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    const snippet =
      raw.length > 400 ? `${raw.slice(0, 400)}…` : raw;
    throw new Error(`Invalid JSON. Raw response (truncated): ${snippet}`);
  }
  return validateKeywords(parsed);
}

export async function analyzeJdWithGemini(
  apiKey: string,
  jd: string,
  modelId: GeminiModelId
): Promise<TechKeyword[]> {
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: modelId,
    systemInstruction: SYSTEM_INSTRUCTION,
  });

  const result = await model.generateContent({
    contents: [
      {
        role: "user",
        parts: [{ text: `Job description:\n\n${jd}` }],
      },
    ],
  });

  const response = result.response;
  const text = response.text();
  return parseTechKeywordsFromModelText(text);
}

export const GEMINI_MODELS = [
  { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash" },
  { id: "gemini-1.5-flash", label: "Gemini 1.5 Flash" },
  { id: "gemini-1.5-pro", label: "Gemini 1.5 Pro" },
] as const;

export type GeminiModelId = (typeof GEMINI_MODELS)[number]["id"];

export const DEFAULT_MODEL_ID: GeminiModelId = GEMINI_MODELS[0].id;

export function isGeminiModelId(id: string): id is GeminiModelId {
  return GEMINI_MODELS.some((m) => m.id === id);
}
