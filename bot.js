// 三種難度共享落子規則。候選點只用於縮小搜尋範圍，合法性仍由 Go.play 決定。
((Go) => {
  'use strict';

  const points = Array.from({length:81}, (_,p) => p);
  const distance = (p,q) => Math.abs(p%9-q%9) + Math.abs(Math.floor(p/9)-Math.floor(q/9));
  const near = points.map(p => points.filter(q => distance(p,q) === 1));
  const diagonal = points.map(p => points.filter(q => distance(p,q) === 2 && Math.abs(p%9-q%9) === 1));
  const rings = points.map(p => [2,3,4].map(d=>points.filter(q=>distance(p,q) === d)));
  const edge = points.map(p=>Math.min(p%9,8-p%9,Math.floor(p/9),8-Math.floor(p/9)));
  const stars = [20,24,56,60];
  const levels = {
    easy:   { widths:[10], extensions:0 },
    normal: { widths:[12,9,7], extensions:2 },
    hard:   { widths:[16,9,7,5,4], extensions:3 }
  };

  function eye(board,p,color) {
    if (!near[p].every(q=>board[q] === color)) return false;
    const hostile = diagonal[p].filter(q=>board[q] === 3-color).length;
    return hostile <= (near[p].length === 4 ? 1 : 0);
  }

  // 每串棋只走訪一次，以共用的氣分析哪些落子能提子、救棋或切斷對方。
  function analyze(state) {
    const { board } = state;
    const chains = [], chainAt = Array(81);
    let count = 0;
    for (const p of points) {
      if (!board[p] || chainAt[p]) continue;
      const g = Go.group(board,p);
      const chain = {color:board[p], size:g.stones.length, air:g.liberties.length};
      chains.push(chain);
      count += chain.size;
      for (const q of g.stones) chainAt[q] = chain;
    }
    return {chains,chainAt,count};
  }

  function candidates(state, info, urgentOnly) {
    const { board,turn } = state;
    const { count,chainAt } = info;
    const moves = [];
    const owner = !urgentOnly && count >= 14 && board.includes(1) && board.includes(2) ? Go.score(board).owner : null;
    for (const p of points) {
      if (board[p] || eye(board,p,turn)) continue;
      let capture = 0, save = 0, threaten = 0, balance = 0;
      let allies = 0, enemies = 0, space = 0, canConnect = false;
      const checked = [];
      for (const q of near[p]) {
        const g = chainAt[q];
        if (!g) { space++; continue; }
        if (checked.includes(g)) continue;
        checked.push(g);
        if (g.color === turn) {
          allies++;
          if (g.air === 1) save += g.size;
          if (g.air === 2) balance += 3;
          if (g.air >= 3) canConnect = true;
        } else {
          enemies++;
          if (g.air === 1) capture += g.size;
          if (g.air === 2) threaten += g.size;
          if (g.air === 3) balance += 2;
        }
      }
      if (urgentOnly && !capture && !save) continue;
      if (!capture && !save && owner?.[p]) continue;
      if (!capture && !canConnect && space < 2 && !allies) continue;
      let mine=allies, theirs=enemies;
      for (const q of rings[p][0]) {
        if (board[q] === turn) mine++;
        else if (board[q]) theirs++;
      }
      if (!capture && !save && !threaten) {
        if ((mine >= 2 && !theirs) || (!mine && theirs >= 3)) continue;
      }
      const influence = !theirs && !mine ? (stars.includes(p) ? 7 : 4) : 0;
      const contact = mine && theirs ? 4 - Math.abs(mine-theirs) : 0;
      const link = (allies >= 2 ? 5 : 0) + (enemies >= 2 ? 5 : 0);
      const shape = [0,2,4,3,3][edge[p]] + space + influence + contact + link + balance;
      const priority = capture * 32 + save * 27 + (threaten ? Math.min(18,6+threaten*2) : 0) + shape;
      moves.push({p, priority, capture, save, threaten});
    }
    return moves.sort((a,b)=>b.priority-a.priority);
  }

  // 估計盤上勢力和棋串安全性。被叫吃時輪到誰、能否立即提取都會影響分數。
  function evaluate(state, info) {
    const { board,turn } = state;
    let diff = 0;
    for (const g of info.chains) {
      let value = g.size;
      if (g.air === 1) value -= (g.color === turn ? .72 : 1.72) * g.size + .5;
      else if (g.air === 2) value -= .36 * Math.sqrt(g.size) + .25;
      else if (g.air === 3) value -= .14;
      else value += .05 * Math.min(6,g.air-3);
      diff += g.color === 1 ? value : -value;
    }
    for (const p of points) {
      if (board[p]) continue;
      let force=0, weight=0;
      for (let r=0;r<4;r++) {
        const pressure = [1,.45,.19,.08][r];
        for (const q of r===0 ? near[p] : rings[p][r-1]) {
          if (!board[q]) continue;
          const w = info.chainAt[q].air === 1 ? .18 * pressure : pressure;
          force += board[q] === 1 ? w : -w;
          weight += w;
        }
      }
      diff += force/(weight+1.35);
    }
    return turn === 1 ? diff : -diff;
  }

  // 選擇性負極大值搜尋。深度用盡後，若仍有棋串被叫吃，優先讀完局部交換。
  function search(state, config, depth, alpha, beta) {
    const info = analyze(state);
    const extra = depth - config.widths.length;
    const urgentOnly = extra >= 0;
    let best = urgentOnly ? evaluate(state,info) : -Infinity;
    if (urgentOnly && (best >= beta || extra >= config.extensions || !info.chains.some(g=>g.air===1))) {
      return {value:best, point:null};
    }
    let point = null, examined = 0;
    const limit = urgentOnly ? 3 : config.widths[depth];
    for (const m of candidates(state,info,urgentOnly)) {
      const move = Go.play(state,m.p);
      if (!move.ok) continue;
      const next = move.state;
      const chain = Go.group(next.board,m.p);
      if (chain.liberties.length === 1 && (!m.capture || Go.play(next,chain.liberties[0]).ok)) continue;
      const tactical = m.save + m.capture;
      const bias = depth === 0
        ? Math.min(25,m.priority) * .018 + (tactical ? (info.count < 10 ? 4.5 : 1.45) + .2 * tactical : 0)
        : 0;
      const score = bias - search(next,config,depth+1,bias-beta,bias-alpha).value;
      if (score > best) { best=score; point=m.p; }
      alpha = Math.max(alpha,best);
      if (alpha >= beta || ++examined >= limit) break;
    }
    if (best === -Infinity) best = evaluate(state,info);
    return {value:best,point};
  }

  function choose(state, level='normal') {
    if (state.phase !== 'play') return null;
    if (state.passes && state.board.includes(state.turn) && !state.board.includes(3-state.turn)) return null;
    return search(state, levels[level] || levels.normal, 0, -Infinity, Infinity).point;
  }

  const bot = {choose};
  if (typeof module !== 'undefined' && module.exports) module.exports = bot;
  else globalThis.GoBot = bot;
})(typeof module !== 'undefined' && module.exports ? require('./rules.js') : globalThis.Go);
