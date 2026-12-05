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
  { source: "Quanta Magazine", url: "https://www.quanta magazine.org/feed/", category: "science" },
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
        .replace(/,\s*]/g, "]")
        .replace(/\\n/g, "\n");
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

// --- AI Provider 1: Gemini ---
const providerErrors: string[] = [];

async function generateWithGemini(prompt: string): Promise<AIArticle | null> {
  if (GEMINI_KEYS.length === 0) { providerErrors.push("gemini:no_keys"); return null; }
  for (const model of GEMINI_MODELS) {
    for (let k = 0; k < GEMINI_KEYS.length; k++) {
      try {
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_KEYS[k]}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.7, maxOutputTokens: 8192, topP: 0.9, responseMimeType: "application/json" },
          }),
          signal: AbortSignal.timeout(45000),
        });
        if (!resp.ok) {
          providerErrors.push(`gemini:${model}/k${k + 1}:${resp.status}`);
          if (resp.status === 429) continue; // rate limited, try next key
          continue;
        }
        const data = await resp.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) { providerErrors.push(`gemini:${model}/k${k + 1}:empty`); continue; }
        const result = parseAIResponse(text);
        if (result) return result;
        providerErrors.push(`gemini:${model}/k${k + 1}:parse_fail`);
      } catch (e) {
        providerErrors.push(`gemini:${model}/k${k + 1}:${((e as Error).message).slice(0, 60)}`);
      }
    }
  }
  return null;
}

// --- AI Provider 2: OpenAI ---
async function generateWithOpenAI(prompt: string): Promise<AIArticle | null> {
  if (OPENAI_KEYS.length === 0) { providerErrors.push("openai:no_keys"); return null; }
  const models = ["gpt-4o-mini", "gpt-4o", "gpt-3.5-turbo"];
  for (const model of models) {
    for (const key of OPENAI_KEYS) {
      try {
        const resp = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
          body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], temperature: 0.7, max_tokens: 8192, response_format: { type: "json_object" } }),
          signal: AbortSignal.timeout(45000),
        });
        if (!resp.ok) {
          providerErrors.push(`openai:${model}:${resp.status}`);
          continue;
        }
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
async function generateWithGroq(prompt: string): Promise<AIArticle | null> {
  if (!GROQ_KEY) { providerErrors.push("groq:no_key"); return null; }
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
        if (!resp.ok) {
          providerErrors.push(`groq:${model}:${resp.status}`);
          break;
        }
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
async function generateWithOpenRouter(prompt: string): Promise<AIArticle | null> {
  if (OPENROUTER_KEYS.length === 0) { providerErrors.push("openrouter:no_keys"); return null; }
  for (const model of OPENROUTER_FREE_MODELS) {
    for (const key of OPENROUTER_KEYS) {
      try {
        const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
          body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], temperature: 0.7, max_tokens: 8192 }),
          signal: AbortSignal.timeout(60000),
        });
        if (!resp.ok) {
          providerErrors.push(`openrouter:${model}:${resp.status}`);
          continue;
        }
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
async function generateWithHuggingFace(prompt: string): Promise<AIArticle | null> {
  if (!HUGGINGFACE_KEY) { providerErrors.push("hf:no_key"); return null; }
  const models = ["meta-llama/Llama-3.3-70B-Instruct", "mistralai/Mistral-7B-Instruct-v0.3"];
  for (const model of models) {
    try {
      const resp = await fetch("https://router.huggingface.co/v1/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${HUGGINGFACE_KEY}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], temperature: 0.7, max_tokens: 8192 }),
        signal: AbortSignal.timeout(60000),
      });
      if (!resp.ok) { providerErrors.push(`hf:${model}:${resp.status}`); continue; }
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
function buildFallbackArticle(sourceText: string, sourceTitle: string, sourceName: string, category: string, keywords: string[], entities: string[], numbers: string[]): AIArticle {
  const cleanText = stripHtml(sourceText);
  // Keep short sentences too — RSS descriptions are brief and every fact counts
  const sentences = cleanText.split(/[.!?]+/).map(s => s.trim()).filter(s => s.split(/\s+/).length >= 3);

  // Compose ALL available sentences into the main story, split into readable paragraphs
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

// --- Quick AI key health check: test one key per provider with 5s timeout ---
let aiKeysChecked = false;
let anyAiKeyValid = false;

async function checkAiKeys(): Promise<boolean> {
  if (aiKeysChecked) return anyAiKeyValid;
  aiKeysChecked = true;

  const checks: Promise<boolean>[] = [];

  if (GROQ_KEY) {
    checks.push((async () => {
      try {
        const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${GROQ_KEY}` },
          body: JSON.stringify({ model: "llama-3.1-8b-instant", messages: [{ role: "user", content: "hi" }], max_tokens: 1 }),
          signal: AbortSignal.timeout(5000),
        });
        return r.ok;
      } catch { return false; }
    })());
  }

  if (GEMINI_KEYS.length > 0) {
    checks.push((async () => {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_KEYS[0]}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: "hi" }] }], generationConfig: { maxOutputTokens: 1 } }),
          signal: AbortSignal.timeout(5000),
        });
        return r.ok;
      } catch { return false; }
    })());
  }

  if (OPENROUTER_KEYS.length > 0) {
    checks.push((async () => {
      try {
        const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${OPENROUTER_KEYS[0]}` },
          body: JSON.stringify({ model: "meta-llama/llama-3.1-8b-instruct:free", messages: [{ role: "user", content: "hi" }], max_tokens: 1 }),
          signal: AbortSignal.timeout(5000),
        });
        return r.ok;
      } catch { return false; }
    })());
  }

  if (OPENAI_KEYS.length > 0) {
    checks.push((async () => {
      try {
        const r = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${OPENAI_KEYS[0]}` },
          body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: "hi" }], max_tokens: 1 }),
          signal: AbortSignal.timeout(5000),
        });
        return r.ok;
      } catch { return false; }
    })());
  }

  if (HUGGINGFACE_KEY) {
    checks.push((async () => {
      try {
        const r = await fetch("https://router.huggingface.co/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${HUGGINGFACE_KEY}` },
          body: JSON.stringify({ model: "mistralai/Mistral-7B-Instruct-v0.3", messages: [{ role: "user", content: "hi" }], max_tokens: 1 }),
          signal: AbortSignal.timeout(5000),
        });
        return r.ok;
      } catch { return false; }
    })());
  }

  const results = await Promise.all(checks);
  anyAiKeyValid = results.some(r => r);
  console.log(`[ingest] AI key health check: ${anyAiKeyValid ? "VALID keys found" : "ALL keys expired/invalid — using fallback mode"}`);
  return anyAiKeyValid;
}

