# Phase 1 – Vertrauen: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Live-Daten spiegeln exakt den geprüften Queue-Stand, tote Links fallen automatisch raus, nutzergenerierte Inhalte werden sicher gerendert, und die Seite lädt keine Drittanbieter-Schriften/-Logos mehr.

**Architecture:** Queue-Import wird ein Sync-Modul (`server/sync.js`), das einfügt, aktualisiert und deaktiviert; eine `source`-Spalte schützt Admin-Entscheidungen. Ein serverseitiger Link-Check (`server/linkcheck.js`) läuft täglich im Prozess. Ein gemeinsames Browser-Skript `public/js/escape.js` liefert `esc()`/`safeUrl()` für `app.js` und `admin.js`.

**Tech Stack:** Node 20+ (lokal v24), Express 4, better-sqlite3, `node:test`, Vanilla JS.

**Spec:** `docs/superpowers/specs/2026-12-15-nutzer-optimierung-design.md` (Abschnitt 5, Phase 1)

## Global Constraints

- SQLite-Migrationen nur additiv: `ALTER TABLE contests ADD COLUMN …` im bestehenden try/catch-Muster in `server/db.js`.
- Neue Spalten: `source TEXT NOT NULL DEFAULT 'queue'` (`'queue'` | `'admin'`), `check_status TEXT` (nullable).
- CSP bleibt `scriptSrc 'self'` ohne `'unsafe-inline'`.
- Erlaubte URL-Schemata für Gewinnspiel-Links: nur `http:` und `https:`.
- Kein Push auf `main` ohne ausdrückliche Freigabe des Nutzers (Push = Produktions-Deploy).
- Tests: `npm test` (`node --test test/*.test.js`). Vorher einmalig `npm install`.

## Review Focus

1. **Kaputte oder leere Queue-Datei** (ungültiges JSON, `[]`, fehlt) → es wird nichts deaktiviert. → Test in Task 1.
2. **Queue-Eintrag mit Deadline in der Vergangenheit** → wird beim Sync nicht wieder aktiviert. → Test in Task 1.
3. **Vom Link-Check als tot markierter Eintrag** → Sync aktiviert ihn nicht wieder, außer seine URL hat sich geändert. → Test in Task 1 und Task 4.
4. **Im Admin-Panel deaktivierter Queue-Eintrag** → bleibt nach Neustart/Sync deaktiviert. → Test in Task 2.
5. **Titel mit `<img src=x onerror=…>` und URL `javascript:alert(1)`** → werden als Text angezeigt bzw. zu `#`; Queue-Import und Admin-API lehnen Nicht-http(s)-URLs ab. → Tests in Task 1, 2, 3.

---

### Task 0: Umgebung vorbereiten

- [ ] **Step 1:** `npm install` ausführen. Erwartet: ohne Fehler, `node_modules/better-sqlite3` vorhanden.
- [ ] **Step 2:** `npm test` ausführen. Erwartet: alle bestehenden Tests PASS (Baseline). Schlägt etwas fehl, vor Task 1 klären.

---

### Task 1: Queue-Sync (einfügen, aktualisieren, deaktivieren)

