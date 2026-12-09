// AI prompt, providers (Groq, Gemini, OpenRouter, HuggingFace, OpenAI), and fallback builder
import { GROQ_KEY, GEMINI_KEYS, OPENROUTER_KEYS, OPENAI_KEYS, HUGGINGFACE_KEY, type AIArticle, extractKeywords, extractEntities, extractNumbers, wordCount, stripHtml } from "./core.ts";

const providerErrors: string[] = [];

// Key-level failure memory: keys that repeatedly fail with auth/credit/model errors are
// skipped for the rest of the container lifetime so each article doesn't re-burn 40s on them.
const failCounts = new Map<string, number>();
const deadKeys = new Set<string>();
const quotaHits = new Map<string, number>();
const quotaLimited = new Set<string>();
function noteKeyFailure(kind: string, id: string | number, status: number | string) {
  const key = `${kind}:${id}`;
  if (String(status) === "429") {
    // 429 = key authenticates but quota is exhausted. After several hits in one run,
    // stop retrying that key for the rest of the run — the quota will not recover mid-run.
    const q = (quotaHits.get(key) || 0) + 1;
    quotaHits.set(key, q);
    if (q >= 4) quotaLimited.add(key);
    return;
  }
  const n = (failCounts.get(key) || 0) + 1;
  failCounts.set(key, n);
  if (n >= 2) deadKeys.add(key);
}
function isDead(kind: string, id: string | number) { return deadKeys.has(`${kind}:${id}`) || quotaLimited.has(`${kind}:${id}`); }

// Gemini models — try newest first, fall back to older ones
const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash", "gemini-1.5-flash"];
// Groq models — try fastest first
const GROQ_MODELS = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"];
// OpenRouter free models — these have free tiers
const OPENROUTER_FREE_MODELS = [
  "meta-llama/llama-3.3-70b-instruct",
  "google/gemini-2.0-flash-exp:free",
  "meta-llama/llama-3.1-8b-instruct:free",
  "mistralai/mistral-7b-instruct:free",
  "qwen/qwen-2.5-72b-instruct:free",
];

function buildPrompt(sourceText: string, sourceTitle: string, sourceName: string, category: string, keywords: string[], entities: string[], numbers: string[]): string {
  return `You are an expert journalist writing for "The United Hell", a premium global news platform.

A news story has been identified from ${sourceName} with the source headline: "${sourceTitle}"

Source excerpt (for factual reference only — DO NOT copy any text from it):
"""
${sourceText.slice(0, 2500)}
"""

Key facts extracted: Keywords: ${keywords.join(", ")}. Entities: ${entities.join(", ")}. Numbers: ${numbers.join(", ")}. Category: ${category}.

Write a COMPLETELY ORIGINAL article about this story.

CRITICAL REQUIREMENTS:
1. The "main_story" field MUST contain at least 300 words. Write 5-7 well-developed paragraphs separated by \\n\\n.
2. NEVER copy any phrase, sentence, or paragraph from the source. Write entirely in your own words.
3. The headline must be original, specific, and attractive — not copied from the source.
4. Write natural, engaging English — no robotic filler like "Moreover", "Furthermore", "Consequently".
5. Explain the complete event: who, what, where, when, how, causes, background, consequences.
6. All sections must be specific to THIS story. If a section doesn't apply, leave it empty.
7. Do NOT invent names, quotations, measurements, expert opinions, or predictions.
8. Each section must contain DIFFERENT information — no repetition across sections.
9. The dek should be a compelling one-sentence summary (max 30 words).
10. Keep every proper name intact as one entity (e.g. "Mass Effect 2", not "Mass" and "Effect").

Return ONLY a JSON object (no markdown, no code fence, no commentary) with this exact structure:
{
  "headline": "original attractive headline",
  "dek": "one-sentence summary (max 30 words)",
  "main_story": "FULL article body — MUST be at least 300 words — multiple paragraphs separated by \\n\\n",
  "what_happened": "1-2 paragraphs explaining what happened — factual, concise",
  "why_it_matters": "2-3 sentences explaining significance",
  "how_it_happened": "1-2 paragraphs explaining the mechanism or chain of events",
  "who_and_where": "1-2 paragraphs identifying key people and locations",
  "what_came_before": "1-2 paragraphs on prior events that led to this",
  "what_happens_next": "1-2 paragraphs on what happens next — omit if speculative",
  "key_developments": ["development 1", "development 2", "development 3"],
  "key_facts": ["distinct fact 1", "distinct fact 2", "distinct fact 3"],
  "quick_insights": ["short insight 1", "short insight 2", "short insight 3"],
  "did_you_know": "one interesting verified fact related to this topic",
  "historical_context": "1-2 sentences of genuine context about what came before",
  "future_outlook": "1-2 sentences on what may happen next",
  "reader_takeaways": ["takeaway 1", "takeaway 2", "takeaway 3"],
  "key_numbers": [{"value": "number", "context": "what it means"}],
  "timeline": [{"date": "date or timeframe", "event": "what happened"}],
  "related_topics": ["topic 1", "topic 2", "topic 3"],
  "bottom_line": "concise synthesis in 1-2 sentences",
  "expert_analysis": "1-2 paragraphs of interpretive analysis — not repeating facts",
  "quiz": [{"question": "q", "options": ["a","b","c","d"], "correct": 0, "explanation": "why"}]
}`;
}

