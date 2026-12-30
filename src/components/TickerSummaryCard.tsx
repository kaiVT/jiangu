import React, { useMemo } from "react";
import { BLOGGER_META } from "../lib/bloggers";
import { formatTickerPrice, quoteStatus, type Quote } from "../lib/sheet";

interface Props {
  ticker: string;
  rows: Quote[];
  selectedAuthor: string | null;
  onSelectAuthor: (author: string | null) => void;
}

function compactPrice(price: number, ticker: string): string {
  const formatted = formatTickerPrice(price, ticker);
  return formatted.replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

interface AuthorPoint {
  author: string;
  color: string;
  buyPrice: number | null;
  leftPct: number | null;
}

export const TickerSummaryCard: React.FC<Props> = ({
  ticker,
  rows,
  selectedAuthor,
  onSelectAuthor,
}) => {
  const stats = useMemo(() => {
    const spotRow = [...rows]
      .sort((a, b) => b.dateKey - a.dateKey)
      .find((r) => r.spot > 0);
    const spot = spotRow?.spot ?? 0;
    const name = rows.find((r) => r.name && r.name !== ticker)?.name ?? "";
    const arrivedCount = rows.filter((r) => quoteStatus(r).kind === "buy").length;

    // Pick each blogger's latest buy price so the plotted dots and chip prices match 1-to-1
    const authorMap = new Map<string, Quote[]>();
    for (const r of rows) {
      const key = r.author || "老李";
      const list = authorMap.get(key) ?? [];
      list.push(r);
      authorMap.set(key, list);
    }

    const rawPoints = [...authorMap.entries()].map(([author, aRows]) => {
      const latestWithBuy = aRows
        .filter((r): r is Quote & { buy: number } => r.buy != null && Number.isFinite(r.buy) && r.buy > 0)
        .sort((a, b) => b.dateKey - a.dateKey)[0];
      return {
        author,
        color: BLOGGER_META[author]?.badgeBg ?? "#64748b",
        buyPrice: latestWithBuy?.buy ?? null,
      };
    });

    // Sort chips ascending by buy price so left-to-right dots match the 2-column grid cleanly
    rawPoints.sort((a, b) => {
      if (a.buyPrice != null && b.buyPrice != null) return a.buyPrice - b.buyPrice;
      if (a.buyPrice != null) return -1;
      if (b.buyPrice != null) return 1;
      return a.author.localeCompare(b.author);
    });

    const validPrices = rawPoints
      .map((p) => p.buyPrice)
      .filter((v): v is number => v != null && v > 0);

    const minDot = validPrices.length > 0 ? Math.min(...validPrices) : null;
    const maxDot = validPrices.length > 0 ? Math.max(...validPrices) : null;

    // Anchor track edges directly to min/max of plotted dots (extending only if spot falls outside)
    const trackMin =
      minDot != null
        ? spot > 0
          ? Math.min(minDot, spot)
          : minDot
        : spot > 0
          ? spot
          : 0;
    const trackMax =
      maxDot != null
        ? spot > 0
          ? Math.max(maxDot, spot)
          : maxDot
        : spot > 0
          ? spot
          : 0;
    const span = trackMax - trackMin;
    const toPct = (v: number) =>
      span > 0 ? Math.max(0, Math.min(100, ((v - trackMin) / span) * 100)) : 50;

    const points: AuthorPoint[] = rawPoints.map((p) => ({
      ...p,
      leftPct: p.buyPrice != null ? toPct(p.buyPrice) : null,
    }));

    return {
      name,
      spot,
      arrivedCount,
      points,
      hasBar: minDot != null && maxDot != null,
      trackMin,
      trackMax,
      zoneLeft: minDot != null ? toPct(minDot) : 0,
      zoneRight: maxDot != null ? toPct(maxDot) : 100,
      spotPct: spot > 0 ? toPct(spot) : null,
    };
  }, [rows, ticker]);

  return (
    <section className="tk-card" data-testid="ticker-summary-card">
      <div className="tk-head">
        <div className="tk-title-wrap">
          <div className="tk-title">
            {ticker}
            {stats.name && <span className="tk-name"> {stats.name}</span>}
          </div>
          <strong className="tk-spot">
            {stats.spot > 0 ? formatTickerPrice(stats.spot, ticker) : "—"}
          </strong>
        </div>
        {stats.arrivedCount > 0 ? (
          <span className="ov-pill buy">{stats.arrivedCount}到价</span>
        ) : (
          <span className="ov-pill wait">等待</span>
        )}
      </div>

      {stats.hasBar && (
        <div className="tk-range-wrap">
          <div className="tk-range-labels">
            <span>{compactPrice(stats.trackMin, ticker)}</span>
            <span>{compactPrice(stats.trackMax, ticker)}</span>
          </div>

          <div className="tk-range-track">
            <div
              className="tk-range-zone"
              style={{
                left: `${stats.zoneLeft.toFixed(2)}%`,
                width: `${Math.max(0, stats.zoneRight - stats.zoneLeft).toFixed(2)}%`,
              }}
            />
            {stats.points.map((p) => {
              if (p.leftPct == null || p.buyPrice == null) return null;
              const isSelected = selectedAuthor === p.author;
              const isDimmed = selectedAuthor != null && !isSelected;
              return (
                <button
                  key={p.author}
                  type="button"
                  className={`tk-dot-marker${isSelected ? " active" : ""}${isDimmed ? " dimmed" : ""}`}
                  data-testid={`bar-marker-${p.author}`}
                  style={{
                    left: `${p.leftPct.toFixed(2)}%`,
                    background: p.color,
                  }}
                  title={`${p.author} ${compactPrice(p.buyPrice, ticker)}`}
                  aria-label={`${p.author} 买点 ${compactPrice(p.buyPrice, ticker)}`}
                  onClick={() => onSelectAuthor(isSelected ? null : p.author)}
                />
              );
            })}
            {stats.spotPct != null && (
              <span
                className="tk-spot-dot"
                style={{ left: `${stats.spotPct.toFixed(2)}%` }}
                title={`现价 ${formatTickerPrice(stats.spot, ticker)}`}
                aria-label={`现价 ${formatTickerPrice(stats.spot, ticker)}`}
              />
            )}
          </div>
        </div>
      )}

      <div className="tk-authors-grid">
        {stats.points.map((p) => {
          const active = selectedAuthor === p.author;
          return (
            <button
              key={p.author}
              type="button"
              className={`tk-author-pill${active ? " active" : ""}`}
              data-testid={`author-chip-${p.author}`}
              onClick={() => onSelectAuthor(active ? null : p.author)}
            >
              <span className="tk-author-left">
                <span className="tk-author-dot" style={{ background: p.color }} />
                <span className="tk-author-name">{p.author}</span>
              </span>
              {p.buyPrice != null && (
                <span className="tk-author-price">{compactPrice(p.buyPrice, ticker)}</span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};
