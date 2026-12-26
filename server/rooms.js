import { randomInt } from 'node:crypto';
import * as E from './engine.js';
import * as db from './db.js';

const PACE = Number(process.env.PACE || 1);
const IDLE = 10 * 60e3;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rooms = new Map(), live = new Map();

export class Refused extends Error {}
const need = (ok, text) => {
  if (!ok) throw new Refused(text);
};
const pick = (v, list, other) => list.includes(Number(v)) ? Number(v) : other;
const aux = r => {
  if (!live.has(r.id)) live.set(r.id, { streams: new Map(), timer: null, deadline: 0, coach: null, touched: Date.now() });
  return live.get(r.id);
};
const online = (r, uid) => (aux(r).streams.get(uid)?.size || 0) > 0;
const player = (r, uid) => r.players.find(p => p.uid === uid);

export function find(id) {
  const r = rooms.get(String(id).toUpperCase());
  need(r, 'That table no longer exists.');
  return r;
}
export function create(user, o = {}) {
  need([...rooms.values()].filter(r => r.host === user.id && r.status !== 'done').length < 5, 'You already have five open tables. Leave one first.');
  let id;
  do id = Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  while (rooms.has(id));
  const r = {
    id,
    name: String(o.name || '').trim().slice(0, 28) || `${user.name}'s table`,
    host: user.id,
    status: 'waiting',
    seq: 0,
    opts: {
      max: pick(o.max, [2, 3, 4, 5, 6], 6),
      level: pick(o.level, [0, 1, 2], 1),
      stack: pick(o.stack, [1000, 2000, 5000], 2000),
      secs: pick(o.secs, [15, 30, 60], 30),
      bots: o.bots !== false,
      open: o.open !== false,
      coach: o.coach !== false
    },
    players: [],
    chat: [],
    G: null
  };
  rooms.set(id, r);
  join(r, user);
  if (o.start) start(r, user);
  return r;
}
export function join(r, user) {
  const p = player(r, user.id);
  if (p) {
    p.left = false;
    p.away = false;
    p.misses = 0;
  } else {
    need(r.status === 'waiting', 'That game has already started.');
    need(r.players.length < r.opts.max, 'That table is full.');
    r.players.push({ uid: user.id, name: user.name, kind: user.avatar, left: false, away: false, misses: 0 });
  }
  changed(r);
}
export function leave(r, user) {
  const p = player(r, user.id);
  if (!p) return;
  if (r.status === 'playing') p.left = true;
  else r.players = r.players.filter(x => x !== p);
  const stay = r.players.filter(x => !x.left);
  if (!stay.length) {
    if (r.status === 'playing') finish(r);
    drop(r);
    return;
  }
  if (r.host === user.id) r.host = stay[0].uid;
  if (r.status === 'playing' && !contenders(r).length) finish(r);
  else if (r.status === 'playing' && r.G.phase === 'act' && r.G.seats[r.G.turn].uid === user.id) schedule(r);
  changed(r);
}
export function start(r, user) {
  need(r.host === user.id, 'Only the host can start the game.');
  need(r.status !== 'playing', 'The game is already running.');
  r.players = r.players.filter(p => !p.left);
  const seats = r.players.map(p => ({ uid: p.uid, name: p.name, kind: p.kind }));
  if (r.opts.bots) {
    const kinds = seats.map(s => s.kind);
    const cast = [...E.PEOPLE].sort((a, b) => kinds.includes(a.kind) - kinds.includes(b.kind) || Math.random() - .5);
    seats.push(...cast.slice(0, r.opts.max - seats.length).map(b => ({ ...b, bot: true })));
  }
  need(seats.length > 1, 'You need at least two players. Invite a friend or turn bots on.');
  for (let i = seats.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [seats[i], seats[j]] = [seats[j], seats[i]];
  }
  r.G = E.newGame(seats, r.opts.level, r.opts.stack);
  r.status = 'playing';
  moved(r);
}
export function play(r, user, { kind, to, seq }) {
  const G = r.G, p = player(r, user.id);
  need(p && r.status === 'playing', 'There is no game running here.');
  need(seq === r.seq && G.phase === 'act' && G.seats[G.turn].uid === user.id, 'It is not your turn.');
  need(['fold', 'call', 'raise'].includes(kind), 'Unknown move.');
  need(kind !== 'raise' || Number.isFinite(to), 'Choose an amount to raise.');
  p.misses = 0;
  p.away = false;
  E.act(G, kind, to);
  moved(r);
}
export function back(r, user) {
  const p = player(r, user.id);
  need(p, 'You are not at this table.');
  p.away = false;
  p.misses = 0;
  if (r.status === 'playing' && r.G.phase === 'act' && r.G.seats[r.G.turn].uid === user.id) schedule(r);
  changed(r);
}
export function chat(r, user, text) {
  need(player(r, user.id), 'You are not at this table.');
  text = String(text ?? '').trim().slice(0, 200);
  need(text, 'Write a message first.');
  const now = Date.now(), recent = r.chat.filter(c => c.uid === user.id && now - c.at < 10e3);
  need(recent.length < 6, 'Slow down a little.');
  r.chat.push({ n: (r.chat.at(-1)?.n || 0) + 1, uid: user.id, name: user.name, text, at: now });
  r.chat = r.chat.slice(-60);
  changed(r);
}
const contenders = r => r.G.seats.filter(s => s.uid && !s.out && !player(r, s.uid)?.left);

