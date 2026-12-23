export const DISCORD_SHEET_ID = "1j34zVwrXqcbnO37O3gAOPSV_GKHKnaQ2w6k3Hq-C-nY";
export const DISCORD_TAB_NAME = "股票推荐列表";
export const BLOGGER_SHEET_ID = "1y2q5dPzHQpUh6IyjdvDbg_NEjeRiATvg6bQ6gLBIoTU";

export const HOLDING_SHEETS = [
  { id: "老李", tab: "持仓-老李", gid: "475236988" },
  { id: "视野", tab: "持仓-视野", gid: "1805091793" },
  { id: "宝哥", tab: "持仓-宝哥", gid: "262383571" },
  { id: "NaNa", tab: "持仓-NaNa", gid: "1729361932" },
  { id: "ML美股", tab: "持仓-ML美股", gid: "934929713" },
  { id: "阳光", tab: "持仓-阳光", gid: "424371085" },
  { id: "CM美股", tab: "持仓-CM美股", gid: "1186777488" },
  { id: "美投君", tab: "持仓-美投君", gid: "1409370616" },
  { id: "猫姐", tab: "持仓-猫姐", gid: "2012879990" },
  { id: "观察站", tab: "持仓-观察站", gid: "" },
] as const;

const AUTHOR_ORDER = [
  "老李",
  "NaNa",
  "美投君",
  "视野",
  "阳光",
  "宝哥",
  "观察站",
  "ML美股",
  "CM美股",
  "猫姐",
];

const BANNED_TICKERS = new Set(["META", "SOXX"]);

export function isBannedTicker(value: string): boolean {
  if (!value) return false;
  const tokens = value
    .toUpperCase()
    .split(/[·/\s,，、()（）]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  return tokens.some((t) => BANNED_TICKERS.has(t));
}

const EXCLUDED_DIRECTION_RE =
  /(卖出|做空|看空|看淡|观望|减仓|清仓|平仓|止损离场|sell|short|hold|watch|avoid)/i;

export function isBuyDirection(direction: string): boolean {
  const text = direction.trim();
  if (!text) return true;
  return !EXCLUDED_DIRECTION_RE.test(text);
}

export type Zone = "买入" | "等待";
export type Tone = "strong" | "buy" | "wait";

export type Pick = {
  id: string;
  ticker: string;
  name: string;
  buy: number;
  votes: number;
  primary: string;
  channel: string;
  community: string;
  date: string;
  dateKey: number;
  people: string[];
  note: string;
  spot: number;
  zone: Zone;
  notion: string;
  latest: number | null;
  latestDate: string;
  latestWho: string;
  gap: number;
};

export type Quote = {
  id: string;
  ticker: string;
  name: string;
  spot: number;
  buy: number | null;
  add: number | null;
  tone: Tone;
  date: string;
  dateKey: number;
  gap: number;
  hint: string;
  note: string;
  href: string;
  hrefLabel: string;
  author: string;
  direction: string;
  channel: string;
  latest?: number | null;
  latestDate?: string;
  latestWho?: string;
  opened?: string;
  votes?: number;
};

export type Holding = {
  id: string;
  author: string;
  date: string;
  dateKey: number;
  ticker: string;
  name: string;
  shares: number | null;
  cost: number | null;
  spot: number | null;
  market: number | null;
  pnlPct: number | null;
  weight: number | null;
  href: string;
  at: string;
  note: string;
  shotUrl: string;
  shotLabel: string;
  said: string;
  change: string;
  changeDate: string;
  estimated: boolean;
};

export type SnapshotRow = {
  author: string;
  ticker: string;
  date: string;
  dateKey: number;
  shares: number | null;
  cost: number | null;
};

export type Trade = {
  id: string;
  author: string;
  date: string;
  dateKey: number;
  account: string;
  ticker: string;
  name: string;
  action: string;
  beforeQty: number | null;
  afterQty: number | null;
  delta: number | null;
  beforeCost: number | null;
  afterCost: number | null;
  price: number | null;
  href: string;
  at: string;
  beforeShot: string;
  afterShot: string;
  said: string;
  note: string;
  estimated: boolean;
};

export function dateKey(value: string): number {
  const match = value.trim().match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?/);
  if (!match) return 0;
  return (
    Number(match[1]) * 10_000 +
    Number(match[2]) * 100 +
    Number(match[3] ?? "01")
  );
}

