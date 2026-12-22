import {
  BLOGGER_SHEET_ID,
  DISCORD_SHEET_ID,
  DISCORD_TAB_NAME,
  HOLDING_SHEETS,
  type Holding,
  type Pick,
  type Quote,
  type SnapshotRow,
  type Trade,
  parseHoldingsCsv,
  parseLaoliCsv,
  parseSheetCsv,
  parseSnapshotsCsv,
  parseTradesCsv,
  quotesFromDiscord,
} from "./sheet";

export type LiveSheetData = {
  discordPicks: Pick[];
  discordQuotes: Quote[];
  bloggerQuotes: Quote[];
  holdingsBook: Record<string, Holding[]>;
  snapshots: SnapshotRow[];
  trades: Trade[];
  syncedAt: Date;
  warnings: string[];
};

function gvizUrl(sheetId: string, query: string): string {
  // Note: Google Sheets GViz returns empty CSV if unknown query params like &_=... are appended;
  // GViz already sends Cache-Control: no-cache, no-store, and we pass { cache: "no-store" }.
  return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&headers=1&${query}`;
}

async function fetchCsv(url: string, label: string, warnings: string[]): Promise<string> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      warnings.push(`${label} HTTP ${res.status}`);
      return "";
    }
    return await res.text();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    warnings.push(`${label}: ${msg}`);
    return "";
  }
}

export async function fetchAllLiveSheets(_forceBust = false): Promise<LiveSheetData> {
    const warnings: string[] = [];

  const [discordCsv, bloggerCsv, snapshotsCsv, tradesCsv, ...holdingCsvs] = await Promise.all([
    fetchCsv(
      gvizUrl(DISCORD_SHEET_ID, `sheet=${encodeURIComponent(DISCORD_TAB_NAME)}`),
      "Discord推荐表",
      warnings,
    ),
    fetchCsv(gvizUrl(BLOGGER_SHEET_ID, "gid=0"), "博主推荐表", warnings),
    fetchCsv(
      gvizUrl(BLOGGER_SHEET_ID, `sheet=${encodeURIComponent("快照历史")}`),
      "快照历史",
      warnings,
    ),
    fetchCsv(
      gvizUrl(BLOGGER_SHEET_ID, `sheet=${encodeURIComponent("买卖记录")}`),
      "买卖记录",
      warnings,
    ),
    ...HOLDING_SHEETS.map((s) =>
      fetchCsv(
        gvizUrl(BLOGGER_SHEET_ID, `sheet=${encodeURIComponent(s.tab)}`),
        s.tab,
        warnings,
      ),
    ),
  ]);

  const discordPicks = parseSheetCsv(discordCsv);
  const discordQuotes = quotesFromDiscord(discordPicks);
  const bloggerQuotes = parseLaoliCsv(bloggerCsv);
  const snapshots = parseSnapshotsCsv(snapshotsCsv);
  const trades = parseTradesCsv(tradesCsv);

  const holdingsBook: Record<string, Holding[]> = {};
  HOLDING_SHEETS.forEach((s, idx) => {
    holdingsBook[s.id] = parseHoldingsCsv(holdingCsvs[idx] ?? "", s.id);
  });

  return {
    discordPicks,
    discordQuotes,
    bloggerQuotes,
    holdingsBook,
    snapshots,
    trades,
    syncedAt: new Date(),
    warnings,
  };
}
