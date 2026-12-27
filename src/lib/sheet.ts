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

/** Tab order of the blogger pages; the first entry is the default tab. */
export const AUTHOR_ORDER: readonly string[] = [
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

const SELL_TERM =
  "(?:卖出|卖掉|卖了|做空|看空|看淡|观望|减仓|清仓|平仓|止盈|止损离场)";
const NEGATION =
  "(?:(?<![要建会能])不(?:建议|推荐|要|用|必|需要|宜|应该|应|会|打算|考虑|急着|急于|想|能)|(?<!不[得能可会要])不(?=卖|做空|看空|减|清|平)|(?<![特分个级类区])别|无需|暂无|没必要|没有必要|没有|没打算|尚未|未(?=卖|减|清|平|做))";
const NEGATION_FILLER = "(?:任何|急着|急于|现在|目前|此时|立即|立刻|马上|轻易|盲目|恐慌|大幅|全部|再|去|在这里|在此)*";

/** "不建议清仓", "不要卖出或做空", "清仓不需要": the sell word is negated, so it is not a sell call. */
const NEGATED_SELL_RE = new RegExp(
  `${NEGATION}${NEGATION_FILLER}${SELL_TERM}(?:(?:或者?|、|和|及|\/|／|也?${NEGATION})${NEGATION_FILLER}${SELL_TERM})*` +
    `|${SELL_TERM}(?:不需要|没必要|没有必要)(?=$|[，,。；;！!）)\\s])` +
    `|\\b(?:do not|don'?t|not|never|no need to)\\s+(?:sell|short)\\b(?:\\s+or\\s+(?:sell|short)\\b)?`,
  "gi",
);

/** Remove negated sell wording before looking for real sell wording. */
function withoutNegatedSell(text: string): string {
  return text.replace(NEGATED_SELL_RE, "");
}

/** Direction head: the text before the first bracket or clause break. */
export function directionHead(direction: string): string {
  return direction.trim().split(/[（(;；，,：:]/)[0]?.trim() ?? "";
}

const BUY_HEAD_RE = /^(做多|买入|加仓|买回|开仓|补仓|建仓|挂单买入|挂单|看多|buy|long)/i;
const NON_BUY_HEAD_RE = /^(卖出|卖掉|减仓|清仓|平仓|做空|观望|看空|看淡|止盈|sell|short|hold|watch|avoid)/i;
/** A buy plan that was cancelled, withdrawn or voided is no longer a buy opportunity. */
const VOIDED_PLAN_RE = /(已取消|取消了|已撤单|撤单|已撤销|作废|失效)/;
/** Buying an inverse / short ETF is a bearish bet, not a buy opportunity on the underlying. */
const INVERSE_BEARISH_RE = /(反向|做空|看空)[^；;）)]*(ETF|etf)|ETF[^；;）)]*(反向|做空)/;

/**
 * Judge a 方向 by its head (#10): 做多/买入/加仓/买回/开仓/挂单买入/看多… is a buy opportunity
 * whatever past sells, later trimming or sell puts the explanation mentions.
 * Heads such as 卖出/减仓/清仓/做空/观望/看空/看淡 stay hidden, as do cancelled or voided plans
 * and 做多 of an inverse ETF described as bearish.
 */
export function isBuyDirection(direction: string): boolean {
  const text = direction.trim();
  if (!text) return true;
  const head = directionHead(text);
  if (NON_BUY_HEAD_RE.test(head)) return false;
  if (BUY_HEAD_RE.test(head)) {
    if (VOIDED_PLAN_RE.test(text)) return false;
    if (INVERSE_BEARISH_RE.test(text)) return false;
    return true;
  }
  return !EXCLUDED_DIRECTION_RE.test(withoutNegatedSell(text));
}

/**
 * "卖出…150 sell put…愿在150接货": a put was sold to buy at that price, nothing was bought.
 * Returns the willingness wording (e.g. 愿在 150 接货) so the row never reads as already bought.
 */
export function putAssignmentWillingness(direction: string): string | null {
  const text = direction.trim();
  if (!/put/i.test(text) || /被行权/.test(text)) return null;
  const m = text.match(/愿(?:意)?在\s*([0-9]+(?:\.[0-9]+)?)\s*(?:美元)?\s*接货/);
  if (!m) return null;
  return "愿在 " + m[1] + " 接货";
}

export type Tone = "strong" | "buy" | "wait";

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
  note: string;
  href: string;
  hrefLabel: string;
  author: string;
  direction: string;
  /** Raw 「目标价/止损」 column (blogger rows). */
  levels?: string;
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

