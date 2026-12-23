const test = require('node:test');
const assert = require('node:assert/strict');
const Go = require('../rules.js');

const names = Go.start().board.map((_, p) => Go.coord(p));
const at = name => names.indexOf(name);

function play(state, point) {
  const next = Go.play(state, point);
  assert.ok(next.ok, `${Go.coord(point)} ${next.error}`);
  return next.state;
}

function fromMoves(sequence) {
  return sequence.split(' ').reduce((state, name) => play(state, at(name)), Go.start());
}

// 棋圖由左上 A9 開始，X 為黑、O 為白。省略的下方各列均為空。
function diagram(...rows) {
  const state = Go.start();
  for (const row of rows) assert.match(row, /^[.XO]{9}$/);
  state.board = [...rows.join('').padEnd(81, '.')].map(c => '.XO'.indexOf(c));
  state.history = [state.board.join('')];
  return state;
}

function settle(state, expected = []) {
  const end = play(play(state, null), null);
  const before = structuredClone(end);
  const result = Go.settle(end);
  assert.deepEqual(end, before, '結算必須保留原局供續弈與回放');
  assert.deepEqual(result.dead.map(Go.coord).sort(), [...expected].sort());
  const reference = Go.score(end.board, expected.map(at));
  for (const key of Object.keys(reference)) assert.deepEqual(result[key], reference[key], key);
  return result;
}

test('影片實戰自動移除 H4 黑子，白棋 45.5 比 43 勝 2.5 點', () => {
  const state = fromMoves('C7 G7 C3 G3 E7 E3 F7 G6 E5 D3 C4 E4 D5 F6 F5 H5 F8 H8 D4 F4 G8 D2 B2 H9 E6 C2 G5 H7 H4 G4 J5 H6 J4 H3 B3 J3 G9 J6 B8 C1 B1 J5 H4');
  const result = settle(state, ['H4']);
  assert.deepEqual(result.totals, [0, 43, 45.5]);
  assert.equal(result.winner, 2);
  assert.equal(result.margin, 2.5);
});

test('兩角各有一串兩氣死棋，黑白均整串移除並重新計算圍地', () => {
  const result = settle(diagram(
    'OOX.XO...',
    '..X.XO...',
    'XXXXXO...',
    '....XO...',
    '....XO...',
    '....XO...',
    '....XOOOO',
    '....XOO..',
    '....XOOXX'
  ), ['A9', 'B9', 'H1', 'J1']);
  assert.deepEqual(result.totals, [0, 45, 43.5]);
  assert.equal(result.winner, 1);
  assert.equal(result.margin, 1.5);
});

test('被封死的棋串只有一眼，無法補出第二眼', () => {
  const result = settle(diagram(
    '.XXO.....',
    'XXXO.....',
    'OOOO.....'
  ), ['B9', 'C9', 'A8', 'B8', 'C8']);
  assert.equal(result.owner[at('A9')], 2);
});

test('角上僅有兩氣，但 A9 與 C9 是獨立的兩隻真眼', () => {
  const result = settle(diagram(
    '.X.XO....',
    'XXXXO....',
    'OOOOO....'
  ));
  assert.equal(result.stones[1], 6);
  assert.equal(result.territory[1], 2);
});

test('雙活時保留兩串，共享的兩氣不算入任何一方的圍地', () => {
  const result = settle(diagram(
    'XX.OX....',
    'XX.OX....',
    'XXXOX....',
    'OOOOX....',
    'XXXXX....'
  ));
  assert.equal(result.neutral, 2);
  for (const name of ['C9', 'C8']) assert.equal(result.owner[at(name)], 0);
});

test('尚未封閉，白 E5 雖只剩一氣但可由 F5 逃出', () => {
  const state = fromMoves('D5 E5 E4 G7 E6 G4');
  assert.deepEqual(Go.group(state.board, at('E5')).liberties, [at('F5')]);
  settle(state);
});

test('劫尚未解決，禁止白方立即回提，黑 C8 不因只有一氣而被刪除', () => {
  const state = fromMoves('B9 C9 A8 B8 B7 C7 G3 D8 C8');
  assert.equal(Go.play(state, at('B8')).error, 'ko');
  const end = play(play(state, null), null);
  settle(state);
  assert.equal(Go.play(Go.resume(end), at('B8')).error, 'ko');
});

test('空盤與開局過早停手時仍可計分，不憑棋串大小判死', () => {
  assert.equal(settle(Go.start()).neutral, 81);
  const result = settle(fromMoves('E5 F5'));
  assert.equal(result.neutral, 79);
  assert.deepEqual(result.totals, [0, 1, 8.5]);
});
