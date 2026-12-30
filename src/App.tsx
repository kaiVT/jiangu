import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BLOGGER_META } from "./lib/bloggers";
import { fetchAllLiveSheets, type LiveSheetData } from "./lib/fetch-sheets";
import {
  type Holding,
  type Quote,
  averageGap,
  buildTickerNames,
  normalizeSearch,
  tickerSearchNames,
  cleanDisplayNote,
  dropLevelsInReason,
  parseKeyLevels,
  holdingPlans,
  holdingQuote,
  formatTickerPrice,
  groupAuthors,
  hasFreshAuthorHoldings,
  holdingChangeSummary,
  AUTHOR_ORDER,
  isBannedTicker,
  isFreshHoldingChange,
  isFreshQuote,
  isNonBuyText,
  pct,
  quoteStatus,
  shortDate,
  todayEtDateKey,
  winRate,
} from "./lib/sheet";

import { BottomNav, type AppNavTab } from "./components/BottomNav";
import { OverviewTab } from "./components/OverviewTab";
import { TickerSummaryCard } from "./components/TickerSummaryCard";

type ThemePref = "system" | "light" | "dark" | "paper";
type ResolvedTheme = "light" | "dark" | "paper";
type StatusFilter = "all" | "buy" | "wait" | "up";
type BloggerStatusFilter = StatusFilter;

const OVERVIEW_TAB_ID = "__overview__";

const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: "#FFFFFF",
  dark: "#0C0E13",
  paper: "#FBF9F4",
};

type OverlaySnapshot = {
  jgDepth: number;
  jgSettings?: boolean;
  jgDetail?: string | null;
};

function readSnapshot(): OverlaySnapshot {
  const st = window.history.state as OverlaySnapshot | null;
  if (st && typeof st === "object" && typeof st.jgDepth === "number") return st;
  return { jgDepth: 0 };
}

/** Which segment a row belongs to; follows the same rule as its status label. */
function segmentOf(q: Quote): "buy" | "wait" | "up" {
  const kind = quoteStatus(q).kind;
  return kind === "buy" ? "buy" : kind === "up" ? "up" : "wait";
}

/** Subtle buy-point proximity progress bar (0–100%). Fuller = closer to or already at buy point. */
function buyDistanceBar(q: Quote): { pct: number; tone: "buy" | "wait" | "up" } | null {
  if (q.buy == null || q.buy <= 0 || q.spot <= 0) return null;
  const kind = quoteStatus(q).kind;
  const distPct = ((q.spot - q.buy) / q.buy) * 100;
  if (kind === "buy" || distPct <= 0) {
    return { pct: 100, tone: "buy" };
  }
  if (kind === "up") {
    return { pct: 22, tone: "up" };
  }
  if (distPct <= 3) {
    return { pct: Math.round(96 - (distPct / 3) * 14), tone: "buy" };
  }
  if (distPct <= 15) {
    return { pct: Math.round(80 - ((distPct - 3) / 12) * 52), tone: "wait" };
  }
  return { pct: 16, tone: "wait" };
}

const THEME_KEY = "jiangu_theme_v2";
const DEFAULT_TAB_KEY = "jiangu_default_tab_v1";

function loadThemePref(): ThemePref {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === "system" || saved === "light" || saved === "dark" || saved === "paper") {
    return saved;
  }
  return "system";
}

