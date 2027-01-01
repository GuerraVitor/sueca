// Interface e rede. O dono da sala guarda o jogo e envia a cada um só a própria mão.
const $ = id => document.getElementById(id);
const PREFIX = 'sueca-online-';
const SYMBOL = { E: '♠', C: '♥', O: '♦', P: '♣' };

let isHost = false, peer = null, hostConn = null, state = null, code = '';
let seats = [null, null, null, null]; // {name, token, conn, bot}
let timer = null, view = null;

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
// sessionStorage: sobrevive ao recarregar, mas cada aba é um jogador diferente
let token = Math.random().toString(36).slice(2);
try { token = sessionStorage.getItem('sueca-token') || token; sessionStorage.setItem('sueca-token', token); } catch {}
$('name').value = store.get('sueca-name') || '';
$('joinCode').value = (new URLSearchParams(location.search).get('sala') || '').toUpperCase().slice(0, 5);

const myName = () => {
  const n = $('name').value.trim() || 'Jogador';
  store.set('sueca-name', n);
  return n;
};
const show = id => ['home', 'lobby', 'game'].forEach(s => $(s).hidden = s !== id);
const say = text => { $('homeMsg').textContent = $('lobbyMsg').textContent = text; };

// ---------- dono da sala ----------
function hostSetup() {
  isHost = true;
  seats = [{ name: myName(), token }, null, null, null];
}

$('solo').onclick = () => { hostSetup(); startMatch(); };

