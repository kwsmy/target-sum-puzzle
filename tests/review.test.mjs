import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

class Element {
  children = [];
  handlers = {};
  dataset = {};
  style = { setProperty() {} };
  disabled = false;
  hidden = false;
  value = '';
  text = '';

  get textContent() { return this.text + this.children.map(child => child.textContent).join(''); }
  set textContent(text) {
    this.text = String(text);
    this.children = [];
  }
  addEventListener(name, handler) { this.handlers[name] = handler; }
  setAttribute() {}
  removeAttribute() {}
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) {
    this.text = '';
    this.children = nodes;
  }
  querySelectorAll() { return this.children; }
  click() { if (!this.disabled) return this.handlers.click?.(); }
  focus() {}
}

const read = path => readFileSync(new URL('../dist/' + path, import.meta.url), 'utf8');
const solutionFile = mode => JSON.parse(read('data/' + mode + '.json'));
const payload = data => ({ ok: true, json: async () => data });

test('timed rounds review all shown problems, recover loading failures and isolate replays', async t => {
  const html = read('index.html');
  const elements = new Map([...html.matchAll(/<[^>]+\bid="([^"]+)"([^>]*)>/g)].map(([, id, attrs]) => [
    id,
    Object.assign(new Element(), { hidden: /\bhidden\b/.test(attrs), disabled: /\bdisabled\b/.test(attrs) }),
  ]));
  const el = id => elements.get(id);
  const operators = [...html.matchAll(/data-token="([^"]+)"/g)].map(([, token]) => {
    const button = new Element();
    button.dataset.token = token;
    return button;
  });
  el('operators').append(...operators);
  globalThis.document = Object.assign(new Element(), { getElementById: el, createElement: () => new Element() });
  globalThis.Option = class { constructor(label, value) { Object.assign(this, { label, value }); } };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.Option;
  });

  let now = 5_000;
  let random = 0;
  let tick;
  t.mock.method(performance, 'now', () => now);
  t.mock.method(Math, 'random', () => random);
  t.mock.method(globalThis, 'setInterval', handler => {
    tick = handler;
    return 1;
  });
  t.mock.method(globalThis, 'clearInterval', () => { tick = undefined; });

  let retryNeeded = true;
  let resolveDelayed;
  const delayed = new Promise(resolve => { resolveDelayed = resolve; });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const name = url.pathname.split('/').at(-1).replace('.json', '');
    requests.push(name);
    if (name === '4-10' && retryNeeded) {
      retryNeeded = false;
      return { ok: false, status: 503 };
    }
    if (name === '3-1') return delayed;
    return payload(solutionFile(name));
  });

  function snapshot() {
    return {
      numbers: el('tiles').children.map(tile => tile.textContent),
      target: el('goal').textContent,
    };
  }

  function finish() {
    now += 60_000;
    tick();
    return el('review-content').children[0].children;
  }

  function status(row) { return row.children[0].children[2].textContent; }

  function verifyRow(row, { numbers, target }) {
    assert.equal(row.children[0].children[0].textContent, '数字 ' + numbers.join('・'));
    assert.equal(row.children[0].children[1].textContent, '目標 ' + target);
    const examples = solutionFile(numbers.length + '-' + target).solutionsByNumbers[numbers.join(',')][target];
    assert.equal(row.children[1].children[0].textContent, '解答例 ' + examples[0] + ' = ' + target);
    if (examples.length === 1) assert.equal(row.children[1].children.length, 1);
    else assert.deepEqual(row.children[1].children[1].children[1].children.map(item => item.textContent),
      examples.slice(1).map(example => example + ' = ' + target));
  }

  await import('../dist/game.mjs');
  await setImmediate();
  await el('start').click();
  const first = snapshot();
  const solution = solutionFile('4-10').solutionsByNumbers[first.numbers.join(',')][10][0];
  for (const token of solution) {
    const tile = el('tiles').children.find(card => !card.disabled && card.textContent === token);
    const operator = operators.find(button => button.dataset.token === token);
    (tile ?? operator).click();
  }
  el('check').click();
  const second = snapshot();
  el('pass').click();
  const third = snapshot();
  assert.deepEqual(requests, ['index', 'challenge-4']);
  const fixedRows = finish();
  assert.equal(el('result-score').textContent, '1');
  assert.equal(el('result-passes').textContent, '1');
  assert.deepEqual(fixedRows.map(status), ['正解', 'パス', '時間切れ']);
  await setImmediate();
  assert(fixedRows.every(row => row.children[1].textContent.includes('読み込めません')));
  const retry = el('review-content').children[2];
  assert.equal(retry.hidden, false);
  await retry.click();
  assert.equal(retry.hidden, true);
  assert.deepEqual(requests.slice(-2), ['4-10', '4-10']);
  fixedRows.forEach((row, index) => verifyRow(row, [first, second, third][index]));

  el('cards').value = 'random';
  el('cards').handlers.change();
  el('target').value = 'random';
  await el('retry').click();
  const randomFirst = snapshot();
  assert.equal(randomFirst.numbers.length, 3);
  assert.equal(randomFirst.target, '1');
  random = .999;
  el('pass').click();
  const randomSecond = snapshot();
  assert.equal(randomSecond.numbers.length, 5);
  assert.equal(randomSecond.target, '30');
  const randomRows = finish();
  assert.deepEqual(randomRows.map(status), ['パス', '時間切れ']);
  await setImmediate();
  verifyRow(randomRows[1], randomSecond);

  await el('retry').click();
  const solo = snapshot();
  const soloRows = finish();
  await setImmediate();
  assert.equal(soloRows.length, 1);
  assert.equal(status(soloRows[0]), '時間切れ');
  verifyRow(soloRows[0], solo);
  const latestReview = el('review-content').textContent;
  resolveDelayed(payload(solutionFile('3-1')));
  await setImmediate();
  assert.equal(el('review-content').textContent, latestReview);
  assert.equal(requests.filter(name => name === '5-30').length, 1);
});