function resolveTheme(pref: ThemePref): ResolvedTheme {
  if (pref !== "system") return pref;
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

/**
 * Default tab: __overview__ or a stored blogger stays; anything else opens the first blogger.
 * Resolved synchronously so the first paint is already right.
 */
function loadDefaultTab(): string {
  try {
    const saved = localStorage.getItem(DEFAULT_TAB_KEY);
    if (saved === OVERVIEW_TAB_ID) return OVERVIEW_TAB_ID;
    if (saved && AUTHOR_ORDER.includes(saved)) return saved;
  } catch {
    // storage unavailable
  }
  return AUTHOR_ORDER[0];
}

function formatSyncTime(date: Date): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function groupByDate(
  rows: Quote[],
  todayKey: number,
): { dateLabel: string; dateKey: number; rows: Quote[] }[] {
  const map = new Map<string, { dateLabel: string; dateKey: number; rows: Quote[] }>();
  for (const row of rows) {
    // Rows without a usable date go to a last group instead of showing 「未知日期」
    const dated = Boolean(row.date && row.dateKey);
    const base = dated ? shortDate(row.date) : "日期待补";
    const label = dated && row.dateKey === todayKey ? `今天 · ${base}` : base;
    const groupKey = dated ? row.dateKey : -1;
    const key = `${groupKey}|${label}`;
    const bucket = map.get(key) ?? { dateLabel: label, dateKey: groupKey, rows: [] };
    bucket.rows.push(row);
    map.set(key, bucket);
  }
  return [...map.values()]
    .sort((a, b) => b.dateKey - a.dateKey)
    .map((group) => ({
      ...group,
      rows: group.rows.sort((a, b) => a.ticker.localeCompare(b.ticker)),
    }));
}

function FreshDot() {
  return <span className="fresh-dot" aria-label="最近3天更新" />;
}

export default function App() {
  const [data, setData] = useState<LiveSheetData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [themePref, setThemePref] = useState<ThemePref>(loadThemePref);
  const [defaultTab, setDefaultTab] = useState<string>(loadDefaultTab);
  const [navTab, setNavTab] = useState<AppNavTab>(() =>
    loadDefaultTab() === OVERVIEW_TAB_ID ? "overview" : "bloggers",
  );
  const [activeTab, setActiveTab] = useState<string>(() => {
    const saved = loadDefaultTab();
    return saved === OVERVIEW_TAB_ID ? AUTHOR_ORDER[0] : saved;
  });
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [search, setSearch] = useState("");
  const [searchAuthorFilter, setSearchAuthorFilter] = useState<string | null>(null);
  const [bloggerStatus, setBloggerStatus] = useState<BloggerStatusFilter>("all");
  const [refreshDone, setRefreshDone] = useState(false);
  const refreshDoneTimer = useRef<number | null>(null);
  // Manual refresh failed while earlier data is still shown
  const [refreshFailed, setRefreshFailed] = useState(false);

  const [expandedQuoteId, setExpandedQuoteId] = useState<string | null>(null);
  const [holdingsOpen, setHoldingsOpen] = useState(false);
  const [expandedHoldingId, setExpandedHoldingId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const settingsTouchStartY = useRef<number | null>(null);
  const settingsHistoryPushed = useRef<boolean>(false);
  const settingsScrollY = useRef<number>(0);
  const searchScrollY = useRef<number | null>(null);
  const prevNavTab = useRef<"overview" | "bloggers">("bloggers");
  const skipSearchFocus = useRef<boolean>(false);
  const expandAnchor = useRef<{ id: string; top: number; bottom: number } | null>(null);
  const detailScrollY = useRef<number>(0);

  // We restore scroll ourselves; the browser's own restoration jumps to the top on history.back()
  useEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    // A reload keeps the previous history.state. No overlay is open after a fresh load, so a
    // stale detail/settings entry would make the next open reuse it (replaceState) and the
    // back button would then lose the list scroll position. Reset it synchronously on load.
    const st = readSnapshot();
    if (st.jgDepth || st.jgDetail || st.jgSettings) window.history.replaceState({ jgDepth: 0 }, "");
  }, []);

  // Sync theme + meta theme-color with system preference when set to "system"
  useEffect(() => {
    const apply = () => {
      const resolved = resolveTheme(themePref);
      document.documentElement.setAttribute("data-theme", resolved);
      const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", THEME_COLORS[resolved]);
    };
    apply();
    localStorage.setItem(THEME_KEY, themePref);
    if (themePref !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => apply();
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [themePref]);

  // Lock background scroll and bind browser/iOS back gesture while Settings Sheet is open
  useEffect(() => {
    if (!settingsOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (!settingsHistoryPushed.current) {
      const cur = readSnapshot();
      window.history.pushState(
        { ...cur, jgDepth: cur.jgDepth + 1, jgSettings: true } satisfies OverlaySnapshot,
        "",
      );
      settingsHistoryPushed.current = true;
    }
    return () => {
      document.body.style.overflow = prevOverflow;
      // Put the list back exactly where it was, including after the async history.back()
      const y = settingsScrollY.current;
      const restore = () => window.scrollTo(0, y);
      restore();
      requestAnimationFrame(restore);
      window.addEventListener("popstate", restore, { once: true });
      window.setTimeout(() => {
        window.removeEventListener("popstate", restore);
      }, 400);
    };
  }, [settingsOpen]);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    if (settingsHistoryPushed.current) {
      settingsHistoryPushed.current = false;
      if (readSnapshot().jgSettings) window.history.back();
    }
  }, []);

  // One popstate handler for every overlay: settings and an expanded detail.
  // The entry we land on says what should be open, so back never leaves a stray state.
  useEffect(() => {
    const onPopState = () => {
      const st = readSnapshot();
      if (!st.jgSettings) settingsHistoryPushed.current = false;
      setSettingsOpen(Boolean(st.jgSettings));
      const detail = st.jgDetail ?? null;
      setExpandedQuoteId((prev) => {
        // Closed by browser back / swipe: return to the scroll position where it was opened
        if (prev && !detail) {
          const y = detailScrollY.current;
          window.scrollTo(0, y);
          requestAnimationFrame(() => window.scrollTo(0, y));
        }
        return detail;
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  /** Open a detail: one history entry; switching straight to another row reuses it. */
  const toggleQuote = useCallback((id: string, row: HTMLElement) => {
    // Keep any temporary top space while the user opens/closes rows: removing it here would
    // move the tapped row. It is absorbed on scroll, or dropped when the view changes.
    const r = row.getBoundingClientRect();
    expandAnchor.current = { id, top: r.top, bottom: r.bottom };
    const st = readSnapshot();
    if (expandedQuoteId === id) {
      setExpandedQuoteId(null);
      if (st.jgDetail) window.history.back();
      return;
    }
    if (st.jgDetail) {
      window.history.replaceState({ ...st, jgDetail: id } satisfies OverlaySnapshot, "");
    } else {
      detailScrollY.current = window.scrollY;
      window.history.pushState(
        { ...st, jgDepth: st.jgDepth + 1, jgDetail: id } satisfies OverlaySnapshot,
        "",
      );
    }
    setExpandedQuoteId(id);
  }, [expandedQuoteId]);

  // Temporary top space added by the #9 correction when the page could not scroll further up
  const anchorPad = useRef(0);
  const setAnchorPad = (px: number) => {
    anchorPad.current = px > 0.5 ? px : 0;
    const main = document.querySelector<HTMLElement>("main");
    if (main) main.style.paddingTop = anchorPad.current ? `${anchorPad.current}px` : "";
  };
  /** Drop the temporary top space when leaving the current view (tab, search, filter). */
  const clearAnchorPad = () => {
    if (!anchorPad.current) return;
    const pad = anchorPad.current;
    setAnchorPad(0);
    window.scrollBy(0, -pad);
  };

  // Once the page has scrolled far enough down that the temporary space is off-screen
  // (scrollY >= pad), remove it and shift scrollY by the same amount: nothing visible moves.
  useEffect(() => {
    const onScroll = () => {
      const pad = anchorPad.current;
      if (!pad || window.scrollY < pad - 0.5) return;
      setAnchorPad(0);
      window.scrollBy(0, -pad);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // #9: keep the tapped row where it was when another row's detail above it collapses.
  // Runs before paint, so there is no visible flash; browser scroll anchoring is disabled.
  useLayoutEffect(() => {
    const a = expandAnchor.current;
    if (!a) return;
    expandAnchor.current = null;
    const el = document.querySelector<HTMLElement>(
      `[data-quote-id="${CSS.escape(a.id)}"] > .quote-row`,
    );
    if (!el) return;
    const now = el.getBoundingClientRect();
    const delta = now.top - a.top;
    if (Math.abs(delta) > 0.5) {
      const y0 = window.scrollY;
      window.scrollBy(0, delta);
      const moved = window.scrollY - y0;
      // Near the top of the page the correction can run out of scroll room (scrollY would go
      // below 0). Make up the missing distance with temporary space above the list, so the
      // tapped row still stays where it was. The space goes away on the next tap.
      const missing = delta - moved;
      if (delta < 0 && missing < -0.5) {
        setAnchorPad(anchorPad.current - missing);
        window.scrollBy(0, missing);
      } else if (delta > 0 && anchorPad.current > 0) {
        // Content grew above the row while temporary space is present: give the space back first
        const give = Math.min(anchorPad.current, delta - moved);
        if (give > 0.5) {
          setAnchorPad(anchorPad.current - give);
          window.scrollBy(0, -give);
        }
      }
    }
    // Only if the row was already partly hidden before the tap, reveal it with minimal scrolling
    const stickyBottom = document.querySelector(".top-sticky")?.getBoundingClientRect().bottom ?? 0;
    const vh = window.innerHeight;
    const wasHidden = a.top < stickyBottom - 0.5 || a.bottom > vh + 0.5;
    if (!wasHidden) return;
    const r = el.getBoundingClientRect();
    if (r.top < stickyBottom) window.scrollBy(0, r.top - stickyBottom);
    else if (r.bottom > vh && r.top > stickyBottom) window.scrollBy(0, Math.min(r.bottom - vh, r.top - stickyBottom));
  }, [expandedQuoteId]);

  // Any view change drops the temporary top space so it never leaks onto another tab/search/filter.
  useLayoutEffect(() => {
    clearAnchorPad();
  }, [activeTab, navTab, bloggerStatus]);

  /** Leave the current list view (tab switch): drop our overlay entries without leaving the site. */
  const dropOverlays = useCallback(() => {
    const st = readSnapshot();
    if (st.jgDepth > 0 && !st.jgSettings) window.history.go(-st.jgDepth);
  }, []);

  useEffect(() => {
    if (navTab === "search") {
      if (skipSearchFocus.current) {
        skipSearchFocus.current = false;
        return;
      }
      setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [navTab]);

  // Reset blogger filter chip whenever search query changes
  useEffect(() => {
    setSearchAuthorFilter(null);
  }, [search]);


  const handleSetDefaultTab = (tab: string) => {
    setDefaultTab(tab);
    localStorage.setItem(DEFAULT_TAB_KEY, tab);
  };

  const loadData = useCallback(async (forceBust = false) => {
    if (forceBust) {
      setRefreshing(true);
      setRefreshDone(false);
      setRefreshFailed(false);
    } else setLoading(true);
    setError(null);
    try {
      const live = await fetchAllLiveSheets(forceBust);
      // Every sheet failed: keep showing data already on screen, otherwise show the retry message
      setData((prev) => (live.loadFailed && prev && !prev.loadFailed ? prev : live));
      if (forceBust && live.loadFailed) {
        // Keep the previous data and its real timestamp; never claim 「已更新」
        setRefreshFailed(true);
      } else if (forceBust) {
        setRefreshFailed(false);
        setRefreshDone(true);
        if (refreshDoneTimer.current) window.clearTimeout(refreshDoneTimer.current);
        refreshDoneTimer.current = window.setTimeout(() => setRefreshDone(false), 1800);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "拉取 Google Sheet 失败");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const cleanBloggerQuotes = useMemo(() => {
    if (!data) return [];
    return data.bloggerQuotes.filter(
      (q) => !isBannedTicker(q.ticker) && !isNonBuyText(q.direction),
    );
  }, [data]);

  const authorGroups = useMemo(() => {
    if (!data) return [];
    return groupAuthors(cleanBloggerQuotes, data.holdingsBook);
  }, [data, cleanBloggerQuotes]);

  const tabIds = useMemo(() => {
    return authorGroups.map((g) => g.id);
  }, [authorGroups]);

  useEffect(() => {
    if (data && tabIds.length && !tabIds.includes(activeTab)) {
      setActiveTab(tabIds[0]);
    }
  }, [data, tabIds, activeTab]);

  const todayKey = useMemo(() => todayEtDateKey(data?.syncedAt ?? new Date()), [data]);

  const freshTabs = useMemo(() => {
    const set = new Set<string>();
    if (!data) return set;
    for (const g of authorGroups) {
      const hasFreshQ = g.rows.some((q) => isFreshQuote(q, todayKey));
      const hasFreshH = hasFreshAuthorHoldings(
        g.id,
        (data.holdingsBook[g.id] ?? []).filter((h) => !isBannedTicker(h.ticker) && (h.shares == null || h.shares > 0)),
        data.snapshots,
        data.trades,
        todayKey,
      );
      if (hasFreshQ || hasFreshH) {
        set.add(g.id);
      }
    }
    return set;
  }, [data, authorGroups, todayKey]);

  const searchQuery = search.trim().toLowerCase();
  const needle = normalizeSearch(search);
  // Names known per ticker (alias table + names used anywhere in the sheets for that ticker)
  const tickerNames = useMemo(
    () => buildTickerNames(cleanBloggerQuotes, data?.holdingsBook ?? {}),
    [cleanBloggerQuotes, data],
  );
  const isSearchMode = navTab === "search";

  // Cancelling search puts the list back where it was before search opened
  const wasSearchMode = useRef(false);
  useLayoutEffect(() => {
    if (wasSearchMode.current && !isSearchMode && searchScrollY.current != null) {
      const y = searchScrollY.current;
      searchScrollY.current = null;
      window.scrollTo(0, y);
    }
    wasSearchMode.current = isSearchMode;
  }, [isSearchMode]);

  const exitSearch = useCallback(() => {
    dropOverlays();
    setSearch("");
    setSearchAuthorFilter(null);
    setExpandedQuoteId(null);
    setNavTab(prevNavTab.current);
  }, [dropOverlays]);

  const handleSelectNavTab = useCallback(
    (next: AppNavTab) => {
      if (next === navTab) {
        if (next === "search") searchInputRef.current?.focus();
        else window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      dropOverlays();
      setExpandedQuoteId(null);
      setExpandedHoldingId(null);
      if (next === "search") {
        if (navTab === "overview" || navTab === "bloggers") {
          prevNavTab.current = navTab;
        }
        searchScrollY.current = window.scrollY;
        window.scrollTo(0, 0);
        setNavTab("search");
      } else {
        setSearch("");
        setSearchAuthorFilter(null);
        searchScrollY.current = null;
        prevNavTab.current = next;
        setNavTab(next);
        window.scrollTo(0, 0);
      }
    },
    [navTab, dropOverlays],
  );

  const handlePickTickerFromOverview = useCallback(
    (ticker: string) => {
      dropOverlays();
      prevNavTab.current = "overview";
      searchScrollY.current = window.scrollY;
      skipSearchFocus.current = true;
      setExpandedQuoteId(null);
      setSearchAuthorFilter(null);
      setSearch(ticker);
      setNavTab("search");
      window.scrollTo(0, 0);
    },
    [dropOverlays],
  );

  const handlePickBloggerFromOverview = useCallback(
    (bloggerId: string) => {
      dropOverlays();
      setExpandedQuoteId(null);
      setExpandedHoldingId(null);
      setHoldingsOpen(false);
      setBloggerStatus("all");
      setActiveTab(bloggerId);
      prevNavTab.current = "bloggers";
      setNavTab("bloggers");
      window.scrollTo(0, 0);
    },
    [dropOverlays],
  );

  // Escape key clears and exits search cleanly
  useEffect(() => {
    if (!isSearchMode || settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        exitSearch();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSearchMode, settingsOpen, exitSearch]);

  const hotConsensusTickers = useMemo(() => {
    const map = new Map<string, { ticker: string; authors: Set<string>; buyCount: number; total: number }>();
    for (const q of cleanBloggerQuotes) {
      const sym = q.ticker.toUpperCase();
      let entry = map.get(sym);
      if (!entry) {
        entry = { ticker: sym, authors: new Set(), buyCount: 0, total: 0 };
        map.set(sym, entry);
      }
      entry.authors.add(q.author || "老李");
      entry.total += 1;
      if (quoteStatus(q).kind === "buy") entry.buyCount += 1;
    }
    return [...map.values()]
      .filter((e) => e.authors.size >= 2)
      .sort((a, b) => b.buyCount - a.buyCount || b.authors.size - a.authors.size || b.total - a.total)
      .slice(0, 8)
      .map((e) => ({ ticker: e.ticker, authorCount: e.authors.size, buyCount: e.buyCount }));
  }, [cleanBloggerQuotes]);

  const searchResults = useMemo(() => {
    if (!searchQuery) return [];
    const all = cleanBloggerQuotes;
    return all
      .filter((q) => {
        const hay = normalizeSearch(
          `${q.ticker} ${q.name} ${q.author} ${q.direction} ${cleanDisplayNote(q.note).full} ${tickerSearchNames(tickerNames, q.ticker).join(" ")}`,
        );
        return hay.includes(needle);
      })
      .sort((a, b) => b.dateKey - a.dateKey || a.ticker.localeCompare(b.ticker));
  }, [cleanBloggerQuotes, searchQuery, needle, tickerNames]);

  const searchSummary = useMemo(() => {
    if (!searchResults.length) return null;
    const byTicker = new Map<string, Quote[]>();
    for (const r of searchResults) {
      const sym = r.ticker.toUpperCase();
      const arr = byTicker.get(sym) ?? [];
      arr.push(r);
      byTicker.set(sym, arr);
    }
    if (byTicker.size === 1) {
      const [[ticker, rows]] = byTicker.entries();
      return { ticker, rows };
    }
    const exactKey = searchQuery.toUpperCase();
    if (byTicker.has(exactKey)) {
      return { ticker: exactKey, rows: byTicker.get(exactKey)! };
    }
    return null;
  }, [searchResults, searchQuery]);

  const displayedSearchResults = useMemo(() => {
    const base = searchSummary ? searchSummary.rows : searchResults;
    if (!searchAuthorFilter) return base;
    return base.filter((q) => (q.author || "老李") === searchAuthorFilter);
  }, [searchSummary, searchResults, searchAuthorFilter]);

  const activeAuthorGroup = useMemo(
    () => authorGroups.find((g) => g.id === activeTab) ?? null,
    [authorGroups, activeTab],
  );

  const bloggerSegCounts = useMemo(() => {
    const rows = activeAuthorGroup?.rows ?? [];
    const c = { all: rows.length, buy: 0, wait: 0, up: 0 };
    for (const q of rows) c[segmentOf(q)] += 1;
    return c;
  }, [activeAuthorGroup]);

  const activeHoldings: Holding[] = useMemo(() => {
    if (!data) return [];
    return (data.holdingsBook[activeTab] ?? []).filter(
      (h) => !isBannedTicker(h.ticker) && (h.shares == null || h.shares > 0),
    );
  }, [data, activeTab]);

  const activeHoldingsHasFresh = useMemo(() => {
    if (!data) return false;
    return hasFreshAuthorHoldings(
      activeTab,
      activeHoldings,
      data.snapshots,
      data.trades,
      todayKey,
    );
  }, [data, activeTab, activeHoldings, todayKey]);

  const bloggerFiltered = useMemo(() => {
    if (!activeAuthorGroup) return [];
    return activeAuthorGroup.rows.filter((q) => {
      if (bloggerStatus !== "all" && segmentOf(q) !== bloggerStatus) return false;
      return true;
    });
  }, [activeAuthorGroup, bloggerStatus]);

  const renderQuoteRow = (q: Quote, showSourceInSub: boolean) => {
    const expanded = expandedQuoteId === q.id;
    const status = quoteStatus(q);
    const parts: string[] = [];
    if (showSourceInSub) {
      parts.push(q.author);
      if (q.direction) parts.push(q.direction);
    } else {
      parts.push(q.direction || q.name);
    }
    const subtitle = parts.join(" · ");

    // #6: every list shows the buy point only; the add price lives in the detail and is never passed off as one
    // #6: buy point first; a row with only an add price shows that price, named 加仓; no price at all -> 暂无买点
    const subPrice =
      q.buy != null
        ? `买点 ${formatTickerPrice(q.buy, q.ticker)}`
        : q.add != null
          ? `加仓 ${formatTickerPrice(q.add, q.ticker)}`
          : "暂无买点";

    const { summary: cleanNote, hasRaw } = cleanDisplayNote(q.note);
    const keyLevels = q.levels
      ? dropLevelsInReason(parseKeyLevels(q.levels, q.ticker, q.spot), cleanNote)
      : { levels: [], wording: [] };
    const distBar = buyDistanceBar(q);

    return (
      <div key={q.id} className="quote-item" data-quote-id={q.id}>
        <button
          type="button"
          className="quote-row"
          aria-expanded={expanded}
          onClick={(e) => toggleQuote(q.id, e.currentTarget)}
        >
          <div className="quote-main">
            <div className="quote-ticker">
              <span>{q.ticker}</span>
              {isFreshQuote(q, todayKey) && <FreshDot />}
            </div>
            {subtitle && <div className="quote-sub">{subtitle}</div>}
            {distBar && (
              <div className="quote-dist-bar" aria-hidden="true">
                <span
                  className={`quote-dist-fill ${distBar.tone}`}
                  style={{ width: `${distBar.pct}%` }}
                />
              </div>
            )}
          </div>
          <div className="quote-right">
            <div className="quote-spot">{formatTickerPrice(q.spot, q.ticker)}</div>
            {subPrice && <div className="quote-subprice">{subPrice}</div>}
            <div className={`quote-status ${status.kind}`}>{status.label}</div>
          </div>
        </button>

        {expanded && (
          <div className="quote-detail">
            <div className="detail-kv-grid">
              <div className="detail-kv">
                <span className="detail-k">现价</span>
                <span className="detail-v">{formatTickerPrice(q.spot, q.ticker)}</span>
              </div>
              {q.buy != null && (
                <div className="detail-kv">
                  <span className="detail-k">买点</span>
                  <span className="detail-v">{formatTickerPrice(q.buy, q.ticker)}</span>
                </div>
              )}
              {q.add != null && (
                <div className="detail-kv">
                  <span className="detail-k">加仓价</span>
                  <span className="detail-v">{formatTickerPrice(q.add, q.ticker)}</span>
                </div>
              )}
              <div className="detail-kv">
                <span className="detail-k">涨跌</span>
                <span className="detail-v">{pct(q.gap)}</span>
              </div>
            </div>

            {(keyLevels.levels.length > 0 || keyLevels.wording.length > 0) && (
              <div className="detail-levels">
                {keyLevels.levels.map((lv) => (
                  <span key={`${lv.label}|${lv.value}`} className={`level-chip${lv.broken ? " broken" : ""}`}>
                    <span className="level-k">{lv.broken ? `已跌破${lv.label}` : lv.label}</span>
                    <span className="level-v">{lv.value}</span>
                  </span>
                ))}
                {keyLevels.wording.map((w) => (
                  <div key={w} className="level-wording">
                    <span className="level-k">目标价/止损</span>
                    {w}
                  </div>
                ))}
              </div>
            )}

            {cleanNote && <div className="detail-note">{cleanNote}</div>}

            <div className="detail-footer">
              {q.href && !q.href.includes("drive.google.com") && (
                <a
                  className="detail-link"
                  href={q.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {q.hrefLabel} ↗
                </a>
              )}
              {hasRaw && q.note && (
                <details className="raw-details">
                  <summary>原始记录</summary>
                  <div className="raw-body">{q.note}</div>
                </details>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderDateGroups = (rows: Quote[], showSourceInSub: boolean) => {
    const groups = groupByDate(rows, todayKey);
    if (!groups.length) {
      return <div className="state-box">暂无符合条件的记录</div>;
    }
    return (
      <>
        {groups.map((g, idx) => (
          <div key={`${g.dateKey}-${g.dateLabel}`} className={`date-group${idx === 0 ? " first" : ""}`}>
            <div className="date-heading">{g.dateLabel}</div>
            {g.rows.map((q) => renderQuoteRow(q, showSourceInSub))}
          </div>
        ))}
      </>
    );
  };

  const bloggerMeta = BLOGGER_META[activeTab];
  const latestHoldingDate = activeHoldings.length
    ? shortDate(
        activeHoldings.reduce((max, h) => (h.dateKey > max.dateKey ? h : max), activeHoldings[0]).date,
      )
    : "";

  return (
    <div className="app-shell">
      {/* Stays on screen so settings can be opened, and closed again, at any scroll position */}
      <div className="top-sticky">
      <header className="top-bar">
        <div className="brand-group">
          <h1 className="brand-title">荐股</h1>
          {data && !data.loadFailed && (
            <button
              type="button"
              className="sync-text"
              title="点击重新拉取实时 Google Sheet"
              aria-label="刷新数据"
              disabled={refreshing}
              onClick={() => void loadData(true)}
            >
              <svg
                className={`sync-icon${refreshing ? " spinning" : ""}`}
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="21 4 21 10 15 10" />
                <path d="M20.5 14.5A8.5 8.5 0 1 1 18 5.3L21 8" />
              </svg>
              <span aria-live="polite">
                {refreshing
                  ? "更新中…"
                  : refreshFailed
                    ? "刷新失败，点此重试"
                    : refreshDone
                      ? `已更新 ${formatSyncTime(data.syncedAt)}`
                      : `${formatSyncTime(data.syncedAt)} 更新`}
              </span>
            </button>
          )}
        </div>
        <div className="top-actions">
          <button
            type="button"
            className={`icon-btn${settingsOpen ? " active" : ""}`}
            aria-label="设置"
            onClick={() => {
              settingsScrollY.current = window.scrollY;
              setSettingsOpen(true);
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </header>

      {isSearchMode && (
        <div className="search-bar-row">
          <div className="search-wrap">
            <svg
              className="search-icon"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              ref={searchInputRef}
              type="text"
              className="search-input"
              placeholder="全站搜索代码、公司或博主"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="search-clear"
                aria-label="清空搜索"
                onClick={() => setSearch("")}
              >
                ×
              </button>
            )}
          </div>
          <button
            type="button"
            className="search-cancel"
            onClick={exitSearch}
          >
            取消
          </button>
        </div>
      )}
      </div>

      {/* Show source tabs only on the Bloggers tab */}
      {navTab === "bloggers" && (
        <div className="tabs-shell">
          <nav className="tabs-row" aria-label="来源分类">
            {tabIds.map((tab) => (
              <button
                key={tab}
                type="button"
                className={`tab-btn${activeTab === tab ? " active" : ""}`}
                onClick={() => {
                  dropOverlays();
                  setActiveTab(tab);
                  setHoldingsOpen(false);
                  setExpandedQuoteId(null);
                  setExpandedHoldingId(null);
                  setBloggerStatus("all");
                }}
              >
                <span>{tab}</span>
                {freshTabs.has(tab) && <FreshDot />}
              </button>
            ))}
          </nav>
          <div className="tabs-fade" aria-hidden="true" />
        </div>
      )}

      {error && <div className="error-banner">{error}</div>}

      {loading && !data ? (
        <main className="jg-skeleton-wrap" aria-busy="true" aria-label="正在加载数据" data-testid="loading-skeleton">
          <div className="jg-skeleton-head">
            <div className="jg-skeleton jg-skeleton-avatar" />
            <div className="jg-skeleton-lines">
              <div className="jg-skeleton jg-skeleton-line w-40" />
              <div className="jg-skeleton jg-skeleton-line w-28" />
            </div>
          </div>
          <div className="jg-skeleton jg-skeleton-pill" />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="jg-skeleton-row">
              <div className="jg-skeleton-lines flex-1">
                <div className="jg-skeleton jg-skeleton-line w-24" />
                <div className="jg-skeleton jg-skeleton-line w-56" />
              </div>
              <div className="jg-skeleton-lines right">
                <div className="jg-skeleton jg-skeleton-line w-16" />
                <div className="jg-skeleton jg-skeleton-line w-12" />
              </div>
            </div>
          ))}
        </main>
      ) : navTab === "overview" ? (
        <OverviewTab
          quotes={cleanBloggerQuotes}
          authorGroups={authorGroups}
          onPickTicker={handlePickTickerFromOverview}
          onPickBlogger={handlePickBloggerFromOverview}
        />
      ) : isSearchMode ? (
        <main data-testid="search-tab">
          {searchQuery ? (
            <>
              {searchSummary && (
                <TickerSummaryCard
                  ticker={searchSummary.ticker}
                  rows={searchSummary.rows}
                  selectedAuthor={searchAuthorFilter}
                  onSelectAuthor={setSearchAuthorFilter}
                />
              )}
              <div className="summary-row">
                <div className="summary-left">
                  {searchAuthorFilter ? (
                    <>
                      <b>{searchAuthorFilter}</b> 匹配 <b>{displayedSearchResults.length}</b> 条记录
                    </>
                  ) : (
                    <>
                      全站匹配 <b>{displayedSearchResults.length}</b> 条记录
                    </>
                  )}
                </div>
              </div>
              {renderDateGroups(displayedSearchResults, true)}
            </>
          ) : (
            <div className="search-empty-wrap">
              <div className="search-empty-hint">输入股票代码、公司名或博主名开始全站搜索</div>
              {hotConsensusTickers.length > 0 && (
                <div className="search-hot-section">
                  <div className="search-hot-label">热门共振</div>
                  <div className="search-hot-chips">
                    {hotConsensusTickers.map((item) => (
                      <button
                        key={item.ticker}
                        type="button"
                        className="search-hot-chip"
                        data-testid={`hot-chip-${item.ticker}`}
                        onClick={() => {
                          skipSearchFocus.current = true;
                          setSearch(item.ticker);
                        }}
                      >
                        <span className="search-hot-sym">{item.ticker}</span>
                        <span className="search-hot-meta">
                          {item.buyCount > 0 ? `${item.buyCount}到价` : `${item.authorCount}位`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      ) : (
        <main>
          {bloggerMeta && !data?.loadFailed && (
            <div className="blogger-card">
              <div
                className="blogger-avatar"
                style={{ background: bloggerMeta.badgeBg }}
              >
                {bloggerMeta.badgeText}
              </div>
              <div className="blogger-info">
                <div className="blogger-name-row">
                  <a
                    className="blogger-name"
                    href={bloggerMeta.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {bloggerMeta.title}
                  </a>
                </div>
                <div className="blogger-handle">{bloggerMeta.handle}</div>
              </div>
            </div>
          )}

          {activeHoldings.length > 0 && (
            <section className="holdings-wrap">
              <button
                type="button"
                className="holdings-toggle"
                onClick={() => setHoldingsOpen((v) => !v)}
              >
                <span className="holdings-label">
                  <span>持仓</span>
                  {activeHoldingsHasFresh && <FreshDot />}
                </span>
                <span className="holdings-count">
                  {activeHoldings.length} {holdingsOpen ? "⌄" : "›"}
                </span>
              </button>

              {holdingsOpen && (
                <div className="holdings-panel">
                  <div className="holdings-meta">
                    持仓 {activeHoldings.length} 只 · 截至 {latestHoldingDate}
                  </div>
                  <div className="holdings-cols">
                    <span>股票</span>
                    <span>股数</span>
                    <span>均价</span>
                    <span>现价</span>
                    <span>盈亏</span>
                  </div>
                  {activeHoldings.map((h) => {
                    const isOpen = expandedHoldingId === h.id;
                    const changeInfo = holdingChangeSummary(
                      h,
                      data?.snapshots ?? [],
                      data?.trades ?? [],
                    );
                    const pnlClass =
                      h.pnlPct == null ? "" : h.pnlPct >= 0 ? "pos" : "neg";
                    const cleanSaid = cleanDisplayNote(holdingQuote(h.said, h.note));
                    const plans = holdingPlans(h.note);
                    // The rest of the note is crawl/screenshot provenance, so it only goes into 原始记录
                    const rawCombined = [h.change, h.said, h.note].filter(Boolean).join("\n");
                    return (
                      <div key={h.id} className="holding-item">
                        <button
                          type="button"
                          className="holding-row"
                          onClick={() => setExpandedHoldingId(isOpen ? null : h.id)}
                        >
                          <div className="holding-grid">
                            <span className="holding-sym">
                              <span className="holding-caret">
                                {isOpen ? "⌄" : "›"}
                              </span>
                              <span className="holding-sym-text">{h.ticker}</span>
                              {isFreshHoldingChange(
                                h,
                                data?.snapshots ?? [],
                                data?.trades ?? [],
                                todayKey,
                              ) && <FreshDot />}
                            </span>
                            <span className="holding-num">
                              {h.shares != null ? h.shares.toLocaleString("en-US") : "—"}
                            </span>
                            <span className="holding-cost">
                              {h.cost != null ? formatTickerPrice(h.cost, h.ticker) : "—"}
                            </span>
                            <span className="holding-spot">
                              {h.spot != null ? formatTickerPrice(h.spot, h.ticker) : "—"}
                            </span>
                            <span className={`holding-pnl ${pnlClass}`}>
                              {h.pnlPct != null ? pct(h.pnlPct) : "—"}
                            </span>
                          </div>
                          <div
                            className={`holding-change${changeInfo.active ? " active" : ""}`}
                          >
                            {changeInfo.text}
                          </div>
                        </button>

                        {isOpen && (
                          <div className="holding-detail">
                            <div className="holding-detail-kv">
                              <strong>{h.name}</strong>
                              {h.market != null && ` · 市值 ${formatTickerPrice(h.market, h.ticker)}`}
                              {h.weight != null && ` · 仓位 ${(h.weight * 100).toFixed(1)}%`}
                            </div>
                            {cleanSaid.summary && (
                              <div className="detail-note">「{cleanSaid.summary}」</div>
                            )}
                            {plans.length > 0 && (
                              <div className="detail-note">{plans.join("\n")}</div>
                            )}
                            <div className="detail-footer">
                              {h.href && !h.href.includes("drive.google.com") && (
                                <a
                                  className="detail-link"
                                  href={h.href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  原视频{h.at ? ` (${h.at})` : ""} ↗
                                </a>
                              )}
                              {rawCombined && (
                                <details className="raw-details">
                                  <summary>原始记录</summary>
                                  <div className="raw-body">{rawCombined}</div>
                                </details>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeAuthorGroup && activeAuthorGroup.rows.length > 0 && (
            <>
              <div className="summary-row">
                <div className="summary-left">
                  <b>{activeAuthorGroup.rows.length}</b> 笔 · 胜率{" "}
                  <b>{Math.round(winRate(activeAuthorGroup.rows) * 100)}%</b> · 平均{" "}
                  {pct(averageGap(activeAuthorGroup.rows))}
                </div>
              </div>

              <div className="seg-control" role="tablist" aria-label="买入状态筛选">
                {(
                  [
                    { id: "all", label: "全部" },
                    { id: "buy", label: "到价" },
                    { id: "wait", label: "等待" },
                    { id: "up", label: "已涨" },
                  ].filter((f) => f.id !== "up" || bloggerSegCounts.up > 0 || bloggerStatus === "up") as {
                    id: StatusFilter;
                    label: string;
                  }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={bloggerStatus === f.id}
                    className={`seg-btn${bloggerStatus === f.id ? " active" : ""}`}
                    onClick={() => setBloggerStatus(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {renderDateGroups(bloggerFiltered, false)}
            </>
          )}

          {(!activeAuthorGroup || activeAuthorGroup.rows.length === 0) &&
            activeHoldings.length === 0 &&
            (data?.loadFailed ? (
              <button type="button" className="state-box load-failed" onClick={() => void loadData(false)}>
                加载失败，点此重试
              </button>
            ) : (
              <div className="state-box">暂无推荐或持仓数据</div>
            ))}
        </main>
      )}

      {/* #1: Independent Modal Settings Sheet (zero home layout shift) */}
      {settingsOpen && (
        <div
          className="settings-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="设置"
          onClick={(e) => {
            e.stopPropagation();
            closeSettings();
          }}
        >
          <div
            className="settings-sheet"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              settingsTouchStartY.current = e.touches[0]?.clientY ?? null;
            }}
            onTouchEnd={(e) => {
              const startY = settingsTouchStartY.current;
              const endY = e.changedTouches[0]?.clientY ?? null;
              settingsTouchStartY.current = null;
              if (startY != null && endY != null && endY - startY > 70) {
                closeSettings();
              }
            }}
          >
            <div className="sheet-handle" />
            <div className="sheet-header">
              <h2 className="sheet-title">设置</h2>
              <button
                type="button"
                className="sheet-close-btn"
                aria-label="关闭设置"
                onClick={closeSettings}
              >
                ×
              </button>
            </div>

            <div className="sheet-section">
              <div className="settings-label">外观主题</div>
              <div className="theme-grid-4">
                {(
                  [
                    { id: "system", label: "跟随系统", bg: "linear-gradient(135deg, #ffffff 50%, #101115 50%)" },
                    { id: "light", label: "浅色", bg: "#ffffff" },
                    { id: "dark", label: "深色", bg: "#101115" },
                    { id: "paper", label: "纸色", bg: "#f4efe4" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`theme-tile${themePref === opt.id ? " active" : ""}`}
                    onClick={() => setThemePref(opt.id)}
                  >
                    <div className="theme-preview" style={{ background: opt.bg }}>
                      <span className="theme-preview-dot" />
                    </div>
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="sheet-row-item">
              <label htmlFor="default-tab-select" className="sheet-row-label">
                默认打开页面
              </label>
              <div className="channel-select-wrap">
                <select
                  id="default-tab-select"
                  className="channel-select"
                  value={defaultTab}
                  onChange={(e) => {
                    const next = e.target.value;
                    handleSetDefaultTab(next);
                    if (next === OVERVIEW_TAB_ID) {
                      setNavTab("overview");
                      prevNavTab.current = "overview";
                    } else {
                      setActiveTab(next);
                      setNavTab("bloggers");
                      prevNavTab.current = "bloggers";
                    }
                    settingsScrollY.current = 0; // different list, start at its top
                  }}
                >
                  <option value={OVERVIEW_TAB_ID}>总览</option>
                  {tabIds.map((tab) => (
                    <option key={tab} value={tab}>
                      {tab}
                    </option>
                  ))}
                </select>
                <svg className="select-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </div>
            </div>

            <div className="sheet-row-item">
              <span className="sheet-row-label">实时数据源</span>
              <button
                type="button"
                className="settings-refresh-btn"
                disabled={refreshing}
                onClick={() => void loadData(true)}
              >
                {refreshing ? "刷新中…" : "立即刷新数据"}
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="footer-note">
        浏览器实时直拉 Google Sheet · 仅跟踪买入机会
      </footer>

      <BottomNav active={navTab} onSelect={handleSelectNavTab} />
    </div>
  );
}
