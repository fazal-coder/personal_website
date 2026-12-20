// End-to-end checks + screenshots. Starts its own server (GitHub Pages layout).
//   node tools/check.mjs     -> results printed, screenshots in tools/.out/
import { chromium } from "playwright-core";
import { mkdirSync, statSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { startServer } from "./serve.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, ".out");
mkdirSync(OUT, { recursive: true });
const PORT = 8090, URL_ = `http://localhost:${PORT}/personal_website/`;
const server = await startServer(PORT);
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
const results = [];
const ok = (name, pass, info = "") => { results.push({ name, pass, info }); console.log(`${pass ? "PASS" : "FAIL"}  ${name}${info ? "  – " + info : ""}`); };

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  const logs = [];
  page.on("console", m => { if (["error", "warning"].includes(m.type())) logs.push(`${m.type()}: ${m.text()}`); });
  page.on("pageerror", e => logs.push("pageerror: " + e.message));
  page.on("requestfailed", r => logs.push("requestfailed: " + r.url()));
  page.on("response", r => { if (r.status() >= 400 && !r.url().includes("/does-not-exist")) logs.push(`HTTP ${r.status()}: ${r.url()}`); });
  return { ctx, page, logs };
}
async function revealAll(page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 400) { await page.evaluate(y => window.scrollTo(0, y), y); await page.waitForTimeout(60); }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(2600); // entrance + reveal transitions
}

