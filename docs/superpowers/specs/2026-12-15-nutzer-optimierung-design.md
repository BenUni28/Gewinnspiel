# Nutzer-Optimierung Gewinnspiele – Design

**Datum:** 15.12.2026
**Stand der Analyse:** Commit `50beeb5`, Live-API `gewinnspiel-production.up.railway.app` am 15.12.2026
**Gewählter Weg:** A – erst Vertrauen, dann Komfort, dann Reichweite

---

## 1. Ziel und Warum

Die Seite soll für **Besucher** optimiert werden: Wer auf der Seite landet, findet schnell ein passendes, **echtes und laufendes** Gewinnspiel, versteht sofort was es zu gewinnen gibt und wie viel Aufwand die Teilnahme ist, und hat einen Grund wiederzukommen.

Das zentrale Versprechen der Seite ist „geprüft, kostenlos, direkt verlinkt". Aktuell bricht die Seite dieses Versprechen an mehreren Stellen (siehe Befunde). Deshalb kommt Vertrauen vor Komfort und Komfort vor Reichweite: Mehr Besucher auf eine Seite mit toten Links zu schicken, schadet mehr als es nützt.

### Erfolg sieht so aus

- Kein live angezeigter Eintrag verstößt gegen die Qualitätsregeln aus `CLAUDE.md` (keine Startseiten, keine Übersichtsseiten, keine abgelaufenen).
- Auf jeder Karte ist auf einen Blick erkennbar: **Was** gewinne ich, **wie viel** ist es wert, **bis wann**, **wie aufwendig** ist die Teilnahme.
- Es gibt zu jeder Zeit mindestens ~25 aktive Einträge, auch nach saisonalen Wellen (Advent).
- Die Startseite lädt auf Mobilgeräten schnell (Hero-Bilder zusammen < 300 KB).
- Jedes Gewinnspiel hat eine eigene, teilbare und von Google indexierbare Seite.

---

## 2. Befunde (Ausgangslage)