// --- Multi-provider AI generation with retry ---
async function generateArticle(
  sourceText: string, sourceTitle: string, sourceName: string, category: string,
  keywords: string[], entities: string[], numbers: string[],
): Promise<{ article: AIArticle | null; errors: string; usedFallback: boolean }> {
  // Quick health check — if all AI keys are dead, skip straight to fallback
  const aiAvailable = await checkAiKeys();
  if (!aiAvailable) {
    const fallback = buildFallbackArticle(sourceText, sourceTitle, sourceName, category, keywords, entities, numbers);
    if (wordCount(fallback.main_story) >= 10) {
      console.log(`[ingest] Direct fallback (AI keys expired) for: "${sourceTitle.slice(0, 60)}" [${wordCount(fallback.main_story)} words]`);
      return { article: fallback, errors: "all_ai_keys_expired", usedFallback: true };
    }
    return { article: null, errors: "all_ai_keys_expired_and_fallback_too_short", usedFallback: false };
  }

  providerErrors.length = 0; // reset
  const prompt = buildPrompt(sourceText, sourceTitle, sourceName, category, keywords, entities, numbers);

  const providers: { name: string; fn: () => Promise<AIArticle | null> }[] = [
    { name: "groq", fn: () => generateWithGroq(prompt) },
    { name: "gemini", fn: () => generateWithGemini(prompt) },
    { name: "openrouter", fn: () => generateWithOpenRouter(prompt) },
    { name: "huggingface", fn: () => generateWithHuggingFace(prompt) },
    { name: "openai", fn: () => generateWithOpenAI(prompt) },
  ];

  for (const p of providers) {
    console.log(`[ingest] Trying provider: ${p.name}`);
    const result = await p.fn();
    if (result && wordCount(result.main_story) >= 80) {
      console.log(`[ingest] ${p.name} succeeded with ${wordCount(result.main_story)} words`);
      return { article: result, errors: "", usedFallback: false };
    }
    if (result && wordCount(result.main_story) < 80) {
      console.log(`[ingest] ${p.name} returned ${wordCount(result.main_story)} words — too short, trying next provider`);
    }
  }

  const allErrors = providerErrors.join(" | ");
  console.error(`[ingest] All AI providers failed for: "${sourceTitle.slice(0, 60)}" — ${allErrors.slice(0, 500)}`);

  // Fallback: build article from source text without AI
  const fallback = buildFallbackArticle(sourceText, sourceTitle, sourceName, category, keywords, entities, numbers);
  if (wordCount(fallback.main_story) >= 10) {
    console.log(`[ingest] Using fallback article builder for: "${sourceTitle.slice(0, 60)}" [${wordCount(fallback.main_story)} words]`);
    return { article: fallback, errors: allErrors, usedFallback: true };
  }

  return { article: null, errors: allErrors, usedFallback: false };
}

