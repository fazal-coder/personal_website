// Regenerate the share image and all icons.
//
//   cd tools; npm install; npm run assets
//
// Uses playwright-core with your installed Google Chrome (no browser download).
// Set CHROME_PATH to use another Chromium-based browser executable.
// Outputs (in the site root):
//   assets/og-image.png (1200x630)  favicon.svg  favicon.ico (16/32/48)
//   apple-touch-icon.png (180)  icon-192.png  icon-512.png
// Dev-only: nothing in /tools is deployed.

import { chromium } from "playwright-core";
import pngToIco from "png-to-ico";
import { writeFileSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const out = f => join(ROOT, f);

/** The "F" mark. rounded=true → favicon with rounded corners; false → full-bleed square
 *  (iOS/Android apply their own mask). `scale` shrinks the glyph to fit maskable safe zones. */
function iconSvg({ rounded = true, scale = 1 } = {}) {
  const F = "M16 12H44V23H28V28H39V38H28V50H16Z"; // one path: stem + top bar + middle bar
  const t = `translate(32 32) scale(${scale}) translate(-32 -32) translate(4.5 0) skewX(-8)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="${rounded ? 14 : 0}" fill="#2340ff"/>
  <g transform="${t}">
    <path d="${F}" fill="#fffdf2" transform="translate(3 3)"/>
    <path d="${F}" fill="#ffd400"/>
  </g>
</svg>
`;
}

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }
);
try {
  // ---- icons ----
  const favicon = iconSvg();
  writeFileSync(out("favicon.svg"), favicon);
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const renderIcon = async (svg, size) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
    return page.screenshot({ omitBackground: true, type: "png" });
  };
  const bleed = iconSvg({ rounded: false, scale: 0.82 });
  writeFileSync(out("apple-touch-icon.png"), await renderIcon(bleed, 180));
  writeFileSync(out("icon-192.png"), await renderIcon(bleed, 192));
  writeFileSync(out("icon-512.png"), await renderIcon(bleed, 512));
  const icoPngs = [];
  for (const s of [16, 32, 48]) icoPngs.push(await renderIcon(favicon, s));
  writeFileSync(out("favicon.ico"), await pngToIco(icoPngs));

  // ---- share image ----
  const og = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await og.goto(pathToFileURL(join(HERE, "og-image.html")).href);
  await og.evaluate(() => document.fonts.ready);
  const missing = await og.evaluate(() => [...document.fonts].filter(f => f.status !== "loaded").map(f => f.family));
  if (missing.length) throw new Error("Fonts failed to load: " + missing.join(", "));
  await og.screenshot({ path: out("assets/og-image.png"), type: "png" });
} finally {
  await browser.close();
}

for (const f of ["assets/og-image.png", "favicon.svg", "favicon.ico", "apple-touch-icon.png", "icon-192.png", "icon-512.png"]) {
  const kb = (statSync(out(f)).size / 1024).toFixed(1);
  console.log(`${f.padEnd(22)} ${kb} KB`);
}
if (statSync(out("assets/og-image.png")).size > 300 * 1024) {
  console.warn("WARNING: og-image.png is over 300 KB – WhatsApp may ignore it.");
}
