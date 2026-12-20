// Sync the static (crawler / no-JS) copies of CONFIG data into the HTML files.
//
//   node tools/sync-static.mjs
//
// Reads the CONFIG object from index.html and rewrites:
//   - every absolute site URL in index.html (canonical, og:url, og:image, twitter:image…)
//   - the og:image cache-busting "?v=N" (from CONFIG.ogImageVersion)
//   - the <!-- gen:NAME --> … <!-- /gen:NAME --> blocks (JSON-LD, roles, marquee, stack, links, email)
//   - 404.html <base href>, robots.txt, sitemap.xml, site.webmanifest
// Safe to run repeatedly. Dev-only: not part of the shipped site.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const p = f => join(ROOT, f);
const read = f => readFileSync(p(f), "utf8");
const write = (f, s) => { writeFileSync(p(f), s); console.log("updated", f); };

let html = read("index.html");

// --- 1. load CONFIG (plain object literal between markers) ---
const m = html.match(/\/\* CONFIG:start \*\/\s*const CONFIG = ([\s\S]*?);\s*\/\* CONFIG:end \*\//);
if (!m) throw new Error("CONFIG markers not found in index.html");
const CONFIG = new Function(`return (${m[1]});`)();
const site = CONFIG.siteUrl.replace(/\/?$/, "/");
const v = CONFIG.ogImageVersion ?? 1;
const ogImage = `${site}assets/og-image.png?v=${v}`;

// --- 2. absolute URLs in <head> ---
const oldSite = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
if (oldSite && oldSite !== site) html = html.split(oldSite).join(site);
html = html.replace(/assets\/og-image\.png\?v=\d+/g, `assets/og-image.png?v=${v}`);

// --- 3. generated blocks ---
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const isExt = href => /^https?:\/\//i.test(href);
const row = (title, desc, href) => isExt(href)
  ? `<a class="row" href="${esc(href)}" target="_blank" rel="noopener noreferrer"><span class="t">${esc(title)}<span class="sr-only"> (opens in a new tab)</span></span><span class="d">${esc(desc)}</span></a>`
  : `<a class="row" href="${esc(href)}"><span class="t">${esc(title)}</span><span class="d">${esc(desc)}</span></a>`;

const jsonld = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: CONFIG.name,
  jobTitle: CONFIG.jobTitle,
  url: site,
  image: ogImage,
  sameAs: CONFIG.links.map(l => l.href).filter(isExt),
  knowsAbout: CONFIG.stack
};
const words = CONFIG.stack.map(s => `<span>${esc(s)}</span>`).join("");

const blocks = {
  jsonld: `\n<script type="application/ld+json">\n${JSON.stringify(jsonld, null, 2).replace(/</g, "\\u003c")}\n</script>\n`,
  roles: `<span class="sr-only" id="roleText">${esc(CONFIG.roles.join(", "))}</span><span id="roleType" aria-hidden="true">${esc(CONFIG.roles.join(" · "))}</span>`,
  track: words.repeat(4),
  stack: CONFIG.stack.map(s => `<span class="chip">${esc(s)}</span>`).join(""),
  links: [...CONFIG.links.map(l => row(l.title, l.desc, l.href)), row("Email", CONFIG.emailNote, "mailto:" + CONFIG.email)].join(""),
  email: `<a class="big rv" id="mail" href="mailto:${esc(CONFIG.email)}">${esc(CONFIG.email).replace("@", "<wbr>@")}</a>`
};
for (const [name, body] of Object.entries(blocks)) {
  const re = new RegExp(`(<!-- gen:${name} -->)[\\s\\S]*?(<!-- /gen:${name} -->)`);
  if (!re.test(html)) throw new Error(`block gen:${name} not found`);
  html = html.replace(re, (_, a, b) => a + body + b);
}
write("index.html", html);

// --- 4. other files ---
const basePath = new URL(site).pathname; // e.g. /personal_website/
let notFound = read("404.html");
notFound = notFound.replace(/<base href="[^"]*">/, `<base href="${basePath}">`);
write("404.html", notFound);

write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${site}sitemap.xml\n`);

const today = new Date().toISOString().slice(0, 10);
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${site}</loc>
    <lastmod>${today}</lastmod>
  </url>
</urlset>
`);

const manifest = JSON.parse(read("site.webmanifest"));
manifest.name = `${CONFIG.name} – ${CONFIG.jobTitle}`;
manifest.short_name = CONFIG.name;
write("site.webmanifest", JSON.stringify(manifest, null, 2) + "\n");
