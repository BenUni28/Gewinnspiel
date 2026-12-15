# Gewinnspiele – Projektkontext für Claude

## Was ist das Projekt?

Ein täglich aktualisiertes Verzeichnis laufender Gewinnspiele aus Deutschland.
Benutzer können Gewinnspiele nach Kategorie filtern, suchen und direkt teilnehmen.
Die Seite ist kostenlos, werbefrei und ohne Registrierung nutzbar.

**Produktiv-URL:** Wird auf Railway deployed (automatisch bei Push auf `main`).
**GitHub:** https://github.com/BenUni28/Gewinnspiel
**Git-User:** BEN

---

## Tech-Stack

| Schicht     | Technologie                                      |
|-------------|--------------------------------------------------|
| Backend     | Node.js 22+, Express 4, better-sqlite3           |
| Sicherheit  | Helmet (CSP), express-rate-limit, trust proxy 1  |
| Datenbank   | SQLite (`data/contests.db`)                      |
| Frontend    | Vanilla JS + CSS (kein Framework), Space Grotesk |
| Deployment  | Railway (auto-deploy bei Push), Docker optional  |

---

## Dateistruktur

```
/
├── CLAUDE.md                  ← diese Datei
├── contests-queue.json        ← Warteschlange für neue Gewinnspiele (Agent schreibt hier)
├── link-check-report.md       ← Letzter Bericht des Agenten
├── public/
│   ├── index.html             ← SPA-Einstieg (Space Grotesk Font, Hero-Heading)
│   ├── style.css              ← Alle Stile (Dark Theme, CSS-Variablen)
│   ├── app.js                 ← Frontend-Logik (Karten, Favoriten, Filter)
│   ├── admin.html / admin.js  ← Admin-Panel (passwortgeschützt)
│   ├── js/escape.js           ← esc()/safeUrl() – PFLICHT für jeden dynamischen Wert in innerHTML
│   ├── js/instagram.js        ← Instagram-Rubrik: Schritt-Labels, Trennung web/instagram
│   ├── js/theme-init.js       ← Theme vor dem ersten Paint (CSP verbietet Inline-Skripte)
│   └── fonts/                 ← selbst gehostete Schriften (fonts.css + WOFF2)
├── server/
│   ├── index.js               ← Start: App + täglicher Link-Check
│   ├── app.js                 ← Express-App, CSP, Rate-Limiting, trust proxy
│   ├── db.js                  ← SQLite-Setup, Migrationen, Seed, ruft Queue-Sync beim Start
│   ├── sync.js                ← Queue-Sync (einfügen / aktualisieren / deaktivieren), isHttpUrl
│   ├── linkcheck.js           ← Täglicher serverseitiger Link-Check (nur platform='web')
│   ├── instagram.js           ← Validierung Instagram-Einträge (Beitrags-URL, Account, Schritte)
│   └── routes/
│       ├── contests.js        ← GET /api/contests (Filter: cat, q, active)
│       └── admin.js           ← Admin-API (Passwort aus .env: ADMIN_PASSWORD)
└── data/
    └── contests.db            ← SQLite-Datenbank (nicht im Git)
```

---

## Wichtige Konventionen

### Kategorien (cat-Werte)
```
reise | bargeld | auto | handy | gutschein | sport | mode | haus | beauty | lebensmittel
```
In der UI heißt `handy` → **Technik** (Mapping in `app.js` → `CATS`).

### Karten-Design
- Jede Kategorie hat ein Unsplash-Bild (definiert in `CAT_IMAGES` in `app.js`)
- Bilder: 480×180px, `object-fit: cover`, mit Hover-Zoom
- CSP muss `https://images.unsplash.com` in `imgSrc` erlauben

### Fonts
- **Space Grotesk** (Text, Logo) und **Playfair Display** (Hero-Überschrift), selbst gehostet unter `public/fonts/` (variable WOFF2, Latin-Subset)
- Keine Google-Fonts-Domains einbinden: CSP erlaubt nur `'self'` für Fonts (Datenschutz, keine IP-Übertragung an Google)

### Favoriten-Logik (renderFavorites in app.js)
- Favoriten setzt der Admin von Hand (Stern im Admin-Panel, `is_favorite = 1`), **maximal 3** (Server prüft)
- Nur Webseiten-Einträge: Instagram-Einträge können keine Favoriten sein (Server lehnt ab, kein Stern im Admin-Panel)
- Blaues Highlight (kein Gold), Badge "★ Favorit"