export function shortDirection(value: string): string {
  return value.trim().split(/[（(]/)[0]?.trim() ?? "";
}

export function authorRank(id: string): number {
  const index = AUTHOR_ORDER.indexOf(id);
  return index === -1 ? AUTHOR_ORDER.length : index;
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
  const levelsAt = at("目标价/止损");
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
    const willing = putAssignmentWillingness(rawDir);
    const tone: Tone = willing
      ? "wait"
      : signal.includes("super")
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
      note: saidAt >= 0 ? row[saidAt]?.trim() ?? "" : "",
      href: row[urlAt]?.trim() ?? "",
      hrefLabel: "视频",
      author,
      direction: willing ?? shortDirection(rawDir),
      levels: levelsAt >= 0 ? row[levelsAt]?.trim() ?? "" : "",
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
  return Boolean(text && NON_BUY_ACTION_RE.test(withoutNegatedSell(text)));
}

// ---- Main-view text cleaning -------------------------------------------------
// The sheets mix real quotes with crawl logs, screenshot provenance and bookkeeping.
// The main view only gets clean text; the untouched original stays under 「原始记录」.

/** Tickers that must never be named in the main view. */
const BANNED_WORD_RE = /(?<![A-Za-z])(META|SOXX)(?![A-Za-z])/i;

/** Actual sell-side wording. A stop-loss inside a buy plan is not a sell record. */
const SELL_WORD_RE =
  /(减仓|清仓|平仓|平出|卖出|卖掉|卖半|卖了|止盈|清掉|清出|清完)/;

/** Bookkeeping, crawl and screenshot wording. */
const INTERNAL_RE =
  /(现价|Yahoo|Google\s*(?:Finance|Sheet)|CNBC|条记录|抓取|收盘价|截图|画面|快照|Chat\s*History|表内|第\d+列|浮盈|推算|核算|证据|同步|自动更新|更新最新|不更新|未更新|不变|未变|未改|未计入|不计入|计入人数|原最低|最低价|最低档|新最低|未说明|未给价|无买入价|无具体价|无成本|不写|未写|不记|未记录|按\s*Kai|Kai|规则|不跟踪|已并入|并入|删除|汇率|折算|大概月份|日期为|估计|合并GOOG|未知推荐人|发布人|弱信号|仅期望|非成交|非站长|会员个人|限价单|限价|挂单\)|旧单|转述|原帖|调整为|拆股后|拆\s*\d|IBKR|记录时间|取\d|口径|回填|转写|误听|疑为|未核实|未报|留空|未填|未公布|取上沿|取区间|区间上沿|复核|次日视频确认)/i;

/** Transcript glosses such as (=特斯拉) or (买) inserted while transcribing. */
const GLOSS_RE = /\((?:=[^)]*|[^)]{1,2}|转写[^)]*|疑为[^)]*|[^)]*复核)\)/g;

export type CleanNote = { summary: string; full: string; hasRaw: boolean };

function dropInternalParens(text: string): string {
  return text
    .replace(/（[^（）]*）|\([^()]*\)/g, (m) => {
      // Judge each remark on its own, so a reason or a split-adjusted level survives next to a transcription note.
      const kept = m
        .slice(1, -1)
        .split(/[；;]/)
        .filter((part) => {
          if (SELL_WORD_RE.test(withoutNegatedSell(part)) || BANNED_WORD_RE.test(part)) return false;
          return !INTERNAL_RE.test(/^\s*拆股后/.test(part) ? part.replace("拆股后", "") : part);
        });
      return kept.length ? `（${kept.join("；").trim()}）` : "";
    })
    .trim();
}

/** "350-370就卖出" is a price plan the blogger gives viewers; only trades already made are sell records. */
function isPricePlan(piece: string): boolean {
  if (/(减仓|清仓|平仓|我(今天|昨天|已经|刚)|已卖|卖了?\s*\d)/.test(piece)) return false;
  // "上到350以上，就可以考虑止盈卖出了": the price sits in the clause before.
  if (/(可以|考虑|就开始)[^，。]{0,8}(卖|止盈)/.test(piece)) return true;
  return (
    /\d{2,}/.test(piece) &&
    /(就|可以|考虑|分批|^\s*\d+\s*[-–—到]\s*\d+\s*)[^，。]{0,8}卖(出|了)/.test(piece)
  );
}

/** Drop clauses that name a banned ticker or a sell action, marking the gap with an ellipsis. */
function dropClauses(text: string): string {
  const pieces = text.match(/[^，,。！!？?；;…]+[，,。！!？?；;…]*/g) ?? [];
  let out = "";
  let gap = false;
  for (const piece of pieces) {
    if (BANNED_WORD_RE.test(piece) || (SELL_WORD_RE.test(withoutNegatedSell(piece)) && !isPricePlan(piece))) {
      gap = true;
      continue;
    }
    if (gap && out) out = `${out.replace(/[，,；;…]+$/, "")}…`;
    gap = false;
    out += piece;
  }
  return out.replace(/^[，,。！!？?；;…：:、\s]+/, "").replace(/[，,；;\s]+$/, "").trim();
}

function finishNote(original: string, full: string): CleanNote {
  const text = full.replace(/[^\S\n]{2,}/g, " ").trim();
  // Never cut the text: stop-loss and target prices often sit at the end.
  return { summary: text, full: text, hasRaw: Boolean(original) && original !== text };
}

