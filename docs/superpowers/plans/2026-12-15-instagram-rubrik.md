# Instagram-Rubrik + Qualitätsregeln – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin kann Instagram-Gewinnspiele in Sekunden eintragen; die Startseite zeigt sie in einer eigenen Rubrik; Agent-Regeln wechseln von „Menge" auf „Einfachheit".

**Architecture:** Additive Spalten `platform`, `ig_account`, `steps`. Eigener Admin-Endpunkt `POST /api/admin/contests/instagram` mit strenger Validierung (`server/instagram.js`). Frontend trennt die API-Liste nach `platform`; Darstellung der Schritte als reine Hilfsfunktion in `public/js/instagram.js` (testbar).

**Tech Stack:** Node 22, Express 4, better-sqlite3 12, `node:test`, Vanilla JS.

**Spec:** `docs/superpowers/specs/2026-12-15-instagram-rubrik-design.md`

## Global Constraints

- Migrationen additiv im try/catch-Muster in `server/db.js`: `platform TEXT NOT NULL DEFAULT 'web'`, `ig_account TEXT`, `steps TEXT`.
- Erlaubte Schritte (exakt): `follow`, `like`, `comment`, `tag1`. Anzeige-Texte: `follow` → „➕ Folgen", `like` → „❤ Liken", `comment` → „💬 Kommentieren", `tag1` → „👤 1 Person markieren".
- Instagram-URL nur Beitrag/Reel: `/^https:\/\/(www\.)?instagram\.com\/(p|reel)\/[A-Za-z0-9_-]+\/?(\?[^#]*)?$/`.
- Account: führendes `@` und Leerzeichen entfernen, dann `/^[A-Za-z0-9._]{1,30}$/`.
- Keine Instagram-Einbettung, kein Fremd-Skript; alle Werte durch `esc()`/`safeUrl()`.
- Rubrik-Überschrift (exakt): „📸 Instagram · in Sekunden dabei"; Button: „Auf Instagram öffnen →".
- Push auf `main` = Produktions-Deploy: erst nach Freigabe durch den Nutzer.

## Review Focus

1. **Profil-Link statt Beitrag** (`https://www.instagram.com/mediamarkt_de/`) → 400. → Test Task 1.
2. **Account mit `@` oder Leerzeichen** (`" @MediaMarkt_DE "`) → gespeichert als `@MediaMarkt_DE`; ungültige Zeichen → 400. → Test Task 1.
3. **Agent schreibt Instagram-URL in die Queue** → Sync überspringt sie. → Test Task 1.
4. **Instagram-Eintrag mit `is_favorite=1`** → erscheint weder als Favorit noch in der Hauptliste. → Test Task 3 (Filterfunktion).
5. **Kaputtes `steps`-JSON in der DB** → API liefert `steps: []` statt 500. → Test Task 1.

---

### Task 1: Server – Datenmodell, Endpunkt, Sync/Link-Check

**Files:**
- Create: `server/instagram.js`
- Modify: `server/db.js` (Migration), `server/routes/admin.js` (neuer Endpunkt vor `PUT /contests/:id`), `server/routes/contests.js` (Felder + `steps` parsen), `server/sync.js` (Instagram-URLs überspringen), `server/linkcheck.js` (nur `platform = 'web'`)
- Test: `test/instagram.test.js`, `test/sync.test.js`, `test/linkcheck.test.js`

**Interfaces:**
- Produces (`server/instagram.js`):
  - `IG_STEPS = ['follow', 'like', 'comment', 'tag1']`
  - `isInstagramPostUrl(url: string) -> boolean`
  - `normaliseAccount(raw: string) -> string|null` (ohne `@`; `null` wenn ungültig)
  - `validateInstagramContest(body) -> { error: string } | { value: { title, cat, deadline, value_eur, url, ig_account, steps: string[] } }`
    Fehlertexte (exakt): `'Bitte den Link zu einem Instagram-Beitrag oder Reel angeben.'`, `'Ungültiger Instagram-Account.'`, `'Mindestens einen Teilnahme-Schritt auswählen.'`, `'Bitte bestätigen, dass der Account verifiziert ist.'`, `'Titel, Kategorie und Teilnahmeschluss (JJJJ-MM-TT) sind Pflicht.'`. Unbekannte Schritte werden verworfen, Duplikate entfernt.
