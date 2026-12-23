import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BLOGGER_META } from "./lib/bloggers";
import { fetchAllLiveSheets, type LiveSheetData } from "./lib/fetch-sheets";
import {
  type Holding,
  type Quote,
  averageGap,
  formatTickerPrice,
  groupAuthors,
  hasFreshAuthorHoldings,
  holdingChangeSummary,
  isFreshDate,
  isFreshHoldingChange,
  isFreshQuote,
  pct,
  quoteStatus,
  shortChannel,
  shortDate,
  todayEtDateKey,
  winRate,
} from "./lib/sheet";

type Theme = "light" | "dark" | "paper";
type DiscordStatusFilter = "all" | "buy" | "wait";
type BloggerStatusFilter = "all" | "buy" | "wait";

const THEME_KEY = "jiangu_theme_v1";
const DEFAULT_TAB_KEY = "jiangu_default_tab_v1";

function loadTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === "light" || saved === "dark" || saved === "paper") return saved;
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

  const [theme, setTheme] = useState<Theme>(loadTheme);
  const [defaultTab, setDefaultTab] = useState<string>(loadDefaultTab);
  const [activeTab, setActiveTab] = useState<string>(loadDefaultTab);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [monthOpen, setMonthOpen] = useState(false);

  const [search, setSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState("all");
  const [discordStatus, setDiscordStatus] = useState<DiscordStatusFilter>("all");
  const [bloggerStatus, setBloggerStatus] = useState<BloggerStatusFilter>("all");

  const [expandedQuoteId, setExpandedQuoteId] = useState<string | null>(null);
  const [holdingsOpen, setHoldingsOpen] = useState(false);
  const [expandedHoldingId, setExpandedHoldingId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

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

  const authorGroups = useMemo(() => {
    if (!data) return [];
    return groupAuthors(data.bloggerQuotes, data.holdingsBook);
  }, [data]);

  const tabIds = useMemo(() => {
    return ["Discord", ...authorGroups.map((g) => g.id)];
  }, [authorGroups]);

  useEffect(() => {
    if (data && !tabIds.includes(activeTab)) {
      setActiveTab("Discord");
    }
  }, [data, tabIds, activeTab]);

  const todayKey = useMemo(() => todayEtDateKey(data?.syncedAt ?? new Date()), [data]);

  const freshTabs = useMemo(() => {
    const set = new Set<string>();
    if (!data) return set;
    if (data.discordQuotes.some((q) => isFreshQuote(q, todayKey))) {
      set.add("Discord");
    }
    for (const g of authorGroups) {
      const hasFreshQ = g.rows.some((q) => isFreshQuote(q, todayKey));
      const hasFreshH = hasFreshAuthorHoldings(
        g.id,
        data.holdingsBook[g.id] ?? [],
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

  const monthlyPicks = useMemo(() => {
    if (!data) return [];
    return [...data.discordPicks]
      .sort((a, b) => b.votes - a.votes || b.dateKey - a.dateKey || a.ticker.localeCompare(b.ticker))
      .slice(0, 12);
  }, [data]);

  const channels = useMemo(() => {
    if (!data) return [];
    const counts = new Map<string, number>();
    for (const q of data.discordQuotes) {
      const sc = shortChannel(q.channel);
      counts.set(sc, (counts.get(sc) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh"))
      .map(([name]) => name);
  }, [data]);

  const freshChannels = useMemo(() => {
    const set = new Set<string>();
    if (!data) return set;
    for (const q of data.discordQuotes) {
      if (isFreshQuote(q, todayKey)) {
        set.add(shortChannel(q.channel));
      }
    }
    return set;
  }, [data, todayKey]);

  const searchQuery = search.trim().toLowerCase();
  const searchResults = useMemo(() => {
    if (!data || !searchQuery) return [];
    const all = [...data.discordQuotes, ...data.bloggerQuotes];
    return all
      .filter((q) => {
        const hay = `${q.ticker} ${q.name} ${q.author} ${q.channel} ${shortChannel(q.channel)} ${q.direction} ${q.note}`.toLowerCase();
        return hay.includes(searchQuery);
      })
      .sort((a, b) => b.dateKey - a.dateKey || a.ticker.localeCompare(b.ticker));
  }, [data, searchQuery]);

  const discordFiltered = useMemo(() => {
    if (!data) return [];
    return data.discordQuotes.filter((q) => {
      if (channelFilter !== "all" && shortChannel(q.channel) !== channelFilter) return false;
      if (discordStatus === "buy" && q.tone !== "buy" && q.tone !== "strong") return false;
      if (discordStatus === "wait" && q.tone !== "wait") return false;
      return true;
    });
  }, [data, channelFilter, discordStatus]);

  const discordBuyCount = useMemo(
    () => (data ? data.discordQuotes.filter((q) => q.tone === "buy" || q.tone === "strong").length : 0),
    [data],
  );
  const discordWinRate = useMemo(
    () => (data ? Math.round(winRate(data.discordQuotes) * 100) : 0),
    [data],
  );

  const activeAuthorGroup = useMemo(
    () => authorGroups.find((g) => g.id === activeTab) ?? null,
    [authorGroups, activeTab],
  );

  const activeHoldings: Holding[] = useMemo(() => {
    if (!data || activeTab === "Discord") return [];
    return data.holdingsBook[activeTab] ?? [];
  }, [data, activeTab]);

  const activeHoldingsHasFresh = useMemo(() => {
    if (!data || activeTab === "Discord") return false;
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

  const renderQuoteRow = (q: Quote, isSearchMode: boolean) => {
    const expanded = expandedQuoteId === q.id;
    const status = quoteStatus(q);
    const isDiscord = !q.author;
    const ch = isDiscord && q.channel ? shortChannel(q.channel) : "";
    const parts: string[] = [];
    if (isSearchMode) {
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

    const subPrice = isDiscord
      ? q.latest != null && q.buy != null && Math.abs(q.latest - q.buy) > 0.001
        ? `最新 ${formatTickerPrice(q.latest, q.ticker)}`
        : ""
      : q.add != null
        ? `加仓 ${formatTickerPrice(q.add, q.ticker)}`
        : "";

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
            <div className="detail-meta">
              {q.buy != null && <span>{`开仓 ${formatTickerPrice(q.buy, q.ticker)}`}</span>}
              {q.add != null && <span>{`加仓 ${formatTickerPrice(q.add, q.ticker)}`}</span>}
              <span>涨跌 {pct(q.gap)}</span>
              {isDiscord && ch && <span>{ch}</span>}
              {q.latestWho && <span>最新 {q.latestWho}</span>}
            </div>
            {q.note && <div className="detail-note">{q.note}</div>}
            {q.href && (
              <a
                className="detail-link"
                href={q.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {q.hrefLabel} ↗
              </a>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderDateGroups = (rows: Quote[], isSearchMode: boolean) => {
    const groups = groupByDate(rows, todayKey);
    if (!groups.length) {
      return <div className="state-box">暂无符合条件的记录</div>;
    }
    return (
      <>
        {groups.map((g, idx) => (
          <div key={`${g.dateKey}-${g.dateLabel}`} className={`date-group${idx === 0 ? " first" : ""}`}>
            <div className="date-heading">{g.dateLabel}</div>
            {g.rows.map((q) => renderQuoteRow(q, isSearchMode))}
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
            className={`icon-btn${searchOpen || searchQuery ? " active" : ""}`}
            aria-label="搜索"
            onClick={() => {
              setSearchOpen((v) => {
                const next = !v;
                if (!next) setSearch("");
                return next;
              });
              if (settingsOpen) setSettingsOpen(false);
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
              setSettingsOpen((v) => !v);
              if (searchOpen && !searchQuery) setSearchOpen(false);
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </header>

      {(searchOpen || searchQuery) && (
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
              placeholder="搜索代码、公司、博主或频道"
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

      {settingsOpen && (
        <section className="settings-panel">
          <div className="settings-head">
            <div className="settings-label">外观</div>
            <button
              type="button"
              className="settings-refresh-btn"
              disabled={refreshing}
              onClick={() => void loadData(true)}
            >
              {refreshing ? "刷新中…" : "立即刷新数据"}
            </button>
          </div>
          <div className="theme-grid">
            {(
              [
                { id: "light", label: "浅色", bg: "#ffffff" },
                { id: "dark", label: "深色", bg: "#101115" },
                { id: "paper", label: "纸色", bg: "#f4efe4" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`theme-tile${theme === opt.id ? " active" : ""}`}
                onClick={() => setTheme(opt.id)}
              >
                <div className="theme-preview" style={{ background: opt.bg }}>
                  <span className="theme-preview-dot" />
                  <span className="theme-preview-bar" />
                </div>
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          {monthlyPicks.length > 0 && (
            <div className="settings-section">
              <button
                type="button"
                className="month-header"
                onClick={() => setMonthOpen((v) => !v)}
              >
                <span>今月推荐（按人数）</span>
                <span className="month-toggle">{monthOpen ? "收起" : "展开"}</span>
              </button>
              {monthOpen && (
                <div className="month-body">
                  {monthlyPicks.slice(0, 8).map((pick) => (
                    <button
                      key={pick.ticker}
                      type="button"
                      className="month-row"
                      onClick={() => {
                        setSettingsOpen(false);
                        setSearchOpen(true);
                        setSearch(pick.ticker);
                      }}
                    >
                      <span className="month-ticker">
                        <span>{pick.ticker}</span>
                        {(isFreshDate(pick.date, todayKey) || isFreshDate(pick.latestDate, todayKey)) && <FreshDot />}
                      </span>
                      <span className="month-price">{formatTickerPrice(pick.buy, pick.ticker)}</span>
                      <span className="month-votes">{pick.votes}人</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="settings-label" style={{ marginTop: 14 }}>默认打开</div>
          <div className="default-tab-list">
            {tabIds.map((tab) => (
              <button
                key={tab}
                type="button"
                className={`default-tab-row${defaultTab === tab ? " active" : ""}`}
                onClick={() => {
                  handleSetDefaultTab(tab);
                  setActiveTab(tab);
                  setSettingsOpen(false);
                }}
              >
                <span>{tab}</span>
                {defaultTab === tab && <span>✓</span>}
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="tabs-shell">
        <nav className="tabs-row" aria-label="来源分类">
          {tabIds.map((tab) => (
            <button
              key={tab}
              type="button"
              className={`tab-btn${activeTab === tab ? " active" : ""}`}
              onClick={() => {
                setActiveTab(tab);
                setHoldingsOpen(false);
                setExpandedQuoteId(null);
                setExpandedHoldingId(null);
                setBloggerStatus("all");
                if (settingsOpen) setSettingsOpen(false);
              }}
            >
              <span>{tab}</span>
              {freshTabs.has(tab) && <FreshDot />}
            </button>
          ))}
        </nav>
        <div className="tabs-fade" aria-hidden="true" />
      </div>

      {error && <div className="error-banner">{error}</div>}

      {loading && !data ? (
        <div className="state-box">正在实时拉取 Google Sheet 数据…</div>
      ) : searchQuery ? (
        <main>
          <div className="summary-row">
            <div className="summary-left">
              共找到 <b>{searchResults.length}</b> 条匹配记录
            </div>
          </div>
          {renderDateGroups(searchResults, true)}
        </main>
      ) : activeTab === "Discord" ? (
        <main>
          <div className="summary-row">
            <div className="summary-left">
              <b>{discordBuyCount}</b> 条已到价 · 共 {data?.discordQuotes.length ?? 0} 条 · 胜率{" "}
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
                    持仓 {activeHoldings.length} 只 · 快照 {latestHoldingDate}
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
                            <div>
                              <strong>{h.name}</strong>
                              {h.market != null && ` · 市值 ${formatTickerPrice(h.market, h.ticker)}`}
                              {h.weight != null && ` · 仓位 ${(h.weight * 100).toFixed(1)}%`}
                              {h.estimated && " · 推算均价"}
                            </div>
                            {h.said && <div className="detail-note">「{h.said}」</div>}
                            {h.note && <div className="detail-note">{h.note}</div>}
                            <div className="holding-links">
                              {h.href && (
                                <a
                                  className="detail-link"
                                  href={h.href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  视频{h.at ? ` (${h.at})` : ""} ↗
                                </a>
                              )}
                              {h.shotUrl && (
                                <a
                                  className="detail-link"
                                  href={h.shotUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  {h.shotLabel || "证据截图"} ↗
                                </a>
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

      <footer className="footer-note">
        浏览器实时直拉 Google Sheet · 仅跟踪买入机会
      </footer>
    </div>
  );
}
