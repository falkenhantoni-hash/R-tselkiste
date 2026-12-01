// Rätselkiste-Server: ein Durable Object pro Raumcode.
// 1) Live-Duell für Vier gewinnt (WebSocket): der Server hält das Brett und prüft jeden Zug.
// 2) Raum-Punkte (HTTP): Tagesergebnisse eines Raums, sichtbar für alle, die den Code kennen.

const GAME_IDS = ['sonar', 'lights', 'blitz', 'vier', 'knacker', 'puzzle', 'sudoku', 'nono', 'wort', 'zahl', 'verb', 'kette', 'mine', 'block', 'bubble'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400'
};

function json(obj, status = 200){
  return new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8' } });
}

const C4W = (() => {
  const out = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]){
    const cells = []; let ok = true;
    for (let k = 0; k < 4; k++){
      const rr = r + dr * k, cc = c + dc * k;
      if (rr < 0 || rr >= 6 || cc < 0 || cc >= 7){ ok = false; break; }
      cells.push(rr * 7 + cc);
    }
    if (ok) out.push(cells);
  }
  return out;
})();

function winCells(b){
  for (const w of C4W){
    const v = b[w[0]];
    if (v && w.every(i => b[i] === v)) return w;
  }
  return null;
}

function freshGame(){
  return { b: new Array(42).fill(0), turn: 1, moves: 0, over: false, winner: 0, cells: [], last: -1 };
}

export class Room {
  constructor(state, env){
    this.state = state;
    this.env = env;
    this.data = freshGame();
    this.ready = this.state.blockConcurrencyWhile(async () => {
      this.data = (await this.state.storage.get('game')) || freshGame();
    });
  }

  async fetch(req){
    await this.ready;
    const url = new URL(req.url);
    if (req.headers.get('Upgrade') === 'websocket') return this.join(req);
    if (req.method === 'POST' && url.pathname.endsWith('/submit')) return this.submit(req);
    if (req.method === 'GET' && url.pathname.endsWith('/board')) return this.board(url);
    return json({ error: 'Nicht gefunden.' }, 404);
  }

  // ---------- Raum-Punkte ----------

  async submit(req){
    let m;
    try { m = await req.json(); } catch (e) { return json({ error: 'Ungültige Daten.' }, 400); }
    const day = String(m.day || '');
    const gid = String(m.gid || '');
    const name = String(m.name || '').trim();
    const points = Number(m.points);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return json({ error: 'Ungültiges Datum.' }, 400);
    if (!GAME_IDS.includes(gid)) return json({ error: 'Unbekanntes Spiel.' }, 400);
    if (!name || name.length > 20) return json({ error: 'Name fehlt oder ist zu lang (max. 20 Zeichen).' }, 400);
    if (!Number.isInteger(points) || points < 0 || points > 1000) return json({ error: 'Ungültige Punkte.' }, 400);
    const fmt = String(m.fmt || '').slice(0, 60);
    await this.state.storage.put('s:' + day + ':' + gid + ':' + name, { name, gid, points, fmt });
    return json({ ok: true });
  }

  async board(url){
    const day = url.searchParams.get('day') || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return json({ error: 'Ungültiges Datum.' }, 400);
    const map = await this.state.storage.list({ prefix: 's:' + day + ':' });
    return json({ day, entries: [...map.values()] });
  }

  // ---------- Live-Duell (WebSocket) ----------

  async join(req){
    const existing = this.state.getWebSockets();
    if (existing.length >= 2) return new Response('Raum ist voll', { status: 409 });
    const taken = existing.map(ws => ws.deserializeAttachment()?.seat);
    const seat = taken.includes(1) ? 2 : 1;

    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ seat });
    const count = this.state.getWebSockets().length;
    server.send(JSON.stringify({ type: 'hello', seat, game: this.data, present: count }));
    this.broadcast({ type: 'presence', count });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, msg){
    await this.ready;
    let m;
    try { m = JSON.parse(msg); } catch (e) { return; }
    const seat = ws.deserializeAttachment()?.seat;
    if (!seat) return;

    if (m.type === 'move'){
      const g = this.data;
      if (g.over) return ws.send(JSON.stringify({ type: 'error', text: 'Das Spiel ist schon vorbei.' }));
      if (g.turn !== seat) return ws.send(JSON.stringify({ type: 'error', text: 'Der Gegner ist am Zug.' }));
      const col = Number(m.col);
      if (!Number.isInteger(col) || col < 0 || col > 6 || g.b[col] !== 0) return ws.send(JSON.stringify({ type: 'error', text: 'Diese Spalte ist voll.' }));
      let idx = -1;
      for (let r = 5; r >= 0; r--){
        const i = r * 7 + col;
        if (!g.b[i]){ g.b[i] = seat; idx = i; break; }
      }
      g.moves++;
      g.last = idx;
      const w = winCells(g.b);
      if (w){ g.over = true; g.winner = seat; g.cells = w; }
      else if (g.b.every(v => v !== 0)){ g.over = true; g.winner = 0; g.cells = []; }
      else g.turn = seat === 1 ? 2 : 1;
      await this.state.storage.put('game', g);
      this.broadcast({ type: 'state', game: g });
    } else if (m.type === 'rematch'){
      if (!this.data.over) return;
      this.data = freshGame();
      await this.state.storage.put('game', this.data);
      this.broadcast({ type: 'state', game: this.data });
    }
  }

  async webSocketClose(ws){
    const count = this.state.getWebSockets().filter(x => x !== ws).length;
    this.broadcast({ type: 'presence', count });
  }

  async webSocketError(ws){
    try { ws.close(1011, 'Fehler'); } catch (e) {}
  }

  broadcast(obj){
    const s = JSON.stringify(obj);
    for (const ws of this.state.getWebSockets()){
      try { ws.send(s); } catch (e) {}
    }
  }
}

export default {
  async fetch(req, env){
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url);

    if (url.pathname === '/ws'){
      const code = (url.searchParams.get('room') || '').toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(code)) return new Response('Ungültiger Raumcode', { status: 400 });
      return env.ROOM.get(env.ROOM.idFromName(code)).fetch(req);
    }

    const m = url.pathname.match(/^\/room\/([A-Z0-9]{6})\/(submit|board)$/i);
    if (m){
      return env.ROOM.get(env.ROOM.idFromName(m[1].toUpperCase())).fetch(req);
    }

    // Alles andere ist die Spielseite (public/index.html).
    return env.ASSETS.fetch(req);
  }
};
