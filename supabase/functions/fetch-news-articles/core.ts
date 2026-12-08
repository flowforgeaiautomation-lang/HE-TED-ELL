// Shared types, API keys, and text utilities for the ingestion pipeline
import { createClient } from "jsr:@supabase/supabase-js@2";

// --- API Keys (from Supabase secrets, overridden by DB ai_keys table) ---
export let GEMINI_KEYS = [
  Deno.env.get("GEMINI_API_KEY"),
  Deno.env.get("GEMINI_API_KEY_2"),
  Deno.env.get("GEMINI_API_KEY_3"),
  Deno.env.get("GEMINI_API_KEY_4"),
  Deno.env.get("GEMINI_API_KEY_5"),
].filter(Boolean) as string[];
export let OPENAI_KEYS = [
  Deno.env.get("OPENAI_API_KEY"),
  Deno.env.get("OPENAI_API_KEY_1"),
  Deno.env.get("OPENAI_API_KEY_2"),
  Deno.env.get("OPENAI_2API_KEY"),
  Deno.env.get("OPENAI_API"),
  Deno.env.get("OPENAI_API_3"),
].filter(Boolean) as string[];
export let OPENROUTER_KEYS = [
  Deno.env.get("OPENROUTER_API_KEY"),
  Deno.env.get("OPENROUTER_API_KEY_2"),
  Deno.env.get("OPENROUTER_API_KEY_3"),
  Deno.env.get("OPENROUTER_API_KEY_4"),
].filter(Boolean) as string[];
export let HUGGINGFACE_KEY = Deno.env.get("HUGGINGFACE_API_KEY") || "";
export let GROQ_KEY = Deno.env.get("GROQ_API_KEY") || "";
export let PEXELS_KEY = Deno.env.get("PEXELS_API_KEY") || "";
export let PIXABAY_KEY = Deno.env.get("PIXABAY_API_KEY") || "";
export let GNEWS_KEY = Deno.env.get("GNEWS_API_KEY") || "";
export let NEWSDATA_KEY = Deno.env.get("NEWSDATA_API_KEY") || "";
export let MEDIASTACK_KEY = Deno.env.get("MEDIASTACK_API_KEY") || "";
export let CURRENTS_KEY = Deno.env.get("CURRENTS_API_KEY") || "";
export let WORLDNEWS_KEY = Deno.env.get("WORLDNEWS_API_KEY") || "";
export let NEWSAPI_KEY = Deno.env.get("NEWSAPI_KEY") || "";
export let FINNHUB_KEY = Deno.env.get("FINNHUB_API_KEY") || "";
export let FMP_KEY = Deno.env.get("FMP_API_KEY") || "";
export let GUARDIAN_KEY = Deno.env.get("GUARDIAN_API_KEY") || "";
export let NASA_KEY = Deno.env.get("NASA_API_KEY") || "";
export let ALPHAVANTAGE_KEY = Deno.env.get("ALPHAVANTAGE_API_KEY") || "";
export let OPENWEATHER_KEY = Deno.env.get("OPENWEATHER_API_KEY") || "";

export async function loadKeysFromDB(supabase: ReturnType<typeof createClient>) {
  try {
    const { data, error } = await supabase.from("ai_keys").select("key_name, key_value").eq("is_active", true);
    if (error || !data) return;
    const map = new Map<string, string>();
    for (const row of data) map.set(row.key_name, row.key_value);
    // Override env keys with DB values (DB takes priority since env keys are stale)
    if (map.get("GROQ_API_KEY")) GROQ_KEY = map.get("GROQ_API_KEY")!;
    if (map.get("HUGGINGFACE_API_KEY")) HUGGINGFACE_KEY = map.get("HUGGINGFACE_API_KEY")!;
    if (map.get("PEXELS_API_KEY")) PEXELS_KEY = map.get("PEXELS_API_KEY")!;
    if (map.get("PIXABAY_API_KEY")) PIXABAY_KEY = map.get("PIXABAY_API_KEY")!;
    if (map.get("GNEWS_API_KEY")) GNEWS_KEY = map.get("GNEWS_API_KEY")!;
    if (map.get("NEWSDATA_API_KEY")) NEWSDATA_KEY = map.get("NEWSDATA_API_KEY")!;
    if (map.get("MEDIASTACK_API_KEY")) MEDIASTACK_KEY = map.get("MEDIASTACK_API_KEY")!;
    if (map.get("CURRENTS_API_KEY")) CURRENTS_KEY = map.get("CURRENTS_API_KEY")!;
    if (map.get("WORLDNEWS_API_KEY")) WORLDNEWS_KEY = map.get("WORLDNEWS_API_KEY")!;
    if (map.get("NEWSAPI_KEY")) NEWSAPI_KEY = map.get("NEWSAPI_KEY")!;
    if (map.get("FINNHUB_API_KEY")) FINNHUB_KEY = map.get("FINNHUB_API_KEY")!;
    if (map.get("FMP_API_KEY")) FMP_KEY = map.get("FMP_API_KEY")!;
    if (map.get("GUARDIAN_API_KEY")) GUARDIAN_KEY = map.get("GUARDIAN_API_KEY")!;
    if (map.get("NASA_API_KEY")) NASA_KEY = map.get("NASA_API_KEY")!;
    if (map.get("ALPHAVANTAGE_API_KEY")) ALPHAVANTAGE_KEY = map.get("ALPHAVANTAGE_API_KEY")!;
    if (map.get("OPENWEATHER_API_KEY")) OPENWEATHER_KEY = map.get("OPENWEATHER_API_KEY")!;
    // For multi-key providers, merge DB keys with env keys (DB first since they're fresher)
    const dbOpenAI: string[] = [];
    if (map.get("OPENAI_API_KEY")) dbOpenAI.push(map.get("OPENAI_API_KEY")!);
    if (map.get("OPENAI_API_KEY_1")) dbOpenAI.push(map.get("OPENAI_API_KEY_1")!);
    if (map.get("OPENAI_API_KEY_2")) dbOpenAI.push(map.get("OPENAI_API_KEY_2")!);
    if (dbOpenAI.length > 0) OPENAI_KEYS = [...new Set([...dbOpenAI, ...OPENAI_KEYS])];
    if (map.get("OPENROUTER_API_KEY")) OPENROUTER_KEYS = [...new Set([map.get("OPENROUTER_API_KEY")!, ...OPENROUTER_KEYS])];
    console.log(`[ingest] Loaded keys from DB: ${data.length} keys. GROQ=${!!GROQ_KEY}, HF=${!!HUGGINGFACE_KEY}, OpenAI=${OPENAI_KEYS.length}, OpenRouter=${OPENROUTER_KEYS.length}`);
  } catch (e) {
    console.warn(`[ingest] Failed to load keys from DB: ${(e as Error).message}`);
  }
}

