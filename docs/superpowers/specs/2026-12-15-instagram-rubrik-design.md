# Instagram-Rubrik + Qualitätsregeln – Design (kurz)

**Datum:** 15.12.2026 · **Status:** zur Freigabe

## Warum
Besucher sollen **in Sekunden** teilnehmen können. Lieber wenige gute Gewinnspiele als viele mittelmäßige. Instagram-Gewinnspiele (folgen/liken/kommentieren) erfüllen das besonders gut und bekommen eine **eigene Rubrik**.

## Qualitätskriterien (vom Nutzer bestätigt)
**Webseiten-Gewinnspiele:** Teilnahme < 1 Minute (Formular oder E-Mail); kein Konto, keine App, kein Quiz/Rätsel/Umfrage; Gewinn konkret benannt.
**Instagram-Gewinnspiele:** verifizierter Account (blauer Haken) einer bekannten Marke/eines Händlers; Teilnahme nur folgen/liken/kommentieren, **höchstens 1 Person markieren**; Gewinn und Teilnahmeschluss im Beitrag; kein DM-Kontakt, kein externer Link.

## Ansätze (Quelle der Instagram-Einträge)
| | Ansatz | Abwägung |
|---|---|---|
| **A ✅** | Nutzer trägt sie per Schnell-Formular im Admin-Panel ein | Jede Karte geprüft, Fälschungen kommen nicht durch; Rubrik so voll, wie gepflegt |
| B | Agent sucht per Websuche | Treffer spät und unsicher verifizierbar; später als Vorschlagsliste denkbar |
| C | Instagram Graph API | Business-Konto, Meta-App-Review, 30 Hashtags/Woche – zu aufwendig |

**Gewählt: A** (Nutzer, 15.12.2026). B ist ausdrücklich ein späteres, separates Vorhaben.

## Design
1. **Datenmodell** (additive Migration): `platform TEXT NOT NULL DEFAULT 'web'` (`'web'|'instagram'`), `ig_account TEXT` (Handle ohne `@`), `steps TEXT` (JSON-Array aus `follow`, `like`, `comment`, `tag1`).
2. **Admin-Schnell-Formular „📸 Instagram-Gewinnspiel"**: Felder Beitrags-Link, Account, Gewinn (= Titel), Kategorie, Teilnahmeschluss, Wert (optional), Schritte (Checkboxen), Pflicht-Checkbox „Account ist verifiziert (blauer Haken geprüft)". Speichert mit `source='admin'`, `platform='instagram'`, `is_real=1`, `sponsor='@'+account`.
   - Server lehnt ab (400), wenn URL nicht `https://www.instagram.com/p/…` oder `/reel/…` ist, kein Schritt gewählt ist, oder die Verifiziert-Checkbox fehlt.
3. **API** `/api/contests`: liefert zusätzlich `platform`, `ig_account`, `steps`.
4. **Startseite**: neue Rubrik „📸 Instagram · in Sekunden dabei" zwischen Favoriten und Hauptliste; ausgeblendet, wenn leer. Karte: Account mit ✓, Gewinn, Schritt-Chips (❤ Liken, 💬 Kommentieren, ➕ Folgen, 👤 1 Person markieren), Restzeit, Button „Auf Instagram öffnen →", „Teilgenommen"-Button wie bisher. Instagram-Einträge erscheinen **nicht** zusätzlich in der Hauptliste und nicht als Favoriten. Keine Instagram-Einbettung (kein Fremd-Skript, CSP bleibt strikt). Gestaltung im bestehenden Designsystem – das Redesign (nächstes Projekt) überarbeitet sie mit.
5. **Link-Check** überspringt `platform='instagram'` (Instagram antwortet ohne Login unzuverlässig).
6. **Queue-Sync** überspringt Einträge mit `instagram.com`-URL (Instagram nur über Admin, Weg A).
7. **Agent-Regeln (CLAUDE.md)**: Regel „mindestens 25 Einträge" entfällt, ersetzt durch die Webseiten-Kriterien oben. `entry_type` wird **Pflichtfeld** für neue Einträge, erlaubt nur `formular` | `newsletter`. Beim nächsten Lauf prüft der Agent alle bestehenden Queue-Einträge gegen die Kriterien und entfernt, was nicht passt – der Sync nimmt sie dann automatisch offline. Keine Instagram-Einträge in die Queue.

## Nicht-Ziele
Agent-Suche nach Instagram (B), Instagram-API (C), Einbettung von Beiträgen, Redesign (eigenes Projekt), Phase-2-Funktionen.

## Meine Entscheidungen (bitte prüfen)
- Bestehende Einträge räumt **der Agent beim nächsten Lauf** auf (statt ich jetzt einmalig von Hand): Er kann jede Seite gegen die Kriterien prüfen; eine Stichwortsuche über die Beschreibungen ist zu ungenau (z.B. „ohne Kaufpflicht" ≠ Kaufzwang).
- Instagram-Karten nicht in der Hauptliste, damit die Rubrik klar getrennt bleibt.
- „Verifiziert"-Checkbox ist Pflicht: Du bestätigst beim Eintragen, dass du den Haken gesehen hast.