// --- Pexels image search ---
async function pexelsSearch(query: string, exclude: Set<string>): Promise<string | null> {
  if (!PEXELS_KEY) return null;
  try {
    const resp = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=15&orientation=landscape`, {
      headers: { Authorization: PEXELS_KEY }, signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const photos = data?.photos || [];
    for (const p of photos) {
      const url = p?.src?.large2x || p?.src?.large || p?.src?.original;
      if (url && !exclude.has(url)) return url;
    }
    return null;
  } catch { return null; }
}

async function pixabaySearch(query: string, exclude: Set<string>): Promise<string | null> {
  if (!PIXABAY_KEY) return null;
  try {
    const resp = await fetch(`https://pixabay.com/api/?key=${PIXABAY_KEY}&q=${encodeURIComponent(query)}&image_type=photo&orientation=horizontal&per_page=10&safesearch=true`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    for (const hit of (data?.hits || [])) {
      const url = hit?.largeImageURL || hit?.webformatURL;
      if (url && !exclude.has(url)) return url;
    }
    return null;
  } catch { return null; }
}

async function searchImage(query: string, exclude: Set<string>): Promise<string | null> {
  const pexels = await pexelsSearch(query, exclude);
  if (pexels) return pexels;
  return await pixabaySearch(query, exclude);
}

// --- Financial API ---
async function fetchFinancialNews(): Promise<NewsItem[]> {
  const items: NewsItem[] = [];
  const now = new Date().toISOString();
  try {
    const resp = await fetch(`https://finnhub.io/api/v1/stock/market-news?category=general&token=${FINNHUB_KEY}`, { signal: AbortSignal.timeout(10000) });
    if (resp.ok) {
      const movers = await resp.json();
      if (Array.isArray(movers)) {
        for (const m of movers.slice(0, 10)) {
          if (!m?.headline || !m?.url) continue;
          items.push({ title: stripHtml(m.headline), link: m.url, description: m.summary || m.headline, date: m.datetime ? new Date(m.datetime * 1000).toISOString() : now, source: "Finnhub", category: "markets" });
        }
      }
    }
  } catch {}
  try {
    const resp = await fetch(`https://finnhub.io/api/v1/news/crypto?token=${FINNHUB_KEY}`, { signal: AbortSignal.timeout(10000) });
    if (resp.ok) {
      const crypto = await resp.json();
      if (Array.isArray(crypto)) {
        for (const c of crypto.slice(0, 5)) {
          if (!c?.headline || !c?.url) continue;
          items.push({ title: stripHtml(c.headline), link: c.url, description: c.summary || c.headline, date: c.datetime ? new Date(c.datetime * 1000).toISOString() : now, source: "Finnhub Crypto", category: "markets" });
        }
      }
    }
  } catch {}
  try {
    const resp = await fetch(`https://finnhub.io/api/v1/news/forex?token=${FINNHUB_KEY}`, { signal: AbortSignal.timeout(10000) });
    if (resp.ok) {
      const forex = await resp.json();
      if (Array.isArray(forex)) {
        for (const f of forex.slice(0, 5)) {
          if (!f?.headline || !f?.url) continue;
          items.push({ title: stripHtml(f.headline), link: f.url, description: f.summary || f.headline, date: f.datetime ? new Date(f.datetime * 1000).toISOString() : now, source: "Finnhub Forex", category: "markets" });
        }
      }
    }
  } catch {}
  try {
    const resp = await fetch(`https://financialmodelingprep.com/api/v3/stock_market/gainers?apikey=${FMP_KEY}`, { signal: AbortSignal.timeout(10000) });
    if (resp.ok) {
      const gainers = await resp.json();
      if (Array.isArray(gainers)) {
        for (const g of gainers.slice(0, 5)) {
          if (!g?.symbol || !g?.name) continue;
          const changePct = parseFloat(g.changesPercentage) || 0;
          if (Math.abs(changePct) < 3) continue;
          const direction = changePct > 0 ? "surged" : "plunged";
          items.push({ title: `${g.name} (${g.symbol}) ${direction} ${Math.abs(changePct).toFixed(1)}% as trading volumes spike`, link: `https://www.google.com/finance/quote/${g.symbol}`, description: `${g.name}, trading under the symbol ${g.symbol}, ${direction} ${Math.abs(changePct).toFixed(2)}% to ${parseFloat(g.price).toFixed(2)}.`, date: now, source: "FMP Market Movers", category: "markets" });
        }
      }
    }
  } catch {}
  try {
    const resp = await fetch(`https://financialmodelingprep.com/api/v3/stock_market/losers?apikey=${FMP_KEY}`, { signal: AbortSignal.timeout(10000) });
    if (resp.ok) {
      const losers = await resp.json();
      if (Array.isArray(losers)) {
        for (const l of losers.slice(0, 5)) {
          if (!l?.symbol || !l?.name) continue;
          const changePct = parseFloat(l.changesPercentage) || 0;
          if (Math.abs(changePct) < 4) continue;
          items.push({ title: `${l.name} (${l.symbol}) drops ${Math.abs(changePct).toFixed(1)}% amid heavy selling pressure`, link: `https://www.google.com/finance/quote/${l.symbol}`, description: `${l.name}, listed as ${l.symbol}, fell ${Math.abs(changePct).toFixed(2)}% to ${parseFloat(l.price).toFixed(2)}.`, date: now, source: "FMP Market Movers", category: "markets" });
        }
      }
    }
  } catch {}
  return items;
}

