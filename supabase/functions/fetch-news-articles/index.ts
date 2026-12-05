// v25 — Fallback publishing without AI, lower thresholds, OpenAI key alias support
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

// --- API Keys (from Supabase secrets, overridden by DB ai_keys table) ---
let GEMINI_KEYS = [
  Deno.env.get("GEMINI_API_KEY"),
  Deno.env.get("GEMINI_API_KEY_2"),
  Deno.env.get("GEMINI_API_KEY_3"),
  Deno.env.get("GEMINI_API_KEY_4"),
  Deno.env.get("GEMINI_API_KEY_5"),
].filter(Boolean) as string[];
let OPENAI_KEYS = [
  Deno.env.get("OPENAI_API_KEY"),
  Deno.env.get("OPENAI_API_KEY_1"),
  Deno.env.get("OPENAI_API_KEY_2"),
  Deno.env.get("OPENAI_2API_KEY"),
  Deno.env.get("OPENAI_API"),
  Deno.env.get("OPENAI_API_3"),
].filter(Boolean) as string[];
let OPENROUTER_KEYS = [
  Deno.env.get("OPENROUTER_API_KEY"),
  Deno.env.get("OPENROUTER_API_KEY_2"),
  Deno.env.get("OPENROUTER_API_KEY_3"),
  Deno.env.get("OPENROUTER_API_KEY_4"),
].filter(Boolean) as string[];
let HUGGINGFACE_KEY = Deno.env.get("HUGGINGFACE_API_KEY") || "";
let GROQ_KEY = Deno.env.get("GROQ_API_KEY") || "";
let PEXELS_KEY = Deno.env.get("PEXELS_API_KEY") || "";
let PIXABAY_KEY = Deno.env.get("PIXABAY_API_KEY") || "";
let GNEWS_KEY = Deno.env.get("GNEWS_API_KEY") || "";
let NEWSDATA_KEY = Deno.env.get("NEWSDATA_API_KEY") || "";
let MEDIASTACK_KEY = Deno.env.get("MEDIASTACK_API_KEY") || "";
let CURRENTS_KEY = Deno.env.get("CURRENTS_API_KEY") || "";
let WORLDNEWS_KEY = Deno.env.get("WORLDNEWS_API_KEY") || "";
let NEWSAPI_KEY = Deno.env.get("NEWSAPI_KEY") || "";
let FINNHUB_KEY = Deno.env.get("FINNHUB_API_KEY") || "";
let FMP_KEY = Deno.env.get("FMP_API_KEY") || "";
let GUARDIAN_KEY = Deno.env.get("GUARDIAN_API_KEY") || "";
let NASA_KEY = Deno.env.get("NASA_API_KEY") || "";
let ALPHAVANTAGE_KEY = Deno.env.get("ALPHAVANTAGE_API_KEY") || "";
let OPENWEATHER_KEY = Deno.env.get("OPENWEATHER_API_KEY") || "";

