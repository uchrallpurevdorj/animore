# Animore

Anime info app (PWA). Pure HTML/CSS/JS, no build step. Data by AniList.
Live at **https://animore.studio** · phone, tablet and desktop (1200px+ sidebar) layouts · Mongolian / English · dark / light.

## Run locally
    python3 -m http.server 8000   # then open http://localhost:8000

## Hosting
GitHub Pages, branch `main`, root folder. The custom domain is set by the `CNAME` file (`animore.studio`, DNS at Porkbun).
All paths are relative, so the app also works under any sub-path.

## AniList sign-in
OAuth implicit grant: no backend, no client secret. The client id lives in `js/config.js` (`ANILIST_CLIENT_ID`).
The Redirect URL in the AniList developer settings must be exactly `https://animore.studio/`.
Only "Үзэх" (Planning) and "Үзсэн" (Completed) are synced; progress and ratings are not.

## Releasing
On every release bump `VERSION` in `sw.js` and `APP_VERSION` in `js/config.js`, and add any new JS file to the `SHELL` list in `sw.js`.
Installed apps then offer the update.

## SEO
The app is hash-routed, so search engines only see `index.html`. To be findable:
- `index.html` has the title, description, Open Graph image (`icons/og-image.png`), JSON-LD and a crawlable intro (`#seo-static`, removed by `app.js` at start).
- `scripts/build-seo.mjs` writes static pages `anime/` and `anime/<id>/` (trending, this season, all-time popular) plus `sitemap.xml`. Old pages are kept so links never break.
- `.github/workflows/seo-pages.yml` runs it daily and commits the result (or run it by hand in the Actions tab).
- After the first run, add the site in Google Search Console and submit `https://animore.studio/sitemap.xml`.

## Layout
`index.html` · `css/styles.css` · `js/` (app, api, store, sync, i18n, router, ui, screens/) · `sw.js` · `manifest.webmanifest` · `icons/` · `fonts/` (Inter, self-hosted)

Developer: IVE