/** Blogger quote: keep the spoken words, drop timestamps, transcription remarks and provenance. */
function cleanSpoken(original: string): string {
  const text = original
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*[-–—~]\s*\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*[：:]?\s*/g, "")
    .replace(/\[\d{1,2}:\d{2}(?::\d{2})?\]\s*[：:]?\s*/g, "")
    .replace(/(^|[…；;。\s])约?\d{1,3}:\d{2}(?::\d{2})?\s*[：:、]\s*/g, "$1")
    .replace(/^标题[：:]\s*/, "")
    .replace(/卖出[^，,。；;：:\d]{1,8}然后(?=买入)/g, "")
    .replace(GLOSS_RE, "");
  const kept = dropInternalParens(text)
    .split(/(?<=[；;\r\n|])/)
    .filter((part) => !INTERNAL_AUDIT_ONLY_RE.test(part))
    .join("");
  return dropClauses(kept);
}

/** Spoken text may legitimately say 现价/收盘价/最低价, so only provenance words disqualify a segment. */
const INTERNAL_AUDIT_ONLY_RE =
  /(截图|画面|快照|抓取|Yahoo|推算|核算|按\s*Kai|不跟踪|未写|不记|Chat\s*History|条记录|转写|未核实|复核|不写入)/i;

const noteCache = new Map<string, CleanNote>();

export function cleanDisplayNote(raw: string): CleanNote {
  const original = (raw || "").trim();
  if (!original) return { summary: "", full: "", hasRaw: false };
  const key = original;
  const hit = noteCache.get(key);
  if (hit) return hit;
  const full = cleanSpoken(original);
  const result = finishNote(original, full);
  noteCache.set(key, result);
  return result;
}

/** Dated add plans written on the blogger's own chart, e.g. "26年10月20计划320-360再加4%". */
export function holdingPlans(note: string): string[] {
  const found = (note || "").match(/\d{2}年\d{1,2}月\d{1,2}日?\s*计划[^；;」|]*/g) ?? [];
  return [...new Set(found.map((line) => dropClauses(line.trim())).filter(Boolean))].map((line) =>
    line.replace(/^\d{2}年(\d{1,2})月(\d{1,2})日?\s*/, "$1/$2 "),
  );
}

/** The blogger's own words when they sit in the note instead of the quote column. */
export function holdingQuote(said: string, note: string): string {
  if (said.trim()) return said;
  return (note || "").match(/口播[^「]{0,30}「([^」]+)」/)?.[1] ?? "";
}

/** Holding change line: keep the buy, drop half-sold remarks and snapshot counts. */
export function cleanChangeText(raw: string): string {
  return raw
    .replace(/\s*共\d+次快照/g, "")
    .replace(/（[^（）]*）|\([^()]*\)/g, (m) =>
      SELL_WORD_RE.test(m) || BANNED_WORD_RE.test(m) || /卖/.test(m.replace(/卖\s*put/gi, "")) ? "" : m,
    )
    .replace(/，进入前\d+/g, "")
    .trim();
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
  const changeText = cleanChangeText(holding.change);
  if (changeText && !isNonBuyText(changeText) && !BANNED_WORD_RE.test(changeText)) {
    const datePart = holding.changeDate ? ` · ${shortDate(holding.changeDate)}` : "";
    return { text: `${changeText}${datePart}`, active: !changeText.includes("无变化"), date: holding.changeDate || holding.date };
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
      text: `无变化（${first}–${last}）`,
      active: false,
      date: "",
    };
  }
  if (snaps.length === 1) {
    return {
      text: `首次记录 · ${shortDate(snaps[0].date)}`,
      active: false,
      date: "",
    };
  }
  return { text: `截至 ${shortDate(holding.date)}`, active: false, date: "" };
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
  return isFreshDate(quote.date, todayKey);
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

// ---- Missing dates -----------------------------------------------------------
function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
}

/**
 * GViz drops some text-typed dates. Recover them from the export copy of the same tab,
 * matching rows by content (every column except the date). A row is only filled when every
 * export row with the same content agrees on one date and no dated GViz row shares that content.
 * Anything ambiguous is left empty and shown under 「日期待补」.
 */
