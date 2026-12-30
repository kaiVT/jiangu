import React, { useMemo, useState } from "react";
import { BLOGGER_META } from "../lib/bloggers";
import {
  averageGap,
  formatTickerPrice,
  pct,
  quoteStatus,
  winRate,
  type Quote,
} from "../lib/sheet";

interface AuthorGroup {
  id: string;
  rows: Quote[];
}

interface Props {
  quotes: Quote[];
  authorGroups: AuthorGroup[];
  onPickTicker: (ticker: string) => void;
  onPickBlogger: (bloggerId: string) => void;
}

type RankSort = "winRate" | "count";

export const OverviewTab: React.FC<Props> = ({
  quotes,
  authorGroups,
  onPickTicker,
  onPickBlogger,
}) => {
  const [rankSort, setRankSort] = useState<RankSort>("winRate");
  const [showAllConsensus, setShowAllConsensus] = useState(false);

  const consensus = useMemo(() => {
    const map = new Map<
      string,
      {
        ticker: string;
        spot: number;
        authors: Set<string>;
        buyCount: number;
        nearCount: number;
        buyPrices: number[];
        total: number;
        latestKey: number;
      }
    >();
    for (const q of quotes) {
      const sym = q.ticker.toUpperCase();
      let entry = map.get(sym);
      if (!entry) {
        entry = {
          ticker: sym,
          spot: q.spot,
          authors: new Set(),
          buyCount: 0,
          nearCount: 0,
          buyPrices: [],
          total: 0,
          latestKey: 0,
        };
        map.set(sym, entry);
      }
      entry.total += 1;
      entry.authors.add(q.author || "老李");
      if (q.dateKey >= entry.latestKey) {
        entry.latestKey = q.dateKey;
        if (q.spot > 0) entry.spot = q.spot;
      }
      const st = quoteStatus(q).kind;
      if (st === "buy") entry.buyCount += 1;
      else if (st === "wait" && q.buy != null && q.spot > 0 && (q.spot - q.buy) / q.buy <= 0.05) {
        entry.nearCount += 1;
      }
      if (q.buy != null && q.buy > 0) entry.buyPrices.push(q.buy);
    }
    return [...map.values()]
      .filter((e) => e.authors.size >= 2)
      .map((e) => ({
        ...e,
        authorCount: e.authors.size,
        avgBuy:
          e.buyPrices.length > 0
            ? e.buyPrices.reduce((a, b) => a + b, 0) / e.buyPrices.length
            : null,
      }))
      .sort(
        (a, b) =>
          (b.buyCount > 0 ? 1 : 0) - (a.buyCount > 0 ? 1 : 0) ||
          b.buyCount - a.buyCount ||
          b.authorCount - a.authorCount ||
          b.nearCount - a.nearCount ||
          b.total - a.total,
      );
  }, [quotes]);

  const rankedBloggers = useMemo(() => {
    return authorGroups
      .filter((g) => g.rows.length > 0)
      .map((g) => ({
        id: g.id,
        count: g.rows.length,
        win: Math.round(winRate(g.rows) * 100),
        avg: averageGap(g.rows),
        meta: BLOGGER_META[g.id],
      }))
      .sort((a, b) => {
        if (rankSort === "count") return b.count - a.count || b.win - a.win;
        return b.win - a.win || b.count - a.count;
      });
  }, [authorGroups, rankSort]);

  const shownConsensus = showAllConsensus ? consensus.slice(0, 12) : consensus.slice(0, 5);

  return (
    <main className="ov-main" data-testid="overview-tab">
      <section className="ov-card" data-testid="consensus-card">
        <div className="ov-card-head">
          <div className="ov-card-title-row">
            <span className="ov-live-dot" aria-hidden="true" />
            <h2 className="ov-card-title">多位博主共振 · 已到价</h2>
          </div>
          {consensus.length > 5 && (
            <button
              type="button"
              className="ov-link-btn"
              onClick={() => setShowAllConsensus((v) => !v)}
            >
              {showAllConsensus ? "收起" : `查看全部 (${consensus.length})`}
            </button>
          )}
        </div>

        {shownConsensus.length === 0 ? (
          <div className="ov-empty">暂无多位博主共同覆盖的标的</div>
        ) : (
          <div className="ov-list">
            {shownConsensus.map((item) => {
              const badgeKind = item.buyCount > 0 ? "buy" : item.nearCount > 0 ? "near" : "wait";
              const badgeText =
                item.buyCount > 0
                  ? `${item.authorCount}位提及 · ${item.buyCount}到价`
                  : item.nearCount > 0
                    ? `${item.authorCount}位提及 · 近买点`
                    : `${item.authorCount}位提及 · ${item.total}条`;
              return (
                <button
                  key={item.ticker}
                  type="button"
                  className="ov-row"
                  data-testid={`consensus-row-${item.ticker}`}
                  onClick={() => onPickTicker(item.ticker)}
                >
                  <div className="ov-row-left">
                    <span className="ov-sym">{item.ticker}</span>
                    <span className={`ov-pill ${badgeKind}`}>{badgeText}</span>
                  </div>
                  <div className="ov-row-right">
                    <div className="ov-spot">
                      {item.spot > 0 ? formatTickerPrice(item.spot, item.ticker) : "—"}
                    </div>
                    <div className="ov-sub">
                      {item.avgBuy != null
                        ? `均买点 ${formatTickerPrice(item.avgBuy, item.ticker)}`
                        : "暂无均买点"}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="ov-card" data-testid="leaderboard-card">
        <div className="ov-card-head">
          <div>
            <h2 className="ov-card-title">博主历史胜率榜</h2>
            <div className="ov-card-sub">胜率 &amp; 平均收益率 · 点击直达博主页</div>
          </div>
          <button
            type="button"
            className="ov-sort-btn"
            data-testid="leaderboard-sort-btn"
            onClick={() => setRankSort((s) => (s === "winRate" ? "count" : "winRate"))}
          >
            {rankSort === "winRate" ? "按胜率 ▾" : "按样本数 ▾"}
          </button>
        </div>

        <div className="ov-rank-list">
          {rankedBloggers.map((b) => {
            const barColor =
              b.win >= 55 ? "var(--green)" : b.win >= 40 ? "var(--amber)" : "var(--text-muted)";
            const avgClass = b.avg > 0 ? "pos" : b.avg < 0 ? "neg" : "";
            return (
              <button
                key={b.id}
                type="button"
                className="ov-rank-row"
                data-testid={`rank-row-${b.id}`}
                onClick={() => onPickBlogger(b.id)}
              >
                <div
                  className="ov-avatar"
                  style={{ background: b.meta?.badgeBg ?? "#64748b" }}
                >
                  {b.meta?.badgeText ?? b.id.slice(0, 2)}
                </div>
                <div className="ov-rank-body">
                  <div className="ov-rank-top">
                    <span className="ov-rank-name">
                      {b.meta?.title ?? b.id}
                      <span className="ov-rank-cnt">（{b.count}笔）</span>
                    </span>
                    <span className="ov-rank-nums">
                      <b className="ov-rank-win">{b.win}%</b>
                      <span className={`ov-rank-avg ${avgClass}`}>{pct(b.avg)}</span>
                    </span>
                  </div>
                  <div className="ov-bar-track">
                    <div
                      className="ov-bar-fill"
                      style={{ width: `${Math.max(4, b.win)}%`, background: barColor }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
};
