import { combine } from '../dist/math.mjs';

export function* combinations(length, maxDigit, first = 1) {
  if (!length) {
    yield [];
    return;
  }
  for (let digit = first; digit <= maxDigit; digit++) {
    for (const tail of combinations(length - 1, maxDigit, digit)) yield [digit, ...tail];
  }
}

function* partitions(numbers) {
  const seen = new Set();
  for (let mask = 1; mask < (1 << numbers.length) - 1; mask += 2) {
    const left = numbers.filter((_, index) => mask & (1 << index));
    const right = numbers.filter((_, index) => !(mask & (1 << index)));
    const [a, b] = [left.join(','), right.join(',')].sort();
    const key = a + '|' + b;
    if (seen.has(key)) continue;
    seen.add(key);
    yield { left, right, identical: a === b };
  }
}

export function formula(left, operation, right) {
  const precedence = operation === '+' || operation === '−' ? 1 : 2;
  const a = left.precedence < precedence ? '(' + left.expression + ')' : left.expression;
  const b = right.precedence <= precedence ? '(' + right.expression + ')' : right.expression;
  return { expression: a + operation + b, precedence };
}

export function createPatternSolver() {
  const memo = new Map();

  function* branches(numbers) {
    for (const { left, right, identical } of partitions(numbers)) {
      const aValues = values(left);
      const bValues = identical ? aValues : values(right);
      for (let i = 0; i < aValues.length; i++) {
        const a = aValues[i];
        for (let j = identical ? i : 0; j < bValues.length; j++) {
          const b = bValues[j];
          const sameBucket = identical && i === j;
          const ordered = a.count * b.count;
          // Two expressions chosen from one bucket are an unordered pair with repetition.
          const unordered = sameBucket ? a.count * (a.count + 1) / 2 : ordered;
          yield [a, '+', b, unordered];
          yield [a, '×', b, unordered];
          yield [a, '−', b, ordered];
          if (b.value[0]) yield [a, '÷', b, ordered];
          // In the same bucket, ordered already counts both pair orientations.
          if (!sameBucket) {
            yield [b, '−', a, ordered];
            if (a.value[0]) yield [b, '÷', a, ordered];
          }
        }
      }
    }
  }

  function values(numbers) {
    const key = numbers.join(',');
    if (memo.has(key)) return memo.get(key);
    if (numbers.length === 1) {
      const digit = [{ value: [BigInt(numbers[0]), 1n], expression: key, precedence: 3, count: 1 }];
      memo.set(key, digit);
      return digit;
    }

    const reachable = new Map();
    for (const [a, operation, b, count] of branches(numbers)) {
      const value = combine(a.value, operation, b.value);
      const fractionKey = value.join('/');
      const existing = reachable.get(fractionKey);
      if (existing) {
        existing.count += count;
      } else {
        reachable.set(fractionKey, { value, count, ...formula(a, operation, b) });
      }
    }
    const result = [...reachable.values()];
    memo.set(key, result);
    return result;
  }

  return { branches, values };
}
