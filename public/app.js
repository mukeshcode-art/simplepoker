import { ART, POS, rankRows } from '/art.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = n => n.toLocaleString('en-US');
const face = k => `<svg viewBox="0 0 100 100" aria-hidden="true">${ART[k] || ART.fox}</svg>`;
const RN = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
const nth = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const LEVEL = ['easy', 'normal', 'hard'];
let signup = true, V = null, source = null, poll, audio, toastTimer, bet = 0, seen = { hand: 0, board: 0, seq: -1 }, read = 0, dead = false;
let sound = localStorage.getItem('sound') !== 'off';

function toast(t) {
  $('toast').textContent = t;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 3500);
}
async function api(path, data) {
  let r, out;
  try {
    r = await fetch(`/api/${path}`, data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {});
    out = await r.json();
  } catch {
    throw new Error('Cannot reach the server. Check your connection.');
  }
  if (r.ok) return out;
  if (r.status === 401 && !['login', 'register'].includes(path)) {
    close();
    show('auth');
  }
  throw new Error(out.error);
}
const go = fn => async e => {
  e?.preventDefault?.();
  try {
    await fn(e);
  } catch (x) {
    toast(x.message);
  }
};
function show(id) {
  for (const s of ['auth', 'lobby', 'wait', 'app']) $(s).hidden = s !== id;
  $(id).scrollTop = 0;
  clearInterval(poll);
  if (id === 'lobby') poll = setInterval(() => lobby().catch(() => {}), 4000);
}
function authMode() {
  $('authGo').textContent = signup ? 'Create account' : 'Sign in';
  $('authSwap').textContent = signup ? 'I already have an account' : 'Create a new account';
  $('avatars').hidden = !signup;
  $('password').autocomplete = signup ? 'new-password' : 'current-password';
}
async function lobby() {
  const d = await api('lobby'), m = d.me;
  $('hello').innerHTML = `${face(m.avatar)}<div>${esc(m.name)}<small>${fmt(m.points)} points</small></div>`;
  $('rooms').innerHTML = d.rooms.map(r => `<div class="item"><div>${esc(r.name)}<small>${r.status === 'playing' ? 'Your game is running' : `${r.seated} of ${r.max} seated`}, ${fmt(r.stack)} chips${r.bots ? `, ${LEVEL[r.level]} bots` : ''}</small></div><button data-join="${r.id}">${r.mine ? 'Return' : 'Join'}</button></div>`).join('') || '<p class="empty">No open tables yet. Create one and invite your friends.</p>';
  $('leaders').innerHTML = d.leaders.map((u, i) => `<li class="item"><b>${i + 1}</b>${face(u.avatar)}<div>${esc(u.name)}<small>${u.wins} won of ${u.games}</small></div><b>${fmt(u.points)}</b></li>`).join('') || '<li class="empty">Finish a game to take the first spot.</li>';
  $('stats').innerHTML = [['Games won', `${m.wins} of ${m.games}`], ['Hands played', fmt(m.hands)], ['Hands won', m.hands ? Math.round(100 * m.hands_won / m.hands) + '%' : '0%'], ['Biggest pot', fmt(m.biggest)]].map(([t, v]) => `<div><b>${v}</b>${t}</div>`).join('');
  $('results').innerHTML = d.results.map(r => `<div class="item"><div>${esc(r.table_name)}<small>${new Date(r.at).toLocaleDateString()}</small></div><div>${nth(r.place)} of ${r.players}<small>+${r.points} points</small></div></div>`).join('') || '<p class="empty">Nothing here yet.</p>';
}
async function home() {
  close();
  history.replaceState(null, '', '/');
  await lobby();
  show('lobby');
}
function close() {
  source?.close();
  source = null;
  V = null;
  for (const d of ['menu', 'chat']) $(d).close();
}
async function enter(id) {
  const r = await api(`rooms/${encodeURIComponent(id.trim())}/join`, {});
  close();
  history.replaceState(null, '', `/#${r.id}`);
  seen = { hand: 0, board: 0, seq: -1 };
  read = -1;
  source = new EventSource(`/api/rooms/${r.id}/stream`);
  source.onmessage = e => {
    dead = false;
    draw(JSON.parse(e.data));
  };
  source.onerror = () => {
    if (!dead) toast('Reconnecting to the table');
    dead = true;
    if (source?.readyState === 2) go(home)();
  };
}
const room = (verb, data = {}) => api(`rooms/${V.id}/${verb}`, data);
const card = (c, cls = '') => `<div class="card s${c & 3} ${cls}" role="img" aria-label="${RN[c >> 2]} of ${['spades', 'hearts', 'diamonds', 'clubs'][c & 3]}"><i>${['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'][c >> 2]}</i><u>${'♠♥♦♣'[c & 3]}\uFE0E</u></div>`;