export function fillMissingDates(primaryCsv: string, exportCsv: string): string {
  if (!primaryCsv || !exportCsv) return primaryCsv;
  try {
    const rows = parseCsv(primaryCsv);
    const headerIndex = rows.findIndex((row) => row.some((cell) => cell.trim() === "Ticker"));
    if (headerIndex < 0) return primaryCsv;
    const header = rows[headerIndex].map((cell) => cell.trim());
    const dateAt = header.indexOf("Date");
    if (dateAt < 0) return primaryCsv;
    const key = (row: string[]) =>
      header.map((_, i) => (i === dateAt ? "" : (row[i] ?? "").trim())).join("\u0001");

    const exported = parseCsv(exportCsv);
    const exportHeaderIndex = exported.findIndex((row) => row.some((cell) => cell.trim() === "Ticker"));
    if (exportHeaderIndex < 0) return primaryCsv;
    const exportHeader = exported[exportHeaderIndex].map((cell) => cell.trim());
    if (exportHeader.indexOf("Date") !== dateAt || exportHeader[0] !== header[0]) return primaryCsv;
    const candidates = new Map<string, Set<string>>();
    for (const row of exported.slice(exportHeaderIndex + 1)) {
      const date = (row[dateAt] ?? "").trim();
      if (!dateKey(date)) continue;
      const k = key(row);
      const set = candidates.get(k) ?? new Set<string>();
      set.add(date);
      candidates.set(k, set);
    }
    const datedPrimary = new Set<string>();
    for (const row of rows.slice(headerIndex + 1)) {
      if ((row[dateAt] ?? "").trim()) datedPrimary.add(key(row));
    }
    let changed = false;
    const out = rows.map((row, index) => {
      if (index <= headerIndex || (row[dateAt] ?? "").trim()) return row;
      const k = key(row);
      const set = candidates.get(k);
      if (!set || set.size !== 1 || datedPrimary.has(k)) return row;
      const next = row.slice();
      while (next.length <= dateAt) next.push("");
      next[dateAt] = [...set][0];
      changed = true;
      return next;
    });
    if (!changed) return primaryCsv;
    return out.map((row) => row.map(csvCell).join(",")).join("\n");
  } catch {
    return primaryCsv;
  }
}



// ---- Key levels from 「目标价/止损」 (#11) ---------------------------------------
export type KeyLevel = { label: string; value: string; broken?: boolean };
export type KeyLevels = { levels: KeyLevel[]; wording: string[] };

const N = String.raw`\d+(?:\.\d+)?`;
const RANGE = String.raw`(${N})(?:\s*[–\-~]\s*(${N}))?`;
/** Not followed by a unit that makes the number something other than a price. */
const NOT_UNIT = String.raw`(?![\d.])(?!\s*(?:%|％|股|倍|年|月|日|号|MA|EMA|周|天|万|亿|点|美元?亿))`;

function price(ticker: string, a: string, b?: string | null, approx?: boolean, suffix?: string | null): string {
  const cur = currencySymbol(ticker);
  let body = b ? `${cur}${a}–${cur}${b}` : `${cur}${a}`;
  if (approx) body = `约 ${body}`;
  if (suffix) body = `${body} ${suffix}`;
  return body;
}

const LEVEL_INTERNAL_RE = /转写|疑误听|误听|截图|画面|网盘|https?:|字幕|Kai|可能\d|拆股前/i;

function stripNoise(text: string): string {
  return text
    .replace(/[（(][^（）()]*?(?:转写|疑误听|误听)[^（）()]*?[)）]/g, "")
    .replace(/[（(]\s*[)）]/g, "")
    .trim();
}

function clauses(text: string): string[] {
  return text
    .split(/[；;。\n]|\/(?=\s*(?:止损|目标|支撑|压力|第二|未给|无))|[，,](?=\s*(?:止损|目标(?!仓位)|支撑|反弹目标))|(?<=[止损目标支撑]\s?\d[\d.]*)[，,](?=\s*目标)/)
    .map((c) => c.trim())
    .filter(Boolean);
}

/** Price-like numbers in a clause: not dates, MA periods, %, share counts, PE, costs. */
function priceNumbers(clause: string): number[] {
  const out: number[] = [];
  // "155/148" lists prices; "11/5" or "12/18" are dates
  const dateSlash = (a: string, b: string) =>
    !a.includes(".") && !b.includes(".") && Number(a) >= 1 && Number(a) <= 12 && Number(b) >= 1 && Number(b) <= 31;
  const re = new RegExp(`(?<![\d.])(${N})${NOT_UNIT}`, "g");
  for (const m of clause.matchAll(re)) {
    const before = clause.slice(Math.max(0, m.index! - 8), m.index!);
    const after = clause.slice(m.index! + m[1].length);
    const next = after.match(/^\/(\d+(?:\.\d+)?)/);
    const prev = before.match(/(\d+(?:\.\d+)?)\/$/);
    if (next && dateSlash(m[1], next[1])) continue;
    if (prev && dateSlash(prev[1], m[1])) continue;
    if (/(成本|均价|发行价|PE|目标仓位)[^，,；;]{0,4}$/i.test(before)) continue;
    if (/^\s*(?:年|月)/.test(clause.slice(m.index! + m[1].length))) continue;
    out.push(Number(m[1]));
  }
  return out;
}

/** Clauses that are about positions, costs, other instruments or say no level was given. */
const SKIP_RE =
  /(未给|无止损|无目标|未报|不完整|目标仓位|\d\s*股|成本|均价|发行价|持有\d|(?<!加仓)(?<!加)仓位|\bPE\b|市盈|期权|put|call|权利金|行权|拆股|合并价|失效点|减仓窗口|估值|收益率?|盈利|现金|画面|前\d+大|主账户|OTHER|未填作|填作加仓价)/i;

