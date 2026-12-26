import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { promisify } from 'node:util';

const file = process.env.DB_FILE || 'data/poker.db';
if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
const db = new DatabaseSync(file);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  salt BLOB NOT NULL,
  hash BLOB NOT NULL,
  avatar TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  games INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  hands INTEGER NOT NULL DEFAULT 0,
  hands_won INTEGER NOT NULL DEFAULT 0,
  biggest INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY,
  uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  table_name TEXT NOT NULL,
  place INTEGER NOT NULL,
  players INTEGER NOT NULL,
  points INTEGER NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS results_uid ON results(uid, id);
CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, state TEXT NOT NULL);
`);

const derive = promisify(scrypt);
const digest = t => createHash('sha256').update(t).digest('hex');
const LIFE = 30 * 864e5;
const q = {
  add: db.prepare('INSERT INTO users (name, salt, hash, avatar) VALUES (?, ?, ?, ?)'),
  byName: db.prepare('SELECT * FROM users WHERE name = ?'),
  profile: db.prepare('SELECT id, name, avatar, points, games, wins, hands, hands_won, biggest FROM users WHERE id = ?'),
  addSession: db.prepare('INSERT INTO sessions VALUES (?, ?, ?)'),
  session: db.prepare('SELECT uid FROM sessions WHERE token = ? AND expires > ?'),
  endSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
  purge: db.prepare('DELETE FROM sessions WHERE expires < ?'),
  hand: db.prepare('UPDATE users SET hands = hands + 1, hands_won = hands_won + ?, biggest = max(biggest, ?) WHERE id = ?'),
  game: db.prepare('UPDATE users SET games = games + 1, wins = wins + ?, points = points + ? WHERE id = ?'),
  result: db.prepare('INSERT INTO results (uid, table_name, place, players, points, at) VALUES (?, ?, ?, ?, ?, ?)'),
  results: db.prepare('SELECT table_name, place, players, points, at FROM results WHERE uid = ? ORDER BY id DESC LIMIT 8'),
  leaders: db.prepare('SELECT name, avatar, points, wins, games FROM users WHERE games > 0 ORDER BY points DESC, wins DESC, name LIMIT 10'),
  saveRoom: db.prepare('INSERT INTO rooms VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET state = excluded.state'),
  dropRoom: db.prepare('DELETE FROM rooms WHERE id = ?'),
  rooms: db.prepare('SELECT state FROM rooms')
};
q.purge.run(Date.now());

export async function createUser(name, password, avatar) {
  const salt = randomBytes(16), hash = await derive(password, salt, 32);
  try {
    return Number(q.add.run(name, salt, hash, avatar).lastInsertRowid);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return null;
    throw e;
  }
}
export async function checkUser(name, password) {
  const u = q.byName.get(name);
  const hash = await derive(password, u?.salt ?? Buffer.alloc(16), 32);
  return u && timingSafeEqual(hash, u.hash) ? u.id : null;
}
export function openSession(uid) {
  const token = randomBytes(32).toString('base64url');
  q.addSession.run(digest(token), uid, Date.now() + LIFE);
  return token;
}
export const closeSession = token => q.endSession.run(digest(token));
export function userOf(token) {
  const s = token && q.session.get(digest(token), Date.now());
  return s ? q.profile.get(s.uid) : null;
}
export const recordHand = (uid, won) => q.hand.run(won ? 1 : 0, won, uid);
export function recordGame(uid, table, place, players, points) {
  q.game.run(place === 1 ? 1 : 0, points, uid);
  q.result.run(uid, table, place, players, points, Date.now());
}
export const resultsOf = uid => q.results.all(uid);
export const leaders = () => q.leaders.all();
export const saveRoom = (id, state) => q.saveRoom.run(id, JSON.stringify(state));
export const dropRoom = id => q.dropRoom.run(id);
export const loadRooms = () => q.rooms.all().map(r => JSON.parse(r.state));
