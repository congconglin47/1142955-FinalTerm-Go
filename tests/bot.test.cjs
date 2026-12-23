const test = require('node:test');
const assert = require('node:assert/strict');
const Go = require('../rules.js');
const bot = require('../bot.js');

function game(sequence) {
  const coords = Go.start().board.map((_, p) => Go.coord(p));
  return sequence.split(' ').reduce((state, name) => {
    const move = Go.play(state, coords.indexOf(name));
    assert.ok(move.ok, name);
    return move.state;
  }, Go.start());
}

test('陪練在相同盤面可重現，選點過程不修改對局', () => {
  const state = game('E5');
  const before = structuredClone(state);
  const p = bot.choose(state);
  assert.notEqual(p, null);
  assert.equal(bot.choose(state), p);
  assert.deepEqual(state, before);
  assert.ok(Go.play(state, p).ok);
});

test('優先提掉三子，亦能在自己被打吃時長出', () => {
  const attack = game('C9 A9 A7 B9 G5 A8');
  const move = Go.play(attack, bot.choose(attack));
  assert.equal(move.state.captures[1], 3);
  assert.equal(Go.coord(bot.choose(game('A9 B9'))), 'A8');
});

test('可提劫，遭遇禁回提時改下他處', () => {
  const attack = game('B9 C9 A8 B8 B7 C7 G3 D8');
  const p = bot.choose(attack);
  assert.equal(Go.coord(p), 'C8');
  const ko = Go.play(attack, p).state;
  const answer = bot.choose(ko);
  assert.notEqual(answer, null);
  assert.notEqual(Go.coord(answer), 'B8');
  assert.ok(Go.play(ko, answer).ok);
});

test('收官不填真眼，雙方都停手後計分', () => {
  const state = Go.start();
  state.board = state.board.map((_, p) => p % 9 < 5 ? 1 : 2);
  for (const p of [0, 72, 8, 80]) state.board[p] = 0;
  state.history = [state.board.join('')];
  const pass = bot.choose(state);
  assert.equal(pass, null);
  const next = Go.play(state, pass).state;
  assert.equal(Go.play(next, bot.choose(next)).state.phase, 'score');
});

test('完整自我對弈的每手合法，能自行收官', () => {
  let state = Go.start();
  while (state.phase === 'play' && state.moves.length < 150) {
    const move = Go.play(state, bot.choose(state));
    assert.ok(move.ok);
    state = move.state;
  }
  assert.equal(state.phase, 'score');
  assert.equal(state.passes, 2);
});

test('三種難度都會救棋、提子、遵守劫禁，不會在停手結算後繼續走棋', () => {
  const corner = game('A9 B9');
  const capture = game('C9 A9 A7 B9 G5 A8');
  const ko = game('B9 C9 A8 B8 B7 C7 G3 D8 C8');
  const end = Go.play(Go.play(ko,null).state,null).state;
  for (const level of ['easy','normal','hard']) {
    assert.equal(Go.coord(bot.choose(corner,level)), 'A8');
    assert.equal(Go.coord(bot.choose(capture,level)), 'B8');
    const answer = bot.choose(ko,level);
    assert.notEqual(answer,null);
    assert.notEqual(Go.coord(answer),'B8');
    assert.ok(Go.play(ko,answer).ok);
    assert.equal(bot.choose(end,level),null);
  }
});

test('預設進階，三種搜尋深度能在同一局面做出不同選擇', () => {
  const position = game('C7 G7 D3 E5 B7');
  const before = structuredClone(position);
  const choices = ['easy','normal','hard'].map(level=>bot.choose(position,level));
  assert.equal(bot.choose(position),choices[1]);
  assert.equal(new Set(choices).size,3);
  assert.ok(choices.every(p=>p !== null && Go.play(position,p).ok));
  assert.deepEqual(position,before);
});