const STOP_WORD = "止损|停止做多";
const LEVEL_WORD_RE = /止损|目标|支撑|压力|阻力|卖|减仓|买|区间|震荡|箱体|以下|以上|附近|看\d/;

/** A price or price range, optionally followed by more prices separated by "/" (「399/400」, 「430/475-495」). */
const SLASH_MORE = String.raw`((?:\s*\/\s*${N}(?:\s*[–\-~]\s*${N})?${NOT_UNIT})*)`;

function slashParts(ticker: string, tail: string | undefined): string {
  if (!tail) return "";
  const out: string[] = [];
  const re = new RegExp(`\\/\\s*(${N})(?:\\s*[–\\-~]\\s*(${N}))?`, "g");
  for (const m of tail.matchAll(re)) out.push(price(ticker, m[1], m[2]));
  return out.length ? ` / ${out.join(" / ")}` : "";
}

export function parseKeyLevels(raw: string | undefined, ticker: string, spot?: number | null): KeyLevels {
  const levels: KeyLevel[] = [];
  const wording: string[] = [];
  if (!raw || !raw.trim()) return { levels, wording };
  // Numbers far away from this stock's price belong to another instrument (e.g. QQQ levels on SOXL)
  const foreign = (nums: number[]) =>
    Boolean(spot && spot > 0 && nums.length && nums.every((n) => n > spot * 4 || n < spot / 4));
  const seen = new Set<string>();
  const add = (label: string, value: string, broken = false) => {
    const key = `${label}|${value}`;
    if (seen.has(key)) return;
    seen.add(key);
    levels.push(broken ? { label, value, broken } : { label, value });
  };

  for (const clause of clauses(stripNoise(raw))) {
    let matched = false;
    // End of the last labelled level matched in this clause; text after it may hold more levels
    let matchedEnd = 0;
    const mark = (m: RegExpMatchArray) => {
      matched = true;
      matchedEnd = Math.max(matchedEnd, (m.index ?? 0) + m[0].length);
    };
    const negated = /未给|无止损|未报|不完整|没有/.test(clause);

    if (!negated) {
      const stopRes = [
        new RegExp(
          `止损(?:位)?(?:\\/[^：:，,；;\\d]{1,4})?\\s*[：:]?\\s*(?:任何一天)?\\s*(?:收盘)?\\s*(?:有效)?\\s*(?:破|跌破|跌穿|击穿)?\\s*(?:了)?\\s*(?:阳线)?\\s*(约)?\\s*${RANGE}${NOT_UNIT}${SLASH_MORE}`,
        ),
        new RegExp(`(?:破|跌破|跌穿|击穿)\\s*(?:了)?\\s*(约)?\\s*${RANGE}${NOT_UNIT}${SLASH_MORE}\\s*(?:就)?\\s*(?:${STOP_WORD})`),
      ];
      for (const re of stopRes) {
        const m = clause.match(re);
        if (m) {
          add("止损", price(ticker, m[2], m[3], Boolean(m[1])) + slashParts(ticker, m[4]));
          mark(m);
          break;
        }
      }
    }

    const tgt = clause.match(
      new RegExp(`(?:反弹)?目标(?!仓位)\\s*[：:]?\\s*(?:上看|先看|反弹)?\\s*(约)?\\s*${RANGE}${NOT_UNIT}${SLASH_MORE}\\s*(以上|以下)?`),
    );
    if (tgt && !/未给目标|无目标/.test(clause.slice(Math.max(0, tgt.index! - 3), tgt.index! + 2))) {
      add("目标", price(ticker, tgt[2], tgt[3], Boolean(tgt[1]), tgt[5]) + slashParts(ticker, tgt[4]));
      mark(tgt);
    }

    const broken = clause.match(new RegExp(`跌破\\s*(约)?\\s*${RANGE}${NOT_UNIT}${SLASH_MORE}\\s*(?:的)?\\s*(?:强)?支撑`));
    if (broken) {
      add("支撑", price(ticker, broken[2], broken[3], Boolean(broken[1])) + slashParts(ticker, broken[4]), true);
      mark(broken);
    } else {
      const sup =
        clause.match(new RegExp(`支撑(?:位)?\\s*[：:]?\\s*(?:区间)?\\s*(约)?\\s*${RANGE}${NOT_UNIT}${SLASH_MORE}`)) ??
        null;
      const supBefore = clause.match(new RegExp(`${RANGE}${NOT_UNIT}${SLASH_MORE}\\s*(?:附近)?\\s*(?:为|有)\\s*(?:强)?支撑`));
      if (sup && !/支撑位分批|各个支撑位/.test(clause)) {
        add("支撑", price(ticker, sup[2], sup[3], Boolean(sup[1])) + slashParts(ticker, sup[4]));
        mark(sup);
      } else if (supBefore) {
        add("支撑", price(ticker, supBefore[1], supBefore[2]) + slashParts(ticker, supBefore[3]));
        mark(supBefore);
      }
    }

    // Resistance: 「压力171」, 「173–186为压力」
    const res =
      clause.match(new RegExp(`(?:压力|阻力)(?:位|区)?\\s*[：:]?\\s*(?:初步|强)?\\s*(约)?\\s*${RANGE}${NOT_UNIT}${SLASH_MORE}`)) ?? null;
    const resBefore = clause.match(new RegExp(`${RANGE}${NOT_UNIT}${SLASH_MORE}\\s*(?:附近)?\\s*(?:为|是)\\s*(?:强)?(?:压力|阻力)`));
    const resNums: number[] = [];
    if (res && priceNumbers(res[0]).length) {
      add("压力", price(ticker, res[2], res[3], Boolean(res[1])) + slashParts(ticker, res[4]));
      resNums.push(...priceNumbers(res[0]));
      mark(res);
      // More resistance levels listed after the first: 「压力35–37(初步)、40–47(强)」, 「上方压力273–287、295–313」
      const tail = clause.slice((res.index ?? 0) + res[0].length);
      const more = new RegExp(`^\s*(?:[（(][^）)]*[)）])?\s*[、，,]\s*(?:强|初步)?\s*(?:压力|阻力)?(?:位|区)?\s*${RANGE}${NOT_UNIT}`);
      let rest = tail;
      let mm: RegExpMatchArray | null;
      while ((mm = rest.match(more))) {
        add("压力", price(ticker, mm[1], mm[2]));
        resNums.push(...[mm[1], mm[2]].filter(Boolean).map(Number));
        rest = rest.slice(mm[0].length);
      }
    } else if (resBefore) {
      add("压力", price(ticker, resBefore[1], resBefore[2]) + slashParts(ticker, resBefore[3]));
      mark(resBefore);
    }

    if (matched) {
      // Follow-up levels later in the same clause: 「初步目标60，再看65–67」, 「站稳可反弹至828」, 「下周有望冲430–450」
      const rest = clause.slice(matchedEnd);
      const follow = new RegExp(
        `(再看|再冲|反弹至|反弹到|有望冲|冲击|上看|上冲|涨到)\\s*(约)?\\s*${RANGE}${NOT_UNIT}${SLASH_MORE}`,
        "g",
      );
      for (const m of rest.matchAll(follow)) {
        const nums = [m[3], m[4]].filter(Boolean).map(Number);
        if (foreign(nums)) continue;
        // 「冲击660概率不大」 is a likelihood remark, not a level
        const after = rest.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 8);
        if (/^[^，,；;]{0,4}概率\s*(?:很)?(?:小|不大|低)/.test(after)) continue;
        const value = price(ticker, m[3], m[4], Boolean(m[2])) + slashParts(ticker, m[5]);
        if (m[1] === "再看") add("目标", value);
        else wording.push(`${m[1]}${m[2] ?? ""}${m[3]}${m[4] ? `–${m[4]}` : ""}`);
      }
      // Other price remarks in a matched clause (「缺口85」, 「强压力590–600」) stay as wording
      for (const piece of clause.split(/[，,、]/).map((x) => x.trim()).filter(Boolean)) {
        const pn = priceNumbers(piece);
        if (!pn.length || foreign(pn)) continue;
        if (SKIP_RE.test(piece) || LEVEL_INTERNAL_RE.test(piece)) continue;
        if (/(QQQ|SPY|标普|纳指|大盘)/.test(piece)) continue;
        if (recordsExecutedSale(piece)) continue;
        if (/概率\s*(?:很)?(?:小|不大|低)/.test(piece)) continue;
        const known = new Set<number>([
          ...levels.flatMap((l) => (l.value.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)),
          ...wording.flatMap((w) => (w.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)),
        ]);
        if (pn.every((n) => known.has(n))) continue;
        // The piece that produced a labelled level: don't repeat that level as wording
        if (/(止损|目标(?!仓位)|支撑|压力|阻力)/.test(piece) && pn.some((n) => known.has(n))) continue;
        if (/^(?:止损|目标|支撑)/.test(piece) && pn.every((n) => known.has(n))) continue;
        wording.push(piece.replace(/[，,]$/, ""));
      }
      continue;
    }

    if (SKIP_RE.test(clause) || LEVEL_INTERNAL_RE.test(clause)) continue;
    const nums = priceNumbers(clause);
    if (!nums.length) continue;
    if (foreign(nums)) continue;
    if (/(QQQ|SPY|标普|纳指|大盘)/.test(clause)) continue;
    if (recordsExecutedSale(clause)) continue;
    // Commentary, not a level: a current-price remark, a chart pattern being confirmed,
    // or a remark about how unlikely a move is (unless it also names a level or a plan)
    if (/^现(?:价)?\s*约?\s*\d/.test(clause)) continue;
    if (/双顶|双底|头肩/.test(clause) && !LEVEL_WORD_RE.test(clause)) continue;
    if (/概率/.test(clause) && !LEVEL_WORD_RE.test(clause)) {
      // Keep a stated rebound destination (「超预期可回170–180」); drop likelihood remarks
      // such as 「再冲前高430概率很小」, which are not a level.
      const dest = clause.match(/可回\s*\d[^，,；;]*/);
      if (!dest || /概率\s*(?:很)?(?:小|不大|低)/.test(clause)) continue;
      wording.push(dest[0].trim());
      continue;
    }
    wording.push(clause.replace(/[，,]$/, ""));
  }
  return { levels: levels.filter((l) => !foreign((l.value.match(/\d+(?:\.\d+)?/g) ?? []).map(Number))), wording };
}