| # | Bereich | Befund | Beleg |
|---|---------|--------|-------|
| B1 | Inhalt | Einträge, die der Agent aus der Queue entfernt, bleiben live aktiv. Live sind 8 solcher Waisen, u.a. `gewinnarena.de/aktuelle-gewinnspiele/` (Übersichtsseite) und `your-berghaus.com/` (Startseite). | `server/db.js:225` – Import fügt nur neue Titel ein, deaktiviert/aktualisiert nie |
| B2 | Inhalt | Korrekturen am bestehenden Queue-Eintrag (URL, Deadline, `draw_date`) kommen nie in der DB an. | Gleiche Stelle, Duplikat-Check per Titel → `continue` |
| B3 | Inhalt | Der Agent kann keine Seiten abrufen („WebFetch extern vollständig geblockt (DNS ENOTFOUND)"). 24 von 44 Einträgen „nicht verifizierbar". Die URL-Pflichtprüfung aus `CLAUDE.md` greift praktisch nicht. | `agent-reports/2026-12-13.md` |
| B4 | Inhalt | Saisonaler Einbruch: 41 von 55 aktiven Einträgen enden bis 31.12., danach ~14. Kategorien unausgewogen (Reise 17, Bargeld 1). | Live-API |
| B5 | UX | Kein Favorit gesetzt → Favoriten-Bereich versteckt, Hero-CTA „Jetzt Gewinnspiele entdecken" springt zu `#favorites-section`, der unsichtbar ist. | Live-API, `public/index.html` |
| B6 | UX | Gewinnwert wird auf Karten nicht mehr angezeigt. 25 von 49 Queue-Einträgen haben keinen `value_eur`. | `public/app.js` (Diff seit Mai) |
| B7 | UX | Teilnahme-Markierung dauert durch Animation 1,1 s Wartezeit + bis zu 3 s Overlay. Kein `prefers-reduced-motion`. | `public/app.js` `makePartBtn`, `animateCardEntrance` |
| B8 | UX | Suche fragt bei jeder Eingabe den Server; Rate-Limit 100 Req/15 min gilt für alle `/api`-Aufrufe. Startseite lädt `/api/contests` doppelt. | `public/app.js`, `server/app.js` |
| B9 | UX | Hero-Karussell zeigt Markennamen („Mercedes AMG", „Apple Watch"), unabhängig davon, ob es aktuell so ein Gewinnspiel gibt. | `public/js/hero.js` |
| B10 | Technik | `public/images/kopfhoerer.png` ist 4,8 MB, alle Hero-Bilder zusammen 5 MB. | `public/images/` |
| B11 | Sicherheit | Titel, Beschreibung, Sponsor und URL werden ungeschützt per `innerHTML` bzw. in `href` eingesetzt (XSS, `javascript:`-URLs). Gilt für `app.js` und `admin.js`. | `public/app.js` `makeCard`, `makeFavCard`, `makeExpiredCard`, `renderParticipations` |
| B12 | Technik/Recht | Sponsor-Logos von `logo.clearbit.com` – Dienst antwortet nicht, steht nicht in der Datenschutzerklärung. Google Fonts wird extern geladen (in DE abmahnrelevant). | `public/app.js` `addSponsorLogo`, `public/datenschutz.html` |
| B13 | Technik | Veraltete Dubletten `app.js`, `style.css`, `index.html` im Projekt-Root. Sitemap enthält nur 3 statische Seiten. | Repo-Root, `public/sitemap.xml` |
| B14 | A11y | Toggle „Kürzlich abgelaufen" ist ein `div` (nicht per Tastatur bedienbar), Profil-Modal ohne Fokus-Falle/Escape. | `public/index.html` |

---

## 3. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**
- Live-Daten spiegeln exakt den geprüften Stand der Queue.
- Karten beantworten Was / Wert / Frist / Aufwand ohne Klick.
- Schnelles Finden: Sortierung, Filter nach Aufwand, Suche ohne Wartezeit.
- Wiederkehr belohnen: „Neu"-Kennzeichnung, „seit deinem letzten Besuch".
- Gefunden werden: eigene Seite pro Gewinnspiel, dynamische Sitemap.

**Nicht-Ziele (in diesem Vorhaben)**
- Kein Redesign des Look & Feel (Farben, Typografie, Hero-Layout bleiben).
- Keine Benutzerkonten, kein Login, keine serverseitige Speicherung von Nutzerdaten.
- Kein E-Mail-Newsletter und keine serverseitigen Web-Push-Nachrichten.
- Kein Framework-Wechsel (bleibt Vanilla JS + Express + SQLite).
- Keine eigene Domain (wäre sinnvoll, ist aber eine Entscheidung außerhalb des Codes; siehe §8).

**Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch funktioniert)**
- Mehr Einträge auf Kosten der Qualität (z.B. Aggregator- oder Übersichtsseiten, um die Zahl zu halten).
- Werbung, Tracking oder Drittanbieter-Skripte, die das Versprechen „werbefrei, ohne Registrierung" brechen.
- Animationen oder Effekte, die den Weg zur Teilnahme verlangsamen.
- Hero oder Texte, die Gewinne versprechen, die aktuell nicht im Angebot sind.

---

## 4. Ansätze (Entscheidung)

| Ansatz | Kern | Abwägung |
|--------|------|----------|
| **A – Vertrauen → Komfort → Reichweite** ✅ | Erst Datenqualität + Sicherheit, dann Karten/Filter/Performance, dann Detailseiten/SEO/Wiederkehr | Neue Besucher treffen auf eine Seite, die hält, was sie verspricht. Reichweite wächst erst in Phase 3. |
| B – Reichweite zuerst | Detailseiten + SEO zuerst | Schnell mehr Besucher, die aber auf tote/falsche Links treffen → Vertrauensverlust. |
| C – Redesign | Neues visuelles Konzept | Design ist neu und stimmig; die Schwächen liegen in Daten und Bedienung. |

**Gewählt: A** (Entscheidung des Nutzers am 15.12.2026).

---

## 5. Design im Detail

### Phase 1 – Vertrauen (Daten, Sicherheit, Agent)

