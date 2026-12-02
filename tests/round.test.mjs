import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRound } from '../dist/round.mjs';

const data = [
  ['3', {
    6: { easy: ['123', '114'], medium: ['222'], hard: ['116'] },
    8: { easy: ['125'], medium: ['134'], hard: ['118'] },
  }],
  ['4', { 6: { easy: ['1113'], medium: ['1122'], hard: ['1126'] } }],
];

test('start sets an immutable deadline and submissions stop at sixty seconds', () => {
  let clock = 4_000;
  const round = createRound(data, '6', { now: () => clock, random: () => 0 });
  assert.equal(round.advance('correct'), false);
  assert.equal(round.secondsLeft(), 60);
  round.start();
  clock += 59_999;
  round.start();
  assert.equal(round.secondsLeft(), 1);
  assert.equal(round.advance('correct'), true);
  clock++;
  assert.equal(round.secondsLeft(), 0);
  assert.equal(round.advance('correct'), false);
  assert.equal(round.advance('pass'), false);
  assert.equal(round.correct, 1);
  assert.equal(round.passed, 0);
});

test('a pass keeps difficulty and avoids repeats, while three correct answers reset it', () => {
  const round = createRound([data[0]], '6', { now: () => 0, random: () => 0 });
  round.start();
  assert.equal(round.puzzle.tier, 'easy');
  const first = round.puzzle.numbers;
  round.advance('pass');
  assert.notDeepEqual(round.puzzle.numbers, first);
  assert.equal(round.puzzle.tier, 'easy');
  assert.equal(round.correct, 0);
  assert.equal(round.passed, 1);
  round.advance('correct');
  assert.equal(round.puzzle.tier, 'medium');
  round.advance('correct');
  assert.equal(round.puzzle.tier, 'hard');
  round.advance('correct');
  assert.equal(round.puzzle.tier, 'easy');
});

test('sampling respects either fixed setting and draws again after a pass', () => {
  for (const [tables, target, expected] of [
    [[data[0]], '6', [[3, 6], [3, 6]]],
    [[data[0]], 'random', [[3, 6], [3, 8]]],
    [data, '6', [[3, 6], [4, 6]]],
    [data, 'random', [[3, 6], [4, 6]]],
  ]) {
    let next = 0;
    const round = createRound(tables, target, { now: () => 0, random: () => next });
    round.start();
    const initial = [round.puzzle.numbers.length, round.puzzle.target];
    next = .99;
    round.advance('pass');
    assert.deepEqual([initial, [round.puzzle.numbers.length, round.puzzle.target]], expected);
  }
});

test('an unavailable tier picks the nearest available one without error', () => {
  const round = createRound([['3', { 6: { easy: [], medium: ['123'], hard: [] } }]], '6', { now: () => 0 });
  round.start();
  for (let index = 0; index < 4; index++) {
    assert.equal(round.puzzle.tier, 'medium');
    round.advance('correct');
  }
});