const numRe = (n: string) => new RegExp(`(?<![\\d.])${n.replace(".", "\\.")}(?![\\d])`);

/**
 * Drop levels the shown reason already states clearly: the kind word (止损 / 目标 / 支撑,
 * or 跌破 for a broken support) and the same number(s) in one sentence.
 */
export function dropLevelsInReason(parsed: KeyLevels, reason: string): KeyLevels {
  const text = (reason || "").replace(/\s+/g, "");
  const sentences = text.split(/[；;。！!？?]/);
  const stated = (word: string, nums: string[]) =>
    sentences.some((sen) => sen.includes(word) && nums.every((n) => numRe(n).test(sen)));
  const levels = parsed.levels.filter((lv) => {
    const nums = lv.value.match(/\d+(?:\.\d+)?/g) ?? [];
    if (!nums.length) return true;
    return !stated(lv.broken ? "跌破" : lv.label, nums);
  });
  const norm = (x: string) => x.replace(/\s+/g, "").replace(/[–—~]/g, "-");
  const wording = parsed.wording.filter((w) => {
    if (norm(text).includes(norm(w))) return false;
    // Every price in the source clause is already written in the reason: don't repeat it
    const nums = (w.match(/(?<![\d.\/])\d+(?:\.\d+)?(?![\d])/g) ?? []).filter(
      (n) => !/^\d{1,2}$/.test(n) || !new RegExp(`${n}\s*(?:年|月|日|号|MA|EMA|周)`).test(w),
    );
    if (nums.length && nums.every((n) => numRe(n).test(text))) return false;
    return true;
  });
  return { levels, wording };
}