// --- News API fetchers ---
interface NewsItem { title: string; link: string; description: string; date: string; source: string; category: string; countryCode?: string; }

async function fetchRSS(feed: RSSFeed): Promise<NewsItem[]> {
  try {
    const resp = await fetch(feed.url, { headers: { "User-Agent": "TheUnitedHell/1.0" }, signal: AbortSignal.timeout(10000) });
    if (!resp.ok) return [];
    const text = await resp.text();
    const items = text.match(/<item>([\s\S]*?)<\/item>/g) || [];
    return items.slice(0, 3).map((item) => {
      const title = item.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>/)?.[1] || item.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "";
      const link = item.match(/<link>([\s\S]*?)<\/link>/)?.[1]?.trim() || "";
      const desc = item.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/)?.[1] || item.match(/<description>([\s\S]*?)<\/description>/)?.[1] || "";
      const date = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || new Date().toUTCString();
      return { title: stripHtml(title), link, description: desc, date, source: feed.source, category: feed.category, countryCode: feed.countryCode };
    }).filter((i) => i.title && i.link && wordCount(i.description) >= 8);
  } catch { return []; }
}

async function fetchGNews(): Promise<NewsItem[]> {
  if (!GNEWS_KEY) return [];
  const items: NewsItem[] = [];
  for (const t of NEWS_API_TOPICS.slice(0, 8)) {
    try {
      const resp = await fetch(`https://gnews.io/api/v4/top-headlines?topic=${t.topic}&lang=en&max=5&apikey=${GNEWS_KEY}`, { signal: AbortSignal.timeout(10000) });
      if (!resp.ok) continue;
      const data = await resp.json();
      for (const a of (data?.articles || [])) {
        items.push({ title: stripHtml(a.title || ""), link: a.url || "", description: a.description || "", date: a.publishedAt || new Date().toISOString(), source: a.source?.name || "GNews", category: t.category });
      }
    } catch {}
  }
  return items;
}

async function fetchNewsData(): Promise<NewsItem[]> {
  if (!NEWSDATA_KEY) return [];
  const items: NewsItem[] = [];
  const catMap: Record<string, string> = { entertainment: "movies", sports: "football", business: "markets", environment: "climate" };
  for (const cat of ["world", "technology", "science", "health", "business", "environment", "sports", "entertainment"]) {
    try {
      const resp = await fetch(`https://newsdata.io/api/1/news?apikey=${NEWSDATA_KEY}&category=${cat}&language=en&size=5`, { signal: AbortSignal.timeout(10000) });
      if (!resp.ok) continue;
      const data = await resp.json();
      for (const a of (data?.results || [])) {
        items.push({ title: stripHtml(a.title || ""), link: a.link || "", description: a.description || a.content || "", date: a.pubDate || new Date().toISOString(), source: a.source_id || "NewsData", category: catMap[cat] || cat });
      }
    } catch {}
  }
  return items;
}

async function fetchMediaStack(): Promise<NewsItem[]> {
  if (!MEDIASTACK_KEY) return [];
  const items: NewsItem[] = [];
  const catMap: Record<string, string> = { entertainment: "movies", sports: "football", business: "markets", general: "world", environment: "climate" };
  for (const cat of ["general", "technology", "science", "health", "business", "entertainment", "sports", "environment"]) {
    try {
      const resp = await fetch(`https://api.mediastack.com/v1/news?access_key=${MEDIASTACK_KEY}&categories=${cat}&languages=en&limit=5`, { signal: AbortSignal.timeout(10000) });
      if (!resp.ok) continue;
      const data = await resp.json();
      for (const a of (data?.data || [])) {
        items.push({ title: stripHtml(a.title || ""), link: a.url || "", description: a.description || "", date: a.published_at || new Date().toISOString(), source: a.source || "MediaStack", category: catMap[cat] || cat });
      }
    } catch {}
  }
  return items;
}