// --- Shared types ---
export interface AIArticle {
  headline: string; dek: string; main_story: string;
  what_happened: string; why_it_matters: string; how_it_happened: string;
  who_and_where: string; what_came_before: string; what_happens_next: string;
  key_developments: string[]; why_it_matters_text: string; did_you_know: string;
  historical_context: string; future_outlook: string; reader_takeaways: string[];
  key_numbers: { value: string; context: string }[];
  key_facts: string[];
  timeline: { date: string; event: string }[];
  related_topics: string[]; bottom_line: string;
  expert_analysis: string; quick_insights: string[];
  vocabulary: { word: string; partOfSpeech: string; meaning: string; simpleExplanation: string; example: string; synonyms: string[]; antonyms: string[]; pronunciation: string }[];
  quiz: { question: string; options: string[]; correct: number; explanation: string }[];
}

export interface DiagnosticLog {
  jobId: string;
  source: string;
  category: string;
  stage: string;
  status: "ok" | "fail" | "skip";
  detail: string;
  provider?: string;
  model?: string;
  retryCount?: number;
}

export interface NewsItem { title: string; link: string; description: string; date: string; source: string; category: string; countryCode?: string; }

// --- Text utilities ---
export const STOP_WORDS = new Set(["the","a","an","and","or","but","in","on","at","to","for","of","with","by","from","is","are","was","were","be","been","being","have","has","had","do","does","did","will","would","could","should","may","might","can","this","that","these","those","it","its","as","if","then","than","so","not","no","yes","also","about","after","before","during","while","because","since","until","up","down","out","over","under","into","onto","off","above","below","between","through","against","new","said","says","say","one","two","more","most","some","any","all","each","every","other","such","only","own","same","too","very","just","now","here","there","when","where","which","who","whom","what","why","how","their","them","they","he","she","his","her","him","you","your","we","us","our","i","my","me","who","whose","which"]);

export function slugify(s: string): string { return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60); }
export function normalizeText(s: string): string { return (s || "").toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/gi, " ").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim(); }
export function stripHtml(s: string): string { return (s || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&#8217;/g, "'").replace(/&#8211;/g, "-").replace(/&#8230;/g, "...").replace(/&#8216;/g, "'").replace(/&#8220;/g, '"').replace(/&#8221;/g, '"').trim(); }
export function wordCount(s: string): number { return (s || "").trim().split(/\s+/).filter(Boolean).length; }

export function extractKeywords(text: string, max: number): string[] {
  const clean = stripHtml(text).toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const words = clean.split(/\s+/).filter(w => w.length > 3 && !STOP_WORDS.has(w));
  const freq = new Map<string, number>();
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(e => e[0]);
}
export function extractEntities(text: string): string[] {
  const clean = stripHtml(text);
  const words = clean.split(/\s+/);
  const entities: string[] = [];
  for (const w of words) {
    const stripped = w.replace(/[^A-Za-z]/g, "");
    if (stripped.length > 2 && stripped[0] === stripped[0].toUpperCase() && !STOP_WORDS.has(stripped.toLowerCase())) entities.push(stripped);
  }
  return [...new Set(entities)].slice(0, 8);
}
export function extractNumbers(text: string): string[] {
  const clean = stripHtml(text);
  const matches = clean.match(/\b\d+(?:\.\d+)?(?:%|bn|million|billion|trillion)?\b/gi) || [];
  return [...new Set(matches)].slice(0, 5);
}
