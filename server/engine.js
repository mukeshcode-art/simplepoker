import { randomInt } from 'node:crypto';

const LEVELS = [[10,20],[15,30],[25,50],[40,80],[50,100],[75,150],[100,200],[150,300],[200,400],[300,600],[500,1000],[800,1600],[1500,3000]];
const HANDS_PER_LEVEL = 8;
const RN = ['two','three','four','five','six','seven','eight','nine','ten','jack','queen','king','ace'];
const plural = r => RN[r] === 'six' ? 'sixes' : RN[r] + 's';
const PEOPLE = [
  { name: 'Marlow', kind: 'fox', loose: .55, agg: .75, bluff: .2 },
  { name: 'Edith', kind: 'owl', loose: .2, agg: .5, bluff: .07 },
  { name: 'Bruno', kind: 'bear', loose: .85, agg: .25, bluff: .05 },
  { name: 'Saffron', kind: 'cat', loose: .45, agg: .6, bluff: .15 },
  { name: 'Pip', kind: 'frog', loose: .8, agg: .9, bluff: .28 }
];
const rnd = n => Math.floor(Math.random() * n);
const live = G => G.seats.filter(s => !s.out && !s.folded);
const potOf = G => G.seats.reduce((a, s) => a + s.total, 0);
const topRanks = (mask, k) => {
  const r = [];
  for (let i = 12; i >= 0 && r.length < k; i--) if (mask >> i & 1) r.push(i);
  return r;
};
const straightTop = mask => {
  for (let h = 12; h >= 4; h--) if ((mask >> (h - 4) & 31) === 31) return h;
  return (mask & 0x100f) === 0x100f ? 3 : -1;
};
const pack = (cat, r) => {
  let v = cat;
  for (let i = 0; i < 5; i++) v = v * 16 + (r[i] ?? 0);
  return v;
};
function score(cards) {
  const n = new Array(13).fill(0), suits = [0, 0, 0, 0], count = [0, 0, 0, 0];
  let all = 0;
  for (const c of cards) {
    const r = c >> 2, s = c & 3;
    n[r]++;
    suits[s] |= 1 << r;
    count[s]++;
    all |= 1 << r;
  }
  const f = count.findIndex(x => x >= 5);
  if (f >= 0) {
    const h = straightTop(suits[f]);
    if (h >= 0) return pack(8, [h]);
  }
  let quad = -1;
  const trips = [], pairs = [];
  for (let r = 12; r >= 0; r--) {
    if (n[r] === 4) quad = r;
    else if (n[r] === 3) trips.push(r);
    else if (n[r] === 2) pairs.push(r);
  }
  if (quad >= 0) return pack(7, [quad, ...topRanks(all & ~(1 << quad), 1)]);
  if (trips.length > 1) return pack(6, trips.slice(0, 2));
  if (trips.length && pairs.length) return pack(6, [trips[0], pairs[0]]);
  if (f >= 0) return pack(5, topRanks(suits[f], 5));
  const h = straightTop(all);
  if (h >= 0) return pack(4, [h]);
  if (trips.length) return pack(3, [trips[0], ...topRanks(all & ~(1 << trips[0]), 2)]);
  if (pairs.length > 1) return pack(2, [pairs[0], pairs[1], ...topRanks(all & ~(1 << pairs[0]) & ~(1 << pairs[1]), 1)]);
  if (pairs.length) return pack(1, [pairs[0], ...topRanks(all & ~(1 << pairs[0]), 3)]);
  return pack(0, topRanks(all, 5));
}
function handName(v) {
  const cat = v >> 20, a = v >> 16 & 15, b = v >> 12 & 15;
  return [
    () => `${RN[a]} high`,
    () => `pair of ${plural(a)}`,
    () => `two pair, ${plural(a)} and ${plural(b)}`,
    () => `three ${plural(a)}`,
    () => `straight to the ${RN[a]}`,
    () => `flush, ${RN[a]} high`,
    () => `full house, ${plural(a)} over ${plural(b)}`,
    () => `four ${plural(a)}`,
    () => a === 12 ? 'royal flush' : `straight flush to the ${RN[a]}`
  ][cat]();
}
function bestFive(cards) {
  const want = score(cards);
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++) {
      const five = cards.filter((_, k) => k !== i && k !== j);
      if (score(five) === want) return five;
    }
  return cards;
}
function shuffled() {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = randomInt(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}
function newGame(players, level, stack) {
  const seats = players.map(p => ({ ...p, chips: stack, hole: [], bet: 0, total: 0, folded: false, out: false, acted: false, heat: 0, last: '', place: 0 }));
  const G = { seats, level, stack, btn: randomInt(seats.length), hand: 0, log: [], done: false };
  startHand(G);
  return G;
}
const say = (G, t) => {
  G.log.push(t);
  if (G.log.length > 90) G.log.shift();
};
function nextSeat(G, i, ok) {
  const n = G.seats.length;
  for (let k = 1; k <= n; k++) {
    const j = (i + k) % n;
    if (ok(G.seats[j])) return j;
  }
  return -1;
}
function put(s, amt) {
  const a = Math.min(amt, s.chips);
  s.chips -= a;
  s.bet += a;
  s.total += a;
}
function startHand(G) {
  G.hand++;
  const [sb, bb] = LEVELS[Math.min(LEVELS.length - 1, Math.floor((G.hand - 1) / HANDS_PER_LEVEL))];
  const alive = s => !s.out;
  Object.assign(G, { sb, bb, deck: shuffled(), board: [], cur: bb, minRaise: bb, street: 0, raises: 0, phase: 'act', open: false, result: null });
  for (const s of G.seats) Object.assign(s, { hole: [], bet: 0, total: 0, folded: false, acted: false, heat: 0, last: '' });
  G.btn = nextSeat(G, G.btn, alive);
  const two = G.seats.filter(alive).length === 2;
  const a = two ? G.btn : nextSeat(G, G.btn, alive), b = nextSeat(G, a, alive);
  put(G.seats[a], sb);
  G.seats[a].last = 'Small blind';
  put(G.seats[b], bb);
  G.seats[b].last = 'Big blind';
  for (let k = 0; k < 2; k++) for (const s of G.seats) if (alive(s)) s.hole.push(G.deck.pop());
  say(G, `\nHand ${G.hand}, blinds ${sb}/${bb}`);
  G.turn = b;
  advance(G);
}
function needs(G, s) {
  if (s.out || s.folded || !s.chips) return false;
  const others = live(G).filter(o => o !== s);
  if (others.every(o => !o.chips)) return s.bet < Math.max(...others.map(o => o.bet));
  return !s.acted || s.bet < G.cur;
}
function refund(G) {
  const by = [...G.seats].sort((x, y) => y.bet - x.bet), extra = by[0].bet - by[1].bet;
  if (extra > 0) {
    by[0].chips += extra;
    by[0].bet -= extra;
    by[0].total -= extra;
  }
}
function advance(G) {
  if (live(G).length === 1) {
    refund(G);
    settle(G, false);
    return;
  }
  const i = nextSeat(G, G.turn, s => needs(G, s));
  if (i >= 0) {
    G.turn = i;
    G.phase = 'act';
    return;
  }
  refund(G);
  G.turn = -1;
  G.phase = 'street';
  if (live(G).filter(s => s.chips).length < 2) G.open = true;
}
function nextStreet(G) {
  if (G.street === 3) {
    settle(G, true);
    return;
  }
  G.street++;
  for (const s of G.seats) {
    s.bet = 0;
    s.acted = false;
    if (!s.folded && !s.out) s.last = s.chips ? '' : 'All in';
  }
  Object.assign(G, { cur: 0, minRaise: G.bb, raises: 0 });
  for (let k = G.street === 1 ? 3 : 1; k > 0; k--) G.board.push(G.deck.pop());
  if (G.open) return;
  G.turn = G.btn;
  advance(G);
}
function options(G, i) {
  const s = G.seats[i], call = Math.min(s.chips, Math.max(0, G.cur - s.bet)), max = s.bet + s.chips;
  const rival = live(G).some(o => o !== s && o.chips);
  const may = rival && max > G.cur && (!s.acted || G.cur - s.bet >= G.minRaise);
  return { call, max, min: Math.min(max, G.cur + G.minRaise), raise: may };
}
function act(G, kind, to) {
  const i = G.turn, s = G.seats[i], o = options(G, i);
  if (kind === 'raise' && !o.raise) kind = 'call';
  if (kind === 'fold' && !o.call) kind = 'call';
  if (kind === 'fold') {
    s.folded = true;
    s.last = 'Fold';
  } else if (kind === 'raise') {
    to = Math.round(Math.max(o.min, Math.min(o.max, to)));
    const inc = to - G.cur, first = G.cur === 0;
    put(s, to - s.bet);
    if (inc >= G.minRaise) {
      G.minRaise = inc;
      for (const x of G.seats) if (x !== s) x.acted = false;
    }
    G.cur = to;
    G.raises++;
    s.heat++;
    s.last = s.chips ? (first ? `Bet ${to}` : `Raise ${to}`) : 'All in';
  } else {
    put(s, o.call);
    s.last = !o.call ? 'Check' : s.chips ? `Call ${o.call}` : 'All in';
  }
  s.acted = true;
  say(G, `${s.name}: ${s.last.toLowerCase()}`);
  advance(G);
}
function settle(G, shown) {
  const inn = live(G), wins = new Map(), pots = [];
  const levels = [...new Set(inn.map(s => s.total))].sort((a, b) => a - b);
  let prev = 0;
  levels.forEach((l, k) => {
    const cap = k === levels.length - 1 ? Infinity : l;
    const amt = G.seats.reduce((a, s) => a + Math.min(s.total, cap) - Math.min(s.total, prev), 0);
    pots.push({ amt, who: inn.filter(s => s.total >= l) });
    prev = l;
  });
  const val = new Map(inn.map(s => [s, shown ? score([...s.hole, ...G.board]) : 1]));
  for (const p of pots) {
    const best = Math.max(...p.who.map(s => val.get(s)));
    const n = G.seats.length, rank = s => (G.seats.indexOf(s) - G.btn - 1 + n) % n;
    const w = p.who.filter(s => val.get(s) === best).sort((a, b) => rank(a) - rank(b));
    const each = Math.floor(p.amt / w.length);
    w.forEach((s, k) => wins.set(s, (wins.get(s) || 0) + each + (k < p.amt - each * w.length ? 1 : 0)));
  }
  const pot = potOf(G);
  G.result = { shown, pot, wins: [...wins].map(([s, amt]) => ({ i: G.seats.indexOf(s), amt })), cards: [] };
  G.result.text = [...wins].map(([s, amt]) => `${s.name} wins ${amt.toLocaleString('en-US')}${shown ? ` with ${handName(val.get(s))}` : ''}`).join('. ');
  if (shown) {
    const top = [...wins.keys()].sort((a, b) => val.get(b) - val.get(a))[0];
    G.result.cards = bestFive([...top.hole, ...G.board]);
  }
  say(G, G.result.text);
  for (const [s, amt] of wins) s.chips += amt;
  for (const s of G.seats) {
    s.bet = 0;
    s.total = 0;
    if (!s.out && !s.chips) {
      s.out = true;
      s.last = 'Out';
      say(G, `${s.name} is out`);
    }
  }
  const left = G.seats.filter(s => !s.out).length;
  for (const s of G.seats) if (s.out && !s.place) s.place = left + 1;
  if (left === 1) {
    G.done = true;
    G.seats.find(s => !s.out).place = 1;
  }
  G.turn = -1;
  G.phase = 'show';
}
function chen(h) {
  const a = Math.max(h[0] >> 2, h[1] >> 2), b = Math.min(h[0] >> 2, h[1] >> 2);
  const base = a === 12 ? 10 : a === 11 ? 8 : a === 10 ? 7 : a === 9 ? 6 : (a + 2) / 2;
  if (a === b) return Math.max(5, base * 2);
  const gap = a - b - 1;
  return base + ((h[0] & 3) === (h[1] & 3) ? 2 : 0) - [0, 1, 2, 4][Math.min(gap, 3)] - (gap > 3 ? 1 : 0) + (gap < 2 && a < 10 ? 1 : 0);
}
function equity(hole, board, heats, N) {
  const used = new Set([...hole, ...board]), pool = [];
  for (let c = 0; c < 52; c++) if (!used.has(c)) pool.push(c);
  const draw = at => {
    const j = at + rnd(pool.length - at);
    [pool[at], pool[j]] = [pool[j], pool[at]];
    return pool[at];
  };
  let sum = 0;
  for (let t = 0; t < N; t++) {
    let at = 0;
    const foes = heats.map(h => {
      const need = h ? 4 + 2 * Math.min(h, 3) : -9;
      let two;
      for (let k = 0; k < 8; k++) {
        two = [draw(at), draw(at + 1)];
        if (chen(two) >= need) break;
      }
      at += 2;
      return two;
    });
    const full = [...board];
    while (full.length < 5) full.push(draw(at++));
    const mine = score([...hole, ...full]);
    let ties = 1, lost = false;
    for (const f of foes) {
      const v = score([...f, ...full]);
      if (v > mine) {
        lost = true;
        break;
      }
      if (v === mine) ties++;
    }
    if (!lost) sum += 1 / ties;
  }
  return sum / N;
}
function think(G, i) {
  const s = G.seats[i], o = options(G, i), pot = potOf(G), r = Math.random();
  const foes = live(G).filter(x => x !== s), n = foes.length;
  const noise = (Math.random() - .5) * [.24, .09, .03][G.level];
  const loose = s.loose + [.25, 0, -.15][G.level], agg = s.agg + [-.25, 0, .08][G.level];
  const bluff = s.bluff * [.4, 1, 1.1][G.level];
  const size = f => Math.round((G.cur + Math.max(G.minRaise, (pot + o.call) * f)) / 5) * 5;
  const go = to => ['raise', to > o.max * .75 ? o.max : to];
  if (G.street === 0) {
    const table = G.seats.filter(x => !x.out).length;
    const c = chen(s.hole) + noise * 14 + (6 - table) * .9, deep = (s.chips + s.bet) / G.bb;
    if (deep < 10 && c >= 8.5 + G.raises * 1.5 && o.raise) return ['raise', o.max];
    if (o.raise && c >= 10.5 + G.raises * 3.2 - agg * 2.5 && r < .85) return go(G.raises ? G.cur * 3 : G.bb * (2.5 + Math.random()));
    if (!o.call) return ['call'];
    let need = 6.5 + G.raises * 2.6 - loose * 3;
    if (o.call <= pot * .25) need -= 2;
    if (o.call > s.chips * .35) need += 2.5;
    if (o.raise && !G.raises && r < bluff * .4) return go(G.bb * 3);
    return [c >= need ? 'call' : 'fold'];
  }
  const e = equity(s.hole, G.board, foes.map(f => G.level ? f.heat : 0), [80, 200, 320][G.level]) + noise;
  const fair = 1 / (n + 1), edge = (e - fair) / (1 - fair);
  if (!o.call) {
    if (o.raise && edge > .34 - agg * .16 && r < .5 + agg * .4) return go(size(.4 + Math.random() * .45));
    if (o.raise && r < bluff * (n === 1 ? 1.2 : .35)) return go(size(.5));
    return ['call'];
  }
  if (o.raise && edge > .62 - agg * .12 + G.raises * .1 && r < .35 + agg * .5) return go(size(.6 + Math.random() * .5));
  if (o.raise && G.level && n === 1 && !G.raises && r < bluff * .2) return go(size(.7));
  const odds = o.call / (pot + o.call);
  return [e > odds + .04 - loose * .09 + .06 * o.call / s.chips ? 'call' : 'fold'];
}

export { LEVELS, HANDS_PER_LEVEL, PEOPLE, rnd, live, potOf, score, handName, newGame, startHand, nextStreet, options, act, settle, equity, think };