---

## Gewinnspiel-Qualitätskriterien

> **Grundsatz: Lieber wenige Einträge mit Qualität als viele.** Ein Eintrag, der ein Kriterium verfehlt, kommt nicht auf die Seite – auch wenn die Liste dadurch kurz wird.

### Einfachheit (Pflicht für jeden Webseiten-Eintrag)
- Teilnahme in **unter 1 Minute**: ein Formular ausfüllen oder nur die E-Mail-Adresse angeben
- **Kein Konto**, keine Registrierung mit Passwort, keine Mitgliedschaft (auch keine kostenlose)
- **Keine App**, **kein Quiz/Rätsel/Sudoku**, **keine Umfrage/Studie**, kein Foto-/Text-Einsenden, kein Kassenbon
- Gewinn ist **konkret benannt**

Ein Eintrag darf in die Queue (`contests-queue.json`) NUR wenn er die Einfachheit erfüllt UND:

| Kriterium | Details |
|-----------|---------|
| ✅ Kostenlos | Keine Kaufpflicht, kein kostenpflichtiges Abo |
| ✅ Newsletter-Anmeldung OK | Nur E-Mail-Adresse angeben ist erlaubt |
| ✅ Aktiv | Deadline in der Zukunft |
| ✅ Direkte URL | Pfad zur spezifischen Gewinnspiel-Teilnahmeseite (siehe URL-Regeln unten) |
| ✅ Seriös | Bekannter Veranstalter oder etabliertes Portal |
| ❌ Kaufzwang | z.B. Los kaufen (Postcode Lotterie) → NICHT aufnehmen |
| ❌ Mitgliedschaft / Konto | Jede Mitgliedschaft oder jedes Kundenkonto erforderlich (auch kostenlos) → NICHT aufnehmen |
| ❌ Drittanbieter-Aggregatoren | URL darf NICHT von einer fremden Gewinnspiel-Seite stammen — nur direkte URLs des Veranstalters |

### Geblockte Domains (Queue-Import)
URLs mit diesen Präfixen werden beim Import automatisch übersprungen (`server/sync.js` → `BLOCKED_URL_PREFIXES`). Ebenso jede URL, die nicht mit `http://` oder `https://` beginnt:
- `https://www.einfach-sparsam.de` — Drittanbieter-Aggregator, nicht der direkte Veranstalter

---

## URL-Pflichtprüfung (für JEDEN neuen Eintrag zwingend)

### Schritt-für-Schritt-Prüfung (alle Schritte obligatorisch, kein Überspringen)

1. **URL mit WebFetch abrufen** — immer zuerst, kein Hinzufügen ohne Versuch
2. **HTTP 200 → Inhalt prüfen:** Die Seite muss das spezifische Gewinnspiel beschreiben (konkreter Preis, Teilnahmeschluss, Teilnahme-Button oder -Formular). Listet die Seite mehrere verschiedene Gewinnspiele, ist es eine Übersichtsseite → **ABLEHNEN**, nach der spezifischen Unterseite suchen.
3. **HTTP 403 → Snippet-Pflicht:** WebSearch `"[exakter Gewinnspiel-Titel]" site:[domain.de]` ausführen. Zeigt das Ergebnis-Snippet den konkreten Preis und ein Datum? Wenn ja: OK. Wenn nein oder unklar → **ABLEHNEN**.
4. **HTTP 404 oder Redirect zur Startseite → sofort ABLEHNEN.**
5. **Generischer Pfad (s. unten) → ABLEHNEN**, auch wenn der Abruf technisch erfolgreich war.
6. **WebFetch nicht verfügbar** (z.B. DNS-Fehler, Netzwerk geblockt): Ein **neuer** Eintrag darf nur aufgenommen werden, wenn das WebSearch-Snippet konkreten Preis **und** Datum zeigt. Ohne beides: **nicht aufnehmen**, im Bericht als „nicht verifizierbar – nicht aufgenommen" listen.

### Abgelehnte URL-Muster

Eine URL wird abgelehnt, wenn die **Seite selbst** keinen konkreten Bezug zu einem spezifischen Gewinnspiel herstellt:

| Muster | Ablehnungsgrund |
|--------|-----------------|
| Startseite des Anbieters (`/`, `/de/`, `/home`) | Kein Gewinnspiel-Kontext |
| Generische Übersichtsseite mit mehreren Gewinnspielen (`/gewinnspiele`, `/aktionen`) | Kein spezifisches Angebot |
| Generische Newsletter-Anmeldeseite **ohne Erwähnung des konkreten Gewinns** | Nutzer weiß nicht, was er gewinnt |
| Produkt-/Shop-Seite ohne Gewinnspiel-Kontext | Falsches Ziel |

