import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  formatCandidatesForPrompt,
  type CandidateKeyword,
} from "@/lib/extractCandidates";

export interface TechKeyword {
  text: string;
  value: number;
}

const FILTER_SYSTEM_INSTRUCTION = `You are a high-precision Technical Entity Extractor. You receive ONLY a pre-extracted list of candidate phrases from a job description (JD), with integer weights (tab-separated). The list was already filtered by a local blacklist; your job is to apply strict whitelist-style boundaries and remove remaining false positives.

KEEP only if the phrase is a concrete, interview-testable technical entity in one of these categories:
- Programming languages (e.g. Java, Python, Go, TypeScript, SQL)
- Frameworks and libraries (e.g. Spark, Flink, Spring Boot, React, FastAPI, LangChain)
- Infrastructure and tooling (e.g. Docker, Kubernetes/K8s, Terraform, Jenkins, GitHub Actions)
- Databases and middleware (e.g. PostgreSQL, Redis, Kafka, Pulsar, MongoDB, vector databases)
- Cloud platforms and named services (e.g. AWS and components like S3, SageMaker; Azure; GCP/Vertex; Databricks)
- Core technical architecture/concepts (e.g. RAG, multi-agent systems, microservices, CI/CD, ETL, MLOps, REST/gRPC APIs)

DROP all of the following even if they appear as candidates:
- Action/process verbs used as fluff: design, build, deploy, implement, collaborate, lead, develop, ownership, authorship, when they are not part of a proper product name exactly as listed
- Vague adjectives and filler: working knowledge, deep knowledge, extensive experience, familiar with, proficient in, strong, excellent, advanced, good, etc.
- Soft skills and process-only framing: communication, problem solving, mentoring, agile, scrum, coding style, documentation-only, etc.
- Education, internships, timelines: internship, undergraduate, master, PhD, summer 2026, related discipline, etc.
- Generic business narrative: business owners, capital, market strategy, societal impact, growth journey, etc.

Rules:
- Output ONLY a JSON array: [{"text": string, "value": number}, ...] with no markdown, no commentary.
- Include only KEEP items. Each "value" MUST exactly match the weight given for that phrase in the input. Prefer one output row per input line; if you merge obvious duplicate variants of the same technology into one canonical name, "value" must be the sum of their input weights.
- Do not invent technologies: every "text" must correspond to the candidate list (after canonical merge among listed variants only).
- If uncertain, DROP.`;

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
    const snippet = raw.length > 400 ? `${raw.slice(0, 400)}…` : raw;
    throw new Error(
      `${e instanceof Error ? e.message : "Parse error"} Raw response (truncated): ${snippet}`
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    const snippet = raw.length > 400 ? `${raw.slice(0, 400)}…` : raw;
    throw new Error(`Invalid JSON. Raw response (truncated): ${snippet}`);
  }
  return validateKeywords(parsed);
}

function buildFilterUserMessage(
  lines: string,
  jdExcerpt?: string
): string {
  let body = `Candidates were pre-filtered by a local blacklist; apply whitelist boundaries above and drop any remaining false positives.

Candidate phrases with local frequencies (tab-separated: text<TAB>count). Highest frequency first:

${lines}

Rules: Return JSON array only. Each "text" must be a kept technology phrase; each "value" must match the given count for that phrase (or the sum if you merged listed variants into one canonical name). Do not add phrases that are not in the list.`;

  if (jdExcerpt && jdExcerpt.trim().length > 0) {
    const ex =
      jdExcerpt.length > 800 ? `${jdExcerpt.slice(0, 800)}…` : jdExcerpt;
    body += `

JD excerpt for context (may be incomplete):
---
${ex}
---`;
  }
  return body;
}

export async function filterCandidatesWithGemini(
  apiKey: string,
  modelId: GeminiModelId,
  candidates: CandidateKeyword[],
  options?: { jdExcerpt?: string }
): Promise<TechKeyword[]> {
  if (candidates.length === 0) return [];

  const lines = formatCandidatesForPrompt(candidates);
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: modelId,
    systemInstruction: FILTER_SYSTEM_INSTRUCTION,
  });

  const userText = buildFilterUserMessage(
    lines,
    options?.jdExcerpt?.trim() || undefined
  );

  const result = await model.generateContent({
    contents: [
      {
        role: "user",
        parts: [{ text: userText }],
      },
    ],
  });

  const response = result.response;
  const text = response.text();
  return parseTechKeywordsFromModelText(text);
}

export const GEMINI_MODELS = [
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash (default)" },
  { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite" },
  {
    id: "gemini-2.0-flash",
    label: "Gemini 2.0 Flash (legacy; may hit strict free-tier limits)",
  },
] as const;

export type GeminiModelId = (typeof GEMINI_MODELS)[number]["id"];

export const DEFAULT_MODEL_ID: GeminiModelId = GEMINI_MODELS[0].id;

export function isGeminiModelId(id: string): id is GeminiModelId {
  return GEMINI_MODELS.some((m) => m.id === id);
}

export function isQuotaOrRateLimitError(e: unknown): boolean {
  const s = e instanceof Error ? e.message : String(e);
  return (
    /\b429\b/.test(s) ||
    (/quota/i.test(s) && /exceed/i.test(s)) ||
    /resource_exhausted/i.test(s)
  );
}
