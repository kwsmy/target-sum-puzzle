export function fraction(top, bottom = 1n) {
  if (bottom === 0n) throw new Error('0 で割ることはできません。');
  let a = top < 0n ? -top : top;
  let b = bottom < 0n ? -bottom : bottom;
  while (b) [a, b] = [b, a % b];
  const divisor = bottom < 0n ? -a : a;
  return [top / divisor, bottom / divisor];
}

export function combine([a, b], operator, [c, d]) {
  switch (operator) {
    case '+': return fraction(a * d + c * b, b * d);
    case '−': return fraction(a * d - c * b, b * d);
    case '×': return fraction(a * c, b * d);
    case '÷': return fraction(a * d, b * c);
  }
  throw new Error('演算子を確認してください。');
}

export function evaluate(tokens) {
  let cursor = 0;
  const current = () => tokens[cursor];
  function atom() {
    const token = tokens[cursor++];
    if (typeof token === 'number') return [BigInt(token), 1n];
    if (token === '(') {
      const value = expression();
      if (tokens[cursor++] !== ')') throw new Error('閉じ括弧「)」を入れてください。');
      return value;
    }
    throw new Error('数字カードと演算子を交互に並べてください。');
  }
  function product() {
    let value = atom();
    while (current() === '×' || current() === '÷') {
      const operator = tokens[cursor++];
      value = combine(value, operator, atom());
    }
    return value;
  }
  function expression() {
    let value = product();
    while (current() === '+' || current() === '−') {
      const operator = tokens[cursor++];
      value = combine(value, operator, product());
    }
    return value;
  }
  const value = expression();
  if (cursor !== tokens.length) throw new Error('演算子や括弧の位置を確認してください。');
  return value;
}