async function fetchCurrents(): Promise<NewsItem[]> {
  if (!CURRENTS_KEY) return [];
  try {
    const resp = await fetch(`https://api.currentsapi.services/v1/latest-news?apiKey=${CURRENTS_KEY}&language=en`, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) return [];
    const data = await resp.json();
    const items: NewsItem[] = [];
    for (const a of (data?.news || []).slice(0, 20)) {
      items.push({ title: stripHtml(a.title || ""), link: a.url || "", description: a.description || "", date: a.published || new Date().toISOString(), source: a.author || "Currents", category: "world" });
    }
    return items;
  } catch { return []; }
}

async function fetchWorldNews(): Promise<NewsItem[]> {
  if (!WORLDNEWS_KEY) return [];
  const items: NewsItem[] = [];
  try {
    const resp = await fetch(`https://api.worldnewsapi.com/search-news?api-key=${WORLDNEWS_KEY}&language=en&number=20`, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) return [];
    const data = await resp.json();
    for (const a of (data?.news || [])) {
      items.push({ title: stripHtml(a.title || ""), link: a.url || "", description: a.summary || a.text || "", date: a.publish_date || new Date().toISOString(), source: a.author || "WorldNews", category: "world" });
    }
  } catch {}
  return items;
}

async function fetchNewsAPI(): Promise<NewsItem[]> {
  if (!NEWSAPI_KEY) return [];
  const items: NewsItem[] = [];
  const catMap: Record<string, string> = { business: "markets", entertainment: "movies", sports: "football", science: "science", health: "health", technology: "technology", general: "world" };
  for (const cat of ["business", "technology", "science", "health", "sports", "entertainment", "general"]) {
    try {
      const resp = await fetch(`https://newsapi.org/v2/top-headlines?category=${cat}&language=en&pageSize=5&apiKey=${NEWSAPI_KEY}`, { signal: AbortSignal.timeout(10000) });
      if (!resp.ok) continue;
      const data = await resp.json();
      for (const a of (data?.articles || [])) {
        items.push({ title: stripHtml(a.title || ""), link: a.url || "", description: a.description || a.content || "", date: a.publishedAt || new Date().toISOString(), source: a.source?.name || "NewsAPI", category: catMap[cat] || cat });
      }
    } catch {}
  }
  return items;
}

async function fetchGuardian(): Promise<NewsItem[]> {
  if (!GUARDIAN_KEY) return [];
  const items: NewsItem[] = [];
  const sections: Record<string, string> = { world: "world", technology: "technology", science: "science", business: "markets", politics: "politics", environment: "climate", culture: "culture", books: "books", football: "football" };
  for (const [sec, cat] of Object.entries(sections)) {
    try {
      const resp = await fetch(`https://content.guardianapis.com/${sec}?api-key=${GUARDIAN_KEY}&show-fields=trailText&order-by=newest&page-size=5`, { signal: AbortSignal.timeout(10000) });
      if (!resp.ok) continue;
      const data = await resp.json();
      for (const r of (data?.response?.results || [])) {
        items.push({ title: stripHtml(r.webTitle || ""), link: r.webUrl || "", description: r.fields?.trailText || "", date: r.webPublicationDate || new Date().toISOString(), source: "The Guardian", category: cat });
      }
    } catch {}
  }
  return items;
}

async function fetchNASA(): Promise<NewsItem[]> {
  if (!NASA_KEY) return [];
  try {
    const resp = await fetch(`https://api.nasa.gov/planetary/apod?api_key=${NASA_KEY}`, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) return [];
    const data = await resp.json();
    if (!data?.title) return [];
    return [{ title: stripHtml(data.title), link: data.hdurl || data.url || "https://apod.nasa.gov/", description: data.explanation || data.title, date: data.date || new Date().toISOString(), source: "NASA APOD", category: "space" }];
  } catch { return []; }
}

async function fetchAlphaVantage(): Promise<NewsItem[]> {
  if (!ALPHAVANTAGE_KEY) return [];
  const items: NewsItem[] = [];
  try {
    const resp = await fetch(`https://www.alphavantage.co/query?function=NEWS_SENTIMENT&apikey=${ALPHAVANTAGE_KEY}&limit=15`, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) return [];
    const data = await resp.json();
    for (const f of (data?.feed || []).slice(0, 15)) {
      items.push({ title: stripHtml(f.title || ""), link: f.url || "", description: f.summary || f.title || "", date: f.time_published || new Date().toISOString(), source: f.source || "AlphaVantage", category: "markets" });
    }
  } catch {}
  return items;
}

