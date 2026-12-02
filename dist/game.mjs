import { evaluate } from './math.mjs';

const $ = id => document.getElementById(id);
const modeCards = $('cards');
const modeTarget = $('target');
const tiles = $('tiles');
const operatorButtons = [...$('operators').querySelectorAll('[data-token]')];
const cache = new Map();
const history = new Map();
const keyboard = new Map([['+', '+'], ['-', '−'], ['*', '×'], ['/', '÷'], ['(', '('], [')', ')']]);
let manifest;
let shard;
let numbers = [];
let tokens = [];
let requestId = 0;
let retry;

async function getData(name) {
  if (!cache.has(name)) {
    const response = await fetch(new URL(`./data/${name}.json`, import.meta.url));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    cache.set(name, await response.json());
  }
  return cache.get(name);
}

function setOptions(select, options, preferred, format) {
  select.replaceChildren(...options.map(value => new Option(format(value), value)));
  select.value = options.includes(String(preferred)) ? preferred : options[0];
}

function setTargets(preferred) {
  setOptions(modeTarget, Object.keys(manifest.counts[modeCards.value]), preferred, value => value);
}

function message(text = '', state = '') {
  $('message').textContent = text;
  $('message').dataset.state = state;
}

function hideSolutions() {
  $('solutions').hidden = true;
  $('reveal').textContent = '解答例を見る';
  $('reveal').setAttribute('aria-expanded', 'false');
}

function paint() {
  const used = new Set(tokens.filter(token => typeof token === 'object').map(token => token.index));
  [...tiles.children].forEach((tile, index) => {
    tile.disabled = used.has(index);
    tile.setAttribute('aria-label', `${index + 1} 枚目、数字 ${numbers[index]}${tile.disabled ? '、使用済み' : ''}`);
  });
  $('usage').textContent = shard ? `${used.size} / ${numbers.length} 枚使用` : '';
  const display = $('expression');
  display.replaceChildren();
  if (tokens.length) {
    for (const token of tokens) {
      const segment = document.createElement('span');
      segment.textContent = typeof token === 'object' ? numbers[token.index] : token;
      display.append(segment);
    }
  } else {
    const placeholder = document.createElement('span');
    placeholder.className = 'placeholder';
    placeholder.textContent = '数字カードを選んで式を入力';
    display.append(placeholder);
  }
  for (const button of operatorButtons) button.disabled = !shard;
  for (const id of ['check', 'clear', 'undo']) $(id).disabled = !tokens.length;
  for (const id of ['next', 'reveal']) $(id).disabled = !shard;
}

function nextPuzzle() {
  const n = modeCards.value;
  const m = modeTarget.value;
  const set = shard.numbersByMode[n][m];
  const mode = `${n}-${m}`;
  const previous = history.get(mode);
  let index = Math.floor(Math.random() * (set.length - Number(previous !== undefined && set.length > 1)));
  if (set.length > 1 && previous !== undefined && index >= previous) index++;
  history.set(mode, index);
  numbers = set[index];
  tokens = [];
  hideSolutions();
  message();
  tiles.style.setProperty('--columns', n);
  tiles.replaceChildren(...numbers.map((number, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tile';
    button.textContent = number;
    button.addEventListener('click', () => {
      addCard(index);
      if (document.activeElement === document.body) operatorButtons[0].focus();
    });
    return button;
  }));
  paint();
}

async function changeMode() {
  const id = ++requestId;
  const n = modeCards.value;
  const m = modeTarget.value;
  shard = undefined;
  numbers = [];
  tokens = [];
  tiles.replaceChildren();
  hideSolutions();
  $('retry').hidden = true;
  $('goal').textContent = m;
  $('count').textContent = `収録問題 ${manifest.counts[n][m].toLocaleString('ja-JP')} 問`;
  message('問題を読み込み中…');
  paint();
  try {
    const data = await getData(`${n}-${m}`);
    if (id !== requestId) return;
    shard = data;
    nextPuzzle();
  } catch {
    if (id !== requestId) return;
    message('問題を読み込めませんでした。', 'error');
    retry = changeMode;
    $('retry').hidden = false;
  }
}

function addToken(token) {
  if (!shard) return;
  if (tokens.length >= 64) {
    message('式が長すぎます。括弧や演算子を減らしてください。', 'error');
    return;
  }
  tokens.push(token);
  message();
  paint();
}

function addCard(index) {
  if (!shard || tokens.some(token => token.index === index)) return;
  addToken({ index });
}

function undo() {
  if (tokens.length) tokens.pop();
  message();
  paint();
}

function check() {
  if (!shard) return;
  const used = tokens.filter(token => typeof token === 'object').length;
  if (used !== numbers.length) {
    message('すべての数字カードを使ってください。', 'error');
    return;
  }
  try {
    const [top, bottom] = evaluate(tokens.map(token => typeof token === 'object' ? numbers[token.index] : token));
    const goal = BigInt(modeTarget.value);
    if (top === goal * bottom) {
      message(`正解！ 目標値 ${goal} を作れました。`, 'success');
    } else {
      const value = bottom === 1n ? String(top) : `${top}/${bottom}`;
      message(`式の値は ${value} です。目標値 ${goal} を作ってみましょう。`, 'error');
    }
  } catch (error) {
    message(error.message, 'error');
  }
}

function revealSolutions() {
  if ($('solutions').hidden) {
    const examples = shard.solutionsByNumbers[numbers.join(',')][modeTarget.value];
    $('solution-list').replaceChildren(...examples.map(formula => {
      const li = document.createElement('li');
      li.textContent = `${formula} = ${modeTarget.value}`;
      return li;
    }));
    $('solutions').hidden = false;
    $('reveal').textContent = '解答例を閉じる';
    $('reveal').setAttribute('aria-expanded', 'true');
  } else {
    hideSolutions();
  }
}

async function initialize() {
  try {
    $('retry').hidden = true;
    message('問題を読み込み中…');
    manifest = await getData('index');
    setOptions(modeCards, Object.keys(manifest.counts), manifest.defaultCards, value => `${value} 枚`);
    setTargets(manifest.defaultTarget);
    modeCards.disabled = false;
    modeTarget.disabled = false;
    await changeMode();
  } catch {
    message('問題データを読み込めませんでした。', 'error');
    retry = initialize;
    $('retry').hidden = false;
  }
}

modeCards.addEventListener('change', () => {
  setTargets(modeTarget.value);
  changeMode();
});
modeTarget.addEventListener('change', changeMode);
for (const button of operatorButtons) button.addEventListener('click', () => addToken(button.dataset.token));
$('next').addEventListener('click', nextPuzzle);
$('undo').addEventListener('click', undo);
$('clear').addEventListener('click', () => {
  tokens = [];
  message();
  paint();
});
$('reveal').addEventListener('click', revealSolutions);
$('check').addEventListener('click', check);
$('retry').addEventListener('click', () => retry());
$('open-help').addEventListener('click', () => $('help-dialog').showModal());
document.addEventListener('keydown', event => {
  if (!shard || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || $('help-dialog').open || event.target.closest('select')) return;
  if (/^[1-9]$/.test(event.key)) {
    const index = numbers.findIndex((number, i) => number === Number(event.key) && !tiles.children[i].disabled);
    if (index !== -1) addCard(index);
  } else if (keyboard.has(event.key)) {
    addToken(keyboard.get(event.key));
  } else if (event.key === 'Backspace') {
    undo();
  } else if (event.key === 'Enter' && !event.target.closest('button')) {
    check();
  } else {
    return;
  }
  event.preventDefault();
});
paint();
initialize();
