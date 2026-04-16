/**
 * Deterministic local candidate extraction from JD text.
 * Frequencies are literal counts; Gemini filters noise from a capped list.
 */

import { isBlacklistedPhrase } from "@/lib/jdFilterLists";

export interface CandidateKeyword {
  text: string;
  value: number;
}

/** Max phrases sent to Gemini (sorted by frequency). */
export const MAX_CANDIDATES_FOR_AI = 120;

const MAX_PHRASE_LEN = 40;
const MIN_TOKEN_LEN = 2;
const MAX_UNIQUE = 200;

/** HR / soft-skill noise (lowercase). Not a tech allowlist. */
const STOP_UNIGRAMS = new Set(
  [
    "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for", "of",
    "as", "is", "are", "was", "were", "be", "been", "being", "with", "from",
    "by", "we", "you", "our", "your", "their", "they", "it", "its", "this",
    "that", "these", "those", "will", "would", "should", "could", "may",
    "must", "can", "have", "has", "had", "do", "does", "did", "not", "no",
    "all", "any", "some", "such", "other", "more", "most", "less", "than",
    "into", "about", "over", "under", "through", "between", "both", "each",
    "every", "strong", "excellent", "good", "great", "solid", "proven",
    "deep", "fast", "quick", "self", "team", "player", "motivated",
    "passionate", "driven", "creative", "innovative", "flexible", "adaptable",
    "able", "skills", "skill", "ability", "abilities", "experience",
    "experienced", "years", "year", "including", "preferred", "nice",
    "communication", "interpersonal", "verbal", "written", "leadership",
    "management", "manage", "collaborate", "collaboration", "stakeholder",
    "stakeholders", "client", "clients", "customer", "customers", "business",
    "degree", "bachelor", "masters", "master", "phd", "university", "college",
    "education", "graduate", "graduation", "relevant", "equivalent",
    "opportunity", "opportunities", "environment", "role", "position", "job",
    "work", "working", "join", "us", "company", "companies", "looking",
    "seeking", "hire", "hiring", "candidate", "candidates", "responsibilities",
    "responsibility", "requirements", "requirement", "description", "summary",
    "overview", "detail", "oriented", "orientated", "problem", "solving",
    "solver", "learner", "learning", "learn", "growth", "mindset", "attitude",
    "professional", "professionally", "ethics", "integrity", "reliable",
    "dependable", "organizational", "time", "deadlines", "deadline", "english",
    "mandarin", "cantonese", "language", "languages", "fluent", "fluency",
    "oral", "presentation", "presentations",
  ].map((s) => s.toLowerCase())
);

function isStopToken(lower: string): boolean {
  return STOP_UNIGRAMS.has(lower);
}

function isValidUnigram(raw: string): boolean {
  const t = raw.trim();
  if (t.length < MIN_TOKEN_LEN || t.length > MAX_PHRASE_LEN) return false;
  if (/^\d+$/.test(t)) return false;
  if (isStopToken(t.toLowerCase())) return false;
  if (!/[\w\u4e00-\u9fff]/.test(t)) return false;
  return true;
}

function phraseIsJunk(lowerPhrase: string): boolean {
  const parts = lowerPhrase.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return true;
  if (parts.every((p) => isStopToken(p))) return true;
  return false;
}

function record(
  counts: Map<string, { value: number; displays: Map<string, number> }>,
  raw: string
) {
  const trimmed = raw.trim();
  if (trimmed.length < MIN_TOKEN_LEN || trimmed.length > MAX_PHRASE_LEN)
    return;
  if (/^\d+$/.test(trimmed)) return;
  if (!/[\w\u4e00-\u9fff]/.test(trimmed)) return;
  const key = trimmed.toLowerCase();
  if (phraseIsJunk(key)) return;
  const bucket = counts.get(key) ?? { value: 0, displays: new Map() };
  bucket.value += 1;
  bucket.displays.set(trimmed, (bucket.displays.get(trimmed) ?? 0) + 1);
  counts.set(key, bucket);
}

function pickDisplay(displays: Map<string, number>): string {
  let best = "";
  let bestN = -1;
  for (const [d, n] of displays) {
    if (n > bestN || (n === bestN && d.length > best.length)) {
      best = d;
      bestN = n;
    }
  }
  return best;
}

/** Latin + tech-ish tokens (slash stacks, dotted names). */
function extractLatinTokens(text: string): string[] {
  const out: string[] = [];
  const re =
    /[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)*(?:\/[A-Za-z][A-Za-z0-9]*)+|[A-Za-z][A-Za-z0-9+.#-]{1,}/g;
  const s = text.replace(/\s+/g, " ");
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    out.push(m[0]);
  }
  return out;
}