function draw(v) {
  const old = V;
  V = v;
  chatLines();
  if (v.status === 'waiting') {
    if ($('wait').hidden) show('wait');
    $('waitName').textContent = v.name;
    $('bigCode').textContent = v.id;
    $('seated').innerHTML = v.players.map(p => `<div class="item">${face(p.kind)}<div>${esc(p.name)}<small>${p.host ? 'Host' : p.online ? 'Ready' : 'Offline'}</small></div></div>`).join('');
    const free = v.opts.max - v.players.length;
    $('waitNote').textContent = !free ? 'The table is full.' : v.opts.bots ? `Bots will take the ${free} empty seat${free > 1 ? 's' : ''}.` : `${free} seat${free > 1 ? 's' : ''} free.`;
    $('start').disabled = !v.host || v.players.length < 2 && !v.opts.bots;
    $('start').textContent = v.host ? 'Start the game' : 'Waiting for the host';
    return;
  }
  if ($('app').hidden) show('app');
  const moved = !old?.game || old.seq !== v.seq || old.status !== v.status;
  table(v);
  if (moved || old.away !== v.away || old.host !== v.host || !!old.game.options !== !!v.game.options) controls(v);
  if (moved && old?.game) noise(old.game, v.game);
}
function table({ name, game: g, status, seq }) {
  const n = g.seats.length, R = g.result, fresh = seen.hand !== g.hand;
  const isWin = i => R?.wins.some(w => w.i === i);
  $('roomName').textContent = name;
  $('blinds').innerHTML = `Blinds <b>${g.sb}/${g.bb}</b><br>${g.until ? `up in ${g.until} hand${g.until > 1 ? 's' : ''}` : 'Top level'}`;
  $('board').innerHTML = [0, 1, 2, 3, 4].map(k => k >= g.board.length ? '<div class="card slot"></div>' : card(g.board[k], (fresh || k >= seen.board ? 'new ' : '') + (R?.cards.includes(g.board[k]) ? 'hot' : ''))).join('');
  $('pot').textContent = `Pot ${fmt(g.pot)}`;
  $('msg').textContent = R ? R.text : g.open ? 'All in. Cards on the table.' : '';
  const clock = i => g.turn === i && g.left ? `<div class="clock" style="--from:${g.left / g.secs / 1000};animation-duration:${g.left}ms"></div>` : '';
  const dealer = i => g.btn === i ? '<span class="dealer" title="Dealer">D</span>' : '';
  $('seats').innerHTML = POS[n - 1].map(([x, y], k) => {
    const i = (g.me + k + 1) % n, s = g.seats[i];
    const dealt = s.cards && !(s.out && g.phase !== 'show'), open = dealt && s.hole;
    const cls = ['seat', x > 50 && 'right', dealt && s.folded && 'folded', !dealt && 'gone', g.turn === i && 'turn', isWin(i) && 'win', open && 'open'].filter(Boolean).join(' ');
    const hole = !dealt || s.folded ? '' : open ? s.hole.map(c => card(c, R?.cards.includes(c) ? 'hot' : '')).join('') : `<div class="card back ${fresh ? 'new' : ''}"></div>`.repeat(2);
    const tag = R?.shown && open ? s.made.split(',')[0] : s.state || (g.turn === i ? 'Thinking' : s.last);
    return `<div class="${cls}" style="left:${x}%;top:${y}%">${dealer(i)}<div class="face">${face(s.kind)}</div><div class="hole">${hole}</div><div class="plate"><b>${esc(s.name)}</b>${fmt(s.chips)}</div>${clock(i)}${tag ? `<span class="tag">${tag}</span>` : ''}</div>`;
  }).join('');
  const me = g.seats[g.me];
  $('me').className = [me.folded && 'folded', g.turn === g.me && 'turn', isWin(g.me) && 'win'].filter(Boolean).join(' ');
  $('me').innerHTML = `<div class="hole">${(me.hole || []).map(c => card(c, (fresh ? 'new ' : '') + (R?.cards.includes(c) ? 'hot' : ''))).join('')}</div><div class="side">${dealer(g.me)}${me.last ? `<span class="tag">${me.last}</span>` : ''}<div class="plate"><b>You</b>${fmt(me.chips)}</div>${clock(g.me)}</div>`;
  $('log').textContent = g.log.join('\n').trim();
  seen = { hand: g.hand, board: g.board.length, seq };
}
function controls({ game: g, status, host, away }) {
  const me = g.seats[g.me], C = $('ctl'), o = g.options;
  if (status === 'done') {
    const order = [...g.seats].sort((a, b) => a.place - b.place);
    C.innerHTML = `<div style="text-align:center;font-size:20px;font-weight:700">${me.place === 1 ? 'You won the game!' : `You finished ${nth(me.place)} of ${g.seats.length}`} +${me.points} points</div><div class="standing">${order.map(s => `<span>${nth(s.place)} ${esc(s.name)}</span>`).join('')}</div><div class="row"><button data-leave>Lobby</button><button class="go" id="again" ${host ? '' : 'disabled'}>${host ? 'Play again' : 'Host can restart'}</button></div>`;
    return;
  }
  if (away && !me.out) {
    C.innerHTML = '<div id="waiting">You were away, so your hands are being folded.</div><button class="go" id="back">I\'m back</button>';
    return;
  }
  if (!o) {
    const t = me.out ? `You finished ${nth(me.place)}. You can watch the rest.` : g.phase === 'show' ? 'Next hand in a moment' : me.folded ? 'You folded this hand.' : g.turn >= 0 ? `${esc(g.seats[g.turn].name)} is thinking` : 'Dealing';
    C.innerHTML = `${me.made && !me.folded ? `<div id="info"><span>You have <b>${me.made}</b></span></div>` : ''}<div id="waiting">${t}</div>${me.out ? '<button data-leave>Back to the lobby</button>' : ''}`;
    return;
  }
  const at = f => Math.max(o.min, Math.min(o.max, Math.round(g.cur + (g.pot + o.call) * f)));
  C.innerHTML = `<div id="info"><span>You have <b>${me.made}</b></span>${g.coach != null ? `<span>Win chance <b>${g.coach}%</b></span>` : ''}</div>
${o.raise ? `<div class="row pre">${[['Min', o.min], ['½ pot', at(.5)], ['Pot', at(1)], ['All in', o.max]].map(([t, v]) => `<button data-to="${v}">${t}</button>`).join('')}</div><input type="range" id="amt" aria-label="Raise amount" min="${o.min}" max="${o.max}" value="${o.min}">` : ''}
<div class="row main">${o.call ? '<button id="fold">Fold</button>' : ''}<button id="call">${o.call ? `${o.call === me.chips ? 'All in' : 'Call'} ${fmt(o.call)}` : 'Check'}</button>${o.raise ? '<button id="raise"></button>' : ''}</div>`;
  if (o.raise) setBet(o.min);
}
function setBet(v) {
  const o = V.game.options;
  if (v < o.max && v > o.min) v = Math.max(o.min, Math.round(v / 5) * 5);
  bet = Math.min(o.max, v);
  $('amt').value = bet;
  $('raise').textContent = bet === o.max ? `All in ${fmt(bet)}` : `${V.game.cur ? 'Raise to' : 'Bet'} ${fmt(bet)}`;
}
function chatLines() {
  const L = $('lines'), last = V.chat.at(-1)?.n || 0;
  if (read < 0 || $('chat').open) read = last;
  const html = V.chat.map(c => `<p><b>${esc(c.name)}</b> ${esc(c.text)}</p>`).join('') || '<p class="empty">Say hello to the table.</p>';
  if (L.dataset.n !== `${V.id}${last}`) {
    L.innerHTML = html;
    L.dataset.n = `${V.id}${last}`;
    L.scrollTop = 1e6;
  }
  const n = V.chat.filter(c => c.n > read && !c.mine).length;
  for (const b of document.querySelectorAll('[data-chat]')) b.textContent = n ? `Chat (${n})` : 'Chat';
}
function beep(f, d, vol, at = 0) {
  if (!sound || !audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
  o.type = 'triangle';
  o.frequency.value = f;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(.001, t + d);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + d);
}
function noise(a, b) {
  if (b.result && !a.result && b.result.wins.some(w => w.i === b.me)) [523, 659, 784, 1047].forEach((f, k) => beep(f, .2, .08, k * .1));
  else if (b.options) [660, 880].forEach((f, k) => beep(f, .1, .07, k * .1));
  else [1900, 2300, 2100].forEach((f, k) => beep(f, .04, .04, k * .045));
}
const act = kind => {
  if (!V?.game?.options) return;
  for (const b of $('ctl').querySelectorAll('.main button')) b.disabled = true;
  return room('act', { kind, to: bet, seq: V.seq }).catch(e => {
    if (V?.game) controls(V);
    throw e;
  });
};

