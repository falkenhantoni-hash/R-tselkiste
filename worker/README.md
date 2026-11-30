# Live-Server für die Rätselkiste

Ein Cloudflare Worker mit einem Durable Object pro Raumcode. Er leitet die Züge für Vier gewinnt zwischen zwei Spielern weiter und prüft sie.

## Deployment (einmalig, am PC)

1. Node.js installieren, falls nicht vorhanden.
2. Im Ordner `worker` ausführen:
   ```
   npx wrangler login
   npx wrangler deploy
   ```
3. Wrangler zeigt die URL an, z. B. `https://raetselkiste-live.falkenhantoni.workers.dev`.
   Die WebSocket-Adresse in `index.html` (Konstante `LIVE_WS`) muss dazu passen: `wss://…/ws`.
   Stimmt sie nicht, dort anpassen und neu pushen.

Alternativ kannst du das Repo im Cloudflare-Dashboard unter Workers & Pages mit Git verbinden. Dann ist der Root-Ordner `worker`.
