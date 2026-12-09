// v25 — Entry point: news ingestion pipeline with multi-provider AI and no-AI fallback
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { loadKeysFromDB, normalizeText, type DiagnosticLog, type NewsItem } from "./core.ts";
import {
  RSS_FEEDS,
  fetchRSS, fetchGNews, fetchNewsData, fetchMediaStack, fetchCurrents,
  fetchWorldNews, fetchNewsAPI, fetchGuardian, fetchNASA, fetchFinancialNews,
  fetchAlphaVantage, fetchWeather,
  processItem, rewriteExistingArticles,
} from "./sources.ts";
import { checkAiKeys } from "./ai.ts";
import { GEMINI_KEYS, OPENAI_KEYS, OPENROUTER_KEYS, GROQ_KEY, HUGGINGFACE_KEY } from "./core.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  const startTime = Date.now();
  const url = new URL(req.url);
  const maxItems = Math.min(parseInt(url.searchParams.get("maxItems") || "10", 10), 20);
  const triggeredBy = url.searchParams.get("triggeredBy") || "cron";
  const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    // Load fresh API keys from database (env secrets are stale)
    await loadKeysFromDB(supabase);

    // Self-test mode: probe every AI credential live, no publishing
    if (url.searchParams.get("selftest") === "1") {
      const health = await checkAiKeys();
      return new Response(JSON.stringify({ ok: true, mode: "selftest", ...health, key_counts: { gemini: GEMINI_KEYS.length, openai: OPENAI_KEYS.length, openrouter: OPENROUTER_KEYS.length, groq: GROQ_KEY ? 1 : 0, huggingface: HUGGINGFACE_KEY ? 1 : 0 } }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // AI rewrite mode
    if (url.searchParams.get("rewrite") === "1") {
      const limit = Math.min(parseInt(url.searchParams.get("limit") || "3", 10), 6);
      const results = await rewriteExistingArticles(supabase, limit);
      return new Response(JSON.stringify({ ok: true, mode: "rewrite", attempted: results.length, results }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Log run start
    await supabase.from("ingestion_logs").insert({
      run_id: runId, status: "running", triggered_by: triggeredBy, started_at: new Date().toISOString(),
    });

    try { await supabase.rpc("update_trending_scores"); } catch {}

    const { data: existing } = await supabase.from("articles").select("title, sources, cover_image_url").order("published_at", { ascending: false }).limit(2000);
    const existingTitles = new Set((existing || []).map((e: any) => normalizeText(e.title)));
    const existingUrls = new Set<string>();
    for (const e of (existing || [])) { for (const s of (e.sources || [])) if (s?.url) existingUrls.add(s.url); }
    const existingImages = new Set<string>((existing || []).map((e: any) => e.cover_image_url).filter(Boolean));

    // Fetch from ALL sources in parallel
    const [rssResults, gnewsItems, newsdataItems, mediastackItems, currentsItems, financialItems, worldnewsItems, newsapiItems, guardianItems, nasaItems, avItems, weatherItems] = await Promise.all([
      Promise.allSettled(RSS_FEEDS.map((f) => fetchRSS(f))),
      fetchGNews(),
      fetchNewsData(),
      fetchMediaStack(),
      fetchCurrents(),
      fetchFinancialNews(),
      fetchWorldNews(),
      fetchNewsAPI(),
      fetchGuardian(),
      fetchNASA(),
      fetchAlphaVantage(),
      fetchWeather(),
    ]);

    const allItems: NewsItem[] = [];
    for (const r of rssResults) { if (r.status === "fulfilled") allItems.push(...r.value); }
    allItems.push(...gnewsItems, ...newsdataItems, ...mediastackItems, ...currentsItems, ...financialItems, ...worldnewsItems, ...newsapiItems, ...guardianItems, ...nasaItems, ...avItems, ...weatherItems);

    const cutoff = Date.now() - 3 * 86400000;
    const seen = new Set<string>();
    const fresh = allItems.filter((item) => {
      const ts = new Date(item.date).getTime();
      if (isNaN(ts) || ts < cutoff) return false;
      const tn = normalizeText(item.title);
      if (existingTitles.has(tn) || existingUrls.has(item.link)) return false;
      if (seen.has(tn)) return false;
      seen.add(tn);
      return true;
    });

    console.log(`[ingest] Fetched ${allItems.length} items, ${fresh.length} fresh`);

    // Category-balanced selection
    const PRIORITY_CATS = ["markets", "football", "cricket", "artificial-intelligence", "cybersecurity", "politics", "science", "space", "technology", "health", "climate", "world", "economics", "culture", "books", "movies", "gaming", "music", "nature", "wildlife", "india", "electric-vehicles", "renewable-energy", "astronomy", "archaeology", "wellness"];
    const byCat = new Map<string, NewsItem[]>();
    for (const item of fresh) {
      const arr = byCat.get(item.category) || [];
      arr.push(item);
      byCat.set(item.category, arr);
    }
    const selected: NewsItem[] = [];
    for (const cat of PRIORITY_CATS) {
      if (selected.length >= maxItems) break;
      const arr = byCat.get(cat);
      if (arr && arr.length > 0) { selected.push(arr.shift()!); }
    }
    const allCats = [...byCat.keys()].sort();
    let idx = 0;
    while (selected.length < maxItems) {
      let added = false;
      for (const cat of allCats) {
        if (selected.length >= maxItems) break;
        const arr = byCat.get(cat)!;
        if (arr.length > 0) { selected.push(arr.shift()!); added = true; }
      }
      if (!added) break;
      idx++;
      if (idx > 20) break;
    }
    console.log(`[ingest] Selected ${selected.length} items across ${new Set(selected.map(s => s.category)).size} categories`);

    // Process items in parallel batches of 2
    const batchImages = new Set<string>();
    const errorDetails: any[] = [];
    const diagnostics: DiagnosticLog[] = [];
    let inserted = 0, errors = 0, aiGenerated = 0, fallbackGenerated = 0;
    const BATCH_SIZE = 2;

    for (let i = 0; i < selected.length; i += BATCH_SIZE) {
      const batch = selected.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(
        batch.map((item) => processItem(item, supabase, existingTitles, existingImages, batchImages, runId))
      );
      for (const r of results) {
        if (r.diagnostic) diagnostics.push(r.diagnostic);
        if (r.inserted) {
          inserted++;
          if (r.usedFallback) fallbackGenerated++; else aiGenerated++;
        }
        else { errors++; errorDetails.push({ category: r.category, error: r.error }); }
      }
    }

    const elapsed = Date.now() - startTime;
    const categoriesCovered = [...new Set(selected.map(s => s.category))];
    const status = inserted > 0 ? "success" : (errors > 0 ? "failed" : "partial");

    await supabase.from("ingestion_logs").update({
      status, fetched_count: allItems.length, fresh_count: fresh.length,
      inserted_count: inserted, skipped_count: errors, ai_generated_count: aiGenerated,
      fallback_generated_count: fallbackGenerated,
      categories_covered: categoriesCovered, error_details: errorDetails,
      finished_at: new Date().toISOString(), elapsed_ms: elapsed,
    }).eq("run_id", runId);

    const failedStages = diagnostics.filter(d => d.status === "fail").map(d => `${d.stage}:${d.detail}`);
    console.log(`[ingest] Done: ${inserted} inserted (${aiGenerated} AI, ${fallbackGenerated} fallback), ${errors} errors in ${elapsed}ms`);
    if (failedStages.length > 0) console.log(`[ingest] Failed stages: ${failedStages.slice(0, 10).join(", ")}`);

    return new Response(JSON.stringify({
      ok: true, fetched: allItems.length, fresh: fresh.length, inserted, errors, aiGenerated, fallbackGenerated,
      maxItems, elapsed_ms: elapsed, timestamp: new Date().toISOString(), run_id: runId,
      categories: categoriesCovered,
      diagnostics: diagnostics.map(d => ({ stage: d.stage, status: d.status, category: d.category, detail: d.detail.slice(0, 200) })),
    }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    console.error("[fetch-news-articles] fatal:", error);
    const elapsed = Date.now() - startTime;
    try {
      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
      await supabase.from("ingestion_logs").update({
        status: "failed", finished_at: new Date().toISOString(), elapsed_ms: elapsed,
        error_details: [{ error: (error as Error).message }],
      }).eq("run_id", runId);
    } catch {}
    return new Response(JSON.stringify({ ok: false, error: (error as Error).message, timestamp: new Date().toISOString(), run_id: runId }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