function extractCjkWords(text: string): string[] {
  const out: string[] = [];
  try {
    const seg = new Intl.Segmenter("zh", { granularity: "word" });
    for (const { segment, isWordLike } of seg.segment(text)) {
      if (!isWordLike) continue;
      const t = segment.trim();
      if (t.length >= MIN_TOKEN_LEN && /[\u4e00-\u9fff]/.test(t)) {
        out.push(t);
      }
    }
  } catch {
    const runs = text.match(/[\u4e00-\u9fff]{2,8}/g);
    if (runs) out.push(...runs);
  }
  return out;
}

function addNgrams(
  counts: Map<string, { value: number; displays: Map<string, number> }>,
  tokens: string[],
  n: 2 | 3
) {
  for (let i = 0; i <= tokens.length - n; i++) {
    const slice = tokens.slice(i, i + n);
    const raw = slice.join(" ");
    if (raw.length > MAX_PHRASE_LEN) continue;
    const lower = raw.toLowerCase();
    if (phraseIsJunk(lower)) continue;
    if (!slice.some((t) => !isStopToken(t.toLowerCase()))) continue;
    if (!slice.every((t) => t.trim().length >= MIN_TOKEN_LEN)) continue;
    const first = slice[0].toLowerCase();
    const last = slice[slice.length - 1].toLowerCase();
    if (isStopToken(first) || isStopToken(last)) continue;
    record(counts, raw);
  }
}

function collectCounts(trimmed: string) {
  const counts = new Map<
    string,
    { value: number; displays: Map<string, number> }
  >();

  const latinTokens = extractLatinTokens(trimmed);
  const cjkTokens = /[\u4e00-\u9fff]/.test(trimmed)
    ? extractCjkWords(trimmed)
    : [];

  for (const t of latinTokens) {
    if (isValidUnigram(t)) record(counts, t);
  }
  for (const t of cjkTokens) {
    if (isValidUnigram(t)) record(counts, t);
  }

  addNgrams(counts, latinTokens, 2);
  addNgrams(counts, latinTokens, 3);
  if (cjkTokens.length >= 2) {
    addNgrams(counts, cjkTokens, 2);
    addNgrams(counts, cjkTokens, 3);
  }

  return counts;
}

function countsToSortedList(
  counts: Map<string, { value: number; displays: Map<string, number> }>
): CandidateKeyword[] {
  const list: CandidateKeyword[] = [];
  for (const [, { value, displays }] of counts) {
    if (value <= 0) continue;
    const text = pickDisplay(displays);
    if (!isValidUnigram(text) && !text.includes(" ")) continue;
    if (text.includes(" ") && phraseIsJunk(text.toLowerCase())) continue;
    if (isBlacklistedPhrase(text.toLowerCase())) continue;
    list.push({ text, value });
  }
  list.sort((a, b) => b.value - a.value || a.text.localeCompare(b.text));
  return list;
}

/** All candidates sorted by frequency (capped for performance). */
export function extractAllCandidates(jd: string): CandidateKeyword[] {
  const trimmed = jd.trim();
  if (!trimmed) return [];
  return countsToSortedList(collectCounts(trimmed)).slice(0, MAX_UNIQUE);
}

/** Subset sent to Gemini for classification. */
export function candidatesForGemini(list: CandidateKeyword[]): CandidateKeyword[] {
  return list.slice(0, MAX_CANDIDATES_FOR_AI);
}

/** Build tab-separated lines for the model (highest frequency first). */
export function formatCandidatesForPrompt(list: CandidateKeyword[]): string {
  return list.map((c) => `${c.text.replace(/\t/g, " ")}\t${c.value}`).join("\n");
}

/**
 * Keep only model rows whose normalized text appears in `allowed`; attach
 * local frequency from `allowed` (ignore model value drift).
 */
export function mergeFilteredWithAllowedCounts(
  modelRows: CandidateKeyword[],
  allowed: CandidateKeyword[]
): CandidateKeyword[] {
  const allowedMap = new Map<string, number>();
  for (const { text, value } of allowed) {
    const k = text.trim().toLowerCase();
    allowedMap.set(k, (allowedMap.get(k) ?? 0) + value);
  }

  const out: CandidateKeyword[] = [];
  const seen = new Set<string>();

  for (const row of modelRows) {
    const k = row.text.trim().toLowerCase();
    if (!allowedMap.has(k)) continue;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({
      text: row.text.trim(),
      value: allowedMap.get(k)!,
    });
  }

  out.sort((a, b) => b.value - a.value || a.text.localeCompare(b.text));
  return out;
}
