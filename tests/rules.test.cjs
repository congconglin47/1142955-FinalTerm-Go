// 執行方式：node --test tests/rules.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const Go = require('../rules.js');

function at(name) {
  return name === null ? null : (9 - Number(name[1])) * 9 + 'ABCDEFGHJ'.indexOf(name[0]);
}

function follow(state, ...moves) {
  for (const name of moves) {
    const result = Go.play(state, at(name));
    assert.ok(result.ok, `第 ${state.moves.length + 1} 手 ${name} 失敗：${result.error}`);
    state = result.state;
  }
  return state;
}

function game(...moves) {
  return follow(Go.start(), ...moves);
}

function reject(state, point, error) {
  const original = structuredClone(state);
  assert.deepEqual(Go.play(state, point), { ok: false, error });
  assert.deepEqual(state, original);
}

test('空枰黑先、交替落子、座標跳過 I，舊盤面不變', () => {
  const initial = Go.start();
  assert.deepEqual(initial.board, Array(81).fill(0));
  assert.equal(initial.history[0], '0'.repeat(81));
  assert.deepEqual([0, 7, 8, 40, 72, 80].map(Go.coord), ['A9', 'H9', 'J9', 'E5', 'A1', 'J1']);
  const next = follow(initial, 'E5', 'J1');
  assert.deepEqual(next.moves, [
    { color: 1, point: 40, captured: [] },
    { color: 2, point: 80, captured: [] }
  ]);
  assert.equal(next.turn, 1);
  assert.equal(next.history[2], next.board.join(''));
  assert.deepEqual(initial, Go.start());
});

test('重疊與超出棋盤皆不換手也不改變盤面', () => {
  const state = game('J9');
  reject(state, 8, 'occupied');
  for (const invalid of [-1, 81, 2.5, '4', NaN, undefined]) reject(state, invalid, 'bounds');
});

test('角、邊、中央依序有 2、3、4 氣，左右邊界不跨列', () => {
  for (const [name, count] of [['A9', 2], ['J9', 2], ['A1', 2], ['J1', 2], ['D9', 3], ['E5', 4]]) {
    assert.equal(Go.group(game(name).board, at(name)).liberties.length, count);
  }
  const { board } = game('J9', null, 'A8');
  assert.deepEqual(Go.group(board, 8).stones, [8]);
  assert.deepEqual(Go.group(board, 40), { stones: [], liberties: [] });
});

test('同色斜角不相連，一串棋共享的氣只算一次', () => {
  const state = game('B9', null, 'A8');
  assert.deepEqual(Go.group(state.board, at('B9')).stones, [1]);
  const joined = follow(state, null, 'A9');
  const { stones, liberties } = Go.group(joined.board, 0);
  assert.equal(stones.length, 3);
  assert.deepEqual(new Set(liberties), new Set(['C9', 'B8', 'A7'].map(at)));
});

test('單子及連成一串的自殺都禁止，僅剩一氣仍合法', () => {
  const corner = game('G7', 'B9', 'G5', 'A8');
  reject(corner, at('A9'), 'suicide');
  const connected = game('A9', 'A8', 'G7', 'B8', 'G5', 'C9');
  assert.deepEqual(Go.group(connected.board, 0).liberties, [1]);
  reject(connected, at('B9'), 'suicide');
  const oneLiberty = game('G7', 'B9', 'A9');
  assert.deepEqual(Go.group(oneLiberty.board, 0).liberties, [9]);
});

test('一手同時接觸同一串兩次，只提一次', () => {
  const before = game('C9', 'A9', 'A7', 'B9', 'G5', 'A8');
  const after = follow(before, 'B8');
  assert.deepEqual(after.captures, [0, 3, 0]);
  assert.deepEqual(new Set(after.moves.at(-1).captured), new Set([0, 1, 9]));
  for (const p of [0, 1, 9]) {
    assert.equal(after.board[p], 0);
    assert.equal(before.board[p], 2);
  }
});

test('看似無氣但可先提兩串對手，合法', () => {
  const state = game('B8', 'A8', 'C9', 'B9', 'A7', 'J1', 'A9');
  assert.deepEqual(state.captures, [0, 2, 0]);
  assert.deepEqual(new Set(Go.group(state.board, 0).liberties), new Set([1, 9]));
});