**1.1 Queue ist die Wahrheit (behebt B1, B2)**
- Neue Spalte `source TEXT NOT NULL DEFAULT 'queue'` in `contests` (`'queue'` | `'admin'`). Einträge über `POST /api/admin/contests` bekommen `'admin'`.
- Import in `createDb` wird zum **Sync**:
  - Titel in Queue, nicht in DB → einfügen (wie bisher, inkl. Blocklist).
  - Titel in Queue und DB → `url`, `deadline`, `draw_date`, `description`, `value_eur`, `cat`, `sponsor`, neue Felder aktualisieren; `active` auf 1, sofern Deadline in der Zukunft.
  - DB-Eintrag mit `source = 'queue'`, `active = 1`, dessen Titel **nicht** in der Queue steht → `active = 0`.
  - Admin-Einträge (`source = 'admin'`) werden vom Sync nie angefasst.
  - Ist die Queue-Datei leer, fehlt sie oder ist ungültiges JSON → **nichts deaktivieren** (Schutz vor Totalverlust durch einen kaputten Agent-Lauf).
- Migration: Bestehende Zeilen erhalten `'queue'` (Default). Damit werden die 8 Waisen beim nächsten Deploy deaktiviert. *(Geprüft: Alle 8 aktuellen Waisen standen laut Git-Historie früher in der Queue, stammen also vom Agent. Annahme: In Produktion gibt es keine wichtigen manuell angelegten Einträge. Falls doch, können sie im Admin-Panel wieder aktiviert werden; nach Phase 1 bleiben sie dann dauerhaft erhalten, wenn ihr `source` auf `'admin'` gesetzt wird – dafür bekommt das Admin-Panel beim Bearbeiten/Aktivieren automatisch `source = 'admin'`.)*
- Ergebnis des Syncs wird geloggt: `Sync: +X neu, ~Y aktualisiert, −Z deaktiviert`.

**1.2 Sicheres Rendern (behebt B11)**
- Eine Hilfsfunktion `esc()` für Text und `safeUrl()` für Links (nur `http:`/`https:`, sonst `#`) in `app.js` und `admin.js`. Alle dynamischen Werte in `innerHTML`-Templates laufen darüber.
- Zusätzlich serverseitig: Queue-Import und Admin-API lehnen URLs ab, die nicht mit `https://` oder `http://` beginnen.

**1.3 Agent wieder prüffähig machen (behebt B3)**
- Ursache: Die Cloud-Umgebung des geplanten Agents hat eingeschränkten Netzwerkzugang. Lösung außerhalb des Codes: In den Einstellungen der Umgebung des Triggers `trig_017VN6w4veceMx324HHUXrJa` den Netzwerkzugriff auf „vollen Zugriff" stellen (claude.ai/code → Environment). Dies muss der Nutzer selbst tun.
- Ergänzend im Code: **Serverseitiger Link-Check** in der App (Railway hat freien Netzzugang). Einmal täglich (beim Start + `setInterval` 24 h) für jeden aktiven Eintrag `fetch(url, { redirect: 'manual' })` mit Timeout 10 s und Browser-User-Agent:
  - 404/410 → Eintrag `active = 0`, Grund in neuer Spalte `check_status` speichern.
  - Redirect auf Pfad `/` oder `/de/` derselben Domain → `active = 0` (Startseiten-Redirect).
  - 403/429/5xx/Timeout → nichts ändern, nur `check_status` speichern (Bot-Schutz ist häufig).
  - Ergebnisse im Admin-Panel als Spalte sichtbar.
- Agent-Regeln in `CLAUDE.md` ergänzen: Wenn WebFetch nicht verfügbar ist, darf ein **neuer** Eintrag nur aufgenommen werden, wenn das Snippet Preis **und** Datum zeigt; Einträge ohne Bestätigung werden als „nicht verifizierbar" markiert statt aufgenommen.

**1.4 Saisonale Lücke schließen (behebt B4)**
- Agent-Regeln in `CLAUDE.md` ergänzen:
  - Ziel: mindestens 25 aktive Einträge, davon mindestens 10 mit Deadline > 30 Tage.
  - Bei Recherche Kategorien mit < 3 aktiven Einträgen bevorzugen.
  - Ab 1. Dezember gezielt Januar/Februar-Gewinnspiele suchen.
