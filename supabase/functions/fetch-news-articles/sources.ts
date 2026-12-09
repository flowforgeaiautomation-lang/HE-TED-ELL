// RSS and news API fetchers, image search, item processing, and rewrite mode
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  PEXELS_KEY, PIXABAY_KEY, GNEWS_KEY, NEWSDATA_KEY, MEDIASTACK_KEY, CURRENTS_KEY,
  WORLDNEWS_KEY, NEWSAPI_KEY, FINNHUB_KEY, FMP_KEY, GUARDIAN_KEY, NASA_KEY,
  ALPHAVANTAGE_KEY, OPENWEATHER_KEY,
  type AIArticle, type DiagnosticLog, type NewsItem,
  slugify, normalizeText, stripHtml, wordCount,
  extractKeywords, extractEntities, extractNumbers,
} from "./core.ts";
import { generateArticle } from "./ai.ts";

// --- RSS Feeds ---
export interface RSSFeed { source: string; url: string; category: string; countryCode?: string; }
export const RSS_FEEDS: RSSFeed[] = [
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

// --- RSS fetch ---
export async function fetchRSS(feed: RSSFeed): Promise<NewsItem[]> {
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

// --- News API fetchers ---
export async function fetchGNews(): Promise<NewsItem[]> {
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

export async function fetchNewsData(): Promise<NewsItem[]> {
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

export async function fetchMediaStack(): Promise<NewsItem[]> {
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

export async function fetchCurrents(): Promise<NewsItem[]> {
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

export async function fetchWorldNews(): Promise<NewsItem[]> {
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

export async function fetchNewsAPI(): Promise<NewsItem[]> {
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

export async function fetchGuardian(): Promise<NewsItem[]> {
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

export async function fetchNASA(): Promise<NewsItem[]> {
  if (!NASA_KEY) return [];
  try {
    const resp = await fetch(`https://api.nasa.gov/planetary/apod?api_key=${NASA_KEY}`, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) return [];
    const data = await resp.json();
    if (!data?.title) return [];
    return [{ title: stripHtml(data.title), link: data.hdurl || data.url || "https://apod.nasa.gov/", description: data.explanation || data.title, date: data.date || new Date().toISOString(), source: "NASA APOD", category: "space" }];
  } catch { return []; }
}

export async function fetchFinancialNews(): Promise<NewsItem[]> {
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
  return items;
}

export async function fetchAlphaVantage(): Promise<NewsItem[]> {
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

export async function fetchWeather(): Promise<NewsItem[]> {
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

// --- Image search ---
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

// --- Process a single news item ---
export interface ProcessResult { inserted: boolean; error?: string; category: string; usedFallback?: boolean; diagnostic?: DiagnosticLog; }

export async function processItem(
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

    diag.stage = "published"; diag.status = "ok"; diag.detail = `${genResult.usedFallback ? "fallback" : "ai"},words:${wc}`;
    console.log(`[ingest] Published (${genResult.usedFallback ? "FALLBACK" : "AI"}): "${headline.slice(0, 70)}" [${wc} words, ${item.category}]`);
    return { inserted: true, category: item.category, usedFallback: genResult.usedFallback, diagnostic: diag };
  } catch (e) {
    diag.status = "fail"; diag.stage = "exception"; diag.detail = ((e as Error).message).slice(0, 100);
    return { inserted: false, error: `exception: ${((e as Error).message).slice(0, 100)}`, category: item.category, diagnostic: diag };
  }
}

// --- AI rewrite of existing published articles ---
export async function rewriteExistingArticles(supabase: ReturnType<typeof createClient>, limit: number) {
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