async function loadKeysFromDB(supabase: ReturnType<typeof createClient>) {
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

// --- RSS Feeds ---
interface RSSFeed { source: string; url: string; category: string; countryCode?: string; }
const RSS_FEEDS: RSSFeed[] = [
  { source: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml", category: "world" },
  { source: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml", category: "world" },
  { source: "NPR World", url: "https://feeds.npr.org/1004/rss.xml", category: "world" },
  { source: "AP World", url: "https://feeds.apnews.com/apf-worldnews", category: "world" },
  { source: "UN News", url: "https://news.un.org/feed/?lang=en", category: "world" },
  { source: "Euronews", url: "https://www.euronews.com/rss?level=theme&name=world", category: "world" },
  { source: "Sky News World", url: "https://feeds.skynews.com/feeds/rss/world_news.xml", category: "world" },
  { source: "DW World", url: "https://rss.dw.com/rdf/rss-en-world", category: "world" },
  { source: "France24", url: "https://www.france24.com/en/rss", category: "world" },
  { source: "BBC Politics", url: "https://feeds.bbci.co.uk/news/politics/rss.xml", category: "politics" },
  { source: "The Hill", url: "https://thehill.com/feed/", category: "politics" },
  { source: "Politico", url: "https://www.politico.com/rss/politicopicks.xml", category: "politics" },
  { source: "Guardian Politics", url: "https://www.theguardian.com/politics/rss", category: "politics" },
  { source: "NYT Politics", url: "https://rss.nytimes.com/services/xml/rss/nyt/Politics.xml", category: "politics" },
  { source: "BBC Science", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", category: "science" },
  { source: "Phys.org", url: "https://phys.org/rss-feed/", category: "science" },
  { source: "Science Daily", url: "https://www.sciencedaily.com/rss/all.xml", category: "science" },
  { source: "New Scientist", url: "https://www.newscientist.com/feed/home/", category: "science" },
  { source: "Quanta Magazine", url: "https://www.quantamagazine.org/feed/", category: "science" },
  { source: "Live Science", url: "https://www.livescience.com/feeds/all", category: "science" },
  { source: "NASA", url: "https://www.nasa.gov/news-release/feed/", category: "space" },
  { source: "Space.com", url: "https://www.space.com/feeds/all", category: "space" },
  { source: "Spaceflight Now", url: "https://spaceflightnow.com/feed/", category: "space" },
  { source: "Universe Today", url: "https://www.universetoday.com/feed/", category: "space" },
  { source: "Space News", url: "https://spacenews.com/feed/", category: "space" },
  { source: "Sky & Telescope", url: "https://skyandtelescope.org/feed/", category: "astronomy" },
  { source: "Astronomy Magazine", url: "https://astronomy.com/rss/news", category: "astronomy" },
  { source: "TechCrunch", url: "https://techcrunch.com/feed/", category: "technology" },
  { source: "The Verge", url: "https://www.theverge.com/rss/index.xml", category: "technology" },
  { source: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index", category: "technology" },
  { source: "Wired", url: "https://www.wired.com/feed/rss", category: "technology" },
  { source: "CNET", url: "https://www.cnet.com/rss/news/", category: "technology" },
  { source: "Engadget", url: "https://www.engadget.com/rss.xml", category: "technology" },
  { source: "BGR", url: "https://bgr.com/feed/", category: "technology" },
  { source: "TNW", url: "https://thenextweb.com/feed", category: "technology" },
  { source: "MIT Tech Review AI", url: "https://www.technologyreview.com/feed/", category: "artificial-intelligence" },
  { source: "VentureBeat AI", url: "https://venturebeat.com/category/ai/feed/", category: "artificial-intelligence" },
  { source: "AI News", url: "https://artificialintelligence-news.com/feed/", category: "artificial-intelligence" },
  { source: "OpenAI Blog", url: "https://openai.com/blog/rss.xml", category: "artificial-intelligence" },
  { source: "Google AI Blog", url: "https://blog.google/technology/ai/rss/", category: "artificial-intelligence" },
  { source: "Krebs on Security", url: "https://krebsonsecurity.com/feed/", category: "cybersecurity" },
  { source: "The Hacker News", url: "https://feeds.feedburner.com/TheHackersNews", category: "cybersecurity" },
  { source: "Bleeping Computer", url: "https://www.bleepingcomputer.com/feed/", category: "cybersecurity" },
  { source: "Dark Reading", url: "https://www.darkreading.com/rss.xml", category: "cybersecurity" },
  { source: "Security Week", url: "https://www.securityweek.com/feed/", category: "cybersecurity" },
  { source: "Schneier on Security", url: "https://www.schneier.com/feed/", category: "cybersecurity" },
  { source: "CNBC Markets", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html", category: "markets" },
  { source: "MarketWatch", url: "https://feeds.content.dowjones.io/public/rss/RSSMarketsMain", category: "markets" },
  { source: "Seeking Alpha", url: "https://seekingalpha.com/market_currents.xml", category: "markets" },
  { source: "BBC Business", url: "https://feeds.bbci.co.uk/news/business/rss.xml", category: "economics" },
  { source: "World Bank", url: "https://www.worldbank.org/en/news/all?format=rss", category: "economics" },
  { source: "Economic Times India", url: "https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms", category: "economics" },
  { source: "BBC Health", url: "https://feeds.bbci.co.uk/news/health/rss.xml", category: "health" },
  { source: "Medical News Today", url: "https://www.medicalnewstoday.com/newsfeeds/rss/medical_all.xml", category: "health" },
  { source: "STAT News", url: "https://www.statnews.com/feed/", category: "health" },
  { source: "Harvard Health", url: "https://www.health.harvard.edu/blog/feed", category: "wellness" },
  { source: "Inside Climate News", url: "https://insideclimatenews.org/feed/", category: "climate" },
  { source: "Carbon Brief", url: "https://www.carbonbrief.org/feed/", category: "climate" },
  { source: "Yale e360", url: "https://e360.yale.edu/feed.xml", category: "climate" },
  { source: "Mongabay", url: "https://news.mongabay.com/feed/", category: "nature" },
  { source: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml", category: "football" },
  { source: "BBC Football", url: "https://feeds.bbci.co.uk/sport/football/rss.xml", category: "football" },
  { source: "Sky Sports", url: "https://www.skysports.com/rss/12040", category: "football" },
  { source: "ESPN", url: "https://www.espn.com/espn/rss/news", category: "football" },
  { source: "ESPN Cricinfo", url: "https://www.espncricinfo.com/rss/content/story/feeds/0.xml", category: "cricket" },
  { source: "Cricbuzz", url: "https://www.cricbuzz.com/match-news/rss", category: "cricket" },
  { source: "Variety", url: "https://variety.com/feed/", category: "movies" },
  { source: "Deadline", url: "https://deadline.com/feed/", category: "movies" },
  { source: "Billboard", url: "https://www.billboard.com/feed/", category: "music" },
  { source: "IGN", url: "https://feeds.feedburner.com/ign/games-all", category: "gaming" },
  { source: "Hollywood Reporter", url: "https://www.hollywoodreporter.com/feed/", category: "celebrities" },
  { source: "NYT Books", url: "https://rss.nytimes.com/services/xml/rss/nyt/Books.xml", category: "books" },
  { source: "Smithsonian", url: "https://www.smithsonianmag.com/rss/latest_articles/", category: "culture" },
  { source: "Archaeology News", url: "https://www.archaeology.org/index.php?option=com_obrss&task=feed&id=5:archaeology-magazine-news&format=feed&Itemid=121", category: "archaeology" },
  { source: "The Hindu", url: "https://www.thehindu.com/news/national/feeder/default.rss", category: "india" },
  { source: "Indian Express", url: "https://indianexpress.com/section/india/feed/", category: "india" },
  { source: "Times of India", url: "https://timesofindia.indiatimes.com/rssfeedstopstories.cms", category: "india" },
  { source: "NDTV Latest", url: "https://www.ndtv.com/rss/latest", category: "india" },
  { source: "Electrek", url: "https://electrek.co/feed/", category: "electric-vehicles" },
  { source: "Renewable Energy World", url: "https://www.renewableenergyworld.com/feed/", category: "renewable-energy" },
  { source: "NRK Nyheter", url: "https://www.nrk.no/norge/toppsaker.rss", category: "world", countryCode: "NO" },
  { source: "NRK Utland", url: "https://www.nrk.no/utland/toppsaker.rss", category: "world", countryCode: "NO" },
  { source: "NRK Sport", url: "https://www.nrk.no/sport/toppsaker.rss", category: "football", countryCode: "NO" },
  { source: "NRK Kultur", url: "https://www.nrk.no/kultur/toppsaker.rss", category: "culture", countryCode: "NO" },
  { source: "NRK Vitenskap", url: "https://www.nrk.no/vitenskap/toppsaker.rss", category: "science", countryCode: "NO" },
  { source: "NRK Tech", url: "https://www.nrk.no/teknologi/toppsaker.rss", category: "technology", countryCode: "NO" },
  { source: "NRK Økonomi", url: "https://www.nrk.no/okonomi/toppsaker.rss", category: "economics", countryCode: "NO" },
  { source: "NRK Helse", url: "https://www.nrk.no/helse/toppsaker.rss", category: "health", countryCode: "NO" },
];

const NEWS_API_TOPICS = [
  { topic: "world", category: "world" },
  { topic: "technology", category: "technology" },
  { topic: "science", category: "science" },
  { topic: "health", category: "health" },
  { topic: "business", category: "markets" },
  { topic: "entertainment", category: "movies" },
  { topic: "sports", category: "football" },
  { topic: "environment", category: "climate" },
];

const STOP_WORDS = new Set(["the","a","an","and","or","but","in","on","at","to","for","of","with","by","from","is","are","was","were","be","been","being","have","has","had","do","does","did","will","would","could","should","may","might","can","this","that","these","those","it","its","as","if","then","than","so","not","no","yes","also","about","after","before","during","while","because","since","until","up","down","out","over","under","into","onto","off","above","below","between","through","against","new","said","says","say","one","two","more","most","some","any","all","each","every","other","such","only","own","same","too","very","just","now","here","there","when","where","which","who","whom","what","why","how","their","them","they","he","she","his","her","him","you","your","we","us","our","i","my","me","who","whose","which"]);

function slugify(s: string): string { return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60); }
function normalizeText(s: string): string { return (s || "").toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/gi, " ").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim(); }
function stripHtml(s: string): string { return (s || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&#8217;/g, "'").replace(/&#8211;/g, "-").replace(/&#8230;/g, "...").replace(/&#8216;/g, "'").replace(/&#8220;/g, '"').replace(/&#8221;/g, '"').trim(); }
function wordCount(s: string): number { return (s || "").trim().split(/\s+/).filter(Boolean).length; }

function extractKeywords(text: string, max: number): string[] {
  const clean = stripHtml(text).toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const words = clean.split(/\s+/).filter(w => w.length > 3 && !STOP_WORDS.has(w));
  const freq = new Map<string, number>();
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(e => e[0]);
}
function extractEntities(text: string): string[] {
  const clean = stripHtml(text);
  const words = clean.split(/\s+/);
  const entities: string[] = [];
  for (const w of words) {
    const stripped = w.replace(/[^A-Za-z]/g, "");
    if (stripped.length > 2 && stripped[0] === stripped[0].toUpperCase() && !STOP_WORDS.has(stripped.toLowerCase())) entities.push(stripped);
  }
  return [...new Set(entities)].slice(0, 8);
}
function extractNumbers(text: string): string[] {
  const clean = stripHtml(text);
  const matches = clean.match(/\b\d+(?:\.\d+)?(?:%|bn|million|billion|trillion)?\b/gi) || [];
  return [...new Set(matches)].slice(0, 5);
}

// --- AI Article Interface ---
interface AIArticle {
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

// --- Structured diagnostic tracking ---
interface DiagnosticLog {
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
  // Strip markdown code fences
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  // Remove any leading/trailing non-JSON text
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd === -1) return null;
  cleaned = cleaned.slice(jsonStart, jsonEnd + 1);

  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Try fixing common JSON issues: trailing commas, unescaped newlines in strings
    try {
      const fixed = cleaned
        .replace(/,\s*}/g, "}")
        .replace(/,\s*]/g, "]");
      parsed = JSON.parse(fixed);
    } catch {
      // Last resort: try extracting with regex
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