- Neues Queue-Feld `entry_type` (siehe 2.2) wird vom Agent ab sofort gepflegt.

**1.5 Aufräumen (B12, B13)**
- Root-Dubletten `app.js`, `style.css`, `index.html` löschen.
- Clearbit-Logo-Badge entfernen (Dienst tot, nicht in Datenschutzerklärung).
- Google Fonts (Space Grotesk, DM Serif Display) als WOFF2 unter `public/fonts/` selbst hosten; CSP und Datenschutzerklärung entsprechend anpassen.

### Phase 2 – Komfort (Karten, Finden, Tempo)

**2.1 Karten zeigen das Wichtige**
- Gewinnwert wieder anzeigen. Ohne `value_eur`: kein „– (kostenfrei)", sondern das Feld weglassen; Titel trägt den Gewinn.
- „Neu"-Badge für Einträge mit `created_at` < 3 Tage.
- „Endet heute / morgen" deutlich hervorheben (bestehende `urgent`-Logik, ≤ 2 Tage zusätzlich rot).

**2.2 Aufwand der Teilnahme**
- Neues Feld `entry_type` (Queue + DB + Admin-Formular), Werte: `formular` | `newsletter` | `konto` | `quiz` | `social`.
- Anzeige als kleines Label auf der Karte (z.B. „📝 Formular", „✉️ Newsletter", „👤 Konto nötig").
- Fehlt das Feld → kein Label.

**2.3 Finden**
- Alle aktiven + abgelaufenen Einträge **einmal** laden (`/api/contests` ohne Filter), Filtern/Suchen/Sortieren im Browser. Kein Server-Call pro Tastendruck, kein doppelter Fetch. API-Filterparameter bleiben für Kompatibilität bestehen.
- Sortierung (Dropdown neben der Suche): „Endet bald" (Standard), „Höchster Wert", „Neueste".
- Filter-Chips für `entry_type` (z.B. „Ohne Konto").
- Kategorie-Buttons zeigen die Anzahl (`Reise 17`); leere Kategorien werden ausgegraut.
- Filter-/Sortierzustand in der URL (`?cat=reise&sort=wert`), damit Links teilbar sind und Zurück funktioniert.

**2.4 Favoriten nie leer (behebt B5)**
- Manuell gesetzte Favoriten (`is_favorite`) haben Vorrang.
- Sind es weniger als 3, wird automatisch aufgefüllt: höchster `value_eur` unter Einträgen mit Deadline ≥ 3 Tage, max. einer pro Kategorie.
- Hero-CTA zeigt auf `#favorites-section`, das damit immer existiert.
- `CLAUDE.md`-Abschnitt „Favoriten-Logik" wird an das tatsächliche Verhalten angepasst.

**2.5 Teilnahme ohne Wartezeit (behebt B7)**
- Markierung „Teilgenommen" sofort speichern und Button-Zustand sofort umschalten; Animation läuft parallel und ist kürzer (≤ 600 ms).
- Bei `prefers-reduced-motion: reduce` keine Overlay-Animation.
- Klick auf „Jetzt teilnehmen" bietet nach Rückkehr auf die Seite (Event `visibilitychange`) einen kleinen Hinweis „Hast du teilgenommen? ✓ Ja" an, statt dass man den Button suchen muss.

**2.6 Tempo (behebt B10)**
- Hero-Bilder nach WebP konvertieren, max. 600 px Breite, Ziel < 60 KB je Bild; `<picture>` mit PNG-Fallback ist nicht nötig (WebP-Support ausreichend).
- Hero-Karussell-Texte ohne Markennamen: Kategorien statt Produkte („Autos", „E-Bikes", „Reisen", „Technik", „Audio") (behebt B9).
- Service-Worker-Cache-Version erhöhen, `/js/hero.js` und Fonts in Precache aufnehmen.

**2.7 Barrierefreiheit (behebt B14)**
- „Kürzlich abgelaufen"-Toggle als `<button>` mit `aria-expanded`.
- Modal: Fokus beim Öffnen ins erste Feld, Escape schließt, Fokus zurück zum Auslöser.
- Alle Icon-Buttons mit `aria-label`.

### Phase 3 – Reichweite und Wiederkehr

**3.1 Detailseite pro Gewinnspiel**
- Route `GET /gewinnspiel/:id-:slug` (Slug aus Titel), serverseitig gerendertes HTML aus einer Vorlage (kein Framework, Template-String in Node mit Escaping).
- Inhalt: Titel, Gewinn, Wert, Frist, Auslosung, Aufwand, Veranstalter, Beschreibung, großer Button „Zum Gewinnspiel beim Veranstalter", „Teilgenommen"-Button (nutzt `app.js`-Logik), 3 ähnliche Gewinnspiele derselben Kategorie.
- Eigener `<title>`, Meta-Description, Open-Graph-Tags (Kategoriebild), Canonical.
- Abgelaufene Einträge: Seite bleibt erreichbar mit Hinweis „Abgelaufen am …" und Links zu aktiven Alternativen (kein 404, damit geteilte Links nicht ins Leere führen). Nach 90 Tagen → 410.
- Kartentitel auf der Startseite verlinken auf die Detailseite; „Jetzt teilnehmen" bleibt direkter Link zum Veranstalter.
- Teilen-Button (Web Share API, Fallback: Link kopieren).

**3.2 Sitemap**
- `GET /sitemap.xml` dynamisch: Startseite, Rechtliches, alle aktiven Detailseiten mit `lastmod`. Statische `public/sitemap.xml` entfällt.

**3.3 Wiederkehr belohnen**
- `localStorage`-Zeitstempel des letzten Besuchs; Hinweisleiste „X neue Gewinnspiele seit deinem letzten Besuch" mit Filter-Klick.
- „Neu"-Badge (aus 2.1) zusätzlich für alles seit dem letzten Besuch.
- Bestehende lokale Fristerinnerungen bleiben; Hinweis im UI, dass sie nur bei geöffneter Seite/installierter App greifen.

---

## 6. Rahmenbedingungen

- Deployment ausschließlich über Push auf `main` → Railway. Jede Phase muss einzeln deploybar sein und darf die laufende Seite nicht brechen.
- Der Agent arbeitet nur über `contests-queue.json`; neue Felder (`entry_type`) müssen optional sein, alte Queue-Einträge ohne sie funktionieren weiter.
- SQLite-Migrationen nur additiv (`ALTER TABLE ADD COLUMN` im bestehenden try/catch-Muster).
- CSP bleibt strikt (`scriptSrc 'self'`); keine Inline-Skripte auf neuen Seiten. Achtung: `index.html` hat bereits ein Inline-Skript für den Theme-Wechsel – das wird durch die CSP blockiert und sollte in eine Datei wandern.
- Tests mit `node --test`; neue Logik (Sync, Escaping, Favoriten-Auffüllung, Link-Check-Auswertung, Detailseiten-Route, Sitemap) bekommt Tests.

---

## 7. Was dem Builder überlassen bleibt

- Exakte Gestaltung der neuen Labels, Badges und des Sortier-Dropdowns innerhalb des bestehenden Designsystems (CSS-Variablen, Dark/Light).
- Slug-Funktion (Umlaute → ae/oe/ue/ss).
- Wie der serverseitige Link-Check parallelisiert wird (z.B. 5 gleichzeitig).
- Reihenfolge der Aufgaben innerhalb einer Phase.

## 8. Offen beim Nutzer (außerhalb des Codes)

- **Netzwerkzugang der Agent-Umgebung** auf vollen Zugriff stellen (Voraussetzung für 1.3).
- **Eigene Domain** (z.B. `gewinnspiele-xyz.de`): verbessert Vertrauen und SEO deutlich; Canonical- und Sitemap-URLs würden dann darauf umgestellt.
- `.env.example` ist im Arbeitsverzeichnis gelöscht, aber noch nicht committet – bewusst?