// --- Robust JSON parser — strips markdown fences, handles partial JSON ---
function parseAIResponse(text: string): AIArticle | null {
  if (!text || typeof text !== "string") return null;
  let cleaned = text.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd === -1) return null;
  cleaned = cleaned.slice(jsonStart, jsonEnd + 1);

  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    try {
      const fixed = cleaned
        .replace(/,\s*}/g, "}")
        .replace(/,\s*]/g, "]");
      parsed = JSON.parse(fixed);
    } catch {
      try {
        const headline = cleaned.match(/"headline"\s*:\s*"([^"]+)"/)?.[1];
        const mainStory = cleaned.match(/"main_story"\s*:\s*"([\s\S]+?)"(?:,\s*"|\s*})/)?.[1];
        if (headline && mainStory) {
          parsed = { headline, main_story: mainStory.replace(/\\n/g, "\n"), dek: cleaned.match(/"dek"\s*:\s*"([^"]+)"/)?.[1] || "" };
        } else return null;
      } catch { return null; }
    }
  }
  if (!parsed.headline || !parsed.main_story) return null;
  return parsed as AIArticle;
}

// --- AI Provider 1: Gemini ---
export async function generateWithGemini(prompt: string): Promise<AIArticle | null> {
  if (GEMINI_KEYS.length === 0) { providerErrors.push("gemini:no_keys"); return null; }
  for (const model of GEMINI_MODELS) {
    for (let k = 0; k < GEMINI_KEYS.length; k++) {
      if (isDead("gemini", k)) continue;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_KEYS[k]}`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.7, maxOutputTokens: 8192, topP: 0.9, responseMimeType: "application/json" },
            }),
            signal: AbortSignal.timeout(45000),
          });
          if (resp.status === 429) {
            providerErrors.push(`gemini:${model}/k${k + 1}:429`);
            noteKeyFailure("gemini", k, 429);
            if (attempt < 2 && !quotaLimited.has(`gemini:${k}`)) { await new Promise(r => setTimeout(r, 5000 * (attempt + 1))); continue; }
            break;
          }
          if (!resp.ok) {
            providerErrors.push(`gemini:${model}/k${k + 1}:${resp.status}`);
            noteKeyFailure("gemini", k, resp.status);
            break;
          }
          const data = await resp.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (!text) { providerErrors.push(`gemini:${model}/k${k + 1}:empty`); break; }
          const result = parseAIResponse(text);
          if (result) return result;
          providerErrors.push(`gemini:${model}/k${k + 1}:parse_fail`);
          break;
        } catch (e) {
          providerErrors.push(`gemini:${model}/k${k + 1}:${((e as Error).message).slice(0, 60)}`);
          break;
        }
      }
    }
  }
  return null;
}

// --- AI Provider 2: OpenAI ---
export async function generateWithOpenAI(prompt: string): Promise<AIArticle | null> {
  if (OPENAI_KEYS.length === 0) { providerErrors.push("openai:no_keys"); return null; }
  const models = ["gpt-4o-mini", "gpt-4o", "gpt-3.5-turbo"];
  for (const model of models) {
    for (let k = 0; k < OPENAI_KEYS.length; k++) {
      if (isDead("openai", k)) continue;
      try {
        const resp = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${OPENAI_KEYS[k]}` },
          body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], temperature: 0.7, max_tokens: 8192, response_format: { type: "json_object" } }),
          signal: AbortSignal.timeout(45000),
        });
        if (resp.status === 429) { providerErrors.push(`openai:${model}:429`); continue; }
        if (!resp.ok) { providerErrors.push(`openai:${model}:${resp.status}`); noteKeyFailure("openai", k, resp.status); continue; }
        const data = await resp.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text) {
          const result = parseAIResponse(text);
          if (result) return result;
        }
      } catch (e) { providerErrors.push(`openai:${model}:${((e as Error).message).slice(0, 60)}`); }
    }
  }
  return null;
}

