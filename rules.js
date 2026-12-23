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

  function play(state, point) {
    if (state.phase !== 'play') return { ok: false, error: 'phase' };
    const color = state.turn;
    const opponent = 3 - color;
    const board = state.board.slice();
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

    // 只比對盤上黑白子的位置。停一手不受全局同形限制。
    const key = board.join('');
    if (point !== null && state.history.includes(key)) return { ok: false, error: 'ko' };
    const passes = point === null ? state.passes + 1 : 0;
    const captures = state.captures.slice();
    captures[color] += captured.length;
    return {
      ok: true,
      state: {
        board, turn: opponent, captures, history: [...state.history, key],
        moves: [...state.moves, { color, point, captured }],
        passes, phase: passes === 2 ? 'score' : 'play'
      }
    };
  }

  function resume(state) {
    return { ...state, phase: 'play', passes: 0 };
  }

  function score(board, deadIndices = []) {
    // 死活由雙方合議，移除整串後重新找空地，不更動原局。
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

  const Go = { start, play, resume, group, score, coord };
  if (typeof module !== 'undefined' && module.exports) module.exports = Go;
  else globalThis.Go = Go;
})();
