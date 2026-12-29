// Çok oyunculu bağlantı katmanı (PeerJS / WebRTC).
// Oda sahibi oyunu yönetir; diğer oyuncular ona komut yollar, ondan durum alır.
import { Peer } from 'peerjs';

const PREFIX = 'kale-savunmasi-v1-';
const LETTERS = 'ABCDEFGHJKLMNPRSTUVYZ';
export const ROLES = {
  komutan: { icon: '🏹', name: 'Komutan', desc: 'Balista (sol tık / Boşluk) ve kaynar yağ (Q)' },
  topcu:   { icon: '🪨', name: 'Topçu',   desc: 'Mancınık (tık / F), ok yağmuru ve eşyalar (R B G H)' },
  kral:    { icon: '👑', name: 'Kral',    desc: 'Sahada yumruklarıyla dövüşür, nutuk atar (V), şehir kurar (E)' },
};
export const P_COLORS = [0xffe9a8, 0x6ad4ff, 0xff7ad0, 0x9cff6a];

export const NET = {
  on: false, host: false, guest: false, started: false,
  pid: 0, code: '', players: [], peer: null, conn: null, conns: new Map(), buf: [], gid: 0, replyTo: null,
  send(m) { if (this.conn && this.conn.open) this.conn.send(m); },
  broadcast(m) { for (const c of this.conns.values()) if (c.open) c.send(m); },
  ev(m) { if (this.host && this.conns.size) this.buf.push(m); },
  flush() { if (this.buf.length) { this.broadcast({ t: 'ev', l: this.buf }); this.buf = []; } },
  me() { return this.players.find(p => p.pid === this.pid); },
  roleOwner(r) { return this.players.find(p => p.role === r); },
};

const peerErr = e => ({
  'peer-unavailable': 'Oda bulunamadı — kodu kontrol et',
  'network': 'İnternet bağlantısı yok gibi görünüyor',
  'server-error': 'Bağlantı sunucusuna ulaşılamadı',
  'unavailable-id': 'Bu oda kodu kullanımda',
  'browser-incompatible': 'Tarayıcın bu özelliği desteklemiyor',
}[e.type] || 'Bağlantı hatası: ' + (e.type || e.message));

// Oda kur: cb = { open(code), join(conn), data(conn, msg), close(conn), error(text) }
export function hostRoom(cb, fixed) {
  leaveRoom();
  const tryOpen = n => {
    const code = fixed || Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
    const peer = new Peer(PREFIX + code, { debug: 0 });
    NET.peer = peer;
    peer.on('open', () => {
      Object.assign(NET, { on: true, host: true, guest: false, started: false, pid: 0, code, buf: [] });
      cb.open(code);
    });
    peer.on('connection', conn => {
      conn.on('open', () => cb.join(conn));
      conn.on('data', m => cb.data(conn, m));
      conn.on('close', () => cb.close(conn));
      conn.on('error', () => cb.close(conn));
    });
    peer.on('error', e => {
      if (e.type === 'unavailable-id' && !fixed && n < 5) { peer.destroy(); tryOpen(n + 1); return; }
      cb.error(peerErr(e));
    });
  };
  tryOpen(0);
}

// Odaya katıl: cb = { open(), data(msg), close(), error(text) }
export function joinRoom(code, cb) {
  leaveRoom();
  code = code.trim().toUpperCase();
  const peer = new Peer({ debug: 0 });
  NET.peer = peer;
  let opened = false;
  const timer = setTimeout(() => { if (!opened) cb.error('Oda yanıt vermedi — kodu kontrol et'); }, 15000);
  peer.on('open', () => {
    const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    NET.conn = conn;
    conn.on('open', () => {
      opened = true; clearTimeout(timer);
      Object.assign(NET, { on: true, host: false, guest: true, started: false, code });
      cb.open();
    });
    conn.on('data', m => cb.data(m));
    conn.on('close', () => { if (NET.conn === conn) cb.close(); });
    conn.on('error', () => { if (NET.conn === conn) cb.close(); });
  });
  peer.on('error', e => { clearTimeout(timer); cb.error(peerErr(e)); });
}

export function leaveRoom() {
  const p = NET.peer;
  Object.assign(NET, { on: false, host: false, guest: false, started: false, pid: 0, code: '', players: [], peer: null, conn: null, buf: [], replyTo: null });
  NET.conns = new Map();
  if (p) try { p.destroy(); } catch { /* zaten kapalı */ }
}