// --- AI Provider 3: Groq ---
export async function generateWithGroq(prompt: string): Promise<AIArticle | null> {
  if (!GROQ_KEY) { providerErrors.push("groq:no_key"); return null; }
  if (isDead("groq", 0)) { providerErrors.push("groq:key_dead"); return null; }
  for (const model of GROQ_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${GROQ_KEY}` },
          body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], temperature: 0.7, max_tokens: 8192, response_format: { type: "json_object" } }),
          signal: AbortSignal.timeout(45000),
        });
        if (resp.status === 429) {
          providerErrors.push(`groq:${model}:429`);
          if (attempt === 0) { await new Promise(r => setTimeout(r, 3000)); continue; }
          break;
        }
        if (!resp.ok) { providerErrors.push(`groq:${model}:${resp.status}`); noteKeyFailure("groq", 0, resp.status); break; }
        const data = await resp.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text) {
          const result = parseAIResponse(text);
          if (result) return result;
        }
      } catch (e) { providerErrors.push(`groq:${model}:${((e as Error).message).slice(0, 60)}`); }
    }
  }
  return null;
}

// --- AI Provider 4: OpenRouter (includes free models) ---
export async function generateWithOpenRouter(prompt: string): Promise<AIArticle | null> {
  if (OPENROUTER_KEYS.length === 0) { providerErrors.push("openrouter:no_keys"); return null; }
  for (const model of OPENROUTER_FREE_MODELS) {
    for (let k = 0; k < OPENROUTER_KEYS.length; k++) {
      if (isDead("openrouter", k)) continue;
      try {
        const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${OPENROUTER_KEYS[k]}` },
          body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], temperature: 0.7, max_tokens: 8192 }),
          signal: AbortSignal.timeout(60000),
        });
        if (!resp.ok) { providerErrors.push(`openrouter:${model}:${resp.status}`); noteKeyFailure("openrouter", k, resp.status); continue; }
        const data = await resp.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text) {
          const result = parseAIResponse(text);
          if (result) return result;
        }
      } catch (e) { providerErrors.push(`openrouter:${model}:${((e as Error).message).slice(0, 60)}`); }
    }
  }
  return null;
}

// --- AI Provider 5: HuggingFace ---
export async function generateWithHuggingFace(prompt: string): Promise<AIArticle | null> {
  if (!HUGGINGFACE_KEY) { providerErrors.push("hf:no_key"); return null; }
  if (isDead("hf", 0)) { providerErrors.push("hf:key_dead"); return null; }
  const models = ["meta-llama/Llama-3.3-70B-Instruct", "mistralai/Mistral-7B-Instruct-v0.3"];
  for (const model of models) {
    try {
      const resp = await fetch("https://router.huggingface.co/v1/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${HUGGINGFACE_KEY}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], temperature: 0.7, max_tokens: 8192 }),
        signal: AbortSignal.timeout(60000),
      });
      if (!resp.ok) { providerErrors.push(`hf:${model}:${resp.status}`); noteKeyFailure("hf", 0, resp.status); continue; }
      const data = await resp.json();
      const text = data?.choices?.[0]?.message?.content;
      if (text) {
        const result = parseAIResponse(text);
        if (result) return result;
      }
    } catch (e) { providerErrors.push(`hf:${model}:${((e as Error).message).slice(0, 60)}`); }
  }
  return null;
}