async function fetchWeather(): Promise<NewsItem[]> {
  if (!OPENWEATHER_KEY) return [];
  const cities = [
    { name: "New Delhi", lat: 28.61, lon: 77.21, country: "IN" },
    { name: "London", lat: 51.51, lon: -0.13, country: "GB" },
    { name: "New York", lat: 40.71, lon: -74.01, country: "US" },
    { name: "Tokyo", lat: 35.69, lon: 139.69, country: "JP" },
    { name: "Oslo", lat: 59.91, lon: 10.75, country: "NO" },
  ];
  const items: NewsItem[] = [];
  const now = new Date().toISOString();
  for (const c of cities) {
    try {
      const resp = await fetch(`https://api.openweathermap.org/data/2.5/weather?lat=${c.lat}&lon=${c.lon}&appid=${OPENWEATHER_KEY}&units=metric`, { signal: AbortSignal.timeout(8000) });
      if (!resp.ok) continue;
      const d = await resp.json();
      const temp = Math.round(d?.main?.temp || 0);
      const desc = d?.weather?.[0]?.description || "clear";
      const humid = d?.main?.humidity || 0;
      const wind = Math.round((d?.wind?.speed || 0) * 3.6);
      items.push({ title: `${c.name} weather: ${temp}°C ${desc}, humidity ${humid}%, wind ${wind} km/h`, link: `https://openweathermap.org/city/${d.id || ""}`, description: `Current conditions in ${c.name}: ${temp}°C with ${desc}. Humidity is ${humid}% and wind speeds reach ${wind} km/h.`, date: now, source: "OpenWeather", category: "world", countryCode: c.country });
    } catch {}
  }
  return items;
}

// --- Process a single news item ---
interface ProcessResult { inserted: boolean; error?: string; category: string; diagnostic?: DiagnosticLog; }

