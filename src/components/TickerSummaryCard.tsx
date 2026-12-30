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

function authorMarkerChar(author: string): string {
  const trimmed = author.trim();
  if (!trimmed) return "?";
  const first = trimmed[0];
  return /[a-zA-Z]/.test(first) ? first.toUpperCase() : first;
}

interface AuthorMarker {
  author: string;
  char: string;
  color: string;
  count: number;
  buyCount: number;
  latestBuy: number | null;
  minBuy: number | null;
  maxBuy: number | null;
  avgBuy: number | null;
  distinctBuys: number[];
  leftPct: number | null;
  offsetY: number;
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

    // Group rows per blogger while preserving appearance order
    const authorMap = new Map<string, Quote[]>();
    for (const r of rows) {
      const key = r.author || "老李";
      const list = authorMap.get(key) ?? [];
      list.push(r);
      authorMap.set(key, list);
    }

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

    const markers: AuthorMarker[] = [...authorMap.entries()].map(([author, aRows]) => {
      const meta = BLOGGER_META[author];
      const withBuy = aRows
        .filter((r): r is Quote & { buy: number } => r.buy != null && Number.isFinite(r.buy) && r.buy > 0)
        .sort((a, b) => b.dateKey - a.dateKey);
      const aPrices = withBuy.map((r) => r.buy);
      const latestBuy = withBuy[0]?.buy ?? null;
      const distinctBuys = Array.from(
        new Set(aPrices.map((p) => Math.round(p * 100) / 100)),
      ).sort((a, b) => a - b);

      return {
        author,
        char: authorMarkerChar(author),
        color: meta?.badgeBg ?? "#64748b",
        count: aRows.length,
        buyCount: withBuy.length,
        latestBuy,
        minBuy: aPrices.length > 0 ? Math.min(...aPrices) : null,
        maxBuy: aPrices.length > 0 ? Math.max(...aPrices) : null,
        avgBuy: aPrices.length > 0 ? aPrices.reduce((s, p) => s + p, 0) / aPrices.length : null,
        distinctBuys,
        leftPct: latestBuy != null ? toPct(latestBuy) : null,
        offsetY: 0,
      };
    });

    // Gently stagger overlapping markers vertically while keeping horizontal price position exact
    const positioned = markers
      .filter((m): m is AuthorMarker & { leftPct: number } => m.leftPct != null)
      .sort((a, b) => a.leftPct - b.leftPct);
    const lanes: number[] = []; // last leftPct placed in each vertical lane
    const laneOffsets = [0, -10, 10, -18, 18];
    for (const m of positioned) {
      let laneIdx = lanes.findIndex((lastPct) => m.leftPct - lastPct >= 6.5);
      if (laneIdx === -1) {
        laneIdx = lanes.length;
        lanes.push(m.leftPct);
      } else {
        lanes[laneIdx] = m.leftPct;
      }
      m.offsetY = laneOffsets[laneIdx % laneOffsets.length];
    }

