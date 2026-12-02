import { mkdirSync, writeFileSync } from 'node:fs';
import { combine } from '../dist/math.mjs';

const MIN_CARDS = 3;
const MAX_CARDS = 5;
const MAX_DIGIT = 9;
const MIN_TARGET = 1;
const MAX_TARGET = 30;
const SOLUTION_LIMIT = 8;

// A value needs only one representative in a subproblem to preserve reachability.
// The final split keeps several expressions per target for the answer panel.
const memo = new Map();

function* combinations(length, first = 1) {
  if (!length) {
    yield [];
    return;
  }
  for (let digit = first; digit <= MAX_DIGIT; digit++) {
    for (const tail of combinations(length - 1, digit)) yield [digit, ...tail];
  }
}

function* partitions(numbers) {
  const seen = new Set();
  // The first card is always on the left, removing reflected index partitions.
  for (let mask = 1; mask < (1 << numbers.length) - 1; mask += 2) {
    const left = numbers.filter((_, i) => mask & (1 << i));
    const right = numbers.filter((_, i) => !(mask & (1 << i)));
    const keys = [left.join(''), right.join('')].sort();
    const key = keys.join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    yield [left, right];
  }
}

function* splits(numbers) {
  for (const [left, right] of partitions(numbers)) {
    for (const a of values(left).values()) {
      for (const b of values(right).values()) {
        yield [a, '+', b];
        yield [a, '×', b];
        yield [a, '−', b];
        if (a.expression !== b.expression) yield [b, '−', a];
        if (b.value[0]) yield [a, '÷', b];
        if (a.value[0] && a.expression !== b.expression) yield [b, '÷', a];
      }
    }
  }
}

function formulas(a, op, b) {
  const precedence = op === '+' || op === '−' ? 1 : 2;
  const left = a.precedence < precedence ? `(${a.expression})` : a.expression;
  const right = b.precedence <= precedence ? `(${b.expression})` : b.expression;
  return { expression: `${left}${op}${right}`, precedence };
}

function values(numbers) {
  const key = numbers.join(',');
  if (memo.has(key)) return memo.get(key);
  const result = new Map();
  if (numbers.length === 1) {
    result.set(key, { value: [BigInt(numbers[0]), 1n], expression: key, precedence: 3 });
  } else {
    for (const [a, op, b] of splits(numbers)) {
      const value = combine(a.value, op, b.value);
      const fractionKey = value.join('/');
      if (!result.has(fractionKey)) result.set(fractionKey, { value, ...formulas(a, op, b) });
    }
  }
  memo.set(key, result);
  return result;
}

const output = new URL('../dist/data/', import.meta.url);
mkdirSync(output, { recursive: true });
function write(path, data) {
  writeFileSync(new URL(path, output), JSON.stringify(data) + '\n');
}

const manifest = { version: 1, defaultCards: 4, defaultTarget: 10, counts: {} };
for (let n = MIN_CARDS; n <= MAX_CARDS; n++) {
  const shards = Object.fromEntries(Array.from({ length: MAX_TARGET - MIN_TARGET + 1 }, (_, i) => [
    i + MIN_TARGET,
    { numbersByMode: { [n]: { [i + MIN_TARGET]: [] } }, solutionsByNumbers: {} }
  ]));
  for (const numbers of combinations(n)) {
    const key = numbers.join(',');
    for (const [a, op, b] of splits(numbers)) {
      const [top, bottom] = combine(a.value, op, b.value);
      if (bottom !== 1n || top < MIN_TARGET || top > MAX_TARGET) continue;
      const shard = shards[Number(top)];
      let examples = shard.solutionsByNumbers[key]?.[Number(top)];
      if (!examples) {
        examples = [];
        shard.solutionsByNumbers[key] = { [Number(top)]: examples };
        shard.numbersByMode[n][Number(top)].push(numbers);
      }
      if (examples.length >= SOLUTION_LIMIT) continue;
      const { expression } = formulas(a, op, b);
      if (!examples.includes(expression)) examples.push(expression);
    }
  }
  manifest.counts[n] = {};
  for (const [target, data] of Object.entries(shards)) {
    const count = data.numbersByMode[n][target].length;
    if (!count) continue;
    manifest.counts[n][target] = count;
    write(`${n}-${target}.json`, data);
  }
  console.log(`${n} cards: ${Object.values(manifest.counts[n]).reduce((a, b) => a + b, 0)} puzzles`);
}
write('index.json', manifest);
