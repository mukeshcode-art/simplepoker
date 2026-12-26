import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import * as E from '../server/engine.js';

process.env.DB_FILE = ':memory:';
process.env.PORT = '0';
process.env.PACE = '0.001';
const cards = s => s.split(' ').map(x => '23456789TJQKA'.indexOf(x[0]) * 4 + 'shdc'.indexOf(x[1]));

test('hands are ranked correctly', () => {
  const list = [['As Ks Qs Js Ts 2h 3d', 8], ['9s 9h 9d 9c Ks Kh 2d', 7], ['9s 9h 9d Kc Ks Kh 2d', 6], ['2s 4s 6s 8s Ts Th Td', 5], ['As 2h 3d 4s 5c Kh Kd', 4], ['9s 9h 9d Kc Qs 2h 3d', 3], ['9s 9h Kd Kc 2s 2h Ad', 2], ['9s 9h Kd Qc 2s 3h Ad', 1], ['9s 7h Kd Qc 2s 3h Ad', 0]];
  for (const [s, k] of list) assert.equal(E.score(cards(s)) >> 20, k, s);
});
test('side pots go to the right players', () => {
  const G = E.newGame([{ name: 'a' }, { name: 'b' }, { name: 'c' }], 1, 1000);
  [100, 300, 500].forEach((total, i) => Object.assign(G.seats[i], { total, chips: 0, folded: false }));
  G.board = cards('2s 7h 9d Jc 3s');
  ['As Ah', 'Ks Kh', 'Qs Qh'].forEach((h, i) => G.seats[i].hole = cards(h));
  E.settle(G, true);
  assert.deepEqual(G.seats.map(s => s.chips), [300, 400, 200]);
});
test('chips are never lost or created', () => {
  for (let g = 0; g < 60; g++) {
    const G = E.newGame(E.PEOPLE.slice(0, 2 + g % 4), g % 3, 1000), sum = G.seats.length * 1000;
    while (!G.done) {
      if (G.phase === 'show') E.startHand(G);
      else if (G.phase === 'street') E.nextStreet(G);
      else E.act(G, ...E.think(G, G.turn));
      assert.equal(G.seats.reduce((a, s) => a + s.chips + s.total, 0), sum);
    }
    assert.equal(G.seats.filter(s => s.place === 1).length, 1);
  }
});
test('two people play a full game online', { timeout: 60000 }, async () => {
  const { server } = await import('../server/index.js');
  if (!server.listening) await once(server, 'listening');
  const base = `http://localhost:${server.address().port}/api/`;
  const client = async name => {
    const c = { cookie: '' };
    c.post = async (path, data = {}) => {
      const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: c.cookie }, body: JSON.stringify(data) });
      if (r.headers.get('set-cookie')) c.cookie = r.headers.get('set-cookie').split(';')[0];
      return { status: r.status, ...await r.json() };
    };
    c.get = async path => (await fetch(base + path, { headers: { cookie: c.cookie } })).json();
    assert.equal((await c.post('register', { name, password: 'long-enough' })).status, 200);
    return c;
  };
  const a = await client('Asha'), b = await client('Ravi'), x = await client('Outsider');
  assert.equal((await x.post('register', { name: 'asha', password: 'long-enough' })).status, 409);
  assert.equal((await x.post('login', { name: 'Asha', password: 'wrong-password' })).status, 401);
  assert.equal((await fetch(base + 'lobby')).status, 401);
  const { id } = await a.post('rooms', { max: 4, stack: 1000, bots: true });
  assert.equal((await b.post(`rooms/${id}/start`)).status, 409);
  assert.equal((await b.post(`rooms/${id.toLowerCase()}/join`)).status, 200);
  assert.equal((await fetch(`${base}rooms/${id}/stream`, { headers: { cookie: x.cookie } })).status, 403);
  let hidden = 0;
  const watch = async c => {
    const r = await fetch(`${base}rooms/${id}/stream`, { headers: { cookie: c.cookie } });
    let text = '', acted = -1;
    for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
      text += part;
      const bits = text.split('\n\n');
      text = bits.pop();
      for (const bit of bits.filter(t => t.startsWith('data:'))) {
        const v = JSON.parse(bit.slice(5)), g = v.game;
        if (!g) continue;
        assert.ok(!('deck' in g));
        for (const [i, s] of g.seats.entries()) if (i !== g.me && !g.open && !g.result?.shown) {
          assert.equal(s.hole, null);
          hidden++;
        }
        if (v.status === 'done') return v;
        if (g.options && acted !== v.seq) {
          acted = v.seq;
          const kind = Math.random() < .3 ? 'raise' : 'call';
          c.post(`rooms/${id}/act`, { kind, to: Math.random() < .5 ? g.options.max : g.options.min, seq: v.seq });
        }
      }
    }
  };
  const ends = Promise.all([watch(a), watch(b)]);
  assert.equal((await a.post(`rooms/${id}/chat`, { text: '<b>hi</b>' })).status, 200);
  assert.equal((await a.post(`rooms/${id}/start`)).status, 200);
  assert.equal((await b.post(`rooms/${id}/act`, { kind: 'call', seq: -5 })).status, 409);
  const [va] = await ends;
  assert.ok(hidden > 10);
  assert.deepEqual(va.game.seats.map(s => s.place > 0), [true, true, true, true]);
  const l = await a.get('lobby');
  assert.equal(l.me.games, 1);
  assert.equal(l.leaders.length, 2);
  assert.ok(l.me.hands > 0);
  server.closeAllConnections();
  server.close();
});