test('倒撲可以立即提回多子，因盤面不同', () => {
  const state = game('A9', 'A8', 'C8', 'C9', 'B8', 'J1', 'D9', 'B9');
  assert.deepEqual(state.captures, [0, 0, 1]);
  const back = follow(state, 'A9');
  assert.deepEqual(back.captures, [0, 2, 1]);
  assert.equal(back.board[2], 0);
});

test('劫禁止即刻回提，在他處交換後可提回', () => {
  const ko = game('B9', 'C9', 'A8', 'B8', 'B7', 'C7', 'G3', 'D8', 'C8');
  reject(ko, at('B8'), 'ko');
  const exchanged = follow(ko, 'J1', 'J2', 'B8');
  assert.deepEqual(exchanged.captures, [0, 1, 1]);
  reject(exchanged, at('C8'), 'ko');
});

test('三劫循環第六次提劫會重現全盤，長循環亦受阻', () => {
  // 三個劫均自空盤合法排成，依次由黑、白、黑提劫。
  const initial = game(
    'B9', 'C9', 'A8', 'B8', 'B7', 'C7', 'J8', 'D8',
    'H9', 'F8', 'G8', 'G9', 'H7', 'G7',
    'B3', 'C3', 'A2', 'B2', 'B1', 'C1', 'J4', 'D2'
  );
  const state = follow(initial, 'C8', 'H8', 'C2', 'B8', 'G8');
  assert.deepEqual(state.captures, [0, 3, 2]);
  reject(state, at('B2'), 'ko');
  const withoutPast = follow({ ...state, history: state.history.slice(-2) }, 'B2');
  assert.deepEqual(withoutPast.board, initial.board);
});

test('連續兩次停一手進入計分，續弈保留劫禁與手順並重設停手數', () => {
  const ko = game('B9', 'C9', 'A8', 'B8', 'B7', 'C7', 'G3', 'D8', 'C8');
  assert.equal(ko.passes, 0);
  const paused = follow(ko, null, null);
  assert.equal(paused.phase, 'score');
  assert.equal(paused.history.length, paused.moves.length + 1);
  reject(paused, 80, 'phase');
  reject(paused, null, 'phase');
  const resumed = Go.resume(paused);
  assert.deepEqual(resumed, { ...paused, passes: 0, phase: 'play' });
  assert.equal(paused.phase, 'score');
  reject(resumed, at('B8'), 'ko');
  assert.equal(follow(resumed, null).phase, 'play');
  assert.equal(follow(resumed, 'J1').turn, 1);
});

function partition(blackColumn, whiteColumn) {
  const board = Go.start().board;
  for (let row = 0; row < 9; row++) {
    board[row * 9 + blackColumn] = 1;
    board[row * 9 + whiteColumn] = 2;
  }
  return board;
}

test('空盤與雙方相接的空區為中立，白加 7.5 點', () => {
  assert.equal(Go.score(Go.start().board).neutral, 81);
  const score = Go.score(partition(3, 5));
  assert.deepEqual(score.stones, [0, 9, 9]);
  assert.deepEqual(score.territory, [0, 27, 27]);
  assert.equal(score.neutral, 9);
  assert.deepEqual(score.totals, [0, 36, 43.5]);
  assert.equal(score.winner, 2);
  assert.equal(score.margin, 7.5);
  assert.deepEqual(score.owner.slice(0, 9), [1, 1, 1, 1, 0, 2, 2, 2, 2]);
});

test('移除合議死子整串再計面積，不重複加提子分，原盤仍可續弈', () => {
  const board = partition(4, 5);
  board[10] = board[11] = 2;
  const score = Go.score(board, [10]);
  assert.equal(board[11], 2);
  assert.equal(score.owner[11], 1);
  assert.deepEqual(score, Go.score(board, [10, 11]));
  assert.deepEqual(score, Go.score(partition(4, 5)));
  assert.deepEqual(score.totals, [0, 45, 43.5]);
  assert.equal(score.winner, 1);
  assert.equal(score.margin, 1.5);
});

test('半點勝負與界線開口', () => {
  const board = partition(4, 5);
  board[4] = 0;
  assert.equal(Go.score(board).neutral, 37);
  board[3] = 1;
  const score = Go.score(board);
  assert.equal(score.neutral, 1);
  assert.equal(score.margin, 0.5);
  assert.equal(score.winner, 1);
});
