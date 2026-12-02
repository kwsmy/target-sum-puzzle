import assert from 'node:assert/strict';
import { test } from 'node:test';
import { combine } from '../dist/math.mjs';
import { combinations, createPatternSolver } from '../scripts/patterns.mjs';

function enumerate(numbers) {
  if (numbers.length === 1) return new Map([[String(numbers[0]), [BigInt(numbers[0]), 1n]]]);

  // Enumerate both orders of labelled partitions, then deduplicate whole trees.
  const formulas = new Map();
  for (let mask = 1; mask < (1 << numbers.length) - 1; mask++) {
    const left = enumerate(numbers.filter((_, index) => mask & (1 << index)));
    const right = enumerate(numbers.filter((_, index) => !(mask & (1 << index))));
    for (const [a, aValue] of left) {
      for (const [b, bValue] of right) {
        for (const op of ['+', '−', '×', '÷']) {
          if (op === '÷' && bValue[0] === 0n) continue;
          const children = op === '+' || op === '×' ? [a, b].sort() : [a, b];
          formulas.set('(' + children.join(op) + ')', combine(aValue, op, bValue));
        }
      }
    }
  }
  return formulas;
}

test('pattern counts match canonical trees, including repeated cards and identical halves', () => {
  const { values } = createPatternSolver();
  const puzzles = [1, 2, 3, 4].flatMap(length => [...combinations(length, 3)]);
  puzzles.push([1, 1, 1, 1, 1], [1, 2, 2, 3, 3], [2, 3, 8, 8, 9]);
  for (const numbers of puzzles) {
    const expected = new Map();
    for (const value of enumerate(numbers).values()) {
      const key = value.join('/');
      expected.set(key, (expected.get(key) ?? 0) + 1);
    }
    const actual = new Map(values(numbers).map(({ value, count }) => [value.join('/'), count]));
    assert.deepEqual(actual, expected, numbers.join(','));
  }
});
