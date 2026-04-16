/**
 * Extended local blacklist beyond tokenizer stopwords.
 * Whole-token / phrase matching only (lowercase).
 */

/** Action verbs and obvious non-tech HR tokens (whole-token match). */
export const BLACKLIST_UNIGRAMS = new Set(
  [
    "design",
    "build",
    "deploy",
    "implement",
    "collaborate",
    "lead",
    "develop",
    "authorship",
    "ownership",
    "mentoring",
    "internship",
    "internships",
    "undergraduate",
    "phd",
    "startups",
    "startup",
    "capital",
    "societal",
    "impact",
    "journey",
    "strategy",
    "owners",
    "agile",
    "scrum",
    "documentation",
    "knowledge",
    "working",
    "deep",
    "extensive",
    "familiar",
    "understanding",
    "proficient",
    "advanced",
    "excellent",
    "discipline",
  ].map((s) => s.toLowerCase())
);

/** Multi-word HR / filler (lowercase, single spaces). */
export const BLACKLIST_PHRASES = new Set(
  [
    "working knowledge",
    "deep knowledge",
    "extensive experience",
    "familiar with",
    "understanding of",
    "strong interest",
    "strong interest in",
    "proficient in",
    "good coding",
    "coding style",
    "problem solving",
    "cross functional",
    "cross-functional",
    "related discipline",
    "technical discipline",
    "business owners",
    "market strategy",
    "growth journey",
    "societal impact",
    "logical thinking",
    "mathematical solutions",
    "summer 2026",
    "summer 2025",
    "summer 2027",
    "nice to have",
    "years of experience",
    "year of experience",
    "fast learner",
    "team player",
    "self motivated",
    "self-motivated",
    "soft skills",
    "communication skills",
  ].map((s) => s.toLowerCase().replace(/\s+/g, " ").trim())
);

function normalizePhrase(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * True if this candidate should be dropped before Gemini / local-only cloud.
 * Uses whole-token checks for unigrams and 2–3 gram phrase checks.
 */
export function isBlacklistedPhrase(lower: string): boolean {
  const norm = normalizePhrase(lower);
  if (norm.length === 0) return true;
  if (BLACKLIST_PHRASES.has(norm)) return true;

  const tokens = norm.split(" ").filter(Boolean);

  for (const t of tokens) {
    const bare = t.replace(/[^a-z0-9+.#/-]/gi, "");
    if (bare.length >= 2 && BLACKLIST_UNIGRAMS.has(bare)) return true;
  }

  for (let i = 0; i < tokens.length - 1; i++) {
    const bi = normalizePhrase(`${tokens[i]} ${tokens[i + 1]}`);
    if (BLACKLIST_PHRASES.has(bi)) return true;
  }
  for (let i = 0; i < tokens.length - 2; i++) {
    const tri = normalizePhrase(
      `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`
    );
    if (BLACKLIST_PHRASES.has(tri)) return true;
  }

  for (const phrase of BLACKLIST_PHRASES) {
    if (phrase.length > 3 && norm.includes(phrase)) return true;
  }

  return false;
}
