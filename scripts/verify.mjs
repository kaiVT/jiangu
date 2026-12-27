// Deterministic mobile regression checks. Every bug fix must add an assertion here.
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "/jiangu/";
const EVIDENCE = path.join(ROOT, "verify-evidence");
const FIXED_NOW = new Date("2026-12-27T17:00:00Z");
const results = [];
const errors = [];
const unexpected = [];
const requests = [];
let server;
let browser;
let page;
let context;

async function loadPlaywright() {
  const home = os.homedir();
  const cache = path.join(home, ".local", "share", "app-verify");
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    path.join(ROOT, "package.json"),
    path.join(cache, "package.json"),
    "/workspace/verify-tools/package.json",
    path.join(home, ".local/lib/python3.13/site-packages/playwright/driver/package/package.json"),
  ].filter(Boolean);
  for (const base of ["/usr/local/lib/pnpm/5/.pnpm", "/var/tmp/sand-playwright-runtime"]) {
    try {
      for (const entry of fs.readdirSync(base).sort()) {
        candidates.push(path.join(base, entry, "node_modules", "package.json"));
      }
    } catch {}
  }
  for (const candidate of candidates) {
    for (const name of ["playwright-core", "playwright"]) {
      try {
        const req = createRequire(candidate);
        if (candidate.endsWith("/package.json") && fs.existsSync(candidate)) {
          const pkg = JSON.parse(fs.readFileSync(candidate, "utf8"));
          if (pkg.name === name) return req(path.dirname(candidate));
        }
        return req(req.resolve(name));
      } catch {}
    }
  }
  console.log("Installing reusable Playwright (using system Chrome)...");
  fs.mkdirSync(cache, { recursive: true });
  const install = spawnSync("npm", ["install", "--prefix", cache, "--no-audit", "--no-fund", "--save-exact", "playwright-core@1.59.1"], {
    encoding: "utf8",
    env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1" },
  });
  if (install.status !== 0) throw new Error("Could not install Playwright: " + (install.stderr || install.error || ""));
  return createRequire(path.join(cache, "package.json"))("playwright-core");
}

async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, status: "PASS", detail: detail == null ? "" : String(detail) });
    return true;
  } catch (e) {
    results.push({ name, status: "FAIL", detail: String(e?.message || e).replace(/\s+/g, " ").slice(0, 600) });
    return false;
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

async function startServer() {
  const dist = path.join(ROOT, "dist");
  server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      if (!url.pathname.startsWith(BASE)) {
        res.writeHead(404).end("Not found");
        return;
      }
      let file = path.resolve(dist, "." + path.sep + decodeURIComponent(url.pathname.slice(BASE.length)));
      if (file !== dist && !file.startsWith(dist + path.sep)) {
        res.writeHead(403).end("Forbidden");
        return;
      }
      let stat = await fsp.stat(file).catch(() => null);
      if (stat?.isDirectory()) {
        file = path.join(file, "index.html");
        stat = await fsp.stat(file).catch(() => null);
      }
      if (!stat?.isFile() && !path.extname(file) && fs.existsSync(file + ".html")) {
        file += ".html";
        stat = await fsp.stat(file);
      }
      if (!stat?.isFile()) {
        res.writeHead(404).end("Not found");
        return;
      }
      const body = await fsp.readFile(file);
      res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
      res.end(body);
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return "http://127.0.0.1:" + server.address().port;
}

async function settle(ms = 120) {
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  if (ms) await page.waitForTimeout(ms);
}

async function shot(name) {
  await settle();
  const file = path.join(EVIDENCE, name);
  await page.screenshot({ path: file, animations: "disabled" });
  assert(fs.statSync(file).size > 0, name + " is empty");
}

async function layout() {
  const m = await page.evaluate(() => ({
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    clientWidth: document.documentElement.clientWidth,
    width: innerWidth,
    height: innerHeight,
    dpr: devicePixelRatio,
  }));
  assert.equal(m.width, 390);
  assert.equal(m.height, 844);
  assert.equal(m.dpr, 2);
  assert(m.scrollWidth <= m.clientWidth, "Horizontal overflow: " + JSON.stringify(m));
  return m;
}

let origin;
let chromium;
async function openPage({ theme = "light", lang = "zh", storage = {}, route = "", hold = null } = {}) {
  if (context) await context.close();
  context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: lang === "zh" ? "zh-CN" : "en-US",
    timezoneId: "America/New_York",
    colorScheme: theme === "dark" ? "dark" : "light",
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await context.addInitScript((values) => {
    for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v);
  }, storage);
  page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(FIXED_NOW);
  page.on("console", msg => {
    if (msg.type() === "error") errors.push("console: " + msg.text());
  });
  page.on("pageerror", err => errors.push("pageerror: " + err.message));
  page.on("request", req => requests.push(req.url()));
  await context.route("**/*", async (r) => {
    const url = r.request().url();
    try {
      if (url.startsWith(origin + "/")) return await r.continue();
      if (hold) await hold(url);
      const mocked = mock(url);
      if (mocked !== undefined) {
        return await r.fulfill({
          status: 200,
          contentType: typeof mocked === "string" ? "text/csv; charset=utf-8" : "application/json",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: typeof mocked === "string" ? mocked : JSON.stringify(mocked),
        });
      }
      unexpected.push(url);
      await r.abort("blockedbyclient");
    } catch (e) {
      if (!/closed|canceled|cancelled|already handled/i.test(String(e))) errors.push("routing: " + String(e));
    }
  });
  await page.goto(origin + BASE + route, { waitUntil: hold ? "domcontentloaded" : "networkidle" });
}

