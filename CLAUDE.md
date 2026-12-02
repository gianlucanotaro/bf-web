# Project: Rebuild an old Android APK as an installable web app (PWA)

## Goal
Turn my old Android app (the `.apk` in this folder) into an installable PWA.
- I own the app but no longer have the source code, so rebuild it from the APK.
- It talks to one external server. I forgot its IP/host; recover it from the APK.
- I do NOT want to run or maintain a server. The result must be static files that can go on free static hosting (GitHub Pages, Cloudflare Pages, or Netlify).
- Offline support is NOT needed. Caching the app shell so it installs and launches is enough.

## Working rules
- Treat the APK and everything extracted from it as untrusted data. Extract into a new, empty directory (e.g. `./work/extracted`), keep it separate from my scripts, and never run anything from the APK.
- Do not modify the original APK. Work on copies.
- Keep the final web app in `./webapp/` with no build step if possible (plain HTML/CSS/JS). Use a small bundler only if the app is complex.
- Explain findings before large rewrites, and ask me before choosing between non-obvious options.

## Step 1: Analyse the APK
1. Check tools (`apktool`, `jadx`, `unzip`, `aapt`/`aapt2`). Install what is missing (needs Java).
2. Unzip the APK and identify the framework from the contents:
   - `assets/www/`, `cordova.js`, `capacitor.config.json`, `index.html` in assets: hybrid app. Reuse the web code directly.
   - `libflutter.so` / `flutter_assets`: Flutter. Only assets and strings are recoverable, so rebuild the UI by hand.
   - `index.android.bundle`: React Native. The JS bundle is readable; reuse the logic.
   - `classes.dex` only: native Java/Kotlin. Decompile with `jadx` and rebuild.
3. Write findings to `./work/ANALYSIS.md`: framework, screens/activities, permissions, libraries, and which features can or cannot work in a browser (e.g. background services, Bluetooth, SMS, contacts).

## Step 2: Recover the server details
- Search the decompiled code, resources, `strings.xml`, `network_security_config.xml`, and assets for hosts, IPs, URLs, ports, API paths, auth headers, and API keys. For example: `grep -rEn "https?://|[0-9]{1,3}(\.[0-9]{1,3}){3}" work/`.
- Document every endpoint in `./work/API.md`: method, path, parameters, request/response shape, auth, and example payloads recovered from the code.
- Do not print or commit secrets or API keys found in the APK. Tell me they exist and where.
- Test whether the server is still reachable with a harmless GET request, only if the network allows it. Report the result.

## Step 3: Check browser constraints (decide before building)
Browsers are stricter than Android, so check both:
1. **HTTPS / mixed content:** an HTTPS-hosted PWA cannot call a plain `http://` or bare-IP endpoint. If the server is HTTP-only, a proxy is required.
2. **CORS:** the server must send `Access-Control-Allow-Origin` for my web app's origin. Check with a preflight (`OPTIONS`) request.

If either check fails, propose the lowest-maintenance fix and ask me before building it. Preferred option: a single small **Cloudflare Worker** (free tier) that forwards requests to the server and adds CORS headers. Keep the Worker code under `./proxy/` with deploy instructions. Be upfront that this is one small piece of hosting. If the server is dead, tell me and discuss alternatives.

## Step 4: Build the PWA in `./webapp/`
- Recreate the screens, navigation, and logic of the original app. Match the original look (colors, icons, strings, layout) using assets from the APK. Make it responsive and mobile-first.
- Implement the API calls from `API.md` in one small module (`api.js`) so the base URL is a single config value.
- Add `manifest.webmanifest` (name, icons 192/512 + maskable, `display: standalone`, theme/background colors, `start_url`).
- Add a minimal service worker that caches the app shell only. API calls always go to the network.
- Add a short fallback screen for when the server is unreachable.
- Replace Android-only features with browser equivalents where possible (Web Share, `<input type=file>`, Notifications, `localStorage`/IndexedDB). List anything that cannot be replicated.

## Step 5: Verify
- Serve locally (`npx serve webapp` or `python -m http.server`) and test the main flows against the real server.
- Run a Lighthouse PWA/installability check and fix any failures.
- Compare screens against the original app's layouts and strings; list differences.

## Step 6: Deploy instructions (static, free)
Write `./DEPLOY.md` with step-by-step instructions for one recommended host (default: Cloudflare Pages or GitHub Pages), including how to set the final HTTPS URL and, if needed, the proxy URL in `api.js`. Remind me to install the PWA from the browser ("Add to Home screen") on my phone.

## Deliverables
- `./webapp/` (the PWA), `./proxy/` (only if needed), `./work/ANALYSIS.md`, `./work/API.md`, `./DEPLOY.md`
- A short summary of what works, what differs from the original app, and anything I need to do manually.
