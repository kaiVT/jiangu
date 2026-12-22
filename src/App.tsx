import { useCallback, useEffect, useMemo, useState } from "react";
import { BLOGGER_META } from "./lib/bloggers";
import { fetchAllLiveSheets, type LiveSheetData } from "./lib/fetch-sheets";
import {
  type Holding,
  type Quote,
  avatarCode,
  averageGap,
  groupAuthors,
  hasFreshAuthorHoldings,
  holdingChangeSummary,
  isFreshDate,
  isFreshHoldingChange,
  isFreshQuote,
  money,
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
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function groupByDate(rows: Quote[]): { dateLabel: string; dateKey: number; rows: Quote[] }[] {
  const map = new Map<string, { dateLabel: string; dateKey: number; rows: Quote[] }>();
  for (const row of rows) {
    const label = row.date ? shortDate(row.date) : "未知日期";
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

  const [monthOpen, setMonthOpen] = useState(false);
  const [monthShowAll, setMonthShowAll] = useState(false);
  const [search, setSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState("all");
  const [discordStatus, setDiscordStatus] = useState<DiscordStatusFilter>("all");
  const [bloggerStatus, setBloggerStatus] = useState<BloggerStatusFilter>("all");

  const [expandedQuoteId, setExpandedQuoteId] = useState<string | null>(null);
  const [holdingsOpen, setHoldingsOpen] = useState(false);
  const [expandedHoldingId, setExpandedHoldingId] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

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
    const subtitle = isSearchMode
      ? isDiscord
        ? `Discord · ${shortChannel(q.channel)}${q.votes && q.votes > 1 ? ` · ${q.votes}人` : ""}`
        : `${q.author}${q.direction ? ` · ${q.direction}` : ""}`
      : isDiscord
        ? `${q.name}${q.votes && q.votes > 1 ? ` · ${q.votes}人` : ""}`
        : q.direction || q.name;

    const subPrice = isDiscord
      ? q.latest != null && q.buy != null && Math.abs(q.latest - q.buy) > 0.001
        ? `最新 $${money(q.latest)}`
        : ""
      : q.add != null
        ? `加仓 $${money(q.add)}`
        : "";

    return (
      <div key={q.id} className="quote-item">
        <button
          type="button"
          className="quote-row"
          onClick={() => setExpandedQuoteId(expanded ? null : q.id)}
        >
          <div className="avatar">{avatarCode(q.ticker)}</div>
          <div className="quote-main">
            <div className="quote-ticker">
              <span>{q.ticker}</span>
              {isFreshQuote(q, todayKey) && <FreshDot />}
            </div>
            <div className="quote-sub">{subtitle}</div>
          </div>
          <div className="quote-right">
            <div className="quote-spot">{"$" + money(q.spot)}</div>
            {subPrice && <div className="quote-subprice">{subPrice}</div>}
            <div className={`quote-status ${status.kind}`}>{status.label}</div>
          </div>
        </button>

        {expanded && (
          <div className="quote-detail">
            <div className="detail-meta">
              {q.buy != null && <span>{"开仓 $" + money(q.buy)}</span>}
              {q.add != null && <span>{"加仓 $" + money(q.add)}</span>}
              <span>涨跌 {pct(q.gap)}</span>
              {isDiscord && q.channel && <span>{shortChannel(q.channel)}</span>}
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
    const groups = groupByDate(rows);
    if (!groups.length) {
      return <div className="state-box">暂无符合条件的记录</div>;
    }
    return (
      <>
        <div className="list-col-head">
          <span>现价</span>
        </div>
        {groups.map((g) => (
          <div key={`${g.dateKey}-${g.dateLabel}`} className="date-group">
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
            <span className="live-badge" title="浏览器实时直拉 Google Sheet">
              <span className="live-dot" />
              实时直拉 · {formatSyncTime(data.syncedAt)}
            </span>
          )}
        </div>
        <div className="top-actions">
          <button
            type="button"
            className={`icon-btn${settingsOpen ? " active" : ""}`}
            aria-label="设置"
            onClick={() => setSettingsOpen((v) => !v)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="刷新数据"
            disabled={refreshing}
            onClick={() => void loadData(true)}
          >
            <svg
              className={refreshing ? "spin" : ""}
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
          </button>
        </div>
      </header>

      {!searchQuery && !settingsOpen && monthlyPicks.length > 0 && (
        <section className="month-card">
          <button
            type="button"
            className="month-header"
            onClick={() => setMonthOpen((v) => !v)}
          >
            <span>今月推荐</span>
            <span className="month-toggle">{monthOpen ? "收起" : "展开"}</span>
          </button>
          {monthOpen && (
            <div className="month-body">
              <div className="month-cols">
                <span>股票</span>
                <span>开仓价位</span>
                <span>人数</span>
              </div>
              {(monthShowAll ? monthlyPicks : monthlyPicks.slice(0, 4)).map((pick) => (
                <button
                  key={pick.ticker}
                  type="button"
                  className="month-row"
                  onClick={() => setSearch(pick.ticker)}
                >
                  <span className="month-ticker">
                    <span>{pick.ticker}</span>
                    {(isFreshDate(pick.date, todayKey) || isFreshDate(pick.latestDate, todayKey)) && <FreshDot />}
                  </span>
                  <span className="month-price">{"$" + money(pick.buy)}</span>
                  <span className="month-votes">{pick.votes}</span>
                </button>
              ))}
              {monthlyPicks.length > 4 && (
                <button
                  type="button"
                  className="month-more"
                  onClick={() => setMonthShowAll((v) => !v)}
                >
                  {monthShowAll ? "收起" : "展开"}
                </button>
              )}
            </div>
          )}
        </section>
      )}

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
          type="text"
          className="search-input"
          placeholder="搜索全部"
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

      {settingsOpen && (
        <section className="settings-panel">
          <div className="settings-label">外观</div>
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

          <div className="settings-label">默认打开</div>
          <div className="default-tab-list">
            {tabIds.map((tab) => (
              <button
                key={tab}
                type="button"
                className={`default-tab-row${defaultTab === tab ? " active" : ""}`}
                onClick={() => {
                  handleSetDefaultTab(tab);
                  setActiveTab(tab);
                }}
              >
                <span>{tab}</span>
                {defaultTab === tab && <span>✓</span>}
              </button>
            ))}
          </div>
        </section>
      )}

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

      {error && <div className="error-banner">{error}</div>}

      {loading && !data ? (
        <div className="state-box">正在实时拉取 Google Sheet 数据…</div>
      ) : searchQuery ? (
        <main>
          <div className="stats-line">{searchResults.length} 条</div>
          {renderDateGroups(searchResults, true)}
        </main>
      ) : activeTab === "Discord" ? (
        <main>
          <div className="stats-line">
            <span className="stats-accent">{discordBuyCount}</span> 到价 · 胜率{" "}
            <span className="stats-accent">{discordWinRate}%</span> ·{" "}
            {data?.discordQuotes.length ?? 0}
          </div>

          <div className="pills-row">
            <button
              type="button"
              className={`pill-btn${channelFilter === "all" ? " active" : ""}`}
              onClick={() => setChannelFilter("all")}
            >
              全部频道
            </button>
            {channels.map((ch) => (
              <button
                key={ch}
                type="button"
                className={`pill-btn${channelFilter === ch ? " active" : ""}`}
                onClick={() => setChannelFilter(ch)}
              >
                <span>{ch}</span>
                {freshChannels.has(ch) && <FreshDot />}
              </button>
            ))}
          </div>

          <div className="pills-row">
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
                className={`pill-btn${discordStatus === f.id ? " active" : ""}`}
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
                              {isFreshHoldingChange(h, data?.snapshots ?? [], data?.trades ?? [], todayKey) && <FreshDot />}
                            </span>
                            <span className="holding-num">
                              {h.shares != null ? h.shares.toLocaleString("en-US") : "—"}
                            </span>
                            <span className="holding-cost">
                              {h.cost != null ? `$${money(h.cost)}` : "—"}
                            </span>
                            <span className="holding-spot">
                              {h.spot != null ? `$${money(h.spot)}` : "—"}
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
                              {h.market != null && ` · 市值 $${money(h.market)}`}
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
              <div className="stats-line">
                {activeAuthorGroup.rows.length} 笔 · 胜率{" "}
                <span className="stats-accent">
                  {Math.round(winRate(activeAuthorGroup.rows) * 100)}%
                </span>{" "}
                · 平均 {pct(averageGap(activeAuthorGroup.rows))}
              </div>

              <div className="pills-row">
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
                    className={`pill-btn${bloggerStatus === f.id ? " active" : ""}`}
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
