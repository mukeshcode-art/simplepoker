import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import * as db from './db.js';
import * as rooms from './rooms.js';

const PORT = Number(process.env.PORT ?? 3000);
const TRUST = process.env.TRUST_PROXY === '1';
const AVATARS = ['fox', 'owl', 'bear', 'cat', 'frog'];
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8' };
const FILES = Object.fromEntries(['index.html', 'style.css', 'app.js', 'art.js'].map(f => [`/${f}`, { body: readFileSync(new URL(`../public/${f}`, import.meta.url)), type: TYPES[f.split('.').pop()] }]));
FILES['/'] = FILES['/index.html'];
const SAFE = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin'
};
const tries = new Map();
setInterval(() => tries.clear(), 5 * 60e3).unref();

class Fail extends Error {
  constructor(code, text) {
    super(text);
    this.code = code;
  }
}
const send = (res, code, data, head = {}) => {
  res.writeHead(code, { ...SAFE, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...head });
  res.end(JSON.stringify(data));
};
const tokenOf = req => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
const ipOf = req => TRUST && req.headers['x-forwarded-for']?.split(',').pop().trim() || req.socket.remoteAddress;
const cookie = (req, value, age) => ({ 'Set-Cookie': `sid=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${TRUST && req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}` });

async function bodyOf(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Fail(415, 'Send JSON.');
  let text = '';
  for await (const part of req) {
    text += part;
    if (text.length > 4096) throw new Fail(413, 'That is too long.');
  }
  try {
    const v = JSON.parse(text || '{}');
    if (v && typeof v === 'object') return v;
  } catch {}
  throw new Fail(400, 'That request could not be read.');
}
function limit(req) {
  const ip = ipOf(req), n = (tries.get(ip) || 0) + 1;
  tries.set(ip, n);
  if (n > 30) throw new Fail(429, 'Too many attempts. Try again in a few minutes.');
}
async function auth(req, res, kind, b) {
  limit(req);
  const name = String(b.name ?? '').trim(), password = String(b.password ?? '');
  let uid;
  if (kind === 'register') {
    if (!/^[\p{L}\p{M}\p{N}_ -]{2,14}$/u.test(name)) throw new Fail(400, 'Use 2 to 14 letters, numbers, spaces, dashes or underscores for your name.');
    if (password.length < 8 || password.length > 100) throw new Fail(400, 'Use a password of 8 to 100 characters.');
    uid = await db.createUser(name, password, AVATARS.includes(b.avatar) ? b.avatar : 'fox');
    if (!uid) throw new Fail(409, 'That name is taken.');
  } else {
    uid = password.length <= 100 && await db.checkUser(name, password);
    if (!uid) throw new Fail(401, 'Wrong name or password.');
  }
  send(res, 200, { ok: true }, cookie(req, db.openSession(uid), 30 * 86400));
}
async function handle(req, res) {
  const path = new URL(req.url, 'http://x').pathname;
  if (!path.startsWith('/api/')) {
    const f = req.method === 'GET' && Object.hasOwn(FILES, path) && FILES[path];
    if (!f) throw new Fail(404, 'Not found.');
    res.writeHead(200, { ...SAFE, 'Content-Type': f.type, 'Cache-Control': 'no-cache' });
    res.end(f.body);
    return;
  }
  const [, , top, id, verb] = path.split('/'), post = req.method === 'POST';
  const b = post ? await bodyOf(req) : null;
  if (post && (top === 'login' || top === 'register')) return auth(req, res, top, b);
  const user = db.userOf(tokenOf(req));
  if (!user) throw new Fail(401, 'Sign in first.');
  if (post && top === 'logout') {
    db.closeSession(tokenOf(req));
    return send(res, 200, { ok: true }, cookie(req, '', 0));
  }
  if (!post && top === 'lobby') return send(res, 200, { me: user, rooms: rooms.lobby(user.id), leaders: db.leaders(), results: db.resultsOf(user.id) });
  if (top !== 'rooms') throw new Fail(404, 'Not found.');
  if (post && !id) return send(res, 200, { id: rooms.create(user, b).id });
  const r = rooms.find(id);
  if (!post && verb === 'stream') {
    if (!r.players.some(p => p.uid === user.id)) throw new Fail(403, 'Join the table first.');
    res.writeHead(200, { ...SAFE, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    return rooms.stream(r, user, res);
  }
  const run = post && Object.hasOwn(verbs, verb) && verbs[verb];
  if (!run) throw new Fail(404, 'Not found.');
  run(r, user, b);
  send(res, 200, { id: r.id });
}
const verbs = {
  join: rooms.join,
  leave: rooms.leave,
  start: rooms.start,
  back: rooms.back,
  act: rooms.play,
  chat: (r, u, b) => rooms.chat(r, u, b.text)
};
export const server = createServer((req, res) => handle(req, res).catch(e => {
  const code = e instanceof Fail ? e.code : e instanceof rooms.Refused ? 409 : 500;
  if (code === 500) console.error(e);
  if (res.headersSent) res.end();
  else send(res, code, { error: code === 500 ? 'Something went wrong on the server.' : e.message });
}));
server.listen(PORT, () => console.log(`Lantern Room Poker is running at http://localhost:${server.address().port}`));
