import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery, queryOptions } from "@tanstack/react-query";
import { useEffect, useState, useRef, useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Sparkles, ArrowRight } from "lucide-react";
import { ArticleCardSkeletonGrid } from "@/components/ArticleCardSkeleton";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { listArticles } from "@/lib/articles.functions";
import { curateNow, curateNowPublic } from "@/lib/ai.functions";
import { ArticleCard } from "@/components/article-card";
import { CategoryModal } from "@/components/CategoryModal";
import { HomepageNav } from "@/components/HomepageNav";
import { ScrollToTop } from "@/components/ScrollToTop";
import { categoryLabel } from "@/lib/categories";
import { supabase } from "@/integrations/supabase/client";
import { canonicalUrl, SITE_NAME, SITE_LOGO } from "@/lib/seo";
import type { ArticleSummary } from "@/lib/types";
import { PageEndAd } from "@/components/ads/EzoicAd";

const homeQuery = (category: string | undefined, country: string | undefined) =>
  queryOptions({
    queryKey: ["home", category ?? "all", country ?? "world"],
    queryFn: () => listArticles({ data: { limit: 24, category, country } }),
    staleTime: 30_000,
  });

const COUNTRY_LABELS: Record<string, string> = {
  IN: "India", US: "United States", GB: "United Kingdom", CA: "Canada",
  AU: "Australia", CN: "China", JP: "Japan", BR: "Brazil", FR: "France",
  DE: "Germany", AE: "UAE", SG: "Singapore", ZA: "South Africa",
  NO: "Norway",
};

const PAGE_SIZE = 24;

const cardVariants = {
  hidden: { opacity: 0, y: 24 },
  visible: (i: number) => ({
    opacity: 1, y: 0,
    transition: { duration: 0.4, delay: Math.min(i % 6, 5) * 0.06, ease: [0.2, 0.7, 0.2, 1] as const },
  }),
};

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>) => ({
    category: typeof s.category === "string" ? s.category : undefined,
    country: typeof s.country === "string" ? s.country : undefined,
  }),
  head: () => ({
    meta: [
      { title: "The United Hell — Today" },
      { name: "description", content: "The Discovery Engine — explore beyond what you came for." },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:title", content: "The United Hell — Today" },
      { property: "og:description", content: "The Discovery Engine — explore beyond what you came for." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: canonicalUrl("/") },
      { property: "og:image", content: SITE_LOGO },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "The United Hell — Today" },
      { name: "twitter:description", content: "The Discovery Engine — explore beyond what you came for." },
    ],
    links: [{ rel: "canonical", href: canonicalUrl("/") }],
  }),
  loader: async ({ context }) => {
    try {
      await context.queryClient.prefetchQuery(homeQuery(undefined, undefined));
    } catch (e) {
      console.error("Homepage loader failed:", e);
    }
  },
  component: Home,
  errorComponent: ({ error }) => (
    <div className="container-edit py-20 text-center">
      <p className="dek">We couldn't load the front page. {error.message}</p>
    </div>
  ),
  notFoundComponent: () => null,
});

