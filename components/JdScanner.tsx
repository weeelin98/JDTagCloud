"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { TagCloud } from "react-tagcloud";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  analyzeJdWithGemini,
  DEFAULT_MODEL_ID,
  GEMINI_MODELS,
  isGeminiModelId,
  type GeminiModelId,
  type TechKeyword,
} from "@/lib/gemini";
import { cn } from "@/lib/cn";

const STORAGE_KEY = "jd-tech-scanner-gemini-key";
const STORAGE_MODEL_KEY = "jd-tech-scanner-gemini-model";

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
  const [jd, setJd] = useState("");
  const [tags, setTags] = useState<TechKeyword[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRunOk, setLastRunOk] = useState(false);

  useEffect(() => {
    try {
      const k = localStorage.getItem(STORAGE_KEY);
      if (k) setApiKey(k);
      const m = localStorage.getItem(STORAGE_MODEL_KEY);
      if (m && isGeminiModelId(m)) setModelId(m);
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
    const trimmed = jd.trim();
    if (!trimmed) {
      setError("Please paste a job description before analyzing.");
      return;
    }
    if (!apiKey.trim()) {
      setError("Please enter your Gemini API key in the section above.");
      setKeySectionOpen(true);
      return;
    }

    setLoading(true);
    setLastRunOk(false);
    try {
      const result = await analyzeJdWithGemini(apiKey.trim(), trimmed, modelId);
      setTags(result);
      setError(null);
      setLastRunOk(true);
    } catch (e) {
      const msg =
        e instanceof Error
          ? e.message
          : "Something went wrong while calling the Gemini API.";
      setError(msg);
      setTags([]);
      setLastRunOk(false);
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
                Extract hard tech keywords from job descriptions — tag cloud
                view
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
            placeholder="Paste the full JD here (English or Chinese). Soft skills and filler will be filtered out by the model."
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
              <span className="text-sm text-zinc-500">Calling Gemini…</span>
            )}
          </div>
        </section>

        <section className="flex min-h-[320px] flex-col rounded-lg border border-zinc-800 bg-zinc-950/30 p-4">
          <h2 className="mb-3 text-sm font-medium text-zinc-300">
            Tech tag cloud
          </h2>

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
                No tech keywords were returned. Try a longer JD or another
                model.
              </p>
            )}

          {!loading && !lastRunOk && !error && tags.length === 0 && (
            <p className="text-sm text-zinc-500">
              Run an analysis to see technologies sized by frequency-like
              weight from the JD.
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