// --- Fallback article builder: creates a structured article from source text without AI ---
export function buildFallbackArticle(sourceText: string, sourceTitle: string, sourceName: string, category: string, keywords: string[], entities: string[], numbers: string[]): AIArticle {
  const cleanText = stripHtml(sourceText);
  // Keep short sentences too — RSS descriptions are brief and every fact counts
  const sentences = cleanText.split(/[.!?]+/).map(s => s.trim()).filter(s => s.split(/\s+/).length >= 3);

  const mainParagraphs: string[] = [];
  const paraSize = 3;
  for (let i = 0; i < sentences.length; i += paraSize) {
    const slice = sentences.slice(i, i + paraSize);
    if (slice.length > 0) mainParagraphs.push(slice.join(". ") + ".");
  }
  let mainStory = mainParagraphs.join("\n\n");
  if (wordCount(mainStory) < 10 && cleanText.length > 60) {
    mainStory = cleanText.slice(0, 900);
  }

  const dek = sentences[0] ? sentences[0].slice(0, 160) + (sentences[0].length > 160 ? "..." : "") : sourceTitle;
  const keyFacts = sentences.slice(0, 5).map(s => s + ".");
  const keyDevs = sentences.slice(0, 4).map(s => s.split(",")[0].trim() + ".");

  return {
    headline: sourceTitle,
    dek,
    main_story: mainStory || cleanText.slice(0, 500),
    what_happened: sentences.slice(0, 2).join(". ") + "." || "",
    why_it_matters: sentences[1] ? sentences[1] + "." : "",
    how_it_happened: sentences.slice(2, 4).join(". ") + "." || "",
    who_and_where: entities.slice(0, 3).join(", "),
    what_came_before: "",
    what_happens_next: "",
    key_developments: keyDevs,
    why_it_matters_text: sentences[1] ? sentences[1] + "." : "",
    did_you_know: "",
    historical_context: "",
    future_outlook: "",
    reader_takeaways: sentences.slice(0, 3).map(s => s.split(",")[0].trim() + "."),
    key_numbers: numbers.map(n => ({ value: n, context: "" })),
    key_facts: keyFacts,
    timeline: [],
    related_topics: keywords.slice(0, 5),
    bottom_line: sentences[0] ? sentences[0].split(",")[0].trim() + "." : "",
    expert_analysis: "",
    quick_insights: sentences.slice(0, 3).map(s => s.split(",")[0].trim() + "."),
    vocabulary: [],
    quiz: [],
  };
}

