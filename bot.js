// 入門陪練。候選著手交給正式規則引擎檢查，再比較提子、救棋、氣與布局。
((Go) => {
  'use strict';

  const points = Array.from({ length: 81 }, (_, p) => p);
  const distance = (a, b) => Math.abs(a % 9 - b % 9) + Math.abs(Math.floor(a / 9) - Math.floor(b / 9));
  const adjacent = points.map(p => points.filter(q => distance(p, q) === 1));
  const diagonal = points.map(p => points.filter(q => distance(p, q) === 2 && Math.abs(p % 9 - q % 9) === 1));

  function isEye(board, p, color) {
    if (!adjacent[p].every(q => board[q] === color)) return false;
    // 邊角的眼不可有敵子佔斜角，中央則容許一個。
    const hostile = diagonal[p].filter(q => board[q] === 3 - color);
    return hostile.length <= (adjacent[p].length === 4 ? 1 : 0);
  }

  function choose(state) {
    if (state.phase !== 'play') return null;
    const { board, turn } = state;
    const occupied = points.filter(p => board[p]);
    const { owner } = Go.score(board);
    if (state.passes && occupied.length && !board.includes(3 - turn)) return null;
    let choice = null;
    let best = 0;
    for (const p of points) {
      if (board[p] || isEye(board, p, turn)) continue;
      const move = Go.play(state, p);
      if (!move.ok) continue;
      const next = move.state;
      const taken = next.moves.at(-1).captured;
      const own = Go.group(next.board, p);
      const air = own.liberties.length;
      if (air === 1) {
        // 只剩一氣時，區分安全的提劫與立刻被倒撲的送子。
        if (!taken.length || Go.play(next, own.liberties[0]).ok) continue;
      }

      let value = taken.length * 35;
      let saved = 0;
      const checked = new Set();
      for (const q of [p, ...taken].flatMap(i => adjacent[i])) {
        if (!board[q] || checked.has(q) || !next.board[q]) continue;
        const group = Go.group(board, q);
        group.stones.forEach(i => checked.add(i));
        const before = group.liberties.length;
        const after = Go.group(next.board, q).liberties.length;
        const size = Math.min(6, group.stones.length);
        if (board[q] === turn) {
          if (before === 1 && after > 1) saved += size;
          if (before === 2 && after > 2) value += 4 + size;
        } else if (after < before) {
          if (after === 1) value += 10 + 2 * size;
          if (after === 2) value += 3;
        }
      }
      value += saved * 30;

      // 以近處棋子判斷未封口的空地。在自己勢力內保留眼位，避免孤身深入對方陣地。
      const near = occupied.filter(q => distance(p, q) <= 2);
      const rivals = near.filter(q => board[q] !== turn).length;
      const friends = near.length - rivals;
      if (!saved && !taken.length) {
        if (owner[p] && occupied.length >= 16) continue;
        if ((friends >= 2 && !rivals) || (!friends && rivals >= 3)) continue;
      }
      const x = p % 9, y = Math.floor(p / 9);
      const edge = Math.min(x, 8 - x, y, 8 - y);
      const space = Math.min(4, ...occupied.map(q => distance(p, q)));
      const star = (x === 2 || x === 6) && (y === 2 || y === 6);
      value += [0, 1, 3, 2, 2][edge] + space + (star ? 2 : 0);
      value += air === 2 ? -3 : Math.min(air, 4);
      if (friends && rivals) value += 3 - Math.abs(friends - rivals);
      if (value > best) {
        best = value;
        choice = p;
      }
    }
    return choice;
  }

  const bot = { choose };
  if (typeof module !== 'undefined' && module.exports) module.exports = bot;
  else globalThis.GoBot = bot;
})(typeof module !== 'undefined' && module.exports ? require('./rules.js') : globalThis.Go);