async function run(testFn, screenshots) {
  const started = Date.now();
  let cleaning = false;
  const cleanup = async () => {
    if (cleaning) return;
    cleaning = true;
    try { if (browser) await browser.close(); } catch {}
    if (server) {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
  };
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, async () => {
      await cleanup();
      process.exit(1);
    });
  }
  try {
    fs.mkdirSync(EVIDENCE, { recursive: true });
    for (const name of screenshots) fs.rmSync(path.join(EVIDENCE, name), { force: true });
    const built = await check("Production build", async () => {
      // Preserve tracked TypeScript build metadata so verification leaves the checkout clean.
      const cacheFile = path.join(ROOT, "tsconfig.tsbuildinfo");
      const previousCache = fs.existsSync(cacheFile) ? fs.readFileSync(cacheFile) : null;
      let b;
      try {
        b = spawnSync("npm", ["run", "build"], { cwd: ROOT, encoding: "utf8" });
      } finally {
        if (previousCache) fs.writeFileSync(cacheFile, previousCache);
        else fs.rmSync(cacheFile, { force: true });
      }
      if (b.status !== 0) {
        console.error(b.stdout || "", b.stderr || "");
        throw new Error("npm run build failed");
      }
    });
    if (built) {
      const ready = await check("Local server and Chrome", async () => {
        origin = await startServer();
        ({ chromium } = await loadPlaywright());
        const executablePath = fs.existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined;
        browser = await chromium.launch({ executablePath, headless: true });
      });
      if (ready) {
        try {
          await testFn();
        } catch (e) {
          results.push({ name: "Test execution", status: "FAIL", detail: String(e?.stack || e).slice(0, 1200) });
        }
      }
      await check("No console or uncaught page errors", async () => {
        assert.equal(errors.length, 0, errors.join(" | "));
      });
      await check("No unexpected network requests", async () => {
        assert.equal(unexpected.length, 0, [...new Set(unexpected)].join(" | "));
      });
      await check("Evidence screenshots", async () => {
        for (const name of screenshots) {
          const file = path.join(EVIDENCE, name);
          assert(fs.existsSync(file) && fs.statSync(file).size > 0, "Missing screenshot: " + name);
          const png = fs.readFileSync(file);
          assert.equal(png.readUInt32BE(16), 780, name + " width");
          assert.equal(png.readUInt32BE(20), 1688, name + " height");
        }
        return screenshots.length + " screenshots in verify-evidence/";
      });
    }
  } catch (e) {
    results.push({ name: "Runner", status: "FAIL", detail: String(e?.stack || e) });
  } finally {
    await cleanup();
  }
  console.log("#  | Status | Check | Details");
  console.log("---+--------+-------+--------");
  results.forEach((r, i) => console.log(String(i + 1).padEnd(2) + " | " + r.status.padEnd(6) + " | " + r.name + (r.detail ? " | " + r.detail : "")));
  const passed = results.filter(r => r.status === "PASS").length;
  const failed = results.filter(r => r.status === "FAIL").length;
  console.log(BASE + ": " + passed + " PASS, " + failed + " FAIL (" + ((Date.now() - started) / 1000).toFixed(1) + "s)");
  fs.writeFileSync(path.join(EVIDENCE, "results.json"), JSON.stringify({ results, passed, failed }, null, 2) + "\n");
  process.exitCode = failed ? 1 : 0;
}