    return {
      name,
      spot,
      minBuy,
      maxBuy,
      avgBuy,
      arrivedCount,
      markers,
      zoneLeft: minBuy != null ? toPct(minBuy) : 0,
      zoneRight: maxBuy != null ? toPct(maxBuy) : 100,
      avgPct: avgBuy != null ? toPct(avgBuy) : null,
      spotPct: spot > 0 ? toPct(spot) : 50,
      toPct,
    };
  }, [rows, ticker]);

  const activeMarker = selectedAuthor
    ? stats.markers.find((m) => m.author === selectedAuthor) ?? null
    : null;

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
              {stats.markers.length}位博主 · {rows.length}条记录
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

          <div className="tk-range-track-wrap">
            <div className="tk-range-track">
              <div
                className="tk-range-zone"
                style={{
                  left: `${stats.zoneLeft.toFixed(1)}%`,
                  width: `${Math.max(3, stats.zoneRight - stats.zoneLeft).toFixed(1)}%`,
                }}
              />
              {stats.avgPct != null && (
                <div
                  className="tk-range-avg-tick"
                  style={{ left: `${stats.avgPct.toFixed(1)}%` }}
                  title={`共识均买点 ${formatTickerPrice(stats.avgBuy!, ticker)}`}
                />
              )}

              {/* Historical distinct buy-price dots when a specific blogger is focused */}
              {activeMarker &&
                activeMarker.distinctBuys.map((p) => {
                  if (activeMarker.latestBuy != null && Math.abs(p - activeMarker.latestBuy) < 0.01) {
                    return null;
                  }
                  return (
                    <span
                      key={`${activeMarker.author}-${p}`}
                      className="tk-hist-dot"
                      style={{
                        left: `${stats.toPct(p).toFixed(1)}%`,
                        background: activeMarker.color,
                      }}
                      title={`${activeMarker.author} 历史买点 ${formatTickerPrice(p, ticker)}`}
                    />
                  );
                })}

              {/* Current spot price needle so it never collides visually with blogger dots */}
              {stats.spot > 0 && (
                <div
                  className="tk-spot-pin"
                  style={{ left: `${stats.spotPct.toFixed(1)}%` }}
                  title={`现价 ${formatTickerPrice(stats.spot, ticker)}`}
                  aria-label={`现价 ${formatTickerPrice(stats.spot, ticker)}`}
                />
              )}

              {/* Per-blogger representative (latest) buy-price markers */}
              {stats.markers.map((m) => {
                if (m.leftPct == null || m.latestBuy == null) return null;
                const isSelected = selectedAuthor === m.author;
                const isDimmed = selectedAuthor != null && !isSelected;
                const priceLabel = formatTickerPrice(m.latestBuy, ticker);
                return (
                  <button
                    key={m.author}
                    type="button"
                    className={`tk-blogger-marker${isSelected ? " active" : ""}${isDimmed ? " dimmed" : ""}`}
                    data-testid={`bar-marker-${m.author}`}
                    style={{
                      left: `${m.leftPct.toFixed(1)}%`,
                      background: m.color,
                      transform: `translate(-50%, calc(-50% + ${isSelected ? 0 : m.offsetY}px))${isSelected ? " scale(1.18)" : ""}`,
                    }}
                    title={`${m.author} 最新买点 ${priceLabel}`}
                    aria-label={`${m.author} 最新买点 ${priceLabel}`}
                    onClick={() => onSelectAuthor(isSelected ? null : m.author)}
                  >
                    {m.char}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="tk-range-sub">
            <span>最低买点</span>
            <span className="tk-spot-legend">
              <span className="tk-spot-legend-bar" aria-hidden="true" />
              现价 {stats.spot > 0 ? formatTickerPrice(stats.spot, ticker) : "—"}
            </span>
            <span>最高买点</span>
          </div>

          {activeMarker && activeMarker.buyCount > 0 && (
            <div className="tk-marker-detail" data-testid="selected-marker-detail">
              <span
                className="tk-author-dot"
                style={{ background: activeMarker.color }}
              />
              <span>
                <b>{activeMarker.author}</b> 最新买点{" "}
                <b>{formatTickerPrice(activeMarker.latestBuy!, ticker)}</b>
                {activeMarker.minBuy != null &&
                  activeMarker.maxBuy != null &&
                  activeMarker.maxBuy > activeMarker.minBuy && (
                    <>
                      {" "}· 区间 {compactPrice(activeMarker.minBuy, ticker)}–
                      {compactPrice(activeMarker.maxBuy, ticker)}（{activeMarker.buyCount}条）
                    </>
                  )}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="tk-authors">
        {stats.markers.map((m) => {
          const active = selectedAuthor === m.author;
          return (
            <button
              key={m.author}
              type="button"
              className={`tk-author-chip${active ? " active" : ""}`}
              data-testid={`author-chip-${m.author}`}
              onClick={() => onSelectAuthor(active ? null : m.author)}
            >
              <span
                className="tk-author-dot"
                style={{ background: m.color }}
              />
              <span>{m.author}</span>
              {m.latestBuy != null && (
                <span className="tk-author-price">{compactPrice(m.latestBuy, ticker)}</span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};