function moved(r) {
  r.seq++;
  const G = r.G;
  if (G.phase === 'show' && !G.result.counted) {
    G.result.counted = true;
    G.seats.forEach((s, i) => {
      if (s.uid && s.hole.length) db.recordHand(s.uid, G.result.wins.find(w => w.i === i)?.amt || 0);
    });
  }
  aux(r).coach = null;
  schedule(r);
  changed(r);
}
function schedule(r) {
  const a = aux(r), G = r.G;
  clearTimeout(a.timer);
  a.deadline = 0;
  if (r.status !== 'playing') return;
  let wait;
  if (G.phase === 'show') wait = (G.result.shown ? 7000 : 3500) * PACE;
  else if (G.phase === 'street') wait = (G.open ? 1400 : 800) * PACE;
  else {
    const s = G.seats[G.turn], p = s.uid && player(r, s.uid);
    if (s.bot) wait = (700 + Math.random() * 900) * PACE;
    else if (!p || p.left || p.away) wait = 700 * PACE;
    else {
      wait = r.opts.secs * 1000;
      a.deadline = Date.now() + wait;
    }
  }
  a.timer = setTimeout(() => tick(r), wait);
}
function tick(r) {
  const G = r.G;
  if (G.phase === 'show') {
    if (G.done || !contenders(r).length) {
      finish(r);
      changed(r);
      return;
    }
    E.startHand(G);
  } else if (G.phase === 'street') E.nextStreet(G);
  else {
    const s = G.seats[G.turn];
    if (s.bot) E.act(G, ...E.think(G, G.turn));
    else {
      const p = player(r, s.uid);
      if (p && !p.away && !p.left && ++p.misses > 1) p.away = true;
      E.act(G, 'fold');
    }
  }
  moved(r);
}
function finish(r) {
  const G = r.G;
  clearTimeout(aux(r).timer);
  const rest = G.seats.filter(s => !s.place).sort((a, b) => b.chips + b.total - a.chips - a.total);
  rest.sort((a, b) => !!player(r, a.uid)?.left - !!player(r, b.uid)?.left);
  rest.forEach((s, i) => s.place = i + 1);
  for (const s of G.seats) {
    if (!s.uid) continue;
    s.points = G.seats.filter(x => x.place > s.place).reduce((a, x) => a + (x.bot ? 2 : 10), 0);
    db.recordGame(s.uid, r.name, s.place, G.seats.length, s.points);
  }
  r.status = 'done';
  r.seq++;
}
function drop(r) {
  const a = aux(r);
  clearTimeout(a.timer);
  for (const set of a.streams.values()) for (const res of set) res.end();
  live.delete(r.id);
  rooms.delete(r.id);
  db.dropRoom(r.id);
}
function changed(r) {
  const a = aux(r);
  a.touched = Date.now();
  db.saveRoom(r.id, r);
  for (const [uid, set] of a.streams) for (const res of set) push(r, uid, res);
}
const push = (r, uid, res) => res.write(`data: ${JSON.stringify(view(r, uid))}\n\n`);