**Files:**
- Create: `server/sync.js`
- Modify: `server/db.js` (Migration + Import-Block Zeilen ~210–248 durch Aufruf von `syncQueue` ersetzen)
- Test: `test/sync.test.js`; `test/db.test.js` (Test „duplicate titles in queue are skipped" bleibt gültig, s.u.)

**Interfaces:**
- Produces:
  - `isHttpUrl(url: string) -> boolean` – true nur für `http:`/`https:` (per `new URL`, Fehler → false).
  - `syncQueue(db, queue: Array, { today: 'YYYY-MM-DD' }) -> { added: number, updated: number, deactivated: number, skipped: number }`
  - `BLOCKED_URL_PREFIXES` (aus `db.js` hierher verschoben, exportiert).
- `createDb` liest die Datei, parst JSON und ruft `syncQueue` **nur**, wenn das Ergebnis ein nicht-leeres Array ist. Loggt `Sync: +A neu, ~U aktualisiert, −D deaktiviert`.

**Sync-Regeln (aus Spec 1.1 + Konflikt mit Link-Check aufgelöst):**
- Eintrag überspringen (`skipped++`), wenn `title`, `cat` oder `deadline` fehlt, die URL auf der Blocklist steht oder `url` vorhanden und nicht `isHttpUrl`.
- Gleicher Titel mehrfach in der Queue → erstes Vorkommen gewinnt.
- Titel nicht in DB → einfügen mit `source='queue'`.
- Titel in DB mit `source='queue'` → `cat, sponsor, deadline, draw_date, description, url, value_eur, icon, is_real` übernehmen. Hat sich `url` geändert → `check_status = NULL`. Danach `active = (deadline >= today AND (check_status IS NULL OR check_status NOT LIKE 'dead:%')) ? 1 : 0`.
- Titel in DB mit `source='admin'` → nicht anfassen.
- DB-Zeilen mit `source='queue'`, `active=1`, Titel nicht in der (gültigen) Queue → `active = 0`.
- Alles in einer Transaktion.

- [ ] **Step 1: Failing tests in `test/sync.test.js`** (jeweils `createDb(':memory:', { seed: [] })`, dann `syncQueue(db, queue, { today: '2026-12-15' })`):
  - `inserts new queue entries with source='queue'` → Zeile vorhanden, `source === 'queue'`, `active === 1`.
  - `updates url and deadline of existing queue entry` → nach zweitem Sync mit geänderter `url`/`deadline` stehen die neuen Werte in der DB; `updated === 1`.
  - `deactivates queue entries missing from queue` → Eintrag A und B synchronisieren, dann nur A → B `active === 0`, Ergebnis `deactivated === 1`.
  - `never touches source='admin' rows` → Zeile mit `source='admin'` und gleichem Titel wie Queue-Eintrag behält ihre URL; Admin-Zeile, die nicht in der Queue steht, bleibt `active === 1`.
  - `does not reactivate entry with past deadline` → Queue-Eintrag mit `deadline: '2026-12-01'` existiert mit `active=0` → bleibt 0.
  - `does not reactivate dead-checked entry unless url changed` → Zeile mit `check_status='dead:404'`, `active=0`: Sync mit gleicher URL → `active === 0`; Sync mit neuer URL → `active === 1`, `check_status === null`.
  - `skips non-http urls` → `url: 'javascript:alert(1)'` wird nicht eingefügt, `skipped === 1`.
  - `first occurrence wins for duplicate titles in queue` → zwei Einträge gleichen Titels, unterschiedliche URL → DB hat die erste URL, 1 Zeile.
  - `isHttpUrl` → true für `https://a.de/x`, `http://a.de`; false für `javascript:alert(1)`, `data:text/html,x`, `''`, `'#'`.
- [ ] **Step 2: Failing tests in `test/db.test.js`, describe `queue import`:**
  - `invalid JSON queue deactivates nothing` → Seed mit aktivem echtem Eintrag, Queue-Datei mit Inhalt `{kaputt` → Eintrag bleibt `active === 1`.
  - `empty queue array deactivates nothing` → wie oben mit `[]`.
  - `existing rows get source='queue' after migration` → `SELECT source` eines Seed-Eintrags ergibt `'queue'`.
- [ ] **Step 3:** `npm test` → neue Tests FAIL (`Cannot find module '../server/sync'` bzw. Assertion).
- [ ] **Step 4:** `server/sync.js` implementieren und `server/db.js` anpassen (Migration für `source` und `check_status`, Import-Block ersetzen). Die bestehende Logik „abgelaufene deaktivieren" und „Demo deaktivieren" bleibt **vor** dem Sync.
- [ ] **Step 5:** `npm test` → alles PASS.
- [ ] **Step 6: Commit** – `git add server/sync.js server/db.js test/sync.test.js test/db.test.js` → `feat: queue sync – update and deactivate entries removed from queue`

---

### Task 2: Admin-API – `source='admin'` und URL-Prüfung

**Files:**
- Modify: `server/routes/admin.js` (`POST /contests`, `PUT /contests/:id`, `DELETE /contests/:id`)
- Test: `test/api.test.js`

**Interfaces:**
- Consumes: `isHttpUrl` aus `server/sync.js`.
- Verhalten:
  - POST, PUT und DELETE setzen `source = 'admin'` (Admin-Entscheidung ist dann vor dem Sync sicher; DELETE gehört dazu, sonst würde der Sync einen manuell deaktivierten Queue-Eintrag wieder aktivieren).
  - POST und PUT: ist `url` gesetzt, nicht `'#'` und nicht `isHttpUrl(url)` → `400 { error: 'URL muss mit http:// oder https:// beginnen.' }`.
  - `GET /contests` liefert `source` und `check_status` mit (bereits durch `SELECT *`).

- [ ] **Step 1: Failing tests in `test/api.test.js`**, neues describe `admin source + url validation`:
  - `POST sets source='admin'` → nach 201 hat die Zeile in der DB `source === 'admin'`.
  - `POST rejects javascript: url with 400`.
  - `PUT rejects javascript: url with 400`.
  - `DELETE of a queue entry survives re-sync` → Zeile über `syncQueue` anlegen, per DELETE deaktivieren, `syncQueue` mit derselben Queue erneut aufrufen → `active === 0`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Routen anpassen.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** – `feat(admin): mark admin edits as source=admin, reject non-http urls`

---

### Task 3: Sicheres Rendern im Browser

**Files:**
- Create: `public/js/escape.js`
- Modify: `public/app.js` (`makeFavCard`, `makeCard`, `makeExpiredCard`, `renderParticipations`, `animateCardEntrance` nutzt `cardEl.innerHTML` – unverändert ok, da Quelle schon escaped), `public/admin.js` (Tabellen-Rendering ~Z. 149–180, Fehlerausgaben mit `e.message`), `public/index.html`, `public/admin.html` (Script-Tag vor `app.js` bzw. `admin.js`)
- Test: `test/escape.test.js`

**Interfaces:**
- Produces (globale Funktionen im Browser, zusätzlich `module.exports` wenn `typeof module !== 'undefined'`):
  - `esc(value: any) -> string` – ersetzt `& < > " '` durch Entities; `null`/`undefined` → `''`.
  - `safeUrl(url: string) -> string` – gibt `url` (escaped) zurück, wenn `http:`/`https:`, sonst `'#'`.
- Regel: Jeder Wert aus API/localStorage in einem `innerHTML`-Template läuft durch `esc()`, jede URL in `href` durch `safeUrl()`. Das gilt auch für `p.title`, `p.sponsor`, `p.draw_date` aus localStorage in `renderParticipations`.
- `hasUrl` in `app.js` wird `safeUrl(c.url) !== '#'`.

- [ ] **Step 1: Failing tests `test/escape.test.js`** (`require('../public/js/escape.js')`):
  - `esc('<img src=x onerror=alert(1)>')` === `'&lt;img src=x onerror=alert(1)&gt;'`
  - `esc('a"b\'c&d')` === `'a&quot;b&#39;c&amp;d'`
  - `esc(null)` === `''`, `esc(500)` === `'500'`
  - `safeUrl('javascript:alert(1)')` === `'#'`, `safeUrl('JaVaScRiPt:alert(1)')` === `'#'`, `safeUrl('https://a.de/?x=1&y="2"')` === `'https://a.de/?x=1&amp;y=&quot;2&quot;'`, `safeUrl(undefined)` === `'#'`
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** `escape.js` implementieren; in `index.html` `<script src="js/escape.js"></script>` direkt vor `app.js`, in `admin.html` vor `admin.js`. Templates in `app.js` und `admin.js` umstellen.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Manuelle Prüfung:** `npm run dev`, im Admin-Panel Eintrag mit Titel `<b>fett</b><img src=x onerror=alert(1)>` anlegen → Startseite und Admin-Tabelle zeigen den Text wörtlich, kein Alert. Danach Eintrag deaktivieren.
- [ ] **Step 6: Commit** – `fix(security): escape all dynamic values in frontend templates`

---

### Task 4: Serverseitiger Link-Check

**Files:**
- Create: `server/linkcheck.js`
- Modify: `server/index.js` (Zeitplan), `public/admin.js` + `public/admin.html` (Spalte „Link"), `colspan` 8 → 9
- Test: `test/linkcheck.test.js`

**Interfaces:**
- Produces:
  - `classifyResponse({ url: string, status: number|null, location: string|null, error: string|null }) -> { checkStatus: string, deactivate: boolean }`
  - `runLinkCheck(db, { fetchImpl = fetch, concurrency = 5, timeoutMs = 10000 } = {}) -> Promise<{ checked, ok, dead, unknown }>`
  - `scheduleLinkCheck(db) -> void` (erster Lauf nach 60 s, dann alle 24 h; tut nichts, wenn `process.env.LINK_CHECK === 'off'`).
- `check_status`-Werte (exakt):
  - `ok:<status>` für 2xx
  - `dead:404`, `dead:410`
  - `dead:homepage-redirect` – 3xx, `location` (relativ zur URL aufgelöst) auf **gleichem Host** (ohne `www.`-Unterschied) und Pfad passt auf `/^\/(home\/?|[a-z]{2}([-_][a-z]{2})?\/?)?$/i`
  - `redirect:<status>` – jeder andere 3xx
  - `unknown:<status>` für 403, 429, 5xx und sonstige
  - `unknown:timeout` bzw. `unknown:error` bei Abbruch/Netzwerkfehler
- `deactivate` ist genau dann true, wenn `checkStatus` mit `dead:` beginnt.
- `runLinkCheck` prüft alle Zeilen mit `active = 1 AND is_real = 1` und `isHttpUrl(url)`; Request: `GET`, `redirect: 'manual'`, `signal: AbortSignal.timeout(timeoutMs)`, Header `User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36`, `Accept-Language: de-DE`. Schreibt `check_status` und bei `deactivate` `active = 0`. Loggt `Link-Check: N geprüft, X ok, Y tot, Z unklar`. Gilt für Queue- **und** Admin-Einträge.

- [ ] **Step 1: Failing tests `test/linkcheck.test.js`:**
  - `classifyResponse` Tabelle: `200` → `{ok:200,false}`; `404` → `{dead:404,true}`; `410` → `{dead:410,true}`; `403` → `{unknown:403,false}`; `429` → `unknown:429`; `503` → `unknown:503`; `error:'timeout'` → `unknown:timeout`; `301` mit `location:'/'` → `dead:homepage-redirect`; `302` mit `location:'https://www.shop.de/de/'` bei url `https://shop.de/aktion` → `dead:homepage-redirect`; `301` mit `location:'/gewinnspiel-2027'` → `{redirect:301,false}`; `301` auf anderen Host mit Pfad `/` → `redirect:301`.
  - `runLinkCheck deactivates 404 and keeps 403` → In-Memory-DB mit 2 aktiven Einträgen, `fetchImpl` liefert je nach URL `{status:404}` / `{status:403}` (Objekt mit `status` und `headers.get`) → erster `active === 0`, `check_status === 'dead:404'`; zweiter `active === 1`, `check_status === 'unknown:403'`.
  - `runLinkCheck treats thrown fetch as unknown:error and keeps entry active`.
  - `sync keeps link-check deactivation` → nach `runLinkCheck` (404) `syncQueue` mit unveränderter Queue → `active === 0`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** `server/linkcheck.js` implementieren; in `server/index.js` nach `app.listen` `scheduleLinkCheck(db)` aufrufen (nicht in `createApp`, damit Tests ihn nicht auslösen).
- [ ] **Step 4:** Admin-Tabelle: neue Spalte „Link" zeigt `check_status` (escaped) – grün bei `ok:`, rot bei `dead:`, grau sonst, `–` bei `null`.
- [ ] **Step 5:** `npm test` → PASS.
- [ ] **Step 6: Manuelle Prüfung:** Lokal einmal gegen echte Queue laufen lassen: `node -e "const db=require('./server/db');require('./server/linkcheck').runLinkCheck(db).then(console.log)"`. Erwartet: Zusammenfassung ohne Absturz. Ergebnis (Anzahl tot) dem Nutzer berichten; **lokale** `data/contests.db` ist nicht die Produktions-DB.
- [ ] **Step 7: Commit** – `feat: daily server-side link check deactivates 404s and homepage redirects`

---

### Task 5: Drittanbieter entfernen, Theme-Init reparieren

**Files:**
- Create: `public/fonts/` (WOFF2-Dateien + `fonts.css`), `public/js/theme-init.js`
- Modify: `public/index.html`, `public/impressum.html`, `public/datenschutz.html`, `public/app.js` (`addSponsorLogo` + Aufrufe entfernen), `public/style.css` (`.sponsor-logo*` entfernen), `server/app.js` (CSP), `public/sw.js`, `test/api.test.js`

**Vorgaben:**
- Schriften (nur Latin-Subset, WOFF2): Space Grotesk 400, 500, 700; Playfair Display 500 normal, 400 italic, 500 italic. Bezug: Google-Fonts-CSS-API mit Chrome-User-Agent abrufen, die `latin`-WOFF2-URLs herunterladen. Dateinamen: `space-grotesk-400.woff2`, `…-500`, `…-700`, `playfair-display-500.woff2`, `playfair-display-400-italic.woff2`, `playfair-display-500-italic.woff2`. `fonts.css` mit `@font-face` (`font-display: swap`).
- In allen drei HTML-Seiten Google-Fonts-`<link>`s und `preconnect` ersetzen durch `<link rel="stylesheet" href="/fonts/fonts.css" />`.
- `index.html`: ungenutzte Three.js-`importmap` entfernen (wird von `hero.js` nicht importiert und ist durch CSP ohnehin blockiert). Inline-Theme-Skript entfernen; stattdessen `<script src="/js/theme-init.js"></script>` als **erstes Element im `<body>`** (setzt `light-mode`, wenn `localStorage.gw_theme === 'light'`).
- CSP in `server/app.js`: `styleSrc ["'self'", "'unsafe-inline'"]`, `fontSrc ["'self'"]`, `imgSrc ["'self'", 'data:', 'https://images.unsplash.com']`.
- `datenschutz.html`: Abschnitt „Google Fonts" ersetzen durch Hinweis „Schriftarten werden lokal von diesem Server geladen; es werden keine Daten an Google übertragen."
- `sw.js`: `CACHE` auf `'gw-v5'`, Precache um `/js/escape.js`, `/js/theme-init.js`, `/js/hero.js`, `/fonts/fonts.css` erweitern.

- [ ] **Step 1: Tests anpassen in `test/api.test.js`** (`CSP headers`): die beiden Google-Tests ersetzen durch
  - `CSP does not reference Google Fonts` → `csp` enthält weder `fonts.googleapis.com` noch `fonts.gstatic.com`.
  - `CSP does not reference clearbit` → `csp` enthält nicht `clearbit`.
  - `index.html has no inline script` → Body von `GET /` enthält kein `<script>` ohne `src`-Attribut (Regex `/<script(?![^>]*\bsrc=)[^>]*>/`).
  - `fonts.css is served` → `GET /fonts/fonts.css` → 200.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Änderungen umsetzen.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Manuelle Prüfung:** `npm run dev`, Startseite im Browser: Überschrift in Playfair, Text in Space Grotesk; DevTools-Netzwerk zeigt keine Anfragen an `googleapis`, `gstatic`, `clearbit`, `jsdelivr`; Konsole ohne CSP-Fehler; Light-Mode wählen, neu laden → kein dunkles Aufblitzen.
- [ ] **Step 6: Commit** – `fix: self-host fonts, drop clearbit and unused importmap, fix theme init under CSP`

---

### Task 6: Aufräumen und Agent-Regeln

**Files:**
- Delete: `app.js`, `style.css`, `index.html` (Projekt-Root – veraltete Kopien, nicht im Dockerfile, nicht ausgeliefert)
- Modify: `CLAUDE.md`

**CLAUDE.md-Änderungen (Texte sinngemäß, Werte exakt):**
- Dateistruktur: `server/sync.js`, `server/linkcheck.js`, `public/js/escape.js`, `public/js/theme-init.js`, `public/fonts/` ergänzen.
- Abschnitt „Fonts": selbst gehostet unter `public/fonts/`, keine Google-Fonts-Domains in CSP.
- Queue-Workflow Schritt 4/5 ersetzen: „Beim Start synchronisiert `server/sync.js` die Queue: neue Einträge werden eingefügt, bestehende (gleicher Titel) aktualisiert, **Einträge, die nicht mehr in der Queue stehen, werden deaktiviert.** Im Admin-Panel bearbeitete/angelegte/deaktivierte Einträge (`source = 'admin'`) fasst der Sync nicht an. Eine leere oder ungültige Queue deaktiviert nichts."
- Neuer Abschnitt „Server-Link-Check": täglich, 404/410 und Startseiten-Redirects → deaktiviert; 403/429/5xx → nur vermerkt; `LINK_CHECK=off` schaltet ab.
- Agent-Regeln ergänzen:
  - „Ist WebFetch nicht verfügbar (z.B. DNS-Fehler), darf ein **neuer** Eintrag nur aufgenommen werden, wenn das WebSearch-Snippet konkreten Preis **und** Datum zeigt. Ohne beides: nicht aufnehmen, im Bericht als ‚nicht verifizierbar – nicht aufgenommen' listen."
  - „Ziel: mindestens 25 aktive Einträge, davon mindestens 10 mit Deadline mehr als 30 Tage in der Zukunft."
  - „Kategorien mit weniger als 3 aktiven Einträgen bei der Recherche bevorzugen."
  - „Ab 1. Dezember gezielt Gewinnspiele mit Laufzeit bis Januar/Februar suchen."
  - Queue-Schema: optionales Feld `"entry_type": "formular" | "newsletter" | "konto" | "quiz" | "social"` – Art der Teilnahme; wird ab Phase 2 angezeigt, Agent pflegt es ab sofort.
- Abschnitt „Railway & Deployment": `ADMIN_KEY` bleibt; `LINK_CHECK` (optional) ergänzen.

- [ ] **Step 1:** Prüfen, dass nichts die Root-Dateien referenziert: `git grep -n "\.\./app.js\|\.\./style.css\|\.\./index.html"` und Dockerfile lesen. Erwartet: keine Treffer, Dockerfile kopiert nur `server/`, `public/`, `contests-queue.json`.
- [ ] **Step 2:** Root-Dateien löschen, `CLAUDE.md` anpassen.
- [ ] **Step 3:** `npm test` → PASS.
- [ ] **Step 4: Commit** – `chore: remove stale root copies, document sync, link check and agent rules`

---

### Abschluss

- [ ] `npm test` → alles PASS.
- [ ] `npm start` lokal, Startseite + Admin-Panel kurz durchklicken (Karten, Suche, Kategorien, Teilnahme, Admin-Login, Link-Spalte).
- [ ] Dem Nutzer berichten und **Push auf `main` (= Produktions-Deploy) erst nach Freigabe**. Nach dem Deploy prüfen: `curl …/api/contests` – die 8 Waisen (u.a. `gewinnarena.de/aktuelle-gewinnspiele/`, `your-berghaus.com/`) dürfen nicht mehr in `active` stehen.