async function processItem(
  item: NewsItem,
  supabase: ReturnType<typeof createClient>,
  existingTitles: Set<string>,
  existingImages: Set<string>,
  batchImages: Set<string>,
  runId: string,
): Promise<ProcessResult> {
  const jobId = `${runId}-${Math.random().toString(36).slice(2, 8)}`;
  const diag: DiagnosticLog = { jobId, source: item.source, category: item.category, stage: "start", status: "ok", detail: "" };

  try {
    // Stage 1: Source text preparation
    const sourceText = stripHtml(item.description) + " " + item.title;
    const keywords = extractKeywords(sourceText, 10);
    const entities = extractEntities(sourceText);
    const numbers = extractNumbers(sourceText);
    diag.stage = "evidence_extraction";
    if (keywords.length < 2) { diag.status = "fail"; diag.detail = "insufficient_keywords"; return { inserted: false, error: "insufficient_keywords", category: item.category, diagnostic: diag }; }
    diag.detail = `keywords:${keywords.length}, entities:${entities.length}`;

    // Stage 2: AI generation (with fallback)
    diag.stage = "ai_generation";
    const genResult = await generateArticle(sourceText, item.title, item.source, item.category, keywords, entities, numbers);
    const aiArticle = genResult.article;
    if (!aiArticle) {
      diag.status = "fail"; diag.detail = `all_ai_failed: ${genResult.errors.slice(0, 500)}`;
      return { inserted: false, error: `all_ai_providers_failed: ${genResult.errors.slice(0, 2500)}`, category: item.category, diagnostic: diag };
    }
    diag.detail = genResult.usedFallback ? `fallback:headline:${aiArticle.headline.slice(0, 40)}` : `headline:${aiArticle.headline.slice(0, 40)}`;

    // Stage 3: Quality validation
    diag.stage = "quality_validation";
    const headline = aiArticle.headline;
    const dek = aiArticle.dek || "";
    const mainStory = aiArticle.main_story;
    const wc = wordCount(mainStory);
    if (wc < 10) { diag.status = "fail"; diag.detail = `word_count_too_low_${wc}`; return { inserted: false, error: `word_count_too_low_${wc}`, category: item.category, diagnostic: diag }; }

    // Originality check (skipped for fallback articles since they use source text)
    if (!genResult.usedFallback) {
      const srcSentences = sourceText.toLowerCase().split(/[.!?]+/).map(s => s.trim()).filter(s => s.split(/\s+/).length >= 8);
      const mainLower = mainStory.toLowerCase();
      for (const ss of srcSentences) { if (mainLower.includes(ss)) { diag.status = "fail"; diag.detail = "source_sentence_copied"; return { inserted: false, error: "source_sentence_copied", category: item.category, diagnostic: diag }; } }
    }

    // Duplicate headline check
    const headlineNorm = normalizeText(headline);
    if (existingTitles.has(headlineNorm)) { diag.status = "skip"; diag.detail = "duplicate_headline"; return { inserted: false, error: "duplicate_headline", category: item.category, diagnostic: diag }; }
    existingTitles.add(headlineNorm);

    // Vague content check
    if (/provides a window into|reporting highlights|track this story|Recent developments have brought attention to|Observers note that/i.test(mainStory)) {
      diag.status = "fail"; diag.detail = "vague_filler_content";
      return { inserted: false, error: "vague_filler_content", category: item.category, diagnostic: diag };
    }

    // Stage 4: Image search
    diag.stage = "image_search";
    const imgEntities: string[] = [];
    if (aiArticle.related_topics) imgEntities.push(...aiArticle.related_topics.slice(0, 2));
    if (entities.length > 0) imgEntities.push(...entities.slice(0, 2));
    const imgQuery = imgEntities.length > 0 ? imgEntities.join(" ").slice(0, 80) : keywords.slice(0, 3).join(" ");
    let coverImage = await searchImage(imgQuery, new Set([...existingImages, ...batchImages]));
    if (!coverImage) coverImage = await searchImage(`${item.category} ${keywords.slice(0, 2).join(" ")}`, new Set([...existingImages, ...batchImages]));
    if (!coverImage) coverImage = await searchImage(item.category, new Set([...existingImages, ...batchImages]));
    if (!coverImage) coverImage = `https://images.pexels.com/photos/518518/pexels-photo-518518.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940`;
    batchImages.add(coverImage);
    diag.detail = coverImage ? "found" : "fallback";

    // Stage 5: Database insertion
    diag.stage = "db_insert";
    const slug = `${slugify(headline)}-${Math.random().toString(36).slice(2, 6)}`;
    const story = {
      summary: dek, main_story: mainStory,
      what_happened: aiArticle.what_happened || "",
      why_it_matters: aiArticle.why_it_matters || "",
      how_it_happened: aiArticle.how_it_happened || "",
      who_and_where: aiArticle.who_and_where || "",
      what_came_before: aiArticle.what_came_before || aiArticle.historical_context || "",
      what_happens_next: aiArticle.what_happens_next || "",
      background: aiArticle.historical_context || "",
      key_developments: aiArticle.key_developments || [],
      key_facts: aiArticle.key_facts || [],
      quick_insights: aiArticle.quick_insights || aiArticle.reader_takeaways?.slice(0, 3) || [],
      why_it_matters_text: aiArticle.why_it_matters || "",
      did_you_know: aiArticle.did_you_know || "",
      historical_context: aiArticle.historical_context || "",
      future_outlook: aiArticle.future_outlook || "",
      reader_takeaways: aiArticle.reader_takeaways || [],
      key_numbers: aiArticle.key_numbers || [],
      timeline: aiArticle.timeline || [],
      related_topics: aiArticle.related_topics || [],
      bottom_line: aiArticle.bottom_line || "",
      expert_analysis: aiArticle.expert_analysis || "",
      vocabulary: aiArticle.vocabulary || [],
      people: entities.slice(0, 3).map(e => ({ name: e })),
      organizations: [],
      countries: item.countryCode ? [{ code: item.countryCode }] : [],
      sources: [{ name: item.source, url: item.link }],
      quiz: aiArticle.quiz || [],
    };

    const { error } = await supabase.from("articles").insert({
      slug, title: headline, dek, category: item.category, cover_image_url: coverImage,
      read_time_minutes: Math.max(3, Math.min(8, Math.ceil(wc / 200))),
      source_count: 1, sources: [{ name: item.source, url: item.link }], story,
      is_published: true, published_at: new Date().toISOString(),
    });

    if (error) {
      if (!/duplicate|unique/i.test(error.message)) console.error(`[ingest] Insert error: ${error.message}`);
      diag.status = "fail"; diag.detail = `insert_error: ${error.message.slice(0, 100)}`;
      return { inserted: false, error: `insert_error: ${error.message.slice(0, 100)}`, category: item.category, diagnostic: diag };
    }

    diag.stage = "published"; diag.status = "ok"; diag.detail = `words:${wc}`;
    console.log(`[ingest] Published (AI): "${headline.slice(0, 70)}" [${wc} words, ${item.category}]`);
    return { inserted: true, category: item.category, diagnostic: diag };
  } catch (e) {
    diag.status = "fail"; diag.stage = "exception"; diag.detail = ((e as Error).message).slice(0, 100);
    return { inserted: false, error: `exception: ${((e as Error).message).slice(0, 100)}`, category: item.category, diagnostic: diag };
  }
}

