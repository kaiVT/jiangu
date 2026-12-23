import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BLOGGER_META } from "./lib/bloggers";
import { fetchAllLiveSheets, type LiveSheetData } from "./lib/fetch-sheets";
import {
  type Holding,
  type Quote,
  averageGap,
  cleanDisplayNote,
  holdingPlans,
  holdingQuote,
  formatTickerPrice,
  groupAuthors,
  hasFreshAuthorHoldings,
  holdingChangeSummary,
  isBannedTicker,
  isFreshDate,
  isFreshHoldingChange,
  isFreshQuote,
  isNonBuyText,
  pct,
  quoteStatus,
  shortChannel,
  shortDate,
  todayEtDateKey,
  winRate,
} from "./lib/sheet";

type ThemePref = "system" | "light" | "dark" | "paper";
type ResolvedTheme = "light" | "dark" | "paper";
type DiscordStatusFilter = "all" | "buy" | "wait";
type BloggerStatusFilter = "all" | "buy" | "wait";

const THEME_KEY = "jiangu_theme_v2";
const DEFAULT_TAB_KEY = "jiangu_default_tab_v1";
const HOT_TAB = "本月热门";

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

function loadDefaultTab(): string {
  return localStorage.getItem(DEFAULT_TAB_KEY) || "Discord";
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
    const base = row.date ? shortDate(row.date) : "未知日期";
    const label = row.dateKey === todayKey ? `今天 · ${base}` : base;
    const key = `${row.dateKey}|${label}`;
    const bucket = map.get(key) ?? { dateLabel: label, dateKey: row.dateKey, rows: [] };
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
  const [activeTab, setActiveTab] = useState<string>(loadDefaultTab);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [hotFocusTicker, setHotFocusTicker] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState("all");
  const [discordStatus, setDiscordStatus] = useState<DiscordStatusFilter>("all");
  const [bloggerStatus, setBloggerStatus] = useState<BloggerStatusFilter>("all");

  const [expandedQuoteId, setExpandedQuoteId] = useState<string | null>(null);
  const [holdingsOpen, setHoldingsOpen] = useState(false);
  const [expandedHoldingId, setExpandedHoldingId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const hotScrollRef = useRef<number>(0);
  const settingsTouchStartY = useRef<number | null>(null);
  const settingsHistoryPushed = useRef<boolean>(false);
  const settingsScrollY = useRef<number>(0);

  // We restore scroll ourselves; the browser's own restoration jumps to the top on history.back()
  useEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
  }, []);

  // Sync theme with system preference when set to "system"
  useEffect(() => {
    const apply = () => {
      document.documentElement.setAttribute("data-theme", resolveTheme(themePref));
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
      window.history.pushState({ jianguSettings: true }, "");
      settingsHistoryPushed.current = true;
    }
    const onPopState = () => {
      settingsHistoryPushed.current = false;
      setSettingsOpen(false);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("popstate", onPopState);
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
      window.history.back();
    }
  }, []);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [searchOpen]);

  const handleSetDefaultTab = (tab: string) => {
    setDefaultTab(tab);
    localStorage.setItem(DEFAULT_TAB_KEY, tab);
  };

  const loadData = useCallback(async (forceBust = false) => {
    if (forceBust) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const live = await fetchAllLiveSheets(forceBust);
      setData(live);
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

  // Guard: enforce buy-only & no META/SOXX across quotes
  const cleanDiscordQuotes = useMemo(() => {
    if (!data) return [];
    return data.discordQuotes.filter(
      (q) => !isBannedTicker(q.ticker) && !isNonBuyText(q.direction),
    );
  }, [data]);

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
    return ["Discord", HOT_TAB, ...authorGroups.map((g) => g.id)];
  }, [authorGroups]);

  useEffect(() => {
    if (data && !tabIds.includes(activeTab)) {
      setActiveTab("Discord");
    }
  }, [data, tabIds, activeTab]);

  const todayKey = useMemo(() => todayEtDateKey(data?.syncedAt ?? new Date()), [data]);

  const monthlyPicks = useMemo(() => {
    if (!data) return [];
    return data.discordPicks
      .filter((p) => !isBannedTicker(p.ticker))
      .sort((a, b) => b.votes - a.votes || b.dateKey - a.dateKey || a.ticker.localeCompare(b.ticker));
  }, [data]);

  const freshTabs = useMemo(() => {
    const set = new Set<string>();
    if (!data) return set;
    if (cleanDiscordQuotes.some((q) => isFreshQuote(q, todayKey))) {
      set.add("Discord");
    }
    if (monthlyPicks.some((p) => isFreshDate(p.date, todayKey) || isFreshDate(p.latestDate, todayKey))) {
      set.add(HOT_TAB);
    }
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
  }, [data, cleanDiscordQuotes, monthlyPicks, authorGroups, todayKey]);

  const channels = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of cleanDiscordQuotes) {
      const sc = shortChannel(q.channel);
      counts.set(sc, (counts.get(sc) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh"))
      .map(([name]) => name);
  }, [cleanDiscordQuotes]);

  const freshChannels = useMemo(() => {
    const set = new Set<string>();
    for (const q of cleanDiscordQuotes) {
      if (isFreshQuote(q, todayKey)) {
        set.add(shortChannel(q.channel));
      }
    }
    return set;
  }, [cleanDiscordQuotes, todayKey]);

  const searchQuery = search.trim().toLowerCase();
  const isSearchMode = searchOpen || Boolean(searchQuery);

  const searchResults = useMemo(() => {
    if (!searchQuery) return [];
    const all = [...cleanDiscordQuotes, ...cleanBloggerQuotes];
    return all
      .filter((q) => {
        const hay = `${q.ticker} ${q.name} ${q.author} ${q.channel} ${shortChannel(q.channel)} ${q.direction} ${cleanDisplayNote(q.note, q.author ? "spoken" : "discord").full}`.toLowerCase();
        return hay.includes(searchQuery);
      })
      .sort((a, b) => b.dateKey - a.dateKey || a.ticker.localeCompare(b.ticker));
  }, [cleanDiscordQuotes, cleanBloggerQuotes, searchQuery]);

  const hotFocusQuotes = useMemo(() => {
    if (!hotFocusTicker) return [];
    const upper = hotFocusTicker.toUpperCase();
    return [...cleanDiscordQuotes, ...cleanBloggerQuotes]
      .filter((q) => q.ticker.toUpperCase() === upper)
      .sort((a, b) => b.dateKey - a.dateKey);
  }, [hotFocusTicker, cleanDiscordQuotes, cleanBloggerQuotes]);

  const discordFiltered = useMemo(() => {
    return cleanDiscordQuotes.filter((q) => {
      if (channelFilter !== "all" && shortChannel(q.channel) !== channelFilter) return false;
      if (discordStatus === "buy" && q.tone !== "buy" && q.tone !== "strong") return false;
      if (discordStatus === "wait" && q.tone !== "wait") return false;
      return true;
    });
  }, [cleanDiscordQuotes, channelFilter, discordStatus]);

  const discordBuyCount = useMemo(
    () => cleanDiscordQuotes.filter((q) => q.tone === "buy" || q.tone === "strong").length,
    [cleanDiscordQuotes],
  );
  const discordWinRate = useMemo(
    () => Math.round(winRate(cleanDiscordQuotes) * 100),
    [cleanDiscordQuotes],
  );

  const activeAuthorGroup = useMemo(
    () => authorGroups.find((g) => g.id === activeTab) ?? null,
    [authorGroups, activeTab],
  );

  const activeHoldings: Holding[] = useMemo(() => {
    if (!data || activeTab === "Discord" || activeTab === HOT_TAB) return [];
    return (data.holdingsBook[activeTab] ?? []).filter(
      (h) => !isBannedTicker(h.ticker) && (h.shares == null || h.shares > 0),
    );
  }, [data, activeTab]);

  const activeHoldingsHasFresh = useMemo(() => {
    if (!data || activeTab === "Discord" || activeTab === HOT_TAB) return false;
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
      if (bloggerStatus === "buy" && q.tone !== "buy" && q.tone !== "strong") return false;
      if (bloggerStatus === "wait" && q.tone !== "wait") return false;
      return true;
    });
  }, [activeAuthorGroup, bloggerStatus]);

  const renderQuoteRow = (q: Quote, showSourceInSub: boolean) => {
    const expanded = expandedQuoteId === q.id;
    const status = quoteStatus(q);
    const isDiscord = !q.author;
    const ch = isDiscord && q.channel ? shortChannel(q.channel) : "";
    const parts: string[] = [];
    if (showSourceInSub) {
      if (isDiscord) {
        parts.push("Discord");
        if (ch) parts.push(ch);
        if (q.votes && q.votes > 1) parts.push(`${q.votes}人`);
      } else {
        parts.push(q.author);
        if (q.direction) parts.push(q.direction);
      }
    } else if (isDiscord) {
      if (q.name && q.name !== q.ticker) parts.push(q.name);
      if (q.votes && q.votes > 1) parts.push(`${q.votes}人`);
      if (ch && channelFilter === "all") parts.push(ch);
    } else {
      parts.push(q.direction || q.name);
    }
    const subtitle = parts.join(" · ");

    // #6: every list shows the buy point only; the add price lives in the detail and is never passed off as one
    const subPrice = q.buy != null ? `买点 ${formatTickerPrice(q.buy, q.ticker)}` : q.add != null ? "暂无买点" : "";

    const { summary: cleanNote, hasRaw } = cleanDisplayNote(
      q.note,
      isDiscord ? "discord" : "spoken",
    );

    return (
      <div key={q.id} className="quote-item">
        <button
          type="button"
          className="quote-row"
          onClick={() => setExpandedQuoteId(expanded ? null : q.id)}
        >
          <div className="quote-main">
            <div className="quote-ticker">
              <span>{q.ticker}</span>
              {isFreshQuote(q, todayKey) && <FreshDot />}
            </div>
            {subtitle && <div className="quote-sub">{subtitle}</div>}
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
              {isDiscord && q.latest != null && (q.buy == null || Math.abs(q.latest - q.buy) > 0.001) && (
                <div className="detail-kv">
                  <span className="detail-k">最新买入价</span>
                  <span className="detail-v">{formatTickerPrice(q.latest, q.ticker)}</span>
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
              {isDiscord && ch && (
                <div className="detail-kv">
                  <span className="detail-k">来源频道</span>
                  <span className="detail-v">{ch}</span>
                </div>
              )}
              {q.latestWho && (
                <div className="detail-kv">
                  <span className="detail-k">最近提及</span>
                  <span className="detail-v">{q.latestWho}</span>
                </div>
              )}
            </div>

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
          {data && (
            <button
              type="button"
              className="sync-text"
              title="点击重新拉取实时 Google Sheet"
              disabled={refreshing}
              onClick={() => void loadData(true)}
            >
              {refreshing ? "更新中…" : `${formatSyncTime(data.syncedAt)} 更新`}
            </button>
          )}
        </div>
        <div className="top-actions">
          <button
            type="button"
            className={`icon-btn${isSearchMode ? " active" : ""}`}
            aria-label="搜索"
            onClick={() => {
              // The bar is reachable mid-list now, so start search results from the top
              if (!isSearchMode) window.scrollTo(0, 0);
              setSearchOpen((v) => {
                const next = !v;
                if (!next) setSearch("");
                return next;
              });
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="7.5" />
              <line x1="20" y1="20" x2="16.4" y2="16.4" />
            </svg>
          </button>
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
              placeholder="全站搜索代码、公司、博主或频道"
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
            onClick={() => {
              setSearch("");
              setSearchOpen(false);
            }}
          >
            取消
          </button>
        </div>
      )}
      </div>

      {/* #5: Hide source tabs during search mode so there is zero conflict */}
      {!isSearchMode && (
        <div className="tabs-shell">
          <nav className="tabs-row" aria-label="来源分类">
            {tabIds.map((tab) => (
              <button
                key={tab}
                type="button"
                className={`tab-btn${activeTab === tab ? " active" : ""}`}
                onClick={() => {
                  setActiveTab(tab);
                  setHotFocusTicker(null);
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
        <div className="state-box">正在实时拉取 Google Sheet 数据…</div>
      ) : isSearchMode ? (
        <main>
          {searchQuery ? (
            <>
              <div className="summary-row">
                <div className="summary-left">
                  全站匹配 <b>{searchResults.length}</b> 条记录
                </div>
              </div>
              {renderDateGroups(searchResults, true)}
            </>
          ) : (
            <div className="state-box">输入股票代码、公司名或博主名开始全站搜索</div>
          )}
        </main>
      ) : activeTab === HOT_TAB ? (
        <main>
          {hotFocusTicker ? (
            <>
              <div className="hot-back-bar">
                <button
                  type="button"
                  className="hot-back-btn"
                  onClick={() => {
                    setHotFocusTicker(null);
                    setTimeout(() => window.scrollTo(0, hotScrollRef.current), 0);
                  }}
                >
                  ‹ 返回本月热门
                </button>
                <span className="hot-back-title">{hotFocusTicker}</span>
              </div>
              {renderDateGroups(hotFocusQuotes, true)}
            </>
          ) : (
            <>
              <div className="summary-row">
                <div className="summary-left">
                  按本月推荐人数排序 · 共 <b>{monthlyPicks.length}</b> 只买入标的
                </div>
              </div>
              {monthlyPicks.length === 0 ? (
                <div className="state-box">暂无本月热门数据</div>
              ) : (
                <div className="hot-list">
                  {monthlyPicks.map((pick, idx) => {
                    const isFresh =
                      isFreshDate(pick.date, todayKey) || isFreshDate(pick.latestDate, todayKey);
                    return (
                      <button
                        key={pick.id}
                        type="button"
                        className="hot-row"
                        onClick={() => {
                          hotScrollRef.current = window.scrollY;
                          setHotFocusTicker(pick.ticker);
                          window.scrollTo(0, 0);
                        }}
                      >
                        <span className={`hot-rank${idx < 3 ? " top" : ""}`}>{idx + 1}</span>
                        <div className="hot-main">
                          <div className="quote-ticker">
                            <span>{pick.ticker}</span>
                            {isFresh && <FreshDot />}
                          </div>
                          <div className="quote-sub">
                            {pick.name && pick.name !== pick.ticker ? `${pick.name} · ` : ""}
                            买点 {formatTickerPrice(pick.buy, pick.ticker)}
                          </div>
                        </div>
                        <div className="hot-right">
                          <div className="hot-votes">{pick.votes}人</div>
                          <div className="hot-spot">现价 {formatTickerPrice(pick.spot, pick.ticker)}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </main>
      ) : activeTab === "Discord" ? (
        <main>
          <div className="summary-row">
            <div className="summary-left">
              <b>{discordBuyCount}</b> 条已到价 · 共 {cleanDiscordQuotes.length} 条 · 胜率{" "}
              {discordWinRate}%
            </div>
            <label className="channel-select-wrap" aria-label="筛选频道">
              <select
                className="channel-select"
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
              >
                <option value="all">全部频道</option>
                {channels.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                    {freshChannels.has(ch) ? " ●" : ""}
                  </option>
                ))}
              </select>
              <svg className="select-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </label>
          </div>

          <div className="seg-control" role="tablist" aria-label="买入状态筛选">
            {(
              [
                { id: "all", label: "全部" },
                { id: "buy", label: "到价" },
                { id: "wait", label: "等待" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={discordStatus === f.id}
                className={`seg-btn${discordStatus === f.id ? " active" : ""}`}
                onClick={() => setDiscordStatus(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {renderDateGroups(discordFiltered, false)}
        </main>
      ) : (
        <main>
          {bloggerMeta && (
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
                    { id: "buy", label: "开仓买入" },
                    { id: "wait", label: "等待" },
                  ] as const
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
            activeHoldings.length === 0 && (
              <div className="state-box">暂无推荐或持仓数据</div>
            )}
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
                    setActiveTab(next);
                    settingsScrollY.current = 0; // different list, start at its top
                  }}
                >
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
    </div>
  );
}