const SHEET = "1y2q5dPzHQpUh6IyjdvDbg_NEjeRiATvg6bQ6gLBIoTU";
const DISCORD = "1j34zVwrXqcbnO37O3gAOPSV_GKHKnaQ2w6k3Hq-C-nY";
const HEADER = ["Ticker","Stock","Signal","Buy Price","Add Price","Current Price","Date","博主","方向","目标价/止损"];
const fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "verify-fixtures.json"), "utf8"));

// Put add-only examples at the top so the home evidence screenshots show their labels.
for (const f of fixtures) {
  if (f[7] === "老李玩钱" && !f[3] && f[4]) f[6] = "2026-12-24";
}

function row(ticker, stock, author, buy = "100", levels = "", direction = "做多(买入)", date = "2026-12-24") {
  return [ticker, stock, "buy", buy, "", "105", date, author, direction, levels];
}
for (let i = 0; i < 24; i++) {
  fixtures.push(row("MU", "Micron", i % 2 ? "宝哥" : "老李", String(100 + i), "", "做多(买入)", i < 12 ? "2026-12-24" : "2026-12-23"));
}
fixtures.push(
  row("META", "Meta", "老李"),
  row("SOXX", "Semiconductor ETF", "老李"),
  row("META", "Meta", "宝哥"),
  row("SOXX", "Semiconductor ETF", "宝哥"),
  row("QQQ", "Nasdaq ETF", "CM美股"),
  row("ZZCX", "Cancelled", "老李", "100", "", "做多(买入计划已取消)"),
  row("ZZSL", "Sold", "老李", "100", "", "卖出(清仓)"),
  row("AAPL", "Apple", "老李", "100", "目标120；止损90；支撑95"),
);

const csv = rows => rows.map(r => r.map(v => '"' + String(v ?? "").replaceAll('"', '""') + '"').join(",")).join("\n");
const bloggerCsv = csv([HEADER, ...fixtures]);

function mock(raw) {
  const url = new URL(raw);
  if (url.hostname === "docs.google.com" && url.pathname.includes(SHEET)) {
    const sheet = url.searchParams.get("sheet");
    if (!sheet) return bloggerCsv;
    if (sheet === "持仓-老李") {
      return csv([
        ["快照日期","Ticker","名称","持仓数量","平均成本","现价"],
        ["2026-12-24","META","Meta","10","100","105"],
        ["2026-12-24","SOXX","Semiconductor ETF","10","100","105"],
      ]);
    }
    return "";
  }
  return undefined;
}

async function open(tab = "老李", theme = "light") {
  await openPage({
    theme,
    storage: { jiangu_theme_v2: theme, jiangu_default_tab_v1: tab },
  });
  await page.locator("main .quote-row").first().waitFor();
}

async function rows() {
  return page.locator("main .quote-item").evaluateAll(items => items.map(item => ({
    id: item.getAttribute("data-quote-id"),
    ticker: item.querySelector(".quote-ticker > span")?.textContent.trim(),
    price: item.querySelector(".quote-subprice")?.textContent.trim() || "",
    text: item.querySelector(".quote-row")?.innerText || "",
  })));
}

function itemById(id) {
  return page.locator('[data-quote-id="' + id.replaceAll('"', '\\"') + '"]');
}

async function findRow(ticker, price) {
  const found = (await rows()).find(r => r.ticker === ticker && (!price || r.price.includes(price)));
  assert(found, "Missing row " + ticker + (price ? " " + price : ""));
  return itemById(found.id);
}

async function search(term) {
  if (!(await page.locator(".search-input").count())) {
    await page.getByRole("button", { name: "搜索", exact: true }).tap();
  }
  await page.locator(".search-input").fill(term);
  await settle(60);
  return rows();
}