// --- AI rewrite of existing published articles ---
async function rewriteExistingArticles(supabase: ReturnType<typeof createClient>, limit: number) {
  const { data: rows } = await supabase.from("articles")
    .select("id, title, dek, category, story, sources")
    .eq("is_published", true).is("reprocessed_at", null)
    .order("published_at", { ascending: true }).limit(limit);
  const out: Record<string, unknown>[] = [];
  for (const row of (rows ?? []) as Record<string, any>[]) {
    try {
      const story = row.story || {};
      const facts: string[] = [];
      if (story.summary) facts.push(`Summary: ${story.summary}`);
      if (story.main_story) facts.push(`Established facts: ${String(story.main_story).slice(0, 1600)}`);
      if (Array.isArray(story.key_developments) && story.key_developments.length) facts.push(`Key developments: ${story.key_developments.join("; ")}`);
      if (story.why_it_matters) facts.push(`Why it matters: ${story.why_it_matters}`);
      if (story.background) facts.push(`Background: ${story.background}`);
      const sourceText = facts.join("\n");
      if (wordCount(sourceText) < 60) { out.push({ id: row.id, error: "insufficient_source_facts" }); continue; }
      const keywords = extractKeywords(sourceText, 10);
      const entities = extractEntities(sourceText);
      const numbers = extractNumbers(sourceText);
      const gen = await generateArticle(sourceText, row.title, "archive", row.category || "world", keywords, entities, numbers);
      if (!gen.article) { out.push({ id: row.id, error: "ai_failed" }); continue; }
      const a = gen.article;
      const wc = wordCount(a.main_story);
      if (wc < 80) { out.push({ id: row.id, error: `word_count_too_low_${wc}` }); continue; }
      const factSentences = sourceText.toLowerCase().split(/[.!?]+/).map(s => s.trim()).filter(s => s.split(/\s+/).length >= 12);
      const mainLower = a.main_story.toLowerCase();
      if (factSentences.some(fs => mainLower.includes(fs))) { out.push({ id: row.id, error: "copied_from_previous" }); continue; }
      const src = (Array.isArray(row.sources) && row.sources[0]) || story.sources?.[0] || null;
      const newStory = { ...story,
        summary: a.dek, main_story: a.main_story,
        what_happened: a.what_happened || "", who_and_where: a.who_and_where || "",
        key_developments: a.key_developments || [], key_facts: a.key_facts || [],
        quick_insights: a.quick_insights || [],
        why_it_matters: a.why_it_matters || "",
        background: a.historical_context || story.background || "",
        historical_context: a.historical_context || "",
        future_outlook: a.future_outlook || "",
        reader_takeaways: a.reader_takeaways || [],
        key_numbers: a.key_numbers || [], timeline: a.timeline || [],
        related_topics: a.related_topics || [], bottom_line: a.bottom_line || "",
        quiz: a.quiz || [],
      };
      if (src?.url) newStory.sources = [src];
      // Back up old story before overwriting
      await supabase.from("article_story_backup").insert({ article_id: row.id, old_story: row.story }).then(() => {});
      const { error } = await supabase.from("articles").update({
        title: a.headline, dek: a.dek, story: newStory,
        reprocessed_at: new Date().toISOString(),
      }).eq("id", row.id);
      out.push(error ? { id: row.id, error: String(error.message).slice(0, 120) } : { id: row.id, ok: true, title: String(a.headline).slice(0, 80), words: wc });
    } catch (e) {
      out.push({ id: row.id, error: (((e as Error).message) || "exception").slice(0, 120) });
    }
  }
  return out;
}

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
    let inserted = 0, errors = 0, aiGenerated = 0;
    const BATCH_SIZE = 2;

    for (let i = 0; i < selected.length; i += BATCH_SIZE) {
      const batch = selected.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(
        batch.map((item) => processItem(item, supabase, existingTitles, existingImages, batchImages, runId))
      );
      for (const r of results) {
        if (r.diagnostic) diagnostics.push(r.diagnostic);
        if (r.inserted) { inserted++; aiGenerated++; }
        else { errors++; errorDetails.push({ category: r.category, error: r.error }); }
      }
    }

    const elapsed = Date.now() - startTime;
    const categoriesCovered = [...new Set(selected.map(s => s.category))];
    const status = inserted > 0 ? "success" : (errors > 0 ? "failed" : "partial");

    await supabase.from("ingestion_logs").update({
      status, fetched_count: allItems.length, fresh_count: fresh.length,
      inserted_count: inserted, skipped_count: errors, ai_generated_count: aiGenerated,
      categories_covered: categoriesCovered, error_details: errorDetails,
      finished_at: new Date().toISOString(), elapsed_ms: elapsed,
    }).eq("run_id", runId);

    // Log diagnostics summary
    const failedStages = diagnostics.filter(d => d.status === "fail").map(d => `${d.stage}:${d.detail}`);
    console.log(`[ingest] Done: ${inserted} inserted, ${errors} errors in ${elapsed}ms`);
    if (failedStages.length > 0) console.log(`[ingest] Failed stages: ${failedStages.slice(0, 10).join(", ")}`);

    return new Response(JSON.stringify({
      ok: true, fetched: allItems.length, fresh: fresh.length, inserted, errors, aiGenerated,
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