/**
 * A sale or reduction that already happened (已卖出, 已减仓, 清仓了…). Price plans such as
 * 「400 以上就卖」 are kept, and negated sells (不卖, 没卖, 不打算清仓) are not sales.
 */
const EXECUTED_SALE_RE =
  /(?:已|已经|此前已|之前已|上周|昨天|昨日|今日|今天)(?:经)?(?:全部|部分|分批)?(?:卖出|卖掉|卖了|减仓|减持|清仓|平仓)|(?:卖出|卖掉|卖|减仓|减持|清仓|平仓|减)了|卖了\s*\d|(?:sold|trimmed)\b/i;

function recordsExecutedSale(clause: string): boolean {
  const text = withoutNegatedSell(clause).replace(/(?:不|没|未|无)(?:打算|会|再)?(?:卖|减仓|清仓|平仓)/g, "");
  return EXECUTED_SALE_RE.test(text);
}

/**
 * Common Chinese / English names for US tickers, so a search by company name finds every row of
 * that ticker even when the sheet row itself only carries another spelling.
 * Leveraged ETFs are deliberately not mapped to the underlying company's name.
 */
const TICKER_ALIASES: Record<string, string[]> = {
  AAPL: ["苹果", "Apple"],
  MSFT: ["微软", "Microsoft"],
  GOOGL: ["谷歌", "Google", "Alphabet"],
  GOOG: ["谷歌", "Google", "Alphabet"],
  AMZN: ["亚马逊", "Amazon"],
  META: [],
  NVDA: ["英伟达", "辉达", "Nvidia"],
  TSLA: ["特斯拉", "Tesla"],
  AVGO: ["博通", "Broadcom"],
  MU: ["美光", "美光科技", "Micron"],
  NFLX: ["奈飞", "网飞", "Netflix"],
  ORCL: ["甲骨文", "Oracle"],
  TSM: ["台积电", "TSMC", "Taiwan Semiconductor"],
  AMD: ["超威", "超微", "美国超微", "AMD"],
  INTC: ["英特尔", "Intel"],
  QCOM: ["高通", "Qualcomm"],
  COST: ["好市多", "开市客", "Costco"],
  ADBE: ["奥多比", "Adobe"],
  CRM: ["赛富时", "Salesforce"],
  PLTR: ["帕兰提尔", "Palantir"],
  ARM: ["Arm"],
  ASML: ["阿斯麦", "ASML"],
  AMAT: ["应用材料", "Applied Materials"],
  LRCX: ["泛林", "拉姆研究", "Lam Research"],
  KLAC: ["科磊", "KLA"],
  MRVL: ["迈威尔", "Marvell"],
  TXN: ["德州仪器", "Texas Instruments"],
  IBM: ["国际商业机器", "IBM"],
  CSCO: ["思科", "Cisco"],
  DELL: ["戴尔", "Dell"],
  SMCI: ["超微电脑", "Supermicro"],
  COIN: ["Coinbase"],
  MSTR: ["微策略", "Strategy", "MicroStrategy"],
  HOOD: ["罗宾汉", "Robinhood"],
  PYPL: ["贝宝", "PayPal"],
  V: ["维萨", "Visa"],
  MA: ["万事达", "Mastercard"],
  JPM: ["摩根大通", "JPMorgan"],
  GS: ["高盛", "Goldman Sachs"],
  BAC: ["美国银行", "Bank of America"],
  WMT: ["沃尔玛", "Walmart"],
  KO: ["可口可乐", "Coca-Cola"],
  PEP: ["百事", "Pepsi"],
  MCD: ["麦当劳", "McDonald's"],
  SBUX: ["星巴克", "Starbucks"],
  NKE: ["耐克", "Nike"],
  DIS: ["迪士尼", "Disney"],
  LLY: ["礼来", "Eli Lilly"],
  PFE: ["辉瑞", "Pfizer"],
  MRNA: ["莫德纳", "Moderna"],
  UNH: ["联合健康", "UnitedHealth"],
  JNJ: ["强生", "Johnson & Johnson"],
  BABA: ["阿里巴巴", "Alibaba"],
  PDD: ["拼多多", "PDD"],
  JD: ["京东"],
  BIDU: ["百度", "Baidu"],
  NIO: ["蔚来", "NIO"],
  BRK: ["伯克希尔", "Berkshire"],
  "BRK.B": ["伯克希尔", "Berkshire"],
  "BRK.A": ["伯克希尔", "Berkshire"],
  UBER: ["优步", "Uber"],
  ABNB: ["爱彼迎", "Airbnb"],
  SHOP: ["Shopify"],
  SNOW: ["Snowflake"],
  CRWD: ["CrowdStrike"],
  PANW: ["Palo Alto Networks"],
  NOW: ["ServiceNow"],
  ISRG: ["直觉外科", "Intuitive Surgical"],
  APP: ["AppLovin"],
  RKLB: ["火箭实验室", "Rocket Lab"],
  ASTS: ["AST SpaceMobile"],
  DIA: ["道指", "道琼斯"],
  ETHA: ["以太坊"],
  GE: ["通用电气"],
  AAOI: ["应用光电"],
  SPCX: ["SpaceX", "太空探索"],
  CRWV: ["CoreWeave"],
  CRCL: ["Circle"],
  NBIS: ["Nebius"],
  SOFI: ["SoFi"],
  IONQ: ["IonQ"],
  SNDK: ["闪迪", "Sandisk"],
  WDC: ["西部数据", "Western Digital"],
  SKHY: ["SK海力士", "SK Hynix"],
  CEG: ["Constellation Energy"],
  VST: ["Vistra"],
  OKLO: ["Oklo"],
  BA: ["波音", "Boeing"],
  XOM: ["埃克森美孚", "Exxon"],
  CVX: ["雪佛龙", "Chevron"],
  QQQ: ["纳指", "纳斯达克100", "Invesco QQQ"],
  SPY: ["标普500", "标普", "S&P 500"],
  VOO: ["标普500", "S&P 500"],
  IWM: ["罗素2000", "Russell 2000"],
  SMH: ["半导体ETF", "VanEck Semiconductor"],
  TLT: ["美国长期国债", "Treasury"],
};

