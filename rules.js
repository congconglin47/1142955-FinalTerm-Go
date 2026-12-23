/* 九路圍棋。0 為空點，1 為黑，2 為白。棋盤從左上 A9 到右下 J1。 */
(() => {
  'use strict';

  const SIZE = 9;
  const AREA = SIZE * SIZE;
  const KOMI = 7.5;

  const neighbors = Array.from({ length: AREA }, (_, p) => {
    const points = [];
    if (p >= SIZE) points.push(p - SIZE);
    if (p < AREA - SIZE) points.push(p + SIZE);
    if (p % SIZE > 0) points.push(p - 1);
    if (p % SIZE < SIZE - 1) points.push(p + 1);
    return points;
  });

  function inBounds(p) {
    return Number.isInteger(p) && p >= 0 && p < AREA;
  }

  function coord(p) {
    return inBounds(p) ? 'ABCDEFGHJ'[p % SIZE] + (SIZE - Math.floor(p / SIZE)) : '';
  }

  function start() {
    const board = Array(AREA).fill(0);
    return {
      board, turn: 1, captures: [0, 0, 0], history: [board.join('')],
      moves: [], passes: 0, phase: 'play'
    };
  }

  // 沿上下左右走訪同色棋串或連通空地。相鄰邊界以 Set 去重，避免重複數氣。
  function region(board, point) {
    const points = new Set([point]);
    const border = new Set();
    for (const p of points) {
      for (const q of neighbors[p]) {
        if (board[q] === board[point]) points.add(q);
        else border.add(q);
      }
    }
    return { points, border };
  }

  function group(board, point) {
    if (!inBounds(point) || !board[point]) return { stones: [], liberties: [] };
    const { points, border } = region(board, point);
    return { stones: [...points], liberties: [...border].filter(p => !board[p]) };
  }

  // 實戰及終局試下共用相同的提子順序與禁手檢查。
  function place(position, point, color) {
    const opponent = 3 - color;
    const board = position.slice();
    const captured = [];
    if (point !== null) {
      if (!inBounds(point)) return { ok: false, error: 'bounds' };
      if (board[point]) return { ok: false, error: 'occupied' };
      board[point] = color;
      // 同時無氣時先提對方，才能正確處理在包圍內反提的情況。
      for (const q of neighbors[point]) {
        if (board[q] !== opponent) continue;
        const { stones, liberties } = group(board, q);
        if (liberties.length) continue;
        for (const p of stones) {
          board[p] = 0;
          captured.push(p);
        }
      }
      if (!group(board, point).liberties.length) return { ok: false, error: 'suicide' };
    }

    return { ok: true, board, captured };
  }

  function play(state, point) {
    if (state.phase !== 'play') return { ok: false, error: 'phase' };
    const color = state.turn;
    const move = place(state.board, point, color);
    if (!move.ok) return move;
    const { board, captured } = move;
    // 只比對盤上黑白子的位置。停一手不受全局同形限制。
    const key = board.join('');
    if (point !== null && state.history.includes(key)) return { ok: false, error: 'ko' };
    const passes = point === null ? state.passes + 1 : 0;
    const captures = state.captures.slice();
    captures[color] += captured.length;
    return {
      ok: true,
      state: {
        board, turn: 3 - color, captures, history: [...state.history, key],
        moves: [...state.moves, { color, point, captured }],
        passes, phase: passes === 2 ? 'score' : 'play'
      }
    };
  }

  function resume(state) {
    return { ...state, phase: 'play', passes: 0 };
  }

  function score(board, deadIndices = []) {
    // 在副本上移除整串後重新找空地，不更動原局。
    const live = board.slice();
    for (const point of deadIndices) {
      for (const p of group(live, point).stones) live[p] = 0;
    }
    const owner = live.slice();
    const stones = [0, 0, 0];
    const territory = [0, 0, 0];
    const seen = new Set();
    let neutral = 0;
    for (let p = 0; p < AREA; p++) {
      if (live[p]) {
        stones[live[p]]++;
        continue;
      }
      if (seen.has(p)) continue;
      const { points, border } = region(live, p);
      const colors = new Set([...border].map(q => live[q]));
      const color = colors.size === 1 ? [...colors][0] : 0;
      if (color) territory[color] += points.size;
      else neutral += points.size;
      for (const q of points) {
        owner[q] = color;
        seen.add(q);
      }
    }
    // 面積計分：盤上活子加獨佔空點，提子不另加分。中立點不影響分差。
    const totals = [0, stones[1] + territory[1], stones[2] + territory[2] + KOMI];
    const diff = totals[1] - totals[2];
    return { stones, territory, owner, neutral, totals, winner: diff > 0 ? 1 : 2, margin: Math.abs(diff) };
  }

  // 從待判棋串經己方棋子及空點找出可逃的範圍，對方棋串和盤邊為界。
  function enclosure(board, root) {
    const inside = new Set([root]);
    const empty = [];
    const wall = new Set();
    for (const p of inside) {
      if (!board[p]) empty.push(p);
      for (const q of neighbors[p]) {
        if (board[q] === 3 - board[root]) wall.add(q);
        else inside.add(q);
      }
    }
    return { empty, wall };
  }

  // 局部攻防搜尋。假設被圍的一方先走，連先走都救不回來才移除。
  // 每一步至少填掉一個空點。需要反覆提取、打劫或超出搜尋上限時保留原棋。
  function trapped(board, root, empty, wall, history) {
    const defender = board[root];
    const attacker = 3 - defender;
    const memo = new Map();
    let budget = 4500;

    // 外圍包圍者也可能遭到反提。把它們的最後一氣納入防守手段。
    function canCounter(position) {
      const checked = new Set();
      for (const p of wall) {
        if (checked.has(p)) continue;
        const chain = group(position, p);
        if (chain.liberties.length === 1) return true;
        for (const q of chain.stones) checked.add(q);
      }
      return false;
    }

    function forced(position, defending) {
      const key = position.join('') + (defending ? 'D' : 'A');
      if (memo.has(key)) return memo.get(key);
      if (--budget < 0) return false;
      if (defending && canCounter(position)) return false;
      const libs = group(position, root).liberties;
      // 優先嘗試接長或收氣，再嘗試眼位內的要點。守方也可以不應。
      const points = libs.concat(empty.filter(p => !position[p] && !libs.includes(p)));
      if (defending) points.push(null);
      for (const p of points) {
        const move = place(position, p, defending ? defender : attacker);
        if (!move.ok) continue;
        if (p !== null && history.has(move.board.join(''))) {
          if (defending) return false;
          continue;
        }
        let lost;
        if (move.captured.length) {
          // 能反提、倒撲或形成劫，均不能據此斷言原棋已死。
          lost = !defending && !move.board[root] && group(move.board, p).liberties.length > 1;
        } else {
          lost = forced(move.board, !defending);
        }
        // 守方只需一條活路，攻方只需一條必殺路徑。
        if (defending !== lost) {
          memo.set(key, lost);
          return lost;
        }
      }
      memo.set(key, defending);
      return defending;
    }
    return forced(board, true);
  }

  function settle(state) {
    const { board } = state;
    const history = new Set(state.history);
    const seen = new Set();
    const dead = [];
    for (let p = 0; p < AREA; p++) {
      if (!board[p] || seen.has(p)) continue;
      const { stones } = group(board, p);
      for (const q of stones) seen.add(q);
      const { empty, wall } = enclosure(board, p);
      if (!wall.size || empty.length > 9) continue;
      if (trapped(board, p, empty, wall, history)) dead.push(...stones);
    }
    dead.sort((a, b) => a - b);
    return { ...score(board, dead), dead };
  }

  const Go = { start, play, resume, group, score, settle, coord };
  if (typeof module !== 'undefined' && module.exports) module.exports = Go;
  else globalThis.Go = Go;
})();
