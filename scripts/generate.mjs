import { mkdirSync, writeFileSync } from 'node:fs';
import { combine } from '../dist/math.mjs';
import { combinations, createPatternSolver, formula } from './patterns.mjs';

const MIN_CARDS = 3;
const MAX_CARDS = 5;
const MAX_DIGIT = 9;
const MIN_TARGET = 1;
const MAX_TARGET = 30;
const SOLUTION_LIMIT = 8;

const { branches } = createPatternSolver();
const output = new URL('../dist/data/', import.meta.url);
mkdirSync(output, { recursive: true });

function write(path, data) {
  writeFileSync(new URL(path, output), JSON.stringify(data) + '\n');
}

function nearestCut(groups, start, end, ideal) {
  let best = start;
  for (let index = start + 1; index <= end; index++) {
    if (Math.abs(groups[index].cumulative - ideal) < Math.abs(groups[best].cumulative - ideal)) best = index;
  }
  return groups[best].count;
}

function difficultyPools(patternCounts) {
  const byCount = new Map();
  for (const [digits, count] of Object.entries(patternCounts)) {
    if (!byCount.has(count)) byCount.set(count, []);
    byCount.get(count).push(digits.replaceAll(',', ''));
  }

  let cumulative = 0;
  const groups = [...byCount.keys()].sort((a, b) => a - b).map(count => {
    cumulative += byCount.get(count).length;
    return { count, cumulative };
  });
  const pools = { easy: [], medium: [], hard: [] };
  if (groups.length < 3) {
    if (groups.length === 1) pools.medium = byCount.get(groups[0].count);
    if (groups.length === 2) {
      pools.hard = byCount.get(groups[0].count);
      pools.easy = byCount.get(groups[1].count);
    }
    return pools;
  }

  // Split near the two terciles, keeping ties together and all three pools populated.
  const lower = nearestCut(groups, 0, groups.length - 3, cumulative / 3);
  const upper = nearestCut(groups, groups.findIndex(group => group.count === lower) + 1, groups.length - 2, cumulative * 2 / 3);
  for (const { count } of groups) {
    const tier = count <= lower ? 'hard' : count <= upper ? 'medium' : 'easy';
    pools[tier].push(...byCount.get(count));
  }
  return pools;
}

const manifest = { version: 2, defaultCards: 4, defaultTarget: 10, counts: {} };
for (let n = MIN_CARDS; n <= MAX_CARDS; n++) {
  const shards = Object.fromEntries(Array.from({ length: MAX_TARGET - MIN_TARGET + 1 }, (_, i) => [
    i + MIN_TARGET,
    { numbersByMode: { [n]: { [i + MIN_TARGET]: [] } }, solutionsByNumbers: {}, patternCounts: {} },
  ]));
  for (const numbers of combinations(n, MAX_DIGIT)) {
    const key = numbers.join(',');
    for (const [a, operation, b, count] of branches(numbers)) {
      const [top, bottom] = combine(a.value, operation, b.value);
      if (bottom !== 1n || top < MIN_TARGET || top > MAX_TARGET) continue;
      const target = Number(top);
      const shard = shards[target];
      if (!shard.solutionsByNumbers[key]) {
        shard.solutionsByNumbers[key] = { [target]: [] };
        shard.patternCounts[key] = 0;
        shard.numbersByMode[n][target].push(numbers);
      }
      shard.patternCounts[key] += count;
      const examples = shard.solutionsByNumbers[key][target];
      if (examples.length >= SOLUTION_LIMIT) continue;
      const { expression } = formula(a, operation, b);
      if (!examples.includes(expression)) examples.push(expression);
    }
  }

  const challenge = {};
  manifest.counts[n] = {};
  for (const [target, data] of Object.entries(shards)) {
    const count = data.numbersByMode[n][target].length;
    if (!count) continue;
    manifest.counts[n][target] = count;
    challenge[target] = difficultyPools(data.patternCounts);
    write(n + '-' + target + '.json', data);
  }
  write('challenge-' + n + '.json', challenge);
  console.log(n + ' cards: ' + Object.values(manifest.counts[n]).reduce((a, b) => a + b, 0) + ' puzzles');
}
write('index.json', manifest);