const normTicker = (t: string) => t.trim().toUpperCase();

/** Normalize search text: case, full-width characters and whitespace. */
export function normalizeSearch(text: string): string {
  return (text || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, "");
}

/**
 * Names known for each ticker: the alias table plus every name the sheets themselves use for
 * that ticker (recommendation rows and holdings), shared across all rows of the ticker.
 */
export function buildTickerNames(
  quotes: { ticker: string; name: string }[],
  holdingsBook: Record<string, { ticker: string; name: string }[]> = {},
): Map<string, string[]> {
  const map = new Map<string, Set<string>>();
  const add = (ticker: string, name: string) => {
    const key = normTicker(ticker);
    if (!key) return;
    const set = map.get(key) ?? new Set<string>();
    const n = (name || "").trim();
    if (n && normTicker(n) !== key) set.add(n);
    map.set(key, set);
  };
  for (const [t, names] of Object.entries(TICKER_ALIASES)) for (const n of names) add(t, n);
  for (const q of quotes) add(q.ticker, q.name);
  for (const list of Object.values(holdingsBook)) for (const h of list) add(h.ticker, h.name);
  return new Map([...map].map(([k, v]) => [k, [...v]]));
}

export function tickerSearchNames(names: Map<string, string[]>, ticker: string): string[] {
  return names.get(normTicker(ticker)) ?? [];
}
