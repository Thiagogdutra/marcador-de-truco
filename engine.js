/*
 * Motor do marcador de truco.
 *
 * Ideia central (event sourcing): o estado do jogo NUNCA é editado direto.
 * Toda ação vira um "evento" guardado numa lista. O estado atual é sempre
 * recalculado aplicando os eventos, em ordem, sobre o estado inicial.
 *
 *   estado = eventos.reduce(aplicar, estadoInicial(config))
 *
 * Vantagens:
 *  - Desfazer = remover o último evento e recalcular.
 *  - Histórico completo de graça.
 *  - Na versão com servidor, os celulares mandam só eventos; o servidor
 *    valida com ESTA MESMA função (validar) e repassa para todos.
 *
 * Este arquivo não sabe nada de tela (sem DOM), por isso roda igual no
 * navegador e no Node (servidor).
 */
(function (root) {
  'use strict';

  var LADDER = [1, 3, 6, 9, 12];
  var CALL_NAMES = { 3: 'Truco', 6: 'Seis', 9: 'Nove', 12: 'Doze' };

  var DEFAULT_CONFIG = {
    mode: 'duplas',          // '1x1' | 'duplas'
    teams: ['Nós', 'Eles'],
    players: ['Jogador 1', 'Jogador 2', 'Jogador 3', 'Jogador 4'], // ordem na mesa
    target: 12,              // pontos para vencer a partida
    maoDeOnze: true,         // quem chega a target-1 decide se joga (vale 3) ou corre
    maoDeFerro: true,        // os dois em target-1: cartas viradas, vale 1, sem truco
    trucoNaOnzePerde: false, // pedir truco na mão de onze entrega a partida
    firstMao: 0,             // índice do lugar que começa sendo a mão
    sides: ['A', 'B']        // ids das duplas/jogadores que estão na mesa (lado 0 e lado 1)
  };

  function validSides(x) { return Array.isArray(x) && x.length === 2 && typeof x[0] === 'string' && typeof x[1] === 'string' && x[0] !== x[1] && !!x[0] && !!x[1]; }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function normalizeConfig(c) {
    var cfg = Object.assign(clone(DEFAULT_CONFIG), c || {});
    var n = cfg.mode === '1x1' ? 2 : 4;
    cfg.players = cfg.players.slice(0, n);
    while (cfg.players.length < n) cfg.players.push('Jogador ' + (cfg.players.length + 1));
    cfg.target = Math.max(3, Math.min(99, parseInt(cfg.target, 10) || 12));
    cfg.firstMao = ((parseInt(cfg.firstMao, 10) || 0) % n + n) % n;
    if (!validSides(cfg.sides)) cfg.sides = ['A', 'B'];
    return cfg;
  }

  /* Jogadores sentam alternando duplas: 0 e 2 são do time 0; 1 e 3 do time 1. */
  function teamOf(playerIdx) { return playerIdx % 2; }

  function nextValue(v) {
    var i = LADDER.indexOf(v);
    return i >= 0 && i < LADDER.length - 1 ? LADDER[i + 1] : null;
  }

  function freshHand(s) {
    var edge = s.config.target - 1;
    var a = s.scores[0] === edge, b = s.scores[1] === edge;
    var kind = 'normal', onzeTeam = null;
    if (a && b && s.config.maoDeFerro) kind = 'ferro';
    else if ((a || b) && !(a && b) && s.config.maoDeOnze) { kind = 'onze'; onzeTeam = a ? 0 : 1; }
    return {
      kind: kind,            // 'normal' | 'onze' | 'ferro'
      onzeTeam: onzeTeam,    // time que está com target-1
      onzeDecided: false,
      value: 1,              // quanto vale a mão agora
      pending: null,         // { by: time, val: valor pedido } enquanto o outro responde
      lastRaiseBy: null      // o mesmo time não pode aumentar duas vezes seguidas
    };
  }

  function initialState(config) {
    var cfg = normalizeConfig(config);
    var s = {
      config: cfg,
      scores: [0, 0],
      wins: [0, 0],          // vitórias de cada lado desde que esses dois se enfrentam
      sides: cfg.sides.slice(),
      winsById: {},          // ranking: vitórias por dupla/jogador (id)
      playedById: {},        // partidas jogadas por dupla/jogador
      mao: cfg.firstMao,
      startMao: cfg.firstMao,  // quem foi a mão na primeira mão desta partida
      matchNo: 1,
      matchOver: null,       // time vencedor da partida atual, ou null
      hand: null,
      handLog: [],           // mãos da partida atual
      matches: []            // partidas encerradas
    };
    s.hand = freshHand(s);
    return s;
  }

  /*
   * Pontos que um time pode receber quando se registra só o resultado da mão
   * (evento 'result'). Mantém mão de onze e mão de ferro coerentes:
   *  - normal: 1, 3, 6, 9 ou 12
   *  - mão de ferro: só 1
   *  - mão de onze: o time que está com 11 só ganha 3 (jogou e venceu);
   *    o adversário ganha 3 (o de 11 jogou e perdeu) ou 1 (o de 11 correu).
   */
  function allowedResults(s, team) {
    var h = s.hand;
    if (s.matchOver !== null) return [];
    if (h.kind === 'ferro') return [1];
    if (h.kind === 'onze') return team === h.onzeTeam ? [3] : [1, 3];
    return LADDER.slice();
  }

  function resultHow(s, team, pts) {
    var h = s.hand;
    if (h.kind === 'ferro') return 'mão de ferro';
    if (h.kind === 'onze') return team !== h.onzeTeam && pts === 1 ? 'o outro time correu da mão de onze' : 'mão de onze';
    return pts === 1 ? 'simples' : CALL_NAMES[pts].toLowerCase();
  }

  /* Retorna null se o evento é permitido, ou o motivo se não for. */
  function validate(s, e) {
    var h = s.hand;
    if (s.matchOver !== null && e.t !== 'newMatch') return 'A partida acabou';
    switch (e.t) {
      case 'truco': {
        if (e.by !== 0 && e.by !== 1) return 'Time inválido';
        if (h.kind === 'ferro') return 'Sem truco na mão de ferro';
        if (h.kind === 'onze' && !s.config.trucoNaOnzePerde) return 'Sem truco na mão de onze';
        if (h.kind === 'onze' && !h.onzeDecided) return 'Decidam a mão de onze primeiro';
        if (h.pending) {
          if (e.by === h.pending.by) return 'Aguardando a resposta do outro time';
          if (!nextValue(h.pending.val)) return 'Já está valendo doze';
          return null;
        }
        if (h.lastRaiseBy === e.by) return 'Só o outro time pode aumentar agora';
        if (!nextValue(h.value)) return 'Já está valendo doze';
        return null;
      }
      case 'accept':
      case 'run':
        return h.pending ? null : 'Ninguém pediu truco';
      case 'win':
        if (e.team !== 0 && e.team !== 1) return 'Time inválido';
        if (h.pending) return 'Respondam o pedido primeiro';
        if (h.kind === 'onze' && !h.onzeDecided) return 'Decidam a mão de onze primeiro';
        return null;
      case 'result':
        if (e.team !== 0 && e.team !== 1) return 'Time inválido';
        if (h.pending) return 'Respondam o pedido primeiro';
        return allowedResults(s, e.team).indexOf(e.pts) >= 0 ? null : 'Pontuação não permitida nesta mão';
      case 'setScore': {                      // ajustar o placar (ex.: começar uma partida já em andamento)
        var v = e.scores;
        if (!Array.isArray(v) || v.length !== 2) return 'Placar inválido';
        for (var i = 0; i < 2; i++) if (v[i] !== Math.floor(v[i]) || v[i] < 0 || v[i] > s.config.target - 1) return 'Cada lado vai de 0 a ' + (s.config.target - 1);
        if (e.mao !== undefined && (e.mao !== Math.floor(e.mao) || e.mao < 0 || e.mao >= s.config.players.length)) return 'Lugar da mão inválido';
        return null;
      }
      case 'onzePlay':
      case 'onzeRun':
        return h.kind === 'onze' && !h.onzeDecided ? null : 'Não é mão de onze';
      case 'newMatch':
        if (s.matchOver === null) return 'A partida ainda está em andamento';
        if (e.sides !== undefined && !validSides(e.sides)) return 'Escolham dois lados diferentes';
        return null;
      default:
        return 'Evento desconhecido';
    }
  }

  function endHand(s, team, pts, how) {
    s.scores[team] = Math.min(s.config.target, s.scores[team] + pts);
    s.handLog.push({ team: team, pts: pts, how: how, mao: s.mao, score: s.scores.slice() });
    var n = s.config.players.length;
    s.mao = (s.mao + 1) % n;              // a mão gira a cada mão jogada
    if (s.scores[team] >= s.config.target) {
      s.matchOver = team;
      s.wins[team]++;
      var wid = s.sides[team];
      s.winsById[wid] = (s.winsById[wid] || 0) + 1;
      s.sides.forEach(function (id) { s.playedById[id] = (s.playedById[id] || 0) + 1; });
      s.matches.push({ n: s.matchNo, winner: team, winnerId: wid, startMao: s.startMao, log: s.handLog.slice(), sides: s.sides.slice(), score: s.scores.slice(), hands: s.handLog.length });
    } else {
      s.hand = freshHand(s);
    }
  }

  /* Aplica um evento. Não altera o estado recebido: devolve um novo. */
  function apply(state, e) {
    var why = validate(state, e);
    if (why) throw new Error(why);
    var s = clone(state), h = s.hand;
    switch (e.t) {
      case 'truco':
        if (h.kind === 'onze') {             // regra dura: quem pede truco na mão de onze perde a partida
          var other = 1 - e.by;
          endHand(s, other, s.config.target, 'truco na mão de onze');
          break;
        }
        if (h.pending) {                      // aceitou e já aumentou
          h.value = h.pending.val;
          h.lastRaiseBy = h.pending.by;
          h.pending = { by: e.by, val: nextValue(h.value) };
        } else {
          h.pending = { by: e.by, val: nextValue(h.value) };
        }
        break;
      case 'accept':
        h.value = h.pending.val;
        h.lastRaiseBy = h.pending.by;
        h.pending = null;
        break;
      case 'run':                             // corrida: quem pediu leva o valor de antes do pedido
        endHand(s, h.pending.by, h.value, 'corrida');
        break;
      case 'win':
        endHand(s, e.team, h.value,
          h.kind === 'ferro' ? 'mão de ferro' : h.kind === 'onze' ? 'mão de onze' : h.value === 1 ? 'simples' : CALL_NAMES[h.value].toLowerCase());
        break;
      case 'result':                          // registro direto: quem ganhou e quanto
        endHand(s, e.team, e.pts, resultHow(s, e.team, e.pts));
        break;
      case 'setScore':
        s.scores = e.scores.slice();
        if (e.mao !== undefined) {
          s.mao = e.mao;
          if (!s.handLog.some(function (x) { return !x.adj; })) s.startMao = e.mao; // nenhuma mão jogada ainda: esta é a mão inicial
        }
        s.handLog.push({ adj: true, team: null, pts: 0, how: 'ajuste', mao: s.mao, score: s.scores.slice() });
        s.hand = freshHand(s);                // recalcula mão de onze / mão de ferro
        break;
      case 'onzePlay':
        h.onzeDecided = true;
        h.value = 3;
        break;
      case 'onzeRun':
        endHand(s, 1 - h.onzeTeam, 1, 'correu da mão de onze');
        break;
      case 'newMatch':
        var winnerId = s.sides[s.matchOver];
        if (e.sides && (e.sides[0] !== s.sides[0] || e.sides[1] !== s.sides[1])) {
          s.sides = e.sides.slice();
          s.wins = [0, 0];                     // mudou o confronto: placar de vitórias do confronto recomeça
        }
        // Quem venceu e continua na mesa começa sendo a mão: o jogador dele que viria primeiro na rotação.
        var wt = s.sides.indexOf(winnerId);
        if (wt >= 0 && teamOf(s.mao) !== wt) s.mao = (s.mao + 1) % s.config.players.length;
        s.startMao = s.mao;
        s.scores = [0, 0];
        s.matchOver = null;
        s.matchNo++;
        s.handLog = [];
        s.hand = freshHand(s);
        break;
    }
    return s;
  }

  function replay(config, events) {
    return events.reduce(apply, initialState(config));
  }

  var api = {
    LADDER: LADDER, CALL_NAMES: CALL_NAMES, DEFAULT_CONFIG: DEFAULT_CONFIG,
    normalizeConfig: normalizeConfig, initialState: initialState,
    validate: validate, apply: apply, replay: replay, allowedResults: allowedResults,
    teamOf: teamOf, nextValue: nextValue
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TrucoEngine = api;
})(this);
