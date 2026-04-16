"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { TagCloud } from "react-tagcloud";
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  DEFAULT_MODEL_ID,
  filterCandidatesWithGemini,
  GEMINI_MODELS,
  isGeminiModelId,
  isQuotaOrRateLimitError,
  type GeminiModelId,
  type TechKeyword,
} from "@/lib/gemini";
import {
  candidatesForGemini,
  extractAllCandidates,
  mergeFilteredWithAllowedCounts,
} from "@/lib/extractCandidates";
import { cn } from "@/lib/cn";

const STORAGE_KEY = "jd-tech-scanner-gemini-key";
const STORAGE_MODEL_KEY = "jd-tech-scanner-gemini-model";
const STORAGE_USE_AI_KEY = "jd-tech-scanner-use-ai-filter";

const TAG_COLORS = [
  "#38bdf8",
  "#818cf8",
  "#a78bfa",
  "#22d3ee",
  "#60a5fa",
  "#c084fc",
  "#2dd4bf",
];

export function JdScanner() {
  const [apiKey, setApiKey] = useState("");
  const [keySectionOpen, setKeySectionOpen] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [modelId, setModelId] = useState<GeminiModelId>(DEFAULT_MODEL_ID);
  const [useAiFilter, setUseAiFilter] = useState(true);
  const [jd, setJd] = useState("");
  const [tags, setTags] = useState<TechKeyword[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [lastRunOk, setLastRunOk] = useState(false);

  useEffect(() => {
    try {
      const k = localStorage.getItem(STORAGE_KEY);
      if (k) setApiKey(k);
      const m = localStorage.getItem(STORAGE_MODEL_KEY);
      if (m && isGeminiModelId(m)) {
        setModelId(m);
      } else if (m) {
        localStorage.setItem(STORAGE_MODEL_KEY, DEFAULT_MODEL_ID);
        setModelId(DEFAULT_MODEL_ID);
      }
      const ai = localStorage.getItem(STORAGE_USE_AI_KEY);
      if (ai === "0") setUseAiFilter(false);
      if (ai === "1") setUseAiFilter(true);
    } catch {
      /* ignore */
    }
  }, []);

  const persistKey = useCallback((value: string) => {
    setApiKey(value);
    try {
      if (value) localStorage.setItem(STORAGE_KEY, value);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const persistModel = useCallback((id: GeminiModelId) => {
    setModelId(id);
    try {
      localStorage.setItem(STORAGE_MODEL_KEY, id);
    } catch {
      /* ignore */
    }
  }, []);

  const persistUseAi = useCallback((on: boolean) => {
    setUseAiFilter(on);
    try {
      localStorage.setItem(STORAGE_USE_AI_KEY, on ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, []);

  const cloudTags = useMemo(
    () =>
      tags.map((t, i) => ({
        value: t.text,
        count: t.value,
        color: TAG_COLORS[i % TAG_COLORS.length],
      })),
    [tags]
  );

  const onAnalyze = async () => {
    setError(null);
    setWarning(null);
    const trimmed = jd.trim();
    if (!trimmed) {
      setError("Please paste a job description before analyzing.");
      return;
    }

    if (useAiFilter && !apiKey.trim()) {
      setError(
        'Turn on "Use AI to filter soft-skill noise" requires a Gemini API key, or disable the toggle for local-only word frequencies.'
      );
      setKeySectionOpen(true);
      return;
    }

    setLoading(true);
    setLastRunOk(false);

    try {
      const localAll = extractAllCandidates(trimmed);
      if (localAll.length === 0) {
        setTags([]);
        setError(
          "No candidate phrases were extracted locally. Try a longer JD with more technical terms."
        );
        setLastRunOk(true);
        return;
      }

      if (!useAiFilter) {
        setTags(localAll);
        setError(null);
        setLastRunOk(true);
        return;
      }

      const subset = candidatesForGemini(localAll);
      const excerpt = trimmed.slice(0, 600);

      try {
        const rawFiltered = await filterCandidatesWithGemini(
          apiKey.trim(),
          modelId,
          subset,
          { jdExcerpt: excerpt }
        );
        const merged = mergeFilteredWithAllowedCounts(rawFiltered, subset);
        setTags(merged);
        setError(null);
        setLastRunOk(true);
      } catch (e) {
        if (isQuotaOrRateLimitError(e)) {
          setTags(localAll);
          setError(null);
          setWarning(
            "Gemini quota or rate limit hit (429). Showing local word frequencies only — no AI noise filter. Wait and retry, try 2.5 Flash-Lite in the model menu, or turn off the AI filter to save quota."
          );
          setLastRunOk(true);
        } else {
          const msg =
            e instanceof Error
              ? e.message
              : "Something went wrong while calling the Gemini API.";
          setError(msg);
          setTags([]);
          setLastRunOk(false);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-7xl flex-col px-4 py-6 sm:px-6">
      <header className="mb-6 border-b border-zinc-800 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-7 w-7 text-sky-400" aria-hidden />
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
                JD Tech Scanner
              </h1>
              <p className="text-sm text-zinc-500">
                Local keyword frequencies + optional Gemini filter — tag cloud
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setKeySectionOpen((o) => !o)}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
              "border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
            )}
          >
            <KeyRound className="h-4 w-4" />
            API key & model
            {keySectionOpen ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>

        {keySectionOpen && (
          <div className="mt-4 flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-950/80 p-4 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label
                htmlFor="gemini-key"
                className="mb-1 block text-xs font-medium uppercase tracking-wide text-zinc-500"
              >
                Gemini API key
              </label>
              <div className="flex gap-2">
                <input
                  id="gemini-key"
                  type={showKey ? "text" : "password"}
                  autoComplete="off"
                  value={apiKey}
                  onChange={(e) => persistKey(e.target.value)}
                  placeholder="Paste your key (stored locally in this browser)"
                  className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  className="shrink-0 rounded-md border border-zinc-700 p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                >
                  {showKey ? (
                    <EyeOff className="h-5 w-5" />
                  ) : (
                    <Eye className="h-5 w-5" />
                  )}
                </button>
              </div>
            </div>
            <div className="w-full sm:w-56">
              <label
                htmlFor="gemini-model"
                className="mb-1 block text-xs font-medium uppercase tracking-wide text-zinc-500"
              >
                Model
              </label>
              <select
                id="gemini-model"
                value={modelId}
                onChange={(e) => {
                  const v = e.target.value;
                  if (isGeminiModelId(v)) persistModel(v);
                }}
                className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              >
                {GEMINI_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </header>

      <div className="mb-4 rounded-lg border border-zinc-800 bg-zinc-950/40 px-4 py-3">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-sky-600 focus:ring-sky-500"
            checked={useAiFilter}
            onChange={(e) => persistUseAi(e.target.checked)}
          />
          <span className="text-sm text-zinc-300">
            <span className="font-medium">Use AI to filter soft-skill noise</span>{" "}
            (recommended). A local blacklist runs first, then Gemini applies
            whitelist-style rules on a compact candidate list — not the full JD
            — to save tokens. Turn off for local-only frequencies (no API key
            needed).
          </span>
        </label>
      </div>

      <div className="grid flex-1 gap-6 lg:grid-cols-2 lg:gap-8">
        <section className="flex min-h-[320px] flex-col">
          <label
            htmlFor="jd-text"
            className="mb-2 text-sm font-medium text-zinc-300"
          >
            Job description
          </label>
          <textarea
            id="jd-text"
            value={jd}
            onChange={(e) => setJd(e.target.value)}
            placeholder="Paste the full JD here (English or Chinese). Keywords are counted locally first; AI removes HR fluff when enabled."
            className="min-h-[280px] flex-1 resize-y rounded-lg border border-zinc-800 bg-zinc-950/50 p-4 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600"
          />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onAnalyze}
              disabled={loading}
              className={cn(
                "inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium",
                "bg-sky-600 text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-60"
              )}
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Analyze
                </>
              )}
            </button>
            {loading && (
              <span className="text-sm text-zinc-500">
                {useAiFilter
                  ? "Extracting locally, then Gemini filter…"
                  : "Extracting locally…"}
              </span>
            )}
          </div>
        </section>

        <section className="flex min-h-[320px] flex-col rounded-lg border border-zinc-800 bg-zinc-950/30 p-4">
          <h2 className="mb-3 text-sm font-medium text-zinc-300">
            Tech tag cloud
          </h2>

          {warning && (
            <div
              className="mb-4 flex gap-2 rounded-md border border-amber-900/50 bg-amber-950/30 p-3 text-sm text-amber-100"
              role="status"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div className="min-w-0 break-words">{warning}</div>
            </div>
          )}

          {error && (
            <div
              className="mb-4 flex gap-2 rounded-md border border-red-900/60 bg-red-950/40 p-3 text-sm text-red-200"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
              <div className="min-w-0 break-words">{error}</div>
            </div>
          )}

          {!loading &&
            !error &&
            lastRunOk &&
            tags.length === 0 && (
              <p className="text-sm text-zinc-500">
                No keywords to display. Try a longer JD or another model.
              </p>
            )}

          {!loading && !lastRunOk && !error && tags.length === 0 && (
            <p className="text-sm text-zinc-500">
              Run an analysis: word sizes reflect local counts; with AI on,
              soft-skill phrases are removed from the list sent to the cloud.
            </p>
          )}

          {cloudTags.length > 0 && (
            <div className="flex min-h-[260px] w-full flex-1 items-center justify-center overflow-auto py-4">
              <TagCloud
                tags={cloudTags}
                minSize={14}
                maxSize={42}
                disableRandomColor
                shuffle={false}
                className="max-w-full text-center leading-relaxed"
              />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