try {
  // ---- screenshots: widths x color schemes, plus reduced motion ----
  for (const width of [375, 768, 1440]) {
    for (const colorScheme of ["light", "dark"]) {
      const { ctx, page, logs } = await newPage({ viewport: { width, height: width < 800 ? 812 : 900 }, colorScheme, isMobile: width < 800, hasTouch: width < 800 });
      await page.goto(URL_, { waitUntil: "networkidle" });
      await revealAll(page);
      await page.screenshot({ path: join(OUT, `home-${width}-${colorScheme}.png`), fullPage: true });
      ok(`console clean ${width}/${colorScheme}`, logs.length === 0, logs.join(" | "));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(`no horizontal overflow ${width}/${colorScheme}`, overflow <= 0, `overflow ${overflow}px`);
      await ctx.close();
    }
  }
  for (const width of [375, 1440]) {
    const { ctx, page, logs } = await newPage({ viewport: { width, height: 850 }, reducedMotion: "reduce" });
    await page.goto(URL_, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(OUT, `home-${width}-reduced.png`), fullPage: true });
    const st = await page.evaluate(() => ({ canvas: !!document.getElementById("net"), role: document.getElementById("roleType").textContent, rv: getComputedStyle(document.querySelector(".rv")).opacity }));
    ok(`reduced motion ${width}`, !st.canvas && st.role.includes("·") && st.rv === "1" && !logs.length, JSON.stringify(st) + logs.join("|"));
    await ctx.close();
  }

  // ---- no-JS ----
  {
    const { ctx, page } = await newPage({ javaScriptEnabled: false, viewport: { width: 375, height: 812 } });
    await page.goto(URL_);
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(OUT, "nojs-375.png"), fullPage: true });
    const s = await page.evaluate(() => ({
      h1: document.querySelector("h1").innerText.trim(),
      role: document.getElementById("roleType").innerText.trim(),
      rvOpacity: [...document.querySelectorAll(".rv")].map(e => getComputedStyle(e).opacity).filter(o => o !== "1").length,
      chips: document.querySelectorAll(".chip").length, rows: document.querySelectorAll(".row").length,
      mail: document.getElementById("mail").textContent // innerText is empty for not-yet-rendered content-visibility sections
    }));
    ok("no-JS content visible", s.h1.includes("Fazal") && s.role.length > 10 && s.rvOpacity === 0 && s.chips > 0 && s.rows === 3 && s.mail.includes("@"), JSON.stringify(s));
    await ctx.close();
  }

  // ---- interactions (mobile) ----
  {
    const { ctx, page, logs } = await newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    await page.goto(URL_, { waitUntil: "networkidle" });
    const exp = () => page.getAttribute("#burger", "aria-expanded");
    await page.click("#burger"); const a = await exp();
    await page.mouse.click(200, 600); const b = await exp();
    await page.click("#burger"); await page.keyboard.press("Escape"); const c = await exp();
    const focused = await page.evaluate(() => document.activeElement.id);
    await page.click("#burger"); await page.waitForTimeout(300); await page.focus("#menu li:last-child a"); await page.keyboard.press("Tab"); const d = await exp();
    ok("menu: open / outside click / Escape / focus leaves", a === "true" && b === "false" && c === "false" && focused === "burger" && d === "false", `${a},${b},${c},${focused},${d}`);
    await page.screenshot({ path: join(OUT, "menu-375.png") });
    await page.click("#burger"); await page.waitForTimeout(300);
    await page.screenshot({ path: join(OUT, "menu-open-375.png") });
    ok("mobile console clean", logs.length === 0, logs.join(" | "));
    await ctx.close();
  }

  // ---- interactions (desktop): theme, active nav, copy ----
  {
    const { ctx, page, logs } = await newPage({ colorScheme: "light" });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: `http://localhost:${PORT}` });
    await page.goto(URL_, { waitUntil: "networkidle" });
    const label0 = await page.textContent("#theme");
    await page.click("#theme");
    const t = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, saved: localStorage.getItem("theme"), metas: [...document.querySelectorAll('meta[name="theme-color"]')].map(m => m.content), label: document.getElementById("theme").textContent }));
    await page.reload({ waitUntil: "networkidle" });
    const persisted = await page.evaluate(() => document.documentElement.dataset.theme);
    ok("theme toggle + persist + theme-color", label0.includes("dark") && t.theme === "dark" && t.saved === "dark" && t.metas.every(m => m === "#0f1a7a") && t.label.includes("light") && persisted === "dark", JSON.stringify({ label0, ...t, persisted }));
    await page.evaluate(() => localStorage.removeItem("theme"));

    const active = async sel => { await page.evaluate(s => document.querySelector(s).scrollIntoView({ behavior: "instant", block: "start" }), sel); await page.waitForTimeout(250); return page.evaluate(() => document.querySelector("#menu a[aria-current]")?.textContent || null); };
    const act = {};
    for (const id of ["#about", "#work", "#projects", "#stack", "#links"]) act[id] = await active(id);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(250);
    act.bottom = await page.evaluate(() => document.querySelector("#menu a[aria-current]")?.textContent || null);
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(250);
    act.top = await page.evaluate(() => document.querySelector("#menu a[aria-current]")?.textContent || null);
    ok("active nav link per section", act["#about"] === "About" && act["#work"] === "Work" && act["#projects"] === "Projects" && act["#stack"] === "Stack" && act["#links"] === "Find me" && act.bottom === "Contact" && act.top === null, JSON.stringify(act));

    await page.click("#copyMail");
    await page.waitForTimeout(100);
    const cp = await page.evaluate(async () => ({ clip: await navigator.clipboard.readText(), label: document.querySelector("#copyMail").textContent.trim(), status: document.getElementById("copyStatus").textContent }));
    ok("copy email", cp.clip === "fazaldkhan315@gmail.com" && cp.label === "Copied!" && /copied/i.test(cp.status), JSON.stringify(cp));

    // keyboard: skip link is first tab stop and moves focus to main
    await page.goto(URL_, { waitUntil: "networkidle" });
    await page.keyboard.press("Tab");
    const first = await page.evaluate(() => document.activeElement.textContent);
    await page.keyboard.press("Enter");
    const afterSkip = await page.evaluate(() => document.activeElement.id);
    ok("skip link", first === "Skip to content" && afterSkip === "main", `${first} -> ${afterSkip}`);

    // visibility pause: hidden tab stops typing
    const typed = async () => page.evaluate(() => document.querySelector("#roleType span")?.textContent ?? "");
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
    const t1 = await typed(); await page.waitForTimeout(600); const t2 = await typed();
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => false }); document.dispatchEvent(new Event("visibilitychange")); });
    await page.waitForTimeout(800); const t3 = await typed();
    ok("timers pause while hidden, resume after", t1 === t2 && t3 !== t2, JSON.stringify([t1, t2, t3]));
    ok("desktop console clean", logs.length === 0, logs.join(" | "));
    await ctx.close();
  }

  // ---- print ----
  {
    const { ctx, page } = await newPage({ viewport: { width: 900, height: 1200 } });
    await page.goto(URL_, { waitUntil: "networkidle" });
    await page.emulateMedia({ media: "print" });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(OUT, "print.png"), fullPage: true });
    await page.pdf({ path: join(OUT, "print.pdf"), format: "A4", printBackground: false });
    await ctx.close();
  }

  // ---- 404 ----
  {
    const { ctx, page, logs } = await newPage({ viewport: { width: 375, height: 812 } });
    const res = await page.goto(`http://localhost:${PORT}/personal_website/does-not-exist/deeper`, { waitUntil: "networkidle" });
    await page.screenshot({ path: join(OUT, "404-375.png") });
    const href = await page.evaluate(() => document.querySelector("a.home").href);
    const other = logs.filter(l => !/status of 404/.test(l));
    ok("404 page", res.status() === 404 && href === URL_ && other.length === 0, `${res.status()} ${href} ${logs.join("|")}`);
    await ctx.close();
  }

  // ---- served HTML (no JS): meta tags ----
  {
    const html = await (await fetch(URL_)).text();
    const meta = (attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];
    const need = ["og:type", "og:site_name", "og:title", "og:description", "og:url", "og:image", "og:image:width", "og:image:height", "og:image:alt", "og:locale"].map(n => [n, meta("property", n)]);
    const tw = ["twitter:card", "twitter:title", "twitter:description", "twitter:image", "twitter:image:alt"].map(n => [n, meta("name", n)]);
    const missing = [...need, ...tw].filter(([, v]) => !v).map(([n]) => n);
    ok("og/twitter tags present", missing.length === 0, missing.join(","));
    const img = meta("property", "og:image");
    ok("og:image absolute https + versioned", /^https:\/\/.+\/assets\/og-image\.png\?v=\d+$/.test(img), img);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    ok("JSON-LD Person", ld["@type"] === "Person" && ld.sameAs.length === 2 && ld.knowsAbout.length > 5, JSON.stringify(ld.sameAs));
    const png = readFileSync(join(HERE, "..", "assets", "og-image.png"));
    const w = png.readUInt32BE(16), hgt = png.readUInt32BE(20), kb = statSync(join(HERE, "..", "assets", "og-image.png")).size / 1024;
    ok("og-image.png 1200x630 < 300KB", w === 1200 && hgt === 630 && kb < 300, `${w}x${hgt}, ${kb.toFixed(1)} KB`);
    for (const f of ["favicon.svg", "favicon.ico", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "site.webmanifest", "robots.txt", "sitemap.xml", "assets/og-image.png"]) {
      const r = await fetch(URL_ + f); if (r.status !== 200) ok("served " + f, false, String(r.status));
    }
  }
} finally {
  await browser.close();
  server.close();
}
const failed = results.filter(r => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed. Screenshots: ${OUT}`);
process.exitCode = failed ? 1 : 0;