export function shortDate(value: string): string {
  const match = value.trim().match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?/);
  if (!match) return value.trim();
  const month = String(Number(match[2]));
  if (!match[3]) return `${month}月`;
  const day = String(Number(match[3]));
  const year = Number(match[1]);
  const nowYear = Number(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
    }).format(new Date()),
  );
  if (year === nowYear) return `${month}/${day}`;
  return `${month}/${day}/${String(year).slice(2)}`;
}

function splitPeople(value: string): string[] {
  return value
    .split(/[,，、]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function splitSymbol(stock: string): { ticker: string; name: string } {
  const parts = stock.split("·").map((part) => part.trim());
  if (parts.length >= 2 && parts[0]) {
    return { ticker: parts[0], name: parts.slice(1).join(" · ") };
  }
  return { ticker: stock.trim(), name: stock.trim() };
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  return rows;
}

function asNumber(value: string | undefined): number {
  if (!value) return Number.NaN;
  const cleaned = value.replace(/[$,\s]/g, "").replace(/[^\d.-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return Number.NaN;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : Number.NaN;
}

function optionalNumber(value: string | undefined): number | null {
  if (!value || !value.trim()) return null;
  const num = asNumber(value);
  return Number.isFinite(num) ? num : null;
}

function returnFraction(value: string | undefined): number | null {
  if (!value?.trim()) return null;
  const text = value.trim();
  if (text.endsWith("%")) {
    const points = asNumber(text.slice(0, -1));
    return Number.isFinite(points) ? points / 100 : null;
  }
  const num = asNumber(text);
  return Number.isFinite(num) ? num : null;
}

export function parseSheetCsv(raw: string): Pick[] {
  const rows = parseCsv(raw);
  const headerIndex = rows.findIndex((row) =>
    row.some((cell) => cell.trim() === "股票"),
  );
  if (headerIndex < 0) return [];
  const header = rows[headerIndex].map((cell) => cell.trim());
  const at = (name: string) => header.indexOf(name);
  const stockAt = at("股票");
  const buyAt = at("推荐最低买入价位");
  const votesAt = at("推荐人数");
  const primaryAt = at("推荐人");
  const channelAt = at("频道");
  const dateAt = at("日期");
  const peopleAt = at("所有推荐人");
  const noteAt = at("备注");
  const spotAt = at("现价");
  const zoneAt = at("买入状态");
  const notionAt = at("Notion链接");
  const latestAt = at("最新买入价");
  const latestDateAt = at("最新买入日期");
  const latestWhoAt = at("最新买入人");
  if (stockAt < 0 || buyAt < 0 || spotAt < 0) return [];

  const picks: Pick[] = [];
  for (const row of rows.slice(headerIndex + 1)) {
    const stock = row[stockAt]?.trim();
    if (!stock) continue;
    const zoneText = (row[zoneAt] ?? "").trim();
    if (zoneText.includes("不跟踪") || zoneText.includes("已并入")) continue;
    const { ticker, name } = splitSymbol(stock);
    if (isBannedTicker(ticker) || isBannedTicker(stock)) continue;
    const buy = asNumber(row[buyAt]);
    const spot = asNumber(row[spotAt]);
    if (!Number.isFinite(buy) || !Number.isFinite(spot)) continue;
    const zone: Zone = zoneText.includes("买入") ? "买入" : "等待";
    const channel = row[channelAt]?.trim() || "—";
    const primary = row[primaryAt]?.trim() || "—";
    const date = row[dateAt]?.trim() || "";
    const pick: Pick = {
      id: ticker,
      ticker,
      name,
      buy,
      votes: Math.max(0, Math.round(asNumber(row[votesAt]) || 0)),
      primary,
      channel,
      community: channel.split("/")[0]?.trim() || channel,
      date,
      dateKey: dateKey(date),
      people: splitPeople(row[peopleAt]?.trim() || primary),
      note: row[noteAt]?.trim() || "",
      spot,
      zone,
      notion: row[notionAt]?.trim() || "",
      latest: latestAt >= 0 ? optionalNumber(row[latestAt]) : null,
      latestDate: latestDateAt >= 0 ? row[latestDateAt]?.trim() || "" : "",
      latestWho: latestWhoAt >= 0 ? row[latestWhoAt]?.trim() || "" : "",
      gap: buy > 0 ? (spot - buy) / buy : 0,
    };
    picks.push(pick);
  }
  return picks;
}

export function quotesFromDiscord(picks: Pick[]): Quote[] {
  return picks.map((pick) => {
    const latestKey = dateKey(pick.latestDate);
    const newer = Boolean(pick.latestDate) && latestKey > pick.dateKey;
    return {
      id: `discord|${pick.ticker}`,
      ticker: pick.ticker,
      name: pick.name,
      spot: pick.spot,
      buy: pick.buy,
      add: null,
      tone: pick.zone === "买入" ? "buy" : "wait",
      date: newer ? pick.latestDate : pick.date,
      dateKey: newer ? latestKey : pick.dateKey,
      opened: newer ? pick.date : "",
      gap: pick.gap,
      hint: pick.votes > 1 ? `${pick.votes}人` : "",
      note: pick.note,
      href: pick.notion,
      hrefLabel: "记录",
      author: "",
      direction: "",
      channel: pick.channel,
      latest: pick.latest,
      latestDate: pick.latestDate,
      latestWho: pick.latestWho,
      votes: pick.votes,
    };
  });
}

export function shortAuthor(name: string): string {
  const value = name.trim();
  if (!value || value.includes("老李")) return "老李";
  if (/nana/i.test(value)) return "NaNa";
  if (value.includes("美投")) return "美投君";
  if (value.includes("视野")) return "视野";
  if (value.includes("阳光")) return "阳光";
  if (value.includes("宝哥")) return "宝哥";
  if (value.includes("观察")) return "观察站";
  if (value.includes("猫姐")) return "猫姐";
  if (/cm/i.test(value)) return "CM美股";
  if (/money or life|\bml\b/i.test(value)) return "ML美股";
  return value.replace(/[（(].*$/, "").trim() || value;
}

export function shortChannel(channel: string): string {
  const room = channel.split("/")[1]?.trim() ?? channel;
  const name = room
    .replace(/^[^0-9A-Za-z\u4e00-\u9fff]+/u, "")
    .replace(/[【】]/g, "");
  if (channel.includes("风筝")) return "风筝";
  if (name.includes("副账户")) return "副账户";
  if (name.includes("主账户")) return "主账户";
  if (name.includes("股票投资")) return "股票投资";
  if (name.includes("免费提示")) return "免费提示";
  if (name.includes("讨论")) return "讨论区";
  if (name.includes("盈")) return "盈亏榜";
  if (name.includes("精华")) return "精华";
  return name || channel;
}

export function shortDirection(value: string): string {
  return value.trim().split(/[（(]/)[0]?.trim() ?? "";
}

export function authorRank(id: string): number {
  const index = AUTHOR_ORDER.indexOf(id);
  return index === -1 ? AUTHOR_ORDER.length : index;
}

export function parseLaoliCsv(raw: string): Quote[] {
  const rows = parseCsv(raw);
  const headerIndex = rows.findIndex((row) =>
    row.some((cell) => cell.trim() === "Ticker"),
  );
  if (headerIndex < 0) return [];
  const header = rows[headerIndex].map((cell) => cell.trim());
  const at = (name: string) => header.indexOf(name);
  const tickerAt = at("Ticker");
  const nameAt = at("Stock");
  const signalAt = at("Signal");
  const buyAt = at("Buy Price");
  const addAt = at("Add Price");
  const spotAt = at("Current Price");
  const dateAt = at("Date");
  const urlAt = at("Video URL");
  const authorAt = at("博主");
  const directionAt = at("方向");
  const saidAt = at("原话摘要");
  const returnAt = at("收益%(至今)");
  if (tickerAt < 0 || spotAt < 0) return [];

  const calls: Quote[] = [];
  rows.slice(headerIndex + 1).forEach((row, index) => {
    const ticker = row[tickerAt]?.trim();
    if (!ticker || isBannedTicker(ticker)) return;
    const rawDir = directionAt >= 0 ? row[directionAt]?.trim() ?? "" : "";
    if (!isBuyDirection(rawDir)) return;
    const spot = asNumber(row[spotAt]);
    if (!Number.isFinite(spot)) return;
    const buy = optionalNumber(row[buyAt]);
    const add = optionalNumber(row[addAt]);
    const ref = buy ?? add;
    const signal = (row[signalAt] ?? "").trim().toLowerCase();
    const tone: Tone = signal.includes("super")
      ? "strong"
      : signal === "buy"
        ? "buy"
        : "wait";
    const date = row[dateAt]?.trim() ?? "";
    const author = shortAuthor(authorAt >= 0 ? row[authorAt] ?? "" : "老李");
    const returned = returnAt >= 0 ? returnFraction(row[returnAt]) : null;
    calls.push({
      id: `${author}|${ticker}|${date}|${index}`,
      ticker,
      name: row[nameAt]?.trim() || ticker,
      spot,
      buy,
      add,
      tone,
      date,
      dateKey: dateKey(date),
      gap: returned ?? (ref && ref > 0 ? (spot - ref) / ref : 0),
      hint: "",
      note: saidAt >= 0 ? row[saidAt]?.trim() ?? "" : "",
      href: row[urlAt]?.trim() ?? "",
      hrefLabel: "视频",
      author,
      direction: shortDirection(rawDir),
      channel: "",
    });
  });
  return calls;
}

export function groupAuthors(
  quotes: Quote[],
  holdingsBook: Record<string, Holding[]>,
): { id: string; rows: Quote[] }[] {
  const map = new Map<string, Quote[]>();
  for (const quote of quotes) {
    const id = quote.author || "老李";
    const list = map.get(id) ?? [];
    list.push(quote);
    map.set(id, list);
  }
  for (const [author, list] of Object.entries(holdingsBook)) {
    if (list.length > 0 && !map.has(author)) {
      map.set(author, []);
    }
  }
  return [...map.keys()]
    .sort((a, b) => {
      const ra = authorRank(a);
      const rb = authorRank(b);
      if (ra !== rb) return ra - rb;
      return a.localeCompare(b, "zh");
    })
    .map((id) => ({
      id,
      rows: (map.get(id) ?? []).sort(
        (a, b) => b.dateKey - a.dateKey || a.ticker.localeCompare(b.ticker),
      ),
    }));
}

function shotParts(value: string): { url: string; label: string } {
  const match = value.match(/HYPERLINK\(\s*"([^"]+)"\s*,\s*"([^"]*)"\s*\)/i);
  if (match) return { url: match[1], label: match[2] || "截图" };
  if (/^https?:\/\//i.test(value)) return { url: value, label: "截图" };
  return { url: "", label: value };
}

export function parseHoldingsCsv(raw: string, author: string): Holding[] {
  const rows = parseCsv(raw);
  const headerIndex = rows.findIndex((row) =>
    row.some((cell) => cell.trim() === "Ticker"),
  );
  if (headerIndex < 0) return [];
  const header = rows[headerIndex].map((cell) => cell.trim());
  const at = (name: string) => header.indexOf(name);
  const dateAt = at("快照日期");
  const tickerAt = at("Ticker");
  const nameAt = at("名称");
  const sharesAt = at("持仓数量");
  const costAt = at("平均成本");
  const videoAt = at("视频中现价");
  const marketAt = at("市值");
  const weightAt = at("仓位占比");
  const spotAt = at("现价");
  const urlAt = at("视频URL");
  const atAt = at("画面时间点");
  const noteAt = at("来源/备注");
  const shotAt = at("证据截图");
  const saidAt = at("证据原话");
  const changeAt = at("最近变动");
  const changeDateAt = at("最近变动日期");
  if (tickerAt < 0) return [];

  const holdings: Holding[] = [];
  rows.slice(headerIndex + 1).forEach((row, index) => {
    const ticker = row[tickerAt]?.trim();
    if (!ticker || isBannedTicker(ticker)) return;
    const date = dateAt >= 0 ? row[dateAt]?.trim() ?? "" : "";
    const cost = optionalNumber(row[costAt]);
    const spot = optionalNumber(row[spotAt]) ?? optionalNumber(row[videoAt]);
    const note = noteAt >= 0 ? row[noteAt]?.trim() ?? "" : "";
    const shot = shotParts(shotAt >= 0 ? row[shotAt]?.trim() ?? "" : "");
    holdings.push({
      id: `${author}|${ticker}|${date}|${index}`,
      author,
      date,
      dateKey: dateKey(date),
      ticker,
      name: nameAt >= 0 ? row[nameAt]?.trim() || ticker : ticker,
      shares: optionalNumber(row[sharesAt]),
      cost,
      spot,
      market: optionalNumber(row[marketAt]),
      pnlPct: cost != null && spot != null && cost !== 0 ? spot / cost - 1 : null,
      weight: returnFraction(row[weightAt]),
      href: urlAt >= 0 ? row[urlAt]?.trim() ?? "" : "",
      at: atAt >= 0 ? row[atAt]?.trim() ?? "" : "",
      note,
      shotUrl: shot.url,
      shotLabel: shot.label,
      said: saidAt >= 0 ? row[saidAt]?.trim() ?? "" : "",
      change: changeAt >= 0 ? row[changeAt]?.trim() ?? "" : "",
      changeDate: changeDateAt >= 0 ? row[changeDateAt]?.trim() ?? "" : "",
      estimated: note.includes("推算"),
    });
  });

  const latest = new Map<string, Holding>();
  for (const h of holdings) {
    const prev = latest.get(h.ticker);
    if (!prev || h.dateKey >= prev.dateKey) latest.set(h.ticker, h);
  }
  return [...latest.values()].sort((a, b) => {
    const wa = a.weight ?? -1;
    const wb = b.weight ?? -1;
    if (wa !== wb) return wb - wa;
    const ma = a.market ?? -1;
    const mb = b.market ?? -1;
    if (ma !== mb) return mb - ma;
    return a.ticker.localeCompare(b.ticker);
  });
}

export function parseSnapshotsCsv(raw: string): SnapshotRow[] {
  const rows = parseCsv(raw);
  const headerIndex = rows.findIndex((row) =>
    row.some((cell) => cell.trim() === "Ticker"),
  );
  if (headerIndex < 0) return [];
  const header = rows[headerIndex].map((cell) => cell.trim());
  const at = (name: string) => header.indexOf(name);
  const dateAt = at("快照日期");
  const tickerAt = at("Ticker");
  const sharesAt = at("持仓数量");
  const costAt = at("平均成本");
  const authorAt = at("博主");
  if (tickerAt < 0 || authorAt < 0) return [];

  const result: SnapshotRow[] = [];
  for (const row of rows.slice(headerIndex + 1)) {
    const ticker = row[tickerAt]?.trim();
    if (!ticker || isBannedTicker(ticker)) continue;
    const author = shortAuthor(row[authorAt] ?? "");
    const date = dateAt >= 0 ? row[dateAt]?.trim() ?? "" : "";
    result.push({
      author,
      ticker,
      date,
      dateKey: dateKey(date),
      shares: optionalNumber(row[sharesAt]),
      cost: optionalNumber(row[costAt]),
    });
  }
  return result;
}

export function parseTradesCsv(raw: string): Trade[] {
  const rows = parseCsv(raw);
  const headerIndex = rows.findIndex((row) =>
    row.some((cell) => cell.trim() === "Ticker"),
  );
  if (headerIndex < 0) return [];
  const header = rows[headerIndex].map((cell) => cell.trim());
  const at = (name: string) => header.indexOf(name);
  const dateAt = at("变动日期");
  const authorAt = at("博主");
  const accountAt = at("账户");
  const tickerAt = at("Ticker");
  const nameAt = at("名称");
  const actionAt = at("动作");
  const beforeQtyAt = at("变动前数量");
  const afterQtyAt = at("变动后数量");
  const deltaAt = at("变动数量");
  const beforeCostAt = at("变动前均价");
  const afterCostAt = at("变动后均价");
  const priceAt = at("成交价");
  const hrefAt = at("视频/帖子URL");
  const atAt = at("画面时间点");
  const beforeShotAt = at("前截图");
  const afterShotAt = at("后截图");
  const saidAt = at("证据原话");
  const noteAt = at("备注");
  const basisAt = at("依据");
  if (tickerAt < 0) return [];

  const trades: Trade[] = [];
  rows.slice(headerIndex + 1).forEach((row, index) => {
    const ticker = row[tickerAt]?.trim();
    if (!ticker || isBannedTicker(ticker)) return;
    const note = noteAt >= 0 ? row[noteAt]?.trim() ?? "" : "";
    const basis = basisAt >= 0 ? row[basisAt]?.trim() ?? "" : "";
    const before = shotParts(beforeShotAt >= 0 ? row[beforeShotAt]?.trim() ?? "" : "");
    const after = shotParts(afterShotAt >= 0 ? row[afterShotAt]?.trim() ?? "" : "");
    const date = dateAt >= 0 ? row[dateAt]?.trim() ?? "" : "";
    const author = shortAuthor(authorAt >= 0 ? row[authorAt] ?? "" : "");
    trades.push({
      id: `${author}|${ticker}|${date}|${index}`,
      author,
      date,
      dateKey: dateKey(date),
      account: accountAt >= 0 ? row[accountAt]?.trim() ?? "" : "",
      ticker,
      name: nameAt >= 0 ? row[nameAt]?.trim() || ticker : ticker,
      action: actionAt >= 0 ? row[actionAt]?.trim() ?? "" : "",
      beforeQty: optionalNumber(row[beforeQtyAt]),
      afterQty: optionalNumber(row[afterQtyAt]),
      delta: optionalNumber(row[deltaAt]),
      beforeCost: optionalNumber(row[beforeCostAt]),
      afterCost: optionalNumber(row[afterCostAt]),
      price: optionalNumber(row[priceAt]),
      href: hrefAt >= 0 ? row[hrefAt]?.trim() ?? "" : "",
      at: atAt >= 0 ? row[atAt]?.trim() ?? "" : "",
      beforeShot: before.url,
      afterShot: after.url,
      said: saidAt >= 0 ? row[saidAt]?.trim() ?? "" : "",
      note: note || basis,
      estimated: `${note}${basis}`.includes("推算"),
    });
  });
  return trades.sort((a, b) => b.dateKey - a.dateKey || a.ticker.localeCompare(b.ticker));
}

const NON_BUY_ACTION_RE =
  /(减仓|清仓|卖出|平仓|止盈|止损|做空|看空|sell|reduce|exit|close|short)/i;

export function isNonBuyText(text: string): boolean {
  return Boolean(text && NON_BUY_ACTION_RE.test(text));
}

export function cleanDisplayNote(raw: string): { summary: string; hasRaw: boolean } {
  const original = (raw || "").trim();
  if (!original) return { summary: "", hasRaw: false };

  // Strip bare URLs (especially Google Drive links)
  const withoutUrls = original
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/drive\.google\.com\S*/gi, "");

  // Split by newlines / pipes / semicolons and drop crawler/audit/internal estimation chunks
  const rawParts = withoutUrls
    .split(/[\r\n|；;]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const AUDIT_RE =
    /(现价\s*[:：]|Yahoo|Google\s*Finance|CNBC|共\s*\d+\s*条记录|抓取|收盘价|屏幕截图|Chat\s*History|表内无现价|第\d+列=|浮盈[÷/]股数|视频中现价|推算|证据截图|快照对比|原始截图|只含短线账户|于\s*\d{4}[-/]\d{1,2}[-/]\d{1,2}|已同步|自动更新)/i;

  const cleanParts: string[] = [];
  for (const part of rawParts) {
    if (AUDIT_RE.test(part)) continue;
    // Strip leading log timestamp + username prefixes like "2026-12-22 14:30 @foo:" or "[12/22] user:"
    const stripped = part
      .replace(/^\[?\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?\]?\s*/g, "")
      .replace(/^@?[\w.-]{2,24}\s*[:：]\s*/g, "")
      .trim();
    if (!stripped || AUDIT_RE.test(stripped)) continue;
    if (!cleanParts.includes(stripped)) cleanParts.push(stripped);
  }

  let summary = cleanParts.join("；").replace(/\s{2,}/g, " ").trim();
  if (summary.length > 140) {
    summary = `${summary.slice(0, 138).trim()}…`;
  }
  const hasRaw = original !== summary;
  return { summary, hasRaw };
}

export function holdingChangeSummary(
  holding: Holding,
  snapshots: SnapshotRow[],
  trades: Trade[],
): { text: string; active: boolean; date: string } {
  const matchedTrades = trades.filter((t) => {
    if (t.author !== holding.author || t.ticker.toUpperCase() !== holding.ticker.toUpperCase()) {
      return false;
    }
    // Filter out non-buy actions (减仓/清仓/卖出) from main holdings view
    if (isNonBuyText(t.action)) return false;
    if (t.afterQty != null && t.afterQty <= 0) return false;
    // Guard against contradictory trade vs current holding share count
    if (holding.shares != null && t.afterQty != null && Math.abs(t.afterQty - holding.shares) > 0.5) {
      return false;
    }
    return true;
  });
  if (matchedTrades.length > 0) {
    const t = matchedTrades[0];
    const parts: string[] = [];
    const action = t.action || "买入";
    const qtyPart = t.delta != null ? ` ${Math.abs(t.delta)}股` : "";
    const pricePart = t.price != null ? ` @ ${formatTickerPrice(t.price, holding.ticker)}` : "";
    parts.push(`${action}${qtyPart}${pricePart}`);
    const detail: string[] = [];
    if (t.beforeQty != null && t.afterQty != null) {
      detail.push(`${t.beforeQty}→${t.afterQty}股`);
    }
    if (t.beforeCost != null && t.afterCost != null && t.beforeCost !== t.afterCost) {
      detail.push(`均价${t.beforeCost}→${t.afterCost}`);
    }
    if (detail.length > 0) parts.push(`(${detail.join(", ")})`);
    const datePart = t.date ? ` · ${shortDate(t.date)}` : "";
    return { text: `${parts.join(" ")}${datePart}`, active: true, date: t.date };
  }
  if (holding.change && !isNonBuyText(holding.change)) {
    const datePart = holding.changeDate ? ` · ${shortDate(holding.changeDate)}` : "";
    return { text: `${holding.change}${datePart}`, active: !holding.change.includes("无变化"), date: holding.changeDate || holding.date };
  }
  const snaps = snapshots
    .filter(
      (s) => s.author === holding.author && s.ticker.toUpperCase() === holding.ticker.toUpperCase(),
    )
    .sort((a, b) => a.dateKey - b.dateKey);
  if (snaps.length >= 2) {
    const first = shortDate(snaps[0].date);
    const last = shortDate(snaps[snaps.length - 1].date);
    return {
      text: `无变化 (${first}–${last} 共${snaps.length}次快照)`,
      active: false,
      date: "",
    };
  }
  if (snaps.length === 1) {
    return {
      text: `单次快照 (${shortDate(snaps[0].date)})`,
      active: false,
      date: "",
    };
  }
  return { text: `快照 ${shortDate(holding.date)}`, active: false, date: "" };
}

export function money(value: number): string {
  if (Math.abs(value) >= 1) {
    return value.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export function pct(gap: number): string {
  const points = gap * 100;
  const digits = Math.abs(points) >= 10 ? 0 : 1;
  const body = Math.abs(points).toFixed(digits);
  if (points <= -0.05) return `−${body}%`;
  if (points >= 0.05) return `+${body}%`;
  return "0%";
}

export function winRate(rows: Quote[]): number {
  if (!rows.length) return 0;
  return rows.filter((row) => row.gap > 0.0005).length / rows.length;
}

export function averageGap(rows: Quote[]): number {
  if (!rows.length) return 0;
  return rows.reduce((sum, row) => sum + row.gap, 0) / rows.length;
}

export function quoteStatus(quote: Quote): {
  label: string;
  kind: "buy" | "up" | "wait";
} {
  if (quote.tone === "strong" || quote.tone === "buy") {
    return { label: "开仓买入", kind: "buy" };
  }
  if (quote.gap >= 0.08) {
    return { label: "上涨", kind: "up" };
  }
  return { label: "等待买点", kind: "wait" };
}

export function avatarCode(ticker: string): string {
  const clean = ticker.replace(/[^A-Za-z0-9]/g, "");
  return (clean.slice(0, 2) || ticker.slice(0, 2)).toUpperCase();
}

export function todayEtDateKey(now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const y = Number(parts.find((p) => p.type === "year")?.value ?? "0");
  const m = Number(parts.find((p) => p.type === "month")?.value ?? "0");
  const d = Number(parts.find((p) => p.type === "day")?.value ?? "0");
  return y * 10_000 + m * 100 + d;
}

function dayNumberFromKey(key: number): number {
  const y = Math.floor(key / 10_000);
  const m = Math.floor((key % 10_000) / 100);
  const d = key % 100;
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** True when `value` (YYYY-MM-DD or YYYY/M/D) is within the last `windowDays` calendar days (inclusive, ET). */
export function isFreshDate(
  value: string | undefined,
  todayKey = todayEtDateKey(),
  windowDays = 3,
): boolean {
  if (!value) return false;
  const match = value.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!match) return false;
  const key = Number(match[1]) * 10_000 + Number(match[2]) * 100 + Number(match[3]);
  const diff = dayNumberFromKey(todayKey) - dayNumberFromKey(key);
  return diff >= 0 && diff <= windowDays;
}

export function isFreshQuote(quote: Quote, todayKey = todayEtDateKey()): boolean {
  return isFreshDate(quote.date, todayKey) || isFreshDate(quote.latestDate, todayKey);
}

export function isFreshHoldingChange(
  holding: Holding,
  snapshots: SnapshotRow[],
  trades: Trade[],
  todayKey = todayEtDateKey(),
): boolean {
  const info = holdingChangeSummary(holding, snapshots, trades);
  return info.active && isFreshDate(info.date, todayKey);
}

export function hasFreshAuthorHoldings(
  authorId: string,
  holdings: Holding[],
  snapshots: SnapshotRow[],
  trades: Trade[],
  todayKey = todayEtDateKey(),
): boolean {
  if (holdings.some((h) => isFreshHoldingChange(h, snapshots, trades, todayKey))) {
    return true;
  }
  return trades.some((t) => t.author === authorId && !isNonBuyText(t.action) && isFreshDate(t.date, todayKey));
}

export function currencySymbol(ticker: string): string {
  const upper = ticker.trim().toUpperCase();
  if (/\.(PA|DE|AS|MI|MC|BR|VI|HE|IR|LS)$/.test(upper)) return "€";
  if (/\.HK$/.test(upper)) return "HK$";
  if (/\.L$/.test(upper)) return "£";
  if (/\.T$/.test(upper)) return "¥";
  if (/\.(KS|KQ)$/.test(upper)) return "₩";
  return "$";
}

export function formatTickerPrice(value: number, ticker: string): string {
  return `${currencySymbol(ticker)}${money(value)}`;
}