$('create').onclick = () => {
  if (!window.Peer) return say('Sem conexão com o serviço online.');
  hostSetup();
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code = Array.from({ length: 5 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
  say('Criando sala…');
  peer = new Peer(PREFIX + code);
  peer.on('open', () => { say(''); show('lobby'); renderLobby(); });
  peer.on('error', e => say('Erro de conexão: ' + e.type));
  peer.on('connection', conn => {
    conn.on('data', msg => onGuest(conn, msg));
    conn.on('close', () => onLeave(conn));
  });
};

function onGuest(conn, msg) {
  if (!msg || typeof msg !== 'object') return;
  let i = seats.findIndex(s => s && s.conn === conn);
  if (msg.type === 'hello') {
    const name = String(msg.name).slice(0, 12), tk = String(msg.token);
    i = seats.findIndex((s, n) => n > 0 && s && s.token === tk); // voltando
    if (i < 0 && !state) i = seats.findIndex(s => !s);
    if (i < 0) return conn.send({ type: 'full' });
    seats[i] = { name, token: tk, conn };
    broadcast();
    schedule();
  } else if (msg.type === 'play' && i > 0 && state) {
    act(i, msg.card);
  }
}

function onLeave(conn) {
  const i = seats.findIndex(s => s && s.conn === conn);
  if (i < 0) return;
  if (state) { seats[i].conn = null; seats[i].bot = true; } // bot assume até voltar
  else seats[i] = null;
  broadcast();
  schedule();
}

function startMatch() {
  seats = seats.map((s, i) => s || { name: ['', 'Bia', 'Caio', 'Duda'][i], bot: true });
  state = Sueca.deal(Sueca.newMatch());
  broadcast();
  schedule();
}

function nextHand() {
  const over = state.match.games.some(g => g >= 4);
  state = Sueca.deal(over ? Sueca.newMatch() : state.match);
  broadcast();
  schedule();
}

function act(seat, card) {
  if (!Sueca.play(state, seat, card)) return;
  broadcast();
  schedule();
}

// agenda a jogada do bot ou o recolhimento da vaza
function schedule() {
  clearTimeout(timer);
  if (!state) return;
  if (state.phase === 'trick') {
    timer = setTimeout(() => { Sueca.collect(state); broadcast(); schedule(); }, 1500);
  } else if (state.phase === 'play' && seats[state.turn].bot) {
    timer = setTimeout(() => act(state.turn, Sueca.bot(state, state.turn)), 800);
  } else if (state.phase === 'play' && state.turn > 0) {
    // convidado sem responder por 60 s: o bot joga por ele
    timer = setTimeout(() => act(state.turn, Sueca.bot(state, state.turn)), 60000);
  }
}

const viewFor = i => ({
  type: 'view', seat: i,
  names: seats.map(s => s ? s.name + (s.bot ? ' 🤖' : '') : null),
  game: state && {
    hand: state.hands[i], trick: state.trick, turn: state.turn, phase: state.phase,
    trumpCard: state.trumpCard, dealer: state.dealer, points: state.points,
    games: state.match.games, result: state.result,
  },
});

function broadcast() {
  seats.forEach((s, i) => { if (s && s.conn && s.conn.open) s.conn.send(viewFor(i)); });
  render(viewFor(0));
}

// ---------- convidado ----------
$('join').onclick = () => {
  if (!window.Peer) return say('Sem conexão com o serviço online.');
  code = $('joinCode').value.trim().toUpperCase();
  if (code.length !== 5) return say('O código tem 5 caracteres.');
  isHost = false;
  say('Conectando…');
  if (peer) peer.destroy();
  peer = new Peer();
  peer.on('error', e => say(e.type === 'peer-unavailable' ? 'Sala não encontrada.' : 'Erro de conexão: ' + e.type));
  peer.on('open', () => {
    hostConn = peer.connect(PREFIX + code, { reliable: true });
    hostConn.on('open', () => hostConn.send({ type: 'hello', name: myName(), token }));
    hostConn.on('data', msg => msg.type === 'full' ? say('Sala cheia ou jogo já começou.') : render(msg));
    hostConn.on('close', () => { show('home'); say('A conexão com a sala caiu.'); });
  });
};

// ---------- tela ----------
function renderLobby() {
  $('code').textContent = code;
  $('start').hidden = !isHost;
  const names = view ? view.names : seats.map(s => s && s.name);
  $('players').replaceChildren(...names.map((n, i) =>
    el('p', '', `${n || 'vago'} — dupla ${i % 2 ? 'B' : 'A'}`)));
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function cardEl(c, tag = 'div') {
  const e = el(tag, 'card' + ('CO'.includes(c[1]) ? ' red' : ''));
  e.append(el('span', '', c[0]), el('span', '', SYMBOL[c[1]]));
  e.setAttribute('aria-label', c[0] + ' ' + SYMBOL[c[1]]);
  return e;
}

function render(v) {
  view = v;
  const g = v.game;
  if (!g) { say(''); show('lobby'); return renderLobby(); }
  show('game');
  const me = v.seat, mine = me % 2;
  $('score').textContent = `Jogos: nós ${g.games[mine]} × ${g.games[1 - mine]} eles`;
  $('trump').textContent = `Trunfo ${g.trumpCard[0]}${SYMBOL[g.trumpCard[1]]} (${v.names[g.dealer]})`;
  $('pts').textContent = `${g.points[mine]} × ${g.points[1 - mine]} pts`;

  $('table').replaceChildren(...['bottom', 'right', 'top', 'left'].map((pos, off) => {
    const seat = (me + off) % 4;
    const slot = el('div', 'slot');
    slot.style.gridArea = pos;
    slot.append(el('div', 'who' + (g.phase === 'play' && g.turn === seat ? ' turn' : ''), v.names[seat]));
    const p = g.trick.find(t => t.seat === seat);
    if (p) slot.append(cardEl(p.card));
    return slot;
  }));

  const myTurn = g.phase === 'play' && g.turn === me;
  const ok = myTurn ? Sueca.legal(g.hand, g.trick) : [];
  $('hand').replaceChildren(...g.hand.map(c => {
    const b = cardEl(c, 'button');
    b.disabled = !ok.includes(c);
    b.onclick = () => {
      if (isHost) act(me, c);
      else { b.disabled = true; hostConn.send({ type: 'play', card: c }); }
    };
    return b;
  }));

  let status = myTurn ? 'Sua vez' : '';
  if (g.phase === 'over') {
    const r = g.result;
    status = r.team === null ? 'Empate 60 × 60: a próxima vale mais um jogo.'
      : `${r.team === mine ? 'Nós ganhamos' : 'Eles ganharam'} ${r.games} jogo(s).`;
    if (g.games.some(x => x >= 4)) status += g.games[mine] >= 4 ? ' Partida nossa! 🏆' : ' Partida deles.';
    else if (!isHost) status += ' Aguarde o dono da sala.';
  }
  $('status').textContent = status;
  $('next').hidden = !(isHost && g.phase === 'over');
  $('next').textContent = g.games.some(x => x >= 4) ? 'Nova partida' : 'Próxima mão';
}

$('start').onclick = startMatch;
$('next').onclick = nextHand;
$('share').onclick = async () => {
  const url = `${location.origin}${location.pathname}?sala=${code}`;
  try { await navigator.clipboard.writeText(url); say('Link copiado.'); }
  catch { say(url); }
};