**Wichtig — Newsletter-Anmeldung als Teilnahmeweg ist völlig OK**, solange die Seite den konkreten Preis und das Gewinnspiel erklärt. Das Kriterium ist nicht „Newsletter-Seite ja/nein", sondern: **Sieht der Nutzer auf dieser Seite sofort, was er gewinnen kann?**

### Was eine akzeptierte URL leisten muss

- Der Nutzer sieht auf der Seite **konkret, was er gewinnen kann** (Preis, Gewinnbeschreibung)
- Die Seite beschreibt **dieses eine spezifische Gewinnspiel**, nicht eine Auswahl vieler
- Es gibt eine direkte Teilnahmemöglichkeit (Formular, Button, oder Anmeldemaske)

### Konkrete Beispiele

**✅ Akzeptiert — auch wenn Teilnahme per Newsletter:**
```
https://www.engbers.com/landingpage/gewinnspiel              ← Landing Page mit Preis-Info
https://aida.de/buchung/aktionen/gewinnspiele/monatsgewinnspiel  ← spezifisches Spiel
https://gewinnspiel.mein-ferrero.de/loyalty-gewinnspiel      ← dedizierte Subdomain
https://aktion-mensch-newsletter.de/?cid=21368&wid=14734     ← spezifische Kampagne
https://www.adac.de/newsletter-gewinnspiel-mercedes/         ← nennt konkret den Preis
```

**❌ Abgelehnt:**
```
https://www.ikea.com/de/de/                               ← Startseite, kein Gewinnspiel-Bezug
https://www.tchibo.de/c/subscribenewsletter               ← generische Anmeldung, kein Preis genannt
https://www.esso.de/de-de/newsletter                      ← generische Anmeldung, kein Preis genannt
https://www.dm.de/neu/gewinnspiele                        ← Übersicht vieler Gewinnspiele
https://www.essen-und-trinken.de/gewinnspiele             ← Übersicht vieler Gewinnspiele
```

### Umgang mit nicht-auffindbaren spezifischen URLs

Wenn für ein Gewinnspiel keine spezifische Unterseite existiert (nur Startseite oder Übersichtsseite erreichbar):
→ Den Eintrag **weglassen**. Kein Eintrag ist besser als ein Link, der Nutzer auf die falsche Seite führt.

---

## Queue-Workflow (Agent → Produktion)

1. Agent schreibt `contests-queue.json` (mergt mit bestehenden Einträgen)
2. Agent pusht auf `main`
3. Railway erkennt den Push → baut + deployed automatisch
4. Beim Start synchronisiert `server/sync.js` die Queue mit SQLite (Abgleich per Titel):
   - neue Titel werden eingefügt, bestehende **aktualisiert** (URL, Deadline, `draw_date`, Beschreibung, Wert …)
   - **Einträge, die nicht mehr in der Queue stehen, werden deaktiviert** — Entfernen aus der Queue nimmt den Eintrag also offline
   - Im Admin-Panel angelegte, bearbeitete oder deaktivierte Einträge (`source = 'admin'`) fasst der Sync nie an
   - Eine leere oder ungültige Queue deaktiviert **nichts**
   - Ein vom Server-Link-Check als tot markierter Eintrag wird nur reaktiviert, wenn sich seine URL ändert
5. Gleicher Titel mehrfach in der Queue → das erste Vorkommen gilt

**Wichtig:** Der Agent kann Railway nicht direkt ansprechen. Nur Git-Push → Auto-Deploy.

### Queue-JSON-Schema (Felder pro Eintrag)

```jsonc
{
  "title":       "Titel des Gewinnspiels",
  "cat":         "sport",          // reise|bargeld|auto|handy|gutschein|sport|mode|haus|beauty|lebensmittel
  "sponsor":     "Veranstalter",
  "deadline":    "2026-06-01",     // ISO-Datum: letzter Teilnahmetag
  "draw_date":   "15.06.2026",     // Auslosungs-/Gewinner-Bekanntgabedatum (Freitext, optional)
  "description": "Kurze Beschreibung",
  "url":         "https://…",
  "is_real":     1,                // 1 = echtes Gewinnspiel, 0 = Demo
  "value_eur":   999,              // Gewinnwert in €, null wenn nicht angegeben
  "entry_type":  "formular"        // PFLICHT: formular|newsletter – alles andere ist nicht einfach genug und kommt nicht in die Queue
}
```