addEventListener('pointerdown', () => {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
  } catch {}
});
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.to) setBet(+d.to);
  else if (d.join) go(() => enter(d.join))();
  else if ('close' in d) b.closest('dialog').close();
  else if ('chat' in d) {
    $('chat').showModal();
    chatLines();
    $('lines').scrollTop = 1e6;
  } else if ('leave' in d) go(async () => {
    await room('leave');
    await home();
  })();
  else if (['fold', 'call', 'raise'].includes(b.id)) go(() => act(b.id))();
  else if (b.id === 'again' || b.id === 'start') go(() => room('start'))();
  else if (b.id === 'back') go(() => room('back'))();
});
$('ctl').addEventListener('input', e => e.target.id === 'amt' && setBet(+e.target.value));
addEventListener('keydown', e => {
  if (!V?.game || $('menu').open || $('chat').open || e.ctrlKey || e.metaKey || e.altKey) return;
  const id = { f: 'fold', c: 'call', r: 'raise' }[e.key.toLowerCase()];
  if (id) $(id)?.click();
});
$('authSwap').onclick = () => {
  signup = !signup;
  authMode();
};
$('authForm').onsubmit = go(async () => {
  await api(signup ? 'register' : 'login', { name: $('name').value, password: $('password').value, avatar: document.querySelector('[name=avatar]:checked').value });
  $('password').value = '';
  await boot();
});
$('logout').onclick = go(async () => {
  await api('logout', {});
  show('auth');
});
$('quick').onclick = go(async () => enter((await api('rooms', { name: 'Bots table', open: false, start: true })).id));
$('newForm').onsubmit = go(async () => {
  const o = { name: $('tname').value };
  for (const k of ['max', 'stack', 'secs', 'level']) o[k] = +$(k).value;
  for (const k of ['bots', 'coach', 'open']) o[k] = $(k).checked;
  await enter((await api('rooms', o)).id);
});
$('codeForm').onsubmit = go(async () => {
  await enter($('code').value);
  $('code').value = '';
});
$('chatForm').onsubmit = go(async () => {
  await room('chat', { text: $('text').value });
  $('text').value = '';
});
$('copy').onclick = async () => {
  const link = `${location.origin}/#${V.id}`;
  try {
    await navigator.clipboard.writeText(link);
    toast('Invite link copied');
  } catch {
    toast(link);
  }
};
$('menuBtn').onclick = () => {
  $('sound').checked = sound;
  $('menu').showModal();
  $('log').scrollTop = 1e6;
};
$('sound').onchange = () => {
  sound = $('sound').checked;
  localStorage.setItem('sound', sound ? 'on' : 'off');
};
$('faces').innerHTML = Object.keys(ART).map(face).join('');
$('avatars').insertAdjacentHTML('beforeend', Object.keys(ART).map((k, i) => `<label class="pick"><input type="radio" name="avatar" value="${k}" aria-label="${k}" ${i ? '' : 'checked'}>${face(k)}</label>`).join(''));
$('ranks').innerHTML = rankRows.map(([t, c]) => `<div class="rank"><span>${t}</span><div>${c.map(x => card(x)).join('')}</div></div>`).join('');
addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  if (id && id !== V?.id && $('auth').hidden) go(() => enter(id))();
});
async function boot() {
  const id = location.hash.slice(1);
  try {
    await lobby();
  } catch (e) {
    show('auth');
    if (!e.message.startsWith('Sign in')) toast(e.message);
    return;
  }
  show('lobby');
  if (id) await go(() => enter(id))();
}
authMode();
boot();