export function view(r, uid) {
  const G = r.G, a = aux(r);
  const v = {
    id: r.id, name: r.name, status: r.status, seq: r.seq, opts: r.opts, host: r.host === uid, chat: r.chat.map(({ n, name, text, uid: u }) => ({ n, name, text, mine: u === uid })),
    players: r.players.filter(p => !p.left).map(p => ({ name: p.name, kind: p.kind, host: p.uid === r.host, online: online(r, p.uid) })),
    away: !!player(r, uid)?.away
  };
  if (!G || r.status === 'waiting') return v;
  const me = G.seats.findIndex(s => s.uid === uid), R = G.result;
  const name = s => E.handName(E.score([...s.hole, ...G.board]));
  v.game = {
    me, hand: G.hand, sb: G.sb, bb: G.bb, btn: G.btn, board: G.board, pot: R ? R.pot : E.potOf(G), cur: G.cur, phase: G.phase, turn: G.turn, open: G.open,
    until: G.hand > (E.LEVELS.length - 1) * E.HANDS_PER_LEVEL ? 0 : E.HANDS_PER_LEVEL - (G.hand - 1) % E.HANDS_PER_LEVEL,
    left: a.deadline ? Math.max(0, a.deadline - Date.now()) : 0,
    secs: r.opts.secs,
    result: R && { shown: R.shown, text: R.text, wins: R.wins, cards: R.cards },
    log: G.log,
    seats: G.seats.map((s, i) => {
      const seen = s.hole.length && (i === me || !s.folded && (G.open || R?.shown));
      const p = s.uid && player(r, s.uid);
      return {
        name: s.name, kind: s.kind, bot: !!s.bot, chips: s.chips, last: s.last, folded: s.folded, out: s.out, place: s.place, points: s.points || 0,
        cards: s.hole.length, hole: seen ? s.hole : null, made: seen ? name(s) : '',
        state: s.bot ? '' : !p || p.left ? 'Left' : p.away ? 'Away' : online(r, s.uid) ? '' : 'Offline'
      };
    })
  };
  if (r.status === 'playing' && G.phase === 'act' && G.turn === me) {
    v.game.options = E.options(G, me);
    if (r.opts.coach) {
      a.coach ??= Math.round(100 * E.equity(G.seats[me].hole, G.board, E.live(G).filter(s => s !== G.seats[me]).map(s => s.heat), 700));
      v.game.coach = a.coach;
    }
  }
  return v;
}
export function stream(r, user, res) {
  need(player(r, user.id), 'Join the table first.');
  const { streams } = aux(r);
  if (!streams.has(user.id)) streams.set(user.id, new Set());
  const set = streams.get(user.id);
  if (set.size > 5) set.values().next().value.end();
  set.add(res);
  res.on('close', () => {
    set.delete(res);
    if (!set.size && rooms.get(r.id) === r) changed(r);
  });
  changed(r);
}
export const lobby = uid => [...rooms.values()]
  .filter(r => player(r, uid) && r.status !== 'done' || r.opts.open && r.status === 'waiting')
  .map(r => ({ id: r.id, name: r.name, status: r.status, seated: r.players.filter(p => !p.left).length, max: r.opts.max, bots: r.opts.bots, level: r.opts.level, stack: r.opts.stack, mine: !!player(r, uid) }))
  .sort((a, b) => b.mine - a.mine || b.seated - a.seated).slice(0, 40);

for (const r of db.loadRooms()) {
  rooms.set(r.id, r);
  schedule(r);
}
setInterval(() => {
  for (const r of rooms.values()) {
    const a = aux(r);
    for (const set of a.streams.values()) for (const res of set) res.write(': hi\n\n');
    if (r.status !== 'playing' && Date.now() - a.touched > IDLE && !r.players.some(p => online(r, p.uid))) drop(r);
  }
}, 20e3).unref();