### Auslosungsdatum recherchieren (`draw_date`)

**Für jeden neuen Eintrag** muss der Agent aktiv nach dem Auslosungsdatum suchen:
1. Öffne die Teilnahmeseite (url) und suche nach Begriffen wie:
   - „Auslosung", „Auslosungsdatum", „Gewinner werden", „Bekanntgabe der Gewinner",
   - „ermittelt am", „wird bekannt gegeben", „Los wird gezogen", „Ziehung"
2. Prüfe die **Teilnahmebedingungen** der Seite (oft verlinkt als „TnB", „AGB", „Teilnahmebedingungen")
3. Wenn ein konkretes Datum gefunden: trage es als Freitext ein (z.B. `"15.06.2026"` oder `"Juni 2026"`)
4. Wenn nur eine vage Aussage: trage sie sinnvoll gekürzt ein (z.B. `"nach Teilnahmeschluss"`)
5. Wenn nichts gefunden: Feld weglassen (wird als `null` importiert und in der UI als „nicht angegeben" angezeigt)

---

## Railway & Deployment

- `app.set('trust proxy', 1)` ist gesetzt — nötig wegen Railway's Load Balancer (X-Forwarded-For)
- Ohne `trust proxy` wirft `express-rate-limit` einen `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` Fehler
- Umgebungsvariablen in Railway: `PORT` (auto), `ADMIN_KEY`, optional `LINK_CHECK=off` (schaltet den Server-Link-Check ab)

### Server-Link-Check (`server/linkcheck.js`)

- Läuft 60 s nach dem Start und danach alle 24 h, prüft jeden aktiven echten Eintrag (5 parallel, 10 s Timeout)
- **404/410** oder **Redirect auf die Startseite derselben Domain** → beim ersten Mal nur `suspect:…` (bleibt online), beim **zweiten Befund in Folge** deaktiviert (`dead:…`). Jedes andere Ergebnis setzt den Verdacht zurück.
- Kein Startseiten-Redirect, wenn die Gewinnspiel-URL selbst schon auf der Domain-Wurzel liegt oder das Ziel Parameter (`?…`) trägt
- **403/429/5xx/Timeout/Netzfehler** → nur vermerkt (`unknown:…`), Eintrag bleibt online (Bot-Schutz ist häufig)
- Ergebnis steht im Admin-Panel in der Spalte „Link"

---

## Geplanter Agent (Remote Trigger)

**ID:** `trig_017VN6w4veceMx324HHUXrJa`
**Name:** Gewinnspiele-Aktualisierung & Linkpruefung
**Zeitplan:** Alle 3 Tage, 7:00 Uhr UTC (= 9:00 Uhr Europe/Berlin)
**Verwaltung:** https://claude.ai/code/scheduled

Der Agent:
1. Recherchiert **bis zu** 10 neue kostenlose Gewinnspiele (auch 0 ist ein gutes Ergebnis, wenn nichts die Kriterien erfüllt) inkl. `draw_date` (Auslosungsdatum aus den TnBs) und `entry_type`
   - **Nur Einträge, die die Einfachheit erfüllen** (s. Qualitätskriterien) – lieber 2 gute als 10 mittelmäßige; keine Mindestanzahl
   - **Keine Instagram-Einträge** – Instagram pflegt der Admin (Queue-Sync überspringt `instagram.com`-URLs)
   - Ab 1. Dezember gezielt Gewinnspiele mit Laufzeit bis Januar/Februar suchen (Adventskalender enden alle am 24.–26.12.)
2. Prüft alle URLs in der Queue — für jede URL: WebFetch + Inhaltsprüfung nach den URL-Pflichtregeln (s.o.)
3. Entfernt: abgelaufene, kostenpflichtige, defekte, generische/Homepage-URLs **und alle Einträge, die die Einfachheit verfehlen** (Konto, App, Quiz/Rätsel, Umfrage, Einsenden). Bestehende Einträge ohne `entry_type` beim nächsten Lauf prüfen:
   - Teilnahme eindeutig einfach → `entry_type` ergänzen
   - Teilnahme **eindeutig nicht** einfach (Seite oder Snippet zeigt Konto/App/Quiz/Rätsel/Umfrage/Einsenden) → entfernen, Status ❌ NICHT EINFACH
   - **Unklar** (z.B. 403 und das Snippet sagt nichts zur Teilnahme) → **behalten**, `entry_type` weglassen, im Bericht als „⚠️ Teilnahme unklar" listen. Nie auf Verdacht entfernen.
4. Pusht `contests-queue.json` + `link-check-report.md` + **`agent-reports/YYYY-MM-DD.md`** (Pflicht, s.u.)
5. Sendet Abschluss-Benachrichtigung via ntfy.sh (s. unten)

### Agent-Bericht speichern (PFLICHT bei jedem Lauf)

**Am Ende jedes Laufs** eine Datei in `agent-reports/` anlegen:
- Dateiname: `agent-reports/YYYY-MM-DD.md` (heutiges ISO-Datum, z.B. `2026-05-16.md`)
- Inhalt: **identisch** mit dem, was in `link-check-report.md` geschrieben wird
- Beides pushen — so entsteht eine vollständige History im Ordner
- Die Admin-Seite liest diesen Ordner und zeigt alle Berichte sortiert nach Datum an

### Link-Check Statuswerte

| Status | Bedeutung | Aktion |
|--------|-----------|--------|
| ✅ OK | URL erreichbar, Inhalt bestätigt spezifisches Gewinnspiel | Behalten |
| ⚠️ Nicht verifizierbar (403) | URL gibt 403, aber Snippet bestätigt korrektes Gewinnspiel bei einer bekannten Marke | Behalten |
| ❌ HOMEPAGE | URL zeigt auf Startseite oder generische Übersichtsseite — kein spezifisches Gewinnspiel | **ENTFERNEN** |
| ❌ NEWSLETTER-ONLY | URL ist reine Newsletter-Anmeldeseite ohne Gewinnspiel-Bezug | **ENTFERNEN** |
| ❌ DEFEKT | URL gibt 404, ist abgelaufen oder Deadline überschritten | **ENTFERNEN** |
| ❌ KOSTENPFLICHTIG | Kaufzwang oder Pflichtmitgliedschaft entdeckt | **ENTFERNEN** |
| ❌ NICHT EINFACH | Teilnahme verlangt nachweislich Konto, App, Quiz/Rätsel, Umfrage oder Einsenden | **ENTFERNEN** |
| ⚠️ Teilnahme unklar | Teilnahmeweg nicht prüfbar (z.B. 403 ohne aussagekräftiges Snippet) | Behalten, ohne `entry_type` |

---

## Abschluss-Benachrichtigung (ntfy.sh)

Am Ende **jedes** Agent-Laufs eine Push-Nachricht senden:

**Topic:** `NTFY_TOPIC_HIER_EINTRAGEN`

```
WebFetch POST https://ntfy.sh/NTFY_TOPIC_HIER_EINTRAGEN
Headers:
  Title: Gewinnspiele-Update
  Priority: 3
  Tags: trophy
Body (einzeilig):
  "✅ Lauf abgeschlossen · Neu: X · Entfernt: X · Gesamt: X aktive Einträge"
```

Der Agent ersetzt `X` mit den tatsächlichen Zahlen aus dem Lauf.

---

## Instagram-Rubrik

Eigene Rubrik „📸 Instagram · in Sekunden dabei" auf der Startseite. Einträge kommen **nur über das Admin-Panel** (Karte „📸 Instagram-Gewinnspiel"), nie über die Queue.

Aufnahme nur, wenn:
- Account **verifiziert** (blauer Haken) und von einer bekannten Marke/einem Händler
- Teilnahme nur **folgen / liken / kommentieren**, höchstens **1 Person markieren**
- Gewinn und Teilnahmeschluss stehen im Beitrag
- kein DM-Kontakt, kein externer Link

Technik: `platform = 'instagram'`, `ig_account`, `steps` (JSON: `follow|like|comment|tag1`); Endpunkt `POST /api/admin/contests/instagram` (`server/instagram.js` validiert). Link-Check prüft Instagram-Einträge nicht. Sie erscheinen nicht in der Hauptliste und nicht als Favoriten.

---

## Admin-Panel

- Erreichbar unter `/admin.html`
- Passwort in `.env` → `ADMIN_PASSWORD`
- Passwort: `.env` → `ADMIN_KEY=...` (nicht ADMIN_PASSWORD!)
- Funktionen: Gewinnspiele aktivieren/deaktivieren, neue hinzufügen, löschen
