// Motor da Sueca: regras puras, sem DOM nem rede.
(function (root) {
  const SUITS = ['E', 'C', 'O', 'P']; // espadas, copas, ouros, paus
  const RANKS = ['2', '3', '4', '5', '6', 'Q', 'J', 'K', '7', 'A']; // da menor para a maior
  const POINTS = { A: 11, 7: 10, K: 4, J: 3, Q: 2 };

  const rank = c => c[0], suit = c => c[1];
  const strength = c => RANKS.indexOf(rank(c));
  const points = c => POINTS[rank(c)] || 0;
  const team = seat => seat % 2;

  function deck(rand = Math.random) {
    const d = SUITS.flatMap(s => RANKS.map(r => r + s));
    for (let i = d.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [d[i], d[j]] = [d[j], d[i]];
    }
    return d;
  }

  function newMatch() {
    return { games: [0, 0], bonus: 0, dealer: 3 };
  }

  function deal(match, rand) {
    const d = deck(rand);
    const hands = [0, 1, 2, 3].map(i => sortHand(d.slice(i * 10, i * 10 + 10)));
    const dealer = match.dealer;
    return {
      match, hands, dealer,
      trumpCard: d[dealer * 10 + Math.floor((rand || Math.random)() * 10)],
      turn: (dealer + 1) % 4,
      trick: [], points: [0, 0], tricks: [0, 0], played: [],
      phase: 'play', // play | trick | over
      result: null,
    };
  }

  function sortHand(h) {
    return h.sort((a, b) => SUITS.indexOf(suit(a)) - SUITS.indexOf(suit(b)) || strength(b) - strength(a));
  }

  // É obrigatório assistir ao naipe puxado; sem ele, joga qualquer carta.
  function legal(hand, trick) {
    if (!trick.length) return hand.slice();
    const follow = hand.filter(c => suit(c) === suit(trick[0].card));
    return follow.length ? follow : hand.slice();
  }

  function winner(trick, trump) {
    let best = trick[0];
    for (const p of trick.slice(1)) {
      const a = p.card, b = best.card;
      if (suit(a) === suit(b) ? strength(a) > strength(b) : suit(a) === trump) best = p;
    }
    return best.seat;
  }

  function play(s, seat, card) {
    if (s.phase !== 'play' || seat !== s.turn) return false;
    if (!legal(s.hands[seat], s.trick).includes(card)) return false;
    s.hands[seat].splice(s.hands[seat].indexOf(card), 1);
    s.trick.push({ seat, card });
    if (s.trick.length === 4) s.phase = 'trick';
    else s.turn = (seat + 1) % 4;
    return true;
  }

  function collect(s) {
    if (s.phase !== 'trick') return;
    const w = winner(s.trick, suit(s.trumpCard)), t = team(w);
    s.points[t] += s.trick.reduce((n, p) => n + points(p.card), 0);
    s.tricks[t]++;
    s.played.push(...s.trick.map(p => p.card));
    s.trick = [];
    s.turn = w;
    s.phase = s.hands[0].length ? 'play' : 'over';
    if (s.phase === 'over') score(s);
  }

  // 61-90 pontos: 1 jogo; 91+: 2; todas as vazas: 4. Empate 60-60: o próximo vale +1.
  // Quem fizer 4 jogos primeiro ganha a partida.
  function score(s) {
    const m = s.match;
    if (s.points[0] === s.points[1]) {
      m.bonus++;
      s.result = { team: null, games: 0 };
    } else {
      const t = s.points[0] > s.points[1] ? 0 : 1;
      const base = s.tricks[t] === 10 ? 4 : s.points[t] > 90 ? 2 : 1;
      s.result = { team: t, games: base + m.bonus };
      m.games[t] += s.result.games;
      m.bonus = 0;
    }
    m.dealer = (m.dealer + 1) % 4;
  }

  // Bot: só usa a própria mão e o que está na mesa.
  function bot(s, seat) {
    const trump = suit(s.trumpCard);
    const options = legal(s.hands[seat], s.trick);
    const cost = c => points(c) * 10 + strength(c) + (suit(c) === trump ? 100 : 0);
    const cheapest = list => list.slice().sort((a, b) => cost(a) - cost(b))[0];

    if (!s.trick.length) {
      const ace = options.find(c => rank(c) === 'A' && suit(c) !== trump);
      return ace || cheapest(options);
    }
    const leading = winner(s.trick, trump);
    const value = s.trick.reduce((n, p) => n + points(p.card), 0);
    if (team(leading) === team(seat)) {
      // parceiro ganhando: se for seguro, descarrega pontos
      const top = s.trick.find(p => p.seat === leading).card;
      const safe = s.trick.length === 3 || rank(top) === 'A' || suit(top) === trump;
      const give = options.filter(c => suit(c) !== trump && rank(c) !== 'A')
        .sort((a, b) => points(b) - points(a))[0];
      return safe && give ? give : cheapest(options);
    }
    const winning = options.filter(c => winner([...s.trick, { seat, card: c }], trump) === seat);
    if (winning.length) {
      const best = cheapest(winning);
      if (suit(best) !== trump || value >= 4 || suit(s.trick[0].card) === trump) return best;
    }
    return cheapest(options);
  }

  const api = { SUITS, RANKS, newMatch, deal, legal, winner, play, collect, bot, points };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Sueca = api;
})(this);
