# Dev-only tools (not deployed)

The deploy workflow (`.github/workflows/static.yml`) copies the site without this folder.

```powershell
cd tools
npm install          # once: playwright-core, lighthouse, png-to-ico
npm run assets       # regenerate assets/og-image.png + favicon.svg/.ico, apple-touch-icon, icon-192/512
npm run sync         # push CONFIG (in index.html) into the static HTML, <head> URLs, 404, robots, sitemap
npm run serve        # local server at http://localhost:8080
node check.mjs       # screenshots + console/no-JS/meta checks into tools/.out (server must be running)
```

* **Change the live URL**: edit `CONFIG.siteUrl` in `index.html`, then `npm run sync`.
* **Change the share image**: edit `og-image.html`, `npm run assets`, bump `CONFIG.ogImageVersion`, `npm run sync`.
* **Edit stack / links / roles / email**: edit `CONFIG`, then `npm run sync` so crawlers and no-JS
  visitors see the same content the script renders.
* Uses your installed Google Chrome. Set `CHROME_PATH` to use another Chromium browser.
