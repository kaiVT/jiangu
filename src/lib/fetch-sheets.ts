import {
  BLOGGER_SHEET_ID,
  HOLDING_SHEETS,
  type Holding,
  type Quote,
  type SnapshotRow,
  type Trade,
  parseHoldingsCsv,
  parseLaoliCsv,
  parseSnapshotsCsv,
  fillMissingDates,
  parseCsv,
  parseTradesCsv,
} from "./sheet";

export type LiveSheetData = {
  bloggerQuotes: Quote[];
  holdingsBook: Record<string, Holding[]>;
  snapshots: SnapshotRow[];
  trades: Trade[];
  syncedAt: Date;
  warnings: string[];
  /** True when every sheet request failed (network or HTTP error). */
  loadFailed: boolean;
};

function gvizUrl(sheetId: string, query: string): string {
  // Note: Google Sheets GViz returns empty CSV if unknown query params like &_=... are appended;
  // GViz already sends Cache-Control: no-cache, no-store, and we pass { cache: "no-store" }.
  return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&headers=1&${query}`;
}

async function fetchCsv(
  url: string,
  label: string,
  warnings: string[],
  failed?: string[],
): Promise<string> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      warnings.push(`${label} HTTP ${res.status}`);
      failed?.push(label);
      return "";
    }
    return await res.text();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    warnings.push(`${label}: ${msg}`);
    failed?.push(label);
    return "";
  }
}

export async function fetchAllLiveSheets(_forceBust = false): Promise<LiveSheetData> {
    const warnings: string[] = [];
  const failed: string[] = [];

  const [bloggerCsv, snapshotsCsv, tradesCsv, ...holdingCsvs] = await Promise.all([
    fetchCsv(gvizUrl(BLOGGER_SHEET_ID, "gid=0"), "博主推荐表", warnings, failed),
    fetchCsv(
      gvizUrl(BLOGGER_SHEET_ID, `sheet=${encodeURIComponent("快照历史")}`),
      "快照历史",
      warnings,
      failed,
    ),
    fetchCsv(
      gvizUrl(BLOGGER_SHEET_ID, `sheet=${encodeURIComponent("买卖记录")}`),
      "买卖记录",
      warnings,
      failed,
    ),
    ...HOLDING_SHEETS.map((s) =>
      fetchCsv(
        gvizUrl(BLOGGER_SHEET_ID, `sheet=${encodeURIComponent(s.tab)}`),
        s.tab,
        warnings,
        failed,
      ),
    ),
  ]);

  let bloggerSource = bloggerCsv;
  // Only when GViz left some dates empty: look the dates up in the export copy, by content.
  if (bloggerCsv && hasMissingBloggerDates(bloggerCsv)) {
    const exportCsv = await fetchCsv(
      "https://docs.google.com/spreadsheets/d/" + BLOGGER_SHEET_ID + "/export?format=csv&gid=0",
      "博主推荐表日期补全",
      warnings,
    );
    bloggerSource = fillMissingDates(bloggerCsv, exportCsv);
  }
  const bloggerQuotes = parseLaoliCsv(bloggerSource);
  const snapshots = parseSnapshotsCsv(snapshotsCsv);
  const trades = parseTradesCsv(tradesCsv);

  const holdingsBook: Record<string, Holding[]> = {};
  HOLDING_SHEETS.forEach((s, idx) => {
    holdingsBook[s.id] = parseHoldingsCsv(holdingCsvs[idx] ?? "", s.id);
  });

  return {
    bloggerQuotes,
    holdingsBook,
    snapshots,
    trades,
    syncedAt: new Date(),
    warnings,
    loadFailed: failed.length === 3 + HOLDING_SHEETS.length,
  };
}

function hasMissingBloggerDates(csv: string): boolean {
  try {
    const rows = parseCsv(csv);
    const headerIndex = rows.findIndex((row) => row.some((cell) => cell.trim() === "Ticker"));
    if (headerIndex < 0) return false;
    const header = rows[headerIndex].map((cell) => cell.trim());
    const dateAt = header.indexOf("Date");
    const tickerAt = header.indexOf("Ticker");
    if (dateAt < 0) return false;
    return rows
      .slice(headerIndex + 1)
      .some((row) => (row[tickerAt] ?? "").trim() && !(row[dateAt] ?? "").trim());
  } catch {
    return false;
  }
}