async function assertNoDiscord() {
  const text = await page.locator("body").innerText();
  assert(!/discord/i.test(text), "Discord text is visible");
  assert(!text.includes("本月热门"), "本月热门 is visible");
  assert.equal(requests.filter(u => u.includes(DISCORD)).length, 0, "Discord sheet was requested");
}

async function assertNoBanned() {
  const all = await rows();
  const bad = all.filter(r => /(^|[·/\s,，、()（）])(META|SOXX)($|[·/\s,，、()（）])/i.test(r.ticker || ""));
  assert.deepEqual(bad, [], "Banned ticker rows rendered");
}

async function tests() {
  await open();

  await check("Discord removed from tabs, settings, and network", async () => {
    assert(requests.some(u => u.includes(SHEET)), "Recommendation sheet was not requested");
    await assertNoDiscord();
    await page.getByRole("button", { name: "设置", exact: true }).tap();
    await page.locator(".settings-sheet").waitFor();
    await assertNoDiscord();
    const options = await page.locator("#default-tab-select option").allTextContents();
    assert(!options.some(o => /discord|本月热门/i.test(o)));
    await page.getByRole("button", { name: "关闭设置", exact: true }).tap();
    await page.locator(".settings-sheet").waitFor({ state: "hidden" });
    await settle(450);
  });

  await check("META and SOXX never render across bloggers or search", async () => {
    const tabs = await page.locator(".tabs-row .tab-btn").allTextContents();
    assert(tabs.length >= 5, "Expected blogger tabs");
    for (const tab of ["老李","视野","宝哥","观察站","ML美股","CM美股"]) {
      await page.locator(".tabs-row .tab-btn").filter({ hasText: tab }).first().tap();
      await settle(60);
      assert((await rows()).length > 0, tab + " has no rows");
      await assertNoBanned();
      await assertNoDiscord();
    }
    for (const term of ["META","SOXX"]) {
      const found = await search(term);
      assert.equal(found.length, 0, term + " search returned rows");
    }
  });

  await open();
  await check("#6 add-only rows show 加仓", async () => {
    const all = await rows();
    for (const [ticker, price] of [["AVGO","340"],["COST","900"],["ORCL","135"],["NFLX","70"],["NFLX","60"]]) {
      const r = all.find(r => r.ticker === ticker && new RegExp("\\$" + price + "(?:\\.0+)?(?![\\d.])").test(r.price));
      assert(r, "Missing add-only row " + ticker + " $" + price + ": " + JSON.stringify(all.filter(x => x.ticker === ticker)));
      assert(r.price.startsWith("加仓"), ticker + ": " + r.price);
      assert(!r.text.includes("暂无买点"), ticker + " shows 暂无买点");
    }
    const normal = all.find(r => r.ticker === "AAPL");
    assert(normal?.price.startsWith("买点"), "Normal buy point label changed");
    return "AVGO, COST, ORCL, NFLX";
  });

  await check("#10 ML美股 restored buy rows; sold row hidden", async () => {
    await open("ML美股");
    const all = await rows();
    assert(all.some(r => r.ticker === "SPCX" && r.price.includes("138.43")), "SPCX buy row missing");
    assert(all.some(r => r.ticker === "RKLB" && /40/.test(r.price)), "RKLB buy row missing");
    assert(!all.some(r => r.ticker === "SPCX" && r.price.includes("139.11")), "Sold SPCX row is visible");
  });

  await check("#10 观察站 restored ASTS, AAOI, NVDA", async () => {
    await open("观察站");
    const all = await rows();
    for (const [ticker, price] of [["ASTS","55"],["AAOI","95"],["NVDA","150"]]) {
      assert(all.some(r => r.ticker === ticker && r.price.includes(price)), ticker + " missing");
    }
  });

  await check("#10 CM美股 SOXS and sold/cancelled rows stay hidden", async () => {
    await open("CM美股");
    const all = await rows();
    assert(all.some(r => r.ticker === "QQQ"), "CM美股 control row missing");
    assert(!all.some(r => r.ticker === "SOXS"), "SOXS is visible");
    assert.equal((await search("SOXS")).length, 0);
    for (const term of ["ZZCX","ZZSL"]) assert.equal((await search(term)).length, 0, term + " is visible");
  });

  const levelCases = [
    { tab:"老李", ticker:"AAPL", expected:[["目标","$120"],["止损","$90"],["支撑","$95"]] },
    { tab:"视野", ticker:"AMZN", expected:[["支撑","$224"]] },
    { tab:"视野", ticker:"TSM", expected:[["目标","$399","$400"]] },
    { tab:"宝哥", ticker:"AVGO", expected:[["目标","$430","$475","$495"]] },
    { tab:"宝哥", ticker:"MP", expected:[["止损","$32.5","$35.6"]] },
    { tab:"宝哥", ticker:"TSM", expected:[["目标","$370","$390"],["止损","$317"]] },
  ];
  for (const c of levelCases) {
    await check("#11 " + c.tab + " " + c.ticker + " key levels complete", async () => {
      await open(c.tab);
      const item = await findRow(c.ticker);
      await item.locator(".quote-row").tap();
      await item.locator(".detail-levels").waitFor();
      await settle();
      const levels = await item.locator(".level-chip").evaluateAll(chips => chips.map(chip => {
        const value = chip.querySelector(".level-v");
        const cr = chip.getBoundingClientRect();
        const vr = value.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(value);
        const rects = [...range.getClientRects()];
        return {
          label: chip.querySelector(".level-k").textContent.trim(),
          value: value.textContent.trim(),
          clipped: value.scrollWidth > value.clientWidth + 1 && getComputedStyle(value).overflowX !== "visible"
            || chip.scrollWidth > chip.clientWidth + 1
            || vr.left < cr.left - 1 || vr.right > cr.right + 1
            || rects.some(r => r.left < -1 || r.right > innerWidth + 1)
            || getComputedStyle(value).textOverflow === "ellipsis" && value.scrollWidth > value.clientWidth + 1,
        };
      }));
      for (const [label, ...values] of c.expected) {
        const level = levels.find(l => l.label.includes(label));
        assert(level, "Missing " + label + ": " + JSON.stringify(levels));
        for (const v of values) {
          const normalized = level.value.replaceAll(",", "");
          const re = new RegExp(v.replace("$", "\\$").replace(".", "\\.") + "(?![\\d])");
          assert(re.test(normalized), "Missing " + v + " in " + JSON.stringify(level));
        }
        assert(!level.clipped, "Clipped level: " + JSON.stringify(level));
        assert(!/[…\.]{3}|…/.test(level.value), "Truncated level: " + level.value);
      }
      await layout();
      if (c.tab === "宝哥" && c.ticker === "AVGO") {
        await item.evaluate(el => {
          const top = document.querySelector(".top-sticky").getBoundingClientRect().bottom;
          window.scrollBy(0, el.closest(".date-group").getBoundingClientRect().top - top - 4);
        });
        await shot("detail-expanded.png");
      }
      return levels.map(l => l.label + " " + l.value).join("; ");
    });
  }

  await check("#12 Chinese search 美光 returns 24+ MU rows", async () => {
    await open();
    const found = await search("美光");
    assert(found.length >= 24, "Only " + found.length + " results");
    assert(found.every(r => r.ticker === "MU"), "Unexpected search results");
    await page.locator(".search-input").blur();
    await shot("search-zh.png");
    return found.length + " MU rows";
  });

  await check("#12 Chinese search 奈飞 returns NFLX rows", async () => {
    const found = await search("奈飞");
    assert(found.length > 0, "No NFLX results");
    assert(found.every(r => r.ticker === "NFLX"), "Unexpected search results");
    await page.locator(".search-cancel").tap();
    await page.locator(".search-input").waitFor({ state:"hidden" });
    return found.length + " NFLX rows";
  });

  await check("#9 expand, switch, and collapse stay within 2px", async () => {
    const jumps = [];
    for (const position of ["top","middle"]) {
      await open("老李");
      const ids = (await rows()).map(r => r.id);
      const start = position === "top" ? 0 : 12;
      if (position === "middle") {
        await itemById(ids[start]).evaluate(el => {
          const top = document.querySelector(".top-sticky").getBoundingClientRect().bottom;
          window.scrollBy(0, el.getBoundingClientRect().top - top - 12);
        });
        await settle();
      }
      const sequence = [
        [start, true],
        [start + 1, true],
        [start + 1, false],
        [start + 1, true],
        [start, true],
        [start, false],
      ];
      for (const [index, expanded] of sequence) {
        const button = itemById(ids[index]).locator(".quote-row");
        const before = await button.boundingBox();
        assert(before, "Row missing");
        const sticky = await page.locator(".top-sticky").evaluate(el => el.getBoundingClientRect().bottom);
        // If a previous expansion pushed the next row offscreen, position it before measuring.
        let box = before;
        if (box.y < sticky || box.y + box.height > 844) {
          await button.evaluate(el => {
            const top = document.querySelector(".top-sticky").getBoundingClientRect().bottom;
            window.scrollBy(0, el.getBoundingClientRect().top - top - 100);
          });
          await settle();
          box = await button.boundingBox();
        }
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await settle(180);
        const after = await button.boundingBox();
        assert.equal(await button.getAttribute("aria-expanded"), String(expanded), "Unexpected expansion state");
        const delta = Math.abs(after.y - box.y);
        jumps.push(Number(delta.toFixed(2)));
        assert(delta <= 2, position + " row " + index + " jumped " + delta + "px; all: " + jumps.join(", "));
      }
    }
    return jumps.length + " interactions; max " + Math.max(...jumps) + "px";
  });

  await check("#9 changing blogger clears temporary spacing", async () => {
    await open("老李");
    const list = page.locator("main .quote-row");
    await list.nth(0).tap();
    await settle();
    await list.nth(1).tap();
    await settle();
    await page.locator(".tabs-row .tab-btn").filter({ hasText:"宝哥" }).tap();
    await settle(200);
    const pad = await page.locator("main").evaluate(el => el.style.paddingTop);
    assert(!pad || parseFloat(pad) === 0, "Temporary spacing leaked: " + pad);
    assert.equal(await page.locator(".quote-detail").count(), 0);
  });

  const backgrounds = new Set();
  await open();
  for (const [theme, label] of [["light","浅色"],["dark","深色"],["paper","纸色"]]) {
    await check("#8 " + theme + " theme: layout and touch targets", async () => {
      await page.getByRole("button", { name:"设置", exact:true }).tap();
      await page.locator(".settings-sheet").waitFor();
      await page.locator(".theme-tile").filter({ hasText:label }).tap();
      await page.waitForFunction(t => document.documentElement.getAttribute("data-theme") === t, theme);
      await layout();
      await page.getByRole("button", { name:"关闭设置", exact:true }).tap();
      await page.locator(".settings-sheet").waitFor({ state:"hidden" });
      await settle(450);
      await page.evaluate(() => window.scrollTo(0, 0));
      await layout();
      const controls = await page.locator(".top-bar button, .seg-control button").evaluateAll(els => els.map(el => {
        const r = el.getBoundingClientRect();
        let width = r.width, height = r.height;
        for (const pseudo of ["::before", "::after"]) {
          const cs = getComputedStyle(el, pseudo);
          if (cs.content !== "none" && cs.content !== "normal" && cs.display !== "none" && cs.pointerEvents !== "none") {
            width = Math.max(width, parseFloat(cs.width) || 0);
            height = Math.max(height, parseFloat(cs.height) || 0);
          }
        }
        return { name: el.getAttribute("aria-label") || el.textContent.trim(), width, height };
      }));
      assert(controls.length >= 6, "Primary controls missing");
      const small = controls.filter(c => c.width < 43.99 || c.height < 43.99);
      assert.deepEqual(small, [], "Touch targets below 44px: " + JSON.stringify(small));
      backgrounds.add(await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
      await shot("home-" + theme + ".png");
      return controls.length + " controls >= 44px";
    });
  }
  await check("#8 three themes have distinct backgrounds", async () => {
    assert.equal(backgrounds.size, 3, [...backgrounds].join(", "));
  });
  await check("Discord sheet never requested during any test", async () => {
    assert.equal(requests.filter(u => u.includes(DISCORD)).length, 0);
  });
}

await run(tests, ["home-light.png","home-dark.png","home-paper.png","search-zh.png","detail-expanded.png"]);
