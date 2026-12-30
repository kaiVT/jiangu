import React, { useMemo } from "react";
import { BLOGGER_META } from "../lib/bloggers";
import { formatTickerPrice, quoteStatus, type Quote } from "../lib/sheet";

interface Props {
  ticker: string;
  rows: Quote[];
  selectedAuthor: string | null;
  onSelectAuthor: (author: string | null) => void;
}

export const TickerSummaryCard: React.FC<Props> = ({
  ticker,
  rows,
  selectedAuthor,
  onSelectAuthor,
}) => {
  const stats = useMemo(() => {
    const buyPrices = rows
      .map((r) => r.buy)
      .filter((v): v is number => v != null && Number.isFinite(v) && v > 0);
    const spotRow = [...rows]
      .sort((a, b) => b.dateKey - a.dateKey)
      .find((r) => r.spot > 0);
    const spot = spotRow?.spot ?? 0;
    const name = rows.find((r) => r.name && r.name !== ticker)?.name ?? "";
    const minBuy = buyPrices.length > 0 ? Math.min(...buyPrices) : null;
    const maxBuy = buyPrices.length > 0 ? Math.max(...buyPrices) : null;
    const avgBuy =
      buyPrices.length > 0
        ? buyPrices.reduce((s, p) => s + p, 0) / buyPrices.length
        : null;
    const arrivedCount = rows.filter((r) => quoteStatus(r).kind === "buy").length;
    const authors = Array.from(new Set(rows.map((r) => r.author || "老李")));

    // Compute normalized range bar positions (with slight padding around min/max/spot)
    let lo = minBuy ?? spot;
    let hi = maxBuy ?? spot;
    if (spot > 0) {
      lo = Math.min(lo, spot);
      hi = Math.max(hi, spot);
    }
    const span = hi - lo || Math.max(hi * 0.1, 1);
    const padLo = lo - span * 0.08;
    const padHi = hi + span * 0.08;
    const toPct = (v: number) => Math.max(0, Math.min(100, ((v - padLo) / (padHi - padLo)) * 100));

    return {
      name,
      spot,
      minBuy,
      maxBuy,
      avgBuy,
      arrivedCount,
      authors,
      hasRange: minBuy != null && maxBuy != null && maxBuy > minBuy && spot > 0,
      zoneLeft: minBuy != null ? toPct(minBuy) : 0,
      zoneRight: maxBuy != null ? toPct(maxBuy) : 100,
      spotPct: spot > 0 ? toPct(spot) : 50,
    };
  }, [rows, ticker]);

  return (
    <section className="tk-card" data-testid="ticker-summary-card">
      <div className="tk-head">
        <div>
          <div className="tk-title">
            {ticker}
            {stats.name && <span className="tk-name"> · {stats.name}</span>}
          </div>
          <div className="tk-meta">
            <strong className="tk-spot">
              {stats.spot > 0 ? formatTickerPrice(stats.spot, ticker) : "—"}
            </strong>
            <span className="tk-counts">
              {stats.authors.length}位博主 · {rows.length}条记录
            </span>
          </div>
        </div>
        {stats.arrivedCount > 0 ? (
          <span className="ov-pill buy">{stats.arrivedCount}条已到价</span>
        ) : (
          <span className="ov-pill wait">等待买点</span>
        )}
      </div>

      {stats.minBuy != null && stats.maxBuy != null && (
        <div className="tk-range-wrap">
          <div className="tk-range-labels">
            <span>{formatTickerPrice(stats.minBuy, ticker)}</span>
            {stats.avgBuy != null && (
              <span className="tk-range-avg">
                共识均买点 {formatTickerPrice(stats.avgBuy, ticker)}
              </span>
            )}
            <span>{formatTickerPrice(stats.maxBuy, ticker)}</span>
          </div>
          <div className="tk-range-track">
            <div
              className="tk-range-zone"
              style={{
                left: `${stats.zoneLeft.toFixed(1)}%`,
                width: `${Math.max(3, stats.zoneRight - stats.zoneLeft).toFixed(1)}%`,
              }}
            />
            {stats.spot > 0 && (
              <div
                className="tk-range-dot"
                style={{ left: `${stats.spotPct.toFixed(1)}%` }}
                title={`现价 ${formatTickerPrice(stats.spot, ticker)}`}
              />
            )}
          </div>
          <div className="tk-range-sub">
            <span>最低买点</span>
            <span>现价位置</span>
            <span>最高买点</span>
          </div>
        </div>
      )}

      <div className="tk-authors">
        {stats.authors.map((a) => {
          const meta = BLOGGER_META[a];
          const active = selectedAuthor === a;
          return (
            <button
              key={a}
              type="button"
              className={`tk-author-chip${active ? " active" : ""}`}
              onClick={() => onSelectAuthor(active ? null : a)}
            >
              <span
                className="tk-author-dot"
                style={{ background: meta?.badgeBg ?? "#64748b" }}
              />
              <span>{a}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