function Home() {
  const search = useSearch({ from: "/" });
  const navigate = useNavigate();
  const [active, setActive] = useState<string | undefined>(search.category);
  const [showModal, setShowModal] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [country, setCountry] = useState<string>(search.country || "WORLD");
  const ingestAuth = useServerFn(curateNow);
  const ingestPublic = useServerFn(curateNowPublic);

  const [articles, setArticles] = useState<ArticleSummary[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const offsetRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const isFetchingRef = useRef(false);
  const filterKeyRef = useRef<string>("");

  const countryParam = country === "WORLD" ? undefined : country;
  const articlesQuery = useQuery(homeQuery(active, countryParam));

  // Seed articles from query data — merge new items instead of replacing
  useEffect(() => {
    const result = articlesQuery.data;
    if (!result) return;
    const items = (result as any).items ?? (Array.isArray(result) ? result : []);
    setArticles((prev) => {
      if (prev.length === 0) {
        offsetRef.current = items.length;
        setHasMore((result as any).hasMore ?? true);
        return items;
      }
      // Merge: prepend any new items that aren't already in the list
      const existingIds = new Set(prev.map((a) => a.id));
      const newItems = items.filter((a: ArticleSummary) => !existingIds.has(a.id));
      if (newItems.length > 0) {
        return [...newItems, ...prev];
      }
      return prev;
    });
  }, [articlesQuery.data]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSignedIn(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const readPrefs = () => setCountry(window.localStorage.getItem("tuh-country") || "WORLD");
    readPrefs();
    window.addEventListener("tuh-preferences", readPrefs);
    return () => window.removeEventListener("tuh-preferences", readPrefs);
  }, []);

  useEffect(() => { setActive(search.category); }, [search.category]);

  useEffect(() => {
    if (search.country) {
      setCountry(search.country);
      window.localStorage.setItem("tuh-country", search.country);
      window.dispatchEvent(new Event("tuh-preferences"));
    }
  }, [search.country]);

  const currentFilterKey = `${active ?? "all"}|${country}`;
  useEffect(() => {
    if (filterKeyRef.current !== currentFilterKey) {
      filterKeyRef.current = currentFilterKey;
      setHasMore(true);
      offsetRef.current = 0;
    }
  }, [currentFilterKey]);

  const loadMore = useCallback(async () => {
    if (isFetchingRef.current || !hasMore) return;
    isFetchingRef.current = true;
    setLoadingMore(true);
    try {
      const result = await listArticles({
        data: {
          limit: PAGE_SIZE,
          offset: offsetRef.current,
          category: active,
          country: countryParam,
        },
      });
      const newItems = (result as any).items ?? [];
      const newHasMore = (result as any).hasMore ?? true;
      if (newItems.length > 0) {
        setArticles((prev) => {
          const existingIds = new Set(prev.map((a) => a.id));
          const unique = newItems.filter((a: ArticleSummary) => !existingIds.has(a.id));
          return [...prev, ...unique];
        });
        offsetRef.current += newItems.length;
      }
      setHasMore(newHasMore && newItems.length > 0);
    } catch {
      setHasMore(true);
    } finally {
      setLoadingMore(false);
      isFetchingRef.current = false;
    }
  }, [hasMore, active, countryParam]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !loadingMore && hasMore) loadMore();
      },
      { rootMargin: "800px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore, loadingMore, hasMore]);

  async function topUp() {
    setGenerating(true);
    try {
      let result: { inserted: number };
      if (signedIn) {
        result = await ingestAuth({ data: { maxItems: 60, category: active } });
      } else {
        result = await ingestPublic({ data: { maxItems: 12, category: active } });
      }
      if (result.inserted > 0) {
        toast.success(`${result.inserted} new stories added`);
        articlesQuery.refetch();
      } else {
        toast.message("No new stories found right now — try again in a few minutes");
      }
    } catch (error) {
      toast.error("Could not curate stories: " + (error as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  const showEmptyState = articles.length === 0 && !articlesQuery.isLoading && !articlesQuery.isError && articlesQuery.isFetched;

  return (
    <div className="container-edit py-6 md:py-8">
      <HomepageNav
        activeCategory={active}
        activeCountry={country}
        onCategoryChange={(category) => {
          setActive(category);
          navigate({ to: "/", search: { category, country: country === "WORLD" ? undefined : country } });
        }}
        onCountryChange={(c) => {
          const newCountry = c ?? "WORLD";
          setCountry(newCountry);
          if (c) {
            window.localStorage.setItem("tuh-country", c);
          } else {
            window.localStorage.removeItem("tuh-country");
          }
          window.dispatchEvent(new Event("tuh-preferences"));
          navigate({ to: "/", search: { category: active, country: c } });
        }}
        onExploreAllClick={() => setShowModal(true)}
      />

      <div className="flex items-center justify-between border-b rule pb-3 mb-8">
        <div className="kicker">
          {active
            ? categoryLabel(active)
            : country === "WORLD"
              ? "Latest from all sections"
              : `Latest from ${COUNTRY_LABELS[country] ?? country}`}
        </div>
        <Link
          to="/search"
          preload="intent"
          className="inline-flex items-center gap-2 border border-foreground px-3 py-1.5 text-xs uppercase tracking-widest hover:bg-foreground hover:text-background transition"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          Search
        </Link>
      </div>

      {articles.length > 0 && !active && (
        <HeroSection lead={articles[0]} secondary={articles.slice(1, 3)} />
      )}

      {articles.length > 0 && (
        <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-3">
          {articles.map((article, i) => (
            <motion.div key={article.id} custom={i} variants={cardVariants} initial="hidden" animate="visible">
              <ArticleCard article={article} variant="default" />
            </motion.div>
          ))}
        </div>
      )}

      {showEmptyState && (
        <div className="text-center py-16">
          <Sparkles className="h-8 w-8 mx-auto mb-4 text-foreground/60" strokeWidth={1.25} />
          <p className="dek flex items-center justify-center gap-1.5">
            Bringing the universe together
            <span className="inline-flex gap-1 ml-1">
              <span className="w-1 h-1 rounded-full bg-foreground/40 animate-pulse" style={{ animationDelay: "0ms" }} />
              <span className="w-1 h-1 rounded-full bg-foreground/40 animate-pulse" style={{ animationDelay: "200ms" }} />
              <span className="w-1 h-1 rounded-full bg-foreground/40 animate-pulse" style={{ animationDelay: "400ms" }} />
            </span>
          </p>
        </div>
      )}

      {articlesQuery.isError && (
        <div className="text-center py-16">
          <p className="dek">We couldn't load stories right now. {(articlesQuery.error as Error)?.message}</p>
          <button
            onClick={() => articlesQuery.refetch()}
            className="mt-4 border border-foreground px-4 py-2 text-xs uppercase tracking-widest hover:bg-foreground hover:text-background transition"
          >
            Try again
          </button>
        </div>
      )}

      {articlesQuery.isLoading && articles.length === 0 && (
        <ArticleCardSkeletonGrid count={6} />
      )}

      <div ref={sentinelRef} className="h-1" />

      {loadingMore && (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      <CategoryModal isOpen={showModal} onClose={() => setShowModal(false)} />
      <ScrollToTop />
      <PageEndAd />
    </div>
  );
}

function HeroSection({ lead, secondary }: { lead: ArticleSummary; secondary: ArticleSummary[] }) {
  const leadImage = lead.cover_image_url;
  return (
    <section className="mb-12">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.2, 0.7, 0.2, 1] }}
      >
        <Link to="/article/$slug" params={{ slug: lead.slug }} className="group grid gap-6 lg:grid-cols-12 lg:gap-8 items-stretch">
          <div className="lg:col-span-8 overflow-hidden border rule bg-muted/30">
            {leadImage && (
              <div className="aspect-[16/9] overflow-hidden">
                <img
                  src={leadImage}
                  alt={lead.title}
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
                  loading="eager"
                />
              </div>
            )}
            <div className="p-6 md:p-8">
              <div className="kicker mb-3">{categoryLabel(lead.category)}</div>
              <h2 className="font-serif text-3xl md:text-5xl leading-tight tracking-tight group-hover:underline decoration-1 underline-offset-4">
                {lead.title}
              </h2>
              {lead.dek && <p className="dek mt-4 line-clamp-3">{lead.dek}</p>}
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-col gap-6">
            {secondary.map((a) => {
              const img = a.cover_image_url;
              return (
                <Link
                  key={a.id}
                  to="/article/$slug"
                  params={{ slug: a.slug }}
                  className="group flex gap-4 border rule p-4 hover:bg-muted/40 transition-colors"
                >
                  {img && (
                    <div className="w-28 h-28 shrink-0 overflow-hidden">
                      <img src={img} alt="" className="h-full w-full object-cover" loading="lazy" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="kicker mb-2">{categoryLabel(a.category)}</div>
                    <h3 className="font-serif text-lg leading-snug group-hover:underline decoration-1 underline-offset-4">
                      {a.title}
                    </h3>
                  </div>
                </Link>
              );
            })}
          </div>
        </Link>
      </motion.div>
    </section>
  );
}