- `POST /api/admin/contests/instagram` → 201 `{ id }`; speichert `platform='instagram'`, `source='admin'`, `is_real=1`, `sponsor='@'+ig_account`, `description=''`, `icon='📸'`, `steps=JSON.stringify(steps)`.
- `GET /api/contests` liefert in `active` und `expired` zusätzlich `platform`, `ig_account`, `steps` (Array; `[]` bei `NULL`/kaputtem JSON).

- [ ] **Step 1: Failing tests** `test/instagram.test.js`:
  - `isInstagramPostUrl`: true für `https://www.instagram.com/p/DAbc123/`, `https://instagram.com/reel/Cx_9-z`, `https://www.instagram.com/p/DAbc123/?igsh=xyz`; false für `https://www.instagram.com/mediamarkt_de/`, `http://www.instagram.com/p/X/`, `https://evil.com/instagram.com/p/X`.
  - `normaliseAccount(' @MediaMarkt_DE ')` === `'MediaMarkt_DE'`; `normaliseAccount('media markt')` === `null`; `normaliseAccount('')` === `null`.
  - API (Server wie in `api.test.js` starten): gültiger POST → 201, DB-Zeile hat `platform='instagram'`, `source='admin'`, `sponsor='@mediamarkt_de'`, `steps='["like","comment"]'`.
  - POST mit Profil-Link → 400; ohne `verified: true` → 400; mit `steps: ['share']` → 400 (nach Verwerfen leer); ohne Auth → 401.
  - `GET /api/contests` → Instagram-Eintrag hat `platform: 'instagram'`, `steps: ['like','comment']`; Web-Eintrag hat `platform: 'web'`, `steps: []`.
  - Zeile mit `steps = '{kaputt'` → `GET /api/contests` 200, `steps: []`.
- [ ] **Step 2: Failing tests** in `test/sync.test.js`: `skips instagram urls from the queue` (`url: 'https://www.instagram.com/p/X/'` → nicht eingefügt, `skipped === 1`); in `test/linkcheck.test.js`: `does not probe instagram entries` (Instagram-Zeile per SQL anlegen, `fetchImpl` zählt Aufrufe → 0 für diese URL, `check_status` bleibt `null`).
- [ ] **Step 3:** `npm test` → neue Tests FAIL.
- [ ] **Step 4:** Implementieren.
- [ ] **Step 5:** `npm test` → PASS.
- [ ] **Step 6: Commit** `feat: instagram contests – data model, admin endpoint, sync/link-check exclusions`

---

### Task 2: Admin-Panel – Schnell-Formular