// --- Quick AI key health check: test one key per provider with 8s timeout (diagnostic only — never blocks the cascade) ---
export async function checkAiKeys(): Promise<{ valid: string[]; invalid: string[] }> {
  const checks: { name: string; p: Promise<boolean> }[] = [];

  if (GROQ_KEY && !isDead("groq", 0)) {
    checks.push({ name: "groq", p: (async () => {
      try {
        const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${GROQ_KEY}` },
          body: JSON.stringify({ model: "llama-3.1-8b-instant", messages: [{ role: "user", content: "hi" }], max_tokens: 1 }),
          signal: AbortSignal.timeout(8000),
        });
        return r.ok;
      } catch { return false; }
    })() });
  }

  if (GEMINI_KEYS.length > 0) {
    checks.push({ name: "gemini", p: (async () => {
      for (let k = 0; k < GEMINI_KEYS.length; k++) {
        if (isDead("gemini", k)) continue;
        try {
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_KEYS[k]}`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contents: [{ parts: [{ text: "hi" }] }], generationConfig: { maxOutputTokens: 1 } }),
            signal: AbortSignal.timeout(8000),
          });
          if (r.ok) return true;
          noteKeyFailure("gemini", k, r.status);
        } catch { /* try next key */ }
      }
      return false;
    })() });
  }

  if (OPENROUTER_KEYS.length > 0) {
    checks.push({ name: "openrouter", p: (async () => {
      for (let k = 0; k < OPENROUTER_KEYS.length; k++) {
        if (isDead("openrouter", k)) continue;
        try {
          const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${OPENROUTER_KEYS[k]}` },
            body: JSON.stringify({ model: "meta-llama/llama-3.1-8b-instruct:free", messages: [{ role: "user", content: "hi" }], max_tokens: 1 }),
            signal: AbortSignal.timeout(8000),
          });
          if (r.ok) return true;
          noteKeyFailure("openrouter", k, r.status);
        } catch { /* try next key */ }
      }
      return false;
    })() });
  }

  if (OPENAI_KEYS.length > 0) {
    checks.push({ name: "openai", p: (async () => {
      for (let k = 0; k < OPENAI_KEYS.length; k++) {
        if (isDead("openai", k)) continue;
        try {
          const r = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${OPENAI_KEYS[k]}` },
            body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: "hi" }], max_tokens: 1 }),
            signal: AbortSignal.timeout(8000),
          });
          if (r.ok) return true;
          noteKeyFailure("openai", k, r.status);
        } catch { /* try next key */ }
      }
      return false;
    })() });
  }

  if (HUGGINGFACE_KEY && !isDead("hf", 0)) {
    checks.push({ name: "huggingface", p: (async () => {
      try {
        const r = await fetch("https://router.huggingface.co/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${HUGGINGFACE_KEY}` },
          body: JSON.stringify({ model: "mistralai/Mistral-7B-Instruct-v0.3", messages: [{ role: "user", content: "hi" }], max_tokens: 1 }),
          signal: AbortSignal.timeout(8000),
        });
        return r.ok;
      } catch { return false; }
    })() });
  }

  const results = await Promise.all(checks.map(c => c.p));
  const valid: string[] = [], invalid: string[] = [];
  checks.forEach((c, i) => (results[i] ? valid : invalid).push(c.name));
  console.log(`[ingest] AI key health: valid=[${valid.join(",")}] invalid=[${invalid.join(",")}]`);
  return { valid, invalid };
}

// --- Multi-provider AI generation with retry ---
export function resetProviderErrors() { providerErrors.length = 0; }
export function getProviderErrors() { return providerErrors.join(" | "); }

export async function generateArticle(
  sourceText: string, sourceTitle: string, sourceName: string, category: string,
  keywords: string[], entities: string[], numbers: string[],
): Promise<{ article: AIArticle | null; errors: string; usedFallback: boolean; provider?: string }> {
  // The cascade ALWAYS runs — a failed key probe never triggers fallback by itself.
  // Fallback is only used after every real provider attempt fails.
  resetProviderErrors();
  const prompt = buildPrompt(sourceText, sourceTitle, sourceName, category, keywords, entities, numbers);

  const providers: { name: string; fn: () => Promise<AIArticle | null> }[] = [
    { name: "groq", fn: () => generateWithGroq(prompt) },
    { name: "gemini", fn: () => generateWithGemini(prompt) },
    { name: "openrouter", fn: () => generateWithOpenRouter(prompt) },
    { name: "huggingface", fn: () => generateWithHuggingFace(prompt) },
    { name: "openai", fn: () => generateWithOpenAI(prompt) },
  ];

  for (const p of providers) {
    const result = await p.fn();
    if (result && wordCount(result.main_story) >= 80) {
      console.log(`[ingest] ${p.name} succeeded with ${wordCount(result.main_story)} words`);
      return { article: result, errors: "", usedFallback: false, provider: p.name };
    }
  }

  const allErrors = getProviderErrors();
  console.error(`[ingest] All AI providers failed for: "${sourceTitle.slice(0, 60)}" — ${allErrors.slice(0, 500)}`);

  const fallback = buildFallbackArticle(sourceText, sourceTitle, sourceName, category, keywords, entities, numbers);
  if (wordCount(fallback.main_story) >= 10) {
    console.log(`[ingest] Using fallback article builder for: "${sourceTitle.slice(0, 60)}" [${wordCount(fallback.main_story)} words]`);
    return { article: fallback, errors: allErrors, usedFallback: true };
  }

  return { article: null, errors: allErrors, usedFallback: false };
}
