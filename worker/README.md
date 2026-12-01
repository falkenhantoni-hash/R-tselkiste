# Rätselkiste: Spielseite und Server

Ein einziger Cloudflare Worker `r-tselkiste`. Er liefert die Spielseite (`public/index.html`) aus und stellt die Server-Funktionen bereit:
- Live-Duelle über WebSocket (`/ws`): Vier gewinnt (der Server prüft jeden Zug) und Blockblast (Runden mit Bereit, Countdown, 120 Sekunden und Ergebnis; ohne Abschluss endet die Runde per Alarm)
- Räume: Tagespunkte speichern und abrufen (`/room/<CODE>/submit`, `/room/<CODE>/board`)

Die einzige Adresse ist `https://r-tselkiste.falkenhantoni.workers.dev`.

## Cloudflare-Einstellungen (Git-Verbindung)

- Projekt: `r-tselkiste`
- Repo: `falkenhantoni-hash/R-tselkiste`, Branch `main`
- Stammverzeichnis: `worker`
- Bereitstellungsbefehl: `npx wrangler deploy`

Nach jedem Push auf `main` wird neu deployt.

## Manuell deployen

Im Ordner `worker`:
```
npx wrangler login
npx wrangler deploy
```