**Files:**
- Modify: `public/admin.html` (neue Karte „📸 Instagram-Gewinnspiel" direkt nach `#add-card`, gleiches Collapsible-Muster), `public/admin.js` (`addInstagramContest()`, `setupCollapsible('ig-card-toggle', 'ig-card')`)

**Felder (IDs):** `ig-url` (Beitrags-Link), `ig-account` (Account, Platzhalter `@mediamarkt_de`), `ig-title` (Gewinn), `ig-cat` (Kategorie, gleiche Optionen wie `f-cat`), `ig-deadline` (date), `ig-value` (number, optional), Checkboxen `ig-step-follow|like|comment|tag1` (Default: like + comment angehakt), `ig-verified` (Pflicht, Text: „Account ist verifiziert (blauer Haken geprüft)"), Button `btn-ig-add`, Meldung `ig-msg`.
- Erfolg: `✓ Instagram-Gewinnspiel erstellt (ID n)`, Formular leeren (Steps zurück auf Default).
- Fehler: Server-Fehlertext anzeigen.

- [ ] **Step 1:** Umsetzen.
- [ ] **Step 2:** `node --check public/admin.js`; Server lokal starten, `GET /admin.html` enthält `id="ig-card"`; per `curl` POST an Endpunkt mit Test-Key → 201 (Smoke). `npm test` → PASS.
- [ ] **Step 3: Commit** `feat(admin): quick form for Instagram contests`

---

### Task 3: Startseite – Rubrik

**Files:**
- Create: `public/js/instagram.js`
- Modify: `public/index.html` (Section `#ig-section` mit `.section-label` und `#ig-grid` zwischen `#favorites-section` und `.divider`; Script vor `app.js`), `public/app.js`, `public/style.css`, `public/sw.js` (Cache `gw-v6`, `/js/instagram.js` precachen)
- Test: `test/instagram-ui.test.js`

**Interfaces:**
- Produces (`public/js/instagram.js`, global + `module.exports`):
  - `IG_STEP_LABELS` (Mapping aus Global Constraints)
  - `stepLabels(steps: any) -> string[]` – nur bekannte Schritte, Reihenfolge wie `IG_STEPS`, Nicht-Array → `[]`
  - `splitByPlatform(list: object[]) -> { web: object[], instagram: object[] }` – fehlendes `platform` zählt als `web`
- `app.js`: `render()` und `renderFavorites()` nutzen nur `splitByPlatform(...).web`; neue `renderInstagram(list)` füllt `#ig-grid` mit `makeIgCard(c)` und blendet `#ig-section` aus, wenn leer (Instagram-Liste ignoriert Kategorie-/Suchfilter? **Nein** – sie folgt denselben Filtern, weil sie aus derselben API-Antwort kommt; ausgeblendet, wenn der Filter nichts übrig lässt).
- `makeIgCard(c)`: Account-Zeile `✓ @account`, Titel, Schritt-Chips, Restzeit (bestehendes `daysLabel`), Link-Button (`target="_blank" rel="noopener noreferrer"`), `makePartBtn(c)`.

- [ ] **Step 1: Failing tests** `test/instagram-ui.test.js`:
  - `stepLabels(['comment','like','share'])` → `['❤ Liken','💬 Kommentieren']`; `stepLabels(null)` → `[]`.
  - `splitByPlatform([{id:1},{id:2,platform:'instagram',is_favorite:1},{id:3,platform:'web'}])` → `web` ids `[1,3]`, `instagram` ids `[2]`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementieren (Styles: Karte im bestehenden Kartenstil, Akzent mit Instagram-Verlauf als dünne obere Kante, Chips wie `.card-cat`).
- [ ] **Step 4:** `npm test` → PASS; Server-Smoke: Instagram-Eintrag via Endpunkt anlegen, `GET /` liefert `id="ig-section"`, `/js/instagram.js` 200; DOM-Stub-Render von `makeIgCard` mit `<script>` im Titel → escaped.
- [ ] **Step 5: Commit** `feat: Instagram section on the homepage`

---

### Task 4: Agent-Regeln (CLAUDE.md)

- Ersetzen: Ziel-Zeile „mindestens 25 aktive Einträge …" und „Kategorien mit weniger als 3 … bevorzugen" durch **Einfachheits-Kriterien** (Spec, Webseiten-Teil) + „Lieber weniger Einträge als ein Eintrag, der die Kriterien verfehlt."
- `entry_type` wird Pflicht, erlaubt nur `formular` | `newsletter`.
- „Beim nächsten Lauf alle bestehenden Queue-Einträge gegen die Kriterien prüfen und entfernen, was nicht passt (Konto/App/Quiz/Rätsel/Umfrage/Kauf)."
- „Keine Instagram-Einträge in die Queue – Instagram pflegt der Admin."
- Dateistruktur: `server/instagram.js`, `public/js/instagram.js`; neuer Abschnitt „Instagram-Rubrik" (Kriterien Instagram-Teil, Admin-Formular, Link-Check/Sync ausgenommen).
- [ ] **Step 1:** Ändern. **Step 2:** `npm test` → PASS. **Step 3: Commit** `docs: simplicity-first agent rules and Instagram section`
